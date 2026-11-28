// ============================================================================
// MAYBEWE MODERATION SERVICE (lib/moderationService.js)
// Private moderation and trust management service for MaybeWe operations team.
// Dual-mode: Supports Supabase reports & audit logs with local AsyncStorage fallback.
// Enforces confidentiality: reported users never see reporter info.
// Zero TypeScript, Pure JavaScript
// ============================================================================

import AsyncStorage from './safeStorage.js';
import { supabase, isSupabaseConfigured } from './supabaseClient.js';

const REPORTS_STORAGE_KEY = '@maybewe_safety_reports_v1';
const MOD_AUDIT_STORAGE_KEY = '@maybewe_moderation_audit_v1';

export const REPORT_STATUSES = Object.freeze({
  NEW: 'new',
  UNDER_REVIEW: 'under_review',
  ACTION_REQUIRED: 'action_required',
  RESOLVED: 'resolved',
  DISMISSED: 'dismissed',
});

/**
 * Fetch all moderation reports (for admin/moderator dashboard)
 */
export async function fetchModerationReports(filterStatus = 'all') {
  let reports = [];

  if (isSupabaseConfigured) {
    try {
      let query = supabase
        .from('reports')
        .select('*')
        .order('created_at', { ascending: false });

      if (filterStatus && filterStatus !== 'all') {
        query = query.eq('status', filterStatus);
      }

      const { data, error } = await query;
      if (!error && Array.isArray(data)) {
        reports = data;
      }
    } catch (err) {
      console.warn('fetchModerationReports Supabase fallback:', err);
    }
  }

  // Supplement or fallback from local storage
  try {
    const raw = await AsyncStorage.getItem(REPORTS_STORAGE_KEY);
    const local = raw ? JSON.parse(raw) : [];
    if (Array.isArray(local) && local.length > 0) {
      const seenIds = new Set(reports.map((r) => r.id));
      for (const item of local) {
        if (!seenIds.has(item.id)) {
          reports.push(item);
          seenIds.add(item.id);
        }
      }
    }
  } catch {}

  // Filter in-memory if needed
  if (filterStatus && filterStatus !== 'all') {
    reports = reports.filter((r) => {
      const s = r.status || 'new';
      if (filterStatus === 'pending' || filterStatus === 'new') {
        return s === 'pending' || s === 'new';
      }
      return s === filterStatus;
    });
  }

  return reports.sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));
}

/**
 * Update report status and log moderation action
 */
export async function updateReportResolution({
  reportId,
  moderatorId,
  newStatus,
  action, // 'warn' | 'restrict' | 'ban' | 'dismiss' | 'resolve'
  notes = '',
}) {
  if (!reportId) throw new Error('Report ID required');
  const timestamp = new Date().toISOString();

  // 1. Update in local storage
  try {
    const raw = await AsyncStorage.getItem(REPORTS_STORAGE_KEY);
    let local = raw ? JSON.parse(raw) : [];
    local = local.map((r) => {
      if (r.id === reportId) {
        return {
          ...r,
          status: newStatus,
          assigned_moderator_id: moderatorId,
          moderator_notes: notes,
          resolution_action: action,
          updated_at: timestamp,
        };
      }
      return r;
    });
    await AsyncStorage.setItem(REPORTS_STORAGE_KEY, JSON.stringify(local));

    // Audit log
    const auditRaw = await AsyncStorage.getItem(MOD_AUDIT_STORAGE_KEY);
    const audits = auditRaw ? JSON.parse(auditRaw) : [];
    audits.unshift({
      id: `audit-${Date.now()}`,
      report_id: reportId,
      moderator_id: moderatorId,
      action,
      notes,
      created_at: timestamp,
    });
    await AsyncStorage.setItem(MOD_AUDIT_STORAGE_KEY, JSON.stringify(audits));
  } catch {}

  // 2. Update in Supabase
  if (isSupabaseConfigured) {
    try {
      await supabase
        .from('reports')
        .update({
          status: newStatus,
          assigned_moderator_id: moderatorId,
          moderator_notes: notes,
          resolution_action: action,
          updated_at: timestamp,
        })
        .eq('id', reportId);

      await supabase.from('moderation_audit_logs').insert([
        {
          report_id: reportId,
          moderator_id: moderatorId,
          action,
          notes,
          created_at: timestamp,
        },
      ]);
    } catch (err) {
      console.warn('updateReportResolution Supabase fallback:', err);
    }
  }

  return { success: true };
}

export default {
  REPORT_STATUSES,
  fetchModerationReports,
  updateReportResolution,
};
