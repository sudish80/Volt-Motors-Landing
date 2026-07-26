require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const initSqlJs = require('sql.js');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { v4: uuidv4 } = require('uuid');
const multer = require('multer');
const rateLimit = require('express-rate-limit');
const nodemailer = require('nodemailer');
const compression = require('compression');
const helmet = require('helmet');
const morgan = require('morgan');
const { WebSocketServer } = require('ws');

// ─── Config ──────────────────────────────────────────
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'volt-dev-secret-change-in-production';
const JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'volt-refresh-secret-change-me';
const DB_PATH = path.join(__dirname, 'volt.db');
const UPLOADS_DIR = path.join(__dirname, 'uploads');
const BACKUP_DIR = path.join(__dirname, 'backups');
if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });
if (!fs.existsSync(BACKUP_DIR)) fs.mkdirSync(BACKUP_DIR, { recursive: true });

// Env validation
const REQUIRED_ENV = process.env.NODE_ENV === 'production' ? ['JWT_SECRET', 'MAIL_HOST', 'MAIL_USER', 'MAIL_PASS'] : [];
for (const key of REQUIRED_ENV) {
  if (!process.env[key]) { console.error(`Missing required env: ${key}`); process.exit(1); }
}

const ALLOWED_ORIGINS = (process.env.CORS_ORIGINS || 'http://localhost:3000').split(',');

const app = express();

// ─── Security & Performance Middleware ────────────────
app.use(helmet({ crossOriginResourcePolicy: false, contentSecurityPolicy: false }));
app.use(compression({ level: 6, threshold: 1024 }));
app.use(morgan('dev'));
app.use(cors({ origin: ALLOWED_ORIGINS, credentials: true, methods: ['GET','POST','PUT','DELETE'], allowedHeaders: ['Content-Type','Authorization'] }));
app.use(express.json({ limit: '10mb' }));
app.use(express.static(path.join(__dirname)));
app.use('/uploads', express.static(UPLOADS_DIR));

// Global rate limit
const apiLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 300, standardHeaders: true, legacyHeaders: false });
app.use('/api/', apiLimiter);

// Strict endpoints
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 20, message: { error: 'Too many attempts' } });
const uploadLimiter = rateLimit({ windowMs: 60 * 60 * 1000, max: 50, message: { error: 'Upload limit reached' } });
const contactLimiter = rateLimit({ windowMs: 60 * 60 * 1000, max: 5, message: { error: 'Too many submissions' } });

// File upload config
const storage = multer.diskStorage({
  destination: UPLOADS_DIR,
  filename: (req, file, cb) => cb(null, Date.now() + '-' + file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_'))
});
const ALLOWED_MIME = ['image/jpeg','image/png','image/webp','image/avif','image/gif','video/mp4','application/pdf'];
const upload = multer({
  storage,
  limits: { fileSize: 20 * 1024 * 1024 },
  fileFilter: (req, file, cb) => ALLOWED_MIME.includes(file.mimetype) ? cb(null, true) : cb(new Error('File type not allowed'))
});

// ─── Global Error Handler ─────────────────────────────
class AppError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}
function errorHandler(err, req, res, _next) {
  const status = err.status || 500;
  const message = err.status ? err.message : 'Internal server error';
  if (!err.status) console.error('Unhandled:', err);
  res.status(status).json({ error: message });
}
process.on('uncaughtException', console.error);
process.on('unhandledRejection', console.error);

