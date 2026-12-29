/* UstaYosh Web App / Telegram Mini App (vanilla JS) */
"use strict";

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

const state = {
  token: localStorage.getItem("uy_token") || "",
  me: null,
  meta: null,
  tab: "feed",
  filter: { kind: "", region: "", category: "", q: "" },
  stars: 5,
};

const STATUS = {
  open: "Ochiq", assigned: "Band", submitted: "Topshirildi",
  completed: "Yakunlangan", canceled: "Bekor qilingan",
};
const RESP_STATUS = { pending: "Kutilmoqda", accepted: "Tanlangan", rejected: "Rad etilgan" };
const TX_LABEL = {
  signup_bonus: "Boshlang'ich bonus", topup: "To'ldirish", escrow_hold: "Escrow band",
  refund: "Qaytarim", payout: "Ish haqi", pro: "PRO obuna", referral: "Referal bonus",
};

/* ------------------------------------------------------------------ helpers */

function esc(s) {
  return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));
}
function money(n) {
  return String(Number(n) || 0).replace(/\B(?=(\d{3})+(?!\d))/g, " ") + " so'm";
}
function moneyShort(n) {
  return String(Number(n) || 0).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
}
function starsText(r) {
  return r ? "★ " + Number(r).toFixed(1) : "★ yangi";
}
function dateFmt(s) {
  if (!s) return "";
  const d = new Date(s);
  if (isNaN(d)) return "";
  const p = v => String(v).padStart(2, "0");
  return `${p(d.getDate())}.${p(d.getMonth() + 1)} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
function initials(name) {
  return String(name || "?").trim().split(/\s+/).slice(0, 2)
    .map(w => w[0].toUpperCase()).join("");
}
const ICON = {
  briefcase: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="20" height="14" x="2" y="7" rx="2" ry="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/></svg>',
  swap: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m8 3-4 4 4 4"/><path d="M4 7h16"/><path d="m16 21 4-4-4-4"/><path d="M20 17H4"/></svg>',
  pin: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/></svg>',
  star: '<svg viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>',
  search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>',
  briefcaseBig: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="20" height="14" x="2" y="7" rx="2" ry="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/></svg>',
  wallet: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/></svg>',
  crown: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 18h20"/><path d="m4 15 2-9 6 5 6-5 2 9Z"/></svg>',
  edit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>',
  gift: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13"/><path d="M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7"/><path d="M7.5 8a2.5 2.5 0 0 1 0-5C10 3 12 8 12 8s2-5 4.5-5a2.5 2.5 0 0 1 0 5"/></svg>',
  trophy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/></svg>',
  chat: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>',
};

function emptyHtml(text, title) {
  return `<div class="empty-state"><span class="empty-ico">${ICON.search}</span>` +
    (title ? `<b>${esc(title)}</b>` : "") + `<span>${esc(text)}</span></div>`;
}

let toastTimer = null;
function toast(msg, isError) {
  const el = $("#toast");
  el.textContent = msg;
  el.className = "toast show" + (isError ? " error" : "");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.className = "toast"; }, 2800);
}

/* ---------------------------------------------------------------------- API */

const API = {
  async call(method, path, body) {
    const headers = { "Content-Type": "application/json" };
    if (state.token) headers.Authorization = "Bearer " + state.token;
    const res = await fetch("/api" + path, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
    let data = null;
    try { data = await res.json(); } catch (e) { /* bo'sh javob */ }
    if (!res.ok) {
      const err = new Error((data && data.error) || "Xatolik yuz berdi");
      err.status = res.status;
      throw err;
    }
    return data;
  },
  get(p) { return this.call("GET", p); },
  post(p, b) { return this.call("POST", p, b || {}); },
  patch(p, b) { return this.call("PATCH", p, b || {}); },
};

async function withErr(fn) {
  try {
    return await fn();
  } catch (e) {
    if (e.status === 401 && state.me) {
      logout();
      toast("Sessiya tugadi. Qayta kiring.", true);
      return;
    }
    toast(e.message || "Xatolik yuz berdi", true);
  }
}

/* --------------------------------------------------------------- auth / boot */

function setAuth(r) {
  state.token = r.token;
  localStorage.setItem("uy_token", r.token);
  state.me = r.user;
}

function showLogin() {
  $("#app").classList.add("hidden");
  $("#login").classList.remove("hidden");
}

function logout() {
  state.token = "";
  state.me = null;
  localStorage.removeItem("uy_token");
  closeSheet();
  showLogin();
}

async function boot() {
  const tg = window.Telegram && window.Telegram.WebApp;
  if (tg) { try { tg.ready(); tg.expand(); } catch (e) { /* eski versiya */ } }
  try {
    state.meta = await API.get("/meta");
  } catch (e) {
    state.meta = {
      regions: [], categories: [], commission_rate: 0.1, pro_price: 29000,
      pro_days: 30, signup_bonus: 0, ref_bonus: 0, min_budget: 5000, max_budget: 10000000,
      bot_username: "",
    };
  }
  if (tg && tg.initData) {
    try {
      const r = await API.post("/auth/telegram", { init_data: tg.initData });
      setAuth(r);
      return enterApp();
    } catch (e) { /* demo kirishga o'tamiz */ }
  }
  if (state.token) {
    try {
      state.me = await API.get("/me");
      return enterApp();
    } catch (e) {
      state.token = "";
      localStorage.removeItem("uy_token");
    }
  }
  showLogin();
}

function fillSelect(sel, items, placeholder) {
  sel.innerHTML = `<option value="">${esc(placeholder)}</option>` +
    items.map(i => `<option value="${esc(i)}">${esc(i)}</option>`).join("");
}
function fillOptions(sel, items, selected) {
  sel.innerHTML = items.map(i => `<option ${i === selected ? "selected" : ""}>${esc(i)}</option>`).join("");
}

async function enterApp() {
  $("#login").classList.add("hidden");
  $("#app").classList.remove("hidden");
  fillSelect($("#fRegion"), state.meta.regions, "Barcha hududlar");
  fillSelect($("#fCategory"), state.meta.categories, "Barcha yo'nalishlar");
  fillOptions($("#tCategory"), state.meta.categories, state.meta.categories[0]);
  fillOptions($("#tRegion"), state.meta.regions, state.me.region);
  $("#escrowHint").textContent =
    `Mablag' hamyoningizdan escrowga band qilinadi (min ${money(state.meta.min_budget)}). ` +
    `Ish tasdiqlangach ijrochiga o'tadi, komissiya ${Math.round(state.meta.commission_rate * 100)}%.`;
  updateWalletChip();
  switchTab("feed");
}

