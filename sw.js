/* MON BAC v71 : service worker de l'application installable.
   Règles : il ne touche QUE aux pages et fichiers de mon-bac.site (même origine, méthode GET).
   Les appels à la base MON BAC (Supabase), au paiement et aux PDF passent directement, sans rien garder.
   Les pages sont toujours redemandées au réseau d'abord : une mise à jour du site arrive dès la prochaine ouverture.
   Le cache ne sert que de secours quand l'élève n'a plus de connexion. */
const CACHE = "monbac-v72";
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

  event.respondWith(
    fetch(req, nav ? { cache: "no-cache" } : undefined)
      .then((rep) => {
        const type = rep.headers.get("content-type") || "";
        if (rep.status === 200 && TYPES_GARDES.test(type)) {
          const copie = rep.clone();
          // On garde une seule copie par fichier : les anciennes versions (?v=…) du même fichier sont retirées.
          caches.open(CACHE).then(async (c) => {
            for (const k of await c.keys()) {
              const u = new URL(k.url);
              if (u.pathname === url.pathname && k.url !== cle.url) await c.delete(k);
            }
            await c.put(cle, copie);
          }).catch(() => {});
        }
        return rep;
      })
      .catch(() =>
        caches.match(cle).then((enCache) => enCache || (nav ? caches.match("/") : undefined)).then((enCache) =>
          enCache || new Response("MON BAC est hors connexion. Reconnecte-toi à Internet puis réessaie.", {
            status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" }
          })
        )
      )
  );
});
