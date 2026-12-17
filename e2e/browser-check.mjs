// Browser walkthrough of the main flows (login, edit, persist, share, import, viewer/editor roles).
// Needs a running server on a fresh database and a local Chrome. See README "Tests".

import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';

const BASE = process.env.BASE_URL || 'http://localhost:3000';
const OUT = process.argv[2] || 'screenshots';
const SAMPLES = process.argv[3] || 'samples';

const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox'] });
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 800 });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));

const shot = (name) => page.screenshot({ path: `${OUT}/${name}.png` });
const clickText = async (sel, text) => {
  const els = await page.$$(sel);
  for (const el of els) {
    if ((await el.evaluate((n) => n.textContent.trim())).includes(text)) return el.click();
  }
  throw new Error(`no ${sel} with text ${text}`);
};
const waitText = (text) => page.waitForFunction((t) => document.body.innerText.includes(t), { timeout: 8000 }, text);
const login = async (email) => {
  await page.goto(BASE);
  await page.waitForSelector('.login');
  await clickText('button', email);
  await page.waitForSelector('.sidebar');
};
const logout = async () => {
  await clickText('button', 'Log out');
  await page.waitForSelector('.login');
};

// 1. Login screen
await page.goto(BASE);
await page.waitForSelector('.login');
await shot('01-login');

// wrong password shows an error
await page.type('input[type=email]', 'alice@ajaia.test');
await page.type('input[type=password]', 'wrong');
await clickText('button', 'Sign in');
await waitText('Wrong email or password');

// 2. Alice: create, rename, format
await login('alice@ajaia.test');
await clickText('button', 'New document');
await page.waitForSelector('.tiptap');
const titleInput = await page.$('.title-input');
await titleInput.focus();
await titleInput.type('Launch plan');
await page.keyboard.press('Enter');

await page.click('.tiptap');
await page.select('.toolbar select', 'h1');
await page.keyboard.type('Launch plan');
await page.keyboard.press('Enter');
await page.keyboard.type('We ship on ');
await page.click('button[title^="Bold"]');
await page.keyboard.type('Friday');
await page.click('button[title^="Bold"]');
await page.keyboard.type(' with ');
await page.click('button[title^="Underline"]');
await page.keyboard.type('two');
await page.click('button[title^="Underline"]');
await page.keyboard.type(' goals:');
await page.keyboard.press('Enter');
await page.click('button[title="Numbered list"]');
await page.keyboard.type('Stable editor');
await page.keyboard.press('Enter');
await page.keyboard.type('Simple sharing');
await waitText('All changes saved');
await shot('02-editor-formatting');

// 3. Reload: title and formatting persist
await page.reload();
await page.waitForSelector('.tiptap h1');
const html = await page.$eval('.tiptap', (n) => n.innerHTML);
assert.match(html, /<h1>Launch plan<\/h1>/);
assert.match(html, /<strong>Friday<\/strong>/);
assert.match(html, /<u>two<\/u>/);
assert.match(html, /<ol>/);
assert.equal(await page.$eval('.title-input', (n) => n.value), 'Launch plan');
console.log('persist after reload: ok');

// 4. Share with Carol as viewer
await clickText('.doc-meta button', 'Share');
await page.waitForSelector('.share');
await page.type('.share-form input', 'carol@ajaia.test');
await page.select('.share-form select', 'viewer');
await clickText('.share-form button', 'Share');
await page.waitForFunction(() => document.querySelector('.share-list').innerText.includes('carol@ajaia.test'));
// error path: unknown user
await page.type('.share-form input', 'dave@ajaia.test');
await clickText('.share-form button', 'Share');
await waitText('No user with email dave@ajaia.test');
await page.$eval('.share-form input', (n) => (n.value = ''));
await shot('03-share-panel');

// 5. Import a .docx
const [chooser] = await Promise.all([page.waitForFileChooser(), clickText('button', 'Import file')]);
await chooser.accept([`${SAMPLES}/sample-kickoff.docx`]);
await page.waitForFunction(() => document.querySelector('.title-input')?.value === 'sample-kickoff');
await page.waitForSelector('.tiptap h1');
const imported = await page.$eval('.tiptap', (n) => n.innerHTML);
assert.match(imported, /<strong>bold<\/strong>/);
assert.match(imported, /<ul>/);
await shot('04-imported-docx');
console.log('docx import: ok');

// unsupported file type
const [chooser2] = await Promise.all([page.waitForFileChooser(), clickText('button', 'Import file')]);
await chooser2.accept(['package.json']);
await waitText('Unsupported file type');
console.log('bad file rejected: ok');

// 6. Carol sees it under "Shared with me", view-only
await logout();
await login('carol@ajaia.test');
await waitText('Launch plan');
const sharedSection = await page.$$eval('.doc-list', (lists) => lists[1].innerText);
assert.match(sharedSection, /Launch plan/);
assert.match(sharedSection, /viewer/);
await clickText('.doc-list button', 'Launch plan');
await page.waitForSelector('.tiptap');
assert.equal(await page.$eval('.tiptap', (n) => n.getAttribute('contenteditable')), 'false');
assert.equal(await page.$('.toolbar'), null);
await waitText('view-only access');
await shot('05-carol-view-only');
console.log('viewer is read-only: ok');

// 7. Bob edits the seeded doc Alice shared with him as editor
await logout();
await login('bob@ajaia.test');
await waitText('Welcome');
await clickText('.doc-list button', 'Welcome');
await page.waitForSelector('.toolbar');
await page.click('.tiptap p');
await page.keyboard.press('End');
await page.keyboard.type(' Bob was here.');
await waitText('All changes saved');
await shot('06-bob-editor');
console.log('editor can edit: ok');

// 8. API rejects a bad session token
const status = (await fetch(`${BASE}/api/documents`, { headers: { Authorization: 'Bearer x' } })).status;
assert.equal(status, 401);

console.log('console errors:', errors.length ? errors : 'none');
await browser.close();
