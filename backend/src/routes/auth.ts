import express from 'express';
import { config } from '../config';
import { supabaseAdminClient } from '../services/supabaseAdminClient';
import { auditLogger } from '../services/auditLogger';

const router = express.Router();

/**
 * POST /api/auth/register
 * Register a new organization and user with magic link
 */
router.post('/register', async (req, res) => {
  const { email, orgName, locationName, timezone } = req.body;

  if (!email || !orgName || !locationName) {
    return res.status(400).json({ error: 'Email, orgName, and locationName are required' });
  }

  try {
    // Check if user already exists
    const { data: existingUser } = await supabaseAdminClient
      .from('app_2a05_profiles')
      .select('id')
      .eq('email', email)
      .single();

    if (existingUser) {
      return res.status(409).json({ error: 'User with this email already exists' });
    }

    // Create organization
    const { data: org, error: orgError } = await supabaseAdminClient
      .from('app_2a05_organizations')
      .insert({
        name: orgName,
        subscription_status: 'trialing',
        trial_ends_at: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString(),
      })
      .select()
      .single();

    if (orgError) throw orgError;

    // Create location
    const { data: location, error: locationError } = await supabaseAdminClient
      .from('app_2a05_locations')
      .insert({
        org_id: org.id,
        name: locationName,
        timezone: timezone || 'UTC',
      })
      .select()
      .single();

    if (locationError) throw locationError;

    // Create owner profile
    const { data: authUser, error: authError } = await supabaseAdminClient.auth.admin.createUser({
      email,
      email_confirm: true,
      user_metadata: { org_id: org.id, role: 'owner' },
    });

    if (authError) throw authError;

    const { data: profile, error: profileError } = await supabaseAdminClient
      .from('app_2a05_profiles')
      .insert({
        id: authUser.user.id,
        org_id: org.id,
        email,
        name: email.split('@')[0],
        role: 'owner',
        location_ids: [location.id],
      })
      .select()
      .single();

    if (profileError) throw profileError;

    // Send magic link
    const { error: magicLinkError } = await supabaseAdminClient.auth.admin.inviteUserByEmail(email);

    if (magicLinkError) throw magicLinkError;

    auditLogger.log(profile.id, org.id, 'ORG_REGISTERED', 'auth', org.id, {
      email,
      orgName,
      locationName,
    });

    return res.status(201).json({
      message: 'Organization created successfully. Check your email for the magic link.',
      orgId: org.id,
      userId: profile.id,
    });
  } catch (error: any) {
    console.error('Registration error:', error);
    return res.status(500).json({ error: 'Registration failed' });
  }
});

/**
 * POST /api/auth/login-magic
 * Validate magic link token and return JWT
 */
router.post('/login-magic', async (req, res) => {
  const { email, token } = req.body;

  if (!email || !token) {
    return res.status(400).json({ error: 'Email and token are required' });
  }

  try {
    const { data, error } = await supabaseAdminClient.auth.verifyOtp({
      email,
      token,
      type: 'email',
    });

    if (error) throw error;

    auditLogger.log(data.user.id, data.user.user_metadata.org_id, 'LOGIN_SUCCESS', 'auth', data.user.id, {
      method: 'magic-link',
    });

    return res.status(200).json({
      token: data.session.access_token,
      user: data.user,
    });
  } catch (error: any) {
    console.error('Magic link validation error:', error);
    return res.status(401).json({ error: 'Invalid or expired magic link' });
  }
});

/**
 * GET /api/auth/me
 * Get current user and organization context
 */
router.get('/me', async (req, res) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Missing or invalid Authorization header' });
  }

  const token = authHeader.split(' ')[1];

  try {
    const { data: authData, error: authError } = await supabaseAdminClient.auth.getUser(token);

    if (authError || !authData.user) {
      return res.status(401).json({ error: 'Invalid or expired token' });
    }

    const user = authData.user;

    // Get profile with org context
    const { data: profile, error: profileError } = await supabaseAdminClient
      .from('app_2a05_profiles')
      .select('*, org:org_id(name, subscription_status, trial_ends_at)')
      .eq('id', user.id)
      .single();

    if (profileError) throw profileError;

    return res.status(200).json({
      user: {
        id: user.id,
        email: user.email,
        app_metadata: user.app_metadata,
        user_metadata: user.user_metadata,
      },
      profile,
    });
  } catch (error: any) {
    console.error('Error fetching user profile:', error);
    return res.status(500).json({ error: 'Failed to fetch user data' });
  }
});

/**
 * POST /api/auth/logout
 * Revoke user session
 */
router.post('/logout', async (req, res) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Missing or invalid Authorization header' });
  }

  const token = authHeader.split(' ')[1];

  try {
    const { error } = await supabaseAdminClient.auth.admin.signOut(token);

    if (error) throw error;

    return res.status(200).json({ message: 'Logged out successfully' });
  } catch (error: any) {
    console.error('Logout error:', error);
    return res.status(500).json({ error: 'Logout failed' });
  }
});

export default router;