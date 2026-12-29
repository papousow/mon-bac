/* MON BAC v91 : accueil de l'espace administration (vue d'ensemble) et petits ajouts du tableau de bord.
   Ce fichier ne touche à aucune donnée : il lit allStudents, allTransactions et SB_ADMIN, et dessine. */
"use strict";

function admDayKey(d) {
  const p = n => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
function admShortDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ""));
  return m ? `${m[3]}/${m[2]}` : String(iso || "");
}
function admCap(t) { return t ? t.charAt(0).toUpperCase() + t.slice(1) : t; }
function admInit(name) { return typeof sbInitials === "function" ? sbInitials(name) : String(name || "?").trim().charAt(0).toUpperCase() || "?"; }

// Ordinateur : le menu de gauche reste collé sous l'en-tête du site. Téléphone (v100) : la barre de sections défile avec la page.
function admSyncSticky() {
  const tb = document.querySelector(".topbar");
  let top = 0;
  if (tb && getComputedStyle(tb).position === "sticky") top = Math.round(tb.getBoundingClientRect().height);
  document.documentElement.style.setProperty("--adm-top", top + "px");
}
window.addEventListener("resize", () => { try { admSyncSticky(); } catch (e) { /* rien */ } });

// Tuiles « À traiter » de l'accueil : demandes de Pass en attente et messages non lus.
function admRenderTodo() {
  const box = document.getElementById("adm-todo");
  if (!box) return;
  const on = typeof SB !== "undefined" && SB.on && typeof currentUser !== "undefined" && currentUser && currentUser.isAdmin && typeof SB_ADMIN !== "undefined";
  box.classList.toggle("hidden", !on);
  if (!on) { box.innerHTML = ""; return; }
  const np = SB_ADMIN.pending.length;
  const byUser = new Set(SB_ADMIN.unread.map(m => m.user_id));
  const nm = SB_ADMIN.unread.length;
  if (!np && !nm) {
    box.innerHTML = `<div class="adm-allclear"><svg class="adm-ico" aria-hidden="true"><use href="#adm-i-check"/></svg><div><strong>Tout est à jour</strong><span>Aucune demande de Pass en attente, aucun message non lu.</span></div></div>`;
    return;
  }
  box.innerHTML = `
    <button type="button" class="adm-tile adm-tile-pay${np ? " on" : ""}" onclick="switchAdminTab('todo')">
      <span class="adm-tile-n">${np}</span>
      <span class="adm-tile-t">${np > 1 ? "demandes de Pass" : "demande de Pass"}</span>
      <span class="adm-tile-s">${np ? "à valider ou refuser" : "rien en attente"}</span>
    </button>
    <button type="button" class="adm-tile adm-tile-msg${nm ? " on" : ""}" onclick="switchAdminTab('chat')">
      <span class="adm-tile-n">${nm}</span>
      <span class="adm-tile-t">${nm > 1 ? "messages non lus" : "message non lu"}</span>
      <span class="adm-tile-s">${nm ? (byUser.size > 1 ? `de ${byUser.size} élèves` : "d'un élève") + ", à lire et répondre" : "rien à lire"}</span>
    </button>`;
}

function admRenderSpark() {
  const box = document.getElementById("adm-spark");
  if (!box) return;
  const days = [];
  const now = new Date();
  for (let i = 13; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    days.push({ key: admDayKey(d), n: 0, d });
  }
  const idx = new Map(days.map((x, i) => [x.key, i]));
  let total30 = 0, total7 = 0, today = 0;
  const k30 = admDayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29));
  const k7 = days[7].key;
  allStudents.forEach(s => {
    const k = String(s.registeredAt || "").slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(k)) return;
    if (idx.has(k)) days[idx.get(k)].n++;
    if (k >= k30) total30++;
    if (k >= k7) total7++;
    if (k === days[13].key) today++;
  });
  const sum14 = days.reduce((a, x) => a + x.n, 0);
  const max = Math.max(1, ...days.map(x => x.n));
  box.innerHTML = days.map((x, i) => {
    const h = x.n ? Math.max(6, Math.round((x.n / max) * 100)) : 0;
    const lbl = x.d.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });
    return `<div class="adm-spark-col${i === 13 ? " today" : ""}" title="${esc(admCap(lbl))} : ${x.n} inscription${x.n > 1 ? "s" : ""}">
      <em>${x.n || ""}</em>
      <span class="adm-spark-bar"><i style="height:${h}%"></i></span>
      <b>${x.d.getDate()}</b>
    </div>`;
  }).join("");
  const tot = document.getElementById("adm-reg-total");
  if (tot) tot.textContent = `${sum14} au total`;
  const st = document.getElementById("adm-reg-stats");
  if (st) st.innerHTML = `
    <span class="adm-stat"><b>${today}</b> aujourd'hui</span>
    <span class="adm-stat"><b>${total7}</b> sur 7 jours</span>
    <span class="adm-stat"><b>${total30}</b> sur 30 jours</span>
    <span class="adm-stat"><b>${allStudents.length}</b> en tout</span>`;
}

