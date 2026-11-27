import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  Alert,
  Share,
  Modal,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter, useFocusEffect } from 'expo-router';
import { useAuth } from '../../lib/authContext';
import {
  getTripById,
  getTripMembers,
  getTripJoinRequests,
  getUserJoinedTrips,
  getUserPendingRequests,
  getUserDeclinedRequests,
  requestToJoinTrip,
  retryTripJoinNotification,
  respondToTripJoinRequest,
  isTripSaved,
  toggleTripSave,
} from '../../lib/tripPlanner';
import { getOrCreateTripChat } from '../../lib/groupChat';
import { formatTripDateRangeIN } from '../../lib/indiaData';
import TripImageGallery from '../../components/TripImageGallery';
import Avatar from '../../components/ui/Avatar';
import { FONTS } from '../../lib/theme';

export default function TripDetailRouteScreen() {
  const { id } = useLocalSearchParams();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user, profile } = useAuth();

  const tripId = Array.isArray(id) ? id[0] : id;

  const [trip, setTrip] = useState(null);
  const [members, setMembers] = useState([]);
  const [joinRequests, setJoinRequests] = useState([]);
  const [isJoined, setIsJoined] = useState(false);
  const [isPending, setIsPending] = useState(false);
  const [isDeclined, setIsDeclined] = useState(false);
  const [isSaved, setIsSaved] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [submittingJoin, setSubmittingJoin] = useState(false);
  const [respondingUserId, setRespondingUserId] = useState(null);
  const [infoDialog, setInfoDialog] = useState({ visible: false, icon: 'checkmark-circle', title: '', message: '' });

  const loadTripData = useCallback(async (isRefresh = false) => {
    if (!tripId) {
      setLoading(false);
      return;
    }
    if (isRefresh) setRefreshing(true);
    else setLoading(true);

    try {
      const fetched = await getTripById(tripId, user?.id || null);
      setTrip(fetched || null);

      if (fetched) {
        const [tripMembers, joinedIds, pendingIds, declinedIds, saved] = await Promise.all([
          getTripMembers(fetched.id),
          user?.id ? getUserJoinedTrips(user.id) : Promise.resolve([]),
          user?.id ? getUserPendingRequests(user.id) : Promise.resolve([]),
          user?.id ? getUserDeclinedRequests(user.id) : Promise.resolve([]),
          user?.id ? isTripSaved(fetched.id, user.id) : Promise.resolve(false),
        ]);
        setMembers(Array.isArray(tripMembers) ? tripMembers : []);
        const joined = Array.isArray(joinedIds) && joinedIds.includes(fetched.id);
        const pending = Array.isArray(pendingIds) && pendingIds.includes(fetched.id);
        const declined = Array.isArray(declinedIds) && declinedIds.includes(fetched.id);
        setIsJoined(joined);
        setIsPending(!joined && pending);
        setIsDeclined(!joined && !pending && declined);
        setIsSaved(Boolean(saved));

        if (user?.id && fetched.user_id === user.id) {
          const reqs = await getTripJoinRequests(fetched.id);
          setJoinRequests(Array.isArray(reqs) ? reqs.filter((r) => r.status === 'pending') : []);
        } else {
          setJoinRequests([]);
        }
      }
    } catch (err) {
      console.warn('Error loading trip detail:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [tripId, user?.id]);

  useFocusEffect(
    useCallback(() => {
      loadTripData(false);
    }, [loadTripData])
  );

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)/trips');
    }
  };

  const handleToggleSave = async () => {
    if (!user?.id || !trip?.id) return;
    const res = await toggleTripSave(trip.id, user.id);
    if (res && typeof res.saved === 'boolean') {
      setIsSaved(res.saved);
    }
  };

  const handleShare = async () => {
    if (!trip) return;
    try {
      await Share.share({
        message: `Check out this trip to ${trip.destination} on MaybeWe: ${trip.title}`,
        title: trip.title || trip.destination,
      });
    } catch {}
  };

  const handleRequestToJoin = async () => {
    if (!trip) return;
    if (!user?.id) {
      Alert.alert('Sign In Required', 'Please sign in to request to join this trip.');
      return;
    }
    if (trip.user_id === user.id) {
      Alert.alert('Your Trip', 'You are the host of this trip.');
      return;
    }
    if (isPending || isJoined) return;

    setSubmittingJoin(true);
    try {
      const res = await requestToJoinTrip(
        trip,
        {
          id: user.id,
          name: profile?.name || profile?.full_name || profile?.username || 'Traveler',
          avatar_url: profile?.avatar_url,
          verification_status: profile?.verification_status,
        },
        `Interested in joining your ${trip.destination} trip!`
      );

      if (res.success) {
        setIsPending(true);
        setIsDeclined(false);
        if (res.notificationSent === false) {
          const userPayload = {
            id: user.id,
            name: profile?.name || profile?.full_name || profile?.username || 'Traveler',
          };
          setInfoDialog({
            visible: true,
            icon: 'alert-circle',
            title: 'Request Saved — Notification Pending',
            message: `Your request to join "${trip.title || trip.destination}" was saved, but notifying the host failed (${res.notificationError || 'network error'}).`,
            retryLabel: 'Retry Notification',
            onRetry: async () => {
              const retryRes = await retryTripJoinNotification(trip, userPayload, res.request?.match_id || null);
              setInfoDialog({
                visible: true,
                icon: retryRes.success ? 'paper-plane' : 'alert-circle',
                title: retryRes.success ? 'Notification Sent' : 'Retry Failed',
                message: retryRes.success
                  ? `The host of "${trip.title || trip.destination}" has been notified.`
                  : (retryRes.error || 'Could not deliver notification. Your join request remains saved.'),
              });
            },
          });
        } else {
          setInfoDialog({
            visible: true,
            icon: 'paper-plane',
            title: 'Request Sent',
            message: `Your request to join "${trip.title || trip.destination}" has been sent to the host.`,
          });
        }
      } else {
        if (res.isDuplicate) setIsPending(true);
        setInfoDialog({
          visible: true,
          icon: 'alert-circle',
          title: 'Request Failed',
          message: res.error || 'Could not send join request.',
        });
      }
    } catch {
      setInfoDialog({
        visible: true,
        icon: 'alert-circle',
        title: 'Error',
        message: 'Unable to send join request right now.',
      });
    } finally {
      setSubmittingJoin(false);
    }
  };

  const handleOpenGroupChat = async () => {
    if (!trip || !user?.id) return;
    const chatRes = await getOrCreateTripChat(trip.id, trip.user_id || user.id, {
      title: trip.title,
      destination: trip.destination,
      cover_url: trip.cover_url,
      description: trip.description || trip.looking_for,
    });
    if (chatRes?.success && chatRes.id) {
      router.push({
        pathname: `/chat/${chatRes.id}`,
        params: {
          isGroup: 'true',
          chatGroupId: String(chatRes.id),
          partnerName: chatRes.name || trip.title || `${trip.destination} Trip`,
          partnerAvatar: chatRes.avatar_url || trip.cover_url || '',
          destination: trip.destination || '',
        },
      });
    } else {
      setInfoDialog({
        visible: true,
        icon: 'alert-circle',
        title: 'Group Chat Unavailable',
        message: chatRes?.error || 'Could not open trip group chat.',
      });
    }
  };

  const handleRespondToRequest = async (requesterId, decision) => {
    if (!trip || !user?.id || trip.user_id !== user.id) return;
    setRespondingUserId(requesterId);
    try {
      const res = await respondToTripJoinRequest(trip, requesterId, decision, {
        id: user.id,
        name: profile?.name || profile?.full_name || 'Host',
      });
      if (res.success) {
        setJoinRequests((prev) => prev.filter((r) => r.user_id !== requesterId));
        if (decision === 'accept') {
          const updatedMembers = await getTripMembers(trip.id);
          setMembers(Array.isArray(updatedMembers) ? updatedMembers : []);
        }
        setInfoDialog({
          visible: true,
          icon: decision === 'accept' ? 'checkmark-circle' : 'close-circle',
          title: decision === 'accept' ? 'Traveler Accepted' : 'Request Declined',
          message:
            decision === 'accept'
              ? 'The traveler has been added to this trip and its group chat.'
              : 'The join request has been declined.',
        });
      } else {
        setInfoDialog({
          visible: true,
          icon: 'alert-circle',
          title: 'Action Failed',
          message: res.error || 'Could not update request.',
        });
      }
    } catch {
      setInfoDialog({
        visible: true,
        icon: 'alert-circle',
        title: 'Error',
        message: 'Could not update join request.',
      });
    } finally {
      setRespondingUserId(null);
    }
  };

  if (loading) {
    return (
      <View style={styles.centerContainer}>
        <ActivityIndicator size="large" color="#0A84FF" />
        <Text style={styles.loadingText}>Loading trip details...</Text>
      </View>
    );
  }

  if (!trip) {
    return (
      <View style={[styles.centerContainer, { paddingTop: insets.top }]}>
        <View style={styles.errorIconCircle}>
          <Ionicons name="alert-circle-outline" size={34} color="#EF4444" />
        </View>
        <Text style={styles.errorTitle}>Trip Not Found</Text>
        <Text style={styles.errorSubtitle}>
          This trip may have been deleted, cancelled, or is private.
        </Text>
        <TouchableOpacity style={styles.backFallbackBtn} onPress={handleBack} activeOpacity={0.85}>
          <Text style={styles.backFallbackBtnText}>Go Back</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const isHost = Boolean(user?.id && trip.user_id === user.id);
  const isCancelled = trip.status === 'cancelled';
  const hostName = trip.host?.name || 'Fellow Traveler';
  const dateRange =
    trip.date_from && trip.date_to
      ? formatTripDateRangeIN(trip.date_from, trip.date_to)
      : trip.date_from || 'Flexible Dates';
  const desc = (trip.description || trip.looking_for || '').trim();

  return (
    <View style={styles.root}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 20) + 108 }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => loadTripData(true)}
            tintColor="#0A84FF"
          />
        }
      >
        {/* Top Real Image Gallery (No fake dots for single image) */}
        <View style={styles.heroWrap}>
          <TripImageGallery trip={trip} height={290} />

          <View style={[styles.heroTopBar, { paddingTop: Math.max(insets.top, 16) + 4 }]}>
            <TouchableOpacity
              style={styles.circleBtn}
              onPress={handleBack}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel="Go back"
            >
              <Ionicons name="arrow-back" size={20} color="#0F172A" />
            </TouchableOpacity>

            <View style={styles.heroRightBtns}>
              <TouchableOpacity
                style={styles.circleBtn}
                onPress={handleShare}
                activeOpacity={0.85}
                accessibilityRole="button"
                accessibilityLabel="Share trip"
              >
                <Ionicons name="share-outline" size={20} color="#0F172A" />
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.circleBtn, { marginLeft: 10 }]}
                onPress={handleToggleSave}
                activeOpacity={0.85}
                accessibilityRole="button"
                accessibilityLabel="Save trip"
              >
                <Ionicons
                  name={isSaved ? 'heart' : 'heart-outline'}
                  size={20}
                  color={isSaved ? '#EF4444' : '#0F172A'}
                />
              </TouchableOpacity>
            </View>
          </View>
        </View>

        {/* Details Sheet */}
        <View style={styles.sheet}>
          {isCancelled && (
            <View style={styles.cancelledBanner}>
              <Ionicons name="alert-circle" size={18} color="#EF4444" />
              <Text style={styles.cancelledText}>
                This trip has been cancelled{trip.cancellation_reason ? `: ${trip.cancellation_reason}` : '.'}
              </Text>
            </View>
          )}

          <Text style={styles.tripTitle}>{trip.title || `${trip.destination} Journey`}</Text>

          <View style={styles.routeBadge}>
            <Ionicons name="navigate-circle" size={18} color="#0A84FF" />
            <Text style={styles.routeText}>
              {trip.starting_location
                ? `${trip.starting_location} → ${trip.destination}`
                : trip.destination}
            </Text>
          </View>

          {/* Host Card */}
          <View style={styles.hostCard}>
            <Avatar uri={trip.host?.avatar} name={hostName} size={46} />
            <View style={styles.hostInfo}>
              <View style={styles.hostNameRow}>
                <Text style={styles.hostName}>{hostName}</Text>
                {trip.host?.is_verified && (
                  <Ionicons name="checkmark-circle" size={16} color="#0A84FF" style={{ marginLeft: 5 }} />
                )}
              </View>
              <Text style={styles.hostRole}>Trip Host</Text>
            </View>
            <View style={styles.statusPill}>
              <Text style={styles.statusPillText}>{trip.status}</Text>
            </View>
          </View>

          {/* Key Metadata Grid */}
          <View style={styles.metaGrid}>
            <View style={styles.metaBox}>
              <Ionicons name="calendar-outline" size={18} color="#0A84FF" />
              <Text style={styles.metaLabel}>Dates</Text>
              <Text style={styles.metaValue}>{dateRange}</Text>
            </View>

            <View style={styles.metaBox}>
              <Ionicons name="people-outline" size={18} color="#0A84FF" />
              <Text style={styles.metaLabel}>Travelers</Text>
              <Text style={styles.metaValue}>
                {members.length > 0
                  ? `${members.length} joined${trip.group_size ? ` (${trip.group_size})` : ''}`
                  : trip.group_size || 'Open'}
              </Text>
            </View>

            <View style={styles.metaBox}>
              <Ionicons name="wallet-outline" size={18} color="#0A84FF" />
              <Text style={styles.metaLabel}>Budget</Text>
              <Text style={styles.metaValue}>{trip.budget || 'Flexible'}</Text>
            </View>

            <View style={styles.metaBox}>
              <Ionicons name="compass-outline" size={18} color="#0A84FF" />
              <Text style={styles.metaLabel}>Style</Text>
              <Text style={styles.metaValue}>{trip.travel_style || 'Adventure'}</Text>
            </View>
          </View>

          {/* Description */}
          {!!desc && (
            <View style={styles.sectionBlock}>
              <Text style={styles.sectionHeading}>About This Trip</Text>
              <Text style={styles.descriptionText}>{desc}</Text>
            </View>
          )}

          {/* Host Only: Pending Join Requests */}
          {isHost && (
            <View style={styles.sectionBlock}>
              <Text style={styles.sectionHeading}>
                Join Requests ({joinRequests.length})
              </Text>
              {joinRequests.length === 0 ? (
                <Text style={styles.mutedText}>No pending join requests right now.</Text>
              ) : (
                <View style={styles.requestsList}>
                  {joinRequests.map((req) => (
                    <View key={req.id || req.user_id} style={styles.requestRow}>
                      <TouchableOpacity
                        style={styles.requestProfileTap}
                        activeOpacity={0.75}
                        onPress={() => {
                          if (req.user_id) router.push(`/profile/${req.user_id}`);
                        }}
                        accessibilityRole="button"
                        accessibilityLabel={`View ${req.user_name || 'traveler'} profile`}
                      >
                        <Avatar uri={req.user_avatar} name={req.user_name} size={40} />
                        <View style={styles.requestInfo}>
                          <Text style={styles.requestName}>{req.user_name}</Text>
                          <Text style={styles.requestSub}>Tap to view profile</Text>
                        </View>
                      </TouchableOpacity>
                      <View style={styles.requestActions}>
                        <TouchableOpacity
                          style={styles.declineBtn}
                          onPress={() => handleRespondToRequest(req.user_id, 'reject')}
                          disabled={respondingUserId === req.user_id}
                        >
                          <Ionicons name="close" size={18} color="#EF4444" />
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={styles.approveBtn}
                          onPress={() => handleRespondToRequest(req.user_id, 'accept')}
                          disabled={respondingUserId === req.user_id}
                        >
                          {respondingUserId === req.user_id ? (
                            <ActivityIndicator size="small" color="#FFFFFF" />
                          ) : (
                            <Ionicons name="checkmark" size={18} color="#FFFFFF" />
                          )}
                        </TouchableOpacity>
                      </View>
                    </View>
                  ))}
                </View>
              )}
            </View>
          )}
        </View>
      </ScrollView>

      {/* Bottom Sticky Action Bar */}
      {!isCancelled && (
        <View style={[styles.bottomBar, { paddingBottom: Math.max(insets.bottom, 16) + 8 }]}>
          {isHost ? (
            <TouchableOpacity
              style={styles.primaryActionBtn}
              onPress={handleOpenGroupChat}
              activeOpacity={0.85}
            >
              <Ionicons name="chatbubbles" size={18} color="#FFFFFF" />
              <Text style={styles.primaryActionText}>Open Trip Group Chat</Text>
            </TouchableOpacity>
          ) : isJoined ? (
            <TouchableOpacity
              style={[styles.primaryActionBtn, styles.joinedBtn]}
              onPress={handleOpenGroupChat}
              activeOpacity={0.85}
            >
              <Ionicons name="checkmark-circle" size={18} color="#047857" />
              <Text style={styles.joinedBtnText}>Accepted • Open Group Chat</Text>
            </TouchableOpacity>
          ) : isPending ? (
            <View style={[styles.primaryActionBtn, styles.pendingBtn]}>
              <Ionicons name="time-outline" size={18} color="#0A84FF" />
              <Text style={styles.pendingBtnText}>Requested</Text>
            </View>
          ) : isDeclined ? (
            <View style={[styles.primaryActionBtn, styles.declinedBtn]}>
              <Ionicons name="close-circle-outline" size={18} color="#DC2626" />
              <Text style={styles.declinedBtnText}>Declined</Text>
            </View>
          ) : (
            <TouchableOpacity
              style={styles.primaryActionBtn}
              onPress={handleRequestToJoin}
              disabled={submittingJoin}
              activeOpacity={0.85}
            >
              {submittingJoin ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text style={styles.primaryActionText}>Request to Join</Text>
              )}
            </TouchableOpacity>
          )}
        </View>
      )}
      {/* MaybeWe Blue-and-White Confirmation Modal */}
      <Modal
        visible={infoDialog.visible}
        transparent
        animationType="fade"
        onRequestClose={() => setInfoDialog((prev) => ({ ...prev, visible: false }))}
      >
        <View style={styles.dialogOverlay}>
          <View style={styles.dialogBox}>
            <View
              style={[
                styles.dialogIconCircle,
                infoDialog.icon === 'alert-circle' || infoDialog.icon === 'close-circle'
                  ? { backgroundColor: '#FEE2E2' }
                  : null,
              ]}
            >
              <Ionicons
                name={infoDialog.icon || 'checkmark-circle'}
                size={28}
                color={
                  infoDialog.icon === 'alert-circle' || infoDialog.icon === 'close-circle'
                    ? '#EF4444'
                    : '#0A84FF'
                }
              />
            </View>
            <Text style={styles.dialogTitle}>{infoDialog.title}</Text>
            <Text style={styles.dialogDesc}>{infoDialog.message}</Text>
            {typeof infoDialog.onRetry === 'function' && (
              <TouchableOpacity
                style={[styles.dialogBtn, { marginBottom: 10, flexDirection: 'row', justifyContent: 'center', gap: 6 }]}
                activeOpacity={0.85}
                onPress={infoDialog.onRetry}
              >
                <Ionicons name="refresh" size={16} color="#FFFFFF" />
                <Text style={styles.dialogBtnText}>{infoDialog.retryLabel || 'Retry'}</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity
              style={[
                styles.dialogBtn,
                typeof infoDialog.onRetry === 'function' ? { backgroundColor: '#F0F6FD' } : null,
              ]}
              activeOpacity={0.85}
              onPress={() => setInfoDialog((prev) => ({ ...prev, visible: false, onRetry: null }))}
            >
              <Text
                style={[
                  styles.dialogBtnText,
                  typeof infoDialog.onRetry === 'function' ? { color: '#0A84FF' } : null,
                ]}
              >
                {typeof infoDialog.onRetry === 'function' ? 'Close' : 'Got It'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  scroll: {
    flex: 1,
  },
  centerContainer: {
    flex: 1,
    backgroundColor: '#F4F8FC',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  loadingText: {
    fontFamily: FONTS.medium,
    fontSize: 14,
    color: '#5B6E84',
    marginTop: 12,
  },
  errorIconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#FEE2E2',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  errorTitle: {
    fontFamily: FONTS.extraBold,
    fontSize: 20,
    fontWeight: '800',
    color: '#0B1B30',
  },
  errorSubtitle: {
    fontFamily: FONTS.regular,
    fontSize: 14,
    color: '#5B6E84',
    textAlign: 'center',
    marginTop: 6,
    marginBottom: 20,
  },
  backFallbackBtn: {
    backgroundColor: '#0A84FF',
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 14,
  },
  backFallbackBtnText: {
    fontFamily: FONTS.bold,
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  heroWrap: {
    position: 'relative',
  },
  heroTopBar: {
    position: 'absolute',
    top: 0,
    left: 16,
    right: 16,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  heroRightBtns: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  circleBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      web: { boxShadow: '0 2px 10px rgba(0, 0, 0, 0.14)' },
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.14, shadowRadius: 6 },
      android: { elevation: 3 },
    }),
  },
  sheet: {
    paddingHorizontal: 20,
    paddingTop: 20,
  },
  cancelledBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEE2E2',
    padding: 12,
    borderRadius: 12,
    marginBottom: 14,
    gap: 8,
  },
  cancelledText: {
    flex: 1,
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: '#991B1B',
  },
  tripTitle: {
    fontFamily: FONTS.extraBold,
    fontSize: 25,
    fontWeight: '800',
    color: '#0B1B30',
    letterSpacing: -0.4,
    marginBottom: 10,
  },
  routeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: '#EEF6FF',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 12,
    gap: 6,
    marginBottom: 18,
  },
  routeText: {
    fontFamily: FONTS.semiBold,
    fontSize: 13.5,
    fontWeight: '600',
    color: '#0B1B30',
  },
  hostCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FBFF',
    borderWidth: 1,
    borderColor: '#E3ECF5',
    borderRadius: 16,
    padding: 14,
    marginBottom: 18,
  },
  hostInfo: {
    flex: 1,
    marginLeft: 12,
  },
  hostNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  hostName: {
    fontFamily: FONTS.bold,
    fontSize: 15.5,
    fontWeight: '700',
    color: '#0B1B30',
  },
  hostRole: {
    fontFamily: FONTS.medium,
    fontSize: 12.5,
    color: '#5B6E84',
    marginTop: 2,
  },
  statusPill: {
    backgroundColor: '#E8F7EE',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 10,
  },
  statusPillText: {
    fontFamily: FONTS.semiBold,
    fontSize: 12,
    fontWeight: '600',
    color: '#047857',
    textTransform: 'capitalize',
  },
  metaGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 20,
  },
  metaBox: {
    width: '48%',
    backgroundColor: '#F8FBFF',
    borderWidth: 1,
    borderColor: '#E3ECF5',
    borderRadius: 14,
    padding: 12,
    gap: 4,
  },
  metaLabel: {
    fontFamily: FONTS.medium,
    fontSize: 11.5,
    color: '#64748B',
  },
  metaValue: {
    fontFamily: FONTS.bold,
    fontSize: 13.5,
    fontWeight: '700',
    color: '#0B1B30',
  },
  sectionBlock: {
    marginBottom: 22,
  },
  sectionHeading: {
    fontFamily: FONTS.extraBold,
    fontSize: 17,
    fontWeight: '800',
    color: '#0B1B30',
    marginBottom: 10,
  },
  descriptionText: {
    fontFamily: FONTS.regular,
    fontSize: 14.5,
    lineHeight: 22,
    color: '#334155',
  },
  mutedText: {
    fontFamily: FONTS.regular,
    fontSize: 13.5,
    color: '#64748B',
  },
  requestsList: {
    gap: 10,
  },
  requestRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FBFF',
    borderWidth: 1,
    borderColor: '#E3ECF5',
    borderRadius: 14,
    padding: 12,
  },
  requestInfo: {
    flex: 1,
    marginLeft: 10,
  },
  requestName: {
    fontFamily: FONTS.bold,
    fontSize: 14.5,
    fontWeight: '700',
    color: '#0B1B30',
  },
  requestSub: {
    fontFamily: FONTS.regular,
    fontSize: 12,
    color: '#64748B',
  },
  requestActions: {
    flexDirection: 'row',
    gap: 8,
  },
  declineBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#FEE2E2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  approveBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#0A84FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bottomBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E3ECF5',
    paddingHorizontal: 20,
    paddingTop: 12,
  },
  primaryActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#0A84FF',
    paddingVertical: 14,
    borderRadius: 14,
    gap: 8,
  },
  primaryActionText: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  secondaryActionBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#EEF6FF',
    paddingVertical: 14,
    borderRadius: 14,
  },
  secondaryActionText: {
    fontFamily: FONTS.bold,
    fontSize: 14.5,
    fontWeight: '700',
    color: '#0A84FF',
  },
  joinedBtn: {
    backgroundColor: '#E8F7EE',
  },
  joinedBtnText: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    fontWeight: '700',
    color: '#047857',
  },
  pendingBtn: {
    backgroundColor: '#EAF3FF',
  },
  pendingBtnText: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    fontWeight: '700',
    color: '#0A84FF',
  },
  declinedBtn: {
    backgroundColor: '#FEE2E2',
  },
  declinedBtnText: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    fontWeight: '700',
    color: '#DC2626',
  },
  requestProfileTap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    marginRight: 8,
  },
  dialogOverlay: {
    flex: 1,
    backgroundColor: 'rgba(11, 27, 48, 0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  dialogBox: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E3ECF5',
  },
  dialogIconCircle: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: '#EAF3FF',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  dialogTitle: {
    fontFamily: FONTS.extraBold,
    fontSize: 19,
    fontWeight: '800',
    color: '#0B1B30',
    textAlign: 'center',
    marginBottom: 8,
  },
  dialogDesc: {
    fontFamily: FONTS.regular,
    fontSize: 14,
    lineHeight: 20,
    color: '#475569',
    textAlign: 'center',
    marginBottom: 20,
  },
  dialogBtn: {
    width: '100%',
    backgroundColor: '#0A84FF',
    paddingVertical: 13,
    borderRadius: 14,
    alignItems: 'center',
  },
  dialogBtnText: {
    fontFamily: FONTS.bold,
    fontSize: 14.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
