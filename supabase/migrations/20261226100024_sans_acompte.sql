-- ============================================================================
-- 0024 — Plus de paiement par acompte : on paie toujours le tarif entier
--
-- Une réservation est « tarif entier » par défaut (bookings.pay_deposit = false,
-- migration 0017). Seule cette fonction permettait de choisir l'acompte.
--
-- Les réservations déjà faites avec un acompte ne changent pas : elles gardent le
-- montant annoncé et leur « reste à payer ». C'est pourquoi les colonnes
-- pay_deposit et deposit_amount restent.
-- ============================================================================

drop function public.passenger_choose_payment(text, uuid, boolean);
