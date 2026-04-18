import { supabaseAdminClient } from './supabaseAdminClient';

export const auditLogger = {
  async log(
    userId: string | null,
    orgId: string | null,
    action: string,
    entity: string,
    entityId: string | null,
    details: Record<string, any> = {},
    ip?: string
  ) {
    try {
      await supabaseAdminClient.from('app_2a05_audit_logs').insert({
        user_id: userId,
        org_id: orgId,
        action,
        entity,
        entity_id: entityId,
        details,
        ip: ip || null,
      });
    } catch (error) {
      console.error('Audit log failed:', error);
    }
  },
};