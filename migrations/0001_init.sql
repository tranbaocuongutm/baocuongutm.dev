-- baocuongutm CMS — lược đồ ban đầu (D1 / SQLite)
PRAGMA foreign_keys = ON;

-- ───────── Người dùng & phân quyền ─────────
CREATE TABLE users (
  id            TEXT PRIMARY KEY,
  email         TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name          TEXT NOT NULL,
  role          TEXT NOT NULL DEFAULT 'author' CHECK (role IN ('owner','admin','editor','author','sales','viewer')),
  password_hash TEXT NOT NULL,          -- pbkdf2$sha256$iter$salt$hash
  status        TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','disabled')),
  locale        TEXT NOT NULL DEFAULT 'vi',
  last_login_at INTEGER,
  created_at    INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at    INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE TABLE sessions (
  id          TEXT PRIMARY KEY,           -- sha256 của token trong cookie
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at  INTEGER NOT NULL,
  ip          TEXT,
  user_agent  TEXT,
  created_at  INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX idx_sessions_user ON sessions(user_id);

-- Khoá API cho AI agent / tích hợp (chỉ lưu băm)
CREATE TABLE api_tokens (
  id           TEXT PRIMARY KEY,
  user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name         TEXT NOT NULL,
  token_hash   TEXT NOT NULL UNIQUE,
  prefix       TEXT NOT NULL,
  scopes       TEXT NOT NULL DEFAULT '["content:read"]',
  last_used_at INTEGER,
  expires_at   INTEGER,
  created_at   INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE TABLE login_attempts (
  key        TEXT NOT NULL,               -- ip hoặc email
  at         INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX idx_login_attempts ON login_attempts(key, at);

CREATE TABLE audit_log (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    TEXT,
  action     TEXT NOT NULL,
  entity     TEXT,
  entity_id  TEXT,
  meta       TEXT,
  ip         TEXT,
  at         INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX idx_audit_at ON audit_log(at DESC);

-- ───────── Cấu hình hệ thống ─────────
CREATE TABLE settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL                     -- JSON
);

CREATE TABLE modules (
  key        TEXT PRIMARY KEY,            -- blog, posters, crm, contact, ai, api
  enabled    INTEGER NOT NULL DEFAULT 1,
  settings   TEXT NOT NULL DEFAULT '{}',
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE TABLE themes (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  tokens     TEXT NOT NULL,               -- JSON: màu, font, bo góc, thông số rough
  is_active  INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);

-- ───────── Media (R2) ─────────
CREATE TABLE media (
  id          TEXT PRIMARY KEY,
  key         TEXT NOT NULL UNIQUE,       -- khoá trong R2
  filename    TEXT NOT NULL,
  mime        TEXT NOT NULL,
  size        INTEGER NOT NULL,
  width       INTEGER,
  height      INTEGER,
  alt         TEXT,
  uploaded_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at  INTEGER NOT NULL DEFAULT (unixepoch())
);

-- ───────── Bài viết (đa ngôn ngữ) ─────────
CREATE TABLE posts (
  id           TEXT PRIMARY KEY,
  type         TEXT NOT NULL DEFAULT 'post' CHECK (type IN ('post','page')),
  status       TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','review','scheduled','published','archived')),
  author_id    TEXT REFERENCES users(id) ON DELETE SET NULL,
  cover_media  TEXT REFERENCES media(id) ON DELETE SET NULL,
  category_id  TEXT,
  published_at INTEGER,
  created_at   INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at   INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX idx_posts_status ON posts(status, published_at DESC);

CREATE TABLE post_translations (
  post_id     TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  lang        TEXT NOT NULL,
  slug        TEXT NOT NULL,
  title       TEXT NOT NULL,
  excerpt     TEXT,
  body        TEXT NOT NULL DEFAULT '',   -- Markdown
  seo_title   TEXT,
  seo_desc    TEXT,
  updated_at  INTEGER NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY (post_id, lang),
  UNIQUE (lang, slug)
);

CREATE TABLE post_revisions (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  post_id    TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  lang       TEXT NOT NULL,
  title      TEXT NOT NULL,
  body       TEXT NOT NULL,
  user_id    TEXT,
  at         INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE TABLE categories (
  id    TEXT PRIMARY KEY,
  slug  TEXT NOT NULL UNIQUE,
  name  TEXT NOT NULL                     -- JSON {vi,en}
);

CREATE TABLE tags (
  id    TEXT PRIMARY KEY,
  slug  TEXT NOT NULL UNIQUE,
  name  TEXT NOT NULL
);
CREATE TABLE post_tags (
  post_id TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  tag_id  TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
  PRIMARY KEY (post_id, tag_id)
);

-- ───────── Poster (bộ sưu tập dạng bảng truyện) ─────────
CREATE TABLE poster_collections (
  id         TEXT PRIMARY KEY,
  slug       TEXT NOT NULL UNIQUE,
  title      TEXT NOT NULL,               -- JSON {vi,en}
  link_url   TEXT,
  link_label TEXT,                        -- JSON {vi,en}
  is_featured INTEGER NOT NULL DEFAULT 0,
  status     TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('draft','published')),
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE TABLE posters (
  id            TEXT PRIMARY KEY,
  collection_id TEXT NOT NULL REFERENCES poster_collections(id) ON DELETE CASCADE,
  sort          INTEGER NOT NULL DEFAULT 0,
  bg_color      TEXT,
  bg_media      TEXT,                     -- khoá R2
  href          TEXT,
  layers        TEXT NOT NULL DEFAULT '[]', -- JSON: bong bóng thoại, ảnh, sticker... chữ đa ngôn ngữ
  status        TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('draft','published')),
  updated_at    INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX idx_posters_coll ON posters(collection_id, sort);

-- ───────── CRM ─────────
CREATE TABLE crm_contacts (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  email       TEXT COLLATE NOCASE,
  phone       TEXT,
  company     TEXT,
  source      TEXT NOT NULL DEFAULT 'manual',  -- manual, website, zalo, facebook, referral...
  stage       TEXT NOT NULL DEFAULT 'lead' CHECK (stage IN ('lead','contacted','qualified','customer','churned')),
  tags        TEXT NOT NULL DEFAULT '[]',
  owner_id    TEXT REFERENCES users(id) ON DELETE SET NULL,
  notes       TEXT,
  ai_summary  TEXT,
  created_at  INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at  INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX idx_contacts_stage ON crm_contacts(stage, updated_at DESC);
CREATE INDEX idx_contacts_email ON crm_contacts(email);

CREATE TABLE crm_deals (
  id          TEXT PRIMARY KEY,
  contact_id  TEXT NOT NULL REFERENCES crm_contacts(id) ON DELETE CASCADE,
  title       TEXT NOT NULL,
  value       INTEGER NOT NULL DEFAULT 0,      -- VND
  stage       TEXT NOT NULL DEFAULT 'new' CHECK (stage IN ('new','proposal','negotiation','won','lost')),
  expected_close INTEGER,
  owner_id    TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at  INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at  INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX idx_deals_stage ON crm_deals(stage);

CREATE TABLE crm_activities (
  id          TEXT PRIMARY KEY,
  contact_id  TEXT NOT NULL REFERENCES crm_contacts(id) ON DELETE CASCADE,
  deal_id     TEXT REFERENCES crm_deals(id) ON DELETE SET NULL,
  kind        TEXT NOT NULL CHECK (kind IN ('note','call','email','meeting','task','form')),
  content     TEXT NOT NULL,
  due_at      INTEGER,
  done        INTEGER NOT NULL DEFAULT 0,
  user_id     TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at  INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX idx_activities_contact ON crm_activities(contact_id, created_at DESC);

-- ───────── Dữ liệu mặc định ─────────
INSERT INTO modules (key, enabled, settings) VALUES
 ('blog',    1, '{"perPage":10}'),
 ('posters', 1, '{}'),
 ('crm',     1, '{}'),
 ('contact', 1, '{"notifyEmail":""}'),
 ('ai',      1, '{"model":"@cf/google/gemma-4-26b-a4b-it","maxTokens":1800}'),
 ('api',     1, '{}');

INSERT INTO settings (key, value) VALUES
 ('site', '{"name":"Trần Bảo Cường","handle":"baocuongutm","languages":["vi","en"],"defaultLang":"vi","bio":{"vi":"Mình phát triển **ứng dụng web**, **phần mềm đa nền tảng** và **game**. Mình cũng vận hành **True Cafe**, nơi mình ứng dụng phần mềm vào công việc tại quán.","en":"I build **web apps**, **cross-platform software** and **games**. I also run **True Cafe**, where I put software to work behind the counter."},"chips":{"vi":["Web","Đa nền tảng","Game","True Cafe"],"en":["Web","Cross-platform","Games","True Cafe"]},"socials":[{"kind":"github","url":"https://github.com/tranbaocuongutm"},{"kind":"facebook","url":"https://www.facebook.com/share/1DbDBTYWmv/?mibextid=wwXIfr"},{"kind":"zalo","url":"https://zalo.me/0333605955"}]}');

INSERT INTO themes (id, name, is_active, tokens) VALUES
 ('paper', 'Giấy kraft (mặc định)', 1, '{"light":{"bg":"#f4ead7","ink":"#2b2118","muted":"#7a6a58","paper":"#fffaf0","accent":"#d2462b","accent2":"#18c3a4"},"dark":{"bg":"#1c1712","ink":"#f4ead7","muted":"#a8977f","paper":"#2a221a","accent":"#ff6a3d","accent2":"#18c3a4"},"font":"Baloo 2","radius":18,"rough":{"roughness":1.6,"bowing":1.2,"strokeWidth":2,"fillStyle":"hachure"}}'),
 ('ink',   'Mực xanh bản vẽ', 0, '{"light":{"bg":"#eef3fb","ink":"#1d2b53","muted":"#5d6b8a","paper":"#ffffff","accent":"#2f5bea","accent2":"#f2a900"},"dark":{"bg":"#0f1629","ink":"#dfe7ff","muted":"#8b97b8","paper":"#17213b","accent":"#7aa2ff","accent2":"#f2c14e"},"font":"Baloo 2","radius":12,"rough":{"roughness":1.1,"bowing":0.8,"strokeWidth":1.6,"fillStyle":"cross-hatch"}}'),
 ('mono',  'Phác thảo đen trắng', 0, '{"light":{"bg":"#fafafa","ink":"#111111","muted":"#666666","paper":"#ffffff","accent":"#111111","accent2":"#e11d48"},"dark":{"bg":"#0b0b0b","ink":"#f2f2f2","muted":"#9a9a9a","paper":"#161616","accent":"#f2f2f2","accent2":"#fb7185"},"font":"Baloo 2","radius":6,"rough":{"roughness":2.4,"bowing":2,"strokeWidth":1.4,"fillStyle":"zigzag"}}');

INSERT INTO categories (id, slug, name) VALUES
 ('cat-dev',  'lap-trinh', '{"vi":"Lập trình","en":"Development"}'),
 ('cat-game', 'game',      '{"vi":"Game","en":"Games"}'),
 ('cat-cafe', 'true-cafe', '{"vi":"True Cafe","en":"True Cafe"}');
