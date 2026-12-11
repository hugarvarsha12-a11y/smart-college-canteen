
const $ = id => document.getElementById(id);

let menu = [];
let cart = {};
let currentStudent = null;
let scanner = null;
let toastTimer = null;

// SEPARATE STUDENT AND ADMIN PAGES
const currentPath = window.location.pathname.replace(/\/$/, "") || "/";
const isAdminPage = currentPath === "/admin";

function setupPages() {
  const studentView = $("studentView");
  const adminView = $("adminView");

  if (studentView) studentView.hidden = isAdminPage;
  if (adminView) adminView.hidden = !isAdminPage;

  document.querySelectorAll(".nav-btn").forEach(link => {
    const href = link.getAttribute("href");
    link.classList.toggle(
      "active",
      href === (isAdminPage ? "/admin" : "/student")
    );
  });
}

async function api(url, options = {}) {
  const response = await fetch(url, {
    credentials: "same-origin",
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {})
    },
    ...options
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.error || "Something went wrong");
  }

  return data;
}

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[char]);
}

function money(value) {
  return "₹" + Number(value || 0).toFixed(2);
}

function showToast(message) {
  const toast = $("toast");
  if (!toast) return;

  toast.textContent = message;
  toast.classList.add("show");

  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.classList.remove("show");
  }, 3000);
}

// LOAD FOOD MENU
async function loadMenu() {
  try {
    menu = await api("/api/menu");
    renderMenu();
  } catch (error) {
    console.error(error);
    showToast("Menu loading failed: " + error.message);
  }
}

// DISPLAY FOOD
function renderMenu() {
  const grid = $("menuGrid");
  if (!grid) return;

  if (!menu.length) {
    grid.innerHTML = "<p>No food items available.</p>";
    return;
  }

  grid.innerHTML = menu
    .filter(item => item.available)
    .map(item => `
      <article class="food-card">
        <img
          src="${escapeHTML(item.image || "")}"
          alt="${escapeHTML(item.name)}"
          loading="lazy"
          onerror="this.style.display='none'; this.nextElementSibling.style.display='block';"
        >
        <div class="food-fallback" style="display:none;font-size:45px;text-align:center;padding:35px;">
          ${escapeHTML(item.emoji || "🍽️")}
        </div>
        <div class="food-info">
          <span class="food-category">${escapeHTML(item.category)}</span>
          <h3>${escapeHTML(item.name)}</h3>
          <p>${escapeHTML(item.description)}</p>
          <div class="food-bottom">
            <b>${money(item.price)}</b>
            <button class="primary" onclick="addToCart(${Number(item.id)})">
              Add to Cart
            </button>
          </div>
        </div>
      </article>
    `).join("");
}

// ADD TO CART
function addToCart(id) {
  const item = menu.find(food => food.id === id);
  if (!item) return;

  if (!cart[id]) cart[id] = 0;

  cart[id]++;
  renderCart();
  showToast(item.name + " added to cart");
}

// CHANGE QUANTITY
function changeQuantity(id, amount) {
  if (!cart[id]) return;

  cart[id] += amount;

  if (cart[id] <= 0) {
    delete cart[id];
  }

  renderCart();
}

// DISPLAY CART
function renderCart() {
  const cartItems = $("cartItems");
  if (!cartItems) return;

  const ids = Object.keys(cart);
  let total = 0;
  let count = 0;

  if (!ids.length) {
    cartItems.innerHTML = '<p class="muted">Your cart is empty.</p>';
  } else {
    cartItems.innerHTML = ids.map(id => {
      const item = menu.find(food => food.id === Number(id));
      if (!item) return "";

      const quantity = cart[id];
      const subtotal = item.price * quantity;

      total += subtotal;
      count += quantity;

      return `
        <div class="cart-item">
          <div>
            <b>${escapeHTML(item.name)}</b>
            <small>${money(item.price)} × ${quantity}</small>
          </div>
          <div class="quantity-controls">
            <button onclick="changeQuantity(${Number(id)}, -1)">−</button>
            <span>${quantity}</span>
            <button onclick="changeQuantity(${Number(id)}, 1)">+</button>
          </div>
          <b>${money(subtotal)}</b>
        </div>
      `;
    }).join("");
  }

  $("cartCount").textContent = count;
  $("cartTotal").textContent = money(total);
  $("checkoutBtn").disabled = count === 0;
}

