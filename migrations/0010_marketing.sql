-- Email marketing: người đăng ký (double opt-in), chiến dịch, lượt gửi, nhật ký đồng ý; bài SEO tự động theo chiến dịch
CREATE TABLE IF NOT EXISTS subscribers (
  id              TEXT PRIMARY KEY,
  email           TEXT NOT NULL UNIQUE,
  name            TEXT,
  status          TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','active','unsubscribed','bounced','complained')),
  segments        TEXT NOT NULL DEFAULT '[]',   -- JSON: ["owner","gamer"]
  lang            TEXT NOT NULL DEFAULT 'vi',
  source          TEXT,                          -- nơi đăng ký: post:<slug>, footer, home…
  consent_text    TEXT,                          -- câu đồng ý người dùng đã thấy lúc đăng ký
  consent_ip_hash TEXT,                          -- băm IP (không lưu IP thô)
  confirm_sent_at INTEGER,
  confirmed_at    INTEGER,
  unsubscribed_at INTEGER,
  unsub_reason    TEXT,
  last_sent_at    INTEGER,
  created_at      INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at      INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS idx_subscribers_status ON subscribers(status);

-- Nhật ký đồng ý / huỷ (bằng chứng tuân thủ): subscribe, confirm, unsubscribe, resubscribe, preferences, bounce, erase
CREATE TABLE IF NOT EXISTS subscriber_events (
  id            TEXT PRIMARY KEY,
  subscriber_id TEXT NOT NULL,
  type          TEXT NOT NULL,
  detail        TEXT,
  at            INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS idx_sub_events ON subscriber_events(subscriber_id, at);

CREATE TABLE IF NOT EXISTS email_campaigns (
  id           TEXT PRIMARY KEY,
  name         TEXT NOT NULL,
  segment      TEXT NOT NULL CHECK (segment IN ('owner','gamer','all')),
  subject      TEXT NOT NULL,
  preheader    TEXT,
  body_md      TEXT NOT NULL DEFAULT '',
  post_id      TEXT,
  status       TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','scheduled','sending','sent','cancelled','failed')),
  scheduled_at INTEGER,
  started_at   INTEGER,
  sent_at      INTEGER,
  error        TEXT,
  created_by   TEXT,
  created_at   INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at   INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS idx_campaigns_status ON email_campaigns(status, scheduled_at);

CREATE TABLE IF NOT EXISTS email_sends (
  campaign_id   TEXT NOT NULL,
  subscriber_id TEXT NOT NULL,
  status        TEXT NOT NULL CHECK (status IN ('sent','failed','skipped')),
  error         TEXT,
  at            INTEGER NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY (campaign_id, subscriber_id)
);

-- Bài viết gắn chiến dịch / đối tượng: owner = chủ quán, gamer = cộng đồng game
ALTER TABLE posts ADD COLUMN campaign TEXT CHECK (campaign IS NULL OR campaign IN ('owner','gamer'));
CREATE INDEX IF NOT EXISTS idx_posts_campaign ON posts(campaign);

-- Bài SEO tự động: chủ đề đã viết (tránh trùng), nguồn tham khảo
CREATE TABLE IF NOT EXISTS seo_topics (
  id         TEXT PRIMARY KEY,
  campaign   TEXT NOT NULL CHECK (campaign IN ('owner','gamer')),
  topic      TEXT NOT NULL,
  keyword    TEXT,
  post_id    TEXT,
  sources    TEXT NOT NULL DEFAULT '[]',
  status     TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','rejected','failed')),
  error      TEXT,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS idx_seo_topics ON seo_topics(campaign, created_at);
