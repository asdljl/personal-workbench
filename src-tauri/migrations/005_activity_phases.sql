-- 活动多阶段周期：开发 / 测试 / 上线（migration v5）

ALTER TABLE activities ADD COLUMN dev_start_at TEXT;
ALTER TABLE activities ADD COLUMN dev_end_at TEXT;
ALTER TABLE activities ADD COLUMN test_start_at TEXT;
ALTER TABLE activities ADD COLUMN test_end_at TEXT;
ALTER TABLE activities ADD COLUMN online_start_at TEXT;
ALTER TABLE activities ADD COLUMN online_end_at TEXT;

-- 阶段状态（system = 1，不可删除，可改文案与颜色）
INSERT OR IGNORE INTO activity_statuses (id, key, label, tone, system, sort_order, created_at, updated_at)
VALUES
  ('as_developing', 'developing', '开发中', 'orange', 1, 2, strftime('%Y-%m-%dT%H:%M:%fZ','now'), strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  ('as_testing',    'testing',    '测试中', 'purple', 1, 3, strftime('%Y-%m-%dT%H:%M:%fZ','now'), strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  ('as_online',     'online',     '上线中', 'green',  1, 4, strftime('%Y-%m-%dT%H:%M:%fZ','now'), strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  ('as_offline',    'offline',    '已下线', 'gray',   1, 5, strftime('%Y-%m-%dT%H:%M:%fZ','now'), strftime('%Y-%m-%dT%H:%M:%fZ','now'));

-- 调整旧系统状态的排序，为阶段状态让出中间位次
UPDATE activity_statuses SET sort_order = 6 WHERE key = 'ongoing' AND system = 1;
UPDATE activity_statuses SET sort_order = 7 WHERE key = 'ended' AND system = 1;
UPDATE activity_statuses SET sort_order = 8 WHERE key = 'cancelled' AND system = 1;
UPDATE activity_statuses SET sort_order = 9 WHERE key = 'archived' AND system = 1;
