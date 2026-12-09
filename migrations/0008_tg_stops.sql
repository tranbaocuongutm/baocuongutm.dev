-- Người dùng bấm "Dừng" khi bot đang viết (Bot API: stopped_message_generation) → luồng AI kiểm tra để dừng
CREATE TABLE IF NOT EXISTS tg_stops (
  draft_id INTEGER PRIMARY KEY,
  at       INTEGER NOT NULL DEFAULT (unixepoch())
);
