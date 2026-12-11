#!/usr/bin/env node
// ============================================
// Import your existing MySQL data (omnimart_db) into SQLite
// --------------------------------------------
// 1. Export from phpMyAdmin:  omnimart_db -> Export -> Quick -> Format: SQL -> Go
//    (or: mysqldump -u root omnimart_db > omnimart_db.sql)
// 2. Run:  npm run db:import -- omnimart_db.sql
//
// Every row is copied with its ORIGINAL id, so product links, orders, order items
// and user passwords (bcrypt hashes from PHP) all keep working.
// Extra columns/tables that only exist in your MySQL database are kept as well.
//
// Options:
//   --dry-run   only show what would be imported
//   --keep      do NOT clear the tables first (default clears tables found in the dump,
//               so the sample data is replaced by your real data)
// Target database = DATABASE_URL (default: data/omnimart.db). Works with Turso too.
// ============================================
process.env.SKIP_SEED = '1';
const fs = require('fs');

const args = process.argv.slice(2);
const file = args.find(a => !a.startsWith('--'));
const DRY = args.includes('--dry-run');
const KEEP = args.includes('--keep');

if (!file) {
  console.log('Usage: npm run db:import -- path/to/omnimart_db.sql [--dry-run] [--keep]');
  process.exit(1);
}

