import express from 'express';
import { authMiddleware } from '../middleware/authMiddleware';
import { supabaseAdminClient } from '../services/supabaseAdminClient';
import { auditLogger } from '../services/auditLogger';
import { createSignedUrl } from '../services/storageService';

const router = express.Router();

/**
 * POST /api/payroll-export
 * Generate CSV export of payroll data with signed URL
 */
router.post('/', authMiddleware, async (req, res) => {
  const { startDate, endDate, locationId } = req.body;
  const userId = req.user?.id;

  if (!startDate || !endDate) {
    return res.status(400).json({ error: 'startDate and endDate are required' });
  }

  try {
    // Verify user has permission (owner or manager)
    const { data: profile, error: profileError } = await supabaseAdminClient
      .from('app_2a05_profiles')
      .select('org_id, role, location_ids')
      .eq('id', userId)
      .single();

    if (profileError || !profile) {
      return res.status(403).json({ error: 'Unauthorized' });
    }

    if (!['owner', 'manager'].includes(profile.role)) {
      return res.status(403).json({ error: 'Insufficient permissions' });
    }

    const orgId = profile.org_id;
    const allowedLocationIds = profile.location_ids;

    // Build query for shifts
    let shiftsQuery = supabaseAdminClient
      .from('app_2a05_shifts')
      .select(`
        *,
        staff:staff_id(name, email),
        location:location_id(name)
      `)
      .eq('org_id', orgId)
      .gte('date', startDate)
      .lte('date', endDate)
      .eq('status', 'scheduled')
      .order('date')
      .order('start_time');

    if (locationId) {
      if (!allowedLocationIds.includes(locationId)) {
        return res.status(403).json({ error: 'Access denied to location' });
      }
      shiftsQuery = shiftsQuery.eq('location_id', locationId);
    } else {
      shiftsQuery = shiftsQuery.in('location_id', allowedLocationIds);
    }

    const { data: shifts, error: shiftsError } = await shiftsQuery;

    if (shiftsError) throw shiftsError;

    // Generate CSV content
    const headers = ['Date', 'Location', 'Staff Name', 'Position', 'Start Time', 'End Time', 'Hours', 'Gross Pay'];
    const rows = shifts.map((shift) => {
      const start = new Date(`2000-01-01T${shift.start_time}`);
      const end = new Date(`2000-01-01T${shift.end_time}`);
      const durationMs = end.getTime() - start.getTime();
      const hours = durationMs / (1000 * 60 * 60);

      // Simple pay calculation - $15/hour
      const grossPay = hours * 15;

      return [
        shift.date,
        shift.location.name,
        shift.staff.name,
        shift.position,
        shift.start_time,
        shift.end_time,
        hours.toFixed(2),
        `$${grossPay.toFixed(2)}`,
      ];
    });

    const csvContent = [headers, ...rows].map((row) => row.join(',')).join('\n');
    const filename = `payroll-${startDate}-to-${endDate}-${Date.now()}.csv`;

    // Upload to storage and get signed URL
    const { signedUrl, error: uploadError } = await createSignedUrl(filename, csvContent);

    if (uploadError) throw uploadError;

    auditLogger.log(userId, orgId, 'PAYROLL_EXPORTED', 'payroll', null, {
      startDate,
      endDate,
      locationId,
      recordCount: shifts.length,
      filename,
    });

    return res.status(200).json({
      signedUrl,
      filename,
      recordCount: shifts.length,
      expiresAt: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
    });
  } catch (error: any) {
    console.error('Payroll export error:', error);
    return res.status(500).json({ error: 'Payroll export failed' });
  }
});

export default router;