// ─── Database ─────────────────────────────────────────
let db;
async function initDb() {
  const SQL = await initSqlJs();
  try { const buf = fs.readFileSync(DB_PATH); db = new SQL.Database(buf); }
  catch { db = new SQL.Database(); }

  db.run(`CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL, role TEXT DEFAULT 'user', phone TEXT DEFAULT '',
    avatar TEXT DEFAULT '', preferences TEXT DEFAULT '{}',
    created_at TEXT DEFAULT (datetime('now')), updated_at TEXT DEFAULT (datetime('now'))
  )`);
  db.run(`CREATE TABLE IF NOT EXISTS subscribers (
    id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT UNIQUE NOT NULL,
    active INTEGER DEFAULT 1, source TEXT DEFAULT 'newsletter',
    created_at TEXT DEFAULT (datetime('now'))
  )`);
  db.run(`CREATE TABLE IF NOT EXISTS contacts (
    id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT, name TEXT NOT NULL,
    email TEXT NOT NULL, subject TEXT, message TEXT NOT NULL,
    read INTEGER DEFAULT 0, created_at TEXT DEFAULT (datetime('now'))
  )`);
  db.run(`CREATE TABLE IF NOT EXISTS test_drives (
    id TEXT PRIMARY KEY, user_id TEXT, name TEXT NOT NULL, email TEXT NOT NULL,
    phone TEXT DEFAULT '', model TEXT NOT NULL, preferred_date TEXT,
    time_slot TEXT, dealership_id TEXT, status TEXT DEFAULT 'pending',
    notes TEXT DEFAULT '', staff_notes TEXT DEFAULT '',
    created_at TEXT DEFAULT (datetime('now')), updated_at TEXT DEFAULT (datetime('now'))
  )`);
  db.run(`CREATE TABLE IF NOT EXISTS configurations (
    id TEXT PRIMARY KEY, user_id TEXT, model TEXT NOT NULL, color TEXT NOT NULL,
    color_name TEXT DEFAULT '', trim TEXT DEFAULT '', interior TEXT DEFAULT '',
    name TEXT DEFAULT '', email TEXT DEFAULT '', price REAL DEFAULT 0,
    share_uuid TEXT UNIQUE, created_at TEXT DEFAULT (datetime('now'))
  )`);
  db.run(`CREATE TABLE IF NOT EXISTS dealerships (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, address TEXT, city TEXT,
    lat REAL, lng REAL, phone TEXT, email TEXT, hours TEXT,
    created_at TEXT DEFAULT (datetime('now'))
  )`);
  db.run(`CREATE TABLE IF NOT EXISTS inventory_vehicles (
    id TEXT PRIMARY KEY, model TEXT NOT NULL, vin TEXT UNIQUE, color TEXT,
    color_name TEXT, trim TEXT, status TEXT DEFAULT 'available',
    dealership_id TEXT, price REAL, msrp REAL, mileage INTEGER DEFAULT 0,
    year INTEGER DEFAULT 2025, created_at TEXT DEFAULT (datetime('now'))
  )`);
  db.run(`CREATE TABLE IF NOT EXISTS blog_posts (
    id TEXT PRIMARY KEY, title TEXT NOT NULL, slug TEXT UNIQUE NOT NULL,
    content TEXT, excerpt TEXT, author TEXT, tags TEXT DEFAULT '',
    published INTEGER DEFAULT 0, created_at TEXT DEFAULT (datetime('now')),
    updated_at TEXT DEFAULT (datetime('now'))
  )`);
  db.run(`CREATE TABLE IF NOT EXISTS testimonials (
    id TEXT PRIMARY KEY, author TEXT NOT NULL, role TEXT DEFAULT '',
    content TEXT NOT NULL, rating INTEGER DEFAULT 5,
    approved INTEGER DEFAULT 0, created_at TEXT DEFAULT (datetime('now'))
  )`);
  db.run(`CREATE TABLE IF NOT EXISTS wishlist (
    id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT NOT NULL,
    model TEXT NOT NULL, created_at TEXT DEFAULT (datetime('now')),
    UNIQUE(user_id, model)
  )`);
  db.run(`CREATE TABLE IF NOT EXISTS payments (
    id TEXT PRIMARY KEY, user_id TEXT, booking_id TEXT,
    amount REAL NOT NULL, currency TEXT DEFAULT 'usd',
    status TEXT DEFAULT 'pending', stripe_payment_id TEXT,
    created_at TEXT DEFAULT (datetime('now'))
  )`);
  db.run(`CREATE TABLE IF NOT EXISTS analytics_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT, event_type TEXT NOT NULL,
    data TEXT DEFAULT '{}', session_id TEXT, page TEXT,
    created_at TEXT DEFAULT (datetime('now'))
  )`);
  db.run(`CREATE TABLE IF NOT EXISTS audit_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT,
    action TEXT NOT NULL, resource TEXT, details TEXT DEFAULT '{}',
    ip TEXT, created_at TEXT DEFAULT (datetime('now'))
  )`);
  db.run(`CREATE TABLE IF NOT EXISTS email_templates (
    id TEXT PRIMARY KEY, name TEXT UNIQUE NOT NULL,
    subject TEXT NOT NULL, body TEXT NOT NULL,
    created_at TEXT DEFAULT (datetime('now'))
  )`);
  db.run(`CREATE TABLE IF NOT EXISTS media (
    id TEXT PRIMARY KEY, filename TEXT, url TEXT, type TEXT,
    uploaded_by TEXT, alt_text TEXT, created_at TEXT DEFAULT (datetime('now'))
  )`);
  db.run(`CREATE TABLE IF NOT EXISTS password_resets (
    id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT NOT NULL,
    token TEXT NOT NULL, expires_at TEXT NOT NULL,
    used INTEGER DEFAULT 0, created_at TEXT DEFAULT (datetime('now'))
  )`);
  db.run(`CREATE TABLE IF NOT EXISTS chat_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT, session_id TEXT,
    user_id TEXT, message TEXT, role TEXT DEFAULT 'user',
    created_at TEXT DEFAULT (datetime('now'))
  )`);
  db.run(`CREATE TABLE IF NOT EXISTS reviews (
    id TEXT PRIMARY KEY, user_id TEXT, model TEXT NOT NULL,
    rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5),
    title TEXT DEFAULT '', body TEXT DEFAULT '',
    approved INTEGER DEFAULT 0, created_at TEXT DEFAULT (datetime('now'))
  )`);
  db.run(`CREATE TABLE IF NOT EXISTS api_keys (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, key_hash TEXT UNIQUE NOT NULL,
    role TEXT DEFAULT 'read', active INTEGER DEFAULT 1,
    created_at TEXT DEFAULT (datetime('now'))
  )`);

  // ── Migrations ──
  const migrations = [
    `ALTER TABLE blog_posts ADD COLUMN image_url TEXT DEFAULT ""`,
    `ALTER TABLE users ADD COLUMN refresh_token TEXT DEFAULT ""`,
    `CREATE INDEX IF NOT EXISTS idx_blog_published ON blog_posts(published, created_at)`,
    `CREATE INDEX IF NOT EXISTS idx_test_drive_email ON test_drives(email)`,
    `CREATE INDEX IF NOT EXISTS idx_config_user ON configurations(user_id)`,
    `CREATE INDEX IF NOT EXISTS idx_analytics_type ON analytics_events(event_type, created_at)`,
    `CREATE INDEX IF NOT EXISTS idx_contacts_read ON contacts(read)`,
    `CREATE INDEX IF NOT EXISTS idx_wishlist_user ON wishlist(user_id)`,
    `CREATE INDEX IF NOT EXISTS idx_reviews_model ON reviews(model, approved)`,
  ];
  for (const sql of migrations) { try { db.run(sql); } catch {} }

  // Seed dealerships
  const count = db.exec('SELECT COUNT(*) as c FROM dealerships');
  if (!count[0]?.values[0]?.[0]) {
    db.run(`INSERT INTO dealerships VALUES
      ('d1','VOLT Manhattan','487 Madison Ave','New York',40.7614,-73.9736,'+1 (212) 555-0100','nyc@volt-motors.com','Mon-Sat 9-8, Sun 11-6',datetime('now')),
      ('d2','VOLT Los Angeles','10201 W Pico Blvd','Los Angeles',34.0522,-118.4108,'+1 (310) 555-0200','la@volt-motors.com','Mon-Sat 9-8, Sun 11-6',datetime('now')),
      ('d3','VOLT San Francisco','3400 Stevens Creek Blvd','San Jose',37.3230,-121.9596,'+1 (408) 555-0300','sf@volt-motors.com','Mon-Sat 9-8, Sun 11-6',datetime('now')),
      ('d4','VOLT Chicago','845 N Michigan Ave','Chicago',41.8989,-87.6239,'+1 (312) 555-0400','chi@volt-motors.com','Mon-Sat 10-7, Sun 12-5',datetime('now')),
      ('d5','VOLT Miami','1825 NE 2nd Ave','Miami',25.7926,-80.1918,'+1 (305) 555-0500','mia@volt-motors.com','Mon-Sat 9-8, Sun 11-6',datetime('now'))`);
  }

  saveDb();
  console.log('Database initialized');
}

