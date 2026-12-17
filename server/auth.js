// Lightweight auth for a demo: seeded users log in with email + password,
// the server issues a random session token, and the client sends it as a Bearer token.
// No sign-up, no password reset, no expiry. See ARCHITECTURE.md for why.

import crypto from 'node:crypto';

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 32).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password, stored) {
  const [salt, hash] = stored.split(':');
  const candidate = crypto.scryptSync(password, salt, 32);
  return crypto.timingSafeEqual(candidate, Buffer.from(hash, 'hex'));
}

export function newToken() {
  return crypto.randomBytes(24).toString('hex');
}

// Express middleware: attaches req.user or responds 401.
export function requireUser(db) {
  return async (req, res, next) => {
    const header = req.get('authorization') || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) return res.status(401).json({ error: 'Not logged in' });

    const [user] = await db.query(
      `SELECT u.id, u.email, u.name FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = $1`,
      [token]
    );
    if (!user) return res.status(401).json({ error: 'Session expired, please log in again' });

    req.user = user;
    req.token = token;
    next();
  };
}
