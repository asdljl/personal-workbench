-- 业务自定义字段 + 可配置活动状态（migration v3）

CREATE TABLE IF NOT EXISTS business_fields (
  id          TEXT PRIMARY KEY NOT NULL,
  name        TEXT NOT NULL,
  key         TEXT NOT NULL,
  type        TEXT NOT NULL DEFAULT 'text',
  options     TEXT NOT NULL DEFAULT '[]',
  required    INTEGER NOT NULL DEFAULT 0,
  sort_order  INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS business_field_values (
  id           TEXT PRIMARY KEY NOT NULL,
  business_id  TEXT NOT NULL REFERENCES businesses (id),
  field_id     TEXT NOT NULL REFERENCES business_fields (id),
  value_json   TEXT,
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_bfv_business ON business_field_values (business_id);

CREATE TABLE IF NOT EXISTS activity_statuses (
  id          TEXT PRIMARY KEY NOT NULL,
  key         TEXT NOT NULL,
  label       TEXT NOT NULL,
  tone        TEXT NOT NULL DEFAULT 'blue',
  system      INTEGER NOT NULL DEFAULT 0,
  sort_order  INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL
);

-- 活动是否按起止时间自动推导状态（0 = 用户手动指定）
ALTER TABLE activities ADD COLUMN status_auto INTEGER NOT NULL DEFAULT 1;

-- 默认业务字段（可在配置中心增删改）
INSERT OR IGNORE INTO business_fields (id, name, key, type, options, required, sort_order, created_at, updated_at)
VALUES
  ('bf_chinese', '中文名', 'chineseName', 'text', '[]', 0, 1, strftime('%Y-%m-%dT%H:%M:%fZ','now'), strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  ('bf_english', '英文名', 'englishName', 'text', '[]', 0, 2, strftime('%Y-%m-%dT%H:%M:%fZ','now'), strftime('%Y-%m-%dT%H:%M:%fZ','now'));

-- 内置活动状态（system = 1，不可删除，可改文案与颜色）
INSERT OR IGNORE INTO activity_statuses (id, key, label, tone, system, sort_order, created_at, updated_at)
VALUES
  ('as_planning',  'planning',  '筹备中', 'blue',   1, 1, strftime('%Y-%m-%dT%H:%M:%fZ','now'), strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  ('as_ongoing',   'ongoing',   '进行中', 'green',  1, 2, strftime('%Y-%m-%dT%H:%M:%fZ','now'), strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  ('as_ended',     'ended',     '已结束', 'gray',   1, 3, strftime('%Y-%m-%dT%H:%M:%fZ','now'), strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  ('as_cancelled', 'cancelled', '已取消', 'red',    1, 4, strftime('%Y-%m-%dT%H:%M:%fZ','now'), strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  ('as_archived',  'archived',  '已归档', 'gray',   1, 5, strftime('%Y-%m-%dT%H:%M:%fZ','now'), strftime('%Y-%m-%dT%H:%M:%fZ','now'));
