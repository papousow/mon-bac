// ==================== LOGIQUE PRINCIPALE MON BAC ====================

// ==================== ACCÈS ADMIN (empreintes, voir ADMIN_AUTH dans data.js) ====================
function hexToBytes(h) {
  const out = new Uint8Array(h.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(h.substr(i * 2, 2), 16);
  return out;
}
function bytesToHex(b) {
  return Array.from(b, x => x.toString(16).padStart(2, "0")).join("");
}

// PBKDF2-HMAC-SHA256 en JavaScript pur : sert de secours quand le navigateur n'offre pas crypto.subtle
// (par exemple une page ouverte en http sans cadenas). Donne le même résultat que la version native.
const SHA256_K = new Uint32Array([
  0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
  0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
  0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
  0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2
]);
function sha256Compress(state, w) {
  const W = sha256Compress.W || (sha256Compress.W = new Uint32Array(64));
  for (let i = 0; i < 16; i++) W[i] = w[i];
  for (let i = 16; i < 64; i++) {
    const a = W[i - 15], b = W[i - 2];
    const s0 = ((a >>> 7) | (a << 25)) ^ ((a >>> 18) | (a << 14)) ^ (a >>> 3);
    const s1 = ((b >>> 17) | (b << 15)) ^ ((b >>> 19) | (b << 13)) ^ (b >>> 10);
    W[i] = (W[i - 16] + s0 + W[i - 7] + s1) | 0;
  }
  let a = state[0], b = state[1], c = state[2], d = state[3], e = state[4], f = state[5], g = state[6], h = state[7];
  for (let i = 0; i < 64; i++) {
    const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
    const ch = (e & f) ^ (~e & g);
    const t1 = (h + S1 + ch + SHA256_K[i] + W[i]) | 0;
    const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
    const maj = (a & b) ^ (a & c) ^ (b & c);
    const t2 = (S0 + maj) | 0;
    h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
  }
  state[0] = (state[0] + a) | 0; state[1] = (state[1] + b) | 0; state[2] = (state[2] + c) | 0; state[3] = (state[3] + d) | 0;
  state[4] = (state[4] + e) | 0; state[5] = (state[5] + f) | 0; state[6] = (state[6] + g) | 0; state[7] = (state[7] + h) | 0;
}
const SHA256_INIT = [0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];
function sha256Bytes(msg) {
  const len = msg.length;
  const total = ((len + 9 + 63) >> 6) << 6;
  const buf = new Uint8Array(total);
  buf.set(msg); buf[len] = 0x80;
  const dv = new DataView(buf.buffer);
  dv.setUint32(total - 8, Math.floor((len * 8) / 4294967296));
  dv.setUint32(total - 4, (len * 8) >>> 0);
  const st = Int32Array.from(SHA256_INIT), w = new Uint32Array(16);
  for (let o = 0; o < total; o += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(o + i * 4);
    sha256Compress(st, w);
  }
  const out = new Uint8Array(32), odv = new DataView(out.buffer);
  for (let i = 0; i < 8; i++) odv.setUint32(i * 4, st[i] >>> 0);
  return out;
}
function pbkdf2SoftSha256(passBytes, salt, iterations) {
  let key = passBytes;
  if (key.length > 64) key = sha256Bytes(key);
  const ipad = new Uint8Array(64).fill(0x36), opad = new Uint8Array(64).fill(0x5c);
  for (let i = 0; i < key.length; i++) { ipad[i] ^= key[i]; opad[i] ^= key[i]; }
  const w = new Uint32Array(16);
  const midState = (pad) => {
    const st = Int32Array.from(SHA256_INIT), dv = new DataView(pad.buffer);
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(i * 4);
    sha256Compress(st, w);
    return st;
  };
  const inner0 = midState(ipad), outer0 = midState(opad);
  // une itération = deux compressions (bloc de 32 octets + remplissage), avec les états de départ précalculés
  const hmac32 = (data32) => {
    const blk = new Uint32Array(16);
    for (let i = 0; i < 8; i++) blk[i] = data32[i];
    blk[8] = 0x80000000; blk[15] = (64 + 32) * 8;
    const si = Int32Array.from(inner0);
    sha256Compress(si, blk);
    for (let i = 0; i < 8; i++) blk[i] = si[i] >>> 0;
    blk[8] = 0x80000000; for (let i = 9; i < 15; i++) blk[i] = 0; blk[15] = (64 + 32) * 8;
    const so = Int32Array.from(outer0);
    sha256Compress(so, blk);
    const res = new Uint32Array(8);
    for (let i = 0; i < 8; i++) res[i] = so[i] >>> 0;
    return res;
  };
  // premier bloc : HMAC(mot de passe, sel || 00000001)
  const first = new Uint8Array(salt.length + 4);
  first.set(salt); first[first.length - 1] = 1;
  const hmacBytes = (padState, data) => {
    const len = data.length + 64;
    const total = ((len + 9 + 63) >> 6) << 6;
    const buf = new Uint8Array(total - 64);
    buf.set(data); buf[data.length] = 0x80;
    const dv = new DataView(buf.buffer);
    dv.setUint32(buf.length - 8, Math.floor((len * 8) / 4294967296));
    dv.setUint32(buf.length - 4, (len * 8) >>> 0);
    const st = Int32Array.from(padState), ww = new Uint32Array(16);
    for (let o = 0; o < buf.length; o += 64) {
      for (let i = 0; i < 16; i++) ww[i] = dv.getUint32(o + i * 4);
      sha256Compress(st, ww);
    }
    const out = new Uint32Array(8);
    for (let i = 0; i < 8; i++) out[i] = st[i] >>> 0;
    return out;
  };
  const innerHash = hmacBytes(inner0, first);
  const blk = new Uint32Array(16);
  for (let i = 0; i < 8; i++) blk[i] = innerHash[i];
  blk[8] = 0x80000000; blk[15] = (64 + 32) * 8;
  const so = Int32Array.from(outer0);
  sha256Compress(so, blk);
  let u = new Uint32Array(8);
  for (let i = 0; i < 8; i++) u[i] = so[i] >>> 0;
  const t = Uint32Array.from(u);
  for (let n = 1; n < iterations; n++) {
    u = hmac32(u);
    for (let i = 0; i < 8; i++) t[i] ^= u[i];
  }
  const out = new Uint8Array(32), odv = new DataView(out.buffer);
  for (let i = 0; i < 8; i++) odv.setUint32(i * 4, t[i]);
  return out;
}
async function pbkdf2Hex(text, saltHex, iterations) {
  const pass = new TextEncoder().encode(text), salt = hexToBytes(saltHex);
  if (window.crypto && crypto.subtle && crypto.subtle.deriveBits) {
    try {
      const key = await crypto.subtle.importKey("raw", pass, "PBKDF2", false, ["deriveBits"]);
      const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, key, 256);
      return bytesToHex(new Uint8Array(bits));
    } catch (e) { /* on retombe sur la version JavaScript */ }
  }
  await new Promise(r => setTimeout(r, 0));
  return bytesToHex(pbkdf2SoftSha256(pass, salt, iterations));
}
function sameHex(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
// L'identifiant saisi est-il celui de l'administrateur ?
async function isAdminId(id) {
  const h = await pbkdf2Hex(id.trim().toLowerCase(), ADMIN_AUTH.idSalt, ADMIN_AUTH.idIter);
  return sameHex(h, ADMIN_AUTH.idHash);
}
// Identifiant + mot de passe corrects ?
async function checkAdminLogin(id, password) {
  const h = await pbkdf2Hex(id.trim().toLowerCase() + "\n" + password, ADMIN_AUTH.pwSalt, ADMIN_AUTH.pwIter);
  return sameHex(h, ADMIN_AUTH.pwHash);
}

let currentUser = null;
let allAnnales = [];
let allExercises = [];
let allStudents = [];
let allTransactions = [];
let favorites = [];
let completed = [];

let currentExerciseSerie = "TSECO";
let currentExerciseSubject = "ALL";
let currentViewerItem = null;
let timerInterval = null;
let timerSeconds = 10800; // 3h
let timerRunning = false;

// ==================== INITIALISATION ====================
document.addEventListener("DOMContentLoaded", () => {
  renderAnnonceBars();
  loadStorage();
  initAuthCanvas();
  initAuthTabs();
  initSerieTiles();
  initPlaceSuggestions();
  initPaymentMethodStyling();
  initDrawer();

  // Mode serveur (Supabase) : la session et les données viennent du serveur, pas du navigateur.
  if (SB.on) { sbBoot(); return; }
  document.documentElement.classList.remove("sb-restoring");

  const savedUser = localStorage.getItem("monbac_current_user");
  if (savedUser) {
    currentUser = JSON.parse(savedUser);
    enterApp();
  } else {
    // Safari peut remettre d'anciennes saisies après le chargement : on vide les formulaires deux fois.
    resetAuthForms();
    setTimeout(() => { if (!currentUser) resetAuthForms(); }, 400);
  }
});

function loadStorage() {
  if (SB.on) {
    // Mode serveur : le catalogue, les comptes et les paiements ne sont pas gardés dans le navigateur.
    allAnnales = []; allExercises = []; allStudents = []; allTransactions = [];
    favorites = JSON.parse(localStorage.getItem("monbac_favs")) || [];
    completed = JSON.parse(localStorage.getItem("monbac_done")) || [];
    return;
  }
  allAnnales = JSON.parse(localStorage.getItem("monbac_annales")) || [...INITIAL_ANNALES];
  allExercises = JSON.parse(localStorage.getItem("monbac_exercises")) || [...INITIAL_EXERCISES];
  allStudents = JSON.parse(localStorage.getItem("monbac_students")) || [...INITIAL_STUDENTS];
  allTransactions = JSON.parse(localStorage.getItem("monbac_transactions")) || [...INITIAL_TRANSACTIONS];
  favorites = JSON.parse(localStorage.getItem("monbac_favs")) || [];
  completed = JSON.parse(localStorage.getItem("monbac_done")) || [];
  purgeDemoAccounts();
  mergeCatalogue();
}

// Retire les faux élèves et faux paiements de démonstration déjà enregistrés dans le navigateur par les anciennes versions.
function purgeDemoAccounts() {
  if (typeof DEMO_STUDENT_IDS === "undefined") return;
  const nS = allStudents.length, nT = allTransactions.length;
  allStudents = allStudents.filter(s => !DEMO_STUDENT_IDS.includes(s.id));
  allTransactions = allTransactions.filter(t => !DEMO_TX_REFS.includes(t.ref));
  if (nS !== allStudents.length || nT !== allTransactions.length) {
    localStorage.setItem("monbac_students", JSON.stringify(allStudents));
    localStorage.setItem("monbac_transactions", JSON.stringify(allTransactions));
  }
}

// Ajoute (ou met à jour) les sujets de catalogue.js sans toucher aux sujets ajoutés par l'admin.
function mergeCatalogue() {
  if (typeof CATALOGUE === "undefined") return;
  if (typeof CATALOGUE_REMOVED !== "undefined" && CATALOGUE_REMOVED.length) {
    const nA = allAnnales.length, nE = allExercises.length;
    allAnnales = allAnnales.filter(i => !CATALOGUE_REMOVED.includes(i.id));
    allExercises = allExercises.filter(i => !CATALOGUE_REMOVED.includes(i.id));
    if (nA !== allAnnales.length || nE !== allExercises.length) saveStorage();
  }
  const byId = new Map([...allAnnales, ...allExercises].map(i => [i.id, i]));
  let changed = false;
  CATALOGUE.forEach(c => {
    const have = byId.get(c.id);
    if (have) {
      const merged = { ...have, ...c };
      if (!("link" in c)) delete merged.link; // adresse d'origine retirée du catalogue : le sujet est hébergé sur MON BAC
      if (JSON.stringify(have) !== JSON.stringify(merged)) {
        Object.keys(have).forEach(k => delete have[k]);
        Object.assign(have, merged);
        changed = true;
      }
      return;
    }
    (c.category === "annale" ? allAnnales : allExercises).push({ ...c });
    changed = true;
  });
  if (changed) saveStorage();
}

function saveStorage() {
  if (SB.on) {
    localStorage.setItem("monbac_favs", JSON.stringify(favorites));
    localStorage.setItem("monbac_done", JSON.stringify(completed));
    if (typeof sbProgressChanged === "function") sbProgressChanged(); // v90 : copie sur le compte
    return;
  }
  localStorage.setItem("monbac_annales", JSON.stringify(allAnnales));
  localStorage.setItem("monbac_exercises", JSON.stringify(allExercises));
  localStorage.setItem("monbac_students", JSON.stringify(allStudents));
  localStorage.setItem("monbac_transactions", JSON.stringify(allTransactions));
  localStorage.setItem("monbac_favs", JSON.stringify(favorites));
  localStorage.setItem("monbac_done", JSON.stringify(completed));
  if (currentUser) {
    localStorage.setItem("monbac_current_user", JSON.stringify(currentUser));
  }
}

// ==================== ANIMATION CANVAS PAGE DE CONNEXION ====================
function initAuthCanvas() {
  const canvas = document.getElementById("auth-canvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  let w, h;

  const symbols = [
    "∫ f(x)dx", "∑ Uₙ", "SYSCOHADA", "PIB = C+I+G", "lim x→∞",
    "E = mc²", "pH = pKa", "P(A|B)", "Δ = b²-4ac", "TSECO • TSE", "1 000 FCFA"
  ];

  const nodes = Array.from({ length: 28 }, (_, i) => ({
    x: Math.random() * window.innerWidth,
    y: Math.random() * window.innerHeight,
    vx: (Math.random() - 0.5) * 0.55,
    vy: (Math.random() - 0.5) * 0.55,
    label: i % 3 === 0 ? symbols[i % symbols.length] : null,
    r: i % 3 === 0 ? 3 : 2
  }));

  function resize() {
    w = canvas.width = window.innerWidth;
    h = canvas.height = window.innerHeight;
  }
  window.addEventListener("resize", resize);
  resize();

  function animate() {
    ctx.clearRect(0, 0, w, h);

    for (let i = 0; i < nodes.length; i++) {
      const a = nodes[i];
      a.x += a.vx;
      a.y += a.vy;
      if (a.x < 0 || a.x > w) a.vx *= -1;
      if (a.y < 0 || a.y > h) a.vy *= -1;

      for (let j = i + 1; j < nodes.length; j++) {
        const b = nodes[j];
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        if (dist < 145) {
          ctx.strokeStyle = `rgba(16, 185, 129, ${(1 - dist / 145) * 0.25})`;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }
      }

      ctx.fillStyle = a.label ? "#fbbf24" : "rgba(110, 231, 183, 0.7)";
      ctx.beginPath();
      ctx.arc(a.x, a.y, a.r, 0, Math.PI * 2);
      ctx.fill();

      if (a.label) {
        ctx.font = "600 12px 'Plus Jakarta Sans', sans-serif";
        ctx.fillStyle = "rgba(253, 230, 138, 0.52)";
        ctx.fillText(a.label, a.x + 8, a.y + 4);
      }
    }
    requestAnimationFrame(animate);
  }
  animate();
}

// ==================== AUTHENTIFICATION (ÉLÈVES, GOOGLE & ADMIN) ====================
// Affiche l'un des trois formulaires : inscription, connexion ou mot de passe oublié.
// Œil à côté des cases « mot de passe » : montre ou cache ce qui est tapé. Tout est recaché quand on change de formulaire.
function setPasswordVisible(btn, visible) {
  const input = document.getElementById(btn.dataset.pw);
  if (!input) return;
  input.type = visible ? "text" : "password";
  btn.setAttribute("aria-pressed", visible ? "true" : "false");
  btn.setAttribute("aria-label", visible ? "Cacher le mot de passe" : "Afficher le mot de passe");
  const use = btn.querySelector("use");
  if (use) use.setAttribute("href", visible ? "#i-eye-off" : "#i-eye");
}
function hideAllPasswords() { document.querySelectorAll(".pw-toggle").forEach(b => setPasswordVisible(b, false)); }
document.addEventListener("click", e => {
  const btn = e.target.closest ? e.target.closest(".pw-toggle") : null;
  if (!btn) return;
  const input = document.getElementById(btn.dataset.pw);
  setPasswordVisible(btn, !!input && input.type === "password");
});

function showAuthForm(name) {
  hideAllPasswords();
  const tabName = name === "register" ? "register" : "login";
  const indicator = document.getElementById("auth-tab-indicator");
  document.querySelectorAll(".auth-tab").forEach((t, idx) => {
    const on = t.dataset.tab === tabName;
    t.classList.toggle("active", on);
    if (on && indicator) indicator.style.transform = `translateX(${idx * 100}%)`;
  });
  document.getElementById("form-register").classList.toggle("hidden", name !== "register");
  document.getElementById("form-login").classList.toggle("hidden", name !== "login");
  document.getElementById("form-reset").classList.toggle("hidden", name !== "reset");
  const np = document.getElementById("form-newpass");
  if (np) np.classList.toggle("hidden", name !== "newpass");
  hideAuthAlert();
  if (SB.on && typeof sbCaptchaEnsure === "function") sbCaptchaEnsure(name);
}

// Vide les trois formulaires : rien de ce qu'un élève a tapé ne reste à l'écran.
function resetAuthForms() {
  ["form-register", "form-login", "form-reset", "form-newpass"].forEach(id => {
    const f = document.getElementById(id);
    if (f) f.reset();
  });
  hideAuthAlert();
  if (typeof sbGoogleIdle === "function") sbGoogleIdle();
}

function normText(v) {
  return String(v == null ? "" : v).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
}


// Suggestions « Ville » et « Lycée » du formulaire d'inscription (listes de data.js). Ce ne sont que des propositions : l'élève peut écrire autre chose.
function initPlaceSuggestions() {
  const dlV = document.getElementById("dl-villes");
  const dlL = document.getElementById("dl-lycees");
  if (!dlV || !dlL || typeof MALI_VILLES === "undefined") return;
  const fr = (a, b) => a.localeCompare(b, "fr");
  const villes = MALI_VILLES.slice().sort((a, b) => (a === "Bamako" ? -1 : b === "Bamako" ? 1 : fr(a, b)));
  villes.forEach(v => { const o = document.createElement("option"); o.value = v; dlV.appendChild(o); });
  // La carte « Complète ton profil » et la fenêtre Google ont chacune leur ville et leur lycée : la liste des lycées suit la ville écrite.
  const pairs = [["pc-city", "pc-school"], ["pf-city", "pf-school"]];
  const fill = (cityEl) => {
    const c = normText(cityEl.value);
    const known = MALI_LYCEES.filter(l => normText(l.v) === c);
    // Ville connue : ses lycées. Ville vide : tous. Autre ville : aucune proposition (l'élève écrit le nom).
    const list = c ? known : MALI_LYCEES;
    dlL.innerHTML = "";
    const opts = ["Candidat libre"].concat(list.map(l => l.n).sort(fr));
    opts.forEach(n => { const o = document.createElement("option"); o.value = n; dlL.appendChild(o); });
  };
  pairs.forEach(([cid]) => {
    const city = document.getElementById(cid);
    if (!city) return;
    city.addEventListener("input", () => fill(city));
    city.addEventListener("change", () => fill(city));
  });
  dlL.innerHTML = "";
  ["Candidat libre"].concat(MALI_LYCEES.map(l => l.n).sort(fr)).forEach(n => { const o = document.createElement("option"); o.value = n; dlL.appendChild(o); });
}

// v95 : choix de la série en tuiles de couleur (une touche). La liste #reg-serie reste dans le formulaire (cachée) : c'est elle qui porte la valeur lue à l'inscription.
function initSerieTiles() {
  const sel = document.getElementById("reg-serie");
  const box = document.getElementById("reg-serie-tiles");
  if (!sel || !box || box.dataset.ready) return;
  box.dataset.ready = "1";
  const sync = () => {
    box.querySelectorAll(".serie-tile").forEach(b => {
      const on = b.dataset.serie === sel.value;
      b.classList.toggle("on", on);
      b.setAttribute("aria-checked", on ? "true" : "false");
    });
  };
  Array.from(sel.options).forEach(o => {
    const court = { TSECO: "Économie", TSE: "Sc. exactes", TSEXP: "Expérim.", TSS: "Sc. sociales", TLL: "Lettres", TAL: "Arts & lettres", STG: "Gestion", STI: "Techn. indus.", "BAC-PRO": "Bac pro" };
    const b = document.createElement("button");
    b.type = "button";
    b.className = "serie-tile";
    b.setAttribute("role", "radio");
    b.setAttribute("aria-label", o.textContent.trim()); // le nom complet de la série reste lu par les lecteurs d'écran
    b.dataset.serie = o.value;
    const code = document.createElement("b"); code.textContent = o.value;
    const lab = document.createElement("span"); lab.textContent = court[o.value] || "";
    const chk = document.createElement("em"); chk.setAttribute("aria-hidden", "true");
    b.append(code, lab, chk);
    b.addEventListener("click", () => {
      if (sel.value !== o.value) { sel.value = o.value; sel.dispatchEvent(new Event("change", { bubbles: true })); }
      sync();
    });
    box.appendChild(b);
  });
  sel.addEventListener("change", sync);
  const form = document.getElementById("form-register");
  if (form) form.addEventListener("reset", () => setTimeout(sync, 0));
  sync();
  // La liste devient invisible (elle garde la valeur) : plus d'étiquette qui la cible, plus d'arrêt de tabulation dessus.
  const lbl = document.getElementById("reg-serie-label");
  if (lbl) lbl.removeAttribute("for");
  sel.tabIndex = -1;
  sel.setAttribute("aria-hidden", "true");
  const grp = box.closest(".serie-group");
  if (grp) grp.classList.add("has-tiles");
}

function initAuthTabs() {
  const formReg = document.getElementById("form-register");
  const formLog = document.getElementById("form-login");
  const formReset = document.getElementById("form-reset");

  document.querySelectorAll(".auth-tab").forEach(tab => {
    tab.addEventListener("click", () => showAuthForm(tab.dataset.tab));
  });

  // Quand le navigateur ressort la page de sa mémoire (retour arrière), on repart de formulaires vides.
  window.addEventListener("pageshow", (e) => {
    if (e.persisted && !currentUser) resetAuthForms();
  });

  // Bouton Google
  document.getElementById("btn-google-signin").addEventListener("click", () => {
    openModal("google-modal");
  });

  // Soumission Inscription
  // v88 : un seul envoi à la fois. Sur une connexion lente, un deuxième ou un troisième appui sur le bouton renvoyait le même e-mail au serveur (erreur de doublon). Pendant la création du compte, le bouton est grisé et les nouveaux envois sont ignorés. Le serveur coupe l'appel au bout de 20 s : le bouton se libère alors tout seul.
  let regBusy = false;
  formReg.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (regBusy) return;
    regBusy = true;
    const btn = formReg.querySelector('button[type="submit"]');
    const label = btn ? btn.textContent : "";
    if (btn) { btn.disabled = true; btn.textContent = "Création du compte…"; }
    try {
      await registerSubmit();
    } finally {
      regBusy = false;
      if (btn) { btn.disabled = false; btn.textContent = label; }
    }
  });
  async function registerSubmit() {
    // v62 : l'inscription ne demande plus que la série, l'e-mail et le mot de passe. Nom, ville, lycée et WhatsApp se complètent après la connexion (carte « Complète ton profil »).
    const serie = document.getElementById("reg-serie").value;
    const email = document.getElementById("reg-email").value.trim().toLowerCase();
    const password = document.getElementById("reg-password").value;
    // v104 : nom et prénoms demandés à l'inscription (espaces superflus retirés)
    const fullName = document.getElementById("reg-name").value.trim().replace(/\s+/g, " ");
    const name = fullName || shortLabel(email);
    const city = "";
    const school = "";

    if (SB.on) { await sbOnRegister({ serie, email, password, fullName }); return; }

    if (await isAdminId(email)) {
      showAuthAlert("Cet identifiant est réservé à l'administration.");
      return;
    }

    if (!document.getElementById("reg-terms").checked) {
      showAuthAlert("Pour créer votre compte, acceptez les conditions d'utilisation.");
      return;
    }

    const existing = allStudents.find(s => s.email.toLowerCase() === email);
    if (existing) {
      showAuthAlert("Un compte existe déjà avec cet e-mail. Connectez-vous via l'onglet Connexion.");
      return;
    }

    const newStudent = {
      id: "stu-" + Date.now(),
      name,
      email,
      password,
      serie,
      city,
      school,
      registeredAt: new Date().toISOString().slice(0, 10),
      hasPass: false,
      operator: "-",
      status: "ACTIVE",
      termsVersion: TERMS_VERSION,
      termsAcceptedAt: new Date().toISOString()
    };

    allStudents.unshift(newStudent);
    currentUser = { ...newStudent, isAdmin: false };
    saveStorage();
    resetAuthForms();
    enterApp();
  }

  // Soumission Connexion
  formLog.addEventListener("submit", async (e) => {
    e.preventDefault();
    const email = document.getElementById("login-email").value.trim().toLowerCase();
    const password = document.getElementById("login-password").value;

    if (SB.on) { await sbOnLogin(email, password); return; }

    // Vérification Admin exclusif
    if (await isAdminId(email)) {
      if (await checkAdminLogin(email, password)) {
        currentUser = {
          id: "admin-root",
          name: "Administrateur MON BAC",
          email,
          serie: "ADMIN",
          city: "Bamako",
          hasPass: true,
          isAdmin: true
        };
        saveStorage();
        resetAuthForms();
        enterApp();
      } else {
        showAuthAlert("Mot de passe Administrateur incorrect.");
      }
      return;
    }

    const found = allStudents.find(s => s.email.toLowerCase() === email);
    if (!found) {
      showAuthAlert("Aucun compte trouvé avec cet identifiant. Veuillez vous inscrire.");
      return;
    }
    if (found.status === "SUSPENDED") {
      showAuthAlert("Ce compte a été suspendu par l'administration MON BAC.");
      return;
    }
    if (!found.password) {
      showAuthAlert("Ce compte n'a pas encore de mot de passe. Appuie sur « Mot de passe oublié ? » pour en choisir un.");
      return;
    }
    if (found.password !== password) {
      showAuthAlert("Mot de passe incorrect. Tu peux le changer avec « Mot de passe oublié ? ».");
      return;
    }

    currentUser = { ...found, isAdmin: false };
    saveStorage();
    resetAuthForms();
    enterApp();
  });

  // Nouveau mot de passe, après le clic sur le lien reçu par e-mail (mode serveur).
  const formNew = document.getElementById("form-newpass");
  if (formNew) formNew.addEventListener("submit", async (e) => {
    e.preventDefault();
    await sbOnNewPassword(document.getElementById("np-password").value, document.getElementById("np-password2").value);
  });

  // Soumission « Mot de passe oublié » : l'identifiant et la ville de l'inscription prouvent que le compte est le tien.
  formReset.addEventListener("submit", async (e) => {
    e.preventDefault();
    const email = document.getElementById("reset-email").value.trim().toLowerCase();
    const city = document.getElementById("reset-city").value;
    const p1 = document.getElementById("reset-password").value;
    const p2 = document.getElementById("reset-password2").value;

    if (SB.on) { await sbOnReset(email); return; }

    if (await isAdminId(email)) {
      showAuthAlert("Le mot de passe de l'administration ne se change pas ici.");
      return;
    }
    const found = allStudents.find(s => s.email.toLowerCase() === email);
    if (!found) {
      showAuthAlert("Aucun compte trouvé avec cet identifiant.");
      return;
    }
    if (found.status === "SUSPENDED") {
      showAuthAlert("Ce compte a été suspendu par l'administration MON BAC.");
      return;
    }
    if (normText(found.city) !== normText(city)) {
      showAuthAlert("La ville ne correspond pas à celle de ton inscription.");
      return;
    }
    if (p1.length < 8) {
      showAuthAlert("Le nouveau mot de passe doit avoir au moins 8 caractères.");
      return;
    }
    if (p1 !== p2) {
      showAuthAlert("Les deux mots de passe ne sont pas identiques.");
      return;
    }

    found.password = p1;
    saveStorage();
    resetAuthForms();
    showAuthForm("login");
    document.getElementById("login-email").value = email;
    document.getElementById("login-password").focus();
    showAuthAlert("Mot de passe changé. Connecte-toi avec ton nouveau mot de passe.", true);
  });
}

