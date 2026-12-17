# Architecture note

## Shape of the app

One Node.js service: an Express API that also serves the built React frontend. One Postgres database. One deployable unit, so there's no CORS setup, no second deployment, and one URL to test.

```
Browser (React + TipTap)  →  Express API (/api/*)  →  Postgres (Neon in prod, PGlite locally)
```

**Stack:** React + Vite on the frontend, [TipTap](https://tiptap.dev) (built on ProseMirror) for the editor, Express 5 on the backend, Postgres for storage, `node:test` + supertest for tests.

## What I prioritized

The brief lists five areas. I tried to get each working end to end before adding anything extra, and put the extra depth where a real team would notice problems first: **editing feeling reliable** and **sharing being correct**.

1. **An editor that doesn't lose work.** Autosave runs about 800 ms after typing stops, with a visible save status. Saves are queued so two never overlap, and if a save fails the changes are kept and retried, not dropped. Unsaved changes are flushed when you switch documents, and the browser warns before closing a tab mid-save.
2. **Sharing logic that is enforced on the server.** Every document request goes through one function (`loadDoc` in `server/app.js`) that works out the caller's role (owner / editor / viewer / none) and checks it against what the action needs. The UI hides buttons too, but that's only a convenience. Documents you have no access to return 404, not 403, so the API doesn't reveal that they exist.
3. **Not overwriting each other's work.** Each document has a `version` number. A save includes the version the client last saw, and the `UPDATE ... WHERE version = $n` only succeeds if nobody saved in between. Otherwise the user gets a 409 and a "reload" message. This is the cheap, honest alternative to real-time collaboration: it doesn't merge, but it never silently loses edits.
4. **Safe stored content.** Documents are shared between users, so stored HTML is effectively user input that another person's browser will render. All HTML (from the editor and from imports) is passed through an allowlist sanitizer on the server, limited to the tags the editor can produce.

## Key decisions

**Store documents as HTML.** TipTap can output JSON or HTML. I chose sanitized HTML because it's readable in the database, easy to produce from imported files (Markdown and Word both convert to HTML), and easy to sanitize with a well-known library. The tradeoff: JSON would be a better base for future real-time collaboration or structured diffs.

**Postgres everywhere, with PGlite for local dev and tests.** I wanted reviewers to run the project with just `npm install && npm start`, and I wanted the deployed app to keep data across restarts. Render's free tier has no persistent disk, so SQLite on Render would lose data whenever the instance restarts. Using Postgres in both places, with PGlite (Postgres in WebAssembly) when no `DATABASE_URL` is set, means one set of SQL, zero local setup, and tests that run in memory. The data layer is a single `query(sql, params)` function.

**Simple auth.** Seeded users, scrypt-hashed passwords, random session tokens stored in the database and sent as a Bearer header. This is enough to demonstrate ownership and sharing with real separation between users. I deliberately did not build sign-up, password reset, session expiry or OAuth.

**Import creates a new document.** Of the upload options in the brief, this one is the most useful and the easiest to reason about: no merge questions about where imported content goes. Supported: `.txt`, `.md`, `.docx`, max 2 MB, stated in the UI and README. Conversion happens on the server (`marked` for Markdown, `mammoth` for Word) and the output goes through the same sanitizer.

**One stretch item: viewer vs editor roles.** Of the optional stretch ideas, this one built on the sharing model I already had, and it made the access logic worth testing properly. It cost one column and one permission level.

## What I deliberately left out

- **Real-time collaboration** (CRDT/Yjs, presence, live cursors). It's the biggest feature of Google Docs, but it would have taken most of the timebox and pushed everything else down to shallow. The version check covers the main risk (lost edits) for now.
- **Comments, suggestions, version history, export.** Useful, but each is its own feature. I'd rather have the core flows solid.
- **Images, tables, fonts and colors** in the editor and in imports.
- **Sign-up, password reset, session expiry, rate limiting.**
- **Sharing with people who don't have an account** (invites by email).

## What I'd build next with another 2-4 hours

1. **Real-time co-editing** with Yjs + TipTap's collaboration extension over a WebSocket, which also gives presence ("Bob is editing"). Documents would move from HTML to Yjs state, with HTML kept as a snapshot for search and import/export.
2. **Version history:** store a snapshot every N saves and let the owner restore one. The `version` column is already there.
3. **Export to Markdown/PDF**, and **import into an existing document** at the cursor.
4. **Session expiry and login rate limiting**, plus a frontend test for the autosave queue (currently covered only by the browser walkthrough).