function admRenderLists() {
  const rec = document.getElementById("adm-recent");
  if (rec) {
    const list = allStudents.slice().sort((a, b) => String(b.registeredAt || "").localeCompare(String(a.registeredAt || ""))).slice(0, 6);
    rec.innerHTML = list.length ? list.map(s => `
      <button type="button" class="adm-row" data-id="${esc(s.id)}" onclick="viewStudentDetail(this.dataset.id)">
        <span class="chat-av" aria-hidden="true">${esc(admInit(s.name))}</span>
        <span class="adm-row-body"><strong>${esc(s.name)}</strong><small>${s.serie && s.serie !== "—" ? esc(s.serie) : "Série ?"} • ${esc(s.city || "Mali")}</small></span>
        <span class="adm-row-side"><time>${esc(admShortDate(s.registeredAt))}</time>${s.hasPass ? `<span class="status-badge status-paid">Pass</span>` : ""}</span>
      </button>`).join("") : `<div class="todo-empty">Aucun élève inscrit pour le moment.</div>`;
  }
  const pay = document.getElementById("adm-pays");
  if (pay) {
    const list = allTransactions.slice(0, 5);
    pay.innerHTML = list.length ? list.map(t => {
      const st = t.rawStatus === "pending" ? ["status-free", "En attente"] : t.rawStatus === "failed" ? ["status-suspended", "Refusé"] : ["status-paid", "Validé"];
      return `<div class="adm-row static">
        <span class="adm-row-body"><strong>${esc(t.studentName)}</strong><small>${esc(t.operator)} • ${esc(t.date)}</small></span>
        <span class="adm-row-side"><b>${Number(t.amount || 0).toLocaleString("fr-FR")} F</b><span class="status-badge ${st[0]}">${st[1]}</span></span>
      </div>`;
    }).join("") : `<div class="todo-empty">Aucun paiement pour le moment.</div>`;
  }
  const ser = document.getElementById("adm-series");
  if (ser) {
    const by = new Map();
    allStudents.forEach(s => { const k = s.serie && s.serie !== "—" ? s.serie : "Autre"; by.set(k, (by.get(k) || 0) + 1); });
    const rows = [...by].sort((a, b) => b[1] - a[1]);
    const max = Math.max(1, ...rows.map(r => r[1]));
    const top = rows.slice(0, 6), rest = rows.slice(6).reduce((a, r) => a + r[1], 0);
    ser.innerHTML = top.length ? top.map(([k, n]) => `
      <div class="adm-bar-row"><span>${esc(k)}</span><div class="adm-track"><i style="width:${Math.max(3, Math.round(n / max * 100))}%"></i></div><b>${n}</b></div>`).join("")
      + (rest ? `<p class="adm-more">+ ${rest} dans d'autres séries</p>` : "")
      : `<div class="todo-empty">Pas encore de données.</div>`;
  }
}