function loginWithGoogleAccount(name, email, serie, city) {
  closeModal("google-modal");
  let student = allStudents.find(s => s.email.toLowerCase() === email.toLowerCase());
  if (!student) {
    student = {
      id: "stu-g-" + Date.now(),
      name,
      email,
      serie,
      city,
      registeredAt: new Date().toISOString().slice(0, 10),
      hasPass: false,
      operator: "-",
      status: "ACTIVE"
    };
    allStudents.unshift(student);
  }
  currentUser = { ...student, isAdmin: false };
  saveStorage();
  resetAuthForms();
  enterApp();
}

function showAuthAlert(msg, isSuccess = false) {
  const box = document.getElementById("auth-alert");
  const rs = document.getElementById("auth-resend");
  if (rs) rs.remove();
  box.textContent = msg;
  box.classList.remove("hidden", "success");
  if (isSuccess) box.classList.add("success");
  // v104 : sur téléphone le bouton est en bas et le message en haut : on le ramène à l'écran pour que l'élève le voie
  try { box.scrollIntoView({ block: "nearest", behavior: "smooth" }); } catch (e) { /* sans effet */ }
}

function hideAuthAlert() {
  const rs = document.getElementById("auth-resend");
  if (rs) rs.remove();
  document.getElementById("auth-alert").classList.add("hidden");
}

function enterApp() {
  document.getElementById("auth-gate").classList.add("hidden");
  document.getElementById("app-shell").classList.remove("hidden");
  window.scrollTo(0, 0); // on arrive en haut, même si l'écran de connexion était défilé

  updateTopbarUI();
  document.getElementById("filter-serie").value = homeDefaultSerie();
  document.getElementById("filter-subject").value = "ALL";
  document.getElementById("search-input").value = "";
  renderCatalog();
  renderExerciseSection();
  renderFavorites();

  if (currentUser.isAdmin) {
    const pcard = document.getElementById("profile-card"); if (pcard) pcard.classList.add("hidden");
    const ncard = document.getElementById("need-card"); if (ncard) ncard.classList.add("hidden");
    document.querySelectorAll(".admin-only").forEach(el => el.classList.remove("hidden"));
    renderAdminDashboard();
    switchMainView("admin");
  } else {
    document.querySelectorAll(".admin-only").forEach(el => el.classList.add("hidden"));
    if (currentUser.serie && SERIES_LIST.some(x => x.code === currentUser.serie)) {
      currentExerciseSerie = currentUser.serie;
      Object.values(rbState).forEach(x => { x.serie = currentUser.serie; });
      renderExerciseSection();
    }
    switchMainView("catalog");
    if (SB.on && typeof sbProfileCardRefresh === "function") sbProfileCardRefresh();
    // Compte créé avec Google : pas encore de série, de ville ni de lycée → on les demande d'abord.
    if (SB.on && !currentUser.serie) { sbProfileGateOpen(); return; }
    // Compte qui n'a pas encore accepté la version actuelle des conditions (ancien compte, connexion Google, mise à jour).
    if (currentUser.termsVersion !== TERMS_VERSION) {
      setTermsGate(true);
      openModal("terms-modal");
    }
  }
}

// ==================== CONDITIONS D'UTILISATION ====================
function renderTermsContact() {
  const el = document.getElementById("terms-contact");
  if (!el) return;
  const intro = "Pour toute question, demande de remboursement, suppression de compte ou signalement d'un contenu, écrivez-nous";
  el.textContent = "";
  const hasWa = !!(CONTACT && CONTACT.whatsapp);
  const hasMail = !!(CONTACT && CONTACT.email);
  if (!hasWa && !hasMail) {
    el.textContent = intro + " : les coordonnées de contact de MON BAC seront affichées ici.";
    return;
  }
  el.appendChild(document.createTextNode(intro + " — "));
  if (hasWa) {
    const a = document.createElement("a");
    a.textContent = "WhatsApp " + CONTACT.whatsapp;
    const digits = String(CONTACT.whatsappDigits || CONTACT.whatsapp).replace(/\D/g, "");
    a.href = "https://wa.me/" + digits;
    a.target = "_blank";
    a.rel = "noopener";
    el.appendChild(a);
  }
  if (hasWa && hasMail) el.appendChild(document.createTextNode(" • "));
  if (hasMail) {
    const m = document.createElement("a");
    m.textContent = CONTACT.email;
    m.href = "mailto:" + CONTACT.email;
    el.appendChild(m);
  }
  el.appendChild(document.createTextNode("."));
}

// Mode « porte » : la fenêtre ne se ferme que par « J'accepte » ou « Je refuse ».
function setTermsGate(on) {
  document.getElementById("terms-gate-bar").classList.toggle("hidden", !on);
  document.getElementById("terms-gate-note").classList.toggle("hidden", !on);
  document.getElementById("terms-close").classList.toggle("hidden", on);
}

function openTerms(e) {
  if (e && e.preventDefault) e.preventDefault();
  const gate = !document.getElementById("terms-gate-bar").classList.contains("hidden");
  setTermsGate(gate);
  renderTermsContact();
  openModal("terms-modal");
  document.getElementById("terms-body").scrollTop = 0;
}

function acceptTerms() {
  if (!currentUser || currentUser.isAdmin) { closeModal("terms-modal"); return; }
  const stamp = new Date().toISOString();
  currentUser.termsVersion = TERMS_VERSION;
  currentUser.termsAcceptedAt = stamp;
  const rec = allStudents.find(s => s.id === currentUser.id);
  if (rec) { rec.termsVersion = TERMS_VERSION; rec.termsAcceptedAt = stamp; }
  saveStorage();
  if (SB.on) sbSaveTerms();
  setTermsGate(false);
  closeModal("terms-modal");
}

function declineTerms() {
  setTermsGate(false);
  closeModal("terms-modal");
  logoutUser();
  showAuthAlert("Vous devez accepter les conditions d'utilisation pour utiliser MON BAC.");
}

// Bandeau d'annonces défilantes : une annonce n'est montrée que jusqu'à sa date de fin (ANNONCES dans data.js).
function activeAnnonces() {
  const list = typeof ANNONCES !== "undefined" && Array.isArray(ANNONCES) ? ANNONCES : [];
  const now = Date.now();
  return list.filter(x => x && x.texte && (!x.fin || now < Date.parse(x.fin)));
}
function renderAnnonceBars() {
  const items = activeAnnonces();
  const key = items.map(x => x.texte).join("|");
  let closed = false;
  try { closed = sessionStorage.getItem("monbac_annonce_off") === key; } catch (e) { /* stockage bloqué : on montre l'annonce */ }
  const show = items.length > 0 && !closed;
  const group = items.map(x => `<span class="announce-item">${esc(x.texte)}</span>`).join("");
  const chars = items.reduce((n, x) => n + x.texte.length, 0);
  document.querySelectorAll(".announce-bar").forEach(bar => {
    bar.hidden = !show;
    const track = bar.querySelector(".announce-track");
    if (!track) return;
    if (show) {
      track.innerHTML = `<span class="announce-group">${group}</span><span class="announce-group" aria-hidden="true">${group}</span>`;
      track.style.setProperty("--announce-dur", Math.max(16, Math.round(chars * 0.24)) + "s");
    } else {
      track.innerHTML = "";
    }
  });
  const gate = document.getElementById("auth-gate");
  if (gate) gate.classList.toggle("has-announce", show);
}
function closeAnnonce() {
  try { sessionStorage.setItem("monbac_annonce_off", activeAnnonces().map(x => x.texte).join("|")); } catch (e) { /* stockage bloqué */ }
  renderAnnonceBars();
}
// Compte sans nom (inscription courte, v62) : on montre le début de l'adresse e-mail à la place du nom.
function shortLabel(n) {
  const t = String(n || "").trim();
  const at = t.indexOf("@");
  return (at > 0 ? t.slice(0, at) : t).slice(0, 40);
}
function updateTopbarUI() {
  const label = shortLabel(currentUser.name) || "Élève";
  const initials = (label.split(/[\s._-]+/).filter(Boolean).map(p => p[0]).join("").slice(0, 2).toUpperCase()) || "É";
  document.getElementById("user-avatar-initials").textContent = initials;
  document.getElementById("user-display-name").textContent = label.split(/[\s._-]+/)[0] || label;
  document.getElementById("dd-name").textContent = shortLabel(currentUser.name) || currentUser.name;
  document.getElementById("dd-meta").textContent = currentUser.isAdmin
    ? "Super Administrateur • Accès Total"
    : `Série ${currentUser.serie} • ${currentUser.city || "Mali"}`;

  const upgradeBtn = document.getElementById("btn-upgrade-banner");
  const activeBadge = document.getElementById("badge-pass-active");

  if (currentUser.isAdmin) {
    upgradeBtn.classList.add("hidden");
    activeBadge.textContent = "🛡️ Mode Admin Total";
    activeBadge.classList.remove("hidden");
  } else if (currentUser.hasPass) {
    upgradeBtn.classList.add("hidden");
    activeBadge.textContent = "✅ Objectif BAC 2027 ouvert";
    activeBadge.classList.remove("hidden");
  } else {
    upgradeBtn.classList.remove("hidden");
    activeBadge.classList.add("hidden");
  }

  // Le même état dans le menu de gauche (nom, série, Pass).
  const setText = (id, t) => { const el = document.getElementById(id); if (el) el.textContent = t; };
  setText("drawer-avatar", initials);
  setText("drawer-name", label);
  setText("drawer-meta", document.getElementById("dd-meta").textContent);
  const dPass = document.getElementById("drawer-pass-btn");
  const dBadge = document.getElementById("drawer-pass-badge");
  if (dPass) dPass.classList.toggle("hidden", upgradeBtn.classList.contains("hidden"));
  if (dBadge) { dBadge.textContent = activeBadge.textContent; dBadge.classList.toggle("hidden", activeBadge.classList.contains("hidden")); }

  updateProgressStats();
}

// ==================== MENU À GAUCHE (bouton 3 traits) ====================
const DRAWER_QUERY = "(max-width: 900px)";
function drawerIsOpen() { return document.body.classList.contains("drawer-open"); }
function openDrawer() {
  if (!window.matchMedia(DRAWER_QUERY).matches || drawerIsOpen()) return;
  const dd = document.getElementById("user-dropdown"); if (dd) dd.classList.add("hidden");
  document.body.classList.add("drawer-open");
  const t = document.getElementById("menu-toggle");
  if (t) { t.setAttribute("aria-expanded", "true"); t.setAttribute("aria-label", "Fermer le menu"); }
  // Le focus entre dans le menu : tout de suite si possible, sinon à l'image suivante
  // (le tiroir vient juste de devenir visible, le navigateur refuse parfois le focus dans la même image).
  const focusIn = () => {
    const first = document.querySelector("#student-nav .nav-btn.active") || document.querySelector("#student-nav .drawer-close");
    if (first) { try { first.focus({ preventScroll: true }); } catch (e) { first.focus(); } }
  };
  focusIn();
  if (!document.activeElement || !document.activeElement.closest("#student-nav")) {
    requestAnimationFrame(() => { if (drawerIsOpen()) focusIn(); });
  }
}
// refocus = true : le focus revient sur le bouton 3 traits (fermeture au clavier ou par la croix)
function closeDrawer(refocus) {
  if (!drawerIsOpen()) return;
  document.body.classList.remove("drawer-open");
  const t = document.getElementById("menu-toggle");
  if (t) {
    t.setAttribute("aria-expanded", "false"); t.setAttribute("aria-label", "Ouvrir le menu");
    if (refocus !== false) { try { t.focus({ preventScroll: true }); } catch (e) { t.focus(); } }
  }
}
function toggleDrawer() { if (drawerIsOpen()) closeDrawer(); else openDrawer(); }
// Un point doré sur le bouton quand il y a quelque chose à voir dans le menu (messages, paiements à traiter).
function refreshMenuDot() {
  // « Mon espace » ne s'affiche que s'il y a au moins une entrée dessous (messagerie, administration).
  const space = document.getElementById("drawer-label-space");
  if (space) {
    const any = ["nav-parcours", "nav-messages"].map(id => document.getElementById(id)).concat([...document.querySelectorAll("#student-nav .admin-only")])
      .some(b => b && !b.classList.contains("hidden"));
    space.classList.toggle("hidden", !any);
  }
  // « Mon parcours » est pour les élèves : l'administrateur ne le voit pas.
  const np = document.getElementById("nav-parcours");
  if (np) np.classList.toggle("hidden", !!(currentUser && currentUser.isAdmin));
  const dot = document.getElementById("menu-dot"); if (!dot) return;
  const seen = ["msg-badge", "admin-nav-badge"].some(id => {
    const b = document.getElementById(id); return b && !b.classList.contains("hidden") && b.textContent.trim() !== "" && b.textContent.trim() !== "0";
  });
  dot.classList.toggle("hidden", !seen);
  const t = document.getElementById("menu-toggle");
  if (t && !drawerIsOpen()) t.setAttribute("aria-label", seen ? "Ouvrir le menu (il y a du nouveau)" : "Ouvrir le menu");
}
function initDrawer() {
  document.addEventListener("keydown", (e) => {
    if (!drawerIsOpen()) return;
    if (e.key === "Escape") { closeDrawer(); return; }
    if (e.key !== "Tab") return;
    // Le focus reste dans le menu tant qu'il est ouvert.
    const items = [...document.querySelectorAll("#student-nav button")].filter(b => b.offsetParent !== null || b === document.activeElement);
    if (!items.length) return;
    const first = items[0], last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    else if (!items.includes(document.activeElement)) { e.preventDefault(); first.focus(); }
  });
  const mq = window.matchMedia(DRAWER_QUERY);
  const onChange = () => { if (!mq.matches) closeDrawer(false); };
  if (mq.addEventListener) mq.addEventListener("change", onChange); else if (mq.addListener) mq.addListener(onChange);
  const nav = document.getElementById("student-nav");
  if (nav && window.MutationObserver) {
    new MutationObserver(refreshMenuDot).observe(nav, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["class"] });
  }
  refreshMenuDot();
}

