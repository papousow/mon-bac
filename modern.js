/* ==================== MON BAC v52 : défilement moderne (repris de MON DEF) ====================
   Apparition des blocs au défilement, barre de progression, barre du haut en verre,
   bouton « Revenir en haut » et bouton « Créer mon compte » de la page d'accueil.
   Tout reste lisible si ce script ne tourne pas. */
(function () {
  "use strict";
  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var root = document.documentElement;

  // ---- Apparition au défilement ----
  var io = null;
  if ("IntersectionObserver" in window && !reduce) {
    root.classList.add("js-reveal");
    io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) { e.target.classList.add("is-visible"); io.unobserve(e.target); }
      });
    }, { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });
  }
  function watch(el, cls) {
    if (!io || el.dataset.revealDone) return;
    el.dataset.revealDone = "1";
    if (cls) el.classList.add(cls);
    io.observe(el);
  }
  document.querySelectorAll(".reveal").forEach(function (el) { watch(el); });

  // Les cartes ajoutées par l'application (sujets, matières) apparaissent aussi en douceur.
  var APP_CARDS = ".exam-card, .home-subj, .home-sec, .hero-banner, .work-intro";
  function scanApp(node) {
    if (!io || !node || node.nodeType !== 1) return;
    if (node.matches && node.matches(APP_CARDS)) watch(node, "reveal-soft");
    if (node.querySelectorAll) node.querySelectorAll(APP_CARDS).forEach(function (el) { watch(el, "reveal-soft"); });
  }
  var shell = document.getElementById("app-shell");
  if (io && shell && "MutationObserver" in window) {
    scanApp(shell);
    new MutationObserver(function (muts) {
      muts.forEach(function (m) { m.addedNodes.forEach(scanApp); });
    }).observe(shell, { childList: true, subtree: true });
  }

  // ---- Barre de progression, barre du haut, bouton « Revenir en haut » ----
  var bar = document.createElement("div");
  bar.id = "scroll-progress";
  bar.setAttribute("aria-hidden", "true");
  document.body.appendChild(bar);

  var top = document.createElement("button");
  top.id = "back-to-top";
  top.type = "button";
  top.setAttribute("aria-label", "Revenir en haut de la page");
  top.textContent = "↑";
  top.addEventListener("click", function () { window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" }); });
  document.body.appendChild(top);

  var topbar = document.querySelector(".topbar");
  var ticking = false;
  var lastY = window.scrollY || 0;
  function onScroll() {
    ticking = false;
    var y = window.scrollY || root.scrollTop || 0;
    var max = (root.scrollHeight - window.innerHeight) || 1;
    bar.style.transform = "scaleX(" + Math.min(1, Math.max(0, y / max)) + ")";
    if (topbar) {
      topbar.classList.toggle("is-scrolled", y > 12);
      // En-tête : caché en descendant, visible dès qu'on remonte, toujours visible en haut de page ou menu ouvert.
      var dy = y - lastY;
      // v54 : l'en-tête ne reste fixé que si le focus CLAVIER est dedans (saisie, navigation au clavier). Un simple clic ou toucher
      // sur le menu laisse le focus dans la barre : avant, cela la gardait affichée pour toujours.
      var af = document.activeElement, kbd = false;
      if (af && af !== document.body && topbar.contains(af)) { try { kbd = af.matches(":focus-visible"); } catch (e) { kbd = false; } }
      var keep = y < 80 || document.body.classList.contains("drawer-open") || kbd;
      if (keep || dy < -6) topbar.classList.remove("is-hidden");
      else if (dy > 6 && y > 140) topbar.classList.add("is-hidden");
      if (Math.abs(dy) > 6 || keep) lastY = y;
    }
    top.classList.toggle("is-shown", y > window.innerHeight * 0.9);
  }
  window.addEventListener("scroll", function () {
    if (!ticking) { ticking = true; window.requestAnimationFrame(onScroll); }
  }, { passive: true });
  window.addEventListener("resize", onScroll, { passive: true });
  if (topbar) topbar.addEventListener("focusin", function () { topbar.classList.remove("is-hidden"); });
  onScroll();

  // ---- v52 : effets de défilement en plus ----
  // Délai en cascade : dans une même rangée, chaque bloc apparaît un peu après le précédent.
  document.querySelectorAll(".option-cards, .steps-row, .landing-section").forEach(function (row) {
    var i = 0;
    Array.prototype.forEach.call(row.children, function (el) {
      if (el.classList && el.classList.contains("reveal")) { el.style.setProperty("--reveal-delay", Math.min(i, 4) * 0.09 + "s"); i++; }
    });
  });

  // Chiffres qui montent jusqu'à leur valeur quand la bande arrive à l'écran.
  function countUp(el) {
    var target = parseInt(el.getAttribute("data-count"), 10), suffix = el.getAttribute("data-suffix") || "";
    if (!target || reduce || !window.requestAnimationFrame) { el.textContent = target + suffix; return; }
    var t0 = null, dur = 1100;
    function step(t) {
      if (t0 === null) t0 = t;
      var k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      el.textContent = Math.round(target * e) + (k === 1 ? suffix : "");
      if (k < 1) window.requestAnimationFrame(step);
    }
    el.textContent = "0";
    window.requestAnimationFrame(step);
  }
  var counters = document.querySelectorAll("[data-count]");
  if (counters.length && "IntersectionObserver" in window && !reduce) {
    var cio = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) { if (e.isIntersecting) { countUp(e.target); cio.unobserve(e.target); } });
    }, { threshold: 0.6 });
    counters.forEach(function (el) { cio.observe(el); });
  }

  // Séries : on les fait glisser du doigt, ou avec les flèches et les points (ordinateur, clavier).
  var track = document.querySelector(".option-cards-3"), dots = document.querySelector(".carousel-dots");
  if (track && dots) {
    var cards = track.querySelectorAll(".option-card");
    var arrows = document.querySelectorAll(".carousel-arrow");
    function cardStep() {
      return cards.length > 1 ? cards[1].offsetLeft - cards[0].offsetLeft : (cards[0] ? cards[0].offsetWidth : 0);
    }
    function current() {
      var w = cardStep();
      return w ? Math.max(0, Math.min(cards.length - 1, Math.round(track.scrollLeft / w))) : 0;
    }
    function goTo(n) {
      n = Math.max(0, Math.min(cards.length - 1, n));
      var left = cardStep() * n;
      if (track.scrollTo) track.scrollTo({ left: left, behavior: reduce ? "auto" : "smooth" }); else track.scrollLeft = left;
    }
    cards.forEach(function (c, k) {
      var b = document.createElement("button");
      b.type = "button";
      b.setAttribute("aria-label", "Voir la série " + (k + 1) + " sur " + cards.length);
      b.addEventListener("click", function () { goTo(k); });
      dots.appendChild(b);
    });
    var dotEls = dots.querySelectorAll("button");
    function onSlide() {
      var n = current(), end = track.scrollLeft + track.clientWidth >= track.scrollWidth - 4;
      if (end) n = cards.length - 1;
      dotEls.forEach(function (d, k) { d.classList.toggle("on", k === n); d.setAttribute("aria-current", k === n ? "true" : "false"); });
      arrows.forEach(function (a) {
        var dir = parseInt(a.getAttribute("data-dir"), 10);
        a.disabled = dir < 0 ? track.scrollLeft <= 4 : end;
      });
    }
    arrows.forEach(function (a) {
      a.addEventListener("click", function () { goTo(current() + parseInt(a.getAttribute("data-dir"), 10)); });
    });
    track.setAttribute("tabindex", "0");
    track.setAttribute("aria-label", "Séries du Bac, faire défiler sur le côté");
    track.addEventListener("keydown", function (e) {
      if (e.key === "ArrowRight") { e.preventDefault(); goTo(current() + 1); }
      else if (e.key === "ArrowLeft") { e.preventDefault(); goTo(current() - 1); }
    });
    track.addEventListener("scroll", function () { window.requestAnimationFrame(onSlide); }, { passive: true });
    window.addEventListener("resize", onSlide, { passive: true });
    onSlide();
  }

  // Halos du fond : un léger décalage au défilement, seulement sur la page de connexion.
  var gate = document.getElementById("auth-gate"), glows = gate ? gate.querySelectorAll(".auth-glow") : [];
  if (glows.length && !reduce) {
    var pTick = false;
    window.addEventListener("scroll", function () {
      if (pTick) return; pTick = true;
      window.requestAnimationFrame(function () {
        pTick = false;
        if (gate.classList.contains("hidden")) return;
        var y = Math.min(window.scrollY || 0, 1600);
        glows.forEach(function (g, k) { g.style.setProperty("--parallax", (k ? -0.12 : 0.18) * y + "px"); });
      });
    }, { passive: true });
  }

  // ---- « Créer mon compte » : remonte au formulaire d'inscription ----
  document.querySelectorAll("[data-scroll-signup]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      if (typeof window.showAuthForm === "function") window.showAuthForm("register");
      var card = document.querySelector(".auth-card");
      if (card) card.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
      var first = document.querySelector("#form-register input");
      if (first) setTimeout(function () { try { first.focus({ preventScroll: true }); } catch (e) { first.focus(); } }, reduce ? 0 : 600);
    });
  });
})();

