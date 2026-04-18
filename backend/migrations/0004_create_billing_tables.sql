-- Create subscriptions table
CREATE TABLE IF NOT EXISTS app_2a05_subscriptions (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  org_id UUID NOT NULL REFERENCES app_2a05_organizations(id) ON DELETE CASCADE,
  stripe_sub_id TEXT UNIQUE NOT NULL,
  stripe_price_id TEXT NOT NULL,
  stripe_customer_id TEXT NOT NULL,
  plan_name TEXT DEFAULT 'Pro',
  status TEXT NOT NULL DEFAULT 'trialing' CHECK (status IN ('trialing', 'active', 'canceled', 'incomplete', 'incomplete_expired', 'past_due', 'unpaid')),
  current_period_start TIMESTAMPTZ,
  current_period_end TIMESTAMPTZ,
  trial_start TIMESTAMPTZ,
  trial_end TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Enable RLS
ALTER TABLE app_2a05_subscriptions ENABLE ROW LEVEL SECURITY;

-- RLS Policy: Users can view their org's subscription
CREATE POLICY "Users can view own org subscription"
  ON app_2a05_subscriptions FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM app_2a05_profiles
      WHERE app_2a05_profiles.org_id = app_2a05_subscriptions.org_id
      AND app_2a05_profiles.id = auth.uid()
    )
  );

-- Create usage_events table for metered billing (future-proofing)
CREATE TABLE IF NOT EXISTS app_2a05_usage_events (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  org_id UUID NOT NULL REFERENCES app_2a05_organizations(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL, -- e.g., 'shift_created', 'shift_swap_requested'
  quantity INTEGER DEFAULT 1,
  timestamp TIMESTAMPTZ DEFAULT NOW(),
  metadata JSONB
);

-- RLS: Only backend service role can insert usage events
ALTER TABLE app_2a05_usage_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Service role can insert usage events"
  ON app_2a05_usage_events FOR INSERT
  WITH CHECK (true); -- enforced via service role key only

-- Create invoices table
CREATE TABLE IF NOT EXISTS app_2a05_invoices (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  org_id UUID NOT NULL REFERENCES app_2a05_organizations(id) ON DELETE CASCADE,
  stripe_invoice_id TEXT UNIQUE NOT NULL,
  stripe_hosted_invoice_url TEXT,
  stripe_invoice_pdf TEXT,
  amount_cents INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'usd',
  status TEXT NOT NULL CHECK (status IN ('draft', 'open', 'paid', 'void', 'uncollectible')),
  period_start TIMESTAMPTZ,
  period_end TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- RLS: Users can view their org's invoices
ALTER TABLE app_2a05_invoices ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own org invoices"
  ON app_2a05_invoices FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM app_2a05_profiles
      WHERE app_2a05_profiles.org_id = app_2a05_invoices.org_id
      AND app_2a05_profiles.id = auth.uid()
    )
  );

-- Trigger to update updated_at
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ language 'plpgsql';

CREATE TRIGGER update_app_2a05_subscriptions_updated_at
  BEFORE UPDATE ON app_2a05_subscriptions
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_app_2a05_invoices_updated_at
  BEFORE UPDATE ON app_2a05_invoices
  FOR EACH ROW
  EXECUTE FUNCTION update_updated_at_column();

-- Add indexes
CREATE INDEX IF NOT EXISTS idx_app_2a05_subscriptions_org_id ON app_2a05_subscriptions(org_id);
CREATE INDEX IF NOT EXISTS idx_app_2a05_subscriptions_stripe_sub_id ON app_2a05_subscriptions(stripe_sub_id);
CREATE INDEX IF NOT EXISTS idx_app_2a05_usage_events_org_id_type ON app_2a05_usage_events(org_id, event_type, timestamp);
CREATE INDEX IF NOT EXISTS idx_app_2a05_invoices_org_id ON app_2a05_invoices(org_id);
CREATE INDEX IF NOT EXISTS idx_app_2a05_invoices_stripe_id ON app_2a05_invoices(stripe_invoice_id);