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
function emptyHtml(text) {
  return `<div class="empty">${esc(text)}</div>`;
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
  $("#walletChip").innerHTML = `<span class="dot"></span>${esc(moneyShort(state.me.balance))} so'm`;
  const hello = $("#feedHello");
  if (hello) hello.textContent = "Salom, " + String(state.me.full_name || "").trim().split(/\s+/)[0] + " 👋";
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
    ? '<span class="badge paid">💼 Ish bor</span>'
    : '<span class="badge swap">🔄 Almashuv</span>';
}

function taskCard(t) {
  const statusPill = t.status && t.status !== "open"
    ? `<span class="pill status-${t.status}">${STATUS[t.status] || t.status}</span>` : "";
  const price = t.kind === "paid"
    ? `<div class="price">${moneyShort(t.budget)}</div>`
    : `<div class="swap-offer">Evaziga: ${esc(t.swap_offer)}</div>`;
  const worker = t.worker_name ? ` · 👷 ${esc(t.worker_name)}` : "";
  const respCount = t.response_count ? `<span class="resp-count">📨 ${t.response_count} taklif</span>` : "";
  return `<article class="card task" data-id="${t.id}">
    <div class="card-top">${kindBadge(t)}${t.boosted ? '<span class="badge pro">PRO</span>' : ""}${statusPill}<span class="date">${dateFmt(t.created_at)}</span></div>
    <h3>${esc(t.title)}</h3>
    <p class="desc">${esc(t.description)}</p>
    <div class="card-price-row">${price}${respCount}</div>
    <div class="card-foot">
      <div class="owner">
        <span class="mini-avatar">${esc(initials(t.owner.full_name))}</span>
        <span class="owner-meta"><b>${esc(t.owner.full_name)}</b><span>${starsText(t.owner.rating)}</span></span>
      </div>
      <span class="meta">${esc(t.category)} · ${esc(t.region)}${worker}</span>
    </div>
  </article>`;
}

let searchTimer = null;