function toggleUserDropdown() {
  const dd = document.getElementById("user-dropdown");
  dd.classList.toggle("hidden");
  if (!dd.classList.contains("hidden")) {
    // v74 : la liste ne dépasse jamais le bas de la fenêtre ; elle défile à l'intérieur (« Se déconnecter » reste atteignable)
    dd.style.maxHeight = "";
    dd.style.maxHeight = Math.max(160, Math.floor(window.innerHeight - dd.getBoundingClientRect().top - 12)) + "px";
  }
}

function toggleDemoPass() {
  if (SB.on || currentUser.isAdmin) return;
  currentUser.hasPass = !currentUser.hasPass;
  const idx = allStudents.findIndex(s => s.id === currentUser.id);
  if (idx !== -1) allStudents[idx].hasPass = currentUser.hasPass;
  saveStorage();
  updateTopbarUI();
  renderCatalog();
  renderExerciseSection();
  toggleUserDropdown();
}

function logoutUser() {
  closeDrawer(false);
  closeAnyViewer();
  if (SB.on) sbSignOut();
  localStorage.removeItem("monbac_current_user");
  currentUser = null;
  document.getElementById("user-dropdown").classList.add("hidden");
  document.getElementById("app-shell").classList.add("hidden");
  document.getElementById("auth-gate").classList.remove("hidden");
  resetAuthForms();
  showAuthForm("register");
}

// ==================== NAVIGATION PRINCIPALE ====================
function switchMainView(viewName) {
  // v68 : « Objectif BAC 2027 » reste visible partout, mais sans Pass payé on n'y entre pas : un appui ouvre la fenêtre de paiement.
  if (viewName === "bac2027" && typeof bac27NeedsPass === "function" && bac27NeedsPass()) { bac27AskPass(); return; }
  const fromMenu = drawerIsOpen();
  const bac27View = document.getElementById("view-bac2027");
  const wasBac27 = !!bac27View && !bac27View.classList.contains("hidden");
  closeDrawer(false);
  document.querySelectorAll(".main-section").forEach(sec => sec.classList.add("hidden"));
  document.querySelectorAll(".nav-btn").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.view === viewName);
  });
  if (fromMenu) window.scrollTo(0, 0); // choix fait dans le menu : on arrive en haut de la rubrique

  const target = document.getElementById("view-" + viewName);
  if (target) target.classList.remove("hidden");

  if (RUBRIQUES[viewName]) renderRubrique(viewName);
  if (viewName === "favorites") renderFavorites();
  if (viewName === "bac2027") {
    // On arrive depuis une autre rubrique (ou depuis le menu) : on repart de la liste des matières.
    if ((!wasBac27 || fromMenu) && typeof BAC27 !== "undefined") BAC27.sel = null;
    renderBac27();
  }
  if (viewName === "parcours") renderParcours();
  if (SB.on && viewName !== "messages") SB.highlight = null;
  if (viewName === "messages" && SB.on) { sbRenderMessages(); sbLoadMessages().catch(() => {}); }
  if (viewName === "admin" && currentUser && currentUser.isAdmin) renderAdminDashboard();
}

// ==================== OUTILS D'AFFICHAGE ====================
function esc(v) {
  return String(v == null ? "" : v).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
function safeUrl(u) {
  return /^https?:\/\//i.test(u || "") ? u : "";
}

// ==================== FICHIERS (PDF, Word, photos) ====================
// Les fichiers ajoutés par l'admin sont gardés dans la base du navigateur (IndexedDB),
// en attendant le serveur. Chaque sujet garde seulement la liste de ses fichiers (nom, type, taille).
const FILE_MAX_MB = 20;
const FILE_MAX_COUNT = 10;
const FILE_KIND_BY_EXT = { pdf: "pdf", doc: "word", docx: "word", jpg: "image", jpeg: "image", png: "image", webp: "image", gif: "image", heic: "image", heif: "image" };
const INLINE_IMAGE_EXT = ["jpg", "jpeg", "png", "webp", "gif"];
const MIME_BY_EXT = {
  pdf: "application/pdf", doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif", heic: "image/heic", heif: "image/heif"
};
function extOf(name) {
  const m = /\.([a-z0-9]+)$/i.exec(name || "");
  return m ? m[1].toLowerCase() : "";
}
function fileKind(f) {
  const byExt = FILE_KIND_BY_EXT[extOf(f.name)];
  if (byExt) return byExt;
  if (f.type === "application/pdf") return "pdf";
  return /^image\//.test(f.type || "") ? "image" : "";
}
function fileLabel(metas) {
  const labels = [];
  const kinds = metas.map(fileKind);
  if (kinds.includes("pdf")) labels.push("PDF");
  if (kinds.includes("word")) labels.push("Word");
  const photos = kinds.filter(k => k === "image").length;
  if (photos) labels.push(photos > 1 ? `${photos} photos` : "photo");
  return labels.join(" + ");
}
function checkFiles(list, label) {
  if (list.length > FILE_MAX_COUNT) return `${label} : ${FILE_MAX_COUNT} fichiers au maximum.`;
  for (const f of list) {
    if (!fileKind(f)) return `${label} : « ${f.name} » n'est ni un PDF, ni un document Word, ni une photo.`;
    if (f.size === 0) return `${label} : « ${f.name} » est vide.`;
    if (f.size > FILE_MAX_MB * 1024 * 1024) return `${label} : « ${f.name} » dépasse ${FILE_MAX_MB} Mo.`;
  }
  return "";
}

let filesDbPromise = null;
function filesDb() {
  if (!filesDbPromise) {
    filesDbPromise = new Promise((resolve, reject) => {
      if (!window.indexedDB) { reject(new Error("IndexedDB indisponible")); return; }
      const req = indexedDB.open("monbac_files", 1);
      req.onupgradeneeded = () => req.result.createObjectStore("files");
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    filesDbPromise.catch(() => { filesDbPromise = null; });
  }
  return filesDbPromise;
}
function idbRun(mode, fn) {
  return filesDb().then(db => new Promise((resolve, reject) => {
    const tx = db.transaction("files", mode);
    const req = fn(tx.objectStore("files"));
    tx.oncomplete = () => resolve(req ? req.result : undefined);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error("Enregistrement annulé"));
  }));
}
const fileSave = (key, rec) => idbRun("readwrite", s => s.put(rec, key));
const fileLoad = key => idbRun("readonly", s => s.get(key));
const fileRemove = key => idbRun("readwrite", s => s.delete(key));

async function storeFiles(itemId, tag, fileList) {
  const metas = [];
  try {
    let n = 0;
    for (const f of fileList) {
      n += 1;
      const key = `${itemId}-${tag}${n}`;
      const buf = await f.arrayBuffer();
      await fileSave(key, { name: f.name, type: f.type || "", buf });
      metas.push({ key, name: f.name, type: f.type || "", size: f.size });
    }
  } catch (err) {
    await Promise.all(metas.map(m => fileRemove(m.key).catch(() => {})));
    throw err;
  }
  return metas;
}

// Liens temporaires vers les fichiers affichés dans la visionneuse.
let viewerUrls = [];
let viewerSession = 0;
function releaseViewerUrls() {
  const old = viewerUrls;
  viewerUrls = [];
  setTimeout(() => old.forEach(u => URL.revokeObjectURL(u)), 60000);
}
// Renvoie le code HTML des fichiers, ou null si la visionneuse a changé entre-temps.
// Un PDF de l'admin s'ouvre directement (bouton « Ouvrir le PDF ») ; une photo s'affiche dans la page.
async function filesHtml(metas, session, bucket = "sujets") {
  if (SB.on) return sbFilesHtml(metas, session, bucket);
  const parts = [];
  const urls = [];
  for (const m of metas) {
    let rec = null;
    try { rec = await fileLoad(m.key); } catch (err) { rec = null; }
    if (session !== viewerSession) { urls.forEach(u => URL.revokeObjectURL(u)); return null; }
    if (!rec) {
      parts.push(`<div class="file-item"><p class="link-note">« ${esc(m.name)} » est introuvable sur cet appareil.</p></div>`);
      continue;
    }
    const ext = extOf(m.name);
    const blob = new Blob([rec.buf], { type: rec.type || MIME_BY_EXT[ext] || "application/octet-stream" });
    const url = URL.createObjectURL(blob);
    urls.push(url);
    const kind = fileKind(m);
    if (kind === "image" && INLINE_IMAGE_EXT.includes(ext)) {
      parts.push(`<figure class="file-item"><img src="${url}" alt="${esc(m.name)}" loading="lazy"><figcaption><a href="${url}" target="_blank" rel="noopener">Ouvrir la photo en grand</a></figcaption></figure>`);
    } else if (kind === "pdf") {
      parts.push(`<div class="file-item"><a class="btn-link-big" href="${url}" target="_blank" rel="noopener">Ouvrir le PDF 📄</a><p class="link-note">${esc(m.name)}</p></div>`);
    } else {
      const what = kind === "word" ? "le document Word" : "la photo";
      parts.push(`<div class="file-item"><a class="btn-link-big" href="${url}" download="${esc(m.name)}">Télécharger ${what} ⬇</a><p class="link-note">${esc(m.name)}</p></div>`);
    }
  }
  viewerUrls.push(...urls);
  return { html: parts.join(""), pdfs: parts.length };
}
const SERIE_ORDER = SERIES_LIST.map(x => x.code);
const KIND_LABEL = { bac: "Bac", blanc: "Bac blanc", composition: "Composition", devoir: "Devoir", trimestre: "Trimestre", exercices: "Exercices", recueil: "Recueil", cours: "Cours", photo: "Sujet en photo" };
const KIND_PLURAL = { composition: "Compositions", devoir: "Devoirs", trimestre: "Sujets de trimestre", exercices: "Exercices", recueil: "Recueils", cours: "Cours", photo: "Sujets en photo" };
const TERM_LABEL = { 1: "1er trimestre", 2: "2e trimestre", 3: "3e trimestre" };
const KIND_ORDER = ["composition", "devoir", "trimestre", "photo", "exercices", "recueil", "cours"];
const PAGE_SIZE = 24;
let catalogLimit = PAGE_SIZE;
let exerciseLimit = PAGE_SIZE;
let currentExerciseKind = "ALL";

// pdfs.js associe l'adresse d'origine d'un sujet à sa copie hébergée sur MON BAC (dossier pdf/).
function localUrl(url) {
  return (typeof PDF_LOCAL !== "undefined" && url && PDF_LOCAL[url]) || "";
}
// Copie du sujet hébergée sur MON BAC : champ « pdf » du catalogue (dossier pdf/), sinon copie listée dans pdfs.js.
function itemPdf(item) {
  const p = item.pdf || "";
  if (/^(pdf|exercices|devoirs|cours|trimestre|sujets-photo)\/[A-Za-z0-9_\-\/.]+\.pdf$/.test(p) && !p.includes("..")) return p;
  return localUrl(safeUrl(item.link));
}
function kindOf(item) {
  return item.kind || (item.category === "exercise" ? "exercices" : "bac");
}
function cmpItems(a, b) {
  const ya = parseInt(a.year, 10) || 0, yb = parseInt(b.year, 10) || 0;
  if (ya !== yb) return yb - ya;
  const sa = SERIE_ORDER.indexOf(a.serie), sb = SERIE_ORDER.indexOf(b.serie);
  if (sa !== sb) return sa - sb;
  const m = (a.subject || "").localeCompare(b.subject || "", "fr");
  return m !== 0 ? m : (a.title || "").localeCompare(b.title || "", "fr", { numeric: true });
}
function optionHtml(value, label, selected) {
  return `<option value="${esc(value)}"${selected ? " selected" : ""}>${esc(label)}</option>`;
}
// MON BAC n'envoie jamais l'élève vers un autre site : un sujet n'est publié que s'il est hébergé ici
// (fichier de l'admin, PDF du dossier pdf/ ou exercices/, ou énoncé écrit). Les autres restent cachés.
function isAvailable(item) {
  return !!((item.files && item.files.length) || itemPdf(item) || item.statement);
}
function shownAnnales() { return allAnnales.filter(isAvailable); }
// Devoirs, cours, sujets de trimestre et sujets en photo ont chacun leur rubrique : ils sont rangés dans la même liste que
// les exercices (category « exercise ») et se reconnaissent à leur type (kind « devoir », « cours », « trimestre » ou « photo »).
const RUBRIQUE_KINDS = ["devoir", "cours", "trimestre", "photo"];
function shownExercises() { return allExercises.filter(i => isAvailable(i) && !RUBRIQUE_KINDS.includes(kindOf(i))); }
function shownRubriques() { return allExercises.filter(i => isAvailable(i) && RUBRIQUE_KINDS.includes(kindOf(i))); }
function freeSolutionFile(item) {
  if (!item.solutionIncluded) return "";
  return localUrl(safeUrl(item.link)) || (SB.on ? itemPdf(item) : "");
}
// En mode serveur, un fichier privé s'ouvre par un lien temporaire : le lien « sb:dossier/chemin » est remplacé au clic.
function fileHref(path, bucket) {
  return SB.on && path ? `sb:${bucket || "sujets"}/${path}` : path;
}
// Corrigé en PDF rédigé par MON BAC (dossier corriges/). Seul un chemin de ce dossier est accepté.
function solutionPdfPath(item) {
  const p = item.solutionPdf || "";
  const ok = SB.on ? /^(corriges|pdf|exercices|devoirs|cours|trimestre|sujets-photo)\/[A-Za-z0-9_\-\/.]+\.pdf$/ : /^corriges\/[A-Za-z0-9_\-.]+\.pdf$/;
  return ok.test(p) && !p.includes("..") ? p : "";
}
function hasSolutionContent(item) {
  return !!(item.hasSolution || item.solution || (item.filesSolution && item.filesSolution.length) || solutionPdfPath(item) || localUrl(safeUrl(item.linkSolution)) || freeSolutionFile(item));
}
function solutionState(item) {
  if (freeSolutionFile(item)) return "free";
  if (!hasSolutionContent(item)) return "none";
  // v51 : tout compte connecté ouvre les corrigés (gratuits). Le Pass Annuel ne concerne que « Objectif BAC 2027 ».
  return currentUser ? "open" : "locked";
}

// Le résumé d'une fiche ne parle plus du corrigé : le bouton et l'étiquette de la fiche le disent déjà (et un corrigé peut arriver plus tard).
function cleanSummary(t) {
  return String(t || "").replace(/\s*Sans corrigé\.?/gi, "").trim();
}

// ==================== ACCUEIL : SÉRIE → MATIÈRES → SUJETS (v37) ====================
// L'accueil montre la série choisie, puis ses matières en cartes ; une matière s'ouvre sur ses sujets rangés par type.
// Annales, exercices, devoirs, trimestre, cours et photos sont réunis ici (les rubriques du menu restent des raccourcis).
const HOME_SECTIONS = [
  { key: "bac", label: "Annales du Bac", kinds: ["bac"] },
  { key: "blanc", label: "Bacs blancs", kinds: ["blanc"] },
  { key: "composition", label: "Compositions", kinds: ["composition"] },
  { key: "exercices", label: "Exercices", kinds: ["exercices", "recueil"] },
  { key: "devoir", label: "Devoirs", kinds: ["devoir"] },
  { key: "trimestre", label: "Trimestre", kinds: ["trimestre"] },
  { key: "photo", label: "Sujets en photo", kinds: ["photo"] },
  { key: "cours", label: "Cours", kinds: ["cours"] }
];
const HOME_ICONS = { "Mathématiques": "📐", "Mathématiques financières": "💶", "Comptabilité": "🧾", "Économie": "📈", "Anglais": "🗣️", "Philosophie": "💭", "Français": "📖", "Physique": "⚛️", "Physique-Chimie": "⚗️", "SVT": "🌿", "Histoire-Géographie": "🌍", "Géographie": "🌍" };
const HOME_PAGE = 12;
let homeOpen = {};   // « série|matière|type » → ouvert (true) ou fermé (false), choix de l'élève
let homeLimits = {}; // « série|matière|type » → nombre de fiches affichées

function homeAllItems() { return [...shownAnnales(), ...shownExercises(), ...shownRubriques()]; }
function homeDefaultSerie() { return mpSerie() || SERIE_ORDER[0] || "TSECO"; }
function homeSubjects(items) {
  const m = new Map();
  items.forEach(i => {
    const k = i.subject || "Autres";
    const r = m.get(k) || { name: k, total: 0, sols: 0, done: 0 };
    r.total += 1;
    if (hasSolutionContent(i)) r.sols += 1;
    if (completed.includes(i.id)) r.done += 1;
    m.set(k, r);
  });
  return [...m.values()].sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, "fr"));
}
function homeSections(items) {
  const known = new Set(HOME_SECTIONS.flatMap(s => s.kinds));
  const out = HOME_SECTIONS.map(s => ({ key: s.key, label: s.label, items: items.filter(i => s.kinds.includes(kindOf(i))) }));
  const rest = items.filter(i => !known.has(kindOf(i)));
  if (rest.length) out.push({ key: "autres", label: "Autres sujets", items: rest });
  return out.filter(s => s.items.length).map(s => ({ key: s.key, label: s.label, items: s.items.sort(cmpItems) }));
}
function homeScrollTop() {
  const el = document.getElementById("catalog-serie-pills");
  if (el) window.scrollTo(0, Math.max(0, el.getBoundingClientRect().top + window.scrollY - 76));
}

function quickSelectSerie(serie) {
  document.getElementById("filter-serie").value = serie;
  document.getElementById("filter-subject").value = "ALL";
  document.getElementById("search-input").value = "";
  renderCatalog();
}
// Ouvre la page d'une matière (depuis une carte ou depuis « Mon parcours »).
function openMatiere(serie, subject) {
  document.getElementById("search-input").value = "";
  document.getElementById("filter-serie").value = SERIES_LIST.some(x => x.code === serie) ? serie : homeDefaultSerie();
  renderCatalog();                                   // construit la liste des matières de cette série
  pickCatalogSubject(subject || "ALL");
}
function pickCatalogSubject(value) {
  const el = document.getElementById("filter-subject");
  el.value = value;
  if (el.value !== value) el.value = "ALL";
  renderCatalog();
  homeScrollTop();
}
function homeToggle(el) { homeOpen[el.dataset.key] = el.open; }
function homeMore(key) { homeLimits[key] = (homeLimits[key] || HOME_PAGE) + HOME_PAGE; renderCatalog(true); }
function showMoreCatalog() {
  catalogLimit += PAGE_SIZE;
  renderCatalog(true);
}

function homeSubjectCard(s) {
  const p = s.total ? Math.round(s.done / s.total * 100) : 0;
  const sols = s.sols ? `${s.sols} corrigé${s.sols > 1 ? "s" : ""}` : "corrigés bientôt";
  return `<button type="button" class="home-subj" data-v="${esc(s.name)}" onclick="pickCatalogSubject(this.dataset.v)">
    <span class="hs-ico" aria-hidden="true">${HOME_ICONS[s.name] || "📚"}</span>
    <span class="hs-name">${esc(s.name)}</span>
    <span class="hs-meta">${s.total} sujet${s.total > 1 ? "s" : ""} · ${sols}</span>
    <span class="hs-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${p}" aria-label="Révisé : ${s.done} sur ${s.total}"><i style="width:${p}%"></i></span>
  </button>`;
}

