// Template helpers - equivalents of the PHP functions the old pages used.
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const FALLBACK_IMG = 'https://images.unsplash.com/photo-1560393464-5c69a73c5770?w=600&q=80';

// PHP number_format($n) / number_format($n, 2)
function money(n, decimals = 0) {
  const v = Number(n) || 0;
  return v.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

// ucfirst()
const ucfirst = s => { s = String(s ?? ''); return s.charAt(0).toUpperCase() + s.slice(1); };

// date('d M Y', strtotime($created_at))
function fmtDate(s) {
  if (!s) return '';
  const m = String(s).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[3]} ${MONTHS[Number(m[2]) - 1]} ${m[1]}`;
  const d = new Date(s);
  return isNaN(d) ? String(s) : `${String(d.getDate()).padStart(2, '0')} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

function stars(rating) {
  const full = Math.max(0, Math.min(5, Math.floor(Number(rating) || 0)));
  return '★'.repeat(full) + '☆'.repeat(5 - full);
}

function discount(p) {
  const price = Number(p.price), orig = Number(p.original_price);
  return orig > price && orig > 0 ? Math.round((1 - price / orig) * 100) : 0;
}

// Product images stored as "images/x.jpg" must work from any URL depth
function img(src) {
  if (!src) return FALLBACK_IMG;
  src = String(src);
  if (/^(https?:)?\/\//i.test(src) || src.startsWith('/') || src.startsWith('data:')) return src;
  return '/' + src.replace(/^\.\//, '');
}

// JSON safe for embedding inside <script> or an HTML attribute
function json(v) {
  return JSON.stringify(v).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');
}

module.exports = { money, ucfirst, fmtDate, stars, discount, img, json, FALLBACK_IMG };
