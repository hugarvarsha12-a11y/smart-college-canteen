
const express = require("express");
const session = require("express-session");
const fs = require("fs");
const path = require("path");
const QRCode = require("qrcode");

const app = express();
const PORT = process.env.PORT || 3000;

const ADMIN_USER = process.env.ADMIN_USER || "admin";
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "admin123";
const MERCHANT_UPI_ID = process.env.MERCHANT_UPI_ID || "merchant@upi";
const MERCHANT_NAME = process.env.MERCHANT_NAME || "College Canteen";

const DB_FILE = path.join(__dirname, "db.json");

app.set("trust proxy", 1);
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use(session({
  secret: process.env.SESSION_SECRET || "change-this-secret-before-production",
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 24 * 60 * 60 * 1000
  }
}));

// DATABASE
function loadDB() {
  try {
    return JSON.parse(fs.readFileSync(DB_FILE, "utf8"));
  } catch (error) {
    console.error("Database read error:", error);
    return { menu: [], orders: [], users: [] };
  }
}

function saveDB(db) {
  fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2));
}

function makeId() {
  return "ORD" + Date.now().toString(36).toUpperCase();
}

// AUTHENTICATION
function studentOnly(req, res, next) {
  if (!req.session.student) {
    return res.status(401).json({ error: "Please login as student" });
  }
  next();
}

function adminOnly(req, res, next) {
  if (!req.session.admin) {
    return res.status(401).json({ error: "Admin login required" });
  }
  next();
}

// STATIC FILES
app.use(express.static(__dirname));

// PAGE ROUTES
app.get("/", (req, res) => {
  res.redirect("/student");
});

app.get("/student", (req, res) => {
  res.sendFile(path.join(__dirname, "index.html"));
});

app.get("/admin", (req, res) => {
  res.sendFile(path.join(__dirname, "index.html"));
});

// CONFIG
app.get("/api/config", (req, res) => {
  res.json({
    merchantName: MERCHANT_NAME,
    merchantUpiId: MERCHANT_UPI_ID
  });
});

// MENU
app.get("/api/menu", (req, res) => {
  const db = loadDB();
  res.json(db.menu || []);
});

// STUDENT LOGIN
app.post("/api/student/login", (req, res) => {
  const { name, usn } = req.body;

  if (!name || !usn) {
    return res.status(400).json({ error: "Name and USN required" });
  }

  const student = {
    name: String(name).trim(),
    usn: String(usn).trim().toUpperCase()
  };

  req.session.student = student;

  const db = loadDB();
  db.users = db.users || [];

  if (!db.users.some(user => user.usn === student.usn)) {
    db.users.push(student);
    saveDB(db);
  }

  res.json({ success: true, student });
});

// CURRENT STUDENT
app.get("/api/student/me", (req, res) => {
  res.json({ student: req.session.student || null });
});

// ADMIN LOGIN
app.post("/api/admin/login", (req, res) => {
  const { username, password } = req.body;

  if (
    username !== ADMIN_USER ||
    password !== ADMIN_PASSWORD
  ) {
    return res.status(401).json({
      error: "Invalid admin username or password"
    });
  }

  req.session.admin = true;
  res.json({ success: true });
});

// CURRENT ADMIN
app.get("/api/admin/me", (req, res) => {
  res.json({ admin: !!req.session.admin });
});

// LOGOUT
app.post("/api/logout", (req, res) => {
  req.session.destroy(error => {
    if (error) {
      return res.status(500).json({ error: "Logout failed" });
    }

    res.clearCookie("connect.sid");
    res.json({ success: true });
  });
});

