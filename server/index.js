import { createDb } from './db.js';
import { createApp } from './app.js';

const port = Number(process.env.PORT) || 3000;

// Without DATABASE_URL, data is kept in ./data (PGlite) so it survives restarts locally.
const db = await createDb({ dataDir: process.env.DATABASE_URL ? undefined : './data/pglite' });
const app = createApp(db);

app.listen(port, () => {
  console.log(`Ajaia Docs running on http://localhost:${port}`);
  console.log(process.env.DATABASE_URL ? 'Storage: Postgres (DATABASE_URL)' : 'Storage: local PGlite in ./data');
});
