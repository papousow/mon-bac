// ==================== ESPACE ADMIN : VISITES DU SITE ====================
// Lit les chiffres du compteur (compteur.js) via la fonction serveur page_view_stats, réservée à l'admin.

const VISITES_NOMS = {
  "/": "Accueil (application MON BAC)",
  "/sujets-bac-mali-corriges": "Article : Sujets du Bac Mali corrigés",
  "/conditions": "Conditions d'utilisation",
  "/confidentialite": "Confidentialité"
};
const VISITES_APPAREILS = { mobile: "📱 Téléphone", tablette: "📲 Tablette", ordinateur: "💻 Ordinateur" };

// Les visites de l'appareil de l'administration ne sont plus comptées, pour ne pas fausser les chiffres.
function visitesMarquerAdmin() {
  try { localStorage.setItem("monbac_pas_compter", "1"); } catch (e) { /* stockage bloqué */ }
}

function visitesNomSource(s) {
  if (s === "direct") return "Accès direct (lien tapé, favori, appli)";
  if (s === "interne") return "Depuis MON BAC";
  if (s === "via-partage") return "Bouton « Partager MON BAC » (élèves)";
  if (s === "via-chaine") return "Chaîne WhatsApp MON BAC";
  if (s === "via-statut") return "Statut WhatsApp";
  if (s === "via-facebook") return "Facebook (publication ou publicité)";
  // v61 : les trois pubs Facebook de la campagne du 21 décembre 2026
  if (s === "via-fb-sujets") return "Facebook, pub A « Sujets et corrigés gratuits »";
  if (s === "via-fb-methode") return "Facebook, pub B « Comme le jour J »";
  if (s === "via-fb-tseco") return "Facebook, pub C « TSECO, Objectif BAC 2027 »";
  if (s === "via-fb-test") return "Facebook, test du propriétaire";
  if (s === "via-app") return "Application installée (icône MB sur l'écran d'accueil)";
  if (s === "via-copie") return "Lien copié depuis un navigateur intégré (Facebook, Instagram…)";
  if (/^via-fb-/.test(s)) return "Facebook : " + s.slice(7);
  if (/^via-/.test(s)) return "Lien suivi : " + s.slice(4);
  if (/(^|\.)google\./.test(s)) return "Google";
  if (/(^|\.)(facebook\.com|fb\.com|m\.facebook\.com|l\.facebook\.com|lm\.facebook\.com)$/.test(s)) return "Facebook";
  if (/(^|\.)(tiktok\.com)$/.test(s)) return "TikTok";
  if (/(^|\.)(whatsapp\.com|wa\.me)$/.test(s)) return "WhatsApp";
  if (/(^|\.)(bing\.com)$/.test(s)) return "Bing";
  if (/(^|\.)(chatgpt\.com|openai\.com)$/.test(s)) return "ChatGPT";
  if (/(^|\.)(perplexity\.ai)$/.test(s)) return "Perplexity";
  if (/(^|\.)(claude\.ai)$/.test(s)) return "Claude";
  return s;
}

function visitesBarres(rows, label, value, unit) {
  const max = Math.max(1, ...rows.map(value));
  if (!rows.length) return `<p class="form-hint">Pas encore de visite sur cette période.</p>`;
  return rows.map(r => {
    const n = value(r);
    const pct = Math.round((n / max) * 100);
    return `
      <div class="bar-row">
        <div class="bar-label-line"><span>${esc(label(r))}</span><span>${n} ${unit}</span></div>
        <div class="bar-track"><div class="bar-fill" style="width:${pct}%"></div></div>
      </div>`;
  }).join("");
}

let visitesEnCours = false;
async function visitesCharger() {
  visitesMarquerAdmin();
  const box = document.getElementById("visites-contenu");
  const msg = document.getElementById("visites-msg");
  if (!box || visitesEnCours) return;
  if (!SB.on || !SB.session) { msg.textContent = "Les visites se lisent seulement en mode serveur."; return; }
  visitesEnCours = true;
  msg.textContent = "Chargement des visites…";
  try {
    const sel = document.getElementById("visites-periode");
    const days = sel ? parseInt(sel.value, 10) || 30 : 30;
    const s = await sbApi("/rest/v1/rpc/page_view_stats", { method: "POST", body: { p_days: days } });
    // v78 : d'où viennent les inscrits (provenance notée avec le compte ; les comptes plus anciens n'en ont pas)
    let ins = null;
    try {
      const since = Date.now() - days * 24 * 3600 * 1000;
      const profs = await sbGetAll("profiles", "select=signup_source,created_at&order=created_at.desc");
      const recents = profs.filter(p => Date.parse(p.created_at) >= since);
      const by = new Map();
      recents.forEach(p => { const k = p.signup_source || ""; by.set(k, (by.get(k) || 0) + 1); });
      ins = { total: recents.length, rows: [...by].map(([source, n]) => ({ source, n })).sort((a, b) => b.n - a.n) };
    } catch (e) { ins = null; /* la colonne n'existe pas encore : on n'affiche pas ce bloc */ }
    const kpi = (lbl, o) => `
      <div class="kpi-card">
        <span class="kpi-label">${lbl}</span>
        <span class="kpi-value">${o.visits}</span>
        <span class="kpi-trend">visite(s) • ${o.views} page(s) vue(s)</span>
      </div>`;
    const jours = s.per_day.map(d => ({ ...d, nom: new Date(d.day + "T12:00:00Z").toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }) })).reverse();
    box.innerHTML = `
      <div class="kpi-grid">
        ${kpi("Aujourd'hui", s.today)}
        ${kpi("7 derniers jours", s.week)}
        ${kpi(`${s.days} derniers jours`, s.period)}
      </div>
      <div class="analytics-grid">
        <div class="chart-box">
          <h3>Pages les plus vues (${s.days} jours)</h3>
          ${visitesBarres(s.pages, r => VISITES_NOMS[r.page] || r.page, r => r.views, "vue(s)")}
        </div>
        <div class="chart-box">
          <h3>D'où viennent les visiteurs</h3>
          ${visitesBarres(s.sources, r => visitesNomSource(r.source), r => r.visits, "visite(s)")}
        </div>
        ${ins ? `<div class="chart-box">
          <h3>D'où viennent les inscrits (${s.days} jours)</h3>
          ${visitesBarres(ins.rows, r => r.source ? visitesNomSource(r.source) : "Provenance non notée", r => r.n, "inscrit(s)")}
          <p class="form-hint">${ins.total} inscrit(s) sur la période. « Provenance non notée » : comptes créés avant le suivi, ou ouverts sans lien suivi mémorisé sur l'appareil.</p>
        </div>` : ""}
        <div class="chart-box">
          <h3>Appareils utilisés</h3>
          ${visitesBarres(s.devices, r => VISITES_APPAREILS[r.device] || r.device, r => r.visits, "visite(s)")}
        </div>
        <div class="chart-box">
          <h3>Les 14 derniers jours</h3>
          ${visitesBarres(jours, r => r.nom, r => r.views, "page(s) vue(s)")}
        </div>
      </div>`;
    msg.textContent = "Mis à jour à " + new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }) + ". Une visite = une personne qui arrive sur le site ; elle peut voir plusieurs pages.";
  } catch (e) {
    msg.textContent = "Impossible de charger les visites : " + (e && e.message ? e.message : "erreur inconnue") + ".";
  } finally {
    visitesEnCours = false;
  }
}