function saveDb() {
  try { fs.writeFileSync(DB_PATH, Buffer.from(db.export())); } catch {}
}

// Auto-backup every 30 min
setInterval(() => {
  try {
    const buf = Buffer.from(db.export());
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    fs.writeFileSync(path.join(BACKUP_DIR, `volt-${stamp}.db`), buf);
    // Keep only last 10
    const files = fs.readdirSync(BACKUP_DIR).filter(f => f.endsWith('.db')).sort().reverse();
    files.slice(10).forEach(f => fs.unlinkSync(path.join(BACKUP_DIR, f)));
  } catch {}
}, 30 * 60 * 1000);

// ─── Query Helpers ──────────────────────────────────
function query(sql, params = []) {
  const stmt = db.prepare(sql);
  if (sql.trim().toUpperCase().startsWith('SELECT') || sql.trim().toUpperCase().startsWith('WITH')) {
    stmt.bind(params);
    const rows = [];
    while (stmt.step()) rows.push(stmt.getAsObject());
    stmt.free();
    return rows;
  }
  stmt.run(params);
  stmt.free();
  saveDb();
  return { changes: db.getRowsModified(), lastInsert: 0 };
}

function getOne(sql, params = []) {
  const rows = query(sql, params);
  return rows[0] || null;
}

function paginated(sql, countSql, params, page = 1, limit = 10) {
  page = Math.max(1, parseInt(page));
  limit = Math.min(50, Math.max(1, parseInt(limit)));
  const offset = (page - 1) * limit;
  const rows = query(`${sql} LIMIT ? OFFSET ?`, [...params, limit, offset]);
  const total = getOne(countSql, params);
  return { data: rows, total: total?.c || 0, page, pages: Math.ceil((total?.c || 0) / limit) };
}

// ─── Validation Helper ───────────────────────────────
function validate(rules) {
  return (req, _res, next) => {
    for (const [field, checks] of Object.entries(rules)) {
      const val = req.body[field];
      if (checks.required && (!val || (typeof val === 'string' && !val.trim())))
        return next(new AppError(`${field} is required`));
      if (val && checks.minLen && val.length < checks.minLen)
        return next(new AppError(`${field} must be at least ${checks.minLen} characters`));
      if (val && checks.maxLen && val.length > checks.maxLen)
        return next(new AppError(`${field} must be at most ${checks.maxLen} characters`));
      if (val && checks.pattern && !checks.pattern.test(val))
        return next(new AppError(`${field} format is invalid`));
    }
    next();
  };
}

// ─── Auth Middleware ──────────────────────────────────
function authMiddleware(req, res, next) {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) return res.status(401).json({ error: 'No token' });
  try {
    req.user = jwt.verify(header.slice(7), JWT_SECRET);
    next();
  } catch (e) {
    if (e.name === 'TokenExpiredError') return res.status(401).json({ error: 'Token expired', code: 'TOKEN_EXPIRED' });
    return res.status(401).json({ error: 'Invalid token' });
  }
}

function adminOnly(req, res, next) {
  if (req.user?.role !== 'admin') return res.status(403).json({ error: 'Admin only' });
  next();
}

function optionalAuth(req, _res, next) {
  const header = req.headers.authorization;
  if (header?.startsWith('Bearer ')) {
    try { req.user = jwt.verify(header.slice(7), JWT_SECRET); } catch {}
  }
  next();
}

// ─── Mailer ───────────────────────────────────────────
const transporter = (process.env.MAIL_HOST && process.env.MAIL_USER !== 'your-email@gmail.com')
  ? nodemailer.createTransport({
      host: process.env.MAIL_HOST, port: parseInt(process.env.MAIL_PORT || '587'),
      secure: process.env.MAIL_SECURE === 'true', auth: { user: process.env.MAIL_USER, pass: process.env.MAIL_PASS },
    }) : null;

function sendEmail(to, subject, html) {
  if (!transporter) return Promise.resolve();
  return transporter.sendMail({
    from: process.env.MAIL_FROM || 'noreply@volt-motors.com',
    to, subject, html,
  }).catch(() => {});
}

function notifyAdmin(subject, html) {
  return sendEmail(process.env.MAIL_TO || 'admin@volt-motors.com', subject, html);
}

// ─── API Routes ───────────────────────────────────────
const api = express.Router();

// Health
api.get('/health', (req, res) => res.json({
  status: 'ok', timestamp: new Date().toISOString(),
  uptime: process.uptime(), version: '2.0.0',
  dbSize: fs.existsSync(DB_PATH) ? fs.statSync(DB_PATH).size : 0
}));

// ── Auth ──
api.post('/auth/register', authLimiter, validate({
  name: { required: true, minLen: 2, maxLen: 100 },
  email: { required: true, pattern: /^[^\s@]+@[^\s@]+\.[^\s@]+$/ },
  password: { required: true, minLen: 6, maxLen: 128 }
}), async (req, res, next) => {
  try {
    const { name, email, password } = req.body;
    const existing = getOne('SELECT id FROM users WHERE email = ?', [email.toLowerCase()]);
    if (existing) return res.status(409).json({ error: 'Email already registered' });
    const hash = await bcrypt.hash(password, 10);
    const id = uuidv4();
    const refreshToken = uuidv4();
    query('INSERT INTO users (id, name, email, password_hash, refresh_token) VALUES (?,?,?,?,?)', [id, name, email.toLowerCase(), hash, refreshToken]);
    const token = jwt.sign({ id, name, email: email.toLowerCase(), role: 'user' }, JWT_SECRET, { expiresIn: '15m' });
    query('INSERT INTO audit_logs (user_id, action, resource) VALUES (?,?,?)', [id, 'register', 'users']);
    res.json({ success: true, token, refreshToken, user: { id, name, email: email.toLowerCase(), role: 'user' } });
  } catch (e) { next(e); }
});

