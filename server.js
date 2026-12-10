const express = require("express");
const session = require("express-session");
const fs = require("fs");
const path = require("path");
const QRCode = require("qrcode");

const app = express();
const PORT = process.env.PORT || 3000;
const ADMIN_USER = process.env.ADMIN_USER || "admin";
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "admin123";
const MERCHANT_UPI_ID = process.env.MERCHANT_UPI_ID || "canteen@example";
const MERCHANT_NAME = process.env.MERCHANT_NAME || "College Canteen";
const DB_FILE = path.join(__dirname, "data", "db.json");

app.use(express.json());
app.use(session({
  secret: process.env.SESSION_SECRET || "change-this-demo-secret",
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, sameSite: "lax", secure: false }
}));
app.use(express.static(path.join(__dirname, "public")));

const defaultMenu = [
  { id: 1, name: "Masala Dosa", category: "Breakfast", price: 40, emoji: "🥞", description: "Crispy dosa with potato masala", available: true },
  { id: 2, name: "Veg Sandwich", category: "Snacks", price: 35, emoji: "🥪", description: "Fresh vegetable sandwich", available: true },
  { id: 3, name: "Idli (2 pcs)", category: "Breakfast", price: 25, emoji: "🍘", description: "Soft idlis with chutney", available: true },
  { id: 4, name: "Veg Fried Rice", category: "Lunch", price: 60, emoji: "🍚", description: "Vegetable fried rice", available: true },
  { id: 5, name: "Samosa", category: "Snacks", price: 20, emoji: "🥟", description: "Crispy potato samosa", available: true },
  { id: 6, name: "Tea", category: "Drinks", price: 12, emoji: "☕", description: "Hot tea", available: true }
];

function loadDB() {
  if (!fs.existsSync(DB_FILE)) {
    fs.writeFileSync(DB_FILE, JSON.stringify({ menu: defaultMenu, orders: [], users: [] }, null, 2));
  }
  return JSON.parse(fs.readFileSync(DB_FILE, "utf8"));
}
function saveDB(db) {
  fs.mkdirSync(path.dirname(DB_FILE), { recursive: true });
  fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2));
}
function requireStudent(req, res, next) {
  if (!req.session.student) return res.status(401).json({ error: "Please login as a student." });
  next();
}
function requireAdmin(req, res, next) {
  if (!req.session.admin) return res.status(401).json({ error: "Admin login required." });
  next();
}
function safeOrder(order) {
  const { id, studentName, studentUsn, items, total, status, paymentMethod, paymentStatus, createdAt, qrToken } = order;
  return { id, studentName, studentUsn, items, total, status, paymentMethod, paymentStatus, createdAt, qrToken };
}

app.get("/api/menu", (req, res) => {
  const db = loadDB();
  res.json(db.menu);
});

app.post("/api/student/login", (req, res) => {
  const { name, usn } = req.body || {};
  if (!name || !usn || String(name).trim().length < 2 || String(usn).trim().length < 3) {
    return res.status(400).json({ error: "Enter your name and USN." });
  }
  req.session.student = { name: String(name).trim(), usn: String(usn).trim().toUpperCase() };
  res.json({ student: req.session.student });
});
app.get("/api/student/me", (req, res) => res.json({ student: req.session.student || null }));
app.post("/api/logout", (req, res) => {
  req.session.destroy(() => res.json({ ok: true }));
});

