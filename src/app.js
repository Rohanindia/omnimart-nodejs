// ============================================
// OmniMart - Express application (replaces all PHP)
// ============================================
const path = require('path');
const express = require('express');
const cookieSession = require('cookie-session');
const bcrypt = require('bcryptjs');
const db = require('./db');
const h = require('./helpers');

const app = express();
const ROOT = path.join(__dirname, '..');
const STATUSES = ['pending', 'processing', 'shipped', 'delivered', 'cancelled'];
const CATEGORY_LABELS = {
  all: 'All Products',
  electronics: '⚡ Electronics',
  fashion: '👗 Fashion',
  home: '🏠 Home & Living',
  sports: '🏋️ Sports',
  books: '📚 Books',
  beauty: '💄 Beauty',
};

app.set('view engine', 'ejs');
app.set('views', path.join(ROOT, 'views'));
app.set('trust proxy', 1);
app.disable('x-powered-by');

app.use(express.static(path.join(ROOT, 'public'), { maxAge: '7d' }));
app.use(express.urlencoded({ extended: false, limit: '1mb' }));
app.use(express.json({ limit: '1mb' }));

if (!process.env.SESSION_SECRET) {
  console.warn('[omnimart] SESSION_SECRET is not set - using an insecure development secret.');
}
app.use(cookieSession({
  name: 'omnimart_session',
  keys: [process.env.SESSION_SECRET || 'omnimart-dev-secret-change-me'],
  maxAge: 7 * 24 * 60 * 60 * 1000,
  sameSite: 'lax',
  httpOnly: true,
}));

// Make sure the DB exists before handling any request
app.use(async (req, res, next) => {
  try { await db.ready(); next(); } catch (e) { next(e); }
});

// Shared template variables (what navbar.php used $_SESSION for)
app.use((req, res, next) => {
  const s = req.session || {};
  res.locals.user = s.user_id ? { id: s.user_id, name: s.user_name, role: s.role } : null;
  res.locals.path = req.path;
  res.locals.query = req.query;
  res.locals.h = h;
  next();
});

const wrap = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

function requireLogin(req, res, next) {
  if (!req.session.user_id) return res.redirect('/login');
  next();
}
function requireRole(role) {
  return (req, res, next) => {
    if (!req.session.user_id || req.session.role !== role) return res.redirect('/login');
    next();
  };
}
function setSessionUser(req, u) {
  req.session.user_id = Number(u.id);
  req.session.user_name = u.name;
  req.session.role = u.role;
}
function redirectByRole(res, role) {
  if (role === 'admin') return res.redirect('/admin');
  if (role === 'vendor') return res.redirect('/vendor');
  return res.redirect('/');
}

// ============================================
// LEGACY URL REDIRECTS (old PHP links keep working)
// ============================================
const LEGACY = {
  '/index.php': '/', '/index.html': '/',
  '/products.php': '/products', '/categories.php': '/categories',
  '/about.php': '/about', '/contact.php': '/contact', '/checkout.php': '/checkout',
  '/orders.php': '/account/orders',
  '/frontend/login.php': '/login', '/frontend/login.html': '/login',
  '/frontend/register.php': '/register', '/frontend/register.html': '/register',
  '/frontend/dashboard.php': '/account', '/frontend/orders.php': '/account/orders',
  '/frontend/profile.php': '/account/profile',
  '/admin/dashboard.php': '/admin', '/admin/orders.php': '/admin/orders',
  '/admin/products.php': '/admin/products', '/admin/users.php': '/admin/users',
  '/vendor/dashboard.php': '/vendor',
  '/backend/api/logout.php': '/logout',
};
app.get(Object.keys(LEGACY), (req, res) => {
  const qs = req.originalUrl.includes('?') ? req.originalUrl.slice(req.originalUrl.indexOf('?')) : '';
  res.redirect(301, LEGACY[req.path] + qs);
});
app.get('/product.php', (req, res) => res.redirect(301, '/product/' + (parseInt(req.query.id, 10) || 0)));
app.get(['/backend/api/get-products.php', '/backend/api/Untitled-1.php'], (req, res) => res.redirect(307, '/api/products'));

