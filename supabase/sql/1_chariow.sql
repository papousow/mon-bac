-- Paiement Chariow confirmé : enregistre la vente et ouvre 12 mois de Pass, en une seule transaction.
-- Rejouable sans risque : une même vente (payments.provider_ref unique) ne donne qu'un seul Pass.
-- Le paiement entre directement « paid » : ni message « demande reçue », ni alerte « à valider » pour l'administration.
create or replace function public.chariow_record_sale(p_sale text, p_user uuid, p_email text, p_amount integer, p_phone text)
returns text
language plpgsql
security definer
set search_path to ''
as $$
declare
  uid  uuid;
  pay  uuid;
  base timestamptz;
begin
  if coalesce(p_sale, '') = '' then raise exception 'vente sans identifiant'; end if;
  -- L'identifiant envoyé par notre site d'abord ; sinon l'e-mail (achat fait directement dans la boutique Chariow).
  -- « for update » : deux ventes du même élève passent l'une après l'autre, leurs 12 mois s'ajoutent.
  select id into uid from public.profiles where id = p_user for update;
  if uid is null and coalesce(p_email, '') <> '' then
    select id into uid from public.profiles where lower(email) = lower(p_email) order by created_at limit 1 for update;
  end if;
  if uid is null then return 'compte_introuvable'; end if;

  insert into public.payments (user_id, provider, provider_ref, amount_cfa, status, paid_at, operator, payer_phone)
  values (uid, 'chariow', p_sale, p_amount, 'paid', now(), 'Chariow', left(p_phone, 40))
  on conflict (provider_ref) do nothing
  returning id into pay;
  if pay is null then return 'deja_enregistre'; end if;

  select greatest(now(), coalesce(max(ends_at), now())) into base
    from public.passes where user_id = uid and source <> 'essai';
  insert into public.passes (user_id, source, payment_id, amount_cfa, ends_at)
  values (uid, 'payment', pay, p_amount, base + interval '365 days');
  return 'active';
end $$;

revoke all on function public.chariow_record_sale(text, uuid, text, integer, text) from public, anon, authenticated;
grant execute on function public.chariow_record_sale(text, uuid, text, integer, text) to service_role;
