// ============================================================================
// MAYBEWE LIVE LOCATION MAP MODAL (components/LiveLocationMapModal.jsx)
// Real-time foreground live location map powered by OpenStreetMap tiles
// Zero TypeScript, Pure JavaScript/JSX
// ============================================================================

import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  Modal,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Location from 'expo-location';
import InteractiveMapView from './map/InteractiveMapView.jsx';
import {
  subscribeToLiveLocation,
  stopLiveLocationSession,
  getLiveLocationSessionById,
  calculateDistance,
  formatRemainingTime,
} from '../lib/liveLocation.js';
import { isValidUUID, isSupabaseConfigured } from '../lib/supabaseClient.js';
import { SHADOWS } from '../lib/theme';

export default function LiveLocationMapModal({
  visible,
  onClose,
  session,
  companionName = 'Travel Companion',
  companionAvatar = null,
  currentUserId = null,
  onSessionStopped,
}) {
  const insets = useSafeAreaInsets();
  const [currentSession, setCurrentSession] = useState(session);
  const [myCoords, setMyCoords] = useState(null);
  const [countdown, setCountdown] = useState('');
  const [lastUpdatedText, setLastUpdatedText] = useState('Just now');
  const [stopping, setStopping] = useState(false);
  const [loadingInitial, setLoadingInitial] = useState(false);

  // Sync state when session prop changes
  useEffect(() => {
    if (session) {
      setCurrentSession(session);
    }
  }, [session]);

  // Fetch the latest authentic session data directly from database on open
  useEffect(() => {
    if (!visible || !session?.id) return;

    let isMounted = true;
    (async () => {
      setLoadingInitial(true);
      try {
        const fresh = await getLiveLocationSessionById(session.id);
        if (isMounted) {
          if (fresh) {
            setCurrentSession(fresh);
            setLastUpdatedText('Just now');
          } else if (isSupabaseConfigured && isValidUUID(session.id)) {
            // Under RLS, if fresh is null, the session is stopped or expired
            setCurrentSession((prev) => ({
              ...prev,
              status: 'stopped',
              stopped_at: new Date().toISOString(),
            }));
          }
        }
      } catch (err) {
        console.warn('Error fetching fresh live location session:', err);
      } finally {
        if (isMounted) setLoadingInitial(false);
      }
    })();

    // Polling fallback every 10 seconds while modal is open
    const pollInterval = setInterval(async () => {
      if (!isMounted) return;
      try {
        const polled = await getLiveLocationSessionById(session.id);
        if (isMounted) {
          if (polled) {
            setCurrentSession(polled);
          } else if (isSupabaseConfigured && isValidUUID(session.id)) {
            // Under RLS, null response indicates session has ended
            setCurrentSession((prev) => ({
              ...prev,
              status: 'stopped',
              stopped_at: new Date().toISOString(),
            }));
          }
        }
      } catch {}
    }, 10000);

    return () => {
      isMounted = false;
      clearInterval(pollInterval);
    };
  }, [visible, session?.id]);

  // Subscribe to real-time updates for this specific session
  useEffect(() => {
    if (!visible || !currentSession?.id) return;

    const unsubscribe = subscribeToLiveLocation(currentSession.id, (updated) => {
      if (updated) {
        setCurrentSession((prev) => ({
          ...prev,
          ...updated,
        }));
        setLastUpdatedText('Just now');
      }
    });

    return () => unsubscribe();
  }, [visible, currentSession?.id]);

  // Fetch current viewer device foreground location for distance calculation & viewer pin
  useEffect(() => {
    if (!visible) return;

    let mounted = true;
    (async () => {
      try {
        const { status } = await Location.getForegroundPermissionsAsync();
        if (status === 'granted') {
          const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
          if (mounted && loc?.coords) {
            setMyCoords({
              latitude: loc.coords.latitude,
              longitude: loc.coords.longitude,
            });
          }
        }
      } catch (e) {}
    })();

    return () => {
      mounted = false;
    };
  }, [visible]);

  // Expiration countdown
  useEffect(() => {
    const updateTime = () => {
      if (currentSession?.status !== 'active' || !currentSession?.expires_at) {
        setCountdown('');
        return;
      }
      const str = formatRemainingTime(currentSession.expires_at);
      setCountdown(str);
      if (str === 'Location expired' || new Date(currentSession.expires_at).getTime() <= Date.now()) {
        setCurrentSession((prev) => ({ ...prev, status: 'expired' }));
        setCountdown('');
      }
    };
    updateTime();
    const timer = setInterval(updateTime, 10000);
    return () => clearInterval(timer);
  }, [currentSession?.expires_at, currentSession?.status]);

  const isOwner = currentSession?.owner_user_id === currentUserId;
  const isApproximate = currentSession?.privacy_mode === 'approximate';
  const isActive = currentSession?.status === 'active';

  // Distance calculation between viewer device and companion coordinates
  const distanceStr =
    isActive && myCoords && currentSession?.latitude && currentSession?.longitude
      ? calculateDistance(
          myCoords.latitude,
          myCoords.longitude,
          Number(currentSession.latitude),
          Number(currentSession.longitude)
        )
      : null;

  const handleStopSession = async () => {
    if (!currentSession?.id) return;
    setStopping(true);
    try {
      await stopLiveLocationSession(currentSession.id, currentUserId);
      setCurrentSession((prev) => ({
        ...prev,
        status: 'stopped',
        latitude: null,
        longitude: null,
      }));
      setCountdown('');
      if (onSessionStopped) {
        onSessionStopped(currentSession.id);
      }
      // Immediately close the active live map modal view upon confirmed stop
      if (onClose) {
        onClose();
      }
    } catch (err) {
      Alert.alert('Error', err.message || 'Unable to stop sharing session.');
    } finally {
      setStopping(false);
    }
  };

  const companionLat = Number(currentSession?.latitude) || 12.9716;
  const companionLng = Number(currentSession?.longitude) || 77.5946;

  // Prepare map markers only when session is active and coordinates exist
  const mapPeople =
    isActive && currentSession?.latitude && currentSession?.longitude
      ? [
          {
            id: currentSession?.owner_user_id || 'companion-id',
            name: isOwner ? 'You' : companionName,
            latitude: companionLat,
            longitude: companionLng,
            avatar_url: companionAvatar,
            is_approximate: isApproximate,
          },
        ]
      : [];

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={[styles.root, { paddingTop: insets.top }]}>
        {/* Top Header Bar */}
        <View style={styles.topBar}>
          <TouchableOpacity style={styles.backBtn} activeOpacity={0.7} onPress={onClose}>
            <Ionicons name="arrow-back" size={22} color="#0F172A" />
          </TouchableOpacity>

          <View style={styles.topInfo}>
            <View style={styles.statusPill}>
              <View style={[styles.statusDot, !isActive && styles.statusDotInactive]} />
              <Text style={styles.statusText}>
                {isActive ? 'Live location on' : currentSession?.status === 'stopped' ? 'Sharing stopped' : 'Location expired'}
              </Text>
            </View>
            {isActive && Boolean(countdown) && (
              <Text style={styles.countdownText}>{countdown}</Text>
            )}
          </View>

          <TouchableOpacity style={styles.closeBtn} activeOpacity={0.7} onPress={onClose}>
            <Ionicons name="close" size={20} color="#0F172A" />
          </TouchableOpacity>
        </View>

        {/* Stopped Session Screen */}
        {!isActive ? (
          <View style={styles.stoppedContainer}>
            <View style={styles.stoppedCard}>
              <View style={styles.stoppedIconCircle}>
                <Ionicons name="location-outline" size={44} color="#64748B" />
              </View>
              <Text style={styles.stoppedTitle}>
                {currentSession?.status === 'stopped' ? 'Location Sharing Stopped' : 'Location Session Expired'}
              </Text>
              <Text style={styles.stoppedDesc}>
                {currentSession?.status === 'stopped'
                  ? `${isOwner ? 'You have stopped' : `${companionName} has stopped`} sharing live location. Real-time GPS coordinates are no longer visible.`
                  : 'This live location session has expired. Live coordinates are no longer available.'}
              </Text>
              <View style={styles.stoppedBadge}>
                <Ionicons name="shield-checkmark" size={15} color="#0A84FF" style={{ marginRight: 6 }} />
                <Text style={styles.stoppedBadgeText}>Live coordinates protected</Text>
              </View>
              <TouchableOpacity style={styles.stoppedCloseBtn} activeOpacity={0.8} onPress={onClose}>
                <Text style={styles.stoppedCloseBtnText}>Close Map</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : (
          <>
            {/* Live OpenStreetMap Interactive Canvas */}
            <View style={styles.mapContainer}>
              {loadingInitial ? (
                <View style={styles.mapLoadingOverlay}>
                  <ActivityIndicator size="large" color="#0A84FF" />
                  <Text style={styles.mapLoadingText}>Loading live GPS coordinates...</Text>
                </View>
              ) : (
                <InteractiveMapView
                  centerCoords={{
                    latitude: companionLat,
                    longitude: companionLng,
                  }}
                  userLocation={
                    myCoords
                      ? {
                          latitude: myCoords.latitude,
                          longitude: myCoords.longitude,
                          city: 'You',
                        }
                      : null
                  }
                  people={mapPeople}
                  showHangouts={false}
                  style={StyleSheet.absoluteFillObject}
                />
              )}

              {/* Floating Stats Bar at bottom of map */}
              <View style={[styles.mapStatsBar, SHADOWS.cardElevated]}>
                <View style={styles.statItem}>
                  <Ionicons
                    name={isApproximate ? 'eye-off-outline' : 'shield-checkmark-outline'}
                    size={13}
                    color={isApproximate ? '#64748B' : '#0A84FF'}
                    style={{ marginRight: 5 }}
                  />
                  <Text style={styles.statItemText}>
                    {isApproximate ? 'Approximate (~1 km)' : 'Precise GPS'}
                  </Text>
                </View>

                <View style={styles.statDivider} />

                <View style={styles.statItem}>
                  <Ionicons name="time-outline" size={13} color="#64748B" style={{ marginRight: 5 }} />
                  <Text style={styles.statItemText}>{lastUpdatedText}</Text>
                </View>
              </View>
            </View>

            {/* Bottom Details & Controls Card */}
            <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 20) }]}>
              <View style={styles.detailsRow}>
                <View style={styles.detailBox}>
                  <Text style={styles.detailLabel}>COMPANION</Text>
                  <Text style={styles.detailValue} numberOfLines={1}>
                    {companionName}
                  </Text>
                </View>

                <View style={styles.detailBox}>
                  <Text style={styles.detailLabel}>DISTANCE</Text>
                  <Text style={styles.detailValue}>
                    {distanceStr || (isOwner ? 'Your GPS' : 'Nearby')}
                  </Text>
                </View>

                <View style={styles.detailBox}>
                  <Text style={styles.detailLabel}>ACCURACY</Text>
                  <Text style={styles.detailValue}>
                    {isApproximate ? '~1.1 km area' : '±12 meters'}
                  </Text>
                </View>
              </View>

              {isApproximate && (
                <View style={styles.approxNoticeBox}>
                  <Ionicons name="information-circle-outline" size={15} color="#0369A1" style={{ marginRight: 8, marginTop: 1 }} />
                  <Text style={styles.approxNoticeText}>
                    Approximate location intentionally hides exact coordinates for traveler privacy (~1 km radius).
                  </Text>
                </View>
              )}

              <View style={styles.foregroundNoticeBox}>
                <Ionicons name="phone-portrait-outline" size={14} color="#64748B" style={{ marginRight: 6 }} />
                <Text style={styles.foregroundNoticeText}>
                  Foreground tracking only: updates live while MaybeWe is open.
                </Text>
              </View>

              {/* Action Row */}
              <View style={styles.actionRow}>
                {isOwner && isActive ? (
                  <TouchableOpacity
                    style={styles.stopButton}
                    activeOpacity={0.8}
                    disabled={stopping}
                    onPress={handleStopSession}
                  >
                    {stopping ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <>
                        <Ionicons name="stop-circle" size={16} color="#FFFFFF" style={{ marginRight: 6 }} />
                        <Text style={styles.stopButtonText}>Stop Live Sharing</Text>
                      </>
                    )}
                  </TouchableOpacity>
                ) : (
                  <TouchableOpacity
                    style={styles.doneButton}
                    activeOpacity={0.8}
                    onPress={onClose}
                  >
                    <Text style={styles.doneButtonText}>Done</Text>
                  </TouchableOpacity>
                )}
              </View>
            </View>
          </>
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  topInfo: {
    alignItems: 'center',
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EBF5FF',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  statusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#0A84FF',
    marginRight: 6,
  },
  statusDotInactive: {
    backgroundColor: '#94A3B8',
  },
  statusText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0A84FF',
  },
  countdownText: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 2,
    fontWeight: '500',
  },
  mapContainer: {
    flex: 1,
    position: 'relative',
    backgroundColor: '#F8FAFC',
  },
  mapLoadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#F8FAFC',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
  },
  mapLoadingText: {
    fontSize: 13,
    color: '#64748B',
    marginTop: 12,
  },
  mapStatsBar: {
    position: 'absolute',
    bottom: 16,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.95)',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 14,
    paddingVertical: 8,
    zIndex: 20,
  },
  statItem: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  statItemText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#334155',
  },
  statDivider: {
    width: 1,
    height: 14,
    backgroundColor: '#CBD5E1',
    marginHorizontal: 12,
  },
  footer: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    paddingHorizontal: 20,
    paddingTop: 16,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: -3 },
    shadowOpacity: 0.06,
    shadowRadius: 10,
    elevation: 8,
  },
  detailsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    backgroundColor: '#F8FAFC',
    borderRadius: 16,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 10,
  },
  detailBox: {
    flex: 1,
    alignItems: 'center',
  },
  detailLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: '#94A3B8',
    letterSpacing: 0.8,
    marginBottom: 2,
  },
  detailValue: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
  },
  approxNoticeBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#F0F9FF',
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: '#BAE6FD',
    marginBottom: 8,
  },
  approxNoticeText: {
    flex: 1,
    fontSize: 11,
    color: '#0369A1',
    lineHeight: 16,
  },
  foregroundNoticeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  foregroundNoticeText: {
    fontSize: 11,
    color: '#64748B',
  },
  actionRow: {
    flexDirection: 'row',
    gap: 12,
  },
  stopButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#DC2626',
    paddingVertical: 14,
    borderRadius: 14,
    shadowColor: '#DC2626',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.2,
    shadowRadius: 6,
    elevation: 3,
  },
  stopButtonText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  doneButton: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#0A84FF',
    paddingVertical: 14,
    borderRadius: 14,
  },
  doneButtonText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  /* Stopped State Screen */
  stoppedContainer: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  stoppedCard: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 28,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.08,
    shadowRadius: 16,
    elevation: 4,
  },
  stoppedIconCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 18,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  stoppedTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: '#0F172A',
    marginBottom: 8,
    textAlign: 'center',
  },
  stoppedDesc: {
    fontSize: 14,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 18,
  },
  stoppedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    marginBottom: 24,
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  stoppedBadgeText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#0A84FF',
  },
  stoppedCloseBtn: {
    width: '100%',
    paddingVertical: 14,
    borderRadius: 14,
    backgroundColor: '#0A84FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stoppedCloseBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