// ============================================
// PUBLIC PAGES
// ============================================
app.get('/', (req, res) => res.render('index', { title: 'OmniMart - Shop Everything You Love' }));
app.get('/categories', (req, res) => res.render('categories', { title: 'Categories - OmniMart' }));
app.get('/about', (req, res) => res.render('about', { title: 'About Us - OmniMart' }));
app.get('/contact', (req, res) => res.render('contact', {
  title: 'Contact Us - OmniMart', sent: 'sent' in req.query, error: req.query.error || '',
}));

app.get('/products', wrap(async (req, res) => {
  const category = String(req.query.category || 'all');
  const search = String(req.query.search || '');
  const sort = String(req.query.sort || 'default');

  let sql = 'SELECT * FROM products WHERE 1=1';
  const args = [];
  if (category !== 'all' && category) { sql += ' AND category = ?'; args.push(category); }
  if (search) {
    sql += ' AND (name LIKE ? OR description LIKE ? OR brand LIKE ?)';
    const like = `%${search}%`;
    args.push(like, like, like);
  }
  const orders = { price_low: 'price ASC', price_high: 'price DESC', rating: 'rating DESC' };
  sql += ' ORDER BY ' + (orders[sort] || 'created_at DESC, id DESC');

  const products = await db.all(sql, args);
  const pageTitle = search ? `Search: ${search}` : (CATEGORY_LABELS[category] || 'All Products');
  res.render('products', {
    title: `${pageTitle} - OmniMart`, pageTitle, products, category, search, sort, categoryLabels: CATEGORY_LABELS,
  });
}));

app.get(['/product/:id', '/product'], wrap(async (req, res) => {
  const id = parseInt(req.params.id || req.query.id, 10);
  if (!id) return res.redirect('/');
  const product = await db.get('SELECT * FROM products WHERE id = ?', [id]);
  if (!product) return res.redirect('/');
  res.render('product', { title: `${product.name} - OmniMart`, product });
}));

app.get('/checkout', requireLogin, (req, res) => res.render('checkout', { title: 'Checkout - OmniMart' }));

// ============================================
// AUTH
// ============================================
app.get('/login', (req, res) => {
  if (req.session.user_id) return res.redirect('/');
  res.render('login', { title: 'Login - OmniMart', error: '', email: '' });
});

async function attemptLogin(email, password) {
  const user = await db.get('SELECT * FROM users WHERE email = ?', [String(email || '').trim()]);
  if (!user) return { error: 'No account found with that email.' };
  const ok = await bcrypt.compare(String(password || ''), String(user.password || '')).catch(() => false);
  if (!ok) return { error: 'Incorrect password. Please try again.' };
  return { user };
}

app.post(['/login', '/api/login', '/backend/api/login.php', '/frontend/login.php'], wrap(async (req, res) => {
  const { email, password } = req.body;
  const { user, error } = await attemptLogin(email, password);
  if (error) return res.status(401).render('login', { title: 'Login - OmniMart', error, email: email || '' });
  setSessionUser(req, user);
  redirectByRole(res, user.role);
}));

app.get('/register', (req, res) => {
  if (req.session.user_id) return res.redirect('/');
  res.render('register', { title: 'Register - OmniMart', error: '', success: '', form: {} });
});

async function registerUser({ name, email, password, confirm_password }, checkConfirm) {
  name = String(name || '').trim();
  email = String(email || '').trim();
  password = String(password || '');
  if (name.length < 2) return { error: 'Name must be at least 2 characters.' };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: 'Please enter a valid email.' };
  if (password.length < 6) return { error: 'Password must be at least 6 characters.' };
  if (checkConfirm && password !== String(confirm_password || '')) return { error: 'Passwords do not match.' };
  const exists = await db.get('SELECT id FROM users WHERE email = ?', [email]);
  if (exists) return { error: 'An account with this email already exists.' };
  const hashed = await bcrypt.hash(password, 10);
  await db.run('INSERT INTO users (name, email, password) VALUES (?, ?, ?)', [name, email, hashed]);
  return { success: 'Account created! You can now login.' };
}

app.post(['/register', '/frontend/register.php'], wrap(async (req, res) => {
  const result = await registerUser(req.body, true);
  res.render('register', {
    title: 'Register - OmniMart', error: result.error || '', success: result.success || '',
    form: result.error ? req.body : {},
  });
}));

// JSON register endpoint (old backend/api/register.php)
app.post(['/api/register', '/backend/api/register.php'], wrap(async (req, res) => {
  const result = await registerUser(req.body, false);
  res.json(result.error ? { status: 'error', message: result.error } : { status: 'success' });
}));

