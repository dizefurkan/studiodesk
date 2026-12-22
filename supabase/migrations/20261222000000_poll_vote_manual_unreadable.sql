-- WhatsApp poll votes the reader can miss or the studio corrects by hand:
--   manual         - set from StudioDesk (poll page), not read from WhatsApp. A newer WhatsApp vote
--                    from the same person replaces it as usual.
--   unreadable_at  - the reader got a newer vote from this person but could not decrypt it, so the
--                    stored answer may be out of date. Cleared when a readable vote arrives.
-- Idempotent.

ALTER TABLE public.whatsapp_poll_votes ADD COLUMN IF NOT EXISTS manual BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE public.whatsapp_poll_votes ADD COLUMN IF NOT EXISTS unreadable_at TIMESTAMPTZ;
