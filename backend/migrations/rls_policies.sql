-- Enable RLS on all tables
ALTER TABLE app_2a05_organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_2a05_locations ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_2a05_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_2a05_shifts ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_2a05_shift_swaps ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_2a05_notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_2a05_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_2a05_sms_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE app_2a05_audit_stripe_webhooks ENABLE ROW LEVEL SECURITY;

-- Organizations: Owner only (full access)
CREATE POLICY "org_full_access_by_owner"
ON app_2a05_organizations
FOR ALL
USING (EXISTS (
  SELECT 1 FROM app_2a05_profiles
  WHERE app_2a05_profiles.org_id = app_2a05_organizations.id
  AND app_2a05_profiles.id = auth.uid()
  AND app_2a05_profiles.role = 'owner'
))
WITH CHECK (EXISTS (
  SELECT 1 FROM app_2a05_profiles
  WHERE app_2a05_profiles.org_id = app_2a05_organizations.id
  AND app_2a05_profiles.id = auth.uid()
  AND app_2a05_profiles.role = 'owner'
));

-- Locations: Read by org members, write by managers+
CREATE POLICY "location_read_by_org"
ON app_2a05_locations
FOR SELECT
USING (EXISTS (
  SELECT 1 FROM app_2a05_profiles
  WHERE app_2a05_profiles.org_id = app_2a05_locations.org_id
  AND app_2a05_profiles.id = auth.uid()
));

CREATE POLICY "location_write_by_manager"
ON app_2a05_locations
FOR INSERT OR UPDATE OR DELETE
USING (EXISTS (
  SELECT 1 FROM app_2a05_profiles
  WHERE app_2a05_profiles.org_id = app_2a05_locations.org_id
  AND app_2a05_profiles.id = auth.uid()
  AND app_2a05_profiles.role IN ('owner', 'manager')
));

-- Profiles: Read all in org, write own or by manager+
CREATE POLICY "profile_read_by_org"
ON app_2a05_profiles
FOR SELECT
USING (org_id IN (
  SELECT org_id FROM app_2a05_profiles WHERE id = auth.uid()
));

CREATE POLICY "profile_write_own"
ON app_2a05_profiles
FOR UPDATE
USING (id = auth.uid());

CREATE POLICY "profile_write_by_manager"
ON app_2a05_profiles
FOR UPDATE
USING (EXISTS (
  SELECT 1 FROM app_2a05_profiles p
  WHERE p.org_id = app_2a05_profiles.org_id
  AND p.id = auth.uid()
  AND p.role IN ('owner', 'manager')
));

-- Shifts: Read by org, write by manager+
CREATE POLICY "shift_read_by_org"
ON app_2a05_shifts
FOR SELECT
USING (EXISTS (
  SELECT 1 FROM app_2a05_locations l
  JOIN app_2a05_profiles p ON p.org_id = l.org_id
  WHERE l.id = app_2a05_shifts.location_id
  AND p.id = auth.uid()
));

CREATE POLICY "shift_write_by_manager"
ON app_2a05_shifts
FOR INSERT OR UPDATE OR DELETE
USING (EXISTS (
  SELECT 1 FROM app_2a05_profiles p
  JOIN app_2a05_locations l ON l.org_id = p.org_id
  WHERE l.id = app_2a05_shifts.location_id
  AND p.id = auth.uid()
  AND p.role IN ('owner', 'manager')
));

-- Shift Swaps: Read by involved, write by requester
CREATE POLICY "shift_swap_read_by_involved"
ON app_2a05_shift_swaps
FOR SELECT
USING (
  requested_by = auth.uid()
  OR swap_with_staff_id = auth.uid()
  OR EXISTS (
    SELECT 1 FROM app_2a05_shifts s
    JOIN app_2a05_locations l ON l.id = s.location_id
    JOIN app_2a05_profiles p ON p.org_id = l.org_id
    WHERE s.id = app_2a05_shift_swaps.shift_id
    AND p.id = auth.uid()
    AND p.role IN ('manager', 'owner')
  )
);

CREATE POLICY "shift_swap_write_by_requester"
ON app_2a05_shift_swaps
FOR INSERT OR UPDATE
USING (requested_by = auth.uid());

-- Notifications: Read/write own
CREATE POLICY "notification_read_own"
ON app_2a05_notifications
FOR SELECT
USING (user_id = auth.uid());

CREATE POLICY "notification_write_own"
ON app_2a05_notifications
FOR INSERT OR UPDATE
USING (user_id = auth.uid());

-- Audit Logs: Read by owner/manager
CREATE POLICY "audit_log_read_by_owner_manager"
ON app_2a05_audit_logs
FOR SELECT
USING (EXISTS (
  SELECT 1 FROM app_2a05_profiles p
  WHERE p.org_id = app_2a05_audit_logs.org_id
  AND p.id = auth.uid()
  AND p.role IN ('owner', 'manager')
));

-- SMS Logs: Service role only (backend access)
CREATE POLICY "sms_log_service_role_only"
ON app_2a05_sms_logs
FOR ALL
USING (current_setting('role') = 'service_role');

-- Stripe Webhooks: Service role only
CREATE POLICY "stripe_webhook_service_role_only"
ON app_2a05_audit_stripe_webhooks
FOR ALL
USING (current_setting('role') = 'service_role');

-- Allow service_role to bypass RLS
ALTER TABLE app_2a05_organizations FORCE ROW LEVEL SECURITY;
ALTER TABLE app_2a05_locations FORCE ROW LEVEL SECURITY;
ALTER TABLE app_2a05_profiles FORCE ROW LEVEL SECURITY;
ALTER TABLE app_2a05_shifts FORCE ROW LEVEL SECURITY;
ALTER TABLE app_2a05_shift_swaps FORCE ROW LEVEL SECURITY;
ALTER TABLE app_2a05_notifications FORCE ROW LEVEL SECURITY;
ALTER TABLE app_2a05_audit_logs FORCE ROW LEVEL SECURITY;
ALTER TABLE app_2a05_sms_logs FORCE ROW LEVEL SECURITY;
ALTER TABLE app_2a05_audit_stripe_webhooks FORCE ROW LEVEL SECURITY;