function admRenderChips() {
  const box = document.getElementById("adm-student-chips");
  if (box) {
    const paid = allStudents.filter(s => s.hasPass).length;
    const cur = (document.getElementById("admin-filter-pass") || {}).value || "ALL";
    const chip = (v, label, n) => `<button type="button" class="adm-chip${cur === v ? " active" : ""}" aria-pressed="${cur === v}" data-v="${v}" onclick="admSetPassFilter(this.dataset.v)">${label}<span>${n}</span></button>`;
    box.innerHTML = chip("ALL", "Tous", allStudents.length) + chip("PAID", "Pass actifs", paid) + chip("FREE", "Gratuits", allStudents.length - paid);
  }
  const tx = document.getElementById("adm-tx-summary");
  if (tx) {
    const ok = allTransactions.filter(t => t.rawStatus === undefined || t.rawStatus === "paid");
    const pend = allTransactions.filter(t => t.rawStatus === "pending").length;
    const bad = allTransactions.filter(t => t.rawStatus === "failed").length;
    const sum = ok.reduce((a, t) => a + Number(t.amount || 0), 0);
    tx.innerHTML = `
      <span class="adm-stat"><b>${allTransactions.length}</b> paiement${allTransactions.length > 1 ? "s" : ""}</span>
      <span class="adm-stat"><b>${ok.length}</b> validé${ok.length > 1 ? "s" : ""}</span>
      <span class="adm-stat${pend ? " warn" : ""}"><b>${pend}</b> en attente</span>
      <span class="adm-stat"><b>${bad}</b> refusé${bad > 1 ? "s" : ""}</span>
      <span class="adm-stat"><b>${sum.toLocaleString("fr-FR")} F</b> encaissés</span>`;
  }
}
function admSyncStudentChips() { admRenderChips(); }
function admSetPassFilter(v) {
  const sel = document.getElementById("admin-filter-pass");
  if (sel) sel.value = v;
  if (typeof renderAdminStudents === "function") renderAdminStudents();
}

function renderAdminHome() {
  try {
    const sub = document.getElementById("adm-sub");
    if (sub) {
      const now = new Date();
      const d = admCap(now.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" }));
      const hh = String(now.getHours()).padStart(2, "0") + ":" + String(now.getMinutes()).padStart(2, "0");
      sub.textContent = `${d} • mis à jour à ${hh}`;
    }
    admRenderTodo();
    admRenderSpark();
    admRenderLists();
    admRenderChips();
    admSyncSticky();
  } catch (e) { /* l'accueil ne doit jamais bloquer le reste de l'administration */ }
}

// Appelé à chaque changement de section.
function admAfterTab(tab) {
  try {
    admSyncSticky();
    if (tab === "home") renderAdminHome();
    const nav = document.querySelector(".adm-nav");
    const btn = nav && nav.querySelector(`[data-admintab="${tab}"]`);
    if (nav && btn && nav.scrollWidth > nav.clientWidth + 2 && getComputedStyle(nav).flexDirection === "row") {
      nav.scrollTo({ left: Math.max(0, btn.offsetLeft - (nav.clientWidth - btn.offsetWidth) / 2), behavior: "smooth" });
    }
    const shell = document.querySelector(".adm-shell");
    if (shell) {
      const top = shell.getBoundingClientRect().top + window.scrollY - (parseInt(getComputedStyle(document.documentElement).getPropertyValue("--adm-top"), 10) || 0) - 8;
      if (window.scrollY > top) window.scrollTo({ top: Math.max(0, top), behavior: "auto" });
    }
    // v101 : Discussions sur ordinateur, la zone de discussion occupe toute la hauteur de l'écran sous l'en-tête
    if (tab === "chat" && window.innerWidth >= 1240) {
      const pn = document.getElementById("admin-tab-chat");
      if (pn) {
        const t = pn.getBoundingClientRect().top + window.scrollY - (parseInt(getComputedStyle(document.documentElement).getPropertyValue("--adm-top"), 10) || 0) - 8;
        window.scrollTo({ top: Math.max(0, t), behavior: "auto" });
      }
    }
  } catch (e) { /* rien */ }
}

async function admRefresh() {
  const b = document.getElementById("adm-refresh");
  if (b) { b.disabled = true; b.classList.add("spin"); }
  try {
    if (typeof SB !== "undefined" && SB.on && typeof sbAdminReload === "function") await sbAdminReload();
    else if (typeof renderAdminDashboard === "function") renderAdminDashboard();
    if (typeof SB !== "undefined" && SB.on && typeof sbAdminPoll === "function") await sbAdminPoll();
  } catch (e) { /* réseau coupé : on garde l'affichage actuel */ }
  if (b) { b.disabled = false; b.classList.remove("spin"); }
}

function admGoContent(which) {
  switchAdminTab("content");
  const el = document.getElementById(which === "lot" ? "lot-box" : "admin-add-content-form");
  if (el) setTimeout(() => el.scrollIntoView({ behavior: "smooth", block: "start" }), 30);
}
