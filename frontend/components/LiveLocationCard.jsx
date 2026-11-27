// ============================================================================
// MAYBEWE LIVE LOCATION CARD (components/LiveLocationCard.jsx)
// Clean MaybeWe blue-and-white theme for real-time location sessions in chat
// Zero TypeScript, Pure JavaScript/JSX
// ============================================================================

import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  formatRemainingTime,
  stopLiveLocationSession,
  getLiveLocationSessionById,
  subscribeToLiveLocation,
} from '../lib/liveLocation.js';
import { isValidUUID, isSupabaseConfigured } from '../lib/supabaseClient.js';
import { SHADOWS } from '../lib/theme';

export default function LiveLocationCard({
  message = {},
  session = {},
  currentUserId = null,
  partnerName = 'Traveler',
  onViewLiveMap,
  onOpenMap,
  onStopSession,
  onSessionStopped,
}) {
  const activeSession = session || message?.metadata || {};
  const [timeRemaining, setTimeRemaining] = useState('');
  const [stopping, setStopping] = useState(false);
  const [localStatus, setLocalStatus] = useState(activeSession?.status || 'active');
  const [isNetworkUnavailable, setIsNetworkUnavailable] = useState(false);

  const isOwner = activeSession?.owner_user_id === currentUserId;
  const isApproximate = activeSession?.privacy_mode === 'approximate';
  const expiresAt = activeSession?.expires_at;

  useEffect(() => {
    setLocalStatus(activeSession?.status || 'active');
  }, [activeSession?.status]);

  // Check authentic live status from Supabase on mount
  // Distinguishes strictly between: active, stopped, expired, and network error
  useEffect(() => {
    let isMounted = true;
    if (activeSession?.id && isValidUUID(activeSession.id)) {
      getLiveLocationSessionById(activeSession.id)
        .then((fresh) => {
          if (!isMounted) return;
          setIsNetworkUnavailable(false);
          if (fresh) {
            if (fresh.status === 'active') {
              const isPast = fresh.expires_at && new Date(fresh.expires_at).getTime() <= Date.now();
              setLocalStatus(isPast ? 'expired' : 'active');
            } else {
              setLocalStatus(fresh.status || 'stopped');
            }
          } else {
            // RLS blocked row because session is no longer active and unexpired for recipient
            const isPast = expiresAt && new Date(expiresAt).getTime() <= Date.now();
            setLocalStatus(isPast ? 'expired' : 'stopped');
          }
        })
        .catch((err) => {
          if (!isMounted) return;
          console.warn('[LiveLocationCard] Network error checking session status:', err?.message || err);
          // Requirement 3: A failed database query / network error must NEVER automatically be interpreted as stopped.
          setIsNetworkUnavailable(true);
        });
    }
    return () => {
      isMounted = false;
    };
  }, [activeSession?.id, expiresAt]);

  // Subscribe to real-time session status updates so remote stops update card immediately
  useEffect(() => {
    if (!activeSession?.id || !isValidUUID(activeSession.id)) return;
    const unsubscribe = subscribeToLiveLocation(activeSession.id, (updated) => {
      if (updated?.status) {
        setIsNetworkUnavailable(false);
        setLocalStatus(updated.status);
      }
    });
    return () => {
      if (typeof unsubscribe === 'function') unsubscribe();
    };
  }, [activeSession?.id]);

  useEffect(() => {
    const updateCountdown = () => {
      if (localStatus !== 'active') {
        setTimeRemaining('');
        return;
      }
      if (expiresAt) {
        const remaining = formatRemainingTime(expiresAt);
        setTimeRemaining(remaining);
        if (remaining === 'Location expired' || new Date(expiresAt).getTime() <= Date.now()) {
          setLocalStatus('expired');
          setTimeRemaining('');
        }
      }
    };

    updateCountdown();
    const interval = setInterval(updateCountdown, 10000);
    return () => clearInterval(interval);
  }, [expiresAt, localStatus]);

  const handleStop = async () => {
    if (!activeSession?.id) return;
    setStopping(true);
    try {
      await stopLiveLocationSession(activeSession.id, currentUserId);
      setLocalStatus('stopped');
      setTimeRemaining('');
      if (onStopSession) onStopSession(activeSession.id);
      if (onSessionStopped) onSessionStopped(activeSession.id);
    } catch (err) {
      console.warn('Error stopping live location session:', err);
      Alert.alert('Error', err.message || 'Unable to stop live location session.');
    } finally {
      setStopping(false);
    }
  };

  const handleOpenMapPress = () => {
    if (!isActive) return;
    if (onViewLiveMap) {
      onViewLiveMap(activeSession);
    } else if (onOpenMap) {
      onOpenMap(activeSession);
    }
  };

  const isActive = localStatus === 'active';

  return (
    <View style={[styles.cardContainer, SHADOWS.cardElevated]}>
      {/* Top Banner with Pulse */}
      <View style={styles.headerRow}>
        <View style={styles.statusIndicatorRow}>
          <View style={[styles.outerPulse, !isActive && styles.outerPulseInactive]}>
            <View style={[styles.innerDot, !isActive && styles.innerDotInactive]} />
          </View>
          <View style={{ marginLeft: 8 }}>
            <Text style={styles.cardHeaderTitle}>
              {isActive
                ? isNetworkUnavailable
                  ? 'Live location (reconnecting)'
                  : 'Live location shared'
                : localStatus === 'stopped'
                ? 'Location sharing stopped'
                : 'Location expired'}
            </Text>
            {isActive ? (
              <Text style={styles.expiryText}>
                {isNetworkUnavailable
                  ? `${timeRemaining || 'Active session'} • Reconnecting...`
                  : timeRemaining || 'Active session'}
              </Text>
            ) : (
              <Text style={styles.expiryTextInactive}>
                {localStatus === 'stopped' ? 'Sharing ended' : 'Session expired'}
              </Text>
            )}
          </View>
        </View>

        <View style={[styles.modeBadge, isApproximate && styles.modeBadgeApprox]}>
          <Ionicons
            name={isApproximate ? 'eye-off-outline' : 'navigate'}
            size={11}
            color={isApproximate ? '#64748B' : '#0A84FF'}
            style={{ marginRight: 4 }}
          />
          <Text style={[styles.modeBadgeText, isApproximate && styles.modeBadgeTextApprox]}>
            {isApproximate ? 'Approximate' : 'Precise GPS'}
          </Text>
        </View>
      </View>

      {/* Description Info */}
      <View style={styles.infoBox}>
        <Text style={styles.infoText}>
          {isOwner
            ? isActive
              ? 'You are sharing real-time foreground coordinates with your companion.'
              : 'Your live location session has ended. Coordinates are no longer visible.'
            : isActive
            ? `${partnerName} is sharing real-time coordinates with you.`
            : 'Live location sharing has ended.'}
        </Text>
      </View>

      {/* Action Buttons */}
      <View style={styles.actionRow}>
        <TouchableOpacity
          style={[styles.viewMapBtn, !isActive && styles.viewMapBtnDisabled]}
          activeOpacity={0.8}
          disabled={!isActive}
          onPress={handleOpenMapPress}
        >
          <Ionicons
            name={isActive ? 'map' : 'lock-closed-outline'}
            size={13}
            color={isActive ? '#FFFFFF' : '#94A3B8'}
            style={{ marginRight: 6 }}
          />
          <Text style={[styles.viewMapBtnText, !isActive && styles.viewMapBtnTextDisabled]}>
            {isActive ? 'View Live Map' : 'Map Closed'}
          </Text>
        </TouchableOpacity>

        {isOwner && isActive && (
          <TouchableOpacity
            style={styles.stopBtn}
            activeOpacity={0.8}
            disabled={stopping}
            onPress={handleStop}
          >
            {stopping ? (
              <ActivityIndicator size="small" color="#DC2626" />
            ) : (
              <>
                <Ionicons name="stop-circle-outline" size={13} color="#DC2626" style={{ marginRight: 4 }} />
                <Text style={styles.stopBtnText}>Stop Sharing</Text>
              </>
            )}
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  cardContainer: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 14,
    marginVertical: 4,
    minWidth: 260,
    maxWidth: 320,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  statusIndicatorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  outerPulse: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: 'rgba(10, 132, 255, 0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  outerPulseInactive: {
    backgroundColor: 'rgba(148, 163, 184, 0.15)',
  },
  innerDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#0A84FF',
  },
  innerDotInactive: {
    backgroundColor: '#94A3B8',
  },
  cardHeaderTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
    letterSpacing: -0.2,
  },
  expiryText: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 1,
    fontWeight: '500',
  },
  expiryTextInactive: {
    fontSize: 11,
    color: '#94A3B8',
    marginTop: 1,
    fontWeight: '500',
  },
  modeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EBF5FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  modeBadgeApprox: {
    backgroundColor: '#F1F5F9',
    borderColor: '#CBD5E1',
  },
  modeBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#0A84FF',
  },
  modeBadgeTextApprox: {
    color: '#475569',
  },
  infoBox: {
    backgroundColor: '#F8FAFC',
    padding: 10,
    borderRadius: 10,
    marginVertical: 6,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  infoText: {
    fontSize: 12,
    color: '#475569',
    lineHeight: 16,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 6,
  },
  viewMapBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#0A84FF',
    paddingVertical: 9,
    paddingHorizontal: 12,
    borderRadius: 10,
    shadowColor: '#0A84FF',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.18,
    shadowRadius: 4,
    elevation: 2,
  },
  viewMapBtnDisabled: {
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowOpacity: 0,
    elevation: 0,
  },
  viewMapBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  viewMapBtnTextDisabled: {
    color: '#94A3B8',
  },
  stopBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    paddingVertical: 9,
    paddingHorizontal: 12,
    borderRadius: 10,
  },
  stopBtnText: {
    color: '#DC2626',
    fontSize: 12,
    fontWeight: '700',
  },
});
