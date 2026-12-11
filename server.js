// Local / Render / any Node host:  npm start
const app = require('./src/app');
const db = require('./src/db');

const PORT = process.env.PORT || 3000;
db.ready()
  .then(() => app.listen(PORT, () => console.log(`OmniMart running on http://localhost:${PORT}`)))
  .catch(err => { console.error('Database init failed:', err); process.exit(1); });
