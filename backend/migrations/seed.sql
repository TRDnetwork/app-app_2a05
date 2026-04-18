-- Seed Organizations
INSERT INTO app_2a05_organizations (id, name, subscription_status, trial_ends_at)
VALUES 
  ('11111111-1111-1111-1111-111111111111', 'Taco Haven', 'active', NOW() + INTERVAL '10 days'),
  ('22222222-2222-2222-2222-222222222222', 'Burger Junction', 'trialing', NOW() + INTERVAL '14 days')
ON CONFLICT (id) DO NOTHING;

-- Seed Locations
INSERT INTO app_2a05_locations (id, org_id, name, address, timezone)
VALUES 
  ('33333333-3333-3333-3333-333333333333', '11111111-1111-1111-1111-111111111111', 'Downtown Taco Haven', '123 Main St, Austin, TX', 'America/Chicago'),
  ('44444444-4444-4444-4444-444444444444', '22222222-2222-2222-2222-222222222222', 'Burger Junction - North', '456 Oak Ave, Denver, CO', 'America/Denver')
ON CONFLICT (id) DO NOTHING;

-- Seed Profiles
INSERT INTO app_2a05_profiles (id, org_id, email, name, role, phone, location_ids, avatar_url)
VALUES 
  ('55555555-5555-5555-5555-555555555555', '11111111-1111-1111-1111-111111111111', 'owner@tacohaven.com', 'Maria Garcia', 'owner', '+15551234567', ARRAY['33333333-3333-3333-3333-333333333333'], 'https://example.com/avatar1.jpg'),
  ('66666666-6666-6666-6666-666666666666', '11111111-1111-1111-1111-111111111111', 'manager@tacohaven.com', 'James Wilson', 'manager', '+15559876543', ARRAY['33333333-3333-3333-3333-333333333333'], 'https://example.com/avatar2.jpg'),
  ('77777777-7777-7777-7777-777777777777', '11111111-1111-1111-1111-111111111111', 'staff@tacohaven.com', 'Luis Mendez', 'staff', '+15555551212', ARRAY['33333333-3333-3333-3333-333333333333'], 'https://example.com/avatar3.jpg'),
  ('88888888-8888-8888-8888-888888888888', '22222222-2222-2222-2222-222222222222', 'owner@burgerjunction.com', 'Sarah Chen', 'owner', '+15554445555', ARRAY['44444444-4444-4444-4444-444444444444'], 'https://example.com/avatar4.jpg')
ON CONFLICT (id) DO NOTHING;

-- Seed Shifts
INSERT INTO app_2a05_shifts (id, location_id, staff_id, date, start_time, end_time, position, status)
VALUES 
  ('99999999-9999-9999-9999-999999999999', '33333333-3333-3333-3333-333333333333', '77777777-7777-7777-7777-777777777777', '2024-04-10', '10:00:00', '18:00:00', 'Line Cook', 'scheduled'),
  ('a0000000-0000-0000-0000-000000000000', '33333333-3333-3333-3333-333333333333', '66666666-6666-6666-6666-666666666666', '2024-04-10', '08:00:00', '16:00:00', 'Manager', 'scheduled'),
  ('a1111111-1111-1111-1111-111111111111', '44444444-4444-4444-4444-444444444444', '88888888-8888-8888-8888-888888888888', '2024-04-11', '09:00:00', '17:00:00', 'Manager', 'scheduled')
ON CONFLICT (id) DO NOTHING;

-- Seed Shift Swaps
INSERT INTO app_2a05_shift_swaps (id, requested_by, swap_with_staff_id, shift_id, status, reason)
VALUES 
  ('b0000000-0000-0000-0000-000000000000', '77777777-7777-7777-7777-777777777777', NULL, '99999999-9999-9999-9999-999999999999', 'pending', 'Family event')
ON CONFLICT (id) DO NOTHING;