/*
  inventory.js — Products, Categories, Brands, Units, Barcode labels, Customers, Suppliers,
  Purchases (cancel/reverse), Stock adjustments (reverse), Tax rates, Commissions, Branches.
*/
(function (global) {
  "use strict";
  const { esc, money, toast, modal, confirmDialog, validate, showErrors, formData, table, round2, fmtDate, toCSV, download, printHTML } = UI;
  const M = () => POSData.modules;
  const lookup = (store, id) => { const r = store && store.get(id); return r ? (r.name || r.title) : "—"; };

  // ---------- Products ----------
  function renderProducts(container) {
    const s = UI.settings();
    CRUD.renderCRUD(container, {
      key: "products", title: "Products", singular: "product", store: M().products,
      intro: "Products you sell. Stock changes automatically from sales, purchases, returns and adjustments.",
      fields: [
        { name: "name", label: "Product name", required: true, minLen: 2, max: 120, full: true },
        { name: "sku", label: "SKU", required: true, max: 30 },
        { name: "barcode", label: "Barcode", max: 30, pattern: /^[0-9A-Za-z-]*$/, patternMsg: "Barcode may use letters, numbers and dashes only." },
        { name: "categoryId", label: "Category", type: "select", ref: "categories" },
        { name: "brandId", label: "Brand", type: "select", ref: "brands" },
        { name: "unitId", label: "Unit", type: "select", ref: "units" },
        { name: "costPrice", label: "Cost price", type: "number", required: true, number: true, min: 0 },
        { name: "salePrice", label: "Sale price", type: "number", required: true, number: true, min: 0 },
        { name: "stock", label: "Opening stock", type: "number", required: true, number: true, min: 0, default: 0 },
        { name: "reorderLevel", label: "Reorder level", type: "number", number: true, min: 0, default: 5 },
        { name: "taxRate", label: "Tax %", type: "number", number: true, min: 0, default: 0 },
        { name: "active", label: "Active", type: "checkbox", default: true, full: true }
      ],
      beforeSave(d, rec) {
        if (M().products.list().some(p => p.sku === d.sku && (!rec || p.id !== rec.id))) return "SKU already exists.";
        if (d.barcode && M().products.list().some(p => p.barcode === d.barcode && (!rec || p.id !== rec.id))) return "Barcode already used by another product.";
        if (d.salePrice < d.costPrice) return "Sale price is below cost price. Please check.";
        return null;
      },
      columns: [
        { key: "sku", label: "SKU" }, { key: "name", label: "Name" },
        { key: "category", label: "Category", render: r => esc(lookup(M().categories, r.categoryId)) },
        { key: "salePrice", label: "Price", num: true, render: r => money(r.salePrice) },
        { key: "stock", label: "Stock", num: true, render: r => r.stock <= Number(r.reorderLevel || 0) ? `<span class="pill warn">${r.stock} low</span>` : r.stock }
      ],
      search: ["name", "sku", "barcode"],
      filters: [{ key: "active", label: "Status", options: [{ value: "true", label: "Active" }, { value: "false", label: "Inactive" }] }],
      rowLabel: r => r.name,
      extra: r => `<p class="muted">Barcode: ${esc(r.barcode || "—")} · Currency: ${esc(s.currency || "PKR")}</p>`
    });
  }

  // ---------- Categories / Brands / Units / Tax / Commissions / Branches ----------
  function renderCategories(c) {
    CRUD.renderCRUD(c, { key: "categories", title: "Categories", singular: "category", store: M().categories,
      fields: [{ name: "name", label: "Name", required: true, max: 60 }, { name: "description", label: "Description", type: "textarea", full: true }, { name: "active", label: "Active", type: "checkbox", default: true, full: true }],
      columns: [{ key: "name", label: "Name" }, { key: "description", label: "Description" }, { key: "active", label: "Active", render: r => r.active !== false ? "Yes" : "No" }],
      search: ["name", "description"], rowLabel: r => r.name });
  }
  function renderBrands(c) {
    CRUD.renderCRUD(c, { key: "brands", title: "Brands", singular: "brand", store: M().brands,
      fields: [{ name: "name", label: "Name", required: true, max: 60 }, { name: "active", label: "Active", type: "checkbox", default: true, full: true }],
      columns: [{ key: "name", label: "Brand" }, { key: "active", label: "Active", render: r => r.active !== false ? "Yes" : "No" }],
      search: ["name"], rowLabel: r => r.name });
  }
  function renderUnits(c) {
    CRUD.renderCRUD(c, { key: "units", title: "Units", singular: "unit", store: M().units,
      fields: [{ name: "name", label: "Unit name", required: true, max: 40 }, { name: "short", label: "Short form", required: true, max: 10 }, { name: "active", label: "Active", type: "checkbox", default: true, full: true }],
      columns: [{ key: "name", label: "Unit" }, { key: "short", label: "Short" }],
      search: ["name", "short"], rowLabel: r => r.name });
  }
  function renderTax(c) {
    CRUD.renderCRUD(c, { key: "taxRates", title: "Tax rates", singular: "tax rate", store: M().taxRates,
      intro: "Tax is added on taxable lines at the product's tax %. Tax rates here are reference values.",
      fields: [{ name: "name", label: "Name", required: true, max: 40 }, { name: "rate", label: "Rate %", type: "number", required: true, number: true, min: 0 }, { name: "active", label: "Active", type: "checkbox", default: true, full: true }],
      columns: [{ key: "name", label: "Name" }, { key: "rate", label: "Rate", num: true, render: r => r.rate + "%" }],
      search: ["name"], rowLabel: r => r.name });
  }
  function renderCommissions(c) {
    CRUD.renderCRUD(c, { key: "commissions", title: "Salesman commission", singular: "commission", store: M().commissions,
      intro: "Commission % is calculated on each sale by the salesman chosen at the counter.",
      fields: [{ name: "salesmanName", label: "Salesman", required: true, max: 60 }, { name: "rate", label: "Commission %", type: "number", required: true, number: true, min: 0 }, { name: "active", label: "Active", type: "checkbox", default: true, full: true }],
      columns: [{ key: "salesmanName", label: "Salesman" }, { key: "rate", label: "Rate", num: true, render: r => r.rate + "%" }],
      search: ["salesmanName"], rowLabel: r => r.salesmanName });
  }
  function renderBranches(c) {
    CRUD.renderCRUD(c, { key: "branches", title: "Branches", singular: "branch", store: M().branches,
      fields: [{ name: "name", label: "Branch name", required: true, max: 80 }, { name: "address", label: "Address", type: "textarea", full: true }, { name: "phone", label: "Phone", max: 20 }, { name: "active", label: "Active", type: "checkbox", default: true, full: true }],
      columns: [{ key: "name", label: "Branch" }, { key: "phone", label: "Phone" }],
      search: ["name", "phone"], rowLabel: r => r.name });
  }

  // ---------- Barcode labels ----------
  function renderLabels(container) {
    const prods = M().products.list();
    container.innerHTML = `<section class="card"><div class="card-header"><h1>Barcode labels</h1><span class="spacer"></span><button class="btn btn-primary" id="lbl-print" ${prods.length ? "" : "disabled"}>Print selected labels</button></div>
      <p class="muted">Pick products and how many labels to print. Each label shows the name, price and barcode number (printable as text; connect a label printer later).</p>
      ${prods.length ? `<div class="table-wrap"><table><thead><tr><th scope="col"><span class="sr-only">Select</span></th><th scope="col">Product</th><th scope="col">Barcode</th><th scope="col" class="num">Price</th><th scope="col">Copies</th></tr></thead><tbody>
      ${prods.map(p => `<tr><td><input type="checkbox" data-pick="${p.id}" aria-label="Select ${esc(p.name)}"></td><td>${esc(p.name)}</td><td>${esc(p.barcode || "—")}</td><td class="num">${money(p.salePrice)}</td><td><label class="sr-only" for="cp-${p.id}">Copies for ${esc(p.name)}</label><input id="cp-${p.id}" type="number" min="1" value="1" style="width:80px" data-copies="${p.id}"></td></tr>`).join("")}
      </tbody></table></div>` : `<div class="empty"><strong>No products</strong>Add products first.</div>`}</section>`;
    const btn = container.querySelector("#lbl-print");
    if (btn) btn.addEventListener("click", () => {
      const picks = [...container.querySelectorAll("[data-pick]:checked")].map(i => i.dataset.pick);
      if (!picks.length) return toast("Select at least one product.", "error");
      const html = picks.map(id => {
        const p = M().products.get(id);
        const n = Math.max(1, Math.floor(Number(container.querySelector(`[data-copies="${id}"]`).value || 1)));
        return Array.from({ length: n }).map(() => `<div style="display:inline-block;width:220px;border:1px dashed #999;padding:8px;margin:4px;text-align:center;font-family:monospace"><div>${esc(p.name)}</div><strong>${money(p.salePrice)}</strong><div style="letter-spacing:2px">|||| ${esc(p.barcode || p.sku)} ||||</div></div>`).join("");
      }).join("");
      printHTML("Barcode labels", html);
    });
  }

  // ---------- Customers (with credit limit) ----------
  function renderCustomers(c) {
    CRUD.renderCRUD(c, { key: "customers", title: "Customers", singular: "customer", store: M().customers,
      intro: "Walk-in Customer is the default for cash sales and cannot hold credit.",
      fields: [
        { name: "name", label: "Full name", required: true, max: 80, full: true },
        { name: "phone", label: "Phone", max: 20, pattern: /^[0-9+\-\s]*$/, patternMsg: "Phone may contain digits, + and - only." },
        { name: "email", label: "Email", type: "email" },
        { name: "address", label: "Address", type: "textarea", full: true },
        { name: "creditLimit", label: "Credit limit (Rs)", type: "number", number: true, min: 0, default: 0 },
        { name: "active", label: "Active", type: "checkbox", default: true, full: true }
      ],
      beforeSave(d, rec) { if (rec && rec.id === "cus_walk") return "Walk-in Customer cannot be edited."; return null; },
      columns: [{ key: "name", label: "Name" }, { key: "phone", label: "Phone" }, { key: "creditLimit", label: "Credit limit", num: true, render: r => money(r.creditLimit) }, { key: "loyaltyPoints", label: "Points", num: true }],
      search: ["name", "phone", "email"], rowLabel: r => r.name,
      extra: r => `<p>Balance due: <strong>${money(balanceOf(r.id))}</strong></p>` });
  }
  function balanceOf(customerId) {
    return round2(M().creditLedger.list().filter(l => l.customerId === customerId && l.status === "active").reduce((a, l) => a + (l.type === "debit" ? Number(l.amount) : -Number(l.amount)), 0));
  }

  // ---------- Suppliers ----------
  function renderSuppliers(c) {
    CRUD.renderCRUD(c, { key: "suppliers", title: "Suppliers", singular: "supplier", store: M().suppliers,
      fields: [{ name: "name", label: "Supplier name", required: true, max: 80, full: true }, { name: "phone", label: "Phone", max: 20 }, { name: "email", label: "Email", type: "email" }, { name: "address", label: "Address", type: "textarea", full: true }, { name: "active", label: "Active", type: "checkbox", default: true, full: true }],
      columns: [{ key: "name", label: "Supplier" }, { key: "phone", label: "Phone" }, { key: "email", label: "Email" }],
      search: ["name", "phone", "email"], rowLabel: r => r.name });
  }

  // ---------- Purchases (cancel/reverse, never erase) ----------
  function renderPurchases(container) {
    container.innerHTML = `<section class="card"><div class="card-header"><h1>Purchases</h1><span class="spacer"></span><button class="btn btn-primary" id="pur-new">+ New purchase</button></div>
      <p class="muted">Receiving stock from suppliers. Purchases are never erased: reverse one with a reason and the stock is taken back.</p><div id="pur-tbl"></div></section>`;
    container.querySelector("#pur-new").addEventListener("click", () => openPurchase(container));
    const tbl = table({
      rows: () => M().purchases.list(),
      columns: [
        { key: "invoiceNo", label: "Invoice" }, { key: "date", label: "Date", render: r => fmtDate(r.date) },
        { key: "supplier", label: "Supplier", render: r => esc(lookup(M().suppliers, r.supplierId)) },
        { key: "total", label: "Total", num: true, render: r => money(r.total) },
        { key: "status", label: "Status", render: r => `<span class="pill ${r.status === "received" ? "ok" : "bad"}">${esc(r.status)}</span>` }
      ],
      search: ["invoiceNo"], filters: [{ key: "status", label: "Status", options: [{ value: "received", label: "Received" }, { value: "reversed", label: "Reversed" }] }], pageSize: 10,
      emptyTitle: "No purchases", emptyText: "Record a purchase when stock arrives.",
      actions: r => `<button class="btn btn-sm" data-view="${r.id}">View</button>${r.status === "received" ? `<button class="btn btn-sm btn-danger" data-rev="${r.id}">Reverse</button>` : ""}`,
      onDraw(el) {
        el.querySelectorAll("[data-view]").forEach(b => b.addEventListener("click", () => {
          const p = M().purchases.get(b.dataset.view);
          modal({ title: "Purchase " + p.invoiceNo, wide: true, body: `<div class="table-wrap"><table><thead><tr><th scope="col">Product</th><th scope="col" class="num">Qty</th><th scope="col" class="num">Cost</th></tr></thead><tbody>${p.items.map(i => `<tr><td>${esc(lookup(M().products, i.productId))}</td><td class="num">${i.qty}</td><td class="num">${money(i.cost)}</td></tr>`).join("")}</tbody></table></div>${p.reversalReason ? `<p>Reversed: ${esc(p.reversalReason)}</p>` : ""}`, actions: `<button class="btn" data-close>Close</button>` });
        }));
        el.querySelectorAll("[data-rev]").forEach(b => b.addEventListener("click", () => reversePurchase(b.dataset.rev, () => renderPurchases(container))));
      }
    });
    container.querySelector("#pur-tbl").appendChild(tbl.el);
  }

  function openPurchase(container) {
    const prods = M().products.list();
    const sups = M().suppliers.list();
    if (!sups.length || !prods.length) return toast("Add at least one supplier and one product first.", "error");
    modal({
      title: "New purchase", wide: true,
      body: `<form id="pf" novalidate class="form-grid">
        <div><label>Supplier *<select name="supplierId">${sups.map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join("")}</select></label></div>
        <div><label>Date<input type="date" name="date" value="${new Date().toISOString().slice(0, 10)}"></label></div>
        <div class="full"><label>Product *<select name="productId">${prods.map(p => `<option value="${p.id}">${esc(p.name)}</option>`).join("")}</select></label></div>
        <div><label>Quantity *<input type="number" name="qty" min="1" step="1" required></label><div class="field-error" data-err="qty"></div></div>
        <div><label>Cost per unit *<input type="number" name="cost" min="0" step="any" required></label><div class="field-error" data-err="cost"></div></div>
        <div class="full modal-actions"><button type="button" class="btn" data-close>Cancel</button><button class="btn btn-primary" type="submit">Save purchase</button></div></form>`,
      actions: " ",
      onMount(back, close) {
        const f = back.querySelector("#pf");
        f.addEventListener("submit", (e) => {
          e.preventDefault();
          const d = formData(f);
          const errs = validate(d, { qty: { required: true, number: true, min: 1, label: "Quantity" }, cost: { required: true, number: true, min: 0, label: "Cost" } });
          if (!showErrors(f, errs)) return;
          const invoiceNo = "PUR-" + String(M().purchases.list().length + 1).padStart(4, "0");
          const item = { productId: d.productId, qty: Number(d.qty), cost: Number(d.cost) };
          const total = round2(item.qty * item.cost);
          M().purchases.create({ invoiceNo, supplierId: d.supplierId, date: new Date(d.date || Date.now()).toISOString(), items: [item], total, status: "received" });
          const p = M().products.get(item.productId);
          M().products.update(p.id, { stock: p.stock + item.qty, costPrice: item.cost });
          close(true); toast("Purchase " + invoiceNo + " saved and stock increased.", "success"); renderPurchases(container);
        });
      } });
  }

  function reversePurchase(id, after) {
    const p = M().purchases.get(id);
    askReason("Reverse purchase " + p.invoiceNo, "Reverse purchase", (reason) => {
      try {
        // Only reverse if stock still exists
        for (const i of p.items) { const prod = M().products.get(i.productId); if (prod && prod.stock < i.qty) return toast("Cannot reverse: " + prod.name + " stock is already sold.", "error"); }
        p.items.forEach(i => { const prod = M().products.get(i.productId); if (prod) M().products.update(prod.id, { stock: prod.stock - i.qty }); });
        POSData.reverse("purchases", id, reason, "reverse");
        toast("Purchase reversed.", "success"); after && after();
      } catch (e) { toast(e.message, "error"); }
    });
  }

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

  // ---------- Stock adjustments (reverse, never erase) ----------
  function renderAdjustments(container) {
    container.innerHTML = `<section class="card"><div class="card-header"><h1>Stock adjustments</h1><span class="spacer"></span><button class="btn btn-primary" id="adj-new">+ New adjustment</button></div>
      <p class="muted">Use for damage, loss, found stock or count corrections. Reverse an adjustment with a reason; stock is restored.</p><div id="adj-tbl"></div></section>`;
    container.querySelector("#adj-new").addEventListener("click", () => openAdjustment(container));
    const tbl = table({
      rows: () => M().stockAdjustments.list(),
      columns: [
        { key: "date", label: "Date", render: r => fmtDate(r.date) },
        { key: "product", label: "Product", render: r => esc(lookup(M().products, r.productId)) },
        { key: "type", label: "Type" }, { key: "qty", label: "Qty", num: true, render: r => (r.qty > 0 ? "+" : "") + r.qty },
        { key: "reason", label: "Reason" },
        { key: "status", label: "Status", render: r => `<span class="pill ${r.status === "active" ? "ok" : "bad"}">${esc(r.status)}</span>` }
      ],
      search: ["reason", "type"], filters: [{ key: "type", label: "Type", options: ["damage", "loss", "found", "count"].map(t => ({ value: t, label: t })) }], pageSize: 10,
      emptyTitle: "No adjustments", emptyText: "Stock adjustments appear here.",
      actions: r => r.status === "active" ? `<button class="btn btn-sm btn-danger" data-rev="${r.id}">Reverse</button>` : "",
      onDraw(el) { el.querySelectorAll("[data-rev]").forEach(b => b.addEventListener("click", () => {
        askReason("Reverse adjustment", "Reverse adjustment", (reason) => {
          const a = M().stockAdjustments.get(b.dataset.rev);
          const p = M().products.get(a.productId);
          if (p) M().products.update(p.id, { stock: p.stock - a.qty });
          POSData.reverse("stockAdjustments", a.id, reason, "reverse");
          toast("Adjustment reversed.", "success"); renderAdjustments(container);
        });
      })); }
    });
    container.querySelector("#adj-tbl").appendChild(tbl.el);
  }

  function openAdjustment(container) {
    const prods = M().products.list();
    if (!prods.length) return toast("Add products first.", "error");
    modal({
      title: "New stock adjustment",
      body: `<form id="af" novalidate class="form-grid">
        <div class="full"><label>Product *<select name="productId">${prods.map(p => `<option value="${p.id}">${esc(p.name)} (stock ${p.stock})</option>`).join("")}</select></label></div>
        <div><label>Type *<select name="type"><option value="damage">Damage</option><option value="loss">Loss</option><option value="found">Found</option><option value="count">Count correction</option></select></label></div>
        <div><label>Quantity (use − to reduce) *<input type="number" name="qty" step="1" required></label><div class="field-error" data-err="qty"></div></div>
        <div class="full"><label>Reason *<textarea name="reason"></textarea></label><div class="field-error" data-err="reason"></div></div>
        <div class="full modal-actions"><button type="button" class="btn" data-close>Cancel</button><button class="btn btn-primary" type="submit">Save</button></div></form>`,
      actions: " ",
      onMount(back, close) {
        const f = back.querySelector("#af");
        f.addEventListener("submit", (e) => {
          e.preventDefault();
          const d = formData(f);
          if (!showErrors(f, validate(d, { qty: { required: true, number: true, label: "Quantity" }, reason: { required: true, minLen: 3, label: "Reason" } }))) return;
          const qty = Math.trunc(Number(d.qty));
          if (qty === 0) return showErrors(f, { qty: "Quantity cannot be zero." });
          const p = M().products.get(d.productId);
          if (p.stock + qty < 0) return showErrors(f, { qty: "This would make stock negative (stock is " + p.stock + ")." });
          M().stockAdjustments.create({ productId: d.productId, type: d.type, qty, reason: d.reason.trim(), date: POSData.now(), status: "active" });
          M().products.update(p.id, { stock: p.stock + qty });
          close(true); toast("Adjustment saved.", "success"); renderAdjustments(container);
        });
      } });
  }

  // ---------- Stock report (printable / CSV) ----------
  function renderStockReport(container) {
    const rows = M().products.list();
    const total = rows.reduce((a, p) => a + p.stock * p.costPrice, 0);
    container.innerHTML = `<section class="card"><div class="card-header"><h1>Stock report</h1><span class="spacer"></span>
      <button class="btn" id="sr-print">Print</button><button class="btn" id="sr-csv">Export CSV</button></div>
      <div class="stat-grid"><div class="card stat"><div class="label">Products</div><div class="value">${rows.length}</div></div>
      <div class="card stat"><div class="label">Stock value (cost)</div><div class="value">${money(total)}</div></div>
      <div class="card stat"><div class="label">Low stock</div><div class="value">${rows.filter(p => p.stock <= p.reorderLevel).length}</div></div></div>
      <div class="table-wrap" id="sr-body"></div></section>`;
    const body = container.querySelector("#sr-body");
    body.innerHTML = `<table><thead><tr><th scope="col">SKU</th><th scope="col">Product</th><th scope="col" class="num">Stock</th><th scope="col" class="num">Reorder</th><th scope="col" class="num">Cost</th><th scope="col" class="num">Value</th></tr></thead><tbody>
      ${rows.length ? rows.map(p => `<tr><td>${esc(p.sku)}</td><td>${esc(p.name)}</td><td class="num">${p.stock}</td><td class="num">${p.reorderLevel}</td><td class="num">${money(p.costPrice)}</td><td class="num">${money(p.stock * p.costPrice)}</td></tr>`).join("") : `<tr><td colspan="6"><div class="empty"><strong>No products</strong></div></td></tr>`}</tbody></table>`;
    container.querySelector("#sr-print").addEventListener("click", () => printHTML("Stock report", container.querySelector("section").outerHTML));
    container.querySelector("#sr-csv").addEventListener("click", () => download("stock.csv", toCSV([["SKU", "Product", "Stock", "Reorder", "Cost", "Value"], ...rows.map(p => [p.sku, p.name, p.stock, p.reorderLevel, p.costPrice, p.stock * p.costPrice])]), "text/csv"));
  }

  global.InventoryModule = { renderProducts, renderCategories, renderBrands, renderUnits, renderTax, renderCommissions, renderBranches, renderLabels, renderCustomers, renderSuppliers, renderPurchases, renderAdjustments, renderStockReport, balanceOf };
})(window);