api.post('/auth/login', authLimiter, validate({
  email: { required: true },
  password: { required: true }
}), async (req, res, next) => {
  try {
    const { email, password } = req.body;
    const user = getOne('SELECT * FROM users WHERE email = ?', [email.toLowerCase()]);
    if (!user || !(await bcrypt.compare(password, user.password_hash)))
      return res.status(401).json({ error: 'Invalid email or password' });
    const refreshToken = uuidv4();
    query('UPDATE users SET refresh_token = ?, updated_at = datetime(\'now\') WHERE id = ?', [refreshToken, user.id]);
    const token = jwt.sign({ id: user.id, name: user.name, email: user.email, role: user.role }, JWT_SECRET, { expiresIn: '15m' });
    query('INSERT INTO audit_logs (user_id, action, resource) VALUES (?,?,?)', [user.id, 'login', 'users']);
    res.json({ success: true, token, refreshToken, user: { id: user.id, name: user.name, email: user.email, role: user.role, phone: user.phone, avatar: user.avatar } });
  } catch (e) { next(e); }
});

api.post('/auth/refresh', (req, res, next) => {
  try {
    const { refreshToken } = req.body;
    if (!refreshToken) return res.status(400).json({ error: 'Refresh token required' });
    const user = getOne('SELECT * FROM users WHERE refresh_token = ?', [refreshToken]);
    if (!user) return res.status(401).json({ error: 'Invalid refresh token' });
    const newRefresh = uuidv4();
    query('UPDATE users SET refresh_token = ?, updated_at = datetime(\'now\') WHERE id = ?', [newRefresh, user.id]);
    const token = jwt.sign({ id: user.id, name: user.name, email: user.email, role: user.role }, JWT_SECRET, { expiresIn: '15m' });
    res.json({ success: true, token, refreshToken: newRefresh });
  } catch (e) { next(e); }
});

api.post('/auth/logout', authMiddleware, (req, res) => {
  query('UPDATE users SET refresh_token = \'\' WHERE id = ?', [req.user.id]);
  query('INSERT INTO audit_logs (user_id, action, resource) VALUES (?,?,?)', [req.user.id, 'logout', 'users']);
  res.json({ success: true });
});

api.get('/auth/me', authMiddleware, (req, res) => {
  const user = getOne('SELECT id, name, email, role, phone, avatar, preferences, created_at FROM users WHERE id = ?', [req.user.id]);
  res.json(user || { error: 'Not found' });
});

api.put('/auth/profile', authMiddleware, validate({
  name: { maxLen: 100 },
  phone: { maxLen: 30 }
}), (req, res) => {
  const { name, phone } = req.body;
  query('UPDATE users SET name=COALESCE(NULLIF(?,\'\'),name), phone=COALESCE(NULLIF(?,\'\'),phone), updated_at=datetime(\'now\') WHERE id=?',
    [name || req.user.name, phone || '', req.user.id]);
  res.json({ success: true });
});

api.post('/auth/forgot-password', authLimiter, async (req, res) => {
  const { email } = req.body;
  const user = getOne('SELECT id FROM users WHERE email = ?', [email?.toLowerCase()]);
  if (user) {
    const token = uuidv4();
    query('INSERT INTO password_resets (email, token, expires_at) VALUES (?,?,datetime(\'now\',\'+1 hour\'))', [email, token]);
    sendEmail(email, 'VOLT Password Reset', `<p>Reset your password: <a href="http://localhost:${PORT}/reset-password?token=${token}">Click here</a></p>`);
  }
  res.json({ success: true, message: 'If the email exists, a reset link has been sent.' });
});

api.post('/auth/reset-password', async (req, res, next) => {
  try {
    const { token, password } = req.body;
    const row = getOne('SELECT * FROM password_resets WHERE token=? AND used=0 AND expires_at > datetime(\'now\')', [token]);
    if (!row) return res.status(400).json({ error: 'Invalid or expired token' });
    const hash = await bcrypt.hash(password, 10);
    query('UPDATE users SET password_hash=? WHERE email=?', [hash, row.email]);
    query('UPDATE password_resets SET used=1 WHERE token=?', [token]);
    res.json({ success: true });
  } catch (e) { next(e); }
});

// ── Subscribe ──
api.post('/subscribe', contactLimiter, validate({
  email: { required: true, pattern: /^[^\s@]+@[^\s@]+\.[^\s@]+$/ }
}), (req, res) => {
  const { email, source } = req.body;
  try {
    query('INSERT INTO subscribers (email, source) VALUES (?,?)', [email.toLowerCase(), source || 'newsletter']);
    notifyAdmin('New VOLT Subscriber', `<p>${email} subscribed.</p>`);
    res.json({ success: true, message: 'Subscribed!' });
  } catch { res.json({ success: true, message: 'Already subscribed!' }); }
});

// ── Contact ──
api.post('/contact', contactLimiter, validate({
  name: { required: true, maxLen: 100 },
  email: { required: true, pattern: /^[^\s@]+@[^\s@]+\.[^\s@]+$/ },
  message: { required: true, maxLen: 5000 }
}), (req, res) => {
  const { name, email, subject, message } = req.body;
  query('INSERT INTO contacts (name, email, subject, message) VALUES (?,?,?,?)', [name, email, subject || '', message]);
  notifyAdmin('New VOLT Contact', `<p><strong>From:</strong> ${name} (${email})</p><p>${message}</p>`);
  res.json({ success: true, message: 'Message sent!' });
});

