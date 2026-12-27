/* FIELD MODULE — site logic + shop config.
   Цены, ссылки на оплату и Telegram меняются здесь, в CONFIG. */
const CONFIG = {
  telegram: "https://t.me/FieldModuleBot",     // поддержка / личка
  telegramLabel: "@FieldModuleBot",
  channel: "https://t.me/fieldmodule",   // публичный канал
  channelLabel: "@fieldmodule",
  currency: "₽",
  payLinks: {
    // FILL: ссылки на оплату FanPay по id тарифа. Пустая строка = оплата ещё не подключена.
    "sp-1d": "",
    "sp-7d": "",
    "sp-30d": "",
    "sp-forever": "",
    "goh-7d": "",
    "goh-30d": "",
    "goh-forever": ""
  },
  products: {
    sp: {
      title: "SP Field Module",
      plans: [
        {
          id: "sp-1d", title: "1 день", days: 1, price: 149,
          features: ["Все 50+ функций модуля", "1 ПК · привязка к SteamID", "Обновления версии включены"]
        },
        {
          id: "sp-7d", title: "7 дней", days: 7, price: 599,
          features: ["Все 50+ функций модуля", "1 ПК · привязка к SteamID", "Обновления версии включены", "Выгоднее, чем 3 раза по дню"]
        },
        {
          id: "sp-30d", title: "30 дней", days: 30, price: 1490, badge: "ХИТ", hit: true,
          features: ["Все 50+ функций модуля", "1 ПК · привязка к SteamID", "Обновления версии включены", "Приоритетная поддержка"]
        },
        {
          id: "sp-forever", title: "Навсегда", days: null, price: 3990, badge: "БЕЗ СРОКА",
          features: ["Все функции и обновления SP", "1 ПК · привязка к SteamID", "Новые функции — бесплатно", "Приоритетная поддержка"]
        }
      ]
    },
    goh: {
      title: "GoH Trainer",
      plans: [
        {
          id: "goh-7d", title: "7 дней", days: 7, price: 299,
          features: ["Поиск и заморозка значений", "int / float / double", "Любая версия игры"]
        },
        {
          id: "goh-30d", title: "30 дней", days: 30, price: 799, badge: "ХИТ", hit: true,
          features: ["Поиск и заморозка значений", "int / float / double", "Любая версия игры", "Обновления трейнера"]
        },
        {
          id: "goh-forever", title: "Навсегда", days: null, price: 1990, badge: "БЕЗ СРОКА",
          features: ["Трейнер без срока", "Любая версия игры", "Все будущие обновления", "Приоритетная поддержка"]
        }
      ]
    }
  }
};

(function () {
  "use strict";

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  let activeProduct = "sp";

  /* ---------- links / labels ---------- */
  function applyContacts() {
    $$(".js-tg").forEach((a) => { if (CONFIG.telegram) a.href = CONFIG.telegram; });
    $$(".js-tg-label").forEach((el) => { el.textContent = CONFIG.telegramLabel; });
    $$(".js-channel").forEach((a) => { if (CONFIG.channel) a.href = CONFIG.channel; });
    $$(".js-channel-label").forEach((el) => { el.textContent = CONFIG.channelLabel; });
  }

  /* ---------- pricing ---------- */
  function planCard(plan) {
    const cur = CONFIG.currency;
    const per = plan.days ? Math.round(plan.price / plan.days) : null;
    const hit = plan.hit ? " is-hit" : "";
    const badge = plan.badge ? `<span class="plan-badge">${esc(plan.badge)}</span>` : "";
    const perLine = per ? `<div class="plan-per">≈ ${per} ${cur} / день</div>` : `<div class="plan-per">один платёж · без продлений</div>`;
    const feats = plan.features.map((f) => `<li>${esc(f)}</li>`).join("");
    return `
      <article class="plan${hit}">
        ${badge}
        <div class="plan-title">${esc(plan.title)}</div>
        <div class="plan-price">${plan.price.toLocaleString("ru-RU")} <small>${cur}</small></div>
        ${perLine}
        <ul>${feats}</ul>
        <button class="btn ${plan.hit ? "btn-primary" : "btn-ghost"}" type="button" data-buy="${esc(plan.id)}">Купить</button>
      </article>`;
  }

  function renderPlans() {
    const box = $("#plans");
    if (!box) return;
    const product = CONFIG.products[activeProduct];
    box.innerHTML = product.plans.map(planCard).join("");
  }

  function setProduct(key) {
    if (!CONFIG.products[key]) return;
    activeProduct = key;
    $$(".ps-btn").forEach((b) => {
      const on = b.dataset.tab === key;
      b.classList.toggle("is-active", on);
      b.setAttribute("aria-selected", on ? "true" : "false");
    });
    renderPlans();
  }

  /* ---------- toast ---------- */
  let toastTimer = null;
  function toast(msg) {
    const el = $("#toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 4200);
  }

  function buy(planId) {
    const link = (CONFIG.payLinks[planId] || "").trim();
    let title = planId;
    Object.values(CONFIG.products).forEach((p) => {
      p.plans.forEach((pl) => { if (pl.id === planId) title = `${p.title} — ${pl.title}`; });
    });
    if (link) {
      window.open(link, "_blank", "noopener");
      toast(`Открываю оплату FanPay: ${title}. После оплаты пришли чек в Telegram.`);
      return;
    }
    toast(`Оплата FanPay для «${title}» ещё не подключена — напиши в Telegram, выдадим ключ вручную.`);
  }

  /* ---------- wiring ---------- */
  function init() {
    applyContacts();
    setProduct("sp");
    renderPlans();

    const yearEl = $("#year");
    if (yearEl) yearEl.textContent = String(new Date().getFullYear());

    document.addEventListener("click", (e) => {
      const tab = e.target.closest(".ps-btn");
      if (tab) { setProduct(tab.dataset.tab); return; }

      const buyBtn = e.target.closest("[data-buy]");
      if (buyBtn) { buy(buyBtn.dataset.buy); return; }

      const sel = e.target.closest("[data-select-product]");
      if (sel) { setProduct(sel.dataset.selectProduct); }
    });

    const burger = $("#burger");
    const nav = $("#nav");
    if (burger && nav) {
      burger.addEventListener("click", () => {
        const open = nav.classList.toggle("open");
        burger.setAttribute("aria-expanded", open ? "true" : "false");
      });
      nav.addEventListener("click", (e) => {
        if (e.target.closest("a")) {
          nav.classList.remove("open");
          burger.setAttribute("aria-expanded", "false");
        }
      });
    }

    const io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("show");
          io.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12 });
    $$(".reveal").forEach((el) => io.observe(el));
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
