// Reçoit les « Pulses » de Chariow (événement « successful.sale ») et active le Pass Annuel de l'élève.
// Secrets (Supabase > Edge Functions > Secrets) : CHARIOW_PULSE_SECRET (whsec_…), CHARIOW_PRODUCT_ID.
// Documentation : https://chariow.dev/en/guides/pulse-security.md
// À déployer avec verify_jwt = false : Chariow n'a pas de session Supabase, c'est la signature qui prouve l'origine.
// Chariow désactive le Pulse après 5 réponses en erreur : on répond 200 à tout ce qu'un nouvel essai ne réparerait pas.

const json = (obj: unknown, status = 200) =>
  new Response(JSON.stringify(obj), { status, headers: { "Content-Type": "application/json" } });

// HMAC-SHA256 du corps brut. crypto.subtle.verify compare en temps constant.
export async function validSignature(raw: Uint8Array<ArrayBuffer>, header: string | null, secret: string): Promise<boolean> {
  const m = /^sha256=([0-9a-f]{64})$/.exec(header ?? "");
  if (!m) return false;
  const sig = Uint8Array.from(m[1].match(/../g)!, (h) => parseInt(h, 16));
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  return crypto.subtle.verify("HMAC", key, sig, raw);
}

export async function handler(req: Request): Promise<Response> {
  if (req.method !== "POST") return json({ ok: false }, 405);
  const url = Deno.env.get("SUPABASE_URL");
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const secret = Deno.env.get("CHARIOW_PULSE_SECRET");
  const product = Deno.env.get("CHARIOW_PRODUCT_ID");
  if (!url || !service || !secret || !product) return json({ ok: false, reason: "non_configure" }, 503);

  const raw = new Uint8Array(await req.arrayBuffer());
  if (!(await validSignature(raw, req.headers.get("x-chariow-signature"), secret))) return json({ ok: false, reason: "signature" }, 401);

  let p;
  try { p = JSON.parse(new TextDecoder().decode(raw)); } catch { return json({ ok: true, ignored: "json" }); }
  const sale = p?.sale;
  if (p?.event !== "successful.sale") return json({ ok: true, ignored: "evenement" });
  if (p?.product?.id !== product) return json({ ok: true, ignored: "autre_produit" });
  if (!sale?.id || sale.status !== "completed") return json({ ok: true, ignored: "vente" });
  if (sale.amount?.currency !== "XOF") {
    console.error("chariow : devise inattendue pour", sale.id, sale.amount?.currency);
    return json({ ok: true, ignored: "devise" });
  }

  const meta = String(sale.custom_metadata?.user_id ?? "");
  const r = await fetch(url + "/rest/v1/rpc/chariow_record_sale", {
    method: "POST",
    headers: { apikey: service, Authorization: "Bearer " + service, "Content-Type": "application/json" },
    body: JSON.stringify({
      p_sale: String(sale.id),
      p_user: /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(meta) ? meta : null,
      p_email: p.customer?.email ?? null,
      p_amount: Math.round(Number(sale.amount.value)),
      p_phone: p.customer?.phone ?? null,
    }),
  });
  if (!r.ok) {
    console.error("chariow_record_sale", r.status, await r.text());
    return json({ ok: false, reason: "base" }, 500); // Chariow réessaiera
  }
  const result = await r.json();
  // Payé, mais aucun compte MON BAC trouvé : à activer à la main (la vente est visible dans Chariow).
  if (result === "compte_introuvable") console.error("chariow : vente sans compte MON BAC", sale.id);
  return json({ ok: true, result });
}

if (import.meta.main) Deno.serve(handler);
