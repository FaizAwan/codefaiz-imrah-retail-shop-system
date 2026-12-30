/*
  sales.js — POS counter, held bills, sales list (cancel/reverse), sales returns,
  discounts & offers, loyalty points, and the cashier shift + cash drawer logic.
  RULE: cash in drawer = opening cash + cash sales − cash returns − cash expenses (for the shift)
  and the daily sales report uses the SAME function (Reports.dailyCash), so they always match.
*/
(function (global) {
  "use strict";
  const { esc, money, toast, modal, confirmDialog, validate, showErrors, formData, table, round2, fmtDate, dayKey, todayKey, printHTML, toCSV, download } = UI;
  const M = () => POSData.modules;

  // ---------- Cash math (single source of truth) ----------
  function shiftCash(shiftId) {
    const shift = M().shifts.get(shiftId);
    if (!shift) return { opening: 0, cashSales: 0, cashReturns: 0, cashExpenses: 0, expected: 0 };
    const sales = M().sales.list().filter(s => s.shiftId === shiftId && s.status === "active");
    const cashSales = sales.reduce((a, s) => a + (s.paymentMethod === "cash" ? Number(s.paid || 0) : 0), 0);
    const returns = M().salesReturns.list().filter(r => r.shiftId === shiftId && r.status === "active" && r.refundMethod === "cash");
    const cashReturns = returns.reduce((a, r) => a + Number(r.refundAmount || 0), 0);
    const expenses = M().expenses.list().filter(e => e.shiftId === shiftId && e.status === "active" && e.paidFrom === "drawer");
    const cashExpenses = expenses.reduce((a, e) => a + Number(e.amount || 0), 0);
    const expected = round2(Number(shift.openingCash || 0) + cashSales - cashReturns - cashExpenses);
    return { opening: Number(shift.openingCash || 0), cashSales: round2(cashSales), cashReturns: round2(cashReturns), cashExpenses: round2(cashExpenses), expected };
  }
  function openShift() { return M().shifts.list().find(s => s.status === "open") || null; }

  // Daily report: uses shiftCash for each shift that touched the day.
  function dailyReport(day) {
    const sales = M().sales.list().filter(s => dayKey(s.date) === day);
    const active = sales.filter(s => s.status === "active");
    const gross = active.reduce((a, s) => a + Number(s.total || 0), 0);
    const cash = active.filter(s => s.paymentMethod === "cash").reduce((a, s) => a + Number(s.paid || 0), 0);
    const card = active.filter(s => s.paymentMethod === "card").reduce((a, s) => a + Number(s.paid || 0), 0);
    const credit = active.filter(s => s.paymentMethod === "credit").reduce((a, s) => a + Number(s.total || 0) - Number(s.paid || 0), 0);
    const returnsToday = M().salesReturns.list().filter(r => dayKey(r.date) === day && r.status === "active");
    const cashReturnsToday = returnsToday.filter(r => r.refundMethod === "cash").reduce((a, r) => a + Number(r.refundAmount || 0), 0);
    const expensesToday = M().expenses.list().filter(e => dayKey(e.date) === day && e.status === "active" && e.paidFrom === "drawer").reduce((a, e) => a + Number(e.amount || 0), 0);
    const shiftIds = [...new Set(M().shifts.list().filter(s => dayKey(s.openedAt) === day).map(s => s.id))];
    const drawerExpected = shiftIds.reduce((a, id) => a + shiftCash(id).expected, 0);
    return {
      day, count: active.length, gross: round2(gross), cash: round2(cash), card: round2(card), credit: round2(credit),
      cashReturns: round2(cashReturnsToday), expenses: round2(expensesToday),
      netCashInDrawer: round2(cash - cashReturnsToday - expensesToday),
      drawerExpected: round2(drawerExpected),
      cancelled: sales.filter(s => s.status !== "active").length
    };
  }

  // ---------- Discounts / tax / totals ----------
  function bestDiscount(subtotal) {
    const list = M().discounts.list().filter(d => d.active !== false && subtotal >= Number(d.minAmount || 0));
    if (!list.length) return { amount: 0, label: "" };
    let best = { amount: 0, label: "" };
    list.forEach(d => {
      const amt = d.type === "percent" ? subtotal * Number(d.value) / 100 : Number(d.value);
      if (amt > best.amount) best = { amount: round2(amt), label: d.name };
    });
    return best;
  }
  function cartTotals(cart, extraDiscount) {
    let subtotal = 0, tax = 0;
    cart.forEach(l => {
      const line = l.qty * l.price;
      const lineDisc = Math.min(line, Number(l.discount || 0));
      const taxable = line - lineDisc;
      subtotal += line;
      tax += taxable * (Number(l.taxRate || 0) / 100);
    });
    subtotal = round2(subtotal);
    const offer = bestDiscount(subtotal);
    const manual = Math.min(subtotal, Number(extraDiscount || 0));
    const discount = round2(Math.min(subtotal, offer.amount + manual));
    const total = round2(subtotal - discount + tax);
    return { subtotal, discount, offerLabel: offer.label, tax: round2(tax), total };
  }

  // ---------- POS screen ----------
  let cart = [];
  let customerId = "cus_walk";
  let manualDisc = 0;
  let pendingHeldId = null;

  function renderPOS(container) {
    const shift = openShift();
    container.innerHTML = `
      <div class="pos-grid">
        <section class="card" aria-labelledby="pos-prod">
          <div class="card-header"><h1 id="pos-prod">Counter — products</h1><span class="spacer"></span>
            <label class="sr-only" for="pos-scan">Scan or type barcode</label>
            <input id="pos-scan" placeholder="Scan / type barcode, press Enter" style="min-width:260px">
          </div>
          <div class="toolbar"><label class="sr-only" for="pos-q">Search products</label><input id="pos-q" type="search" placeholder="Search name or SKU"></div>
          <div class="product-tiles" id="pos-tiles"></div>
        </section>
        <section class="card" aria-labelledby="pos-cart">
          <div class="card-header"><h2 id="pos-cart">Current bill</h2><span class="spacer"></span>
            ${shift ? `<span class="pill ok">Shift open</span>` : `<span class="pill bad">No shift open</span>`}</div>
          ${shift ? "" : `<div class="banner"><span>Open a cash shift before selling.</span><span class="spacer"></span><a class="btn btn-primary" href="#/cash">Open shift</a></div>`}
          <div class="row"><label style="flex:1">Customer
            <select id="pos-cust">${M().customers.list().filter(c => c.active !== false).map(c => `<option value="${c.id}" ${c.id === customerId ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</select></label></div>
          <div id="pos-lines" aria-live="polite"></div>
          <div class="totals" id="pos-totals"></div>
          <div class="form-grid" style="margin-top:12px">
            <label>Extra discount (Rs)<input id="pos-disc" type="number" min="0" step="any" value="${manualDisc}"></label>
            <label>Payment
              <select id="pos-pay"><option value="cash">Cash</option><option value="card">Card</option><option value="credit">Credit (udhaar)</option></select></label>
            <label>Amount received<input id="pos-paid" type="number" min="0" step="any" placeholder="Auto = total"></label>
            <label>Salesman<select id="pos-sman">${M().commissions.list().map(c => `<option>${esc(c.salesmanName)}</option>`).join("")}</select></label>
          </div>
          <div class="row" style="margin-top:12px">
            <button class="btn" id="pos-hold" ${cart.length ? "" : "disabled"}>Hold bill</button>
            <button class="btn" id="pos-clear" ${cart.length ? "" : "disabled"}>Clear</button>
            <span class="spacer"></span>
            <button class="btn btn-primary" id="pos-pay-btn" ${cart.length && shift ? "" : "disabled"}>Complete sale</button>
          </div>
          <p class="muted" style="font-size:.85rem">Held bills: ${M().heldBills.list().filter(h => h.status === "held").length}. <a href="#/held">Open held bills</a></p>
        </section>
      </div>`;

    const q = (s) => container.querySelector(s);
    const prods = () => M().products.list().filter(p => p.active !== false);

    function drawTiles(filter) {
      const f = (filter || "").toLowerCase();
      const list = prods().filter(p => !f || p.name.toLowerCase().includes(f) || (p.sku || "").toLowerCase().includes(f));
      q("#pos-tiles").innerHTML = list.length ? list.map(p => `<button class="product-tile" data-add="${p.id}" aria-label="Add ${esc(p.name)}, ${money(p.salePrice)}, stock ${p.stock}">
        <strong>${esc(p.name)}</strong><small>${money(p.salePrice)}</small><small>Stock: ${p.stock}</small></button>`).join("") : `<div class="empty"><strong>No products match</strong>Try another search or add products in Inventory.</div>`;
      q("#pos-tiles").querySelectorAll("[data-add]").forEach(b => b.addEventListener("click", () => addToCart(b.dataset.add)));
    }

    function addToCart(id) {
      const p = M().products.get(id);
      if (!p) return toast("Product not found.", "error");
      const line = cart.find(l => l.productId === id);
      const inCart = line ? line.qty : 0;
      if (inCart + 1 > p.stock) return toast("Not enough stock. Only " + p.stock + " left.", "error");
      if (line) line.qty += 1;
      else cart.push({ productId: id, name: p.name, qty: 1, price: p.salePrice, discount: 0, taxRate: M().taxRates.list().find(t => t.rate === p.taxRate) ? p.taxRate : (p.taxRate || 0) });
      drawCart();
    }

    function drawCart() {
      const lines = q("#pos-lines");
      if (!cart.length) lines.innerHTML = `<div class="empty"><strong>Bill is empty</strong>Tap a product or scan a barcode to start.</div>`;
      else lines.innerHTML = cart.map((l, i) => `<div class="cart-line">
          <div><strong>${esc(l.name)}</strong><div class="muted" style="font-size:.85rem">${money(l.price)} each</div></div>
          <label class="sr-only" for="qty-${i}">Quantity for ${esc(l.name)}</label>
          <input id="qty-${i}" type="number" min="1" value="${l.qty}" data-qty="${i}">
          <span class="num">${money(l.qty * l.price)}</span>
          <button class="btn btn-sm btn-danger" data-rm="${i}" aria-label="Remove ${esc(l.name)}">✕</button></div>`).join("");
      lines.querySelectorAll("[data-qty]").forEach(inp => inp.addEventListener("change", () => {
        const i = Number(inp.dataset.qty); const v = Math.floor(Number(inp.value));
        const p = M().products.get(cart[i].productId);
        if (!v || v < 1) { cart.splice(i, 1); }
        else if (v > p.stock) { toast("Only " + p.stock + " in stock.", "error"); }
        else cart[i].qty = v;
        drawCart();
      }));
      lines.querySelectorAll("[data-rm]").forEach(b => b.addEventListener("click", () => { cart.splice(Number(b.dataset.rm), 1); drawCart(); }));
      const t = cartTotals(cart, q("#pos-disc") ? q("#pos-disc").value : manualDisc);
      q("#pos-totals").innerHTML = `
        <div class="row"><span>Subtotal</span><span class="spacer"></span><span>${money(t.subtotal)}</span></div>
        <div class="row"><span>Discount ${t.offerLabel ? "(" + esc(t.offerLabel) + ")" : ""}</span><span class="spacer"></span><span>− ${money(t.discount)}</span></div>
        <div class="row"><span>Tax</span><span class="spacer"></span><span>${money(t.tax)}</span></div>
        <div class="row grand"><span>Total</span><span class="spacer"></span><span>${money(t.total)}</span></div>`;
      const hasCart = cart.length > 0;
      ["#pos-hold", "#pos-clear"].forEach(s => q(s).disabled = !hasCart);
      q("#pos-pay-btn").disabled = !(hasCart && openShift());
    }

    q("#pos-q").addEventListener("input", e => drawTiles(e.target.value));
    q("#pos-scan").addEventListener("keydown", e => {
      if (e.key !== "Enter") return;
      e.preventDefault();
      const code = e.target.value.trim(); e.target.value = "";
      const p = prods().find(x => x.barcode === code || x.sku === code);
      if (p) addToCart(p.id); else toast("No product with barcode " + code, "error");
    });
    q("#pos-cust").addEventListener("change", e => customerId = e.target.value);
    q("#pos-disc").addEventListener("input", () => { manualDisc = Number(q("#pos-disc").value || 0); drawCart(); });
    q("#pos-clear").addEventListener("click", async () => {
      if (await confirmDialog("Clear bill?", "All items in the current bill will be removed.", "Clear")) { cart = []; pendingHeldId = null; drawCart(); }
    });
    q("#pos-hold").addEventListener("click", () => {
      M().heldBills.create({ label: "Held " + fmtDate(POSData.now()), customerId, items: JSON.parse(JSON.stringify(cart)), manualDiscount: manualDisc, status: "held", heldAt: POSData.now() });
      cart = []; manualDisc = 0; toast("Bill held. You can resume it later.", "success");
      renderPOS(container);
    });
    q("#pos-pay-btn").addEventListener("click", () => openPayment(container));

    drawTiles(""); drawCart();
  }

  function openPayment(container) {
    const shift = openShift();
    if (!shift) return toast("Open a shift first.", "error");
    const disc = Number(document.querySelector("#pos-disc") ? document.querySelector("#pos-disc").value : manualDisc);
    const t = cartTotals(cart, disc);
    const method = document.querySelector("#pos-pay") ? document.querySelector("#pos-pay").value : "cash";
    const salesman = document.querySelector("#pos-sman") ? document.querySelector("#pos-sman").value : "";
    const customer = M().customers.get(customerId);
    if (method === "credit" && (!customer || customer.id === "cus_walk")) return toast("Credit sales need a named customer, not Walk-in.", "error");
    const paidRaw = document.querySelector("#pos-paid") && document.querySelector("#pos-paid").value;
    const paid = paidRaw === "" || paidRaw == null ? (method === "credit" ? 0 : t.total) : Number(paidRaw);
    if (method !== "credit" && paid < t.total) return toast("Amount received is less than the total.", "error");
    if (method === "credit" && paid > t.total) return toast("Paid amount cannot exceed the total.", "error");

    const due = round2(t.total - paid);
    if (method === "credit" && due > 0 && customer.creditLimit && due > Number(customer.creditLimit)) return toast("Credit limit exceeded for this customer.", "error");

    modal({
      title: "Confirm sale",
      body: `<div class="detail"><dl><dt>Total</dt><dd>${money(t.total)}</dd><dt>Paid</dt><dd>${money(paid)}</dd><dt>Change / due</dt><dd>${paid >= t.total ? money(round2(paid - t.total)) + " change" : money(due) + " due (credit)"}</dd><dt>Method</dt><dd>${esc(method)}</dd></dl></div>`,
      actions: `<button class="btn" data-close>Back</button><button class="btn btn-primary" data-confirm>Complete sale</button>`
    }).then(ok => {
      if (!ok) return;
      // Stock check again
      for (const l of cart) { const p = M().products.get(l.productId); if (!p || p.stock < l.qty) return toast("Stock changed for " + (p ? p.name : "an item") + ". Please review the bill.", "error"); }
      const count = M().sales.list().length + 1;
      const invoiceNo = "INV-" + String(count).padStart(4, "0");
      const items = cart.map(l => ({ productId: l.productId, name: l.name, qty: l.qty, price: l.price, discount: l.discount || 0, tax: round2((l.qty * l.price - (l.discount || 0)) * (l.taxRate || 0) / 100) }));
      const sale = M().sales.create({
        invoiceNo, customerId, shiftId: shift.id, date: POSData.now(), items,
        subtotal: t.subtotal, discount: t.discount, manualDiscount: disc, tax: t.tax, total: t.total,
        paid: Math.min(paid, t.total), paymentMethod: method, status: "active", salesmanName: salesman,
        commission: round2(t.total * (commissionRate(salesman) / 100)), changeGiven: round2(Math.max(0, paid - t.total))
      });
      // reduce stock
      items.forEach(it => { const p = M().products.get(it.productId); M().products.update(p.id, { stock: p.stock - it.qty }); });
      // loyalty: 1 point per Rs 100
      const pts = Math.floor(t.total / 100);
      if (customer && customer.id !== "cus_walk" && pts > 0) {
        M().customers.update(customer.id, { loyaltyPoints: Number(customer.loyaltyPoints || 0) + pts });
        M().loyaltyTxns.create({ customerId: customer.id, saleId: sale.id, points: pts, type: "earn", date: POSData.now(), status: "active" });
      }
      // credit ledger
      if (due > 0 && customer) {
        M().creditLedger.create({ customerId: customer.id, saleId: sale.id, type: "debit", amount: due, date: POSData.now(), note: "Sale " + invoiceNo, status: "active" });
      }
      cart = []; manualDisc = 0; customerId = "cus_walk";
      if (pendingHeldId) { M().heldBills.update(pendingHeldId, { status: "resumed" }); pendingHeldId = null; }
      toast("Sale " + invoiceNo + " completed.", "success");
      printReceipt(sale);
      renderPOS(container);
    });
  }

  function commissionRate(name) {
    const c = M().commissions.list().find(x => x.salesmanName === name);
    return c ? Number(c.rate || 0) : 0;
  }

  function receiptHtml(s) {
    const set = UI.settings();
    const cust = M().customers.get(s.customerId);
    return `<div style="max-width:320px;margin:auto;font-family:monospace">
      <h2 style="text-align:center">${esc(set.shopName)}</h2><p style="text-align:center">${esc(set.address || "")}</p>
      <p>Invoice: ${esc(s.invoiceNo)}<br>Date: ${fmtDate(s.date)}<br>Customer: ${esc(cust ? cust.name : "Walk-in")}</p><hr>
      ${s.items.map(i => `<div>${esc(i.name)}<br>${i.qty} x ${money(i.price)} = ${money(i.qty * i.price)}</div>`).join("")}<hr>
      <p>Subtotal: ${money(s.subtotal)}<br>Discount: ${money(s.discount)}<br>Tax: ${money(s.tax)}<br><strong>Total: ${money(s.total)}</strong><br>Paid (${esc(s.paymentMethod)}): ${money(s.paid)}<br>Change: ${money(s.changeGiven || 0)}</p>
      <p style="text-align:center">${esc(set.footer || "")}</p></div>`;
  }
  function printReceipt(s) { printHTML("Receipt " + s.invoiceNo, receiptHtml(s)); }

  // ---------- Held bills ----------
  function renderHeld(container) {
    container.innerHTML = `<section class="card"><div class="card-header"><h1>Held bills</h1></div><p class="muted">Bills you parked on the counter. Resume one to continue selling.</p><div id="held-tbl"></div></section>`;
    const tbl = table({
      rows: () => M().heldBills.list().filter(h => h.status === "held"),
      columns: [
        { key: "label", label: "Label" },
        { key: "heldAt", label: "Held at", render: r => fmtDate(r.heldAt) },
        { key: "count", label: "Items", num: true, render: r => r.items.length }
      ],
      search: ["label"], pageSize: 10,
      emptyTitle: "No held bills", emptyText: "Hold a bill from the counter to see it here.",
      actions: r => `<button class="btn btn-sm btn-primary" data-resume="${r.id}">Resume</button><button class="btn btn-sm btn-danger" data-discard="${r.id}">Discard</button>`,
      onDraw(el) {
        el.querySelectorAll("[data-resume]").forEach(b => b.addEventListener("click", () => {
          const h = M().heldBills.get(b.dataset.resume);
          cart = JSON.parse(JSON.stringify(h.items)); customerId = h.customerId; manualDisc = h.manualDiscount || 0; pendingHeldId = h.id;
          location.hash = "#/pos";
        }));
        el.querySelectorAll("[data-discard]").forEach(b => b.addEventListener("click", async () => {
          if (!(await confirmDialog("Discard held bill?", "The parked items will be removed.", "Discard"))) return;
          M().heldBills.remove(b.dataset.discard); toast("Held bill discarded.", "success"); renderHeld(container);
        }));
      }
    });
    container.querySelector("#held-tbl").appendChild(tbl.el);
  }

  // ---------- Sales list (cancel / reverse, never erase) ----------
  function renderSales(container) {
    container.innerHTML = `<section class="card"><div class="card-header"><h1>Sales</h1><span class="spacer"></span><button class="btn" id="sal-csv">Export CSV</button></div>
      <p class="muted">Sales are never erased. Cancel a sale with a reason; the stock and cash are reversed automatically.</p><div id="sal-tbl"></div></section>`;
    const tbl = table({
      rows: () => M().sales.list().sort((a, b) => (a.date < b.date ? 1 : -1)),
      columns: [
        { key: "invoiceNo", label: "Invoice" },
        { key: "date", label: "Date", render: r => fmtDate(r.date) },
        { key: "customer", label: "Customer", render: r => esc((M().customers.get(r.customerId) || { name: "Walk-in" }).name) },
        { key: "total", label: "Total", num: true, render: r => money(r.total) },
        { key: "paymentMethod", label: "Method" },
        { key: "status", label: "Status", render: r => `<span class="pill ${r.status === "active" ? "ok" : "bad"}">${esc(r.status)}</span>` }
      ],
      search: ["invoiceNo", "paymentMethod", "status"],
      filters: [{ key: "status", label: "Status", options: [{ value: "active", label: "Active" }, { value: "cancelled", label: "Cancelled" }] }, { key: "paymentMethod", label: "Method", options: [{ value: "cash", label: "Cash" }, { value: "card", label: "Card" }, { value: "credit", label: "Credit" }] }],
      pageSize: 10,
      emptyTitle: "No sales yet", emptyText: "Completed sales from the counter appear here.",
      actions: r => `<button class="btn btn-sm" data-view="${r.id}">View</button>${r.status === "active" ? `<button class="btn btn-sm btn-danger" data-cancel="${r.id}">Cancel</button>` : ""}`,
      onDraw(el) {
        el.querySelectorAll("[data-view]").forEach(b => b.addEventListener("click", () => {
          const s = M().sales.get(b.dataset.view);
          modal({ title: "Sale " + s.invoiceNo, wide: true, body: receiptHtml(s) + (s.reversalReason ? `<p class="pill bad">Cancelled: ${esc(s.reversalReason)}</p>` : ""), actions: `<button class="btn" data-close>Close</button><button class="btn" id="rp">Print receipt</button>`,
            onMount(back) { back.querySelector("#rp").addEventListener("click", () => printReceipt(s)); } });
        }));
        el.querySelectorAll("[data-cancel]").forEach(b => b.addEventListener("click", () => cancelSale(b.dataset.cancel, () => renderSales(container))));
      }
    });
    container.querySelector("#sal-tbl").appendChild(tbl.el);
    container.querySelector("#sal-csv").addEventListener("click", () => {
      const rows = [["Invoice", "Date", "Total", "Method", "Status"], ...M().sales.list().map(s => [s.invoiceNo, s.date, s.total, s.paymentMethod, s.status])];
      download("sales.csv", toCSV(rows), "text/csv");
    });
  }

  function askReason(title, action, onOk) {
    modal({
      title,
      body: `<label>Reason (required) <textarea id="rsn" required minlength="3" aria-describedby="rsn-err"></textarea></label><div class="field-error" id="rsn-err" role="alert"></div>`,
      actions: `<button class="btn" data-close>Back</button><button class="btn btn-danger" id="rsn-ok">${action}</button>`,
      onMount(back, close) {
        back.querySelector("#rsn-ok").addEventListener("click", () => {
          const v = back.querySelector("#rsn").value.trim();
          if (v.length < 3) { back.querySelector("#rsn-err").textContent = "Please write a reason (at least 3 characters)."; return; }
          close(true); onOk(v);
        });
      }
    });
  }

  function cancelSale(id, after) {
    const s = M().sales.get(id);
    askReason("Cancel sale " + s.invoiceNo, "Cancel sale", (reason) => {
      try {
        // restore stock
        s.items.forEach(it => { const p = M().products.get(it.productId); if (p) M().products.update(p.id, { stock: p.stock + it.qty }); });
        // reverse credit debit if any
        const due = round2(s.total - s.paid);
        if (due > 0) M().creditLedger.create({ customerId: s.customerId, saleId: s.id, type: "credit", amount: due, date: POSData.now(), note: "Reversal of " + s.invoiceNo, status: "active" });
        POSData.reverse("sales", id, reason, "cancel");
        toast("Sale cancelled and stock restored.", "success");
        after && after();
      } catch (e) { toast(e.message, "error"); }
    });
  }

  // ---------- Returns ----------
  function renderReturns(container) {
    container.innerHTML = `<section class="card"><div class="card-header"><h1>Sales returns</h1><span class="spacer"></span><button class="btn btn-primary" id="ret-new">+ New return</button></div>
      <p class="muted">Returns add stock back and refund cash (or credit). Returns are never erased; reverse one with a reason.</p><div id="ret-tbl"></div></section>`;
    container.querySelector("#ret-new").addEventListener("click", () => openReturnForm(container));
    const tbl = table({
      rows: () => M().salesReturns.list(),
      columns: [
        { key: "invoiceNo", label: "Invoice" }, { key: "date", label: "Date", render: r => fmtDate(r.date) },
        { key: "refundAmount", label: "Refund", num: true, render: r => money(r.refundAmount) },
        { key: "refundMethod", label: "Refund via" },
        { key: "status", label: "Status", render: r => `<span class="pill ${r.status === "active" ? "ok" : "bad"}">${esc(r.status)}</span>` }
      ],
      search: ["invoiceNo"], pageSize: 10,
      emptyTitle: "No returns", emptyText: "Process a return from the button above.",
      actions: r => r.status === "active" ? `<button class="btn btn-sm btn-danger" data-rev="${r.id}">Reverse</button>` : "",
      onDraw(el) { el.querySelectorAll("[data-rev]").forEach(b => b.addEventListener("click", () => reverseReturn(b.dataset.rev, () => renderReturns(container)))); }
    });
    container.querySelector("#ret-tbl").appendChild(tbl.el);
  }

  function openReturnForm(container) {
    const shift = openShift();
    const sales = M().sales.list().filter(s => s.status === "active");
    if (!sales.length) return toast("No active sales to return.", "error");
    modal({
      title: "New sales return", wide: true,
      body: `<form id="ret-form" novalidate class="form-grid">
        <div class="full"><label>Invoice * <select name="saleId" id="ret-sale">${sales.map(s => `<option value="${s.id}">${esc(s.invoiceNo)} — ${money(s.total)}</option>`).join("")}</select></label></div>
        <div class="full" id="ret-items"></div>
        <div><label>Refund via <select name="refundMethod"><option value="cash">Cash (from drawer)</option><option value="credit">Credit to customer</option></select></label></div>
        <div class="full"><label>Reason * <textarea name="reason"></textarea></label><div class="field-error" data-err="reason"></div></div>
        <div class="full modal-actions"><button type="button" class="btn" data-close>Cancel</button><button class="btn btn-primary" type="submit">Process return</button></div></form>`,
      actions: " ",
      onMount(back, close) {
        const form = back.querySelector("#ret-form");
        const draw = () => {
          const s = M().sales.get(form.saleId.value);
          back.querySelector("#ret-items").innerHTML = s.items.map((it, i) => `<div class="cart-line">
            <span>${esc(it.name)} (sold ${it.qty} @ ${money(it.price)})</span>
            <label class="sr-only" for="rq-${i}">Return qty for ${esc(it.name)}</label>
            <input id="rq-${i}" type="number" min="0" max="${it.qty}" value="0" data-rq="${i}"><span></span><span></span></div>`).join("");
        };
        form.saleId.addEventListener("change", draw); draw();
        form.addEventListener("submit", (e) => {
          e.preventDefault();
          if (!shift && form.refundMethod.value === "cash") return toast("Open a shift to refund cash.", "error");
          const s = M().sales.get(form.saleId.value);
          const lines = s.items.map((it, i) => ({ ...it, returnQty: Math.floor(Number(back.querySelector("#rq-" + i).value || 0)) })).filter(l => l.returnQty > 0);
          if (!lines.length) { back.querySelector('[data-err="reason"]').textContent = "Choose at least one item quantity to return."; return; }
          const reason = form.reason.value.trim();
          if (reason.length < 3) { back.querySelector('[data-err="reason"]').textContent = "Please give a reason."; return; }
          for (const l of lines) if (l.returnQty > l.qty) { toast("Return quantity is more than sold.", "error"); return; }
          const refund = round2(lines.reduce((a, l) => a + l.returnQty * (l.price - (l.discount || 0) / Math.max(1, l.qty)), 0));
          M().salesReturns.create({ saleId: s.id, invoiceNo: s.invoiceNo, shiftId: shift ? shift.id : null, date: POSData.now(), items: lines.map(l => ({ productId: l.productId, name: l.name, qty: l.returnQty, price: l.price })), refundAmount: Math.min(refund, s.paid || refund), refundMethod: form.refundMethod.value, reason, status: "active" });
          lines.forEach(l => { const p = M().products.get(l.productId); if (p) M().products.update(p.id, { stock: p.stock + l.returnQty }); });
          if (form.refundMethod.value === "credit") M().creditLedger.create({ customerId: s.customerId, saleId: s.id, type: "credit", amount: refund, date: POSData.now(), note: "Return on " + s.invoiceNo, status: "active" });
          close(true); toast("Return processed and stock restored.", "success"); renderReturns(container);
        });
      }
    });
  }

  function reverseReturn(id, after) {
    const r = M().salesReturns.get(id);
    askReason("Reverse return " + r.invoiceNo, "Reverse return", (reason) => {
      try {
        r.items.forEach(it => { const p = M().products.get(it.productId); if (p) M().products.update(p.id, { stock: p.stock - it.qty }); });
        POSData.reverse("salesReturns", id, reason, "reverse");
        toast("Return reversed.", "success"); after && after();
      } catch (e) { toast(e.message, "error"); }
    });
  }

  // ---------- Discounts & offers (master) ----------
  function renderDiscounts(container) {
    CRUD.renderCRUD(container, {
      key: "discounts", title: "Discounts & offers", singular: "offer", store: M().discounts,
      intro: "Automatic offers apply to the bill when the subtotal reaches the minimum. The best single offer is used.",
      fields: [
        { name: "name", label: "Offer name", required: true, maxLen: 80, full: true },
        { name: "type", label: "Type", type: "select", options: [{ value: "percent", label: "Percent %" }, { value: "fixed", label: "Fixed amount" }] },
        { name: "value", label: "Value", type: "number", required: true, number: true, min: 0 },
        { name: "minAmount", label: "Minimum bill (Rs)", type: "number", number: true, min: 0, default: 0 },
        { name: "active", label: "Active", type: "checkbox", default: true, full: true }
      ],
      columns: [
        { key: "name", label: "Offer" }, { key: "type", label: "Type" },
        { key: "value", label: "Value", num: true, render: r => r.type === "percent" ? r.value + "%" : money(r.value) },
        { key: "minAmount", label: "Min bill", num: true, render: r => money(r.minAmount) },
        { key: "active", label: "Active", render: r => r.active !== false ? '<span class="pill ok">Yes</span>' : '<span class="pill">No</span>' }
      ],
      search: ["name", "type"], filters: [{ key: "type", label: "Type", options: [{ value: "percent", label: "Percent" }, { value: "fixed", label: "Fixed" }] }],
      rowLabel: r => r.name
    });
  }

  // ---------- Loyalty ----------
  function renderLoyalty(container) {
    const rows = M().customers.list().filter(c => c.id !== "cus_walk");
    container.innerHTML = `<section class="card"><div class="card-header"><h1>Loyalty points</h1></div>
      <p class="muted">Earn: 1 point per Rs 100 spent by a named customer. Points are recorded in the loyalty ledger.</p>
      <div class="stat-grid"><div class="card stat"><div class="label">Customers with points</div><div class="value">${rows.filter(r => r.loyaltyPoints > 0).length}</div></div>
      <div class="card stat"><div class="label">Total points outstanding</div><div class="value">${rows.reduce((a, r) => a + Number(r.loyaltyPoints || 0), 0)}</div></div></div>
      <div class="table-wrap"><table><thead><tr><th scope="col">Customer</th><th scope="col" class="num">Points</th><th scope="col">Actions</th></tr></thead><tbody>
      ${rows.length ? rows.map(c => `<tr><td>${esc(c.name)}</td><td class="num">${c.loyaltyPoints || 0}</td><td><button class="btn btn-sm" data-adj="${c.id}">Adjust</button></td></tr>`).join("") : `<tr><td colspan="3"><div class="empty"><strong>No named customers</strong>Add customers first.</div></td></tr>`}
      </tbody></table></div>
      <h2 style="margin-top:20px">Ledger</h2>
      <div class="table-wrap"><table><thead><tr><th scope="col">Date</th><th scope="col">Customer</th><th scope="col">Type</th><th scope="col" class="num">Points</th></tr></thead><tbody>
      ${M().loyaltyTxns.list().length ? M().loyaltyTxns.list().map(t => `<tr><td>${fmtDate(t.date)}</td><td>${esc((M().customers.get(t.customerId) || {}).name)}</td><td>${esc(t.type)}</td><td class="num">${t.points}</td></tr>`).join("") : `<tr><td colspan="4"><div class="empty"><strong>No loyalty activity yet</strong></div></td></tr>`}
      </tbody></table></div></section>`;
    container.querySelectorAll("[data-adj]").forEach(b => b.addEventListener("click", () => {
      const c = M().customers.get(b.dataset.adj);
      modal({ title: "Adjust points — " + c.name, body: `<form id="lf" novalidate><label>Points (use negative to deduct) <input type="number" name="pts" step="1" required></label><div class="field-error" data-err="pts"></div><label>Reason <input name="reason" required></label><div class="field-error" data-err="reason"></div></form>`,
        actions: `<button class="btn" data-close>Cancel</button><button class="btn btn-primary" id="lf-ok">Save</button>`,
        onMount(back, close) {
          back.querySelector("#lf-ok").addEventListener("click", () => {
            const f = back.querySelector("#lf"); const d = formData(f);
            const errs = validate(d, { pts: { required: true, number: true, label: "Points" }, reason: { required: true, label: "Reason" } });
            if (!showErrors(f, errs)) return;
            const pts = Number(d.pts);
            M().customers.update(c.id, { loyaltyPoints: Math.max(0, Number(c.loyaltyPoints || 0) + pts) });
            M().loyaltyTxns.create({ customerId: c.id, points: pts, type: "adjust", reason: d.reason.trim(), date: POSData.now(), status: "active" });
            close(true); toast("Points updated.", "success"); renderLoyalty(container);
          });
        } });
    }));
  }

  // ---------- Cash register & shifts ----------
  function renderCash(container) {
    const open = openShift();
    const c = open ? shiftCash(open.id) : null;
    container.innerHTML = `<section class="card"><div class="card-header"><h1>Cash register & shifts</h1></div>
      ${open ? `
        <div class="stat-grid">
          <div class="card stat"><div class="label">Opening cash</div><div class="value">${money(c.opening)}</div></div>
          <div class="card stat"><div class="label">Cash sales</div><div class="value">${money(c.cashSales)}</div></div>
          <div class="card stat"><div class="label">Cash returns & expenses</div><div class="value">${money(c.cashReturns + c.cashExpenses)}</div></div>
          <div class="card stat"><div class="label">Expected in drawer</div><div class="value">${money(c.expected)}</div></div>
        </div>
        <p class="muted">Opened by ${esc(open.cashier)} at ${fmtDate(open.openedAt)}. The expected amount is calculated from the same rules as the daily sales report.</p>
        <div class="row"><button class="btn btn-primary" id="close-shift">Close shift (count cash)</button><button class="btn" id="cash-exp">Record expense from drawer</button></div>
      ` : `<div class="banner"><span>No shift is open.</span><span class="spacer"></span><button class="btn btn-primary" id="open-shift">Open shift</button></div>`}
      <h2 style="margin-top:20px">Shift history</h2><div id="shift-tbl"></div></section>`;
    if (open) {
      container.querySelector("#close-shift").addEventListener("click", () => closeShiftDialog(open, container));
      container.querySelector("#cash-exp").addEventListener("click", () => { location.hash = "#/expenses"; });
    } else {
      container.querySelector("#open-shift").addEventListener("click", () => openShiftDialog(container));
    }
    const tbl = table({
      rows: () => M().shifts.list().sort((a, b) => (a.openedAt < b.openedAt ? 1 : -1)),
      columns: [
        { key: "cashier", label: "Cashier" }, { key: "openedAt", label: "Opened", render: r => fmtDate(r.openedAt) },
        { key: "closedAt", label: "Closed", render: r => fmtDate(r.closedAt) },
        { key: "expectedCash", label: "Expected", num: true, render: r => money(r.expectedCash) },
        { key: "closingCash", label: "Counted", num: true, render: r => r.closingCash == null ? "—" : money(r.closingCash) },
        { key: "difference", label: "Difference", num: true, render: r => r.closingCash == null ? "—" : money(round2(r.closingCash - r.expectedCash)) },
        { key: "status", label: "Status", render: r => `<span class="pill ${r.status === "open" ? "info" : (r.status === "reversed" ? "bad" : "ok")}">${esc(r.status)}</span>` }
      ],
      search: ["cashier", "status"], pageSize: 10,
      emptyTitle: "No shifts yet", emptyText: "Open your first shift to start selling.",
      actions: r => r.status === "closed" ? `<button class="btn btn-sm btn-danger" data-rev="${r.id}">Reverse</button>` : "",
      onDraw(el) { el.querySelectorAll("[data-rev]").forEach(b => b.addEventListener("click", () => {
        askReason("Reverse shift", "Reverse shift", (reason) => { POSData.reverse("shifts", b.dataset.rev, reason, "reverse"); toast("Shift reversed.", "success"); renderCash(container); });
      })); }
    });
    container.querySelector("#shift-tbl").appendChild(tbl.el);
  }

  function openShiftDialog(container) {
    const s = UI.settings();
    modal({
      title: "Open shift",
      body: `<form id="osf" novalidate class="form-grid"><div class="full"><label>Cashier<select name="cashier">${M().users.list().filter(u => u.active).map(u => `<option>${esc(u.name)}</option>`).join("")}</select></label></div>
        <div class="full"><label>Opening cash (${esc(s.currency || "PKR")}) *<input type="number" name="openingCash" min="0" step="any" required></label><div class="field-error" data-err="openingCash"></div></div></form>`,
      actions: `<button class="btn" data-close>Cancel</button><button class="btn btn-primary" id="osf-ok">Open</button>`,
      onMount(back, close) {
        back.querySelector("#osf-ok").addEventListener("click", () => {
          const f = back.querySelector("#osf"); const d = formData(f);
          if (!showErrors(f, validate(d, { openingCash: { required: true, number: true, min: 0, label: "Opening cash" } }))) return;
          M().shifts.create({ cashier: d.cashier, openedAt: POSData.now(), openingCash: Number(d.openingCash), status: "open" });
          close(true); toast("Shift opened.", "success"); renderCash(container);
        });
      } });
  }

  function closeShiftDialog(shift, container) {
    const c = shiftCash(shift.id);
    modal({
      title: "Close shift",
      body: `<p>Expected cash in drawer: <strong>${money(c.expected)}</strong></p><form id="csf" novalidate><label>Counted cash *<input type="number" name="counted" min="0" step="any" required></label><div class="field-error" data-err="counted"></div>
        <div class="field-error" id="csf-diff" aria-live="polite"></div></form>`,
      actions: `<button class="btn" data-close>Cancel</button><button class="btn btn-primary" id="csf-ok">Close shift</button>`,
      onMount(back, close) {
        const f = back.querySelector("#csf");
        f.counted.addEventListener("input", () => {
          const v = Number(f.counted.value || 0);
          back.querySelector("#csf-diff").textContent = f.counted.value === "" ? "" : "Difference: " + money(round2(v - c.expected));
        });
        back.querySelector("#csf-ok").addEventListener("click", () => {
          const d = formData(f);
          if (!showErrors(f, validate(d, { counted: { required: true, number: true, min: 0, label: "Counted cash" } }))) return;
          M().shifts.update(shift.id, { closedAt: POSData.now(), closingCash: Number(d.counted), expectedCash: c.expected, status: "closed" });
          close(true); toast("Shift closed. Difference " + money(round2(Number(d.counted) - c.expected)) + ".", "success"); renderCash(container);
        });
      } });
  }

  global.SalesModule = { renderPOS, renderHeld, renderSales, renderReturns, renderDiscounts, renderLoyalty, renderCash, shiftCash, dailyReport, cartTotals, openShift, printReceipt };
})(window);