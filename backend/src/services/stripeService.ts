import Stripe from 'stripe';
import { supabaseAdminClient } from './supabaseAdminClient';
import { auditLogger } from './auditLogger';
import { config } from '../config';

const stripe = new Stripe(config.stripeSecretKey, {
  apiVersion: '2023-10-16',
});

const PRICE_ID = config.stripePriceId; // $29/month per location
const TRIAL_DAYS = 14;

/**
 * Creates a Stripe Checkout Session for an organization
 */
export async function createCheckoutSession(orgId: string, userId: string) {
  // Get organization and locations
  const { data: org, error: orgError } = await supabaseAdminClient
    .from('app_2a05_organizations')
    .select('name, stripe_customer_id')
    .eq('id', orgId)
    .single();

  if (orgError) throw new Error(`Org not found: ${orgError.message}`);

  // Reuse existing customer or create new
  let customerId = org.stripe_customer_id;

  if (!customerId) {
    const customer = await stripe.customers.create({
      metadata: { orgId, userId },
      name: org.name,
    });

    // Update org with customer ID
    await supabaseAdminClient
      .from('app_2a05_organizations')
      .update({ stripe_customer_id: customer.id })
      .eq('id', orgId);

    customerId = customer.id;
  }

  // Count active locations for pricing
  const { count: locationCount } = await supabaseAdminClient
    .from('app_2a05_locations')
    .select('*', { count: 'exact', head: true })
    .eq('org_id', orgId);

  const quantity = Math.max(1, locationCount || 1);

  const session = await stripe.checkout.sessions.create({
    payment_method_types: ['card'],
    mode: 'subscription',
    customer: customerId,
    line_items: [
      {
        price: PRICE_ID,
        quantity,
      },
    ],
    subscription_data: {
      trial_period_days: TRIAL_DAYS,
      metadata: { orgId, userId },
    },
    success_url: `${config.frontendUrl}/onboarding?step=success`,
    cancel_url: `${config.frontendUrl}/settings/billing`,
    client_reference_id: orgId,
  });

  return session;
}

/**
 * Handles Stripe webhook events
 * Idempotent: uses event.id to prevent duplicate processing
 */
export async function handleStripeWebhook(req: any, res: express.Response) {
  const sig = req.headers['stripe-signature'];
  let event: Stripe.Event;

  try {
    event = stripe.webhooks.constructEvent(req.body, sig, config.stripeWebhookSecret);
  } catch (err: any) {
    console.error(`Webhook signature verification failed: ${err.message}`);
    return res.status(400).send(`Webhook Error: ${err.message}`);
  }

  // Log raw event for audit
  await supabaseAdminClient.from('app_2a05_audit_stripe_webhooks').upsert({
    event_id: event.id,
    event_type: event.type,
    status: 'received',
    response: null,
  });

  try {
    switch (event.type) {
      case 'invoice.paid':
        await handleInvoicePaid(event.data.object as Stripe.Invoice);
        break;
      case 'subscription.updated':
        await handleSubscriptionUpdated(event.data.object as Stripe.Subscription);
        break;
      case 'subscription.deleted':
        await handleSubscriptionDeleted(event.data.object as Stripe.Subscription);
        break;
      default:
        console.log(`Unhandled event type: ${event.type}`);
    }

    // Update audit log
    await supabaseAdminClient.from('app_2a05_audit_stripe_webhooks').update({
      status: 'processed',
      response: 'success',
    }).eq('event_id', event.id);

    res.json({ received: true });
  } catch (error: any) {
    console.error(`Error processing webhook ${event.id}:`, error);
    await supabaseAdminClient.from('app_2a05_audit_stripe_webhooks').update({
      status: 'failed',
      response: error.message,
    }).eq('event_id', event.id);

    res.status(500).json({ error: 'Webhook processing failed' });
  }
}

async function handleInvoicePaid(invoice: Stripe.Invoice) {
  const orgId = invoice.customer_reference_id;
  if (!orgId) return;

  const subscription = await stripe.subscriptions.retrieve(invoice.subscription as string);

  // Update organization status
  await supabaseAdminClient
    .from('app_2a05_organizations')
    .update({
      subscription_status: 'active',
      trial_ends_at: new Date(subscription.trial_end! * 1000).toISOString(),
    })
    .eq('id', orgId);

  auditLogger.log(null, orgId, 'SUBSCRIPTION_ACTIVATED', 'billing', 'invoice.paid', {
    subscriptionId: subscription.id,
    amount: invoice.amount_paid,
  });
}

async function handleSubscriptionUpdated(sub: Stripe.Subscription) {
  const orgId = sub.metadata.orgId;
  if (!orgId) return;

  // Verify latest status from Stripe API (source of truth)
  const freshSub = await stripe.subscriptions.retrieve(sub.id);
  const status = freshSub.status;

  await supabaseAdminClient
    .from('app_2a05_organizations')
    .update({
      subscription_status: status === 'active' ? 'active' : 'inactive',
      trial_ends_at: freshSub.trial_end ? new Date(freshSub.trial_end * 1000).toISOString() : null,
    })
    .eq('id', orgId);

  auditLogger.log(null, orgId, 'SUBSCRIPTION_UPDATED', 'billing', 'subscription.updated', {
    subscriptionId: sub.id,
    status,
    trialEnd: freshSub.trial_end,
  });
}

async function handleSubscriptionDeleted(sub: Stripe.Subscription) {
  const orgId = sub.metadata.orgId;
  if (!orgId) return;

  await supabaseAdminClient
    .from('app_2a05_organizations')
    .update({
      subscription_status: 'canceled',
    })
    .eq('id', orgId);

  auditLogger.log(null, orgId, 'SUBSCRIPTION_CANCELED', 'billing', 'subscription.deleted', {
    subscriptionId: sub.id,
  });
}