// ---------- SQL dump parsing ----------
function splitStatements(sql) {
  const out = [];
  let cur = '';
  let i = 0;
  const n = sql.length;
  while (i < n) {
    const c = sql[i];
    const next = sql[i + 1];
    // comments (outside strings)
    if (c === '-' && next === '-' && (sql[i + 2] === ' ' || sql[i + 2] === '\t' || sql[i + 2] === '\n' || sql[i + 2] === '\r')) {
      while (i < n && sql[i] !== '\n') i++;
      continue;
    }
    if (c === '#') { while (i < n && sql[i] !== '\n') i++; continue; }
    if (c === '/' && next === '*') {
      const end = sql.indexOf('*/', i + 2);
      i = end === -1 ? n : end + 2;
      continue;
    }
    if (c === "'" || c === '"' || c === '`') {
      const q = c;
      cur += c; i++;
      while (i < n) {
        const d = sql[i];
        if (d === '\\' && q !== '`') { cur += d + (sql[i + 1] ?? ''); i += 2; continue; }
        if (d === q) {
          if (sql[i + 1] === q) { cur += d + d; i += 2; continue; } // doubled quote
          cur += d; i++; break;
        }
        cur += d; i++;
      }
      continue;
    }
    if (c === ';') { if (cur.trim()) out.push(cur.trim()); cur = ''; i++; continue; }
    cur += c; i++;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

const ESC = { '0': '\0', "'": "'", '"': '"', b: '\b', n: '\n', r: '\r', t: '\t', Z: '\x1a', '\\': '\\' };

// Parse "(1,'a',NULL),(2,'b',3.5)" into arrays of JS values
function parseTuples(s) {
  const rows = [];
  let i = 0;
  const n = s.length;
  const skipWs = () => { while (i < n && /[\s,]/.test(s[i])) i++; };
  while (i < n) {
    skipWs();
    if (i >= n) break;
    if (s[i] !== '(') throw new Error('Unexpected input near: ' + s.slice(i, i + 40));
    i++;
    const row = [];
    while (i < n) {
      while (i < n && /\s/.test(s[i])) i++;
      if (s[i] === ')') { i++; break; }
      if (s[i] === ',') { i++; continue; }
      if (s[i] === "'" || s[i] === '"') {
        const q = s[i++];
        let v = '';
        while (i < n) {
          const d = s[i];
          if (d === '\\') { const e = s[i + 1]; v += e in ESC ? ESC[e] : e; i += 2; continue; }
          if (d === q) { if (s[i + 1] === q) { v += q; i += 2; continue; } i++; break; }
          v += d; i++;
        }
        row.push(v);
      } else {
        let tok = '';
        while (i < n && s[i] !== ',' && s[i] !== ')') tok += s[i++];
        tok = tok.trim();
        if (/^null$/i.test(tok)) row.push(null);
        else if (/^-?\d+(\.\d+)?([eE][-+]?\d+)?$/.test(tok)) row.push(Number(tok));
        else if (/^0x[0-9a-f]+$/i.test(tok)) row.push(Buffer.from(tok.slice(2), 'hex').toString('utf8'));
        else if (/^_binary\s*'/i.test(tok)) row.push(tok.replace(/^_binary\s*'|'$/gi, ''));
        else row.push(tok);
      }
    }
    rows.push(row);
  }
  return rows;
}

function splitTopLevel(s) {
  const parts = []; let depth = 0, cur = '', q = null;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { cur += c; if (c === '\\') { cur += s[++i] || ''; continue; } if (c === q) q = null; continue; }
    if (c === "'" || c === '"' || c === '`') { q = c; cur += c; continue; }
    if (c === '(') depth++;
    if (c === ')') depth--;
    if (c === ',' && depth === 0) { parts.push(cur); cur = ''; continue; }
    cur += c;
  }
  if (cur.trim()) parts.push(cur);
  return parts;
}

const unq = s => s.trim().replace(/^[`"]|[`"]$/g, '');

function parseDump(text) {
  const tables = {}; // name -> { columns: [], rows: [] }
  for (const st of splitStatements(text)) {
    let m = st.match(/^CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:`?\w+`?\.)?`?([\w$]+)`?\s*\(([\s\S]*)\)[^)]*$/i);
    if (m) {
      const cols = [];
      for (const def of splitTopLevel(m[2])) {
        const d = def.trim();
        if (/^(PRIMARY|UNIQUE|KEY|INDEX|CONSTRAINT|FOREIGN|FULLTEXT|SPATIAL|CHECK)\b/i.test(d)) continue;
        const cm = d.match(/^[`"]?([^`"\s]+)[`"]?/);
        if (cm) cols.push(cm[1]);
      }
      tables[m[1]] = tables[m[1]] || { columns: [], rows: [] };
      tables[m[1]].columns = cols;
      continue;
    }
    m = st.match(/^(?:INSERT|REPLACE)\s+(?:LOW_PRIORITY\s+|DELAYED\s+|HIGH_PRIORITY\s+)?(?:IGNORE\s+)?INTO\s+(?:`?\w+`?\.)?`?([\w$]+)`?\s*(\(([^)]*)\))?\s*VALUES\s*([\s\S]*)$/i);
    if (m) {
      const name = m[1];
      const t = tables[name] = tables[name] || { columns: [], rows: [] };
      const cols = m[3] ? m[3].split(',').map(unq) : t.columns;
      if (!cols.length) throw new Error(`INSERT into ${name} has no column list and no CREATE TABLE was found`);
      for (const r of parseTuples(m[4])) {
        const obj = {};
        cols.forEach((c, i) => { obj[c] = r[i] === undefined ? null : r[i]; });
        t.rows.push(obj);
      }
    }
  }
  return tables;
}

// ---------- import ----------
(async () => {
  const text = fs.readFileSync(file, 'utf8');
  const tables = parseDump(text);
  const names = Object.keys(tables).filter(t => tables[t].rows.length || tables[t].columns.length);
  if (!names.length) { console.error('No tables or rows found in', file); process.exit(1); }

  console.log(`\nFound in ${file}:`);
  for (const t of names) console.log(`  ${t.padEnd(20)} ${String(tables[t].rows.length).padStart(6)} rows`);
  if (DRY) { console.log('\n--dry-run: nothing written.'); process.exit(0); }

  const db = require('../src/db');
  await db.ready();

  for (const t of names) {
    const { rows } = tables[t];
    const cols = new Set(tables[t].columns);
    rows.forEach(r => Object.keys(r).forEach(c => cols.add(c)));
    if (!cols.size) continue;

    // Create unknown tables, add unknown columns -> no data is dropped
    const existing = await db.all(`PRAGMA table_info("${t}")`);
    if (!existing.length) {
      await db.run(`CREATE TABLE "${t}" (${[...cols].map(c => `"${c}"`).join(', ')})`);
      console.log(`  + created extra table ${t}`);
    } else {
      const have = new Set(existing.map(c => c.name));
      for (const c of cols) {
        if (!have.has(c)) {
          await db.run(`ALTER TABLE "${t}" ADD COLUMN "${c}"`);
          console.log(`  + added extra column ${t}.${c}`);
        }
      }
    }

    if (!KEEP) await db.run(`DELETE FROM "${t}"`);
    const CHUNK = 200;
    for (let i = 0; i < rows.length; i += CHUNK) {
      const stmts = rows.slice(i, i + CHUNK).map(r => {
        const keys = Object.keys(r);
        return {
          sql: `INSERT OR REPLACE INTO "${t}" (${keys.map(k => `"${k}"`).join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`,
          args: keys.map(k => r[k]),
        };
      });
      await db.batch(stmts, 'write');
    }
    const c = await db.get(`SELECT COUNT(*) AS c FROM "${t}"`);
    console.log(`  ✓ ${t.padEnd(20)} ${c.c} rows now in SQLite`);
  }

  // Make sure future AUTOINCREMENT ids continue after the imported ones
  for (const t of names) {
    const hasId = (await db.all(`PRAGMA table_info("${t}")`)).some(c => c.name === 'id');
    if (!hasId) continue;
    const mx = await db.get(`SELECT MAX(id) AS m FROM "${t}"`);
    const seq = await db.get(`SELECT name FROM sqlite_sequence WHERE name = ?`, [t]).catch(() => null);
    if (mx && mx.m != null) {
      if (seq) await db.run(`UPDATE sqlite_sequence SET seq = MAX(seq, ?) WHERE name = ?`, [mx.m, t]);
      else await db.run(`INSERT INTO sqlite_sequence (name, seq) VALUES (?, ?)`, [t, mx.m]).catch(() => {});
    }
  }

  console.log('\nImport finished. Start the app with: npm start\n');
  process.exit(0);
})().catch(e => { console.error('\nImport failed:', e.message); process.exit(1); });

