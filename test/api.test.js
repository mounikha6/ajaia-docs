// API tests run against an in-memory Postgres (PGlite), so they need no setup.
// Run with: npm test

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createDb, SEED_PASSWORD } from '../server/db.js';
import { createApp } from '../server/app.js';

let db, app;
const tokens = {};

before(async () => {
  db = await createDb({ databaseUrl: '' }); // force in-memory PGlite
  app = createApp(db);
  for (const name of ['alice', 'bob', 'carol']) {
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: `${name}@ajaia.test`, password: SEED_PASSWORD })
      .expect(200);
    tokens[name] = res.body.token;
  }
});

after(() => db.close());

const as = (name) => ({ Authorization: `Bearer ${tokens[name]}` });

test('rejects wrong password and missing session', async () => {
  await request(app).post('/api/auth/login').send({ email: 'alice@ajaia.test', password: 'nope' }).expect(401);
  await request(app).get('/api/documents').expect(401);
});

test('create, rename, edit and reopen a document keeps formatting', async () => {
  const { body } = await request(app).post('/api/documents').set(as('alice')).send({}).expect(201);
  const id = body.id;

  const html = '<h2>Plan</h2><p><strong>bold</strong> <em>italic</em> <u>under</u></p><ol><li>one</li></ol>';
  await request(app).patch(`/api/documents/${id}`).set(as('alice')).send({ title: 'Q1 plan', content: html }).expect(200);

  const reopened = await request(app).get(`/api/documents/${id}`).set(as('alice')).expect(200);
  assert.equal(reopened.body.document.title, 'Q1 plan');
  assert.equal(reopened.body.document.content, html);
  assert.equal(reopened.body.role, 'owner');
});

test('validation: empty title and unsafe HTML', async () => {
  const { body } = await request(app).post('/api/documents').set(as('alice')).send({ title: 'x' }).expect(201);
  await request(app).patch(`/api/documents/${body.id}`).set(as('alice')).send({ title: '   ' }).expect(400);

  await request(app)
    .patch(`/api/documents/${body.id}`)
    .set(as('alice'))
    .send({ content: '<p onclick="alert(1)">hi</p><script>alert(1)</script>' })
    .expect(200);
  const doc = await request(app).get(`/api/documents/${body.id}`).set(as('alice'));
  assert.equal(doc.body.document.content, '<p>hi</p>');
});

test('sharing: access is granted, scoped by role, and revocable', async () => {
  const { body } = await request(app).post('/api/documents').set(as('alice')).send({ title: 'Private' }).expect(201);
  const id = body.id;

  // Before sharing, Bob cannot see it at all (404, not 403, so existence is not leaked).
  await request(app).get(`/api/documents/${id}`).set(as('bob')).expect(404);

  // Alice shares with Bob as viewer.
  await request(app).post(`/api/documents/${id}/shares`).set(as('alice')).send({ email: 'bob@ajaia.test', role: 'viewer' }).expect(201);

  const list = await request(app).get('/api/documents').set(as('bob')).expect(200);
  const shared = list.body.shared.find((d) => d.id === id);
  assert.ok(shared, 'document appears under "Shared with me"');
  assert.equal(shared.role, 'viewer');
  assert.equal(shared.owner_name, 'Alice');
  assert.ok(!list.body.owned.some((d) => d.id === id), 'not listed as owned by Bob');

  // Viewer can read but not edit, and cannot share onward.
  await request(app).get(`/api/documents/${id}`).set(as('bob')).expect(200);
  await request(app).patch(`/api/documents/${id}`).set(as('bob')).send({ content: '<p>hacked</p>' }).expect(403);
  await request(app).post(`/api/documents/${id}/shares`).set(as('bob')).send({ email: 'carol@ajaia.test' }).expect(403);

  // Upgrade to editor: Bob can now edit.
  await request(app).post(`/api/documents/${id}/shares`).set(as('alice')).send({ email: 'bob@ajaia.test', role: 'editor' }).expect(201);
  await request(app).patch(`/api/documents/${id}`).set(as('bob')).send({ content: '<p>edited by Bob</p>' }).expect(200);

  // Carol still has no access.
  await request(app).get(`/api/documents/${id}`).set(as('carol')).expect(404);

  // Revoke: Bob loses access.
  const bobId = (await request(app).get('/api/me').set(as('bob'))).body.user.id;
  await request(app).delete(`/api/documents/${id}/shares/${bobId}`).set(as('alice')).expect(200);
  await request(app).get(`/api/documents/${id}`).set(as('bob')).expect(404);
});

test('sharing validation: unknown user, self-share, bad role', async () => {
  const { body } = await request(app).post('/api/documents').set(as('alice')).send({}).expect(201);
  const url = `/api/documents/${body.id}/shares`;
  await request(app).post(url).set(as('alice')).send({ email: 'nobody@ajaia.test' }).expect(404);
  await request(app).post(url).set(as('alice')).send({ email: 'alice@ajaia.test' }).expect(400);
  await request(app).post(url).set(as('alice')).send({ email: 'bob@ajaia.test', role: 'admin' }).expect(400);
});

test('concurrent edits: stale save is rejected with 409 instead of overwriting', async () => {
  const { body } = await request(app).post('/api/documents').set(as('alice')).send({}).expect(201);
  const id = body.id;
  await request(app).post(`/api/documents/${id}/shares`).set(as('alice')).send({ email: 'bob@ajaia.test', role: 'editor' });

  const v = (await request(app).get(`/api/documents/${id}`).set(as('alice'))).body.document.version;

  await request(app).patch(`/api/documents/${id}`).set(as('alice')).send({ content: '<p>Alice</p>', baseVersion: v }).expect(200);
  // Bob still thinks the doc is at version v
  await request(app).patch(`/api/documents/${id}`).set(as('bob')).send({ content: '<p>Bob</p>', baseVersion: v }).expect(409);

  const doc = await request(app).get(`/api/documents/${id}`).set(as('alice'));
  assert.equal(doc.body.document.content, '<p>Alice</p>');
});

test('file import: .md and .txt become new editable documents; other types are rejected', async () => {
  const md = await request(app)
    .post('/api/documents/import')
    .set(as('alice'))
    .attach('file', Buffer.from('# Heading\n\nSome **bold** text\n\n- a\n- b\n'), 'notes.md')
    .expect(201);
  const mdDoc = (await request(app).get(`/api/documents/${md.body.id}`).set(as('alice'))).body.document;
  assert.equal(mdDoc.title, 'notes');
  assert.match(mdDoc.content, /<h1>Heading<\/h1>/);
  assert.match(mdDoc.content, /<strong>bold<\/strong>/);
  assert.match(mdDoc.content, /<ul>/);

  const txt = await request(app)
    .post('/api/documents/import')
    .set(as('alice'))
    .attach('file', Buffer.from('line one\nline two\n\n<b>not html</b>'), 'plain.txt')
    .expect(201);
  const txtDoc = (await request(app).get(`/api/documents/${txt.body.id}`).set(as('alice'))).body.document;
  assert.equal(txtDoc.content, '<p>line one<br />line two</p><p>&lt;b&gt;not html&lt;/b&gt;</p>');

  const bad = await request(app)
    .post('/api/documents/import')
    .set(as('alice'))
    .attach('file', Buffer.from('%PDF'), 'file.pdf')
    .expect(400);
  assert.match(bad.body.error, /Unsupported file type/);
});
