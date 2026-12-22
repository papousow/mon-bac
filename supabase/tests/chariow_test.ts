// Lancer : deno test --allow-env supabase/tests/
import { handler as checkout, localPhone, splitName } from "../functions/chariow-checkout/index.ts";
import { handler as pulse } from "../functions/chariow-pulse/index.ts";

const eq = (a: unknown, b: unknown) => {
  if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`);
};
const UID = "11111111-2222-4333-8444-555555555555";
const env = { SUPABASE_URL: "https://sb.test", SUPABASE_SERVICE_ROLE_KEY: "svc", CHARIOW_API_KEY: "sk_test", CHARIOW_PRODUCT_ID: "prd_1", CHARIOW_PULSE_SECRET: "whsec_test" };
for (const [k, v] of Object.entries(env)) Deno.env.set(k, v);

type Call = { url: string; body: any };
function mock(routes: Record<string, [number, unknown]>): Call[] {
  const calls: Call[] = [];
  globalThis.fetch = ((u: string, i: RequestInit = {}) => {
    calls.push({ url: u, body: i.body ? JSON.parse(String(i.body)) : null });
    const k = Object.keys(routes).find((r) => u.includes(r));
    if (!k) throw new Error("appel imprévu " + u);
    return Promise.resolve(new Response(JSON.stringify(routes[k][1]), { status: routes[k][0] }));
  }) as typeof fetch;
  return calls;
}
const sale = (value: number, currency = "XOF", step = "payment") => ({ data: { step, purchase: { id: "sal_1", amount: { value, currency } }, payment: { checkout_url: "https://pay.test/x" } } });
const base = {
  "/auth/v1/user": [200, { id: UID, email: "a@b.ml" }], "/profiles": [200, [{ full_name: "Awa Traoré Diallo" }]],
  "/suspensions": [200, []], "/passes": [200, []], "api.chariow.com": [200, sale(1000)],
} as Record<string, [number, unknown]>;
const buy = (phone = "+223 76 12 34 56", auth = "Bearer jeton") =>
  checkout(new Request("https://f.test", { method: "POST", headers: auth ? { Authorization: auth } : {}, body: JSON.stringify({ phone }) }));

Deno.test("numéros et noms", () => {
  eq(["76 12 34 56", "+22376123456", "0022376123456", "7612345", "+33612345678", ""].map(localPhone), ["76123456", "76123456", "76123456", null, null, null]);
  eq([splitName("Awa Traoré Diallo"), splitName("Awa"), splitName("")], [["Awa", "Traoré Diallo"], ["Awa", "MON BAC"], ["Candidat", "MON BAC"]]);
});
Deno.test("checkout : lien renvoyé, données envoyées à Chariow", async () => {
  const calls = mock(base);
  const r = await buy();
  eq([r.status, await r.json()], [200, { url: "https://pay.test/x" }]);
  const b = calls.find((c) => c.url.includes("chariow"))!.body;
  eq([b.phone, b.custom_metadata, b.email, b.product_id, b.first_name], [{ number: "76123456", country_code: "ML" }, { user_id: UID }, "a@b.ml", "prd_1", "Awa"]);
});
Deno.test("checkout : refus", async () => {
  const cases: [Record<string, [number, unknown]>, number, string][] = [
    [{ "/auth/v1/user": [401, {}] }, 401, "session"],
    [{ "/suspensions": [200, [{}]] }, 403, "compte"],
    [{ "/passes": [200, [{}]] }, 409, "deja_actif"],
    [{ "api.chariow.com": [200, sale(500)] }, 502, "prix"],
    [{ "api.chariow.com": [200, sale(1000, "USD")] }, 502, "prix"],
    [{ "api.chariow.com": [422, { message: "x", errors: {} }] }, 502, "chariow"],
    [{ "api.chariow.com": [200, { data: { step: "already_purchased", purchase: null } }] }, 409, "deja_achete"],
  ];
  for (const [over, status, code] of cases) {
    mock({ ...base, ...over });
    const r = await buy();
    eq([r.status, (await r.json()).code], [status, code]);
  }
  mock(base);
  eq((await buy("123")).status, 400);
  eq((await buy("76123456", "")).status, 401);
});

const event = (over = {}) => ({ event: "successful.sale", product: { id: "prd_1" }, customer: { email: "a@b.ml", phone: "+22376123456" },
  sale: { id: "sal_1", status: "completed", amount: { value: 1000, currency: "XOF" }, custom_metadata: { user_id: UID } }, ...over });
async function send(payload: unknown, secret = "whsec_test", tamper = "") {
  const raw = JSON.stringify(payload).replaceAll("/", "\\/");
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const s = new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(raw)));
  const sig = "sha256=" + [...s].map((b) => b.toString(16).padStart(2, "0")).join("");
  return pulse(new Request("https://f.test", { method: "POST", headers: { "x-chariow-signature": sig }, body: raw + tamper }));
}
Deno.test("pulse : vente enregistrée", async () => {
  const calls = mock({ chariow_record_sale: [200, "active"] });
  eq(await (await send(event())).json(), { ok: true, result: "active" });
  eq(calls[0].body, { p_sale: "sal_1", p_user: UID, p_email: "a@b.ml", p_amount: 1000, p_phone: "+22376123456" });
});
Deno.test("pulse : fausse signature refusée, rien n'est écrit", async () => {
  const calls = mock({});
  eq((await send(event(), "autre")).status, 401);
  eq((await send(event(), "whsec_test", " ")).status, 401);
  eq((await pulse(new Request("https://f.test", { method: "POST", body: "{}" }))).status, 401);
  eq(calls.length, 0);
});
Deno.test("pulse : autres événements ignorés, panne de base réessayée", async () => {
  const calls = mock({ chariow_record_sale: [500, {}] });
  for (const o of [{ event: "failed.sale" }, { product: { id: "test_prd" } }, { sale: { id: "s", status: "failed" } }, { sale: { id: "s", status: "completed", amount: { value: 2, currency: "USD" } } }]) eq((await send(event(o))).status, 200);
  eq(calls.length, 0);
  eq((await send(event())).status, 500);
});