function renderCatalog(keepPage) {
  if (keepPage !== true) catalogLimit = PAGE_SIZE;
  const serieEl = document.getElementById("filter-serie");
  const subjEl = document.getElementById("filter-subject");
  let serie = serieEl.value;
  if (!SERIES_LIST.some(x => x.code === serie)) serie = homeDefaultSerie();
  const query = document.getElementById("search-input").value.toLowerCase().trim();
  const box = document.getElementById("home-matieres");
  const grid = document.getElementById("subjects-grid");
  const more = document.getElementById("catalog-more");
  const count = document.getElementById("catalog-count");
  const pills = document.getElementById("catalog-serie-pills");
  const all = homeAllItems();

  // Recherche : toutes les séries et tous les types, en liste.
  if (query) {
    pills.classList.add("hidden");
    box.innerHTML = "";
    const filtered = all.filter(item => {
      const hay = `${item.title} ${item.summary} ${item.subject} ${item.serie} ${item.year} ${KIND_LABEL[kindOf(item)] || ""}`.toLowerCase();
      return hay.includes(query);
    }).sort(cmpItems);
    count.classList.remove("hidden");
    count.textContent = `${filtered.length} sujet${filtered.length > 1 ? "s" : ""} trouvé${filtered.length > 1 ? "s" : ""}`;
    if (!filtered.length) {
      grid.innerHTML = `<p>Aucun sujet trouvé. Essaie un autre mot (une matière, une année, un thème).</p>`;
      more.innerHTML = "";
      return;
    }
    grid.innerHTML = filtered.slice(0, catalogLimit).map(item => createExamCardHTML(item)).join("");
    more.innerHTML = filtered.length > catalogLimit
      ? `<button type="button" class="btn-outline-sm" onclick="showMoreCatalog()">Afficher plus (${filtered.length - catalogLimit} restants)</button>`
      : "";
    return;
  }

  pills.classList.remove("hidden");
  grid.innerHTML = "";
  more.innerHTML = "";
  count.classList.add("hidden");
  count.textContent = "";

  const items = all.filter(i => i.serie === serie);
  const subjects = homeSubjects(items);
  let subject = subjEl.value;
  if (subjects.length === 1) subject = subjects[0].name;
  else if (!subjects.some(s => s.name === subject)) subject = "ALL";

  // Les listes cachées gardent l'état (série, matière) ; les pastilles de série suivent.
  serieEl.value = serie;
  subjEl.innerHTML = optionHtml("ALL", "Toutes les matières", subject === "ALL") +
    subjects.map(s => optionHtml(s.name, s.name, s.name === subject)).join("");
  document.querySelectorAll("#catalog-serie-pills .serie-pill").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.serie === serie);
  });

  if (!subjects.length) {
    box.innerHTML = `<p class="empty-note">Les sujets de ${esc(serie)} arrivent bientôt sur MON BAC.</p>`;
    return;
  }

  // Écran 1 : les matières de la série.
  if (subject === "ALL") {
    box.innerHTML = `<div class="home-head"><h3>Série ${esc(serie)} · ${subjects.length} matière${subjects.length > 1 ? "s" : ""}</h3>
      <p>${esc(mpSerieName(serie))}. Choisis une matière pour voir ses sujets.</p></div>
      <div class="home-subjects">${subjects.map(homeSubjectCard).join("")}</div>`;
    return;
  }

  // Écran 2 : une matière, ses sujets rangés par type.
  const cur = subjects.find(s => s.name === subject);
  const secs = homeSections(items.filter(i => (i.subject || "Autres") === subject));
  const firstKey = secs.length ? secs[0].key : "";
  const back = subjects.length > 1 ? `<button type="button" class="home-back" onclick="pickCatalogSubject('ALL')">← Série ${esc(serie)}</button>` : "";
  const meta = `${cur.total} sujet${cur.total > 1 ? "s" : ""} · ${cur.sols ? cur.sols + " corrigé" + (cur.sols > 1 ? "s" : "") : "corrigés bientôt"} · ${cur.done} révisé${cur.done > 1 ? "s" : ""}`;
  box.innerHTML = `<div class="home-head">${back}<h3>${esc(subject)}</h3><p>Série ${esc(serie)} · ${meta}</p></div>` +
    secs.map(sec => {
      const key = `${serie}|${subject}|${sec.key}`;
      const open = key in homeOpen ? homeOpen[key] : sec.key === firstKey;
      const lim = homeLimits[key] || HOME_PAGE;
      return `<details class="home-sec"${open ? " open" : ""} data-key="${esc(key)}" ontoggle="homeToggle(this)">
        <summary><span>${esc(sec.label)}</span><b class="hs-count">${sec.items.length}</b></summary>
        <div class="home-sec-body"><div class="cards-grid">${sec.items.slice(0, lim).map(createExamCardHTML).join("")}</div>
        ${sec.items.length > lim ? `<div class="load-more"><button type="button" class="btn-outline-sm" data-key="${esc(key)}" onclick="homeMore(this.dataset.key)">Afficher plus (${sec.items.length - lim} restants)</button></div>` : ""}</div>
      </details>`;
    }).join("");
}

// ==================== RUBRIQUE EXERCICES PAR SÉRIE, TYPE & MATIÈRE ====================
function selectExerciseSerie(serie) {
  currentExerciseSerie = serie;
  currentExerciseKind = "ALL";
  currentExerciseSubject = "ALL";
  exerciseLimit = PAGE_SIZE;
  renderExerciseSection();
}

function selectExerciseKind(kind) {
  currentExerciseKind = kind;
  currentExerciseSubject = "ALL";
  exerciseLimit = PAGE_SIZE;
  renderExerciseSection();
}

function selectExerciseSubject(subject) {
  currentExerciseSubject = subject;
  exerciseLimit = PAGE_SIZE;
  renderExerciseSection();
}

function showMoreExercises() {
  exerciseLimit += PAGE_SIZE;
  renderExerciseSection();
}

function renderExerciseSection() {
  renderRubriques();
  renderWorkHistory();
  document.querySelectorAll(".ex-serie-btn").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.serie === currentExerciseSerie);
  });

  const serieItems = shownExercises().filter(ex => ex.serie === currentExerciseSerie);
  const kinds = [...new Set(serieItems.map(kindOf))].sort((a, b) => KIND_ORDER.indexOf(a) - KIND_ORDER.indexOf(b));
  if (currentExerciseKind !== "ALL" && !kinds.includes(currentExerciseKind)) currentExerciseKind = "ALL";

  const kindPills = document.getElementById("ex-kind-pills");
  kindPills.innerHTML = kinds.length < 2 ? "" :
    [`<button type="button" class="subj-pill ${currentExerciseKind === "ALL" ? "active" : ""}" data-v="ALL" onclick="selectExerciseKind(this.dataset.v)">Tous les types (${serieItems.length})</button>`]
      .concat(kinds.map(k => `<button type="button" class="subj-pill ${currentExerciseKind === k ? "active" : ""}" data-v="${esc(k)}" onclick="selectExerciseKind(this.dataset.v)">${esc(KIND_PLURAL[k] || k)} (${serieItems.filter(x => kindOf(x) === k).length})</button>`)).join("");

  const kindItems = serieItems.filter(ex => currentExerciseKind === "ALL" || kindOf(ex) === currentExerciseKind);
  const subjects = [...new Set(kindItems.map(ex => ex.subject))].sort((a, b) => a.localeCompare(b, "fr"));
  if (currentExerciseSubject !== "ALL" && !subjects.includes(currentExerciseSubject)) currentExerciseSubject = "ALL";

  const pillsContainer = document.getElementById("ex-subject-pills");
  pillsContainer.innerHTML = subjects.length < 2 ? "" :
    [`<button type="button" class="subj-pill ${currentExerciseSubject === "ALL" ? "active" : ""}" data-v="ALL" onclick="selectExerciseSubject(this.dataset.v)">Toutes les matières (${kindItems.length})</button>`]
      .concat(subjects.map(subj => `<button type="button" class="subj-pill ${currentExerciseSubject === subj ? "active" : ""}" data-v="${esc(subj)}" onclick="selectExerciseSubject(this.dataset.v)">${esc(subj)} (${kindItems.filter(x => x.subject === subj).length})</button>`)).join("");

  const visibleItems = kindItems.filter(ex => currentExerciseSubject === "ALL" || ex.subject === currentExerciseSubject).sort(cmpItems);
  const grid = document.getElementById("exercises-grid");
  const more = document.getElementById("exercises-more");
  if (visibleItems.length === 0) {
    grid.innerHTML = `<p>Pas encore d'exercices pour cette série. Les sujets du Bac de ${esc(currentExerciseSerie)} sont dans l'onglet Annales.</p>`;
    more.innerHTML = "";
    return;
  }
  grid.innerHTML = visibleItems.slice(0, exerciseLimit).map(item => createExamCardHTML(item)).join("");
  more.innerHTML = visibleItems.length > exerciseLimit
    ? `<button type="button" class="btn-outline-sm" onclick="showMoreExercises()">Afficher plus (${visibleItems.length - exerciseLimit} restants)</button>`
    : "";
}

// ==================== RUBRIQUES SUJETS EN PHOTO, DEVOIRS, COURS ET TRIMESTRE ====================
// Quatre rubriques construites sur le même modèle : série, puis (pour Trimestre) 1er / 2e / 3e trimestre, puis matière.
const RUBRIQUES = {
  photos: { kind: "photo", prefix: "ph", soon: "Les sujets en photo", emptyAll: "📸 Les sujets du Bac pris en photo seront ajoutés ici très bientôt, réunis dans un PDF par sujet et classés par série et par matière." },
  homeworks: { kind: "devoir", prefix: "hw", soon: "Les devoirs" },
  courses: { kind: "cours", prefix: "co", soon: "Les cours" },
  terms: { kind: "trimestre", prefix: "tr", soon: "Les sujets de trimestre", withTerms: true }
};
const rbState = {};
Object.keys(RUBRIQUES).forEach(n => { rbState[n] = { serie: "TSECO", term: "ALL", subject: "ALL", limit: PAGE_SIZE }; });

function rubriqueItems(name) {
  return allExercises.filter(i => isAvailable(i) && kindOf(i) === RUBRIQUES[name].kind);
}
function rbSelectSerie(name, serie) { Object.assign(rbState[name], { serie, term: "ALL", subject: "ALL", limit: PAGE_SIZE }); renderRubrique(name); }
function rbSelectTerm(name, term) { Object.assign(rbState[name], { term, subject: "ALL", limit: PAGE_SIZE }); renderRubrique(name); }
function rbSelectSubject(name, subject) { Object.assign(rbState[name], { subject, limit: PAGE_SIZE }); renderRubrique(name); }
function rbMore(name) { rbState[name].limit += PAGE_SIZE; renderRubrique(name); }

function rbPills(name, pills, current, handler) {
  return pills.map(([v, label, n]) =>
    `<button type="button" class="subj-pill ${current === String(v) ? "active" : ""}" data-rb="${name}" data-v="${esc(v)}" onclick="${handler}(this.dataset.rb, this.dataset.v)">${esc(label)} (${n})</button>`).join("");
}

function renderRubrique(name) {
  const R = RUBRIQUES[name], st = rbState[name], p = R.prefix;
  const grid = document.getElementById(p + "-grid");
  if (!grid) return;
  const all = rubriqueItems(name);

  document.getElementById(p + "-serie-buttons").innerHTML = SERIES_LIST.map(x => {
    const n = all.filter(i => i.serie === x.code).length;
    return `<button type="button" class="ex-serie-btn${x.code === st.serie ? " active" : ""}${n ? "" : " empty"}" data-rb="${name}" data-serie="${esc(x.code)}" onclick="rbSelectSerie(this.dataset.rb, this.dataset.serie)">${esc(x.code)}${n ? ` <span class="serie-count">${n}</span>` : ""}</button>`;
  }).join("");

  const serieItems = all.filter(i => i.serie === st.serie);
  let termItems = serieItems;
  const termBox = document.getElementById(p + "-term-pills");
  if (R.withTerms) {
    const terms = [1, 2, 3, 0].filter(t => serieItems.some(i => (parseInt(i.term, 10) || 0) === t));
    if (st.term !== "ALL" && !terms.includes(parseInt(st.term, 10))) st.term = "ALL";
    termBox.innerHTML = terms.length < 2 ? "" : rbPills(name,
      [["ALL", "Tous les trimestres", serieItems.length]].concat(terms.map(t => [t, TERM_LABEL[t] || "Autres sujets", serieItems.filter(i => (parseInt(i.term, 10) || 0) === t).length])),
      String(st.term), "rbSelectTerm");
    termItems = serieItems.filter(i => st.term === "ALL" || (parseInt(i.term, 10) || 0) === parseInt(st.term, 10));
  }

  const subjects = [...new Set(termItems.map(i => i.subject))].sort((a, b) => a.localeCompare(b, "fr"));
  if (st.subject !== "ALL" && !subjects.includes(st.subject)) st.subject = "ALL";
  document.getElementById(p + "-subject-pills").innerHTML = subjects.length < 2 ? "" : rbPills(name,
    [["ALL", "Toutes les matières", termItems.length]].concat(subjects.map(s => [s, s, termItems.filter(i => i.subject === s).length])),
    st.subject, "rbSelectSubject");

  const visible = termItems.filter(i => st.subject === "ALL" || i.subject === st.subject).sort(cmpItems);
  const more = document.getElementById(p + "-more");
  if (!visible.length) {
    grid.innerHTML = !all.length && R.emptyAll
      ? `<p class="empty-note">${esc(R.emptyAll)}</p>`
      : `<p class="empty-note">${esc(R.soon)} de ${esc(st.serie)} arrivent bientôt sur MON BAC.${all.length ? " Les séries qui ont déjà du contenu affichent un nombre." : ""}</p>`;
    more.innerHTML = "";
    return;
  }
  grid.innerHTML = visible.slice(0, st.limit).map(item => createExamCardHTML(item)).join("");
  more.innerHTML = visible.length > st.limit
    ? `<button type="button" class="btn-outline-sm" onclick="rbMore('${name}')">Afficher plus (${visible.length - st.limit} restants)</button>`
    : "";
}
function renderRubriques() { Object.keys(RUBRIQUES).forEach(renderRubrique); }

// Adresse du PDF à ouvrir directement : PDF hébergé sur MON BAC (les fichiers ajoutés par l'admin passent par la fenêtre du sujet).
function directStatementUrl(item) {
  return item.files && item.files.length ? "" : itemPdf(item);
}
function directSolutionUrl(item, st) {
  if (st === "free") return freeSolutionFile(item);
  if (st !== "open" || item.solution || item.solHasText || (item.filesSolution && item.filesSolution.length)) return "";
  return solutionPdfPath(item) || localUrl(safeUrl(item.linkSolution));
}
// Rubriques où l'élève peut travailler avec le chronomètre (pas les cours).
function canWork(item) {
  return item.category === "exercise" && kindOf(item) !== "cours";
}

function createExamCardHTML(item) {
  const isDone = completed.includes(item.id);
  const isFav = favorites.includes(item.id);
  const kind = kindOf(item);
  const isCourse = kind === "cours";
  const st = solutionState(item);
  const kindText = KIND_LABEL[kind] || "Exercice";
  const termText = item.term ? TERM_LABEL[item.term] : "";
  const yearTag = kind === "trimestre" && termText ? (item.year ? `${termText} ${item.year}` : termText)
    : item.year ? (kind === "bac" || kind === "photo" ? item.year : `${kindText} ${item.year}`) : (termText || kindText);
  const left = item.files && item.files.length ? `📎 ${fileLabel(item.files)} sur MON BAC`
    : kind === "photo" && itemPdf(item) ? "📸 Photos réunies en PDF sur MON BAC"
    : itemPdf(item) ? "📄 PDF hébergé sur MON BAC"
    : (item.duration ? `⏱ ${item.duration} • Coef ${item.coef}` : "📄 Énoncé sur MON BAC");
  const right = isDone ? "✅ Révisé" : isCourse ? "📘 Cours en accès libre" : ({
    none: "",
    free: "✅ Corrigé inclus (libre)",
    open: "✅ Corrigé gratuit",
    locked: "🔒 Corrigé : connecte-toi"
  })[st];
  const stUrl = directStatementUrl(item);
  const stBtn = stUrl
    ? `<a class="btn-outline-sm btn-as-link" href="${esc(fileHref(stUrl, "sujets"))}" target="_blank" rel="noopener">${isCourse ? "📘 Ouvrir le cours" : "📄 Énoncé"}</a>`
    : `<button class="btn-outline-sm" type="button" onclick="openViewer(this.dataset.id, 'statement')" data-id="${esc(item.id)}">${isCourse ? "📘 Ouvrir le cours" : "📄 Énoncé"}</button>`;
  const solUrl = isCourse ? "" : directSolutionUrl(item, st);
  const solLabel = st === "locked" ? "🔒 Corrigé" : "✅ Voir Corrigé";
  const solBtn = isCourse ? ""
    : st === "none" ? `<button class="btn-outline-sm" type="button" disabled>Corrigé bientôt</button>`
    : solUrl ? `<a class="btn-primary-sm btn-as-link" href="${esc(fileHref(solUrl, st === "free" ? "sujets" : "corriges"))}" target="_blank" rel="noopener">${solLabel}</a>`
    : `<button class="btn-primary-sm" type="button" onclick="openViewer(this.dataset.id, 'solution')" data-id="${esc(item.id)}">${solLabel}</button>`;
  // Exercices, devoirs et sujets de trimestre : ouvre l'espace de travail, chrono réglé sur le coefficient.
  const workBtn = canWork(item)
    ? `<button class="btn-work" type="button" onclick="openWorkspace(this.dataset.id)" data-id="${esc(item.id)}">✍️ Travailler · chrono ${esc(fmtDuration(workPresets(item).first.minutes))}</button>`
    : "";
  return `
    <article class="exam-card">
      <div>
        <div class="card-top-tags">
          <span class="tag-serie">${esc(item.serie)} • ${esc(item.subject)}</span>
          <span class="tag-year">${esc(yearTag)}</span>
          <span class="card-marks">
            <button type="button" class="card-mark${isFav ? " on" : ""}" data-id="${esc(item.id)}" onclick="toggleFavoriteById(this.dataset.id)" aria-pressed="${isFav}" aria-label="${isFav ? "Retirer des favoris" : "Ajouter aux favoris"}" title="${isFav ? "Retirer des favoris" : "Ajouter aux favoris"}">${isFav ? "★" : "☆"}</button>
            <button type="button" class="card-mark${isDone ? " on" : ""}" data-id="${esc(item.id)}" onclick="toggleCompletedById(this.dataset.id)" aria-pressed="${isDone}" aria-label="${isDone ? "Retirer des révisés" : "Marquer comme révisé"}" title="${isDone ? "Retirer des révisés" : "Marquer comme révisé"}">✓</button>
          </span>
        </div>
        <h3>${esc(item.title)}</h3>
        ${cleanSummary(item.summary) ? `<p>${esc(cleanSummary(item.summary))}</p>` : ""}
      </div>
      <div>
        <div class="card-meta-row">
          <span>${esc(left)}</span>
          <span>${esc(right)}</span>
        </div>
        <div class="card-actions">
          ${stBtn}
          ${solBtn}
          ${workBtn}
        </div>
      </div>
    </article>
  `;
}

// Favoris et « révisé » depuis la carte (sans ouvrir la fenêtre du sujet).
function toggleFavoriteById(id) {
  const i = favorites.indexOf(id);
  if (i === -1) favorites.push(id); else favorites.splice(i, 1);
  refreshAfterMark();
}
function toggleCompletedById(id) {
  const i = completed.indexOf(id);
  if (i === -1) completed.push(id); else completed.splice(i, 1);
  refreshAfterMark();
}
function refreshAfterMark() {
  saveStorage();
  updateProgressStats();
  if (typeof bac27SyncMarks === "function") bac27SyncMarks();
  renderCatalog(true);
  renderExerciseSection();
  renderFavorites();
  const mp = document.getElementById("view-parcours");
  if (mp && !mp.classList.contains("hidden")) renderParcours();
}

// ==================== FAVORIS & PROGRESSION ====================
function renderFavorites() {
  const allItems = [...shownAnnales(), ...shownExercises(), ...shownRubriques()];
  const favItems = allItems.filter(it => favorites.includes(it.id) || completed.includes(it.id));
  document.getElementById("fav-count").textContent = favorites.length;

  const grid = document.getElementById("favorites-grid");
  const b27 = typeof bac27FavHtml === "function" ? bac27FavHtml() : ""; // v94 : sujets d'entraînement d'Objectif BAC 2027
  if (favItems.length === 0 && !b27) {
    grid.innerHTML = `<p>Aucun sujet favori ou révisé pour le moment. Ouvrez une épreuve pour l'ajouter à vos révisions !</p>`;
    return;
  }
  grid.innerHTML = favItems.map(item => createExamCardHTML(item)).join("") + b27;
}

function updateProgressStats() {
  const total = shownAnnales().length + shownExercises().length + shownRubriques().length;
  const doneCount = completed.filter(x => !String(x).startsWith("b27s-")).length; // v94 : les sujets d'Objectif BAC 2027 ne sont pas dans le total
  const pct = total > 0 ? Math.round((doneCount / total) * 100) : 0;

  document.getElementById("progress-percent").textContent = pct + "%";
  document.getElementById("progress-bar-fill").style.width = pct + "%";
  const progressCard = document.querySelector("#view-catalog .progress-card");
  if (progressCard) progressCard.classList.toggle("is-empty", doneCount === 0);
  document.getElementById("progress-detail").textContent = doneCount === 0
    ? "Appuie sur ✓ sur une fiche quand tu as fini de la réviser : ta progression s'affichera ici."
    : `${doneCount} épreuve(s) révisée(s) sur ${total}`;
  document.getElementById("fav-count").textContent = favorites.length;
}

