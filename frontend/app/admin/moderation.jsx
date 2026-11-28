// ============================================================================
// MAYBEWE ADMIN MODERATION DASHBOARD (app/admin/moderation.jsx)
// Private, secure moderation desk for MaybeWe Trust & Safety Team.
// Features:
// - Status breakdown: New, Under Review, Action Required, Resolved, Dismissed
// - Detail inspection: Target user, reporter details (confidential), reasons, notes
// - Moderator actions: Review, Add Note, Warn, Restrict, Suspend, Ban, Dismiss, Resolve
// - Complete audit trail
// Zero TypeScript, Pure JavaScript/JSX
// ============================================================================

import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  Alert,
  TextInput,
  Modal,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FONTS, RADII, SHADOWS } from '../../lib/theme';
import { useAuth } from '../../lib/authContext';
import {
  fetchModerationReports,
  updateReportResolution,
  REPORT_STATUSES,
} from '../../lib/moderationService';

const STATUS_FILTERS = [
  { id: 'all', label: 'All Reports' },
  { id: 'new', label: 'New' },
  { id: 'under_review', label: 'Under Review' },
  { id: 'action_required', label: 'Action Required' },
  { id: 'resolved', label: 'Resolved' },
  { id: 'dismissed', label: 'Dismissed' },
];