function updateWalletChip() {
  if (!state.me) return;
  $("#walletChip").innerHTML = `${ICON.wallet}<span>${esc(moneyShort(state.me.balance))} so'm</span>`;
}

async function loadMe() {
  state.me = await API.get("/me");
  updateWalletChip();
}

/* --------------------------------------------------------------------- tabs */

function switchTab(name) {
  state.tab = name;
  $$(".tab").forEach(s => s.classList.toggle("active", s.id === "tab-" + name));
  $$(".tabbar button").forEach(b => b.classList.toggle("active", b.dataset.tab === name));
  window.scrollTo(0, 0);
  if (name === "feed") withErr(loadFeed);
  if (name === "my") withErr(loadMy);
  if (name === "profile") withErr(loadProfile);
}

/* --------------------------------------------------------------------- feed */

function kindBadge(t) {
  return t.kind === "paid"
    ? `<span class="badge badge-job">${ICON.briefcase}Ish bor</span>`
    : `<span class="badge badge-swap">${ICON.swap}Almashuv</span>`;
}

function taskCard(t) {
  const statusPill = t.status && t.status !== "open"
    ? `<span class="badge status-${t.status}">${STATUS[t.status] || t.status}</span>` : "";
  const price = t.kind === "paid"
    ? `<p class="lc-price">${money(t.budget)}</p>`
    : `<p class="lc-price swap">Ko'nikma almashuvi</p>`;
  const swap = t.kind === "swap" && t.swap_offer
    ? `<div class="lc-swap"><span class="lc-label">Evaziga</span><span>${esc(t.swap_offer)}</span></div>` : "";
  const worker = t.worker_name ? `<p class="lc-desc">Ijrochi: <b>${esc(t.worker_name)}</b></p>` : "";
  const rating = t.owner.rating ? `★ ${Number(t.owner.rating).toFixed(1)}` : "Yangi";
  const resp = t.response_count ? `<span class="resp">${t.response_count} taklif</span>` : "";
  return `<article class="listing-card fade-in" data-id="${t.id}">
    <div class="lc-top">
      <div class="lc-badges">${kindBadge(t)}<span class="badge badge-neutral">${esc(t.category)}</span>${t.boosted ? '<span class="badge badge-pro">PRO</span>' : ""}${statusPill}</div>
      <span class="lc-date">${dateFmt(t.created_at)}</span>
    </div>
    <h3 class="lc-title">${esc(t.title)}</h3>
    <p class="lc-desc">${esc(t.description)}</p>
    ${swap}${worker}
    <div class="lc-spacer"></div>
    <div class="lc-price-row">${price}<span class="lc-region">${ICON.pin}${esc(t.region)}</span></div>
    <div class="lc-foot">
      <div class="lc-author">
        <span class="avatar">${esc(initials(t.owner.full_name))}</span>
        <span class="lc-author-name">${esc(t.owner.full_name)}</span>
      </div>
      <div class="lc-meta"><b>${ICON.star}${esc(rating)}</b>${resp}</div>
    </div>
  </article>`;
}