// STUDENT LOGIN
$("loginForm").addEventListener("submit", async event => {
  event.preventDefault();

  const name = $("studentName").value.trim();
  const usn = $("studentUsn").value.trim();

  try {
    const result = await api("/api/student/login", {
      method: "POST",
      body: JSON.stringify({ name, usn })
    });

    currentStudent = result.student;
    showStudentApp();
    showToast("Login successful!");
  } catch (error) {
    showToast(error.message);
  }
});

function showStudentApp() {
  $("studentLogin").hidden = true;
  $("studentApp").hidden = false;

  $("welcomeText").textContent =
    "Welcome, " + currentStudent.name;

  renderCart();
}

// CHECK STUDENT SESSION
async function checkStudent() {
  try {
    const result = await api("/api/student/me");

    if (result.student) {
      currentStudent = result.student;
      showStudentApp();
    }
  } catch (error) {
    console.error(error);
  }
}

// STUDENT LOGOUT
$("studentLogout").addEventListener("click", async () => {
  try {
    await api("/api/logout", { method: "POST" });

    currentStudent = null;
    cart = {};

    $("studentApp").hidden = true;
    $("studentLogin").hidden = false;
    $("studentName").value = "";
    $("studentUsn").value = "";

    renderCart();
    showToast("Logged out");
  } catch (error) {
    showToast(error.message);
  }
});

// OPEN PAYMENT
$("checkoutBtn").addEventListener("click", () => {
  $("paymentModal").hidden = false;
});

$("closePayment").addEventListener("click", () => {
  $("paymentModal").hidden = true;
});

// PLACE ORDER
$("placeOrderBtn").addEventListener("click", async () => {
  const selectedPayment = document.querySelector(
    'input[name="payment"]:checked'
  );

  if (!selectedPayment) {
    showToast("Please select a payment method");
    return;
  }

  const paymentMethod = selectedPayment.value;

  const items = Object.entries(cart).map(([id, quantity]) => ({
    id: Number(id),
    quantity
  }));

  if (!items.length) {
    showToast("Your cart is empty");
    return;
  }

  const button = $("placeOrderBtn");
  button.disabled = true;
  button.textContent = "Please wait...";

  try {
    const result = await api("/api/orders", {
      method: "POST",
      body: JSON.stringify({ items, paymentMethod })
    });

    cart = {};
    renderCart();

    $("paymentModal").hidden = true;

    $("successMessage").textContent =
      "Order ID: " + result.order.id +
      " | Total: " + money(result.order.total);

    $("pickupQr").src = result.pickupQr;

    if (result.upiQr) {
      $("upiPaymentArea").innerHTML = `
        <h3>UPI Payment QR</h3>
        <img src="${result.upiQr}" class="qr-image" alt="UPI payment QR">
        <p class="tiny muted">
          UPI ID: ${escapeHTML(result.merchantUpiId)}
        </p>
        <p class="tiny muted">
          Payment must be verified by canteen staff.
        </p>
      `;
    } else {
      $("upiPaymentArea").innerHTML =
        "<p>Pay cash at the canteen counter.</p>";
    }

    $("successModal").hidden = false;
    showToast("Order placed successfully!");

  } catch (error) {
    showToast(error.message);
  } finally {
    button.disabled = false;
    button.textContent = "Place order";
  }
});

// CLOSE SUCCESS
function closeSuccess() {
  $("successModal").hidden = true;
}

$("closeSuccess").addEventListener("click", closeSuccess);
$("doneSuccess").addEventListener("click", closeSuccess);

