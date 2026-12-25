/* MON BAC v79 : actualiser l'application installée, comme dans un navigateur.
   Une application ouverte depuis l'icône n'a ni barre d'adresse ni bouton « recharger ». Ce fichier ajoute,
   seulement quand l'application est ouverte depuis l'icône :
   - un bouton « Actualiser » dans le menu (tiroir sur téléphone, menu du nom sur ordinateur) ;
   - le geste « tirer vers le bas, tout en haut de la page » pour actualiser.
   Il ne fait que recharger la page : rien n'est envoyé ni gardé, la connexion de l'élève reste en place. */
(function () {
  "use strict";
  var SEUIL = 70;      // distance (en pixels de doigt, après résistance) à atteindre pour actualiser
  var MAXI = 120;      // distance maximale d'affichage de l'indicateur
  var enCours = false; // une actualisation est déjà lancée
  var suivi = null;    // geste en cours : { x, y, tire }
  var pastille = null; // l'indicateur rond en haut de l'écran

  function estInstallee() {
    try {
      return (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) || window.navigator.standalone === true;
    } catch (e) { return false; }
  }

  function majBoutons() {
    var oui = estInstallee();
    document.documentElement.classList.toggle("est-installee", oui);
    ["drawer-refresh-btn", "dd-refresh-btn"].forEach(function (id) {
      var b = document.getElementById(id);
      if (b) b.classList.toggle("hidden", !oui);
    });
  }

  function creerPastille() {
    if (pastille) return pastille;
    pastille = document.createElement("div");
    pastille.id = "ptr-pastille";
    pastille.className = "ptr-pastille";
    pastille.setAttribute("role", "status");
    pastille.setAttribute("aria-live", "polite");
    pastille.innerHTML = '<svg class="ico" aria-hidden="true"><use href="#i-refresh"/></svg><span class="ptr-texte"></span>';
    document.body.appendChild(pastille);
    return pastille;
  }

  function montrer(dist, assez) {
    var p = creerPastille();
    p.classList.remove("ptr-retour", "ptr-tourne");
    p.classList.toggle("ptr-pret", !!assez);
    p.style.transform = "translate(-50%, " + (dist - 56) + "px)";
    p.style.opacity = String(Math.min(1, dist / 40));
    p.querySelector("svg").style.transform = "rotate(" + Math.round(dist * 3) + "deg)";
    p.querySelector(".ptr-texte").textContent = assez ? "Relâche pour actualiser" : "Tire pour actualiser";
  }

  function cacher() {
    if (!pastille) return;
    pastille.classList.add("ptr-retour");
    pastille.style.transform = "translate(-50%, -64px)";
    pastille.style.opacity = "0";
  }

  function recharger() {
    if (enCours) return;
    enCours = true;
    var p = creerPastille();
    p.classList.remove("ptr-retour", "ptr-pret");
    p.classList.add("ptr-tourne");
    p.style.transform = "translate(-50%, 16px)";
    p.style.opacity = "1";
    p.querySelector("svg").style.transform = "";
    p.querySelector(".ptr-texte").textContent = "Actualisation…";
    setTimeout(function () {
      try { window.location.reload(); } catch (e) { window.location.href = window.location.href; }
    }, 350);
  }

  window.actualiserApp = function (ev) {
    if (ev && ev.preventDefault) ev.preventDefault();
    var tiroir = document.getElementById("user-dropdown");
    if (tiroir) tiroir.classList.add("hidden");
    if (typeof closeDrawer === "function") closeDrawer(false);
    recharger();
  };

  // Le geste n'agit que tout en haut de la page, et jamais pendant qu'une fenêtre, le lecteur de sujet ou le menu est ouvert.
  function geste(cible) {
    if (enCours || !estInstallee()) return false;
    var racine = document.scrollingElement || document.documentElement;
    if (racine.scrollTop > 0 || window.pageYOffset > 0) return false;
    if (document.body.classList.contains("drawer-open")) return false;
    if (document.querySelector(".mbv, .modal-backdrop:not(.hidden)")) return false;
    var n = cible && cible.nodeType === 1 ? cible : (cible && cible.parentElement);
    while (n && n !== document.body && n !== document.documentElement) {
      var nom = n.tagName;
      if (nom === "INPUT" || nom === "TEXTAREA" || nom === "SELECT" || nom === "IFRAME" || nom === "CANVAS" || n.isContentEditable) return false;
      if (n.scrollTop > 0) return false; // une zone qui défile déjà : le geste lui appartient
      n = n.parentElement;
    }
    return true;
  }

  document.addEventListener("touchstart", function (e) {
    suivi = null;
    if (e.touches.length !== 1 || !geste(e.target)) return;
    suivi = { x: e.touches[0].clientX, y: e.touches[0].clientY, tire: false };
  }, { passive: true });

  document.addEventListener("touchmove", function (e) {
    if (!suivi || enCours) return;
    var dy = e.touches[0].clientY - suivi.y;
    var dx = e.touches[0].clientX - suivi.x;
    if (!suivi.tire) {
      if (dy < 10 && Math.abs(dx) > 10) { suivi = null; return; }  // glissement de côté : pas pour nous
      if (dy < 10) { if (dy < -6) suivi = null; return; }           // vers le haut : c'est un défilement normal
      if (Math.abs(dx) > dy) { suivi = null; return; }
      suivi.tire = true;
    }
    var racine = document.scrollingElement || document.documentElement;
    if (racine.scrollTop > 0) { suivi = null; cacher(); return; }
    var dist = Math.min(MAXI, dy * 0.5);
    if (e.cancelable) e.preventDefault();
    montrer(dist, dist >= SEUIL);
  }, { passive: false });

  function fin() {
    if (!suivi) return;
    var etait = suivi.tire;
    var pret = pastille && pastille.classList.contains("ptr-pret");
    suivi = null;
    if (!etait) return;
    if (pret) recharger(); else cacher();
  }
  document.addEventListener("touchend", fin, { passive: true });
  document.addEventListener("touchcancel", function () { suivi = null; cacher(); }, { passive: true });

  majBoutons();
  document.addEventListener("DOMContentLoaded", majBoutons);
  try {
    var mq = window.matchMedia("(display-mode: standalone)");
    if (mq.addEventListener) mq.addEventListener("change", majBoutons);
  } catch (e) { /* rien */ }
})();
