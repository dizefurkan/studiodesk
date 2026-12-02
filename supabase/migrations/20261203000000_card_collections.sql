-- Periodic card settlement: visits of a "periodic" card build up as a receivable until the
-- card company pays. A collection groups the visits of a period that were paid together and
-- carries the amount actually received (it may differ from the sum of the fees).
-- Idempotent.

CREATE TABLE IF NOT EXISTS public.card_collections (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id  UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  payment_card_id  UUID NOT NULL REFERENCES public.payment_cards(id) ON DELETE CASCADE,
  period_from      DATE NOT NULL,
  period_to        DATE NOT NULL,
  visit_count      INTEGER NOT NULL CHECK (visit_count > 0),
  expected_amount  NUMERIC(10, 2) NOT NULL CHECK (expected_amount >= 0),
  received_amount  NUMERIC(10, 2) NOT NULL CHECK (received_amount >= 0),
  note             TEXT,
  created_by       UUID REFERENCES public.profiles(id),
  created_at       TIMESTAMPTZ DEFAULT now(),
  CHECK (period_from <= period_to)
);
CREATE INDEX IF NOT EXISTS idx_card_collections_org_id      ON public.card_collections(organization_id);
CREATE INDEX IF NOT EXISTS idx_card_collections_card_id     ON public.card_collections(payment_card_id);
CREATE INDEX IF NOT EXISTS idx_card_collections_created_by  ON public.card_collections(created_by);

ALTER TABLE public.card_collections ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "card_collections: managers read" ON public.card_collections;
CREATE POLICY "card_collections: managers read" ON public.card_collections FOR SELECT TO authenticated
  USING (organization_id IN (SELECT public.user_org_ids_with_role(ARRAY['owner','manager'])));
-- Writes go through server actions (service role)

-- Visits: a periodic card visit is a receivable until it belongs to a collection
ALTER TABLE public.attendances
  ADD COLUMN IF NOT EXISTS card_receivable     BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS card_collection_id  UUID REFERENCES public.card_collections(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_attendances_card_collection_id ON public.attendances(card_collection_id);
COMMENT ON COLUMN public.attendances.card_receivable IS 'Card visit settled periodically: owed by the card company until collected';

-- Cash register: the income of a collection (removed when the collection is undone)
ALTER TABLE public.cash_transactions
  ADD COLUMN IF NOT EXISTS card_collection_id UUID REFERENCES public.card_collections(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS idx_cash_transactions_card_collection_id ON public.cash_transactions(card_collection_id);
