import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Image,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  Alert,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter, useFocusEffect } from 'expo-router';
import { useAuth } from '../../lib/authContext';
import {
  getDestinationByIdOrName,
  fetchTripsForDestination,
} from '../../lib/destinationDiscovery';
import { requestToJoinTrip } from '../../lib/tripPlanner';
import { formatTripDateRangeIN } from '../../lib/indiaData';
import Avatar from '../../components/ui/Avatar';
import { FONTS } from '../../lib/theme';

export default function DestinationDetailScreen({ destId = null } = {}) {
  const { id } = useLocalSearchParams();
  const router = useRouter();
  const { user, profile } = useAuth();

  const resolvedId = destId || (Array.isArray(id) ? id[0] : id);
  const dest = getDestinationByIdOrName(resolvedId);

  const [trips, setTrips] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState(null);
  const [joiningId, setJoiningId] = useState(null);

  const loadTrips = useCallback(async (isRefresh = false) => {
    if (!dest) {
      setLoading(false);
      return;
    }
    if (isRefresh) setRefreshing(true);
    else setLoading(true);

    try {
      const res = await fetchTripsForDestination(dest.id, user?.id || null);
      setTrips(res.trips || []);
      setErrorMsg(res.error || null);
    } catch (err) {
      setErrorMsg(err?.message || 'Unable to load trips right now.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [dest?.id, user?.id]);

  useFocusEffect(
    useCallback(() => {
      loadTrips(false);
    }, [loadTrips])
  );

  const handleViewTrip = (trip) => {
    if (!trip?.id) return;
    router.push(`/trips/${trip.id}`);
  };

  const handleCreateTripForDestination = () => {
    if (!dest) return;
    router.push({
      pathname: '/(tabs)/trips',
      params: { action: 'create', destination: dest.name },
    });
  };

  const handleJoinTrip = async (trip) => {
    if (!user?.id) {
      Alert.alert('Sign In Required', 'Please sign in to request to join this trip.');
      return;
    }
    if (trip.is_host || trip.user_id === user.id) {
      Alert.alert('Your Trip', 'You are the host of this trip.');
      return;
    }
    if (trip.is_joined) {
      Alert.alert('Already Joined', 'You are already a member of this trip.');
      return;
    }
    if (trip.is_pending) {
      Alert.alert('Request Pending', 'Your request to join this trip is awaiting host approval.');
      return;
    }

    setJoiningId(trip.id);
    try {
      const res = await requestToJoinTrip(
        trip,
        {
          id: user.id,
          name: profile?.name || profile?.full_name || profile?.username || 'Traveler',
          avatar_url: profile?.avatar_url,
          verification_status: profile?.verification_status,
        },
        `Interested in joining your ${dest?.name || trip.destination} trip!`
      );

      if (res.success) {
        setTrips((prev) =>
          prev.map((t) => (t.id === trip.id ? { ...t, is_pending: true } : t))
        );
        Alert.alert(
          'Request Sent',
          `Your request to join "${trip.title || trip.destination}" has been sent to the host.`
        );
      } else {
        Alert.alert('Request Failed', res.error || 'Could not send join request.');
      }
    } catch (err) {
      Alert.alert('Error', 'Unable to send join request right now.');
    } finally {
      setJoiningId(null);
    }
  };

  if (!dest) {
    return (
      <SafeAreaView style={styles.container} edges={['top']}>
        <View style={styles.topBar}>
          <TouchableOpacity
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/destinations'))}
            style={styles.backBtn}
          >
            <Ionicons name="chevron-back" size={22} color="#0B1B30" />
          </TouchableOpacity>
          <Text style={styles.topBarTitle}>Destination</Text>
          <View style={{ width: 40 }} />
        </View>
        <View style={styles.notFoundWrap}>
          <Ionicons name="compass-outline" size={44} color="#0A84FF" />
          <Text style={styles.notFoundTitle}>Destination not found</Text>
          <TouchableOpacity
            style={styles.primaryBtn}
            onPress={() => router.replace('/destinations')}
          >
            <Text style={styles.primaryBtnText}>Browse All Destinations</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      {/* Top Bar */}
      <View style={styles.topBar}>
        <TouchableOpacity
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)'))}
          style={styles.backBtn}
          activeOpacity={0.75}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Ionicons name="chevron-back" size={22} color="#0B1B30" />
        </TouchableOpacity>
        <Text style={styles.topBarTitle} numberOfLines={1}>
          {dest.name}
        </Text>
        <TouchableOpacity
          onPress={handleCreateTripForDestination}
          style={styles.topCreateBtn}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel={`Create a trip to ${dest.name}`}
        >
          <Ionicons name="add" size={18} color="#FFFFFF" />
          <Text style={styles.topCreateBtnText}>Plan</Text>
        </TouchableOpacity>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => loadTrips(true)}
            tintColor="#0A84FF"
          />
        }
      >
        {/* Hero Destination Photo (Exact Original Uploaded Photo in Wide Landscape Container) */}
        <View style={styles.heroCard}>
          <Image
            source={dest.image}
            style={styles.heroImage}
            resizeMode="cover"
          />
          <LinearGradient
            colors={['transparent', 'rgba(8, 22, 44, 0.25)', 'rgba(8, 22, 44, 0.88)']}
            locations={[0.25, 0.55, 1]}
            style={StyleSheet.absoluteFillObject}
          />
          <View style={styles.heroOverlay}>
            <Text style={styles.heroTitle}>{dest.name}</Text>
            <View style={styles.heroLocRow}>
              <Ionicons name="location-outline" size={14} color="rgba(255,255,255,0.92)" />
              <Text style={styles.heroRegion}>{dest.region}</Text>
            </View>
          </View>
        </View>

        {/* Trips Section Header */}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Trips to {dest.name}</Text>
          {!loading && (
            <Text style={styles.sectionCount}>
              {trips.length === 1 ? '1 trip' : `${trips.length} trips`}
            </Text>
          )}
        </View>

        {errorMsg && !loading && trips.length === 0 && (
          <View style={styles.errorBanner}>
            <Ionicons name="alert-circle-outline" size={18} color="#B45309" />
            <Text style={styles.errorText}>{errorMsg}</Text>
          </View>
        )}

        {/* Loading State */}
        {loading ? (
          <View style={styles.loadingWrap}>
            <ActivityIndicator size="large" color="#0A84FF" />
            <Text style={styles.loadingText}>Finding real trips to {dest.name}...</Text>
          </View>
        ) : trips.length === 0 ? (
          /* Empty State */
          <View style={styles.emptyCard}>
            <View style={styles.emptyIconCircle}>
              <Ionicons name="trail-sign-outline" size={28} color="#0A84FF" />
            </View>
            <Text style={styles.emptyTitle}>No trips to {dest.name} yet</Text>
            <Text style={styles.emptySubtitle}>
              Be the first to plan an adventure here.
            </Text>
            <TouchableOpacity
              style={styles.primaryBtn}
              onPress={handleCreateTripForDestination}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel={`Create a trip to ${dest.name}`}
            >
              <Ionicons name="add-circle-outline" size={18} color="#FFFFFF" />
              <Text style={styles.primaryBtnText}>Create a Trip</Text>
            </TouchableOpacity>
          </View>
        ) : (
          /* Real User-Created Trips List */
          <View style={styles.tripsList}>
            {trips.map((trip) => {
              const hostName = trip.host?.name || 'Traveler';
              const dateRange =
                trip.date_from && trip.date_to
                  ? formatTripDateRangeIN(trip.date_from, trip.date_to)
                  : trip.date_from || '';
              const desc = (trip.description || trip.looking_for || '').trim();
              const isHost = trip.is_host || (user?.id && trip.user_id === user.id);

              return (
                <View key={trip.id} style={styles.tripCard}>
                  {/* Creator Row */}
                  <View style={styles.tripHostRow}>
                    <Avatar
                      uri={trip.host?.avatar}
                      name={hostName}
                      size={38}
                    />
                    <View style={styles.tripHostInfo}>
                      <View style={styles.hostNameRow}>
                        <Text style={styles.hostName} numberOfLines={1}>
                          {hostName}
                        </Text>
                        {trip.host?.is_verified && (
                          <Ionicons
                            name="checkmark-circle"
                            size={15}
                            color="#0A84FF"
                            style={{ marginLeft: 4 }}
                          />
                        )}
                      </View>
                      <Text style={styles.tripDestSub} numberOfLines={1}>
                        {trip.starting_location
                          ? `${trip.starting_location} → ${trip.destination}`
                          : trip.destination}
                      </Text>
                    </View>
                    <View style={styles.statusBadge}>
                      <Text style={styles.statusBadgeText}>
                        {trip.status === 'active' ? 'Active' : trip.status}
                      </Text>
                    </View>
                  </View>

                  {/* Title & Dates */}
                  <Text style={styles.tripTitle}>{trip.title || `${trip.destination} Trip`}</Text>

                  <View style={styles.metaRow}>
                    {!!dateRange && (
                      <View style={styles.metaChip}>
                        <Ionicons name="calendar-outline" size={13} color="#0A84FF" />
                        <Text style={styles.metaChipText}>{dateRange}</Text>
                      </View>
                    )}
                    {!!trip.travel_style && (
                      <View style={styles.metaChip}>
                        <Ionicons name="compass-outline" size={13} color="#0A84FF" />
                        <Text style={styles.metaChipText}>{trip.travel_style}</Text>
                      </View>
                    )}
                    {trip.member_count != null ? (
                      <View style={styles.metaChip}>
                        <Ionicons name="people-outline" size={13} color="#0A84FF" />
                        <Text style={styles.metaChipText}>
                          {trip.member_count} {trip.member_count === 1 ? 'traveler' : 'travelers'}
                        </Text>
                      </View>
                    ) : trip.group_size ? (
                      <View style={styles.metaChip}>
                        <Ionicons name="people-outline" size={13} color="#0A84FF" />
                        <Text style={styles.metaChipText}>Group: {trip.group_size}</Text>
                      </View>
                    ) : null}
                  </View>

                  {/* Real Description */}
                  {!!desc && (
                    <Text style={styles.tripDesc} numberOfLines={3}>
                      {desc}
                    </Text>
                  )}

                  {/* Actions */}
                  <View style={styles.actionsRow}>
                    <TouchableOpacity
                      style={styles.viewTripBtn}
                      onPress={() => handleViewTrip(trip)}
                      activeOpacity={0.8}
                      accessibilityRole="button"
                      accessibilityLabel={`View trip ${trip.title || trip.destination}`}
                    >
                      <Text style={styles.viewTripBtnText}>View Trip</Text>
                    </TouchableOpacity>

                    {isHost ? (
                      <View style={[styles.joinBtn, styles.joinBtnMuted]}>
                        <Text style={styles.joinBtnMutedText}>Your Trip</Text>
                      </View>
                    ) : trip.is_joined ? (
                      <View style={[styles.joinBtn, styles.joinBtnJoined]}>
                        <Ionicons name="checkmark" size={15} color="#047857" />
                        <Text style={styles.joinBtnJoinedText}>Accepted</Text>
                      </View>
                    ) : trip.is_pending ? (
                      <View style={[styles.joinBtn, styles.joinBtnPending]}>
                        <Ionicons name="time-outline" size={15} color="#0A84FF" />
                        <Text style={styles.joinBtnPendingText}>Requested</Text>
                      </View>
                    ) : trip.is_declined ? (
                      <View style={[styles.joinBtn, { backgroundColor: '#FEE2E2' }]}>
                        <Ionicons name="close-circle-outline" size={15} color="#DC2626" />
                        <Text style={[styles.joinBtnPendingText, { color: '#DC2626' }]}>Declined</Text>
                      </View>
                    ) : (
                      <TouchableOpacity
                        style={styles.joinBtn}
                        onPress={() => handleJoinTrip(trip)}
                        disabled={joiningId === trip.id}
                        activeOpacity={0.85}
                        accessibilityRole="button"
                        accessibilityLabel={`Request to join ${trip.title || trip.destination}`}
                      >
                        {joiningId === trip.id ? (
                          <ActivityIndicator size="small" color="#FFFFFF" />
                        ) : (
                          <Text style={styles.joinBtnText}>Request to Join</Text>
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
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F4F8FC',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 12,
    backgroundColor: '#F4F8FC',
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#E3ECF5',
  },
  topBarTitle: {
    flex: 1,
    textAlign: 'center',
    fontFamily: FONTS.bold,
    fontSize: 18,
    fontWeight: '700',
    color: '#0B1B30',
    marginHorizontal: 8,
  },
  topCreateBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#0A84FF',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 14,
    gap: 4,
  },
  topCreateBtnText: {
    fontFamily: FONTS.semiBold,
    fontSize: 13,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingBottom: 36,
  },
  heroCard: {
    width: '100%',
    aspectRatio: 16 / 9,
    borderRadius: 22,
    overflow: 'hidden',
    backgroundColor: '#0B1B30',
    position: 'relative',
    ...Platform.select({
      web: { boxShadow: '0 8px 22px rgba(11, 27, 48, 0.12)' },
      ios: { shadowColor: '#0B1B30', shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.14, shadowRadius: 14 },
      android: { elevation: 5 },
    }),
  },
  heroImage: {
    width: '100%',
    height: '100%',
  },
  heroOverlay: {
    position: 'absolute',
    left: 18,
    right: 18,
    bottom: 16,
  },
  heroTitle: {
    fontFamily: FONTS.extraBold,
    fontSize: 28,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: -0.4,
  },
  heroLocRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
    gap: 5,
  },
  heroRegion: {
    fontFamily: FONTS.medium,
    fontSize: 13.5,
    color: 'rgba(255, 255, 255, 0.92)',
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 22,
    marginBottom: 14,
  },
  sectionTitle: {
    fontFamily: FONTS.extraBold,
    fontSize: 19,
    fontWeight: '800',
    color: '#0B1B30',
    letterSpacing: -0.3,
  },
  sectionCount: {
    fontFamily: FONTS.semiBold,
    fontSize: 13,
    fontWeight: '600',
    color: '#0A84FF',
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FEF3C7',
    borderRadius: 12,
    padding: 12,
    marginBottom: 12,
  },
  errorText: {
    flex: 1,
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: '#92400E',
  },
  loadingWrap: {
    paddingVertical: 48,
    alignItems: 'center',
    gap: 12,
  },
  loadingText: {
    fontFamily: FONTS.medium,
    fontSize: 14,
    color: '#5B6E84',
  },
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 28,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E3ECF5',
    ...Platform.select({
      web: { boxShadow: '0 4px 16px rgba(11, 27, 48, 0.05)' },
      ios: { shadowColor: '#0B1B30', shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.05, shadowRadius: 10 },
      android: { elevation: 2 },
    }),
  },
  emptyIconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#EAF3FF',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  emptyTitle: {
    fontFamily: FONTS.bold,
    fontSize: 18,
    fontWeight: '700',
    color: '#0B1B30',
    textAlign: 'center',
  },
  emptySubtitle: {
    fontFamily: FONTS.regular,
    fontSize: 14,
    color: '#5B6E84',
    textAlign: 'center',
    marginTop: 6,
    marginBottom: 20,
    lineHeight: 20,
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#0A84FF',
    paddingHorizontal: 22,
    paddingVertical: 13,
    borderRadius: 14,
    gap: 8,
  },
  primaryBtnText: {
    fontFamily: FONTS.bold,
    fontSize: 14.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  tripsList: {
    gap: 14,
  },
  tripCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E3ECF5',
    ...Platform.select({
      web: { boxShadow: '0 4px 14px rgba(11, 27, 48, 0.05)' },
      ios: { shadowColor: '#0B1B30', shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.06, shadowRadius: 10 },
      android: { elevation: 2 },
    }),
  },
  tripHostRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  tripHostInfo: {
    flex: 1,
    marginLeft: 10,
  },
  hostNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  hostName: {
    fontFamily: FONTS.bold,
    fontSize: 14.5,
    fontWeight: '700',
    color: '#0B1B30',
  },
  tripDestSub: {
    fontFamily: FONTS.medium,
    fontSize: 12.5,
    color: '#5B6E84',
    marginTop: 1,
  },
  statusBadge: {
    backgroundColor: '#E8F7EE',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 10,
  },
  statusBadgeText: {
    fontFamily: FONTS.semiBold,
    fontSize: 11.5,
    fontWeight: '600',
    color: '#047857',
    textTransform: 'capitalize',
  },
  tripTitle: {
    fontFamily: FONTS.extraBold,
    fontSize: 17.5,
    fontWeight: '800',
    color: '#0B1B30',
    letterSpacing: -0.2,
    marginBottom: 10,
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 10,
  },
  metaChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F0F6FD',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
    gap: 5,
  },
  metaChipText: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: '#1E3A5F',
  },
  tripDesc: {
    fontFamily: FONTS.regular,
    fontSize: 13.5,
    lineHeight: 19,
    color: '#4A5B70',
    marginBottom: 14,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 2,
  },
  viewTripBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 11,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: '#0A84FF',
    backgroundColor: '#FFFFFF',
  },
  viewTripBtnText: {
    fontFamily: FONTS.bold,
    fontSize: 13.5,
    fontWeight: '700',
    color: '#0A84FF',
  },
  joinBtn: {
    flex: 1.2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 11,
    borderRadius: 12,
    backgroundColor: '#0A84FF',
    gap: 5,
  },
  joinBtnText: {
    fontFamily: FONTS.bold,
    fontSize: 13.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  joinBtnMuted: {
    backgroundColor: '#EEF3F8',
  },
  joinBtnMutedText: {
    fontFamily: FONTS.semiBold,
    fontSize: 13.5,
    fontWeight: '600',
    color: '#5B6E84',
  },
  joinBtnJoined: {
    backgroundColor: '#E8F7EE',
  },
  joinBtnJoinedText: {
    fontFamily: FONTS.semiBold,
    fontSize: 13.5,
    fontWeight: '600',
    color: '#047857',
  },
  joinBtnPending: {
    backgroundColor: '#EAF3FF',
  },
  joinBtnPendingText: {
    fontFamily: FONTS.semiBold,
    fontSize: 13.5,
    fontWeight: '600',
    color: '#0A84FF',
  },
  notFoundWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 14,
  },
  notFoundTitle: {
    fontFamily: FONTS.bold,
    fontSize: 18,
    color: '#0B1B30',
  },
});
