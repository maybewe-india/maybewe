// ============================================================================
// MAYBEWE COMMUNITY HANGOUTS DISCOVERY SCREEN (frontend/app/hangouts.jsx)
// Clean, trustworthy community meetup discovery & host management.
// Public cards display ONLY general area (e.g. "Indiranagar, Bengaluru").
// Exact meeting address & instructions unlock only for host & approved guests.
// ============================================================================

import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  RefreshControl,
  Alert,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FONTS } from '../lib/theme';
import { useAuth } from '../lib/authContext';
import {
  fetchDiscoverHangouts,
  joinHangout,
  leaveHangout,
  cancelHangout,
  respondToHangoutJoinRequest,
  formatFullMeetingAddress,
} from '../lib/hangouts';
import { getCurrentDeviceLocation } from '../lib/locationPickerService';
import CreateHangoutModal from '../components/CreateHangoutModal';
import MaybeWeBrandLogo from '../components/ui/MaybeWeBrandLogo';

const FILTER_TABS = [
  { id: 'all', label: 'All Hangouts' },
  { id: 'nearby', label: 'Nearby' },
  { id: 'upcoming', label: 'Upcoming' },
  { id: 'mine', label: 'My Hangouts' },
];

export default function HangoutsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const auth = useAuth?.() || {};
  const currentUser = auth.user || auth.profile || null;
  const currentUserId = currentUser?.id || currentUser?.user_id || null;

  const [activeTab, setActiveTab] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [hangouts, setHangouts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [actionLoadingId, setActionLoadingId] = useState(null);

  // Separate GPS state strictly for Nearby Hangouts discovery
  const [userCoords, setUserCoords] = useState(null);
  const [userLocationName, setUserLocationName] = useState('India');
  const [isLocatingGPS, setIsLocatingGPS] = useState(false);

  const [createModalVisible, setCreateModalVisible] = useState(false);

  // Optional GPS detection for Nearby discovery only (never used for hosting address)
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const gpsRes = await getCurrentDeviceLocation();
        if (mounted && gpsRes.success && gpsRes.location) {
          setUserCoords({
            latitude: gpsRes.location.latitude,
            longitude: gpsRes.location.longitude,
          });
          if (gpsRes.location.destination) {
            setUserLocationName(gpsRes.location.destination);
          }
        }
      } catch {}
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const loadHangouts = useCallback(
    async (isPullRefresh = false) => {
      if (!isPullRefresh) setLoading(true);
      setErrorMsg('');
      try {
        const list = await fetchDiscoverHangouts({
          userCoords,
          search: searchQuery,
          currentUserId,
          status: activeTab,
        });

        let processed = [...list];
        if (activeTab === 'nearby') {
          processed.sort((a, b) => {
            if (a.distance_km == null && b.distance_km == null) return 0;
            if (a.distance_km == null) return 1;
            if (b.distance_km == null) return -1;
            return a.distance_km - b.distance_km;
          });
        }

        setHangouts(processed);
      } catch {
        setErrorMsg('Could not load hangouts. Please pull to refresh.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [userCoords, searchQuery, currentUserId, activeTab]
  );

  useEffect(() => {
    loadHangouts();
  }, [loadHangouts]);

  const onRefresh = () => {
    setRefreshing(true);
    loadHangouts(true);
  };

  const handleRefreshGPS = async () => {
    setIsLocatingGPS(true);
    try {
      const res = await getCurrentDeviceLocation();
      if (res.success && res.location) {
        setUserCoords({
          latitude: res.location.latitude,
          longitude: res.location.longitude,
        });
        if (res.location.destination) {
          setUserLocationName(res.location.destination);
        }
        loadHangouts(true);
      } else {
        Alert.alert('Location Unavailable', res.error || 'Could not access device location.');
      }
    } catch (err) {
      Alert.alert('Location Error', err.message || 'Error updating location.');
    } finally {
      setIsLocatingGPS(false);
    }
  };

  const handleJoin = async (hangout) => {
    if (!currentUserId) {
      Alert.alert('Sign In Required', 'Please sign in to join community hangouts.', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Sign In', onPress: () => router.push('/(auth)/login') },
      ]);
      return;
    }

    setActionLoadingId(hangout.id);
    try {
      const res = await joinHangout(hangout.id, currentUser);
      Alert.alert(
        res?.pending ? 'Request Sent' : 'Meetup Joined',
        res?.message || `You're on the list for "${hangout.title}".`
      );
      loadHangouts(true);
    } catch (err) {
      if (err.isVerificationRequired) {
        Alert.alert(
          'Identity Verification Required',
          'You must verify your government ID and selfie before joining community hangouts.',
          [
            { text: 'Later', style: 'cancel' },
            { text: 'Verify Now', onPress: () => router.push('/(auth)/verification') },
          ]
        );
      } else {
        Alert.alert('Cannot Join Hangout', err.message || 'Failed to join this hangout.');
      }
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleRespondJoinRequest = async (hangout, requesterId, decision) => {
    setActionLoadingId(`${hangout.id}_${requesterId}`);
    try {
      await respondToHangoutJoinRequest(hangout.id, requesterId, decision, currentUserId);
      loadHangouts(true);
    } catch (err) {
      Alert.alert('Error', err.message || 'Could not update request.');
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleLeave = (hangout) => {
    Alert.alert(
      'Leave Hangout',
      `Are you sure you want to leave "${hangout.title}"?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Leave',
          style: 'destructive',
          onPress: async () => {
            setActionLoadingId(hangout.id);
            try {
              await leaveHangout(hangout.id, currentUserId);
              loadHangouts(true);
            } catch (err) {
              Alert.alert('Error', err.message || 'Could not leave hangout.');
            } finally {
              setActionLoadingId(null);
            }
          },
        },
      ]
    );
  };

  const handleCancel = (hangout) => {
    Alert.alert(
      'Cancel Hangout',
      `Are you sure you want to cancel "${hangout.title}"? This cannot be undone.`,
      [
        { text: 'Keep It', style: 'cancel' },
        {
          text: 'Cancel Hangout',
          style: 'destructive',
          onPress: async () => {
            setActionLoadingId(hangout.id);
            try {
              await cancelHangout(hangout.id, currentUserId);
              Alert.alert('Hangout Cancelled', 'The hangout has been cancelled.');
              loadHangouts(true);
            } catch (err) {
              Alert.alert('Error', err.message || 'Could not cancel hangout.');
            } finally {
              setActionLoadingId(null);
            }
          },
        },
      ]
    );
  };

  // Respect address privacy on map links: only pass exact coordinates/address to authorized guests
  const handleViewOnMap = (hangout) => {
    if (hangout.can_view_exact_address && hangout.latitude != null && hangout.longitude != null) {
      router.push({
        pathname: '/(tabs)/discovery',
        params: {
          lat: String(hangout.latitude),
          lng: String(hangout.longitude),
          name: hangout.general_area || hangout.title,
          address: hangout.place_address || hangout.general_area || '',
        },
      });
    } else if (hangout.destination || hangout.general_area) {
      router.push({
        pathname: '/(tabs)/discovery',
        params: {
          destination: hangout.destination || hangout.city || hangout.general_area,
          name: hangout.general_area || hangout.destination,
        },
      });
    } else {
      router.push('/(tabs)/discovery');
    }
  };

  const handleOpenChat = (hangout) => {
    router.push({
      pathname: `/chat/${hangout.id}`,
      params: {
        title: hangout.title,
        isGroup: 'true',
      },
    });
  };

  return (
    <View style={styles.screenRoot}>
      <StatusBar style="dark" />

      {/* Header */}
      <View style={[styles.headerContainer, { paddingTop: Math.max(insets.top, 14) }]}>
        <View style={styles.headerTopRow}>
          <TouchableOpacity
            onPress={() => {
              if (router.canGoBack()) {
                router.back();
              } else {
                router.replace('/(tabs)');
              }
            }}
            style={styles.backButton}
            activeOpacity={0.75}
            accessibilityLabel="Back"
          >
            <Ionicons name="arrow-back" size={20} color="#0F172A" />
          </TouchableOpacity>

          <View style={styles.brandCenter}>
            <MaybeWeBrandLogo height={22} style={styles.brandLogo} />
          </View>

          <TouchableOpacity
            onPress={() => setCreateModalVisible(true)}
            style={styles.hostPrimaryBtn}
            activeOpacity={0.85}
            accessibilityLabel="Host a Hangout"
          >
            <Text style={styles.hostPrimaryBtnText}>Host a Hangout</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.titleBlock}>
          <Text style={styles.pageTitle}>Community Hangouts</Text>
          <Text style={styles.pageSubtitle}>
            Join local meetups or host one at an address of your choice
          </Text>
        </View>

        {/* Search Bar */}
        <View style={styles.searchBarWrapper}>
          <Ionicons name="search" size={17} color="#94A3B8" style={styles.searchIcon} />
          <TextInput
            style={styles.searchBarInput}
            placeholder="Search hangouts, areas, or cities..."
            placeholderTextColor="#94A3B8"
            value={searchQuery}
            onChangeText={setSearchQuery}
            returnKeyType="search"
          />
          {searchQuery ? (
            <TouchableOpacity onPress={() => setSearchQuery('')} style={styles.clearSearchBtn}>
              <Ionicons name="close-circle" size={17} color="#94A3B8" />
            </TouchableOpacity>
          ) : null}
        </View>

        {/* Filter Tabs */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.tabsScrollContent}
        >
          {FILTER_TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <TouchableOpacity
                key={tab.id}
                onPress={() => setActiveTab(tab.id)}
                style={[styles.tabChip, active && styles.tabChipActive]}
                activeOpacity={0.8}
              >
                {tab.id === 'nearby' && (
                  <Ionicons
                    name="navigate"
                    size={12}
                    color={active ? '#FFFFFF' : '#0A84FF'}
                    style={{ marginRight: 5 }}
                  />
                )}
                <Text style={[styles.tabChipText, active && styles.tabChipTextActive]}>
                  {tab.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {/* Nearby Discovery Location Context (Optional GPS) */}
        <View style={styles.locationContextBar}>
          <View style={styles.locationContextLeft}>
            <Ionicons name="location-sharp" size={14} color="#0A84FF" />
            <Text style={styles.locationContextText} numberOfLines={1}>
              {userCoords ? `Nearby ${userLocationName}` : `Discovering in ${userLocationName}`}
            </Text>
          </View>
          <TouchableOpacity
            onPress={handleRefreshGPS}
            disabled={isLocatingGPS}
            style={styles.gpsRefreshBtn}
            activeOpacity={0.7}
          >
            {isLocatingGPS ? (
              <ActivityIndicator size="small" color="#0A84FF" />
            ) : (
              <>
                <Ionicons name="locate-outline" size={13} color="#0A84FF" />
                <Text style={styles.gpsRefreshText}>Update Location</Text>
              </>
            )}
          </TouchableOpacity>
        </View>
      </View>

      {/* Main List */}
      <ScrollView
        style={styles.listScrollView}
        contentContainerStyle={[
          styles.listScrollContent,
          { paddingBottom: Math.max(insets.bottom, 24) + 32 },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#0A84FF" />
        }
      >
        {loading && !refreshing ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color="#0A84FF" />
            <Text style={styles.loadingText}>Finding community hangouts...</Text>
          </View>
        ) : errorMsg ? (
          <View style={styles.errorContainer}>
            <Ionicons name="alert-circle-outline" size={36} color="#DC2626" />
            <Text style={styles.errorTitle}>Could not load hangouts</Text>
            <Text style={styles.errorSubtitle}>{errorMsg}</Text>
            <TouchableOpacity onPress={() => loadHangouts()} style={styles.retryBtn}>
              <Text style={styles.retryBtnText}>Retry</Text>
            </TouchableOpacity>
          </View>
        ) : hangouts.length === 0 ? (
          <View style={styles.emptyContainer}>
            <View style={styles.emptyIconBox}>
              <Ionicons name="people-outline" size={34} color="#0A84FF" />
            </View>
            <Text style={styles.emptyTitle}>
              {activeTab === 'mine'
                ? 'No Hangouts Yet'
                : activeTab === 'nearby'
                ? 'No Nearby Hangouts Found'
                : 'No Hangouts Found'}
            </Text>
            <Text style={styles.emptySubtitle}>
              {activeTab === 'mine'
                ? 'You have not hosted or joined a hangout yet. Use "Host a Hangout" above to start one.'
                : 'Try adjusting your search or filter, or host a new hangout in your area.'}
            </Text>
          </View>
        ) : (
          <View style={styles.cardsContainer}>
            {hangouts.map((hangout) => {
              const isActionLoading = actionLoadingId === hangout.id;
              const maxCap = hangout.max_travelers || 6;
              const filledCount = hangout.member_count || 1;
              const isFull = filledCount >= maxCap;
              const generalArea = hangout.general_area || hangout.destination || 'Location TBA';
              const exactFormatted = hangout.can_view_exact_address
                ? (hangout.private_address
                    ? formatFullMeetingAddress(hangout.private_address)
                    : hangout.place_address)
                : null;

              return (
                <View key={hangout.id} style={styles.hangoutCard}>
                  {/* Header: Host & Policy */}
                  <View style={styles.cardHeader}>
                    <View style={styles.hostRow}>
                      <View style={styles.hostAvatarBox}>
                        <Ionicons name="person" size={16} color="#0A84FF" />
                      </View>
                      <View style={{ marginLeft: 10, flex: 1 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                          <Text style={styles.hostName} numberOfLines={1}>
                            {hangout.creator_name || 'Traveler'}
                          </Text>
                          {hangout.is_organizer && (
                            <View style={styles.hostBadge}>
                              <Text style={styles.hostBadgeText}>Host</Text>
                            </View>
                          )}
                        </View>
                        <Text style={styles.destinationSub}>{generalArea}</Text>
                      </View>
                    </View>

                    <View
                      style={[
                        styles.statusPill,
                        hangout.join_policy === 'approval_required'
                          ? styles.statusPillApproval
                          : styles.statusPillOpen,
                      ]}
                    >
                      <Text
                        style={[
                          styles.statusPillText,
                          hangout.join_policy === 'approval_required'
                            ? styles.statusPillTextApproval
                            : styles.statusPillTextOpen,
                        ]}
                      >
                        {hangout.join_policy === 'approval_required' ? 'Host Approval' : 'Open'}
                      </Text>
                    </View>
                  </View>

                  {/* Title & Description */}
                  <Text style={styles.hangoutTitle}>{hangout.title}</Text>
                  {hangout.description ? (
                    <Text style={styles.hangoutDescription} numberOfLines={3}>
                      {hangout.description}
                    </Text>
                  ) : null}

                  {/* Public General Area Card */}
                  <View style={styles.locationSection}>
                    <View style={styles.locationInfoLeft}>
                      <Ionicons name="location-outline" size={16} color="#0A84FF" style={{ marginRight: 8 }} />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.locationAreaLabel}>General Area</Text>
                        <Text style={styles.locationAreaValue} numberOfLines={1}>
                          {generalArea}
                        </Text>
                      </View>
                    </View>

                    <TouchableOpacity
                      onPress={() => handleViewOnMap(hangout)}
                      style={styles.viewMapBtn}
                      activeOpacity={0.75}
                    >
                      <Ionicons name="map-outline" size={13} color="#0A84FF" />
                      <Text style={styles.viewMapBtnText}>Map</Text>
                    </TouchableOpacity>
                  </View>

                  {/* Private Exact Meeting Details (Unlocked ONLY for Host & Confirmed Guests) */}
                  {hangout.can_view_exact_address && exactFormatted ? (
                    <View style={styles.unlockedAddressBox}>
                      <View style={styles.unlockedHeaderRow}>
                        <Ionicons name="lock-open-outline" size={14} color="#059669" />
                        <Text style={styles.unlockedHeaderText}>Exact Meeting Address</Text>
                      </View>
                      <Text style={styles.unlockedAddressText}>{exactFormatted}</Text>
                      {hangout.private_address?.meeting_instructions ? (
                        <Text style={styles.unlockedInstructionsText}>
                          Instructions: {hangout.private_address.meeting_instructions}
                        </Text>
                      ) : null}
                    </View>
                  ) : hangout.is_pending ? (
                    <View style={styles.lockedAddressBox}>
                      <Ionicons name="time-outline" size={14} color="#D97706" />
                      <Text style={styles.lockedPendingText}>
                        Request pending. Exact address unlocks once the host approves you.
                      </Text>
                    </View>
                  ) : (
                    <View style={styles.lockedAddressBox}>
                      <Ionicons name="lock-closed-outline" size={14} color="#64748B" />
                      <Text style={styles.lockedAddressText}>
                        Exact meeting address is shared only with confirmed participants.
                      </Text>
                    </View>
                  )}

                  {/* Date, Time, Distance */}
                  <View style={styles.metaRow}>
                    <View style={styles.metaItem}>
                      <Ionicons name="calendar-outline" size={13} color="#64748B" />
                      <Text style={styles.metaText}>{hangout.target_date || 'Upcoming'}</Text>
                    </View>
                    <View style={styles.metaItem}>
                      <Ionicons name="time-outline" size={13} color="#64748B" />
                      <Text style={styles.metaText}>{hangout.target_time || 'Flexible'}</Text>
                    </View>
                    {hangout.distance_km != null && (
                      <View style={styles.distanceBadge}>
                        <Ionicons name="navigate-outline" size={11} color="#0A84FF" />
                        <Text style={styles.distanceBadgeText}>{hangout.distance_km} km away</Text>
                      </View>
                    )}
                  </View>

                  {/* Capacity */}
                  <View style={styles.capacityRow}>
                    <View style={styles.capacityLeft}>
                      <Ionicons name="people" size={14} color="#64748B" />
                      <Text style={styles.capacityText}>
                        {filledCount} of {maxCap} spots filled
                      </Text>
                    </View>
                    <View style={styles.capacityBarBackground}>
                      <View
                        style={[
                          styles.capacityBarFill,
                          { width: `${Math.min(100, Math.round((filledCount / maxCap) * 100))}%` },
                        ]}
                      />
                    </View>
                  </View>

                  {/* Host Pending Join Requests */}
                  {hangout.is_organizer && hangout.pending_members?.length > 0 && (
                    <View style={styles.pendingRequestsBox}>
                      <Text style={styles.pendingRequestsTitle}>
                        Pending Join Requests ({hangout.pending_members.length})
                      </Text>
                      {hangout.pending_members.map((pm) => {
                        const reqUserId = pm.user_id || pm.id;
                        return (
                          <View key={reqUserId} style={styles.pendingReqRow}>
                            <Text style={styles.pendingReqName} numberOfLines={1}>
                              {pm.name || 'Traveler'}
                            </Text>
                            <View style={styles.pendingReqBtns}>
                              <TouchableOpacity
                                style={styles.approveReqBtn}
                                onPress={() => handleRespondJoinRequest(hangout, reqUserId, 'approve')}
                              >
                                <Text style={styles.approveReqText}>Approve</Text>
                              </TouchableOpacity>
                              <TouchableOpacity
                                style={styles.declineReqBtn}
                                onPress={() => handleRespondJoinRequest(hangout, reqUserId, 'decline')}
                              >
                                <Text style={styles.declineReqText}>Decline</Text>
                              </TouchableOpacity>
                            </View>
                          </View>
                        );
                      })}
                    </View>
                  )}

                  {/* Card Actions */}
                  <View style={styles.cardActionsRow}>
                    {hangout.is_organizer ? (
                      <>
                        <TouchableOpacity
                          onPress={() => handleOpenChat(hangout)}
                          style={styles.chatActionBtn}
                          activeOpacity={0.8}
                        >
                          <Ionicons name="chatbubbles-outline" size={15} color="#0A84FF" />
                          <Text style={styles.chatActionBtnText}>Group Chat</Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                          onPress={() => handleCancel(hangout)}
                          disabled={isActionLoading}
                          style={styles.cancelActionBtn}
                          activeOpacity={0.8}
                        >
                          {isActionLoading ? (
                            <ActivityIndicator size="small" color="#DC2626" />
                          ) : (
                            <Text style={styles.cancelActionBtnText}>Cancel</Text>
                          )}
                        </TouchableOpacity>
                      </>
                    ) : hangout.is_joined ? (
                      <>
                        <TouchableOpacity
                          onPress={() => handleOpenChat(hangout)}
                          style={styles.chatActionBtn}
                          activeOpacity={0.8}
                        >
                          <Ionicons name="chatbubbles-outline" size={15} color="#0A84FF" />
                          <Text style={styles.chatActionBtnText}>Group Chat</Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                          onPress={() => handleLeave(hangout)}
                          disabled={isActionLoading}
                          style={styles.leaveActionBtn}
                          activeOpacity={0.8}
                        >
                          {isActionLoading ? (
                            <ActivityIndicator size="small" color="#64748B" />
                          ) : (
                            <Text style={styles.leaveActionBtnText}>Leave</Text>
                          )}
                        </TouchableOpacity>
                      </>
                    ) : hangout.is_pending ? (
                      <View style={styles.pendingStatusBtn}>
                        <Ionicons name="time-outline" size={15} color="#D97706" />
                        <Text style={styles.pendingStatusText}>Approval Pending</Text>
                      </View>
                    ) : (
                      <TouchableOpacity
                        onPress={() => handleJoin(hangout)}
                        disabled={isActionLoading || isFull}
                        style={[styles.joinActionBtn, isFull && styles.joinActionBtnFull]}
                        activeOpacity={0.85}
                      >
                        {isActionLoading ? (
                          <ActivityIndicator size="small" color="#FFFFFF" />
                        ) : (
                          <Text style={styles.joinActionBtnText}>
                            {isFull
                              ? 'Hangout Full'
                              : hangout.join_policy === 'approval_required'
                              ? 'Request to Join'
                              : 'Join Hangout'}
                          </Text>
                        )}
                      </TouchableOpacity>
                    )}
                  </View>
                </View>
              );
            })}
          </View>
        )}
      </ScrollView>

      {/* Host a Hangout Modal */}
      <CreateHangoutModal
        visible={createModalVisible}
        onClose={() => setCreateModalVisible(false)}
        onCreated={() => {
          setCreateModalVisible(false);
          loadHangouts(true);
        }}
        currentUser={currentUser}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screenRoot: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  headerContainer: {
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    paddingHorizontal: 16,
    paddingBottom: 12,
  },
  headerTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  backButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandCenter: {
    flex: 1,
    alignItems: 'center',
  },
  brandLogo: {
    resizeMode: 'contain',
  },
  hostPrimaryBtn: {
    backgroundColor: '#0A84FF',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
  },
  hostPrimaryBtnText: {
    fontFamily: FONTS.bold,
    fontSize: 13,
    color: '#FFFFFF',
  },
  titleBlock: {
    marginBottom: 12,
  },
  pageTitle: {
    fontFamily: FONTS.bold,
    fontSize: 21,
    color: '#0F172A',
  },
  pageSubtitle: {
    fontFamily: FONTS.regular,
    fontSize: 13,
    color: '#64748B',
    marginTop: 2,
  },
  searchBarWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F1F5F9',
    borderRadius: 12,
    paddingHorizontal: 12,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  searchIcon: {
    marginRight: 8,
  },
  searchBarInput: {
    flex: 1,
    paddingVertical: 9,
    fontSize: 14,
    fontFamily: FONTS.regular,
    color: '#0F172A',
  },
  clearSearchBtn: {
    padding: 4,
  },
  tabsScrollContent: {
    gap: 8,
    paddingBottom: 4,
  },
  tabChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 18,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  tabChipActive: {
    backgroundColor: '#0A84FF',
    borderColor: '#0A84FF',
  },
  tabChipText: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: '#475569',
  },
  tabChipTextActive: {
    color: '#FFFFFF',
    fontFamily: FONTS.semiBold,
  },
  locationContextBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 10,
    marginTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  locationContextLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flex: 1,
  },
  locationContextText: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: '#334155',
  },
  gpsRefreshBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: '#EFF6FF',
  },
  gpsRefreshText: {
    fontFamily: FONTS.semiBold,
    fontSize: 11,
    color: '#0A84FF',
  },
  listScrollView: {
    flex: 1,
  },
  listScrollContent: {
    paddingHorizontal: 16,
    paddingTop: 16,
  },
  loadingContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 56,
    gap: 12,
  },
  loadingText: {
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: '#64748B',
  },
  errorContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 40,
    paddingHorizontal: 20,
    gap: 8,
  },
  errorTitle: {
    fontFamily: FONTS.bold,
    fontSize: 16,
    color: '#0F172A',
  },
  errorSubtitle: {
    fontFamily: FONTS.regular,
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
  },
  retryBtn: {
    backgroundColor: '#0A84FF',
    paddingHorizontal: 18,
    paddingVertical: 9,
    borderRadius: 10,
    marginTop: 6,
  },
  retryBtnText: {
    fontFamily: FONTS.semiBold,
    fontSize: 13,
    color: '#FFFFFF',
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 52,
    paddingHorizontal: 24,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  emptyIconBox: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  emptyTitle: {
    fontFamily: FONTS.bold,
    fontSize: 17,
    color: '#0F172A',
    marginBottom: 6,
  },
  emptySubtitle: {
    fontFamily: FONTS.regular,
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 19,
  },
  cardsContainer: {
    gap: 14,
  },
  hangoutCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  hostRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  hostAvatarBox: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  hostName: {
    fontFamily: FONTS.bold,
    fontSize: 14,
    color: '#0F172A',
  },
  hostBadge: {
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  hostBadgeText: {
    fontFamily: FONTS.bold,
    fontSize: 10,
    color: '#0A84FF',
  },
  destinationSub: {
    fontFamily: FONTS.regular,
    fontSize: 12,
    color: '#64748B',
    marginTop: 1,
  },
  statusPill: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
  },
  statusPillOpen: {
    backgroundColor: '#EFF6FF',
  },
  statusPillApproval: {
    backgroundColor: '#FFFBEB',
  },
  statusPillText: {
    fontFamily: FONTS.semiBold,
    fontSize: 11,
  },
  statusPillTextOpen: {
    color: '#0A84FF',
  },
  statusPillTextApproval: {
    color: '#D97706',
  },
  hangoutTitle: {
    fontFamily: FONTS.bold,
    fontSize: 17,
    color: '#0F172A',
    marginBottom: 4,
  },
  hangoutDescription: {
    fontFamily: FONTS.regular,
    fontSize: 13,
    color: '#475569',
    lineHeight: 19,
    marginBottom: 12,
  },
  locationSection: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 10,
  },
  locationInfoLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 10,
  },
  locationAreaLabel: {
    fontFamily: FONTS.medium,
    fontSize: 10,
    color: '#64748B',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  locationAreaValue: {
    fontFamily: FONTS.bold,
    fontSize: 13,
    color: '#0F172A',
    marginTop: 1,
  },
  viewMapBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    gap: 4,
  },
  viewMapBtnText: {
    fontFamily: FONTS.semiBold,
    fontSize: 12,
    color: '#0A84FF',
  },
  unlockedAddressBox: {
    backgroundColor: '#ECFDF5',
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: '#A7F3D0',
    marginBottom: 10,
  },
  unlockedHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginBottom: 3,
  },
  unlockedHeaderText: {
    fontFamily: FONTS.bold,
    fontSize: 11,
    color: '#059669',
  },
  unlockedAddressText: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: '#065F46',
    lineHeight: 17,
  },
  unlockedInstructionsText: {
    fontFamily: FONTS.regular,
    fontSize: 11,
    color: '#047857',
    marginTop: 4,
  },
  lockedAddressBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#F8FAFC',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginBottom: 10,
  },
  lockedAddressText: {
    flex: 1,
    fontFamily: FONTS.regular,
    fontSize: 11,
    color: '#64748B',
  },
  lockedPendingText: {
    flex: 1,
    fontFamily: FONTS.medium,
    fontSize: 11,
    color: '#B45309',
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 12,
    marginBottom: 10,
  },
  metaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  metaText: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: '#475569',
  },
  distanceBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  distanceBadgeText: {
    fontFamily: FONTS.semiBold,
    fontSize: 11,
    color: '#0A84FF',
  },
  capacityRow: {
    marginBottom: 12,
  },
  capacityLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 5,
  },
  capacityText: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: '#475569',
  },
  capacityBarBackground: {
    height: 6,
    backgroundColor: '#E2E8F0',
    borderRadius: 3,
    overflow: 'hidden',
  },
  capacityBarFill: {
    height: '100%',
    backgroundColor: '#0A84FF',
    borderRadius: 3,
  },
  pendingRequestsBox: {
    backgroundColor: '#FFFBEB',
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: '#FDE68A',
    marginBottom: 12,
    gap: 8,
  },
  pendingRequestsTitle: {
    fontFamily: FONTS.bold,
    fontSize: 12,
    color: '#92400E',
  },
  pendingReqRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  pendingReqName: {
    fontFamily: FONTS.semiBold,
    fontSize: 13,
    color: '#0F172A',
    flex: 1,
  },
  pendingReqBtns: {
    flexDirection: 'row',
    gap: 6,
  },
  approveReqBtn: {
    backgroundColor: '#0A84FF',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
  },
  approveReqText: {
    fontFamily: FONTS.semiBold,
    fontSize: 11,
    color: '#FFFFFF',
  },
  declineReqBtn: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
  },
  declineReqText: {
    fontFamily: FONTS.semiBold,
    fontSize: 11,
    color: '#475569',
  },
  cardActionsRow: {
    flexDirection: 'row',
    gap: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  chatActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#EFF6FF',
    paddingVertical: 10,
    borderRadius: 10,
    gap: 6,
  },
  chatActionBtnText: {
    fontFamily: FONTS.bold,
    fontSize: 13,
    color: '#0A84FF',
  },
  cancelActionBtn: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: '#FEF2F2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelActionBtnText: {
    fontFamily: FONTS.bold,
    fontSize: 13,
    color: '#DC2626',
  },
  leaveActionBtn: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  leaveActionBtnText: {
    fontFamily: FONTS.semiBold,
    fontSize: 13,
    color: '#475569',
  },
  pendingStatusBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#FFFBEB',
    paddingVertical: 10,
    borderRadius: 10,
  },
  pendingStatusText: {
    fontFamily: FONTS.bold,
    fontSize: 13,
    color: '#D97706',
  },
  joinActionBtn: {
    flex: 1,
    backgroundColor: '#0A84FF',
    paddingVertical: 11,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  joinActionBtnFull: {
    backgroundColor: '#94A3B8',
  },
  joinActionBtnText: {
    fontFamily: FONTS.bold,
    fontSize: 14,
    color: '#FFFFFF',
  },
});