app.get('/logout', (req, res) => { req.session = null; res.redirect('/'); });

// ============================================
// PRODUCTS API (old get-products.php)
// ============================================
app.get('/api/products', wrap(async (req, res) => {
  const rows = await db.all('SELECT * FROM products WHERE stock > 0 ORDER BY created_at DESC, id DESC');
  res.set('Cache-Control', 'no-store').json(rows);
}));

// ============================================
// ORDERS (old place-order.php)
// ============================================
app.post(['/api/orders', '/backend/api/place-order.php'], requireLogin, wrap(async (req, res) => {
  const userId = req.session.user_id;
  const b = req.body;
  const address = [b.full_name, b.address, b.city, b.state, b.pincode, b.phone]
    .map(x => String(x || '').trim()).filter(Boolean).join(', ');
  const payment = String(b.payment_method || 'COD').slice(0, 20);

  let cart;
  try { cart = JSON.parse(b.cartData || '[]'); } catch { cart = []; }
  if (!Array.isArray(cart) || cart.length === 0) return res.redirect('/?error=empty_cart');

  let orderId;
  try {
    orderId = await db.transaction(async t => {
      // Use the price stored in the database (falls back to the cart price if the product no longer exists)
      const lines = [];
      for (const item of cart) {
        const pid = parseInt(item.id, 10);
        const qty = Math.max(1, parseInt(item.qty, 10) || 1);
        if (!pid) continue;
        const p = await t.get('SELECT price FROM products WHERE id = ?', [pid]);
        const price = p ? Number(p.price) : (parseFloat(String(item.price).replace(/,/g, '')) || 0);
        lines.push({ pid, qty, price });
      }
      if (!lines.length) throw new Error('empty');
      const total = lines.reduce((s, l) => s + l.price * l.qty, 0);
      const r = await t.run(
        "INSERT INTO orders (user_id, total_amount, address, payment_method, status) VALUES (?, ?, ?, ?, 'pending')",
        [userId, total, address, payment]
      );
      for (const l of lines) {
        await t.run('INSERT INTO order_items (order_id, product_id, quantity, price) VALUES (?, ?, ?, ?)', [r.lastId, l.pid, l.qty, l.price]);
        await t.run('UPDATE products SET stock = MAX(0, stock - ?) WHERE id = ?', [l.qty, l.pid]);
      }
      return r.lastId;
    });
  } catch (e) {
    console.error('[omnimart] order failed:', e.message);
    return res.redirect('/checkout?error=order_failed');
  }

  // Clear the browser cart, then go to the orders page (same as the PHP version)
  res.send(`<!DOCTYPE html><script>
localStorage.removeItem('omnimart_cart');
window.location.href='/account/orders?success=1&order_id=${Number(orderId)}';
</script>`);
}));

// ============================================
// CONTACT (old backend/api/contact.php)
// ============================================
app.post(['/api/contact', '/backend/api/contact.php'], wrap(async (req, res) => {
  const name = String(req.body.name || '').trim();
  const email = String(req.body.email || '').trim();
  const subject = String(req.body.subject || 'Contact Form').trim();
  const message = String(req.body.message || '').trim();
  if (!name || !email || !message) return res.redirect('/contact?error=missing_fields');
  try {
    await db.run('INSERT INTO contact_messages (name, email, subject, message) VALUES (?, ?, ?, ?)', [name, email, subject, message]);
    res.redirect('/contact?sent=1');
  } catch (e) {
    res.redirect('/contact?error=db_error');
  }
}));

// ============================================
// USER ACCOUNT (old frontend/*.php)
// ============================================
app.get('/account', requireLogin, wrap(async (req, res) => {
  const orders = await db.all('SELECT * FROM orders WHERE user_id = ? ORDER BY created_at DESC, id DESC', [req.session.user_id]);
  const totalSpent = orders.filter(o => o.status !== 'cancelled').reduce((s, o) => s + Number(o.total_amount || 0), 0);
  const me = await db.get('SELECT created_at FROM users WHERE id = ?', [req.session.user_id]);
  const memberSince = me && me.created_at ? String(me.created_at).slice(0, 4) : String(new Date().getFullYear());
  res.render('account/dashboard', { title: 'My Dashboard - OmniMart', orders, totalSpent, memberSince });
}));