let searchTimer = null;

function syncSeg() {
  const seg = $("#kindSeg");
  if (!seg) return;
  const buttons = $$("button", seg);
  buttons.forEach((b, i) => {
    const on = b.dataset.kind === state.filter.kind;
    b.classList.toggle("active", on);
    b.setAttribute("aria-pressed", on ? "true" : "false");
    if (on) seg.style.setProperty("--tab-index", i);
  });
}

async function loadFeed() {
  const list = $("#feedList");
  const count = $("#feedCount");
  list.innerHTML = emptyHtml("E'lonlar yuklanmoqda...");
  const params = new URLSearchParams();
  const f = state.filter;
  if (f.kind) params.set("kind", f.kind);
  if (f.region) params.set("region", f.region);
  if (f.category) params.set("category", f.category);
  if (f.q) params.set("q", f.q);
  await withErr(async () => {
    const data = await API.get("/tasks?" + params.toString());
    if (count) count.textContent = `${data.tasks.length} ta ochiq e'lon`;
    const live = $("#liveCount");
    if (live && !f.kind && !f.region && !f.category && !f.q) live.textContent = moneyShort(data.tasks.length);
    list.innerHTML = data.tasks.length
      ? data.tasks.map(taskCard).join("")
      : emptyHtml("Filtrlarni o'zgartirib ko'ring yoki qidiruvni tozalang.", "Mos e'lon topilmadi");
  });
}

/* -------------------------------------------------------------- e'lon tafsiloti */

function showSheet(html) {
  $("#sheetBody").innerHTML = html;
  $("#sheetRoot").classList.add("open");
}
function closeSheet() {
  $("#sheetRoot").classList.remove("open");
}

