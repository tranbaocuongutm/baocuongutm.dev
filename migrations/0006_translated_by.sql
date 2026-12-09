-- 0006: đánh dấu bản dịch do AI tạo (hiện ghi chú minh bạch; tác giả sửa nội dung → bỏ dấu)
ALTER TABLE post_translations ADD COLUMN translated_by TEXT CHECK (translated_by IS NULL OR translated_by IN ('ai'));
