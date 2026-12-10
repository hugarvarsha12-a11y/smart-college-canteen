const $ = (id) => document.getElementById(id);
let cart = {};
let currentStudent = null;
let scanner = null;
let lastCreatedOrder = null;

function toast(message) {
  $("toast").textContent = message;
  $("toast").classList.add("show");
  setTimeout(() => $("toast").classList.remove("show"), 2600);
}
async function api(url, options = {}) {
  const response = await fetch(url, {
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    credentials: "same-origin", ...options
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Something went wrong.");
  return data;
}
function showView(view) {
  $("studentView").hidden = view !== "student";
  $("adminView").hidden = view !== "admin";
  document.querySelectorAll(".nav-btn").forEach(b => b.classList.toggle("active", b.dataset.view === view));
}
document.querySelectorAll(".nav-btn").forEach(b => b.addEventListener("click", () => showView(b.dataset.view)));

async function checkStudent() {
  const data = await api("/api/student/me");
  currentStudent = data.student;
  $("studentLogin").hidden = !!currentStudent;
  $("studentApp").hidden = !currentStudent;
  if (currentStudent) {
    $("welcomeText").textContent = `Hello, ${currentStudent.name}!`;
    await renderMenu();
    await loadMyOrders();
  }
}
$("loginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    await api("/api/student/login", { method: "POST", body: JSON.stringify({ name: $("studentName").value, usn: $("studentUsn").value }) });
    cart = {};
    await checkStudent();
    toast("Welcome! You can now order food.");
  } catch (err) { toast(err.message); }
});
$("studentLogout").addEventListener("click", async () => {
  await api("/api/logout", { method: "POST" }); currentStudent = null; cart = {}; await checkStudent();
});

