// ==================== MON BAC ⇄ SUPABASE ====================
// Comptes, pass, catalogue, corrigés et fichiers privés. Aucune bibliothèque externe : seulement fetch.
// Tout ce fichier ne sert que si config.js dit « enabled: true » ; sinon MON BAC reste en mode hors ligne.
const SB_CAPTCHA = { key: "", widget: null, token: "", waiters: [], loading: null, failed: false };
const SB = { configured: false, on: false, url: "", key: "", session: null, me: null, recovery: null, lastCheck: 0, messages: [] };
(function () {
  const c = typeof SUPABASE_CONFIG !== "undefined" ? SUPABASE_CONFIG : {};
  SB.url = String(c.url || "").replace(/\/+$/, "");
  SB.key = String(c.key || "");
  SB.configured = !!(SB.url && SB.key);
  SB.on = SB.configured && c.enabled === true;
  SB_CAPTCHA.key = String(c.captchaSiteKey || "").trim();
  SB.google = SB.on && c.googleLogin === true;
  SB.payOnline = SB.on && c.onlinePay === true; // v63 : paiement en ligne par Chariow (true seulement une fois testé)
})();

const SB_SESSION_KEY = "monbac_sb_session";

// ---------- Session (gardée dans ce navigateur) ----------
function sbLoadSession() {
  try {
    const s = JSON.parse(localStorage.getItem(SB_SESSION_KEY) || "null");
    return s && s.access_token && s.refresh_token && s.user ? s : null;
  } catch (e) { return null; }
}
function sbSaveSession(tokenResponse) {
  const t = tokenResponse;
  const now = Math.floor(Date.now() / 1000);
  SB.session = {
    access_token: t.access_token,
    refresh_token: t.refresh_token,
    expires_at: t.expires_at || (now + (t.expires_in || 3600)),
    user: t.user ? { id: t.user.id, email: t.user.email, user_metadata: t.user.user_metadata || {} } : (SB.session && SB.session.user)
  };
  try { localStorage.setItem(SB_SESSION_KEY, JSON.stringify(SB.session)); } catch (e) { /* stockage plein ou bloqué */ }
}
function sbClearSession() {
  SB.session = null;
  SB.me = null;
  try { localStorage.removeItem(SB_SESSION_KEY); } catch (e) { /* rien */ }
}

// ---------- Appels réseau ----------
const SB_TIMEOUT_MS = 20000;          // appels normaux : 20 s
const SB_TIMEOUT_UPLOAD_MS = 120000;  // envoi de fichiers (admin) : 2 min
// Longueur minimale du mot de passe : la même valeur doit être réglée dans Supabase (Authentication > Sign In / Providers > Email).
const SB_PW_MIN = 8;

// ---------- Anti-robot (Cloudflare Turnstile) ----------
// Quand le réglage CAPTCHA de Supabase est allumé, l'inscription, la connexion, « mot de passe oublié » et
// « renvoyer l'e-mail » exigent un jeton. Un jeton ne sert qu'une fois : on en redemande un après chaque envoi.
function sbCaptchaScript() {
  if (window.turnstile) return Promise.resolve();
  if (SB_CAPTCHA.loading) return SB_CAPTCHA.loading;
  SB_CAPTCHA.loading = new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    s.async = true;
    const timer = setTimeout(() => reject(new Error("timeout")), 20000);
    s.onload = () => { clearTimeout(timer); window.turnstile ? resolve() : reject(new Error("absent")); };
    s.onerror = () => { clearTimeout(timer); reject(new Error("load")); };
    document.head.appendChild(s);
  }).catch(e => { SB_CAPTCHA.loading = null; throw e; });
  return SB_CAPTCHA.loading;
}
function sbCaptchaFail() {
  SB_CAPTCHA.failed = true;
  const e = new Error("La vérification anti-robot n'a pas pu se charger. Vérifie ta connexion internet, puis réessaie.");
  e.network = true;
  SB_CAPTCHA.waiters.splice(0).forEach(w => { clearTimeout(w.timer); w.rej(e); });
}
function sbCaptchaEnsure(formName) {
  if (!SB.on || !SB_CAPTCHA.key) return;
  const box = document.getElementById("captcha-box");
  if (box) box.classList.toggle("hidden", formName === "newpass");
  if (SB_CAPTCHA.widget !== null || (SB_CAPTCHA.loading && !SB_CAPTCHA.failed)) return;
  SB_CAPTCHA.failed = false;
  sbCaptchaScript().then(() => {
    const host = document.getElementById("captcha-widget");
    if (!host || SB_CAPTCHA.widget !== null) return;
    SB_CAPTCHA.widget = window.turnstile.render(host, {
      sitekey: SB_CAPTCHA.key,
      language: "fr",
      theme: "auto",
      size: window.innerWidth < 360 ? "compact" : "normal",
      callback: t => { SB_CAPTCHA.token = t; SB_CAPTCHA.waiters.splice(0).forEach(w => { clearTimeout(w.timer); w.res(t); }); },
      "expired-callback": () => { SB_CAPTCHA.token = ""; },
      "error-callback": () => { SB_CAPTCHA.token = ""; return true; }
    });
  }).catch(() => sbCaptchaFail());
}
async function sbCaptchaToken() {
  if (!SB_CAPTCHA.key) return "";
  if (SB_CAPTCHA.failed) { SB_CAPTCHA.loading = null; }
  sbCaptchaEnsure();
  if (SB_CAPTCHA.token) return SB_CAPTCHA.token;
  showAuthAlert("Vérification anti-robot en cours…", true);
  return new Promise((res, rej) => {
    const timer = setTimeout(() => {
      SB_CAPTCHA.waiters = SB_CAPTCHA.waiters.filter(w => w.timer !== timer);
      const e = new Error("La vérification anti-robot a pris trop de temps. Réessaie dans un instant.");
      e.network = true; rej(e);
    }, 25000);
    SB_CAPTCHA.waiters.push({ res, rej, timer });
  });
}
function sbCaptchaReset() {
  SB_CAPTCHA.token = "";
  try { if (SB_CAPTCHA.widget !== null && window.turnstile) window.turnstile.reset(SB_CAPTCHA.widget); } catch (e) { /* le widget se rechargera */ }
}
// Appelle fn(meta) avec le jeton prêt à joindre à la requête (undefined si l'anti-robot est éteint), puis en redemande un.
async function sbWithCaptcha(fn) {
  const t = await sbCaptchaToken();
  try { return await fn(t ? { captcha_token: t } : undefined); }
  finally { if (t) sbCaptchaReset(); }
}

function sbMsg(data) {
  if (!data) return "";
  if (typeof data === "string") return data;
  return data.msg || data.message || data.error_description || (typeof data.error === "string" ? data.error : "") || "";
}
async function sbRaw(path, opt = {}) {
  const headers = { apikey: SB.key, ...(opt.headers || {}) };
  if (opt.token) headers.Authorization = "Bearer " + opt.token;
  let body = opt.body;
  if (body !== undefined && body !== null && typeof body === "object" && !(body instanceof Blob) && !(body instanceof ArrayBuffer)) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(body);
  }
  // Délai maximum : sans lui, un réseau qui ne répond plus laisse l'écran bloqué sans fin.
  // Les envois de fichiers (corps binaire) ont plus de temps ; aucune relance automatique.
  const method = opt.method || "GET";
  const isUpload = body instanceof Blob || body instanceof ArrayBuffer;
  const ctrl = typeof AbortController === "function" ? new AbortController() : null;
  const limit = opt.timeout || (isUpload ? SB_TIMEOUT_UPLOAD_MS : SB_TIMEOUT_MS);
  let timedOut = false;
  const timer = ctrl ? setTimeout(() => { timedOut = true; ctrl.abort(); }, limit) : null;
  let res, text;
  try {
    res = await fetch(SB.url + path, { method, headers, body, signal: ctrl ? ctrl.signal : undefined });
    text = await res.text();
  } catch (e) {
    const err = new Error(timedOut
      ? (method === "GET" ? "Réseau lent, réessaie dans un instant." : "Réseau lent. Vérifie si ton action est bien enregistrée avant de recommencer.")
      : "Impossible de joindre MON BAC. Vérifie ta connexion Internet.");
    err.network = true;
    if (timedOut) err.timeout = true;
    throw err;
  } finally {
    if (timer) clearTimeout(timer);
  }
  let data = null;
  if (text) { try { data = JSON.parse(text); } catch (e) { data = text; } }
  if (!res.ok) {
    const err = new Error(sbMsg(data) || ("Erreur " + res.status));
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

let sbRefreshing = null;
async function sbFresh() {
  const s = SB.session;
  if (!s) return;
  if (s.expires_at - Math.floor(Date.now() / 1000) > 90) return;
  if (!sbRefreshing) {
    sbRefreshing = sbRaw("/auth/v1/token?grant_type=refresh_token", { method: "POST", body: { refresh_token: s.refresh_token } })
      .then(t => { sbSaveSession(t); })
      .catch(err => {
        if (!err.network) { sbClearSession(); err.authExpired = true; }
        throw err;
      })
      .finally(() => { sbRefreshing = null; });
  }
  await sbRefreshing;
}
async function sbApi(path, opt = {}) {
  await sbFresh();
  return sbRaw(path, { ...opt, token: SB.session ? SB.session.access_token : undefined });
}

// Lecture complète d'une table (par pages de 1000 lignes). L'appelant donne toujours un « order ».
async function sbGetAll(table, qs) {
  const out = [];
  const step = 1000;
  for (let from = 0; ; from += step) {
    const rows = await sbApi(`/rest/v1/${table}?${qs}`, { headers: { "Range-Unit": "items", Range: `${from}-${from + step - 1}` } });
    out.push(...rows);
    if (rows.length < step) break;
  }
  return out;
}
const sbGet = (table, qs) => sbApi(`/rest/v1/${table}?${qs}`);
function sbInsert(table, rows, opt = {}) {
  const prefer = [];
  if (opt.upsert) prefer.push("resolution=merge-duplicates");
  prefer.push(opt.returning ? "return=representation" : "return=minimal");
  const q = opt.upsert ? `?on_conflict=${encodeURIComponent(opt.onConflict || "id")}` : "";
  return sbApi(`/rest/v1/${table}${q}`, { method: "POST", body: rows, headers: { Prefer: prefer.join(",") } });
}
const sbPatch = (table, filter, patch) => sbApi(`/rest/v1/${table}?${filter}`, { method: "PATCH", body: patch, headers: { Prefer: "return=minimal" } });
const sbDelete = (table, filter) => sbApi(`/rest/v1/${table}?${filter}`, { method: "DELETE", headers: { Prefer: "return=minimal" } });

// ---------- Fichiers privés ----------
const sbEncPath = p => String(p).split("/").map(encodeURIComponent).join("/");
const sbUrlCache = new Map();
async function sbSignedUrl(bucket, path) {
  const key = bucket + "/" + path;
  let hit = sbUrlCache.get(key);
  if (hit && hit.exp > Date.now()) return hit.url;
  const flying = sbSignFlight.get(key); // v81 : le lien est déjà en préparation → on l'attend (2,5 s au plus) au lieu de le redemander
  if (flying) {
    await Promise.race([flying.catch(() => {}), new Promise(r => setTimeout(r, 2500))]);
    hit = sbUrlCache.get(key);
    if (hit && hit.exp > Date.now()) return hit.url;
  }
  const r = await sbApi(`/storage/v1/object/sign/${bucket}/${sbEncPath(path)}`, { method: "POST", body: { expiresIn: 3600 } });
  const rel = r && (r.signedURL || r.signedUrl);
  if (!rel) throw new Error("Fichier introuvable.");
  const url = SB.url + "/storage/v1" + (rel.startsWith("/") ? rel : "/" + rel);
  sbUrlCache.set(key, { url, exp: Date.now() + 50 * 60 * 1000 });
  return url;
}
// v81 : liens des PDF préparés à l'avance. Les boutons visibles à l'écran demandent leur lien temporaire d'un seul coup (une demande
// pour jusqu'à 40 fichiers) : au clic, le PDF s'ouvre sans attendre l'aller-retour du lien.
const sbSignFlight = new Map(); // clé « bucket/chemin » → promesse de la demande en cours
function sbPresign(links) {
  if (!SB.on || !SB.session || !links.length) return Promise.resolve();
  const byBucket = {};
  links.forEach(l => {
    const key = l.bucket + "/" + l.path;
    const hit = sbUrlCache.get(key);
    if ((hit && hit.exp > Date.now()) || sbSignFlight.has(key)) return;
    sbSignFlight.set(key, null);
    (byBucket[l.bucket] = byBucket[l.bucket] || []).push(l.path);
  });
  const buckets = Object.keys(byBucket);
  if (!buckets.length) return Promise.resolve();
  const all = (async () => {
    for (const b of buckets) {
      for (let i = 0; i < byBucket[b].length; i += 40) {
        const paths = byBucket[b].slice(i, i + 40);
        try {
          const r = await sbApi(`/storage/v1/object/sign/${b}`, { method: "POST", body: { expiresIn: 3600, paths } });
          (Array.isArray(r) ? r : []).forEach(x => {
            const rel = x && !x.error && (x.signedURL || x.signedUrl);
            if (!rel || !x.path) return;
            sbUrlCache.set(b + "/" + x.path, { url: SB.url + "/storage/v1" + (rel.startsWith("/") ? rel : "/" + rel), exp: Date.now() + 50 * 60 * 1000 });
          });
        } catch (e) { /* facultatif : le clic demandera lui-même son lien */ }
        finally { paths.forEach(p => sbSignFlight.delete(b + "/" + p)); }
      }
    }
  })();
  buckets.forEach(b => byBucket[b].forEach(p => { if (sbSignFlight.has(b + "/" + p)) sbSignFlight.set(b + "/" + p, all); }));
  return all;
}
function sbLinkOf(a) {
  const ref = String(a.getAttribute("href") || "").slice(3);
  const i = ref.indexOf("/");
  if (i <= 0) return null;
  const path = ref.slice(i + 1);
  if (a.dataset.pdf === "1" || /\.pdf$/i.test(path)) return null; // v82 : les PDF se lisent dans le lecteur du site (pas de lien à préparer)
  return { bucket: ref.slice(0, i), path };
}
function sbWatchLinks() {
  if (SB.linkObs || !window.MutationObserver) return;
  let timer = null;
  const scan = () => {
    timer = null;
    const links = [];
    document.querySelectorAll('a[href^="sb:"]').forEach(a => {
      if (links.length >= 60) return;
      const r = a.getBoundingClientRect();
      if (!r.width && !r.height) return;                                  // caché
      if (r.bottom < -300 || r.top > (window.innerHeight || 800) + 900) return; // loin de l'écran
      const l = sbLinkOf(a);
      if (l) links.push(l);
    });
    if (links.length) sbPresign(links);
  };
  const later = () => { if (!timer) timer = setTimeout(scan, 350); };
  const hasLink = n => n.nodeType === 1 && ((n.matches && n.matches('a[href^="sb:"]')) || (n.querySelector && n.querySelector('a[href^="sb:"]')));
  SB.linkObs = new MutationObserver(ms => {
    for (const m of ms) for (const n of m.addedNodes) if (hasLink(n)) { later(); return; }
  });
  SB.linkObs.observe(document.body, { childList: true, subtree: true });
  window.addEventListener("scroll", later, { passive: true, capture: true });
  document.addEventListener("pointerdown", e => {
    const a = e.target.closest && e.target.closest('a[href^="sb:"]');
    const l = a && sbLinkOf(a);
    if (l) sbPresign([l]);
  }, { passive: true, capture: true });
  setTimeout(scan, 800);
}
async function sbUpload(bucket, path, file, opt = {}) {
  return sbApi(`/storage/v1/object/${bucket}/${sbEncPath(path)}`, {
    method: "POST",
    body: file,
    headers: { "Content-Type": file.type || "application/octet-stream", "x-upsert": opt.upsert ? "true" : "false", "cache-control": "3600" }
  });
}
function sbRemoveFiles(bucket, paths) {
  if (!paths.length) return Promise.resolve();
  return sbApi(`/storage/v1/object/${bucket}`, { method: "DELETE", body: { prefixes: paths } });
}
// Ouvre un fichier privé dans un nouvel onglet (le lien est temporaire).
async function sbOpenFile(bucket, path) {
  const w = window.open("about:blank", "_blank");
  if (w) { try { w.opener = null; } catch (e) { /* rien */ } }
  if (w) { try { w.document.write("<p style=\"font:16px sans-serif;padding:1rem\">Ouverture du fichier…</p>"); } catch (e) { /* rien */ } }
  try {
    const url = await sbSignedUrl(bucket, path);
    if (w) w.location.href = url; else window.location.href = url;
  } catch (err) {
    if (w) w.close();
    alert(err.authExpired ? "Ta session a expiré. Reconnecte-toi." : (err.status === 400 || err.status === 404 ? "Ce fichier n'est pas disponible pour ton compte." : err.message));
  }
}
function sbSafeName(name) {
  return String(name || "fichier").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(-80) || "fichier";
}

// ---------- Authentification ----------
function sbAuthMessage(err) {
  const m = String(err && err.message || "");
  if (err && err.network) return m;
  if (/captcha/i.test(m)) return "La vérification anti-robot n'a pas été acceptée. Attends quelques secondes, puis réessaie.";
  if (/invalid login credentials/i.test(m)) return "E-mail ou mot de passe incorrect. Tu peux le changer avec « Mot de passe oublié ? ».";
  if (/email not confirmed/i.test(m)) return "Ton adresse e-mail n'est pas encore confirmée. Ouvre le message que MON BAC t'a envoyé, puis reconnecte-toi.";
  if (/already registered|already been registered/i.test(m)) return "Un compte existe déjà avec cet e-mail. Connectez-vous via l'onglet Connexion.";
  const mc = m.match(/at least (\d+) characters/i);
  if (mc) return "Le mot de passe doit avoir au moins " + mc[1] + " caractères.";
  if (/rate limit|too many|over_email_send_rate_limit|security purposes/i.test(m) || (err && err.status === 429)) return "Trop de demandes pour le moment. Réessaie dans quelques minutes.";
  if (/signup.*disabled|signups not allowed/i.test(m)) return "Les inscriptions sont fermées pour le moment.";
  if (/invalid.*email|unable to validate email/i.test(m)) return "Cette adresse e-mail n'est pas valide.";
  if (/same password|different from the old/i.test(m)) return "Choisis un mot de passe différent de l'ancien.";
  return m || "Une erreur est survenue. Réessaie.";
}

async function sbOnRegister(v) {
  if (!document.getElementById("reg-terms").checked) {
    showAuthAlert("Pour créer votre compte, acceptez les conditions d'utilisation.");
    return;
  }
  // v104 : nom et prénoms obligatoires : au moins deux mots, des lettres seulement (ni « @ » ni chiffre : pas d'adresse e-mail à cette place)
  const fullName = String(v.fullName || "").trim().replace(/\s+/g, " ");
  const nameWords = fullName.split(" ").filter(Boolean);
  if (nameWords.length < 2 || nameWords.some(w => w.length < 2) || !/^[\p{L}\p{M}][\p{L}\p{M}'’ .-]*$/u.test(fullName)) {
    showAuthAlert("Écris ton nom et ton prénom, en lettres (exemple : Aminata Traoré). Pas d'adresse e-mail dans cette case.");
    return;
  }
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.email)) { showAuthAlert("Entre une adresse e-mail valide (par exemple ton adresse Gmail)."); return; }
  if (v.password.length < SB_PW_MIN) { showAuthAlert("Le mot de passe doit avoir au moins " + SB_PW_MIN + " caractères."); return; }
  showAuthAlert("Création de ton compte…", true);
  try {
    const data = await sbWithCaptcha(meta => sbRaw("/auth/v1/signup", {
      method: "POST",
      body: { email: v.email, password: v.password, data: { serie: v.serie, full_name: fullName, terms_version: TERMS_VERSION, ...(sbStoredSource() ? { signup_source: sbStoredSource() } : {}) }, ...(meta ? { gotrue_meta_security: meta } : {}) }
    }));
    const user = data && (data.user || (data.id ? data : null));
    if (user && Array.isArray(user.identities) && user.identities.length === 0) {
      showAuthAlert("Un compte existe déjà avec cet e-mail. Connectez-vous via l'onglet Connexion.");
      return;
    }
    if (data && data.access_token) {
      sbSaveSession(data);
      await sbEnterApp();
    } else {
      resetAuthForms();
      showAuthForm("login");
      document.getElementById("login-email").value = v.email;
      showAuthAlert("Compte créé. Un e-mail de confirmation vient de t'être envoyé : ouvre-le, puis connecte-toi ici. Regarde aussi dans les courriers indésirables (spam).", true);
      sbOfferResend(v.email);
    }
  } catch (err) {
    if (!err.handled) showAuthAlert(sbAuthMessage(err));
  }
}

