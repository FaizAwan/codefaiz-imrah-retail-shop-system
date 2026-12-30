/*
  data.js — the ONLY file that touches localStorage.
  Every module exposes: list(), get(id), create(item), update(id, patch), remove(id).
  Later, replace the bodies with fetch() calls to an API and the screens keep working.
*/
(function (global) {
  "use strict";

  const STORAGE_KEY = "codefaiz_pos_v1";
  const MODULES = [
    "users", "branches", "categories", "brands", "units", "products", "customers",
    "suppliers", "purchases", "stockAdjustments", "sales", "heldBills", "salesReturns",
    "discounts", "loyaltyTxns", "creditLedger", "shifts", "expenses", "taxRates",
    "commissions", "notifications", "auditLog", "contactMessages", "tenants", "plans",
    "subscriptions", "subscriptionPayments", "settings"
  ];

  function uid(prefix) {
    return (prefix || "id") + "_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }
  function nowISO() { return new Date().toISOString(); }

  function emptyDb() {
    const db = { _version: 1, _savedAt: null };
    MODULES.forEach(m => { db[m] = []; });
    db.settings = [];
    return db;
  }

  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      return JSON.parse(raw);
    } catch (e) {
      console.error("Could not read storage", e);
      return null;
    }
  }

  function save(db) {
    db._savedAt = nowISO();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  }

  let db = load();
  if (!db) {
    db = emptyDb();
    if (global.SAMPLE_DATA) Object.assign(db, JSON.parse(JSON.stringify(global.SAMPLE_DATA)));
    save(db);
  }
  // Make sure every module key exists after updates
  MODULES.forEach(m => { if (!Array.isArray(db[m])) db[m] = []; });

  function audited(action, module, recordId, detail) {
    db.auditLog.push({
      id: uid("log"), at: nowISO(), user: (db.session && db.session.name) || "system",
      action, module, recordId, detail: detail || ""
    });
  }

  function makeModule(name, opts) {
    opts = opts || {};
    return {
      name,
      list() { return db[name].slice(); },
      get(id) { return db[name].find(r => r.id === id) || null; },
      create(item) {
        const rec = Object.assign({ id: uid(opts.prefix || name.slice(0, 3)), createdAt: nowISO() }, item);
        db[name].push(rec);
        if (!opts.noAudit) audited("create", name, rec.id, opts.label ? opts.label(rec) : "");
        save(db);
        return rec;
      },
      update(id, patch) {
        const rec = db[name].find(r => r.id === id);
        if (!rec) throw new Error("Record not found");
        Object.assign(rec, patch, { updatedAt: nowISO() });
        if (!opts.noAudit) audited("update", name, id, opts.label ? opts.label(rec) : "");
        save(db);
        return rec;
      },
      // Hard delete is only used for master data. Transactions use cancel/reverse instead.
      remove(id) {
        const idx = db[name].findIndex(r => r.id === id);
        if (idx < 0) throw new Error("Record not found");
        const [gone] = db[name].splice(idx, 1);
        audited("delete", name, id, opts.label ? opts.label(gone) : "");
        save(db);
        return gone;
      }
    };
  }

  const modules = {};
  MODULES.forEach(m => {
    const hard = ["products","categories","brands","units","customers","suppliers","users","branches",
      "discounts","taxRates","commissions","notifications","contactMessages","tenants","plans","heldBills","settings","loyaltyTxns"];
    modules[m] = makeModule(m, {
      noAudit: m === "auditLog",
      label: r => r.name || r.title || r.invoiceNo || r.id
    });
    modules[m].hardDelete = hard.includes(m);
  });

  // Reversible (never erased): status + reason
  function reverse(moduleName, id, reason, actionLabel) {
    const rec = modules[moduleName].get(id);
    if (!rec) throw new Error("Record not found");
    if (!reason || reason.trim().length < 3) throw new Error("Please give a reason (at least 3 characters).");
    if (rec.status === "cancelled" || rec.status === "reversed") throw new Error("This record is already " + rec.status + ".");
    rec.status = actionLabel === "cancel" ? "cancelled" : "reversed";
    rec.reversalReason = reason.trim();
    rec.reversedAt = nowISO();
    rec.updatedAt = nowISO();
    audited(actionLabel, moduleName, id, reason.trim());
    save(db);
    return rec;
  }

  const api = {
    modules,
    reverse,
    audit: audited,
    session: {
      get() { return db.session || null; },
      set(s) { db.session = s; save(db); },
      clear() { delete db.session; save(db); }
    },
    exportJSON() {
      const copy = JSON.parse(JSON.stringify(db));
      return JSON.stringify(copy, null, 2);
    },
    importJSON(text) {
      const parsed = JSON.parse(text);
      if (typeof parsed !== "object" || parsed === null) throw new Error("File is not a valid backup.");
      const next = emptyDb();
      MODULES.forEach(m => { if (Array.isArray(parsed[m])) next[m] = parsed[m]; });
      next.session = db.session;
      db = next;
      save(db);
      return true;
    },
    resetToSample() {
      db = emptyDb();
      if (global.SAMPLE_DATA) Object.assign(db, JSON.parse(JSON.stringify(global.SAMPLE_DATA)));
      save(db);
    },
    clearAll() { db = emptyDb(); save(db); },
    newId: uid,
    now: nowISO
  };

  global.POSData = api;
})(window);