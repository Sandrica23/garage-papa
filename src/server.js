const path = require('node:path');
const http = require('node:http');
const crypto = require('node:crypto');
const express = require('express');
const session = require('express-session');
const multer = require('multer');
const { Server } = require('socket.io');
const db = require('./db');

for (const name of ['DB_PASSWORD', 'ADMIN_PASSWORD', 'SESSION_SECRET']) {
  if (!process.env[name]) throw new Error(`Variable manquante : ${name}`);
}

const app = express();
const server = http.createServer(app);
const io = new Server(server);
const root = path.join(__dirname, '..');

const sessions = session({
  secret: process.env.SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: 'lax', secure: process.env.HTTPS === '1' },
});

app.set('trust proxy', 1);
app.set('view engine', 'ejs');
app.set('views', path.join(root, 'views'));
app.use(express.static(path.join(root, 'public')));
app.use('/uploads', express.static(path.join(root, 'uploads')));
app.use(express.urlencoded({ extended: false }));
app.use(sessions);
io.engine.use(sessions);

// ---------- Pages publiques ----------
async function counts() {
  const [[c]] = await db.query(`
    SELECT COALESCE(SUM(status <> 'vendue'), 0) AS stock,
           COALESCE(SUM(status = 'disponible' AND offer IN ('location','les_deux')), 0) AS louer,
           COALESCE(SUM(status = 'disponible' AND offer IN ('vente','les_deux')), 0) AS vendre
    FROM cars`);
  return c;
}

app.get('/', async (req, res) => {
  const [cars] = await db.query("SELECT * FROM cars WHERE status <> 'vendue' ORDER BY created_at DESC");
  res.render('cars', { title: 'Toutes nos voitures', cars, counts: await counts() });
});

app.get('/location', async (req, res) => {
  const [cars] = await db.query(
    "SELECT * FROM cars WHERE status = 'disponible' AND offer IN ('location','les_deux')");
  res.render('cars', { title: 'Disponibles à la location', cars, counts: await counts() });
});

// ---------- Messagerie ----------
app.get('/contact', (req, res) => {
  res.render('chat', { conversationId: req.session.conversationId || null, admin: false });
});

app.post('/contact', async (req, res) => {
  const name = String(req.body.name || '').trim().slice(0, 80);
  const contact = String(req.body.contact || '').trim().slice(0, 120);
  if (!name || !contact) return res.redirect('/contact');
  const [r] = await db.execute(
    'INSERT INTO conversations (client_name, client_contact) VALUES (?, ?)', [name, contact]);
  req.session.conversationId = r.insertId;
  res.redirect('/contact');
});

// ---------- Espace de papa ----------
const hash = (s) => crypto.createHash('sha256').update(s).digest();
let failures = 0;
setInterval(() => { failures = 0; }, 15 * 60 * 1000).unref();

app.get('/admin/login', (req, res) => res.render('login'));

app.post('/admin/login', (req, res, next) => {
  if (failures >= 10) return res.status(429).send('Trop d’essais. Réessayez dans 15 minutes.');
  const ok = crypto.timingSafeEqual(
    hash(String(req.body.password || '')), hash(process.env.ADMIN_PASSWORD));
  if (!ok) { failures++; return res.redirect('/admin/login'); }
  req.session.regenerate((err) => {
    if (err) return next(err);
    req.session.admin = true;
    res.redirect('/admin');
  });
});

const onlyPapa = (req, res, next) =>
  req.session.admin ? next() : res.redirect('/admin/login');

const upload = multer({
  storage: multer.diskStorage({
    destination: path.join(root, 'uploads'),
    filename: (req, file, cb) => {
      const ext = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' }[file.mimetype];
      cb(null, crypto.randomUUID() + ext);
    },
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) =>
    cb(null, ['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)),
});

app.get('/admin', onlyPapa, async (req, res) => {
  const [cars] = await db.query('SELECT * FROM cars ORDER BY created_at DESC');
  const [conversations] = await db.query('SELECT * FROM conversations ORDER BY id DESC');
  res.render('admin', { cars, conversations });
});

app.post('/admin/cars', onlyPapa, upload.single('photo'), async (req, res) => {
  const b = req.body;
  await db.execute(
    `INSERT INTO cars (brand, model, year, mileage, state, offer, price_sale, price_day, photo)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [b.brand, b.model, b.year, b.mileage, b.state, b.offer,
      b.price_sale || null, b.price_day || null, req.file ? req.file.filename : null]);
  res.redirect('/admin');
});

app.post('/admin/cars/:id/status', onlyPapa, async (req, res) => {
  await db.execute('UPDATE cars SET status = ? WHERE id = ?', [req.body.status, req.params.id]);
  res.redirect('/admin');
});

app.get('/admin/chat/:id', onlyPapa, (req, res) => {
  res.render('chat', { conversationId: Number(req.params.id), admin: true });
});

// ---------- Discussion en direct ----------
io.on('connection', (socket) => {
  const s = socket.request.session;
  let room = null;
  let sender = null;

  socket.on('join', async (id) => {
    const admin = s.admin === true && Number.isInteger(id);
    const target = admin ? id : s.conversationId;
    if (!target) return;
    room = target;
    sender = admin ? 'papa' : 'client';
    socket.join(`conv-${room}`);
    try {
      const [history] = await db.execute(
        'SELECT sender, body FROM messages WHERE conversation_id = ? ORDER BY id', [room]);
      socket.emit('history', history);
    } catch (err) { console.error(err); }
  });

  socket.on('message', async (text) => {
    const body = String(text || '').trim().slice(0, 1000);
    if (!room || !body) return;
    try {
      await db.execute(
        'INSERT INTO messages (conversation_id, sender, body) VALUES (?, ?, ?)', [room, sender, body]);
      io.to(`conv-${room}`).emit('message', { sender, body });
    } catch (err) { console.error(err); }
  });
});

server.listen(3000, () => console.log('Site prêt : http://localhost:3000'));