app.post("/api/orders", requireStudent, async (req, res) => {
  const { items, paymentMethod } = req.body || {};
  if (!Array.isArray(items) || !items.length) return res.status(400).json({ error: "Your cart is empty." });
  if (!["upi", "cash"].includes(paymentMethod)) return res.status(400).json({ error: "Choose a payment method." });

  const db = loadDB();
  const cleanItems = [];
  for (const requested of items) {
    const menuItem = db.menu.find(m => m.id === Number(requested.id) && m.available);
    const qty = Number(requested.quantity);
    if (!menuItem || !Number.isInteger(qty) || qty < 1 || qty > 20) {
      return res.status(400).json({ error: "One of the selected items is unavailable or has an invalid quantity." });
    }
    cleanItems.push({ id: menuItem.id, name: menuItem.name, price: menuItem.price, quantity: qty });
  }
  const total = cleanItems.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const id = "SC" + Date.now().toString().slice(-8) + Math.floor(Math.random() * 90 + 10);
  const order = {
    id, qrToken: id, studentName: req.session.student.name, studentUsn: req.session.student.usn,
    items: cleanItems, total, status: "Placed",
    paymentMethod, paymentStatus: paymentMethod === "cash" ? "Pay on collection" : "Awaiting UPI confirmation",
    createdAt: new Date().toISOString()
  };
  db.orders.unshift(order);
  saveDB(db);

  let upiQr = null;
  if (paymentMethod === "upi") {
    const params = new URLSearchParams({
      pa: MERCHANT_UPI_ID, pn: MERCHANT_NAME, am: total.toFixed(2),
      cu: "INR", tn: `Canteen order ${id}`
    });
    const upiLink = `upi://pay?${params.toString()}`;
    upiQr = await QRCode.toDataURL(upiLink);
  }
  const pickupQr = await QRCode.toDataURL(id);
  res.status(201).json({ order: safeOrder(order), pickupQr, upiQr, merchantUpiId: MERCHANT_UPI_ID });
});

app.get("/api/orders/mine", requireStudent, (req, res) => {
  const db = loadDB();
  res.json(db.orders.filter(o => o.studentUsn === req.session.student.usn).map(safeOrder));
});

app.post("/api/admin/login", (req, res) => {
  const { username, password } = req.body || {};
  if (username !== ADMIN_USER || password !== ADMIN_PASSWORD) {
    return res.status(401).json({ error: "Incorrect admin username or password." });
  }
  req.session.admin = true;
  res.json({ ok: true });
});
app.get("/api/admin/me", (req, res) => res.json({ admin: !!req.session.admin }));
app.get("/api/admin/orders", requireAdmin, (req, res) => {
  const db = loadDB();
  res.json(db.orders.map(safeOrder));
});
app.post("/api/admin/orders/:id/status", requireAdmin, (req, res) => {
  const allowed = ["Accepted", "Preparing", "Ready for Collection", "Collected", "Rejected"];
  const { status } = req.body || {};
  if (!allowed.includes(status)) return res.status(400).json({ error: "Invalid order status." });
  const db = loadDB();
  const order = db.orders.find(o => o.id === req.params.id);
  if (!order) return res.status(404).json({ error: "Order not found." });
  order.status = status;
  saveDB(db);
  res.json({ order: safeOrder(order) });
});
app.post("/api/admin/orders/:id/payment", requireAdmin, (req, res) => {
  const { paymentStatus } = req.body || {};
  if (!["Paid", "Pay on collection", "Payment not received"].includes(paymentStatus)) {
    return res.status(400).json({ error: "Invalid payment status." });
  }
  const db = loadDB();
  const order = db.orders.find(o => o.id === req.params.id);
  if (!order) return res.status(404).json({ error: "Order not found." });
  order.paymentStatus = paymentStatus;
  saveDB(db);
  res.json({ order: safeOrder(order) });
});
app.post("/api/admin/scan", requireAdmin, (req, res) => {
  const { token } = req.body || {};
  const db = loadDB();
  const order = db.orders.find(o => o.id === String(token || "").trim() || o.qrToken === String(token || "").trim());
  if (!order) return res.status(404).json({ error: "No order found for this QR code." });
  res.json({ order: safeOrder(order) });
});

app.get("/api/config", (req, res) => res.json({ merchantName: MERCHANT_NAME }));
app.get("*", (req, res) => res.sendFile(path.join(__dirname, "public", "index.html")));

app.listen(PORT, () => console.log(`Smart College Canteen running at http://localhost:${PORT}`));
