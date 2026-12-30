/*
  admin.js — Users & roles, Settings, Audit log (read-only), Backup (export/import JSON),
  and the "Do you want to make this DYNAMIC?" explainer page.
*/
(function (global) {
  "use strict";
  const { esc, money, toast, modal, confirmDialog, validate, showErrors, formData, table, fmtDate, download, printHTML } = UI;
  const M = () => POSData.modules;

  // ---------- Users & roles ----------
  function renderUsers(container) {
    CRUD.renderCRUD(container, { key: "users", title: "Users & roles", singular: "user", store: M().users,
      intro: "Owner has full access. Cashier can sell, hold bills, process returns and open/close shifts. (Demo: roles are shown; no real login.)",
      fields: [
        { name: "name", label: "Full name", required: true, max: 80, full: true },
        { name: "email", label: "Email", type: "email", required: true },
        { name: "role", label: "Role", type: "select", options: [{ value: "owner", label: "Owner" }, { value: "cashier", label: "Cashier" }] },
        { name: "branchId", label: "Branch", type: "select", ref: "branches" },
        { name: "active", label: "Active", type: "checkbox", default: true, full: true }
      ],
      beforeSave(d, rec) {
        if (rec && rec.role === "owner" && d.role !== "owner" && M().users.list().filter(u => u.role === "owner").length <= 1) return "There must be at least one owner.";
        if (M().users.list().some(u => u.email === d.email && (!rec || u.id !== rec.id))) return "That email is already used.";
        return null;
      },
      columns: [{ key: "name", label: "Name" }, { key: "email", label: "Email" }, { key: "role", label: "Role", render: r => `<span class="pill info">${esc(r.role)}</span>` }, { key: "active", label: "Active", render: r => r.active ? "Yes" : "No" }],
      search: ["name", "email", "role"], filters: [{ key: "role", label: "Role", options: [{ value: "owner", label: "Owner" }, { value: "cashier", label: "Cashier" }] }],
      rowLabel: r => r.name });
  }

  // ---------- Settings ----------
  function renderSettings(container) {
    const s = M().settings.list()[0] || { id: "set_main" };
    container.innerHTML = `<section class="card"><div class="card-header"><h1>Settings</h1></div>
      <form id="setf" novalidate class="form-grid">
        <div class="full"><label>Shop name *<input name="shopName" value="${esc(s.shopName || "")}" maxlength="80"></label><div class="field-error" data-err="shopName"></div></div>
        <div><label>Currency code<input name="currency" value="${esc(s.currency || "PKR")}" maxlength="5"></label></div>
        <div><label>Currency symbol<input name="currencySymbol" value="${esc(s.currencySymbol || "Rs")}" maxlength="5"></label></div>
        <div class="full"><label>Address<textarea name="address">${esc(s.address || "")}</textarea></label></div>
        <div><label>Phone<input name="phone" value="${esc(s.phone || "")}" maxlength="20"></label></div>
        <div><label>Low stock default<input type="number" min="0" name="lowStockLevel" value="${esc(s.lowStockLevel || 5)}"></label></div>
        <div class="full"><label>Receipt footer<input name="footer" value="${esc(s.footer || "")}" maxlength="120"></label></div>
        <div class="full"><button class="btn btn-primary" type="submit">Save settings</button></div>
      </form></section>`;
    container.querySelector("#setf").addEventListener("submit", (e) => {
      e.preventDefault();
      const f = e.target; const d = formData(f);
      if (!showErrors(f, validate(d, { shopName: { required: true, label: "Shop name" } }))) return;
      d.lowStockLevel = Number(d.lowStockLevel || 5);
      if (M().settings.list()[0]) M().settings.update(s.id, d); else M().settings.create(Object.assign({ id: "set_main" }, d));
      toast("Settings saved.", "success");
    });
  }

  // ---------- Audit log (read only) ----------
  function renderAudit(container) {
    const tbl = table({
      rows: () => M().auditLog.list().sort((a, b) => (a.at < b.at ? 1 : -1)),
      columns: [
        { key: "at", label: "When", render: r => fmtDate(r.at) }, { key: "user", label: "User" },
        { key: "action", label: "Action", render: r => `<span class="pill info">${esc(r.action)}</span>` },
        { key: "module", label: "Module" }, { key: "recordId", label: "Record" }, { key: "detail", label: "Detail" }
      ],
      search: ["user", "action", "module", "recordId", "detail"],
      filters: [{ key: "action", label: "Action", options: ["create", "update", "delete", "cancel", "reverse"].map(a => ({ value: a, label: a })) }],
      pageSize: 15,
      emptyTitle: "No activity yet", emptyText: "Every change is logged here automatically.",
      actions: () => `<span class="muted">Read only</span>`
    });
    container.innerHTML = `<section class="card"><div class="card-header"><h1>Audit log</h1></div><p class="muted">Written automatically. Entries cannot be edited or deleted.</p><div id="al-tbl"></div></section>`;
    container.querySelector("#al-tbl").appendChild(tbl.el);
  }

  // ---------- Backup (export/import) ----------
  function renderBackup(container) {
    container.innerHTML = `<section class="card"><div class="card-header"><h1>Backup, import & reset</h1></div>
      <p class="muted">All data lives in this browser only. Export a JSON file regularly as a backup. Importing replaces current data.</p>
      <div class="row">
        <button class="btn btn-primary" id="bk-exp">Export data (JSON)</button>
        <label class="btn" style="cursor:pointer">Import data (JSON)<input type="file" id="bk-imp" accept="application/json" class="sr-only"></label>
        <button class="btn" id="bk-sample">Load sample data</button>
        <button class="btn btn-danger" id="bk-clear">Erase all data</button>
      </div>
      <p class="muted" id="bk-msg" role="status"></p></section>`;
    container.querySelector("#bk-exp").addEventListener("click", () => download("codefaiz-pos-backup-" + new Date().toISOString().slice(0, 10) + ".json", POSData.exportJSON(), "application/json"));
    container.querySelector("#bk-imp").addEventListener("change", async (e) => {
      const file = e.target.files[0]; if (!file) return;
      if (!(await confirmDialog("Import backup?", "This replaces all current data in this browser.", "Import"))) { e.target.value = ""; return; }
      try { POSData.importJSON(await file.text()); toast("Backup imported.", "success"); location.reload(); }
      catch (err) { toast("Import failed: " + err.message, "error"); }
    });
    container.querySelector("#bk-sample").addEventListener("click", async () => {
      if (!(await confirmDialog("Load sample data?", "Current data will be replaced with sample data.", "Load sample"))) return;
      POSData.resetToSample(); toast("Sample data loaded.", "success"); setTimeout(() => location.reload(), 400);
    });
    container.querySelector("#bk-clear").addEventListener("click", async () => {
      if (!(await confirmDialog("Erase ALL data?", "Every record in this browser will be deleted. Export a backup first.", "Erase everything"))) return;
      POSData.clearAll(); toast("All data erased.", "success"); setTimeout(() => location.reload(), 400);
    });
  }

  // ---------- Contact messages ----------
  function renderMessages(container) {
    CRUD.renderCRUD(container, { key: "contactMessages", title: "Contact messages", singular: "message", store: M().contactMessages,
      fields: [{ name: "name", label: "Name", required: true }, { name: "email", label: "Email", type: "email", required: true }, { name: "message", label: "Message", type: "textarea", required: true, full: true }, { name: "read", label: "Read", type: "checkbox", default: false, full: true }],
      columns: [{ key: "name", label: "From" }, { key: "email", label: "Email" }, { key: "createdAt", label: "Received", render: r => fmtDate(r.createdAt) }, { key: "read", label: "Read", render: r => r.read ? "Yes" : '<span class="pill info">New</span>' }],
      search: ["name", "email", "message"], rowLabel: r => r.name });
  }

  // ---------- DYNAMIC explainer ----------
  function renderDynamic(container) {
    container.innerHTML = `<section class="card stack">
      <h1>Do you want to make this DYNAMIC?</h1>
      <p>Right now every record is saved only in <strong>this browser</strong> (localStorage). That means:</p>
      <ul>
        <li>Data does not sync between computers, phones or cashiers.</li>
        <li>Clearing the browser or switching browsers loses the data (export a backup first).</li>
        <li>Logins are a demo only. There is no real password security or multi-user access.</li>
      </ul>
      <h2>The next step</h2>
      <p>The screens already talk to one file (<code>js/data.js</code>). To go live, the storage is replaced by a server API written in <strong>Python</strong> with a <strong>PostgreSQL</strong> database, which gives real logins, many users, roles and a live server.</p>
      <h2>Upgrade steps</h2>
      <ol>
        <li>Install Python 3.11+, PostgreSQL 15+ and create a database named <code>pos</code>.</li>
        <li>Create the tables from the data model in this app (products, sales, purchases, shifts, ledger, and so on) using a migration tool such as Alembic.</li>
        <li>Build a REST API with FastAPI or Flask. Each module gets list, get, create, update and delete endpoints, plus cancel and reverse for transactions.</li>
        <li>Add password hashing (bcrypt/argon2), login sessions or JWT tokens, and role checks (owner/cashier).</li>
        <li>In <code>js/data.js</code>, replace each localStorage call with <code>fetch()</code> to your API. Keep the same function names so the screens do not change.</li>
        <li>Move the cash math and totals to the server so that drawer cash and reports are always consistent for every user.</li>
        <li>Deploy the API and database to a server, and serve the static front end over HTTPS.</li>
      </ol>
      <p class="muted">Until then, keep regular JSON backups from the Backup page.</p>
      <div class="row"><a class="btn" href="#/dashboard">Back to dashboard</a><a class="btn" href="#/backup">Go to backup</a></div>
    </section>`;
  }

  global.AdminModule = { renderUsers, renderSettings, renderAudit, renderBackup, renderMessages, renderDynamic };
})(window);