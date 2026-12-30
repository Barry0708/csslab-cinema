DROP TRIGGER IF EXISTS cache_review_reactions_insert;
DROP TRIGGER IF EXISTS cache_review_reactions_delete;
DROP TRIGGER IF EXISTS cache_review_replies_insert;
DROP TRIGGER IF EXISTS cache_review_replies_delete;
CREATE INDEX IF NOT EXISTS idx_review_reactions_film ON review_reactions(film);
CREATE INDEX IF NOT EXISTS idx_review_replies_film ON review_replies(film);
