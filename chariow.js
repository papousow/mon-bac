// ==================== PAIEMENT EN LIGNE (CHARIOW) ====================
// Le site demande une page de paiement au serveur, puis y envoie l'élève. Aucune clé ici.
// Le Pass n'est jamais ouvert par cette page : c'est Chariow qui confirme le paiement au serveur.
// Si le paiement en ligne est indisponible, l'ancien envoi par numéro reste possible, juste en dessous.
(function () {
  if (typeof SB === "undefined" || !SB.on) return;
  const $ = id => document.getElementById(id);

  function setup() {
    const form = $("form-payment");
    if (!form || $("chariow-box")) return;
    const terms = form.querySelector(".terms-note");
    const manual = document.createElement("details");
    manual.id = "pay-manual";
    manual.className = "pay-manual";
    manual.innerHTML = "<summary>Payer autrement (Wave ou envoi au numéro)</summary>";
    [...form.children].forEach(el => { if (el !== terms) manual.appendChild(el); });
    const soon = manual.querySelector(".pay-number-soon");
    if (soon) soon.remove();

    const box = document.createElement("div");
    box.id = "chariow-box";
    box.innerHTML = `
      <div class="form-group">
        <label for="chariow-phone">Ton numéro Orange Money (+223)</label>
        <input type="tel" id="chariow-phone" inputmode="tel" autocomplete="tel-national" placeholder="Ex : 76 12 34 56" />
      </div>
      <button type="button" id="chariow-pay" class="btn-gold-full">Payer 1 000 FCFA en ligne</button>
      <p class="chariow-note">Tu passes sur la page de paiement sécurisée de Chariow, puis tu reviens ici. Ton Pass s'ouvre tout seul.</p>
      <p id="chariow-error" class="chariow-error hidden" role="alert"></p>`;
    form.prepend(box);
    box.after(manual);
    if (terms) form.appendChild(terms);
    $("chariow-pay").addEventListener("click", pay);
    // Entrée dans ce champ : payer en ligne, et non envoyer l'ancien formulaire.
    $("chariow-phone").addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); pay(); } });
  }

  function showError(text) {
    const p = $("chariow-error");
    p.textContent = text;
    p.classList.toggle("hidden", !text);
  }

  async function pay() {
    const btn = $("chariow-pay");
    if (btn.disabled || !currentUser || currentUser.isAdmin) return;
    showError("");
    const phone = $("chariow-phone").value.trim();
    if (phone.replace(/\D/g, "").length < 8) { showError("Entre ton numéro à 8 chiffres."); return; }
    const label = btn.textContent;
    btn.disabled = true;
    btn.textContent = "Ouverture du paiement…";
    let leaving = false;
    try {
      const out = await sbApi("/functions/v1/chariow-checkout", { method: "POST", body: { phone }, timeout: 30000 });
      if (!out || !/^https:\/\//.test(out.url || "")) throw new Error("Le paiement en ligne est indisponible pour le moment.");
      leaving = true;
      location.assign(out.url);
    } catch (err) {
      const code = err.data && err.data.code;
      if (code === "deja_actif") { showError(err.message); sbRefreshAccess(true); return; }
      const known = code && code !== "NOT_FOUND" && err.data.message;
      const blocked = !["numero", "session", "compte"].includes(code) && !err.network;
      showError((known || (err.network ? err.message : "Le paiement en ligne est indisponible pour le moment."))
        + (blocked ? " Tu peux payer autrement, juste en dessous." : ""));
      if (blocked) $("pay-manual").open = true;
    } finally {
      if (!leaving) { btn.disabled = false; btn.textContent = label; }
    }
  }

  // Retour de la page de paiement avec le bouton « précédent » : Safari ressort la page telle quelle, bouton bloqué compris.
  window.addEventListener("pageshow", e => {
    const btn = $("chariow-pay");
    if (e.persisted && btn) { btn.disabled = false; btn.textContent = "Payer 1 000 FCFA en ligne"; sbRefreshAccess(true); }
  });

  // ---------- Retour de Chariow (?paiement=retour) ----------
  function notice(text, done) {
    let n = $("chariow-notice");
    if (!n) {
      n = document.createElement("div");
      n.id = "chariow-notice";
      n.className = "chariow-notice";
      n.setAttribute("role", "status");
      n.innerHTML = `<span></span><button type="button" aria-label="Fermer">&times;</button>`;
      n.querySelector("button").addEventListener("click", () => n.remove());
      document.body.appendChild(n);
    }
    n.querySelector("span").textContent = text;
    n.classList.toggle("done", !!done);
  }

  function handleReturn() {
    const q = new URLSearchParams(location.search);
    if (q.get("paiement") !== "retour") return;
    q.delete("paiement");
    const rest = q.toString();
    history.replaceState(null, "", location.pathname + (rest ? "?" + rest : "") + location.hash);
    notice("Nous vérifions ton paiement…");
    const end = Date.now() + 120000;
    let opened = false;
    (async function check() {
      if (currentUser && !currentUser.isAdmin) {
        if (!opened) { opened = true; switchMainView("bac2027"); }
        if (!currentUser.hasPass) await sbRefreshAccess(true);
        if (currentUser && currentUser.hasPass) { notice("✅ Paiement confirmé : Objectif BAC 2027 est ouvert.", true); return; }
      }
      if (Date.now() < end) { setTimeout(check, 4000); return; }
      notice(currentUser
        ? "Paiement pas encore confirmé. Si tu as été débité, ton Pass s'ouvrira tout seul ; sinon écris-nous dans la Messagerie."
        : "Connecte-toi pour voir ton Pass. Si tu as été débité, il s'ouvre tout seul sur ton compte.");
    })();
  }

  document.addEventListener("DOMContentLoaded", () => { setup(); handleReturn(); });
})();
