import express from 'express';
import { authMiddleware } from '../middleware/authMiddleware';
import { supabaseAdminClient } from '../services/supabaseAdminClient';
import { auditLogger } from '../services/auditLogger';
import { sendEmailNotification } from '../services/resendService';

const router = express.Router();

/**
 * POST /api/shift-swaps
 * Request a shift swap
 */
router.post('/', authMiddleware, async (req, res) => {
  const { shift_id, swap_with_staff_id, reason } = req.body;
  const requestedBy = req.user?.id;

  if (!shift_id || !reason) {
    return res.status(400).json({ error: 'shift_id and reason are required' });
  }

  try {
    // Verify the shift exists and belongs to the requester
    const { data: shift, error: shiftError } = await supabaseAdminClient
      .from('app_2a05_shifts')
      .select('*, location:location_id(org_id)')
      .eq('id', shift_id)
      .single();

    if (shiftError || !shift) {
      return res.status(404).json({ error: 'Shift not found' });
    }

    if (shift.staff_id !== requestedBy) {
      return res.status(403).json({ error: 'You can only request swaps for your own shifts' });
    }

    // Verify requester belongs to the same org
    const { data: profile, error: profileError } = await supabaseAdminClient
      .from('app_2a05_profiles')
      .select('org_id, location_ids')
      .eq('id', requestedBy)
      .single();

    if (profileError || !profile) {
      return res.status(403).json({ error: 'Unauthorized' });
    }

    if (shift.location.org_id !== profile.org_id) {
      return res.status(403).json({ error: 'Access denied' });
    }

    // Verify swap_with_staff_id belongs to same org and location if provided
    if (swap_with_staff_id) {
      const { data: targetStaff, error: staffError } = await supabaseAdminClient
        .from('app_2a05_profiles')
        .select('org_id, location_ids')
        .eq('id', swap_with_staff_id)
        .single();

      if (staffError || !targetStaff) {
        return res.status(400).json({ error: 'Target staff member not found' });
      }

      if (targetStaff.org_id !== profile.org_id) {
        return res.status(403).json({ error: 'Target staff member not in same organization' });
      }

      if (!targetStaff.location_ids.includes(shift.location_id)) {
        return res.status(403).json({ error: 'Target staff member not assigned to this location' });
      }
    }

    const { data: swap, error } = await supabaseAdminClient
      .from('app_2a05_shift_swaps')
      .insert({
        requested_by: requestedBy,
        swap_with_staff_id,
        shift_id,
        reason,
        status: 'pending',
      })
      .select(`
        *,
        requested_by_user:requested_by(name, email),
        shift:shift_id(*, staff:staff_id(name)),
        swap_with:swap_with_staff_id(name, email)
      `)
      .single();

    if (error) throw error;

    auditLogger.log(requestedBy, profile.org_id, 'SWAP_REQUESTED', 'shift_swap', swap.id, {
      shift_id,
      swap_with_staff_id,
      reason,
    });

    // Notify managers about the pending swap
    const { data: managers, error: managersError } = await supabaseAdminClient
      .from('app_2a05_profiles')
      .select('id, email, name')
      .eq('org_id', profile.org_id)
      .in('role', ['manager', 'owner']);

    if (managersError) throw managersError;

    await Promise.all(
      managers.map((manager) =>
        sendEmailNotification({
          to: manager.email,
          subject: 'New Shift Swap Request',
          template: 'swap_request',
          data: {
            managerName: manager.name,
            requesterName: swap.requested_by_user.name,
            shiftDate: swap.shift.date,
            shiftPosition: swap.shift.position,
            shiftTime: `${swap.shift.start_time} - ${swap.shift.end_time}`,
            reason: swap.reason,
            actionUrl: `${process.env.FRONTEND_URL}/swap-approvals/${swap.id}`,
          },
        })
      )
    );

    return res.status(201).json({ swap });
  } catch (error: any) {
    console.error('Error requesting shift swap:', error);
    return res.status(500).json({ error: 'Failed to request shift swap' });
  }
});

/**
 * PATCH /api/shift-swaps/:id
 * Approve or reject a shift swap
 */
