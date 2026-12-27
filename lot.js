"use strict";
/* Import d'un lot depuis l'espace admin (version 47).
   Le lot est un zip préparé avec Claude : un fichier lot.json (la liste des fiches) et les PDF correspondants.
   Chaque fiche est envoyée par la même fonction que le formulaire « Ajouter du contenu » (sbAdminAddContent) :
   les fichiers partent sur Supabase avec la session de l'admin, rien n'est écrit dans le site public.
   Une fiche déjà présente (même série, matière et titre) est sautée : on peut relancer sans doublon. */
(function () {
  const $ = id => document.getElementById(id);
  const LOT_KINDS = ["bac", "blanc", "exercices", "recueil", "photo", "devoir", "cours", "trimestre"]; // = types acceptés par la base (documents_kind_check)
  const LOT_MAX_FICHES = 200;
  const LOT_PATH = /^[A-Za-z0-9][A-Za-z0-9_\-./]{0,160}$/;
  const u16 = (d, o) => d.getUint16(o, true), u32 = (d, o) => d.getUint32(o, true);
  let LOT = null; // { file, entries: Map(nom -> {method, csize, usize, offset}), plan: [fiches], nbFiles, bytes }

  const setMsg = (text, cls) => { const m = $("lot-msg"); if (!m) return; m.textContent = text; m.className = "form-hint" + (cls ? " " + cls : ""); };

  // ---- Lecture du zip par morceaux (le fichier entier n'est jamais chargé en mémoire) ----
  async function readSlice(file, start, end) { return new DataView(await file.slice(start, end).arrayBuffer()); }
  async function lotReadDirectory(file) {
    const size = file.size;
    if (size < 22) throw new Error("Ce fichier n'est pas un zip valide.");
    const tailStart = Math.max(0, size - 65557);
    const tail = await readSlice(file, tailStart, size);
    let e = -1;
    for (let i = tail.byteLength - 22; i >= 0; i--) { if (u32(tail, i) === 0x06054b50) { e = i; break; } }
    if (e < 0) throw new Error("Ce fichier n'est pas un zip valide.");
    const count = u16(tail, e + 10), cdSize = u32(tail, e + 12), cdOff = u32(tail, e + 16);
    if (count === 0xffff || cdOff === 0xffffffff || cdSize === 0xffffffff) throw new Error("Zip trop gros pour cet outil.");
    const cd = await readSlice(file, cdOff, cdOff + cdSize);
    const entries = new Map(), dec = new TextDecoder("utf-8");
    let p = 0;
    for (let i = 0; i < count; i++) {
      if (p + 46 > cd.byteLength || u32(cd, p) !== 0x02014b50) throw new Error("Zip abîmé (répertoire central).");
      const flags = u16(cd, p + 8), method = u16(cd, p + 10), csize = u32(cd, p + 20), usize = u32(cd, p + 24);
      const nl = u16(cd, p + 28), el = u16(cd, p + 30), cl = u16(cd, p + 32), off = u32(cd, p + 42);
      const name = dec.decode(new Uint8Array(cd.buffer, p + 46, nl));
      if (!name.endsWith("/")) entries.set(name, { flags, method, csize, usize, offset: off });
      p += 46 + nl + el + cl;
    }
    return entries;
  }
  async function lotInflate(bytes) {
    if (typeof DecompressionStream === "undefined") throw new Error("Ce navigateur ne sait pas ouvrir ce zip compressé (iPhone : iOS 16.4 ou plus récent).");
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }
  async function lotBytes(name) {
    const ent = LOT.entries.get(name);
    if (!ent) throw new Error("« " + name + " » est absent du zip.");
    if (ent.flags & 1) throw new Error("Zip protégé par un mot de passe : non pris en charge.");
    const head = await readSlice(LOT.file, ent.offset, ent.offset + 30);
    if (u32(head, 0) !== 0x04034b50) throw new Error("Zip abîmé (« " + name + " »).");
    const start = ent.offset + 30 + u16(head, 26) + u16(head, 28);
    const raw = new Uint8Array(await LOT.file.slice(start, start + ent.csize).arrayBuffer());
    if (ent.method === 0) return raw;
    if (ent.method === 8) return lotInflate(raw);
    throw new Error("Compression non prise en charge pour « " + name + " ».");
  }

  // ---- Vérification du plan (lot.json) : rien n'est envoyé tant que tout n'est pas valide ----
  const okText = (s, max) => typeof s === "string" && s.trim().length > 0 && s.length <= max;
  function lotCheckFileRef(ref, label) {
    if (!ref || typeof ref.zip !== "string" || !LOT_PATH.test(ref.zip) || ref.zip.includes("..")) return label + " : chemin invalide.";
    if (!LOT.entries.has(ref.zip)) return label + " : « " + ref.zip + " » est absent du zip.";
    if (!okText(ref.name, 120)) return label + " : nom de fichier manquant.";
    const meta = { name: ref.name, type: /\.pdf$/i.test(ref.name) ? "application/pdf" : "" };
    if (!fileKind(meta)) return label + " : « " + ref.name + " » n'est ni un PDF, ni un document Word, ni une photo.";
    const size = LOT.entries.get(ref.zip).usize;
    if (size === 0) return label + " : « " + ref.name + " » est vide.";
    if (size > FILE_MAX_MB * 1024 * 1024) return label + " : « " + ref.name + " » dépasse " + FILE_MAX_MB + " Mo.";
    return "";
  }
  function lotCheckPlan(plan) {
    if (!plan || plan.format !== "monbac-lot-1" || !Array.isArray(plan.fiches) || !plan.fiches.length) return "lot.json : format non reconnu.";
    if (plan.fiches.length > LOT_MAX_FICHES) return "Lot trop gros : " + LOT_MAX_FICHES + " fiches au maximum par envoi.";
    const seen = new Set();
    for (let i = 0; i < plan.fiches.length; i++) {
      const f = plan.fiches[i], who = "Fiche " + (i + 1);
      if (!f || typeof f !== "object") return who + " : illisible.";
      if (f.category !== "annale" && f.category !== "exercise") return who + " : catégorie inconnue.";
      if (!LOT_KINDS.includes(f.kind)) return who + " : type inconnu.";
      if (!SERIES_LIST.some(x => x.code === f.serie)) return who + " : série inconnue.";
      if (!okText(f.subject, 80) || !okText(f.title, 160)) return who + " : matière ou titre manquant.";
      if (f.summary != null && (typeof f.summary !== "string" || f.summary.length > 300)) return who + " : résumé trop long.";
      if (f.year != null && (typeof f.year !== "string" || f.year.length > 10)) return who + " : année invalide.";
      if (f.term != null && ![1, 2, 3].includes(f.term)) return who + " : trimestre invalide.";
      if (f.coef != null && !(Number.isInteger(f.coef) && f.coef >= 1 && f.coef <= 8)) return who + " : coefficient invalide.";
      if (f.duration != null && !(typeof f.duration === "string" && /^\d{1,2} ?h( ?\d{2})?$/.test(f.duration))) return who + " : durée invalide (ex. 3 h).";
      const sujet = Array.isArray(f.sujet) ? f.sujet : [], corrige = Array.isArray(f.corrige) ? f.corrige : [];
      if (!sujet.length) return who + " (« " + f.title + " ») : aucun fichier de sujet.";
      if (sujet.length > FILE_MAX_COUNT || corrige.length > FILE_MAX_COUNT) return who + " : " + FILE_MAX_COUNT + " fichiers au maximum par fiche.";
      for (const r of sujet) { const err = lotCheckFileRef(r, who + " (sujet)"); if (err) return err; }
      for (const r of corrige) { const err = lotCheckFileRef(r, who + " (corrigé)"); if (err) return err; }
      const key = [f.serie, f.subject, f.title].join("|");
      if (seen.has(key)) return who + " : même série, matière et titre qu'une autre fiche du lot.";
      seen.add(key);
    }
    return "";
  }
  const fmtMo = n => n < 1048576 ? Math.max(1, Math.round(n / 1024)) + " Ko" : (n / 1048576 >= 10 ? Math.round(n / 1048576) : Math.round(n / 104857.6) / 10).toLocaleString("fr-FR") + " Mo";

  async function lotChoose(file) {
    LOT = null;
    $("lot-send").disabled = true;
    $("lot-info").textContent = "";
    $("lot-bar-wrap").classList.add("hidden");
    if (!file) { setMsg(""); return; }
    setMsg("Lecture du zip…");
    try {
      const entries = await lotReadDirectory(file);
      if (!entries.has("lot.json")) throw new Error("Ce zip ne contient pas de fichier lot.json : choisis le zip de lot envoyé par Claude.");
      LOT = { file, entries, plan: null, nbFiles: 0, bytes: 0 };
      if (entries.get("lot.json").usize > 2 * 1024 * 1024) throw new Error("lot.json est trop gros.");
      let plan;
      try { plan = JSON.parse(new TextDecoder("utf-8").decode(await lotBytes("lot.json"))); } catch (e) { throw new Error("lot.json illisible."); }
      const problem = lotCheckPlan(plan);
      if (problem) throw new Error(problem);
      LOT.plan = plan.fiches;
      for (const f of LOT.plan) for (const r of [...f.sujet, ...(f.corrige || [])]) { LOT.nbFiles++; LOT.bytes += LOT.entries.get(r.zip).usize; }
      const groups = {};
      LOT.plan.forEach(f => { const k = f.serie + " · " + f.subject; groups[k] = (groups[k] || 0) + 1; });
      $("lot-info").textContent = LOT.plan.length + " fiche(s), " + LOT.nbFiles + " fichier(s), " + fmtMo(LOT.bytes) + " — " + Object.keys(groups).map(k => k + " (" + groups[k] + ")").join(" ; ");
      setMsg("Lot lu. Appuie sur « Envoyer et publier le lot ».", "ok");
      $("lot-send").disabled = false;
    } catch (err) {
      LOT = null;
      setMsg("Échec : " + (err.message || err), "ko");
    }
  }

  async function lotMakeFiles(refs) {
    const out = [];
    for (const r of refs || []) {
      const bytes = await lotBytes(r.zip);
      out.push(new File([bytes], r.name, { type: /\.pdf$/i.test(r.name) ? "application/pdf" : "" }));
    }
    return out;
  }

  // v83 : vide la case « Zip du lot », l'aperçu et la barre (le message final reste affiché)
  function lotReset() {
    LOT = null;
    const input = $("lot-file"); if (input) input.value = "";
    $("lot-info").textContent = "";
    $("lot-bar").style.width = "0%";
    $("lot-bar-wrap").classList.add("hidden");
    $("lot-send").disabled = true;
  }

  async function lotSend() {
    if (!LOT || !LOT.plan) return;
    if (!(typeof SB !== "undefined" && SB.on)) { setMsg("L'import de lot demande le mode serveur (connexion à Supabase).", "ko"); return; }
    const btn = $("lot-send"), input = $("lot-file");
    btn.disabled = true; input.disabled = true;
    $("lot-bar-wrap").classList.remove("hidden");
    const total = LOT.plan.length;
    let done = 0, sent = 0, skipped = 0;
    const bar = () => { $("lot-bar").style.width = Math.round(100 * done / total) + "%"; };
    bar();
    try {
      for (let i = 0; i < total; i++) {
        const f = LOT.plan[i];
        setMsg("Fiche " + (i + 1) + "/" + total + " : « " + f.title + " »…");
        const q = "select=id&serie=eq." + encodeURIComponent(f.serie) + "&subject=eq." + encodeURIComponent(f.subject) + "&title=eq." + encodeURIComponent(f.title);
        const exists = await sbGet("documents", q);
        if (Array.isArray(exists) && exists.length) { skipped++; done++; bar(); continue; }
        const fileList = await lotMakeFiles(f.sujet), solFileList = await lotMakeFiles(f.corrige);
        const item = await sbAdminAddContent({
          id: "custom-" + (Date.now() + i), category: f.category, kind: f.kind, serie: f.serie, subject: f.subject,
          year: f.year || "", title: f.title, statement: "", solution: "", term: f.term || 0, coef: f.coef || NaN, duration: f.duration || "",
          fileList, solFileList, summary: f.summary || ""
        });
        (f.category === "annale" ? allAnnales : allExercises).unshift(item);
        sent++; done++; bar();
      }
      renderCatalog(); renderExerciseSection(); renderRubriques(); renderAdminDashboard();
      lotReset(); // v83 : la case est vidée une fois le lot publié, pour ne pas renvoyer le même lot par erreur
      setMsg("Terminé : " + sent + " fiche(s) publiée(s)" + (skipped ? ", " + skipped + " déjà présente(s) (sautée(s))" : "") + ". La case est vide : choisis le lot suivant.", "ok");
    } catch (err) {
      renderCatalog(); renderExerciseSection(); renderRubriques(); renderAdminDashboard();
      setMsg("Arrêt à la fiche " + (done + 1) + "/" + total + " : " + (err.message || "erreur inconnue") + " — " + sent + " fiche(s) déjà publiée(s). Relance le bouton : les fiches déjà publiées sont sautées.", "ko");
    }
    btn.disabled = !LOT; input.disabled = false; // v83 : après un lot publié, le bouton reste éteint tant qu'un nouveau zip n'est pas choisi
  }

  document.addEventListener("DOMContentLoaded", () => {
    const input = $("lot-file"), btn = $("lot-send");
    if (!input || !btn) return;
    input.addEventListener("change", e => lotChoose(e.target.files && e.target.files[0]));
    btn.addEventListener("click", lotSend);
  });
})();
