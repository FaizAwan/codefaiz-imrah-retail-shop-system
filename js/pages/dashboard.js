/* dashboard.js — main dashboard: KPI totals computed from data, banner, low stock, recent sales. */
(function (global) {
  "use strict";
  const { esc, money, fmtDate, todayKey, round2 } = UI;
  const M = () => POSData.modules;

  function renderDashboard(container) {
    const day = todayKey();
    const report = SalesModule.dailyReport(day);
    const products = M().products.list();
    const low = products.filter(p => p.stock <= Number(p.reorderLevel || 0));
    const stockValue = round2(products.reduce((a, p) => a + p.stock * p.costPrice, 0));
    const outstanding = round2(M().creditLedger.list().filter(l => l.status === "active").reduce((a, l) => a + (l.type === "debit" ? Number(l.amount) : -Number(l.amount)), 0));
    const shift = SalesModule.openShift();
    const recent = M().sales.list().sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 5);

    container.innerHTML = `
      <div class="banner" role="region" aria-label="Dynamic upgrade notice">
        <div><strong>Do you want to make this DYNAMIC?</strong><div class="muted">Your data is saved only in this browser. Read the upgrade path to real logins and a live server.</div></div>
        <span class="spacer"></span>
        <a class="btn btn-primary" href="#/dynamic">Read the upgrade guide</a>
      </div>
      <h1>Dashboard</h1>
      <p class="muted">Today: ${esc(day)} · Shift: ${shift ? '<span class="pill ok">Open</span>' : '<span class="pill bad">Closed</span>'}</p>
      <div class="stat-grid">
        <div class="card stat"><div class="label">Today's gross sales</div><div class="value">${money(report.gross)}</div></div>
        <div class="card stat"><div class="label">Sales count</div><div class="value">${report.count}</div></div>
        <div class="card stat"><div class="label">Net cash movement today</div><div class="value">${money(report.netCashInDrawer)}</div></div>
        <div class="card stat"><div class="label">Stock value (cost)</div><div class="value">${money(stockValue)}</div></div>
        <div class="card stat"><div class="label">Credit outstanding</div><div class="value">${money(outstanding)}</div></div>
        <div class="card stat"><div class="label">Low-stock items</div><div class="value">${low.length}</div></div>
        <div class="card stat"><div class="label">Products</div><div class="value">${products.length}</div></div>
        <div class="card stat"><div class="label">Customers</div><div class="value">${M().customers.list().length}</div></div>
      </div>
      <div class="pos-grid">
        <section class="card" aria-labelledby="rs-h"><div class="card-header"><h2 id="rs-h">Recent sales</h2><span class="spacer"></span><a href="#/sales">All sales</a></div>
          ${recent.length ? `<div class="table-wrap"><table><thead><tr><th scope="col">Invoice</th><th scope="col">When</th><th scope="col" class="num">Total</th><th scope="col">Status</th></tr></thead><tbody>
            ${recent.map(s => `<tr><td>${esc(s.invoiceNo)}</td><td>${fmtDate(s.date)}</td><td class="num">${money(s.total)}</td><td><span class="pill ${s.status === "active" ? "ok" : "bad"}">${esc(s.status)}</span></td></tr>`).join("")}</tbody></table></div>`
          : `<div class="empty"><strong>No sales yet</strong>Complete a sale at the counter.</div>`}</section>
        <section class="card" aria-labelledby="ls-h"><div class="card-header"><h2 id="ls-h">Low stock</h2><span class="spacer"></span><a href="#/stock-report">Stock report</a></div>
          ${low.length ? `<ul>${low.map(p => `<li>${esc(p.name)} — <strong>${p.stock}</strong> left</li>`).join("")}</ul>` : `<div class="empty"><strong>All good</strong>No product is below its reorder level.</div>`}</section>
      </div>
      <div class="row" style="margin-top:16px"><a class="btn btn-primary" href="#/pos">Open counter</a><a class="btn" href="#/daily">Daily sales report</a><a class="btn" href="#/cash">Cash register</a></div>`;
  }

  global.DashboardPage = { renderDashboard };
})(window);