// ==================== COEFFICIENT & DURÉE DE L'ÉPREUVE ====================
function parseDurationMinutes(txt) {
  const m = /^(\d+)\s*h\s*(\d{0,2})/i.exec(String(txt || "").trim());
  return m ? parseInt(m[1], 10) * 60 + (m[2] ? parseInt(m[2], 10) : 0) : 0;
}
function fmtDuration(min) {
  const h = Math.floor(min / 60), m = min % 60;
  if (!h) return `${m} min`;
  return m ? `${h} h ${String(m).padStart(2, "0")}` : `${h} h`;
}
function fmtClock(sec) {
  sec = Math.max(0, Math.round(sec));
  return [Math.floor(sec / 3600), Math.floor((sec % 3600) / 60), sec % 60].map(n => String(n).padStart(2, "0")).join(":");
}
// Coefficient et durée d'une épreuve : valeurs du sujet, sinon tableau EXAM_SPECS (série + matière), sinon estimation.
function examSpec(item) {
  const row = ((typeof EXAM_SPECS !== "undefined" && EXAM_SPECS[item.serie]) || {})[item.subject] || null;
  const ownCoef = parseInt(item.coef, 10) || 0;
  const ownMin = parseDurationMinutes(item.duration);
  if (ownCoef) {
    if (ownMin) return { coef: ownCoef, minutes: ownMin, estimated: false };
    if (row && row.coef === ownCoef) return { coef: ownCoef, minutes: row.minutes, estimated: false };
    return { coef: ownCoef, minutes: Math.min(4, Math.max(2, ownCoef)) * 60, estimated: true };
  }
  if (row) return { coef: row.coef, minutes: ownMin || row.minutes, estimated: false };
  return { coef: 2, minutes: ownMin || 120, estimated: true };
}

// ==================== VISIONNEUSE D'ÉPREUVE & CHRONOMÈTRE ====================
function openViewer(itemId, initialTab = "statement") {
  const allItems = [...allAnnales, ...allExercises];
  const found = allItems.find(it => it.id === itemId);
  if (!found) return;
  if (typeof SB !== "undefined" && SB.on && SB.solFailed && currentUser) sbStartSolutions();
  if (typeof SB !== "undefined" && SB.on && found.solLoadState === "failed") found.solLoadState = ""; // rouvrir un sujet = nouvel essai
  closeAnyViewer();
  resetViewerChrome();
  currentViewerItem = found;
  const it = currentViewerItem;
  viewerSession += 1;
  releaseViewerUrls();

  document.getElementById("viewer-badge").textContent = `${it.serie} • ${it.subject}${it.year ? ` (${it.year})` : ""}`;
  document.getElementById("viewer-title").textContent = it.title;
  document.getElementById("tab-btn-statement").textContent = "📄 Sujet (gratuit)"; // v94 : un sujet d'Objectif BAC 2027 (bac2027.js) l'écrit « Sujet »
  renderStatementPane();
  renderSolutionPane();
  document.getElementById("tab-btn-solution").textContent = solTabLabel(solutionState(it));
  if (typeof sbSolRevalidate === "function") sbSolRevalidate(it); // v81 : texte venu du téléphone, revérifié en silence
  updateViewerFooterButtons();
  resetTimer();
  switchViewerTab(initialTab);
  openModal("viewer-modal");
}

function visibleViewerPane() {
  const st = document.getElementById("viewer-statement-pane");
  return st.classList.contains("hidden") ? document.getElementById("viewer-solution-pane") : st;
}

// Imprimer : un texte s'imprime directement. v82 : un PDF ne s'imprime pas (il se lit dans le lecteur de MON BAC, sans impression ni téléchargement).
function printViewer() {
  const pane = visibleViewerPane();
  if (pane.querySelector('a[href^="sb:"], a[data-pdf="1"]')) {
    alert("L'impression des PDF n'est pas disponible. Lis le document directement dans MON BAC.");
    return;
  }
  const link = pane.querySelector('a.btn-link-big[target="_blank"]');
  if (link) { window.open(link.href, "_blank", "noopener"); return; }
  window.print();
}

// Mini-format des corrigés : ligne vide = paragraphe, « ## » = titre, « - » = liste.
function richHtml(text) {
  return String(text).split(/\n{2,}/).map(b => {
    b = b.trim();
    if (!b) return "";
    if (b.startsWith("## ")) return `<h4>${esc(b.slice(3))}</h4>`;
    const lines = b.split("\n");
    if (lines.every(l => l.startsWith("- "))) return `<ul>${lines.map(l => `<li>${esc(l.slice(2))}</li>`).join("")}</ul>`;
    return `<p>${lines.map(esc).join("<br>")}</p>`;
  }).join("");
}

// Bouton qui ouvre directement un PDF hébergé sur MON BAC.
function pdfLinkHtml(url, note, bucket = "sujets") {
  return `<div class="link-box"><p>${esc(note)}</p><a class="btn-link-big" href="${esc(fileHref(url, bucket))}" target="_blank" rel="noopener">Ouvrir le PDF 📄</a></div>`;
}

function renderStatementPane() {
  renderStatementInto(document.getElementById("viewer-statement-pane"), currentViewerItem, it => currentViewerItem === it);
}

// Affiche le sujet d'un exercice ou d'une annale dans un volet : fichiers de l'admin, PDF hébergé ou énoncé écrit.
function renderStatementInto(pane, it, alive, hint) {
  const local = itemPdf(it);
  pane.classList.add("rich");
  if (it.files && it.files.length) {
    pane.innerHTML = `<div class="link-box"><p>Chargement du sujet…</p></div>`;
    filesHtml(it.files, viewerSession).then(res => {
      if (res === null || !alive(it)) return;
      pane.innerHTML = `<div class="file-list">${res.html}</div>` + (it.statement ? richHtml(it.statement) : "");
    }).catch(() => {
      if (alive(it)) pane.innerHTML = `<div class="link-box"><p>Impossible de lire le fichier sur cet appareil.</p></div>`;
    });
  } else if (local) {
    pane.innerHTML = pdfLinkHtml(local, "Ce sujet est hébergé sur MON BAC.") + (hint ? `<p class="link-note">${esc(hint)}</p>` : "");
  } else if (it.statement) {
    pane.classList.remove("rich");
    pane.textContent = it.statement;
  } else {
    pane.innerHTML = `<div class="link-box"><p>Le sujet n'est pas encore disponible sur MON BAC.</p></div>`;
  }
}

function renderSolutionPane() {
  renderSolutionInto(document.getElementById("viewer-solution-pane"), currentViewerItem, it => currentViewerItem === it);
}

// v92 : l'onglet « Corrigé » montre un cadenas OUVERT quand l'élève a accès (tout compte connecté), fermé seulement s'il n'est pas connecté.
function solTabLabel(st) { return st === "locked" ? "🔒 Corrigé" : st === "none" ? "Corrigé" : "🔓 Corrigé"; }

function renderSolutionInto(pane, it, alive) {
  const st = solutionState(it);
  const solUrl = safeUrl(it.linkSolution);

  if (st === "none") {
    pane.classList.add("rich");
    pane.innerHTML = `<div class="link-box"><p>Le corrigé de ce sujet n'est pas encore sur MON BAC.</p></div>`;
  } else if (st === "free") {
    pane.classList.add("rich");
    const freeFile = freeSolutionFile(it);
    pane.innerHTML = freeFile
      ? pdfLinkHtml(freeFile, "Le corrigé se trouve dans le même fichier que le sujet. Il est en accès libre.", "sujets")
      : `<div class="link-box"><p>Le corrigé est inclus dans le fichier du sujet.</p></div>`;
  } else if (st === "locked") {
    pane.classList.remove("rich");
    pane.innerHTML = `
      <div class="locked-solution-box">
        <div style="font-size:2.4rem;">🔒</div>
        <h4>Connecte-toi pour ouvrir le corrigé</h4>
        <p style="max-width:520px;margin:0 auto 1.2rem;color:var(--slate-700);">Les corrigés sont gratuits pour tous les comptes MON BAC.</p>
      </div>
    `;
  } else if (typeof SB !== "undefined" && SB.on && it.hasSolution && !it.solution && it.solLoadState !== "loaded" && (it.solHasText || it.solLoadState === "failed" || ((SB.solPending || SB.solFailed) && !solutionPdfPath(it) && !(it.filesSolution && it.filesSolution.length)))) {
    // v80 : le texte du corrigé se télécharge à l'ouverture (une seule fiche), pas au démarrage de l'appli
    pane.classList.add("rich");
    if (it.solLoadState === "failed") {
      pane.innerHTML = `<div class="link-box"><p>Le corrigé n'a pas pu être chargé. Vérifie ta connexion, puis ferme et rouvre ce sujet.</p></div>`;
    } else {
      pane.innerHTML = `<div class="link-box"><p>Chargement du corrigé…</p></div>`;
      sbEnsureSolution(it, () => {
        if (!alive(it) || !pane.isConnected) return;
        renderSolutionInto(pane, it, alive);
        if (pane.id === "viewer-solution-pane") updateViewerFooterButtons();
      });
    }
  } else {
    // corrigé débloqué : texte rédigé sur MON BAC, fichiers ajoutés par l'admin et/ou copie hébergée sur MON BAC
    const hasMarkup = /^## /m.test(it.solution || "");
    const files = it.filesSolution || [];
    let html = "";
    if (it.solution && (hasMarkup || files.length)) {
      html += richHtml(it.solution);
      if (hasMarkup && it.kind) html += `<p class="corr-note">Corrigé rédigé par MON BAC pour t'aider à réviser. Ce n'est pas le barème officiel du CNECE.</p>`;
    }
    const solLocal = localUrl(solUrl);
    const solPdf = solutionPdfPath(it);
    if (solPdf) html += pdfLinkHtml(solPdf, "Corrigé en PDF rédigé par MON BAC pour t'aider à réviser.", "corriges");
    if (solLocal) html += pdfLinkHtml(solLocal, "Corrigé hébergé sur MON BAC.", "corriges");
    if (files.length) {
      pane.classList.add("rich");
      pane.innerHTML = html + `<div class="file-list"><p class="link-note">Chargement du corrigé…</p></div>`;
      filesHtml(files, viewerSession, "corriges").then(res => {
        if (res === null || !alive(it)) return;
        const box = pane.querySelector(".file-list");
        if (box) box.innerHTML = res.html;
      }).catch(() => {
        const box = pane.querySelector(".file-list");
        if (box) box.innerHTML = `<p class="link-note">Impossible de lire le fichier sur cet appareil.</p>`;
      });
    } else if (it.solution && !hasMarkup && solPdf) {
      pane.classList.add("rich");
      pane.innerHTML = pdfLinkHtml(solPdf, "Corrigé en PDF rédigé par MON BAC pour t'aider à réviser.", "corriges") +
        `<div style="white-space:pre-wrap">${esc(it.solution)}</div>`;
    } else if (it.solution && !hasMarkup) {
      pane.classList.remove("rich");
      pane.innerHTML = "";
      pane.textContent = it.solution;
    } else {
      pane.classList.add("rich");
      pane.innerHTML = html;
    }
  }
}

function switchViewerTab(tab) {
  const stPane = document.getElementById("viewer-statement-pane");
  const solPane = document.getElementById("viewer-solution-pane");
  const stBtn = document.getElementById("tab-btn-statement");
  const solBtn = document.getElementById("tab-btn-solution");

  if (tab === "statement") {
    stPane.classList.remove("hidden");
    solPane.classList.add("hidden");
    stBtn.classList.add("active");
    solBtn.classList.remove("active");
  } else {
    stPane.classList.add("hidden");
    solPane.classList.remove("hidden");
    stBtn.classList.remove("active");
    solBtn.classList.add("active");
  }
}

function toggleCurrentFavorite() {
  if (!currentViewerItem) return;
  const idx = favorites.indexOf(currentViewerItem.id);
  if (idx === -1) favorites.push(currentViewerItem.id);
  else favorites.splice(idx, 1);
  saveStorage();
  updateViewerFooterButtons();
  updateProgressStats();
  if (typeof bac27SyncMarks === "function") bac27SyncMarks();
}

function toggleCurrentCompleted() {
  if (!currentViewerItem) return;
  const idx = completed.indexOf(currentViewerItem.id);
  if (idx === -1) completed.push(currentViewerItem.id);
  else completed.splice(idx, 1);
  saveStorage();
  updateViewerFooterButtons();
  updateProgressStats();
  renderCatalog(true);
  renderExerciseSection();
  if (typeof bac27SyncMarks === "function") bac27SyncMarks();
}

function updateViewerFooterButtons() {
  if (!currentViewerItem) return;
  const isFav = favorites.includes(currentViewerItem.id);
  const isDone = completed.includes(currentViewerItem.id);
  document.getElementById("btn-viewer-fav").textContent = isFav ? "★ Retirer des favoris" : "⭐ Ajouter aux favoris";
  document.getElementById("btn-viewer-done").textContent = isDone ? "✅ Révisé (Annuler)" : "✅ Marquer comme révisé";
}

// v99 : une fiche Énoncé ou Corrigé d'Objectif BAC 2027 (bac2027.js) cache l'autre onglet et parfois le minuteur : on rétablit tout.
function resetViewerChrome() {
  ["tab-btn-statement", "tab-btn-solution", "viewer-timer-box"].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.style.display = "";
  });
}

function closeViewer() {
  viewerSession += 1;
  releaseViewerUrls();
  clearInterval(timerInterval);
  timerRunning = false;
  closeModal("viewer-modal");
  resetViewerChrome();
}

// Ferme la visionneuse et l'espace de travail (une seule fenêtre de lecture à la fois).
function closeAnyViewer() {
  if (!document.getElementById("viewer-modal").classList.contains("hidden")) closeViewer();
  if (typeof closeWorkspace === "function" && !document.getElementById("work-modal").classList.contains("hidden")) closeWorkspace();
}

// Le chronomètre part de la durée de l'épreuve, déduite du coefficient de la matière.
function resetTimer() {
  clearInterval(timerInterval);
  timerRunning = false;
  const spec = currentViewerItem ? examSpec(currentViewerItem) : { coef: 3, minutes: 180 };
  timerSeconds = spec.minutes * 60;
  updateTimerDisplay();
  document.getElementById("btn-timer-toggle").textContent = "▶";
  const box = document.getElementById("viewer-timer-box");
  if (box) box.title = `Chronomètre d'examen : coefficient ${spec.coef}, ${fmtDuration(spec.minutes)}`;
}

function toggleTimer() {
  if (timerRunning) {
    clearInterval(timerInterval);
    timerRunning = false;
    document.getElementById("btn-timer-toggle").textContent = "▶";
  } else {
    timerRunning = true;
    document.getElementById("btn-timer-toggle").textContent = "⏸";
    timerInterval = setInterval(() => {
      if (timerSeconds > 0) {
        timerSeconds--;
        updateTimerDisplay();
      } else {
        clearInterval(timerInterval);
      }
    }, 1000);
  }
}

function updateTimerDisplay() {
  const hrs = String(Math.floor(timerSeconds / 3600)).padStart(2, "0");
  const mins = String(Math.floor((timerSeconds % 3600) / 60)).padStart(2, "0");
  const secs = String(timerSeconds % 60).padStart(2, "0");
  document.getElementById("exam-timer").textContent = `${hrs}:${mins}:${secs}`;
}

// ==================== ESPACE DE TRAVAIL (RUBRIQUE EXERCICES) ====================
// L'élève travaille un exercice avec un chronomètre réglé sur le coefficient de la matière,
// écrit sa copie (gardée sur l'appareil), puis ouvre le corrigé. Ses séances sont retenues par compte.
const WORK_KEY = "monbac_work";
let currentWorkItem = null;
let work = null;
let workSaveTimer = 0;

function workReadAll() {
  try { return JSON.parse(localStorage.getItem(WORK_KEY)) || {}; } catch (e) { return {}; }
}
function workUserKey() {
  return String((currentUser && (currentUser.id || currentUser.email)) || "anonyme");
}
function workRecord(id) {
  return (workReadAll()[workUserKey()] || {})[id] || null;
}
function workSaveRecord(id, patch) {
  const all = workReadAll();
  const mine = all[workUserKey()] = all[workUserKey()] || {};
  mine[id] = { ...(mine[id] || {}), ...patch, updated: Date.now() };
  try { localStorage.setItem(WORK_KEY, JSON.stringify(all)); return true; } catch (e) { return false; }
}

// Durées proposées : l'épreuve entière (durée liée au coefficient), la moitié, ou un exercice (le tiers).
function workPresets(it) {
  const spec = examSpec(it);
  const r5 = m => Math.max(5, Math.round(m / 5) * 5);
  const list = [{ key: "full", label: "Épreuve", minutes: spec.minutes }];
  const half = r5(spec.minutes / 2), third = r5(spec.minutes / 3);
  if (half < spec.minutes) list.push({ key: "half", label: "Demi-épreuve", minutes: half });
  if (third < half) list.push({ key: "one", label: "Un exercice", minutes: third });
  const sheet = ["exercices", "recueil", "cours"].includes(kindOf(it));
  const first = (sheet && list.find(p => p.key === "one")) || list[0];
  return { spec, list, first };
}

function workPane(tab) { return document.getElementById("work-pane-" + tab); }

function workPaint() {
  if (!work) return;
  document.getElementById("work-clock").textContent = fmtClock(work.remaining);
  const ratio = work.total ? Math.min(1, Math.max(0, 1 - work.remaining / work.total)) : 0;
  document.getElementById("work-bar-fill").style.width = Math.round(ratio * 100) + "%";
  const card = document.getElementById("work-timer-card");
  card.classList.toggle("low", work.remaining > 0 && (work.remaining <= 300 || work.remaining <= work.total * 0.1));
  card.classList.toggle("over", work.remaining <= 0);
  card.classList.toggle("running", work.running);
  const start = document.getElementById("work-start");
  start.textContent = work.running ? "⏸ Pause" : (work.started && work.remaining > 0 ? "▶ Reprendre" : "▶ Démarrer");
  start.disabled = work.remaining <= 0 || work.finished;
  document.getElementById("work-presets").classList.toggle("hidden", work.started);
  document.querySelectorAll("#work-presets .work-preset").forEach(b => b.classList.toggle("active", b.dataset.key === work.preset));
}

function workNote() {
  const s = work.spec;
  return `Coefficient ${s.coef} : l'épreuve du Bac dure ${fmtDuration(s.minutes)}.` + (s.estimated ? " (Estimation : le coefficient de cette matière n'est pas renseigné.)" : "");
}

function workPersist() {
  if (!work || !currentWorkItem) return;
  workSaveRecord(currentWorkItem.id, {
    total: work.total, remaining: work.remaining, preset: work.preset,
    started: work.started, finished: work.finished
  });
}

function workStart() {
  if (!work || work.finished || work.remaining <= 0) return;
  work.running = true;
  work.started = true;
  work.endAt = Date.now() + work.remaining * 1000;
  clearInterval(work.tickId);
  work.tickId = setInterval(workTick, 500);
  hideWorkResult();
  workPaint();
  workPersist();
}

function workPause() {
  if (!work) return;
  clearInterval(work.tickId);
  if (work.running) work.remaining = Math.max(0, Math.ceil((work.endAt - Date.now()) / 1000));
  work.running = false;
  workPaint();
  workPersist();
}

// Le temps se calcule sur l'horloge de l'appareil : le chrono reste juste même si l'écran s'éteint un moment.
function workTick() {
  if (!work || !work.running) return;
  work.remaining = Math.max(0, Math.ceil((work.endAt - Date.now()) / 1000));
  workPaint();
  if (work.remaining <= 0) workTimeUp();
}

function workTimeUp() {
  workPause();
  try { if (navigator.vibrate) navigator.vibrate([300, 150, 300]); } catch (e) { /* facultatif */ }
  showWorkResult(`<h4>⏰ Temps écoulé</h4><p>Termine la phrase en cours, puis appuie sur « Terminer la séance » pour voir ton bilan.</p>`);
}

function workToggle() {
  if (!work || work.finished) return;
  if (work.running) workPause(); else workStart();
}

function workReset() {
  if (!work) return;
  if (work.started && !confirm("Recommencer le chronomètre à zéro ?")) return;
  clearInterval(work.tickId);
  work.running = false;
  work.started = false;
  work.finished = false;
  work.remaining = work.total;
  hideWorkResult();
  workPaint();
  workPersist();
}

function workSetPreset(key) {
  if (!work || work.started) return;
  const p = work.presets.find(x => x.key === key);
  if (!p) return;
  work.preset = p.key;
  work.total = work.remaining = p.minutes * 60;
  workPaint();
  workPersist();
}

function showWorkResult(html) {
  const box = document.getElementById("work-result");
  box.innerHTML = html;
  box.classList.remove("hidden");
}
function hideWorkResult() {
  const box = document.getElementById("work-result");
  box.classList.add("hidden");
  box.innerHTML = "";
}

function workSwitchTab(tab) {
  if (!work) return;
  if (tab === "solution" && work.running) {
    if (!confirm("Le chronomètre tourne encore. Ouvrir le corrigé le met en pause. Continuer ?")) return;
    workPause();
  }
  ["statement", "copy", "solution"].forEach(t => {
    workPane(t).classList.toggle("hidden", t !== tab);
    document.getElementById("work-tab-" + t).classList.toggle("active", t === tab);
  });
}

