-- À passer APRÈS la mise en ligne du paiement Chariow : le message d'accueil n'explique plus le paiement par numéro.
create or replace function public.msg_welcome()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  insert into public.messages(user_id, kind, title, body)
  values (new.id, 'bienvenue', 'Bienvenue sur MON BAC',
    'Ton compte est prêt. Les sujets du Bac et tous les corrigés sont gratuits. La rubrique « Objectif BAC 2027 » (les chapitres qui reviennent le plus dans les sujets du Bac, série par série) s''ouvre avec le Pass Annuel : 1 000 FCFA pour 12 mois.');
  insert into public.messages(user_id, kind, title, body, created_at)
  values (new.id, 'paiement', 'Objectif BAC 2027 : comment payer',
    'Pour ouvrir « Objectif BAC 2027 », touche « Pass Annuel », entre ton numéro et paie 1 000 FCFA en ligne. Ton Pass s''ouvre tout seul dès que le paiement est confirmé, et tu es prévenu ici.',
    clock_timestamp());
  return new;
end $$;
