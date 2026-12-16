const express = require('express');
const session = require('express-session');
const bcrypt = require('bcrypt');
const path = require('path');
const pool = require('./db');

const app = express();

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(session({
  secret: 'super_secret_key_12345',
  resave: false,
  saveUninitialized: false,
  cookie: { maxAge: 1000 * 60 * 60 * 24 }
}));

app.use(express.static(path.join(__dirname, 'public')));
app.use('/img', express.static(path.join(__dirname, 'public/img')));

const auth = (req, res, next) => {
  if (!req.session.user) return res.status(401).json({ error: 'Не авторизован' });
  if (req.session.user.is_banned) return res.status(403).json({ error: 'Вы забанены' });
  next();
};
const admin = (req, res, next) => {
  if (!req.session.user || req.session.user.role !== 'admin') return res.status(403).json({ error: 'Доступ запрещён' });
  next();
};

// --- АУТЕНТИФИКАЦИЯ ---
app.post('/api/register', async (req, res) => {
  const { username, password, phone } = req.body;
  try {
    const hash = await bcrypt.hash(password, 10);
    const r = await pool.query(
      'INSERT INTO users (username, password_hash, phone) VALUES ($1,$2,$3) RETURNING id, username, role, phone',
      [username, hash, phone]
    );
    req.session.user = r.rows[0];
    res.json({ user: r.rows[0] });
  } catch (e) {
    console.error('REGISTER ERROR:', e);
    if (e.code === '23505') return res.status(400).json({ error: 'Имя занято' });
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

app.post('/api/login', async (req, res) => {
  const { username, password } = req.body;
  if (username === 'admin' && password === 'admin1234') {
    req.session.user = { id: 0, username: 'admin', role: 'admin', is_banned: false };
    return res.json({ user: req.session.user });
  }
  try {
    const r = await pool.query('SELECT * FROM users WHERE username = $1', [username]);
    if (r.rowCount === 0) return res.status(400).json({ error: 'Неверный логин или пароль' });
    const user = r.rows[0];
    if (user.is_banned) return res.status(403).json({ error: 'Аккаунт заблокирован' });
    const match = await bcrypt.compare(password, user.password_hash);
    if (!match) return res.status(400).json({ error: 'Неверный логин или пароль' });
    req.session.user = {
      id: user.id,
      username: user.username,
      role: user.role,
      is_banned: user.is_banned,
      phone: user.phone
    };
    res.json({ user: req.session.user });
  } catch (e) {
    console.error('LOGIN ERROR:', e);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

app.get('/api/me', async (req, res) => {
  if (!req.session.user) return res.json({ user: null });
  try {
    if (req.session.user.role !== 'admin' && !req.session.user.phone) {
      const r = await pool.query('SELECT phone FROM users WHERE id = $1', [req.session.user.id]);
      if (r.rowCount > 0) req.session.user.phone = r.rows[0].phone;
    }
  } catch (e) { console.error('ME ERROR:', e); }
  res.json({ user: req.session.user });
});

app.post('/api/logout', (req, res) => { req.session.destroy(); res.json({ ok: true }); });

// --- ТОВАРЫ ---
app.get('/api/products', async (req, res) => {
  try {
    const r = await pool.query('SELECT d.*, c.slug as category_slug FROM dishes d JOIN categories c ON d.category_id = c.id');
    res.json(r.rows);
  } catch (e) {
    console.error('PRODUCTS ERROR:', e);
    res.status(500).json({ error: 'Ошибка БД' });
  }
});

// --- КОРЗИНА ---
app.get('/api/cart', (req, res) => res.json(req.session.cart || []));

app.post('/api/cart', auth, async (req, res) => {
  const { productId } = req.body;
  try {
    const p = await pool.query('SELECT d.*, c.slug as category_slug FROM dishes d JOIN categories c ON d.category_id = c.id WHERE d.id = $1', [productId]);
    if (p.rowCount === 0) return res.status(404).json({ error: 'Товар не найден' });
    const dish = p.rows[0];
    req.session.cart = req.session.cart || [];
    const item = req.session.cart.find(x => x.id === dish.id);
    const maxQty = dish.category_slug === 'khinkali' ? 100 : 30;
    if (item) {
      if (item.quantity >= maxQty) return res.status(400).json({ error: `Максимум ${maxQty} шт.` });
      item.quantity++;
    } else {
      req.session.cart.push({ id: dish.id, title: dish.title, price: dish.price, image: dish.image, quantity: 1 });
    }
    res.json(req.session.cart);
  } catch (e) {
    console.error('CART ADD ERROR:', e);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

app.patch('/api/cart/:id', auth, (req, res) => {
  const id = Number(req.params.id);
  const item = (req.session.cart || []).find(x => x.id === id);
  if (item) item.quantity = req.body.quantity;
  res.json(req.session.cart);
});

app.delete('/api/cart/:id', auth, (req, res) => {
  req.session.cart = (req.session.cart || []).filter(x => x.id !== Number(req.params.id));
  res.json(req.session.cart);
});

// --- ЗАКАЗЫ ---
app.post('/api/orders', auth, async (req, res) => {
  const { deliveryType, phone, address, comment, paymentMethod, cardNumber, cardExpiry, cardCvv } = req.body;
  const cart = req.session.cart || [];
  if (!cart.length) return res.status(400).json({ error: 'Корзина пуста' });
  try {
    const total = cart.reduce((s, x) => s + x.price * x.quantity, 0);
    const finalPhone = phone || req.session.user.phone || '+7 000 000-00-00';
    const r = await pool.query(
      `INSERT INTO orders 
      (user_id, total, delivery_type, phone, address, comment, payment_method, card_number, card_expiry, card_cvv, is_delivered) 
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10, false) RETURNING id`,
      [req.session.user.id, total, deliveryType, finalPhone, address, comment, paymentMethod || 'cash', cardNumber || null, cardExpiry || null, cardCvv || null]
    );
    const orderId = r.rows[0].id;
    for (const item of cart) {
      await pool.query('INSERT INTO order_items (order_id, dish_id, title, price, quantity) VALUES ($1,$2,$3,$4,$5)', [orderId, item.id, item.title, item.price, item.quantity]);
    }
    req.session.cart = [];
    res.json({ orderId });
  } catch (e) {
    console.error('ORDER ERROR:', e);
    res.status(500).json({ error: 'Ошибка оформления' });
  }
});

app.get('/api/orders', auth, async (req, res) => {
  try {
    const r = await pool.query('SELECT * FROM orders WHERE user_id = $1 ORDER BY id DESC', [req.session.user.id]);
    const orders = r.rows;
    for (const o of orders) {
      const items = await pool.query('SELECT * FROM order_items WHERE order_id = $1', [o.id]);
      o.items = items.rows;
      if (o.ready_at) {
        const readyTime = new Date(o.ready_at).getTime();
        const now = new Date().getTime();
        if (readyTime < now && !['completed', 'cancelled'].includes(o.status) && !o.is_delivered) {
          o.is_late = true;
        }
      }
    }
    res.json(orders);
  } catch (e) {
    console.error('ORDERS GET ERROR:', e);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

app.patch('/api/orders/:id/delivery', auth, async (req, res) => {
  try {
    const { isDelivered, gift } = req.body;
    await pool.query(
      'UPDATE orders SET is_delivered = $1, gift_choice = $2 WHERE id = $3 AND user_id = $4',
      [isDelivered, gift || null, req.params.id, req.session.user.id]
    );
    res.json({ ok: true });
  } catch (e) {
    console.error('DELIVERY ERROR:', e);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

app.post('/api/orders/:id/pay', auth, async (req, res) => {
  try {
    const orderId = req.params.id;
    const userId = req.session.user.id;
    const ord = await pool.query('SELECT * FROM orders WHERE id = $1 AND user_id = $2', [orderId, userId]);
    if (ord.rowCount === 0) return res.status(404).json({ error: 'Заказ не найден' });
    const order = ord.rows[0];
    if (order.is_paid) return res.status(400).json({ error: 'Заказ уже оплачен' });
    await pool.query('UPDATE orders SET is_paid = true WHERE id = $1', [orderId]);
    await pool.query(
      'INSERT INTO receipts (order_id, user_id, username, total, payment_method) VALUES ($1,$2,$3,$4,$5)',
      [orderId, userId, req.session.user.username, order.total, order.payment_method]
    );
    res.json({ ok: true });
  } catch (e) {
    console.error('PAY ERROR:', e);
    res.status(500).json({ error: 'Ошибка оплаты' });
  }
});

app.get('/api/receipts', auth, async (req, res) => {
  try {
    const r = await pool.query('SELECT * FROM receipts WHERE user_id = $1 ORDER BY id DESC', [req.session.user.id]);
    res.json(r.rows);
  } catch (e) {
    console.error('RECEIPTS GET ERROR:', e);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// --- ОТЗЫВЫ ---
app.get('/api/reviews', async (req, res) => {
  try {
    const r = await pool.query("SELECT * FROM reviews WHERE status = 'published' ORDER BY id DESC");
    res.json(r.rows);
  } catch (e) {
    console.error('REVIEWS GET ERROR:', e);
    res.json([]);
  }
});

app.post('/api/reviews', auth, async (req, res) => {
  const { rating, body } = req.body;
  try {
    await pool.query('INSERT INTO reviews (user_id, username, rating, body) VALUES ($1,$2,$3,$4)', [req.session.user.id, req.session.user.username, rating, body]);
    res.json({ ok: true });
  } catch (e) {
    console.error('REVIEW POST ERROR:', e);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

// --- АДМИНКА ---
app.get('/api/admin/stats', admin, async (req, res) => {
  try {
    const orders = await pool.query("SELECT COUNT(*) FROM orders WHERE status = 'new'");
    const users = await pool.query("SELECT COUNT(*) FROM users");
    const reviews = await pool.query("SELECT COUNT(*) FROM reviews WHERE status = 'pending'");
    res.json({ newOrders: orders.rows[0].count, users: users.rows[0].count, pendingReviews: reviews.rows[0].count });
  } catch (e) {
    console.error('STATS ERROR:', e);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

app.get('/api/admin/orders', admin, async (req, res) => {
  try {
    const r = await pool.query('SELECT o.*, u.username FROM orders o JOIN users u ON o.user_id = u.id ORDER BY o.id DESC');
    const orders = r.rows;
    for (const o of orders) {
      const items = await pool.query('SELECT * FROM order_items WHERE order_id = $1', [o.id]);
      o.items = items.rows;
    }
    res.json(orders);
  } catch (e) {
    console.error('ADMIN ORDERS ERROR:', e);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

app.patch('/api/admin/orders/:id', admin, async (req, res) => {
  const { status, readyMinutes } = req.body;
  let ready_at = null;
  if (status === 'accepted' || status === 'cooking') {
    ready_at = new Date(Date.now() + readyMinutes * 60000);
  }
  try {
    await pool.query('UPDATE orders SET status = $1, ready_at = $2 WHERE id = $3', [status, ready_at, req.params.id]);
    res.json({ ok: true });
  } catch (e) {
    console.error('ADMIN ORDER PATCH ERROR:', e);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

app.delete('/api/admin/orders/:id', admin, async (req, res) => {
  try {
    await pool.query('DELETE FROM order_items WHERE order_id = $1', [req.params.id]);
    await pool.query('DELETE FROM orders WHERE id = $1', [req.params.id]);
    res.json({ ok: true });
  } catch (e) {
    console.error('ADMIN ORDER DELETE ERROR:', e);
    res.status(500).json({ error: 'Ошибка удаления' });
  }
});

app.get('/api/admin/reviews', admin, async (req, res) => {
  try {
    const r = await pool.query('SELECT * FROM reviews ORDER BY id DESC');
    res.json(r.rows);
  } catch (e) {
    console.error('ADMIN REVIEWS ERROR:', e);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

app.patch('/api/admin/reviews/:id', admin, async (req, res) => {
  try {
    await pool.query('UPDATE reviews SET status = $1 WHERE id = $2', [req.body.status, req.params.id]);
    res.json({ ok: true });
  } catch (e) {
    console.error('ADMIN REVIEW PATCH ERROR:', e);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

app.delete('/api/admin/reviews/:id', admin, async (req, res) => {
  try {
    await pool.query('DELETE FROM reviews WHERE id = $1', [req.params.id]);
    res.json({ ok: true });
  } catch (e) {
    console.error('ADMIN REVIEW DELETE ERROR:', e);
    res.status(500).json({ error: 'Ошибка удаления' });
  }
});

app.get('/api/admin/users', admin, async (req, res) => {
  try {
    const r = await pool.query('SELECT id, username, phone, is_banned, created_at FROM users ORDER BY id DESC');
    res.json(r.rows);
  } catch (e) {
    console.error('ADMIN USERS ERROR:', e);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

app.patch('/api/admin/users/:id/ban', admin, async (req, res) => {
  try {
    await pool.query('UPDATE users SET is_banned = $1 WHERE id = $2', [req.body.banned, req.params.id]);
    res.json({ ok: true });
  } catch (e) {
    console.error('ADMIN BAN ERROR:', e);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

app.get('/api/admin/receipts', admin, async (req, res) => {
  try {
    const r = await pool.query('SELECT * FROM receipts ORDER BY id DESC');
    res.json(r.rows);
  } catch (e) {
    console.error('ADMIN RECEIPTS ERROR:', e);
    res.status(500).json({ error: 'Ошибка сервера' });
  }
});

app.delete('/api/admin/receipts/:id', admin, async (req, res) => {
  try {
    await pool.query('DELETE FROM receipts WHERE id = $1', [req.params.id]);
    res.json({ ok: true });
  } catch (e) {
    console.error('ADMIN RECEIPT DELETE ERROR:', e);
    res.status(500).json({ error: 'Ошибка удаления' });
  }
});

// --- МАРШРУТЫ СТРАНИЦ ---
app.get('/', (req, res) => res.sendFile(path.join(__dirname, 'public/main.html')));
app.get('/auth', (req, res) => res.sendFile(path.join(__dirname, 'public/auth.html')));
app.get('/admin', (req, res) => res.sendFile(path.join(__dirname, 'public/admin.html')));
app.get('/checkout', (req, res) => res.sendFile(path.join(__dirname, 'public/checkout.html')));
app.get('/profile', (req, res) => res.sendFile(path.join(__dirname, 'public/profile.html')));

const PORT = process.env.PORT || 3000;
app.listen(PORT, '0.0.0.0', () => console.log(`✅ Сервер: http://localhost:${PORT}`));