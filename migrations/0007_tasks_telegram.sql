-- Việc cần làm / nhắc lịch (tạo từ Telegram hoặc trang quản trị), có thể lặp lại
CREATE TABLE IF NOT EXISTS tasks (
  id          TEXT PRIMARY KEY,
  title       TEXT NOT NULL,
  due_at      INTEGER,
  repeat      TEXT CHECK (repeat IS NULL OR repeat IN ('daily','weekly','monthly')),
  done        INTEGER NOT NULL DEFAULT 0,
  done_at     INTEGER,
  reminded_at INTEGER,
  chat_id     INTEGER,                      -- chat Telegram nhận nhắc
  source      TEXT NOT NULL DEFAULT 'telegram',
  created_at  INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS idx_tasks_due ON tasks(done, due_at);

-- Chống xử lý trùng khi Telegram gửi lại cùng một update
CREATE TABLE IF NOT EXISTS tg_updates (
  update_id INTEGER PRIMARY KEY,
  at        INTEGER NOT NULL DEFAULT (unixepoch())
);