// ── Book Test Drive ──
api.post('/book-test-drive', validate({
  name: { required: true, maxLen: 100 },
  email: { required: true, pattern: /^[^\s@]+@[^\s@]+\.[^\s@]+$/ },
  model: { required: true }
}), (req, res, next) => {
  try {
    const { name, email, phone, model, preferredDate, timeSlot, dealershipId, message } = req.body;
    const id = uuidv4();
    query('INSERT INTO test_drives (id, name, email, phone, model, preferred_date, time_slot, dealership_id, notes) VALUES (?,?,?,?,?,?,?,?,?)',
      [id, name, email, phone || '', model, preferredDate || '', timeSlot || '', dealershipId || '', message || '']);
    notifyAdmin('New VOLT Test Drive Booking',
      `<p><strong>${name}</strong> (${email}) booked a test drive of <strong>${model}</strong> on ${preferredDate || 'TBD'}.</p>`);
    sendEmail(email, 'Your VOLT Test Drive Confirmation',
      `<h2>Thank you, ${name}!</h2><p>Your test drive of the <strong>${model}</strong> has been booked.</p><p>We'll confirm your slot within 24 hours.</p>`);
    res.json({ success: true, message: 'Test drive booked!' });
  } catch (e) { next(e); }
});

// ── Configurations ──
api.post('/configure', optionalAuth, validate({
  model: { required: true },
  color: { required: true }
}), (req, res, next) => {
  try {
    const { model, color, colorName, trim, interior, name, email } = req.body;
    const id = uuidv4();
    const shareUuid = uuidv4().slice(0, 8);
    const priceMap = { 'VOLT APEX': 89900, 'VOLT STORM': 74500, 'VOLT HALO': 129900 };
    const basePrice = priceMap[model] || 89900;
    const trimPrices = { Standard: 0, Performance: 5000, Signature: 12000 };
    const totalPrice = basePrice + (trimPrices[trim] || 0);
    query('INSERT INTO configurations (id, user_id, model, color, color_name, trim, interior, name, email, price, share_uuid) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
      [id, req.user?.id || '', model, color, colorName || '', trim || '', interior || '', name || '', email || '', totalPrice, shareUuid]);
    notifyAdmin('New VOLT Configuration', `<p><strong>${model}</strong> in ${colorName || color} — $${totalPrice.toLocaleString()}</p>`);
    res.json({ success: true, message: 'Configuration saved!', id, shareUuid, price: totalPrice });
  } catch (e) { next(e); }
});

api.get('/configure/share/:uuid', (req, res) => {
  const config = getOne('SELECT * FROM configurations WHERE share_uuid = ?', [req.params.uuid]);
  if (!config) return res.status(404).json({ error: 'Configuration not found' });
  res.json(config);
});

api.get('/configurations', authMiddleware, (req, res) => {
  const configs = query('SELECT * FROM configurations WHERE user_id = ? ORDER BY created_at DESC', [req.user.id]);
  res.json(configs);
});

api.delete('/configurations/:id', authMiddleware, (req, res) => {
  query('DELETE FROM configurations WHERE id = ? AND user_id = ?', [req.params.id, req.user.id]);
  res.json({ success: true });
});

// ── Dealerships ──
api.get('/dealerships', (req, res) => {
  const { city } = req.query;
  if (city) return res.json(query('SELECT * FROM dealerships WHERE LOWER(city) LIKE ? ORDER BY name', [`%${city.toLowerCase()}%`]));
  res.json(query('SELECT * FROM dealerships ORDER BY name'));
});

// ── Wishlist ──
api.get('/wishlist', authMiddleware, (req, res) => {
  res.json(query('SELECT * FROM wishlist WHERE user_id = ?', [req.user.id]));
});
api.post('/wishlist', authMiddleware, (req, res) => {
  const { model } = req.body;
  try { query('INSERT INTO wishlist (user_id, model) VALUES (?,?)', [req.user.id, model]); } catch {}
  res.json({ success: true });
});
api.delete('/wishlist/:model', authMiddleware, (req, res) => {
  query('DELETE FROM wishlist WHERE user_id = ? AND model = ?', [req.user.id, req.params.model]);
  res.json({ success: true });
});

// ── Testimonials ──
api.get('/testimonials', (req, res) => {
  res.json(query('SELECT * FROM testimonials WHERE approved = 1 ORDER BY created_at DESC'));
});

// ── Blog ──
api.get('/blog', (req, res) => {
  const { page, limit, search, tag } = req.query;
  let where = 'WHERE published = 1';
  const params = [];
  if (search) { where += ' AND (title LIKE ? OR excerpt LIKE ?)'; params.push(`%${search}%`, `%${search}%`); }
  if (tag) { where += ' AND tags LIKE ?'; params.push(`%${tag}%`); }
  const result = paginated(
    `SELECT id, title, slug, excerpt, author, tags, created_at, image_url FROM blog_posts ${where} ORDER BY created_at DESC`,
    `SELECT COUNT(*) as c FROM blog_posts ${where}`, params, page, limit
  );
  res.json({ posts: result.data, total: result.total, page: result.page, pages: result.pages });
});

api.get('/blog/:slug', (req, res) => {
  const post = getOne('SELECT * FROM blog_posts WHERE slug = ? AND published = 1', [req.params.slug]);
  if (!post) return res.status(404).json({ error: 'Not found' });
  res.json(post);
});

// ── Reviews ──
api.post('/reviews', authMiddleware, validate({
  model: { required: true },
  rating: { required: true, minLen: 1 }
}), (req, res) => {
  const { model, rating, title, body } = req.body;
  const id = uuidv4();
  query('INSERT INTO reviews (id, user_id, model, rating, title, body) VALUES (?,?,?,?,?,?)',
    [id, req.user.id, model, rating, title || '', body || '']);
  res.json({ success: true, message: 'Review submitted for approval' });
});

api.get('/reviews', (req, res) => {
  const { model } = req.query;
  if (model) return res.json(query('SELECT * FROM reviews WHERE approved = 1 AND model = ? ORDER BY created_at DESC', [model]));
  res.json(query('SELECT * FROM reviews WHERE approved = 1 ORDER BY created_at DESC'));
});

