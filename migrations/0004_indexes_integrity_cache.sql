-- 0004: chỉ mục cho các truy vấn hay dùng, ràng buộc dữ liệu chặt ở tầng CSDL, phiên bản cache tự tăng.
-- Mọi luật ở đây chạy bên trong D1: dù ghi từ trang quản trị, API, script hay lệnh tay đều bị kiểm tra như nhau.

-- ───────── 1. Chỉ mục ─────────
-- Blog / trang chủ / sitemap: lọc theo loại + trạng thái, sắp theo ngày đăng
CREATE INDEX IF NOT EXISTS idx_posts_type_status_pub ON posts(type, status, published_at DESC);
CREATE INDEX IF NOT EXISTS idx_posts_category ON posts(category_id, status, published_at DESC);
CREATE INDEX IF NOT EXISTS idx_posts_author ON posts(author_id);
CREATE INDEX IF NOT EXISTS idx_posts_cover ON posts(cover_media);          -- xoá media → SET NULL không quét cả bảng
CREATE INDEX IF NOT EXISTS idx_posts_updated ON posts(updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_post_rev_post ON post_revisions(post_id, at DESC);
CREATE INDEX IF NOT EXISTS idx_post_tags_tag ON post_tags(tag_id);          -- trang theo tag, đếm bài theo tag
CREATE INDEX IF NOT EXISTS idx_media_created ON media(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_media_uploader ON media(uploaded_by);
CREATE INDEX IF NOT EXISTS idx_pages_status ON pages(status, sort);
-- SQLite coi NULL ≠ NULL nên UNIQUE(parent_id, slug) không chặn trùng slug ở trang cấp 1 → chỉ mục biểu thức
CREATE UNIQUE INDEX IF NOT EXISTS uq_pages_path ON pages(COALESCE(parent_id, ''), slug);
CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);    -- dọn phiên hết hạn
CREATE INDEX IF NOT EXISTS idx_api_tokens_user ON api_tokens(user_id);
CREATE INDEX IF NOT EXISTS idx_login_attempts_at ON login_attempts(at);     -- dọn log cũ
CREATE INDEX IF NOT EXISTS idx_audit_user ON audit_log(user_id, at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_entity ON audit_log(entity, entity_id);
CREATE INDEX IF NOT EXISTS idx_deals_contact ON crm_deals(contact_id);
CREATE INDEX IF NOT EXISTS idx_activities_due ON crm_activities(due_at) WHERE due_at IS NOT NULL AND done = 0;
CREATE INDEX IF NOT EXISTS idx_ext_log_at ON extension_log(at DESC);

-- ───────── 2. Ràng buộc: slug chuẩn (a-z, 0-9, một dấu "-" giữa các từ, ≤ 100 ký tự) ─────────
-- Giống hệt luật trong app/lib/slug.ts (SLUG_RE).
CREATE TRIGGER IF NOT EXISTS chk_post_tr_ins BEFORE INSERT ON post_translations
WHEN NEW.slug = '' OR NEW.slug GLOB '*[^a-z0-9-]*' OR NEW.slug LIKE '-%' OR NEW.slug LIKE '%-' OR NEW.slug LIKE '%--%' OR length(NEW.slug) > 100
  OR NEW.lang NOT IN ('vi', 'en') OR trim(NEW.title) = ''
BEGIN SELECT RAISE(ABORT, 'post_translations: slug/ngôn ngữ/tiêu đề không hợp lệ'); END;
CREATE TRIGGER IF NOT EXISTS chk_post_tr_upd BEFORE UPDATE ON post_translations
WHEN NEW.slug = '' OR NEW.slug GLOB '*[^a-z0-9-]*' OR NEW.slug LIKE '-%' OR NEW.slug LIKE '%-' OR NEW.slug LIKE '%--%' OR length(NEW.slug) > 100
  OR NEW.lang NOT IN ('vi', 'en') OR trim(NEW.title) = ''
BEGIN SELECT RAISE(ABORT, 'post_translations: slug/ngôn ngữ/tiêu đề không hợp lệ'); END;

CREATE TRIGGER IF NOT EXISTS chk_cat_ins BEFORE INSERT ON categories
WHEN NEW.slug = '' OR NEW.slug GLOB '*[^a-z0-9-]*' OR NEW.slug LIKE '-%' OR NEW.slug LIKE '%-' OR NEW.slug LIKE '%--%' OR length(NEW.slug) > 100
BEGIN SELECT RAISE(ABORT, 'categories: slug không hợp lệ'); END;
CREATE TRIGGER IF NOT EXISTS chk_cat_upd BEFORE UPDATE OF slug ON categories
WHEN NEW.slug = '' OR NEW.slug GLOB '*[^a-z0-9-]*' OR NEW.slug LIKE '-%' OR NEW.slug LIKE '%-' OR NEW.slug LIKE '%--%' OR length(NEW.slug) > 100
BEGIN SELECT RAISE(ABORT, 'categories: slug không hợp lệ'); END;

CREATE TRIGGER IF NOT EXISTS chk_tag_ins BEFORE INSERT ON tags
WHEN NEW.slug = '' OR NEW.slug GLOB '*[^a-z0-9-]*' OR NEW.slug LIKE '-%' OR NEW.slug LIKE '%-' OR NEW.slug LIKE '%--%' OR length(NEW.slug) > 100 OR trim(NEW.name) = ''
BEGIN SELECT RAISE(ABORT, 'tags: slug/tên không hợp lệ'); END;
CREATE TRIGGER IF NOT EXISTS chk_tag_upd BEFORE UPDATE ON tags
WHEN NEW.slug = '' OR NEW.slug GLOB '*[^a-z0-9-]*' OR NEW.slug LIKE '-%' OR NEW.slug LIKE '%-' OR NEW.slug LIKE '%--%' OR length(NEW.slug) > 100 OR trim(NEW.name) = ''
BEGIN SELECT RAISE(ABORT, 'tags: slug/tên không hợp lệ'); END;

CREATE TRIGGER IF NOT EXISTS chk_pages_ins BEFORE INSERT ON pages
WHEN NEW.slug = '' OR NEW.slug GLOB '*[^a-z0-9-]*' OR NEW.slug LIKE '-%' OR NEW.slug LIKE '%-' OR NEW.slug LIKE '%--%' OR length(NEW.slug) > 100
  OR NEW.parent_id = NEW.id
BEGIN SELECT RAISE(ABORT, 'pages: slug không hợp lệ hoặc trang tự làm cha của chính nó'); END;
CREATE TRIGGER IF NOT EXISTS chk_pages_upd BEFORE UPDATE OF slug, parent_id ON pages
WHEN NEW.slug = '' OR NEW.slug GLOB '*[^a-z0-9-]*' OR NEW.slug LIKE '-%' OR NEW.slug LIKE '%-' OR NEW.slug LIKE '%--%' OR length(NEW.slug) > 100
  OR NEW.parent_id = NEW.id
BEGIN SELECT RAISE(ABORT, 'pages: slug không hợp lệ hoặc trang tự làm cha của chính nó'); END;

CREATE TRIGGER IF NOT EXISTS chk_postercoll_ins BEFORE INSERT ON poster_collections
WHEN NEW.slug = '' OR NEW.slug GLOB '*[^a-z0-9-]*' OR NEW.slug LIKE '-%' OR NEW.slug LIKE '%-' OR NEW.slug LIKE '%--%' OR length(NEW.slug) > 100
BEGIN SELECT RAISE(ABORT, 'poster_collections: slug không hợp lệ'); END;
CREATE TRIGGER IF NOT EXISTS chk_postercoll_upd BEFORE UPDATE OF slug ON poster_collections
WHEN NEW.slug = '' OR NEW.slug GLOB '*[^a-z0-9-]*' OR NEW.slug LIKE '-%' OR NEW.slug LIKE '%-' OR NEW.slug LIKE '%--%' OR length(NEW.slug) > 100
BEGIN SELECT RAISE(ABORT, 'poster_collections: slug không hợp lệ'); END;

-- Media: khoá R2 chỉ gồm a-z 0-9 / . _ - (an toàn URL, không cần mã hoá), không "..", đúng loại tệp cho phép
CREATE TRIGGER IF NOT EXISTS chk_media_ins BEFORE INSERT ON media
WHEN NEW.key = '' OR NEW.key GLOB '*[^a-z0-9/._-]*' OR NEW.key LIKE '%..%' OR NEW.key LIKE '/%' OR length(NEW.key) > 200
  OR NEW.mime NOT IN ('image/webp','image/png','image/jpeg','image/gif','image/svg+xml','image/avif','video/mp4','application/pdf')
  OR NEW.size < 0
BEGIN SELECT RAISE(ABORT, 'media: khoá/loại tệp không hợp lệ'); END;
CREATE TRIGGER IF NOT EXISTS chk_media_upd BEFORE UPDATE OF key, mime, size ON media
WHEN NEW.key = '' OR NEW.key GLOB '*[^a-z0-9/._-]*' OR NEW.key LIKE '%..%' OR NEW.key LIKE '/%' OR length(NEW.key) > 200
  OR NEW.mime NOT IN ('image/webp','image/png','image/jpeg','image/gif','image/svg+xml','image/avif','video/mp4','application/pdf')
  OR NEW.size < 0
BEGIN SELECT RAISE(ABORT, 'media: khoá/loại tệp không hợp lệ'); END;

-- Bài đã đăng / hẹn giờ phải có thời điểm đăng
CREATE TRIGGER IF NOT EXISTS chk_posts_pub_ins BEFORE INSERT ON posts
WHEN NEW.status IN ('published', 'scheduled') AND NEW.published_at IS NULL
BEGIN SELECT RAISE(ABORT, 'posts: bài đăng/hẹn giờ cần published_at'); END;
CREATE TRIGGER IF NOT EXISTS chk_posts_pub_upd BEFORE UPDATE OF status, published_at ON posts
WHEN NEW.status IN ('published', 'scheduled') AND NEW.published_at IS NULL
BEGIN SELECT RAISE(ABORT, 'posts: bài đăng/hẹn giờ cần published_at'); END;

-- ───────── 3. Phiên bản cache: tự tăng khi nội dung công khai đổi ─────────
-- Worker gắn số này vào khoá cache trang → sửa bài/trang/cài đặt là cache cũ tự hết hiệu lực, không cần xoá tay.
CREATE TABLE IF NOT EXISTS cache_state (
  scope TEXT PRIMARY KEY,
  v     INTEGER NOT NULL DEFAULT 1,
  at    INTEGER NOT NULL DEFAULT (unixepoch())
);
INSERT OR IGNORE INTO cache_state (scope, v) VALUES ('site', 1);

CREATE TRIGGER IF NOT EXISTS cv_posts_i AFTER INSERT ON posts BEGIN UPDATE cache_state SET v = v + 1, at = unixepoch() WHERE scope = 'site'; END;
CREATE TRIGGER IF NOT EXISTS cv_posts_u AFTER UPDATE ON posts BEGIN UPDATE cache_state SET v = v + 1, at = unixepoch() WHERE scope = 'site'; END;
CREATE TRIGGER IF NOT EXISTS cv_posts_d AFTER DELETE ON posts BEGIN UPDATE cache_state SET v = v + 1, at = unixepoch() WHERE scope = 'site'; END;
CREATE TRIGGER IF NOT EXISTS cv_ptr_i AFTER INSERT ON post_translations BEGIN UPDATE cache_state SET v = v + 1, at = unixepoch() WHERE scope = 'site'; END;
CREATE TRIGGER IF NOT EXISTS cv_ptr_u AFTER UPDATE ON post_translations BEGIN UPDATE cache_state SET v = v + 1, at = unixepoch() WHERE scope = 'site'; END;
CREATE TRIGGER IF NOT EXISTS cv_ptr_d AFTER DELETE ON post_translations BEGIN UPDATE cache_state SET v = v + 1, at = unixepoch() WHERE scope = 'site'; END;
CREATE TRIGGER IF NOT EXISTS cv_ptags_i AFTER INSERT ON post_tags BEGIN UPDATE cache_state SET v = v + 1, at = unixepoch() WHERE scope = 'site'; END;
CREATE TRIGGER IF NOT EXISTS cv_ptags_d AFTER DELETE ON post_tags BEGIN UPDATE cache_state SET v = v + 1, at = unixepoch() WHERE scope = 'site'; END;
CREATE TRIGGER IF NOT EXISTS cv_cat_i AFTER INSERT ON categories BEGIN UPDATE cache_state SET v = v + 1, at = unixepoch() WHERE scope = 'site'; END;
CREATE TRIGGER IF NOT EXISTS cv_cat_u AFTER UPDATE ON categories BEGIN UPDATE cache_state SET v = v + 1, at = unixepoch() WHERE scope = 'site'; END;
CREATE TRIGGER IF NOT EXISTS cv_cat_d AFTER DELETE ON categories BEGIN UPDATE cache_state SET v = v + 1, at = unixepoch() WHERE scope = 'site'; END;
CREATE TRIGGER IF NOT EXISTS cv_pages_i AFTER INSERT ON pages BEGIN UPDATE cache_state SET v = v + 1, at = unixepoch() WHERE scope = 'site'; END;
CREATE TRIGGER IF NOT EXISTS cv_pages_u AFTER UPDATE OF status, slug, parent_id, sort, show_in_nav, published_version, published_at ON pages BEGIN UPDATE cache_state SET v = v + 1, at = unixepoch() WHERE scope = 'site'; END;
CREATE TRIGGER IF NOT EXISTS cv_pages_d AFTER DELETE ON pages BEGIN UPDATE cache_state SET v = v + 1, at = unixepoch() WHERE scope = 'site'; END;
CREATE TRIGGER IF NOT EXISTS cv_settings_i AFTER INSERT ON settings BEGIN UPDATE cache_state SET v = v + 1, at = unixepoch() WHERE scope = 'site'; END;
CREATE TRIGGER IF NOT EXISTS cv_settings_u AFTER UPDATE ON settings BEGIN UPDATE cache_state SET v = v + 1, at = unixepoch() WHERE scope = 'site'; END;
CREATE TRIGGER IF NOT EXISTS cv_themes_u AFTER UPDATE ON themes BEGIN UPDATE cache_state SET v = v + 1, at = unixepoch() WHERE scope = 'site'; END;
CREATE TRIGGER IF NOT EXISTS cv_themes_i AFTER INSERT ON themes BEGIN UPDATE cache_state SET v = v + 1, at = unixepoch() WHERE scope = 'site'; END;
CREATE TRIGGER IF NOT EXISTS cv_ext_u AFTER UPDATE ON extensions BEGIN UPDATE cache_state SET v = v + 1, at = unixepoch() WHERE scope = 'site'; END;
CREATE TRIGGER IF NOT EXISTS cv_ext_i AFTER INSERT ON extensions BEGIN UPDATE cache_state SET v = v + 1, at = unixepoch() WHERE scope = 'site'; END;
CREATE TRIGGER IF NOT EXISTS cv_media_u AFTER UPDATE OF key, alt ON media BEGIN UPDATE cache_state SET v = v + 1, at = unixepoch() WHERE scope = 'site'; END;
CREATE TRIGGER IF NOT EXISTS cv_media_d AFTER DELETE ON media BEGIN UPDATE cache_state SET v = v + 1, at = unixepoch() WHERE scope = 'site'; END;
CREATE TRIGGER IF NOT EXISTS cv_pcoll_i AFTER INSERT ON poster_collections BEGIN UPDATE cache_state SET v = v + 1, at = unixepoch() WHERE scope = 'site'; END;
CREATE TRIGGER IF NOT EXISTS cv_pcoll_u AFTER UPDATE ON poster_collections BEGIN UPDATE cache_state SET v = v + 1, at = unixepoch() WHERE scope = 'site'; END;
CREATE TRIGGER IF NOT EXISTS cv_pcoll_d AFTER DELETE ON poster_collections BEGIN UPDATE cache_state SET v = v + 1, at = unixepoch() WHERE scope = 'site'; END;
CREATE TRIGGER IF NOT EXISTS cv_posters_i AFTER INSERT ON posters BEGIN UPDATE cache_state SET v = v + 1, at = unixepoch() WHERE scope = 'site'; END;
CREATE TRIGGER IF NOT EXISTS cv_posters_u AFTER UPDATE ON posters BEGIN UPDATE cache_state SET v = v + 1, at = unixepoch() WHERE scope = 'site'; END;
CREATE TRIGGER IF NOT EXISTS cv_posters_d AFTER DELETE ON posters BEGIN UPDATE cache_state SET v = v + 1, at = unixepoch() WHERE scope = 'site'; END;
CREATE TRIGGER IF NOT EXISTS cv_lib_u AFTER UPDATE ON library_blocks BEGIN UPDATE cache_state SET v = v + 1, at = unixepoch() WHERE scope = 'site'; END;

PRAGMA optimize;
