-- 0005: Lời bình của tác giả cho mỗi bản dịch bài viết.
-- author_note_by: 'author' = tác giả tự viết/đã sửa; 'ai' = trợ lý AI soạn thay (hiển thị ghi chú minh bạch).
ALTER TABLE post_translations ADD COLUMN author_note TEXT;
ALTER TABLE post_translations ADD COLUMN author_note_by TEXT CHECK (author_note_by IS NULL OR author_note_by IN ('author', 'ai'));
ALTER TABLE post_translations ADD COLUMN author_note_at INTEGER;
