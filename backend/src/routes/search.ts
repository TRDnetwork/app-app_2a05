import express from 'express';
import { authMiddleware } from '../middleware/authMiddleware';
import { supabaseAdminClient } from '../services/supabaseAdminClient';
import { auditLogger } from '../services/auditLogger';

const router = express.Router();

/**
 * GET /api/search?q=...
 * Full-text search across shifts and staff
 */
router.get('/', authMiddleware, async (req, res) => {
  const { q, location_id, date } = req.query;
  const userId = req.user?.id;

  if (!q || q.toString().length < 2) {
    return res.status(400).json({ error: 'Search query must be at least 2 characters' });
  }

  try {
    // Verify user has access to organization
    const { data: profile, error: profileError } = await supabaseAdminClient
      .from('app_2a05_profiles')
      .select('org_id, location_ids')
      .eq('id', userId)
      .single();

    if (profileError || !profile) {
      return res.status(403).json({ error: 'Unauthorized' });
    }

    const orgId = profile.org_id;
    const userLocationIds = profile.location_ids;

    // Build base query for shifts
    let shiftQuery = supabaseAdminClient
      .from('app_2a05_shifts')
      .select(`
        *,
        staff:staff_id(name, avatar_url),
        location:location_id(name)
      `)
      .textSearch('search_vector', `'${q}'`, { type: 'websearch' })
      .in('location_id', userLocationIds);

    // Apply filters if provided
    if (location_id) {
      if (!userLocationIds.includes(location_id as string)) {
        return res.status(403).json({ error: 'Access denied to location' });
      }
      shiftQuery = shiftQuery.eq('location_id', location_id);
    }

    if (date) {
      shiftQuery = shiftQuery.eq('date', date);
    }

    // Execute shift search
    const { data: shifts, error: shiftsError } = await shiftQuery;

    if (shiftsError) throw shiftsError;

    // Search staff by name
    const { data: staff, error: staffError } = await supabaseAdminClient
      .from('app_2a05_profiles')
      .select('id, name, email, role, avatar_url, location_ids')
      .textSearch('name', `'${q}'`, { type: 'websearch' })
      .eq('org_id', orgId)
      .in('id', userLocationIds)
      .limit(10);

    if (staffError) throw staffError;

    // Filter staff to only those in user's locations
    const filteredStaff = staff.filter((s) =>
      s.location_ids.some((lid: string) => userLocationIds.includes(lid))
    );

    auditLogger.log(userId, orgId, 'SEARCH_PERFORMED', 'search', null, {
      query: q,
      results: {
        shifts: shifts.length,
        staff: filteredStaff.length,
      },
      filters: { location_id, date },
    });

    return res.status(200).json({
      shifts,
      staff: filteredStaff,
    });
  } catch (error: any) {
    console.error('Search error:', error);
    return res.status(500).json({ error: 'Search failed' });
  }
});

export default router;