async function openTask(id) {
  const t = await API.get("/tasks/" + id);
  let html = `<div class="lc-badges">${kindBadge(t)}<span class="badge badge-neutral">${esc(t.category)}</span>${t.boosted ? '<span class="badge badge-pro">PRO</span>' : ""}` +
    `<span class="badge status-${t.status}">${STATUS[t.status] || t.status}</span></div>`;
  html += `<h2>${esc(t.title)}</h2><p class="desc pre">${esc(t.description)}</p>`;
  html += `<div class="info-grid">
      <div><span>To'lov</span><b>${t.kind === "paid" ? money(t.budget) : "Almashuv"}</b></div>
      <div><span>Hudud</span><b>${esc(t.region)}</b></div>
      <div><span>Yo'nalish</span><b>${esc(t.category)}</b></div>
      <div><span>E'lon egasi</span><b>${esc(t.owner.full_name)} · ${starsText(t.owner.rating)}</b></div>
    </div>`;
  if (t.kind === "swap") html += `<div class="swap-box"><b>Evaziga taklif:</b> ${esc(t.swap_offer)}</div>`;
  if (t.kind === "paid") {
    html += `<p class="hint">Mablag' escrowda band qilingan. Ish tasdiqlangach ijrochiga o'tadi ` +
      `(komissiya ${Math.round(state.meta.commission_rate * 100)}%).</p>`;
  }
  if (t.worker) html += `<div class="worker-line">Ijrochi: <b>${esc(t.worker.full_name)}</b> · ${starsText(t.worker.rating)}</div>`;
  if (t.review) {
    html += `<div class="review-box">Baho: ${"⭐".repeat(t.review.stars)} ${esc(t.review.comment)}</div>`;
  }

  if (t.viewer.is_owner && t.responses.length) {
    html += `<h3 class="sub">Takliflar (${t.responses.length})</h3>`;
    t.responses.forEach(r => {
      html += `<div class="response ${r.status}">
        <div class="resp-head"><b>${esc(r.worker.full_name)}</b><span>${starsText(r.worker.rating)} · ${r.worker.completed_count} ish</span></div>
        <p>${esc(r.message)}</p>`;
      if (r.status === "pending" && t.can.assign) {
        html += `<button class="btn btn-primary btn-sm" onclick="App.assign(${t.id}, ${r.id})">Tanlash</button>`;
      } else {
        html += `<span class="badge status-${r.status}">${RESP_STATUS[r.status] || r.status}</span>`;
      }
      html += `</div>`;
    });
  }
  if (t.can.respond && !t.responses.length) {
    html += `<h3 class="sub">Taklif yuborish</h3>
      <textarea id="respMsg" rows="3" maxlength="1000" placeholder="Nima qila olasiz, qachon tayyor bo'ladi?"></textarea>
      <button class="btn btn-primary btn-block" onclick="App.respond(${t.id})">Taklif yuborish</button>`;
  } else if (!t.viewer.is_owner && t.responses.length) {
    const r = t.responses[0];
    html += `<p class="hint">Sizning taklifingiz: «${esc(r.message)}» — ${RESP_STATUS[r.status] || r.status}</p>`;
  }
  if (t.can.submit) {
    html += `<button class="btn btn-primary btn-block" onclick="App.submit(${t.id})">Ishni topshirdim</button>`;
  }
  if (t.can.complete) {
    html += `<h3 class="sub">Ishni tasdiqlash va baholash</h3>
      <div class="stars-input" id="starsInput">${[1, 2, 3, 4, 5].map(i =>
        `<button type="button" data-v="${i}" onclick="App.setStar(${i})">★</button>`).join("")}</div>
      <input id="reviewComment" maxlength="500" placeholder="Izoh (ixtiyoriy)">
      <button class="btn btn-primary btn-block" onclick="App.complete(${t.id})">Tasdiqlash</button>`;
  }
  if (t.can.cancel) {
    html += `<button class="btn btn-danger btn-block" onclick="App.cancel(${t.id})">E'lonni bekor qilish</button>`;
  }
  showSheet(html);
  if (t.can.complete) setStar(5);
}

function setStar(v) {
  state.stars = v;
  $$("#starsInput button").forEach(b => b.classList.toggle("on", Number(b.dataset.v) <= v));
}

/* ------------------------------------------------------------------ mening */

async function loadMy() {
  await withErr(async () => {
    const data = await API.get("/my-tasks");
    $("#myPosted").innerHTML = data.posted.length
      ? data.posted.map(taskCard).join("")
      : emptyHtml("Birinchi e'loningizni joylang — mos bajaruvchi yoki sherik tez topiladi.", "Hozircha e'loningiz yo'q");
    $("#myWorking").innerHTML = data.working.length
      ? data.working.map(taskCard).join("")
      : emptyHtml("Lentadagi e'lonlarga taklif yuboring — javoblar shu yerda ko'rinadi.", "Hozircha bajarayotgan ishingiz yo'q");
  });
}

/* ------------------------------------------------------------------- profil */

