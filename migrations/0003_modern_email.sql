-- Giao diện hiện đại (Tailwind) làm mặc định + hộp thư Email Worker

INSERT INTO themes (id, name, is_active, tokens) VALUES
 ('modern', 'Hiện đại (mặc định)', 0, '{"light":{"bg":"#fafafa","ink":"#18181b","muted":"#71717a","paper":"#ffffff","accent":"#4f46e5","accent2":"#0ea5e9"},"dark":{"bg":"#09090b","ink":"#fafafa","muted":"#a1a1aa","paper":"#18181b","accent":"#818cf8","accent2":"#38bdf8"},"font":"Inter","radius":16,"rough":{"roughness":1.3,"bowing":1,"strokeWidth":1.8,"fillStyle":"hachure"}}'),
 ('ocean',  'Đại dương', 0, '{"light":{"bg":"#f8fafc","ink":"#0f172a","muted":"#64748b","paper":"#ffffff","accent":"#0284c7","accent2":"#14b8a6"},"dark":{"bg":"#020617","ink":"#f1f5f9","muted":"#94a3b8","paper":"#0f172a","accent":"#38bdf8","accent2":"#2dd4bf"},"font":"Inter","radius":14,"rough":{"roughness":1.1,"bowing":0.8,"strokeWidth":1.6,"fillStyle":"cross-hatch"}}'),
 ('sunset', 'Hoàng hôn', 0, '{"light":{"bg":"#fafaf9","ink":"#1c1917","muted":"#78716c","paper":"#ffffff","accent":"#ea580c","accent2":"#e11d48"},"dark":{"bg":"#0c0a09","ink":"#fafaf9","muted":"#a8a29e","paper":"#1c1917","accent":"#fb923c","accent2":"#fb7185"},"font":"Inter","radius":20,"rough":{"roughness":1.6,"bowing":1.2,"strokeWidth":2,"fillStyle":"hachure"}}');
UPDATE themes SET is_active = CASE WHEN id = 'modern' THEN 1 ELSE 0 END;
UPDATE themes SET name = 'Giấy kraft (cổ điển)' WHERE id = 'paper';

-- Trang chủ mẫu: bỏ khung vẽ tay, thêm khối minh hoạ
UPDATE pages SET draft = replace(replace(draft, ',"_sketch":true', ''), ',"_sketch":false', '') WHERE draft LIKE '%_sketch%';
UPDATE page_versions SET content = replace(replace(content, ',"_sketch":true', ''), ',"_sketch":false', '') WHERE content LIKE '%_sketch%';

-- Thư đi/đến (Cloudflare Email Routing + Email Sending)
CREATE TABLE email_messages (
  id           TEXT PRIMARY KEY,
  direction    TEXT NOT NULL CHECK (direction IN ('in','out')),
  contact_id   TEXT REFERENCES crm_contacts(id) ON DELETE SET NULL,
  from_addr    TEXT NOT NULL,
  to_addr      TEXT NOT NULL,
  subject      TEXT NOT NULL DEFAULT '',
  text_body    TEXT NOT NULL DEFAULT '',
  html_body    TEXT,
  message_id   TEXT,
  in_reply_to  TEXT,
  status       TEXT NOT NULL DEFAULT 'received' CHECK (status IN ('received','sent','failed','spam','forwarded')),
  error        TEXT,
  is_read      INTEGER NOT NULL DEFAULT 0,
  user_id      TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at   INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX idx_email_contact ON email_messages(contact_id, created_at DESC);
CREATE INDEX idx_email_created ON email_messages(created_at DESC);
CREATE INDEX idx_email_msgid ON email_messages(message_id);

INSERT INTO extensions (key, enabled, installed_version, settings) VALUES
 ('email', 0, '1.0.0', '{"fromAddress":"hello@baocuongutm.dev","fromName":"Trần Bảo Cường","notifyTo":"","forwardTo":"","inboundToCrm":true,"autoReply":false,"notifyOnContact":true,"confirmToVisitor":false}');