async function renderMenu() {
  const menu = await api("/api/menu");
  $("menuGrid").innerHTML = menu.map(item => `
    <article class="food-card">
      <div class="food-emoji">${item.emoji}</div><div class="food-info">
        <h3>${escapeHtml(item.name)}</h3><p>${escapeHtml(item.description)}</p>
        <div class="food-bottom"><b>₹${item.price}</b><button class="add-btn" data-add="${item.id}" ${!item.available ? "disabled" : ""}>${item.available ? "Add +" : "Unavailable"}</button></div>
      </div>
    </article>`).join("");
  document.querySelectorAll("[data-add]").forEach(btn => btn.addEventListener("click", () => {
    const id = Number(btn.dataset.add); cart[id] = (cart[id] || 0) + 1; renderCart();
  }));
}
function renderCart() {
  const entries = Object.entries(cart).filter(([,q]) => q > 0);
  $("cartCount").textContent = entries.reduce((s,[,q]) => s + q, 0);
  if (!entries.length) $("cartItems").innerHTML = '<p class="muted">Your cart is empty.</p>';
  else $("cartItems").innerHTML = entries.map(([id,q]) => {
    const item = window.menuCache?.find(x => x.id === Number(id));
    return `<div class="cart-line"><div><b>${item ? escapeHtml(item.name) : "Food item"}</b><small>₹${item?.price || 0} each</small></div><div class="qty"><button data-minus="${id}">−</button><b>${q}</b><button data-plus="${id}">+</button></div></div>`;
  }).join("");
  const total = entries.reduce((sum,[id,q]) => sum + (window.menuCache?.find(x => x.id === Number(id))?.price || 0) * q, 0);
  $("cartTotal").textContent = `₹${total}`;
  $("checkoutBtn").disabled = !entries.length;
  document.querySelectorAll("[data-minus]").forEach(b => b.onclick = () => { const id=b.dataset.minus; cart[id]--; if(cart[id]<=0) delete cart[id]; renderCart(); });
  document.querySelectorAll("[data-plus]").forEach(b => b.onclick = () => { const id=b.dataset.plus; cart[id]++; renderCart(); });
}
const originalRenderMenu = renderMenu;
renderMenu = async function() { const m = await api("/api/menu"); window.menuCache = m; $("menuGrid").innerHTML = m.map(item => `<article class="food-card"><div class="food-emoji">${item.emoji}</div><div class="food-info"><h3>${escapeHtml(item.name)}</h3><p>${escapeHtml(item.description)}</p><div class="food-bottom"><b>₹${item.price}</b><button class="add-btn" data-add="${item.id}" ${!item.available ? "disabled" : ""}>${item.available ? "Add +" : "Unavailable"}</button></div></div></article>`).join(""); document.querySelectorAll("[data-add]").forEach(btn => btn.onclick = () => { const id=Number(btn.dataset.add); cart[id]=(cart[id]||0)+1; renderCart(); }); };
function escapeHtml(value) { return String(value).replace(/[&<>"']/g, c => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c])); }

$("checkoutBtn").addEventListener("click", () => { if (!Object.keys(cart).length) return; $("paymentModal").hidden = false; });
$("closePayment").onclick = () => $("paymentModal").hidden = true;
$("placeOrderBtn").onclick = async () => {
  const paymentMethod = document.querySelector('input[name="payment"]:checked').value;
  const items = Object.entries(cart).map(([id, quantity]) => ({ id: Number(id), quantity }));
  $("placeOrderBtn").disabled = true;
  try {
    const data = await api("/api/orders", { method: "POST", body: JSON.stringify({ items, paymentMethod }) });
    lastCreatedOrder = data.order; cart = {}; renderCart(); $("paymentModal").hidden = true;
    $("successMessage").textContent = `Order ${data.order.id} · Total ₹${data.order.total} · ${data.order.paymentMethod === "upi" ? "UPI payment pending confirmation" : "Cash on collection"}.`;
    $("pickupQr").src = data.pickupQr;
    $("upiPaymentArea").innerHTML = data.upiQr ? `<div class="upi-box"><b>Pay ₹${data.order.total} using UPI</b><p class="tiny muted">Scan this payment QR using your UPI app. This demo does not automatically verify payment.</p><img src="${data.upiQr}" alt="UPI payment QR"><p class="tiny">UPI ID: ${escapeHtml(data.merchantUpiId)}</p></div>` : `<div class="upi-box">Please pay ₹${data.order.total} in cash at the canteen when collecting your order.</div>`;
    $("successModal").hidden = false; await loadMyOrders();
  } catch (err) { toast(err.message); }
  finally { $("placeOrderBtn").disabled = false; }
};
$("closeSuccess").onclick = $("doneSuccess").onclick = () => $("successModal").hidden = true;

$("myOrdersBtn").onclick = async () => { $("ordersSection").hidden = false; await loadMyOrders(); $("ordersSection").scrollIntoView({ behavior: "smooth" }); };
$("closeOrders").onclick = () => $("ordersSection").hidden = true;
async function loadMyOrders() {
  if (!currentStudent) return;
  const orders = await api("/api/orders/mine");
  $("myOrders").innerHTML = orders.length ? orders.map(o => `<div class="order-card"><div class="order-top"><b>${o.id}</b><span class="status">${escapeHtml(o.status)}</span></div><p>${o.items.map(i => `${escapeHtml(i.name)} × ${i.quantity}`).join(", ")}</p><div class="order-top"><span>Total: <b>₹${o.total}</b></span><span>${o.paymentMethod === "upi" ? "UPI" : "Cash"} · ${escapeHtml(o.paymentStatus)}</span></div><p class="tiny">Placed: ${new Date(o.createdAt).toLocaleString()}</p></div>`).join("") : '<p class="muted">No orders yet. Place your first order from the menu.</p>';
}

$("adminLoginForm").addEventListener("submit", async e => {
  e.preventDefault();
  try { await api("/api/admin/login", { method:"POST", body:JSON.stringify({ username:$("adminUsername").value, password:$("adminPassword").value }) }); await checkAdmin(); toast("Admin login successful."); }
  catch(err) { toast(err.message); }
});
async function checkAdmin() {
  const data = await api("/api/admin/me");
  $("adminLogin").hidden = data.admin; $("adminApp").hidden = !data.admin;
  if (data.admin) await loadAdminOrders();
}
$("adminLogout").onclick = async () => { await api("/api/logout",{method:"POST"}); await checkAdmin(); };
$("refreshOrders").onclick = loadAdminOrders;
async function loadAdminOrders() {
  const orders = await api("/api/admin/orders");
  $("stats").innerHTML = `<div class="stat"><b>${orders.length}</b><span>Total orders</span></div><div class="stat"><b>${orders.filter(o=>o.status==="Placed").length}</b><span>New orders</span></div><div class="stat"><b>${orders.filter(o=>o.status==="Ready for Collection").length}</b><span>Ready to collect</span></div>`;
  $("adminOrders").innerHTML = orders.length ? orders.map(o => `<article class="admin-order"><div class="order-top"><h3>${o.id}</h3><span class="status">${escapeHtml(o.status)}</span></div><p><b>${escapeHtml(o.studentName)}</b> · ${escapeHtml(o.studentUsn)}</p><p>${o.items.map(i=>`${escapeHtml(i.name)} × ${i.quantity}`).join(", ")}</p><div class="order-top"><b>₹${o.total}</b><span>${o.paymentMethod === "upi" ? "UPI" : "Cash"} · ${escapeHtml(o.paymentStatus)}</span></div><div class="order-controls"><select data-status="${o.id}"><option ${o.status==="Placed"?"selected":""}>Placed</option>${["Accepted","Preparing","Ready for Collection","Collected","Rejected"].map(s=>`<option ${o.status===s?"selected":""}>${s}</option>`).join("")}</select><button class="secondary" data-update="${o.id}">Update status</button><select data-payment="${o.id}"><option ${o.paymentStatus==="Awaiting UPI confirmation"?"selected":""}>Awaiting UPI confirmation</option><option ${o.paymentStatus==="Paid"?"selected":""}>Paid</option><option ${o.paymentStatus==="Pay on collection"?"selected":""}>Pay on collection</option><option ${o.paymentStatus==="Payment not received"?"selected":""}>Payment not received</option></select><button class="secondary" data-payupdate="${o.id}">Update payment</button></div></article>`).join("") : '<div class="panel muted">No orders received yet.</div>';
  document.querySelectorAll("[data-update]").forEach(b=>b.onclick=async()=>{try{await api(`/api/admin/orders/${b.dataset.update}/status`,{method:"POST",body:JSON.stringify({status:document.querySelector(`[data-status="${b.dataset.update}"]`).value})});toast("Order status updated.");await loadAdminOrders();}catch(e){toast(e.message);}});
  document.querySelectorAll("[data-payupdate]").forEach(b=>b.onclick=async()=>{try{await api(`/api/admin/orders/${b.dataset.payupdate}/payment`,{method:"POST",body:JSON.stringify({paymentStatus:document.querySelector(`[data-payment="${b.dataset.payupdate}"]`).value})});toast("Payment status updated.");await loadAdminOrders();}catch(e){toast(e.message);}});
}

$("scanToggle").onclick = async () => {
  $("scannerPanel").hidden = false; $("scanResult").innerHTML = "";
  if (!window.Html5Qrcode) { toast("Scanner library could not load. Use manual order ID."); return; }
  try {
    scanner = new Html5Qrcode("reader");
    await scanner.start({ facingMode: "environment" }, { fps: 10, qrbox: { width: 230, height: 230 } }, async decoded => {
      await stopScanner(); await lookupQr(decoded);
    }, () => {});
  } catch (err) { toast("Camera unavailable. Check browser camera permission or enter order ID manually."); }
};
async function stopScanner() { if (scanner) { try { await scanner.stop(); await scanner.clear(); } catch(e) {} scanner = null; } }
$("stopScanner").onclick = async () => { await stopScanner(); $("scannerPanel").hidden = true; };
$("manualScanForm").addEventListener("submit", async e => { e.preventDefault(); await lookupQr($("manualToken").value); });
async function lookupQr(token) {
  try {
    const data = await api("/api/admin/scan", { method:"POST", body:JSON.stringify({ token }) });
    const o = data.order;
    $("scanResult").innerHTML = `<div class="scan-found"><b>✓ Order verified</b><p><b>${o.id}</b> · ${escapeHtml(o.studentName)} (${escapeHtml(o.studentUsn)})</p><p>${o.items.map(i=>`${escapeHtml(i.name)} × ${i.quantity}`).join(", ")}</p><p>Total: ₹${o.total} · Status: ${escapeHtml(o.status)}</p><p>Payment: ${escapeHtml(o.paymentStatus)}</p></div>`;
  } catch(err) { $("scanResult").innerHTML = `<p class="muted">${escapeHtml(err.message)}</p>`; }
}
(async function init() {
  try { await checkStudent(); await checkAdmin(); } catch(e) {}
  renderCart();
})();