// MY ORDERS
$("myOrdersBtn").addEventListener("click", loadMyOrders);

async function loadMyOrders() {
  try {
    const orders = await api("/api/orders/mine");

    $("ordersSection").hidden = false;

    if (!orders.length) {
      $("myOrders").innerHTML =
        '<p class="muted">No orders yet.</p>';
      return;
    }

    $("myOrders").innerHTML = orders.map(order => `
      <div class="order-card">
        <h3>Order ${escapeHTML(order.id)}</h3>
        <p>Status: <b>${escapeHTML(order.status)}</b></p>
        <p>Payment: ${escapeHTML(order.paymentStatus)}</p>
        <p>Total: <b>${money(order.total)}</b></p>
        <p>${order.items.map(item =>
          escapeHTML(item.name) + " × " + item.quantity
        ).join(", ")}</p>
      </div>
    `).join("");

  } catch (error) {
    showToast(error.message);
  }
}

$("closeOrders").addEventListener("click", () => {
  $("ordersSection").hidden = true;
});

// ADMIN LOGIN
$("adminLoginForm").addEventListener("submit", async event => {
  event.preventDefault();

  try {
    await api("/api/admin/login", {
      method: "POST",
      body: JSON.stringify({
        username: $("adminUsername").value,
        password: $("adminPassword").value
      })
    });

    $("adminLogin").hidden = true;
    $("adminApp").hidden = false;

    await loadAdminOrders();
    showToast("Admin login successful");

  } catch (error) {
    showToast(error.message);
  }
});

// CHECK ADMIN SESSION
async function checkAdmin() {
  try {
    const result = await api("/api/admin/me");

    if (result.admin) {
      $("adminLogin").hidden = true;
      $("adminApp").hidden = false;
      await loadAdminOrders();
    } else {
      $("adminLogin").hidden = false;
      $("adminApp").hidden = true;
    }

  } catch (error) {
    $("adminLogin").hidden = false;
    $("adminApp").hidden = true;
    console.error(error);
  }
}

// ADMIN LOGOUT
$("adminLogout").addEventListener("click", async () => {
  try {
    await api("/api/logout", { method: "POST" });

    $("adminLogin").hidden = false;
    $("adminApp").hidden = true;

    showToast("Admin logged out");

  } catch (error) {
    showToast(error.message);
  }
});

// LOAD ADMIN ORDERS
$("refreshOrders").addEventListener("click", loadAdminOrders);

async function loadAdminOrders() {
  try {
    const orders = await api("/api/admin/orders");
    renderAdminOrders(orders);
  } catch (error) {
    showToast(error.message);
  }
}

// DISPLAY ADMIN DASHBOARD
function renderAdminOrders(orders) {
  const container = $("adminOrders");

  const totalOrders = orders.length;

  const pending = orders.filter(
    order => order.status === "Placed"
  ).length;

  const collected = orders.filter(
    order => order.status === "Collected"
  ).length;

  $("stats").innerHTML = `
    <div class="stat-card">
      <h3>${totalOrders}</h3>
      <p>Total Orders</p>
    </div>
    <div class="stat-card">
      <h3>${pending}</h3>
      <p>New Orders</p>
    </div>
    <div class="stat-card">
      <h3>${collected}</h3>
      <p>Collected</p>
    </div>
  `;

  if (!orders.length) {
    container.innerHTML =
      '<p class="muted">No orders received yet.</p>';
    return;
  }

  container.innerHTML = orders.map(order => `
    <div class="order-card">
      <h3>${escapeHTML(order.id)}</h3>

      <p>
        Student: ${escapeHTML(order.studentName)}
        (${escapeHTML(order.studentUsn)})
      </p>

      <p>
        Items:
        ${order.items.map(item =>
          escapeHTML(item.name) + " × " + item.quantity
        ).join(", ")}
      </p>

      <p>Total: <b>${money(order.total)}</b></p>

      <p>Order status: <b>${escapeHTML(order.status)}</b></p>
      <p>Payment: <b>${escapeHTML(order.paymentStatus)}</b></p>

      <label>Update order status</label>
      <select onchange="updateOrderStatus('${escapeHTML(order.id)}', this.value)">
        ${[
          "Placed",
          "Accepted",
          "Preparing",
          "Ready for Collection",
          "Collected",
          "Rejected"
        ].map(status => `
          <option value="${status}" ${order.status === status ? "selected" : ""}>
            ${status}
          </option>
        `).join("")}
      </select>

      <label>Update payment</label>
      <select onchange="updatePayment('${escapeHTML(order.id)}', this.value)">
        ${[
          "Awaiting UPI confirmation",
          "Paid",
          "Pay on collection",
          "Payment not received"
        ].map(status => `
          <option value="${status}" ${order.paymentStatus === status ? "selected" : ""}>
            ${status}
          </option>
        `).join("")}
      </select>
    </div>
  `).join("");
}