export default function ModerationScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user, profile } = useAuth();

  const [activeStatus, setActiveStatus] = useState('all');
  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Detail inspection modal
  const [selectedReport, setSelectedReport] = useState(null);
  const [moderatorNotes, setModeratorNotes] = useState('');
  const [isUpdating, setIsUpdating] = useState(false);

  const moderatorId = user?.id || profile?.id || 'mod-admin-user';

  const loadReports = useCallback(async () => {
    try {
      const data = await fetchModerationReports(activeStatus);
      setReports(data);
    } catch (err) {
      console.warn('Error loading moderation reports:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [activeStatus]);

  useEffect(() => {
    loadReports();
  }, [loadReports]);

  const onRefresh = () => {
    setRefreshing(true);
    loadReports();
  };

  const handleAction = async (reportId, newStatus, action) => {
    setIsUpdating(true);
    try {
      await updateReportResolution({
        reportId,
        moderatorId,
        newStatus,
        action,
        notes: moderatorNotes,
      });

      Alert.alert('Action Executed', `Report marked as ${newStatus} (${action}).`);
      setSelectedReport(null);
      setModeratorNotes('');
      loadReports();
    } catch (err) {
      Alert.alert('Action Failed', err.message || 'Could not update report.');
    } finally {
      setIsUpdating(false);
    }
  };

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      {/* Top Header */}
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={() => router.back()}
          activeOpacity={0.8}
        >
          <Ionicons name="arrow-back" size={20} color="#0F172A" />
        </TouchableOpacity>
        <View style={styles.headerTitleWrap}>
          <Text style={styles.headerTitle}>Moderation & Safety Queue</Text>
          <Text style={styles.headerSubtitle}>Confidential Trust & Safety Desk</Text>
        </View>
        <View style={styles.badge}>
          <Text style={styles.badgeText}>{reports.length}</Text>
        </View>
      </View>

      {/* Horizontal Filter Tabs */}
      <View style={styles.filterBar}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
          {STATUS_FILTERS.map((f) => (
            <TouchableOpacity
              key={f.id}
              style={[styles.filterPill, activeStatus === f.id && styles.filterPillActive]}
              onPress={() => setActiveStatus(f.id)}
              activeOpacity={0.8}
            >
              <Text style={[styles.filterPillText, activeStatus === f.id && styles.filterPillTextActive]}>
                {f.label}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>

      {/* Reports List */}
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 24 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#0A84FF" />}
      >
        {loading ? (
          <View style={styles.centerBox}>
            <ActivityIndicator size="large" color="#0A84FF" />
            <Text style={styles.loadingText}>Loading safety reports...</Text>
          </View>
        ) : reports.length === 0 ? (
          <View style={styles.emptyCard}>
            <Ionicons name="shield-checkmark" size={44} color="#10B981" style={{ marginBottom: 10 }} />
            <Text style={styles.emptyTitle}>Queue Clear</Text>
            <Text style={styles.emptyDesc}>No reports requiring attention under this status filter.</Text>
          </View>
        ) : (
          reports.map((item) => {
            const statusColor =
              item.status === 'resolved'
                ? '#10B981'
                : item.status === 'dismissed'
                ? '#64748B'
                : item.status === 'action_required'
                ? '#EF4444'
                : '#D97706';

            return (
              <TouchableOpacity
                key={item.id}
                style={styles.reportCard}
                activeOpacity={0.85}
                onPress={() => {
                  setSelectedReport(item);
                  setModeratorNotes(item.moderator_notes || '');
                }}
              >
                <View style={styles.cardHeader}>
                  <View style={[styles.statusTag, { backgroundColor: `${statusColor}18` }]}>
                    <Text style={[styles.statusTagText, { color: statusColor }]}>
                      {(item.status || 'NEW').toUpperCase()}
                    </Text>
                  </View>
                  <Text style={styles.timestamp}>
                    {new Date(item.created_at).toLocaleDateString([], { month: 'short', day: 'numeric' })}
                  </Text>
                </View>

                <Text style={styles.cardReason}>
                  <Text style={{ fontWeight: '700' }}>Reason: </Text>
                  {item.reason}
                </Text>

                {item.details ? (
                  <Text style={styles.cardDetails} numberOfLines={2}>
                    "{item.details}"
                  </Text>
                ) : null}

                <View style={styles.cardMetaRow}>
                  <Text style={styles.metaLabel}>Reported: {item.reported_id || 'User'}</Text>
                  <Ionicons name="chevron-forward" size={16} color="#94A3B8" />
                </View>
              </TouchableOpacity>
            );
          })
        )}
      </ScrollView>

      {/* Detail & Action Modal */}
      {selectedReport && (
        <Modal visible={true} animationType="slide" transparent onRequestClose={() => setSelectedReport(null)}>
          <View style={styles.modalBackdrop}>
            <View style={styles.modalCard}>
              <View style={styles.modalHeader}>
                <View>
                  <Text style={styles.modalTitle}>Report Review</Text>
                  <Text style={styles.modalSubtitle}>ID: {selectedReport.id}</Text>
                </View>
                <TouchableOpacity onPress={() => setSelectedReport(null)} style={styles.modalCloseBtn}>
                  <Ionicons name="close" size={20} color="#64748B" />
                </TouchableOpacity>
              </View>

              <ScrollView style={{ padding: 20 }}>
                <View style={styles.infoRow}>
                  <Text style={styles.infoKey}>Reported User ID:</Text>
                  <Text style={styles.infoVal}>{selectedReport.reported_id}</Text>
                </View>

                <View style={styles.infoRow}>
                  <Text style={styles.infoKey}>Reporter ID (Confidential):</Text>
                  <Text style={styles.infoVal}>{selectedReport.reporter_id}</Text>
                </View>

                <View style={styles.infoRow}>
                  <Text style={styles.infoKey}>Violation Reason:</Text>
                  <Text style={[styles.infoVal, { fontWeight: '700', color: '#EF4444' }]}>
                    {selectedReport.reason}
                  </Text>
                </View>

                {selectedReport.details ? (
                  <View style={styles.infoBox}>
                    <Text style={styles.infoBoxLabel}>Reporter Narrative:</Text>
                    <Text style={styles.infoBoxText}>{selectedReport.details}</Text>
                  </View>
                ) : null}

                {/* Moderator Notes */}
                <Text style={[styles.sectionLabel, { marginTop: 16 }]}>Moderator Private Notes</Text>
                <TextInput
                  style={styles.notesInput}
                  value={moderatorNotes}
                  onChangeText={setModeratorNotes}
                  placeholder="Record investigation notes, warning issued, or ban reason..."
                  placeholderTextColor="#94A3B8"
                  multiline
                  numberOfLines={3}
                />

                {/* Actions */}
                <Text style={[styles.sectionLabel, { marginTop: 16 }]}>Take Moderator Action</Text>
                <View style={styles.actionButtonsCol}>
                  <TouchableOpacity
                    style={[styles.actionBtn, { backgroundColor: '#0A84FF' }]}
                    onPress={() => handleAction(selectedReport.id, 'under_review', 'investigating')}
                    disabled={isUpdating}
                  >
                    <Ionicons name="search" size={16} color="#FFFFFF" style={{ marginRight: 6 }} />
                    <Text style={styles.actionBtnText}>Mark Under Review</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.actionBtn, { backgroundColor: '#F59E0B' }]}
                    onPress={() => handleAction(selectedReport.id, 'action_required', 'warn')}
                    disabled={isUpdating}
                  >
                    <Ionicons name="warning" size={16} color="#FFFFFF" style={{ marginRight: 6 }} />
                    <Text style={styles.actionBtnText}>Issue Warning to User</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.actionBtn, { backgroundColor: '#EF4444' }]}
                    onPress={() => handleAction(selectedReport.id, 'resolved', 'restrict_or_ban')}
                    disabled={isUpdating}
                  >
                    <Ionicons name="ban" size={16} color="#FFFFFF" style={{ marginRight: 6 }} />
                    <Text style={styles.actionBtnText}>Restrict or Suspend Account</Text>
                  </TouchableOpacity>

                  <View style={{ flexDirection: 'row', gap: 10, marginTop: 4 }}>
                    <TouchableOpacity
                      style={[styles.actionBtnHalf, { backgroundColor: '#10B981' }]}
                      onPress={() => handleAction(selectedReport.id, 'resolved', 'resolve_no_fault')}
                      disabled={isUpdating}
                    >
                      <Ionicons name="checkmark-done" size={16} color="#FFFFFF" style={{ marginRight: 6 }} />
                      <Text style={styles.actionBtnText}>Resolve</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[styles.actionBtnHalf, { backgroundColor: '#64748B' }]}
                      onPress={() => handleAction(selectedReport.id, 'dismissed', 'dismiss_unfounded')}
                      disabled={isUpdating}
                    >
                      <Ionicons name="close-circle" size={16} color="#FFFFFF" style={{ marginRight: 6 }} />
                      <Text style={styles.actionBtnText}>Dismiss</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              </ScrollView>
            </View>
          </View>
        </Modal>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  headerTitleWrap: {
    flex: 1,
  },
  headerTitle: {
    fontSize: 16,
    fontFamily: FONTS.bold,
    fontWeight: '700',
    color: '#0F172A',
  },
  headerSubtitle: {
    fontSize: 11.5,
    fontFamily: FONTS.regular,
    color: '#64748B',
  },
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  badgeText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0A84FF',
  },
  filterBar: {
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  filterRow: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 8,
  },
  filterPill: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: '#F1F5F9',
  },
  filterPillActive: {
    backgroundColor: '#0A84FF',
  },
  filterPillText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#64748B',
  },
  filterPillTextActive: {
    color: '#FFFFFF',
  },
  scroll: {
    flex: 1,
  },
  centerBox: {
    paddingVertical: 60,
    alignItems: 'center',
  },
  loadingText: {
    marginTop: 12,
    fontSize: 13,
    color: '#64748B',
  },
  emptyCard: {
    padding: 36,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginTop: 20,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 4,
  },
  emptyDesc: {
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
  },
  reportCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    ...Platform.select({
      web: { boxShadow: '0 2px 6px rgba(0,0,0,0.04)' },
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.05, shadowRadius: 3 },
      android: { elevation: 1 },
    }),
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  statusTag: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  statusTagText: {
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  timestamp: {
    fontSize: 11,
    color: '#94A3B8',
  },
  cardReason: {
    fontSize: 13.5,
    color: '#0F172A',
    marginBottom: 6,
  },
  cardDetails: {
    fontSize: 12.5,
    color: '#64748B',
    fontStyle: 'italic',
    marginBottom: 10,
    backgroundColor: '#F8FAFC',
    padding: 8,
    borderRadius: 8,
  },
  cardMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  metaLabel: {
    fontSize: 11.5,
    color: '#64748B',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    maxHeight: '90%',
    paddingBottom: 24,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 20,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#0F172A',
  },
  modalSubtitle: {
    fontSize: 11.5,
    color: '#64748B',
  },
  modalCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#F8FAFC',
  },
  infoKey: {
    fontSize: 12.5,
    color: '#64748B',
  },
  infoVal: {
    fontSize: 12.5,
    color: '#0F172A',
  },
  infoBox: {
    backgroundColor: '#F8FAFC',
    padding: 12,
    borderRadius: 12,
    marginTop: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  infoBoxLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#475569',
    marginBottom: 4,
  },
  infoBoxText: {
    fontSize: 13,
    color: '#0F172A',
    lineHeight: 18,
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: '#475569',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 8,
  },
  notesInput: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    padding: 12,
    fontSize: 13,
    color: '#0F172A',
    minHeight: 70,
    textAlignVertical: 'top',
  },
  actionButtonsCol: {
    gap: 8,
    marginTop: 8,
    marginBottom: 20,
  },
  actionBtn: {
    height: 44,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionBtnHalf: {
    flex: 1,
    height: 44,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionBtnText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
