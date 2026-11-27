// ============================================================================
// MAYBEWE LIVE LOCATION CONSENT MODAL (components/LiveLocationConsentModal.jsx)
// Clean MaybeWe blue-and-white theme for real-time foreground location sharing
// Zero TypeScript, Pure JavaScript/JSX
// ============================================================================

import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  Modal,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  ScrollView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import * as Location from 'expo-location';
import { DURATION_OPTIONS, PRIVACY_MODES, startLiveLocationSession } from '../lib/liveLocation.js';
import { isValidUUID, isSupabaseConfigured } from '../lib/supabaseClient.js';
import { useAuth } from '../lib/authContext.jsx';
import { SHADOWS } from '../lib/theme';

export default function LiveLocationConsentModal({
  visible,
  onClose,
  onSessionStarted,
  targetName = 'Travel Companion',
  targetUserId = null,
  chatGroupId = null,
  matchId = null,
  currentUserId = null,
}) {
  const router = useRouter();
  const { user } = useAuth();
  const [selectedDuration, setSelectedDuration] = useState('1h');
  const [privacyMode, setPrivacyMode] = useState('precise'); // Precise Location by default
  const [loading, setLoading] = useState(false);

  const effectiveOwnerId = (user?.id && isValidUUID(user.id)) ? user.id : currentUserId;

  // Requirement: Opening the sharing sheet again should default to Precise unless the user explicitly changes the current selection.
  useEffect(() => {
    if (visible) {
      setPrivacyMode('precise');
      setSelectedDuration('1h');
    }
  }, [visible]);

  const handleStartShare = async () => {
    // Validate authorized target before requesting location or initiating session
    const hasValidTarget = isSupabaseConfigured
      ? Boolean(
          (chatGroupId && isValidUUID(chatGroupId)) ||
          (matchId && isValidUUID(matchId)) ||
          (targetUserId && isValidUUID(targetUserId))
        )
      : Boolean(chatGroupId || matchId || targetUserId);

    if (!hasValidTarget) {
      Alert.alert(
        'Unable to Share Location',
        'An authorized conversation (user, chat group, or match) is required.'
      );
      return;
    }

    setLoading(true);
    try {
      // Foreground device location request only — strictly null fallback, never fabricated
      let coords = null;
      let accuracy = 12;

      try {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status === 'granted') {
          const loc = await Location.getCurrentPositionAsync({
            accuracy: Location.Accuracy.Balanced,
          });
          if (loc?.coords) {
            coords = {
              latitude: loc.coords.latitude,
              longitude: loc.coords.longitude,
            };
            accuracy = loc.coords.accuracy || 12;
          }
        } else {
          Alert.alert(
            'Location Permission Required',
            'Foreground device location permission is required to share your live location with your travel companion.'
          );
          setLoading(false);
          return;
        }
      } catch (locErr) {
        console.warn('Device location retrieval fallback:', locErr);
        Alert.alert(
          'Location Unavailable',
          'Unable to acquire device GPS coordinates. Please ensure location services are enabled on your device.'
        );
        setLoading(false);
        return;
      }

      if (!coords || typeof coords.latitude !== 'number' || typeof coords.longitude !== 'number') {
        Alert.alert(
          'Location Unavailable',
          'Valid GPS coordinates could not be retrieved from your device.'
        );
        setLoading(false);
        return;
      }

      const session = await startLiveLocationSession({
        ownerId: effectiveOwnerId,
        targetUserId: isSupabaseConfigured ? (isValidUUID(targetUserId) ? targetUserId : null) : targetUserId,
        chatGroupId: isSupabaseConfigured ? (isValidUUID(chatGroupId) ? chatGroupId : null) : chatGroupId,
        matchId: isSupabaseConfigured ? (isValidUUID(matchId) ? matchId : null) : matchId,
        coords,
        duration: selectedDuration,
        privacyMode,
        accuracy,
      });

      if (session?.success === false) {
        if (session.isVerificationRequired) {
          Alert.alert(
            'Identity Verification Required',
            'You must verify your identity before sharing live location with travelers.',
            [
              { text: 'Later', style: 'cancel' },
              { text: 'Verify Now', onPress: () => { onClose(); router.push('/(auth)/verification'); } },
            ]
          );
        } else {
          Alert.alert('Unable to Share Location', session.error || 'Please check your connection and try again.');
        }
        return;
      }

      if (onSessionStarted) {
        onSessionStarted(session);
      }
      onClose();
    } catch (err) {
      if (err.isVerificationRequired || err.code === '42501') {
        Alert.alert(
          'Identity Verification Required',
          'You must verify your identity before sharing live location with travelers.',
          [
            { text: 'Later', style: 'cancel' },
            { text: 'Verify Now', onPress: () => { onClose(); router.push('/(auth)/verification'); } },
          ]
        );
      } else {
        Alert.alert('Unable to Share Location', err.message || 'Please check your connection and try again.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={[styles.sheetContainer, SHADOWS.cardElevated]}>
          <View style={styles.dragHandle} />

          <ScrollView
            bounces={false}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.scrollContent}
          >
            {/* 1. Header and Recipient Name */}
            <View style={styles.header}>
              <View style={styles.iconCircle}>
                <Ionicons name="navigate" size={26} color="#0A84FF" />
              </View>
              <Text style={styles.title}>Share Live Location</Text>
              <Text style={styles.subtitle}>
                Coordinate directly with <Text style={styles.targetHighlight}>{targetName}</Text> in real-time.
              </Text>
            </View>

            {/* 2. Sharing Duration Section */}
            <View style={styles.section}>
              <View style={styles.sectionHeaderRow}>
                <Text style={styles.sectionTitle}>SHARING DURATION</Text>
                <Text style={styles.sectionHelp}>Auto-expires after time</Text>
              </View>
              <View style={styles.durationGrid}>
                {DURATION_OPTIONS.map((d) => {
                  const isSelected = selectedDuration === d.id;
                  return (
                    <TouchableOpacity
                      key={d.id}
                      style={[styles.durationCard, isSelected && styles.durationCardSelected]}
                      activeOpacity={0.8}
                      onPress={() => setSelectedDuration(d.id)}
                    >
                      <View style={[styles.durationIndicator, isSelected && styles.durationIndicatorSelected]} />
                      <Text style={[styles.durationLabel, isSelected && styles.durationLabelSelected]}>
                        {d.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            {/* 3. Privacy Mode Section */}
            <View style={styles.section}>
              <View style={styles.sectionHeaderRow}>
                <Text style={styles.sectionTitle}>PRIVACY MODE</Text>
                <Text style={styles.sectionHelp}>Precise by default</Text>
              </View>
              <View style={styles.privacyContainer}>
                {/* Precise Location Card */}
                <TouchableOpacity
                  style={[styles.privacyCard, privacyMode === 'precise' && styles.privacyCardSelected]}
                  activeOpacity={0.85}
                  onPress={() => setPrivacyMode('precise')}
                >
                  <View style={[styles.radioCircle, privacyMode === 'precise' && styles.radioCircleSelected]}>
                    {privacyMode === 'precise' && <View style={styles.radioDot} />}
                  </View>
                  <View style={styles.privacyCardContent}>
                    <View style={styles.privacyCardHeader}>
                      <Text style={[styles.privacyLabel, privacyMode === 'precise' && styles.privacyLabelSelected]}>
                        Precise Location
                      </Text>
                      {privacyMode === 'precise' && (
                        <View style={styles.defaultBadge}>
                          <Text style={styles.defaultBadgeText}>DEFAULT</Text>
                        </View>
                      )}
                    </View>
                    <Text style={styles.privacyDesc}>
                      Shares exact GPS coordinates for easy companion navigation.
                    </Text>
                  </View>
                </TouchableOpacity>

                {/* Approximate Location Card */}
                <TouchableOpacity
                  style={[styles.privacyCard, privacyMode === 'approximate' && styles.privacyCardSelected]}
                  activeOpacity={0.85}
                  onPress={() => setPrivacyMode('approximate')}
                >
                  <View style={[styles.radioCircle, privacyMode === 'approximate' && styles.radioCircleSelected]}>
                    {privacyMode === 'approximate' && <View style={styles.radioDot} />}
                  </View>
                  <View style={styles.privacyCardContent}>
                    <View style={styles.privacyCardHeader}>
                      <Text style={[styles.privacyLabel, privacyMode === 'approximate' && styles.privacyLabelSelected]}>
                        Approximate Location
                      </Text>
                    </View>
                    <Text style={styles.privacyDesc}>
                      Hides your exact position within a ~1 km radius area for privacy.
                    </Text>
                  </View>
                </TouchableOpacity>
              </View>
            </View>

            {/* 4. Clear Foreground-Only Tracking & Privacy Explanation */}
            <View style={styles.privacyNotice}>
              <Ionicons name="shield-checkmark" size={18} color="#0A84FF" style={{ marginRight: 10, marginTop: 1 }} />
              <View style={{ flex: 1 }}>
                <Text style={styles.privacyNoticeHeading}>Foreground Tracking Only</Text>
                <Text style={styles.privacyNoticeText}>
                  Foreground tracking only. Location updates while MaybeWe is open on your screen. You can stop sharing anytime. Coordinates are never permanently stored.
                </Text>
              </View>
            </View>
          </ScrollView>

          {/* 5. Cancel and Share Location Buttons at Bottom */}
          <View style={styles.actionRow}>
            <TouchableOpacity style={styles.cancelBtn} activeOpacity={0.7} onPress={onClose}>
              <Text style={styles.cancelBtnText}>Cancel</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.confirmBtn}
              activeOpacity={0.85}
              onPress={handleStartShare}
              disabled={loading}
            >
              {loading ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <>
                  <Ionicons name="navigate" size={16} color="#FFFFFF" style={{ marginRight: 6 }} />
                  <Text style={styles.confirmBtnText}>Share Location</Text>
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
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'flex-end',
  },
  sheetContainer: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    maxHeight: '90%',
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    paddingBottom: 24,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 16,
  },
  dragHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#CBD5E1',
    alignSelf: 'center',
    marginTop: 10,
    marginBottom: 8,
  },
  header: {
    alignItems: 'center',
    marginBottom: 20,
    paddingTop: 4,
  },
  iconCircle: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: -0.3,
  },
  subtitle: {
    fontSize: 13,
    color: '#64748B',
    marginTop: 4,
    textAlign: 'center',
    lineHeight: 18,
  },
  targetHighlight: {
    color: '#0A84FF',
    fontWeight: '700',
  },
  section: {
    marginBottom: 18,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  sectionTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: '#64748B',
    letterSpacing: 0.5,
  },
  sectionHelp: {
    fontSize: 11,
    color: '#94A3B8',
    fontWeight: '500',
  },
  durationGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 8,
  },
  durationCard: {
    width: '48%',
    height: 48,
    backgroundColor: '#F8FAFC',
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  durationCardSelected: {
    backgroundColor: '#EFF6FF',
    borderColor: '#0A84FF',
  },
  durationIndicator: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: 'transparent',
    marginRight: 6,
  },
  durationIndicatorSelected: {
    backgroundColor: '#0A84FF',
  },
  durationLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: '#334155',
  },
  durationLabelSelected: {
    color: '#0A84FF',
    fontWeight: '700',
  },
  privacyContainer: {
    gap: 10,
  },
  privacyCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    borderRadius: 16,
    padding: 14,
  },
  privacyCardSelected: {
    backgroundColor: '#F8FAFC',
    borderColor: '#0A84FF',
  },
  radioCircle: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: '#94A3B8',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  radioCircleSelected: {
    borderColor: '#0A84FF',
  },
  radioDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#0A84FF',
  },
  privacyCardContent: {
    flex: 1,
    marginLeft: 12,
  },
  privacyCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 2,
  },
  privacyLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
  },
  privacyLabelSelected: {
    color: '#0A84FF',
  },
  defaultBadge: {
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  defaultBadgeText: {
    fontSize: 9,
    fontWeight: '800',
    color: '#0A84FF',
    letterSpacing: 0.5,
  },
  privacyDesc: {
    fontSize: 12,
    color: '#64748B',
    lineHeight: 16,
    marginTop: 2,
  },
  privacyNotice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    padding: 14,
    borderRadius: 14,
    marginTop: 4,
    marginBottom: 6,
  },
  privacyNoticeHeading: {
    fontSize: 12,
    fontWeight: '700',
    color: '#1E40AF',
    marginBottom: 2,
  },
  privacyNoticeText: {
    fontSize: 11,
    color: '#1E3A8A',
    lineHeight: 16,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 20,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  cancelBtn: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 14,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#475569',
  },
  confirmBtn: {
    flex: 2,
    flexDirection: 'row',
    paddingVertical: 14,
    borderRadius: 14,
    backgroundColor: '#0A84FF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#0A84FF',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 3,
  },
  confirmBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