async function sbOnLogin(email, password) {
  showAuthAlert("Connexion…", true);
  try {
    const t = await sbWithCaptcha(meta => sbRaw("/auth/v1/token?grant_type=password", { method: "POST", body: { email, password, ...(meta ? { gotrue_meta_security: meta } : {}) } }));
    sbSaveSession(t);
    await sbEnterApp();
  } catch (err) {
    if (!err.handled) {
      showAuthAlert(sbAuthMessage(err));
      if (/email not confirmed/i.test(String(err && err.message || ""))) sbOfferResend(email);
    }
  }
}

// Bouton « Renvoyer l'e-mail de confirmation » (sous le message d'alerte).
function sbOfferResend(email) {
  const box = document.getElementById("auth-alert");
  if (!box || !email) return;
  const old = document.getElementById("auth-resend");
  if (old) old.remove();
  const b = document.createElement("button");
  b.type = "button";
  b.id = "auth-resend";
  b.className = "btn-text-link";
  b.textContent = "Renvoyer l'e-mail de confirmation";
  b.addEventListener("click", async () => {
    b.disabled = true;
    try {
      await sbWithCaptcha(meta => sbRaw("/auth/v1/resend", { method: "POST", body: { type: "signup", email, ...(meta ? { gotrue_meta_security: meta } : {}) } }));
      showAuthAlert("E-mail de confirmation renvoyé à " + email + ". Regarde aussi dans les courriers indésirables (spam).", true);
    } catch (err) {
      b.disabled = false;
      if (!err.handled) showAuthAlert(sbAuthMessage(err));
    }
  });
  box.insertAdjacentElement("afterend", b);
}

async function sbOnReset(email) {
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { showAuthAlert("Entre l'adresse e-mail de ton compte."); return; }
  showAuthAlert("Envoi du lien…", true);
  try {
    const back = encodeURIComponent(location.origin + location.pathname);
    await sbWithCaptcha(meta => sbRaw("/auth/v1/recover?redirect_to=" + back, { method: "POST", body: { email, ...(meta ? { gotrue_meta_security: meta } : {}) } }));
    showAuthAlert("Si un compte existe avec cet e-mail, un lien pour choisir un nouveau mot de passe vient d'être envoyé. Pense à regarder dans les courriers indésirables.", true);
  } catch (err) {
    showAuthAlert(sbAuthMessage(err));
  }
}

async function sbOnNewPassword(p1, p2) {
  if (p1.length < SB_PW_MIN) { showAuthAlert("Le nouveau mot de passe doit avoir au moins " + SB_PW_MIN + " caractères."); return; }
  if (p1 !== p2) { showAuthAlert("Les deux mots de passe ne sont pas identiques."); return; }
  if (!SB.recovery) { showAuthAlert("Le lien a expiré. Demande un nouveau lien avec « Mot de passe oublié ? »."); showAuthForm("reset"); return; }
  try {
    await sbRaw("/auth/v1/user", { method: "PUT", body: { password: p1 }, token: SB.recovery.access_token });
    SB.recovery = null;
    sbClearSession();
    resetAuthForms();
    showAuthForm("login");
    showAuthAlert("Mot de passe changé. Connecte-toi avec ton nouveau mot de passe.", true);
  } catch (err) {
    if (err.status === 401 || err.status === 403) {
      SB.recovery = null;
      resetAuthForms();
      showAuthForm("reset");
      showAuthAlert("Ce lien n'est plus valable. Demande un nouveau lien ci-dessous.");
    } else {
      showAuthAlert(sbAuthMessage(err));
    }
  }
}

async function sbSignOut() {
  const s = SB.session;
  sbProgressStop(s && s.access_token); // v90 : dernier envoi du suivi, avec la clé de session encore valide
  sbClearSession();
  sbUrlCache.clear(); sbSignFlight.clear();
  allAnnales = []; allExercises = []; allStudents = []; allTransactions = []; SB.messages = [];
  SB.solPromise = null; SB.solPending = false; SB.solFailed = false;
  clearTimeout(SB.solSyncTimer);
  sbSolClear(); // v81 : les corrigés gardés sur l'appareil s'effacent à la déconnexion
  if (typeof bac27Reset === "function") bac27Reset();
  sbStopAdminWatch();
  sbStopHeartbeat();
  if (s) { try { await sbRaw("/auth/v1/logout", { method: "POST", token: s.access_token }); } catch (e) { /* déjà déconnecté */ } }
  sbLoadPreview();
}

// ---------- Présence : le « En ligne » de l'admin ----------
// Toutes les 2 minutes (page visible), le site note l'heure de passage de l'élève (profiles.last_seen_at).
// Aucune attente : l'envoi part en arrière-plan et une erreur réseau est ignorée.
const SB_HEARTBEAT_MS = 120000;
function sbHeartbeat(force) {
  if (!SB.on || !SB.session || !currentUser) return;
  const now = Date.now();
  if (!force && now - (SB.hbLast || 0) < 30000) return;
  SB.hbLast = now;
  sbApi("/rest/v1/rpc/touch_last_seen", { method: "POST", body: {} }).catch(() => { /* réseau coupé : prochain passage dans 2 min */ });
}
function sbStartHeartbeat() {
  sbStopHeartbeat();
  sbHeartbeat(true);
  SB.hbTimer = setInterval(() => { if (document.visibilityState === "visible") sbHeartbeat(false); }, SB_HEARTBEAT_MS);
  if (!SB.hbBound) {
    SB.hbBound = true;
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && SB.hbTimer) sbHeartbeat(false); });
  }
}
function sbStopHeartbeat() { clearInterval(SB.hbTimer); SB.hbTimer = null; }

