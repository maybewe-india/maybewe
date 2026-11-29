// ============================================================================
// MAYBEWE MAP SCREEN (app/(tabs)/discovery.jsx)
// Zero TypeScript, Pure JavaScript/JSX
// Full implementation of Approved Map Design Reference
// ============================================================================

import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Image,
  Dimensions,
  Platform,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Location from 'expo-location';

import { COLORS, RADII, SHADOWS } from '../../lib/theme.js';
import { useAuth } from '../../lib/authContext.jsx';
import { useTheme } from '../../lib/themeContext.jsx';
import {
  fetchNearbyPeople,
  fetchNearbyHangouts,
  searchRealPlaces,
} from '../../lib/mapService.js';
import { resolveCoordinates } from '../../lib/weatherService.js';

import InteractiveMapView from '../../components/map/InteractiveMapView.jsx';
import MapSearchBar from '../../components/map/MapSearchBar.jsx';
import MapFilterPills from '../../components/map/MapFilterPills.jsx';
import MapSummaryCard from '../../components/map/MapSummaryCard.jsx';
import UserProfileBottomSheet from '../../components/map/UserProfileBottomSheet.jsx';
import HangoutDetailBottomSheet from '../../components/map/HangoutDetailBottomSheet.jsx';

const MAYBEWE_LOGO = require('../../assets/images/maybewe_horizontal_logo.png');

// Default initial location: Bengaluru
const DEFAULT_CENTER = { latitude: 12.9716, longitude: 77.5946, city: 'Bengaluru' };

