// ============================================================================
// MAYBEWE HANGOUTS DISCOVERY SCREEN (frontend/app/hangouts.jsx)
// Dedicated travel meetup exploration and host management screen.
// Real data from Supabase backend. Zero fake demo profiles or listings.
// Live location & GPS proximity sorting, map integration, real joining.
// ============================================================================

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Image,
  ActivityIndicator,
  RefreshControl,
  Alert,
  Dimensions,
  Platform,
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
} from '../lib/hangouts';
import { getCurrentDeviceLocation } from '../lib/locationPickerService';
import CreateHangoutModal from '../components/CreateHangoutModal';
import MaybeWeBrandLogo from '../components/ui/MaybeWeBrandLogo';

const { width: SCREEN_W } = Dimensions.get('window');

const FILTER_TABS = [
  { id: 'all', label: 'All Hangouts' },
  { id: 'nearby', label: 'Nearby (GPS)' },
  { id: 'upcoming', label: 'Upcoming' },
  { id: 'mine', label: 'My Hangouts' },
];

export default function HangoutsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const auth = useAuth?.() || {};
  const currentUser = auth.user || auth.profile || null;
  const currentUserId = currentUser?.id || currentUser?.user_id || null;

  // Screen states
  const [activeTab, setActiveTab] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [hangouts, setHangouts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [actionLoadingId, setActionLoadingId] = useState(null);

  // User location / GPS state
  const [userCoords, setUserCoords] = useState(null);
  const [userLocationName, setUserLocationName] = useState('India');
  const [isLocatingGPS, setIsLocatingGPS] = useState(false);

  // Create Modal state
  const [createModalVisible, setCreateModalVisible] = useState(false);

  // Fetch device GPS on mount for distance computation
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

  // Fetch hangouts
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

        // If 'nearby' tab is active, sort by distance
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
      } catch (err) {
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

  // Trigger manual GPS detection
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
        Alert.alert('GPS Notice', res.error || 'Could not access device GPS.');
      }
    } catch (err) {
      Alert.alert('GPS Error', err.message || 'Error updating location.');
    } finally {
      setIsLocatingGPS(false);
    }
  };

  // Join a hangout
  const handleJoin = async (hangout) => {
    if (!currentUserId) {
      Alert.alert('Sign In Required', 'Please sign in to join meetups with other travelers.', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Sign In', onPress: () => router.push('/(auth)/login') },
      ]);
      return;
    }

    setActionLoadingId(hangout.id);
    try {
      await joinHangout(hangout.id, currentUser);
      Alert.alert('Meetup Joined! 🎉', `You're now on the guest list for "${hangout.title}".`);
      loadHangouts(true);
    } catch (err) {
      if (err.isVerificationRequired) {
        Alert.alert(
          'Identity Verification Required',
          'You must verify your government ID and selfie before joining traveler meetups.',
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

  // Leave a hangout
  const handleLeave = async (hangout) => {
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

  // Cancel hangout (Organizer only)
  const handleCancel = (hangout) => {
    Alert.alert(
      'Cancel Hangout',
      `Are you sure you want to cancel "${hangout.title}"? This cannot be undone.`,
      [
        { text: 'No, Keep It', style: 'cancel' },
        {
          text: 'Yes, Cancel Hangout',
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

  // View Location on Map
  const handleViewOnMap = (hangout) => {
    if (hangout.latitude != null && hangout.longitude != null) {
      router.push({
        pathname: '/(tabs)/discovery',
        params: {
          lat: String(hangout.latitude),
          lng: String(hangout.longitude),
          name: hangout.location_name || hangout.title,
          address: hangout.place_address || '',
        },
      });
    } else if (hangout.destination) {
      router.push({
        pathname: '/(tabs)/discovery',
        params: {
          destination: hangout.destination,
          name: hangout.location_name || hangout.destination,
        },
      });
    } else {
      router.push('/(tabs)/discovery');
    }
  };

  // Open Chat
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

      {/* Top Header Bar */}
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
            style={styles.hostHeaderBtn}
            activeOpacity={0.85}
            accessibilityLabel="Host a Hangout"
          >
            <Ionicons name="add" size={16} color="#FFFFFF" />
            <Text style={styles.hostHeaderBtnText}>Host</Text>
          </TouchableOpacity>
        </View>

        {/* Search Bar */}
        <View style={styles.searchBarWrapper}>
          <Ionicons name="search" size={17} color="#94A3B8" style={styles.searchIcon} />
          <TextInput
            style={styles.searchBarInput}
            placeholder="Search meetups, cafes, or destinations..."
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
                    style={{ marginRight: 4 }}
                  />
                )}
                <Text style={[styles.tabChipText, active && styles.tabChipTextActive]}>
                  {tab.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {/* Location Sub-banner */}
        <View style={styles.locationContextBar}>
          <View style={styles.locationContextLeft}>
            <Ionicons name="location-sharp" size={14} color="#0A84FF" />
            <Text style={styles.locationContextText} numberOfLines={1}>
              {userCoords ? `Nearby ${userLocationName}` : `Location: ${userLocationName}`}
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
                <Text style={styles.gpsRefreshText}>Update GPS</Text>
              </>
            )}
          </TouchableOpacity>
        </View>
      </View>

      {/* Main List Area */}
      <ScrollView
        style={styles.listScrollView}
        contentContainerStyle={[
          styles.listScrollContent,
          { paddingBottom: Math.max(insets.bottom, 24) + 60 },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#0A84FF" />
        }
      >
        {loading && !refreshing ? (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color="#0A84FF" />
            <Text style={styles.loadingText}>Finding traveler hangouts...</Text>
          </View>
        ) : errorMsg ? (
          <View style={styles.errorContainer}>
            <Ionicons name="alert-circle-outline" size={36} color="#DC2626" />
            <Text style={styles.errorTitle}>Could not load meetups</Text>
            <Text style={styles.errorSubtitle}>{errorMsg}</Text>
            <TouchableOpacity onPress={() => loadHangouts()} style={styles.retryBtn}>
              <Text style={styles.retryBtnText}>Retry</Text>
            </TouchableOpacity>
          </View>
        ) : hangouts.length === 0 ? (
          <View style={styles.emptyContainer}>
            <View style={styles.emptyIconBox}>
              <Ionicons name="people-outline" size={38} color="#0A84FF" />
            </View>
            <Text style={styles.emptyTitle}>
              {activeTab === 'mine'
                ? 'No Hangouts Yet'
                : activeTab === 'nearby'
                ? 'No Nearby Meetups Found'
                : 'No Hangouts Planned Yet'}
            </Text>
            <Text style={styles.emptySubtitle}>
              {activeTab === 'mine'
                ? "You haven't joined or hosted any hangouts yet. Host one or explore meetups in your destination!"
                : 'Be the first to host a hangout in this area and connect with verified travelers.'}
            </Text>
            <TouchableOpacity
              onPress={() => setCreateModalVisible(true)}
              style={styles.emptyHostBtn}
              activeOpacity={0.85}
            >
              <Ionicons name="add" size={18} color="#FFFFFF" style={{ marginRight: 4 }} />
              <Text style={styles.emptyHostBtnText}>Host a Hangout</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.cardsContainer}>
            {hangouts.map((hangout) => {
              const isActionLoading = actionLoadingId === hangout.id;
              const maxCap = hangout.max_travelers || 6;
              const filledCount = hangout.member_count || 1;
              const isFull = filledCount >= maxCap;

              return (
                <View key={hangout.id} style={styles.hangoutCard}>
                  {/* Card Header: Host & Status */}
                  <View style={styles.cardHeader}>
                    <View style={styles.hostRow}>
                      <View style={styles.hostAvatarBox}>
                        <Ionicons name="person" size={16} color="#0A84FF" />
                      </View>
                      <View style={{ marginLeft: 8 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                          <Text style={styles.hostName} numberOfLines={1}>
                            {hangout.creator_name || 'Traveler'}
                          </Text>
                          {hangout.is_organizer && (
                            <View style={styles.hostBadge}>
                              <Text style={styles.hostBadgeText}>Host</Text>
                            </View>
                          )}
                        </View>
                        <Text style={styles.destinationSub}>
                          {hangout.destination || 'India'}
                        </Text>
                      </View>
                    </View>

                    {/* Status Pill */}
                    <View
                      style={[
                        styles.statusPill,
                        hangout.status === 'confirmed' || hangout.status === 'scheduled'
                          ? styles.statusPillConfirmed
                          : styles.statusPillPlanning,
                      ]}
                    >
                      <Text
                        style={[
                          styles.statusPillText,
                          hangout.status === 'confirmed' || hangout.status === 'scheduled'
                            ? styles.statusPillTextConfirmed
                            : styles.statusPillTextPlanning,
                        ]}
                      >
                        {hangout.status === 'confirmed' || hangout.status === 'scheduled'
                          ? 'Scheduled'
                          : 'Planning'}
                      </Text>
                    </View>
                  </View>

                  {/* Hangout Title */}
                  <Text style={styles.hangoutTitle}>{hangout.title}</Text>

                  {/* Hangout Description */}
                  {hangout.description ? (
                    <Text style={styles.hangoutDescription} numberOfLines={2}>
                      {hangout.description}
                    </Text>
                  ) : null}

                  {/* Location & Map Row */}
                  <View style={styles.locationSection}>
                    <View style={styles.locationInfoLeft}>
                      <Ionicons
                        name="location-outline"
                        size={16}
                        color="#0A84FF"
                        style={{ marginTop: 2, marginRight: 6 }}
                      />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.locationSpotName} numberOfLines={1}>
                          {hangout.location_name || hangout.destination}
                        </Text>
                        <Text style={styles.locationSpotAddress} numberOfLines={1}>
                          {hangout.place_address || `${hangout.destination}, India`}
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

                  {/* Meta Row: Date, Time & Distance */}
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
                        <Text style={styles.distanceBadgeText}>
                          {hangout.distance_km} km away
                        </Text>
                      </View>
                    )}
                  </View>

                  {/* Capacity & Member Count */}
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
                          {
                            width: `${Math.min(100, Math.round((filledCount / maxCap) * 100))}%`,
                          },
                        ]}
                      />
                    </View>
                  </View>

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
                    ) : (
                      <TouchableOpacity
                        onPress={() => handleJoin(hangout)}
                        disabled={isActionLoading || isFull}
                        style={[
                          styles.joinActionBtn,
                          isFull && styles.joinActionBtnFull,
                        ]}
                        activeOpacity={0.85}
                      >
                        {isActionLoading ? (
                          <ActivityIndicator size="small" color="#FFFFFF" />
                        ) : (
                          <Text style={styles.joinActionBtnText}>
                            {isFull ? 'Hangout Full' : 'Join Hangout'}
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

      {/* Floating Host Hangout Button for Quick Access */}
      <TouchableOpacity
        onPress={() => setCreateModalVisible(true)}
        style={[styles.floatingHostFab, { bottom: Math.max(insets.bottom, 16) + 16 }]}
        activeOpacity={0.88}
        accessibilityLabel="Host a Hangout"
      >
        <Ionicons name="add" size={22} color="#FFFFFF" />
        <Text style={styles.floatingHostFabText}>Host Hangout</Text>
      </TouchableOpacity>

      {/* Rebuilt Create Hangout Modal */}
      <CreateHangoutModal
        visible={createModalVisible}
        onClose={() => setCreateModalVisible(false)}
        onCreated={() => {
          setCreateModalVisible(false);
          loadHangouts(true);
        }}
        currentUser={currentUser}
        initialDestination={userLocationName !== 'India' ? userLocationName : 'Goa'}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screenRoot: {
    flex: 1,
    backgroundColor: '#F4F8FC',
  },
  headerContainer: {
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    paddingHorizontal: 16,
    paddingBottom: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 3,
    elevation: 2,
  },
  headerTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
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
  hostHeaderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#0A84FF',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 18,
    gap: 4,
  },
  hostHeaderBtnText: {
    fontFamily: FONTS.semiBold,
    fontSize: 13,
    color: '#FFFFFF',
  },
  searchBarWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F1F5F9',
    borderRadius: 12,
    paddingHorizontal: 12,
    marginBottom: 10,
  },
  searchIcon: {
    marginRight: 6,
  },
  searchBarInput: {
    flex: 1,
    paddingVertical: 8,
    fontSize: 13,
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
    paddingHorizontal: 13,
    paddingVertical: 6,
    borderRadius: 16,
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
    paddingTop: 8,
    marginTop: 6,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  locationContextLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flex: 1,
  },
  locationContextText: {
    fontFamily: FONTS.medium,
    fontSize: 11,
    color: '#334155',
  },
  gpsRefreshBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    backgroundColor: '#F0F9FF',
  },
  gpsRefreshText: {
    fontFamily: FONTS.semiBold,
    fontSize: 10,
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
    paddingVertical: 48,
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
    marginBottom: 8,
  },
  retryBtn: {
    backgroundColor: '#0A84FF',
    paddingHorizontal: 18,
    paddingVertical: 8,
    borderRadius: 20,
  },
  retryBtnText: {
    fontFamily: FONTS.semiBold,
    fontSize: 13,
    color: '#FFFFFF',
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    paddingVertical: 36,
    paddingHorizontal: 24,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginTop: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
  },
  emptyIconBox: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: '#F0F9FF',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  emptyTitle: {
    fontFamily: FONTS.bold,
    fontSize: 17,
    color: '#0F172A',
    fontWeight: '700',
    marginBottom: 6,
  },
  emptySubtitle: {
    fontFamily: FONTS.regular,
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: 20,
  },
  emptyHostBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#0A84FF',
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 22,
    shadowColor: '#0A84FF',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 3,
  },
  emptyHostBtnText: {
    fontFamily: FONTS.bold,
    fontSize: 14,
    color: '#FFFFFF',
    fontWeight: '700',
  },
  cardsContainer: {
    gap: 14,
  },
  hangoutCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  hostRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  hostAvatarBox: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#F0F9FF',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#BAE6FD',
  },
  hostName: {
    fontFamily: FONTS.semiBold,
    fontSize: 13,
    color: '#0F172A',
  },
  hostBadge: {
    backgroundColor: '#E0F2FE',
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 6,
  },
  hostBadgeText: {
    fontFamily: FONTS.semiBold,
    fontSize: 9,
    color: '#0A84FF',
  },
  destinationSub: {
    fontFamily: FONTS.regular,
    fontSize: 11,
    color: '#64748B',
  },
  statusPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
  },
  statusPillPlanning: {
    backgroundColor: '#FEF3C7',
  },
  statusPillConfirmed: {
    backgroundColor: '#DCFCE7',
  },
  statusPillText: {
    fontFamily: FONTS.semiBold,
    fontSize: 10,
  },
  statusPillTextPlanning: {
    color: '#B45309',
  },
  statusPillTextConfirmed: {
    color: '#15803D',
  },
  hangoutTitle: {
    fontFamily: FONTS.bold,
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 4,
  },
  hangoutDescription: {
    fontFamily: FONTS.regular,
    fontSize: 12.5,
    color: '#475569',
    lineHeight: 17,
    marginBottom: 10,
  },
  locationSection: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    padding: 10,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#F1F5F9',
  },
  locationInfoLeft: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    flex: 1,
    marginRight: 8,
  },
  locationSpotName: {
    fontFamily: FONTS.semiBold,
    fontSize: 12.5,
    color: '#0F172A',
  },
  locationSpotAddress: {
    fontFamily: FONTS.regular,
    fontSize: 11,
    color: '#64748B',
    marginTop: 1,
  },
  viewMapBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#BAE6FD',
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 12,
  },
  viewMapBtnText: {
    fontFamily: FONTS.semiBold,
    fontSize: 11,
    color: '#0A84FF',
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
    fontFamily: FONTS.regular,
    fontSize: 12,
    color: '#64748B',
  },
  distanceBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#F0F9FF',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 8,
  },
  distanceBadgeText: {
    fontFamily: FONTS.semiBold,
    fontSize: 10.5,
    color: '#0A84FF',
  },
  capacityRow: {
    marginBottom: 12,
  },
  capacityLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginBottom: 5,
  },
  capacityText: {
    fontFamily: FONTS.medium,
    fontSize: 11.5,
    color: '#64748B',
  },
  capacityBarBackground: {
    height: 5,
    borderRadius: 3,
    backgroundColor: '#F1F5F9',
    overflow: 'hidden',
  },
  capacityBarFill: {
    height: 5,
    borderRadius: 3,
    backgroundColor: '#0A84FF',
  },
  cardActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  chatActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F0F9FF',
    borderWidth: 1,
    borderColor: '#BAE6FD',
    paddingVertical: 9,
    borderRadius: 12,
    gap: 5,
  },
  chatActionBtnText: {
    fontFamily: FONTS.semiBold,
    fontSize: 12.5,
    color: '#0A84FF',
  },
  cancelActionBtn: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 12,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelActionBtnText: {
    fontFamily: FONTS.semiBold,
    fontSize: 12.5,
    color: '#DC2626',
  },
  leaveActionBtn: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  leaveActionBtnText: {
    fontFamily: FONTS.medium,
    fontSize: 12.5,
    color: '#475569',
  },
  joinActionBtn: {
    flex: 1,
    backgroundColor: '#0A84FF',
    paddingVertical: 10,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  joinActionBtnFull: {
    backgroundColor: '#94A3B8',
  },
  joinActionBtnText: {
    fontFamily: FONTS.bold,
    fontSize: 13,
    color: '#FFFFFF',
    fontWeight: '700',
  },
  floatingHostFab: {
    position: 'absolute',
    right: 20,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#0A84FF',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 28,
    gap: 6,
    shadowColor: '#0A84FF',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 6,
  },
  floatingHostFabText: {
    fontFamily: FONTS.bold,
    fontSize: 14,
    color: '#FFFFFF',
    fontWeight: '700',
  },
});
