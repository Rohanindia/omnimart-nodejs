// ============================================
// OmniMart - SQLite database layer
// --------------------------------------------
// Uses @libsql/client so the SAME code talks to:
//   * a local SQLite file   (DATABASE_URL=file:./data/omnimart.db)  -> local dev, Render with a disk
//   * a hosted SQLite (Turso) (DATABASE_URL=libsql://xxx.turso.io)    -> Vercel / Render free tier
// ============================================
const fs = require('fs');
const path0 = require('path');
// Load .env for local development (ignored if missing)
try { if (typeof process.loadEnvFile === 'function' && fs.existsSync(path0.join(__dirname, '..', '.env'))) process.loadEnvFile(path0.join(__dirname, '..', '.env')); } catch (e) { /* ignore */ }
const path = require('path');
const { createClient } = require('@libsql/client');
const { SCHEMA } = require('./schema');
const { seed } = require('./seed');

const ROOT = path.join(__dirname, '..');
const IS_VERCEL = !!process.env.VERCEL;

function resolveUrl() {
  let url = process.env.DATABASE_URL || process.env.TURSO_DATABASE_URL;
  if (url) return url;

  // Default: local SQLite file
  const local = path.join(ROOT, 'data', 'omnimart.db');
  if (!IS_VERCEL) {
    fs.mkdirSync(path.dirname(local), { recursive: true });
    return 'file:' + local;
  }

  // On Vercel the project folder is read-only, so copy the bundled DB (if any) to /tmp.
  // NOTE: /tmp is temporary — new orders/users are lost when the function restarts.
  // Set DATABASE_URL to a Turso database for permanent storage (see README).
  const tmp = '/tmp/omnimart.db';
  if (!fs.existsSync(tmp) && fs.existsSync(local)) fs.copyFileSync(local, tmp);
  console.warn('[omnimart] DATABASE_URL not set on Vercel: using temporary /tmp SQLite. Data will NOT persist.');
  return 'file:' + tmp;
}

const client = createClient({
  url: resolveUrl(),
  authToken: process.env.DATABASE_AUTH_TOKEN || process.env.TURSO_AUTH_TOKEN,
});

// Convert libsql rows into plain objects
function toObjects(rs) {
  return rs.rows.map(r => {
    const o = {};
    rs.columns.forEach((c, i) => { o[c] = r[i]; });
    return o;
  });
}

const db = {
  client,
  async all(sql, args = []) { return toObjects(await client.execute({ sql, args })); },
  async get(sql, args = []) { return (await db.all(sql, args))[0] || null; },
  async run(sql, args = []) {
    const rs = await client.execute({ sql, args });
    return { changes: rs.rowsAffected, lastId: rs.lastInsertRowid != null ? Number(rs.lastInsertRowid) : null };
  },
  async batch(stmts, mode = 'write') { return client.batch(stmts, mode); },
  async transaction(fn) {
    const tx = await client.transaction('write');
    try {
      const t = {
        all: async (sql, args = []) => toObjects(await tx.execute({ sql, args })),
        get: async (sql, args = []) => (toObjects(await tx.execute({ sql, args })))[0] || null,
        run: async (sql, args = []) => {
          const rs = await tx.execute({ sql, args });
          return { changes: rs.rowsAffected, lastId: rs.lastInsertRowid != null ? Number(rs.lastInsertRowid) : null };
        },
      };
      const out = await fn(t);
      await tx.commit();
      return out;
    } catch (e) {
      await tx.rollback().catch(() => {});
      throw e;
    } finally {
      tx.close();
    }
  },
};

// Create tables + load sample data the first time (only if the DB is completely empty)
let readyPromise = null;
db.ready = function ready() {
  if (!readyPromise) {
    readyPromise = (async () => {
      await client.execute('PRAGMA foreign_keys = ON').catch(() => {});
      await client.batch(SCHEMA.map(sql => ({ sql, args: [] })), 'write');
      const u = await db.get('SELECT COUNT(*) AS c FROM users');
      const p = await db.get('SELECT COUNT(*) AS c FROM products');
      if (Number(u.c) === 0 && Number(p.c) === 0 && process.env.SKIP_SEED !== '1') {
        await seed(db);
        console.log('[omnimart] Empty database detected - sample data loaded.');
      }
    })().catch(e => { readyPromise = null; throw e; });
  }
  return readyPromise;
};

module.exports = db;
