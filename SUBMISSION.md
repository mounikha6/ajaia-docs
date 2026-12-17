# Submission: Full Stack Product Engineer assignment

**Candidate:** Mounikha Naarrayen Chakravarthula
**Live app:** https://ajaia-docs-3rjq.onrender.com
**Walkthrough video:** https://www.loom.com/share/44ee0b571bb04323948bf365ff84fe1b (also in `VIDEO_URL.txt`)

## Test accounts

Password for all: `password123`. The login screen has one-click buttons for each.

- `alice@ajaia.test` owns "Welcome to Ajaia Docs", shared with Bob as editor
- `bob@ajaia.test` sees that document under "Shared with me" and can edit it
- `carol@ajaia.test` has nothing shared, for testing a fresh share

Suggested 2-minute check: log in as Alice → create a document and format it → Share → add `carol@ajaia.test` as "Can view" → log out → log in as Carol → open it from "Shared with me" (read-only).

Note: the live app is on Render's free tier. The first request after ~15 minutes idle can take 30-60 seconds.

## What's included

| Item | Location |
|---|---|
| Source code | `server/`, `client/`, `test/`, `e2e/` |
| Setup and run instructions | `README.md` |
| Architecture note | `ARCHITECTURE.md` |
| AI workflow note | `AI_WORKFLOW.md` |
| This file | `SUBMISSION.md` |
| Walkthrough video link | `VIDEO_URL.txt` |
| Screenshots of the main flows | `screenshots/` |
| Sample files for testing import | `samples/` (.txt, .md, .docx) |
| Deployment config | `render.yaml` (Render), Postgres on Neon |

## Status

**Working end to end**
- Create, rename, edit, delete documents, with autosave and a save status indicator
- Bold, italic, underline, headings (H1-H3), bulleted and numbered lists, undo/redo
- Import `.txt`, `.md`, `.docx` as a new document (2 MB limit, stated in the UI)
- Share by email as viewer or editor, change role, remove access; "My documents" vs "Shared with me"
- Permissions enforced on the server; viewers get a read-only editor
- Persistence in Postgres across refreshes and restarts
- Edit-conflict detection (a stale save is rejected rather than overwriting)
- 7 automated API tests + a browser walkthrough script

**Partial / not included**
- No real-time co-editing or presence. Concurrent edits are detected, not merged.
- Demo auth only (seeded users, no sign-up or session expiry)
- `.docx` import keeps text, headings, basic formatting and lists; not images, tables or styling
- Import always creates a new document (no import into an existing one)

**Next 2-4 hours:** real-time co-editing with Yjs and presence indicators, then version history (the version column is already in place), then export to Markdown/PDF. Details in `ARCHITECTURE.md`.
