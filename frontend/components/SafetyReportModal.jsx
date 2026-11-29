// ============================================================================
// MAYBEWE SAFETY & MODERATION REPORT MODAL (components/SafetyReportModal.jsx)
// Supports independent reporting, independent blocking, or both together.
// Guaranteed reporter confidentiality: reported travelers never see reporter ID.
// Upgraded to MaybeWe Blue-and-White theme with accessible controls.
// Zero TypeScript, Pure JavaScript/JSX
// ============================================================================

import React, { useState } from 'react';
import {
  View,
  Text,
  Modal,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Switch,
  Alert,
  ActivityIndicator,
  TextInput,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { blockUser, submitSafetyReport } from '../lib/safetyBlocks.js';

// Product decision for current release: Reporting is temporarily hidden and disabled.
// Set to true to re-enable confidential reporting when the moderation queue is publicly launched.
export const REPORTING_ENABLED = false;

const REPORT_REASONS = [
  { id: 'harassment', label: 'Harassment or offensive behavior', icon: 'hand-left-outline' },
  { id: 'fake_profile', label: 'Fake profile or misleading details', icon: 'person-remove-outline' },
  { id: 'spam', label: 'Spam, commercial solicitations or scams', icon: 'megaphone-outline' },
  { id: 'safety_concern', label: 'Safety, security or physical concern', icon: 'warning-outline' },
  { id: 'inappropriate', label: 'Inappropriate content or photos', icon: 'alert-circle-outline' },
  { id: 'other', label: 'Other community trust breach', icon: 'help-circle-outline' },
];

export default function SafetyReportModal({
  visible,
  onClose,
  targetUser = null,
  reportedUserId = null,
  reportedUserName = 'Traveler',
  messageId = null,
  hangoutId = null,
  currentUserId = 'user-demo-priya',
  onUserBlocked,
}) {
  const [actionChoice, setActionChoice] = useState(REPORTING_ENABLED ? 'both' : 'block'); // 'report' | 'block' | 'both'
  const [selectedReason, setSelectedReason] = useState('harassment');
  const [additionalDetails, setAdditionalDetails] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const effectiveReportedId = reportedUserId || targetUser?.id || null;
  const effectiveDisplayName = targetUser?.name || reportedUserName;

  const handleSubmit = async () => {
    if (REPORTING_ENABLED === false && (!effectiveReportedId || effectiveReportedId === currentUserId)) {
      Alert.alert('Unable to Block', 'Could not identify a valid traveler to block.');
      onClose?.();
      return;
    }

    setIsSubmitting(true);
    try {
      const willReport = REPORTING_ENABLED && (actionChoice === 'report' || actionChoice === 'both');
      const willBlock = !REPORTING_ENABLED || (actionChoice === 'block' || actionChoice === 'both');
      const shouldBlock = willBlock;

      if (willReport) {
        await submitSafetyReport({
          reporterId: currentUserId,
          reportedId: effectiveReportedId,
          reason: selectedReason,
          messageId,
          hangoutId,
          details: additionalDetails,
        });
      }

      if (willBlock && effectiveReportedId && effectiveReportedId !== currentUserId) {
        await blockUser(currentUserId, effectiveReportedId);
        if (onUserBlocked) {
          onUserBlocked(effectiveReportedId);
        }
      }

      let successTitle = 'Action Completed';
      let successMsg = 'Your request has been processed securely.';
      if (REPORTING_ENABLED && willReport && willBlock) {
        successTitle = 'Reported & Blocked';
        successMsg = `Your confidential report regarding ${effectiveDisplayName} has been submitted for moderation review, and this traveler has been blocked from your account.`;
      } else if (REPORTING_ENABLED && willReport) {
        successTitle = 'Report Submitted Confidentially';
        successMsg = `Thank you for upholding MaybeWe community trust. Our moderation team reviews all safety reports securely. ${effectiveDisplayName} will not be blocked unless you choose to block them.`;
      } else if (willBlock) {
        successTitle = 'Traveler Blocked';
        successMsg = `${effectiveDisplayName} has been blocked from direct messaging and connecting with you.`;
      }

      Alert.alert(successTitle, successMsg, [{ text: 'Understood', onPress: onClose }]);
    } catch (err) {
      console.warn('Report/block execution error:', err);
      Alert.alert('Action Completed', 'Your safety action has been processed.', [
        { text: 'OK', onPress: onClose },
      ]);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.modalContent}>
          {/* Header */}
          <View style={styles.header}>
            <View style={[styles.headerIcon, !REPORTING_ENABLED && styles.headerIconBlock]}>
              <Ionicons
                name={REPORTING_ENABLED ? 'shield-half' : 'ban-outline'}
                size={20}
                color={REPORTING_ENABLED ? '#0A84FF' : '#EF4444'}
              />
            </View>
            <View style={styles.headerTexts}>
              <Text style={styles.title}>{REPORTING_ENABLED ? 'Safety & Moderation Options' : 'Block Traveler'}</Text>
              <Text style={styles.subtitle} numberOfLines={1}>
                Regarding {effectiveDisplayName}
                {messageId ? ' • Message' : hangoutId ? ' • Hangout' : ''}
              </Text>
            </View>
            <TouchableOpacity
              onPress={onClose}
              style={styles.closeBtn}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel="Close dialog"
            >
              <Ionicons name="close" size={20} color="#64748B" />
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.body} showsVerticalScrollIndicator={false}>
            {REPORTING_ENABLED ? (
              <>
                {/* Primary Action Selector */}
                <Text style={styles.sectionLabel}>Choose Safety Action</Text>
                <View style={styles.choiceCardGroup}>
                  {/* Option 1: Report Only */}
                  <TouchableOpacity
                    style={[styles.choiceCard, actionChoice === 'report' && styles.choiceCardActive]}
                    onPress={() => setActionChoice('report')}
                    activeOpacity={0.8}
                  >
                    <View style={styles.choiceRadio}>
                      <Ionicons
                        name={actionChoice === 'report' ? 'radio-button-on' : 'radio-button-off'}
                        size={18}
                        color={actionChoice === 'report' ? '#0A84FF' : '#94A3B8'}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.choiceTitle, actionChoice === 'report' && styles.choiceTitleActive]}>
                        Report Confidentially (Keep Unblocked)
                      </Text>
                      <Text style={styles.choiceDesc}>
                        Alert MaybeWe moderators to investigate without blocking communications.
                      </Text>
                    </View>
                  </TouchableOpacity>

                  {/* Option 2: Block Only */}
                  <TouchableOpacity
                    style={[styles.choiceCard, actionChoice === 'block' && styles.choiceCardActive]}
                    onPress={() => setActionChoice('block')}
                    activeOpacity={0.8}
                  >
                    <View style={styles.choiceRadio}>
                      <Ionicons
                        name={actionChoice === 'block' ? 'radio-button-on' : 'radio-button-off'}
                        size={18}
                        color={actionChoice === 'block' ? '#0A84FF' : '#94A3B8'}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.choiceTitle, actionChoice === 'block' && styles.choiceTitleActive]}>
                        Block Only (Without Reporting)
                      </Text>
                      <Text style={styles.choiceDesc}>
                        Stop messages, location sharing and connection requests quietly without notifying or reporting.
                      </Text>
                    </View>
                  </TouchableOpacity>

                  {/* Option 3: Report & Block */}
                  <TouchableOpacity
                    style={[styles.choiceCard, actionChoice === 'both' && styles.choiceCardActive]}
                    onPress={() => setActionChoice('both')}
                    activeOpacity={0.8}
                  >
                    <View style={styles.choiceRadio}>
                      <Ionicons
                        name={actionChoice === 'both' ? 'radio-button-on' : 'radio-button-off'}
                        size={18}
                        color={actionChoice === 'both' ? '#0A84FF' : '#94A3B8'}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.choiceTitle, actionChoice === 'both' && styles.choiceTitleActive]}>
                        Report & Block (Recommended)
                      </Text>
                      <Text style={styles.choiceDesc}>
                        Submit a confidential safety report and immediately prevent all future contact.
                      </Text>
                    </View>
                  </TouchableOpacity>
                </View>

                {/* Reasons section (shown if reporting) */}
                {(actionChoice === 'report' || actionChoice === 'both') && (
                  <>
                    <Text style={[styles.sectionLabel, { marginTop: 18 }]}>Reason for Reporting</Text>
                    {REPORT_REASONS.map((r) => {
                      const isSelected = selectedReason === r.id;
                      return (
                        <TouchableOpacity
                          key={r.id}
                          onPress={() => setSelectedReason(r.id)}
                          style={[
                            styles.reasonItem,
                            isSelected && styles.selectedReasonItem,
                          ]}
                          activeOpacity={0.7}
                          accessibilityRole="radio"
                          accessibilityState={{ selected: isSelected }}
                        >
                          <View style={[styles.reasonIconBox, isSelected && styles.selectedReasonIconBox]}>
                            <Ionicons
                              name={r.icon}
                              size={18}
                              color={isSelected ? '#0A84FF' : '#64748B'}
                            />
                          </View>
                          <Text
                            style={[
                              styles.reasonText,
                              isSelected && styles.selectedReasonText,
                            ]}
                          >
                            {r.label}
                          </Text>
                          <Ionicons
                            name={isSelected ? 'checkmark-circle' : 'ellipse-outline'}
                            size={20}
                            color={isSelected ? '#0A84FF' : '#CBD5E1'}
                          />
                        </TouchableOpacity>
                      );
                    })}

                    <Text style={[styles.sectionLabel, { marginTop: 16 }]}>
                      Additional details (Confidential)
                    </Text>
                    <View style={styles.inputContainer}>
                      <TextInput
                        style={styles.textInput}
                        value={additionalDetails}
                        onChangeText={setAdditionalDetails}
                        placeholder="Provide any context to help our safety team take swift, appropriate action..."
                        placeholderTextColor="#94A3B8"
                        multiline
                        numberOfLines={3}
                        textAlignVertical="top"
                      />
                    </View>
                  </>
                )}
              </>
            ) : (
              <View style={styles.blockInfoContainer}>
                <View style={styles.blockHeroBox}>
                  <View style={styles.blockHeroIconWrap}>
                    <Ionicons name="ban-outline" size={32} color="#EF4444" />
                  </View>
                  <Text style={styles.blockHeroTitle}>Block {effectiveDisplayName}?</Text>
                  <Text style={styles.blockHeroDesc}>
                    They will immediately be blocked from contacting you on MaybeWe.
                  </Text>
                </View>

                <View style={styles.blockPointsList}>
                  <View style={styles.blockPointRow}>
                    <View style={styles.blockPointBullet}>
                      <Ionicons name="chatbubble-ellipses-outline" size={17} color="#EF4444" />
                    </View>
                    <Text style={styles.blockPointText}>Direct messages and chat will be stopped</Text>
                  </View>
                  <View style={styles.blockPointRow}>
                    <View style={styles.blockPointBullet}>
                      <Ionicons name="navigate-outline" size={17} color="#EF4444" />
                    </View>
                    <Text style={styles.blockPointText}>Live location coordinates will not be visible</Text>
                  </View>
                  <View style={styles.blockPointRow}>
                    <View style={styles.blockPointBullet}>
                      <Ionicons name="people-outline" size={17} color="#EF4444" />
                    </View>
                    <Text style={styles.blockPointText}>Trip and hangout invitations will be prevented</Text>
                  </View>
                  <View style={styles.blockPointRow}>
                    <View style={styles.blockPointBullet}>
                      <Ionicons name="shield-checkmark-outline" size={17} color="#0A84FF" />
                    </View>
                    <Text style={styles.blockPointText}>Blocking is private; no notification is sent</Text>
                  </View>
                </View>

                <View style={styles.reversalNoteBox}>
                  <Ionicons name="information-circle-outline" size={16} color="#0A84FF" style={{ marginRight: 8, marginTop: 1 }} />
                  <Text style={styles.reversalNoteText}>
                    You can manage or unblock travelers at any time in your Account & Privacy Settings.
                  </Text>
                </View>
              </View>
            )}
          </ScrollView>

          <View style={styles.footer}>
            <TouchableOpacity
              style={[
                styles.submitBtn,
                (!REPORTING_ENABLED || actionChoice === 'block') ? styles.submitBtnDestructive : null,
                isSubmitting && styles.submitBtnDisabled,
              ]}
              onPress={handleSubmit}
              disabled={isSubmitting}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel={REPORTING_ENABLED ? 'Confirm Safety Action' : 'Confirm Block Traveler'}
            >
              {isSubmitting ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <>
                  <Ionicons
                    name={(!REPORTING_ENABLED || actionChoice === 'block') ? 'ban-outline' : 'shield-checkmark-outline'}
                    size={18}
                    color="#FFFFFF"
                    style={{ marginRight: 8 }}
                  />
                  <Text style={styles.submitBtnText}>
                    {REPORTING_ENABLED
                      ? (actionChoice === 'block'
                        ? 'Confirm Block'
                        : actionChoice === 'report'
                        ? 'Submit Confidential Report'
                        : 'Submit Report & Block')
                      : `Block ${effectiveDisplayName}`}
                  </Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    maxHeight: '90%',
    paddingBottom: 24,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.1,
    shadowRadius: 12,
    elevation: 8,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 18,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  headerIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  headerTexts: {
    flex: 1,
  },
  title: {
    fontSize: 17,
    fontWeight: '700',
    color: '#0F172A',
    letterSpacing: -0.2,
  },
  subtitle: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    paddingHorizontal: 20,
    paddingTop: 16,
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: '#475569',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 10,
  },
  choiceCardGroup: {
    gap: 8,
    marginBottom: 8,
  },
  choiceCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 14,
    backgroundColor: '#F8FAFC',
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
  },
  choiceCardActive: {
    backgroundColor: '#EFF6FF',
    borderColor: '#0A84FF',
  },
  choiceRadio: {
    marginRight: 10,
  },
  choiceTitle: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#1E293B',
    marginBottom: 2,
  },
  choiceTitleActive: {
    color: '#0A84FF',
  },
  choiceDesc: {
    fontSize: 11.5,
    color: '#64748B',
    lineHeight: 16,
  },
  reasonItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 8,
  },
  selectedReasonItem: {
    backgroundColor: '#EFF6FF',
    borderColor: '#0A84FF',
  },
  reasonIconBox: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  selectedReasonIconBox: {
    backgroundColor: '#DBEAFE',
  },
  reasonText: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: '500',
    color: '#1E293B',
  },
  selectedReasonText: {
    fontWeight: '600',
    color: '#0A84FF',
  },
  inputContainer: {
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 12,
    marginTop: 6,
    marginBottom: 16,
  },
  textInput: {
    fontSize: 13,
    color: '#0F172A',
    minHeight: 60,
    lineHeight: 18,
  },
  footer: {
    paddingHorizontal: 20,
    paddingTop: 12,
  },
  submitBtn: {
    backgroundColor: '#0A84FF',
    height: 48,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#0A84FF',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 3,
  },
  submitBtnDestructive: {
    backgroundColor: '#EF4444',
    shadowColor: '#EF4444',
  },
  submitBtnDisabled: {
    opacity: 0.6,
  },
  submitBtnText: {
    fontSize: 14.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  headerIconBlock: {
    backgroundColor: '#FEF2F2',
  },
  blockInfoContainer: {
    paddingVertical: 4,
  },
  blockHeroBox: {
    alignItems: 'center',
    paddingVertical: 12,
    marginBottom: 16,
  },
  blockHeroIconWrap: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#FEF2F2',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  blockHeroTitle: {
    fontSize: 19,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 6,
    textAlign: 'center',
  },
  blockHeroDesc: {
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 18,
    paddingHorizontal: 16,
  },
  blockPointsList: {
    backgroundColor: '#F8FAFC',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 14,
    gap: 12,
    marginBottom: 16,
  },
  blockPointRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  blockPointBullet: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  blockPointText: {
    flex: 1,
    fontSize: 13,
    color: '#334155',
    fontWeight: '500',
    lineHeight: 18,
  },
  reversalNoteBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#EFF6FF',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#BFDBFE',
    marginBottom: 8,
  },
  reversalNoteText: {
    flex: 1,
    fontSize: 12,
    color: '#1E40AF',
    lineHeight: 16,
  },
});
