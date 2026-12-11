// Creates the tables (and sample data if the database is empty) in DATABASE_URL.
//   npm run db:init
const db = require('../src/db');
db.ready()
  .then(async () => {
    for (const t of ['users', 'categories', 'products', 'orders', 'order_items', 'contact_messages']) {
      const r = await db.get(`SELECT COUNT(*) AS c FROM ${t}`);
      console.log(`${t.padEnd(18)} ${r.c} rows`);
    }
    process.exit(0);
  })
  .catch(e => { console.error(e); process.exit(1); });