export default function DiscoveryScreen() {
  const router = useRouter();
  const params = useLocalSearchParams();
  const insets = useSafeAreaInsets();
  const { user, profile } = useAuth();
  const { colors } = useTheme();

  // Map Viewport state
  const [centerCoords, setCenterCoords] = useState(DEFAULT_CENTER);
  const [userLocation, setUserLocation] = useState(DEFAULT_CENTER);
  const [selectedDestination, setSelectedDestination] = useState(null);

  // Filters state
  const [showPeople, setShowPeople] = useState(true);
  const [showHangouts, setShowHangouts] = useState(true);

  // Data state
  const [people, setPeople] = useState([]);
  const [hangouts, setHangouts] = useState([]);
  const [loading, setLoading] = useState(true);

  // Bottom Sheets state
  const [selectedPerson, setSelectedPerson] = useState(null);
  const [selectedHangout, setSelectedHangout] = useState(null);

  // 1. Resolve Device Foreground GPS on mount
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status === 'granted') {
          const loc = await Location.getCurrentPositionAsync({
            accuracy: Location.Accuracy.Balanced,
          });
          if (mounted && loc?.coords) {
            const resolvedCoords = {
              latitude: loc.coords.latitude,
              longitude: loc.coords.longitude,
              city: profile?.city || 'My Location',
            };
            setUserLocation(resolvedCoords);
            // Only override center if no destination parameter is passed
            if (!params?.destination && !params?.lat) {
              setCenterCoords(resolvedCoords);
            }
          }
        }
      } catch (e) {
        // Fall back gracefully to user profile location or default city
      }
    })();

    return () => {
      mounted = false;
    };
  }, [profile?.city]);

  // 2. Center on route param destination if passed (from post destination click)
  useEffect(() => {
    if (params?.lat && params?.lng) {
      const lat = parseFloat(params.lat);
      const lng = parseFloat(params.lng);
      if (!isNaN(lat) && !isNaN(lng)) {
        const destObj = {
          latitude: lat,
          longitude: lng,
          name: String(params.name || params.destination || 'Destination'),
          address: String(params.address || ''),
        };
        setSelectedDestination(destObj);
        setCenterCoords(destObj);
        return;
      }
    }

    if (params?.destination) {
      const dest = String(params.destination).trim();
      if (dest) {
        resolveCoordinates(dest).then((coords) => {
          if (coords?.latitude && coords?.longitude) {
            const destObj = {
              latitude: coords.latitude,
              longitude: coords.longitude,
              name: coords.name || dest,
            };
            setSelectedDestination(destObj);
            setCenterCoords(destObj);
          }
        }).catch(() => {});
      }
    }
  }, [params?.lat, params?.lng, params?.destination, params?.name, params?.address]);

  // 3. Fetch Real Nearby People and Hangouts
  const loadMapData = useCallback(async () => {
    setLoading(true);
    try {
      const [peopleList, hangoutsList] = await Promise.all([
        fetchNearbyPeople({
          currentUserId: user?.id,
          userCoords: centerCoords,
          radiusKm: 150,
        }),
        fetchNearbyHangouts({
          userCoords: centerCoords,
          radiusKm: 150,
        }),
      ]);

      setPeople(peopleList);
      setHangouts(hangoutsList);
    } catch (err) {
      console.warn('[DiscoveryScreen] Error loading map data:', err);
    } finally {
      setLoading(false);
    }
  }, [user?.id, centerCoords]);

  useEffect(() => {
    loadMapData();
  }, [loadMapData]);

  // Handle Search Result Selection
  const handleSelectPlace = (place) => {
    if (place?.latitude && place?.longitude) {
      setCenterCoords({
        latitude: place.latitude,
        longitude: place.longitude,
        city: place.name,
      });
    }
  };

  // Handle Message User action from Profile sheet
  const handleMessageUser = (targetUser) => {
    setSelectedPerson(null);
    if (!targetUser?.id) return;
    // Check if match/chat exists or route to chat with user parameter
    router.push({
      pathname: `/chat/${targetUser.id}`,
      params: {
        partnerId: targetUser.id,
        partnerName: targetUser.name,
        partnerAvatar: targetUser.avatar_url || '',
        userName: targetUser.name,
        userAvatar: targetUser.avatar_url || '',
      },
    });
  };

  return (
    <View style={styles.container}>
      {/* Interactive Map Canvas (Full screen background) */}
      <InteractiveMapView
        centerCoords={centerCoords}
        userLocation={userLocation}
        people={people}
        hangouts={hangouts}
        showPeople={showPeople}
        showHangouts={showHangouts}
        selectedDestination={selectedDestination}
        onSelectPerson={(person) => setSelectedPerson(person)}
        onSelectHangout={(hangout) => setSelectedHangout(hangout)}
        onCenterChange={setCenterCoords}
        style={StyleSheet.absoluteFillObject}
      />

      {/* Top Floating Controls & Branding Container */}
      <View style={[styles.topHeaderWrapper, { paddingTop: insets.top + 6 }]} pointerEvents="box-none">
        {/* Soft scenic header gradient backdrop */}
        <LinearGradient
          colors={['rgba(224, 242, 254, 0.95)', 'rgba(240, 249, 255, 0.85)', 'rgba(255, 255, 255, 0)']}
          style={styles.headerGradientBg}
          pointerEvents="none"
        />

        {/* Branding & Profile Header Row */}
        <View style={styles.brandingRow}>
          {/* Left: User Profile Avatar */}
          <TouchableOpacity
            style={styles.headerAvatarBtn}
            onPress={() => router.push('/(tabs)/profile')}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="My Profile"
          >
            {profile?.avatar_url || user?.avatar_url ? (
              <Image
                source={{ uri: profile?.avatar_url || user?.avatar_url }}
                style={styles.headerAvatarImg}
              />
            ) : (
              <View style={styles.headerAvatarFallback}>
                <Text style={styles.headerAvatarInitial}>
                  {(profile?.name || user?.email || 'M').charAt(0).toUpperCase()}
                </Text>
              </View>
            )}
          </TouchableOpacity>

          {/* Center: MaybeWe Cursive Brand Logo */}
          <View style={styles.logoCenterWrap}>
            <Image
              source={MAYBEWE_LOGO}
              style={styles.brandLogoImg}
              resizeMode="contain"
            />
          </View>

          {/* Right: Notification Bell & Settings Gear */}
          <View style={styles.headerActionsRight}>
            <TouchableOpacity
              style={styles.headerIconBtn}
              onPress={() => {
                // Open notifications modal or inbox
                router.push('/(tabs)/matches');
              }}
              activeOpacity={0.8}
              accessibilityLabel="Notifications"
            >
              <Ionicons name="notifications-outline" size={21} color="#1E293B" />
              <View style={styles.notificationDot} />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.headerIconBtn}
              onPress={() => router.push('/settings')}
              activeOpacity={0.8}
              accessibilityLabel="Settings"
            >
              <Ionicons name="settings-outline" size={21} color="#1E293B" />
            </TouchableOpacity>
          </View>
        </View>

        {/* Search Bar Container */}
        <View style={styles.searchBarRow}>
          <MapSearchBar
            onSelectPlace={handleSelectPlace}
            onCurrentLocationPress={() => setCenterCoords(userLocation)}
          />
        </View>

        {/* Filter Pills Row: People & Hangouts */}
        <View style={styles.filtersRow}>
          <MapFilterPills
            showPeople={showPeople}
            showHangouts={showHangouts}
            onTogglePeople={() => setShowPeople(!showPeople)}
            onToggleHangouts={() => setShowHangouts(!showHangouts)}
          />
        </View>

        {/* Selected Destination Focus Banner */}
        {selectedDestination && (
          <View style={styles.destinationFocusBanner}>
            <View style={styles.destinationFocusLeft}>
              <Ionicons name="location" size={15} color="#0A84FF" style={{ marginRight: 6 }} />
              <Text style={styles.destinationFocusText} numberOfLines={1}>
                {selectedDestination.name || 'Selected Location'}
              </Text>
            </View>
            <TouchableOpacity
              onPress={() => setSelectedDestination(null)}
              style={styles.clearDestinationFocusBtn}
              accessibilityLabel="Clear destination pin"
            >
              <Ionicons name="close-circle" size={18} color="#94A3B8" />
            </TouchableOpacity>
          </View>
        )}
      </View>

      {/* Bottom Floating Summary Card */}
      <View
        style={[
          styles.bottomSummaryWrapper,
          { bottom: Math.max(insets.bottom, 16) + 70 }, // Positioned nicely above CustomTabBar
        ]}
        pointerEvents="box-none"
      >
        <MapSummaryCard
          peopleCount={people.length}
          hangoutsCount={hangouts.length}
          onPressPeople={() => {
            setShowPeople(true);
            if (people.length > 0) {
              setCenterCoords({
                latitude: people[0].latitude,
                longitude: people[0].longitude,
                city: people[0].name,
              });
            } else {
              Alert.alert('Nearby People', 'No discoverable travelers are currently active nearby.');
            }
          }}
          onPressHangouts={() => {
            setShowHangouts(true);
            if (hangouts.length > 0) {
              setCenterCoords({
                latitude: hangouts[0].latitude,
                longitude: hangouts[0].longitude,
                city: hangouts[0].destination,
              });
            } else {
              Alert.alert('Nearby Hangouts', 'No active published hangouts are available nearby right now.');
            }
          }}
        />
      </View>

      {/* User Profile Popup Bottom Sheet (Panel 2) */}
      <UserProfileBottomSheet
        visible={!!selectedPerson}
        user={selectedPerson}
        currentUserId={user?.id}
        onClose={() => setSelectedPerson(null)}
        onMessageUser={handleMessageUser}
      />

      {/* Hangout Details Popup Bottom Sheet (Panel 3) */}
      <HangoutDetailBottomSheet
        visible={!!selectedHangout}
        hangout={selectedHangout}
        currentUser={user}
        userProfile={profile}
        onClose={() => setSelectedHangout(null)}
        onHangoutJoined={(hangoutId) => {
          loadMapData();
        }}
        onHostPress={(h) => {
          setSelectedHangout(null);
          // If host ID exists, show host profile
          if (h.creator_id) {
            setSelectedPerson({
              id: h.creator_id,
              name: h.host_name,
              avatar_url: h.host_avatar,
              is_verified: true,
            });
          }
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#E8F1F5',
  },
  topHeaderWrapper: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 16,
    zIndex: 50,
  },
  headerGradientBg: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 180,
  },
  brandingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  headerAvatarBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 2,
    borderColor: '#FFFFFF',
    backgroundColor: '#E2E8F0',
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
    elevation: 2,
  },
  headerAvatarImg: {
    width: '100%',
    height: '100%',
  },
  headerAvatarFallback: {
    width: '100%',
    height: '100%',
    backgroundColor: '#0A84FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerAvatarInitial: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
  logoCenterWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandLogoImg: {
    width: 130,
    height: 32,
  },
  headerActionsRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  headerIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.85)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  notificationDot: {
    position: 'absolute',
    top: 7,
    right: 8,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#EF4444',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
  },
  searchBarRow: {
    marginTop: 8,
  },
  filtersRow: {
    marginTop: 10,
  },
  bottomSummaryWrapper: {
    position: 'absolute',
    left: 16,
    right: 16,
    zIndex: 40,
  },
  destinationFocusBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    marginTop: 8,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#BFDBFE',
    alignSelf: 'flex-start',
    maxWidth: '92%',
    ...Platform.select({
      web: { boxShadow: '0 2px 8px rgba(10, 132, 255, 0.12)' },
      ios: { shadowColor: '#0A84FF', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.15, shadowRadius: 3 },
      android: { elevation: 3 },
    }),
  },
  destinationFocusLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 6,
  },
  destinationFocusText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#0A84FF',
  },
  clearDestinationFocusBtn: {
    padding: 2,
  },
});
