// ==================== OBJECTIF BAC 2027 (v51, sujets d'entraînement v55) ====================
// Un rapport par série et par matière : les chapitres qui reviennent le plus dans les sujets du Bac déjà passés.
// C'est un comptage des sujets passés, pas une prédiction. Le serveur décide de ce que chacun voit :
// v67 : sans Pass payé (ou accordé par l'admin), rien n'est ouvert, pas même un chapitre ou un sujet d'exemple : le serveur ne renvoie aucun chapitre ni sujet.
// v55 : en plus du comptage, chaque rapport peut avoir des sujets d'entraînement (énoncé + corrigé) construits par MON BAC.
// v56 : la rubrique s'ouvre sur la liste des matières (une carte par matière, rangées par série) ; on touche une matière pour entrer dedans.
// v57 : bouton « Télécharger en PDF » sur chaque matière et chaque sujet d'entraînement (PDF fabriqués sur l'appareil, voir bac2027-pdf.js).
// v76 : la liste est un menu : chaque série est un volet fermé ; on touche une série pour voir ses matières (au lieu de tout faire défiler).
// v98 : à la connexion, seule la liste des matières (petite) est demandée. Les chapitres et les sujets d'entraînement d'une matière ne sont demandés qu'au moment
// où l'élève ouvre cette matière (BAC27.got) ; ceux des favoris sont demandés à l'ouverture de « Favoris ». Les comptes sans Pass ne demandent plus rien de plus.
const BAC27 = { reports: [], chapters: [], sujets: [], loaded: false, failed: false, loading: null, sel: null, open: {}, got: {}, fetching: {}, failedDetail: {}, favAsked: {} };

const BAC27_PRIO = {
  prioritaire: { label: "À réviser en priorité", cls: "p1" },
  important: { label: "À bien connaître", cls: "p2" },
  possible: { label: "Peut tomber", cls: "p3" },
  ancien: { label: "Pas vu dans les sujets récents", cls: "p4" }
};

function bac27ResetDetail() {
  BAC27.chapters = []; BAC27.sujets = []; BAC27.got = {}; BAC27.fetching = {}; BAC27.failedDetail = {}; BAC27.favAsked = {};
}
function bac27Reset() {
  BAC27.reports = []; BAC27.loaded = false; BAC27.failed = false; BAC27.loading = null; BAC27.sel = null;
  bac27ResetDetail();
}
function bac27HasAccess() {
  return !!(currentUser && (currentUser.hasPass || currentUser.isAdmin));
}
// v68 : un élève connecté sans Pass payé n'entre pas dans la rubrique ; il voit la fenêtre de paiement.
function bac27NeedsPass() {
  return typeof SB !== "undefined" && !!SB.on && !!currentUser && !bac27HasAccess();
}
function bac27AskPass() {
  if (typeof closeDrawer === "function") closeDrawer(false);
  openModal("payment-modal");
}

// v69 : toutes les 20 secondes, les boutons « Objectif BAC 2027 » font deux pulsations dorées pour attirer l'œil.
// Seulement pour un élève connecté sans Pass, onglet visible, fenêtre de paiement fermée, et jamais si l'élève a demandé moins d'animations.
function bac27Attract() {
  try {
    if (document.hidden || !bac27NeedsPass()) return;
    if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const m = document.getElementById("payment-modal");
    if (m && !m.classList.contains("hidden")) return;
    const els = ["btn-upgrade-banner", "drawer-pass-btn"].map(id => document.getElementById(id)).concat([...document.querySelectorAll(".nav-bac27")]).filter(Boolean);
    els.forEach(e => { e.classList.remove("b27-attract"); void e.offsetWidth; e.classList.add("b27-attract"); });
    setTimeout(() => els.forEach(e => e.classList.remove("b27-attract")), 1800);
  } catch (e) { /* décoratif : sans effet si une erreur */ }
}
setTimeout(function bac27AttractLoop() { bac27Attract(); setTimeout(bac27AttractLoop, 20000); }, 6000);