async function loadProfile() {
  await withErr(async () => {
    const [me, wallet, pub] = await Promise.all([
      API.get("/me"), API.get("/wallet"), API.get("/users/" + state.me.id),
    ]);
    state.me = me;
    updateWalletChip();
    const u = me;

    const txHtml = wallet.transactions.length
      ? wallet.transactions.map(t => `<div class="tx">
          <div><b>${esc(TX_LABEL[t.kind] || t.kind)}</b><span>${esc(t.note || "")} · ${dateFmt(t.created_at)}</span></div>
          <b class="${t.amount >= 0 ? "plus" : "minus"}">${t.amount >= 0 ? "+" : "−"}${moneyShort(Math.abs(t.amount))}</b>
        </div>`).join("")
      : '<p class="hint">To\'lovlar hali yo\'q.</p>';

    const portHtml = pub.portfolio.length
      ? pub.portfolio.map(p => `<div class="port"><b>${esc(p.title)}</b>
          <span>${esc(p.category)} · ${p.kind === "paid" ? money(p.budget) : "Almashuv"}${p.stars ? " · " + "⭐".repeat(p.stars) : ""}</span></div>`).join("")
      : '<p class="hint">Hali bajarilgan ish yo\'q.</p>';

    const revHtml = pub.reviews.length
      ? pub.reviews.map(r => `<div class="port"><b>${"⭐".repeat(r.stars)} · ${esc(r.reviewer_name)}</b>
          <span>${esc(r.comment || "Izohsiz")} · ${dateFmt(r.created_at)}</span></div>`).join("")
      : '<p class="hint">Hali baho yo\'q.</p>';

    const regionOpts = state.meta.regions
      .map(r => `<option ${r === u.region ? "selected" : ""}>${esc(r)}</option>`).join("");

    $("#profileRoot").innerHTML = `
      <section class="glass-surface profile-hero">
        <div class="profile-head">
          <span class="avatar avatar-84">${esc(initials(u.full_name))}</span>
          <div class="profile-info">
            <div class="profile-name-row">
              <h2>${esc(u.full_name)}</h2>
              ${u.pro ? '<span class="badge badge-success">PRO</span>' : ""}
            </div>
            <div class="profile-meta">
              <b><span class="star-ico">${ICON.star}</span>${u.rating ? Number(u.rating).toFixed(1) : "Yangi"} · ${u.rating_count} ta sharh</b>
              <span class="meta-inline">${ICON.pin}${esc(u.region)}</span>
              ${u.username ? `<span>@${esc(u.username)}</span>` : ""}
            </div>
            ${u.bio ? `<p class="profile-bio">${esc(u.bio)}</p>` : ""}
            ${u.skills ? `<span class="profile-skills">${esc(u.skills)}</span>` : ""}
          </div>
        </div>
      </section>

      <section class="stats-grid">
        <div class="card stat-card"><span class="stat-ico">${ICON.star}</span><p class="stat-val">${u.rating ? Number(u.rating).toFixed(1) : "—"}</p><p class="stat-label">Reyting</p></div>
        <div class="card stat-card"><span class="stat-ico">${ICON.check}</span><p class="stat-val">${u.completed_count}</p><p class="stat-label">Bajarilgan ish</p></div>
        <div class="card stat-card"><span class="stat-ico">${ICON.wallet}</span><p class="stat-val">${moneyShort(u.balance)}</p><p class="stat-label">Hamyon, so'm</p></div>
      </section>

      <div class="profile-col">
        <section class="card panel pro-panel">
          <div>
            <b>PRO-profil</b>
            <p class="hint">${u.pro ? "Faol: " + dateFmt(u.pro_until) + " gacha" : `E'lonlaringiz lentada yuqorida turadi. ${money(state.meta.pro_price)} / ${state.meta.pro_days} kun`}</p>
          </div>
          <button class="btn btn-primary btn-sm" onclick="App.buyPro()">${u.pro ? "Uzaytirish" : "Olish"}</button>
        </section>

        <section class="card panel">
          <h3 class="panel-title">${ICON.wallet}Hamyon</h3>
          <div class="topup-row">
            <button class="btn btn-secondary btn-sm" onclick="App.topup(50000)">+50 000</button>
            <button class="btn btn-secondary btn-sm" onclick="App.topup(100000)">+100 000</button>
            <button class="btn btn-secondary btn-sm" onclick="App.topup(300000)">+300 000</button>
          </div>
          <p class="hint">Demo to'ldirish. Haqiqiy to'lov (Click / Payme) keyingi bosqichda ulanadi.</p>
          <div class="tx-list">${txHtml}</div>
        </section>

        <section class="card panel">
          <h3 class="panel-title">${ICON.trophy}Portfel</h3>
          ${portHtml}
        </section>
      </div>

      <div class="profile-col">
        <section class="card panel">
          <h3 class="panel-title">${ICON.edit}Profilni tahrirlash</h3>
          <div><label class="label" for="pName">Ism</label><input class="field" id="pName" value="${esc(u.full_name)}" maxlength="60"></div>
          <div><label class="label" for="pRegion">Hudud</label><select class="field" id="pRegion">${regionOpts}</select></div>
          <div><label class="label" for="pBio">Bio</label><textarea class="field" id="pBio" rows="2" maxlength="300">${esc(u.bio)}</textarea></div>
          <div><label class="label" for="pSkills">Ko'nikmalar</label><input class="field" id="pSkills" value="${esc(u.skills)}" maxlength="200" placeholder="SMM, Python, tarjima"></div>
          <button class="btn btn-primary btn-block" onclick="App.saveProfile()">Saqlash</button>
        </section>

        <section class="card panel">
          <h3 class="panel-title">${ICON.gift}Referal</h3>
          <p class="hint">Do'stingiz botga sizning kodingiz bilan kirsa, sizga ${money(state.meta.ref_bonus)} bonus tushadi.</p>
          <div class="ref-code">${esc(u.ref_code)}</div>
          ${state.meta.bot_username ? `<p class="hint">Havola: t.me/${esc(state.meta.bot_username)}?start=${esc(u.ref_code)}</p>` : ""}
        </section>

        <section class="card panel">
          <h3 class="panel-title">${ICON.chat}Baholar</h3>
          ${revHtml}
        </section>
      </div>

      <button class="btn btn-ghost btn-block logout-btn" onclick="App.logout()">Chiqish</button>`;
  });
}

/* ---------------------------------------------------------------- amallar */

async function afterAction() {
  await loadMe();
  if (state.tab === "feed") await loadFeed();
  if (state.tab === "my") await loadMy();
  if (state.tab === "profile") await loadProfile();
}

async function doAction(makePromise, okMsg) {
  await withErr(async () => {
    await makePromise();
    toast(okMsg);
    closeSheet();
    await afterAction();
  });
}

async function createTask() {
  const kind = $("#tKindPaid").classList.contains("active") ? "paid" : "swap";
  const body = {
    kind,
    title: $("#tTitle").value,
    description: $("#tDesc").value,
    category: $("#tCategory").value,
    region: $("#tRegion").value,
    budget: kind === "paid" ? Number($("#tBudget").value.replace(/\s/g, "")) : 0,
    swap_offer: kind === "swap" ? $("#tSwap").value : "",
  };
  await withErr(async () => {
    await API.post("/tasks", body);
    toast("E'lon joylandi va lentada ko'rindi");
    $("#tTitle").value = "";
    $("#tDesc").value = "";
    $("#tBudget").value = "";
    $("#tSwap").value = "";
    await loadMe();
    switchTab("feed");
  });
}

async function saveProfile() {
  await withErr(async () => {
    const me = await API.patch("/me", {
      full_name: $("#pName").value,
      region: $("#pRegion").value,
      bio: $("#pBio").value,
      skills: $("#pSkills").value,
    });
    state.me = me;
    updateWalletChip();
    toast("Profil saqlandi");
    await loadProfile();
  });
}

async function buyPro() {
  await withErr(async () => {
    const r = await API.post("/pro");
    state.me = r.user;
    toast("PRO faollashtirildi!");
    await loadProfile();
  });
}

async function topup(amount) {
  await withErr(async () => {
    await API.post("/wallet/topup", { amount });
    toast("Hamyon to'ldirildi (demo)");
    await loadProfile();
  });
}

async function loginDemo() {
  const name = $("#loginName").value.trim();
  if (name.length < 2) return toast("Ismingizni kiriting", true);
  await withErr(async () => {
    const r = await API.post("/auth/demo", { name });
    setAuth(r);
    await enterApp();
  });
}

/* --------------------------------------------------------------- App (global) */

const App = {
  openTask(id) {
    withErr(async () => { await openTask(id); });
  },
  respond(id) {
    const el = $("#respMsg");
    const message = el ? el.value : "";
    doAction(() => API.post(`/tasks/${id}/respond`, { message }), "Taklif yuborildi!");
  },
  assign(taskId, responseId) {
    doAction(() => API.post(`/tasks/${taskId}/assign`, { response_id: responseId }), "Ijrochi tanlandi");
  },
  submit(id) {
    doAction(() => API.post(`/tasks/${id}/submit`), "Ish topshirildi. Egasining tasdig'ini kuting.");
  },
  complete(id) {
    const el = $("#reviewComment");
    const comment = el ? el.value : "";
    doAction(() => API.post(`/tasks/${id}/complete`, { stars: state.stars, comment }), "Ish tasdiqlandi va baho qo'yildi");
  },
  cancel(id) {
    if (!window.confirm("E'lonni bekor qilasizmi? Pullik bo'lsa, mablag' hamyoningizga qaytadi.")) return;
    doAction(() => API.post(`/tasks/${id}/cancel`), "E'lon bekor qilindi");
  },
  setStar(v) { setStar(v); },
  createTask() { createTask(); },
  saveProfile() { saveProfile(); },
  buyPro() { buyPro(); },
  topup(amount) { topup(amount); },
  logout() { logout(); },
  goTab(name) { switchTab(name); },
  heroSearch(event) {
    if (event) event.preventDefault();
    const el = $("#feed");
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
    state.filter.q = ($("#fSearch").value || "").trim();
    withErr(loadFeed);
  },
};
window.App = App;

/* ------------------------------------------------------------------ events */

function bindEvents() {
  $$(".tabbar button").forEach(b => b.addEventListener("click", () => switchTab(b.dataset.tab)));

  $$("#kindSeg button").forEach(b => b.addEventListener("click", () => {
    state.filter.kind = b.dataset.kind;
    syncSeg();
    withErr(loadFeed);
  }));
  $("#fRegion").addEventListener("change", e => { state.filter.region = e.target.value; withErr(loadFeed); });
  $("#fCategory").addEventListener("change", e => { state.filter.category = e.target.value; withErr(loadFeed); });
  $("#fSearch").addEventListener("input", e => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      state.filter.q = e.target.value.trim();
      if (state.tab !== "feed") switchTab("feed");
      else withErr(loadFeed);
    }, 350);
  });

  function switchKind(kind) {
    $("#tKindPaid").classList.toggle("active", kind === "paid");
    $("#tKindSwap").classList.toggle("active", kind === "swap");
    $("#tKindPaid").setAttribute("aria-pressed", kind === "paid" ? "true" : "false");
    $("#tKindSwap").setAttribute("aria-pressed", kind === "swap" ? "true" : "false");
    $("#paidFields").classList.toggle("hidden", kind !== "paid");
    $("#swapFields").classList.toggle("hidden", kind !== "swap");
  }
  $("#tKindPaid").addEventListener("click", () => switchKind("paid"));
  $("#tKindSwap").addEventListener("click", () => switchKind("swap"));

  $("#loginBtn").addEventListener("click", loginDemo);
  $("#loginName").addEventListener("keydown", e => { if (e.key === "Enter") loginDemo(); });

  $("#sheetClose").addEventListener("click", closeSheet);
  $("#sheetBackdrop").addEventListener("click", closeSheet);

  $$(".hud-card").forEach(card => card.addEventListener("click", () => {
    card.setAttribute("aria-pressed", card.getAttribute("aria-pressed") === "true" ? "false" : "true");
  }));

  document.addEventListener("click", e => {
    const card = e.target.closest(".listing-card");
    if (card && card.dataset.id) App.openTask(card.dataset.id);
  });
}

document.addEventListener("DOMContentLoaded", () => {
  bindEvents();
  boot();
});
