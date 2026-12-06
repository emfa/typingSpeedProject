-- Which invite a guest gets: 'work' (the original, with the terminal and office jokes) or 'friends' (plain).
-- Every guest added before this migration keeps the Work invite. Fixed when the guest is added; never updated.
ALTER TABLE guests ADD COLUMN profile TEXT NOT NULL DEFAULT 'work' CHECK (profile IN ('work', 'friends'));