function workTextChanged() {
  clearTimeout(workSaveTimer);
  document.getElementById("work-saved").textContent = "";
  workSaveTimer = setTimeout(workSaveText, 400);
}
function workSaveText() {
  clearTimeout(workSaveTimer);
  workSaveTimer = 0;
  if (!currentWorkItem) return;
  const ok = workSaveRecord(currentWorkItem.id, { text: document.getElementById("work-text").value });
  const t = new Date();
  document.getElementById("work-saved").textContent = ok
    ? `Copie enregistrée à ${String(t.getHours()).padStart(2, "0")}:${String(t.getMinutes()).padStart(2, "0")}.`
    : "La copie n'a pas pu être enregistrée : la mémoire de l'appareil est pleine.";
}

function workFinish() {
  if (!work || !currentWorkItem) return;
  if (work.running) workPause();
  workSaveText();
  work.finished = true;
  const spent = work.total - work.remaining;
  workSaveRecord(currentWorkItem.id, {
    total: work.total, remaining: work.remaining, preset: work.preset,
    started: work.started, finished: true, spent
  });
  workPaint();
  const it = currentWorkItem;
  const st = solutionState(it);
  const used = work.started ? `Temps utilisé : <strong>${fmtClock(spent)}</strong> sur ${fmtClock(work.total)} (coefficient ${work.spec.coef}).` : "Tu n'as pas lancé le chronomètre pour cette séance.";
  const solBtn = st === "none" ? `<p class="link-note">Le corrigé de cet exercice n'est pas encore sur MON BAC.</p>`
    : `<button type="button" class="btn-primary-sm" onclick="workSwitchTab('solution')">${st === "locked" ? "🔒 Corrigé" : "✅ Voir le corrigé"}</button>`;
  const done = completed.includes(it.id);
  showWorkResult(`
    <h4>🏁 Séance terminée</h4>
    <p>${used}</p>
    <p>Ta copie est gardée sur cet appareil. Compare-la au corrigé, puis note ce que tu dois revoir.</p>
    <div class="work-result-actions">
      ${solBtn}
      <button type="button" id="work-done-btn" class="btn-outline-sm" onclick="workMarkDone()">${done ? "✅ Déjà révisé" : "Marquer comme révisé"}</button>
    </div>`);
}

function workMarkDone() {
  if (!currentWorkItem) return;
  if (!completed.includes(currentWorkItem.id)) completed.push(currentWorkItem.id);
  saveStorage();
  updateProgressStats();
  renderCatalog(true);
  renderExerciseSection();
  const b = document.getElementById("work-done-btn");
  if (b) b.textContent = "✅ Révisé";
}

function openWorkspace(itemId) {
  const it = [...allExercises, ...allAnnales].find(x => x.id === itemId);
  if (!it) return;
  closeAnyViewer();
  viewerSession += 1;
  releaseViewerUrls();
  currentWorkItem = it;

  const { spec, list, first } = workPresets(it);
  const rec = workRecord(it.id);
  let preset = first, total = first.minutes * 60, remaining = total, started = false;
  if (rec && !rec.finished && rec.started && rec.total > 0 && rec.remaining > 0 && rec.remaining <= rec.total) {
    // séance interrompue : on reprend où l'élève s'était arrêté
    preset = list.find(p => p.key === rec.preset) || first;
    total = rec.total;
    remaining = rec.remaining;
    started = true;
  }
  work = { spec, presets: list, preset: preset.key, total, remaining, started, running: false, finished: false, endAt: 0, tickId: 0 };

  document.getElementById("work-badge").textContent = `${it.serie} • ${it.subject}${it.year ? ` (${it.year})` : ""}`;
  document.getElementById("work-title").textContent = it.title;
  document.getElementById("work-tab-solution").textContent = solTabLabel(solutionState(it));
  document.getElementById("work-clock-note").textContent = workNote();
  document.getElementById("work-presets").innerHTML = list.map(p =>
    `<button type="button" class="work-preset" data-key="${p.key}" onclick="workSetPreset(this.dataset.key)">${esc(p.label)} · ${esc(fmtDuration(p.minutes))}</button>`).join("");
  document.getElementById("work-text").value = (rec && rec.text) || "";
  document.getElementById("work-saved").textContent = "";
  hideWorkResult();
  renderStatementInto(workPane("statement"), it, x => currentWorkItem === x, "Le sujet s'ouvre dans un nouvel onglet. Reviens ici pour écrire ta copie : le chrono continue.");
  renderSolutionInto(workPane("solution"), it, x => currentWorkItem === x);
  workPaint();
  ["statement", "copy", "solution"].forEach(t => {
    workPane(t).classList.toggle("hidden", t !== "statement");
    document.getElementById("work-tab-" + t).classList.toggle("active", t === "statement");
  });
  openModal("work-modal");
}

function closeWorkspace() {
  if (work) {
    if (work.running) workPause();
    if (currentWorkItem && workSaveTimer) workSaveText();
    workPersist();
    clearInterval(work.tickId);
  }
  work = null;
  currentWorkItem = null;
  viewerSession += 1;
  releaseViewerUrls();
  closeModal("work-modal");
  renderWorkHistory();
}

// Les dernières séances de l'élève connecté, avec un bouton pour les reprendre.
function renderWorkHistory() {
  const mine = workReadAll()[workUserKey()] || {};
  const everything = [...allExercises, ...allAnnales];
  const rows = Object.keys(mine)
    .map(id => ({ id, rec: mine[id], it: everything.find(x => x.id === id) }))
    .filter(r => r.it && isAvailable(r.it) && (r.rec.started || (r.rec.text || "").trim()))
    .sort((a, b) => (b.rec.updated || 0) - (a.rec.updated || 0));
  fillWorkHistory("work-history", rows.filter(r => !RUBRIQUE_KINDS.includes(kindOf(r.it))).slice(0, 3));
  Object.values(RUBRIQUES).filter(R => R.kind !== "cours").forEach(R =>
    fillWorkHistory(R.prefix + "-history", rows.filter(r => kindOf(r.it) === R.kind).slice(0, 3)));
}
function fillWorkHistory(boxId, rows) {
  const box = document.getElementById(boxId);
  if (!box) return;
  if (!rows.length) { box.innerHTML = ""; return; }
  box.innerHTML = `<h4>Tes dernières séances</h4><ul class="work-hist">` + rows.map(({ id, rec, it }) => {
    const state = rec.finished ? `Terminée · ${fmtDuration(Math.max(1, Math.round((rec.spent || 0) / 60)))} de travail`
      : rec.started ? `En cours · reste ${fmtDuration(Math.max(1, Math.round(rec.remaining / 60)))}`
      : "Copie commencée";
    return `<li><div><strong>${esc(it.title)}</strong><span>${esc(it.serie)} • ${esc(it.subject)} — ${esc(state)}</span></div>
      <button type="button" class="btn-outline-sm" data-id="${esc(id)}" onclick="openWorkspace(this.dataset.id)">${rec.finished ? "Revoir" : "Reprendre"}</button></li>`;
  }).join("") + `</ul>`;
}

// ==================== PAIEMENT PASS ANNUEL 1 000 FCFA ====================
function initPaymentMethodStyling() {
  document.querySelectorAll(".pay-method input").forEach(radio => {
    radio.addEventListener("change", () => {
      document.querySelectorAll(".pay-method").forEach(m => m.classList.remove("selected"));
      radio.closest(".pay-method").classList.add("selected");
    });
  });
}

function processPayment(e) {
  if (SB.on) return sbProcessPayment(e);
  e.preventDefault();
  const operator = document.querySelector("input[name='pay_operator']:checked").value;
  const phone = document.getElementById("pay-phone").value.trim();

  currentUser.hasPass = true;
  currentUser.operator = operator;

  const stuIdx = allStudents.findIndex(s => s.id === currentUser.id);
  if (stuIdx !== -1) {
    allStudents[stuIdx].hasPass = true;
    allStudents[stuIdx].operator = operator;
  }

  const ref = "TX-MB-" + Math.floor(1000 + Math.random() * 9000);
  const nowStr = new Date().toISOString().replace("T", " ").slice(0, 16);

  allTransactions.unshift({
    ref,
    studentName: currentUser.name,
    operator,
    amount: 1000,
    date: nowStr,
    status: "Validé"
  });

  saveStorage();
  updateTopbarUI();
  renderCatalog();
  renderExerciseSection();

  document.getElementById("payment-form-view").classList.add("hidden");
  document.getElementById("payment-receipt-view").classList.remove("hidden");
  document.getElementById("receipt-details").innerHTML = `
    <strong>Référence :</strong> ${ref}<br>
    <strong>Candidat :</strong> ${esc(currentUser.name)} (${esc(currentUser.serie)})<br>
    <strong>Opérateur :</strong> ${esc(operator)} (${esc(phone)})<br>
    <strong>Forfait :</strong> Pass Annuel — Objectif BAC 2027 (12 mois)<br>
    <strong>Montant payé :</strong> 1 000 FCFA
  `;
}

// ----- Présence des élèves (mode serveur) : « En ligne » = vu il y a moins de 5 minutes -----
const PRESENCE_ONLINE_MS = 5 * 60 * 1000;
function presenceOf(s) {
  if (!SB.on || !s || s.lastSeen === undefined) return null; // mode sans serveur : pas de présence
  if (!s.lastSeen) return { online: false, text: "Jamais vu" };
  const d = Date.now() - s.lastSeen;
  if (d < PRESENCE_ONLINE_MS) return { online: true, text: "En ligne" };
  const min = Math.floor(d / 60000);
  if (min < 60) return { online: false, text: `Vu il y a ${min} min` };
  const h = Math.floor(min / 60);
  if (h < 24) return { online: false, text: `Vu il y a ${h} h` };
  const j = Math.floor(h / 24);
  return { online: false, text: j === 1 ? "Vu hier" : `Vu il y a ${j} j` };
}
function presenceHtml(s) {
  const p = presenceOf(s);
  if (!p) return "";
  return `<br><span class="presence ${p.online ? "presence-on" : "presence-off"}" data-presence="${esc(s.id)}">${p.online ? "●" : "○"} ${p.text}</span>`;
}
// Met à jour les pastilles et le compteur sur place, sans refaire le tableau (rien ne saute à l'écran).
function renderAdminPresence() {
  const byId = new Map(allStudents.map(x => [x.id, x]));
  let online = 0;
  allStudents.forEach(x => { const p = presenceOf(x); if (p && p.online) online++; });
  document.querySelectorAll("[data-presence]").forEach(el => {
    const p = presenceOf(byId.get(el.dataset.presence));
    if (!p) return;
    el.className = "presence " + (p.online ? "presence-on" : "presence-off");
    el.textContent = (p.online ? "● " : "○ ") + p.text;
  });
  const k = document.getElementById("kpi-online");
  if (k) {
    k.classList.toggle("hidden", !SB.on);
    k.classList.toggle("is-zero", online === 0);
    k.textContent = online === 0 ? "○ Personne en ligne en ce moment" : `● ${online} en ligne maintenant`;
  }
}

// ==================== TABLEAU DE BORD ADMINISTRATEUR ====================
function renderAdminDashboard() {
  const totalStudents = allStudents.length;
  const paidStudents = allStudents.filter(s => s.hasPass).length;
  // v91 : une décimale (1 Pass sur 292 élèves = 0,3 % et non « 0 % »)
  const conversion = totalStudents > 0 ? Math.round((paidStudents / totalStudents) * 1000) / 10 : 0;
  const revenue = paidStudents * 1000;
  const totalContent = shownAnnales().length + shownExercises().length + shownRubriques().length;

  document.getElementById("kpi-total-students").textContent = totalStudents;
  document.getElementById("kpi-paid-students").textContent = paidStudents;
  document.getElementById("kpi-conversion").textContent = `Taux de conversion : ${conversion.toLocaleString("fr-FR")} %`;
  document.getElementById("kpi-revenue").textContent = revenue.toLocaleString("fr-FR") + " FCFA";
  document.getElementById("kpi-total-items").textContent = totalContent;

  renderAdminStudents();
  renderAdminAnalytics();
  renderAdminTransactions();
  renderAdminCustomList();
  renderAdminPresence();
  if (typeof visitesMarquerAdmin === "function") visitesMarquerAdmin();
  if (SB.on && typeof sbRenderAdminTodo === "function") sbRenderAdminTodo();
  if (typeof renderAdminHome === "function") renderAdminHome(); // v91 : accueil, puces, résumés
}

function switchAdminTab(tabName) {
  if (!document.getElementById("admin-tab-" + tabName)) tabName = "home";
  document.querySelectorAll(".admin-subtab").forEach(b => b.classList.toggle("active", b.dataset.admintab === tabName));
  document.querySelectorAll(".admin-panel").forEach(p => p.classList.add("hidden"));
  document.getElementById("admin-tab-" + tabName).classList.remove("hidden");
  if (typeof admAfterTab === "function") admAfterTab(tabName); // v91 : barre collée sous l'en-tête, défilement, rendu de l'accueil
  if (SB.on && tabName === "chat" && typeof sbAdminRefreshChats === "function") sbAdminRefreshChats().catch(() => {});
  if (tabName === "visites" && typeof visitesCharger === "function") visitesCharger();
  if (SB.on && tabName === "todo" && typeof sbRenderAdminTodo === "function") sbRenderAdminTodo();
}

function renderAdminStudents() {
  const q = document.getElementById("admin-search-student").value.toLowerCase();
  const serie = document.getElementById("admin-filter-serie").value;
  const passFilter = document.getElementById("admin-filter-pass").value;

  const list = allStudents.filter(s => {
    const matchQ = String(s.name || "").toLowerCase().includes(q) || String(s.email || "").toLowerCase().includes(q) || (s.city || "").toLowerCase().includes(q) || (s.school || "").toLowerCase().includes(q);
    const matchSerie = serie === "ALL" || s.serie === serie;
    const matchPass = passFilter === "ALL" || (passFilter === "PAID" ? s.hasPass : !s.hasPass);
    return matchQ && matchSerie && matchPass;
  }).sort((a, b) => {
    if (SB.on) { const pa = presenceOf(a), pb = presenceOf(b); const oa = pa && pa.online ? 1 : 0, ob = pb && pb.online ? 1 : 0; if (oa !== ob) return ob - oa; }
    return String(b.registeredAt || "").localeCompare(String(a.registeredAt || ""));
  });

  const count = document.getElementById("admin-students-count");
  if (count) {
    count.textContent = allStudents.length === 0
      ? (SB.on ? "Aucun élève inscrit pour le moment." : "Aucun élève inscrit sur cet appareil pour le moment.")
      : (list.length === allStudents.length
          ? `${allStudents.length} élève(s) inscrit(s)${SB.on ? "" : " sur cet appareil"}.`
          : `${list.length} élève(s) affiché(s) sur ${allStudents.length} inscrit(s).`);
  }

  if (typeof admSyncStudentChips === "function") admSyncStudentChips();
  const tbody = document.getElementById("admin-students-tbody");
  if (!list.length) {
    tbody.innerHTML = `<tr><td colspan="6" class="empty-cell" style="text-align:center;padding:1.4rem;color:var(--slate-500);">${allStudents.length ? "Aucun élève ne correspond à cette recherche." : "Aucun élève inscrit pour le moment. Les comptes créés sur cet appareil apparaîtront ici."}</td></tr>`;
    return;
  }
  tbody.innerHTML = list.map(s => `
    <tr>
      <td data-label="Candidat"><span class="cell-stack"><strong>${esc(s.name)}</strong>${presenceHtml(s)}</span></td>
      <td data-label="Série, ville et lycée"><span class="cell-stack"><span><span class="tag-serie">${esc(s.serie)}</span> • ${esc(s.city || "Mali")}</span>${s.school ? `<br><small>${esc(s.school)}</small>` : ""}</span></td>
      <td data-label="Contact" class="cell-wrap">${esc(s.email)}</td>
      <td data-label="Inscription">${esc(s.registeredAt)}</td>
      <td data-label="Statut du Pass">
        ${s.status === "SUSPENDED"
          ? `<span class="status-badge status-suspended">Suspendu</span>`
          : (s.hasPass
              ? `<span class="status-badge status-paid">Pass Actif (1 000 F)</span>`
              : `<span class="status-badge status-free">Gratuit</span>`)}
      </td>
      <td data-label="Actions" class="cell-actions">
        <button class="admin-btn-xs" data-id="${esc(s.id)}" onclick="viewStudentDetail(this.dataset.id)">👁️ Fiche</button>
        <button class="admin-btn-xs" data-id="${esc(s.id)}" onclick="adminToggleStudentPass(this.dataset.id)">
          ${s.hasPass ? "Révoquer Pass" : "Activer Pass"}
        </button>
        <button class="admin-btn-xs text-danger" data-id="${esc(s.id)}" onclick="adminToggleSuspend(this.dataset.id)">
          ${s.status === "SUSPENDED" ? "Réactiver" : "Suspendre"}
        </button>
        <button class="admin-btn-xs text-danger" data-id="${esc(s.id)}" onclick="adminDeleteStudent(this.dataset.id)" title="Supprimer le compte : l'élève pourra se réinscrire">🗑️ Supprimer</button>
      </td>
    </tr>
  `).join("");
}

function viewStudentDetail(id) {
  const s = allStudents.find(st => st.id === id);
  if (!s) return;
  document.getElementById("student-detail-body").innerHTML = `
    <div style="line-height:1.8;font-size:0.92rem;">
      <p><strong>Nom complet :</strong> ${s.noName ? "Non renseigné" : esc(s.name)}</p>
      <p><strong>Identifiant / E-mail :</strong> ${esc(s.email)}</p>
      <p><strong>Série du Bac :</strong> ${esc(s.serie)}</p>
      <p><strong>Ville :</strong> ${esc(s.city || "Non renseignée")}</p>
      <p><strong>Lycée :</strong> ${esc(s.school || "Non renseigné")}</p>
      <p><strong>WhatsApp :</strong> ${esc(s.phone || "Non renseigné")}</p>
      <p><strong>Date d'inscription :</strong> ${esc(s.registeredAt)}</p>
      ${(() => { const p = presenceOf(s); if (!p) return ""; const when = s.lastSeen ? new Date(s.lastSeen).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : ""; return `<p><strong>Dernière visite :</strong> ${p.online ? "● En ligne maintenant" : p.text}${when && !p.online ? " (" + when + ")" : ""}</p>`; })()}
      <p><strong>Objectif BAC 2027 (Pass Annuel) :</strong> ${s.hasPass ? "✅ Ouvert (1 000 FCFA / an)" : "❌ Compte gratuit"}</p>
      <p><strong>Opérateur :</strong> ${esc(s.operator || "-")}</p>
      <p><strong>État du compte :</strong> ${esc(s.status)}</p>
    </div>
    ${SB.on ? `
    <div class="admin-msg-box">
      <label for="admin-msg-text"><strong>Écrire à cet élève</strong> (il le lira dans sa Messagerie)</label>
      <textarea id="admin-msg-text" maxlength="1000" rows="3" placeholder="Ex : Ton Pass est activé, bonne révision !"></textarea>
      <button type="button" class="admin-btn-xs" data-id="${esc(s.id)}" onclick="sbAdminSendMessage(this.dataset.id)">✉️ Envoyer le message</button>
    </div>` : ""}
  `;
  openModal("student-detail-modal");
}

function adminToggleStudentPass(id) {
  if (SB.on) { sbAdminTogglePass(id); return; }
  const s = allStudents.find(st => st.id === id);
  if (!s) return;
  s.hasPass = !s.hasPass;
  if (s.hasPass && (!s.operator || s.operator === "-")) s.operator = "Activation Admin";
  saveStorage();
  renderAdminDashboard();
}

function adminDeleteStudent(id) {
  if (SB.on) { sbAdminDeleteStudent(id); return; }
  const s = allStudents.find(st => st.id === id);
  if (!s) return;
  if (!confirm(`Supprimer le compte de ${s.name} (${s.email}) sur cet appareil ?\n\nCette personne pourra ensuite s'inscrire de nouveau.`)) return;
  allStudents = allStudents.filter(st => st.id !== id);
  saveStorage();
  renderAdminDashboard();
}

function adminToggleSuspend(id) {
  if (SB.on) { sbAdminToggleSuspend(id); return; }
  const s = allStudents.find(st => st.id === id);
  if (!s) return;
  s.status = s.status === "SUSPENDED" ? "ACTIVE" : "SUSPENDED";
  saveStorage();
  renderAdminDashboard();
}

function renderAdminAnalytics() {
  const seriesList = SERIES_LIST.map(x => x.code);
  const total = Math.max(allStudents.length, 1);

  document.getElementById("chart-series-bars").innerHTML = seriesList.map(ser => {
    const count = allStudents.filter(s => s.serie === ser).length;
    const pct = Math.round((count / total) * 100);
    return `
      <div class="bar-row">
        <div class="bar-label-line"><span>Série ${ser}</span><span>${count} élève(s) (${pct}%)</span></div>
        <div class="bar-track"><div class="bar-fill" style="width:${pct}%"></div></div>
      </div>
    `;
  }).join("");

  const operators = ["Orange Money Mali", "Moov Money Mali", "Chariow"];
  const paidTotal = Math.max(allTransactions.length, 1);
  document.getElementById("chart-operators-bars").innerHTML = operators.map(op => {
    const count = allTransactions.filter(t => t.operator === op).length;
    const pct = Math.round((count / paidTotal) * 100);
    return `
      <div class="bar-row">
        <div class="bar-label-line"><span>${op}</span><span>${count} paiement(s) (${pct}%)</span></div>
        <div class="bar-track"><div class="bar-fill" style="width:${pct}%"></div></div>
      </div>
    `;
  }).join("");
}

