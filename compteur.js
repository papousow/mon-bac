// ==================== COMPTEUR DE VISITES MON BAC ====================
// Compte les pages vues, sans cookie, sans compte et sans adresse IP.
// Envoyé : la page (ex. /sujets-bac-mali-corriges), le site d'où vient le visiteur (ex. google.com),
// le type d'appareil (mobile, tablette, ordinateur) et si c'est la première page de sa visite.
// Si le lien d'arrivée contient « ?via=nom » (lien suivi), « via-nom » est envoyé à la place du site d'origine.
// Les chiffres se lisent dans l'espace admin, onglet « Visites du site ».
// La clé ci-dessous est la clé « publishable » de config.js : elle est faite pour être publique.
(function () {
  try {
    var URL_SB = "https://fdnuxvtlixbmlxxsklgi.supabase.co";
    var KEY = "sb_publishable_4cGKA-NCHDSLHeR-UoYQQw_G6nlamIZ";
    var host = location.hostname.replace(/^www\./, "");
    if (host !== "mon-bac.site") return; // pas de comptage en local ni sur un aperçu
    var ua = navigator.userAgent || "";
    if (navigator.webdriver || /bot|crawl|spider|slurp|headless|lighthouse|preview|facebookexternalhit|whatsapp/i.test(ua)) return;
    try { if (localStorage.getItem("monbac_pas_compter") === "1") return; } catch (e) { /* stockage bloqué : on compte */ }

    var page = location.pathname.replace(/\.html$/, "").replace(/\/index$/, "/") || "/";
    var first = true;
    try { first = !sessionStorage.getItem("monbac_visite"); sessionStorage.setItem("monbac_visite", "1"); } catch (e) { /* stockage bloqué */ }

    var source = first ? "direct" : "interne";
    // Lien suivi : « ?via=partage » (bouton Partager), « ?via=chaine », « ?via=facebook »… (lettres, chiffres et tiret)
    var via = "";
    try { var m = /[?&]via=([a-z0-9-]{1,30})(&|$)/i.exec(location.search); if (m) via = m[1].toLowerCase(); } catch (e) { /* pas de lien suivi */ }
    if (first && via) {
      source = "via-" + via;
    } else if (first && document.referrer) {
      try {
        var ref = new URL(document.referrer).hostname.replace(/^www\./, "");
        source = ref && ref !== host ? ref : "interne";
      } catch (e) { /* adresse illisible : direct */ }
    }

    // v78 : on garde sur cet appareil d'où vient la personne (lien suivi ou site d'origine), pour le noter avec son compte
    // si elle s'inscrit. Rien n'est envoyé à ce moment-là. Une provenance « neutre » (accès direct, appli installée,
    // navigation interne) ne remplace jamais une provenance déjà connue.
    try {
      var neutre = source === "direct" || source === "interne" || source === "via-app";
      var connue = localStorage.getItem("monbac_src") || "";
      if (first && (!connue || !neutre)) localStorage.setItem("monbac_src", source.slice(0, 40) + "|" + new Date().toISOString().slice(0, 10));
    } catch (e) { /* stockage bloqué : la provenance ne sera simplement pas notée */ }

    var device = /iPad|Tablet/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua)) ? "tablette"
      : /Mobi|Android|iPhone|iPod/i.test(ua) ? "mobile" : "ordinateur";

    fetch(URL_SB + "/rest/v1/rpc/track_page_view", {
      method: "POST",
      keepalive: true,
      headers: { apikey: KEY, "Content-Type": "application/json" },
      body: JSON.stringify({ p_page: page, p_source: source, p_device: device, p_new_visit: first })
    }).catch(function () { /* hors ligne : la visite n'est simplement pas comptée */ });
  } catch (e) { /* le compteur ne doit jamais gêner la page */ }
})();
