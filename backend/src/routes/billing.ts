import express from 'express';
import { createCheckoutSession, handleStripeWebhook } from '../services/stripeService';
import { authMiddleware } from '../middleware/authMiddleware';
import { supabaseAdminClient } from '../services/supabaseAdminClient';
import { auditLogger } from '../services/auditLogger';

const router = express.Router();

/**
 * POST /api/billing/create-checkout
 * Creates a Stripe Checkout Session for the organization
 * Requires authenticated user with owner role
 */
router.post('/create-checkout', authMiddleware, async (req, res) => {
  try {
    const { orgId } = req.body;
    const userId = req.user?.id;

    if (!orgId || !userId) {
      return res.status(400).json({ error: 'Missing orgId or userId' });
    }

    // Verify user is owner of the org
    const { data: profile, error: profileError } = await supabaseAdminClient
      .from('app_2a05_profiles')
      .select('role')
      .eq('id', userId)
      .eq('org_id', orgId)
      .single();

    if (profileError || profile?.role !== 'owner') {
      auditLogger.log(userId, orgId, 'ACCESS_DENIED', 'billing', 'create-checkout', {
        reason: 'User not owner',
      });
      return res.status(403).json({ error: 'Only owners can manage billing' });
    }

    const session = await createCheckoutSession(orgId, userId);

    auditLogger.log(userId, orgId, 'CHECKOUT_SESSION_CREATED', 'billing', 'create-checkout', {
      sessionId: session.id,
    });

    return res.status(200).json({ sessionId: session.id, url: session.url });
  } catch (error: any) {
    console.error('Error creating checkout session:', error);
    return res.status(500).json({ error: 'Failed to create checkout session' });
  }
});

/**
 * POST /api/billing/webhooks/stripe
 * Handles Stripe webhook events (idempotent)
 */
router.post('/webhooks/stripe', express.raw({ type: 'application/json' }), handleStripeWebhook);

export default router;