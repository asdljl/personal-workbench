-- 活动属性模板支持多选组合（migration v4）

ALTER TABLE activities ADD COLUMN attribute_template_ids TEXT NOT NULL DEFAULT '[]';

-- 旧数据只关联一个模板，升级后作为数组第一项保留
UPDATE activities
SET attribute_template_ids = '["' || attribute_template_id || '"]'
WHERE attribute_template_id IS NOT NULL AND attribute_template_id <> '';
