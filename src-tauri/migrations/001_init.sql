-- 个人工作台 · SQLite 初始 schema（migration v1）
-- 设计约束：
-- 1) 主键统一 TEXT（业务侧生成 id），时间统一 TEXT（ISO 8601，带时区，可直接排序）
-- 2) 外键只声明关系，不使用级联：删除由应用层按“先子后父”的顺序显式执行，避免静默丢数据
-- 3) 数组型字段（options / definition_ids / value_json）按值对象存 JSON 文本，PRD 已把活动属性值定义为 value_json

CREATE TABLE IF NOT EXISTS businesses (
  id            TEXT PRIMARY KEY NOT NULL,
  name          TEXT NOT NULL,
  color         TEXT NOT NULL DEFAULT '#5B8DEF',
  description   TEXT NOT NULL DEFAULT '',
  status        TEXT NOT NULL DEFAULT 'active',
  archived_at   TEXT,
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS attribute_definitions (
  id            TEXT PRIMARY KEY NOT NULL,
  scope         TEXT NOT NULL DEFAULT 'global',
  business_id   TEXT REFERENCES businesses (id),
  name          TEXT NOT NULL,
  key           TEXT NOT NULL,
  type          TEXT NOT NULL DEFAULT 'text',
  options       TEXT NOT NULL DEFAULT '[]',
  required      INTEGER NOT NULL DEFAULT 0,
  sort_order    INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_definitions_business ON attribute_definitions (business_id);

CREATE TABLE IF NOT EXISTS attribute_templates (
  id              TEXT PRIMARY KEY NOT NULL,
  name            TEXT NOT NULL,
  scope           TEXT NOT NULL DEFAULT 'global',
  business_id     TEXT REFERENCES businesses (id),
  description     TEXT NOT NULL DEFAULT '',
  definition_ids  TEXT NOT NULL DEFAULT '[]',
  created_at      TEXT NOT NULL,
  updated_at      TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS activities (
  id                    TEXT PRIMARY KEY NOT NULL,
  business_id           TEXT REFERENCES businesses (id),
  name                  TEXT NOT NULL,
  description           TEXT NOT NULL DEFAULT '',
  start_at              TEXT,
  end_at                TEXT,
  status                TEXT NOT NULL DEFAULT 'planning',
  attribute_template_id TEXT REFERENCES attribute_templates (id),
  archived_at           TEXT,
  created_at            TEXT NOT NULL,
  updated_at            TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_activities_business ON activities (business_id);
CREATE INDEX IF NOT EXISTS idx_activities_status ON activities (status);

CREATE TABLE IF NOT EXISTS task_templates (
  id            TEXT PRIMARY KEY NOT NULL,
  name          TEXT NOT NULL,
  scope         TEXT NOT NULL DEFAULT 'global',
  business_id   TEXT REFERENCES businesses (id),
  description   TEXT NOT NULL DEFAULT '',
  status        TEXT NOT NULL DEFAULT 'active',
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_task_templates_business ON task_templates (business_id);

CREATE TABLE IF NOT EXISTS task_template_items (
  id                  TEXT PRIMARY KEY NOT NULL,
  template_id         TEXT NOT NULL REFERENCES task_templates (id),
  name                TEXT NOT NULL,
  description         TEXT NOT NULL DEFAULT '',
  start_offset_days   INTEGER,
  start_time          TEXT,
  due_offset_days     INTEGER,
  due_time            TEXT,
  sort_order          INTEGER NOT NULL DEFAULT 0,
  created_at          TEXT NOT NULL,
  updated_at          TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_template_items_template ON task_template_items (template_id);

CREATE TABLE IF NOT EXISTS tasks (
  id                       TEXT PRIMARY KEY NOT NULL,
  activity_id              TEXT NOT NULL REFERENCES activities (id),
  name                     TEXT NOT NULL,
  description              TEXT NOT NULL DEFAULT '',
  status                   TEXT NOT NULL DEFAULT 'todo',
  start_at                 TEXT,
  due_at                   TEXT,
  completed_at             TEXT,
  notes                    TEXT NOT NULL DEFAULT '',
  source_template_id       TEXT REFERENCES task_templates (id),
  source_template_item_id  TEXT,
  archived_at              TEXT,
  created_at               TEXT NOT NULL,
  updated_at               TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_tasks_activity ON tasks (activity_id);
CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks (status);
CREATE INDEX IF NOT EXISTS idx_tasks_due ON tasks (due_at);

CREATE TABLE IF NOT EXISTS task_reminders (
  id            TEXT PRIMARY KEY NOT NULL,
  task_id       TEXT NOT NULL REFERENCES tasks (id),
  remind_at     TEXT NOT NULL,
  type          TEXT NOT NULL DEFAULT 'custom',
  status        TEXT NOT NULL DEFAULT 'pending',
  triggered_at  TEXT,
  handled_at    TEXT,
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_reminders_task ON task_reminders (task_id);
CREATE INDEX IF NOT EXISTS idx_reminders_status ON task_reminders (status);
CREATE INDEX IF NOT EXISTS idx_reminders_at ON task_reminders (remind_at);

CREATE TABLE IF NOT EXISTS task_activity_logs (
  id            TEXT PRIMARY KEY NOT NULL,
  task_id       TEXT NOT NULL REFERENCES tasks (id),
  action_type   TEXT NOT NULL,
  content       TEXT NOT NULL DEFAULT '',
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_logs_task ON task_activity_logs (task_id);

CREATE TABLE IF NOT EXISTS notifications (
  id            TEXT PRIMARY KEY NOT NULL,
  reminder_id   TEXT REFERENCES task_reminders (id),
  task_id       TEXT REFERENCES tasks (id),
  title         TEXT NOT NULL,
  body          TEXT NOT NULL DEFAULT '',
  status        TEXT NOT NULL DEFAULT 'unread',
  read_at       TEXT,
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_notifications_status ON notifications (status);

CREATE TABLE IF NOT EXISTS activity_attribute_values (
  id                     TEXT PRIMARY KEY NOT NULL,
  activity_id            TEXT NOT NULL REFERENCES activities (id),
  attribute_definition_id TEXT NOT NULL REFERENCES attribute_definitions (id),
  value_json             TEXT,
  created_at             TEXT NOT NULL,
  updated_at             TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_values_activity ON activity_attribute_values (activity_id);

CREATE TABLE IF NOT EXISTS preferences (
  id                     TEXT PRIMARY KEY NOT NULL,
  desktop_notification   INTEGER NOT NULL DEFAULT 1,
  upcoming_window_hours  INTEGER NOT NULL DEFAULT 48,
  auto_start_reminder    INTEGER NOT NULL DEFAULT 1,
  auto_due_reminder      INTEGER NOT NULL DEFAULT 1,
  sound_enabled          INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS app_meta (
  key    TEXT PRIMARY KEY NOT NULL,
  value  TEXT
);
