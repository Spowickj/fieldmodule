/* FIELD MODULE — landing + shop.
   Products, prices and available payment gateways come ONLY from the license API (/api/products).
   Buy flow: contact + gateway -> POST /api/pay/create -> payment link (pay_url) -> poll /api/order -> key shown. */
const CONFIG = {
  telegram: "https://t.me/FieldModuleBot",
  telegramLabel: "@FieldModuleBot",
  channel: "https://t.me/fieldmodule",
  channelLabel: "@fieldmodule",
  api: "https://b3116588bd45c675-109-122-200-75.serveousercontent.com",
  pollMs: 3000,
  store: "fm_orders_v2"
};

(function () {
  "use strict";
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const nf = (n) => Number(n || 0).toLocaleString("ru-RU");
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  // Served by the license server itself -> same-origin API (no hardcoded tunnel URL).
  // GitHub Pages (if ever re-enabled) falls back to CONFIG.api.
  let API_BASE = CONFIG.api || "";
  const GUIDE_URL = "https://api.github.com/repos/Spowickj/fieldmodule/contents/api.txt";
  const api = () => String((localStorage.getItem("fm_api") || "") || API_BASE || "").replace(/\/+$/, "");
  async function resolveApi() {
    if (!/(^|\.)github\.io$/i.test(location.hostname)) { API_BASE = ""; return; }
    try {
      const r = await fetch(GUIDE_URL + "?t=" + Date.now(), { cache: "no-store" });
      if (r.ok) {
        const j = await r.json();
        let t = "";
        try { t = atob(String(j.content || "").replace(/\s+/g, "")); } catch (e) {}
        t = t.trim();
        if (/^https:\/\//.test(t)) { API_BASE = t.replace(/\/+$/, ""); return; }
      }
    } catch (e) {}
  }

  let activeGroup = "sp";
  let PRODUCTS = [];
  let GATEWAYS = [];
  let pollTimer = null;

  /* ---------- toast ---------- */
  let toastTimer = null;
  function toast(msg, bad) {
    const el = $("#toast");
    if (!el) return;
    el.textContent = msg;
    el.style.borderColor = bad ? "var(--red)" : "var(--line2)";
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 4200);
  }

  /* ---------- network (tunnel is flaky: retry 5xx/network) ---------- */
  async function jpost(path, body) {
    for (let i = 0; i < 5; i++) {
      try {
        const r = await fetch(api() + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body || {}) });
        const j = await r.json().catch(() => ({}));
        if (r.ok || r.status === 400 || r.status === 404 || r.status === 409 || r.status === 429 || r.status === 503) return j;
      } catch (e) {}
      await sleep(1000 + i * 500);
    }
    return { ok: false, error: "network" };
  }
  async function jget(path) {
    for (let i = 0; i < 8; i++) {
      try {
        const r = await fetch(api() + path, { cache: "no-store" });
        if (r.ok) return r.json();
        if (r.status < 500) return { ok: false, error: "http " + r.status };
      } catch (e) {}
      await sleep(1000 + i * 500);
    }
    return { ok: false, error: "network" };
  }

  /* ---------- locals ---------- */
  function orderStore() { try { return JSON.parse(localStorage.getItem(CONFIG.store) || "{}"); } catch (e) { return {}; } }
  function saveOrder(oid, obj) { try { const m = orderStore(); m[oid] = Object.assign({ ts: Date.now() }, obj); localStorage.setItem(CONFIG.store, JSON.stringify(m)); } catch (e) {} }
  function loadOrder(oid) { return orderStore()[oid] || null; }

  /* ---------- pricing grid (server products) ---------- */
  function planCard(p) {
    const per = p.days > 0 ? "≈ " + Math.round(p.price / p.days) + " ₽ / день" : "один платёж · без продлений";
    const hit = p.days === 30 ? " is-hit" : "";
    const badge = p.days === 30 ? '<span class="plan-badge">ХИТ</span>' : (p.days === 0 ? '<span class="plan-badge">БЕЗ СРОКА</span>' : "");
    const feats = String(p.features || "").split(";").map((x) => x.trim()).filter(Boolean).map((x) => "<li>" + esc(x) + "</li>").join("");
    return '<article class="plan' + hit + '">' + badge +
      '<div class="plan-title">' + esc(p.title) + '</div>' +
      '<div class="plan-price">' + nf(p.price) + ' <small>₽</small></div>' +
      '<div class="plan-per">' + per + '</div>' +
      '<ul>' + feats + '</ul>' +
      '<button class="btn ' + (p.days === 30 ? "btn-primary" : "btn-ghost") + '" type="button" data-buy="' + esc(p.id) + '">Купить</button>' +
      '</article>';
  }

  function renderPlans() {
    const box = $("#plans");
    if (!box) return;
    const list = PRODUCTS.filter((p) => (p.group || "sp") === activeGroup);
    if (!list.length) {
      box.innerHTML = '<div class="plan" style="grid-column:1/-1"><div class="plan-title">Тарифы недоступны</div><div class="plan-per">сервер лицензий не ответил — обнови страницу</div></div>';
      return;
    }
    box.innerHTML = list.map(planCard).join("");
  }

  function setGroup(key) {
    activeGroup = key === "goh" ? "goh" : "sp";
    $$(".ps-btn").forEach((b) => {
      const on = b.dataset.tab === activeGroup;
      b.classList.toggle("is-active", on);
      b.setAttribute("aria-selected", on ? "true" : "false");
    });
    renderPlans();
  }

  async function loadProducts() {
    const j = await jget("/api/products");
    if (j && j.ok && Array.isArray(j.products)) {
      PRODUCTS = j.products;
      GATEWAYS = Array.isArray(j.gateways) ? j.gateways.filter((g) => g.available !== false) : [];
    }
    renderPlans();
  }

  /* ---------- order modal ---------- */
  function modal() {
    let m = $("#payModal");
    if (m) return m;
    m = document.createElement("div");
    m.id = "payModal";
    m.className = "pay-modal";
    m.innerHTML = '<div class="pay-box" role="dialog" aria-modal="true">' +
      '<button class="pay-x" type="button" aria-label="Закрыть">×</button>' +
      '<div class="pay-head" id="payTitle">Оформление заказа</div>' +
      '<div class="pay-body" id="payBody"></div>' +
      '</div>';
    document.body.appendChild(m);
    m.addEventListener("click", (e) => { if (e.target === m || e.target.classList.contains("pay-x")) closeModal(); });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeModal(); });
    return m;
  }
  function closeModal() {
    const m = $("#payModal");
    if (m) m.classList.remove("is-open");
    if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
  }
  function openModal(title, html) {
    const m = modal();
    $("#payTitle").textContent = title;
    $("#payBody").innerHTML = html;
    m.classList.add("is-open");
  }

  function errorText(code) {
    if (code === "rate_limited") return "слишком много попыток — подожди пару минут";
    if (code === "too_many_open_orders") return "у тебя уже есть неоплаченные заказы — оплати их или подожди";
    if (code === "unknown_product") return "этот тариф сейчас недоступен";
    if (code === "gateway_unavailable") return "этот способ оплаты сейчас не подключён";
    if (code === "gateway_error") return "платёжный шлюз временно не ответил — попробуй ещё раз через минуту";
    if (code === "network") return "нет связи с сервером лицензий";
    return code || "ошибка сервера";
  }

  function gatewayOptions() {
    const list = GATEWAYS.length ? GATEWAYS : [{ id: "manual", title: "Оплата через поддержку" }];
    if (list.length <= 1) return '<input type="hidden" id="payGw" value="' + esc(list[0].id) + '">' +
      '<div class="pay-note" style="margin-top:-6px">Способ оплаты: <b>' + esc(list[0].title) + '</b></div>';
    return '<div class="pay-note" style="margin-top:-6px">Способ оплаты</div>' +
      '<select class="pay-input" id="payGw" style="margin-bottom:10px">' +
      list.map((g, i) => '<option value="' + esc(g.id) + '"' + (i === 0 ? " selected" : "") + '>' + esc(g.title) + '</option>').join("") +
      '</select>';
  }

  /* step 1: ask for contact + payment method, then create the order */
  function askAndBuy(productId) {
    const p = PRODUCTS.find((x) => x.id === productId) || { id: productId, title: productId, price: 0, currency: "RUB" };
    let def = "";
    try { def = localStorage.getItem("fm_contact") || ""; } catch (e) {}
    openModal(p.title + " · " + nf(p.price) + " ₽",
      gatewayOptions() +
      '<div class="pay-note">Куда отправить ключ, если сайт закроется? Укажи Telegram или e-mail — необязательно, ключ всё равно появится здесь.</div>' +
      '<input class="pay-input" id="payContact" placeholder="Например @nickname или e-mail" value="' + esc(def) + '">' +
      '<div class="pay-actions"><button class="btn btn-primary" type="button" id="payGo">Создать заказ</button><button class="btn btn-ghost" type="button" id="payCancel">Отмена</button></div>');
    $("#payCancel").onclick = closeModal;
    const go = () => {
      const c = ($("#payContact").value || "").trim();
      const gw = ($("#payGw") && $("#payGw").value) || "";
      try { localStorage.setItem("fm_contact", c); } catch (e) {}
      createOrder(p, c, gw);
    };
    $("#payGo").onclick = go;
    $("#payContact").addEventListener("keydown", (e) => { if (e.key === "Enter") go(); });
    setTimeout(() => { const i = $("#payContact"); if (i) i.focus(); }, 60);
  }

  /* step 2: create order via API */
  async function createOrder(p, contact, provider) {
    openModal(p.title + " · " + nf(p.price) + " ₽", '<div class="pay-wait">Создаю заказ…</div>');
    const j = await jpost("/api/pay/create", { product_id: p.id, contact: contact || "", provider: provider || "" });
    if (!j || !j.ok) {
      openModal(p.title, '<div class="pay-err">Не удалось создать заказ: ' + esc(errorText(j && j.error)) + '</div>' +
        '<div class="pay-actions"><button class="btn btn-ghost" type="button" id="payCancel">Закрыть</button></div>');
      $("#payCancel").onclick = closeModal;
      return;
    }
    saveOrder(j.order_id, { pid: p.id, title: p.title, amount: j.amount, currency: j.currency, pay_token: j.pay_token, status: "new", pay_url: j.pay_url || "", gateway: j.gateway || "" });
    showOrder(Object.assign({}, j, { title: p.title }));
  }

  /* step 3: FunPay -> straight redirect to the matching lot; card/manual -> modal + poll */
  function showOrder(o) {
    const isFunpay = o.gateway === "funpay";
    if (isFunpay && o.pay_url) {
      const url = o.pay_url;
      openModal(o.title + " · " + nf(o.amount) + " " + (o.currency || "RUB"),
        '<div class="pay-note">Переходим на FunPay — лот «' + esc(o.title) + '»…</div>' +
        '<a class="btn btn-primary pay-go" href="' + esc(url) + '" rel="noopener">Открыть FunPay вручную</a>' +
        '<div class="pay-status">Ключ придёт в чат заказа FunPay сразу после оплаты.</div>');
      location.href = url;
      return;
    }
    const payLabel = isFunpay ? "Оплатить на FunPay" : "Перейти к оплате";
    const payBtn = o.pay_url ? '<a class="btn btn-primary pay-go" href="' + esc(o.pay_url) + '" target="_blank" rel="noopener">' + payLabel + '</a>' : "";
    let hint;
    if (isFunpay && o.pay_url) {
      hint = "Нажми «Оплатить на FunPay» и оплати лот. Ключ придёт в чат заказа FunPay сразу после оплаты. Номер заказа: <code>" + esc(o.order_id) + "</code>.";
    } else if (o.pay_url) {
      hint = "Нажми «Перейти к оплате». После оплаты ключ появится здесь автоматически (можно вернуться на эту страницу с любого устройства по ссылке из заказа).";
    } else {
      hint = "Онлайн-оплата ещё не подключена — напиши в поддержку <a class=\"js-tg\" href=\"" + esc(CONFIG.telegram) + "\" target=\"_blank\" rel=\"noopener\">" + esc(CONFIG.telegramLabel) + "</a>, назови номер заказа <code>" + esc(o.order_id) + "</code> — выдадим ключ.";
    }
    openModal(o.title + " · " + nf(o.amount) + " " + (o.currency || "RUB"),
      '<div class="pay-note">' + hint + '</div>' +
      payBtn +
      '<div class="pay-status" id="payStatus">' + (isFunpay ? "Ожидаем оплату на FunPay — ключ придёт в чат заказа." : "Ожидаем подтверждение оплаты…") + '</div>' +
      '<div class="pay-key" id="payKey" hidden>' +
        '<div class="pay-key-title">Оплата подтверждена ✓ Ключ выдан — сохрани его, второй раз на сайте не покажем</div>' +
        '<div class="pay-key-box" id="payKeyPlain"></div>' +
        '<div class="pay-key-row"><button class="btn btn-primary" type="button" id="payCopyKey">Скопировать ключ</button><button class="btn btn-ghost" type="button" id="payCopyDecor">Скопировать украшенный</button></div>' +
        '<div class="pay-key-decor" id="payKeyDecor"></div>' +
      '</div>' +
      '<div class="pay-actions"><button class="btn btn-ghost" type="button" id="payCancel">Закрыть</button></div>');
    $("#payCancel").onclick = closeModal;
    if (!isFunpay) startPoll(o.order_id, o.pay_token);
  }

  function showKey(j) {
    const keyEl = $("#payKey");
    if (!keyEl) return;
    const st = $("#payStatus");
    if (st) st.textContent = "Оплата подтверждена ✓";
    keyEl.hidden = false;
    $("#payKeyPlain").textContent = j.key;
    $("#payKeyDecor").textContent = j.key_decorated || j.key;
    $("#payCopyKey").onclick = () => { navigator.clipboard.writeText(j.key).then(() => toast("Ключ скопирован")).catch(() => toast("Не удалось скопировать", true)); };
    $("#payCopyDecor").onclick = () => { navigator.clipboard.writeText(j.key_decorated || j.key).then(() => toast("Ключ скопирован")).catch(() => toast("Не удалось скопировать", true)); };
  }

  function startPoll(oid, tok) {
    if (pollTimer) clearInterval(pollTimer);
    let n = 0;
    pollTimer = setInterval(async () => {
      n++;
      const j = await jget("/api/order/" + encodeURIComponent(oid) + "?token=" + encodeURIComponent(tok));
      const st = $("#payStatus");
      if (!st) { clearInterval(pollTimer); pollTimer = null; return; }
      if (j && j.status === "paid" && j.key) {
        clearInterval(pollTimer); pollTimer = null;
        showKey(j);
        const rec = loadOrder(oid) || {};
        rec.status = "paid"; rec.key = j.key; rec.key_decorated = j.key_decorated;
        saveOrder(oid, rec);
        return;
      }
      if (j && j.status === "suspicious") {
        clearInterval(pollTimer); pollTimer = null;
        const k = $("#payKey"); if (k) k.hidden = true;
        st.textContent = "Платёж не подтверждён: сумма не совпала с тарифом. Напиши в поддержку.";
        return;
      }
      if (j && (j.status === "cancelled" || j.status === "chargebacked")) {
        clearInterval(pollTimer); pollTimer = null;
        const k = $("#payKey"); if (k) k.hidden = true;
        st.textContent = j.status === "cancelled" ? "Заказ отменён (истёк срок оплаты или платёж не прошёл). Создай новый." : "Платёж возвращён (chargeback) — ключ отозван.";
        return;
      }
      if (j && j.status === "paid" && !j.key) {
        clearInterval(pollTimer); pollTimer = null;
        st.textContent = "Оплата подтверждена, но ключ не выдан. Напиши в поддержку и назови номер заказа.";
        return;
      }
      if (n % 10 === 0) st.textContent = "Ожидаем подтверждение оплаты… (" + Math.round(n * CONFIG.pollMs / 1000) + " с)";
    }, CONFIG.pollMs);
  }

  /* resume a pending order from the return URL (#t=<pay_token> from payment gateway) or localStorage */
  function resumeFromStorage() {
    const q = new URLSearchParams(location.search);
    const oid = q.get("order");
    if (!oid) return;
    const hash = new URLSearchParams(String(location.hash || "").replace(/^#/, ""));
    const rec = loadOrder(oid) || {};
    const tok = hash.get("t") || q.get("t") || rec.pay_token || "";
    if (!tok) return;
    openModal(rec.title || ("Заказ " + oid),
      '<div class="pay-status" id="payStatus">Восстанавливаю статус заказа…</div>' +
      '<div class="pay-key" id="payKey" hidden>' +
        '<div class="pay-key-title">Оплата подтверждена ✓ Ключ выдан:</div>' +
        '<div class="pay-key-box" id="payKeyPlain"></div>' +
        '<div class="pay-key-row"><button class="btn btn-primary" type="button" id="payCopyKey">Скопировать ключ</button><button class="btn btn-ghost" type="button" id="payCopyDecor">Скопировать украшенный</button></div>' +
        '<div class="pay-key-decor" id="payKeyDecor"></div>' +
      '</div>' +
      '<div class="pay-actions"><button class="btn btn-ghost" type="button" id="payCancel">Закрыть</button></div>');
    $("#payCancel").onclick = closeModal;
    if (rec.key) { showKey({ key: rec.key, key_decorated: rec.key_decorated || rec.key }); }
    startPoll(oid, tok);
  }

  /* ---------- contacts / telegram links ---------- */
  function applyContacts() {
    $$(".js-tg").forEach((a) => { a.href = CONFIG.telegram; });
    $$(".js-tg-label").forEach((el) => { el.textContent = CONFIG.telegramLabel; });
    $$(".js-channel").forEach((a) => { a.href = CONFIG.channel; });
    $$(".js-channel-label").forEach((el) => { el.textContent = CONFIG.channelLabel; });
  }

  /* ---------- init ---------- */
  async function init() {
    applyContacts();
    setGroup("sp");
    await resolveApi();
    loadProducts();
    resumeFromStorage();

    const yearEl = $("#year");
    if (yearEl) yearEl.textContent = String(new Date().getFullYear());

    document.addEventListener("click", (e) => {
      const tab = e.target.closest(".ps-btn");
      if (tab) { setGroup(tab.dataset.tab); return; }
      const buyBtn = e.target.closest("[data-buy]");
      if (buyBtn) { askAndBuy(buyBtn.dataset.buy); return; }
      const sel = e.target.closest("[data-select-product]");
      if (sel) { setGroup(sel.dataset.selectProduct); }
    });

    const burger = $("#burger");
    const nav = $("#nav");
    if (burger && nav) {
      burger.addEventListener("click", () => {
        const open = nav.classList.toggle("open");
        burger.setAttribute("aria-expanded", open ? "true" : "false");
      });
      nav.addEventListener("click", (e) => {
        if (e.target.closest("a")) { nav.classList.remove("open"); burger.setAttribute("aria-expanded", "false"); }
      });
    }

    const io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) { entry.target.classList.add("show"); io.unobserve(entry.target); }
      });
    }, { threshold: 0.12 });
    $$(".reveal").forEach((el) => io.observe(el));
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