// ── Inventory ──
api.get('/inventory', (req, res) => {
  const { model, color, status, dealership_id, min_price, max_price, page, limit } = req.query;
  let where = 'WHERE 1=1';
  const params = [];
  if (model) { where += ' AND model = ?'; params.push(model); }
  if (color) { where += ' AND color = ?'; params.push(color); }
  if (status) { where += ' AND status = ?'; params.push(status); }
  if (dealership_id) { where += ' AND dealership_id = ?'; params.push(dealership_id); }
  if (min_price) { where += ' AND price >= ?'; params.push(parseFloat(min_price)); }
  if (max_price) { where += ' AND price <= ?'; params.push(parseFloat(max_price)); }
  const result = paginated(
    `SELECT * FROM inventory_vehicles ${where} ORDER BY created_at DESC`,
    `SELECT COUNT(*) as c FROM inventory_vehicles ${where}`, params, page, limit
  );
  res.json(result);
});

// ── Analytics ──
api.post('/analytics/event', (req, res) => {
  const { eventType, data, sessionId, page } = req.body;
  try {
    query('INSERT INTO analytics_events (event_type, data, session_id, page) VALUES (?,?,?,?)',
      [eventType || 'pageview', JSON.stringify(data || {}), sessionId || '', page || '']);
  } catch {}
  res.json({ success: true });
});

api.get('/analytics/summary', authMiddleware, adminOnly, (req, res) => {
  const totalSubs = getOne('SELECT COUNT(*) as c FROM subscribers');
  const totalDrives = getOne('SELECT COUNT(*) as c FROM test_drives');
  const totalConfigs = getOne('SELECT COUNT(*) as c FROM configurations');
  const totalContacts = getOne('SELECT COUNT(*) as c FROM contacts');
  const totalUsers = getOne('SELECT COUNT(*) as c FROM users');
  const totalReviews = getOne('SELECT COUNT(*) as c FROM reviews');
  const drivesByModel = query('SELECT model, COUNT(*) as c FROM test_drives GROUP BY model ORDER BY c DESC');
  const configsByModel = query('SELECT model, COUNT(*) as c FROM configurations GROUP BY model ORDER BY c DESC');
  const recentDrives = query('SELECT * FROM test_drives ORDER BY created_at DESC LIMIT 10');
  const recentConfigs = query('SELECT * FROM configurations ORDER BY created_at DESC LIMIT 10');
  const pageviews = query('SELECT page, COUNT(*) as c FROM analytics_events WHERE event_type=\'pageview\' GROUP BY page ORDER BY c DESC LIMIT 10');
  res.json({
    totalSubs: totalSubs?.c || 0, totalDrives: totalDrives?.c || 0,
    totalConfigs: totalConfigs?.c || 0, totalContacts: totalContacts?.c || 0,
    totalUsers: totalUsers?.c || 0, totalReviews: totalReviews?.c || 0,
    drivesByModel, configsByModel, recentDrives, recentConfigs, pageviews
  });
});

// ── Payments ──
api.post('/payments/create-intent', authMiddleware, validate({
  amount: { required: true }
}), (req, res) => {
  const { amount, bookingId } = req.body;
  const id = uuidv4();
  query('INSERT INTO payments (id, user_id, booking_id, amount, status) VALUES (?,?,?,?,?)', [id, req.user.id, bookingId || '', amount || 0, 'pending']);
  res.json({ success: true, paymentId: id, amount, message: 'Payment recorded (Stripe integration pending)' });
});

// ── Chat ──
api.post('/chat/message', (req, res) => {
  const { message, sessionId } = req.body;
  const sid = sessionId || uuidv4();
  query('INSERT INTO chat_messages (session_id, user_id, message, role) VALUES (?,?,?,?)', [sid, req.user?.id || '', message || '', 'user']);
  const autoReplies = {
    'price': 'Our VOLT models start at $74,500 for the STORM, $89,900 for the APEX, and $129,900 for the HALO.',
    'range': 'The VOLT APEX offers up to 520 miles of range on a full charge.',
    'charge': 'Using a 350 kW charger, you can go from 10% to 80% in just 12 minutes.',
    'test drive': 'You can book a test drive on our website — we\'ll confirm within 24 hours!',
    'hello': 'Welcome to VOLT! How can I help you today?',
    'hi': 'Welcome to VOLT! How can I help you today?',
    'compare': 'The APEX is our flagship sedan (520mi range, 2.4s 0-60), STORM is our SUV (480mi, 3.1s), and HALO is our grand tourer (460mi, 2.1s).',
    'apex': 'The VOLT APEX is our flagship sedan — 1,050 hp, 520mi range, 0-60 in 2.4s. Starting at $89,900.',
    'storm': 'The VOLT STORM is our electric SUV — 850 hp, 480mi range, 8,000 lb towing. Starting at $74,500.',
    'halo': 'The VOLT HALO is our grand tourer — 1,200 hp, 460mi range, 220mph top speed. Starting at $129,900.',
    'warranty': 'All VOLT models come with a 10-year / 150,000-mile warranty on the battery and powertrain.',
    'finance': 'We offer financing from 2.9% APR for qualified buyers. Use our finance calculator on the site!',
  };
  const lower = (message || '').toLowerCase();
  let reply = 'Thanks for your message! Our team will get back to you shortly.';
  for (const [key, val] of Object.entries(autoReplies)) {
    if (lower.includes(key)) { reply = val; break; }
  }
  query('INSERT INTO chat_messages (session_id, message, role) VALUES (?,?,?)', [sid, reply, 'bot']);
  res.json({ success: true, sessionId: sid, reply });
});

// ── Search ──
api.get('/search', (req, res) => {
  const { q } = req.query;
  if (!q?.trim()) return res.json({ results: [] });
  const term = `%${q.trim()}%`;
  const blogs = query('SELECT id, title, slug, excerpt, \'blog\' as type FROM blog_posts WHERE published=1 AND (title LIKE ? OR excerpt LIKE ? OR tags LIKE ?) LIMIT 5', [term, term, term]);
  const inventory = query('SELECT id, model, color, trim, price, \'inventory\' as type FROM inventory_vehicles WHERE model LIKE ? OR color LIKE ? LIMIT 5', [term, term]);
  const dealerships = query('SELECT id, name, city, \'dealership\' as type FROM dealerships WHERE name LIKE ? OR city LIKE ? LIMIT 5', [term, term]);
  res.json({ results: [...blogs, ...inventory, ...dealerships] });
});

