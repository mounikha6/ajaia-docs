# Ajaia Docs

A lightweight collaborative document editor: create and edit rich-text documents, import files, and share documents with other users as viewer or editor.

**Live app:** https://ajaia-docs-3rjq.onrender.com
**Demo accounts** (password for all: `password123`):

| Email | Notes |
|---|---|
| alice@ajaia.test | Owns the "Welcome to Ajaia Docs" document |
| bob@ajaia.test | Has editor access to Alice's welcome document |
| carol@ajaia.test | Starts with nothing shared, so you can test granting access |

The login screen has one-click buttons for each account.

> The live app runs on Render's free tier. If nobody has used it for ~15 minutes, the first request can take 30-60 seconds while the server wakes up.

## What it does

- **Documents:** create, rename (click the title), edit, delete. Autosaves about a second after you stop typing, with a visible "Saving… / All changes saved" status.
- **Formatting:** bold, italic, underline, Heading 1-3, bulleted and numbered lists, undo/redo. Keyboard shortcuts work (Ctrl/Cmd+B, I, U, Z).
- **File import:** upload a `.txt`, `.md` or `.docx` file (max 2 MB) and it becomes a new editable document. Headings, bold/italic/underline and lists are kept where the source has them. Other file types are rejected with a clear message.
- **Sharing:** the owner shares by email with "Can edit" or "Can view" access, can change the access level, and can remove access. The sidebar separates **My documents** from **Shared with me** (with owner name and role). Viewers get a read-only editor.
- **Persistence:** documents, formatting (stored as sanitized HTML) and sharing are stored in Postgres, so they survive refreshes and restarts. The open document is in the URL (`#/doc/12`), so a refresh reopens it.
- **Conflict protection:** if two people edit the same document and one saves on top of a version they hadn't seen, the second save is rejected and the user is told to reload, instead of silently overwriting the other person's work.

Sample files to try import with are in [`samples/`](samples/).

## Run locally

Requires **Node.js 20+** (tested on 22). No database setup needed.

```bash
npm install
npm run build     # builds the frontend into dist/
npm start         # http://localhost:3000
```

For development with hot reload (frontend on http://localhost:5173, API on :3000):

```bash
npm run dev
```

**Storage:** without a `DATABASE_URL`, the app uses [PGlite](https://pglite.dev) (Postgres compiled to WebAssembly) and keeps data in `./data/`. Delete that folder to reset to the seeded state. To use a real Postgres instead, set `DATABASE_URL` (see `.env.example`). The same SQL runs on both.

## Tests

```bash
npm test
```

Runs 7 API tests against an in-memory database (no setup). They cover login, create/rename/edit/reopen with formatting, input validation and HTML sanitizing, the full sharing flow (no access → viewer → editor → revoked, plus a third user who never gets access), sharing validation, the edit-conflict check, and file import.

There is also a browser walkthrough script (`e2e/browser-check.mjs`) that clicks through the main flows in headless Chrome and saves the screenshots in `screenshots/`. It needs a fresh database and a local Chrome:

```bash
rm -rf data && npm start          # in one terminal
CHROME_PATH="/path/to/chrome" npm run e2e   # in another
```

## Deploy (Render + Neon, both free)

1. Create a free Postgres database at [neon.tech](https://neon.tech) and copy its connection string.
2. Push this project to a GitHub repo.
3. On [render.com](https://render.com): **New → Blueprint**, pick the repo (it reads `render.yaml`), and paste the Neon connection string as `DATABASE_URL` when asked.
4. Render builds with `npm install --include=dev && npm run build` and starts with `npm start`. Tables and demo users are created automatically on first start.

Why Neon and not Render's own disk: Render's free web services don't have a persistent disk, so a file-based database would be wiped on every restart.

## Project layout

```
server/
  index.js      starts the server
  app.js        Express routes, permission checks, validation, error handling
  db.js         schema, seed data, Postgres / PGlite connection
  auth.js       password hashing, session tokens
  content.js    HTML sanitizing and file import (.txt/.md/.docx → HTML)
client/src/
  App.jsx           session and routing
  Login.jsx         login screen with demo account buttons
  Sidebar.jsx       document lists, new document, import
  DocumentView.jsx  loads a document, editor, autosave, title, delete
  Toolbar.jsx       formatting buttons
  SharePanel.jsx    share / change role / remove access
test/api.test.js    API tests
e2e/                browser walkthrough script
samples/            files to try import with
screenshots/        screenshots of the main flows
```

See [ARCHITECTURE.md](ARCHITECTURE.md) for decisions and tradeoffs, and [AI_WORKFLOW.md](AI_WORKFLOW.md) for how AI tools were used.

## Known limitations

- No real-time co-editing. Two people can have the same document open; the conflict check stops one from overwriting the other, but they don't see each other's changes live.
- Auth is a demo login for seeded accounts only: no sign-up, no password reset, sessions don't expire.
- Import creates a new document; it doesn't insert into an existing one. `.docx` import keeps text structure and basic formatting but not images, tables, colors or fonts.
- You can only share with users who already exist.
