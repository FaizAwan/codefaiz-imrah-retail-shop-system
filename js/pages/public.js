/* public.js — public pages: Home, About, Features, Services, Contact Us. No invented testimonials or numbers. */
(function (global) {
  "use strict";
  const { esc } = UI;

  function nav(active) {
    const items = [["home", "Home", "#/"], ["about", "About", "#/about"], ["features", "Features", "#/features"], ["services", "Services", "#/services"], ["pricing", "Pricing", "#/pricing"], ["contact", "Contact Us", "#/contact"]];
    return `<header class="public-nav"><a class="brand" href="#/">CodeFaiz POS</a>
      <nav aria-label="Main">${items.map(([k, l, h]) => `<a class="link" href="${h}" ${active === k ? 'aria-current="page"' : ""}>${l}</a>`).join(" ")}</nav>
      <a class="btn" href="#/login">Log in</a><a class="btn btn-primary" href="#/signup">Sign up</a></header>`;
  }
  const footer = `<footer class="footer">CodeFaiz POS demo · Prices in PKR · <a href="#/contact">Contact us</a></footer>`;

  function page(container, active, body) {
    container.innerHTML = `${nav(active)}<main id="main">${body}</main>${footer}`;
  }

  function home(container) {
    page(container, "home", `
      <section class="hero"><div class="hero-inner">
        <div><h1>Point of sale for shops that want order</h1>
          <p class="lead">Sell at the counter, keep stock accurate, track udhaar and see the day's cash match the drawer.</p>
          <div class="row"><a class="btn btn-primary" href="#/signup">Start a trial</a><a class="btn" href="#/features">See features</a></div></div>
        <div class="card"><h2>Built for a retail shop</h2><ul><li>Fast counter with barcode scan</li><li>Stock, purchases and returns</li><li>Credit (udhaar) ledger</li><li>Cash shifts and daily report</li></ul></div>
      </div></section>
      <section class="section"><h2>Why shops use it</h2><div class="grid-3">
        <div class="card"><h3>Simple to learn</h3><p class="muted">Big buttons, clear screens and keyboard support.</p></div>
        <div class="card"><h3>Cash that adds up</h3><p class="muted">Drawer expectations use the same numbers as the daily report.</p></div>
        <div class="card"><h3>Nothing erased</h3><p class="muted">Sales and purchases are cancelled or reversed with a reason, and every change is logged.</p></div>
      </div></section>`);
  }

  function about(container) {
    page(container, "about", `<section class="section"><h1>About</h1>
      <p>CodeFaiz POS is a demonstration point of sale and retail management system. It runs in your browser and stores its data locally, so you can try every screen without a server.</p>
      <p>The product is designed so that a future Python and PostgreSQL backend can replace the local storage without rewriting the screens.</p></section>`);
  }

  function features(container) {
    page(container, "features", `<section class="section"><h1>Features</h1><div class="grid-3">
      ${["Products, categories, brands and units", "Barcode scanning and labels", "Customers, suppliers and purchases", "Stock adjustments and stock reports", "Sales, held bills and returns", "Discounts, offers and loyalty points", "Credit (udhaar) ledger", "Cash register, shifts and expenses", "Salesman commission and tax rates", "Users, roles and branches", "Audit log and notifications", "Printable reports and JSON backup"].map(f => `<div class="card"><h3>${esc(f)}</h3></div>`).join("")}
      </div></section>`);
  }

  function services(container) {
    page(container, "services", `<section class="section"><h1>Services</h1><div class="grid-3">
      <div class="card"><h3>Setup</h3><p class="muted">Install, load your product list and set your tax and branch details.</p></div>
      <div class="card"><h3>Training</h3><p class="muted">Short guided sessions for owners and cashiers.</p></div>
      <div class="card"><h3>Upgrades</h3><p class="muted">Move from browser storage to a live server with real logins.</p></div></div></section>`);
  }

  function pricing(container) {
    page(container, "pricing", `<section class="section"><h1>Pricing</h1>
      <div class="card pricing-card" style="max-width:420px"><h2>Starter</h2><p class="price">PKR 6,000 <small>/ month</small></p>
      <ul><li>1 branch</li><li>2 users</li><li>All POS modules</li></ul><a class="btn btn-primary" href="#/signup">Choose Starter</a></div>
      <p class="muted" style="margin-top:12px">Demo only. No payment is taken on this page.</p></section>`);
  }

  function contact(container) {
    page(container, "contact", `<section class="section"><h1>Contact Us</h1>
      <form id="cform" novalidate class="card form-grid" style="max-width:640px">
        <div><label>Name *<input name="name" required></label><div class="field-error" data-err="name"></div></div>
        <div><label>Email *<input name="email" type="email" required></label><div class="field-error" data-err="email"></div></div>
        <div class="full"><label>Message *<textarea name="message" required></textarea></label><div class="field-error" data-err="message"></div></div>
        <div class="full"><button class="btn btn-primary" type="submit">Send message</button></div>
      </form></section>`);
    const f = container.querySelector("#cform");
    f.addEventListener("submit", (e) => {
      e.preventDefault();
      const d = UI.formData(f);
      if (!UI.showErrors(f, UI.validate(d, { name: { required: true, label: "Name" }, email: { required: true, email: true, label: "Email" }, message: { required: true, minLen: 5, label: "Message" } }))) return;
      POSData.modules.contactMessages.create({ name: d.name, email: d.email, message: d.message, createdAt: POSData.now(), read: false });
      f.reset(); UI.toast("Thanks! Your message was saved.", "success");
    });
  }

  global.PublicPages = { home, about, features, services, pricing, contact };
})(window);