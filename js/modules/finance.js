/*
  finance.js — Credit (udhaar) ledger (reverse only), Expenses (reverse only),
  Daily sales report (drawer-matched), Notifications, Reports export.
*/
(function (global) {
  "use strict";
  const { esc, money, toast, modal, confirmDialog, validate, showErrors, formData, table, round2, fmtDate, dayKey, todayKey, printHTML, toCSV, download } = UI;
  const M = () => POSData.modules;

  function askReason(title, action, onOk) {
    modal({
      title,
      body: `<form id="rf" novalidate><label>Reason (required)<textarea name="reason"></textarea></label><div class="field-error" data-err="reason"></div></form>`,
      actions: `<button class="btn" data-close>Back</button><button class="btn btn-danger" id="rf-ok">${action}</button>`,
      onMount(back, close) {
        back.querySelector("#rf-ok").addEventListener("click", () => {
          const f = back.querySelector("#rf"); const d = formData(f);
          if (!showErrors(f, validate(d, { reason: { required: true, minLen: 3, label: "Reason" } }))) return;
          close(true); onOk(d.reason.trim());
        });
      } });
  }

  // ---------- Credit (udhaar) ledger ----------
  function renderCredit(container) {
    const customers = M().customers.list().filter(c => c.id !== "cus_walk");
    const balances = customers.map(c => ({ c, bal: round2(M().creditLedger.list().filter(l => l.customerId === c.id && l.status === "active").reduce((a, l) => a + (l.type === "debit" ? Number(l.amount) : -Number(l.amount)), 0)) }));
    container.innerHTML = `<section class="card"><div class="card-header"><h1>Credit (udhaar) ledger</h1><span class="spacer"></span><button class="btn btn-primary" id="cr-pay">Record payment</button></div>
      <p class="muted">Debits come from credit sales; credits come from payments and returns. Entries are never erased; reverse with a reason.</p>
      <div class="stat-grid"><div class="card stat"><div class="label">Total outstanding</div><div class="value">${money(balances.reduce((a, b) => a + Math.max(0, b.bal), 0))}</div></div>
      <div class="card stat"><div class="label">Customers with balance</div><div class="value">${balances.filter(b => b.bal > 0).length}</div></div></div>
      <h2>Balances</h2><div class="table-wrap"><table><thead><tr><th scope="col">Customer</th><th scope="col">Credit limit</th><th scope="col" class="num">Balance due</th></tr></thead><tbody>
      ${balances.length ? balances.map(b => `<tr><td>${esc(b.c.name)}</td><td>${money(b.c.creditLimit)}</td><td class="num">${money(b.bal)}</td></tr>`).join("") : `<tr><td colspan="3"><div class="empty"><strong>No customers</strong></div></td></tr>`}</tbody></table></div>
      <h2 style="margin-top:20px">Ledger entries</h2><div id="cr-tbl"></div></section>`;
    container.querySelector("#cr-pay").addEventListener("click", () => openPayment(container, customers));
    const tbl = table({
      rows: () => M().creditLedger.list().sort((a, b) => (a.date < b.date ? 1 : -1)),
      columns: [
        { key: "date", label: "Date", render: r => fmtDate(r.date) },
        { key: "customer", label: "Customer", render: r => esc((M().customers.get(r.customerId) || {}).name || "—") },
        { key: "type", label: "Type", render: r => `<span class="pill ${r.type === "debit" ? "warn" : "ok"}">${r.type === "debit" ? "Debit (owes)" : "Credit (paid)"}</span>` },
        { key: "amount", label: "Amount", num: true, render: r => money(r.amount) },
        { key: "note", label: "Note" },
        { key: "status", label: "Status", render: r => `<span class="pill ${r.status === "active" ? "ok" : "bad"}">${esc(r.status)}</span>` }
      ],
      search: ["note", "type", "status"], filters: [{ key: "type", label: "Type", options: [{ value: "debit", label: "Debit" }, { value: "credit", label: "Credit" }] }], pageSize: 10,
      emptyTitle: "No ledger entries", emptyText: "Credit sales and payments appear here.",
      actions: r => r.status === "active" ? `<button class="btn btn-sm btn-danger" data-rev="${r.id}">Reverse</button>` : "",
      onDraw(el) { el.querySelectorAll("[data-rev]").forEach(b => b.addEventListener("click", () => askReason("Reverse ledger entry", "Reverse entry", (reason) => {
        try { POSData.reverse("creditLedger", b.dataset.rev, reason, "reverse"); toast("Entry reversed.", "success"); renderCredit(container); } catch (e) { toast(e.message, "error"); }
      }))); }
    });
    container.querySelector("#cr-tbl").appendChild(tbl.el);
  }

  function openPayment(container, customers) {
    if (!customers.length) return toast("Add a named customer first.", "error");
    modal({
      title: "Record customer payment",
      body: `<form id="pf" novalidate class="form-grid">
        <div class="full"><label>Customer *<select name="customerId">${customers.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join("")}</select></label></div>
        <div><label>Amount received *<input type="number" name="amount" min="1" step="any" required></label><div class="field-error" data-err="amount"></div></div>
        <div><label>Received into<select name="into"><option value="drawer">Cash drawer (open shift)</option><option value="bank">Bank / outside drawer</option></select></label></div>
        <div class="full modal-actions"><button type="button" class="btn" data-close>Cancel</button><button class="btn btn-primary" type="submit">Save payment</button></div></form>`,
      actions: " ",
      onMount(back, close) {
        const f = back.querySelector("#pf");
        f.addEventListener("submit", (e) => {
          e.preventDefault();
          const d = formData(f);
          if (!showErrors(f, validate(d, { amount: { required: true, number: true, min: 1, label: "Amount" } }))) return;
          const c = M().customers.get(d.customerId);
          const bal = require_balance(c.id);
          if (Number(d.amount) > bal) return showErrors(f, { amount: "Payment is more than the balance due (" + money(bal) + ")." });
          const shift = SalesModule.openShift();
          if (d.into === "drawer" && !shift) return showErrors(f, { amount: "Open a shift to receive cash into the drawer." });
          M().creditLedger.create({ customerId: c.id, type: "credit", amount: Number(d.amount), date: POSData.now(), note: "Payment (" + d.into + ")", status: "active", shiftId: d.into === "drawer" ? shift.id : null, into: d.into });
          close(true); toast("Payment recorded.", "success"); renderCredit(container);
        });
      } });
  }
  function require_balance(id) { return InventoryModule.balanceOf(id); }

  // ---------- Expenses (reverse only) ----------
  function renderExpenses(container) {
    container.innerHTML = `<section class="card"><div class="card-header"><h1>Expenses</h1><span class="spacer"></span><button class="btn btn-primary" id="ex-new">+ New expense</button></div>
      <p class="muted">Expenses paid from the drawer reduce expected cash. Reverse an expense with a reason; it is never erased.</p><div id="ex-tbl"></div></section>`;
    container.querySelector("#ex-new").addEventListener("click", () => openExpense(container));
    const tbl = table({
      rows: () => M().expenses.list().sort((a, b) => (a.date < b.date ? 1 : -1)),
      columns: [
        { key: "date", label: "Date", render: r => fmtDate(r.date) }, { key: "title", label: "Title" }, { key: "category", label: "Category" },
        { key: "paidFrom", label: "Paid from", render: r => r.paidFrom === "drawer" ? "Drawer" : "Other" },
        { key: "amount", label: "Amount", num: true, render: r => money(r.amount) },
        { key: "status", label: "Status", render: r => `<span class="pill ${r.status === "active" ? "ok" : "bad"}">${esc(r.status)}</span>` }
      ],
      search: ["title", "category"], filters: [{ key: "status", label: "Status", options: [{ value: "active", label: "Active" }, { value: "reversed", label: "Reversed" }] }], pageSize: 10,
      emptyTitle: "No expenses", emptyText: "Record shop expenses here.",
      actions: r => r.status === "active" ? `<button class="btn btn-sm btn-danger" data-rev="${r.id}">Reverse</button>` : "",
      onDraw(el) { el.querySelectorAll("[data-rev]").forEach(b => b.addEventListener("click", () => askReason("Reverse expense", "Reverse expense", (reason) => {
        try { POSData.reverse("expenses", b.dataset.rev, reason, "reverse"); toast("Expense reversed.", "success"); renderExpenses(container); } catch (e) { toast(e.message, "error"); }
      }))); }
    });
    container.querySelector("#ex-tbl").appendChild(tbl.el);
  }

  function openExpense(container) {
    const shift = SalesModule.openShift();
    modal({
      title: "New expense",
      body: `<form id="exf" novalidate class="form-grid">
        <div class="full"><label>Title *<input name="title" maxlength="80"></label><div class="field-error" data-err="title"></div></div>
        <div><label>Category<select name="category"><option>Utilities</option><option>Rent</option><option>Maintenance</option><option>Salary</option><option>Transport</option><option>Other</option></select></label></div>
        <div><label>Amount *<input type="number" name="amount" min="1" step="any"></label><div class="field-error" data-err="amount"></div></div>
        <div><label>Date<input type="date" name="date" value="${todayKey()}"></label></div>
        <div><label>Paid from<select name="paidFrom"><option value="drawer">Cash drawer</option><option value="other">Other (not drawer)</option></select></label></div>
        <div class="full modal-actions"><button type="button" class="btn" data-close>Cancel</button><button class="btn btn-primary" type="submit">Save</button></div></form>`,
      actions: " ",
      onMount(back, close) {
        const f = back.querySelector("#exf");
        f.addEventListener("submit", (e) => {
          e.preventDefault();
          const d = formData(f);
          if (!showErrors(f, validate(d, { title: { required: true, label: "Title" }, amount: { required: true, number: true, min: 1, label: "Amount" } }))) return;
          if (d.paidFrom === "drawer" && !shift) return toast("Open a shift to pay from the drawer.", "error");
          M().expenses.create({ title: d.title.trim(), category: d.category, amount: Number(d.amount), date: new Date(d.date).toISOString(), paidFrom: d.paidFrom, shiftId: d.paidFrom === "drawer" ? shift.id : null, status: "active" });
          close(true); toast("Expense saved.", "success"); renderExpenses(container);
        });
      } });
  }

  // ---------- Daily sales report (matches drawer) ----------
  function renderDaily(container) {
    const day = container.dataset.day || todayKey();
    const r = SalesModule.dailyReport(day);
    const s = UI.settings();
    const html = `<div class="print-only"><h1>${esc(s.shopName)}</h1></div>
      <h2>Daily sales report — ${esc(day)}</h2>
      <div class="table-wrap"><table><tbody>
        <tr><th scope="row">Completed sales</th><td class="num">${r.count}</td></tr>
        <tr><th scope="row">Gross sales</th><td class="num">${money(r.gross)}</td></tr>
        <tr><th scope="row">Cash sales</th><td class="num">${money(r.cash)}</td></tr>
        <tr><th scope="row">Card sales</th><td class="num">${money(r.card)}</td></tr>
        <tr><th scope="row">Credit (udhaar) given</th><td class="num">${money(r.credit)}</td></tr>
        <tr><th scope="row">Cash returns refunded</th><td class="num">− ${money(r.cashReturns)}</td></tr>
        <tr><th scope="row">Cash expenses (drawer)</th><td class="num">− ${money(r.expenses)}</td></tr>
        <tr><th scope="row"><strong>Net cash that should be in drawer (today's movement)</strong></th><td class="num"><strong>${money(r.netCashInDrawer)}</strong></td></tr>
        <tr><th scope="row">Drawer expected (opening + movement, all shifts today)</th><td class="num">${money(r.drawerExpected)}</td></tr>
        <tr><th scope="row">Cancelled sales (excluded)</th><td class="num">${r.cancelled}</td></tr>
      </tbody></table></div>
      <p class="muted">Cash in drawer always equals opening cash + cash sales − cash returns − drawer expenses. This report uses the same calculation as the Cash register.</p>`;
    container.innerHTML = `<section class="card"><div class="card-header"><h1>Daily sales report</h1><span class="spacer"></span>
      <label>Day <input type="date" id="dr-day" value="${day}"></label>
      <button class="btn" id="dr-print">Print</button><button class="btn" id="dr-csv">Export CSV</button></div><div id="dr-body">${html}</div></section>`;
    container.querySelector("#dr-day").addEventListener("change", (e) => { container.dataset.day = e.target.value; renderDaily(container); });
    container.querySelector("#dr-print").addEventListener("click", () => printHTML("Daily sales " + day, container.querySelector("#dr-body").innerHTML));
    container.querySelector("#dr-csv").addEventListener("click", () => download("daily-" + day + ".csv", toCSV([["Item", "Amount"], ["Sales", r.count], ["Gross", r.gross], ["Cash", r.cash], ["Card", r.card], ["Credit", r.credit], ["Cash returns", r.cashReturns], ["Expenses", r.expenses], ["Net cash", r.netCashInDrawer], ["Drawer expected", r.drawerExpected]]), "text/csv"));
  }

  // ---------- Notifications ----------
  function renderNotifications(container) {
    const lowStock = M().products.list().filter(p => p.stock <= Number(p.reorderLevel || 0));
    container.innerHTML = `<section class="card"><div class="card-header"><h1>Notifications</h1><span class="spacer"></span><button class="btn" id="nt-read">Mark all read</button></div>
      <div id="nt-tbl"></div>
      <h2 style="margin-top:20px">Low stock now</h2>
      ${lowStock.length ? `<ul>${lowStock.map(p => `<li>${esc(p.name)} — ${p.stock} left (reorder at ${p.reorderLevel})</li>`).join("")}</ul>` : `<p class="muted">Nothing is low right now.</p>`}</section>`;
    const tbl = table({
      rows: () => M().notifications.list(),
      columns: [{ key: "title", label: "Title" }, { key: "message", label: "Message" }, { key: "createdAt", label: "When", render: r => fmtDate(r.createdAt) }, { key: "read", label: "Read", render: r => r.read ? "Yes" : '<span class="pill info">New</span>' }],
      search: ["title", "message"], pageSize: 10,
      emptyTitle: "No notifications", emptyText: "Alerts such as low stock appear here.",
      actions: r => `<button class="btn btn-sm" data-toggle="${r.id}">${r.read ? "Mark unread" : "Mark read"}</button><button class="btn btn-sm btn-danger" data-del="${r.id}">Delete</button>`,
      onDraw(el) {
        el.querySelectorAll("[data-toggle]").forEach(b => b.addEventListener("click", () => { const n = M().notifications.get(b.dataset.toggle); M().notifications.update(n.id, { read: !n.read }); renderNotifications(container); }));
        el.querySelectorAll("[data-del]").forEach(b => b.addEventListener("click", async () => { if (await confirmDialog("Delete notification?", "This removes the notification.", "Delete")) { M().notifications.remove(b.dataset.del); renderNotifications(container); } }));
      }
    });
    container.querySelector("#nt-tbl").appendChild(tbl.el);
    container.querySelector("#nt-read").addEventListener("click", () => { M().notifications.list().forEach(n => { if (!n.read) M().notifications.update(n.id, { read: true }); }); renderNotifications(container); });
  }

  global.FinanceModule = { renderCredit, renderExpenses, renderDaily, renderNotifications };
})(window);