function renderAdminTransactions() {
  const tbody = document.getElementById("admin-transactions-tbody");
  if (!allTransactions.length) {
    tbody.innerHTML = `<tr><td colspan="6" class="empty-cell" style="text-align:center;padding:1.4rem;color:var(--slate-500);">Aucun paiement enregistré pour le moment.</td></tr>`;
    return;
  }
  tbody.innerHTML = allTransactions.map(tx => `
    <tr>
      <td data-label="Référence"><strong>${esc(tx.ref)}</strong></td>
      <td data-label="Candidat">${esc(tx.studentName)}</td>
      <td data-label="Paiement par">${esc(tx.operator)}</td>
      <td data-label="Montant"><strong>${Number(tx.amount).toLocaleString("fr-FR")} FCFA</strong></td>
      <td data-label="Date">${esc(tx.date)}</td>
      <td data-label="Statut">${tx.rawStatus === "pending"
        ? `<span class="status-badge status-free">${esc(tx.status)}</span>
           <button class="admin-btn-xs" data-id="${esc(tx.id)}" onclick="sbAdminPayment(this.dataset.id, 'validate')">✅ Valider</button>
           <button class="admin-btn-xs text-danger" data-id="${esc(tx.id)}" onclick="sbAdminPayment(this.dataset.id, 'refuse')">✕ Refuser</button>`
        : `<span class="status-badge ${tx.rawStatus === "failed" ? "status-suspended" : "status-paid"}">${esc(tx.status)}</span>`}</td>
    </tr>
  `).join("");
}

// Ajout de contenu depuis l'Admin : le sujet (et son corrigé) s'envoient en PDF, Word ou photo.
document.getElementById("new-item-category")?.addEventListener("change", e => {
  document.getElementById("new-item-term-group").classList.toggle("hidden", e.target.value !== "term");
});
document.getElementById("admin-add-content-form")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const form = e.target;
  const btn = form.querySelector('button[type="submit"]');
  const chosen = document.getElementById("new-item-category").value;
  // devoirs, cours, sujets de trimestre et sujets en photo sont rangés avec les exercices ; leur type les place dans leur rubrique
  const KIND_FOR = { annale: "bac", exercise: "exercices", homework: "devoir", course: "cours", term: "trimestre", photo: "photo" };
  const category = chosen === "annale" ? "annale" : "exercise";
  const term = chosen === "term" ? parseInt(document.getElementById("new-item-term").value, 10) : 0;
  const serie = document.getElementById("new-item-serie").value;
  const subject = document.getElementById("new-item-subject").value.trim();
  const year = document.getElementById("new-item-year").value.trim();
  const title = document.getElementById("new-item-title").value.trim();
  const statement = document.getElementById("new-item-statement").value.trim();
  const solution = document.getElementById("new-item-solution").value.trim();
  const fileList = [...document.getElementById("new-item-file").files];
  const solFileList = [...document.getElementById("new-item-file-solution").files];

  if (!fileList.length && !statement) {
    alert("Ajoute le fichier du sujet (PDF, Word ou photo), ou écris l'énoncé.");
    return;
  }
  const problem = checkFiles(fileList, "Sujet") || checkFiles(solFileList, "Corrigé");
  if (problem) { alert(problem); return; }

  const id = "custom-" + Date.now();
  const label = btn.textContent;
  btn.disabled = true;
  btn.textContent = "Enregistrement…";
  if (SB.on) {
    // Mode serveur : les fichiers partent sur le serveur et le sujet est vu par tous les élèves.
    const coefV = parseInt(document.getElementById("new-item-coef").value, 10);
    try {
      const item = await sbAdminAddContent({
        id, category, kind: KIND_FOR[chosen] || "exercices", serie, subject, year, title, statement, solution, term,
        coef: coefV, fileList, solFileList,
        summary: statement ? statement.slice(0, 115) + "..." : `Sujet ajouté par l'administration (${fileLabel(fileList.map(f => ({ name: f.name, type: f.type })))}).`
      });
      (category === "annale" ? allAnnales : allExercises).unshift(item);
      renderCatalog(); renderExerciseSection(); renderRubriques(); renderAdminDashboard();
      form.reset();
      document.getElementById("new-item-term-group").classList.add("hidden");
      alert("Le sujet a été publié sur MON BAC !");
    } catch (err) {
      alert("Le sujet n'a pas pu être publié : " + (err.message || "erreur inconnue"));
    }
    btn.disabled = false;
    btn.textContent = label;
    return;
  }
  let files = [];
  let filesSolution = [];
  try {
    files = await storeFiles(id, "s", fileList);
    filesSolution = await storeFiles(id, "c", solFileList);
  } catch (err) {
    await Promise.all([...files, ...filesSolution].map(m => fileRemove(m.key).catch(() => {})));
    btn.disabled = false;
    btn.textContent = label;
    alert("Les fichiers n'ont pas pu être enregistrés : la mémoire du navigateur est peut-être pleine. Essaie avec moins de fichiers ou des fichiers plus légers.");
    return;
  }
  try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch (err) { /* facultatif */ }

  const newItem = {
    id,
    category,
    kind: KIND_FOR[chosen] || "exercices",
    serie,
    subject,
    year,
    title,
    summary: statement ? statement.slice(0, 115) + "..." : `Sujet ajouté par l'administration (${fileLabel(files)}).`,
    source: "MON BAC"
  };
  // Le coefficient (facultatif) règle le chronomètre de l'espace de travail ; sinon la durée est déduite de la matière.
  const coef = parseInt(document.getElementById("new-item-coef").value, 10);
  if (coef >= 1 && coef <= 8) newItem.coef = coef;
  if (term >= 1 && term <= 3) newItem.term = term;
  if (statement) newItem.statement = statement;
  if (files.length) newItem.files = files;
  if (solution) newItem.solution = solution;
  if (filesSolution.length) newItem.filesSolution = filesSolution;

  if (category === "annale") allAnnales.unshift(newItem);
  else allExercises.unshift(newItem);

  saveStorage();
  renderCatalog();
  renderExerciseSection();
  renderAdminDashboard();
  form.reset();
  document.getElementById("new-item-term-group").classList.add("hidden");
  btn.disabled = false;
  btn.textContent = label;
  alert("Le sujet a été publié sur MON BAC !");
});

// Liste des sujets ajoutés par l'admin : rubrique où le sujet se range, date d'ajout, fichiers, et suppression.
const RUBRIQUE_DE = { bac: "Annales du Bac", blanc: "Annales du Bac", composition: "Annales du Bac", exercices: "Exercices", recueil: "Exercices", photo: "Sujets en photo", devoir: "Devoirs", cours: "Cours", trimestre: "Trimestre" };
function customRubrique(i) {
  const base = RUBRIQUE_DE[kindOf(i)] || "Exercices";
  return i.term && TERM_LABEL[i.term] ? `${base} (${TERM_LABEL[i.term]})` : base;
}
// L'identifiant « custom-<heure en millisecondes> » donne le moment de l'ajout.
function customAddedAt(id) {
  const t = Number(String(id).replace(/^custom-/, ""));
  if (!(t > 1.5e12 && t < 4e12)) return "";
  const d = new Date(t);
  return d.toLocaleDateString("fr-FR") + " à " + d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
}
// Ce que contient un sujet ajouté : fichiers (avec leurs noms) et textes écrits, pour le sujet et pour le corrigé.
function customContent(i) {
  const part = (metas, written, writtenLabel) => {
    const bits = [];
    const n = (metas || []).length;
    if (n) bits.push(`${n} fichier${n > 1 ? "s" : ""} (${metas.map(m => esc(m.name)).join(", ")})`);
    if (written) bits.push(writtenLabel);
    return bits.join(" + ") || "aucun";
  };
  return { sujet: part(i.files, i.statement, "énoncé écrit"), corrige: part(i.filesSolution, i.solution || i.solHasText, "corrigé écrit") };
}
function renderAdminCustomList() {
  const box = document.getElementById("admin-custom-list");
  if (!box) return;
  const mine = [...allAnnales, ...allExercises].filter(i => String(i.id).startsWith("custom-"));
  if (!mine.length) {
    box.innerHTML = `<p class="link-note">Aucun sujet ajouté par l'administration pour le moment.</p>`;
    return;
  }
  // Sans année (fiches d'exercices), seul un même titre compte comme doublon possible.
  const same = (a, b) => a.id !== b.id && a.serie === b.serie && a.subject === b.subject && String(a.year) === String(b.year) && kindOf(a) === kindOf(b) && (String(a.year || "") !== "" || a.title === b.title);
  box.innerHTML = `<h3>Sujets ajoutés par l'administration (${mine.length})</h3>` + mine.map(i => {
    const c = customContent(i);
    const added = customAddedAt(i.id);
    const dup = mine.some(o => same(i, o));
    const hasSujet = (i.files && i.files.length) || i.statement;
    const hasCorrige = (i.filesSolution && i.filesSolution.length) || i.solution || i.solHasText;
    return `<div class="custom-row">
      <div class="custom-info">
        <strong>${esc(i.title)}</strong>
        <span class="custom-tag">📍 Rubrique : ${esc(customRubrique(i))}</span>
        <span class="link-note">${esc(i.serie)} • ${esc(i.subject)}${i.year ? ` • ${esc(i.year)}` : ""}</span>
        ${added ? `<span class="link-note">Ajouté le ${esc(added)}</span>` : ""}
        <span class="link-note"><b>Sujet :</b> ${c.sujet}</span>
        <span class="link-note"><b>Corrigé :</b> ${c.corrige}</span>
        ${dup ? `<span class="custom-warn">⚠ Doublon possible : un autre sujet a la même rubrique, la même série, la même matière et la même année.</span>` : ""}
      </div>
      <div class="custom-actions">
        ${hasSujet ? `<button type="button" class="btn-outline-sm" data-id="${esc(i.id)}" onclick="openViewer(this.dataset.id, 'statement')">👁 Voir le sujet</button>` : ""}
        ${hasCorrige ? `<button type="button" class="btn-outline-sm" data-id="${esc(i.id)}" onclick="openViewer(this.dataset.id, 'solution')">👁 Voir le corrigé</button>` : ""}
        <button type="button" class="btn-outline-sm" data-id="${esc(i.id)}" onclick="deleteCustomItem(this.dataset.id)">🗑 Supprimer</button>
      </div>
    </div>`;
  }).join("");
}

async function deleteCustomItem(id) {
  const item = [...allAnnales, ...allExercises].find(i => i.id === id);
  if (!item) return;
  const c = customContent(item);
  const strip = t => t.replace(/&amp;|&lt;|&gt;|&quot;|&#39;/g, m => ({ "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'" }[m]));
  const added = customAddedAt(item.id);
  if (!confirm(`Supprimer « ${item.title} » ?\n\nRubrique : ${customRubrique(item)}\n${item.serie} • ${item.subject}${item.year ? ` • ${item.year}` : ""}${added ? `\nAjouté le ${added}` : ""}\nSujet : ${strip(c.sujet)}\nCorrigé : ${strip(c.corrige)}\n\nLe sujet et ses fichiers seront effacés définitivement.`)) return;
  if (SB.on) {
    try { await sbAdminDeleteItem(item); } catch (err) { alert("Suppression impossible : " + (err.message || "erreur inconnue")); return; }
  }
  const metas = [...(item.files || []), ...(item.filesSolution || [])];
  await Promise.all(metas.map(m => fileRemove(m.key).catch(() => {})));
  allAnnales = allAnnales.filter(i => i.id !== id);
  allExercises = allExercises.filter(i => i.id !== id);
  favorites = favorites.filter(x => x !== id);
  completed = completed.filter(x => x !== id);
  saveStorage();
  renderCatalog();
  renderExerciseSection();
  renderAdminDashboard();
  updateProgressStats();
}

function exportStudentsCSV() {
  // Cellules entre guillemets ; une cellule qui commence par = + - @ est neutralisée pour que le tableur ne l'exécute pas.
  const cell = v => {
    let s = String(v == null ? "" : v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return '"' + s.replace(/"/g, '""') + '"';
  };
  const headers = ["Nom", "Email", "Serie", "Ville", "Lycee", "WhatsApp", "Inscription", "Pass_Annuel_1000F", "Operateur", "Statut"];
  const rows = allStudents.map(s => [s.noName ? "" : s.name, s.email, s.serie, s.city || "", s.school || "", s.phone || "", s.registeredAt, s.hasPass ? "OUI" : "NON", s.operator || "", s.status].map(cell).join(","));
  const csv = "\uFEFF" + [headers.map(cell).join(","), ...rows].join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "MON_BAC_Inscrits.csv";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ==================== UTILITAIRES MODALES ====================
function openModal(id) {
  if (id === "payment-modal") {
    document.getElementById("payment-form-view").classList.remove("hidden");
    document.getElementById("payment-receipt-view").classList.add("hidden");
    if (typeof sbPaySetup === "function") sbPaySetup();
    bac27PayIntro(); // v75 : présentation avant le paiement
    bac27PreparePayment();
  }
  if (id === "terms-modal") renderTermsContact();
  document.getElementById(id).classList.remove("hidden");
}

function closeModal(id) {
  document.getElementById(id).classList.add("hidden");
}

// ==================== MON PARCOURS (v27) : progression, conseils de méthode, planning de révision ====================
// v90 : la progression (fiches faites, favoris), la dernière fiche ouverte et le planning restent d'abord sur l'appareil, puis sont copiés sur le compte de l'élève (table user_progress, lisible par lui seul) : voir sbProgress* dans supabase.js.
const MP_DAYS = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"];
const MP_FULL = "Sujet complet (conditions réelles)";
const MP_FREE = "Révision libre";
const MP_REST = "Repos";
let mpTabName = "home";

// Conseils de méthode : texte écrit pour MON BAC, sans renvoi vers un autre site.
const MP_METHOD = [
  { t: "Organiser ses révisions", open: true, li: [
    "Un planning réaliste vaut mieux qu'un grand programme : 1 h 30 chaque jour vaut mieux que 6 h un seul jour.",
    "Donne plus de temps aux matières à gros coefficient de ta série, sans oublier les autres.",
    "Alterne dans la journée une matière de calcul et une matière de rédaction.",
    "Travaille par séances de 45 à 50 minutes, puis fais 10 minutes de pause. Garde le téléphone loin de toi pendant la séance.",
    "À la fin de chaque séance, note ce que tu n'as pas compris et pose la question à un camarade ou à ton professeur."
  ] },
  { t: "S'entraîner avec les annales", li: [
    "Commence par les sujets des dernières années : ils sont les plus proches de ce qu'on te demandera.",
    "Fais le sujet en conditions réelles : sans le cours, avec le chronomètre (rubrique Exercices, bouton « Travailler »).",
    "Corrige ensuite avec le corrigé et recopie tes erreurs dans un cahier : l'énoncé, ton erreur, la bonne méthode.",
    "Refais les exercices ratés une semaine plus tard, sans regarder le corrigé.",
    "Regarde les cinq derniers sujets d'une matière : les thèmes qui reviennent sont ceux à travailler en premier.",
    "Appuie sur ✓ sur la fiche quand tu as fini : ta progression s'affiche ici."
  ] },
  { t: "Gérer son temps le jour de l'examen", li: [
    "Lis tout le sujet avant d'écrire, pendant 5 à 10 minutes, et repère les questions qui rapportent le plus de points.",
    "Répartis ton temps selon le barème : une partie sur beaucoup de points mérite plus de temps.",
    "Commence par ce que tu maîtrises le mieux, pour être en confiance.",
    "Si tu bloques plus de 10 minutes sur une question, passe à la suite et reviens-y à la fin.",
    "Garde 10 minutes à la fin pour te relire : fautes de calcul, unités, questions oubliées."
  ] },
  { t: "Soigner sa copie", li: [
    "Écris lisiblement, numérote chaque question et laisse de l'espace entre les réponses.",
    "Explique ta démarche : une réponse fausse mais bien raisonnée peut quand même rapporter des points.",
    "Souligne ou encadre tes résultats et n'oublie pas les unités.",
    "Évite les ratures : barre d'un seul trait propre."
  ] },
  { t: "Conseils par type de matière", li: [
    "Mathématiques : refais les démonstrations du cours, apprends les formules en les utilisant, et vérifie le sens de ton résultat (signe, unité, ordre de grandeur).",
    "Physique et chimie : sache écrire les formules avec leurs unités, fais des schémas et refais les exercices types.",
    "SVT : des schémas annotés et un vocabulaire précis comptent beaucoup.",
    "Philosophie et français : prépare un plan clair (introduction, développement, conclusion) et appuie chaque idée sur un exemple précis.",
    "Histoire et géographie : retiens des repères (dates, lieux, noms) et entraîne-toi à faire un plan et un croquis.",
    "Langues : lis et écris un peu chaque jour, et révise le vocabulaire et les temps des verbes.",
    "Économie, comptabilité et gestion : refais les cas pratiques en soignant la présentation des tableaux et des calculs."
  ] },
  { t: "Si tu te sens en retard", li: [
    "Ne cherche pas à tout rattraper : choisis dans chaque matière 3 chapitres qui tombent souvent aux annales.",
    "Commence par les chapitres les plus faciles à gagner, puis passe aux plus difficiles.",
    "Mets-toi un objectif simple par jour (un exercice, une leçon) et coche-le dans le planning.",
    "Demande de l'aide tôt : un camarade qui a compris peut t'expliquer en 10 minutes ce qui te bloque depuis une semaine."
  ] },
  { t: "La veille et le jour J", li: [
    "La veille : relis tes fiches sans te lancer dans du nouveau, prépare ta convocation, ta pièce d'identité et ton matériel, et couche-toi tôt.",
    "Renseigne-toi auprès de ton établissement sur ce qui est autorisé (calculatrice, matériel de géométrie).",
    "Le jour J : prends un petit-déjeuner, emporte de l'eau et arrive en avance au centre d'examen.",
    "Une fois l'épreuve finie, ne refais pas le sujet avec les autres : pense à la suivante."
  ] },
  { t: "Santé et concentration", li: [
    "Dors 7 à 8 heures : le cerveau range ce que tu as appris pendant la nuit.",
    "Mange à heures régulières, bois de l'eau et bouge un peu chaque jour.",
    "Si le stress monte, respire lentement pendant une minute : inspire 4 secondes, expire 6 secondes.",
    "Parle à quelqu'un de ce qui t'inquiète : tu n'as pas à porter ça seul."
  ] }
];

// v89 : deux leçons mises en avant (comment apprendre, comment planifier). L'une est la « leçon de la semaine », elles alternent chaque semaine.
const MP_LESSONS = [
  { id: "apprendre", badge: "Apprendre", t: "Comment apprendre une leçon", teaser: "5 étapes : lire, faire sa fiche, se tester, s'exercer, y revenir.", steps: [
    "Lis la leçon en entier une première fois, sans rien copier : tu cherches l'idée générale.",
    "Relis en repérant les définitions, les formules et les règles. Fais une fiche d'une page avec seulement l'essentiel.",
    "Cache ta fiche et écris de mémoire ce que tu retiens. Compare, puis note ce qui manque.",
    "Fais deux ou trois exercices sur cette leçon, puis vérifie avec le corrigé.",
    "Reviens sur ta fiche le lendemain, puis une semaine plus tard, pendant 10 minutes."
  ] },
  { id: "planifier", badge: "Planifier", t: "Comment planifier ta semaine", teaser: "5 étapes : tes créneaux, tes séances, tes matières, ton repos, ton bilan.", steps: [
    "Note tes heures de cours et tes obligations, puis repère tes créneaux libres chaque jour.",
    "Prévois des séances de 1 h 30 à 2 h, avec une pause de 10 minutes.",
    "Donne plus de séances aux matières qui comptent le plus dans ta série et à celles où tu as du mal.",
    "Garde un jour pour un sujet complet en conditions réelles, et un jour de repos.",
    "Chaque soir, coche ta séance. Le dimanche, regarde ta semaine et ajuste la suivante."
  ], action: { label: "Faire mon planning", tab: "plan" } }
];
function mpLessonOfWeek() {
  const w = parseInt(String(mpWeekKey(new Date())).split("-W")[1], 10) || 0;
  return MP_LESSONS[w % MP_LESSONS.length];
}

function mpStoreKey(n) { return "monbac_" + n + "_" + ((currentUser && (currentUser.id || currentUser.email)) || "anon"); }
function mpLoad(n, def) {
  try { const v = JSON.parse(localStorage.getItem(mpStoreKey(n))); return v == null ? def : v; } catch (e) { return def; }
}
function mpSave(n, v) {
  try { localStorage.setItem(mpStoreKey(n), JSON.stringify(v)); } catch (e) { /* stockage plein ou bloqué : on continue sans */ }
  if (typeof sbProgressChanged === "function") sbProgressChanged(); // v90 : copie sur le compte
}
function mpSerie() {
  const s = currentUser && currentUser.serie;
  return SERIES_LIST.some(x => x.code === s) ? s : "";
}
function mpSerieName(code) { const x = SERIES_LIST.find(y => y.code === code); return x ? x.name : code; }
// Les fiches de la série de l'élève (toutes les séries si le compte n'en a pas).
function mpItems() {
  const serie = mpSerie();
  const all = [...shownAnnales(), ...shownExercises(), ...shownRubriques()];
  return serie ? all.filter(i => i.serie === serie) : all;
}
function mpSubjects(items) {
  const m = new Map();
  items.forEach(i => {
    const k = i.subject || "Autres";
    const r = m.get(k) || { name: k, total: 0, done: 0 };
    r.total += 1;
    if (completed.includes(i.id)) r.done += 1;
    m.set(k, r);
  });
  return [...m.values()].sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, "fr"));
}
function mpWeekKey(d) {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7));
  const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  return t.getUTCFullYear() + "-W" + String(Math.ceil(((t - y0) / 864e5 + 1) / 7)).padStart(2, "0");
}
function mpTodayIdx() { return (new Date().getDay() + 6) % 7; }