router.patch('/:id', authMiddleware, async (req, res) => {
  const swapId = req.params.id;
  const { status } = req.body;
  const userId = req.user?.id;

  if (!status || !['approved', 'rejected', 'canceled'].includes(status)) {
    return res.status(400).json({ error: 'Valid status is required' });
  }

  try {
    // Get swap request and verify permissions
    const { data: swap, error: swapError } = await supabaseAdminClient
      .from('app_2a05_shift_swaps')
      .select('*, shift:shift_id(*, location:location_id(org_id))')
      .eq('id', swapId)
      .single();

    if (swapError || !swap) {
      return res.status(404).json({ error: 'Swap request not found' });
    }

    const { data: profile, error: profileError } = await supabaseAdminClient
      .from('app_2a05_profiles')
      .select('org_id, role')
      .eq('id', userId)
      .single();

    if (profileError || !profile) {
      return res.status(403).json({ error: 'Unauthorized' });
    }

    // Only managers/owners can approve/reject, requester can cancel
    if (status === 'canceled') {
      if (swap.requested_by !== userId) {
        return res.status(403).json({ error: 'Only the requester can cancel' });
      }
    } else {
      if (!['manager', 'owner'].includes(profile.role)) {
        return res.status(403).json({ error: 'Only managers can approve or reject' });
      }
      if (swap.shift.location.org_id !== profile.org_id) {
        return res.status(403).json({ error: 'Access denied' });
      }
    }

    const { data: updatedSwap, error } = await supabaseAdminClient
      .from('app_2a05_shift_swaps')
      .update({ status, updated_at: new Date().toISOString() })
      .eq('id', swapId)
      .select(`
        *,
        requested_by_user:requested_by(name, email),
        shift:shift_id(*, staff:staff_id(name)),
        swap_with:swap_with_staff_id(name, email)
      `)
      .single();

    if (error) throw error;

    auditLogger.log(userId, profile.org_id, `SWAP_${status.toUpperCase()}`, 'shift_swap', swapId, {
      status,
      shift_id: swap.shift_id,
    });

    // If approved, update the shift assignment
    if (status === 'approved' && updatedSwap.swap_with_staff_id) {
      const { error: shiftError } = await supabaseAdminClient
        .from('app_2a05_shifts')
        .update({ staff_id: updatedSwap.swap_with_staff_id })
        .eq('id', updatedSwap.shift_id);

      if (shiftError) throw shiftError;

      auditLogger.log(userId, profile.org_id, 'SHIFT_REASSIGNED', 'shift', updatedSwap.shift_id, {
        from: swap.shift.staff_id,
        to: updatedSwap.swap_with_staff_id,
      });

      // Notify both staff members
      await Promise.all([
        sendEmailNotification({
          to: updatedSwap.requested_by_user.email,
          subject: 'Shift Swap Approved',
          template: 'swap_approved',
          data: {
            staffName: updatedSwap.requested_by_user.name,
            shiftDate: updatedSwap.shift.date,
            shiftPosition: updatedSwap.shift.position,
            shiftTime: `${updatedSwap.shift.start_time} - ${updatedSwap.shift.end_time}`,
            newStaffName: updatedSwap.swap_with?.name,
          },
        }),
        sendEmailNotification({
          to: updatedSwap.swap_with?.email!,
          subject: 'Shift Assignment Updated',
          template: 'shift_assigned',
          data: {
            staffName: updatedSwap.swap_with?.name,
            shiftDate: updatedSwap.shift.date,
            shiftPosition: updatedSwap.shift.position,
            shiftTime: `${updatedSwap.shift.start_time} - ${updatedSwap.shift.end_time}`,
            locationName: updatedSwap.shift.location.name,
          },
        }),
      ]);
    } else if (status === 'rejected') {
      // Notify requester
      await sendEmailNotification({
        to: updatedSwap.requested_by_user.email,
        subject: 'Shift Swap Request Rejected',
        template: 'swap_rejected',
        data: {
          staffName: updatedSwap.requested_by_user.name,
          shiftDate: updatedSwap.shift.date,
          shiftPosition: updatedSwap.shift.position,
          shiftTime: `${updatedSwap.shift.start_time} - ${updatedSwap.shift.end_time}`,
        },
      });
    }

    // Publish realtime event
    await supabaseAdminClient.from('app_2a05_shift_swaps').upsert({
      id: updatedSwap.id,
      status: updatedSwap.status,
      updated_at: updatedSwap.updated_at,
    });

    return res.status(200).json({ swap: updatedSwap });
  } catch (error: any) {
    console.error('Error updating shift swap:', error);
    return res.status(500).json({ error: 'Failed to update shift swap' });
  }
});

export default router;