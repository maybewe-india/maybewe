// ============================================================================
// MAYBEWE EXPLORE SCREEN (app/(tabs)/explore.jsx)
// Dedicated Explore tab matching the approved MaybeWe Explore UI/UX design:
// - Soft sky-blue header wash with MaybeWe logo & notification button
// - State selector card with real landmark photography
// - Featured Cafes & Featured Restaurants with genuine editorial photography
// - Searchable State & UT bottom sheet (All / States / Union Territories)
// ============================================================================

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Modal,
  TextInput,
  FlatList,
  ActivityIndicator,
  Image,
  Platform,
  StatusBar as RNStatusBar,
  useWindowDimensions,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Location from 'expo-location';

import { useAuth } from '../../lib/authContext.jsx';
import { useTheme } from '../../lib/themeContext.jsx';
import { RADII, SHADOWS, FONTS } from '../../lib/theme.js';
import MaybeWeBrandLogo from '../../components/ui/MaybeWeBrandLogo.jsx';
import {
  getAllIndianStates,
  getPersistedExploreState,
  savePersistedExploreState,
  hasExploreLocationBeenPrompted,
  markExploreLocationPrompted,
  resolveExploreState,
  extractStateFromGeocodeAddress,
  getApprovedExploreListings,
  EXPLORE_CATEGORIES,
  EXPLORE_STATE_SOURCES,
} from '../../lib/exploreService.js';
import {
  getStateLandmarkImage,
  EXPLORE_CATEGORY_HERO_IMAGES,
} from '../../lib/exploreImages.js';
import {
  getStoredUserLocation,
  saveStoredUserLocation,
} from '../../lib/locationService.js';

const SHEET_FILTERS = ['All', 'States', 'Union Territories'];