// ---------- v90 : le suivi de l'élève est gardé avec son compte ----------
// Fiches faites, favoris, planning de la semaine et dernière fiche ouverte : une ligne par élève dans la table user_progress,
// lisible et modifiable par lui seul (règles d'accès de la base). Le site garde toujours sa copie sur l'appareil : sans réseau, rien ne bloque.
// « base » = l'heure du serveur à la dernière synchro de cet appareil ; « dirty » = des changements pas encore envoyés.
const SB_PROG_MAX_IDS = 2000;
const SB_PROG_DEBOUNCE_MS = 3000;
const SB_PROG_RETRY_MS = 60000;
const SB_PROG_RESYNC_MS = 10 * 60 * 1000;
function sbProgOn() { return !!(SB.on && SB.session && currentUser && currentUser.id && !currentUser.isAdmin); }
function sbProgGet(n, uid) { try { return localStorage.getItem("monbac_prog_" + n + "_" + uid); } catch (e) { return null; } }
function sbProgSet(n, uid, v) {
  try {
    if (v == null) localStorage.removeItem("monbac_prog_" + n + "_" + uid);
    else localStorage.setItem("monbac_prog_" + n + "_" + uid, v);
  } catch (e) { /* stockage plein ou bloqué : on continue sans */ }
}
function sbProgIds(list) {
  const out = [], seen = new Set();
  (Array.isArray(list) ? list : []).forEach(x => {
    if (typeof x === "string" && x && x.length <= 64 && !seen.has(x)) { seen.add(x); out.push(x); }
  });
  return out.slice(-SB_PROG_MAX_IDS);
}
function sbProgPlan(p) {
  if (!p || typeof p !== "object" || !Array.isArray(p.days) || p.days.length !== 7) return null;
  const fin = {};
  if (p.fin && typeof p.fin === "object") {
    for (let i = 0; i < 7; i++) { const v = p.fin[i]; if (typeof v === "string" && v && v.length <= 64) fin[i] = v; }
  }
  return {
    days: p.days.map(d => String(d == null ? "" : d).slice(0, 80)),
    done: [0, 1, 2, 3, 4, 5, 6].map(i => !!(p.done && p.done[i])),
    week: /^\d{4}-W\d{2}$/.test(String(p.week)) ? String(p.week) : "",
    fin
  };
}
function sbProgSame(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
function sbProgUnion(first, second) { return sbProgIds(first.concat(second)); }
function sbProgLocal() {
  return {
    done: sbProgIds(completed),
    favs: sbProgIds(favorites),
    plan: sbProgPlan(mpLoad("plan", null)),
    last: (() => { const l = mpLoad("last", ""); return typeof l === "string" ? l.slice(0, 120) : ""; })()
  };
}
// Sur un appareil partagé, le suivi gardé sur l'appareil appartient à un seul compte : un autre élève ne le reçoit pas.
function sbProgClaimDevice() {
  if (!SB.on || !currentUser || !currentUser.id || currentUser.isAdmin) return;
  const uid = currentUser.id;
  let owner = null;
  try { owner = localStorage.getItem("monbac_prog_owner"); } catch (e) { /* ignoré */ }
  if (owner && owner !== uid) {
    SB.progApplying = true;
    try { completed = []; favorites = []; saveStorage(); } finally { SB.progApplying = false; }
    sbProgSet("base", uid, null);
    sbProgSet("dirty", uid, null);
  }
  try { localStorage.setItem("monbac_prog_owner", uid); } catch (e) { /* ignoré */ }
}
function sbProgressChanged() {
  if (SB.progApplying || !sbProgOn()) return;
  sbProgSet("dirty", currentUser.id, "1");
  SB.progVer = (SB.progVer || 0) + 1;
  clearTimeout(SB.progTimer);
  SB.progTimer = setTimeout(() => { sbProgressPush(false); }, SB_PROG_DEBOUNCE_MS);
}
// Envoie le suivi. Le contenu est préparé tout de suite (avant tout « await »), même si l'élève se déconnecte juste après.
async function sbProgressPush(force, token) {
  if (!SB.on || !currentUser || !currentUser.id || currentUser.isAdmin) return false;
  const uid = currentUser.id;
  if (!force && sbProgGet("dirty", uid) !== "1") return false;
  if (!token && !SB.session) return false;
  if (!SB.progReady) { if (!SB.progSyncing) sbProgressSync(); return false; } // jamais d'envoi avant d'avoir lu le serveur : on n'écrase rien
  if (SB.progBusy && !token) { SB.progAgain = true; return false; }
  const loc = sbProgLocal();
  const row = { user_id: uid, done: loc.done, favs: loc.favs, plan: loc.plan || {}, last_doc: loc.last || null };
  const ver = SB.progVer || 0;
  SB.progBusy = true;
  try {
    const path = "/rest/v1/user_progress?on_conflict=user_id";
    const opt = { method: "POST", body: [row], headers: { Prefer: "resolution=merge-duplicates,return=representation" } };
    const rows = token ? await sbRaw(path, { ...opt, token }) : await sbApi(path, opt);
    const stamp = Array.isArray(rows) && rows[0] && rows[0].updated_at ? String(rows[0].updated_at) : "";
    if (stamp) sbProgSet("base", uid, stamp);
    SB.progFails = 0;
    if ((SB.progVer || 0) === ver) sbProgSet("dirty", uid, null);
    else if (!token) { clearTimeout(SB.progTimer); SB.progTimer = setTimeout(() => { sbProgressPush(false); }, SB_PROG_DEBOUNCE_MS); }
    return true;
  } catch (e) {
    SB.progFails = (SB.progFails || 0) + 1;
    if (!token && SB.progFails < 5 && sbProgOn() && currentUser.id === uid) {
      clearTimeout(SB.progTimer);
      SB.progTimer = setTimeout(() => { sbProgressPush(false); }, SB_PROG_RETRY_MS);
    }
    return false;
  } finally {
    SB.progBusy = false;
    if (SB.progAgain && !token) { SB.progAgain = false; clearTimeout(SB.progTimer); SB.progTimer = setTimeout(() => { sbProgressPush(false); }, SB_PROG_DEBOUNCE_MS); }
  }
}
function sbProgApply(done, favs, plan, last) {
  SB.progApplying = true;
  try {
    completed = done;
    favorites = favs;
    if (plan) mpSave("plan", plan);
    if (last) mpSave("last", last);
    refreshAfterMark();
  } finally { SB.progApplying = false; }
}
// Plan : la semaine la plus récente l'emporte ; à semaine égale, les « fait » se cumulent.
function sbProgMergePlan(srv, loc, preferLocal) {
  if (!srv) return loc;
  if (!loc) return srv;
  if (srv.week !== loc.week) return srv.week > loc.week ? srv : loc;
  const base = preferLocal ? loc : srv;
  return { days: base.days.slice(), done: base.done.map((v, i) => !!(v || srv.done[i] || loc.done[i])), week: base.week, fin: { ...srv.fin, ...loc.fin } };
}
async function sbProgressSync() {
  if (!sbProgOn() || SB.progSyncing) return;
  const uid = currentUser.id;
  SB.progSyncing = true;
  try {
    let rows;
    try { rows = await sbGet("user_progress", "select=done,favs,plan,last_doc,updated_at&user_id=eq." + encodeURIComponent(uid) + "&limit=1"); }
    catch (e) { return; } // réseau coupé ou session finie : le suivi reste sur l'appareil, on réessaiera
    if (!sbProgOn() || currentUser.id !== uid) return; // déconnecté, ou autre compte, pendant l'attente
    SB.progLastSync = Date.now();
    const srv = Array.isArray(rows) && rows[0] ? rows[0] : null;
    const dirty = sbProgGet("dirty", uid) === "1";
    const base = sbProgGet("base", uid);
    const loc = sbProgLocal();
    SB.progReady = true;
    if (!srv) {
      if (loc.done.length || loc.favs.length || loc.plan || loc.last) { sbProgSet("dirty", uid, "1"); await sbProgressPush(true); }
      return;
    }
    if (base && base === String(srv.updated_at)) { // le serveur n'a pas bougé depuis la dernière synchro : l'appareil fait foi
      if (dirty) await sbProgressPush(true);
      return;
    }
    const sDone = sbProgIds(srv.done), sFavs = sbProgIds(srv.favs), sPlan = sbProgPlan(srv.plan);
    const sLast = typeof srv.last_doc === "string" ? srv.last_doc.slice(0, 120) : "";
    let nDone, nFavs, nPlan, nLast;
    if (dirty || !base) { // changements en attente, ou premier passage de cet appareil : on réunit, rien ne se perd
      nDone = sbProgUnion(sDone, loc.done);
      nFavs = sbProgUnion(sFavs, loc.favs);
      nPlan = sbProgMergePlan(sPlan, loc.plan, dirty);
      nLast = (dirty && loc.last) ? loc.last : (sLast || loc.last);
    } else { // un autre appareil a écrit : le serveur fait foi (un « annuler » fait ailleurs est respecté)
      nDone = sDone; nFavs = sFavs; nPlan = sPlan || loc.plan; nLast = sLast || loc.last;
    }
    const changedHere = !(sbProgSame(nDone, loc.done) && sbProgSame(nFavs, loc.favs) && sbProgSame(nPlan, loc.plan) && nLast === loc.last);
    if (changedHere) sbProgApply(nDone, nFavs, nPlan, nLast);
    const needPush = !(sbProgSame(nDone, sDone) && sbProgSame(nFavs, sFavs) && sbProgSame(nPlan, sPlan) && nLast === sLast);
    if (needPush) { sbProgSet("dirty", uid, "1"); SB.progSyncing = false; await sbProgressPush(true); }
    else { sbProgSet("base", uid, String(srv.updated_at)); sbProgSet("dirty", uid, null); }
  } finally { SB.progSyncing = false; }
}
function sbProgressStart() {
  SB.progReady = false; SB.progFails = 0; SB.progVer = 0; SB.progBusy = false; SB.progAgain = false;
  sbProgressSync().catch(() => {});
  if (!SB.progBound) {
    SB.progBound = true;
    document.addEventListener("visibilitychange", () => {
      if (!sbProgOn()) return;
      if (document.visibilityState === "hidden") {
        clearTimeout(SB.progTimer);
        if (sbProgGet("dirty", currentUser.id) === "1") sbProgressPush(false);
      } else if (SB.progReady && Date.now() - (SB.progLastSync || 0) > SB_PROG_RESYNC_MS) {
        sbProgressSync().catch(() => {});
      }
    });
  }
}
// À la déconnexion : dernier envoi (avec la clé de session encore valide), puis on arrête les minuteurs.
function sbProgressStop(token) {
  clearTimeout(SB.progTimer);
  if (token && SB.progReady && sbProgOn() && sbProgGet("dirty", currentUser.id) === "1") sbProgressPush(true, token);
  SB.progReady = false;
}

// ---------- v78 : d'où vient l'élève (noté avec son compte à l'inscription) ----------
// compteur.js garde sur l'appareil « provenance|date » (lien suivi ou site d'origine). On l'envoie une seule fois,
// avec l'inscription (e-mail) ou juste après la première connexion (Google). Valable 30 jours.
const SB_SRC_RE = /^[a-z0-9][a-z0-9.-]{0,39}$/;
function sbStoredSource() {
  try {
    const raw = localStorage.getItem("monbac_src") || "";
    const [s, d] = raw.split("|");
    if (!s || !SB_SRC_RE.test(s)) return "";
    const t = Date.parse(d || "");
    if (!t || Date.now() - t > 30 * 24 * 3600 * 1000) return "";
    return s;
  } catch (e) { return ""; }
}
// Compte créé il y a moins de 24 h et sans provenance : on la note (le serveur refuse tout autre cas).
function sbSyncSignupSource(profile) {
  try {
    const s = sbStoredSource();
    if (!s || !profile || profile.signup_source) return;
    const age = Date.now() - Date.parse(profile.created_at || "");
    if (!(age >= 0 && age < 24 * 3600 * 1000)) return;
    profile.signup_source = s;
    sbApi("/rest/v1/rpc/set_my_signup_source", { method: "POST", body: { p_source: s } }).catch(() => { profile.signup_source = ""; });
  } catch (e) { /* la provenance est facultative */ }
}

// ---------- Données de l'utilisateur ----------
const SB_DELETED_MSG = "Ce compte a été supprimé par l'administration MON BAC. Tu peux créer un nouveau compte avec la même adresse e-mail.";
async function sbLoadMe() {
  const uid = SB.session.user.id;
  // v51 : les sujets et les corrigés sont gratuits pour tout inscrit. Le Pass Annuel ouvre « Objectif BAC 2027 ».
  // Le serveur décide seul si le Pass payé est actif (son horloge, pas celle du téléphone).
  const [prof, roles, active, last, susp, pend] = await Promise.all([
    sbGet("profiles", `select=*&id=eq.${uid}`),
    sbGet("user_roles", `select=role&user_id=eq.${uid}`),
    sbApi("/rest/v1/rpc/has_paid_pass", { method: "POST", body: {} }),
    sbGet("passes", `select=ends_at,source&user_id=eq.${uid}&source=neq.essai&order=ends_at.desc`),
    sbGet("suspensions", `select=user_id&user_id=eq.${uid}`),
    sbGet("payments", `select=id&user_id=eq.${uid}&status=eq.pending&limit=1`)
  ]);
  const isAdmin = roles.some(r => r.role === "admin");
  if (!isAdmin) sbSyncSignupSource(prof[0]);
  const passUntil = active === true && !isAdmin && last.length ? last[0].ends_at : "";
  SB.me = {
    profile: prof[0] || {},
    isAdmin,
    passUntil,
    suspended: susp.length > 0,
    pending: pend.length > 0,
    // Profil absent : le compte a été supprimé par l'administration (le profil est créé en même temps que le compte).
    deleted: !isAdmin && prof.length === 0
  };
  return SB.me;
}
function sbBuildUser(me) {
  const p = me.profile || {};
  const u = SB.session.user;
  return {
    id: u.id,
    name: p.full_name || (u.user_metadata && u.user_metadata.full_name) || u.email,
    email: u.email,
    serie: me.isAdmin ? "ADMIN" : (p.serie || ""),
    city: p.city || "",
    school: p.school || "",
    fullName: p.full_name || "",
    phone: p.phone || "",
    hasPass: !!(me.isAdmin || me.passUntil),
    passUntil: me.passUntil || "",
    isAdmin: me.isAdmin,
    status: me.suspended ? "SUSPENDED" : "ACTIVE",
    termsVersion: p.terms_version || "",
    termsAcceptedAt: p.terms_accepted_at || "",
    pendingPayment: me.pending,
    operator: "-"
  };
}

function sbFileMeta(f) {
  return { key: f.path, path: f.path, name: f.name, type: f.type || "", size: f.size || 0 };
}
function sbRowToItem(r) {
  const it = {
    id: r.id, category: r.category, kind: r.kind, serie: r.serie, subject: r.subject,
    year: r.year || "", title: r.title, summary: r.summary || ""
  };
  if (r.term) it.term = r.term;
  if (r.pdf_path) it.pdf = r.pdf_path;
  if (r.has_solution) it.hasSolution = true;
  if (r.solution_included) it.solutionIncluded = true;
  if (r.statement) it.statement = r.statement;
  if (r.coef) it.coef = r.coef;
  if (r.duration) it.duration = r.duration;
  if (Array.isArray(r.files) && r.files.length) it.files = r.files.map(sbFileMeta);
  return it;
}

async function sbLoadCatalogue() {
  const sess = SB.session;
  const rows = await sbGetAll("documents", "select=*&order=id");
  if (SB.session !== sess) return; // l'élève s'est déconnecté (ou compte suspendu) pendant le chargement
  const items = rows.filter(r => r.published).map(sbRowToItem);
  allAnnales = items.filter(i => i.category === "annale");
  allExercises = items.filter(i => i.category !== "annale");
}

// v80 : les corrigés ne se téléchargent plus tous au démarrage (près de 3 Mo de texte pour chaque élève, même sans en ouvrir un).
// Au démarrage : seulement un petit index (quels sujets ont un corrigé en PDF, en fichiers, ou en texte écrit).
// Le texte d'un corrigé arrive quand l'élève l'ouvre (sbEnsureSolution), une seule fiche à la fois.
async function sbLoadSolutions() {
  const [rows, withText] = await Promise.all([
    sbGetAll("document_solutions", "select=document_id,pdf_path,files&order=document_id"),
    sbGetAll("document_solutions", "select=document_id&body=not.is.null&order=document_id")
  ]);
  const byId = new Map([...allAnnales, ...allExercises].map(i => [i.id, i]));
  rows.forEach(r => {
    const it = byId.get(r.document_id);
    if (!it) return;
    if (r.pdf_path) it.solutionPdf = r.pdf_path;
    if (Array.isArray(r.files) && r.files.length) it.filesSolution = r.files.map(sbFileMeta);
    it.hasSolution = true;
  });
  withText.forEach(r => {
    const it = byId.get(r.document_id);
    if (it) { it.solHasText = true; it.hasSolution = true; }
  });
  SB.solTextIds = new Set(withText.map(r => r.document_id));
  await sbSolApplyLocal(); // v81 : les textes déjà gardés sur l'appareil sont prêts tout de suite
}
// Texte d'un corrigé : une seule demande par fiche (la réponse est gardée). « onDone » est appelé à l'arrivée ou en cas d'échec.
function sbEnsureSolution(it, onDone) {
  if (!SB.on || !SB.session || !it) return Promise.resolve();
  if (it.solLoadState === "loaded" || it.solLoadState === "failed") return Promise.resolve();
  if (!it.solLoading) {
    const sess = SB.session;
    it.solLoadState = "loading";
    it.solLoading = sbGet("document_solutions", `select=document_id,body,pdf_path,files&document_id=eq.${encodeURIComponent(it.id)}`)
      .then(rows => {
        if (SB.session !== sess) { it.solLoadState = ""; return; } // déconnexion pendant le chargement
        const r = (rows && rows[0]) || {};
        if (r.body) {
          it.solution = r.body; it.solHasText = true; it.solAt = Date.now(); it.solLocal = false;
          sbSolPut([{ id: it.id, body: r.body, at: it.solAt }]); // gardé sur l'appareil : la prochaine ouverture est immédiate
        } else it.solHasText = false;
        if (r.pdf_path) it.solutionPdf = r.pdf_path;
        if (Array.isArray(r.files) && r.files.length) it.filesSolution = r.files.map(sbFileMeta);
        if (rows && rows.length) it.hasSolution = true;
        it.solLoadState = "loaded";
      })
      .catch(() => { it.solLoadState = SB.session === sess ? "failed" : ""; })
      .finally(() => { it.solLoading = null; });
  }
  return it.solLoading.then(() => { if (onDone) onDone(); });
}
function sbForgetSolutions() {
  SB.solPromise = null; SB.solPending = false; SB.solFailed = false;
  [...allAnnales, ...allExercises].forEach(it => { delete it.solution; delete it.solutionPdf; delete it.filesSolution; delete it.solHasText; delete it.solLoadState; delete it.solLoading; delete it.solAt; delete it.solLocal; delete it.solChecked; });
}

// ---------- v81 : corrigés gardés sur l'appareil (IndexedDB « monbac-corriges ») ----------
// Le texte de chaque corrigé se télécharge une seule fois, en arrière-plan (la série de l'élève d'abord), puis reste sur le téléphone :
// l'ouverture d'un corrigé est immédiate, sans attente ni nouveau téléchargement à chaque ouverture de l'appli.
// Un texte gardé est revérifié en silence à l'ouverture (une fiche) et retéléchargé s'il a plus de 3 jours. Déconnexion = tout est effacé.
const SB_SOL_DB = "monbac-corriges";
const SB_SOL_MAX_AGE = 3 * 24 * 3600 * 1000;
let sbSolDbP = null;
function sbSolDb() {
  if (sbSolDbP) return sbSolDbP;
  sbSolDbP = new Promise(resolve => {
    try {
      if (!window.indexedDB) return resolve(null);
      const rq = indexedDB.open(SB_SOL_DB, 1);
      rq.onupgradeneeded = () => { try { rq.result.createObjectStore("texte", { keyPath: "id" }); } catch (e) { /* rien */ } };
      rq.onsuccess = () => resolve(rq.result);
      rq.onerror = () => resolve(null);
      rq.onblocked = () => resolve(null);
    } catch (e) { resolve(null); }
  });
  return sbSolDbP;
}
// Une opération sur le magasin ; toute erreur (stockage plein, navigation privée…) donne null : l'appli marche alors comme en v80.
function sbSolOp(mode, run) {
  return sbSolDb().then(db => !db ? null : new Promise(resolve => {
    try {
      const tx = db.transaction("texte", mode);
      const rq = run(tx.objectStore("texte"));
      tx.oncomplete = () => resolve(rq && rq.result !== undefined ? rq.result : true);
      tx.onerror = tx.onabort = () => resolve(null);
    } catch (e) { resolve(null); }
  })).catch(() => null);
}
const sbSolReadAll = () => sbSolOp("readonly", st => st.getAll()).then(r => Array.isArray(r) ? r : []);
const sbSolPut = list => sbSolOp("readwrite", st => { list.forEach(x => st.put(x)); return null; });
const sbSolDrop = ids => sbSolOp("readwrite", st => { ids.forEach(id => st.delete(id)); return null; });
const sbSolClear = () => sbSolOp("readwrite", st => { st.clear(); return null; });

// Au démarrage, une fois l'index des corrigés reçu : les textes gardés sont placés dans les sujets.
async function sbSolApplyLocal() {
  const rows = await sbSolReadAll();
  if (!rows.length) return;
  const byId = new Map([...allAnnales, ...allExercises].map(i => [i.id, i]));
  const gone = [];
  rows.forEach(r => {
    const it = byId.get(r.id);
    if (!it || !(SB.solTextIds && SB.solTextIds.has(r.id)) || typeof r.body !== "string") { gone.push(r.id); return; } // corrigé supprimé ou dépublié
    if (it.solLoadState === "loaded") return;
    it.solution = r.body; it.solHasText = true; it.hasSolution = true;
    it.solLoadState = "loaded"; it.solAt = r.at || 0; it.solLocal = true;
  });
  if (gone.length) sbSolDrop(gone);
}

// Téléchargement de fond : 6 textes par demande, la série de l'élève d'abord, une pause entre deux demandes.
function sbSolSyncLater() {
  clearTimeout(SB.solSyncTimer);
  SB.solSyncTimer = setTimeout(() => { sbSolSync().catch(() => {}); }, 2500);
}
async function sbSolSync() {
  if (!SB.on || !SB.session || SB.solSyncing) return;
  const sess = SB.session;
  SB.solSyncing = true;
  try {
    const now = Date.now();
    const mine = currentUser && currentUser.serie;
    const conn = navigator.connection;
    const saving = !!conn && (conn.saveData || /(^|-)2g$/.test(conn.effectiveType || "")); // économie de données ou 2G : seulement sa série
    const order = typeof SERIE_ORDER !== "undefined" ? SERIE_ORDER : [];
    const rank = it => it.serie === mine ? -1 : (order.indexOf(it.serie) < 0 ? 99 : order.indexOf(it.serie));
    const todo = [...allAnnales, ...allExercises]
      .filter(it => it.solHasText && !(it.solLoadState === "loaded" && it.solAt && now - it.solAt < SB_SOL_MAX_AGE))
      .filter(it => !saving || it.serie === mine)
      .sort((a, b) => rank(a) - rank(b) || (a.id < b.id ? -1 : 1));
    for (let i = 0; i < todo.length; i += 6) {
      while (document.hidden) { await new Promise(r => setTimeout(r, 2000)); if (SB.session !== sess) return; }
      if (SB.session !== sess) return;
      const batch = todo.slice(i, i + 6).filter(it => !(it.solLoadState === "loaded" && it.solAt && Date.now() - it.solAt < SB_SOL_MAX_AGE));
      if (!batch.length) continue;
      const ids = batch.map(it => '"' + String(it.id).replace(/"/g, "") + '"').join(",");
      let rows;
      try { rows = await sbGet("document_solutions", `select=document_id,body&document_id=in.(${encodeURIComponent(ids)})`); }
      catch (e) { return; } // réseau coupé ou lent : on reprendra à la prochaine ouverture
      if (SB.session !== sess) return;
      const byId = new Map(batch.map(it => [it.id, it]));
      const keep = [];
      (rows || []).forEach(r => {
        const it = byId.get(r.document_id);
        if (!it || typeof r.body !== "string" || it.solLoadState === "loading") return;
        const changed = it.solution !== r.body;
        it.solution = r.body; it.solHasText = true; it.hasSolution = true;
        it.solLoadState = "loaded"; it.solAt = Date.now(); it.solLocal = false;
        keep.push({ id: it.id, body: r.body, at: it.solAt });
        if (changed && currentViewerItem === it) sbRefreshViewerSolution();
      });
      if (keep.length) await sbSolPut(keep);
      await new Promise(r => setTimeout(r, 300));
    }
  } finally { SB.solSyncing = false; }
}
// À l'ouverture d'un corrigé venu du téléphone : une seule demande en silence ; si le texte a changé, il est remplacé.
function sbSolRevalidate(it) {
  if (!SB.on || !SB.session || !it || !it.solLocal || it.solChecked || it.solLoading) return;
  it.solChecked = true;
  const sess = SB.session;
  sbGet("document_solutions", `select=document_id,body&document_id=eq.${encodeURIComponent(it.id)}`).then(rows => {
    if (SB.session !== sess) return;
    const r = rows && rows[0];
    if (!r || typeof r.body !== "string") return;
    const changed = r.body !== it.solution;
    it.solution = r.body; it.solAt = Date.now();
    sbSolPut([{ id: it.id, body: r.body, at: it.solAt }]);
    if (changed && currentViewerItem === it) sbRefreshViewerSolution();
  }).catch(() => { it.solChecked = false; });
}

// L'index des corrigés (petit) se charge en arrière-plan : l'accueil s'ouvre sans l'attendre.
// Trois essais ; si le lecteur est ouvert sur un corrigé en attente, son onglet se remplit dès l'arrivée.
function sbStartSolutions() {
  if (!SB.on || !SB.session) return Promise.resolve();
  const uid = SB.session.user.id;
  SB.solPending = true; SB.solFailed = false;
  const attempt = async n => {
    try { await sbLoadSolutions(); return true; }
    catch (e) {
      if (n >= 2 || (e && e.authExpired)) return false;
      await new Promise(r => setTimeout(r, n ? 4000 : 1500));
      return attempt(n + 1);
    }
  };
  const p = attempt(0).then(ok => {
    if (SB.solPromise !== p) { if (!SB.solPromise) sbForgetSolutions(); return; }
    SB.solPending = false; SB.solFailed = !ok;
    if (!SB.session || !currentUser || currentUser.id !== uid) { sbForgetSolutions(); return; }
    if (currentUser.isAdmin) renderAdminDashboard();
    sbRefreshViewerSolution();
    if (ok) sbSolSyncLater(); // v81 : téléchargement de fond des textes pas encore gardés sur l'appareil
  });
  SB.solPromise = p;
  return p;
}
function sbRefreshViewerSolution() {
  const m = document.getElementById("viewer-modal");
  if (currentViewerItem && m && !m.classList.contains("hidden")) { renderSolutionPane(); updateViewerFooterButtons(); }
}

const sbFmtDate = iso => String(iso || "").replace("T", " ").slice(0, 16);
async function sbLoadAdminData() {
  const nowMs = Date.now();
  const [profiles, roles, passes, payments, susp] = await Promise.all([
    sbGetAll("profiles", "select=*&order=created_at.desc"),
    sbGetAll("user_roles", "select=user_id&order=user_id"),
    sbGetAll("passes", "select=user_id,ends_at,starts_at,source&order=created_at.desc"),
    sbGetAll("payments", "select=*&order=created_at.desc"),
    sbGetAll("suspensions", "select=user_id&order=user_id")
  ]);
  const admins = new Set(roles.map(r => r.user_id));
  const suspended = new Set(susp.map(s => s.user_id));
  const activePass = new Map();
  passes.forEach(p => {
    if (Date.parse(p.starts_at) > nowMs || Date.parse(p.ends_at) <= nowMs) return;
    // v51 : l'ancien essai gratuit n'existe plus ; seul un Pass payé ou accordé par l'admin compte.
    if (p.source === "essai") return;
    if (!activePass.has(p.user_id)) activePass.set(p.user_id, p);
  });
  const lastPay = new Map();
  payments.forEach(p => { if (!lastPay.has(p.user_id)) lastPay.set(p.user_id, p); });
  const names = new Map(profiles.map(p => [p.id, p.full_name || p.email || "—"]));
  allStudents = profiles.filter(p => !admins.has(p.id)).map(p => {
    const ap = activePass.get(p.id);
    const lp = lastPay.get(p.id);
    return {
      // v103 : un élève sans nom n'est plus nommé par son e-mail (l'e-mail a sa propre ligne dans la Fiche et la colonne Contact)
      id: p.id, name: p.full_name || SB_NO_NAME, noName: !p.full_name, email: p.email || "", serie: p.serie || "—", city: p.city || "", school: p.school || "", phone: p.phone || "",
      lastSeen: p.last_seen_at ? (Date.parse(p.last_seen_at) || 0) : 0,
      registeredAt: String(p.created_at || "").slice(0, 10),
      hasPass: !!ap,
      operator: lp && lp.operator ? lp.operator : (ap && ap.source === "admin" ? "Activation Admin" : "-"),
      status: suspended.has(p.id) ? "SUSPENDED" : "ACTIVE"
    };
  });
  const label = { pending: "En attente", paid: "Validé", failed: "Refusé" };
  allTransactions = payments.map(p => ({
    id: p.id, userId: p.user_id,
    ref: "TX-" + String(p.id).slice(0, 8).toUpperCase(),
    studentName: names.get(p.user_id) || "—",
    operator: p.operator || p.provider || "—",
    payerPhone: p.payer_phone || "",
    amount: p.amount_cfa,
    date: sbFmtDate(p.paid_at || p.created_at),
    createdAt: p.created_at,
    status: label[p.status] || p.status,
    rawStatus: p.status
  }));
}

// Connexion réussie : charge le profil, le catalogue (et les corrigés si le pass est actif), puis ouvre l'application.
async function sbEnterApp() {
  try {
    // Le catalogue ne dépend pas du profil : on le demande en même temps (un aller-retour serveur de gagné).
    const catalogue = sbLoadCatalogue();
    catalogue.catch(() => {}); // si le profil échoue d'abord, pas d'erreur « non gérée »
    const me = await sbLoadMe();
    if (me.deleted) {
      await sbSignOut();
      showAuthAlert(SB_DELETED_MSG);
      const e = new Error("supprime"); e.handled = true; throw e;
    }
    if (me.suspended && !me.isAdmin) {
      await sbSignOut();
      showAuthAlert("Ce compte a été suspendu par l'administration MON BAC.");
      const e = new Error("suspendu"); e.handled = true; throw e;
    }
    currentUser = sbBuildUser(me);
    await catalogue;
    // v51 : les corrigés sont gratuits pour tout inscrit. Élève : l'index arrive en arrière-plan, avec « Objectif BAC 2027 ».
    // v80 : l'admin n'attend plus les corrigés (le tableau de bord se rafraîchit quand l'index arrive) ; il attend seulement ses chiffres.
    sbStartSolutions();
    if (me.isAdmin) await sbLoadAdminData();
    sbStartBac27();
  } catch (err) {
    if (err.authExpired) { showAuthAlert("Ta session a expiré. Reconnecte-toi."); err.handled = true; }
    throw err;
  }
  SB.lastCheck = Date.now();
  sbProgClaimDevice(); // v90 : le suivi gardé sur l'appareil n'est donné qu'à son propriétaire
  resetAuthForms();
  enterApp();
  sbWatchLinks();
  sbStartMessages();
  sbStartAdminWatch();
  sbStartHeartbeat();
  sbProgressStart(); // v90 : suivi de la progression sur le compte
  sbPayReturnCheck().catch(() => {});
}

// Quand le pass change (activé par l'admin, expiré, compte suspendu), l'écran se met à jour sans nouvelle connexion.
async function sbRefreshAccess(force) {
  if (!SB.on || !SB.session || !currentUser || currentUser.isAdmin) return;
  if (!force && Date.now() - SB.lastCheck < 20000) return;
  SB.lastCheck = Date.now();
  sbLoadMessages().catch(() => {});
  let me;
  try { me = await sbLoadMe(); } catch (e) { return; }
  if (me.deleted) { logoutUser(); showAuthAlert(SB_DELETED_MSG); return; }
  if (me.suspended) { logoutUser(); showAuthAlert("Ce compte a été suspendu par l'administration MON BAC."); return; }
  const had = !!currentUser.hasPass;
  currentUser.hasPass = !!me.passUntil;
  currentUser.passUntil = me.passUntil || "";
  currentUser.pendingPayment = me.pending;
  if (had === currentUser.hasPass) return;
  // Le Pass vient d'être activé ou a expiré : seule « Objectif BAC 2027 » change (les corrigés restent gratuits).
  bac27Reload();
  updateTopbarUI();
  renderRubriques();
}

// ---------- Connexion avec Google (v49) ----------
// Flux « PKCE » : le site garde un secret à usage unique (verifier) ; Google renvoie un code, échangé contre la session.
// Aucun jeton dans l'adresse. Le secret client Google n'est JAMAIS dans le site : il est seulement dans Supabase.
const SB_GOOGLE_KEY = "monbac_google_pkce";
function sbB64Url(bytes) {
  let t = "";
  bytes.forEach(b => { t += String.fromCharCode(b); });
  return btoa(t).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
// Google refuse la connexion dans les navigateurs intégrés à une application (Facebook, Instagram, TikTok…).
function sbInAppBrowser() { return /FBAN|FBAV|FB_IAB|FBIOS|Instagram|TikTok|musical_ly|Bytedance|Snapchat|MicroMessenger|; wv\)/i.test(navigator.userAgent || ""); }
// v61 : nom de l'application qui a ouvert le lien (pour le message). Vide si on ne le sait pas.
function sbInAppName() {
  const ua = navigator.userAgent || "";
  if (/Instagram/i.test(ua)) return "Instagram";
  if (/FBAN|FBAV|FB_IAB|FBIOS/i.test(ua)) return "Facebook";
  if (/TikTok|musical_ly|Bytedance/i.test(ua)) return "TikTok";
  if (/Snapchat/i.test(ua)) return "Snapchat";
  if (/MicroMessenger/i.test(ua)) return "WeChat";
  return "";
}
// v61 : dans ces navigateurs, Google refuse la connexion. Au lieu d'un bouton qui échoue, on explique tout de suite
// et on propose de copier le lien pour l'ouvrir dans Chrome ou Safari ; l'inscription par e-mail est juste en dessous.
function sbShowInAppNote(btn) {
  if (!btn || document.getElementById("inapp-note")) return;
  const note = document.createElement("div");
  note.id = "inapp-note";
  note.className = "inapp-note";
  note.setAttribute("role", "note");
  const title = document.createElement("strong");
  title.textContent = "Tu ouvres MON BAC depuis " + (sbInAppName() || "une application") + ".";
  const txt = document.createElement("span");
  txt.textContent = "Google n'accepte pas la connexion ici. Inscris-toi avec ton e-mail juste en dessous : c'est gratuit.";
  const copy = document.createElement("button");
  copy.type = "button";
  copy.id = "inapp-copy";
  copy.className = "inapp-copy";
  copy.textContent = "Copier le lien (pour Chrome ou Safari)";
  const done = document.createElement("small");
  done.id = "inapp-copied";
  done.className = "hidden";
  done.setAttribute("role", "status");
  const url = location.origin + "/?via=copie";
  copy.addEventListener("click", async () => {
    const ok = typeof partageCopier === "function" ? await partageCopier(url) : false;
    done.textContent = ok ? "Lien copié. Ouvre Chrome ou Safari et colle-le dans la barre d'adresse." : "Copie ce lien à la main : " + url;
    done.classList.remove("hidden");
  });
  note.append(title, txt, copy, done);
  btn.insertAdjacentElement("afterend", note);
  btn.classList.add("hidden");
  const d = document.querySelector(".auth-divider");
  if (d) d.classList.add("hidden");
}
function sbGoogleVerifier(clear) {
  let v = "";
  try { v = localStorage.getItem(SB_GOOGLE_KEY) || sessionStorage.getItem(SB_GOOGLE_KEY) || ""; } catch (e) { /* stockage bloqué */ }
  if (clear) { try { localStorage.removeItem(SB_GOOGLE_KEY); sessionStorage.removeItem(SB_GOOGLE_KEY); } catch (e) { /* rien */ } }
  return v;
}
// Rapidité (v50) : le bouton réagit tout de suite (message + bouton grisé, un seul départ à la fois),
// et les connexions vers Supabase et Google sont ouvertes dès que le doigt ou la souris touche le bouton.
let sbGoogleBusy = false;
let sbGoogleTimer = 0;
function sbGoogleIdle() {
  sbGoogleBusy = false;
  clearTimeout(sbGoogleTimer);
  const b = document.getElementById("btn-google-signin");
  if (b) { b.classList.remove("is-loading"); b.removeAttribute("aria-busy"); }
}
let sbGoogleWarmed = false;
function sbGoogleWarm() {
  if (sbGoogleWarmed) return;
  sbGoogleWarmed = true;
  ["https://accounts.google.com", SB.url].forEach(h => {
    const l = document.createElement("link");
    l.rel = "preconnect";
    l.href = h;
    document.head.appendChild(l);
  });
}
async function sbGoogleStart() {
  if (!SB.google || sbGoogleBusy) return;
  if (sbInAppBrowser()) {
    showAuthAlert("Google n'accepte pas la connexion dans ce navigateur intégré (Facebook, Instagram, TikTok…). Ouvre mon-bac.site dans Chrome ou Safari, ou crée ton compte avec ton e-mail juste en dessous.");
    return;
  }
  sbGoogleBusy = true;
  const btn = document.getElementById("btn-google-signin");
  if (btn) { btn.classList.add("is-loading"); btn.setAttribute("aria-busy", "true"); }
  showAuthAlert("Ouverture de Google…", true);
  sbGoogleTimer = setTimeout(() => {
    sbGoogleIdle();
    showAuthAlert("Google met du temps à répondre. Vérifie ta connexion et réessaie, ou crée ton compte avec ton e-mail.");
  }, 20000);
  try {
    if (!(window.crypto && crypto.subtle && crypto.getRandomValues)) throw new Error("navigateur trop ancien");
    const raw = new Uint8Array(48);
    crypto.getRandomValues(raw);
    const verifier = sbB64Url(raw);
    const challenge = sbB64Url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
    try { localStorage.setItem(SB_GOOGLE_KEY, verifier); sessionStorage.setItem(SB_GOOGLE_KEY, verifier); } catch (e) { /* rien */ }
    const back = location.origin + location.pathname;
    location.href = SB.url + "/auth/v1/authorize?provider=google&redirect_to=" + encodeURIComponent(back) + "&code_challenge=" + challenge + "&code_challenge_method=s256";
  } catch (e) {
    sbGoogleIdle();
    showAuthAlert("La connexion avec Google ne marche pas sur ce navigateur. Crée ton compte avec ton e-mail.");
  }
}
// Retour de Google : « ?code=… » (réussite) ou « ?error=… » (refus, annulation). Renvoie true si l'adresse a été traitée ici.
async function sbGoogleReturn() {
  const qs = new URLSearchParams(location.search);
  const code = qs.get("code");
  const err = ((qs.get("error") || "") + " " + (qs.get("error_description") || "")).trim();
  const pending = !!sbGoogleVerifier(false);
  if (!code && !(err && pending)) return false;
  history.replaceState(null, "", location.pathname);
  const verifier = sbGoogleVerifier(true);
  sbBootDone();
  resetAuthForms();
  if (!code || !verifier) {
    showAuthAlert(/denied|cancel/i.test(err) ? "Connexion Google annulée. Tu peux réessayer ou créer ton compte avec ton e-mail." : "La connexion avec Google n'a pas abouti. Réessaie, ou crée ton compte avec ton e-mail.");
    return true;
  }
  showAuthAlert("Connexion avec Google…", true);
  try {
    const t = await sbRaw("/auth/v1/token?grant_type=pkce", { method: "POST", body: { auth_code: code, code_verifier: verifier } });
    sbSaveSession(t);
    await sbEnterApp();
  } catch (e) {
    if (!e.handled) showAuthAlert(e.network ? e.message : "La connexion avec Google n'a pas abouti. Réessaie, ou crée ton compte avec ton e-mail.");
  }
  return true;
}

// ---------- Compte créé avec Google : série, ville et lycée (v49) ----------
// L'élève ne peut pas modifier ces colonnes lui-même : la base fournit une fonction (complete_my_profile) qui met à jour SON profil.
function sbProfileGateOpen() {
  const f = document.getElementById("form-profile");
  if (f) f.reset();
  const a = document.getElementById("pf-alert");
  if (a) a.classList.add("hidden");
  openModal("profile-modal");
}
async function sbProfileSubmit(e) {
  e.preventDefault();
  const serie = document.getElementById("pf-serie").value;
  const city = document.getElementById("pf-city").value.trim().replace(/\s+/g, " ");
  const school = document.getElementById("pf-school").value.trim().replace(/\s+/g, " ");
  const box = document.getElementById("pf-alert");
  const fail = m => { box.textContent = m; box.classList.remove("hidden", "success"); };
  if (!SERIES_LIST.some(x => x.code === serie)) { fail("Choisis ta série."); return; }
  // v62 : ville et lycée sont facultatifs ; s'ils sont remplis, ils doivent avoir au moins 2 lettres.
  if (city && city.length < 2) { fail("Écris le nom de ta ville en entier, ou laisse la case vide."); return; }
  if (school && school.length < 2) { fail("Écris le nom de ton lycée en entier, ou laisse la case vide."); return; }
  const btn = document.getElementById("pf-submit");
  btn.disabled = true;
  try {
    await sbApi("/rest/v1/rpc/update_my_profile", { method: "POST", body: { p_serie: serie, p_city: city || null, p_school: school || null } });
    currentUser.serie = serie;
    if (city) currentUser.city = city;
    if (school) currentUser.school = school;
    closeModal("profile-modal");
    enterApp();
  } catch (err) {
    fail(err.network ? err.message : "Impossible d'enregistrer pour le moment. Réessaie dans un instant.");
  } finally { btn.disabled = false; }
}
function sbProfileDecline() {
  closeModal("profile-modal");
  logoutUser();
}

// ---------- v62 : carte « Complète ton profil » (facultative) ----------
// Seuls les champs encore vides sont demandés. L'élève peut dire « Plus tard » : on s'en souvient 7 jours sur cet appareil.
const SB_PC_LATER_MS = 7 * 24 * 3600 * 1000;
function sbPcKey() { return "monbac_pc_later_" + (currentUser && currentUser.id || ""); }
function sbPcPostponed() {
  try { const t = Number(localStorage.getItem(sbPcKey()) || 0); return t && Date.now() - t < SB_PC_LATER_MS; } catch (e) { return false; }
}
// Numéro du Mali : 8 chiffres → +223…. Autre pays : l'élève écrit son indicatif (+… ou 00…).
function sbNormalizePhone(raw) {
  const t = String(raw || "").trim();
  if (!t) return "";
  if (!/^[0-9+ ().-]+$/.test(t)) return null;
  let d = t.replace(/[^0-9]/g, "");
  if (t.startsWith("+")) return d.length >= 8 && d.length <= 15 ? "+" + d : null;
  if (d.startsWith("00")) { d = d.slice(2); return d.length >= 8 && d.length <= 15 ? "+" + d : null; }
  if (d.startsWith("223") && d.length === 11) return "+" + d;
  if (d.length === 8) return "+223" + d;
  return null;
}
function sbProfileCardRefresh() {
  sbNeedCardRefresh();
  const card = document.getElementById("profile-card");
  if (!card) return;
  const u = currentUser;
  if (!SB.on || !u || u.isAdmin || !u.serie) { card.classList.add("hidden"); return; }
  const need = { name: !u.fullName, city: !u.city, school: !u.school, phone: !u.phone };
  const show = (id, on) => { const el = document.getElementById(id); if (el) el.classList.toggle("hidden", !on); };
  show("pc-row-name", need.name); show("pc-row-city", need.city); show("pc-row-school", need.school); show("pc-row-phone", need.phone);
  const any = need.name || need.city || need.school || need.phone;
  card.classList.toggle("hidden", !any || sbPcPostponed());
}
async function sbProfileCardSubmit(e) {
  e.preventDefault();
  const box = document.getElementById("pc-alert");
  const fail = m => { box.textContent = m; box.classList.remove("hidden", "success"); };
  box.classList.add("hidden");
  const val = id => { const el = document.getElementById(id); return el && !el.closest(".hidden") ? el.value.trim().replace(/\s+/g, " ") : ""; };
  const first = val("pc-first"), last = val("pc-last"), city = val("pc-city"), school = val("pc-school");
  const rawPhone = val("pc-phone");
  if (!first && !last && !city && !school && !rawPhone) { fail("Écris au moins une information, ou appuie sur « Plus tard »."); return; }
  if (city && city.length < 2) { fail("Écris le nom de ta ville en entier."); return; }
  if (school && school.length < 2) { fail("Écris le nom de ton lycée en entier."); return; }
  let phone = "";
  if (rawPhone) {
    phone = sbNormalizePhone(rawPhone);
    if (phone === null) { fail("Numéro non valable. Pour le Mali, écris les 8 chiffres (ex : 70 00 00 00). Pour un autre pays, commence par + et l'indicatif."); return; }
  }
  const btn = document.getElementById("pc-save");
  btn.disabled = true;
  try {
    await sbApi("/rest/v1/rpc/update_my_profile", { method: "POST", body: { p_first: first || null, p_last: last || null, p_city: city || null, p_school: school || null, p_phone: phone || null } });
    if (first || last) { currentUser.fullName = (first + " " + last).trim(); currentUser.name = currentUser.fullName; }
    if (city) currentUser.city = city;
    if (school) currentUser.school = school;
    if (phone) currentUser.phone = phone;
    document.getElementById("form-profile-card").reset();
    sbProfileCardRefresh();
    if (typeof updateTopbarUI === "function") updateTopbarUI();
  } catch (err) {
    fail(err.network ? err.message : "Impossible d'enregistrer pour le moment. Réessaie dans un instant.");
  } finally { btn.disabled = false; }
}
function sbProfileCardLater() {
  try { localStorage.setItem(sbPcKey(), String(Date.now())); } catch (e) { /* stockage bloqué : la carte revient à la prochaine visite */ }
  const card = document.getElementById("profile-card");
  if (card) card.classList.add("hidden");
}

// ---------- v62 : aperçu avant inscription (chiffres réels, lus sans compte) ----------
// Une seule petite requête ; si elle échoue, l'aperçu reste caché et rien d'autre n'est touché.
async function sbLoadPreview() {
  if (!SB.on || SB.previewLoaded || SB.previewBusy) return;
  SB.previewBusy = true;
  try {
    const d = await sbRaw("/rest/v1/rpc/public_preview", { method: "POST", body: {}, timeout: 8000 });
    if (!d || !Array.isArray(d.series) || !d.series.length) return;
    const box = document.getElementById("auth-preview");
    const grid = document.getElementById("ap-grid");
    if (!box || !grid) return;
    const fr = n => Number(n || 0).toLocaleString("fr-FR");
    const order = typeof SERIES_LIST !== "undefined" ? SERIES_LIST.map(x => x.code) : [];
    const rows = d.series.filter(r => r && r.serie && order.indexOf(r.serie) >= 0).sort((a, b) => order.indexOf(a.serie) - order.indexOf(b.serie));
    if (!rows.length) return;
    grid.textContent = "";
    rows.forEach(r => {
      const b = document.createElement("button");
      b.type = "button"; b.className = "ap-chip"; b.setAttribute("role", "listitem"); b.dataset.serie = r.serie;
      const st = document.createElement("strong"); st.textContent = r.serie;
      const sp = document.createElement("span");
      sp.textContent = fr(r.fiches) + " sujets et exercices" + (r.corriges ? " • " + fr(r.corriges) + (Number(r.corriges) > 1 ? " corrigés" : " corrigé") : "");
      b.append(st, sp);
      b.addEventListener("click", () => sbPreviewPick(r.serie));
      grid.appendChild(b);
    });
    const sub = document.getElementById("ap-sub");
    if (sub) sub.textContent = fr(d.total) + " sujets, exercices et cours déjà en ligne, dont " + fr(d.corriges) + " avec leur corrigé. Tout est gratuit pour les inscrits.";
    const big = document.querySelector('.auth-stats-row .counter[data-target="450"]');
    if (big && Number(d.total) > 0) { big.dataset.target = String(d.total); big.textContent = String(d.total); }
    box.classList.remove("hidden");
    SB.previewLoaded = true;
  } catch (e) { /* aperçu facultatif */ } finally { SB.previewBusy = false; }
}
function sbPreviewPick(serie) {
  const sel = document.getElementById("reg-serie");
  if (typeof showAuthForm === "function") showAuthForm("register");
  if (sel) { sel.value = serie; sel.dispatchEvent(new Event("change", { bubbles: true })); } // v95 : prévient les tuiles de couleur
  const form = document.getElementById("form-register");
  if (form && form.scrollIntoView) form.scrollIntoView({ block: "center", behavior: "smooth" });
  const em = document.getElementById("reg-email");
  if (em) { try { em.focus({ preventScroll: true }); } catch (e) { em.focus(); } }
}

// ---------- Démarrage ----------
function sbParseHash() {
  const h = location.hash.replace(/^#/, "");
  if (!h || h.indexOf("=") < 0) return null;
  const out = {};
  new URLSearchParams(h).forEach((v, k) => { out[k] = v; });
  return out;
}

function sbApplyUi() {
  const $ = id => document.getElementById(id);
  const pf = $("form-profile"); if (pf) pf.addEventListener("submit", sbProfileSubmit);
  const pd = $("pf-decline"); if (pd) pd.addEventListener("click", sbProfileDecline);
  const pcf = $("form-profile-card"); if (pcf) pcf.addEventListener("submit", sbProfileCardSubmit);
  const pcl = $("pc-later"); if (pcl) pcl.addEventListener("click", sbProfileCardLater);
  const google = $("btn-google-signin");
  if (google && SB.google) {
    // Vrai bouton Google : on remplace l'ancien bouton (ancien mode hors ligne) pour retirer son ancien comportement.
    const fresh = google.cloneNode(true);
    google.replaceWith(fresh);
    fresh.addEventListener("click", sbGoogleStart);
    ["pointerenter", "touchstart", "focus"].forEach(ev => fresh.addEventListener(ev, sbGoogleWarm, { passive: true, once: true }));
    if (sbInAppBrowser()) sbShowInAppNote(fresh);
  } else if (google) { google.classList.add("hidden"); const d = document.querySelector(".auth-divider"); if (d) d.classList.add("hidden"); }
  const lab = (id, text, ph) => {
    const el = $(id); if (!el) return;
    el.type = "email"; el.setAttribute("inputmode", "email"); el.autocomplete = "off";
    if (ph) el.placeholder = ph;
    const l = el.closest(".form-group") && el.closest(".form-group").querySelector("label");
    if (l) l.textContent = text;
  };
  lab("reg-email", "Adresse e-mail (Gmail ou autre)", "aminata@gmail.com");
  lab("login-email", "Adresse e-mail", "Votre adresse e-mail");
  lab("reset-email", "Adresse e-mail du compte", "Votre adresse e-mail");
  document.querySelectorAll(".reset-local-only").forEach(el => {
    el.classList.add("hidden");
    el.querySelectorAll("input").forEach(i => { i.required = false; });
  });
  const hint = document.querySelector("#form-reset .form-hint");
  if (hint) hint.textContent = "Mot de passe oublié ? Donne l'adresse e-mail de ton compte : MON BAC t'envoie un lien pour choisir un nouveau mot de passe.";
  const rbtn = document.querySelector("#form-reset button[type=submit]");
  if (rbtn) rbtn.textContent = "Recevoir le lien par e-mail";
  const demo = $("btn-toggle-pass-demo");
  if (demo) demo.classList.add("hidden");
  const kt = $("kpi-students-note");
  if (kt) kt.textContent = "Comptes enregistrés sur MON BAC";
  const an = document.querySelector("#admin-tab-students .admin-note");
  if (an) an.textContent = "ℹ️ Cette liste montre tous les comptes créés sur MON BAC, depuis tous les téléphones.";
  const fh = $("admin-files-hint");
  if (fh) fh.textContent = "Jusqu'à 10 fichiers de 20 Mo chacun (plusieurs photos pour un sujet de plusieurs pages). Les fichiers ajoutés sont envoyés sur le serveur : tous les élèves les voient.";
  // Paiement : demande de Pass validée par l'administration
  const card = document.querySelector("#form-payment input[value='Carte Bancaire']");
  if (card && card.closest("label")) card.closest("label").classList.add("hidden");
  const pbtn = document.querySelector("#form-payment button[type=submit]");
  if (pbtn) pbtn.textContent = "J'ai payé 1 000 FCFA : envoyer ma demande";
  const phone = $("pay-phone");
  if (phone && !$("pay-sb-hint")) {
    const num = (typeof CONTACT !== "undefined" && (CONTACT.payNumber || CONTACT.whatsapp)) || "";
    const box = document.createElement("div");
    box.id = "pay-sb-hint";
    box.className = "pay-number-box";
    box.innerHTML = sbPayHintHtml(false);
    const lab = document.querySelector("#form-payment .field-label");
    if (lab) { lab.textContent = "Moyen utilisé pour payer :"; lab.insertAdjacentElement("beforebegin", box); }
    else phone.closest(".form-group").insertAdjacentElement("beforebegin", box);
    const lbl = phone.closest(".form-group").querySelector("label");
    if (lbl) lbl.textContent = "Numéro avec lequel tu as payé (+223)";
  }
}

function sbCopyPayNumber(btn) {
  const num = (document.getElementById("pay-number") || {}).textContent || "";
  const done = () => { btn.textContent = "Copié ✓"; setTimeout(() => { btn.textContent = "Copier"; }, 2000); };
  const fallback = () => {
    const t = document.createElement("textarea");
    t.value = num.replace(/\s/g, "");
    t.style.position = "fixed"; t.style.opacity = "0";
    document.body.appendChild(t); t.select();
    try { document.execCommand("copy"); done(); } catch (e) {}
    document.body.removeChild(t);
  };
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(num.replace(/\s/g, "")).then(done, fallback);
  else fallback();
}

// Ouvre la connexion réseau vers Supabase dès l'arrivée sur la page (DNS + TLS faits avant le clic sur « Se connecter »).
function sbWarmConnection() {
  try {
    if (!SB.url || document.getElementById("sb-preconnect")) return;
    const l = document.createElement("link");
    l.id = "sb-preconnect"; l.rel = "preconnect"; l.href = SB.url; l.crossOrigin = "anonymous";
    document.head.appendChild(l);
  } catch (e) { /* facultatif */ }
}

// v41 : fin de la réouverture de session : la page de connexion peut s'afficher si elle est nécessaire.
function sbBootDone() { document.documentElement.classList.remove("sb-restoring"); }

async function sbBoot() {
  sbPayReturnCapture();
  sbWarmConnection();
  setTimeout(sbBootDone, 20000); // filet : si le serveur ne répond pas du tout, on montre la page de connexion plutôt que l'attente sans fin
  sbApplyUi();
  document.addEventListener("click", e => {
    const a = e.target.closest && e.target.closest('a[href^="sb:"]');
    if (!a) return;
    e.preventDefault();
    const ref = a.getAttribute("href").slice(3);
    const i = ref.indexOf("/");
    const bucket = ref.slice(0, i), path = ref.slice(i + 1);
    // v82 : un PDF s'ouvre dans le lecteur de MON BAC (lecture seule, ni téléchargement ni impression) ; les autres fichiers gardent leur ouverture.
    if (typeof MBREAD !== "undefined" && (a.dataset.pdf === "1" || /\.pdf$/i.test(path))) {
      const vm = document.getElementById("viewer-modal"), vt = document.getElementById("viewer-title");
      const what = bucket === "corriges" ? "Corrigé" : "Sujet";
      const title = vm && !vm.classList.contains("hidden") && vt && vt.textContent.trim() ? vt.textContent.trim() + " · " + what : what;
      MBREAD.open(bucket, path, { title, returnTo: a });
      return;
    }
    sbOpenFile(bucket, path);
  }, true);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") sbRefreshAccess(false); });

  if (SB.google && await sbGoogleReturn()) return;
  const hash = sbParseHash();
  if (hash && (hash.error || hash.error_description || (hash.access_token && (hash.type === "recovery" || hash.type === "signup")))) {
    sbBootDone();
    history.replaceState(null, "", location.pathname + location.search);
    if (hash.access_token && hash.type === "signup") {
      // Lien de confirmation d'inscription : on n'utilise pas le jeton, l'élève se connecte avec son mot de passe.
      resetAuthForms();
      showAuthForm("login");
      showAuthAlert("Adresse e-mail confirmée ! Connecte-toi avec ton e-mail et ton mot de passe.", true);
    } else if (hash.access_token && hash.type === "recovery") {
      SB.recovery = { access_token: hash.access_token };
      resetAuthForms();
      showAuthForm("newpass");
      showAuthAlert("Choisis ton nouveau mot de passe.", true);
    } else {
      resetAuthForms();
      showAuthForm("reset");
      showAuthAlert("Ce lien n'est plus valable. Si tu viens de t'inscrire, connecte-toi : tu pourras demander un nouvel e-mail de confirmation. Sinon, utilise « Mot de passe oublié ? ».");
    }
    // Sur téléphone, on amène l'élève directement au formulaire (sous la présentation du site).
    setTimeout(() => { const a = document.getElementById("auth-alert"); if (a && a.scrollIntoView) a.scrollIntoView({ block: "center" }); }, 150);
    return;
  }
  const saved = sbLoadSession();
  if (!saved) { sbBootDone(); resetAuthForms(); sbCaptchaEnsure("register"); sbLoadPreview(); return; }
  SB.session = saved;
  try {
    await sbEnterApp();
    sbBootDone();
  } catch (err) {
    sbBootDone();
    if (err.handled) return;
    if (err.network) { showAuthAlert(err.message); return; }
    sbClearSession();
    resetAuthForms();
    sbCaptchaEnsure("login");
    showAuthAlert("Reconnecte-toi pour continuer.");
  }
}

// ---------- Pass : demande de l'élève, validation de l'admin ----------
async function sbProcessPayment(e) {
  e.preventDefault();
  if (!currentUser || currentUser.isAdmin) return;
  const operator = document.querySelector("input[name='pay_operator']:checked").value;
  const phone = document.getElementById("pay-phone").value.trim();
  if (!/^[0-9 +().-]{6,20}$/.test(phone)) { alert("Entre le numéro Mobile Money avec lequel tu as payé."); return; }
  const btn = document.querySelector("#form-payment button[type=submit]");
  const label = btn.textContent;
  btn.disabled = true;
  btn.textContent = "Envoi…";
  try {
    const rows = await sbInsert("payments", { user_id: currentUser.id, provider: "manuel", operator, payer_phone: phone, amount_cfa: 1000, status: "pending" }, { returning: true });
    const pay = Array.isArray(rows) ? rows[0] : rows;
    currentUser.pendingPayment = true;
    sbLoadMessages().catch(() => {});
    const ref = "TX-" + String(pay.id).slice(0, 8).toUpperCase();
    const view = document.getElementById("payment-receipt-view");
    const openBtn = document.getElementById("receipt-open");
    if (openBtn) openBtn.classList.add("hidden"); // v68 : sans Pass actif, la rubrique ne s'ouvre pas
    view.querySelector(".receipt-check").textContent = "⏳";
    view.querySelector("h3").textContent = "Demande envoyée";
    view.querySelector("p").textContent = "L'administration vérifie ton paiement et active ton Pass Annuel, en général dans la journée. Tu seras prévenu dans l'onglet Messagerie, et Objectif BAC 2027 s'ouvrira sans rien faire de plus.";
    const digits = String((typeof CONTACT !== "undefined" && (CONTACT.whatsappDigits || CONTACT.whatsapp)) || "").replace(/\D/g, "");
    const msg = `Bonjour MON BAC, j'ai payé 1 000 FCFA pour le Pass Annuel (Objectif BAC 2027). Nom : ${currentUser.name}. Opérateur : ${operator}. Numéro : ${phone}. Référence : ${ref}.`;
    document.getElementById("receipt-details").innerHTML = `
      <strong>Référence :</strong> ${esc(ref)}<br>
      <strong>Candidat :</strong> ${esc(currentUser.name)} (${esc(currentUser.serie)})<br>
      <strong>Opérateur :</strong> ${esc(operator)} (${esc(phone)})<br>
      <strong>Forfait :</strong> Pass Annuel — Objectif BAC 2027 (12 mois)<br>
      <strong>Montant :</strong> 1 000 FCFA<br>
      <strong>État :</strong> en attente de validation
      ${digits ? `<br><a class="btn-link-big" href="https://wa.me/${digits}?text=${encodeURIComponent(msg)}" target="_blank" rel="noopener">Prévenir l'administration sur WhatsApp</a>` : ""}`;
    document.getElementById("payment-form-view").classList.add("hidden");
    view.classList.remove("hidden");
  } catch (err) {
    if (err.status === 409 || (err.data && err.data.code === "23505")) {
      alert("Tu as déjà une demande en attente. L'administration va l'activer dès qu'elle aura vérifié ton paiement.");
    } else {
      alert(sbAuthMessage(err));
    }
  } finally {
    btn.disabled = false;
    btn.textContent = label;
  }
}

// ---------- v63 : paiement en ligne par Chariow ----------
// Le site ne reçoit jamais d'argent ni de clé : il demande à la fonction « chariow-checkout » (côté Supabase) une page de paiement,
// puis y envoie l'élève. Le Pass est activé par la fonction « chariow-pulse », quand Chariow confirme le paiement.
const SB_PAYRET_KEY = "monbac_pay_return";
let sbPayReturnFlag = false;

// v85 : si l'élève ferme la page de paiement avec « OK » (au lieu de « Pour revenir sur le site du marchand »), le site rouvre sans
// « /?paiement=retour » et ne revérifiait rien. Maintenant, à l'ouverture du paiement, le site note l'heure dans ce téléphone seulement
// (rien n'est envoyé au serveur) ; au retour (ouverture, retour au premier plan) il revérifie le Pass tout seul.
// La même note évite de payer deux fois : un nouveau paiement lancé peu après le premier demande d'abord de vérifier.
const SB_PAYSTART_KEY = "monbac_pay_started", SB_PAYSEEN_KEY = "monbac_pay_seen";
const SB_PAYWAIT = 45 * 60 * 1000; // un paiement lancé reste « en cours » 45 minutes
const SB_PAYSOON = 8000;           // pas de revérification dans les 8 secondes qui suivent l'ouverture du paiement
function sbPayMark() {
  const t = Date.now();
  SB.payStartMem = t; SB.payStartUser = currentUser ? currentUser.id : "";
  try {
    localStorage.setItem(SB_PAYSTART_KEY, t + "|" + SB.payStartUser);
    localStorage.removeItem(SB_PAYSEEN_KEY);
  } catch (e) { /* la mémoire de la page suffit */ }
  SB.paySeen = 0;
}
// Heure du paiement lancé par CET élève et encore « en cours », sinon 0.
function sbPayStarted() {
  let t = SB.payStartMem || 0, who = SB.payStartUser || "";
  try {
    const raw = localStorage.getItem(SB_PAYSTART_KEY);
    if (raw) { const i = raw.indexOf("|"); t = Number(i < 0 ? raw : raw.slice(0, i)) || 0; who = i < 0 ? "" : raw.slice(i + 1); }
  } catch (e) { /* ignoré */ }
  const age = Date.now() - t;
  if (!(t > 0 && age > -60000 && age < SB_PAYWAIT)) return 0;
  if (who && currentUser && currentUser.id && who !== currentUser.id) return 0; // le paiement d'un autre compte sur ce téléphone
  return t;
}
function sbPayClear() {
  SB.payStartMem = 0; SB.payStartUser = ""; SB.paySeen = 0;
  try { localStorage.removeItem(SB_PAYSTART_KEY); localStorage.removeItem(SB_PAYSEEN_KEY); } catch (e) { /* ignoré */ }
}
function sbPaySeenGet() {
  let s = SB.paySeen || 0;
  try { s = Number(localStorage.getItem(SB_PAYSEEN_KEY)) || s; } catch (e) { /* ignoré */ }
  return s;
}
function sbPaySeenSet(t) {
  SB.paySeen = t;
  try { localStorage.setItem(SB_PAYSEEN_KEY, String(t)); } catch (e) { /* ignoré */ }
}
const sbEl = id => document.getElementById(id);
const sbSleep = ms => new Promise(r => setTimeout(r, ms));

function sbPayHintHtml(online) {
  if (online) {
    return `<p class="pay-number-title">Tu as payé sur Chariow et ton Pass n'est pas actif ?</p>
      <p class="pay-number-steps">Choisis le moyen utilisé et entre le numéro avec lequel tu as payé. L'administration vérifie ton paiement et active ton Pass.</p>`;
  }
  const num = (typeof CONTACT !== "undefined" && (CONTACT.payNumber || CONTACT.whatsapp)) || "";
  return `<p class="pay-number-title">1) Envoie 1 000 FCFA par Mobile Money au numéro :</p>
      <div class="pay-number-row"><strong id="pay-number">${esc(num)}</strong><button type="button" class="pay-copy" onclick="sbCopyPayNumber(this)">Copier</button></div>
      <p class="pay-number-steps">2) Choisis ci-dessous le moyen utilisé et entre le numéro avec lequel tu as payé. 3) L'administration vérifie ton paiement et active ton Pass, en général dans la journée : tu es prévenu dans l'onglet Messagerie.</p>
      <p class="pay-number-soon">Ce paiement par numéro est provisoire, en attendant un paiement sécurisé sur internet à travers un agrégateur agréé.</p>`;
}

// À chaque ouverture de la fenêtre : paiement en ligne si ouvert, sinon paiement par numéro comme avant.
function sbPaySetup() {
  if (!SB.on) return;
  const online = sbEl("form-pay-online"), tog = sbEl("pay-help-toggle"), man = sbEl("pay-manual");
  if (!online || !tog || !man) return;
  const on = !!(SB.payOnline && currentUser && !currentUser.isAdmin);
  online.classList.toggle("hidden", !on);
  tog.classList.toggle("hidden", !on);
  man.classList.toggle("hidden", on);
  tog.setAttribute("aria-expanded", "false");
  const hint = sbEl("pay-sb-hint");
  if (hint) hint.innerHTML = sbPayHintHtml(on);
  const btn = document.querySelector("#form-payment button[type=submit]");
  if (btn) btn.textContent = on ? "Prévenir l'administration" : "J'ai payé 1 000 FCFA : envoyer ma demande";
}

function payToggleHelp() {
  const man = sbEl("pay-manual"), tog = sbEl("pay-help-toggle");
  if (!man || !tog) return;
  const open = man.classList.contains("hidden");
  man.classList.toggle("hidden", !open);
  tog.setAttribute("aria-expanded", open ? "true" : "false");
  if (open && man.scrollIntoView) man.scrollIntoView({ block: "nearest" });
}

// Reçu / état du paiement dans la fenêtre : o = { check, title, text, details, open }
function sbPayReceipt(o) {
  const view = sbEl("payment-receipt-view");
  view.querySelector(".receipt-check").textContent = o.check;
  view.querySelector("h3").textContent = o.title;
  view.querySelector("p").textContent = o.text;
  sbEl("receipt-details").innerHTML = o.details || "";
  const open = sbEl("receipt-open");
  if (open) open.classList.toggle("hidden", !o.open);
  sbEl("payment-form-view").classList.add("hidden");
  view.classList.remove("hidden");
}

// Numéro malien : 8 chiffres, avec ou sans +223 / 00223 / 223.
function sbPayPhone(raw) {
  let d = String(raw || "").replace(/[\s().-]/g, "");
  d = d.replace(/^(\+223|00223)/, "");
  if (/^223\d{8}$/.test(d)) d = d.slice(3);
  return /^[2-9]\d{7}$/.test(d) ? d : "";
}

async function payOnline(e) {
  e.preventDefault();
  if (!SB.on || !currentUser || currentUser.isAdmin || SB.payBusy) return;
  const phone = sbPayPhone(sbEl("pay-phone-online").value);
  if (!phone) { alert("Entre ton numéro malien à 8 chiffres, par exemple 76 12 34 56."); return; }
  // v85 : un paiement vient d'être lancé et le Pass n'est pas encore actif : on évite de payer deux fois.
  const earlier = sbPayStarted();
  if (earlier) {
    const mins = Math.max(1, Math.round((Date.now() - earlier) / 60000));
    if (!confirm(`Tu as lancé un paiement il y a ${mins} min.\n\nSi tu as payé, ton Pass s'active tout seul : ne paie pas une 2e fois.\n\nOK : payer à nouveau 1 000 FCFA.\nAnnuler : vérifier mon paiement.`)) {
      sbPayReturnCheck(true).catch(() => {});
      return;
    }
  }
  const btn = document.querySelector("#form-pay-online button[type=submit]");
  const label = btn.textContent;
  SB.payBusy = true;
  btn.disabled = true;
  btn.textContent = "Ouverture du paiement…";
  let leaving = false;
  try {
    const out = await sbApi("/functions/v1/chariow-checkout", { method: "POST", body: { phone }, timeout: 30000 });
    const url = out && out.url;
    if (typeof url !== "string" || !/^https:\/\//i.test(url)) throw new Error("Le paiement en ligne n'a pas pu s'ouvrir. Réessaie dans un instant.");
    leaving = true;
    btn.textContent = "Redirection vers Chariow…";
    sbPayMark(); // v85 : on note l'heure du départ vers le paiement (voir plus haut)
    location.href = url;
  } catch (err) {
    const d = err && err.data;
    const code = d && typeof d === "object" ? d.code : "";
    if (code === "deja_actif") sbRefreshAccess(true);
    if (d && typeof d === "object" && code && typeof d.message === "string") alert(d.message);
    else if (err && err.network) alert(err.message);
    else if (err && err.status) alert("Le paiement en ligne n'est pas disponible pour le moment. Réessaie dans quelques minutes.");
    else alert(err && err.message ? err.message : "Le paiement en ligne n'a pas pu s'ouvrir.");
  } finally {
    SB.payBusy = false;
    if (!leaving) { btn.disabled = false; btn.textContent = label; }
  }
}
// Retour arrière depuis la page de paiement : le bouton redevient utilisable.
window.addEventListener("pageshow", ev => {
  if (!ev.persisted) return;
  const btn = document.querySelector("#form-pay-online button[type=submit]");
  if (btn) { btn.disabled = false; btn.textContent = "Payer 1 000 FCFA"; }
  SB.payBusy = false;
});

// v64 : lien de test caché « /?payer=1 ». Il montre le paiement en ligne dans CET onglet seulement (sessionStorage),
// pour le premier vrai paiement de test, tant que onlinePay est false pour tous les élèves. Il ne crée rien lui-même :
// c'est toujours la fonction serveur chariow-checkout qui décide (jeton de l'élève, numéro, prix, Pass déjà actif).
const SB_PAYTEST_KEY = "monbac_pay_test";
function sbPayTestCapture() {
  if (!SB.on) return;
  try {
    const qs = new URLSearchParams(location.search);
    if (qs.get("payer") === "1") {
      try { sessionStorage.setItem(SB_PAYTEST_KEY, "1"); } catch (e) { SB.payOnline = true; }
      qs.delete("payer");
      const rest = qs.toString();
      history.replaceState(null, "", location.pathname + (rest ? "?" + rest : "") + location.hash);
    }
  } catch (e) { /* sans effet */ }
  try { if (sessionStorage.getItem(SB_PAYTEST_KEY) === "1") SB.payOnline = true; } catch (e) { /* ignoré */ }
}

// Chariow renvoie l'élève sur « /?paiement=retour » : on garde l'information, on nettoie l'adresse, puis on suit l'activation.
function sbPayReturnCapture() {
  sbPayTestCapture();
  try {
    const qs = new URLSearchParams(location.search);
    if (qs.get("paiement") !== "retour") return;
    sbPayReturnFlag = true;
    try { sessionStorage.setItem(SB_PAYRET_KEY, "1"); } catch (e) { /* le drapeau mémoire suffit */ }
    qs.delete("paiement");
    const rest = qs.toString();
    history.replaceState(null, "", location.pathname + (rest ? "?" + rest : "") + location.hash);
  } catch (e) { /* sans effet : l'élève ouvre simplement le site */ }
}
// force = true : l'élève demande lui-même la vérification (« Annuler : vérifier mon paiement »).
async function sbPayReturnCheck(force) {
  let flag = sbPayReturnFlag;
  try { if (sessionStorage.getItem(SB_PAYRET_KEY)) { flag = true; sessionStorage.removeItem(SB_PAYRET_KEY); } } catch (e) { /* ignoré */ }
  sbPayReturnFlag = false;
  // v85 : retour sans « ?paiement=retour » (page fermée avec « OK ») : on se fie à la note faite à l'ouverture du paiement.
  // Elle ne déclenche la vérification qu'une seule fois par paiement lancé (sauf si l'élève la demande).
  const started = sbPayStarted();
  // (pas dans les 8 secondes qui suivent le départ : un « Retour » immédiat depuis la page de paiement n'ouvre rien)
  if (!flag && started && (force || (Date.now() - started >= SB_PAYSOON && sbPaySeenGet() !== started))) flag = true;
  if (!flag || !currentUser || currentUser.isAdmin || SB.payChecking) return;
  SB.payChecking = true;
  try {
    if (started) sbPaySeenSet(started);
    await sbPayReturnRun();
  } finally { SB.payChecking = false; }
}
async function sbPayReturnRun() {
  const modal = sbEl("payment-modal");
  const showOk = () => {
    sbPayClear(); // v85 : paiement confirmé, la note du départ n'a plus lieu d'être
    const end = currentUser.passUntil ? new Date(currentUser.passUntil) : null;
    const until = end && !isNaN(end) ? end.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" }) : "";
    sbPayReceipt({
      check: "✅", title: "Paiement confirmé — Pass Annuel activé !", text: "Objectif BAC 2027 est ouvert pour 12 mois.", open: true,
      details: `<strong>Candidat :</strong> ${esc(currentUser.name)} (${esc(currentUser.serie)})<br><strong>Forfait :</strong> Pass Annuel — Objectif BAC 2027 (12 mois)<br><strong>Montant :</strong> 1 000 FCFA${until ? `<br><strong>Valable jusqu'au :</strong> ${esc(until)}` : ""}`
    });
  };
  openModal("payment-modal");
  if (currentUser.hasPass) { showOk(); return; }
  sbPayReceipt({ check: "⏳", title: "On vérifie ton paiement…", text: "Dès qu'il est confirmé, ton Pass Annuel s'active tout seul. Garde cette fenêtre ouverte.", open: false, details: "" });
  for (let i = 0; i < 30; i++) { // v85 : 30 essais (environ 2 minutes) au lieu de 20
    await sbSleep(i === 0 ? 1500 : 4000);
    if (modal.classList.contains("hidden")) return;
    await sbRefreshAccess(true);
    if (currentUser && currentUser.hasPass) { showOk(); return; }
  }
  if (modal.classList.contains("hidden")) return;
  const digits = String((typeof CONTACT !== "undefined" && (CONTACT.whatsappDigits || CONTACT.whatsapp)) || "").replace(/\D/g, "");
  const msg = `Bonjour MON BAC, j'ai payé 1 000 FCFA par Chariow pour le Pass Annuel (Objectif BAC 2027) mais mon Pass n'est pas actif. Nom : ${currentUser.name}. E-mail : ${currentUser.email}.`;
  sbPayReceipt({
    check: "⏳", title: "Paiement pas encore confirmé", open: false,
    text: "Si tu as bien payé, ton Pass s'activera tout seul dès que Chariow confirme le paiement. Tu peux fermer cette fenêtre. S'il n'est toujours pas actif, écris-nous.",
    details: digits ? `<a class="btn-link-big" href="https://wa.me/${digits}?text=${encodeURIComponent(msg)}" target="_blank" rel="noopener">Écrire à l'administration sur WhatsApp</a>` : ""
  });
}

// v85 : retour au premier plan après le paiement (page fermée avec « OK », bouton « retour » du navigateur).
// Pas dans les 8 secondes qui suivent le départ ; une seule vérification par paiement lancé (voir sbPayReturnCheck).
function sbPayResume() {
  if (!SB.on || !currentUser || currentUser.isAdmin) return;
  const t = sbPayStarted();
  if (!t || Date.now() - t < SB_PAYSOON) return;
  sbPayReturnCheck().catch(() => {});
}
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") sbPayResume(); });
window.addEventListener("pageshow", ev => { if (ev.persisted) sbPayResume(); });
window.addEventListener("focus", sbPayResume);

async function sbAdminReload() {
  await sbLoadAdminData();
  SB_ADMIN.pending = allTransactions.filter(t => t.rawStatus === "pending");
  renderAdminDashboard();
  sbAdminBadges();
}

async function sbAdminTogglePass(id) {
  const s = allStudents.find(x => x.id === id);
  if (!s) return;
  try {
    if (s.hasPass) {
      if (!confirm(`Révoquer le Pass de ${s.noName ? s.email : s.name} ?`)) return;
      // Le Pass se termine une seconde après son début : fini d'après l'horloge du serveur, quelle que soit l'heure de ce téléphone.
      const rows = await sbGet("passes", `select=id,starts_at,ends_at&user_id=eq.${id}`);
      const limit = Date.now() - 24 * 3600 * 1000;
      for (const r of rows) {
        if (Date.parse(r.ends_at) > limit) await sbPatch("passes", `id=eq.${r.id}`, { ends_at: new Date(Date.parse(r.starts_at) + 1000).toISOString() });
      }
    } else {
      // Une seule opération côté serveur : heure du serveur, jamais deux Pass pour un double appui.
      await sbApi("/rest/v1/rpc/admin_grant_pass", { method: "POST", body: { p_user: id } });
    }
    await sbAdminReload();
  } catch (err) { alert(sbAuthMessage(err)); }
}

async function sbAdminToggleSuspend(id) {
  const s = allStudents.find(x => x.id === id);
  if (!s) return;
  try {
    if (s.status === "SUSPENDED") await sbDelete("suspensions", `user_id=eq.${id}`);
    else await sbInsert("suspensions", { user_id: id });
    await sbAdminReload();
  } catch (err) { alert(sbAuthMessage(err)); }
}

// Supprime le compte d'un élève (profil, Pass, paiements, messages) pour qu'il puisse s'inscrire de nouveau.
// Tout se passe côté serveur, dans une fonction réservée à l'administration.
let sbDeleting = false;
async function sbAdminDeleteStudent(id) {
  const s = allStudents.find(x => x.id === id);
  if (!s || sbDeleting) return;
  if (!confirm(`Supprimer le compte de ${s.name} (${s.email}) ?\n\nSon profil, son Pass, ses demandes de paiement et ses messages seront effacés. Cette personne pourra ensuite créer un nouveau compte avec la même adresse e-mail.\n\nCette action est définitive.`)) return;
  if (s.hasPass && !confirm(`Attention : ${s.name} a un Pass actif. Il sera perdu avec le compte.\n\nSupprimer quand même ?`)) return;
  sbDeleting = true;
  try {
    await sbApi("/rest/v1/rpc/admin_delete_user", { method: "POST", body: { p_user: id } });
    closeModal("student-detail-modal");
    await sbAdminReload();
    alert(`Le compte de ${s.name} est supprimé. Cette personne peut maintenant s'inscrire de nouveau avec ${s.email}.`);
  } catch (err) {
    const m = String(err && err.message || "");
    if (/introuvable/i.test(m)) { await sbAdminReload().catch(() => {}); alert("Ce compte n'existe plus : la liste a été mise à jour."); }
    else if (/acces refuse|permission denied/i.test(m) || (err && (err.status === 401 || err.status === 403))) alert("Suppression refusée : seul l'administrateur connecté peut supprimer un compte.");
    else if (/administrateur|propre compte/i.test(m)) alert("Ce compte ne peut pas être supprimé (" + m + ").");
    else alert("Suppression impossible : " + sbAuthMessage(err));
  } finally { sbDeleting = false; }
}

async function sbAdminPayment(id, action) {
  const tx = allTransactions.find(t => t.id === id);
  if (!tx || tx.rawStatus !== "pending") return;
  try {
    if (action === "validate") {
      if (!confirm(`Valider le paiement de ${tx.studentName} (${tx.operator}, ${tx.payerPhone}) et activer son Pass pour 12 mois ?`)) return;
      // Une seule opération côté serveur : paiement marqué payé + Pass créé ensemble, avec l'heure du serveur.
      // Un second appui (ou un autre appareil) ne crée jamais un deuxième Pass.
      await sbApi("/rest/v1/rpc/admin_validate_payment", { method: "POST", body: { p_payment: id } });
    } else {
      if (!confirm(`Refuser la demande de ${tx.studentName} ?`)) return;
      await sbApi("/rest/v1/rpc/admin_refuse_payment", { method: "POST", body: { p_payment: id } });
    }
    await sbAdminReload();
  } catch (err) { alert(sbAuthMessage(err)); }
}

// ---------- Messagerie : l'élève est prévenu dans le site ----------
// Les messages sont créés par la base (bienvenue, demande reçue, Pass activé ou arrêté, paiement refusé) ou par l'administration.
let sbMsgTimer = null;
let sbToastTimer = null;
const SB_MSG_ICON = { bienvenue: "👋", pass: "🎯", paiement: "💳", info: "✉️", nouveau: "🆕" };

function sbStartMessages() {
  const nav = document.getElementById("nav-messages");
  if (!SB.on || !currentUser || currentUser.isAdmin) { if (nav) nav.classList.add("hidden"); return; }
  if (nav) nav.classList.remove("hidden");
  SB.messages = [];
  sbMsgBadge();
  sbLoadMessages(true).catch(() => {});
  // Messagerie ouverte : on regarde toutes les 10 s (réponse de l'administration). Sinon, une fois par minute.
  if (!sbMsgTimer) sbMsgTimer = setInterval(() => {
    if (document.visibilityState !== "visible" || !currentUser || currentUser.isAdmin) return;
    const v = document.getElementById("view-messages");
    if (v && !v.classList.contains("hidden")) { sbLoadMessages().catch(() => {}); return; }
    if (Date.now() - (SB.lastPoll || 0) >= 60000) { SB.lastPoll = Date.now(); sbRefreshAccess(false); }
  }, 10000);
  const ta = document.getElementById("msg-text");
  if (ta && !ta.dataset.bound) {
    ta.dataset.bound = "1";
    ta.addEventListener("input", () => { const c = document.getElementById("msg-count"); if (c) c.textContent = ta.value.length + " / 1000"; });
  }
}

// Un message écrit par l'élève ne compte jamais comme « non lu » pour lui.
const sbIsUnread = m => !m.read_at && m.sender !== "student";

async function sbLoadMessages(first) {
  if (!SB.on || !SB.session || !currentUser || currentUser.isAdmin) return;
  const rows = await sbGet("messages", `select=id,kind,sender,title,body,created_at,read_at&user_id=eq.${currentUser.id}&order=created_at.desc&limit=50`);
  const known = new Set((SB.messages || []).map(m => m.id));
  // v73 : un message « nouveau » (sujet ajouté) allume seulement la pastille : pas de bandeau.
  const fresh = rows.filter(m => sbIsUnread(m) && !known.has(m.id) && m.kind !== "nouveau");
  SB.messages = rows;
  sbMsgBadge();
  const view = document.getElementById("view-messages");
  const viewing = !!view && !view.classList.contains("hidden");
  if (viewing) sbRenderMessages();
  else if (!first && fresh.length) sbMsgToast(fresh[0]);
}

function sbMsgBadge() {
  const b = document.getElementById("msg-badge");
  if (!b) return;
  const n = (SB.messages || []).filter(sbIsUnread).length;
  b.textContent = n > 9 ? "9+" : String(n);
  b.classList.toggle("hidden", n === 0);
}

function sbMsgDate(iso) {
  const d = new Date(iso);
  if (isNaN(d)) return "";
  const p = n => String(n).padStart(2, "0");
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function sbRenderMessages() {
  const box = document.getElementById("messages-list");
  if (!box) return;
  const list = SB.messages || [];
  if (!list.length) {
    box.innerHTML = `<div class="msg-empty">Aucun message pour le moment. Quand ton Pass sera activé, tu en seras prévenu ici. Tu peux aussi écrire à l'administration ci-dessus.</div>`;
    return;
  }
  // Les messages arrivés depuis la dernière ouverture restent surlignés tant que la Messagerie est affichée.
  const hi = SB.highlight || (SB.highlight = new Set());
  list.forEach(m => { if (sbIsUnread(m)) hi.add(m.id); });
  box.innerHTML = list.map(m => `
    <article class="msg-card${m.sender === "student" ? " mine" : (hi.has(m.id) ? " unread" : "")}">
      <div class="msg-ico" aria-hidden="true">${m.sender === "student" ? "🙂" : (SB_MSG_ICON[m.kind] || "✉️")}</div>
      <div class="msg-main">
        <div class="msg-head"><strong>${m.sender === "student" ? "Toi, à l'administration" : esc(m.title)}</strong><time>${esc(sbMsgDate(m.created_at))}</time></div>
        <p>${esc(m.body)}</p>
      </div>
    </article>`).join("");
  sbMarkMessagesRead();
}

// Ouvrir la messagerie marque les messages comme lus ; ceux qui viennent d'arriver restent surlignés pendant cet affichage.
async function sbMarkMessagesRead() {
  const unread = (SB.messages || []).filter(sbIsUnread);
  if (!unread.length || !currentUser) return;
  const now = new Date().toISOString();
  try {
    await sbPatch("messages", `user_id=eq.${currentUser.id}&read_at=is.null&sender=neq.student`, { read_at: now });
    unread.forEach(m => { m.read_at = now; });
    sbMsgBadge();
  } catch (e) { /* on réessaiera à la prochaine ouverture */ }
}

function sbMsgToast(m) {
  const t = document.getElementById("msg-toast");
  if (!t) return;
  t.textContent = "✉️ " + m.title + " — touche pour lire";
  t.classList.remove("hidden");
  clearTimeout(sbToastTimer);
  sbToastTimer = setTimeout(() => t.classList.add("hidden"), 8000);
}
function sbOpenMessagesFromToast() {
  const t = document.getElementById("msg-toast");
  if (t) t.classList.add("hidden");
  switchMainView("messages");
}

// Élève : écrire à l'administration.
async function sbStudentSendMessage(e) {
  e.preventDefault();
  if (!SB.on || !currentUser || currentUser.isAdmin) return;
  const ta = document.getElementById("msg-text");
  const btn = document.getElementById("msg-send");
  const body = ta.value.trim();
  if (!body) return;
  btn.disabled = true;
  btn.textContent = "Envoi…";
  try {
    await sbInsert("messages", { user_id: currentUser.id, kind: "info", sender: "student", title: "Message du candidat", body: body.slice(0, 1000) });
    ta.value = "";
    const c = document.getElementById("msg-count"); if (c) c.textContent = "0 / 1000";
    await sbLoadMessages();
  } catch (err) {
    alert(/trop de messages/i.test(String(err && err.message)) ? "Tu as envoyé beaucoup de messages. Réessaie dans un moment." : sbAuthMessage(err));
  } finally {
    btn.disabled = false;
    btn.textContent = "Envoyer";
  }
}

// ---------- v78 : « Dis-nous ce qu'il te faut » ----------
// Une demande est un message normal de l'élève à l'administration, dont la première ligne commence par « 📩 Demande ».
// Elle passe par la messagerie qui existe déjà : mêmes protections (un élève n'écrit que pour lui, 20 messages par heure).
const SB_NEED_TYPES = { sujet: "Un sujet qui manque", corrige: "Un corrigé", cours: "Un cours", autre: "Autre chose" };
const SB_NEED_PREFIX = "📩 Demande";
function sbNeedCardRefresh() {
  const c = document.getElementById("need-card");
  if (!c) return;
  const u = currentUser;
  c.classList.toggle("hidden", !(SB.on && u && !u.isAdmin && u.serie));
}
function sbNeedOpen() {
  if (!SB.on || !currentUser || currentUser.isAdmin) return;
  const f = document.getElementById("form-need");
  if (f) f.reset();
  document.getElementById("need-alert").classList.add("hidden");
  document.getElementById("need-form-view").classList.remove("hidden");
  document.getElementById("need-done-view").classList.add("hidden");
  const sel = document.getElementById("need-serie");
  if (sel && SERIES_LIST.some(x => x.code === currentUser.serie)) sel.value = currentUser.serie;
  document.getElementById("need-count").textContent = "0 / 500";
  openModal("need-modal");
}
function sbNeedCount() {
  const ta = document.getElementById("need-text");
  document.getElementById("need-count").textContent = ta.value.length + " / 500";
}
async function sbNeedSubmit(e) {
  e.preventDefault();
  if (!SB.on || !currentUser || currentUser.isAdmin) return;
  const type = document.getElementById("need-type").value;
  const serie = document.getElementById("need-serie").value;
  const what = document.getElementById("need-what").value.trim().replace(/\s+/g, " ");
  const text = document.getElementById("need-text").value.trim();
  const box = document.getElementById("need-alert");
  const fail = m => { box.textContent = m; box.classList.remove("hidden", "success"); };
  if (!SB_NEED_TYPES[type]) { fail("Choisis ce qu'il te faut : un sujet, un corrigé, un cours ou autre chose."); return; }
  if (!SERIES_LIST.some(x => x.code === serie)) { fail("Choisis ta série."); return; }
  if (text.length < 5) { fail("Écris en quelques mots ce qu'il te faut (au moins 5 lettres)."); return; }
  const body = (SB_NEED_PREFIX + " · " + SB_NEED_TYPES[type] + " · " + serie + (what ? " · " + what.slice(0, 80) : "") + "\n" + text.slice(0, 500)).slice(0, 1000);
  const btn = document.getElementById("need-submit");
  btn.disabled = true;
  btn.textContent = "Envoi…";
  try {
    await sbInsert("messages", { user_id: currentUser.id, kind: "info", sender: "student", title: "Message du candidat", body });
    document.getElementById("need-form-view").classList.add("hidden");
    document.getElementById("need-done-view").classList.remove("hidden");
    sbLoadMessages().catch(() => {});
  } catch (err) {
    fail(/trop de messages/i.test(String(err && err.message)) ? "Tu as envoyé beaucoup de messages. Réessaie dans un moment." : sbAuthMessage(err));
  } finally {
    btn.disabled = false;
    btn.textContent = "Envoyer ma demande";
  }
}
function sbNeedGoMessages() {
  closeModal("need-modal");
  switchMainView("messages");
}
// Admin : résumé des demandes reçues (affiché en tête de la rubrique Discussions).
function sbNeedStatsHtml(rows) {
  const asks = (rows || []).filter(m => m.sender === "student" && String(m.body || "").startsWith(SB_NEED_PREFIX));
  if (!asks.length) return "";
  const by = {};
  asks.forEach(m => {
    const k = Object.values(SB_NEED_TYPES).find(t => String(m.body).split("\n")[0].includes(" · " + t + " · ")) || "Autre chose";
    by[k] = (by[k] || 0) + 1;
  });
  const parts = Object.entries(by).map(([k, n]) => `${esc(k.toLowerCase())} : ${n}`).join(" • ");
  return `<div class="need-stats">📩 <strong>${asks.length} demande${asks.length > 1 ? "s" : ""} de contenu</strong> reçue${asks.length > 1 ? "s" : ""} : ${parts}.</div>`;
}

// Admin : écrire à un élève depuis sa fiche.
async function sbAdminSendMessage(userId) {
  const box = document.getElementById("admin-msg-text");
  const body = box ? box.value.trim() : "";
  if (!body) { alert("Écris d'abord ton message."); return; }
  try {
    await sbInsert("messages", { user_id: userId, kind: "info", sender: "admin", title: "Message de MON BAC", body: body.slice(0, 1000) });
    box.value = "";
    alert("Message envoyé. L'élève le verra dans sa Messagerie.");
  } catch (err) { alert(sbAuthMessage(err)); }
}


// ---------- Admin : alertes en direct, demandes à traiter, discussions ----------
// Tant que l'espace admin est ouvert, le site vérifie toutes les 10 secondes : demandes de Pass en attente et messages non lus.
const SB_ADMIN = { timer: null, seenPay: new Set(), seenMsg: new Set(), first: true, busy: false, pending: [], unread: [], rows: [], openUser: null, lastCheck: null, baseTitle: "", toastTimer: null, toastGo: "todo" };
const sbById = id => document.getElementById(id);
const sbStudentName = id => { const s = allStudents.find(x => x.id === id); return s ? s.name : "Candidat"; };

function sbAgo(iso) {
  const t = Date.parse(iso);
  if (isNaN(t)) return "";
  const m = Math.max(0, Math.floor((Date.now() - t) / 60000));
  if (m < 1) return "à l'instant";
  if (m < 60) return `il y a ${m} min`;
  if (m < 1440) return `il y a ${Math.floor(m / 60)} h`;
  return `il y a ${Math.floor(m / 1440)} j`;
}

function sbBeep() {
  try {
    const A = window.AudioContext || window.webkitAudioContext;
    if (!A) return;
    const ac = SB_ADMIN.ac || (SB_ADMIN.ac = new A());
    if (ac.state === "suspended") ac.resume();
    const o = ac.createOscillator(), g = ac.createGain();
    o.frequency.value = 880; g.gain.value = 0.08;
    o.connect(g); g.connect(ac.destination);
    o.start(); o.stop(ac.currentTime + 0.18);
  } catch (e) { /* pas de son possible sur cet appareil */ }
}

function sbStartAdminWatch() {
  const adm = !!(SB.on && currentUser && currentUser.isAdmin);
  ["admintab-todo", "admintab-chat"].forEach(id => { const b = sbById(id); if (b) b.classList.toggle("hidden", !adm); });
  if (!adm) return;
  SB_ADMIN.baseTitle = document.title.replace(/^\(\d+\)\s*/, "");
  SB_ADMIN.seenPay = new Set(); SB_ADMIN.seenMsg = new Set(); SB_ADMIN.first = true; SB_ADMIN.openUser = null; SB_ADMIN.rows = []; SB_ADMIN.chatFilter = "all";
  switchAdminTab("home"); // v91 : on arrive sur l'accueil (vue d'ensemble)
  sbAdminPoll();
  if (!SB_ADMIN.timer) {
    SB_ADMIN.timer = setInterval(() => { if (document.visibilityState === "visible") sbAdminPoll(); }, 10000);
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") sbAdminPoll(); });
  }
}

function sbStopAdminWatch() {
  clearInterval(SB_ADMIN.timer); SB_ADMIN.timer = null;
  SB_ADMIN.pending = []; SB_ADMIN.unread = []; SB_ADMIN.rows = []; SB_ADMIN.openUser = null;
  if (SB_ADMIN.baseTitle) document.title = SB_ADMIN.baseTitle;
  ["todo-badge", "chat-badge", "admin-nav-badge"].forEach(id => { const b = sbById(id); if (b) b.classList.add("hidden"); });
  const t = sbById("admin-toast"); if (t) t.classList.add("hidden");
}

async function sbAdminPoll() {
  if (!SB.on || !SB.session || !currentUser || !currentUser.isAdmin || SB_ADMIN.busy) return;
  SB_ADMIN.busy = true;
  try {
    const sinceIso = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    const [pend, unread, seen] = await Promise.all([
      sbGet("payments", "select=id,user_id,operator,payer_phone,created_at&status=eq.pending&order=created_at.desc&limit=100"),
      sbGet("messages", "select=id,user_id,body,created_at&sender=eq.student&read_at=is.null&order=created_at.desc&limit=200"),
      // Présence : seulement les élèves vus ces 10 dernières minutes (petite requête) ; si elle échoue, le reste continue.
      sbGet("profiles", "select=id,last_seen_at&last_seen_at=gte." + encodeURIComponent(sinceIso) + "&order=last_seen_at.desc&limit=500").catch(() => null)
    ]);
    if (!currentUser || !currentUser.isAdmin) return;
    if (Array.isArray(seen)) {
      const byId = new Map(allStudents.map(x => [x.id, x]));
      seen.forEach(r => { const st = byId.get(r.id); const t = Date.parse(r.last_seen_at); if (st && t) st.lastSeen = t; });
    }
    const first = SB_ADMIN.first; SB_ADMIN.first = false;
    const newPay = pend.filter(p => !SB_ADMIN.seenPay.has(p.id));
    const newMsg = unread.filter(m => !SB_ADMIN.seenMsg.has(m.id));
    newPay.forEach(p => SB_ADMIN.seenPay.add(p.id)); newMsg.forEach(m => SB_ADMIN.seenMsg.add(m.id));
    SB_ADMIN.pending = pend; SB_ADMIN.unread = unread; SB_ADMIN.lastCheck = new Date();
    const known = new Set(allTransactions.filter(t => t.rawStatus === "pending").map(t => t.id));
    const same = pend.length === known.size && pend.every(p => known.has(p.id));
    const unknownUser = newMsg.some(m => !allStudents.some(s => s.id === m.user_id));
    if (!same || newPay.length || unknownUser) { await sbLoadAdminData(); renderAdminDashboard(); }
    else sbRenderAdminTodo();
    if (typeof renderAdminPresence === "function") renderAdminPresence();
    sbAdminBadges();
    if (!first && (newPay.length || newMsg.length)) {
      const a = newPay[0], b = newMsg[0];
      const txt = a ? `💳 Nouvelle demande de Pass : ${sbStudentName(a.user_id)} (${a.operator || "paiement"})${newPay.length > 1 ? ` + ${newPay.length - 1}` : ""}`
                    : `💬 Nouveau message de ${sbStudentName(b.user_id)}${newMsg.length > 1 ? ` (+${newMsg.length - 1})` : ""}`;
      sbAdminToast(txt, a ? "todo" : "chat");
      sbBeep();
    }
    const cp = sbById("admin-tab-chat");
    if (cp && !cp.classList.contains("hidden")) await sbAdminRefreshChats();
  } catch (e) { /* réseau coupé : on réessaie dans 10 s */ }
  finally { SB_ADMIN.busy = false; }
}

function sbAdminBadges() {
  const np = SB_ADMIN.pending.length, nm = SB_ADMIN.unread.length;
  const set = (id, n) => { const b = sbById(id); if (!b) return; b.textContent = n > 99 ? "99+" : String(n); b.classList.toggle("hidden", n === 0); };
  set("todo-badge", np); set("chat-badge", nm); set("admin-nav-badge", np + nm);
  if (typeof admRenderTodo === "function") admRenderTodo(); // v91 : tuiles « À traiter » de l'accueil
  if (SB_ADMIN.baseTitle) document.title = (np + nm > 0 ? `(${np + nm}) ` : "") + SB_ADMIN.baseTitle;
}

function sbAdminToast(text, go) {
  const t = sbById("admin-toast");
  if (!t) return;
  t.textContent = text + " — touche pour ouvrir";
  t.dataset.go = go;
  t.classList.remove("hidden");
  clearTimeout(SB_ADMIN.toastTimer);
  SB_ADMIN.toastTimer = setTimeout(() => t.classList.add("hidden"), 12000);
}
function sbAdminToastGo() {
  const t = sbById("admin-toast");
  const go = t ? (t.dataset.go || "todo") : "todo";
  if (t) t.classList.add("hidden");
  switchMainView("admin");
  switchAdminTab(go);
}

// Rubrique « À traiter » : demandes de Pass en attente + résumé des messages non lus.
function sbRenderAdminTodo() {
  const live = sbById("admin-live"), box = sbById("admin-todo-list"), chats = sbById("admin-todo-chats");
  if (!box || !chats) return;
  const hh = SB_ADMIN.lastCheck ? SB_ADMIN.lastCheck.toTimeString().slice(0, 8) : "…";
  if (live) live.textContent = `🟢 Surveillance active : le site vérifie toutes les 10 secondes (dernière vérification à ${hh}). Garde cette page ouverte pour être prévenu tout de suite d'une nouvelle demande.`;
  const pend = allTransactions.filter(t => t.rawStatus === "pending");
  box.innerHTML = pend.length ? pend.map(t => {
    const st = allStudents.find(x => x.id === t.userId) || {};
    const tel = String(t.payerPhone || "").replace(/[^0-9+]/g, "");
    return `<article class="todo-card">
      <div class="todo-top"><strong>${esc(t.studentName)}</strong><span class="todo-ago">${esc(sbAgo(t.createdAt))}</span></div>
      <div class="todo-meta">
        ${st.serie ? `<span class="tag-serie">${esc(st.serie)}</span> • ${esc(st.city || "Mali")}${st.school ? " • " + esc(st.school) : ""}<br>` : ""}
        Moyen : <strong>${esc(t.operator)}</strong> • Numéro payeur : ${tel ? `<a href="tel:${esc(tel)}">${esc(t.payerPhone)}</a>` : "—"}<br>
        Montant : <strong>${Number(t.amount).toLocaleString("fr-FR")} FCFA</strong> • Réf. ${esc(t.ref)} • ${esc(t.date)}
      </div>
      <div class="todo-actions">
        <button class="admin-btn-xs" data-id="${esc(t.id)}" onclick="sbAdminPayment(this.dataset.id, 'validate')">✅ Valider et activer le Pass</button>
        <button class="admin-btn-xs text-danger" data-id="${esc(t.id)}" onclick="sbAdminPayment(this.dataset.id, 'refuse')">✕ Refuser</button>
        <button class="admin-btn-xs" data-id="${esc(t.userId)}" onclick="sbAdminOpenChat(this.dataset.id)">💬 Écrire</button>
      </div></article>`;
  }).join("") : `<div class="todo-empty">Aucune demande en attente. Quand un candidat enverra une demande de Pass, elle apparaîtra ici.</div>`;
  const byUser = new Map();
  SB_ADMIN.unread.forEach(m => { const e = byUser.get(m.user_id) || { n: 0, last: m }; e.n++; byUser.set(m.user_id, e); });
  chats.innerHTML = byUser.size ? [...byUser].map(([uid, e]) => `<article class="todo-card chat">
      <div class="todo-top"><strong>${esc(sbStudentName(uid))}</strong><span class="todo-ago">${esc(sbAgo(e.last.created_at))}</span></div>
      <div class="todo-meta">${e.n} message${e.n > 1 ? "s" : ""} non lu${e.n > 1 ? "s" : ""} : « ${esc(String(e.last.body).slice(0, 110))}${String(e.last.body).length > 110 ? "…" : ""} »</div>
      <div class="todo-actions"><button class="admin-btn-xs" data-id="${esc(uid)}" onclick="sbAdminOpenChat(this.dataset.id)">💬 Lire et répondre</button></div></article>`).join("")
    : `<div class="todo-empty">Aucun message non lu.</div>`;
}

// Rubrique « Discussions »
async function sbAdminLoadThreads() {
  SB_ADMIN.rows = await sbGet("messages", "select=id,user_id,sender,body,created_at,read_at&sender=in.(student,admin)&order=created_at.desc&limit=500");
}

async function sbAdminRefreshChats() {
  await sbAdminLoadThreads();
  sbRenderAdminChats();
}

// v91 : initiales pour la pastille ronde (jamais plus de deux lettres)
const SB_NO_NAME = "Nom non renseigné"; // v103
function sbInitials(name) {
  const w = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (!w.length || String(name).trim() === SB_NO_NAME) return "?";
  return ((w[0][0] || "") + (w.length > 1 ? (w[w.length - 1][0] || "") : "")).toUpperCase();
}

// Une demande de contenu : première ligne « 📩 Demande · Type · Série · Matière », puis le texte de l'élève.
function sbChatPreview(m) {
  const body = String(m.body || "");
  const mine = m.sender === "admin";
  if (!mine && body.startsWith(SB_NEED_PREFIX)) {
    const parts = body.split("\n");
    const head = parts[0].slice(SB_NEED_PREFIX.length).replace(/^[\s·]+/, "");
    return { need: true, tag: head, text: parts.slice(1).join(" ").replace(/\s+/g, " ").trim() };
  }
  return { need: false, tag: "", text: (mine ? "Toi : " : "") + body.replace(/\s+/g, " ").trim() };
}

function sbRenderAdminChats() {
  const panel = sbById("admin-tab-chat"), list = sbById("admin-chat-list"), th = sbById("admin-chat-thread"), fl = sbById("admin-chat-filters");
  if (!list || !th) return;
  const open = SB_ADMIN.openUser;
  if (panel) panel.classList.toggle("chat-open", !!open);
  th.classList.toggle("hidden", !open);
  const groups = new Map();
  SB_ADMIN.rows.forEach(m => {
    const g = groups.get(m.user_id) || { last: m, unread: 0, need: false };
    if (m.sender === "student" && !m.read_at) g.unread++;
    if (m.sender === "student" && String(m.body || "").startsWith(SB_NEED_PREFIX)) g.need = true;
    groups.set(m.user_id, g);
  });
  const all = [...groups];
  const nUnread = all.filter(([, g]) => g.unread > 0).length, nNeed = all.filter(([, g]) => g.need).length;
  const f = SB_ADMIN.chatFilter || "all";
  if (fl) {
    const chip = (k, label, n) => `<button type="button" class="adm-chip${f === k ? " active" : ""}" aria-pressed="${f === k}" data-f="${k}" onclick="sbAdminChatFilter(this.dataset.f)">${label}<span>${n}</span></button>`;
    fl.innerHTML = chip("all", "Toutes", all.length) + chip("unread", "Non lues", nUnread) + chip("need", "Demandes", nNeed);
  }
  const shown = all.filter(([, g]) => f === "unread" ? g.unread > 0 : f === "need" ? g.need : true);
  list.innerHTML = sbNeedStatsHtml(SB_ADMIN.rows) + (shown.length ? shown.map(([uid, g]) => {
    const st = allStudents.find(x => x.id === uid) || {};
    const pv = sbChatPreview(g.last);
    return `
    <button class="chat-row${g.unread ? " unread" : ""}${uid === open ? " active" : ""}" data-id="${esc(uid)}" onclick="sbAdminOpenChat(this.dataset.id)">
      <span class="chat-av" aria-hidden="true">${esc(sbInitials(sbStudentName(uid)))}</span>
      <span class="chat-row-body">
        <span class="chat-row-top"><strong class="chat-name">${esc(sbStudentName(uid))}</strong><time>${esc(sbMsgDate(g.last.created_at))}</time></span>
        <span class="chat-row-meta">${st.serie ? `<span class="tag-serie">${esc(st.serie)}</span>` : ""}${pv.need ? `<span class="chat-tag">📩 ${esc(pv.tag)}</span>` : ""}</span>
        <span class="chat-prev">${esc(pv.text)}</span>
      </span>
      ${g.unread ? `<span class="msg-badge">${g.unread}</span>` : ""}
    </button>`;
  }).join("") : `<div class="todo-empty">${all.length ? "Aucune discussion dans ce filtre." : "Aucune discussion pour le moment. Quand un candidat écrira à l'administration, sa discussion apparaîtra ici."}</div>`);
  if (open) sbRenderThread();
}

function sbAdminChatFilter(k) {
  SB_ADMIN.chatFilter = k;
  sbRenderAdminChats();
}

const SB_QUICK_REPLIES = [
  ["Merci", "Bonjour, merci pour ton message. Nous le traitons et revenons vers toi."],
  ["Pass activé", "Ton Pass est activé. Bonne révision !"],
  ["Demande reçue", "Ta demande est bien reçue. Nous regardons ce que nous pouvons ajouter et nous te répondons ici."]
];
function sbAdminQuick(i) {
  const ta = sbById("admin-reply-text");
  if (!ta || !SB_QUICK_REPLIES[i]) return;
  const t = SB_QUICK_REPLIES[i][1];
  ta.value = ta.value.trim() ? ta.value.trim() + "\n" + t : t;
  ta.focus();
}

function sbRenderThread() {
  const th = sbById("admin-chat-thread");
  const uid = SB_ADMIN.openUser;
  const s = allStudents.find(x => x.id === uid) || {};
  const msgs = SB_ADMIN.rows.filter(m => m.user_id === uid).slice().reverse();
  if (!sbById("admin-thread-msgs")) {
    const pr = (typeof presenceOf === "function") ? presenceOf(s) : null;
    th.innerHTML = `<div class="chat-thread-head">
        <button class="admin-btn-xs chat-back" onclick="sbAdminCloseChat()">← Retour</button>
        <span class="chat-av" aria-hidden="true">${esc(sbInitials(s.name))}</span>
        <div class="chat-thread-id">
          <strong>${esc(s.name || "Candidat")}</strong>
          <span>${s.serie ? `<span class="tag-serie">${esc(s.serie)}</span> • ` : ""}${s.hasPass ? "Pass actif" : "Sans Pass"}${pr ? ` • ${pr.online ? "en ligne" : esc(pr.text)}` : ""}</span>
        </div>
        ${s.id ? `<button class="admin-btn-xs" data-id="${esc(s.id)}" onclick="viewStudentDetail(this.dataset.id)">👁️ Fiche</button>` : ""}
      </div>
      <div id="admin-thread-msgs" class="chat-msgs"></div>
      <div class="chat-reply">
        <div class="adm-chips adm-quick-replies" role="group" aria-label="Réponses rapides">${SB_QUICK_REPLIES.map((q, i) => `<button type="button" class="adm-chip" onclick="sbAdminQuick(${i})">${esc(q[0])}</button>`).join("")}</div>
        <textarea id="admin-reply-text" maxlength="1000" rows="2" placeholder="Ta réponse au candidat…"></textarea>
        <button class="msg-send" onclick="sbAdminReply()">Envoyer</button>
      </div>`;
  }
  const box = sbById("admin-thread-msgs");
  const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 40;
  box.innerHTML = msgs.map(m => `<div class="chat-bubble ${m.sender === "admin" ? "me" : "them"}">${esc(m.body)}<time>${esc(sbMsgDate(m.created_at))}</time></div>`).join("")
    || `<div class="todo-empty">Pas encore de message. Écris le premier ci-dessous.</div>`;
  if (atBottom) box.scrollTop = box.scrollHeight;
  sbAdminMarkRead(uid);
}

async function sbAdminMarkRead(uid) {
  const unread = SB_ADMIN.rows.filter(m => m.user_id === uid && m.sender === "student" && !m.read_at);
  if (!unread.length) return;
  const now = new Date().toISOString();
  try {
    await sbPatch("messages", `user_id=eq.${uid}&sender=eq.student&read_at=is.null`, { read_at: now });
    unread.forEach(m => { m.read_at = now; });
    SB_ADMIN.unread = SB_ADMIN.unread.filter(m => m.user_id !== uid);
    sbAdminBadges(); sbRenderAdminTodo();
  } catch (e) { /* on réessaiera */ }
}

async function sbAdminOpenChat(uid) {
  SB_ADMIN.openUser = uid;
  const th = sbById("admin-chat-thread"); if (th) th.innerHTML = "";
  switchMainView("admin");
  switchAdminTab("chat");
  try { await sbAdminLoadThreads(); } catch (e) { alert(sbAuthMessage(e)); }
  sbRenderAdminChats();
}

function sbAdminCloseChat() {
  SB_ADMIN.openUser = null;
  const th = sbById("admin-chat-thread"); if (th) th.innerHTML = "";
  sbRenderAdminChats();
}

async function sbAdminReply() {
  const ta = sbById("admin-reply-text");
  const body = ta ? ta.value.trim() : "";
  const uid = SB_ADMIN.openUser;
  if (!body || !uid) return;
  try {
    await sbInsert("messages", { user_id: uid, kind: "info", sender: "admin", title: "Message de MON BAC", body: body.slice(0, 1000) });
    ta.value = "";
    await sbAdminLoadThreads();
    sbRenderThread();
    const box = sbById("admin-thread-msgs"); if (box) box.scrollTop = box.scrollHeight;
  } catch (err) { alert(sbAuthMessage(err)); }
}

async function sbSaveTerms() {
  if (!currentUser || currentUser.isAdmin || !SB.session) return;
  try { await sbPatch("profiles", `id=eq.${currentUser.id}`, { terms_version: currentUser.termsVersion, terms_accepted_at: currentUser.termsAcceptedAt }); } catch (e) { /* on redemandera à la prochaine connexion */ }
}

// ---------- Sujets ajoutés par l'admin ----------
async function sbAdminAddContent(v) {
  const uploaded = { sujets: [], corriges: [] };
  try {
    const up = async (bucket, list, tag) => {
      const metas = [];
      let n = 0;
      for (const f of list) {
        n += 1;
        const path = `custom/${v.id}/${tag}${n}-${sbSafeName(f.name)}`;
        await sbUpload(bucket, path, f);
        uploaded[bucket].push(path);
        metas.push({ path, name: f.name, type: f.type || "", size: f.size });
      }
      return metas;
    };
    const files = await up("sujets", v.fileList, "s");
    const filesSolution = await up("corriges", v.solFileList, "c");
    const row = {
      id: v.id, category: v.category, kind: v.kind, serie: v.serie, subject: v.subject, year: v.year || null,
      term: v.term >= 1 && v.term <= 3 ? v.term : null, title: v.title, summary: v.summary,
      statement: v.statement || null, coef: v.coef >= 1 && v.coef <= 8 ? v.coef : null, duration: v.duration || null,
      files, has_solution: !!(v.solution || filesSolution.length), published: true
    };
    await sbInsert("documents", row);
    if (v.solution || filesSolution.length) {
      await sbInsert("document_solutions", { document_id: v.id, body: v.solution || null, files: filesSolution });
    }
    const item = sbRowToItem(row);
    if (v.solution) item.solution = v.solution;
    if (filesSolution.length) item.filesSolution = filesSolution.map(sbFileMeta);
    return item;
  } catch (err) {
    await sbRemoveFiles("sujets", uploaded.sujets).catch(() => {});
    await sbRemoveFiles("corriges", uploaded.corriges).catch(() => {});
    throw err;
  }
}

async function sbAdminDeleteItem(item) {
  await sbRemoveFiles("sujets", (item.files || []).map(m => m.path || m.key));
  // v80 : les fichiers du corrigé sont relus en base (le corrigé n'est plus forcément chargé sur l'appareil).
  let solFiles = item.filesSolution || [];
  try {
    const rows = await sbGet("document_solutions", `select=files&document_id=eq.${encodeURIComponent(item.id)}`);
    if (rows && rows[0] && Array.isArray(rows[0].files)) solFiles = rows[0].files.map(sbFileMeta);
  } catch (e) { /* on garde ce que l'appareil connaît */ }
  await sbRemoveFiles("corriges", solFiles.map(m => m.path || m.key));
  await sbDelete("documents", `id=eq.${encodeURIComponent(item.id)}`);
}

// Affichage des fichiers de l'admin (PDF, photos, Word) par liens temporaires.
async function sbFilesHtml(metas, session, bucket) {
  const parts = [];
  for (const m of metas) {
    const kind = fileKind(m);
    if (kind === "pdf") {
      // v82 : le PDF s'ouvre dans le lecteur du site (lien « sb: » ; aucune adresse de fichier n'est écrite dans la page, aucun lien à demander)
      if (session !== viewerSession) return null;
      parts.push(`<div class="file-item"><a class="btn-link-big" href="sb:${esc(bucket)}/${esc(m.path || m.key)}" data-pdf="1" rel="noopener">Ouvrir le PDF 📄</a><p class="link-note">${esc(m.name)}</p></div>`);
      continue;
    }
    let url = "";
    try { url = await sbSignedUrl(bucket, m.path || m.key); } catch (err) { url = ""; }
    if (session !== viewerSession) return null;
    if (!url) { parts.push(`<div class="file-item"><p class="link-note">« ${esc(m.name)} » n'est pas disponible pour ton compte.</p></div>`); continue; }
    const ext = extOf(m.name);
    if (kind === "image" && INLINE_IMAGE_EXT.includes(ext)) {
      parts.push(`<figure class="file-item"><img src="${esc(url)}" alt="${esc(m.name)}" loading="lazy"><figcaption><a href="${esc(url)}" target="_blank" rel="noopener">Ouvrir la photo en grand</a></figcaption></figure>`);
    } else {
      const what = kind === "word" ? "le document Word" : "la photo";
      parts.push(`<div class="file-item"><a class="btn-link-big" href="${esc(url)}" target="_blank" rel="noopener">Télécharger ${what} ⬇</a><p class="link-note">${esc(m.name)}</p></div>`);
    }
  }
  return { html: parts.join(""), pdfs: parts.length };
}
