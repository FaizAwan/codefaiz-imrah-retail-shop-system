/*
  crud.js — generic CRUD engine for master-data modules.
  A module definition describes its fields; this file draws list, create, edit, view and delete.
*/
(function (global) {
  "use strict";
  const { esc, toast, modal, confirmDialog, validate, showErrors, formData, table } = UI;

  // def: { key, title, singular, fields:[{name,label,type,options,required,number,min,email,ref,full}],
  //        columns:[{key,label,num,render}], search:[], filters:[], store: POSData.modules.x, rowLabel(r), extra(r) }
  function renderCRUD(container, def) {
    const store = def.store;

    function refsOf(field) {
      if (field.type !== "select" || !field.ref) return field.options || [];
      return POSData.modules[field.ref].list().filter(x => x.active !== false).map(x => ({ value: x.id, label: x.name || x.title || x.id }));
    }

    function formHtml(rec) {
      return `<form id="crud-form" novalidate class="form-grid">
        ${def.fields.map(f => {
          const val = rec ? (rec[f.name] == null ? "" : rec[f.name]) : (f.default != null ? f.default : "");
          let input;
          if (f.type === "select") {
            input = `<select id="f-${f.name}" name="${f.name}">${refsOf(f).map(o => `<option value="${esc(o.value)}" ${String(val) === String(o.value) ? "selected" : ""}>${esc(o.label)}</option>`).join("")}</select>`;
          } else if (f.type === "textarea") {
            input = `<textarea id="f-${f.name}" name="${f.name}">${esc(val)}</textarea>`;
          } else if (f.type === "checkbox") {
            return `<label class="full"><span><input type="checkbox" name="${f.name}" ${val !== false ? "checked" : ""}> ${esc(f.label)}</span></label>`;
          } else {
            input = `<input id="f-${f.name}" name="${f.name}" type="${f.type || "text"}" value="${esc(val)}" ${f.placeholder ? `placeholder="${esc(f.placeholder)}"` : ""} ${f.type === "number" ? 'inputmode="decimal" step="any"' : ""}>`;
          }
          return `<div class="${f.full ? "full" : ""}"><label for="f-${f.name}">${esc(f.label)}${f.required ? " *" : ""} ${input}</label><div class="field-error" data-err="${f.name}" aria-live="polite"></div></div>`;
        }).join("")}
        <div class="full modal-actions"><button type="button" class="btn" data-close>Cancel</button><button type="submit" class="btn btn-primary">${rec ? "Save changes" : "Create"}</button></div>
      </form>`;
    }

    function rulesOf() {
      const r = {};
      def.fields.forEach(f => {
        r[f.name] = { required: f.required, label: f.label, number: f.type === "number", min: f.min, email: f.type === "email", minLen: f.minLen, max: f.max, pattern: f.pattern, msg: f.patternMsg };
      });
      return r;
    }

    function openForm(rec) {
      modal({
        title: (rec ? "Edit " : "New ") + def.singular,
        body: formHtml(rec),
        actions: " ",
        onMount(back, close) {
          const form = back.querySelector("#crud-form");
          form.addEventListener("submit", (e) => {
            e.preventDefault();
            const data = formData(form);
            def.fields.forEach(f => { if (f.type === "checkbox") data[f.name] = !!form.querySelector(`[name="${f.name}"]`).checked; });
            if (!showErrors(form, validate(data, rulesOf()))) return;
            def.fields.forEach(f => { if (f.type === "number" && data[f.name] !== "") data[f.name] = Number(data[f.name]); });
            if (def.beforeSave) { const msg = def.beforeSave(data, rec); if (msg) { toast(msg, "error"); return; } }
            try {
              if (rec) { store.update(rec.id, data); toast(def.singular + " updated.", "success"); }
              else { store.create(data); toast(def.singular + " created.", "success"); }
              close(true);
              refresh();
            } catch (err) { toast(err.message || "Could not save.", "error"); }
          });
        }
      });
    }

    function openView(rec) {
      const rows = def.fields.map(f => `<dt>${esc(f.label)}</dt><dd>${esc(f.type === "select" ? (refsOf(f).find(o => o.value === rec[f.name]) || {}).label || rec[f.name] : (f.type === "checkbox" ? (rec[f.name] !== false ? "Yes" : "No") : rec[f.name]))}</dd>`).join("");
      modal({
        title: def.singular + " details",
        wide: false,
        body: `<div class="detail"><dl>${rows}</dl>${def.extra ? def.extra(rec) : ""}</div>`,
        actions: `<button class="btn" data-close>Close</button><button class="btn" id="v-edit">Edit</button>`,
        onMount(back, close) {
          back.querySelector("#v-edit").addEventListener("click", () => { close(false); openForm(rec); });
        }
      });
    }

    async function doDelete(rec) {
      const ok = await confirmDialog("Delete " + def.singular + "?", "This removes “" + (def.rowLabel ? def.rowLabel(rec) : rec.name) + "” permanently. This cannot be undone.", "Delete");
      if (!ok) return;
      try { store.remove(rec.id); toast(def.singular + " deleted.", "success"); refresh(); }
      catch (err) { toast(err.message, "error"); }
    }

    const tbl = table({
      rows: () => store.list(),
      columns: def.columns,
      search: def.search || [],
      filters: def.filters || [],
      pageSize: 10,
      emptyTitle: "No " + def.title.toLowerCase() + " yet",
      emptyText: def.emptyText || "Click “New” to add your first one.",
      toolbar: `<button class="btn btn-primary" data-new>+ New ${esc(def.singular)}</button>`,
      actions: (r) => `<button class="btn btn-sm" data-view="${r.id}">View</button><button class="btn btn-sm" data-edit="${r.id}">Edit</button><button class="btn btn-sm btn-danger" data-del="${r.id}">Delete</button>`,
      onDraw(el) {
        el.querySelector("[data-new]").addEventListener("click", () => openForm(null));
        el.querySelectorAll("[data-view]").forEach(b => b.addEventListener("click", () => openView(store.get(b.dataset.view))));
        el.querySelectorAll("[data-edit]").forEach(b => b.addEventListener("click", () => openForm(store.get(b.dataset.edit))));
        el.querySelectorAll("[data-del]").forEach(b => b.addEventListener("click", () => doDelete(store.get(b.dataset.del))));
      }
    });

    function refresh() { tbl.refresh(); }
    container.innerHTML = `<section class="card" aria-labelledby="h-${def.key}"><div class="card-header"><h1 id="h-${def.key}">${esc(def.title)}</h1></div>${def.intro ? `<p class="muted">${esc(def.intro)}</p>` : ""}</section>`;
    container.querySelector(".card").appendChild(tbl.el);
  }

  global.CRUD = { renderCRUD };
})(window);