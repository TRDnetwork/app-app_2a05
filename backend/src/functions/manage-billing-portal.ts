import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.7';
import { config } from '../config';

const supabase = createClient(config.supabaseUrl, config.supabaseServiceRoleKey);

serve(async (req: Request) => {
  const authHeader = req.headers.get('Authorization')!;
  const { data: { user }, error: authError } = await supabase.auth.getUser(authHeader);

  if (authError || !user) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const { orgId } = await req.json();

  // Verify user is owner
  const { data: profile, error: profileError } = await supabase
    .from('app_2a05_profiles')
    .select('role, org_id')
    .eq('id', user.id)
    .eq('org_id', orgId)
    .single();

  if (profileError || profile?.role !== 'owner') {
    return new Response(JSON.stringify({ error: 'Forbidden' }), {
      status: 403,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  // Get customer ID
  const { data: org, error: orgError } = await supabase
    .from('app_2a05_organizations')
    .select('stripe_customer_id')
    .eq('id', orgId)
    .single();

  if (orgError || !org.stripe_customer_id) {
    return new Response(JSON.stringify({ error: 'Customer not found' }), {
      status: 404,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const session = await stripe.billingPortal.sessions.create({
    customer: org.stripe_customer_id,
    return_url: `${config.frontendUrl}/settings/billing`,
  });

  return new Response(JSON.stringify({ url: session.url }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
});