function mpDefaultDays(subs) {
  const d = [];
  for (let i = 0; i < 5; i++) d.push(subs.length ? subs[i % subs.length] : MP_FREE);
  d.push(MP_FULL); d.push(MP_REST);
  return d;
}
// Le planning change de semaine : les « fait » repartent à zéro, le choix des matières reste.
function mpPlanGet() {
  const wk = mpWeekKey(new Date());
  let p = mpLoad("plan", null);
  if (!p || !Array.isArray(p.days) || p.days.length !== 7) {
    p = { days: mpDefaultDays(mpSubjects(mpItems()).slice(0, 5).map(s => s.name)), done: [], week: wk };
  }
  if (p.week !== wk) { p.week = wk; p.done = []; p.fin = {}; }
  p.done = MP_DAYS.map((_, i) => !!(p.done && p.done[i]));
  p.fin = p.fin && typeof p.fin === "object" ? p.fin : {}; // v89 : la fiche marquée révisée par « J'ai fini la séance », jour par jour
  return p;
}
function mpPlanSet(i, value) {
  const p = mpPlanGet();
  if (!(i >= 0 && i < 7)) return;
  p.days[i] = String(value || MP_FREE);
  if (p.days[i] === MP_REST) p.done[i] = false;
  mpSave("plan", p);
  renderParcours();
}
function mpPlanToggle(i) {
  const p = mpPlanGet();
  if (!(i >= 0 && i < 7) || p.days[i] === MP_REST) return;
  p.done[i] = !p.done[i];
  mpSave("plan", p);
  renderParcours();
}
function mpPlanReset() {
  const p = { days: mpDefaultDays(mpSubjects(mpItems()).slice(0, 5).map(s => s.name)), done: [], week: mpWeekKey(new Date()) };
  mpSave("plan", p);
  renderParcours();
}
function mpPlanCounts(p) {
  const total = p.days.filter(d => d !== MP_REST).length;
  const done = p.days.filter((d, i) => d !== MP_REST && p.done[i]).length;
  return { total, done };
}

// Dernière fiche ouverte (pour « Reprendre »).
function mpNoteOpened(id) {
  if (!id || !currentUser) return;
  mpSave("last", String(id));
}
document.addEventListener("click", e => {
  const btn = e.target && e.target.closest ? e.target.closest(".exam-card .card-actions a, .exam-card .card-actions button") : null;
  if (!btn) return;
  const mark = btn.closest(".exam-card").querySelector(".card-mark[data-id]");
  if (mark) mpNoteOpened(mark.dataset.id);
}, true);

// Compte à rebours : BAC_DATE (data.js, au format AAAA-MM-JJ) reste vide tant que la date du Bac n'est pas connue.
function mpCountdown() {
  if (typeof BAC_DATE === "undefined" || !/^\d{4}-\d{2}-\d{2}$/.test(String(BAC_DATE || ""))) return null;
  const end = new Date(BAC_DATE + "T00:00:00");
  if (isNaN(end)) return null;
  const days = Math.ceil((end - new Date()) / 864e5);
  return days > 0 ? { days, weeks: Math.floor(days / 7) } : null;
}
function mpFrDate(d) { return d.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" }); }

function mpPassHtml() {
  const u = currentUser;
  if (!u || u.isAdmin) return "";
  const go = `<button type="button" class="btn-gold-sm" onclick="switchMainView('bac2027')"><svg class="ico" aria-hidden="true"><use href="#i-target"/></svg>Voir Objectif BAC 2027</button>`;
  if (u.hasPass) {
    let when = "";
    const end = u.passUntil ? new Date(u.passUntil) : null;
    if (end && !isNaN(end)) {
      const d = Math.max(0, Math.ceil((end - new Date()) / 864e5));
      when = ` Il te reste ${d} jour${d > 1 ? "s" : ""} (jusqu'au ${mpFrDate(end)}).`;
    }
    return `<div class="mp-card mp-pass on"><strong>✅ Objectif BAC 2027 ouvert</strong><p>Tous les chapitres sont ouverts.${esc(when)}</p>${go}</div>`;
  }
  if (u.pendingPayment) {
    return `<div class="mp-card mp-pass"><strong>⏳ Demande de Pass en cours</strong><p>Ton paiement est en cours de vérification. Tu seras prévenu dans ta messagerie dès que « Objectif BAC 2027 » est ouvert.</p></div>`;
  }
  return `<div class="mp-card mp-pass"><strong>🎯 Objectif BAC 2027</strong><p>Les sujets et les corrigés sont gratuits. Cette rubrique montre les chapitres qui reviennent le plus dans les sujets passés (Pass Annuel : 1 000 FCFA pour 12 mois).</p>${go}</div>`;
}

// La fiche proposée pour un jour du planning : on préfère une fiche qui a un corrigé, puis la plus récente.
function mpSuggestion(items, plan, dayIdx, excludeId) {
  const idx = dayIdx == null ? mpTodayIdx() : dayIdx;
  const subj = plan.days[idx];
  if (!subj || subj === MP_REST || subj === MP_FREE) return null;
  let pool = items.filter(i => !completed.includes(i.id) && i.id !== excludeId);
  pool = subj === MP_FULL ? pool.filter(i => kindOf(i) === "bac") : pool.filter(i => i.subject === subj);
  pool.sort((a, b) => (hasSolutionContent(b) ? 1 : 0) - (hasSolutionContent(a) ? 1 : 0) || cmpItems(a, b));
  return pool[0] || null;
}

// J'ai fini la séance : coche la séance du jour et marque la fiche comme révisée (copié sur le compte de l'élève).
function mpFinishSession(id) {
  const i = mpTodayIdx();
  const p = mpPlanGet();
  if (p.days[i] === MP_REST) return;
  p.done[i] = true;
  if (id && !completed.includes(id)) { completed.push(id); p.fin[i] = id; }
  mpSave("plan", p);
  refreshAfterMark();
}
// Annuler : la séance n'est plus cochée et la fiche que « J'ai fini » avait marquée révisée est remise à faire.
function mpUndoSession() {
  const i = mpTodayIdx();
  const p = mpPlanGet();
  p.done[i] = false;
  const id = p.fin[i];
  if (id) {
    delete p.fin[i];
    const k = completed.indexOf(id);
    if (k !== -1) completed.splice(k, 1);
  }
  mpSave("plan", p);
  refreshAfterMark();
}

function mpWeekHtml(plan) {
  const idx = mpTodayIdx();
  const dots = MP_DAYS.map((d, i) => {
    const rest = plan.days[i] === MP_REST;
    const on = !rest && plan.done[i];
    const state = rest ? "repos" : on ? "séance faite" : "séance à faire";
    return `<div class="mp-wd${i === idx ? " today" : ""}" role="listitem" aria-label="${d} : ${state}${i === idx ? " (aujourd'hui)" : ""}"><small aria-hidden="true">${d[0]}</small><span class="mp-dot${rest ? " rest" : on ? " on" : ""}" aria-hidden="true">${rest ? "repos" : on ? "✓" : ""}</span></div>`;
  }).join("");
  const pc = mpPlanCounts(plan);
  return `<div class="mp-card mp-weekcard"><strong>Ma semaine</strong><div class="mp-week" role="list">${dots}</div><p>${pc.done} séance${pc.done > 1 ? "s" : ""} faite${pc.done > 1 ? "s" : ""} sur ${pc.total} cette semaine.</p></div>`;
}

function mpTomorrowHtml(items, plan, excludeId) {
  const j = (mpTodayIdx() + 1) % 7;
  const s = plan.days[j];
  if (s === MP_REST) return `<div class="mp-card mp-tomorrow"><small>Demain</small><strong>Jour de repos</strong></div>`;
  if (s === MP_FREE) return `<div class="mp-card mp-tomorrow"><small>Demain</small><strong>Révision libre</strong></div>`;
  const sug = mpSuggestion(items, plan, j, excludeId);
  if (!sug) return `<div class="mp-card mp-tomorrow"><small>Demain</small><strong>${esc(s === MP_FULL ? "Un sujet complet" : s)}</strong></div>`;
  return `<div class="mp-card mp-tomorrow"><small>Demain · ${esc(s === MP_FULL ? "un sujet complet" : s)}</small><strong>${esc(sug.title)}</strong>${hasSolutionContent(sug) ? `<span class="mp-tag-ok">Corrigé disponible</span>` : ""}</div>`;
}

function mpGestes(hasSol) {
  return `<ol class="mp-steps mp-gestes"><li>Fais le sujet sans le cours, chronomètre en main.</li>${hasSol ? `<li>Compare avec le corrigé.</li>` : `<li>Le corrigé de cette fiche arrive bientôt : note ce qui te bloque.</li>`}<li>Recopie tes erreurs : l'énoncé, ton erreur, la bonne méthode.</li></ol>`;
}

function mpRenderHome(items, plan) {
  const u = currentUser || {};
  const pc = mpPlanCounts(plan);
  const first = /@/.test(u.name || "") ? "" : String(u.name || "").trim().split(/\s+/)[0];
  const cd = mpCountdown();
  const idx = mpTodayIdx();
  const dayName = plan.days[idx];
  const dayLabel = dayName === MP_FULL ? "un sujet complet" : dayName;
  const sug = mpSuggestion(items, plan);

  let todayHtml = "";
  if (dayName !== MP_REST && plan.done[idx]) {
    todayHtml = `<div class="mp-card mp-today done"><span class="mp-bigcheck" aria-hidden="true">✓</span><strong>Séance faite</strong><p>Bien joué${first ? " " + esc(first) : ""} : un peu chaque jour, c'est ce qui compte.</p>${mpTomorrowHtml(items, plan, sug && sug.id)}<div class="mp-row-btns"><button type="button" class="btn-outline-sm" onclick="mpTab('method', 'mp-lesson-week')">Lire ma leçon de la semaine</button><button type="button" class="mp-linkbtn" onclick="mpUndoSession()">Annuler la séance faite</button></div></div>`;
  } else if (dayName === MP_REST) {
    todayHtml = `<div class="mp-card mp-today"><strong>😌 Jour de repos</strong><p>Ton planning prévoit du repos aujourd'hui. Un cerveau reposé retient mieux.</p></div>`;
  } else if (sug) {
    todayHtml = `<section class="mp-today-wrap" aria-label="Séance du jour">
      <h3 class="mp-h3"><span class="mp-badge">Aujourd'hui</span> ${esc(dayLabel)}</h3>
      <p class="mp-note">Prévois 1 h 30 à 2 h, avec une pause de 10 minutes.</p>
      <div class="cards-grid mp-one">${createExamCardHTML(sug)}</div>
      ${mpGestes(hasSolutionContent(sug))}
      <button type="button" class="mp-finish" data-id="${esc(sug.id)}" onclick="mpFinishSession(this.dataset.id)">J'ai fini la séance</button>
    </section>`;
  } else {
    const libre = dayName === MP_FREE;
    todayHtml = `<section class="mp-today-wrap" aria-label="Séance du jour">
      <h3 class="mp-h3"><span class="mp-badge">Aujourd'hui</span> ${esc(libre ? "Révision libre" : dayLabel)}</h3>
      <p class="mp-note">${libre ? "Choisis la matière et la fiche que tu veux revoir dans la liste ci-dessous." : "Tu as déjà révisé toutes les fiches de cette matière. Revois tes erreurs, ou change la matière du jour dans l'onglet Planning."}</p>
      <button type="button" class="mp-finish" onclick="mpFinishSession('')">J'ai fini la séance</button>
    </section>`;
  }

  let lastHtml = "";
  const lastId = mpLoad("last", "");
  const lastItem = lastId ? [...shownAnnales(), ...shownExercises(), ...shownRubriques()].find(i => i.id === lastId) : null;
  if (lastItem && !(sug && sug.id === lastItem.id)) {
    lastHtml = `<h3 class="mp-h3">Reprendre où tu t'es arrêté</h3><div class="cards-grid mp-one">${createExamCardHTML(lastItem)}</div>`;
  }

  const subs = mpSubjects(items);
  const subjHtml = subs.length ? `<h3 class="mp-h3">Ta progression par matière</h3><div class="mp-card mp-subjects">${subs.map(s => {
    const p = s.total ? Math.round(s.done / s.total * 100) : 0;
    const inner = `<div class="mp-subj-head"><span>${esc(s.name)}</span><b>${s.done}/${s.total}</b></div>
      <div class="mp-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${p}" aria-label="${esc(s.name)}"><i style="width:${p}%"></i></div>`;
    return mpSerie()
      ? `<button type="button" class="mp-subj mp-subj-link" data-s="${esc(mpSerie())}" data-v="${esc(s.name)}" onclick="openMatiere(this.dataset.s, this.dataset.v); switchMainView('catalog'); homeScrollTop();" aria-label="Ouvrir ${esc(s.name)}">${inner}</button>`
      : `<div class="mp-subj">${inner}</div>`;
  }).join("")}</div>` : `<div class="empty-note">Les fiches de ta série arrivent bientôt sur MON BAC.</div>`;

  const les = mpLessonOfWeek();
  const lessonHtml = `<div class="mp-card mp-lesson-card"><span class="mp-kicker">Ma leçon de la semaine</span><h3>${esc(les.t)}</h3><p>${esc(les.teaser)}</p><button type="button" class="btn-outline-sm" onclick="mpTab('method', 'mp-lesson-week')">Lire la leçon</button></div>`;

  document.getElementById("mp-pane-home").innerHTML = `
    <div class="mp-hello">
      <h3>${first ? "Bonjour " + esc(first) + " 👋" : "Bonjour 👋"}</h3>
      <p>${mpSerie() ? "Série " + esc(mpSerie()) + " · " + esc(mpSerieName(mpSerie())) : "Toutes les séries"}</p>
      <p>Un peu chaque jour, c'est ce qui compte.</p>
    </div>
    <div class="mp-chips">
      <div class="mp-chip"><b>${pc.done}/${pc.total}</b><span>séances faites cette semaine</span></div>
      ${cd ? `<div class="mp-chip gold"><b>${cd.days}</b><span>jours avant le Bac (${cd.weeks} semaines)</span></div>` : ""}
    </div>
    ${todayHtml}
    ${mpWeekHtml(plan)}
    ${subjHtml}
    ${lastHtml}
    ${lessonHtml}
    ${mpPassHtml()}`;
}

// Onglet « Leçons » : les deux leçons (la leçon de la semaine en premier), puis les autres conseils de méthode.
function mpRenderMethod() {
  const wk = mpLessonOfWeek();
  const ordered = [wk, ...MP_LESSONS.filter(l => l.id !== wk.id)];
  const cards = ordered.map((l, n) => `<section class="mp-card mp-lesson${n === 0 ? " week" : ""}"${n === 0 ? ` id="mp-lesson-week"` : ""} aria-label="${esc(l.t)}">
      <div class="mp-lesson-top"><span class="${n === 0 ? "mp-badge" : "mp-badge soft"}">${n === 0 ? "Cette semaine" : esc(l.badge)}</span><small>${l.steps.length} étapes</small></div>
      <h3>${esc(l.t)}</h3>
      <ol class="mp-steps">${l.steps.map(x => `<li>${esc(x)}</li>`).join("")}</ol>
      ${l.action ? `<button type="button" class="btn-primary-sm mp-lesson-go" onclick="mpTab('${l.action.tab}')">${esc(l.action.label)}</button>` : ""}
    </section>`).join("");
  document.getElementById("mp-pane-method").innerHTML = `
    <p class="mp-note">Apprendre à apprendre, et organiser ta semaine.</p>
    ${cards}
    <h3 class="mp-h3">Autres conseils de méthode</h3>
    <p class="mp-note">Des conseils simples pour travailler mieux, pas plus. Ouvre un thème pour le lire.</p>
    ${MP_METHOD.map(s => `<details class="mp-acc"><summary>${esc(s.t)}</summary><ul>${s.li.map(x => `<li>${esc(x)}</li>`).join("")}</ul></details>`).join("")}`;
}

function mpRenderPlan(items, plan) {
  const subs = mpSubjects(items).map(s => s.name);
  const idx = mpTodayIdx();
  const pc = mpPlanCounts(plan);
  const cd = mpCountdown();
  const rows = MP_DAYS.map((day, i) => {
    const cur = plan.days[i];
    const opts = [...subs, MP_FULL, MP_FREE, MP_REST];
    if (!opts.includes(cur)) opts.unshift(cur);
    const rest = cur === MP_REST;
    const on = plan.done[i];
    return `<div class="mp-day${i === idx ? " today" : ""}${rest ? " rest" : ""}${on ? " done" : ""}">
      <span class="mp-day-name">${day}${i === idx ? "<small>Aujourd'hui</small>" : ""}</span>
      <select class="mp-day-sel" aria-label="Matière du ${day.toLowerCase()}" onchange="mpPlanSet(${i}, this.value)">${opts.map(o => optionHtml(o, o, o === cur)).join("")}</select>
      <button type="button" class="mp-check${on ? " on" : ""}" aria-pressed="${on}" aria-label="${day} : ${on ? "séance faite" : "séance à faire"}"${rest ? " disabled" : ""} onclick="mpPlanToggle(${i})">${rest ? "—" : on ? "✓ Fait" : "À faire"}</button>
    </div>`;
  }).join("");
  document.getElementById("mp-pane-plan").innerHTML = `
    <div class="mp-card mp-plan-head">
      <strong>Ma semaine de révision</strong>
      <p>${pc.done} séance${pc.done > 1 ? "s" : ""} faite${pc.done > 1 ? "s" : ""} sur ${pc.total} cette semaine.${cd ? ` Il reste environ ${cd.weeks} semaines avant le Bac.` : ""}</p>
      <div class="mp-bar"><i style="width:${pc.total ? Math.round(pc.done / pc.total * 100) : 0}%"></i></div>
    </div>
    <p class="mp-note">Choisis une matière par jour, puis coche chaque séance quand elle est faite. Prévois 1 h 30 à 2 h par séance, avec une pause de 10 minutes. Les cases se vident chaque lundi.${typeof SB !== "undefined" && SB.on ? " Ta progression et ton planning sont gardés avec ton compte : tu les retrouves sur un autre téléphone." : ""}</p>
    <div class="mp-days">${rows}</div>
    <button type="button" class="btn-outline-sm mp-reset" onclick="mpPlanReset()">Recommencer avec le planning proposé</button>`;
}

function renderParcours() {
  const home = document.getElementById("mp-pane-home");
  if (!home) return;
  const items = mpItems();
  const plan = mpPlanGet();
  const sub = document.getElementById("mp-sub");
  if (sub) sub.textContent = mpSerie() ? "Série " + mpSerie() + " · ta séance du jour, tes leçons et ton planning." : "Ta séance du jour, tes leçons et ton planning.";
  mpRenderHome(items, plan);
  mpRenderMethod();
  mpRenderPlan(items, plan);
  mpTab(mpTabName);
}
// anchorId (facultatif) : fait défiler jusqu'à cet élément, par exemple la leçon de la semaine.
function mpTab(name, anchorId) {
  mpTabName = ["home", "method", "plan"].includes(name) ? name : "home";
  document.querySelectorAll(".mp-tab").forEach(b => {
    const on = b.dataset.mp === mpTabName;
    b.classList.toggle("active", on);
    b.setAttribute("aria-selected", on ? "true" : "false");
  });
  ["home", "method", "plan"].forEach(n => {
    const el = document.getElementById("mp-pane-" + n);
    if (el) el.classList.toggle("hidden", n !== mpTabName);
  });
  if (anchorId) {
    const t = document.getElementById(anchorId);
    if (t && t.scrollIntoView) {
      const calme = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      t.scrollIntoView({ behavior: calme ? "auto" : "smooth", block: "start" });
    }
  }
}
