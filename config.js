// ==================== CONNEXION À SUPABASE ====================
// enabled: false  -> MON BAC fonctionne seul, sur l'appareil (mode hors ligne, comme avant).
// enabled: true   -> comptes, pass, sujets et corrigés viennent de Supabase (serveur).
// La clé « publishable » ci-dessous est faite pour être publique : elle ne donne accès qu'à ce que
// les règles de sécurité de la base autorisent. Ne jamais écrire ici la clé « secret » ni « service_role ».
const SUPABASE_CONFIG = {
  enabled: true,
  url: "https://fdnuxvtlixbmlxxsklgi.supabase.co",
  key: "sb_publishable_4cGKA-NCHDSLHeR-UoYQQw_G6nlamIZ",
  // Anti-robot (Cloudflare Turnstile) : la « Site key » est publique, faite pour être écrite ici.
  // Ne jamais écrire ici la clé secrète de Turnstile : elle se saisit seulement dans Supabase.
  // Vide = pas d'anti-robot (le réglage CAPTCHA de Supabase doit alors rester éteint).
  captchaSiteKey: "",
  // Connexion avec Google : mettre true SEULEMENT après avoir activé « Google » dans Supabase
  // (Authentication > Sign In / Providers > Google). Le secret client Google se saisit seulement dans Supabase, jamais ici.
  googleLogin: true,
  // Paiement en ligne du Pass par Chariow. true = bouton « Payer 1 000 FCFA » visible pour tous les élèves
  // (ouvert le 23 déc. 2026 ; remettre false pour le fermer : le paiement par numéro prend alors le relais).
  // Clé et secret Chariow : seulement dans Supabase > Edge Functions > Secrets, jamais ici.
  onlinePay: true
};
