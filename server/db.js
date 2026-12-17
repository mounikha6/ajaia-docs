// Database access.
// - If DATABASE_URL is set, we connect to a real Postgres (used in deployment, e.g. Neon free tier).
// - Otherwise we use PGlite (Postgres compiled to WASM) so local dev and tests need no setup.
// Both paths expose the same tiny interface: query(sql, params) -> rows.

import fs from 'node:fs';
import { hashPassword } from './auth.js';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS documents (
  id SERIAL PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  content TEXT NOT NULL DEFAULT '',
  version INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS document_shares (
  document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('viewer', 'editor')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (document_id, user_id)
);
`;

export const SEED_PASSWORD = 'password123';
export const SEED_USERS = [
  { email: 'alice@ajaia.test', name: 'Alice' },
  { email: 'bob@ajaia.test', name: 'Bob' },
  { email: 'carol@ajaia.test', name: 'Carol' },
];

export async function createDb({ databaseUrl = process.env.DATABASE_URL, dataDir } = {}) {
  let query;
  let close;

  if (databaseUrl) {
    const { default: pg } = await import('pg');
    const pool = new pg.Pool({
      connectionString: databaseUrl,
      ssl: databaseUrl.includes('localhost') ? false : { rejectUnauthorized: false },
    });
    query = async (sql, params = []) => (await pool.query(sql, params)).rows;
    close = () => pool.end();
  } else {
    const { PGlite } = await import('@electric-sql/pglite');
    // dataDir undefined => in-memory (tests). A path => persisted on disk (local dev).
    if (dataDir) fs.mkdirSync(dataDir, { recursive: true });
    const pglite = dataDir ? new PGlite(dataDir) : new PGlite();
    query = async (sql, params = []) => (await pglite.query(sql, params)).rows;
    close = () => pglite.close();
  }

  // Run schema statements one by one (pg's parameterless multi-statement works, but this is clearer).
  for (const stmt of SCHEMA.split(';').map((s) => s.trim()).filter(Boolean)) {
    await query(stmt);
  }
  await seed(query);

  return { query, close };
}

async function seed(query) {
  const [{ count }] = await query('SELECT COUNT(*)::int AS count FROM users');
  if (count > 0) return;

  const ids = {};
  for (const u of SEED_USERS) {
    const [row] = await query(
      'INSERT INTO users (email, name, password_hash) VALUES ($1, $2, $3) RETURNING id',
      [u.email, u.name, hashPassword(SEED_PASSWORD)]
    );
    ids[u.name] = row.id;
  }

  // One sample document so reviewers can see sharing immediately.
  const [doc] = await query(
    'INSERT INTO documents (owner_id, title, content) VALUES ($1, $2, $3) RETURNING id',
    [
      ids.Alice,
      'Welcome to Ajaia Docs',
      '<h1>Team notes</h1><p>This document is owned by <strong>Alice</strong> and shared with Bob as an <em>editor</em>.</p><ul><li>Try editing as Bob</li><li>Log in as Carol: she cannot see it until Alice shares it</li></ul>',
    ]
  );
  await query("INSERT INTO document_shares (document_id, user_id, role) VALUES ($1, $2, 'editor')", [
    doc.id,
    ids.Bob,
  ]);
}
