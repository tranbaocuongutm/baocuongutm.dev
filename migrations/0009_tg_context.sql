-- Tài liệu (PDF, Word, văn bản…) gửi cho bot → bản Markdown làm ngữ cảnh hỏi đáp tiếp theo
CREATE TABLE IF NOT EXISTS tg_context (
  chat_id INTEGER PRIMARY KEY,
  name    TEXT NOT NULL,
  text    TEXT NOT NULL,
  at      INTEGER NOT NULL DEFAULT (unixepoch())
);
-- Người lạ đã nhận tin trả lời mặc định (tránh trả lời lặp)
CREATE TABLE IF NOT EXISTS tg_seen (
  chat_id INTEGER PRIMARY KEY,
  at      INTEGER NOT NULL
);