// ── Admin CRUD ──
const ADMIN_RESOURCES_READ = ['subscribers','contacts','test_drives','configurations','users','dealerships','inventory_vehicles','blog_posts','testimonials','payments','audit_logs','chat_messages','reviews'];
const ADMIN_RESOURCES_WRITE = ['blog_posts','testimonials','dealerships','inventory_vehicles','email_templates'];
const ADMIN_RESOURCES_UPDATE = ['blog_posts','testimonials','dealerships','inventory_vehicles','test_drives','reviews'];
const ADMIN_RESOURCES_DELETE = ['blog_posts','testimonials','dealerships','inventory_vehicles','contacts','test_drives','reviews'];

api.get('/admin/:resource', authMiddleware, adminOnly, (req, res) => {
  if (!ADMIN_RESOURCES_READ.includes(req.params.resource)) return res.status(400).json({ error: 'Invalid resource' });
  const { page, limit } = req.query;
  const result = paginated(
    `SELECT * FROM ${req.params.resource} ORDER BY created_at DESC`,
    `SELECT COUNT(*) as c FROM ${req.params.resource}`, [], page, limit || 50
  );
  res.json(result);
});

api.post('/admin/:resource', authMiddleware, adminOnly, (req, res) => {
  if (!ADMIN_RESOURCES_WRITE.includes(req.params.resource)) return res.status(400).json({ error: 'Invalid resource' });
  const data = req.body;
  const id = data.id || uuidv4();
  const keys = Object.keys(data).filter(k => k !== 'id');
  const cols = ['id', ...keys];
  const vals = [id, ...keys.map(k => data[k])];
  query(`INSERT INTO ${req.params.resource} (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`, vals);
  res.json({ success: true, id });
});

api.put('/admin/:resource/:id', authMiddleware, adminOnly, (req, res) => {
  if (!ADMIN_RESOURCES_UPDATE.includes(req.params.resource)) return res.status(400).json({ error: 'Invalid resource' });
  const data = req.body;
  const setClause = Object.keys(data).filter(k => k !== 'id').map(k => `${k}=?`).join(',');
  const vals = Object.keys(data).filter(k => k !== 'id').map(k => data[k]);
  vals.push(req.params.id);
  query(`UPDATE ${req.params.resource} SET ${setClause} WHERE id=?`, vals);
  res.json({ success: true });
});

api.delete('/admin/:resource/:id', authMiddleware, adminOnly, (req, res) => {
  if (!ADMIN_RESOURCES_DELETE.includes(req.params.resource)) return res.status(400).json({ error: 'Invalid resource' });
  query(`DELETE FROM ${req.params.resource} WHERE id=?`, [req.params.id]);
  res.json({ success: true });
});

// ── Admin Stats ──
api.get('/admin/stats/dashboard', authMiddleware, adminOnly, (req, res) => {
  const today = new Date().toISOString().slice(0, 10);
  res.json({
    users: getOne('SELECT COUNT(*) as c FROM users')?.c || 0,
    newToday: getOne('SELECT COUNT(*) as c FROM users WHERE created_at >= ?', [today])?.c || 0,
    subscribers: getOne('SELECT COUNT(*) as c FROM subscribers')?.c || 0,
    testDrives: getOne('SELECT COUNT(*) as c FROM test_drives')?.c || 0,
    pendingDrives: getOne('SELECT COUNT(*) as c FROM test_drives WHERE status=\'pending\'')?.c || 0,
    configurations: getOne('SELECT COUNT(*) as c FROM configurations')?.c || 0,
    contacts: getOne('SELECT COUNT(*) as c FROM contacts')?.c || 0,
    unreadContacts: getOne('SELECT COUNT(*) as c FROM contacts WHERE read=0')?.c || 0,
    reviews: getOne('SELECT COUNT(*) as c FROM reviews')?.c || 0,
    pendingReviews: getOne('SELECT COUNT(*) as c FROM reviews WHERE approved=0')?.c || 0,
    revenue: getOne('SELECT COALESCE(SUM(amount),0) as c FROM payments WHERE status=\'completed\'')?.c || 0,
  });
});

// ── Media Upload ──
api.post('/media/upload', authMiddleware, adminOnly, uploadLimiter, upload.single('file'), (req, res, next) => {
  if (!req.file) return next(new AppError('No file', 400));
  const id = uuidv4();
  const url = `/uploads/${req.file.filename}`;
  query('INSERT INTO media (id, filename, url, type, uploaded_by, alt_text) VALUES (?,?,?,?,?,?)',
    [id, req.file.originalname, url, req.file.mimetype, req.user.id, req.body.alt_text || '']);
  res.json({ success: true, id, url, filename: req.file.originalname, size: req.file.size });
});

// ── Export ──
api.get('/admin/export/:resource', authMiddleware, adminOnly, (req, res) => {
  const allowed = ['subscribers','contacts','test_drives','configurations','users','blog_posts','reviews'];
  if (!allowed.includes(req.params.resource)) return res.status(400).json({ error: 'Invalid resource' });
  const data = query(`SELECT * FROM ${req.params.resource} ORDER BY created_at DESC`);
  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', `attachment; filename=${req.params.resource}.csv`);
  if (!data.length) return res.send('No data');
  const headers = Object.keys(data[0]).join(',');
  const rows = data.map(r => Object.values(r).map(v => `"${(v || '').toString().replace(/"/g, '""')}"`).join(',')).join('\n');
  res.send(headers + '\n' + rows);
});

