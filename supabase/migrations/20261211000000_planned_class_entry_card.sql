-- Planned class list: people who will attend with a payment card (Multisport, Benefit, …).
-- Kept on the list entry because a lead has no student record yet. For a student their own
-- card (students.payment_card_id) wins. Idempotent.

ALTER TABLE public.planned_class_entries
  ADD COLUMN IF NOT EXISTS payment_card_id UUID REFERENCES public.payment_cards(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_planned_class_entries_card_id ON public.planned_class_entries(payment_card_id);
