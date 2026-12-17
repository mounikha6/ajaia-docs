import express from 'express';
import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { requireUser, verifyPassword, newToken } from './auth.js';
import { cleanHtml, fileToDocument, MAX_UPLOAD_BYTES } from './content.js';

const MAX_TITLE = 200;
const MAX_CONTENT_BYTES = 1024 * 1024; // 1 MB of HTML is plenty for this scope
const ROLES = ['viewer', 'editor'];

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function validateTitle(raw) {
  if (typeof raw !== 'string') throw new HttpError(400, 'Title must be text');
  const title = raw.trim();
  if (!title) throw new HttpError(400, 'Title cannot be empty');
  if (title.length > MAX_TITLE) throw new HttpError(400, `Title must be at most ${MAX_TITLE} characters`);
  return title;
}

// Returns the caller's role on a document: 'owner' | 'editor' | 'viewer' | null.
async function roleFor(db, docId, userId) {
  const rows = await db.query(
    `SELECT d.owner_id, s.role FROM documents d
     LEFT JOIN document_shares s ON s.document_id = d.id AND s.user_id = $2
     WHERE d.id = $1`,
    [docId, userId]
  );
  if (!rows.length) return null;
  if (rows[0].owner_id === userId) return 'owner';
  return rows[0].role || null;
}

// Loads a document the caller can access with at least `min` permission.
// Returns 404 (not 403) for documents the caller has no access to, so we don't reveal they exist.
async function loadDoc(db, req, min) {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) throw new HttpError(404, 'Document not found');
  const role = await roleFor(db, id, req.user.id);
  if (!role) throw new HttpError(404, 'Document not found');
  const rank = { viewer: 1, editor: 2, owner: 3 };
  if (rank[role] < rank[min]) {
    throw new HttpError(403, min === 'owner' ? 'Only the owner can do that' : 'You have view-only access');
  }
  const [doc] = await db.query(
    `SELECT d.id, d.title, d.content, d.owner_id, u.name AS owner_name, u.email AS owner_email,
            d.version, d.created_at, d.updated_at
     FROM documents d JOIN users u ON u.id = d.owner_id WHERE d.id = $1`,
    [id]
  );
  return { doc, role };
}

async function sharesFor(db, docId) {
  return db.query(
    `SELECT u.id AS user_id, u.email, u.name, s.role FROM document_shares s
     JOIN users u ON u.id = s.user_id WHERE s.document_id = $1 ORDER BY u.name`,
    [docId]
  );
}