// Chargement (mode serveur). Un seul chargement à la fois ; en cas d'échec, un bouton « Réessayer ».
function sbStartBac27() {
  if (typeof SB === "undefined" || !SB.on || !SB.session) return Promise.resolve();
  if (BAC27.loading) return BAC27.loading;
  BAC27.failed = false;
  const sess = SB.session;
  const p = sbGetAll("bac2027", "select=*&order=sort,id").then(reports => {
    if (SB.session !== sess) return; // déconnexion pendant le chargement
    BAC27.reports = reports;
    BAC27.loaded = true;
  }).catch(() => {
    if (SB.session === sess) BAC27.failed = true;
  }).finally(() => {
    if (BAC27.loading === p) BAC27.loading = null;
    bac27Refresh();
  });
  BAC27.loading = p;
  return p;
}
function bac27Reload() {
  BAC27.loading = null;
  BAC27.loaded = false;
  bac27ResetDetail();
  renderBac27();
  sbStartBac27();
}
// v98 : chapitres et sujets d'entraînement d'UNE matière, demandés quand l'élève l'ouvre (le serveur ne renvoie rien sans Pass ni compte admin).
function bac27LoadReport(id) {
  if (typeof SB === "undefined" || !SB.on || !SB.session || !bac27HasAccess()) return Promise.resolve();
  if (BAC27.got[id]) return Promise.resolve();
  if (BAC27.fetching[id]) return BAC27.fetching[id];
  delete BAC27.failedDetail[id];
  const sess = SB.session;
  const q = "rapport_id=eq." + encodeURIComponent(id);
  const p = Promise.all([
    sbGetAll("bac2027_chapitres", `select=*&${q}&order=rang`),
    // si la table des sujets n'est pas encore là, la matière reste utilisable (sans les sujets d'entraînement)
    sbGetAll("bac2027_sujets", `select=*&${q}&order=rang`).catch(() => [])
  ]).then(([chapters, sujets]) => {
    if (SB.session !== sess) return; // déconnexion pendant le chargement
    BAC27.chapters = BAC27.chapters.filter(c => c.rapport_id !== id).concat(chapters);
    BAC27.sujets = BAC27.sujets.filter(s => s.rapport_id !== id).concat(sujets || []);
    BAC27.got[id] = true;
  }).catch(() => {
    if (SB.session === sess) BAC27.failedDetail[id] = true;
  }).finally(() => {
    if (BAC27.fetching[id] === p) delete BAC27.fetching[id];
    bac27Refresh();
  });
  BAC27.fetching[id] = p;
  return p;
}
function bac27RetryReport(id) {
  delete BAC27.failedDetail[id];
  renderBac27();
}
// v98 : sujets d'entraînement mis en favori ou révisés : seulement ceux-là sont demandés (une fois chacun), quand « Favoris » s'ouvre.
function bac27LoadSujetsByIds(ids) {
  if (typeof SB === "undefined" || !SB.on || !SB.session || !bac27HasAccess()) return;
  const todo = ids.filter(id => !BAC27.favAsked[id]);
  if (!todo.length) return;
  todo.forEach(id => { BAC27.favAsked[id] = true; });
  const sess = SB.session;
  const list = todo.map(id => `"${String(id).replace(/["\\]/g, "")}"`).join(",");
  sbGetAll("bac2027_sujets", `select=*&id=in.(${encodeURIComponent(list)})&order=rapport_id,rang`).then(rows => {
    if (SB.session !== sess) return;
    rows.forEach(s => { if (!BAC27.sujets.some(x => x.id === s.id)) BAC27.sujets.push(s); });
    const fv = document.getElementById("view-favorites");
    if (fv && !fv.classList.contains("hidden") && typeof renderFavorites === "function") renderFavorites();
  }).catch(() => {
    todo.forEach(id => { delete BAC27.favAsked[id]; }); // nouvel essai à la prochaine ouverture de « Favoris »
  });
}
// Remet à jour ce qui est ouvert (la rubrique et la fenêtre de paiement) quand les données arrivent ou changent.
function bac27Refresh() {
  const view = document.getElementById("view-bac2027");
  if (view && !view.classList.contains("hidden")) renderBac27();
  const fav = document.getElementById("view-favorites");
  if (fav && !fav.classList.contains("hidden") && typeof renderFavorites === "function") renderFavorites();
  const modal = document.getElementById("payment-modal");
  if (modal && !modal.classList.contains("hidden")) { bac27PreparePayment(); const pi = document.getElementById("pay-intro"); if (pi && !pi.classList.contains("hidden")) bac27PayIntroFill(); }
}

// Les rapports prêts, par ordre, pour la série de l'élève d'abord.
// v93 : à l'ouverture de la rubrique, TSECO, TSS, TLL et TSEXP sont en haut, dans cet ordre ; les autres séries suivent dans leur ordre habituel.
// La série de l'élève connecté reste la première de la liste (« ta série »).
const BAC27_SERIES_EN_HAUT = ["TSECO", "TSS", "TLL", "TSEXP"];
function bac27SerieRang(serie) { const i = BAC27_SERIES_EN_HAUT.indexOf(serie); return i < 0 ? BAC27_SERIES_EN_HAUT.length : i; }
function bac27ReportsSorted() {
  const mine = currentUser ? currentUser.serie : "";
  return BAC27.reports.slice().sort((a, b) => (b.serie === mine) - (a.serie === mine) || (bac27SerieRang(a.serie) - bac27SerieRang(b.serie)) || (a.sort - b.sort) || String(a.id).localeCompare(String(b.id)));
}
function bac27ReportName(r) { return `${r.serie} · ${r.subject}`; }
function bac27HasReportForMe() {
  if (!currentUser) return false;
  if (currentUser.isAdmin) return true;
  return BAC27.reports.some(r => r.published && r.serie === currentUser.serie);
}

// Ouvre le sujet de l'année demandée (il est dans le catalogue, avec son corrigé gratuit).
function bac27OpenYear(btn) {
  const serie = btn.dataset.serie, subject = btn.dataset.subject, year = btn.dataset.year;
  const it = allAnnales.find(i => i.serie === serie && i.subject === subject && i.kind === "bac" && String(i.year) === String(year));
  if (!it) { alert("Ce sujet n'est pas encore disponible sur MON BAC."); return; }
  openViewer(it.id, "statement");
}

function bac27ChapterHtml(r, c, open) {
  const prio = BAC27_PRIO[c.priorite] || BAC27_PRIO.possible;
  const recent = c.tombe_recent, nbR = r.nb_recents;
  const pct = nbR ? Math.round(100 * recent / nbR) : 0;
  const freq = c.priorite === "ancien"
    ? `Dernière fois dans les sujets lus : ${esc(c.derniere)} · ${c.tombe} fois sur ${r.nb_sujets} sujets`
    : `Tombé ${recent} fois sur ${nbR} sujets récents · ${c.tombe} sur ${r.nb_sujets} au total`;
  const recentFrom = parseInt((String(r.periode_recente || "").match(/\d{4}/) || [2014])[0], 10);
  const years = (c.annees || []).slice().sort((a, b) => b - a).map(y =>
    `<button type="button" class="b27-year ${y >= recentFrom ? "recent" : ""}" data-serie="${esc(r.serie)}" data-subject="${esc(r.subject)}" data-year="${esc(y)}" onclick="bac27OpenYear(this)" title="Ouvrir le sujet ${esc(y)}">${esc(y)}</button>`).join("");
  const lines = String(c.retenir || "").split("\n").filter(Boolean).map(l => `<li>${esc(l)}</li>`).join("");
  return `<details class="b27-chap ${prio.cls}" ${open ? "open" : ""}>
    <summary>
      <span class="b27-rank" aria-hidden="true">${esc(c.rang)}</span>
      <span class="b27-chap-main">
        <strong>${esc(c.titre)}</strong>
        <span class="b27-freq">${freq}</span>
        <span class="b27-bar" role="img" aria-label="Tombé ${recent} fois sur ${nbR} sujets récents"><i style="width:${pct}%"></i></span>
      </span>
      <span class="b27-prio ${prio.cls}">${esc(prio.label)}</span>
    </summary>
    <div class="b27-chap-body">
      <h5>Ce que le sujet demande</h5>
      <p>${esc(c.demande)}</p>
      <h5>À retenir</h5>
      <ul>${lines}</ul>
      <h5>Les sujets où il est tombé <small>(touche une année pour ouvrir le sujet, son corrigé est gratuit)</small></h5>
      <div class="b27-years">${years}</div>
    </div>
  </details>`;
}

