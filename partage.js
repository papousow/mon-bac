// ==================== v60 : PARTAGER MON BAC ====================
// Un bouton pour inviter les camarades : la feuille de partage du téléphone (WhatsApp, Messages…)
// ou, à défaut, WhatsApp. Le lien porte « ?via=partage » : le compteur de visites (compteur.js)
// range alors ces arrivées sous « Bouton Partager » dans l'espace admin, onglet « Visites du site ».
// Rien n'est envoyé au serveur par ce fichier : il ne fait qu'ouvrir le partage de l'appareil.
const PARTAGE_URL = "https://mon-bac.site/?via=partage";
const PARTAGE_TITRE = "MON BAC";
const PARTAGE_TEXTE = "📚 MON BAC : les sujets du Bac malien par série, avec corrigés. Inscription gratuite !";

let partageToastTimer = 0;
function partageToast(msg) {
  let t = document.getElementById("share-toast");
  if (!t) {
    t = document.createElement("div");
    t.id = "share-toast";
    t.className = "msg-toast hidden";
    t.setAttribute("role", "status");
    t.setAttribute("aria-live", "polite");
    t.addEventListener("click", () => t.classList.add("hidden"));
    document.body.appendChild(t);
  }
  t.textContent = msg;
  t.classList.remove("hidden");
  clearTimeout(partageToastTimer);
  partageToastTimer = setTimeout(() => t.classList.add("hidden"), 5000);
}

async function partageCopier(txt) {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) { await navigator.clipboard.writeText(txt); return true; }
  } catch (e) { /* on essaie l'autre méthode */ }
  try {
    const ta = document.createElement("textarea");
    ta.value = txt;
    ta.setAttribute("readonly", "");
    ta.style.cssText = "position:fixed;top:0;left:0;opacity:0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return !!ok;
  } catch (e) { return false; }
}

function partageOuvrirWhatsApp() {
  const a = document.createElement("a");
  a.href = "https://wa.me/?text=" + encodeURIComponent(PARTAGE_TEXTE + " " + PARTAGE_URL);
  a.target = "_blank";
  a.rel = "noopener noreferrer";
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  a.remove();
}

async function partagerSite(ev) {
  if (ev && ev.preventDefault) ev.preventDefault();
  const dd = document.getElementById("user-dropdown");
  if (dd) dd.classList.add("hidden");
  if (typeof closeDrawer === "function") closeDrawer(false);
  if (navigator.share) {
    try {
      await navigator.share({ title: PARTAGE_TITRE, text: PARTAGE_TEXTE, url: PARTAGE_URL });
    } catch (e) {
      if (e && e.name === "AbortError") return; // l'élève a fermé la feuille de partage
      const ok = await partageCopier(PARTAGE_TEXTE + " " + PARTAGE_URL);
      partageToast(ok ? "Message copié : colle-le dans WhatsApp." : "Copie ce lien : " + PARTAGE_URL);
    }
    return;
  }
  partageOuvrirWhatsApp();
}
