CREATE TABLE IF NOT EXISTS review_reactions (film INTEGER NOT NULL,author INTEGER NOT NULL,member INTEGER NOT NULL,emoji TEXT NOT NULL,PRIMARY KEY(film,author,member,emoji));
CREATE TABLE IF NOT EXISTS review_replies (id INTEGER PRIMARY KEY AUTOINCREMENT,film INTEGER NOT NULL,author INTEGER NOT NULL,member INTEGER NOT NULL,body TEXT NOT NULL,created TEXT NOT NULL);
CREATE TRIGGER IF NOT EXISTS cache_review_reactions_insert AFTER INSERT ON review_reactions BEGIN UPDATE cache_versions SET version=version+1 WHERE kind='meta'; END;
CREATE TRIGGER IF NOT EXISTS cache_review_reactions_delete AFTER DELETE ON review_reactions BEGIN UPDATE cache_versions SET version=version+1 WHERE kind='meta'; END;
CREATE TRIGGER IF NOT EXISTS cache_review_replies_insert AFTER INSERT ON review_replies BEGIN UPDATE cache_versions SET version=version+1 WHERE kind='meta'; END;
CREATE TRIGGER IF NOT EXISTS cache_review_replies_delete AFTER DELETE ON review_replies BEGIN UPDATE cache_versions SET version=version+1 WHERE kind='meta'; END;
