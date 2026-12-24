/* MON BAC v71 : application installable (PWA).
   - Android / Chrome : le navigateur propose l'installation ; on garde sa proposition pour le bouton « Installer MON BAC ».
   - iPhone / iPad : pas de bouton système, on affiche un petit guide (Safari > Partager > Sur l'écran d'accueil).
   - Déjà installée (ouverte depuis l'icône) : les boutons disparaissent.
   Aucune donnée n'est envoyée nulle part : ce fichier ne fait que montrer ou cacher des boutons. */
(function () {
  "use strict";
  var ids = ["home-install-btn", "drawer-install-btn", "dd-install-btn", "auth-install-btn"];
  var invite = null; // la proposition d'installation gardée du navigateur (Android, Chrome)

  function estInstallee() {
    try {
      return (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) || window.navigator.standalone === true;
    } catch (e) { return false; }
  }
  var ua = navigator.userAgent || "";
  var estIOS = /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
  var estAndroid = /Android/i.test(ua);
  var estNavInterne = /FBAN|FBAV|FB_IAB|FBIOS|Instagram|TikTok|musical_ly|Bytedance|Snapchat|MicroMessenger|; wv\)/i.test(ua);

  function montrerBoutons(oui) {
    ids.forEach(function (id) {
      var b = document.getElementById(id);
      if (b) b.classList.toggle("hidden", !oui);
    });
  }

  function majBoutons() {
    if (estInstallee()) { montrerBoutons(false); return; }
    // Boutons visibles : sur iPhone/iPad et Android (guide ou installation directe), et sur ordinateur seulement si le navigateur propose l'installation.
    montrerBoutons(estIOS || estAndroid || !!invite);
  }

  function toast(msg) {
    if (typeof partageToast === "function") partageToast(msg);
  }

  function ouvrirGuide(quel) {
    var blocs = document.querySelectorAll("[data-install-guide]");
    for (var i = 0; i < blocs.length; i++) blocs[i].classList.toggle("hidden", blocs[i].getAttribute("data-install-guide") !== quel);
    if (typeof openModal === "function") openModal("install-modal");
  }

  window.installerApp = function (ev) {
    if (ev && ev.preventDefault) ev.preventDefault();
    var tiroir = document.getElementById("user-dropdown");
    if (tiroir) tiroir.classList.add("hidden");
    if (typeof closeDrawer === "function") closeDrawer(false);
    if (estInstallee()) { toast("MON BAC est déjà installée sur cet appareil."); return; }
    if (invite) {
      var p = invite;
      invite = null;
      try {
        p.prompt();
        p.userChoice.then(function (choix) {
          if (!choix || choix.outcome !== "accepted") majBoutons();
        }).catch(function () {});
      } catch (e) { ouvrirGuide(estAndroid ? "android" : "autre"); }
      return;
    }
    if (estNavInterne) { ouvrirGuide("interne"); return; }
    if (estIOS) { ouvrirGuide("ios"); return; }
    ouvrirGuide(estAndroid ? "android" : "autre");
  };

  window.addEventListener("beforeinstallprompt", function (e) {
    e.preventDefault();
    invite = e;
    majBoutons();
  });
  window.addEventListener("appinstalled", function () {
    invite = null;
    montrerBoutons(false);
    toast("MON BAC est installée : cherche l'icône MB sur ton écran d'accueil.");
  });
  try {
    var mq = window.matchMedia("(display-mode: standalone)");
    if (mq.addEventListener) mq.addEventListener("change", majBoutons);
  } catch (e) { /* rien */ }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", majBoutons);
  else majBoutons();
})();
