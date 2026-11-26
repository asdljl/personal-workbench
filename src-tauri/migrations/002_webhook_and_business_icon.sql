-- 业务自定义图标 + 提醒 Webhook（migration v2）
ALTER TABLE businesses ADD COLUMN icon_url TEXT;
ALTER TABLE preferences ADD COLUMN webhook_enabled INTEGER NOT NULL DEFAULT 0;
ALTER TABLE preferences ADD COLUMN webhook_url TEXT NOT NULL DEFAULT '';