// ── API Keys (for external integrations) ──
api.post('/admin/api-keys', authMiddleware, adminOnly, async (req, res) => {
  const { name, role } = req.body;
  if (!name) return next(new AppError('Name required'));
  const key = 'volt_' + uuidv4().replace(/-/g, '');
  const hash = await bcrypt.hash(key, 6);
  const id = uuidv4();
  query('INSERT INTO api_keys (id, name, key_hash, role) VALUES (?,?,?,?)', [id, name, hash, role || 'read']);
  res.json({ success: true, id, key, name, role: role || 'read' });
});

app.use('/api', api);

// ─── Seed Data ────────────────────────────────────────
function seedData() {
  const blogCount = getOne('SELECT COUNT(*) as c FROM blog_posts');
  if (blogCount?.c > 0) return;

  const blogPosts = [
    ['b1','The Future of Solid-State Batteries','solid-state-batteries','<p>Solid-state batteries represent the next leap in EV technology.</p>','VOLT patented solid-state battery tech delivers 520 miles of range with zero degradation.','Dr. Elena Voss','technology,battery,innovation','assets/images/lifestyle/Night Charge.jpg'],
    ['b2','VOLT APEX Named Best EV 2025','volt-apex-best-ev-2025','<p>The VOLT APEX has been awarded Best EV of 2025.</p>','Flagship sedan takes top honors for range, performance, and luxury.','Press Team','awards,apex,achievement','assets/images/cars/apex/APEX blue.jpg'],
    ['b3','Behind the Design: VOLT HALO','behind-design-volt-halo','<p>The VOLT HALO represents the pinnacle of electric grand touring.</p>','How our design team created the most aerodynamic electric coupe on the road.','Marcus Chen','design,halo,luxury','assets/images/cars/halo/HALO black.jpg'],
    ['b4','Motion & Color Studies: Bringing Iconic EVs to Life','motion-color-studies','<p>How dynamic rendering transforms photography into cinematic automotive moments. BMW M4 Volt, Camaro ZL1 Volt, and EQS Volt shown in motion with color explorations.</p>','Dynamic rendering meets EV performance across three iconic models.','Design Team','design,motion,color,photography','assets/images/cars/storm/STORM blue.jpg'],
    ['b5','BREAKING: Volt Performance Division Unveils Motion Series','volt-motion-series-announcement','<p>Volt Performance Division released Motion & Color Studies for M4 Volt, Camaro ZL1 Volt, and EQS Volt.</p>','Volt unveils dynamic showcases of instant electric torque and design versatility.','Press Team','news,motion-series,announcement','assets/images/lifestyle/Endless Range.jpg'],
  ];
  for (const p of blogPosts) {
    query('INSERT INTO blog_posts (id, title, slug, content, excerpt, author, tags, published, image_url) VALUES (?,?,?,?,?,?,?,1,?)', p);
  }

  query(`INSERT INTO testimonials (id, author, role, content, rating, approved) VALUES
    ('t1','James Mayfield','Automotive Editor, Drive Magazine','The VOLT APEX isn''t just the best electric car I''ve ever driven — it''s the best car, period. The torque delivery is like nothing else on earth.',5,1),
    ('t2','Sarah Chen','Early Adopter','I''ve owned my VOLT STORM for six months and 15,000 miles. Best decision I''ve ever made. The charging network is seamless.',5,1),
    ('t3','Dr. Raj Patel','EV Engineer','The solid-state battery technology in the VOLT APEX is genuinely groundbreaking. This is the car that will make everyone switch to electric.',5,1),
    ('t4','Mike Torres','Tech Reviewer','The HALO is the most beautiful car I''ve ever seen. Electric performance without compromise.',4,1),
    ('t5','Lisa Kim','Fleet Manager','We added 10 VOLT STORMs to our corporate fleet. Maintenance costs dropped 60%.',5,1)`);

  // Seed inventory
  const invCount = getOne('SELECT COUNT(*) as c FROM inventory_vehicles');
  if (!invCount?.c) {
    const models = [['VOLT APEX',89900],['VOLT STORM',74500],['VOLT HALO',129900]];
    const colors = ['black','white','silver','blue','green'];
    const trims = ['Standard','Performance','Signature'];
    let idx = 0;
    for (const [model, msrp] of models) {
      for (const color of colors) {
        for (const trim of trims.slice(0, 2)) {
          const id = `inv${idx++}`;
          const vin = 'V' + uuidv4().slice(0, 16).toUpperCase();
          const dealership = `d${(idx % 5) + 1}`;
          query('INSERT INTO inventory_vehicles (id, model, vin, color, color_name, trim, status, dealership_id, price, msrp, year) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
            [id, model, vin, color, color, trim, 'available', dealership, msrp - idx * 500, msrp, 2025]);
        }
      }
    }
  }

  console.log('Seed data inserted');
}

// ─── WebSocket ─────────────────────────────────────
const server = app.listen(PORT, () => {
  console.log(`\n  VOLT Motors Platform`);
  console.log(`  ───────────────────`);
  console.log(`  Server:  http://localhost:${PORT}`);
  console.log(`  API:     http://localhost:${PORT}/api/health`);
  console.log(`  WS:      ws://localhost:${PORT}`);
  console.log(`  Email:   ${transporter ? 'Connected' : 'Disabled (configure .env)'}`);
  console.log(`  DB:      ${DB_PATH}`);
  console.log(`  Backups: ${BACKUP_DIR}\n`);
});

const wss = new WebSocketServer({ server });
wss.on('connection', (ws, req) => {
  const ip = req.socket.remoteAddress;
  ws.on('message', (raw) => {
    try {
      const msg = JSON.parse(raw.toString());
      if (msg.type === 'ping') return ws.send(JSON.stringify({ type: 'pong' }));
      // Broadcast simple notifications
      wss.clients.forEach(client => {
        if (client.readyState === 1 && client !== ws) {
          client.send(JSON.stringify({ type: 'notification', message: msg.message, from: ip }));
        }
      });
    } catch {}
  });
  ws.send(JSON.stringify({ type: 'connected', message: 'Welcome to VOLT Motors' }));
});

// ─── Error Handler (must be last) ──────────────────
app.use(errorHandler);

// ─── Start ────────────────────────────────────────────
async function start() {
  await initDb();
  seedData();
}
start().catch(console.error);