async function loadFeed() {
  const list = $("#feedList");
  list.innerHTML = emptyHtml("Yuklanmoqda...");
  const params = new URLSearchParams();
  const f = state.filter;
  if (f.kind) params.set("kind", f.kind);
  if (f.region) params.set("region", f.region);
  if (f.category) params.set("category", f.category);
  if (f.q) params.set("q", f.q);
  await withErr(async () => {
    const data = await API.get("/tasks?" + params.toString());
    list.innerHTML = data.tasks.length
      ? data.tasks.map(taskCard).join("")
      : emptyHtml("Bu shartlarga mos e'lon yo'q. Filtrlarni o'zgartiring yoki o'zingiz e'lon joylang!");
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
  let html = `<div class="card-top">${kindBadge(t)}${t.boosted ? '<span class="badge pro">PRO</span>' : ""}` +
    `<span class="pill status-${t.status}">${STATUS[t.status] || t.status}</span></div>`;
  html += `<h2>${esc(t.title)}</h2><p class="desc pre">${esc(t.description)}</p>`;
  html += `<div class="info-grid">
      <div><span>To'lov</span><b>${t.kind === "paid" ? money(t.budget) : "Almashuv"}</b></div>
      <div><span>Hudud</span><b>${esc(t.region)}</b></div>
      <div><span>Yo'nalish</span><b>${esc(t.category)}</b></div>
      <div><span>E'lon egasi</span><b>${esc(t.owner.full_name)} · ${starsText(t.owner.rating)}</b></div>
    </div>`;
  if (t.kind === "swap") html += `<div class="swap-box"><b>Evaziga taklif:</b> ${esc(t.swap_offer)}</div>`;
  if (t.kind === "paid") {
    html += `<p class="hint">💼 Mablag' escrowda band qilingan. Ish tasdiqlangach ijrochiga o'tadi ` +
      `(komissiya ${Math.round(state.meta.commission_rate * 100)}%).</p>`;
  }
  if (t.worker) html += `<div class="worker-line">👷 Ijrochi: <b>${esc(t.worker.full_name)}</b> · ${starsText(t.worker.rating)}</div>`;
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
        html += `<button class="btn small primary" onclick="App.assign(${t.id}, ${r.id})">Tanlash</button>`;
      } else {
        html += `<span class="pill status-${r.status}">${RESP_STATUS[r.status] || r.status}</span>`;
      }
      html += `</div>`;
    });
  }
  if (t.can.respond && !t.responses.length) {
    html += `<h3 class="sub">Taklif yuborish</h3>
      <textarea id="respMsg" rows="3" maxlength="1000" placeholder="Nima qila olasiz, qachon tayyor bo'ladi?"></textarea>
      <button class="btn primary wide" onclick="App.respond(${t.id})">Taklif yuborish</button>`;
  } else if (!t.viewer.is_owner && t.responses.length) {
    const r = t.responses[0];
    html += `<p class="hint">Sizning taklifingiz: «${esc(r.message)}» — ${RESP_STATUS[r.status] || r.status}</p>`;
  }
  if (t.can.submit) {
    html += `<button class="btn primary wide" onclick="App.submit(${t.id})">📤 Ishni topshirdim</button>`;
  }
  if (t.can.complete) {
    html += `<h3 class="sub">Ishni tasdiqlash va baholash</h3>
      <div class="stars-input" id="starsInput">${[1, 2, 3, 4, 5].map(i =>
        `<button data-v="${i}" onclick="App.setStar(${i})">★</button>`).join("")}</div>
      <input id="reviewComment" maxlength="500" placeholder="Izoh (ixtiyoriy)">
      <button class="btn primary wide" onclick="App.complete(${t.id})">✅ Tasdiqlash</button>`;
  }
  if (t.can.cancel) {
    html += `<button class="btn danger wide" onclick="App.cancel(${t.id})">E'lonni bekor qilish</button>`;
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
      : emptyHtml("Siz hali e'lon joylamagansiz. «E'lon» bo'limida birinchisini joylang!");
    $("#myWorking").innerHTML = data.working.length
      ? data.working.map(taskCard).join("")
      : emptyHtml("Hozircha bajarayotgan ishingiz yo'q. Lentadan mos ishni toping!");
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
      <div class="hero">
        <div class="profile-head">
          <div class="avatar">${esc(initials(u.full_name))}</div>
          <div class="grow">
            <h2>${esc(u.full_name)}</h2>
            <p>${u.username ? "@" + esc(u.username) + " · " : ""}${esc(u.region)} ${u.pro ? '<span class="badge pro">PRO</span>' : ""}</p>
          </div>
        </div>
        <div class="stats">
          <div><b>${u.rating ? Number(u.rating).toFixed(1) : "—"}</b><span>Reyting (${u.rating_count})</span></div>
          <div><b>${u.completed_count}</b><span>Bajarilgan ish</span></div>
          <div><b>${moneyShort(u.balance)}</b><span>Hamyon, so'm</span></div>
        </div>
      </div>
      ${u.bio || u.skills ? `<div class="panel"><p>${esc(u.bio)}</p>${u.skills ? `<p class="skills">🛠 ${esc(u.skills)}</p>` : ""}</div>` : ""}
      <div class="panel pro-panel">
        <div>
          <b>👑 PRO-profil</b>
          <p class="hint">${u.pro ? "Faol: " + dateFmt(u.pro_until) + " gacha" : `E'lonlaringiz lentada yuqorida turadi. ${money(state.meta.pro_price)} / ${state.meta.pro_days} kun`}</p>
        </div>
        <button class="btn small primary" onclick="App.buyPro()">${u.pro ? "Uzaytirish" : "Olish"}</button>
      </div>
      <div class="panel">
        <h3>👛 Hamyon</h3>
        <div class="topup-row">
          <button class="btn small" onclick="App.topup(50000)">+50 000</button>
          <button class="btn small" onclick="App.topup(100000)">+100 000</button>
          <button class="btn small" onclick="App.topup(300000)">+300 000</button>
        </div>
        <p class="hint">Demo to'ldirish. Haqiqiy to'lov (Click / Payme) keyingi bosqichda ulanadi.</p>
        <div class="tx-list">${txHtml}</div>
      </div>
      <div class="panel">
        <h3>✏️ Profilni tahrirlash</h3>
        <label>Ism</label><input id="pName" value="${esc(u.full_name)}" maxlength="60">
        <label>Hudud</label><select id="pRegion">${regionOpts}</select>
        <label>Bio</label><textarea id="pBio" rows="2" maxlength="300">${esc(u.bio)}</textarea>
        <label>Ko'nikmalar</label><input id="pSkills" value="${esc(u.skills)}" maxlength="200" placeholder="SMM, Python, tarjima">
        <button class="btn primary wide" onclick="App.saveProfile()">Saqlash</button>
      </div>
      <div class="panel">
        <h3>🎁 Referal</h3>
        <p class="hint">Do'stingiz botga sizning kodingiz bilan kirsa, sizga ${money(state.meta.ref_bonus)} bonus tushadi.</p>
        <div class="ref-code">${esc(u.ref_code)}</div>
        ${state.meta.bot_username ? `<p class="hint">Havola: t.me/${esc(state.meta.bot_username)}?start=${esc(u.ref_code)}</p>` : ""}
      </div>
      <div class="panel"><h3>🏆 Portfel</h3>${portHtml}</div>
      <div class="panel"><h3>💬 Baholar</h3>${revHtml}</div>
      <button class="btn ghost wide" onclick="App.logout()">Chiqish</button>`;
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
};
window.App = App;

/* ------------------------------------------------------------------ events */

function bindEvents() {
  $$(".tabbar button").forEach(b => b.addEventListener("click", () => switchTab(b.dataset.tab)));

  $$("#kindSeg button").forEach(b => b.addEventListener("click", () => {
    $$("#kindSeg button").forEach(x => x.classList.toggle("active", x === b));
    state.filter.kind = b.dataset.kind;
    withErr(loadFeed);
  }));
  $("#fRegion").addEventListener("change", e => { state.filter.region = e.target.value; withErr(loadFeed); });
  $("#fCategory").addEventListener("change", e => { state.filter.category = e.target.value; withErr(loadFeed); });
  $("#fSearch").addEventListener("input", e => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      state.filter.q = e.target.value.trim();
      withErr(loadFeed);
    }, 350);
  });

  $("#tKindPaid").addEventListener("click", () => {
    $("#tKindPaid").classList.add("active");
    $("#tKindSwap").classList.remove("active");
    $("#paidFields").classList.remove("hidden");
    $("#swapFields").classList.add("hidden");
  });
  $("#tKindSwap").addEventListener("click", () => {
    $("#tKindSwap").classList.add("active");
    $("#tKindPaid").classList.remove("active");
    $("#swapFields").classList.remove("hidden");
    $("#paidFields").classList.add("hidden");
  });

  $("#loginBtn").addEventListener("click", loginDemo);
  $("#loginName").addEventListener("keydown", e => { if (e.key === "Enter") loginDemo(); });

  $("#sheetClose").addEventListener("click", closeSheet);
  $("#sheetBackdrop").addEventListener("click", closeSheet);

  document.addEventListener("click", e => {
    const card = e.target.closest(".card.task");
    if (card && card.dataset.id) App.openTask(card.dataset.id);
  });
}

document.addEventListener("DOMContentLoaded", () => {
  bindEvents();
  boot();
});