async function reverseGeocodeCoordsToState(latitude, longitude) {
  if (Platform.OS !== 'web') {
    try {
      const results = await Location.reverseGeocodeAsync({ latitude, longitude });
      if (Array.isArray(results) && results.length > 0) {
        const resolved = extractStateFromGeocodeAddress(results[0]);
        if (resolved) return resolved;
      }
    } catch {}
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4500);
    const url = `https://nominatim.openstreetmap.org/reverse?lat=${encodeURIComponent(
      latitude
    )}&lon=${encodeURIComponent(longitude)}&format=jsonv2&addressdetails=1`;
    const res = await fetch(url, {
      method: 'GET',
      headers: {
        'User-Agent': 'MaybeWe-Travel-App/1.0 (contact@maybewe.app)',
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    clearTimeout(timeout);
    if (res.ok) {
      const data = await res.json();
      return extractStateFromGeocodeAddress(data?.address);
    }
  } catch {}

  return null;
}

export default function ExploreScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { profile } = useAuth();
  const { colors, isDark } = useTheme();

  const isDesktop = width >= 960;
  const topPadding =
    (Platform.OS === 'android'
      ? Math.max(insets.top, RNStatusBar.currentHeight || 0, 28)
      : Math.max(insets.top, 16)) + 10;
  const bottomPadding = Math.max(insets.bottom, 24) + 132;

  const allStates = useMemo(() => getAllIndianStates(), []);

  const [selectedState, setSelectedState] = useState(null);
  const [stateSource, setStateSource] = useState(EXPLORE_STATE_SOURCES.UNSET);
  const [permissionStatus, setPermissionStatus] = useState('prompt');
  const [resolvingState, setResolvingState] = useState(true);

  const [cafes, setCafes] = useState([]);
  const [restaurants, setRestaurants] = useState([]);
  const [loadingListings, setLoadingListings] = useState(false);

  const [statePickerVisible, setStatePickerVisible] = useState(false);
  const [stateSearch, setStateSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('All');
  const [detectingGps, setDetectingGps] = useState(false);

  // Resolve initial state using strict priority:
  // 1. Persisted manual selection -> 2. Profile home_state/state -> 3. Device GPS -> 4. Unset prompt
  useEffect(() => {
    let mounted = true;
    (async () => {
      setResolvingState(true);
      try {
        const persistedManual = await getPersistedExploreState();
        let storedLocState = null;
        if (!persistedManual) {
          const storedLoc = await getStoredUserLocation();
          if (storedLoc?.isManual && storedLoc?.state) {
            storedLocState = storedLoc.state;
          }
        }

        const effectiveManual = persistedManual || storedLocState;
        const profileResolution = resolveExploreState({
          persistedManualState: effectiveManual,
          profile,
        });

        if (!profileResolution.needsManualSelection) {
          if (mounted) {
            setSelectedState(profileResolution.selectedState);
            setStateSource(profileResolution.source);
            setResolvingState(false);
          }
          return;
        }

        // Neither manual state nor saved profile state exists: check device location
        const currentPerm = await Location.getForegroundPermissionsAsync();
        let permStatus = currentPerm?.status || 'undetermined';
        const alreadyPrompted = await hasExploreLocationBeenPrompted();

        if (permStatus === 'undetermined' && !alreadyPrompted) {
          await markExploreLocationPrompted();
          const reqPerm = await Location.requestForegroundPermissionsAsync();
          permStatus = reqPerm?.status || 'denied';
        }

        let detectedState = null;
        if (permStatus === 'granted') {
          try {
            const pos = await Location.getCurrentPositionAsync({
              accuracy: Location.Accuracy.Balanced,
            });
            if (pos?.coords) {
              detectedState = await reverseGeocodeCoordsToState(
                pos.coords.latitude,
                pos.coords.longitude
              );
            }
          } catch {}
        }

        const finalResolution = resolveExploreState({
          persistedManualState: effectiveManual,
          profile,
          detectedLocationState: detectedState,
          permissionStatus: permStatus,
        });

        if (mounted) {
          setSelectedState(finalResolution.selectedState);
          setStateSource(finalResolution.source);
          setPermissionStatus(finalResolution.permissionStatus);
        }
      } catch (err) {
        console.warn('[Explore] Error resolving state:', err);
      } finally {
        if (mounted) setResolvingState(false);
      }
    })();

    return () => {
      mounted = false;
    };
  }, [profile?.home_state, profile?.state]);

  // Reload both Featured Cafes and Featured Restaurants whenever selectedState changes
  useEffect(() => {
    let active = true;
    (async () => {
      setLoadingListings(true);
      try {
        const [cafeRes, restRes] = await Promise.all([
          getApprovedExploreListings({
            state: selectedState,
            category: EXPLORE_CATEGORIES.CAFE,
          }),
          getApprovedExploreListings({
            state: selectedState,
            category: EXPLORE_CATEGORIES.RESTAURANT,
          }),
        ]);
        if (active) {
          setCafes(Array.isArray(cafeRes?.items) ? cafeRes.items : []);
          setRestaurants(Array.isArray(restRes?.items) ? restRes.items : []);
        }
      } finally {
        if (active) setLoadingListings(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [selectedState]);

  const handleSelectState = useCallback(async (stateName) => {
    const saved = await savePersistedExploreState(stateName);
    if (saved) {
      setSelectedState(saved);
      setStateSource(EXPLORE_STATE_SOURCES.MANUAL);
      await saveStoredUserLocation({
        status: 'prompt',
        city: null,
        district: null,
        state: saved,
        country: 'India',
        lat: null,
        lng: null,
        isGPS: false,
        isManual: true,
        source: 'MANUAL',
      });
    }
    setStatePickerVisible(false);
    setStateSearch('');
  }, []);

  const handleDetectCurrentState = useCallback(async () => {
    if (detectingGps) return;
    setDetectingGps(true);
    try {
      await markExploreLocationPrompted();
      const { status } = await Location.requestForegroundPermissionsAsync();
      setPermissionStatus(status);
      if (status !== 'granted') return;

      const pos = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      if (pos?.coords) {
        const detected = await reverseGeocodeCoordsToState(
          pos.coords.latitude,
          pos.coords.longitude
        );
        if (detected) {
          await handleSelectState(detected);
          setStateSource(EXPLORE_STATE_SOURCES.GPS);
        }
      }
    } catch (err) {
      console.warn('[Explore] Manual GPS detection failed:', err);
    } finally {
      setDetectingGps(false);
    }
  }, [detectingGps, handleSelectState]);

  const filteredStates = useMemo(() => {
    const q = stateSearch.trim().toLowerCase();
    return allStates.filter((item) => {
      const matchesType =
        typeFilter === 'All'
          ? true
          : typeFilter === 'States'
          ? item.type === 'State'
          : item.type === 'Union Territory';
      if (!matchesType) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        (item.capital && item.capital.toLowerCase().includes(q)) ||
        (item.topCity && item.topCity.toLowerCase().includes(q))
      );
    });
  }, [allStates, typeFilter, stateSearch]);

  const selectedStateMeta = useMemo(
    () => allStates.find((s) => s.name === selectedState) || null,
    [allStates, selectedState]
  );

  const handleSeeAll = useCallback(
    (category) => {
      router.push({
        pathname: '/explore/[category]',
        params: {
          category,
          state: selectedState || '',
        },
      });
    },
    [router, selectedState]
  );

  const renderSection = ({ category, title, icon, emptyHeadline, emptySubcopy, heroImage, items }) => {
    const cardBg = colors.card || '#FFFFFF';
    const borderCol = colors.border || 'rgba(15, 23, 42, 0.06)';
    const accentBg = isDark ? 'rgba(10, 132, 255, 0.16)' : '#EBF3FE';

    return (
      <View style={[styles.sectionBlock, isDesktop && styles.sectionBlockDesktop]}>
        {/* Section Header */}
        <View style={styles.sectionHeaderRow}>
          <View style={styles.sectionTitleGroup}>
            <View style={[styles.sectionIconWrap, { backgroundColor: accentBg }]}>
              <Ionicons name={icon} size={18} color="#0A84FF" />
            </View>
            <View style={{ flexShrink: 1 }}>
              <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>{title}</Text>
              <Text style={[styles.sectionStateSubtitle, { color: colors.textSecondary }]}>
                {selectedState ? `in ${selectedState}` : 'Select a state'}
              </Text>
            </View>
          </View>

          <TouchableOpacity
            onPress={() => handleSeeAll(category)}
            activeOpacity={0.75}
            style={styles.seeAllBtn}
            accessibilityRole="button"
            accessibilityLabel={`See all ${title}`}
          >
            <Text style={styles.seeAllText}>See All</Text>
            <Ionicons name="arrow-forward" size={14} color="#0A84FF" />
          </TouchableOpacity>
        </View>

        {loadingListings ? (
          <View style={[styles.photoCard, { backgroundColor: cardBg, borderColor: borderCol, padding: 36, alignItems: 'center' }]}>
            <ActivityIndicator size="small" color="#0A84FF" />
          </View>
        ) : items.length === 0 ? (
          <View style={[styles.photoCard, { backgroundColor: cardBg, borderColor: borderCol }]}>
            <View style={styles.photoWrap}>
              <Image source={heroImage} style={styles.sectionPhoto} resizeMode="cover" />
              <View style={styles.comingSoonBadge}>
                <Ionicons name="location" size={13} color="#0A84FF" />
                <Text style={styles.comingSoonBadgeText}>Coming Soon</Text>
              </View>
            </View>

            <View style={styles.photoCardBody}>
              <Text style={[styles.emptyTitle, { color: colors.textPrimary }]}>
                {emptyHeadline}
              </Text>
              <Text style={[styles.emptySubtext, { color: colors.textSecondary }]}>
                {selectedState
                  ? emptySubcopy.replace('{state}', selectedState)
                  : 'Choose a state above to discover handpicked local spots as partnerships launch.'}
              </Text>

              {selectedState ? (
                <View style={[styles.stateChipPill, { backgroundColor: accentBg }]}>
                  <Ionicons name="location-outline" size={14} color="#0A84FF" />
                  <Text style={styles.stateChipPillText}>{selectedState}</Text>
                </View>
              ) : (
                <TouchableOpacity
                  onPress={() => setStatePickerVisible(true)}
                  activeOpacity={0.8}
                  style={styles.chooseStateBtn}
                  accessibilityRole="button"
                  accessibilityLabel="Choose a state"
                >
                  <Text style={styles.chooseStateBtnText}>Choose a State</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        ) : (
          <View style={styles.listingsStack}>
            {items.map((biz) => (
              <View
                key={biz.id || biz.business_name}
                style={[styles.businessCard, { backgroundColor: cardBg, borderColor: borderCol }]}
              >
                <Text style={[styles.businessName, { color: colors.textPrimary }]}>
                  {biz.business_name}
                </Text>
                {biz.city || biz.address ? (
                  <Text style={[styles.businessMeta, { color: colors.textSecondary }]}>
                    {[biz.city, biz.state].filter(Boolean).join(', ')}
                    {biz.address ? ` • ${biz.address}` : ''}
                  </Text>
                ) : null}
                {biz.description ? (
                  <Text style={[styles.businessDesc, { color: colors.textSecondary }]}>
                    {biz.description}
                  </Text>
                ) : null}
              </View>
            ))}
          </View>
        )}
      </View>
    );
  };

  return (
    <View style={[styles.root, { backgroundColor: colors.background || '#F6FAFF' }]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />

      {/* Soft sky-blue header atmospheric wash matching reference */}
      <LinearGradient
        colors={
          isDark
            ? ['#0F172A', '#0F172A', colors.background || '#0F172A']
            : ['#DFEEFD', '#EFF6FE', colors.background || '#F6FAFF']
        }
        style={styles.topGradientWash}
        pointerEvents="none"
      />

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingHorizontal: isDesktop ? 28 : 16,
            paddingTop: topPadding,
            paddingBottom: bottomPadding,
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.contentContainer}>
          {/* Top Brand Bar */}
          <View style={styles.brandHeaderRow}>
            <MaybeWeBrandLogo width={118} height={32} />
          </View>

          {/* Explore Heading */}
          <View style={styles.titleBlock}>
            <Text style={[styles.pageTitle, { color: colors.textPrimary }]}>Explore</Text>
            <Text style={[styles.pageSubtitle, { color: colors.textSecondary }]}>
              Handpicked cafes & local dining across India
            </Text>
          </View>

          {/* State Selector Card with Real Landmark Photograph */}
          <TouchableOpacity
            onPress={() => setStatePickerVisible(true)}
            activeOpacity={0.88}
            style={[
              styles.stateSelectorCard,
              {
                backgroundColor: colors.card || '#FFFFFF',
                borderColor: colors.border || 'rgba(10, 132, 255, 0.12)',
              },
            ]}
            accessibilityRole="button"
            accessibilityLabel={
              selectedState ? `Exploring ${selectedState}. Tap to change state` : 'Select Indian state'
            }
          >
            <View style={styles.stateSelectorLeft}>
              <View
                style={[
                  styles.statePinBadge,
                  { backgroundColor: isDark ? 'rgba(10, 132, 255, 0.18)' : '#EBF3FE' },
                ]}
              >
                <Ionicons name="location" size={18} color="#0A84FF" />
              </View>

              <View style={styles.stateTextCol}>
                <Text style={[styles.exploringLabel, { color: colors.textSecondary }]}>
                  Exploring
                </Text>

                {resolvingState ? (
                  <View style={styles.stateNameRow}>
                    <ActivityIndicator size="small" color="#0A84FF" />
                    <Text style={[styles.stateNameText, { color: colors.textSecondary, marginLeft: 6 }]}>
                      Detecting...
                    </Text>
                  </View>
                ) : (
                  <View style={styles.stateNameRow}>
                    <Text
                      style={[
                        styles.stateNameText,
                        { color: selectedState ? colors.textPrimary : '#0A84FF' },
                      ]}
                      numberOfLines={1}
                    >
                      {selectedState || 'Select State'}
                    </Text>
                    <Ionicons
                      name="chevron-down"
                      size={16}
                      color={selectedState ? (colors.textPrimary || '#0F172A') : '#0A84FF'}
                      style={{ marginLeft: 4 }}
                    />
                  </View>
                )}

                <Text style={[styles.stateRegionMeta, { color: colors.textSecondary }]} numberOfLines={1}>
                  {selectedStateMeta
                    ? `${selectedStateMeta.type} • ${selectedStateMeta.region} India`
                    : permissionStatus === 'denied'
                    ? 'Location off — tap to select manually'
                    : '28 States & 8 Union Territories'}
                </Text>
              </View>
            </View>

            {/* Right Landmark Photograph */}
            <View style={styles.landmarkWrap}>
              <Image
                source={getStateLandmarkImage(selectedState)}
                style={styles.landmarkImage}
                resizeMode="cover"
              />
              <LinearGradient
                colors={[
                  colors.card || '#FFFFFF',
                  isDark ? 'rgba(15, 23, 42, 0.25)' : 'rgba(255, 255, 255, 0.22)',
                  'transparent',
                ]}
                start={{ x: 0, y: 0.5 }}
                end={{ x: 0.7, y: 0.5 }}
                style={styles.landmarkFade}
              />
            </View>
          </TouchableOpacity>

          {/* Featured Cafes & Featured Restaurants (2-col on desktop, 1-col on mobile) */}
          <View style={isDesktop ? styles.sectionsGridDesktop : styles.sectionsStack}>
            {renderSection({
              category: EXPLORE_CATEGORIES.CAFE,
              title: 'Featured Cafes',
              icon: 'cafe-outline',
              heroImage: EXPLORE_CATEGORY_HERO_IMAGES.cafe,
              emptyHeadline: 'Discover handpicked cafes coming soon.',
              emptySubcopy:
                'We are partnering directly with local cafe owners in {state}. Approved listings will appear here soon.',
              items: cafes,
            })}

            {renderSection({
              category: EXPLORE_CATEGORIES.RESTAURANT,
              title: 'Featured Restaurants',
              icon: 'restaurant-outline',
              heroImage: EXPLORE_CATEGORY_HERO_IMAGES.restaurant,
              emptyHeadline: 'Local dining spots will appear here soon.',
              emptySubcopy:
                'We are partnering directly with local restaurant owners in {state}. Approved dining spots will appear here soon.',
              items: restaurants,
            })}
          </View>
        </View>
      </ScrollView>

      {/* State Selector Bottom Sheet Modal */}
      <Modal
        visible={statePickerVisible}
        animationType={isDesktop ? 'fade' : 'slide'}
        transparent
        onRequestClose={() => setStatePickerVisible(false)}
      >
        <View
          style={[
            styles.modalBackdrop,
            isDesktop && styles.modalBackdropDesktop,
          ]}
        >
          <View
            style={[
              styles.modalSheet,
              isDesktop && styles.modalSheetDesktop,
              {
                backgroundColor: colors.card || '#FFFFFF',
                paddingBottom: Math.max(insets.bottom, 16),
              },
            ]}
          >
            {/* Drag Handle */}
            <View style={styles.dragHandle} />

            {/* Sheet Header */}
            <View style={styles.modalHeader}>
              <View>
                <Text style={[styles.modalTitle, { color: colors.textPrimary }]}>
                  Select State or UT
                </Text>
                <Text style={[styles.modalSubtitle, { color: colors.textSecondary }]}>
                  All 28 States & 8 Union Territories
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => setStatePickerVisible(false)}
                style={[
                  styles.modalCloseBtn,
                  { backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : '#F1F5F9' },
                ]}
                accessibilityRole="button"
                accessibilityLabel="Close state selector"
              >
                <Ionicons name="close" size={18} color={colors.textPrimary || '#0F172A'} />
              </TouchableOpacity>
            </View>

            {/* Search Input */}
            <View
              style={[
                styles.modalSearchBox,
                {
                  backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : '#F1F5F9',
                },
              ]}
            >
              <Ionicons name="search-outline" size={18} color="#64748B" />
              <TextInput
                style={[styles.modalSearchInput, { color: colors.textPrimary || '#0F172A' }]}
                placeholder="Search state, UT, or city..."
                placeholderTextColor="#94A3B8"
                value={stateSearch}
                onChangeText={setStateSearch}
                autoCorrect={false}
              />
              {stateSearch ? (
                <TouchableOpacity onPress={() => setStateSearch('')}>
                  <Ionicons name="close-circle" size={18} color="#94A3B8" />
                </TouchableOpacity>
              ) : null}
            </View>

            {/* Use my current location action */}
            <TouchableOpacity
              onPress={handleDetectCurrentState}
              disabled={detectingGps}
              activeOpacity={0.8}
              style={[
                styles.detectGpsCard,
                { backgroundColor: isDark ? 'rgba(10, 132, 255, 0.16)' : '#EBF3FE' },
              ]}
              accessibilityRole="button"
              accessibilityLabel="Use my current location"
            >
              <View style={styles.detectGpsLeft}>
                <Ionicons name="location-outline" size={18} color="#0A84FF" />
                <Text style={styles.detectGpsText}>
                  {detectingGps ? 'Detecting current state...' : 'Use my current location'}
                </Text>
              </View>
              {detectingGps ? (
                <ActivityIndicator size="small" color="#0A84FF" />
              ) : (
                <Ionicons name="locate-outline" size={18} color="#0A84FF" />
              )}
            </TouchableOpacity>

            {/* Filter Pills: All | States | Union Territories */}
            <View style={styles.filterPillsRow}>
              {SHEET_FILTERS.map((filterLabel) => {
                const active = typeFilter === filterLabel;
                return (
                  <TouchableOpacity
                    key={filterLabel}
                    onPress={() => setTypeFilter(filterLabel)}
                    activeOpacity={0.8}
                    style={[
                      styles.filterPill,
                      active
                        ? styles.filterPillActive
                        : { backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : '#F1F5F9' },
                    ]}
                  >
                    <Text
                      style={[
                        styles.filterPillText,
                        active
                          ? styles.filterPillTextActive
                          : { color: colors.textPrimary || '#334155' },
                      ]}
                    >
                      {filterLabel}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* Scrollable 36 States & UTs List with Landmark Thumbnails */}
            <FlatList
              data={filteredStates}
              keyExtractor={(item) => item.id}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              contentContainerStyle={{ paddingBottom: 16 }}
              renderItem={({ item }) => {
                const isSelected = selectedState === item.name;
                return (
                  <TouchableOpacity
                    onPress={() => handleSelectState(item.name)}
                    activeOpacity={0.78}
                    style={[
                      styles.stateRow,
                      {
                        borderColor: isSelected
                          ? '#0A84FF'
                          : colors.border || 'rgba(15, 23, 42, 0.06)',
                        backgroundColor: isSelected
                          ? isDark
                            ? 'rgba(10, 132, 255, 0.16)'
                            : '#F2F8FF'
                          : colors.card || '#FFFFFF',
                      },
                    ]}
                  >
                    <Image
                      source={getStateLandmarkImage(item.name)}
                      style={styles.stateThumb}
                      resizeMode="cover"
                    />
                    <View style={{ flex: 1, marginLeft: 12 }}>
                      <Text style={[styles.stateRowName, { color: colors.textPrimary }]}>
                        {item.name}
                      </Text>
                      <Text style={[styles.stateRowMeta, { color: colors.textSecondary }]}>
                        {item.type} • {item.topCity || item.capital}
                      </Text>
                    </View>
                    {isSelected ? (
                      <Ionicons name="checkmark-circle" size={20} color="#0A84FF" />
                    ) : (
                      <Ionicons name="chevron-forward" size={18} color="#94A3B8" />
                    )}
                  </TouchableOpacity>
                );
              }}
              ListEmptyComponent={
                <View style={{ padding: 28, alignItems: 'center' }}>
                  <Text style={[styles.emptySubtext, { color: colors.textSecondary }]}>
                    No matching Indian state or union territory found.
                  </Text>
                </View>
              }
            />
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    minHeight: 0,
  },
  topGradientWash: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 220,
  },
  scrollView: {
    flex: 1,
    minHeight: 0,
  },
  scrollContent: {
    paddingHorizontal: 16,
  },
  contentContainer: {
    width: '100%',
    maxWidth: 1140,
    alignSelf: 'center',
  },
  brandHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-start',
    marginBottom: 10,
  },
  titleBlock: {
    marginBottom: 18,
  },
  pageTitle: {
    fontFamily: FONTS.bold,
    fontSize: 30,
    fontWeight: '800',
    letterSpacing: -0.6,
  },
  pageSubtitle: {
    fontFamily: FONTS.regular,
    fontSize: 13.5,
    marginTop: 4,
    lineHeight: 19,
  },
  stateSelectorCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 20,
    borderWidth: 1,
    overflow: 'hidden',
    height: 112,
    marginBottom: 24,
    ...SHADOWS.sm,
  },
  stateSelectorLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingLeft: 14,
    paddingRight: 8,
  },
  statePinBadge: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  stateTextCol: {
    flex: 1,
  },
  exploringLabel: {
    fontFamily: FONTS.medium,
    fontSize: 11.5,
    fontWeight: '500',
  },
  stateNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 1,
  },
  stateNameText: {
    fontFamily: FONTS.bold,
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: -0.2,
    flexShrink: 1,
  },
  stateRegionMeta: {
    fontFamily: FONTS.regular,
    fontSize: 12,
    marginTop: 2,
  },
  landmarkWrap: {
    width: 124,
    height: 112,
    overflow: 'hidden',
    position: 'relative',
    backgroundColor: '#E2E8F0',
  },
  landmarkImage: {
    width: 124,
    height: 112,
  },
  landmarkFade: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: 44,
    height: 112,
  },
  sectionsStack: {
    flexDirection: 'column',
  },
  sectionsGridDesktop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 24,
  },
  sectionBlock: {
    marginBottom: 24,
  },
  sectionBlockDesktop: {
    flex: 1,
    minWidth: 0,
    marginBottom: 0,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
    gap: 10,
  },
  sectionTitleGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    gap: 10,
  },
  sectionIconWrap: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionTitle: {
    fontFamily: FONTS.bold,
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  sectionStateSubtitle: {
    fontFamily: FONTS.regular,
    fontSize: 12.5,
    marginTop: 1,
  },
  seeAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 6,
    paddingHorizontal: 4,
  },
  seeAllText: {
    fontFamily: FONTS.bold,
    fontSize: 13,
    fontWeight: '700',
    color: '#0A84FF',
  },
  photoCard: {
    borderRadius: 22,
    borderWidth: 1,
    overflow: 'hidden',
    ...SHADOWS.sm,
  },
  photoWrap: {
    width: '100%',
    height: 188,
    overflow: 'hidden',
    position: 'relative',
    backgroundColor: '#E2E8F0',
  },
  sectionPhoto: {
    width: '100%',
    height: 188,
  },
  comingSoonBadge: {
    position: 'absolute',
    top: 12,
    left: 12,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.94)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 16,
    gap: 4,
    ...Platform.select({
      web: { boxShadow: '0 2px 8px rgba(15, 23, 42, 0.12)' },
      ios: { shadowColor: '#0F172A', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.12, shadowRadius: 6 },
      android: { elevation: 3 },
    }),
  },
  comingSoonBadgeText: {
    fontFamily: FONTS.bold,
    fontSize: 11.5,
    fontWeight: '700',
    color: '#0F172A',
  },
  photoCardBody: {
    padding: 18,
  },
  emptyTitle: {
    fontFamily: FONTS.bold,
    fontSize: 18,
    fontWeight: '800',
    lineHeight: 24,
    letterSpacing: -0.2,
  },
  emptySubtext: {
    fontFamily: FONTS.regular,
    fontSize: 13.5,
    lineHeight: 20,
    marginTop: 6,
  },
  stateChipPill: {
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 20,
    marginTop: 14,
    gap: 5,
  },
  stateChipPillText: {
    fontFamily: FONTS.bold,
    fontSize: 12.5,
    fontWeight: '700',
    color: '#0A84FF',
  },
  chooseStateBtn: {
    alignSelf: 'center',
    marginTop: 14,
    backgroundColor: '#0A84FF',
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 14,
  },
  chooseStateBtnText: {
    fontFamily: FONTS.bold,
    fontSize: 13.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  listingsStack: {
    gap: 12,
  },
  businessCard: {
    borderRadius: RADII.lg || 16,
    borderWidth: 1,
    padding: 16,
    ...SHADOWS.sm,
  },
  businessName: {
    fontFamily: FONTS.bold,
    fontSize: 16,
    fontWeight: '700',
  },
  businessMeta: {
    fontFamily: FONTS.medium,
    fontSize: 12.5,
    marginTop: 4,
  },
  businessDesc: {
    fontFamily: FONTS.regular,
    fontSize: 13.5,
    marginTop: 6,
    lineHeight: 19,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'flex-end',
  },
  modalBackdropDesktop: {
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  modalSheet: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 18,
    paddingTop: 10,
    maxHeight: '86%',
    width: '100%',
    maxWidth: 600,
    alignSelf: 'center',
  },
  modalSheetDesktop: {
    borderRadius: 24,
    maxWidth: 560,
    maxHeight: '82%',
  },
  dragHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#CBD5E1',
    alignSelf: 'center',
    marginBottom: 14,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  modalTitle: {
    fontFamily: FONTS.bold,
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  modalSubtitle: {
    fontFamily: FONTS.regular,
    fontSize: 13,
    marginTop: 2,
  },
  modalCloseBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalSearchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 14,
    paddingHorizontal: 12,
    height: 44,
    marginBottom: 10,
    gap: 8,
  },
  modalSearchInput: {
    flex: 1,
    fontFamily: FONTS.medium,
    fontSize: 14,
    paddingVertical: 0,
  },
  detectGpsCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 12,
  },
  detectGpsLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  detectGpsText: {
    fontFamily: FONTS.semibold,
    fontSize: 14,
    fontWeight: '600',
    color: '#0A84FF',
  },
  filterPillsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 14,
  },
  filterPill: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 18,
  },
  filterPillActive: {
    backgroundColor: '#0A84FF',
  },
  filterPillText: {
    fontFamily: FONTS.bold,
    fontSize: 13,
    fontWeight: '700',
  },
  filterPillTextActive: {
    color: '#FFFFFF',
  },
  stateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 10,
    borderRadius: 16,
    borderWidth: 1,
    marginBottom: 10,
  },
  stateThumb: {
    width: 48,
    height: 48,
    borderRadius: 12,
    backgroundColor: '#E2E8F0',
  },
  stateRowName: {
    fontFamily: FONTS.bold,
    fontSize: 15.5,
    fontWeight: '700',
  },
  stateRowMeta: {
    fontFamily: FONTS.regular,
    fontSize: 12.5,
    marginTop: 2,
  },
});
