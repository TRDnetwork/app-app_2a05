import express from 'express';
import { authMiddleware } from '../middleware/authMiddleware';
import { supabaseAdminClient } from '../services/supabaseAdminClient';
import { auditLogger } from '../services/auditLogger';

const router = express.Router();

/**
 * GET /api/shifts?location_id=...&date=...
 * List shifts for a location and date
 */
router.get('/', authMiddleware, async (req, res) => {
  const { location_id, date } = req.query;
  const userId = req.user?.id;

  if (!location_id || !date) {
    return res.status(400).json({ error: 'location_id and date are required' });
  }

  try {
    // Verify user has access to location
    const { data: profile, error: profileError } = await supabaseAdminClient
      .from('app_2a05_profiles')
      .select('org_id, location_ids')
      .eq('id', userId)
      .single();

    if (profileError || !profile) {
      return res.status(403).json({ error: 'Unauthorized' });
    }

    if (!profile.location_ids.includes(location_id as string)) {
      return res.status(403).json({ error: 'Access denied to location' });
    }

    const { data: shifts, error } = await supabaseAdminClient
      .from('app_2a05_shifts')
      .select(`
        *,
        staff:staff_id(name, avatar_url)
      `)
      .eq('location_id', location_id)
      .eq('date', date)
      .order('start_time');

    if (error) throw error;

    return res.status(200).json({ shifts });
  } catch (error: any) {
    console.error('Error fetching shifts:', error);
    return res.status(500).json({ error: 'Failed to fetch shifts' });
  }
});

/**
 * POST /api/shifts
 * Create a new shift
 */
router.post('/', authMiddleware, async (req, res) => {
  const { location_id, staff_id, date, start_time, end_time, position, status } = req.body;
  const userId = req.user?.id;

  if (!location_id || !date || !start_time || !end_time || !position) {
    return res.status(400).json({ error: 'Required fields missing' });
  }

  try {
    // Verify user has permission to create shifts (manager or owner)
    const { data: profile, error: profileError } = await supabaseAdminClient
      .from('app_2a05_profiles')
      .select('org_id, role, location_ids')
      .eq('id', userId)
      .single();

    if (profileError || !profile) {
      return res.status(403).json({ error: 'Unauthorized' });
    }

    if (!profile.location_ids.includes(location_id)) {
      return res.status(403).json({ error: 'Access denied to location' });
    }

    if (!['manager', 'owner'].includes(profile.role)) {
      return res.status(403).json({ error: 'Insufficient permissions' });
    }

    // Verify staff belongs to same org
    if (staff_id) {
      const { data: staff, error: staffError } = await supabaseAdminClient
        .from('app_2a05_profiles')
        .select('org_id')
        .eq('id', staff_id)
        .single();

      if (staffError || staff?.org_id !== profile.org_id) {
        return res.status(400).json({ error: 'Staff member not found in organization' });
      }
    }

    const { data: shift, error } = await supabaseAdminClient
      .from('app_2a05_shifts')
      .insert({
        location_id,
        staff_id,
        date,
        start_time,
        end_time,
        position,
        status: status || 'scheduled',
      })
      .select()
      .single();

    if (error) throw error;

    auditLogger.log(userId, profile.org_id, 'SHIFT_CREATED', 'shift', shift.id, {
      location_id,
      staff_id,
      date,
      position,
    });

    // Publish realtime event
    await supabaseAdminClient.from('app_2a05_shifts').upsert({
      id: shift.id,
      location_id,
      staff_id,
      date,
      start_time,
      end_time,
      position,
      status,
    });

    return res.status(201).json({ shift });
  } catch (error: any) {
    console.error('Error creating shift:', error);
    return res.status(500).json({ error: 'Failed to create shift' });
  }
});

/**
 * PATCH /api/shifts/:id
 * Update a shift
 */
