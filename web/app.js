/* UstaYosh Web App / Telegram Mini App (vanilla JS) */
"use strict";

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

const state = {
  token: localStorage.getItem("uy_token") || "",
  me: null,
  meta: null,
  tab: "feed",
  filter: { kind: "", region: "", category: "", q: "", sort: "newest", savedOnly: false },
  myTab: "orders",
  stars: 5,
  reviewStars: {},
  post: { offered: [], wanted: [] },
  adminTab: "orders",
  adminData: null,
  adminQ: { users: "", listings: "" },
  bookmarks: [],
  theme: localStorage.getItem("uy_theme") || "system",
};

try {
  const saved = JSON.parse(localStorage.getItem("uy_bookmarks_v1") || "[]");
  state.bookmarks = Array.isArray(saved) ? saved.map(String) : [];
} catch (e) { state.bookmarks = []; }

const STATUS = {
  open: "Ochiq", assigned: "Band", submitted: "Topshirildi",
  completed: "Yakunlangan", canceled: "Bekor qilingan", cancelled: "Yopilgan",
};
const RESP_STATUS = { pending: "Kutilmoqda", accepted: "Qabul qilindi", rejected: "Rad etildi", withdrawn: "Qaytarib olindi" };
const RESP_CLASS = { pending: "pending", accepted: "accepted", rejected: "rejected", withdrawn: "neutral" };
const ORDER_STATUS = {
  created: "Yaratilgan", funded: "Escrowda ushlangan", in_progress: "Jarayonda",
  submitted: "Tasdiq kutilmoqda", completed: "Yakunlangan", disputed: "Nizoda",
  cancelled: "Bekor qilingan", refunded: "Pul qaytarilgan",
};
const ORDER_CLASS = {
  created: "neutral", funded: "info", in_progress: "info", submitted: "submitted",
  completed: "completed", disputed: "danger", cancelled: "neutral", refunded: "neutral",
};
const TX_LABEL = {
  signup_bonus: "Boshlang'ich bonus", topup: "To'ldirish", escrow_hold: "Escrowga ushlash",
  refund: "Pulni qaytarish", payout: "Ish haqi", escrow_release: "Escrowdan ozod qilish",
  pro: "PRO obuna", pro_subscription: "PRO obuna", referral: "Referal bonus",
};
const AUDIT_LABEL = {
  USER_ROLE_SET: "Foydalanuvchi roli o'zgartirildi", USER_PRO_GRANTED: "PRO berildi",
  USER_PRO_REVOKED: "PRO olib tashlandi", LISTING_HIDDEN: "E'lon yashirildi",
  LISTING_RESTORED: "E'lon qaytarildi", ORDER_RELEASED: "To'lov bajaruvchiga ozod qilindi",
  ORDER_REFUNDED: "To'lov buyurtmachiga qaytarildi",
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
  return `${p(d.getDate())}.${p(d.getMonth() + 1)}.${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
function timeAgo(s) {
  if (!s) return "";
  const d = new Date(s);
  if (isNaN(d)) return "";
  const sec = Math.max(0, Math.floor((Date.now() - d.getTime()) / 1000));
  if (sec < 60) return "Hozirgina";
  if (sec < 3600) return `${Math.floor(sec / 60)} daqiqa oldin`;
  if (sec < 86400) return `${Math.floor(sec / 3600)} soat oldin`;
  return `${Math.floor(sec / 86400)} kun oldin`;
}
function initials(name) {
  return String(name || "?").trim().split(/\s+/).slice(0, 2)
    .map(w => w[0].toUpperCase()).join("");
}
function avatarHtml(user, size) {
  const cls = size ? `avatar avatar-${size}` : "avatar";
  if (user && user.image) return `<span class="${cls}"><img class="avatar-img" src="${esc(user.image)}" alt=""></span>`;
  return `<span class="${cls}">${esc(initials(user && user.full_name))}</span>`;
}
function badge(text, cls, sm) {
  return `<span class="badge ${cls || "badge-neutral"}${sm ? " badge-sm" : ""}">${esc(text)}</span>`;
}

const ICON = {
  briefcase: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="20" height="14" x="2" y="7" rx="2" ry="2"/><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/></svg>',
  swap: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m8 3-4 4 4 4"/><path d="M4 7h16"/><path d="m16 21 4-4-4-4"/><path d="M20 17H4"/></svg>',
  pin: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/></svg>',
  star: '<svg viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>',
  search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>',
  wallet: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/></svg>',
  crown: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 18h20"/><path d="m4 15 2-9 6 5 6-5 2 9Z"/></svg>',
  edit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>',
  gift: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13"/><path d="M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7"/><path d="M7.5 8a2.5 2.5 0 0 1 0-5C10 3 12 8 12 8s2-5 4.5-5a2.5 2.5 0 0 1 0 5"/></svg>',
  trophy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/></svg>',
  chat: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>',
  heart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/></svg>',
  heartFill: '<svg viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/></svg>',
  eye: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"/><circle cx="12" cy="12" r="3"/></svg>',
  clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>',
  shield: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/></svg>',
  sparkles: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/></svg>',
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
      method, headers, body: body ? JSON.stringify(body) : undefined,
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

/* ------------------------------------------------------------------ theme */

const darkQuery = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
function applyTheme(opt) {
  state.theme = opt;
  localStorage.setItem("uy_theme", opt);
  document.documentElement.setAttribute("data-theme", opt);
  $$("#themeOpts button").forEach(b => b.classList.toggle("active", b.dataset.themeOpt === opt));
  const meta = $('meta[name="theme-color"]');
  if (meta) {
    const dark = opt === "dark" || (opt === "system" && darkQuery && darkQuery.matches);
    meta.setAttribute("content", dark ? "#0b120f" : "#f5eede");
  }
}

/* --------------------------------------------------------------- bookmarks */

function isSaved(id) { return state.bookmarks.includes(String(id)); }
function toggleBookmark(id) {
  const sid = String(id);
  if (isSaved(sid)) state.bookmarks = state.bookmarks.filter(x => x !== sid);
  else state.bookmarks.push(sid);
  localStorage.setItem("uy_bookmarks_v1", JSON.stringify(state.bookmarks));
  if (state.tab === "feed") loadFeed();
  if (state.tab === "profile") loadProfile();
  updateSavedCount();
}
function updateSavedCount() {
  const el = $("#savedCount");
  if (el) el.textContent = state.bookmarks.length;
}

/* ------------------------------------------------------------------- login */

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
  applyTheme(state.theme);
  if (darkQuery && darkQuery.addEventListener) {
    darkQuery.addEventListener("change", () => { if (state.theme === "system") applyTheme("system"); });
  }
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
  fillSelect($("#loginRegion"), state.meta.regions, "Toshkent");
  if ($("#loginRegion")) $("#loginRegion").value = "Toshkent";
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
  if (!sel) return;
  sel.innerHTML = `<option value="">${esc(placeholder)}</option>` +
    items.map(i => `<option value="${esc(i)}">${esc(i)}</option>`).join("");
}
function fillOptions(sel, items, selected) {
  if (!sel) return;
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
    `Mablag' ariza qabul qilinganda escrowga ushlanadi (min ${money(state.meta.min_budget)}). ` +
    `Ish tasdiqlangach ijrochiga o'tadi, komissiya ${Math.round(state.meta.commission_rate * 100)}%.`;
  updateWalletChip();
  updateSavedCount();
  updateMenu();
  switchTab("feed");
}

