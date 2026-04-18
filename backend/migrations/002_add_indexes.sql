-- UP
CREATE INDEX IF NOT EXISTS idx_app_2a05_locations_org_id ON app_2a05_locations(org_id);
CREATE INDEX IF NOT EXISTS idx_app_2a05_profiles_org_id ON app_2a05_profiles(org_id);
CREATE INDEX IF NOT EXISTS idx_app_2a05_profiles_email ON app_2a05_profiles(email);
CREATE INDEX IF NOT EXISTS idx_app_2a05_shifts_location_id ON app_2a05_shifts(location_id);
CREATE INDEX IF NOT EXISTS idx_app_2a05_shifts_staff_id ON app_2a05_shifts(staff_id);
CREATE INDEX IF NOT EXISTS idx_app_2a05_shifts_date ON app_2a05_shifts(date);
CREATE INDEX IF NOT EXISTS idx_app_2a05_shifts_location_date ON app_2a05_shifts(location_id, date);
CREATE INDEX IF NOT EXISTS idx_app_2a05_shift_swaps_requested_by ON app_2a05_shift_swaps(requested_by);
CREATE INDEX IF NOT EXISTS idx_app_2a05_shift_swaps_shift_id ON app_2a05_shift_swaps(shift_id);
CREATE INDEX IF NOT EXISTS idx_app_2a05_shift_swaps_status ON app_2a05_shift_swaps(status);
CREATE INDEX IF NOT EXISTS idx_app_2a05_notifications_user_id ON app_2a05_notifications(user_id);
CREATE INDEX IF NOT EXISTS idx_app_2a05_notifications_created_at ON app_2a05_notifications(created_at);
CREATE INDEX IF NOT EXISTS idx_app_2a05_audit_logs_org_id ON app_2a05_audit_logs(org_id);
CREATE INDEX IF NOT EXISTS idx_app_2a05_audit_logs_created_at ON app_2a05_audit_logs(created_at);
CREATE INDEX IF NOT EXISTS idx_app_2a05_sms_logs_phone ON app_2a05_sms_logs(phone);
CREATE INDEX IF NOT EXISTS idx_app_2a05_sms_logs_created_at ON app_2a05_sms_logs(created_at);
CREATE INDEX IF NOT EXISTS idx_app_2a05_audit_stripe_webhooks_event_id ON app_2a05_audit_stripe_webhooks(event_id);
CREATE INDEX IF NOT EXISTS idx_app_2a05_audit_stripe_webhooks_created_at ON app_2a05_audit_stripe_webhooks(created_at);

-- Full-text search setup
CREATE EXTENSION IF NOT EXISTS pgvector;
ALTER TABLE app_2a05_shifts ADD COLUMN IF NOT EXISTS search_vector TSVECTOR
  GENERATED ALWAYS AS (
    setweight(to_tsvector('english', COALESCE(position, '')), 'A') ||
    setweight(to_tsvector('english', COALESCE((SELECT name FROM app_2a05_profiles WHERE id = staff_id), '')), 'B')
  ) STORED;
CREATE INDEX IF NOT EXISTS idx_app_2a05_shifts_search_vector ON app_2a05_shifts USING GIN (search_vector);

-- DOWN
DROP INDEX IF EXISTS idx_app_2a05_locations_org_id;
DROP INDEX IF EXISTS idx_app_2a05_profiles_org_id;
DROP INDEX IF EXISTS idx_app_2a05_profiles_email;
DROP INDEX IF EXISTS idx_app_2a05_shifts_location_id;
DROP INDEX IF EXISTS idx_app_2a05_shifts_staff_id;
DROP INDEX IF EXISTS idx_app_2a05_shifts_date;
DROP INDEX IF EXISTS idx_app_2a05_shifts_location_date;
DROP INDEX IF EXISTS idx_app_2a05_shift_swaps_requested_by;
DROP INDEX IF EXISTS idx_app_2a05_shift_swaps_shift_id;
DROP INDEX IF EXISTS idx_app_2a05_shift_swaps_status;
DROP INDEX IF EXISTS idx_app_2a05_notifications_user_id;
DROP INDEX IF EXISTS idx_app_2a05_notifications_created_at;
DROP INDEX IF EXISTS idx_app_2a05_audit_logs_org_id;
DROP INDEX IF EXISTS idx_app_2a05_audit_logs_created_at;
DROP INDEX IF EXISTS idx_app_2a05_sms_logs_phone;
DROP INDEX IF EXISTS idx_app_2a05_sms_logs_created_at;
DROP INDEX IF EXISTS idx_app_2a05_audit_stripe_webhooks_event_id;
DROP INDEX IF EXISTS idx_app_2a05_audit_stripe_webhooks_created_at;
DROP INDEX IF EXISTS idx_app_2a05_shifts_search_vector;
ALTER TABLE app_2a05_shifts DROP COLUMN IF EXISTS search_vector;
DROP EXTENSION IF EXISTS pgvector;