// UPDATE ORDER STATUS
async function updateOrderStatus(id, status) {
  try {
    await api("/api/admin/orders/" + encodeURIComponent(id) + "/status", {
      method: "POST",
      body: JSON.stringify({ status })
    });

    showToast("Order status updated");
    await loadAdminOrders();

  } catch (error) {
    showToast(error.message);
  }
}

// UPDATE PAYMENT STATUS
async function updatePayment(id, paymentStatus) {
  try {
    await api("/api/admin/orders/" + encodeURIComponent(id) + "/payment", {
      method: "POST",
      body: JSON.stringify({ paymentStatus })
    });

    showToast("Payment status updated");
    await loadAdminOrders();

  } catch (error) {
    showToast(error.message);
  }
}

// QR SCANNER
$("scanToggle").addEventListener("click", async () => {
  $("scannerPanel").hidden = false;
  $("scanResult").textContent = "";

  if (!window.Html5Qrcode) {
    showToast("QR scanner library could not load");
    return;
  }

  try {
    scanner = new Html5Qrcode("reader");

    await scanner.start(
      { facingMode: "environment" },
      { fps: 10, qrbox: { width: 220, height: 220 } },
      async decodedText => {
        await stopScanner();
        await scanOrder(decodedText);
      },
      () => {}
    );

  } catch (error) {
    showToast("Camera unavailable. Enter order ID manually.");
  }
});

async function stopScanner() {
  if (scanner) {
    try {
      await scanner.stop();
      await scanner.clear();
    } catch (error) {
      console.log(error);
    }

    scanner = null;
  }
}

$("stopScanner").addEventListener("click", async () => {
  await stopScanner();
  $("scannerPanel").hidden = true;
});

// SCAN ORDER
async function scanOrder(token) {
  try {
    const result = await api("/api/admin/scan", {
      method: "POST",
      body: JSON.stringify({ token })
    });

    const order = result.order;

    $("scanResult").innerHTML = `
      <div class="order-card">
        <h3>Order Found!</h3>
        <p>Order ID: ${escapeHTML(order.id)}</p>
        <p>Student: ${escapeHTML(order.studentName)}</p>
        <p>Status: ${escapeHTML(order.status)}</p>
        <p>Payment: ${escapeHTML(order.paymentStatus)}</p>
      </div>
    `;

    showToast("Order found");

  } catch (error) {
    $("scanResult").textContent = error.message;
    showToast(error.message);
  }
}

// MANUAL ORDER ID SEARCH
$("manualScanForm").addEventListener("submit", async event => {
  event.preventDefault();

  const token = $("manualToken").value.trim();

  if (!token) {
    showToast("Enter order ID");
    return;
  }

  await scanOrder(token);
});

// START APPLICATION
async function startApp() {
  setupPages();

  if (isAdminPage) {
    await checkAdmin();
  } else {
    await loadMenu();
    await checkStudent();
  }
}

startApp();


