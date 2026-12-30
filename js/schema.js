/*
  schema.js — sample data + field definitions used by the generic CRUD screens.
  Keep sample data realistic but generic (PKR currency, Pakistani shop names).
*/
(function (global) {
  "use strict";

  const today = new Date();
  const iso = (d) => d.toISOString();
  const daysAgo = (n, h) => { const d = new Date(today); d.setDate(d.getDate() - n); d.setHours(h || 10, 0, 0, 0); return iso(d); };
  const todayAt = (h, m) => { const d = new Date(today); d.setHours(h, m || 0, 0, 0); return iso(d); };

  global.SAMPLE_DATA = {
    settings: [{ id: "set_main", shopName: "CodeFaiz Mart", currency: "PKR", currencySymbol: "Rs", address: "Main Bazaar, Lahore", phone: "0300-0000000", footer: "Thank you for shopping with us!", lowStockLevel: 5 }],
    users: [
      { id: "usr_owner", name: "Owner", email: "owner@demo.local", role: "owner", branchId: "br_main", active: true },
      { id: "usr_cash", name: "Ali (Cashier)", email: "cashier@demo.local", role: "cashier", branchId: "br_main", active: true }
    ],
    branches: [{ id: "br_main", name: "Main Branch", address: "Main Bazaar, Lahore", phone: "0300-0000000", active: true }],
    categories: [
      { id: "cat_grocery", name: "Grocery", description: "Daily kitchen items", active: true },
      { id: "cat_beverage", name: "Beverages", description: "Drinks and juices", active: true },
      { id: "cat_stationery", name: "Stationery", description: "Pens, copies, files", active: true }
    ],
    brands: [
      { id: "brd_nestle", name: "Nestle", active: true },
      { id: "brd_local", name: "Local", active: true }
    ],
    units: [
      { id: "unt_pcs", name: "Piece", short: "pc", active: true },
      { id: "unt_kg", name: "Kilogram", short: "kg", active: true },
      { id: "unt_ltr", name: "Litre", short: "ltr", active: true }
    ],
    products: [
      { id: "prd_rice", sku: "GR-001", barcode: "8901000000011", name: "Basmati Rice 5kg", categoryId: "cat_grocery", brandId: "brd_local", unitId: "unt_pcs", costPrice: 1100, salePrice: 1300, stock: 24, reorderLevel: 5, taxRate: 0, active: true },
      { id: "prd_oil", sku: "GR-002", barcode: "8901000000028", name: "Cooking Oil 1L", categoryId: "cat_grocery", brandId: "brd_local", unitId: "unt_ltr", costPrice: 380, salePrice: 430, stock: 18, reorderLevel: 6, taxRate: 0, active: true },
      { id: "prd_sugar", sku: "GR-003", barcode: "8901000000035", name: "Sugar 1kg", categoryId: "cat_grocery", brandId: "brd_local", unitId: "unt_kg", costPrice: 150, salePrice: 175, stock: 3, reorderLevel: 5, taxRate: 0, active: true },
      { id: "prd_milk", sku: "BV-001", barcode: "8901000000042", name: "Milk Pack 1L", categoryId: "cat_beverage", brandId: "brd_nestle", unitId: "unt_ltr", costPrice: 210, salePrice: 240, stock: 40, reorderLevel: 10, taxRate: 0, active: true },
      { id: "prd_juice", sku: "BV-002", barcode: "8901000000059", name: "Orange Juice 1L", categoryId: "cat_beverage", brandId: "brd_nestle", unitId: "unt_ltr", costPrice: 180, salePrice: 220, stock: 12, reorderLevel: 4, taxRate: 0, active: true },
      { id: "prd_pen", sku: "ST-001", barcode: "8901000000066", name: "Ball Pen Blue", categoryId: "cat_stationery", brandId: "brd_local", unitId: "unt_pcs", costPrice: 25, salePrice: 40, stock: 120, reorderLevel: 20, taxRate: 0, active: true }
    ],
    customers: [
      { id: "cus_walk", name: "Walk-in Customer", phone: "", email: "", address: "", creditLimit: 0, loyaltyPoints: 0, active: true },
      { id: "cus_ahmed", name: "Ahmed Raza", phone: "0321-1111111", email: "ahmed@example.com", address: "Gulberg", creditLimit: 5000, loyaltyPoints: 35, active: true }
    ],
    suppliers: [
      { id: "sup_metro", name: "Metro Wholesale", phone: "042-111222", email: "sales@metro.example", address: "Shah Alam Market", active: true }
    ],
    discounts: [
      { id: "dis_ramadan", name: "Weekend 5% off", type: "percent", value: 5, minAmount: 1000, active: true }
    ],
    taxRates: [{ id: "tax_none", name: "No tax", rate: 0, active: true }, { id: "tax_gst", name: "GST 17%", rate: 17, active: true }],
    commissions: [{ id: "com_ali", salesmanName: "Ali (Cashier)", rate: 2, active: true }],
    plans: [
      { id: "pln_basic", name: "Starter", price: 6000, currency: "PKR", period: "month", features: "1 branch, 2 users", active: true }
    ],
    tenants: [{ id: "ten_demo", name: "CodeFaiz Mart", owner: "Owner", email: "owner@demo.local", status: "active", planId: "pln_basic" }],
    subscriptions: [{ id: "sub_demo", tenantId: "ten_demo", planId: "pln_basic", startDate: daysAgo(10, 9), endDate: daysAgo(-20, 9), status: "active" }],
    subscriptionPayments: [{ id: "spy_1", subscriptionId: "sub_demo", amount: 6000, method: "bank transfer", paidAt: daysAgo(10, 9), status: "paid" }],
    notifications: [{ id: "not_1", title: "Low stock: Sugar 1kg", message: "Only 3 left. Reorder soon.", createdAt: daysAgo(0, 8), read: false }],
    contactMessages: [{ id: "msg_1", name: "Sara", email: "sara@example.com", message: "Do you support barcode scanners?", createdAt: daysAgo(2, 11), read: false }],
    purchases: [
      { id: "pur_1", invoiceNo: "PUR-0001", supplierId: "sup_metro", date: daysAgo(7, 10), items: [{ productId: "prd_rice", qty: 20, cost: 1100 }, { productId: "prd_oil", qty: 15, cost: 380 }], total: 27700, status: "received" }
    ],
    stockAdjustments: [
      { id: "adj_1", productId: "prd_pen", type: "damage", qty: -5, reason: "Broken in transit", date: daysAgo(3, 12), status: "active" }
    ],
    expenses: [
      { id: "exp_1", title: "Electricity bill", category: "Utilities", amount: 4500, date: daysAgo(4, 9), status: "active" },
      { id: "exp_2", title: "Shop cleaning", category: "Maintenance", amount: 800, date: daysAgo(1, 9), status: "active" }
    ],
    shifts: [
      { id: "shf_prev", cashier: "Ali (Cashier)", openedAt: daysAgo(1, 9), openingCash: 5000, closedAt: daysAgo(1, 21), closingCash: 9200, status: "closed", expectedCash: 9200 }
    ],
    sales: [
      { id: "sal_1", invoiceNo: "INV-0001", customerId: "cus_walk", shiftId: "shf_prev", date: daysAgo(1, 11), items: [{ productId: "prd_milk", name: "Milk Pack 1L", qty: 2, price: 240, discount: 0, tax: 0 }], subtotal: 480, discount: 0, tax: 0, total: 480, paid: 480, paymentMethod: "cash", status: "active", salesmanName: "Ali (Cashier)", commission: 9.6 }
    ],
    heldBills: [],
    salesReturns: [],
    creditLedger: [],
    loyaltyTxns: [],
    auditLog: [{ id: "log_seed", at: daysAgo(7, 9), user: "system", action: "create", module: "products", recordId: "prd_rice", detail: "Seed data" }]
  };
})(window);