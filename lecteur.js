// ==================== LECTEUR DE PDF DANS MON BAC (v82) ====================
// Les sujets et les corrigés en PDF se lisent dans le site : les pages sont dessinées sur des canvas (bibliothèque pdf.js, dossier lib/pdfjs).
// Aucun bouton « télécharger », « enregistrer » ou « imprimer », aucun lien vers le fichier, pas de clic droit, impression bloquée.
// Le fichier est demandé avec la session de l'élève (jeton), puis lu en mémoire : il n'est jamais écrit dans une adresse que l'élève pourrait recopier.
// Limite honnête : un site web ne peut pas empêcher une capture d'écran ni un élève très technique de relever la réponse du serveur.
const MBREAD = (function () {
  const LIB = "lib/pdfjs/";
  const VER = "82";
  const abs = rel => new URL(rel, document.baseURI).href;
  let libPromise = null;

  function loadLib() {
    if (!libPromise) {
      libPromise = import("./" + LIB + "pdf.min.js?v=" + VER).then(m => {
        const lib = m && m.getDocument ? m : (m && m.default) || m;
        lib.GlobalWorkerOptions.workerSrc = abs(LIB + "pdf.worker.min.js?v=" + VER);
        return lib;
      }).catch(e => { libPromise = null; throw e; });
    }
    return libPromise;
  }

  // ---------- lecture du fichier ----------
  function problem(msg, extra) { const e = new Error(msg); Object.assign(e, extra || {}); return e; }
  async function readAll(res, onProgress) {
    const len = Number(res.headers.get("content-length")) || 0;
    if (!res.body || !res.body.getReader) return new Uint8Array(await res.arrayBuffer());
    const rd = res.body.getReader(), chunks = [];
    let got = 0;
    for (;;) {
      const r = await rd.read();
      if (r.done) break;
      chunks.push(r.value); got += r.value.length;
      if (len && onProgress) onProgress(Math.min(1, got / len));
    }
    const out = new Uint8Array(got);
    let o = 0;
    chunks.forEach(c => { out.set(c, o); o += c.length; });
    return out;
  }
  async function fetchWithLimit(url, init, ms) {
    const ctrl = typeof AbortController === "function" ? new AbortController() : null;
    let timedOut = false;
    const t = ctrl ? setTimeout(() => { timedOut = true; ctrl.abort(); }, ms) : null;
    try {
      return { res: await fetch(url, { ...init, signal: ctrl ? ctrl.signal : undefined }), clear: () => { if (t) clearTimeout(t); } };
    } catch (e) {
      if (t) clearTimeout(t);
      throw problem(timedOut ? "Réseau lent, réessaie dans un instant." : "Impossible de charger le document. Vérifie ta connexion Internet puis réessaie.", { network: true });
    }
  }
  // 1) route « authentifiée » de Supabase avec le jeton de l'élève (rien à recopier) ; 2) à défaut, lien signé valable 2 minutes seulement.
  async function fetchPdf(bucket, path, onProgress) {
    if (typeof SB === "undefined" || !SB.on || !SB.session) throw problem("Ta session a expiré. Reconnecte-toi.", { authExpired: true });
    try { await sbFresh(); } catch (e) { throw problem("Ta session a expiré. Reconnecte-toi.", { authExpired: true }); }
    const enc = sbEncPath(path);
    const LIMIT = 90000;
    let got = null, netErr = null;
    try {
      got = await fetchWithLimit(SB.url + "/storage/v1/object/authenticated/" + bucket + "/" + enc,
        { headers: { apikey: SB.key, Authorization: "Bearer " + SB.session.access_token }, cache: "no-store" }, LIMIT);
    } catch (e) { netErr = e; }
    if (!got || !got.res.ok) {
      const st = got && got.res.status;
      if (got) got.clear();
      if (st === 401) throw problem("Ta session a expiré. Reconnecte-toi.", { authExpired: true });
      if (st === 400 || st === 403 || st === 404) throw problem("Ce fichier n'est pas disponible pour ton compte.", { status: st });
      // réponse bloquée ou serveur injoignable : on essaie le lien signé de 2 minutes
      let rel = "";
      try {
        const r = await sbApi("/storage/v1/object/sign/" + bucket + "/" + enc, { method: "POST", body: { expiresIn: 120 } });
        rel = r && (r.signedURL || r.signedUrl);
      } catch (e) {
        if (e && e.authExpired) throw problem("Ta session a expiré. Reconnecte-toi.", { authExpired: true });
        if (e && (e.status === 400 || e.status === 404)) throw problem("Ce fichier n'est pas disponible pour ton compte.", { status: e.status });
        throw netErr || e;
      }
      if (!rel) throw problem("Ce fichier n'est pas disponible pour ton compte.");
      got = await fetchWithLimit(SB.url + "/storage/v1" + (rel.startsWith("/") ? rel : "/" + rel), { cache: "no-store" }, LIMIT);
      if (!got.res.ok) { got.clear(); throw problem("Ce fichier n'est pas disponible pour ton compte.", { status: got.res.status }); }
    }
    try { return await readAll(got.res, onProgress); }
    catch (e) { throw problem("Le chargement s'est interrompu. Vérifie ta connexion Internet puis réessaie.", { network: true }); }
    finally { got.clear(); }
  }

  // ---------- visionneuse ----------
  let current = null;
  function el(tag, cls, txt) { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
  function btn(cls, txt, label) { const e = el("button", cls, txt); e.type = "button"; if (label) e.setAttribute("aria-label", label); return e; }

  async function open(bucket, path, opt) {
    if (current) current.close();
    opt = opt || {};
    const title = opt.title || (bucket === "corriges" ? "Corrigé" : "Sujet");
    const prevFocus = opt.returnTo || document.activeElement;

    const ov = el("div", "mbv mbv-ro");
    ov.setAttribute("role", "dialog"); ov.setAttribute("aria-modal", "true"); ov.setAttribute("aria-label", title);
    const bar = el("div", "mbv-bar"), close = btn("mbv-close", "✕ Fermer", "Fermer la lecture"), tt = el("span", "mbv-title", title);
    const pgn = el("span", "mbv-pgn", ""), tools = el("div", "mbv-tools");
    const zo = btn("mbv-zo", "−", "Réduire la taille"), zl = el("span", "mbv-z", "100 %"), zi = btn("mbv-zi", "+", "Agrandir la taille");
    zo.disabled = zi.disabled = true;
    tools.append(zo, zl, zi); bar.append(close, tt, pgn, tools);
    const body = el("div", "mbv-body"), wrap = el("div", "mbv-pages"), msg = el("p", "mbv-msg", "Ouverture du document…");
    body.append(wrap); ov.append(bar, body, msg);
    document.body.appendChild(ov); document.documentElement.classList.add("mbv-lock");

    let pushed = false, closed = false, raf = 0, zoom = 1, doc = null, task = null, pgs = [];
    const ZOOMS = [0.75, 1, 1.5, 2, 3];

    const onPop = () => { if (pushed) { pushed = false; shut(); } };
    const onKey = e => {
      if (e.key === "Escape") { e.preventDefault(); close.click(); return; }
      // pas d'enregistrement ni d'impression au clavier
      if ((e.ctrlKey || e.metaKey) && /^[spu]$/i.test(e.key)) { e.preventDefault(); e.stopPropagation(); return; }
      if (e.key === "Tab") {
        const f = Array.from(ov.querySelectorAll("button")).filter(x => !x.disabled);
        if (!f.length) return;
        const i = f.indexOf(document.activeElement);
        if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && (i === f.length - 1 || i < 0)) { e.preventDefault(); f[0].focus(); }
      }
    };
    const block = e => { e.preventDefault(); };
    ov.addEventListener("contextmenu", block); ov.addEventListener("dragstart", block); ov.addEventListener("copy", block); ov.addEventListener("cut", block);

    function release(p) {
      if (p.task) { try { p.task.cancel(); } catch (e) { /* rien */ } p.task = null; }
      if (p.key) { p.key = ""; p.c.width = 1; p.c.height = 1; }
    }
    function shut() {
      if (closed) return; closed = true;
      document.removeEventListener("keydown", onKey, true); window.removeEventListener("popstate", onPop); window.removeEventListener("resize", onResize);
      if (raf) cancelAnimationFrame(raf);
      pgs.forEach(release);
      try { if (doc) doc.destroy(); else if (task) task.destroy(); } catch (e) { /* rien */ }
      doc = null; task = null; pgs = [];
      ov.remove(); document.documentElement.classList.remove("mbv-lock");
      if (current && current.ov === ov) current = null;
      try { if (prevFocus && prevFocus.focus && document.contains(prevFocus)) prevFocus.focus(); } catch (e) { /* rien */ }
    }
    function closeAll() {
      const wasPushed = pushed; pushed = false; shut();
      if (wasPushed) { try { history.back(); } catch (e) { /* rien */ } }
    }

    const baseW = () => Math.max(220, Math.min(body.clientWidth - 16, 860));
    function layout() {
      const w = Math.round(baseW() * zoom);
      pgs.forEach(p => { p.d.style.width = w + "px"; p.d.style.height = Math.round(w * p.h / p.w) + "px"; if (p.key) release(p); });
      zl.textContent = Math.round(zoom * 100) + " %"; zo.disabled = zoom <= ZOOMS[0]; zi.disabled = zoom >= ZOOMS[ZOOMS.length - 1];
    }
    function paint(p) {
      const cssW = p.d.clientWidth; if (!cssW) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      const pxW = Math.min(Math.round(cssW * dpr), 1960), key = String(pxW);
      if (p.key === key) return;
      if (p.task) { try { p.task.cancel(); } catch (e) { /* rien */ } p.task = null; }
      p.key = key;
      const vp = p.page.getViewport({ scale: pxW / p.w });
      p.c.width = Math.max(1, Math.round(vp.width)); p.c.height = Math.max(1, Math.round(vp.height));
      const ctx = p.c.getContext("2d", { alpha: false });
      ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, p.c.width, p.c.height);
      const t = p.page.render({ canvasContext: ctx, canvas: p.c, viewport: vp });
      p.task = t;
      t.promise.then(() => { if (p.task === t) p.task = null; }, e => {
        if (e && e.name === "RenderingCancelledException") return;
        if (p.task === t) p.task = null;
        p.key = "";
      });
    }
    function update() {
      const br = body.getBoundingClientRect(), lo = br.top - br.height, hi = br.bottom + br.height, mid = (br.top + br.bottom) / 2;
      let best = 0, bestD = Infinity;
      pgs.forEach((p, i) => {
        const r = p.d.getBoundingClientRect();
        if (r.bottom > lo && r.top < hi) paint(p); else release(p);
        const d = Math.abs((r.top + r.bottom) / 2 - mid);
        if (d < bestD) { bestD = d; best = i; }
      });
      if (body.scrollTop + body.clientHeight >= body.scrollHeight - 4) best = pgs.length - 1; else if (body.scrollTop <= 2) best = 0;
      pgn.textContent = pgs.length > 1 ? (best + 1) + " / " + pgs.length : "";
    }
    function sched() { if (!raf) raf = requestAnimationFrame(() => { raf = 0; if (!closed) update(); }); }
    function onResize() { if (!closed) { layout(); sched(); } }
    function setZoom(z) {
      const fy = (body.scrollTop + body.clientHeight / 2) / Math.max(1, body.scrollHeight), fx = (body.scrollLeft + body.clientWidth / 2) / Math.max(1, body.scrollWidth);
      zoom = z; layout();
      body.scrollTop = fy * body.scrollHeight - body.clientHeight / 2; body.scrollLeft = fx * body.scrollWidth - body.clientWidth / 2;
      sched();
    }
    zo.addEventListener("click", () => { const i = ZOOMS.indexOf(zoom); if (i > 0) setZoom(ZOOMS[i - 1]); });
    zi.addEventListener("click", () => { const i = ZOOMS.indexOf(zoom); if (i < ZOOMS.length - 1) setZoom(ZOOMS[i + 1]); });
    close.addEventListener("click", closeAll);
    body.addEventListener("scroll", sched, { passive: true });
    window.addEventListener("resize", onResize);
    document.addEventListener("keydown", onKey, true); window.addEventListener("popstate", onPop);
    try { history.pushState({ mbread: 1 }, "", location.href); pushed = true; } catch (e) { pushed = false; }
    current = { ov, close: closeAll };
    close.focus();

    function fail(e) {
      if (closed) return;
      msg.className = "mbv-msg err"; msg.textContent = "";
      msg.append(document.createTextNode((e && e.message) || "Ce document n'a pas pu s'afficher."));
      if (!(e && (e.authExpired || e.status))) {
        const again = btn("mbv-again", "Réessayer");
        again.addEventListener("click", () => { msg.className = "mbv-msg"; msg.textContent = "Ouverture du document…"; start(); });
        msg.append(document.createElement("br"), again);
      }
    }
    async function start() {
      try {
        const libP = loadLib();
        libP.catch(() => {});
        const bytes = await fetchPdf(bucket, path, f => { if (!closed && msg.isConnected) msg.textContent = "Chargement… " + Math.round(f * 100) + " %"; });
        if (closed) return;
        let lib;
        try { lib = await libP; } catch (e) { throw problem("Ton navigateur n'a pas pu ouvrir le lecteur. Mets à jour Chrome ou Safari puis réessaie.", { status: 0 }); }
        if (closed) return;
        task = lib.getDocument({
          data: bytes, isEvalSupported: false, enableXfa: false,
          standardFontDataUrl: abs(LIB + "standard_fonts/"), wasmUrl: abs(LIB + "wasm/")
        });
        try { doc = await task.promise; } catch (e) { throw problem("Ce PDF n'a pas pu s'afficher.", { status: 0 }); }
        if (closed) { try { doc.destroy(); } catch (e) { /* rien */ } doc = null; return; }
        const n = doc.numPages;
        const sizes = [];
        for (let i = 1; i <= n; i++) {
          const page = await doc.getPage(i);
          if (closed) return;
          const v = page.getViewport({ scale: 1 });
          sizes.push({ page, w: v.width, h: v.height });
        }
        wrap.textContent = ""; pgs = [];
        sizes.forEach((s, i) => {
          const d = el("div", "mbv-pg"), c = document.createElement("canvas");
          c.setAttribute("role", "img"); c.setAttribute("aria-label", "Page " + (i + 1) + " sur " + n);
          d.appendChild(c); wrap.appendChild(d);
          pgs.push({ d, c, page: s.page, w: s.w, h: s.h, key: "", task: null });
        });
        msg.remove(); layout(); update();
      } catch (e) { fail(e); }
    }
    start();
    return current;
  }

  return { open };
})();
