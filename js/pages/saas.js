/*
  saas.js — demo SaaS screens: sign up, login with role switcher, tenant dashboard, super admin.
  DEMO ONLY: no passwords are stored or sent anywhere. Session is kept in localStorage.
*/
(function (global) {
  "use strict";
  const { esc, money, toast, validate, showErrors, formData, table, fmtDate } = UI;
  const M = () => POSData.modules;

  function authShell(title, body) {
    return `<div class="auth-wrap"><div class="auth-card"><h1>${esc(title)}</h1>${body}
      <p class="muted" style="font-size:.85rem;margin-top:12px">Demo only. Do not enter real passwords or card details.</p>
      <p><a href="#/">← Back to website</a></p></div></div>`;
  }

  function signup(container) {
    container.innerHTML = authShell("Create demo account", `
      <form id="su" novalidate class="stack">
        <label>Shop name *<input name="shop" required></label><div class="field-error" data-err="shop"></div>
        <label>Your name *<input name="name" required></label><div class="field-error" data-err="name"></div>
        <label>Email *<input name="email" type="email" required></label><div class="field-error" data-err="email"></div>
        <label>Demo password *<input name="pass" type="password" minlength="6" required autocomplete="new-password" aria-describedby="pw-h"></label>
        <p id="pw-h" class="muted" style="font-size:.8rem">Not stored. This demo does not keep passwords.</p><div class="field-error" data-err="pass"></div>
        <label>Plan<select name="plan"><option value="pln_basic">Starter — PKR 6,000 / month</option></select></label>
        <button class="btn btn-primary" type="submit" style="width:100%">Create demo account</button>
      </form>`);
    const f = container.querySelector("#su");
    f.addEventListener("submit", (e) => {
      e.preventDefault();
      const d = formData(f);
      if (!showErrors(f, validate(d, { shop: { required: true, label: "Shop name" }, name: { required: true, label: "Name" }, email: { required: true, email: true, label: "Email" }, pass: { required: true, minLen: 6, label: "Password" } }))) return;
      const tenant = M().tenants.create({ name: d.shop, owner: d.name, email: d.email, status: "trial", planId: d.plan });
      M().subscriptions.create({ tenantId: tenant.id, planId: d.plan, startDate: POSData.now(), endDate: new Date(Date.now() + 30 * 864e5).toISOString(), status: "trial" });
      POSData.session.set({ role: "tenant", name: d.name, email: d.email, tenantId: tenant.id });
      toast("Demo account created.", "success");
      location.hash = "#/tenant";
    });
  }

  function login(container) {
    container.innerHTML = authShell("Log in (demo)", `
      <form id="li" novalidate class="stack">
        <label>Role<select name="role" id="li-role"><option value="owner">Shop owner (tenant)</option><option value="cashier">Cashier (POS app)</option><option value="admin">Super admin</option></select></label>
        <label>Email *<input name="email" type="email" required value="owner@demo.local"></label><div class="field-error" data-err="email"></div>
        <label>Demo password<input name="pass" type="password" autocomplete="off" placeholder="Any value works in demo"></label>
        <button class="btn btn-primary" type="submit" style="width:100%">Log in</button>
      </form>`);
    const f = container.querySelector("#li");
    f.addEventListener("submit", (e) => {
      e.preventDefault();
      const d = formData(f);
      if (!showErrors(f, validate(d, { email: { required: true, email: true, label: "Email" } }))) return;
      if (d.role === "admin") { POSData.session.set({ role: "admin", name: "Super admin", email: d.email }); location.hash = "#/admin"; }
      else if (d.role === "cashier") { POSData.session.set({ role: "cashier", name: "Ali (Cashier)", email: d.email }); location.hash = "#/app"; }
      else { POSData.session.set({ role: "owner", name: "Owner", email: d.email, tenantId: "ten_demo" }); location.hash = "#/tenant"; }
      toast("Logged in (demo).", "success");
    });
  }

  // Tenant dashboard: subscription, usage, plan info
  function tenantDashboard(container) {
    const s = POSData.session.get();
    const tenant = s && s.tenantId ? M().tenants.get(s.tenantId) : M().tenants.list()[0];
    const sub = M().subscriptions.list().find(x => x.tenantId === (tenant && tenant.id));
    const plan = sub ? M().plans.get(sub.planId) : null;
    const pays = M().subscriptionPayments.list().filter(p => sub && p.subscriptionId === sub.id);
    container.innerHTML = `
      <div class="banner" role="region" aria-label="Dynamic upgrade notice"><div><strong>Do you want to make this DYNAMIC?</strong><div class="muted">Demo tenant data is stored in this browser only.</div></div><span class="spacer"></span><a class="btn btn-primary" href="#/dynamic">Read guide</a></div>
      <h1>${esc(tenant ? tenant.name : "Tenant")} — dashboard</h1>
      <div class="stat-grid">
        <div class="card stat"><div class="label">Plan</div><div class="value">${esc(plan ? plan.name : "—")}</div></div>
        <div class="card stat"><div class="label">Monthly price</div><div class="value">${plan ? money(plan.price) : "—"}</div></div>
        <div class="card stat"><div class="label">Subscription status</div><div class="value">${esc(sub ? sub.status : "—")}</div></div>
        <div class="card stat"><div class="label">Branches / users</div><div class="value">${M().branches.list().length} / ${M().users.list().length}</div></div>
      </div>
      <section class="card"><h2>Subscription payments (demo)</h2>
        ${pays.length ? `<div class="table-wrap"><table><thead><tr><th scope="col">Date</th><th scope="col">Method</th><th scope="col" class="num">Amount</th><th scope="col">Status</th></tr></thead><tbody>${pays.map(p => `<tr><td>${fmtDate(p.paidAt)}</td><td>${esc(p.method)}</td><td class="num">${money(p.amount)}</td><td>${esc(p.status)}</td></tr>`).join("")}</tbody></table></div>` : `<div class="empty"><strong>No payments</strong></div>`}
        <div class="row" style="margin-top:12px"><a class="btn btn-primary" href="#/app">Open POS app</a><a class="btn" href="#/">Website</a><button class="btn" id="lo">Log out</button></div>
      </section>`;
    container.querySelector("#lo").addEventListener("click", () => { POSData.session.clear(); location.hash = "#/login"; });
  }

  // Super admin: tenants, plans, subscriptions, subscription payments (reverse only)
  function adminPanel(container) {
    container.innerHTML = `
      <div class="banner"><div><strong>Super admin (demo)</strong><div class="muted">Manage tenants, plans and subscriptions. Payments are never erased.</div></div><span class="spacer"></span><button class="btn" id="ad-out">Log out</button></div>
      <div class="row" role="tablist" aria-label="Admin sections">
        <button class="btn btn-sm" data-tab="tenants" role="tab" aria-selected="true">Tenants</button>
        <button class="btn btn-sm" data-tab="plans" role="tab">Plans</button>
        <button class="btn btn-sm" data-tab="subs" role="tab">Subscriptions</button>
        <button class="btn btn-sm" data-tab="pays" role="tab">Payments</button>
      </div><div id="ad-body" style="margin-top:12px"></div>`;
    container.querySelector("#ad-out").addEventListener("click", () => { POSData.session.clear(); location.hash = "#/login"; });
    const body = container.querySelector("#ad-body");
    const show = (tab) => {
      container.querySelectorAll("[data-tab]").forEach(b => b.setAttribute("aria-selected", String(b.dataset.tab === tab)));
      body.innerHTML = "";
      if (tab === "tenants") CRUD.renderCRUD(body, { key: "tenants", title: "Tenants", singular: "tenant", store: M().tenants,
        fields: [{ name: "name", label: "Shop name", required: true, full: true }, { name: "owner", label: "Owner", required: true }, { name: "email", label: "Email", type: "email", required: true }, { name: "status", label: "Status", type: "select", options: [{ value: "trial", label: "Trial" }, { value: "active", label: "Active" }, { value: "suspended", label: "Suspended" }] }, { name: "planId", label: "Plan", type: "select", ref: "plans" }],
        columns: [{ key: "name", label: "Shop" }, { key: "owner", label: "Owner" }, { key: "status", label: "Status" }],
        search: ["name", "owner", "email"], rowLabel: r => r.name });
      if (tab === "plans") CRUD.renderCRUD(body, { key: "plans", title: "Plans", singular: "plan", store: M().plans,
        fields: [{ name: "name", label: "Plan name", required: true }, { name: "price", label: "Price (PKR / month)", type: "number", required: true, number: true, min: 0 }, { name: "features", label: "Features", type: "textarea", full: true }, { name: "active", label: "Active", type: "checkbox", default: true, full: true }],
        columns: [{ key: "name", label: "Plan" }, { key: "price", label: "Price", num: true, render: r => money(r.price) }],
        search: ["name"], rowLabel: r => r.name });
      if (tab === "subs") CRUD.renderCRUD(body, { key: "subscriptions", title: "Subscriptions", singular: "subscription", store: M().subscriptions,
        fields: [{ name: "tenantId", label: "Tenant", type: "select", ref: "tenants" }, { name: "planId", label: "Plan", type: "select", ref: "plans" }, { name: "status", label: "Status", type: "select", options: [{ value: "trial", label: "Trial" }, { value: "active", label: "Active" }, { value: "cancelled", label: "Cancelled" }] }],
        columns: [{ key: "tenantId", label: "Tenant", render: r => esc((M().tenants.get(r.tenantId) || {}).name || "—") }, { key: "status", label: "Status" }],
        search: ["status"], rowLabel: r => r.status });
      if (tab === "pays") renderPayments(body);
    };
    container.querySelectorAll("[data-tab]").forEach(b => b.addEventListener("click", () => show(b.dataset.tab)));
    show("tenants");
  }

  function renderPayments(container) {
    container.innerHTML = `<p class="muted">Payments are recorded and never erased. Reverse one with a reason.</p><div id="pay-tbl"></div>`;
    const tbl = table({
      rows: () => M().subscriptionPayments.list(),
      columns: [{ key: "paidAt", label: "Date", render: r => fmtDate(r.paidAt) }, { key: "method", label: "Method" }, { key: "amount", label: "Amount", num: true, render: r => money(r.amount) }, { key: "status", label: "Status", render: r => `<span class="pill ${r.status === "paid" ? "ok" : "bad"}">${esc(r.status)}</span>` }],
      search: ["method", "status"], pageSize: 10,
      emptyTitle: "No payments", emptyText: "Demo payments appear here.",
      actions: r => r.status === "paid" ? `<button class="btn btn-sm btn-danger" data-rev="${r.id}">Reverse</button>` : "",
      onDraw(el) { el.querySelectorAll("[data-rev]").forEach(b => b.addEventListener("click", () => {
        UI.modal({ title: "Reverse payment", body: `<label>Reason (required)<textarea id="pr"></textarea></label><div class="field-error" id="pr-e"></div>`,
          actions: `<button class="btn" data-close>Back</button><button class="btn btn-danger" id="pr-ok">Reverse</button>`,
          onMount(back, close) { back.querySelector("#pr-ok").addEventListener("click", () => {
            const v = back.querySelector("#pr").value.trim();
            if (v.length < 3) { back.querySelector("#pr-e").textContent = "Please write a reason."; return; }
            try { POSData.reverse("subscriptionPayments", b.dataset.rev, v, "reverse"); close(true); toast("Payment reversed.", "success"); renderPayments(container); }
            catch (e) { toast(e.message, "error"); }
          }); } });
      })); }
    });
    container.querySelector("#pay-tbl").appendChild(tbl.el);
  }

  global.SaasPages = { signup, login, tenantDashboard, adminPanel };
})(window);