function updateWalletChip() {
  if (!state.me) return;
  $("#walletChip").innerHTML = `${ICON.wallet}<span>${esc(moneyShort(state.me.balance))} so'm</span>`;
}
function updateMenu() {
  if (!state.me) return;
  const el = $("#menuUser");
  if (el) el.textContent = state.me.full_name + (state.me.pro ? " · PRO" : "");
  const adminBtn = $("#menuAdmin");
  if (adminBtn) adminBtn.classList.toggle("hidden", state.me.role !== "ADMIN");
  const nl = $("#notifList");
  if (nl) {
    nl.innerHTML = `
      <div class="notif-item"><span class="f-ico">${ICON.shield}</span><span><b>Escrow himoyasi yoqilgan</b><span>Ish tasdiqlanguncha to'lov platformada ushlanadi.</span></span></div>
      <div class="notif-item"><span class="f-ico sand">${ICON.sparkles}</span><span><b>Yangi imkoniyatlar</b><span>Bugun yangi e'lonlarni ko'rib chiqing va ariza topshiring.</span></span></div>`;
  }
}

async function loadMe() {
  state.me = await API.get("/me");
  updateWalletChip();
  updateMenu();
}

async function loginWith(email, password) {
  const r = await API.post("/auth/login", { email, password });
  setAuth(r);
  toast("Xush kelibsiz!");
  await enterApp();
}

async function loginDemo(kind) {
  const email = kind === "admin" ? "admin@ustayosh.uz" : "jasur@ustayosh.uz";
  await withErr(async () => {
    $("#loginEmail").value = email;
    $("#loginPassword").value = "demo1234";
    await loginWith(email, "demo1234");
  });
}

async function registerUser() {
  await withErr(async () => {
    const r = await API.post("/auth/register", {
      full_name: $("#loginName").value,
      email: $("#loginEmailReg").value,
      password: $("#loginPasswordReg").value,
      region: $("#loginRegion").value,
    });
    setAuth(r);
    toast("Hisob yaratildi!");
    await enterApp();
  });
}

/* --------------------------------------------------------------------- tabs */

function switchTab(name) {
  state.tab = name;
  $$(".tab").forEach(s => s.classList.toggle("active", s.id === "tab-" + name));
  $$(".tabbar button").forEach(b => b.classList.toggle("active", b.dataset.tab === name));
  // Scroll to top of the app content (Telegram WebApp uchun ham ishlaydi)
  const appEl = document.getElementById("app");
  if (appEl) {
    window.scrollTo({ top: 0, behavior: "instant" });
    // Fallback: agar window.scrollTo ishlamasa
    setTimeout(() => window.scrollTo(0, 0), 10);
  }
  if (name === "feed") withErr(loadFeed);
  if (name === "my") withErr(loadMy);
  if (name === "profile") withErr(loadProfile);
  if (name === "admin") withErr(loadAdmin);
}

/* --------------------------------------------------------------------- feed */

function kindBadge(t) {
  return t.kind === "paid"
    ? `<span class="badge badge-job">${ICON.briefcase}Ish bor</span>`
    : `<span class="badge badge-swap">${ICON.swap}Almashuv</span>`;
}

function skillChips(t) {
  const parts = [];
  (t.skill_offered || []).forEach(s => parts.push(`<span class="skill-chip offered">${esc(s)}</span>`));
  (t.skill_wanted || []).forEach(s => parts.push(`<span class="skill-chip wanted">${esc(s)}</span>`));
  return parts.length ? `<div class="lc-skills">${parts.join("")}</div>` : "";
}