app.get('/account/orders', requireLogin, wrap(async (req, res) => {
  const orders = await db.all('SELECT * FROM orders WHERE user_id = ? ORDER BY created_at DESC, id DESC', [req.session.user_id]);
  const items = orders.length ? await db.all(
    `SELECT oi.*, COALESCE(p.name, 'Product #' || oi.product_id) AS name, p.image
       FROM order_items oi LEFT JOIN products p ON oi.product_id = p.id
      WHERE oi.order_id IN (${orders.map(() => '?').join(',')})`, orders.map(o => o.id)) : [];
  orders.forEach(o => { o.items = items.filter(i => Number(i.order_id) === Number(o.id)); });
  res.render('account/orders', {
    title: 'My Orders - OmniMart', orders,
    success: req.query.success === '1', orderId: parseInt(req.query.order_id, 10) || 0,
  });
}));

async function renderProfile(req, res, extra = {}) {
  const u = await db.get('SELECT * FROM users WHERE id = ?', [req.session.user_id]);
  if (!u) { req.session = null; return res.redirect('/login'); }
  res.render('account/profile', { title: 'My Profile - OmniMart', profile: u, error: '', success: '', ...extra });
}
app.get('/account/profile', requireLogin, wrap((req, res) => renderProfile(req, res)));

app.post('/account/profile', requireLogin, wrap(async (req, res) => {
  const uid = req.session.user_id;
  const u = await db.get('SELECT * FROM users WHERE id = ?', [uid]);
  const name = String(req.body.name || '').trim() || u.name;
  const phone = String(req.body.phone || '').trim();
  const address = String(req.body.address || '').trim();
  const newPw = String(req.body.new_password || '');

  if (newPw) {
    const ok = await bcrypt.compare(String(req.body.current_password || ''), String(u.password)).catch(() => false);
    if (!ok) return renderProfile(req, res, { error: 'Current password is incorrect.' });
    if (newPw !== String(req.body.confirm_password || '')) return renderProfile(req, res, { error: 'New passwords do not match.' });
    if (newPw.length < 6) return renderProfile(req, res, { error: 'New password must be at least 6 characters.' });
    const hashed = await bcrypt.hash(newPw, 10);
    await db.run('UPDATE users SET name = ?, phone = ?, address = ?, password = ? WHERE id = ?', [name, phone, address, hashed, uid]);
    req.session.user_name = name;
    res.locals.user.name = name;
    return renderProfile(req, res, { success: 'Profile and password updated!' });
  }
  await db.run('UPDATE users SET name = ?, phone = ?, address = ? WHERE id = ?', [name, phone, address, uid]);
  req.session.user_name = name;
  res.locals.user.name = name;
  renderProfile(req, res, { success: 'Profile updated successfully!' });
}));

// ============================================
// ADMIN (old admin/*.php)
// ============================================
const isAdmin = requireRole('admin');

app.get('/admin', isAdmin, wrap(async (req, res) => {
  const [rev, ord, usr, prd, statusRows, monthly, recentOrders] = await Promise.all([
    db.get("SELECT COALESCE(SUM(total_amount), 0) AS total FROM orders WHERE status != 'cancelled'"),
    db.get('SELECT COUNT(*) AS c FROM orders'),
    db.get("SELECT COUNT(*) AS c FROM users WHERE role = 'user'"),
    db.get('SELECT COUNT(*) AS c FROM products'),
    db.all('SELECT status, COUNT(*) AS c FROM orders GROUP BY status'),
    db.all(`SELECT strftime('%Y-%m', created_at) AS m, SUM(total_amount) AS total FROM orders
             WHERE status != 'cancelled' GROUP BY m ORDER BY m DESC LIMIT 8`),
    db.all(`SELECT o.*, u.name AS user_name FROM orders o JOIN users u ON o.user_id = u.id
             ORDER BY o.created_at DESC, o.id DESC LIMIT 8`),
  ]);
  res.render('admin/dashboard', {
    title: 'Admin Dashboard - OmniMart',
    totalRevenue: rev.total, totalOrders: ord.c, totalUsers: usr.c, totalProducts: prd.c,
    statusCounts: STATUSES.map(s => Number((statusRows.find(r => r.status === s) || {}).c || 0)),
    monthly: monthly.reverse(), recentOrders, statuses: STATUSES,
  });
}));

