-- 0011: Khoa học & Công nghệ Ứng dụng — đặc san (cụm đề tài) và thông tin công bố của bài khoa học
CREATE TABLE IF NOT EXISTS series (
  id          TEXT PRIMARY KEY,
  slug        TEXT NOT NULL UNIQUE,
  issue       INTEGER NOT NULL DEFAULT 1,          -- số đặc san
  title       TEXT NOT NULL,                       -- JSON {vi,en}
  summary     TEXT NOT NULL DEFAULT '{}',          -- JSON {vi,en}
  questions   TEXT NOT NULL DEFAULT '{}',          -- JSON {vi,en}: câu hỏi nghiên cứu, mỗi dòng một câu
  discipline  TEXT NOT NULL,                       -- slug trong app/lib/fields.ts (lĩnh vực science)
  cover_media TEXT REFERENCES media(id) ON DELETE SET NULL,
  status      TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published')),
  created_at  INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at  INTEGER NOT NULL DEFAULT (unixepoch())
);
ALTER TABLE posts ADD COLUMN series_id TEXT REFERENCES series(id) ON DELETE SET NULL;
ALTER TABLE posts ADD COLUMN series_no INTEGER;    -- thứ tự bài trong đặc san
ALTER TABLE posts ADD COLUMN paper TEXT;           -- JSON: kind, ai, data_url, code_url, funding, conflicts
CREATE INDEX IF NOT EXISTS idx_posts_series ON posts(series_id, series_no);
CREATE INDEX IF NOT EXISTS idx_series_cover ON series(cover_media);

CREATE TRIGGER IF NOT EXISTS chk_series_ins BEFORE INSERT ON series
WHEN NEW.slug = '' OR NEW.slug GLOB '*[^a-z0-9-]*' OR NEW.slug LIKE '-%' OR NEW.slug LIKE '%-' OR NEW.slug LIKE '%--%' OR length(NEW.slug) > 100
BEGIN SELECT RAISE(ABORT, 'series: slug không hợp lệ'); END;
CREATE TRIGGER IF NOT EXISTS chk_series_upd BEFORE UPDATE OF slug ON series
WHEN NEW.slug = '' OR NEW.slug GLOB '*[^a-z0-9-]*' OR NEW.slug LIKE '-%' OR NEW.slug LIKE '%-' OR NEW.slug LIKE '%--%' OR length(NEW.slug) > 100
BEGIN SELECT RAISE(ABORT, 'series: slug không hợp lệ'); END;
CREATE TRIGGER IF NOT EXISTS cv_series_i AFTER INSERT ON series BEGIN UPDATE cache_state SET v = v + 1, at = unixepoch() WHERE scope = 'site'; END;
CREATE TRIGGER IF NOT EXISTS cv_series_u AFTER UPDATE ON series BEGIN UPDATE cache_state SET v = v + 1, at = unixepoch() WHERE scope = 'site'; END;
CREATE TRIGGER IF NOT EXISTS cv_series_d AFTER DELETE ON series BEGIN UPDATE cache_state SET v = v + 1, at = unixepoch() WHERE scope = 'site'; END;
