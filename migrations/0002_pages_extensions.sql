-- Trang (trang chủ + trang con) dựng bằng khối, phiên bản trang, thư viện khối, extension có phiên bản.

-- ───────── Extension (thay bảng modules) ─────────
CREATE TABLE extensions (
  key               TEXT PRIMARY KEY,
  enabled           INTEGER NOT NULL DEFAULT 1,
  installed_version TEXT NOT NULL,
  settings          TEXT NOT NULL DEFAULT '{}',
  installed_at      INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at        INTEGER NOT NULL DEFAULT (unixepoch())
);
INSERT INTO extensions (key, enabled, installed_version, settings)
  SELECT key, enabled, '1.0.0', settings FROM modules;
DROP TABLE modules;

CREATE TABLE extension_log (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  key         TEXT NOT NULL,
  action      TEXT NOT NULL,              -- install, update, enable, disable, uninstall, settings
  from_version TEXT,
  to_version  TEXT,
  user_id     TEXT,
  at          INTEGER NOT NULL DEFAULT (unixepoch())
);

-- ───────── Trang ─────────
CREATE TABLE pages (
  id            TEXT PRIMARY KEY,
  parent_id     TEXT REFERENCES pages(id) ON DELETE SET NULL,
  slug          TEXT NOT NULL,
  sort          INTEGER NOT NULL DEFAULT 0,
  status        TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','archived')),
  show_in_nav   INTEGER NOT NULL DEFAULT 0,
  rev           INTEGER NOT NULL DEFAULT 1,     -- khoá lạc quan: tăng mỗi lần lưu nháp
  draft         TEXT NOT NULL,                  -- JSON {title:{vi,en}, seo:{...}, blocks:[...]}
  published_version INTEGER,                    -- số phiên bản đang hiển thị công khai
  published_at  INTEGER,
  updated_by    TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at    INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at    INTEGER NOT NULL DEFAULT (unixepoch()),
  UNIQUE (parent_id, slug)
);
CREATE INDEX idx_pages_parent ON pages(parent_id, sort);

CREATE TABLE page_versions (
  page_id    TEXT NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
  version    INTEGER NOT NULL,
  content    TEXT NOT NULL,                     -- JSON như draft
  note       TEXT,
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY (page_id, version)
);

-- ───────── Thư viện khối dùng lại ─────────
CREATE TABLE library_blocks (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  type       TEXT NOT NULL,
  data       TEXT NOT NULL,
  version    INTEGER NOT NULL DEFAULT 1,
  updated_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE TABLE library_block_versions (
  block_id   TEXT NOT NULL REFERENCES library_blocks(id) ON DELETE CASCADE,
  version    INTEGER NOT NULL,
  data       TEXT NOT NULL,
  created_by TEXT,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY (block_id, version)
);

-- ───────── Trang chủ mặc định: dựng lại đúng trang hiện tại bằng khối ─────────
INSERT INTO pages (id, slug, status, show_in_nav, draft, published_version, published_at) VALUES ('pg_home', 'trang-chu', 'published', 0,
 '{"title":{"vi":"Trang chủ","en":"Home"},"seo":{"title":{"vi":"","en":""},"description":{"vi":"","en":""}},"blocks":[{"id":"home-profile","type":"profile","data":{"bio":{"vi":"","en":""},"showChips":true,"showSocials":true,"_width":"normal","_bg":"none","_space":"sm","_sketch":false}},{"id":"home-posters","type":"poster_rail","data":{"collection":"ma-soi","showTitle":true,"_width":"normal","_bg":"none","_space":"lg","_sketch":false}},{"id":"home-posts","type":"latest_posts","data":{"title":{"vi":"Bài viết mới","en":"Latest posts"},"count":4,"layout":"grid","_width":"normal","_bg":"none","_space":"lg","_sketch":false}},{"id":"home-contact","type":"contact_form","data":{"title":{"vi":"","en":""},"_width":"narrow","_bg":"none","_space":"lg","_anchor":"contact","_sketch":true}}]}',
 1, unixepoch());
INSERT INTO page_versions (page_id, version, content, note)
  SELECT id, 1, draft, 'Chuyển từ trang chủ cũ' FROM pages WHERE id = 'pg_home';
INSERT INTO settings (key, value) VALUES ('home_page_id', '"pg_home"');