function bac27LockHtml(hidden, kind) {
  const sujets = kind === "sujet";
  const word = sujets ? "sujet" : "chapitre";
  return `<div class="b27-lock">
    <strong>🔒 ${hidden} ${word}${hidden > 1 ? "s" : ""}${sujets ? " d'entraînement" : ""}</strong>
    <p>${sujets ? "L'énoncé complet et le corrigé détaillé de chaque sujet d'entraînement." : "Le classement complet, ce que demande chaque sujet et ce qu'il faut retenir, chapitre par chapitre."}</p>
    <button type="button" class="btn-gold-sm" onclick="openModal('payment-modal')"><svg class="ico" aria-hidden="true"><use href="#i-target"/></svg>Ouvrir avec le Pass Annuel · 1 000 FCFA</button>
  </div>`;
}

// Texte riche des sujets : le texte est d'abord protégé (esc), puis on ajoute seulement nos propres balises.
// Mini-balisage : « ## titre », « - puce », lignes « | a | b | » (tableau, la 2e ligne « |---| » est ignorée), « **gras** », ligne vide = nouveau paragraphe.
function bac27Inline(t) { return esc(t).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>"); }
function bac27Rich(text) {
  const lines = String(text || "").replace(/\r/g, "").split("\n");
  const out = [];
  let para = [], list = [], table = [];
  const flushPara = () => { if (para.length) { out.push(`<p>${para.map(bac27Inline).join("<br>")}</p>`); para = []; } };
  const flushList = () => { if (list.length) { out.push(`<ul>${list.map(l => `<li>${bac27Inline(l)}</li>`).join("")}</ul>`); list = []; } };
  const flushTable = () => {
    if (!table.length) return;
    const rows = table.map(l => l.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map(c => c.trim()));
    const body = rows.filter((r, i) => !(i === 1 && r.every(c => /^:?-{2,}:?$/.test(c))));
    const isNum = c => /^[−-]?[\d\u00a0 ]+([,.]\d+)?(\u00a0?(F|%|‰))?$/.test(c);
    const cell = (tag, c) => `<${tag}${tag === "td" && c && isNum(c) ? ' class="num"' : ""}>${bac27Inline(c)}</${tag}>`;
    const html = body.map((r, i) => `<tr>${r.map(c => cell(i === 0 ? "th" : "td", c)).join("")}</tr>`).join("");
    out.push(`<div class="b27-tablewrap" tabindex="0" role="region" aria-label="Tableau"><table>${html}</table></div>`);
    table = [];
  };
  lines.forEach(raw => {
    const line = raw.replace(/\s+$/, "");
    if (/^\|/.test(line)) { flushPara(); flushList(); table.push(line); return; }
    flushTable();
    if (/^- /.test(line)) { flushPara(); list.push(line.slice(2)); return; }
    flushList();
    if (/^## /.test(line)) { flushPara(); out.push(`<h5>${bac27Inline(line.slice(3))}</h5>`); return; }
    if (!line.trim()) { flushPara(); return; }
    para.push(line);
  });
  flushPara(); flushList(); flushTable();
  return out.join("");
}

// ---------- v57 : PDF, v58 : aperçu dans le site ----------
function bac27PdfButton(kind, id, label, hint) {
  const data = `data-kind="${esc(kind)}" data-id="${esc(id)}"`;
  return `<div class="b27-pdf-row"><div class="b27-pdf-btns"><button type="button" class="btn-primary-sm b27-view" ${data} data-label="Voir le PDF" onclick="bac27PdfView(this)"><svg class="ico" aria-hidden="true"><use href="#i-eye"/></svg><span>Voir le PDF</span></button><button type="button" class="btn-outline-sm b27-pdf" ${data} data-label="${esc(label)}" onclick="bac27Pdf(this)"><svg class="ico" aria-hidden="true"><use href="#i-download"/></svg><span>${esc(label)}</span></button></div><small>${esc(hint)}</small></div>`;
}
let BAC27_PDF_LIB = null;
function bac27LoadPdfLib() {
  if (typeof MBPDF !== "undefined") return Promise.resolve();
  if (!BAC27_PDF_LIB) {
    BAC27_PDF_LIB = new Promise((resolve, reject) => {
      const sc = document.createElement("script");
      sc.src = "bac2027-pdf.js?v=99";
      sc.onload = () => resolve();
      sc.onerror = () => { BAC27_PDF_LIB = null; reject(new Error("bac2027-pdf.js")); };
      document.head.appendChild(sc);
    });
  }
  return BAC27_PDF_LIB;
}
// Le PDF reprend exactement ce que le serveur a renvoyé à cet élève : sans Pass, le serveur ne renvoie rien et aucun bouton PDF n'est affiché.
// Si la préparation a pris du temps (première fois : polices à charger), le téléphone peut refuser un téléchargement lancé « tout seul » :
// le bouton passe alors à « PDF prêt » et c'est le toucher suivant qui enregistre le fichier.
// Fabrique le PDF d'une matière ou d'un sujet à partir de ce que le serveur a déjà renvoyé à cet élève.
// v99 : « sujet:enonce » = le PDF de l'énoncé seul, « sujet:corrige » = le PDF du corrigé seul (« sujet » = les deux, utilisé nulle part).
async function bac27PdfJob(kind, id) {
  await bac27LoadPdfLib();
  const part = String(kind).split(":")[1] || "";
  kind = String(kind).split(":")[0];
  if (kind === "sujet") {
    const s = BAC27.sujets.find(x => String(x.id) === id);
    const r = s && BAC27.reports.find(x => x.id === s.rapport_id);
    if (!s || !r) throw new Error("sujet introuvable");
    return MBPDF.sujetPdf("", r, s, part);
  }
  const r = BAC27.reports.find(x => x.id === id);
  if (!r) throw new Error("matière introuvable");
  const chaps = BAC27.chapters.filter(c => c.rapport_id === r.id).sort((a, b) => a.rang - b.rang);
  const sujs = BAC27.sujets.filter(x => x.rapport_id === r.id).sort((a, b) => a.rang - b.rang);
  const access = bac27HasAccess();
  return MBPDF.matierePdf("", r, chaps, sujs, access ? 0 : Math.max(0, (r.nb_chapitres || 0) - chaps.length), access ? 0 : Math.max(0, (r.nb_probables || 0) - sujs.length));
}
// « Voir le PDF » : le même contenu s'affiche dans le site (plein écran, zoom, Télécharger, Fermer), sans lecteur PDF du navigateur.
async function bac27PdfView(btn) {
  if (btn.disabled) return;
  const label = btn.dataset.label, span = btn.querySelector("span");
  const say = t => { if (span) span.textContent = t; };
  btn.disabled = true; btn.classList.remove("err");
  say("Ouverture…");
  try {
    const job = await bac27PdfJob(btn.dataset.kind, btn.dataset.id);
    await MBPDF.view(job, { title: job.short || job.title, returnTo: btn });
    say(label); btn.disabled = false;
  } catch (e) {
    btn.classList.add("err");
    say("Aperçu impossible. Touche pour réessayer.");
    btn.disabled = false;
  }
}
async function bac27Pdf(btn) {
  const label = btn.dataset.label, span = btn.querySelector("span");
  const say = t => { if (span) span.textContent = t; };
  const reset = () => { btn._pdf = null; say(label); btn.disabled = false; btn.classList.remove("ready"); };
  if (btn.disabled) return;
  if (btn._pdf) { MBPDF.save(btn._pdf); say("PDF enregistré ✓"); btn.classList.remove("ready"); btn.disabled = true; setTimeout(reset, 2500); return; }
  const t0 = performance.now();
  btn.disabled = true; btn.classList.remove("err");
  say("Préparation du PDF…");
  try {
    const job = await bac27PdfJob(btn.dataset.kind, btn.dataset.id);
    if (performance.now() - t0 > 900) {
      btn._pdf = job; btn.disabled = false; btn.classList.add("ready");
      say("PDF prêt : touche pour l'enregistrer");
      return;
    }
    MBPDF.save(job);
    say("PDF téléchargé ✓");
    setTimeout(reset, 2500);
  } catch (e) {
    btn.classList.add("err");
    say("Le PDF n'a pas pu être créé. Touche pour réessayer.");
    btn.disabled = false;
  }
}

// v94 : un sujet d'entraînement s'ouvre dans le même écran de lecture que les sujets du Bac :
// minuteur réglé sur la durée du sujet, bouton « Ouvrir le PDF », favoris et « Marquer comme révisé ». (v99 : fiche Énoncé et fiche Corrigé séparées, un PDF pour chacune.)
// Il réutilise la fenêtre « viewer-modal » de app.js ; l'identifiant suivi dans les favoris et les révisés est « b27s-<id> ».
const BAC27_VID = "b27s-";
function bac27SujetMarks(s) {
  const vid = BAC27_VID + s.id;
  return [favorites.includes(vid) ? "★ Favori" : "", completed.includes(vid) ? "✅ Révisé" : ""].filter(Boolean).join(" · ");
}
// Remet à jour, sans refaire la liste, les mentions « Favori » et « Révisé » des cartes de sujets.
function bac27SyncMarks() {
  document.querySelectorAll("#bac27-root .b27-suj-marks").forEach(el => {
    const s = BAC27.sujets.find(x => BAC27_VID + x.id === el.dataset.vid);
    el.textContent = s ? bac27SujetMarks(s) : "";
  });
}
function bac27OpenPdfBtn(s, part) {
  const label = part === "corrige" ? "Ouvrir le PDF du corrigé 📄" : "Ouvrir le PDF de l'énoncé 📄";
  return `<button type="button" class="btn-link-big b27-open-pdf" data-b27-pdf="1" data-kind="sujet:${part === "corrige" ? "corrige" : "enonce"}" data-id="${esc(s.id)}" data-label="${esc(label)}" onclick="bac27PdfView(this)"><span>${esc(label)}</span></button>`;
}
function bac27ViewerStatement(r, s) {
  const meta = [s.duree, s.coef ? `coefficient ${s.coef}` : ""].filter(Boolean).join(" · ");
  return `<div class="link-box">
      <p>Ce PDF contient l'énoncé seul. Le corrigé a sa propre fiche.</p>
      ${bac27OpenPdfBtn(s, "enonce")}
      <p class="link-note">${esc(r.serie)} · ${esc(r.subject)} · Sujet ${esc(s.rang)}${meta ? " · " + esc(meta) : ""}</p>
    </div>
    <div class="b27-rich b27-vtext">${bac27Rich(s.enonce)}</div>
    <p class="corr-note">Sujet construit par MON BAC pour t'entraîner : ce n'est pas le sujet du Bac et rien ne garantit qu'il tombe.</p>`;
}
function bac27ViewerSolution(r, s) {
  if (!String(s.corrige || "").trim()) return `<div class="link-box"><p>Le corrigé de ce sujet n'est pas encore sur MON BAC.</p></div>`;
  return `<div class="link-box">
      <p>Ce PDF contient le corrigé seul. L'énoncé a sa propre fiche.</p>
      ${bac27OpenPdfBtn(s, "corrige")}
      <p class="link-note">${esc(r.serie)} · ${esc(r.subject)} · Sujet ${esc(s.rang)}</p>
    </div>
    <div class="b27-rich b27-vtext">${bac27Rich(s.corrige)}</div>
    <p class="corr-note">Corrigé rédigé par MON BAC pour t'aider à réviser. Ce n'est pas le barème officiel du CNECE.</p>`;
}
// v99 : chaque sujet a deux fiches séparées. part = "enonce" (par défaut) ou "corrige". Les marques « Favori » et « Révisé » restent celles du sujet.
function bac27HasCorrige(s) { return !!String(s.corrige || "").trim(); }
function bac27OpenSujet(id, part) {
  part = part === "corrige" ? "corrige" : "enonce";
  const s = BAC27.sujets.find(x => String(x.id) === String(id));
  const r = s && BAC27.reports.find(x => x.id === s.rapport_id);
  if (!s || !r) return;
  if (part === "corrige" && !bac27HasCorrige(s)) return;
  closeAnyViewer();
  // « it » ne sert qu'au minuteur (durée, coefficient, matière) et aux favoris / révisés (identifiant).
  currentViewerItem = { id: BAC27_VID + s.id, serie: r.serie, subject: r.subject, title: s.titre, duration: s.duree || "", coef: s.coef || 0, year: "", b27: true };
  viewerSession += 1;
  releaseViewerUrls();
  const corr = part === "corrige";
  document.getElementById("viewer-badge").textContent = `${r.serie} • ${r.subject} (Objectif BAC 2027)`;
  document.getElementById("viewer-title").textContent = `${s.titre} · ${corr ? "Corrigé" : "Énoncé"}`;
  const stPane = document.getElementById("viewer-statement-pane"), solPane = document.getElementById("viewer-solution-pane");
  const stBtn = document.getElementById("tab-btn-statement"), solBtn = document.getElementById("tab-btn-solution");
  stPane.classList.add("rich"); stPane.innerHTML = corr ? "" : bac27ViewerStatement(r, s);
  solPane.classList.add("rich"); solPane.innerHTML = corr ? bac27ViewerSolution(r, s) : "";
  // Une seule fiche à la fois : l'autre onglet est caché (rétabli à l'ouverture et à la fermeture de n'importe quelle fiche).
  stBtn.textContent = "📄 Énoncé"; solBtn.textContent = "🔓 Corrigé";
  stBtn.style.display = corr ? "none" : ""; solBtn.style.display = corr ? "" : "none";
  const timer = document.getElementById("viewer-timer-box");
  if (timer) timer.style.display = corr ? "none" : ""; // le minuteur sert à faire l'énoncé, pas à lire le corrigé
  updateViewerFooterButtons();
  resetTimer();
  switchViewerTab(corr ? "solution" : "statement");
  openModal("viewer-modal");
}
function bac27SujetHtml(s) {
  const probable = s.genre === "probable";
  const meta = [s.duree, s.coef ? `coefficient ${s.coef}` : ""].filter(Boolean).join(" · ");
  const vid = BAC27_VID + s.id;
  const t = esc(s.titre), rk = esc(s.rang);
  const corr = bac27HasCorrige(s)
    ? `<button type="button" class="b27-part corrige" data-id="${esc(s.id)}" data-part="corrige" onclick="bac27OpenSujet(this.dataset.id, this.dataset.part)" aria-label="Ouvrir le corrigé du sujet ${rk} : ${t}"><span class="b27-part-main"><strong>🔓 Corrigé</strong><small>Réponses rédigées</small></span><span class="b27-suj-go" aria-hidden="true">›</span></button>`
    : `<div class="b27-part corrige off" aria-label="Corrigé du sujet ${rk} : bientôt"><span class="b27-part-main"><strong>Corrigé</strong><small>Bientôt</small></span></div>`;
  return `<div class="b27-chap b27-suj ${probable ? "probable" : "type"}">
    <div class="b27-suj-head">
      <span class="b27-rank" aria-hidden="true">${rk}</span>
      <span class="b27-chap-main">
        <strong>${t}</strong>
        <span class="b27-freq">${esc(meta)}</span>
        <span class="b27-freq">${esc(s.themes)}</span>
        <span class="b27-suj-tags"><span class="b27-prio b27-genre">${probable ? "Sujet probable" : "Sujet type"}</span><span class="b27-suj-marks" data-vid="${esc(vid)}">${esc(bac27SujetMarks(s))}</span></span>
      </span>
    </div>
    <div class="b27-suj-parts">
      <button type="button" class="b27-part enonce" data-id="${esc(s.id)}" data-part="enonce" onclick="bac27OpenSujet(this.dataset.id, this.dataset.part)" aria-label="Ouvrir l'énoncé du sujet ${rk} : ${t}"><span class="b27-part-main"><strong>📄 Énoncé</strong><small>Sujet seul, avec minuteur</small></span><span class="b27-suj-go" aria-hidden="true">›</span></button>
      ${corr}
    </div>
  </div>`;
}
// Dans « Favoris » : les sujets d'entraînement mis en favori ou révisés (une fois la rubrique chargée).
function bac27FavHtml() {
  if (!BAC27.loaded) return "";
  // v98 : les sujets d'entraînement en favoris ou révisés ne sont plus tous chargés à la connexion : on demande ceux qui manquent.
  const wanted = favorites.concat(completed).map(String).filter(v => v.startsWith(BAC27_VID)).map(v => v.slice(BAC27_VID.length));
  if (wanted.length) {
    const missing = wanted.filter(id => !BAC27.sujets.some(s => String(s.id) === id));
    if (missing.length) bac27LoadSujetsByIds([...new Set(missing)]);
  }
  return BAC27.sujets.map(s => {
    const vid = BAC27_VID + s.id, isFav = favorites.includes(vid), isDone = completed.includes(vid);
    const r = BAC27.reports.find(x => x.id === s.rapport_id);
    if (!r || !(isFav || isDone)) return "";
    const meta = [s.duree, s.coef ? `coefficient ${s.coef}` : ""].filter(Boolean).join(" · ");
    return `<article class="exam-card">
      <div>
        <div class="card-top-tags">
          <span class="tag-serie">${esc(r.serie)} • ${esc(r.subject)}</span>
          <span class="tag-year">Objectif BAC 2027</span>
          <span class="card-marks">
            <button type="button" class="card-mark${isFav ? " on" : ""}" data-id="${esc(vid)}" onclick="toggleFavoriteById(this.dataset.id)" aria-pressed="${isFav}" aria-label="${isFav ? "Retirer des favoris" : "Ajouter aux favoris"}" title="${isFav ? "Retirer des favoris" : "Ajouter aux favoris"}">${isFav ? "★" : "☆"}</button>
            <button type="button" class="card-mark${isDone ? " on" : ""}" data-id="${esc(vid)}" onclick="toggleCompletedById(this.dataset.id)" aria-pressed="${isDone}" aria-label="${isDone ? "Retirer des révisés" : "Marquer comme révisé"}" title="${isDone ? "Retirer des révisés" : "Marquer comme révisé"}">✓</button>
          </span>
        </div>
        <h3>${esc(s.titre)}</h3>
      </div>
      <div>
        <div class="card-meta-row"><span>${esc(meta || "Sujet d'entraînement")}</span><span>${isDone ? "✅ Révisé" : ""}</span></div>
        <div class="card-actions"><button type="button" class="btn-primary-sm" data-id="${esc(s.id)}" data-part="enonce" onclick="bac27OpenSujet(this.dataset.id, this.dataset.part)">📄 Énoncé</button>${bac27HasCorrige(s) ? `<button type="button" class="btn-outline-sm" data-id="${esc(s.id)}" data-part="corrige" onclick="bac27OpenSujet(this.dataset.id, this.dataset.part)">🔓 Corrigé</button>` : ""}</div>
      </div>
    </article>`;
  }).join("");
}

// v98 : la matière s'affiche tout de suite (titre et résumé) ; ses chapitres et sujets arrivent juste après.
function bac27ReportWaitHtml(r, failed) {
  return `<section class="b27-report" aria-label="${esc(bac27ReportName(r))}">
    <div class="b27-report-head">
      <h3>${esc(bac27ReportName(r))}</h3>
      <p>${esc(r.summary)}</p>
    </div>
    <div class="link-box">${failed
      ? `<p>La matière n'a pas pu être chargée. Vérifie ta connexion, puis réessaie.</p><button type="button" class="btn-outline-sm" data-id="${esc(r.id)}" onclick="bac27RetryReport(this.dataset.id)">Réessayer</button>`
      : `<p>Chargement de la matière…</p>`}</div>
  </section>`;
}
function bac27ReportHtml(r) {
  const chaps = BAC27.chapters.filter(c => c.rapport_id === r.id).sort((a, b) => a.rang - b.rang);
  const hidden = Math.max(0, (r.nb_chapitres || 0) - chaps.length);
  const access = bac27HasAccess();
  const body = chaps.map(c => bac27ChapterHtml(r, c, false)).join("")
    + (hidden > 0 && !access ? bac27LockHtml(hidden) : "");
  const sujs = BAC27.sujets.filter(x => x.rapport_id === r.id).sort((a, b) => a.rang - b.rang);
  const hiddenSuj = Math.max(0, (r.nb_probables || 0) - sujs.length);
  const sujBody = sujs.length || hiddenSuj
    ? `<h4 class="b27-sec">Sujets d'entraînement</h4>${sujs.length ? `<p class="b27-hint">Chaque sujet a sa fiche Énoncé (avec minuteur) et sa fiche Corrigé : touche celle que tu veux ouvrir.</p>` : ""}<div class="b27-list">${sujs.map(x => bac27SujetHtml(x)).join("")}${hiddenSuj > 0 && !access ? bac27LockHtml(hiddenSuj, "sujet") : ""}</div>`
    : "";
  const counted = (r.nb_sujets || 0) > 0;
  const mine = currentUser && r.serie === currentUser.serie;
  return `<section class="b27-report" aria-label="${esc(bac27ReportName(r))}">
    <div class="b27-report-head">
      <h3>${esc(bac27ReportName(r))}${mine ? ` <span class="b27-mine">ta série</span>` : ""}</h3>
      <p>${esc(r.summary)}</p>
      ${counted ? `<ul class="b27-facts">
        <li><strong>${esc(r.nb_sujets)}</strong>sujets lus</li>
        <li><strong>${esc(r.nb_recents)}</strong>sujets récents</li>
        <li><strong>${esc(r.nb_chapitres)}</strong>chapitres classés</li>
      </ul>
      <p class="b27-periods">Sujets lus : ${esc(r.periode)}. Sujets récents : ${esc(r.periode_recente)}.</p>` : `<ul class="b27-facts one">
        <li><strong>${esc(r.nb_probables || 0)}</strong>sujets d'entraînement avec corrigé</li>
      </ul>`}
      ${chaps.length || sujs.length ? bac27PdfButton("matiere", r.id, "Télécharger la matière en PDF", sujs.length && chaps.length ? "chapitres et sujets d'entraînement" : (sujs.length ? "sujets d'entraînement et corrigés" : "tous les chapitres")) : ""}
    </div>
    ${counted || chaps.length ? `<div class="b27-list">${body || `<p class="link-note">Les chapitres arrivent bientôt.</p>`}</div>` : ""}
    ${sujBody}
    <p class="b27-note">${esc(r.note)}</p>
  </section>`;
}

// ---------- v56 : liste des matières, puis une matière ----------
// Ce que l'élève voit déjà dans une matière (le serveur ne renvoie que ce que son accès permet).
function bac27Visible(r) {
  return BAC27.chapters.filter(c => c.rapport_id === r.id).length + BAC27.sujets.filter(x => x.rapport_id === r.id).length;
}
function bac27Plural(n, one, many) { return `${n} ${n > 1 ? many : one}`; }
function bac27CardMeta(r) {
  const parts = [];
  if ((r.nb_sujets || 0) > 0) {
    parts.push(bac27Plural(r.nb_chapitres || 0, "chapitre classé", "chapitres classés"));
    parts.push(bac27Plural(r.nb_sujets, "sujet lu", "sujets lus"));
  }
  if ((r.nb_probables || 0) > 0) parts.push(bac27Plural(r.nb_probables, "sujet d'entraînement avec corrigé", "sujets d'entraînement avec corrigé"));
  return parts.join(" · ") || "Bientôt";
}
function bac27CardTag(r) {
  if (bac27HasAccess()) return `<span class="b27-tag on">✅ Ouvert</span>`;
  return `<span class="b27-tag">🔒 Pass Annuel</span>`;
}
function bac27SubjectCard(r) {
  return `<button type="button" class="home-subj b27-subj" data-id="${esc(r.id)}" onclick="bac27Pick(this.dataset.id)" aria-label="${esc(r.subject)}, série ${esc(r.serie)}. Ouvrir la matière">
    <span class="hs-ico" aria-hidden="true">${(typeof HOME_ICONS !== "undefined" && HOME_ICONS[r.subject]) || "📚"}</span>
    <span class="hs-name">${esc(r.subject)}</span>
    <span class="hs-meta">${esc(bac27CardMeta(r))}</span>
    ${bac27CardTag(r)}
  </button>`;
}
function bac27ScrollTop() {
  const el = document.getElementById("bac27-root");
  if (el) window.scrollTo(0, Math.max(0, el.getBoundingClientRect().top + window.scrollY - 76));
}
function bac27Pick(id) {
  const r = BAC27.reports.find(x => x.id === id);
  if (r) BAC27.open[r.serie] = true; // au retour, la série d'où l'on vient reste ouverte
  BAC27.sel = id; renderBac27(); bac27ScrollTop();
}
function bac27Back() {
  const cur = BAC27.reports.find(r => r.id === BAC27.sel);
  BAC27.sel = null; renderBac27();
  // retour sur la série d'où l'on vient, pas tout en haut de la liste
  const sec = cur && [...document.querySelectorAll("#bac27-root .b27-serie")].find(s => s.dataset.b27serie === cur.serie);
  if (sec) window.scrollTo(0, Math.max(0, sec.getBoundingClientRect().top + window.scrollY - 76));
  else bac27ScrollTop();
}
// v76 : ouvre ou ferme le volet d'une série, sans refaire toute la liste (la page ne saute pas).
function bac27ToggleSerie(btn) {
  const sec = btn.closest(".b27-serie"), panel = sec && sec.querySelector(".b27-panel");
  if (!sec || !panel) return;
  const open = !sec.classList.contains("open");
  sec.classList.toggle("open", open);
  panel.hidden = !open;
  btn.setAttribute("aria-expanded", open ? "true" : "false");
  BAC27.open[sec.dataset.b27serie] = open;
}
// Les séries dans l'ordre d'apparition (la série de l'élève d'abord), chacune avec ses matières.
function bac27Groups(reports) {
  const m = new Map();
  reports.forEach(r => { if (!m.has(r.serie)) m.set(r.serie, []); m.get(r.serie).push(r); });
  return [...m.entries()];
}
// v76 : un menu de séries. Chaque série est un bouton qui ouvre ou ferme le volet de ses matières.
// Une seule série disponible : son volet est ouvert d'office (rien à choisir).
function bac27ListHtml(reports) {
  const groups = bac27Groups(reports), single = groups.length === 1;
  const hint = single ? "" : `<p class="b27-hint">Touche une série pour voir ses matières.</p>`;
  return hint + `<div class="b27-menu">` + groups.map(([serie, list], i) => {
    const mine = currentUser && serie === currentUser.serie;
    const nm = typeof mpSerieName === "function" ? mpSerieName(serie) : "";
    const open = single || !!BAC27.open[serie];
    const pid = `b27-panel-${i}`;
    return `<section class="b27-serie${open ? " open" : ""}" data-b27serie="${esc(serie)}">
      <button type="button" class="b27-serie-btn" aria-expanded="${open}" aria-controls="${pid}" onclick="bac27ToggleSerie(this)">
        <span class="b27-serie-txt">
          <span class="b27-serie-name">Série ${esc(serie)}${mine ? ` <span class="b27-mine">ta série</span>` : ""}</span>
          <span class="b27-serie-sub">${nm ? esc(nm) + " · " : ""}${bac27Plural(list.length, "matière", "matières")}</span>
        </span>
        <span class="b27-chev" aria-hidden="true"></span>
      </button>
      <div class="b27-panel" id="${pid}" role="region" aria-label="Matières de la série ${esc(serie)}"${open ? "" : " hidden"}>
        <div class="home-subjects b27-subjects">${list.map(bac27SubjectCard).join("")}</div>
      </div>
    </section>`;
  }).join("") + `</div>`;
}

function renderBac27() {
  const root = document.getElementById("bac27-root");
  if (!root) return;
  if (typeof SB === "undefined" || !SB.on) {
    root.innerHTML = `<div class="link-box"><p>Cette rubrique s'ouvre avec ton compte MON BAC, une fois connecté au serveur.</p></div>`;
    return;
  }
  if (BAC27.failed) {
    root.innerHTML = `<div class="link-box"><p>La rubrique n'a pas pu être chargée. Vérifie ta connexion, puis réessaie.</p><button type="button" class="btn-outline-sm" onclick="bac27Reload()">Réessayer</button></div>`;
    return;
  }
  if (!BAC27.loaded) {
    root.innerHTML = `<div class="link-box"><p>Chargement de la rubrique…</p></div>`;
    sbStartBac27();
    return;
  }
  const reports = bac27ReportsSorted();
  if (!reports.length) {
    root.innerHTML = `<div class="link-box"><p>Les premiers rapports arrivent bientôt.</p></div>`;
    return;
  }
  const status = bac27HasAccess()
    ? `<div class="mp-card mp-pass on"><strong>✅ ${currentUser.isAdmin ? "Mode admin : tout est ouvert" : "Pass Annuel actif : tout est ouvert"}</strong>${bac27PassEnd()}</div>`
    : (currentUser && currentUser.pendingPayment
      ? `<div class="mp-card mp-pass"><strong>⏳ Demande de Pass en cours</strong><p>Ton paiement est en cours de vérification. Tu seras prévenu dans ta messagerie dès que c'est ouvert.</p></div>`
      : "");
  const mineMissing = currentUser && !currentUser.isAdmin && !reports.some(r => r.serie === currentUser.serie)
    ? `<div class="mp-card"><strong>Ta série arrive bientôt</strong><p>Le rapport de ta série (${esc(currentUser.serie)}) n'est pas encore prêt. Tu peux déjà ouvrir les matières prêtes ci-dessous.</p></div>`
    : "";
  // Une seule matière disponible : on y entre directement. Sinon : liste des matières, ou la matière choisie.
  let cur = BAC27.sel ? reports.find(r => r.id === BAC27.sel) : null;
  if (!cur) BAC27.sel = null;
  if (!cur && reports.length === 1) cur = reports[0];
  if (cur) {
    const back = reports.length > 1
      ? `<button type="button" class="home-back" onclick="bac27Back()">← Série ${esc(cur.serie)} : toutes les matières</button>`
      : "";
    // v98 : les chapitres et sujets de cette matière arrivent au moment où on l'ouvre.
    const needDetail = bac27HasAccess() && !BAC27.got[cur.id];
    const failedDetail = needDetail && !!BAC27.failedDetail[cur.id];
    root.innerHTML = (reports.length === 1 ? status : "") + back + (needDetail ? bac27ReportWaitHtml(cur, failedDetail) : bac27ReportHtml(cur));
    if (needDetail && !failedDetail) bac27LoadReport(cur.id);
    return;
  }
  root.innerHTML = status + mineMissing + bac27ListHtml(reports);
}
function bac27PassEnd() {
  const end = currentUser && currentUser.passUntil ? new Date(currentUser.passUntil) : null;
  if (!end || isNaN(end) || currentUser.isAdmin) return "";
  const d = Math.max(0, Math.ceil((end - new Date()) / 864e5));
  return `<p>Il te reste ${d} jour${d > 1 ? "s" : ""} (jusqu'au ${esc(end.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" }))}).</p>`;
}

// ---------- Fenêtre de paiement : on ne vend le Pass que si un rapport existe pour la série de l'élève ----------
// v75 : avant le paiement, une page explique ce qu'est Objectif BAC 2027 (sans aucun chapitre ni sujet payant).
// Elle s'affiche pour un élève connecté sans Pass ; « Continuer vers le paiement » ouvre ensuite le paiement.
function bac27PayIntro() {
  const intro = document.getElementById("pay-intro"), main = document.getElementById("pay-main");
  if (!intro || !main) return;
  const show = bac27NeedsPass();
  intro.classList.toggle("hidden", !show);
  main.classList.toggle("hidden", show);
  if (show) bac27PayIntroFill();
}
function bac27PayIntroGo() {
  const intro = document.getElementById("pay-intro"), main = document.getElementById("pay-main");
  if (intro) intro.classList.add("hidden");
  if (main) main.classList.remove("hidden");
  bac27PreparePayment();
  const card = document.querySelector("#payment-modal .modal-card");
  if (card) card.scrollTop = 0;
}
function bac27PayIntroFill() {
  const stats = document.getElementById("pay-intro-stats"), avail = document.getElementById("pay-intro-avail"), go = document.getElementById("pay-intro-go");
  if (!stats || !avail) return;
  if (BAC27.failed) { stats.innerHTML = ""; avail.innerHTML = ""; return; }
  if (!BAC27.loaded) { stats.innerHTML = ""; avail.innerHTML = `<p>Chargement…</p>`; sbStartBac27(); return; }
  const reps = BAC27.reports.filter(r => r.published !== false);
  if (!reps.length) { stats.innerHTML = ""; avail.innerHTML = ""; return; }
  const series = new Set(reps.map(r => r.serie)).size;
  const chap = reps.reduce((n, r) => n + (r.nb_chapitres || 0), 0);
  const prob = reps.reduce((n, r) => n + (r.nb_probables || 0), 0);
  stats.innerHTML = `<ul class="b27-facts pay-intro-facts">
    <li><strong>${esc(series)}</strong>${series > 1 ? "séries" : "série"}</li>
    <li><strong>${esc(reps.length)}</strong>${reps.length > 1 ? "matières" : "matière"}</li>
    <li><strong>${esc(chap)}</strong>${chap > 1 ? "chapitres classés" : "chapitre classé"}</li>
  </ul>${prob ? `<p class="pay-intro-extra">et ${esc(prob)} ${prob > 1 ? "sujets d'entraînement avec corrigé" : "sujet d'entraînement avec corrigé"}.</p>` : ""}`;
  const mine = reps.filter(r => r.serie === (currentUser && currentUser.serie));
  if (mine.length) {
    avail.innerHTML = `<p class="pay-avail-ok">Prêt pour ta série (${esc(currentUser.serie)}) : ${mine.map(r => `<strong>${esc(r.subject)}</strong>`).join(", ")}.</p>`;
    if (go) go.textContent = "Continuer vers le paiement";
  } else {
    avail.innerHTML = `<p class="pay-avail-no"><strong>Pas encore prêt pour ta série (${esc(currentUser ? currentUser.serie : "")}).</strong> D'autres séries et matières sont ajoutées petit à petit. Ne paie pas avant que ta série soit disponible.</p>`;
    if (go) go.textContent = "Voir le paiement";
  }
}

function bac27PreparePayment() {
  const form = document.getElementById("pay-forms") || document.getElementById("form-payment");
  const box = document.getElementById("pay-availability");
  const offer = document.querySelector("#payment-form-view .pass-offer-box");
  if (!form || !box) return;
  const show = (html, canPay) => { box.innerHTML = html; form.classList.toggle("hidden", !canPay); };
  if (typeof SB === "undefined" || !SB.on) { show("", true); return; }
  if (!currentUser || currentUser.isAdmin) { show("", true); return; }
  if (BAC27.failed) { show(`<p>La liste des rapports n'a pas pu être chargée. Vérifie ta connexion, puis ferme et rouvre cette fenêtre.</p>`, false); return; }
  if (!BAC27.loaded) { show(`<p>Chargement…</p>`, false); sbStartBac27(); return; }
  const names = BAC27.reports.map(bac27ReportName);
  const list = names.length ? names.map(n => `<strong>${esc(n)}</strong>`).join(", ") : "aucun pour le moment";
  if (bac27HasReportForMe()) {
    show(`<p class="pay-avail-ok">Prêt maintenant : ${list}. D'autres séries et matières sont ajoutées petit à petit.</p>`, true);
  } else {
    show(`<p class="pay-avail-no"><strong>Objectif BAC 2027 n'est pas encore prêt pour ta série (${esc(currentUser.serie)}).</strong> Prêt maintenant : ${list}. Ne paie pas avant que ta série soit disponible : tu verras alors un rapport pour ${esc(currentUser.serie)} dans cette rubrique.</p>`, false);
  }
  if (offer) offer.classList.remove("hidden");
}
