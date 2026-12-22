// Crée une page de paiement Chariow pour l'élève connecté (Pass Annuel « Objectif BAC 2027 », 1 000 FCFA).
// Ne donne JAMAIS le Pass : c'est « chariow-pulse » qui l'active, quand Chariow confirme le paiement.
// Secrets (Supabase > Edge Functions > Secrets) : CHARIOW_API_KEY (droit checkout.write), CHARIOW_PRODUCT_ID.
// Documentation : https://chariow.dev/en/guides/checkout.md
// À déployer avec verify_jwt = false : la session de l'élève est vérifiée ici, auprès de Supabase Auth.

const SITE = "https://mon-bac.site";
const PRICE = 1000;
const CURRENCY = "XOF";

const cors = {
  "Access-Control-Allow-Origin": SITE,
  "Access-Control-Allow-Headers": "authorization, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
};
const json = (obj: unknown, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { ...cors, "Content-Type": "application/json" } });
const fail = (code: string, message: string, status: number) => json({ code, message }, status);

// Numéro malien : 8 chiffres, avec ou sans +223 / 00223.
export function localPhone(raw: unknown): string | null {
  const d = String(raw ?? "").replace(/\D/g, "").replace(/^00/, "");
  const n = d.length === 11 && d.startsWith("223") ? d.slice(3) : d;
  return /^[2-9]\d{7}$/.test(n) ? n : null;
}

// Chariow exige un prénom et un nom (50 caractères au plus chacun).
export function splitName(full: unknown): [string, string] {
  const parts = String(full ?? "").trim().split(/\s+/).filter(Boolean);
  const first = parts.shift() || "Candidat";
  return [first.slice(0, 50), (parts.join(" ") || "MON BAC").slice(0, 50)];
}

export async function handler(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (req.method !== "POST") return fail("methode", "Méthode non autorisée.", 405);

  const url = Deno.env.get("SUPABASE_URL");
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const apiKey = Deno.env.get("CHARIOW_API_KEY");
  const product = Deno.env.get("CHARIOW_PRODUCT_ID");
  if (!url || !service || !apiKey || !product) return fail("non_configure", "Le paiement en ligne n'est pas encore ouvert.", 503);

  try {
    const auth = req.headers.get("Authorization") || "";
    if (!/^Bearer .+/.test(auth)) return fail("session", "Reconnecte-toi pour payer.", 401);
    const ru = await fetch(url + "/auth/v1/user", { headers: { apikey: service, Authorization: auth } });
    if (!ru.ok) return fail("session", "Ta session a expiré. Reconnecte-toi pour payer.", 401);
    const user = await ru.json();
    if (!user?.id || !user?.email) return fail("session", "Reconnecte-toi pour payer.", 401);

    const body = await req.json().catch(() => ({}));
    const phone = localPhone(body?.phone);
    if (!phone) return fail("numero", "Entre ton numéro malien à 8 chiffres.", 400);

    const H = { apikey: service, Authorization: "Bearer " + service };
    const uid = encodeURIComponent(user.id);
    const now = encodeURIComponent(new Date().toISOString());
    const [rp, rs, ra] = await Promise.all([
      fetch(`${url}/rest/v1/profiles?select=full_name&id=eq.${uid}`, { headers: H }),
      fetch(`${url}/rest/v1/suspensions?select=user_id&user_id=eq.${uid}`, { headers: H }),
      fetch(`${url}/rest/v1/passes?select=id&user_id=eq.${uid}&source=neq.essai&starts_at=lte.${now}&ends_at=gt.${now}&limit=1`, { headers: H }),
    ]);
    if (!rp.ok || !rs.ok || !ra.ok) throw new Error("lecture base");
    const [prof, susp, active] = await Promise.all([rp.json(), rs.json(), ra.json()]);
    if (!prof.length || susp.length) return fail("compte", "Ce compte ne peut pas payer. Écris à l'administration.", 403);
    if (active.length) return fail("deja_actif", "Ton Pass est déjà actif : tu n'as rien à payer.", 409);

    const [first_name, last_name] = splitName(prof[0].full_name);
    const rc = await fetch("https://api.chariow.com/v1/checkout", {
      method: "POST",
      headers: { Authorization: "Bearer " + apiKey, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        product_id: product,
        email: user.email,
        first_name,
        last_name,
        phone: { number: phone, country_code: "ML" },
        payment_currency: CURRENCY,
        redirect_url: SITE + "/?paiement=retour",
        custom_metadata: { user_id: user.id },
      }),
      signal: AbortSignal.timeout(15000),
    });
    const out = await rc.json().catch(() => null);
    if (!rc.ok) {
      console.error("chariow checkout refusé", rc.status, out?.message, JSON.stringify(out?.errors ?? null));
      return fail("chariow", "Le paiement en ligne est indisponible pour le moment.", 502);
    }

    const data = out?.data;
    const amount = data?.purchase?.amount;
    const link = data?.payment?.checkout_url;
    if (data?.step === "already_purchased") {
      console.error("chariow : already_purchased. Le produit doit être de type Licence.");
      return fail("deja_achete", "Un achat existe déjà avec cette adresse e-mail. Écris à l'administration.", 409);
    }
    // Produit mal réglé (prix ou devise) : on arrête AVANT que l'élève paie.
    if (Number(amount?.value) !== PRICE || amount?.currency !== CURRENCY) {
      console.error("chariow : prix inattendu", JSON.stringify(amount ?? null));
      return fail("prix", "Le paiement en ligne est indisponible pour le moment.", 502);
    }
    if (data?.step !== "payment" || typeof link !== "string" || !link.startsWith("https://")) {
      console.error("chariow : réponse inattendue", data?.step);
      return fail("chariow", "Le paiement en ligne est indisponible pour le moment.", 502);
    }
    return json({ url: link });
  } catch (e) {
    console.error("chariow-checkout", e instanceof Error ? e.message : e);
    return fail("erreur", "Le paiement en ligne est indisponible pour le moment.", 502);
  }
}

if (import.meta.main) Deno.serve(handler);