router.patch('/:id', authMiddleware, async (req, res) => {
  const shiftId = req.params.id;
  const updates = req.body;
  const userId = req.user?.id;

  try {
    // Get existing shift and verify permissions
    const { data: shift, error: shiftError } = await supabaseAdminClient
      .from('app_2a05_shifts')
      .select('*, location:location_id(org_id)')
      .eq('id', shiftId)
      .single();

    if (shiftError || !shift) {
      return res.status(404).json({ error: 'Shift not found' });
    }

    const { data: profile, error: profileError } = await supabaseAdminClient
      .from('app_2a05_profiles')
      .select('org_id, role, location_ids')
      .eq('id', userId)
      .single();

    if (profileError || !profile) {
      return res.status(403).json({ error: 'Unauthorized' });
    }

    if (shift.location.org_id !== profile.org_id) {
      return res.status(403).json({ error: 'Access denied' });
    }

    if (!['manager', 'owner'].includes(profile.role)) {
      return res.status(403).json({ error: 'Insufficient permissions' });
    }

    // Verify staff belongs to same org if being assigned
    if (updates.staff_id) {
      const { data: staff, error: staffError } = await supabaseAdminClient
        .from('app_2a05_profiles')
        .select('org_id')
        .eq('id', updates.staff_id)
        .single();

      if (staffError || staff?.org_id !== profile.org_id) {
        return res.status(400).json({ error: 'Staff member not found in organization' });
      }
    }

    const { data: updatedShift, error } = await supabaseAdminClient
      .from('app_2a05_shifts')
      .update({ ...updates, updated_at: new Date().toISOString() })
      .eq('id', shiftId)
      .select()
      .single();

    if (error) throw error;

    auditLogger.log(userId, profile.org_id, 'SHIFT_UPDATED', 'shift', shiftId, {
      updates,
    });

    // Publish realtime event
    await supabaseAdminClient.from('app_2a05_shifts').upsert({
      id: updatedShift.id,
      location_id: updatedShift.location_id,
      staff_id: updatedShift.staff_id,
      date: updatedShift.date,
      start_time: updatedShift.start_time,
      end_time: updatedShift.end_time,
      position: updatedShift.position,
      status: updatedShift.status,
    });

    return res.status(200).json({ shift: updatedShift });
  } catch (error: any) {
    console.error('Error updating shift:', error);
    return res.status(500).json({ error: 'Failed to update shift' });
  }
});

/**
 * DELETE /api/shifts/:id
 * Delete a shift
 */
router.delete('/:id', authMiddleware, async (req, res) => {
  const shiftId = req.params.id;
  const userId = req.user?.id;

  try {
    // Get shift and verify permissions
    const { data: shift, error: shiftError } = await supabaseAdminClient
      .from('app_2a05_shifts')
      .select('*, location:location_id(org_id)')
      .eq('id', shiftId)
      .single();

    if (shiftError || !shift) {
      return res.status(404).json({ error: 'Shift not found' });
    }

    const { data: profile, error: profileError } = await supabaseAdminClient
      .from('app_2a05_profiles')
      .select('org_id, role')
      .eq('id', userId)
      .single();

    if (profileError || !profile) {
      return res.status(403).json({ error: 'Unauthorized' });
    }

    if (shift.location.org_id !== profile.org_id) {
      return res.status(403).json({ error: 'Access denied' });
    }

    if (!['manager', 'owner'].includes(profile.role)) {
      return res.status(403).json({ error: 'Insufficient permissions' });
    }

    const { error } = await supabaseAdminClient
      .from('app_2a05_shifts')
      .delete()
      .eq('id', shiftId);

    if (error) throw error;

    auditLogger.log(userId, profile.org_id, 'SHIFT_DELETED', 'shift', shiftId, {
      location_id: shift.location_id,
      staff_id: shift.staff_id,
      date: shift.date,
      position: shift.position,
    });

    // Publish realtime delete event
    await supabaseAdminClient.from('app_2a05_shifts').upsert({
      id: shiftId,
      deleted: true,
    });

    return res.status(200).json({ message: 'Shift deleted successfully' });
  } catch (error: any) {
    console.error('Error deleting shift:', error);
    return res.status(500).json({ error: 'Failed to delete shift' });
  }
});

export default router;