export function createApp(db) {
  const app = express();
  app.use(express.json({ limit: '2mb' }));
  const auth = requireUser(db);
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_UPLOAD_BYTES } });

  app.get('/api/health', (req, res) => res.json({ ok: true }));

  // --- Auth ---
  app.post('/api/auth/login', async (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    if (!email || !password) throw new HttpError(400, 'Email and password are required');
    const [user] = await db.query('SELECT * FROM users WHERE email = $1', [email]);
    if (!user || !verifyPassword(password, user.password_hash)) {
      throw new HttpError(401, 'Wrong email or password');
    }
    const token = newToken();
    await db.query('INSERT INTO sessions (token, user_id) VALUES ($1, $2)', [token, user.id]);
    res.json({ token, user: { id: user.id, email: user.email, name: user.name } });
  });

  app.post('/api/auth/logout', auth, async (req, res) => {
    await db.query('DELETE FROM sessions WHERE token = $1', [req.token]);
    res.json({ ok: true });
  });

  app.get('/api/me', auth, (req, res) => res.json({ user: req.user }));

  // --- Documents ---
  app.get('/api/documents', auth, async (req, res) => {
    const owned = await db.query(
      `SELECT d.id, d.title, d.updated_at,
              (SELECT COUNT(*)::int FROM document_shares s WHERE s.document_id = d.id) AS share_count
       FROM documents d WHERE d.owner_id = $1 ORDER BY d.updated_at DESC`,
      [req.user.id]
    );
    const shared = await db.query(
      `SELECT d.id, d.title, d.updated_at, s.role, u.name AS owner_name
       FROM document_shares s
       JOIN documents d ON d.id = s.document_id
       JOIN users u ON u.id = d.owner_id
       WHERE s.user_id = $1 ORDER BY d.updated_at DESC`,
      [req.user.id]
    );
    res.json({ owned, shared });
  });

  app.post('/api/documents', auth, async (req, res) => {
    const title = req.body?.title === undefined ? 'Untitled document' : validateTitle(req.body.title);
    const [doc] = await db.query(
      `INSERT INTO documents (owner_id, title, content) VALUES ($1, $2, '<p></p>') RETURNING id`,
      [req.user.id, title]
    );
    res.status(201).json({ id: doc.id });
  });

  app.post('/api/documents/import', auth, (req, res, next) => {
    upload.single('file')(req, res, async (err) => {
      try {
        if (err?.code === 'LIMIT_FILE_SIZE') throw new HttpError(413, 'File is too large (max 2 MB)');
        if (err) throw err;
        if (!req.file) throw new HttpError(400, 'No file uploaded');
        let parsed;
        try {
          parsed = await fileToDocument(req.file.originalname, req.file.buffer);
        } catch (e) {
          throw new HttpError(400, e.message);
        }
        const [doc] = await db.query(
          'INSERT INTO documents (owner_id, title, content) VALUES ($1, $2, $3) RETURNING id',
          [req.user.id, parsed.title, parsed.html]
        );
        res.status(201).json({ id: doc.id });
      } catch (e) {
        next(e);
      }
    });
  });

  app.get('/api/documents/:id', auth, async (req, res) => {
    const { doc, role } = await loadDoc(db, req, 'viewer');
    const shares = role === 'owner' ? await sharesFor(db, doc.id) : undefined;
    res.json({ document: doc, role, shares });
  });

  // Save title and/or content. The client sends the version it last saw (baseVersion);
  // if someone else saved in between we return 409 instead of silently overwriting their work.
  app.patch('/api/documents/:id', auth, async (req, res) => {
    const { doc } = await loadDoc(db, req, 'editor');
    const body = req.body || {};
    const updates = {};
    if (body.title !== undefined) updates.title = validateTitle(body.title);
    if (body.content !== undefined) {
      if (typeof body.content !== 'string') throw new HttpError(400, 'Content must be HTML text');
      if (Buffer.byteLength(body.content) > MAX_CONTENT_BYTES) throw new HttpError(413, 'Document is too large');
      updates.content = cleanHtml(body.content);
    }
    if (!Object.keys(updates).length) throw new HttpError(400, 'Nothing to update');

    // Optimistic concurrency: only update if nobody saved since the client's version.
    const baseVersion = body.baseVersion === undefined ? null : Number(body.baseVersion);
    if (baseVersion !== null && !Number.isInteger(baseVersion)) throw new HttpError(400, 'baseVersion must be an integer');

    const [saved] = await db.query(
      `UPDATE documents
       SET title = COALESCE($2, title), content = COALESCE($3, content),
           version = version + 1, updated_at = now()
       WHERE id = $1 AND ($4::int IS NULL OR version = $4::int)
       RETURNING id, title, version, updated_at`,
      [doc.id, updates.title ?? null, updates.content ?? null, baseVersion]
    );
    if (!saved) {
      return res.status(409).json({ error: 'This document was changed by someone else. Reload to see the latest version.' });
    }
    res.json({ document: saved });
  });

  app.delete('/api/documents/:id', auth, async (req, res) => {
    const { doc } = await loadDoc(db, req, 'owner');
    await db.query('DELETE FROM documents WHERE id = $1', [doc.id]);
    res.json({ ok: true });
  });

  // --- Sharing (owner only) ---
  app.post('/api/documents/:id/shares', auth, async (req, res) => {
    const { doc } = await loadDoc(db, req, 'owner');
    const email = String(req.body?.email || '').trim().toLowerCase();
    const role = req.body?.role || 'editor';
    if (!email) throw new HttpError(400, 'Enter an email to share with');
    if (!ROLES.includes(role)) throw new HttpError(400, 'Role must be viewer or editor');
    const [target] = await db.query('SELECT id FROM users WHERE email = $1', [email]);
    if (!target) throw new HttpError(404, `No user with email ${email}`);
    if (target.id === req.user.id) throw new HttpError(400, 'You already own this document');

    await db.query(
      `INSERT INTO document_shares (document_id, user_id, role) VALUES ($1, $2, $3)
       ON CONFLICT (document_id, user_id) DO UPDATE SET role = EXCLUDED.role`,
      [doc.id, target.id, role]
    );
    res.status(201).json({ shares: await sharesFor(db, doc.id) });
  });

  app.delete('/api/documents/:id/shares/:userId', auth, async (req, res) => {
    const { doc } = await loadDoc(db, req, 'owner');
    await db.query('DELETE FROM document_shares WHERE document_id = $1 AND user_id = $2', [
      doc.id,
      Number(req.params.userId),
    ]);
    res.json({ shares: await sharesFor(db, doc.id) });
  });

  app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

  // --- Frontend (built by Vite into /dist) ---
  const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../dist');
  if (fs.existsSync(dist)) {
    app.use(express.static(dist));
    app.get('/{*path}', (req, res) => res.sendFile(path.join(dist, 'index.html')));
  }

  // --- Errors ---
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Request is too large' });
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON' });
    if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
    console.error(err);
    res.status(500).json({ error: 'Something went wrong on the server' });
  });

  return app;
}
