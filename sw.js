/* MON BAC v104 : service worker de l'application installable.
   Règles : il ne touche QUE aux pages et fichiers de mon-bac.site (même origine, méthode GET).
   Les appels à la base MON BAC (Supabase), au paiement et aux PDF passent directement, sans rien garder.
   Les pages sont d'abord redemandées au réseau : une mise à jour du site arrive dès la prochaine ouverture.
   Si le réseau met plus de 3 secondes à répondre, on montre tout de suite la copie gardée (le réseau continue et la met à jour).
   Les fichiers .js et .css portant une version (?v=80) ne changent jamais : on les sert depuis la copie gardée, sans attendre le réseau.
   Le cache sert aussi de secours quand l'élève n'a plus de connexion. */
const CACHE = "monbac-v104";
const DELAI_RESEAU = 3000; // ms : au-delà, la page gardée s'affiche pendant que le réseau continue
const PRECACHE = ["/", "/favicon.png", "/icons/icon-192.png"];
const TYPES_GARDES = /^(text\/html|text\/css|application\/javascript|text\/javascript|application\/manifest\+json|application\/json|image\/png|image\/x-icon|image\/vnd\.microsoft\.icon|image\/svg\+xml|font\/)/;

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE)).catch(() => {}));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((noms) => Promise.all(noms.filter((n) => n !== CACHE).map((n) => caches.delete(n))))
      .then(() => self.clients.claim())
  );
});

// Range la réponse sous sa clé et retire les anciennes versions (?v=…) du même fichier : une seule copie par fichier.
function garder(rep, cle, chemin) {
  const type = rep.headers.get("content-type") || "";
  if (rep.status !== 200 || !TYPES_GARDES.test(type)) return;
  const copie = rep.clone();
  return caches.open(CACHE).then(async (c) => {
    for (const k of await c.keys()) {
      const u = new URL(k.url);
      if (u.pathname === chemin && k.url !== cle.url) await c.delete(k);
    }
    await c.put(cle, copie);
  }).catch(() => {});
}

const HORS_CONNEXION = () => new Response("MON BAC est hors connexion. Reconnecte-toi à Internet puis réessaie.", {
  status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" }
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  if (req.headers.has("range")) return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/ads/")) return;
  if (/\.(pdf|mp4|zip)$/i.test(url.pathname)) return;

  const nav = req.mode === "navigate";
  // Clé de rangement : l'adresse sans ?via=… ni #…, pour qu'une page n'écrase jamais une autre.
  const cle = nav ? new Request(url.origin + url.pathname) : req;
  // Un script ou une feuille de style avec ?v=NN ne change jamais pour ce numéro : la copie gardée est la bonne.
  const versionne = !nav && /\.(js|css)$/i.test(url.pathname) && /^\?v=\d+$/.test(url.search);

  const reseau = () => fetch(req, nav ? { cache: "no-cache" } : undefined).then((rep) => { garder(rep, cle, url.pathname); return rep; });
  const secours = () => caches.match(cle).then((enCache) => enCache || (nav ? caches.match("/") : undefined));
  const repli = () => secours().then((enCache) => enCache || HORS_CONNEXION());

  if (versionne) {
    event.respondWith(caches.match(cle).then((enCache) => enCache || reseau().catch(repli)));
    return;
  }
  if (!nav) {
    event.respondWith(reseau().catch(repli));
    return;
  }
  // Page : réseau d'abord ; trop lent (> 3 s) → copie gardée tout de suite, le réseau termine et met la copie à jour.
  const enCours = reseau();
  event.waitUntil(enCours.catch(() => {}));
  event.respondWith(new Promise((resolve) => {
    let fini = false;
    const minuteur = setTimeout(() => {
      secours().then((enCache) => { if (enCache && !fini) { fini = true; resolve(enCache); } });
    }, DELAI_RESEAU);
    enCours.then(
      (rep) => { clearTimeout(minuteur); if (!fini) { fini = true; resolve(rep); } },
      () => { clearTimeout(minuteur); if (!fini) { fini = true; repli().then(resolve); } }
    );
  }));
});
