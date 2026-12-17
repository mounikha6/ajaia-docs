# AI workflow note

## Tools used

- **Claude (Anthropic), in the Claude app with code execution.** This was the main tool. I gave it the assignment brief, and it planned the scope, wrote the code, ran the tests, drove a headless browser through the app, and drafted these documents.
- [ADD ANY OTHER TOOL YOU ACTUALLY USED, e.g. Copilot in VS Code while reviewing. Delete this line if none.]

## Where AI sped things up the most

- **Getting to a working full-stack skeleton quickly:** Express routes, schema, React components and TipTap setup. This is the boilerplate-heavy part, and AI did it in minutes.
- **Tests:** the API test suite (7 tests covering sharing, validation, conflicts and import) and a browser walkthrough script were written and run in the same session, so problems showed up right away instead of during my manual testing.
- **Checking the deployment path locally:** the tests and the browser walkthrough were run against a real local Postgres as well as the embedded one, so the production configuration was exercised before deploying.

## What was changed or rejected

These are real changes made during the build, mostly because a test or a screenshot showed a problem:

- **Conflict detection:** the first version compared `updated_at` timestamps between client and server. That's fragile (Postgres stores microseconds, JavaScript dates have milliseconds) and the check-then-update wasn't atomic. Replaced with an integer `version` column checked inside the `UPDATE` statement.
- **Storage choice:** SQLite was the obvious first choice, but Render's free tier has no persistent disk, so data would disappear on restart. Switched to Postgres (Neon) for deployment, with PGlite locally so the project still runs with zero setup.
- **Word import lost underline:** the browser check's screenshot of an imported `.docx` showed bold and italic but no underline. The `mammoth` library ignores underline by default, so an explicit style mapping was added.
- **UI fixes from screenshots:** list items had too much spacing, the owner couldn't see in the sidebar which of their documents were shared, and a new document's title had to be manually cleared before renaming. All three were fixed.
- **Kept out on purpose:** real-time collaboration. It was considered and rejected for this timebox (see ARCHITECTURE.md).

[ADD ANYTHING YOU PERSONALLY CHANGED OR PUSHED BACK ON AFTER READING THE CODE. If you didn't change anything, delete this line.]

## How correctness and quality were checked

- **Automated API tests** (`npm test`), run against both the in-memory database and a real Postgres. They check behaviour that matters for this product: a third user can't see a document, a viewer can't edit or re-share, revoking access works, a stale save gets a 409, script tags and event handlers are stripped from stored HTML.
- **Browser walkthrough** (`e2e/browser-check.mjs`) in headless Chrome: log in, create and format a document, reload and confirm formatting and title persisted, share, import a `.docx`, reject a bad file type, confirm a viewer gets a read-only editor and an editor can save. Screenshots from that run are in `screenshots/` and were looked at, not just generated. That's how the underline and spacing issues were found.
- **Restart test:** restarted the server against Postgres and confirmed documents and sharing were still there.
- [ADD WHAT YOU CHECKED YOURSELF, e.g. "I read through server/app.js and the permission logic", "I tested sharing on the live URL in two browsers". Only write what you actually did.]