/* ==================== MON BAC v83 : le menu de gauche se fait défiler avec ⬆ ⬇ (ordinateur) ====================
   Deux boutons ronds apparaissent seulement quand le menu est plus haut que la fenêtre ; les flèches ↑ ↓ du clavier
   font aussi défiler le menu quand la souris est dessus (ou qu'un de ses boutons a le focus). */
(function () {
  "use strict";
  var nav = document.getElementById("student-nav");
  var up = document.getElementById("nav-scroll-up"), down = document.getElementById("nav-scroll-down");
  if (!nav || !up || !down) return;
  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  function wide() { return window.matchMedia ? window.matchMedia("(min-width: 901px)").matches : window.innerWidth >= 901; }
  function scrollNav(dy) {
    try { nav.scrollBy({ top: dy, behavior: reduce ? "auto" : "smooth" }); } catch (e) { nav.scrollTop += dy; }
  }
  var pending = false;
  function update() {
    pending = false;
    var head = nav.querySelector(".drawer-head"), foot = nav.querySelector(".drawer-foot");
    if (head) nav.style.setProperty("--nav-head-h", head.offsetHeight + "px");
    if (foot) nav.style.setProperty("--nav-foot-h", foot.offsetHeight + "px");
    var scrollable = wide() && nav.scrollHeight > nav.clientHeight + 4;
    up.classList.toggle("is-on", scrollable && nav.scrollTop > 4);
    down.classList.toggle("is-on", scrollable && nav.scrollTop + nav.clientHeight < nav.scrollHeight - 4);
  }
  function later() { if (pending) return; pending = true; window.requestAnimationFrame(update); }
  nav.addEventListener("scroll", later, { passive: true });
  window.addEventListener("resize", later, { passive: true });
  window.addEventListener("load", later);
  if ("MutationObserver" in window) new MutationObserver(later).observe(nav, { childList: true, subtree: true, attributes: true, attributeFilter: ["class"] });
  if ("ResizeObserver" in window) new ResizeObserver(later).observe(nav);
  up.addEventListener("click", function () { scrollNav(-Math.round(nav.clientHeight * 0.6)); });
  down.addEventListener("click", function () { scrollNav(Math.round(nav.clientHeight * 0.6)); });
  document.addEventListener("keydown", function (e) {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || !wide()) return;
    var t = e.target;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    var over = nav.contains(document.activeElement) || (nav.matches && nav.matches(":hover"));
    if (!over) return;
    e.preventDefault();
    var bas = e.key === "ArrowDown";
    /* v87 : le menu défile tant qu'il peut ; sinon (menu entier visible, ou bout atteint) la touche fait défiler la page. */
    var peut = bas ? nav.scrollTop + nav.clientHeight < nav.scrollHeight - 1 : nav.scrollTop > 0;
    if (peut) scrollNav(bas ? 120 : -120);
    else { try { window.scrollBy({ top: bas ? 120 : -120, behavior: reduce ? "auto" : "smooth" }); } catch (err) { window.scrollBy(0, bas ? 120 : -120); } }
  });
  later();
})();
