/* ui.js — shared helpers: escaping, money, dates, toasts, modal, validation, print, export. */
(function (global) {
  "use strict";

  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const settings = () => (POSData.modules.settings.list()[0] || { currencySymbol: "Rs", shopName: "Shop" });
  const money = (n) => (settings().currencySymbol || "Rs") + " " + Number(n || 0).toLocaleString("en-PK", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const fmtDate = (iso) => iso ? new Date(iso).toLocaleString("en-PK", { dateStyle: "medium", timeStyle: "short" }) : "—";
  const dayKey = (iso) => { const d = new Date(iso); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
  const todayKey = () => dayKey(new Date().toISOString());
  const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

  function toast(msg, type) {
    let wrap = document.querySelector(".toast-wrap");
    if (!wrap) { wrap = document.createElement("div"); wrap.className = "toast-wrap"; wrap.setAttribute("role", "status"); wrap.setAttribute("aria-live", "polite"); document.body.appendChild(wrap); }
    const t = document.createElement("div");
    t.className = "toast " + (type || "");
    t.textContent = msg;
    wrap.appendChild(t);
    setTimeout(() => t.remove(), 3200);
  }

  // Modal: returns a Promise<boolean> for confirm; or opens custom content.
  function modal(opts) {
    return new Promise(resolve => {
      const back = document.createElement("div");
      back.className = "modal-backdrop";
      back.innerHTML = `<div class="modal ${opts.wide ? "wide" : ""}" role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <h2 id="modal-title">${esc(opts.title || "")}</h2>
        <div class="modal-body">${opts.body || ""}</div>
        <div class="modal-actions">${opts.actions || `<button class="btn" data-close>Close</button>`}</div></div>`;
      document.body.appendChild(back);
      const modalEl = back.querySelector(".modal");
      const prev = document.activeElement;
      const close = (val) => { back.remove(); document.removeEventListener("keydown", onKey); if (prev && prev.focus) prev.focus(); resolve(val); };
      const onKey = (e) => { if (e.key === "Escape") close(false); if (e.key === "Tab") trapFocus(e, modalEl); };
      document.addEventListener("keydown", onKey);
      back.addEventListener("click", (e) => { if (e.target === back) close(false); });
      back.querySelectorAll("[data-close]").forEach(b => b.addEventListener("click", () => close(false)));
      back.querySelectorAll("[data-confirm]").forEach(b => b.addEventListener("click", () => close(true)));
      if (opts.onMount) opts.onMount(back, close);
      const first = modalEl.querySelector("input,select,textarea,button:not([data-close])") || modalEl.querySelector("button");
      if (first) first.focus();
    });
  }
  function trapFocus(e, root) {
    const f = [...root.querySelectorAll("a,button,input,select,textarea,[tabindex]")].filter(x => !x.disabled);
    if (!f.length) return;
    const first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { last.focus(); e.preventDefault(); }
    else if (!e.shiftKey && document.activeElement === last) { first.focus(); e.preventDefault(); }
  }
  function confirmDialog(title, text, okLabel) {
    return modal({
      title,
      body: `<p>${esc(text)}</p>`,
      actions: `<button class="btn" data-close>Cancel</button><button class="btn btn-danger" data-confirm>${esc(okLabel || "Confirm")}</button>`
    });
  }

  // Validation: rules = { field: { required, label, min, max, number, email, pattern, msg } }
  function validate(data, rules) {
    const errors = {};
    Object.keys(rules).forEach(f => {
      const r = rules[f]; const raw = data[f];
      const v = raw == null ? "" : String(raw).trim();
      if (r.required && v === "") { errors[f] = (r.label || f) + " is required."; return; }
      if (v === "") return;
      if (r.number && isNaN(Number(v))) { errors[f] = (r.label || f) + " must be a number."; return; }
      if (r.min != null && Number(v) < r.min && r.number) { errors[f] = (r.label || f) + " must be at least " + r.min + "."; return; }
      if (r.minLen != null && v.length < r.minLen) { errors[f] = (r.label || f) + " must be at least " + r.minLen + " characters."; return; }
      if (r.max != null && v.length > r.max && !r.number) { errors[f] = (r.label || f) + " must be at most " + r.max + " characters."; return; }
      if (r.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) { errors[f] = "Enter a valid email."; return; }
      if (r.pattern && !r.pattern.test(v)) { errors[f] = r.msg || (r.label || f) + " format is not valid."; }
    });
    return errors;
  }
  function showErrors(form, errors) {
    form.querySelectorAll("[data-err]").forEach(el => el.textContent = "");
    form.querySelectorAll("[aria-invalid]").forEach(el => el.removeAttribute("aria-invalid"));
    let first = null;
    Object.keys(errors).forEach(f => {
      const input = form.querySelector('[name="' + f + '"]');
      const err = form.querySelector('[data-err="' + f + '"]');
      if (err) err.textContent = errors[f];
      if (input) { input.setAttribute("aria-invalid", "true"); if (!first) first = input; }
    });
    if (first) first.focus();
    return Object.keys(errors).length === 0;
  }
  function formData(form) {
    const d = {};
    new FormData(form).forEach((v, k) => d[k] = v);
    return d;
  }

  function download(filename, text, mime) {
    const blob = new Blob([text], { type: mime || "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 500);
  }

  // Simple table-to-CSV exporter for reports
  function toCSV(rows) {
    return rows.map(r => r.map(c => '"' + String(c == null ? "" : c).replace(/"/g, '""') + '"').join(",")).join("\n");
  }

  // Generic paginated/sortable/searchable list used by all CRUD screens
  function table(config) {
    // config: { rows, columns:[{key,label,num,render}], search:[keys], pageSize, emptyTitle, emptyText, actions(row) }
    let state = { q: "", sortKey: null, dir: 1, page: 1, pageSize: config.pageSize || 10, filters: {} };
    const root = document.createElement("div");

    function derive() {
      let rows = config.rows().slice();
      const q = state.q.trim().toLowerCase();
      if (q) rows = rows.filter(r => (config.search || []).some(k => String(r[k] == null ? "" : r[k]).toLowerCase().includes(q)));
      Object.keys(state.filters).forEach(k => {
        const v = state.filters[k];
        if (v) rows = rows.filter(r => String(r[k]) === v);
      });
      if (state.sortKey) rows.sort((a, b) => {
        const x = a[state.sortKey], y = b[state.sortKey];
        if (typeof x === "number" && typeof y === "number") return (x - y) * state.dir;
        return String(x || "").localeCompare(String(y || "")) * state.dir;
      });
      return rows;
    }

    function draw() {
      const all = derive();
      const pages = Math.max(1, Math.ceil(all.length / state.pageSize));
      if (state.page > pages) state.page = pages;
      const start = (state.page - 1) * state.pageSize;
      const pageRows = all.slice(start, start + state.pageSize);
      const filterHtml = (config.filters || []).map(f => `
        <label class="sr-only" for="flt-${f.key}">${esc(f.label)}</label>
        <select id="flt-${f.key}" data-filter="${f.key}"><option value="">${esc(f.label)}: All</option>
          ${f.options.map(o => `<option value="${esc(o.value)}" ${state.filters[f.key] === o.value ? "selected" : ""}>${esc(o.label)}</option>`).join("")}
        </select>`).join("");

      root.innerHTML = `
        <div class="toolbar no-print">
          <label class="sr-only" for="tbl-search">Search</label>
          <input id="tbl-search" type="search" placeholder="Search…" value="${esc(state.q)}" aria-label="Search">
          ${filterHtml}
          <span class="spacer"></span>
          ${config.toolbar || ""}
        </div>
        ${all.length === 0 ? `<div class="empty"><strong>${esc(config.emptyTitle || "Nothing here yet")}</strong>${esc(config.emptyText || "Add your first record to get started.")}</div>` : `
        <div class="table-wrap"><table>
          <thead><tr>${config.columns.map(c => `<th class="${c.num ? "num" : ""}" scope="col" ${c.sortable === false ? "" : `aria-sort="${state.sortKey === c.key ? (state.dir === 1 ? "ascending" : "descending") : "none"}"`}>
            ${c.sortable === false ? esc(c.label) : `<button type="button" data-sort="${c.key}">${esc(c.label)}${state.sortKey === c.key ? (state.dir === 1 ? " ▲" : " ▼") : ""}</button>`}</th>`).join("")}
            <th scope="col">Actions</th></tr></thead>
          <tbody>${pageRows.map(r => `<tr>${config.columns.map(c => `<td class="${c.num ? "num" : ""}">${c.render ? c.render(r) : esc(r[c.key])}</td>`).join("")}
            <td class="no-print"><div class="row">${config.actions ? config.actions(r) : ""}</div></td></tr>`).join("")}</tbody>
        </table></div>
        <div class="pager no-print">
          <span>${all.length} record(s) · page ${state.page} of ${pages}</span>
          <button class="btn btn-sm" data-page="prev" ${state.page <= 1 ? "disabled" : ""}>Previous</button>
          <button class="btn btn-sm" data-page="next" ${state.page >= pages ? "disabled" : ""}>Next</button>
        </div>`}`;

      const s = root.querySelector("#tbl-search");
      if (s) s.addEventListener("input", (e) => { state.q = e.target.value; state.page = 1; draw(); root.querySelector("#tbl-search").focus(); });
      root.querySelectorAll("[data-filter]").forEach(sel => sel.addEventListener("change", e => { state.filters[e.target.dataset.filter] = e.target.value; state.page = 1; draw(); }));
      root.querySelectorAll("[data-sort]").forEach(b => b.addEventListener("click", () => {
        const k = b.dataset.sort;
        if (state.sortKey === k) state.dir = -state.dir; else { state.sortKey = k; state.dir = 1; }
        draw();
      }));
      root.querySelectorAll("[data-page]").forEach(b => b.addEventListener("click", () => {
        state.page += b.dataset.page === "next" ? 1 : -1; draw();
      }));
      if (config.onDraw) config.onDraw(root);
    }

    draw();
    return { el: root, refresh: draw };
  }

  function printHTML(title, bodyHtml) {
    const w = window.open("", "_blank", "width=900,height=700");
    if (!w) { toast("Pop-up blocked. Allow pop-ups to print.", "error"); return; }
    w.document.write(`<!DOCTYPE html><html><head><title>${esc(title)}</title><link rel="stylesheet" href="${new URL("css/style.css", document.baseURI).href}"></head><body style="padding:20px">${bodyHtml}<script>window.onload=()=>window.print();<\/script></body></html>`);
    w.document.close();
  }

  global.UI = { esc, money, fmtDate, dayKey, todayKey, round2, toast, modal, confirmDialog, validate, showErrors, formData, download, toCSV, table, printHTML, settings };
})(window);