// ==================== OBJECTIF BAC 2027 (v51) ====================
// Un rapport par série et par matière : les chapitres qui reviennent le plus dans les sujets du Bac déjà passés.
// C'est un comptage des sujets passés, pas une prédiction. Le serveur décide de ce que chacun voit :
// tout inscrit voit le chapitre échantillon ; les autres chapitres demandent un Pass payé ou accordé par l'admin.
const BAC27 = { reports: [], chapters: [], loaded: false, failed: false, loading: null };

const BAC27_PRIO = {
  prioritaire: { label: "À réviser en priorité", cls: "p1" },
  important: { label: "À bien connaître", cls: "p2" },
  possible: { label: "Peut tomber", cls: "p3" },
  ancien: { label: "Pas vu dans les sujets récents", cls: "p4" }
};

function bac27Reset() {
  BAC27.reports = []; BAC27.chapters = []; BAC27.loaded = false; BAC27.failed = false; BAC27.loading = null;
}
function bac27HasAccess() {
  return !!(currentUser && (currentUser.hasPass || currentUser.isAdmin));
}

// Chargement (mode serveur). Un seul chargement à la fois ; en cas d'échec, un bouton « Réessayer ».
function sbStartBac27() {
  if (typeof SB === "undefined" || !SB.on || !SB.session) return Promise.resolve();
  if (BAC27.loading) return BAC27.loading;
  BAC27.failed = false;
  const sess = SB.session;
  const p = Promise.all([
    sbGetAll("bac2027", "select=*&order=sort,id"),
    sbGetAll("bac2027_chapitres", "select=*&order=rapport_id,rang")
  ]).then(([reports, chapters]) => {
    if (SB.session !== sess) return; // déconnexion pendant le chargement
    BAC27.reports = reports;
    BAC27.chapters = chapters;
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
  renderBac27();
  sbStartBac27();
}
// Remet à jour ce qui est ouvert (la rubrique et la fenêtre de paiement) quand les données arrivent ou changent.
function bac27Refresh() {
  const view = document.getElementById("view-bac2027");
  if (view && !view.classList.contains("hidden")) renderBac27();
  const modal = document.getElementById("payment-modal");
  if (modal && !modal.classList.contains("hidden")) bac27PreparePayment();
}

// Les rapports prêts, par ordre, pour la série de l'élève d'abord.
function bac27ReportsSorted() {
  const mine = currentUser ? currentUser.serie : "";
  return BAC27.reports.slice().sort((a, b) => (b.serie === mine) - (a.serie === mine) || (a.sort - b.sort) || String(a.id).localeCompare(String(b.id)));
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

function bac27LockHtml(hidden) {
  return `<div class="b27-lock">
    <strong>🔒 ${hidden} autre${hidden > 1 ? "s" : ""} chapitre${hidden > 1 ? "s" : ""}</strong>
    <p>Le classement complet, ce que demande chaque sujet et ce qu'il faut retenir, chapitre par chapitre.</p>
    <button type="button" class="btn-gold-sm" onclick="openModal('payment-modal')"><svg class="ico" aria-hidden="true"><use href="#i-crown"/></svg>Ouvrir avec le Pass Annuel · 1 000 FCFA</button>
  </div>`;
}

function bac27ReportHtml(r) {
  const chaps = BAC27.chapters.filter(c => c.rapport_id === r.id).sort((a, b) => a.rang - b.rang);
  const hidden = Math.max(0, (r.nb_chapitres || 0) - chaps.length);
  const access = bac27HasAccess();
  const first = chaps.length ? chaps[0].rang : null;
  const body = chaps.map(c => bac27ChapterHtml(r, c, !access && c.rang === first)).join("")
    + (hidden > 0 && !access ? bac27LockHtml(hidden) : "");
  const mine = currentUser && r.serie === currentUser.serie;
  return `<section class="b27-report" aria-label="${esc(bac27ReportName(r))}">
    <div class="b27-report-head">
      <h3>${esc(bac27ReportName(r))}${mine ? ` <span class="b27-mine">ta série</span>` : ""}</h3>
      <p>${esc(r.summary)}</p>
      <ul class="b27-facts">
        <li><strong>${esc(r.nb_sujets)}</strong>sujets lus</li>
        <li><strong>${esc(r.nb_recents)}</strong>sujets récents</li>
        <li><strong>${esc(r.nb_chapitres)}</strong>chapitres classés</li>
      </ul>
      <p class="b27-periods">Sujets lus : ${esc(r.periode)}. Sujets récents : ${esc(r.periode_recente)}.</p>
    </div>
    <div class="b27-list">${body || `<p class="link-note">Les chapitres arrivent bientôt.</p>`}</div>
    <p class="b27-note">${esc(r.note)}</p>
  </section>`;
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
    ? `<div class="mp-card"><strong>Ta série arrive bientôt</strong><p>Le rapport de ta série (${esc(currentUser.serie)}) n'est pas encore prêt. Tu peux déjà voir ci-dessous comment sont faits les rapports prêts.</p></div>`
    : "";
  root.innerHTML = status + mineMissing + reports.map(bac27ReportHtml).join("");
}
function bac27PassEnd() {
  const end = currentUser && currentUser.passUntil ? new Date(currentUser.passUntil) : null;
  if (!end || isNaN(end) || currentUser.isAdmin) return "";
  const d = Math.max(0, Math.ceil((end - new Date()) / 864e5));
  return `<p>Il te reste ${d} jour${d > 1 ? "s" : ""} (jusqu'au ${esc(end.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" }))}).</p>`;
}

// ---------- Fenêtre de paiement : on ne vend le Pass que si un rapport existe pour la série de l'élève ----------
function bac27PreparePayment() {
  const form = document.getElementById("form-payment");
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
