/* MON BAC — thèmes du site (v28) : Émeraude (par défaut), Océan, Nuit.
   Fichier chargé dans <head>, avant l'affichage : le thème choisi s'applique tout de suite, sans clignotement.
   Le choix reste sur cet appareil (localStorage). Aucune donnée n'est envoyée nulle part. */
(function () {
  var KEY = "monbac_theme";
  var THEMES = { emerald: "#022c22", ocean: "#0a2540", night: "#0b1310" };

  function read() {
    try { var v = localStorage.getItem(KEY); if (v && THEMES.hasOwnProperty(v)) return v; } catch (e) { /* stockage bloqué : thème par défaut */ }
    return "emerald";
  }
  function paint(name) {
    var root = document.documentElement;
    if (name === "emerald") root.removeAttribute("data-theme"); else root.setAttribute("data-theme", name);
    var meta = document.getElementById("meta-theme-color");
    if (meta) meta.setAttribute("content", THEMES[name]);
  }
  function mark(name) {
    var all = document.querySelectorAll("[data-theme-opt]");
    for (var i = 0; i < all.length; i++) {
      all[i].setAttribute("aria-pressed", all[i].getAttribute("data-theme-opt") === name ? "true" : "false");
    }
  }
  function set(name) {
    if (!THEMES.hasOwnProperty(name)) return;
    try { localStorage.setItem(KEY, name); } catch (e) { /* tant pis : le thème vaut pour cette visite */ }
    paint(name); mark(name);
  }

  window.MonBacTheme = { get: read, set: set, list: function () { return Object.keys(THEMES); } };

  paint(read());
  document.addEventListener("click", function (e) {
    var b = e.target && e.target.closest ? e.target.closest("[data-theme-opt]") : null;
    if (b) set(b.getAttribute("data-theme-opt"));
  });
  document.addEventListener("DOMContentLoaded", function () { var n = read(); paint(n); mark(n); });
})();