function taskCard(t, opts) {
  const o = opts || {};
  const statusPill = t.status && t.status !== "open"
    ? `<span class="badge status-${t.status}">${STATUS[t.status] || t.status}</span>` : "";
  const price = t.kind === "paid"
    ? `<p class="lc-price">${money(t.budget)}</p>`
    : `<p class="lc-price swap">Ko'nikma almashuvi</p>`;
  const saved = isSaved(t.id);
  const rating = t.owner.rating ? `★ ${Number(t.owner.rating).toFixed(1)}` : "Yangi";
  const resp = t.response_count ? `<span class="resp">${t.response_count} ta ariza</span>` : "";
  const views = t.view_count ? `<span class="lc-views">${ICON.eye}${t.view_count}</span>` : "";
  const saveBtn = o.hideSave ? "" : `<button type="button" class="save-btn${saved ? " on" : ""}" data-save="${t.id}" aria-label="${saved ? "Saqlangan" : "Saqlash"}" aria-pressed="${saved}">${saved ? ICON.heartFill : ICON.heart}</button>`;
  return `<article class="listing-card fade-in" data-id="${t.id}">
    <div class="lc-top">
      <div class="lc-badges">${kindBadge(t)}<span class="badge badge-neutral">${esc(t.category)}</span>${t.boosted ? '<span class="badge badge-pro">PRO</span>' : ""}${statusPill}</div>
      <div class="lc-top-right">${views}${saveBtn}<span class="lc-date">${timeAgo(t.created_at)}</span></div>
    </div>
    <h3 class="lc-title">${esc(t.title)}</h3>
    <p class="lc-desc">${esc(t.description)}</p>
    ${skillChips(t)}
    ${t.worker_name ? `<p class="lc-desc">Ijrochi: <b>${esc(t.worker_name)}</b></p>` : ""}
    <div class="lc-spacer"></div>
    <div class="lc-price-row">${price}<span class="lc-region">${ICON.pin}${esc(t.region)}</span></div>
    <div class="lc-foot">
      <div class="lc-author">
        ${avatarHtml(t.owner)}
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
  if (f.sort) params.set("sort", f.sort);
  updateSavedCount();
  await withErr(async () => {
    const data = await API.get("/tasks?" + params.toString());
    let tasks = data.tasks;
    if (f.savedOnly) tasks = tasks.filter(t => isSaved(t.id));
    if (count) count.textContent = `${tasks.length} ta ochiq e'lon`;
    const live = $("#liveCount");
    if (live && !f.kind && !f.region && !f.category && !f.q && !f.savedOnly) live.textContent = moneyShort(data.tasks.length);
    list.innerHTML = tasks.length
      ? tasks.map(t => taskCard(t)).join("")
      : emptyHtml(f.savedOnly ? "Yoqqan e'lonlarni yurakcha bilan saqlang." : "Filtrlarni o'zgartirib ko'ring yoki qidiruvni tozalang.", "Mos e'lon topilmadi");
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

function applicationCard(r, isOwner, task) {
  const price = r.proposed_price ? `<p class="application-price"><span>Taklif etilgan narx</span><b>${money(r.proposed_price)}</b></p>` : "";
  let actions = "";
  if (isOwner && r.status === "pending" && task.status === "open") {
    actions = `<div class="application-actions">
      <button type="button" class="btn btn-primary btn-sm" onclick="App.accept(${r.id}, ${task.id})">Qabul qilish</button>
      <button type="button" class="btn btn-danger btn-sm" onclick="App.reject(${r.id}, ${task.id})">Rad etish</button>
    </div>`;
  } else if (!isOwner && r.status === "pending") {
    actions = `<div class="application-actions"><button type="button" class="btn btn-secondary btn-sm" onclick="App.withdraw(${r.id}, ${task.id})">Arizani qaytarib olish</button></div>`;
  }
  return `<div class="application-card">
    <div class="application-top">
      <div>
        <b>${esc(r.worker.full_name)}</b>
        ${r.worker.pro ? ' <span class="badge badge-success badge-sm">PRO</span>' : ""}
        <p class="lc-meta">★ ${r.worker.rating ? Number(r.worker.rating).toFixed(1) : "yangi"} · ${r.worker.completed_count} ish · ${timeAgo(r.created_at)}</p>
      </div>
      ${badge(RESP_STATUS[r.status] || r.status, "badge-" + (RESP_CLASS[r.status] || "neutral"), true)}
    </div>
    <p class="application-msg">${esc(r.message)}</p>
    ${price}
    ${actions}
  </div>`;
}

async function openTask(id) {
  const t = await API.get("/tasks/" + id);
  const isOwner = t.viewer.is_owner;
  let html = `<div class="lc-badges">${kindBadge(t)}<span class="badge badge-neutral">${esc(t.category)}</span>${t.boosted ? '<span class="badge badge-pro">PRO</span>' : ""}` +
    `<span class="badge status-${t.status}">${STATUS[t.status] || t.status}</span>` +
    (isOwner ? '<span class="badge badge-info">Sizning e\'loningiz</span>' : "") + `</div>`;
  html += `<h2 class="detail-title">${esc(t.title)}</h2><p class="detail-desc pre">${esc(t.description)}</p>`;
  if (t.kind === "swap") html += skillChips(t);
  html += `<div class="info-grid">
      <div><span>To'lov</span><b>${t.kind === "paid" ? money(t.budget) : "Almashuv"}</b></div>
      <div><span>Hudud</span><b>${esc(t.region)}</b></div>
      <div><span>Yo'nalish</span><b>${esc(t.category)}</b></div>
      <div><span>Ko'rishlar</span><b>${t.view_count || 0} ko'rish</b></div>
    </div>`;
  if (t.kind === "paid") {
    html += `<p class="sheet-muted">Ariza qabul qilinganda ${money(t.budget)} escrowga ushlanadi. Ish tasdiqlangach ijrochiga o'tadi ` +
      `(komissiya ${Math.round(state.meta.commission_rate * 100)}%).</p>`;
  }
  html += `<div class="detail-author">
      ${avatarHtml(t.owner)}
      <div><button type="button" onclick="App.showProfile(${t.owner.id})">${esc(t.owner.full_name)}</button>
      <small>${starsText(t.owner.rating)} · ${t.owner.rating_count} ta sharh · ${esc(t.region)}</small></div>
      <button type="button" class="btn btn-secondary btn-sm" onclick="App.showProfile(${t.owner.id})">Profilni ko'rish</button>
    </div>`;

  if (t.worker) html += `<div class="worker-line">Ijrochi: <b>${esc(t.worker.full_name)}</b> · ${starsText(t.worker.rating)}</div>`;
  if (t.review) html += `<div class="review-box">Baho: ${"⭐".repeat(t.review.stars)} ${esc(t.review.comment)}</div>`;

  if (t.status !== "open" && !isOwner && t.status !== "completed") {
    html += `<p class="sheet-muted">Bu e'lon hozirgi holatda yangi arizalarni qabul qilmaydi.</p>`;
  }

  if (isOwner && t.responses.length) {
    html += `<div class="sheet-section"><h3>Kelgan arizalar (${t.responses.length})</h3>` +
      t.responses.map(r => applicationCard(r, true, t)).join("") +
      `<p class="sheet-muted">PRO arizachilar ro'yxat boshida ko'rsatiladi.</p></div>`;
  } else if (isOwner) {
    html += `<div class="sheet-section"><p class="sheet-muted">Hozircha ariza yo'q. E'loningiz lentada ko'rinmoqda.</p></div>`;
  }

  if (!isOwner && t.viewer_application) {
    html += `<div class="sheet-section"><h3>Sizning arizangiz</h3>` + applicationCard(t.viewer_application, false, t) + `</div>`;
  } else if (t.can.respond) {
    html += `<div class="sheet-section"><h3>Ariza topshirish</h3>
      <p class="sheet-muted">${t.kind === "paid" ? "Ishni bajarishga tayyormisiz? Qisqa xabar qoldiring." : "Nima taklif qila olasiz? Qisqa yozib qoldiring."}</p>
      ${t.kind === "paid" ? `<label class="label" for="respPrice">Taklif etilgan narx (so'm, ixtiyoriy)</label>
      <input class="field" id="respPrice" type="number" min="1000" step="1000" placeholder="${t.budget}">` : ""}
      <label class="label" for="respMsg">Xabar</label>
      <textarea id="respMsg" rows="3" maxlength="1000" placeholder="Tajribangiz va muddat haqida qisqacha yozing"></textarea>
      <button class="btn btn-primary btn-block" onclick="App.respond(${t.id})">Ariza yuborish</button>
    </div>`;
  }

  if (isOwner && t.status === "open") {
    html += `<div class="sheet-section"><button class="btn btn-danger btn-block" onclick="App.closeTask(${t.id})">E'lonni yopish</button></div>`;
  }
  if (t.order_id && (t.can.submit || t.can.complete)) {
    html += `<div class="sheet-section"><button class="btn btn-primary btn-block" onclick="App.goTab('my'); App.setMyTab('orders')">Buyurtmaga o'tish</button></div>`;
  }
  showSheet(html);
}

function setStar(v) {
  state.stars = v;
  $$("#starsInput button").forEach(b => b.classList.toggle("on", Number(b.dataset.v) <= v));
}

/* ------------------------------------------------------------------ mening */

function statusBadge(status) {
  return `<span class="badge badge-${ORDER_CLASS[status] || "neutral"}">${ORDER_STATUS[status] || status}</span>`;
}

function reviewBlock(o) {
  if (o.status !== "completed") return "";
  if (!o.can.review) {
    return `<p class="order-done">${ICON.check} ${o.my_review ? `Sizning bahoyingiz: ${"⭐".repeat(o.my_review.stars)}` : "Sharh qoldirilgan"}</p>`;
  }
  const val = state.reviewStars[o.id] || 5;
  const stars = [1, 2, 3, 4, 5].map(i =>
    `<button type="button" data-v="${i}" class="${i <= val ? "on" : ""}" onclick="App.setReviewStar(${o.id}, ${i})">★</button>`).join("");
  return `<div class="order-review">
    <h4>Hamkoringizni baholang</h4>
    <div class="stars-input" id="orderStars-${o.id}">${stars}</div>
    <input class="field" id="orderComment-${o.id}" maxlength="500" placeholder="Sharh (ixtiyoriy)">
    <button type="button" class="btn btn-primary btn-sm" onclick="App.review(${o.id})">Sharh qoldirish</button>
  </div>`;
}

function orderCard(o) {
  const isClient = o.viewer_role === "client";
  const isMoney = o.amount > 0;
  const roleBadge = badge(isClient ? "Buyurtmachi" : "Bajaruvchi", "badge-neutral", true);
  const cp = o.counterpart;
  let moneyHtml = "";
  if (isMoney) {
    moneyHtml = `<div class="order-grid">
      <div><span>Summa</span><b>${money(o.amount)}</b></div>
      <div><span>Komissiya (${Math.round(state.meta.commission_rate * 100)}%)</span><b>${money(o.commission)}</b></div>
      <div><span>${isClient ? "Bajaruvchiga" : "Sizning daromadingiz"}</span><b>${money(o.payout)}</b></div>
    </div>`;
  } else {
    moneyHtml = `<p class="order-note">Ko'nikma almashuvi — pul ishtirok etmaydi</p>`;
  }
  const actions = [];
  if (o.can.submit) {
    actions.push(`<textarea class="field" id="orderNote-${o.id}" rows="2" maxlength="500" placeholder="Qisqa izoh (ixtiyoriy): havola yuborildi, fayllar tayyor"></textarea>`);
    actions.push(`<button type="button" class="btn btn-primary" onclick="App.orderAction('submit', ${o.id})">Ishni topshirdim</button>`);
  }
  if (o.can.confirm) {
    actions.push(`<button type="button" class="btn btn-primary" onclick="App.orderAction('confirm', ${o.id})">Tasdiqlash va to'lovni ozod qilish</button>`);
  }
  if (o.can.dispute) {
    actions.push(`<button type="button" class="btn btn-secondary" onclick="App.orderAction('dispute', ${o.id})">Nizo ochish</button>`);
  }
  if (o.can.refund) {
    actions.push(`<button type="button" class="btn btn-danger" onclick="App.orderAction('refund', ${o.id})">Pulni qaytarish</button>`);
  }
  const events = o.events.length ? `<div class="order-events">${o.events.map(e =>
    `<div class="order-event"><div>${esc(e.label)}${e.note ? " — " + esc(e.note) : ""}<span>${dateFmt(e.created_at)}</span></div></div>`).join("")}</div>` : "";
  const noteHint = o.can.dispute
    ? `<p class="order-note">Nizo ochilganda buyurtma to'xtatiladi. Keyin pul qaytarilishi yoki bajaruvchiga ozod qilinishi mumkin.</p>` : "";
  return `<article class="order-card">
    <div class="order-top">
      ${statusBadge(o.status)}
      ${kindBadge({ kind: o.kind })}
      ${roleBadge}
    </div>
    <h3 class="order-title"><button type="button" onclick="App.openTask(${o.task_id})">${esc(o.listing_title)}</button></h3>
    <div class="order-counterpart">
      ${avatarHtml(cp)}
      <div><small>Hamkor</small><b>${esc(cp.full_name)}</b> <span class="lc-meta">· ★ ${cp.rating ? Number(cp.rating).toFixed(1) : "yangi"}</span></div>
    </div>
    ${moneyHtml}
    ${actions.length ? `<div class="order-actions">${actions.join("")}</div>` : ""}
    ${noteHint}
    ${events}
    ${reviewBlock(o)}
  </article>`;
}

function renderMySeg() {
  const seg = $("#mySeg");
  if (!seg) return;
  $$("button", seg).forEach((b, i) => {
    const on = b.dataset.my === state.myTab;
    b.classList.toggle("active", on);
    b.setAttribute("aria-pressed", on ? "true" : "false");
    if (on) seg.style.setProperty("--tab-index", i);
  });
  $("#myOrdersPanel").classList.toggle("hidden", state.myTab !== "orders");
  $("#myListingsPanel").classList.toggle("hidden", state.myTab !== "listings");
  $("#myApplicationsPanel").classList.toggle("hidden", state.myTab !== "applications");
}

async function loadMy() {
  renderMySeg();
  await withErr(async () => {
    const [orders, mine, apps] = await Promise.all([
      API.get("/orders"), API.get("/my-tasks"), API.get("/my-applications"),
    ]);
    const o = orders.orders || [];
    const m = mine;
    const a = apps.applications || [];
    $("#ordersCount").textContent = o.length ? `(${o.length})` : "";
    $("#listingsCount").textContent = m.posted.length ? `(${m.posted.length})` : "";
    $("#applicationsCount").textContent = a.length ? `(${a.length})` : "";
    $("#ordersList").innerHTML = o.length
      ? o.map(orderCard).join("")
      : emptyHtml("E'londagi arizani qabul qilsangiz yoki arizangiz tasdiqlansa, buyurtma shu yerda paydo bo'ladi.", "Hozircha buyurtma yo'q");
    $("#myPosted").innerHTML = m.posted.length
      ? m.posted.map(t => taskCard(t, { hideSave: true })).join("")
      : emptyHtml("Birinchi e'loningizni joylang — mos bajaruvchi yoki sherik tez topiladi.", "Hozircha e'loningiz yo'q");
    const appHtml = a.map(r => `<article class="application-card">
      <div class="application-top">
        <div>
          <h3 class="order-title" style="margin:0"><button type="button" onclick="App.openTask(${r.task_id})">${esc(r.task_title)}</button></h3>
          <p class="lc-meta">${r.kind === "paid" ? money(r.budget) : "Almashuv"} · ${esc(r.region)} · ${timeAgo(r.created_at)}</p>
        </div>
        ${badge(RESP_STATUS[r.status] || r.status, "badge-" + (RESP_CLASS[r.status] || "neutral"), true)}
      </div>
      <p class="application-msg">${esc(r.message)}</p>
      ${r.proposed_price ? `<p class="application-price"><span>Taklif etilgan narx</span><b>${money(r.proposed_price)}</b></p>` : ""}
      ${r.status === "pending" ? `<div class="application-actions"><button type="button" class="btn btn-secondary btn-sm" onclick="App.withdraw(${r.id}, ${r.task_id})">Qaytarib olish</button></div>` : ""}
    </article>`).join("");
    $("#myApplications").innerHTML = a.length
      ? appHtml
      : emptyHtml("Lentadagi e'lonlarga ariza topshiring — javoblar shu yerda ko'rinadi.", "Hozircha ariza yo'q");
  });
}

/* ------------------------------------------------------------------- profil */

function transactionHtml(txs) {
  if (!txs.length) return '<p class="sheet-muted">Hozircha to\'lov yo\'q.</p>';
  return `<div class="tx-list">${txs.map(t => `<div class="tx">
    <div><b>${esc(TX_LABEL[t.kind] || t.kind)}</b><span>${esc(t.note || "")} · ${dateFmt(t.created_at)}</span></div>
    <b class="${t.amount >= 0 ? "plus" : "minus"}">${t.amount >= 0 ? "+" : "−"}${moneyShort(Math.abs(t.amount))}</b>
  </div>`).join("")}</div>`;
}

function reviewsHtml(reviews, isSelf) {
  if (!reviews.length) return '<p class="sheet-muted">Hozircha sharh yo\'q.</p>';
  return `<div class="order-list">${reviews.map(r => `<div class="review-item">
    <b>${esc(r.reviewer_name || "Foydalanuvchi")}</b> · <span style="display:inline">${"⭐".repeat(r.stars)}</span>
    ${r.task_title ? `<span>${esc(r.task_title)}</span>` : ""}
    <p>${esc(r.comment || "Izohsiz")}</p>
    <span>${dateFmt(r.created_at)}</span>
  </div>`).join("")}</div>`;
}

async function loadProfile() {
  await withErr(async () => {
    const [me, wallet, pub] = await Promise.all([
      API.get("/me"), API.get("/wallet"), API.get("/users/" + state.me.id),
    ]);
    state.me = me;
    updateWalletChip();
    updateMenu();
    const u = me;
    const st = pub.stats || {};
    const regionOpts = state.meta.regions
      .map(r => `<option ${r === u.region ? "selected" : ""}>${esc(r)}</option>`).join("");
    const listingsHtml = pub.listings.length
      ? `<div class="order-list">${pub.listings.map(l => `<button type="button" class="listing-mini" onclick="App.openTask(${l.id})">
          <b>${esc(l.title)}</b>
          <span>${l.kind === "paid" ? money(l.budget) : "Almashuv"} · ${esc(l.region)} · ${STATUS[l.status] || l.status}${l.view_count ? " · " + l.view_count + " ko'rish" : ""}${l.response_count ? " · " + l.response_count + " ariza" : ""}</span>
        </button>`).join("")}</div>`
      : '<p class="sheet-muted">Hozircha e\'lon yo\'q.</p>';
    const analyticsHtml = u.pro
      ? `<div class="analytics-grid">
          <div><b>${pub.analytics ? pub.analytics.listing_views : 0}</b><span>E'lon ko'rishlari</span></div>
          <div><b>${pub.analytics ? pub.analytics.applications_received : 0}</b><span>Kelgan arizalar</span></div>
        </div>`
      : `<p class="sheet-muted">${esc("PRO faollashtirilgach e'lonlaringiz ko'rishlari va kelgan arizalar statistikasi shu yerda ko'rinadi.")}</p>`;

    $("#profileRoot").innerHTML = `
      <div class="profile-col">
        <section class="glass-surface profile-hero">
          <div class="profile-head">
            ${avatarHtml(u, 84)}
            <div class="profile-info">
              <div class="profile-name-row">
                <h2>${esc(u.full_name)}</h2>
                ${u.pro ? '<span class="badge badge-success">PRO</span>' : ""}
                ${u.role === "ADMIN" ? '<span class="badge badge-pro">ADMIN</span>' : ""}
              </div>
              <div class="profile-meta">
                <b><span class="star-ico">${ICON.star}</span>${u.rating ? Number(u.rating).toFixed(1) : "Yangi"} · ${u.rating_count} ta sharh</b>
                <span class="meta-inline">${ICON.pin}${esc(u.region)}</span>
                ${u.email ? `<span>${esc(u.email)}</span>` : (u.username ? `<span>@${esc(u.username)}</span>` : "")}
              </div>
              ${u.bio ? `<p class="profile-bio">${esc(u.bio)}</p>` : ""}
              ${u.skills ? `<span class="profile-skills">${esc(u.skills)}</span>` : ""}
              <p class="stat-sub">${dateFmt(u.created_at)} dan beri a'zo</p>
            </div>
          </div>
          <div class="profile-links">
            ${u.role === "ADMIN" ? `<button type="button" class="btn btn-secondary btn-sm" onclick="App.goTab('admin')">Admin panelni ochish</button>` : ""}
            <button type="button" class="btn btn-secondary btn-sm" onclick="App.toggleEdit()">${ICON.edit} Tahrirlash</button>
          </div>
        </section>

        <section class="stats-grid" style="margin-top:12px">
          <div class="card stat-card"><span class="stat-ico">${ICON.star}</span><p class="stat-val">${u.rating ? Number(u.rating).toFixed(1) : "—"}</p><p class="stat-label">Reyting</p></div>
          <div class="card stat-card"><span class="stat-ico">${ICON.check}</span><p class="stat-val">${st.completed_as_performer || 0}</p><p class="stat-label">Bajarilgan ishlar</p></div>
          <div class="card stat-card"><span class="stat-ico">${ICON.briefcase}</span><p class="stat-val">${st.completed_as_client || 0}</p><p class="stat-label">Buyurtmalar</p></div>
          <div class="card stat-card"><span class="stat-ico">${ICON.clock}</span><p class="stat-val">${st.active_orders || 0}</p><p class="stat-label">Faol buyurtmalar</p></div>
          <div class="card stat-card"><span class="stat-ico">${ICON.wallet}</span><p class="stat-val">${moneyShort(st.total_earned || 0)}</p><p class="stat-label">Daromad, so'm</p></div>
          <div class="card stat-card"><span class="stat-ico">${ICON.wallet}</span><p class="stat-val">${moneyShort(u.balance)}</p><p class="stat-label">Hamyon, so'm</p></div>
        </section>

        <section class="card panel pro-panel" style="margin-top:12px">
          <div>
            <b>${ICON.crown} PRO-profil</b>
            <p class="hint">${u.pro ? "Faol: " + dateFmt(u.pro_until) + " gacha" : `E'lonlaringiz lentada yuqorida turadi, arizalaringiz egaga birinchi ko'rsatiladi. ${money(state.meta.pro_price)} / ${state.meta.pro_days} kun`}</p>
          </div>
          <button class="btn btn-primary btn-sm" onclick="App.buyPro()">${u.pro ? "Uzaytirish" : "PRO ni yoqish"}</button>
        </section>
        <section class="card panel" style="margin-top:12px">
          <h3 class="panel-title">${ICON.sparkles}PRO statistika</h3>
          ${analyticsHtml}
        </section>

        <section class="card panel hidden" id="editPanel" style="margin-top:12px">
          <h3 class="panel-title">${ICON.edit}Profilni tahrirlash</h3>
          <div class="profile-edit">
            <label class="label" for="pName">Ism va familiya</label><input class="field" id="pName" value="${esc(u.full_name)}" maxlength="60">
            <label class="label" for="pRegion">Hudud</label><select class="field" id="pRegion">${regionOpts}</select>
            <label class="label" for="pBio">O'zingiz haqingizda</label><textarea class="field" id="pBio" rows="2" maxlength="300">${esc(u.bio)}</textarea>
            <label class="label" for="pSkills">Ko'nikmalar</label><input class="field" id="pSkills" value="${esc(u.skills)}" maxlength="200" placeholder="SMM, Python, tarjima">
            <label class="label" for="pImage">Rasm havolasi (ixtiyoriy)</label><input class="field" id="pImage" value="${esc(u.image || "")}" maxlength="300" placeholder="/photos/avatar-jasur.webp">
            <button class="btn btn-primary btn-block" onclick="App.saveProfile()">Saqlash</button>
            <button class="btn btn-secondary btn-block" onclick="App.toggleEdit()">Bekor qilish</button>
          </div>
        </section>

        <section class="card panel" style="margin-top:12px">
          <h3 class="panel-title">${ICON.wallet}Hamyon</h3>
          <div class="topup-row">
            <button class="btn btn-secondary btn-sm" onclick="App.topup(50000)">+50 000</button>
            <button class="btn btn-secondary btn-sm" onclick="App.topup(100000)">+100 000</button>
            <button class="btn btn-secondary btn-sm" onclick="App.topup(300000)">+300 000</button>
          </div>
          <p class="hint">Demo to'ldirish. Haqiqiy to'lov (Click / Payme) keyingi bosqichda ulanadi.</p>
          ${transactionHtml(wallet.transactions)}
        </section>

        <section class="card panel" style="margin-top:12px">
          <h3 class="panel-title">${ICON.gift}E'lonlari <span class="badge badge-neutral">${pub.listings.length}</span></h3>
          ${listingsHtml}
        </section>

        <section class="card panel" style="margin-top:12px">
          <h3 class="panel-title">${ICON.chat}Sharhlar <span class="badge badge-neutral">${pub.reviews.length}</span></h3>
          ${reviewsHtml(pub.reviews, true)}
        </section>

        <section class="card panel" style="margin-top:12px">
          <h3 class="panel-title">${ICON.gift}Referal</h3>
          <p class="hint">Do'stingiz botga sizning kodingiz bilan kirsa, sizga ${money(state.meta.ref_bonus)} bonus tushadi.</p>
          <div class="ref-code">${esc(u.ref_code)}</div>
          ${state.meta.bot_username ? `<p class="hint">Havola: t.me/${esc(state.meta.bot_username)}?start=${esc(u.ref_code)}</p>` : ""}
        </section>

        <button class="btn btn-ghost btn-block logout-btn" style="margin-top:12px" onclick="App.logout()">Chiqish</button>
      </div>`;
  });
}

async function showProfile(userId) {
  await withErr(async () => {
    const data = await API.get("/users/" + userId);
    const u = data.user;
    const st = data.stats || {};
    const listingsHtml = data.listings.length
      ? `<div class="order-list">${data.listings.map(l => `<button type="button" class="listing-mini" onclick="App.openTask(${l.id})">
          <b>${esc(l.title)}</b><span>${l.kind === "paid" ? money(l.budget) : "Almashuv"} · ${esc(l.region)} · ${STATUS[l.status] || l.status}</span>
        </button>`).join("")}</div>`
      : '<p class="sheet-muted">Hozircha e\'lon yo\'q.</p>';
    showSheet(`
      <div class="profile-head">
        ${avatarHtml(u, 84)}
        <div class="profile-info">
          <div class="profile-name-row"><h2>${esc(u.full_name)}</h2>${u.pro ? '<span class="badge badge-success">PRO</span>' : ""}</div>
          <div class="profile-meta">
            <b><span class="star-ico">${ICON.star}</span>${u.rating ? Number(u.rating).toFixed(1) : "Yangi"} · ${u.rating_count} ta sharh</b>
            ${u.region ? `<span class="meta-inline">${ICON.pin}${esc(u.region)}</span>` : ""}
          </div>
          ${u.bio ? `<p class="profile-bio">${esc(u.bio)}</p>` : ""}
          <p class="stat-sub">${dateFmt(u.created_at)} dan beri a'zo</p>
        </div>
      </div>
      <div class="stats-grid" style="margin-top:12px">
        <div class="card stat-card"><p class="stat-val">${st.open_listings || 0}</p><p class="stat-label">Ochiq e'lonlar</p></div>
        <div class="card stat-card"><p class="stat-val">${st.completed_as_performer || 0}</p><p class="stat-label">Bajarilgan ishlar</p></div>
        <div class="card stat-card"><p class="stat-val">${st.completed_as_client || 0}</p><p class="stat-label">Buyurtmalar</p></div>
      </div>
      <div class="sheet-section"><h3>E'lonlari</h3>${listingsHtml}</div>
      <div class="sheet-section"><h3>Sharhlar</h3>${reviewsHtml(data.reviews, false)}</div>
      ${!data.is_self ? '<p class="sheet-muted">Hamkorlikni boshlash uchun e\'lonlaridan biriga ariza topshiring.</p>' : ""}
    `);
  });
}

/* ---------------------------------------------------------------- amallar */

async function afterAction() {
  await loadMe();
  if (state.tab === "feed") await loadFeed();
  if (state.tab === "my") await loadMy();
  if (state.tab === "profile") await loadProfile();
  if (state.tab === "admin") await loadAdmin();
}

async function doAction(makePromise, okMsg) {
  await withErr(async () => {
    await makePromise();
    toast(okMsg);
    await afterAction();
  });
}

function parseSkillInput(value) {
  return String(value || "").split(/[,\n]/).map(s => s.trim()).filter(Boolean);
}

function renderPostSkills() {
  const render = (kind, elId) => {
    const el = $(elId);
    if (!el) return;
    el.innerHTML = state.post[kind].map(s =>
      `<span class="skill-chip ${kind}">${esc(s)} <button type="button" data-remove-skill="${kind}" data-skill="${esc(s)}" aria-label="Olib tashlash">✕</button></span>`).join("");
  };
  render("offered", "#tOfferedList");
  render("wanted", "#tWantedList");
}

function addPostSkill(kind) {
  const input = kind === "offered" ? $("#tOfferedInput") : $("#tWantedInput");
  const items = parseSkillInput(input.value);
  items.forEach(s => {
    if (state.post[kind].length < 8 && !state.post[kind].includes(s)) state.post[kind].push(s);
  });
  input.value = "";
  renderPostSkills();
}

async function createTask() {
  const kind = $("#tKindPaid").classList.contains("active") ? "paid" : "swap";
  if (kind === "swap") {
    addPostSkill("offered");
    addPostSkill("wanted");
    if (!state.post.offered.length) return toast("Kamida bitta taklif qiladigan ko'nikma qo'shing", true);
    if (!state.post.wanted.length) return toast("Kamida bitta so'raydigan ko'nikma qo'shing", true);
  }
  const body = {
    kind,
    title: $("#tTitle").value,
    description: $("#tDesc").value,
    category: $("#tCategory").value,
    region: $("#tRegion").value,
    budget: kind === "paid" ? Number($("#tBudget").value.replace(/\s/g, "")) : 0,
    skill_offered: kind === "swap" ? state.post.offered : [],
    skill_wanted: kind === "swap" ? state.post.wanted : [],
  };
  await withErr(async () => {
    await API.post("/tasks", body);
    toast("E'lon joylandi va lentada ko'rindi");
    $("#tTitle").value = "";
    $("#tDesc").value = "";
    $("#tBudget").value = "";
    state.post = { offered: [], wanted: [] };
    renderPostSkills();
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
      image: $("#pImage").value,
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

/* ------------------------------------------------------------------- admin */

const ADMIN_TABS = [
  ["orders", "Buyurtmalar"], ["users", "Foydalanuvchilar"],
  ["listings", "E'lonlar"], ["audit", "Jurnal"],
];

function renderAdmin() {
  const data = state.adminData;
  if (!data) return;
  const s = data.stats;
  const stat = (label, val) => `<div><span>${label}</span><b>${val}</b></div>`;
  let body = "";
  if (state.adminTab === "orders") {
    body = data.orders.length ? `<div class="admin-list">${data.orders.map(o => `<article class="admin-item">
      <div class="row">${statusBadge(o.status)}${kindBadge({ kind: o.kind })}${o.amount ? badge(money(o.amount), "badge-neutral", true) : ""}</div>
      <h4 style="margin-top:8px">${esc(o.listing_title)}</h4>
      <p>Buyurtmachi: <b>${esc(o.client.full_name)}</b> · Bajaruvchi: <b>${esc(o.performer.full_name)}</b></p>
      <p>Komissiya: ${money(o.commission)} · Bajaruvchiga: ${money(o.payout)} · ${dateFmt(o.created_at)}</p>
      <div class="row">
        ${o.can_release ? `<button type="button" class="btn btn-primary btn-sm" onclick="App.adminOrder('release', ${o.id})">To'lovni ozod qilish</button>` : ""}
        ${o.can_refund ? `<button type="button" class="btn btn-danger btn-sm" onclick="App.adminOrder('refund', ${o.id})">Pulni qaytarish</button>` : ""}
      </div>
    </article>`).join("")}</div>` : emptyHtml("Buyurtmalar topilmadi");
  } else if (state.adminTab === "users") {
    const q = state.adminQ.users.toLowerCase();
    const users = data.users.filter(u => !q || (u.full_name || "").toLowerCase().includes(q) || (u.email || "").toLowerCase().includes(q));
    body = `<input class="admin-search" id="adminUserSearch" placeholder="Ism yoki email bo'yicha qidirish" value="${esc(state.adminQ.users)}">
      ${users.length ? `<div class="admin-list">${users.map(u => `<article class="admin-item">
        <div class="row">${badge(u.role === "ADMIN" ? "Administrator" : "Foydalanuvchi", u.role === "ADMIN" ? "badge-pro" : "badge-neutral", true)}${u.pro ? badge("PRO", "badge-success", true) : ""}${u.id === state.me.id ? badge("Bu sizning hisobingiz", "badge-info", true) : ""}</div>
        <h4 style="margin-top:8px">${esc(u.full_name)}</h4>
        <p>${esc(u.email || u.username || "")} · ${esc(u.region || "")} · ★ ${u.rating ? Number(u.rating).toFixed(1) : "yangi"} (${u.rating_count})</p>
        <p>${u.pro ? "PRO faol: " + dateFmt(u.pro_until) : "PRO yo'q"} · ${dateFmt(u.created_at)} dan beri</p>
        <div class="row">
          ${u.id !== state.me.id ? `<button type="button" class="btn btn-secondary btn-sm" onclick="App.adminRole(${u.id}, '${u.role === "ADMIN" ? "USER" : "ADMIN"}')">${u.role === "ADMIN" ? "Foydalanuvchi qilish" : "Admin qilish"}</button>` : ""}
          <button type="button" class="btn btn-${u.pro ? "danger" : "primary"} btn-sm" onclick="App.adminPro(${u.id}, ${!u.pro})">${u.pro ? "PRO ni olish" : "PRO berish"}</button>
        </div>
      </article>`).join("")}</div>` : emptyHtml("Foydalanuvchilar topilmadi")}`;
  } else if (state.adminTab === "listings") {
    const q = state.adminQ.listings.toLowerCase();
    const listings = data.listings.filter(l => !q || (l.title || "").toLowerCase().includes(q) || (l.author.full_name || "").toLowerCase().includes(q));
    body = `<input class="admin-search" id="adminListingSearch" placeholder="Sarlavha yoki muallif bo'yicha qidirish" value="${esc(state.adminQ.listings)}">
      ${listings.length ? `<div class="admin-list">${listings.map(l => `<article class="admin-item">
        <div class="row">${kindBadge({ kind: l.kind })}${badge(STATUS[l.status] || l.status, "badge-neutral", true)}${l.hidden ? badge("Yashirilgan", "badge-danger", true) : ""}</div>
        <h4 style="margin-top:8px">${esc(l.title)}</h4>
        <p>Muallif: ${esc(l.author.full_name)} · ${esc(l.region)} · ${l.kind === "paid" ? money(l.budget) : "Almashuv"}</p>
        <p>${l.view_count} ko'rish · ${l.response_count} ariza · ${dateFmt(l.created_at)}</p>
        <div class="row">
          <button type="button" class="btn btn-secondary btn-sm" onclick="App.openTask(${l.id})">E'lonni ochish</button>
          <button type="button" class="btn btn-${l.hidden ? "primary" : "danger"} btn-sm" onclick="App.adminHide(${l.id}, ${!l.hidden})">${l.hidden ? "Qaytarish" : "Yashirish"}</button>
        </div>
      </article>`).join("")}</div>` : emptyHtml("E'lonlar topilmadi")}`;
  } else {
    body = data.audit.length ? `<div class="admin-list">${data.audit.map(a => `<div class="admin-audit-item">
      <b>${esc(AUDIT_LABEL[a.action] || a.action)}</b>
      <span>${esc(a.target_label || a.target_id)} · Bajargan: ${esc(a.actor_name)} · ${dateFmt(a.created_at)}</span>
    </div>`).join("")}</div>` : emptyHtml("Hozircha admin amallari yo'q");
  }
  $("#adminRoot").innerHTML = `
    <div class="admin-stats">
      ${stat("Foydalanuvchilar", s.users)}${stat("Faol PRO", s.pro_users)}${stat("Ochiq e'lonlar", s.open_listings)}
      ${stat("Faol buyurtmalar", s.active_orders)}${stat("Nizolar", s.disputes)}${stat("Escrowda ushlangan", money(s.escrow_held))}
      ${stat("Yakunlangan GMV", money(s.gmv))}${stat("Platforma komissiyasi", money(s.commission))}${stat("PRO daromadi", money(s.pro_revenue))}
    </div>
    <div class="segmented admin-tabs" id="adminSeg" style="--tab-count:4">
      <span class="segmented-indicator" aria-hidden="true"></span>
      ${ADMIN_TABS.map(([key, label], i) => `<button type="button" class="segmented-tab${state.adminTab === key ? " active" : ""}" data-admin="${key}" aria-pressed="${state.adminTab === key}">${label}</button>`).join("")}
    </div>
    ${body}`;
  const seg = $("#adminSeg");
  if (seg) {
    const idx = ADMIN_TABS.findIndex(([k]) => k === state.adminTab);
    if (idx >= 0) seg.style.setProperty("--tab-index", idx);
  }
  const us = $("#adminUserSearch");
  if (us) us.addEventListener("input", e => {
    state.adminQ.users = e.target.value;
    const pos = e.target.selectionStart || 0;
    renderAdmin();
    const el = $("#adminUserSearch");
    if (el) { el.focus(); try { el.setSelectionRange(pos, pos); } catch (err) {} }
  });
  const ls = $("#adminListingSearch");
  if (ls) ls.addEventListener("input", e => {
    state.adminQ.listings = e.target.value;
    const pos = e.target.selectionStart || 0;
    renderAdmin();
    const el = $("#adminListingSearch");
    if (el) { el.focus(); try { el.setSelectionRange(pos, pos); } catch (err) {} }
  });
}

async function loadAdmin() {
  await withErr(async () => {
    state.adminData = await API.get("/admin/overview");
    renderAdmin();
  });
}

/* --------------------------------------------------------------- App (global) */

const App = {
  openTask(id) { withErr(async () => { await openTask(id); }); },
  respond(id) {
    const el = $("#respMsg");
    const priceEl = $("#respPrice");
    const message = el ? el.value : "";
    const proposed_price = priceEl && priceEl.value ? Number(priceEl.value) : null;
    withErr(async () => {
      await API.post(`/tasks/${id}/respond`, { message, proposed_price });
      toast("Ariza yuborildi!");
      await openTask(id);
      await afterAction();
    });
  },
  withdraw(responseId, taskId) {
    doAction(() => API.post(`/responses/${responseId}/withdraw`), "Ariza qaytarib olindi").then(() => {
      if ($("#sheetRoot").classList.contains("open")) openTask(taskId);
    });
  },
  accept(responseId, taskId) {
    withErr(async () => {
      await API.post(`/responses/${responseId}/accept`);
      toast("Ariza qabul qilindi. Buyurtma yaratildi.");
      await loadMe();
      await openTask(taskId);
      if (state.tab === "my") await loadMy();
    });
  },
  reject(responseId, taskId) {
    withErr(async () => {
      await API.post(`/responses/${responseId}/reject`);
      toast("Ariza rad etildi");
      await openTask(taskId);
    });
  },
  closeTask(id) {
    if (!window.confirm("E'lonni yopasizmi? Kutilayotgan arizalar qaytarib olinadi.")) return;
    withErr(async () => {
      await API.post(`/tasks/${id}/close`);
      toast("E'lon yopildi");
      closeSheet();
      await afterAction();
    });
  },
  orderAction(action, orderId) {
    const noteEl = $(`#orderNote-${orderId}`);
    const note = noteEl ? noteEl.value : "";
    if (action === "refund" && !window.confirm("Pulni buyurtmachiga qaytarasizmi? E'lon qayta ochiladi.")) return;
    if (action === "confirm" && !window.confirm("Ishni tasdiqlaysizmi? To'lov bajaruvchiga o'tadi.")) return;
    withErr(async () => {
      await API.post(`/orders/${orderId}/${action}`, { note });
      toast("Buyurtma holati yangilandi");
      await afterAction();
    });
  },
  setReviewStar(orderId, v) {
    state.reviewStars[orderId] = v;
    $$(`#orderStars-${orderId} button`).forEach(b => b.classList.toggle("on", Number(b.dataset.v) <= v));
  },
  review(orderId) {
    const rating = state.reviewStars[orderId] || 5;
    const el = $(`#orderComment-${orderId}`);
    const comment = el ? el.value : "";
    withErr(async () => {
      await API.post(`/orders/${orderId}/review`, { rating, comment });
      toast("Rahmat! Sharhingiz reytingni yangiladi.");
      await loadMy();
    });
  },
  setStar(v) { setStar(v); },
  createTask() { createTask(); },
  saveProfile() { saveProfile(); },
  toggleEdit() {
    const p = $("#editPanel");
    if (p) p.classList.toggle("hidden");
  },
  showProfile(id) { showProfile(id); },
  toggleBookmark(id) { toggleBookmark(id); },
  buyPro() { buyPro(); },
  topup(amount) { topup(amount); },
  logout() { logout(); },
  goTab(name) {
    closeSheet();
    if (name === "admin" && (!state.me || state.me.role !== "ADMIN")) return;
    switchTab(name);
  },
  setMyTab(tab) {
    state.myTab = tab;
    if (state.tab === "my") withErr(loadMy);
  },
  heroSearch(event) {
    if (event) event.preventDefault();
    const el = $("#feed");
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
    state.filter.q = ($("#fSearch").value || "").trim();
    withErr(loadFeed);
  },
  adminOrder(action, id) {
    withErr(async () => {
      await API.post(`/admin/orders/${id}/${action}`);
      toast("Amal bajarildi");
      await loadAdmin();
    });
  },
  adminRole(id, role) {
    withErr(async () => {
      await API.post(`/admin/users/${id}/role`, { role });
      toast("Amal bajarildi");
      await loadAdmin();
    });
  },
  adminPro(id, grant) {
    withErr(async () => {
      await API.post(`/admin/users/${id}/pro`, { grant });
      toast("Amal bajarildi");
      await loadAdmin();
    });
  },
  adminHide(id, hidden) {
    withErr(async () => {
      await API.post(`/admin/listings/${id}/hide`, { hidden });
      toast("Amal bajarildi");
      await loadAdmin();
    });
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
  $("#fSort").addEventListener("change", e => { state.filter.sort = e.target.value; withErr(loadFeed); });
  $("#savedOnlyBtn").addEventListener("click", () => {
    state.filter.savedOnly = !state.filter.savedOnly;
    $("#savedOnlyBtn").setAttribute("aria-pressed", state.filter.savedOnly ? "true" : "false");
    withErr(loadFeed);
  });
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
  $("#tAddOffered").addEventListener("click", () => addPostSkill("offered"));
  $("#tAddWanted").addEventListener("click", () => addPostSkill("wanted"));
  $("#tOfferedInput").addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); addPostSkill("offered"); } });
  $("#tWantedInput").addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); addPostSkill("wanted"); } });

  // auth tabs
  $$("#authSeg button").forEach(b => b.addEventListener("click", () => {
    const isLogin = b.dataset.auth === "login";
    $$("#authSeg button").forEach(x => {
      const on = x === b;
      x.classList.toggle("active", on);
      x.setAttribute("aria-pressed", on ? "true" : "false");
    });
    $("#authSeg").style.setProperty("--tab-index", isLogin ? 0 : 1);
    $("#loginForm").classList.toggle("hidden", !isLogin);
    $("#registerForm").classList.toggle("hidden", isLogin);
  }));
  $("#loginBtn").addEventListener("click", () => withErr(async () => {
    await loginWith($("#loginEmail").value.trim(), $("#loginPassword").value);
  }));
  $("#loginPassword").addEventListener("keydown", e => { if (e.key === "Enter") $("#loginBtn").click(); });
  $("#registerBtn").addEventListener("click", registerUser);
  $("#loginDemoBtn").addEventListener("click", () => loginDemo("user"));
  $("#loginAdminBtn").addEventListener("click", () => loginDemo("admin"));

  // my tabs
  $$("#mySeg button").forEach(b => b.addEventListener("click", () => {
    state.myTab = b.dataset.my;
    renderMySeg();
  }));

  // admin tabs (delegation)
  $("#adminRoot").addEventListener("click", e => {
    const b = e.target.closest("[data-admin]");
    if (b) { state.adminTab = b.dataset.admin; renderAdmin(); }
  });

  // header menus
  const closeMenus = except => {
    ["notifPanel", "menuPanel"].forEach(id => {
      const el = $("#" + id);
      if (el && el !== except) el.classList.add("hidden");
    });
    ["notifBtn", "menuBtn"].forEach(id => {
      const btn = $("#" + id);
      if (btn && (!except || !except.id.startsWith(btn.id.replace("Btn", "").toLowerCase()))) {
        if (!except) btn.setAttribute("aria-expanded", "false");
      }
    });
  };
  $("#notifBtn").addEventListener("click", e => {
    e.stopPropagation();
    const p = $("#notifPanel");
    const show = p.classList.contains("hidden");
    closeMenus(p);
    p.classList.toggle("hidden", !show);
    $("#notifBtn").setAttribute("aria-expanded", show ? "true" : "false");
  });
  $("#menuBtn").addEventListener("click", e => {
    e.stopPropagation();
    const p = $("#menuPanel");
    const show = p.classList.contains("hidden");
    closeMenus(p);
    p.classList.toggle("hidden", !show);
    $("#menuBtn").setAttribute("aria-expanded", show ? "true" : "false");
  });
  document.addEventListener("click", e => {
    if (!e.target.closest(".menu-root")) {
      closeMenus(null);
    }
  });
  document.addEventListener("keydown", e => {
    if (e.key === "Escape") { closeMenus(null); closeSheet(); }
  });
  $("#menuAdmin").addEventListener("click", () => { closeMenus(null); App.goTab("admin"); });
  $("#menuProfile").addEventListener("click", () => { closeMenus(null); App.goTab("profile"); });
  $("#menuLogout").addEventListener("click", () => { closeMenus(null); logout(); });
  $$("#themeOpts button").forEach(b => b.addEventListener("click", () => applyTheme(b.dataset.themeOpt)));

  $("#sheetClose").addEventListener("click", closeSheet);
  $("#sheetBackdrop").addEventListener("click", closeSheet);

  $$(".hud-card").forEach(card => card.addEventListener("click", () => {
    card.setAttribute("aria-pressed", card.getAttribute("aria-pressed") === "true" ? "false" : "true");
  }));

  document.addEventListener("click", e => {
    const save = e.target.closest("[data-save]");
    if (save) {
      e.stopPropagation();
      toggleBookmark(save.dataset.save);
      return;
    }
    const rm = e.target.closest("[data-remove-skill]");
    if (rm) {
      const kind = rm.dataset.removeSkill;
      state.post[kind] = state.post[kind].filter(s => s !== rm.dataset.skill);
      renderPostSkills();
      return;
    }
    const card = e.target.closest(".listing-card");
    if (card && card.dataset.id) App.openTask(card.dataset.id);
  });
}

document.addEventListener("DOMContentLoaded", () => {
  bindEvents();
  boot();
});