app.get('/admin/orders', isAdmin, wrap(async (req, res) => {
  const orders = await db.all(`SELECT o.*, u.name AS user_name, u.email FROM orders o JOIN users u ON o.user_id = u.id
                                ORDER BY o.created_at DESC, o.id DESC`);
  res.render('admin/orders', { title: 'Orders - Admin', orders, statuses: STATUSES });
}));

// Form-based status update (old update-order-status.php)
app.post(['/admin/orders/status', '/backend/api/update-order-status.php'], isAdmin, wrap(async (req, res) => {
  const id = parseInt(req.body.order_id, 10);
  const status = String(req.body.status || '');
  if (id && STATUSES.includes(status)) await db.run('UPDATE orders SET status = ? WHERE id = ?', [status, id]);
  res.redirect('/admin/orders');
}));

// JSON status update (old update-order.php)
app.post(['/api/orders/status', '/backend/api/update-order.php'], wrap(async (req, res) => {
  if (!req.session.user_id || req.session.role !== 'admin') return res.json({ success: false, error: 'Unauthorized' });
  const id = parseInt(req.body.id, 10);
  const status = String(req.body.status || '');
  if (!id || !STATUSES.includes(status)) return res.json({ success: false });
  const r = await db.run('UPDATE orders SET status = ? WHERE id = ?', [status, id]);
  res.json({ success: r.changes > 0 });
}));

async function renderAdminProducts(res, msg = {}) {
  const products = await db.all('SELECT * FROM products ORDER BY created_at DESC, id DESC');
  res.render('admin/products', { title: 'Products - Admin', products, success: '', error: '', ...msg });
}

app.get('/admin/products', isAdmin, wrap(async (req, res) => {
  if (req.query.delete) {
    const r = await db.run('DELETE FROM products WHERE id = ?', [parseInt(req.query.delete, 10) || 0]);
    return renderAdminProducts(res, r.changes ? { success: 'Product deleted.' } : {});
  }
  renderAdminProducts(res);
}));

app.post('/admin/products', isAdmin, wrap(async (req, res) => {
  const b = req.body;
  const vals = [
    String(b.name || '').trim(), String(b.description || ''), parseFloat(b.price) || 0,
    parseFloat(b.original_price) || 0, String(b.category || ''), String(b.brand || ''),
    String(b.image || ''), parseInt(b.stock, 10) || 0, b.is_featured ? 1 : 0,
  ];
  if (!vals[0]) return renderAdminProducts(res, { error: 'Product name is required.' });
  const pid = parseInt(b.product_id, 10);
  if (pid) {
    await db.run(`UPDATE products SET name=?, description=?, price=?, original_price=?, category=?, brand=?, image=?, stock=?, is_featured=?
                  WHERE id=?`, [...vals, pid]);
    return renderAdminProducts(res, { success: 'Product updated!' });
  }
  await db.run(`INSERT INTO products (name, description, price, original_price, category, brand, image, stock, is_featured)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`, vals);
  renderAdminProducts(res, { success: 'Product added!' });
}));

app.get('/admin/users', isAdmin, wrap(async (req, res) => {
  const users = await db.all(`SELECT u.*, COUNT(o.id) AS order_count FROM users u
                                LEFT JOIN orders o ON u.id = o.user_id GROUP BY u.id ORDER BY u.created_at DESC, u.id DESC`);
  res.render('admin/users', { title: 'Users - Admin', users });
}));

app.get('/admin/messages', isAdmin, wrap(async (req, res) => {
  const messages = await db.all('SELECT * FROM contact_messages ORDER BY created_at DESC, id DESC');
  res.render('admin/messages', { title: 'Messages - Admin', messages });
}));

// ============================================
// VENDOR (old vendor/dashboard.php)
// ============================================
app.get('/vendor', requireRole('vendor'), (req, res) => res.render('vendor/dashboard', { title: 'Vendor Dashboard - OmniMart' }));

// Health check for Render / uptime monitors
app.get('/healthz', wrap(async (req, res) => {
  await db.get('SELECT 1 AS ok');
  res.json({ ok: true });
}));

// ============================================
// ERRORS
// ============================================
app.use((req, res) => res.status(404).render('error', { title: 'Not found - OmniMart', code: 404, message: 'Page not found.' }));
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error('[omnimart]', err);
  res.status(500).render('error', { title: 'Error - OmniMart', code: 500, message: 'Something went wrong. Please try again.' });
});

module.exports = app;