// CREATE ORDER
app.post("/api/orders", studentOnly, async (req, res) => {
  try {
    const db = loadDB();
    const requestedItems = req.body.items || [];
    const paymentMethod = req.body.paymentMethod || "cash";

    if (!requestedItems.length) {
      return res.status(400).json({ error: "Cart is empty" });
    }

    if (!["upi", "cash"].includes(paymentMethod)) {
      return res.status(400).json({ error: "Invalid payment method" });
    }

    const items = [];
    let total = 0;

    for (const requested of requestedItems) {
      const item = (db.menu || []).find(
        food => Number(food.id) === Number(requested.id)
      );

      const quantity = Number(requested.quantity);

      if (
        !item ||
        !item.available ||
        !Number.isInteger(quantity) ||
        quantity < 1 ||
        quantity > 50
      ) {
        return res.status(400).json({
          error: "Invalid food item or quantity"
        });
      }

      items.push({
        id: item.id,
        name: item.name,
        price: Number(item.price),
        quantity
      });

      total += Number(item.price) * quantity;
    }

    const order = {
      id: makeId(),
      studentName: req.session.student.name,
      studentUsn: req.session.student.usn,
      items,
      total,
      paymentMethod,
      paymentStatus: paymentMethod === "upi"
        ? "Awaiting UPI confirmation"
        : "Pay on collection",
      status: "Placed",
      createdAt: new Date().toISOString()
    };

    db.orders = db.orders || [];
    db.orders.unshift(order);
    saveDB(db);

    const pickupQr = await QRCode.toDataURL(order.id);

    let upiQr = null;

    if (paymentMethod === "upi") {
      const upiLink =
        "upi://pay?pa=" + encodeURIComponent(MERCHANT_UPI_ID) +
        "&pn=" + encodeURIComponent(MERCHANT_NAME) +
        "&am=" + encodeURIComponent(total.toFixed(2)) +
        "&cu=INR&tn=" + encodeURIComponent(order.id);

      upiQr = await QRCode.toDataURL(upiLink);
    }

    res.json({
      success: true,
      order,
      pickupQr,
      upiQr,
      merchantUpiId: MERCHANT_UPI_ID
    });

  } catch (error) {
    console.error("Order error:", error);
    res.status(500).json({ error: "Could not create order" });
  }
});

// STUDENT ORDER HISTORY
app.get("/api/orders/mine", studentOnly, (req, res) => {
  const db = loadDB();

  const orders = (db.orders || []).filter(
    order => order.studentUsn === req.session.student.usn
  );

  res.json(orders);
});

// ADMIN ALL ORDERS
app.get("/api/admin/orders", adminOnly, (req, res) => {
  const db = loadDB();
  res.json(db.orders || []);
});

// UPDATE ORDER STATUS
app.post("/api/admin/orders/:id/status", adminOnly, (req, res) => {
  const db = loadDB();

  const order = (db.orders || []).find(
    item => item.id === req.params.id
  );

  if (!order) {
    return res.status(404).json({ error: "Order not found" });
  }

  const allowed = [
    "Placed",
    "Accepted",
    "Preparing",
    "Ready for Collection",
    "Collected",
    "Rejected"
  ];

  if (!allowed.includes(req.body.status)) {
    return res.status(400).json({ error: "Invalid status" });
  }

  order.status = req.body.status;
  saveDB(db);

  res.json({ success: true, order });
});

// UPDATE PAYMENT STATUS
app.post("/api/admin/orders/:id/payment", adminOnly, (req, res) => {
  const db = loadDB();

  const order = (db.orders || []).find(
    item => item.id === req.params.id
  );

  if (!order) {
    return res.status(404).json({ error: "Order not found" });
  }

  const allowed = [
    "Awaiting UPI confirmation",
    "Paid",
    "Pay on collection",
    "Payment not received"
  ];

  if (!allowed.includes(req.body.paymentStatus)) {
    return res.status(400).json({ error: "Invalid payment status" });
  }

  order.paymentStatus = req.body.paymentStatus;
  saveDB(db);

  res.json({ success: true, order });
});

// SCAN PICKUP QR
app.post("/api/admin/scan", adminOnly, (req, res) => {
  const token = String(req.body.token || "").trim();

  if (!token) {
    return res.status(400).json({ error: "QR code is empty" });
  }

  const db = loadDB();

  const order = (db.orders || []).find(
    item => item.id === token
  );

  if (!order) {
    return res.status(404).json({ error: "Order not found" });
  }

  if (order.status === "Collected") {
    return res.status(400).json({
      error: "This order is already collected"
    });
  }

  if (order.status !== "Ready for Collection") {
    return res.status(400).json({
      error: "Order is not ready for collection yet"
    });
  }

  if (
    order.paymentMethod === "upi" &&
    order.paymentStatus !== "Paid"
  ) {
    return res.status(400).json({
      error: "Please verify payment before collection"
    });
  }

  order.status = "Collected";
  order.collectedAt = new Date().toISOString();

  saveDB(db);

  res.json({ success: true, order });
});

// API NOT FOUND
app.use("/api", (req, res) => {
  res.status(404).json({ error: "API route not found" });
});

// GENERAL ERROR HANDLER
app.use((error, req, res, next) => {
  console.error("Server error:", error);
  res.status(500).json({ error: "Internal server error" });
});

// START SERVER
app.listen(PORT, () => {
  console.log("Smart College Canteen running on port " + PORT);
});

