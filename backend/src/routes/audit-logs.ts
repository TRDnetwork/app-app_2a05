import express from 'express';
import { authMiddleware } from '../middleware/authMiddleware';
import { supabaseAdminClient } from '../services/supabaseAdminClient';
import { auditLogger } from '../services/auditLogger';

const router = express.Router();

/**
 * GET /api/audit-logs?org_id=...&limit=50&offset=0
 * Paginated audit logs for organization
 */
router.get('/', authMiddleware, async (req, res) => {
  const { org_id, limit = 50, offset = 0, action, start_date, end_date } = req.query;
  const userId = req.user?.id;

  if (!org_id) {
    return res.status(400).json({ error: 'org_id is required' });
  }

  try {
    // Verify user has access to organization
    const { data: profile, error: profileError } = await supabaseAdminClient
      .from('app_2a05_profiles')
      .select('org_id, role')
      .eq('id', userId)
      .single();

    if (profileError || !profile) {
      return res.status(403).json({ error: 'Unauthorized' });
    }

    if (profile.org_id !== org_id) {
      return res.status(403).json({ error: 'Access denied to organization' });
    }

    // Only owners and managers can view audit logs
    if (!['owner', 'manager'].includes(profile.role)) {
      return res.status(403).json