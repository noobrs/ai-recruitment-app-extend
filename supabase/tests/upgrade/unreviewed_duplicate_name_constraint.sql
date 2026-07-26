-- Reuse a reviewed name on the wrong relation. Constraint names are scoped to
-- a relation, so a name-only inventory would incorrectly accept this drift.
ALTER TABLE public.company
  ADD CONSTRAINT users_pkey CHECK (true);
