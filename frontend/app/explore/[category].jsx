// ============================================================================
// MAYBEWE EXPLORE CATEGORY LISTING SCREEN (app/explore/[category].jsx)
// State-aware See All screen for Featured Cafes & Featured Restaurants.
// ============================================================================

import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Image,
  ActivityIndicator,
  Platform,
  StatusBar as RNStatusBar,
} from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme } from '../../lib/themeContext.jsx';
import { RADII, SHADOWS, FONTS } from '../../lib/theme.js';
import {
  getApprovedExploreListings,
  EXPLORE_CATEGORIES,
  normalizeIndianStateName,
} from '../../lib/exploreService.js';
import { EXPLORE_CATEGORY_HERO_IMAGES } from '../../lib/exploreImages.js';

export default function ExploreCategoryScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams();
  const { colors, isDark } = useTheme();

  const category =
    params?.category === EXPLORE_CATEGORIES.RESTAURANT
      ? EXPLORE_CATEGORIES.RESTAURANT
      : EXPLORE_CATEGORIES.CAFE;
  const selectedState = normalizeIndianStateName(
    typeof params?.state === 'string' ? params.state : ''
  );

  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);

  const isCafe = category === EXPLORE_CATEGORIES.CAFE;
  const title = isCafe ? 'Featured Cafes' : 'Featured Restaurants';
  const iconName = isCafe ? 'cafe-outline' : 'restaurant-outline';
  const heroSource = isCafe
    ? EXPLORE_CATEGORY_HERO_IMAGES.cafe
    : EXPLORE_CATEGORY_HERO_IMAGES.restaurant;

  useEffect(() => {
    let active = true;
    (async () => {
      setLoading(true);
      try {
        const res = await getApprovedExploreListings({ state: selectedState, category });
        if (active) setItems(Array.isArray(res?.items) ? res.items : []);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [selectedState, category]);

  return (
    <View style={[styles.root, { backgroundColor: colors.background || '#F4F8FD' }]}>
      <Stack.Screen options={{ headerShown: false }} />
      <StatusBar style={isDark ? 'light' : 'dark'} />

      {/* Top Header */}
      <View
        style={[
          styles.headerBar,
          {
            paddingTop:
              (Platform.OS === 'android'
                ? Math.max(insets.top, RNStatusBar.currentHeight || 0, 24)
                : Math.max(insets.top, 14)) + 8,
            backgroundColor: colors.card || '#FFFFFF',
            borderBottomColor: colors.border || 'rgba(10, 132, 255, 0.1)',
          },
        ]}
      >
        <TouchableOpacity
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)/explore'))}
          style={[
            styles.backBtn,
            { backgroundColor: isDark ? 'rgba(255,255,255,0.08)' : '#F1F5F9' },
          ]}
          accessibilityRole="button"
          accessibilityLabel="Back to Explore"
        >
          <Ionicons name="arrow-back" size={20} color={colors.textPrimary || '#0F172A'} />
        </TouchableOpacity>

        <View style={{ flex: 1, marginLeft: 12 }}>
          <Text style={[styles.headerTitle, { color: colors.textPrimary }]}>{title}</Text>
          <Text style={[styles.headerSubtitle, { color: colors.textSecondary }]}>
            {selectedState ? `in ${selectedState}` : 'Across India'}
          </Text>
        </View>

        {selectedState ? (
          <View style={styles.stateBadge}>
            <Ionicons name="location" size={13} color="#0A84FF" />
            <Text style={styles.stateBadgeText}>{selectedState}</Text>
          </View>
        ) : null}
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Math.max(insets.bottom, 24) + 24 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.contentContainer}>
          {loading ? (
            <View style={styles.loadingWrap}>
              <ActivityIndicator size="large" color="#0A84FF" />
            </View>
          ) : items.length === 0 ? (
            <View
              style={[
                styles.emptyHeroCard,
                {
                  backgroundColor: colors.card || '#FFFFFF',
                  borderColor: colors.border || 'rgba(10, 132, 255, 0.12)',
                },
              ]}
            >
              <View style={styles.heroImageWrap}>
                <Image source={heroSource} style={styles.heroImage} resizeMode="cover" />
                <View style={styles.comingSoonPill}>
                  <Ionicons name="location" size={13} color="#0A84FF" />
                  <Text style={styles.comingSoonPillText}>Coming Soon</Text>
                </View>
              </View>

              <View style={styles.cardBody}>
                <View style={styles.iconCircle}>
                  <Ionicons name={iconName} size={24} color="#0A84FF" />
                </View>
                <Text style={[styles.emptyHeadline, { color: colors.textPrimary }]}>
                  {isCafe
                    ? 'Discover handpicked cafes coming soon.'
                    : 'Local dining spots will appear here soon.'}
                </Text>
                <Text style={[styles.emptyDescription, { color: colors.textSecondary }]}>
                  {selectedState
                    ? isCafe
                      ? `We are personally meeting local cafe owners in ${selectedState} before publishing approved listings here.`
                      : `We are personally meeting local restaurant owners in ${selectedState} before publishing approved dining spots here.`
                    : 'Select a state on Explore to view curated spots as soon as local partnerships launch.'}
                </Text>

                <TouchableOpacity
                  onPress={() =>
                    router.canGoBack() ? router.back() : router.replace('/(tabs)/explore')
                  }
                  activeOpacity={0.85}
                  style={styles.primaryBtn}
                >
                  <Text style={styles.primaryBtnText}>Back to Explore</Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : (
            <View style={{ gap: 14 }}>
              {items.map((biz) => (
                <View
                  key={biz.id || biz.business_name}
                  style={[
                    styles.listingCard,
                    {
                      backgroundColor: colors.card || '#FFFFFF',
                      borderColor: colors.border || 'rgba(10, 132, 255, 0.12)',
                    },
                  ]}
                >
                  <Text style={[styles.listingTitle, { color: colors.textPrimary }]}>
                    {biz.business_name}
                  </Text>
                  <Text style={[styles.listingMeta, { color: colors.textSecondary }]}>
                    {[biz.city, biz.state].filter(Boolean).join(', ')}
                    {biz.address ? ` • ${biz.address}` : ''}
                  </Text>
                  {biz.description ? (
                    <Text style={[styles.listingDesc, { color: colors.textSecondary }]}>
                      {biz.description}
                    </Text>
                  ) : null}
                </View>
              ))}
            </View>
          )}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  headerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingBottom: 14,
    borderBottomWidth: 1,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontFamily: FONTS.bold,
    fontSize: 18,
    fontWeight: '700',
  },
  headerSubtitle: {
    fontFamily: FONTS.regular,
    fontSize: 12.5,
    marginTop: 1,
  },
  stateBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EBF3FE',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 14,
    gap: 4,
  },
  stateBadgeText: {
    fontFamily: FONTS.semibold,
    fontSize: 12,
    fontWeight: '600',
    color: '#0A84FF',
  },
  scrollContent: {
    padding: 18,
  },
  contentContainer: {
    width: '100%',
    maxWidth: 960,
    alignSelf: 'center',
  },
  loadingWrap: {
    paddingVertical: 64,
    alignItems: 'center',
  },
  emptyHeroCard: {
    borderRadius: 22,
    borderWidth: 1,
    overflow: 'hidden',
    ...SHADOWS.sm,
  },
  heroImageWrap: {
    width: '100%',
    height: 220,
    position: 'relative',
    backgroundColor: '#E2E8F0',
  },
  heroImage: {
    width: '100%',
    height: '100%',
  },
  comingSoonPill: {
    position: 'absolute',
    top: 14,
    left: 14,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.94)',
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 16,
    gap: 5,
    ...Platform.select({
      web: { boxShadow: '0 2px 8px rgba(15, 23, 42, 0.12)' },
      ios: { shadowColor: '#0F172A', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.12, shadowRadius: 6 },
      android: { elevation: 3 },
    }),
  },
  comingSoonPillText: {
    fontFamily: FONTS.bold,
    fontSize: 12,
    fontWeight: '700',
    color: '#0F172A',
  },
  cardBody: {
    padding: 20,
    alignItems: 'center',
  },
  iconCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#EBF3FE',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  emptyHeadline: {
    fontFamily: FONTS.bold,
    fontSize: 19,
    fontWeight: '800',
    textAlign: 'center',
    marginBottom: 8,
  },
  emptyDescription: {
    fontFamily: FONTS.regular,
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 21,
    maxWidth: 420,
  },
  primaryBtn: {
    marginTop: 20,
    backgroundColor: '#0A84FF',
    paddingHorizontal: 22,
    paddingVertical: 12,
    borderRadius: 14,
  },
  primaryBtnText: {
    fontFamily: FONTS.bold,
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  listingCard: {
    borderRadius: RADII.lg || 16,
    borderWidth: 1,
    padding: 16,
    ...SHADOWS.sm,
  },
  listingTitle: {
    fontFamily: FONTS.bold,
    fontSize: 16,
    fontWeight: '700',
  },
  listingMeta: {
    fontFamily: FONTS.medium,
    fontSize: 12.5,
    marginTop: 4,
  },
  listingDesc: {
    fontFamily: FONTS.regular,
    fontSize: 13.5,
    marginTop: 6,
    lineHeight: 19,
  },
});
