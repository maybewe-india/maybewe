// ============================================================================
// MaybeWe — Local Lore & Cultural Heritage Card
// Uses Wikimedia & Wikipedia Open APIs • Verified history, fun facts & nearby sites
// ============================================================================

import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, Image, TouchableOpacity, Linking, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, RADII, SHADOWS, FONTS } from '../lib/theme';
import { useTheme } from '../lib/themeContext';
import { getDestinationLore, getNearbyHeritageSites, getHeritageExplorationPrompt } from '../lib/cultureService';
import { resolveCoordinates } from '../lib/weatherService';

export default function CultureLoreCard({
  placeName,
  stateName = '',
  latitude = null,
  longitude = null,
  onPlanHangoutNearSite,
}) {
  const { colors, isDark } = useTheme();
  const [lore, setLore] = useState(null);
  const [nearbySites, setNearbySites] = useState([]);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    let isMounted = true;

    async function loadCultureData() {
      setLoading(true);
      try {
        const loreData = await getDestinationLore(placeName);
        if (isMounted) setLore(loreData);

        let lat = latitude;
        let lng = longitude;
        if (lat == null || lng == null) {
          const coords = await resolveCoordinates(placeName, stateName);
          if (coords) {
            lat = coords.latitude;
            lng = coords.longitude;
          }
        }

        if (lat != null && lng != null) {
          const sites = await getNearbyHeritageSites(lat, lng, 12000);
          if (isMounted && sites) {
            setNearbySites(sites);
          }
        }
      } catch (err) {
        // Fallback gracefully
      } finally {
        if (isMounted) setLoading(false);
      }
    }

    if (placeName) {
      loadCultureData();
    }

    return () => {
      isMounted = false;
    };
  }, [placeName, stateName, latitude, longitude]);

  if (loading) {
    return (
      <View style={[styles.loadingBox, { backgroundColor: isDark ? 'rgba(255,255,255,0.05)' : '#F8FAFC' }]}>
        <ActivityIndicator size="small" color={colors.primary} />
        <Text style={[styles.loadingText, { color: colors.textSecondary }]}>Discovering local heritage lore...</Text>
      </View>
    );
  }

  if (!lore) return null;

  return (
    <View style={[styles.card, { backgroundColor: isDark ? 'rgba(30, 41, 59, 0.7)' : '#FFFFFF', borderColor: isDark ? 'rgba(255,255,255,0.08)' : '#E2E8F0' }]}>
      <View style={styles.header}>
        <View style={styles.titleRow}>
          <View style={[styles.iconPill, { backgroundColor: 'rgba(245, 158, 11, 0.15)' }]}>
            <Ionicons name="library" size={16} color="#D97706" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.title, { color: colors.text }]}>Local Heritage & Lore</Text>
            <Text style={[styles.subtitle, { color: colors.textSecondary }]}>{lore.description}</Text>
          </View>
        </View>

        {lore.pageUrl && (
          <TouchableOpacity
            style={styles.wikiLink}
            onPress={() => Linking.openURL(lore.pageUrl)}
            accessibilityLabel="Read on Wikipedia"
          >
            <Ionicons name="open-outline" size={16} color={colors.primary} />
          </TouchableOpacity>
        )}
      </View>

      {/* Overview Snippet */}
      <Text
        style={[styles.extractText, { color: colors.text }]}
        numberOfLines={expanded ? undefined : 3}
      >
        {lore.extract}
      </Text>

      {lore.extract?.length > 180 && (
        <TouchableOpacity onPress={() => setExpanded(!expanded)} style={styles.readMoreBtn}>
          <Text style={[styles.readMoreText, { color: colors.primary }]}>
            {expanded ? 'Show less' : 'Read full history...'}
          </Text>
        </TouchableOpacity>
      )}

      {/* Did You Know Fun Fact */}
      {lore.funFact && (
        <View style={[styles.factBox, { backgroundColor: isDark ? 'rgba(245, 158, 11, 0.1)' : '#FEF3C7' }]}>
          <Ionicons name="bulb-outline" size={16} color="#D97706" style={{ marginTop: 2 }} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.factTitle, { color: isDark ? '#FCD34D' : '#92400E' }]}>Local Lore & Trivia</Text>
            <Text style={[styles.factText, { color: isDark ? '#FDE68A' : '#78350F' }]}>{lore.funFact}</Text>
          </View>
        </View>
      )}

      {/* Nearby Monuments & Heritage Spots */}
      {nearbySites.length > 0 && (
        <View style={styles.nearbySection}>
          <Text style={[styles.nearbyHeading, { color: colors.text }]}>
            Nearby Historical Landmarks & Cultural Sites
          </Text>
          <View style={styles.sitesList}>
            {nearbySites.slice(0, 4).map((site) => (
              <View
                key={site.id}
                style={[styles.siteItem, { backgroundColor: isDark ? 'rgba(255,255,255,0.03)' : '#F8FAFC' }]}
              >
                <View style={styles.siteInfo}>
                  <Ionicons name="location" size={14} color="#D97706" />
                  <Text style={[styles.siteTitle, { color: colors.text }]} numberOfLines={1}>
                    {site.title}
                  </Text>
                </View>
                <View style={styles.siteRight}>
                  <Text style={[styles.distanceText, { color: colors.textSecondary }]}>
                    {site.distanceKm} km away
                  </Text>
                  {onPlanHangoutNearSite && (
                    <TouchableOpacity
                      onPress={() => onPlanHangoutNearSite(site)}
                      style={styles.hangoutNearBtn}
                    >
                      <Text style={styles.hangoutNearText}>Meet Here</Text>
                    </TouchableOpacity>
                  )}
                </View>
              </View>
            ))}
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  loadingBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: RADII.md,
    marginVertical: 8,
  },
  loadingText: {
    fontSize: 12,
    fontFamily: FONTS.medium,
  },
  card: {
    borderRadius: RADII.lg,
    padding: 14,
    marginVertical: 10,
    borderWidth: 1,
    ...SHADOWS.sm,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  iconPill: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 15,
    fontFamily: FONTS.bold,
  },
  subtitle: {
    fontSize: 11.5,
    fontFamily: FONTS.regular,
    marginTop: 1,
  },
  wikiLink: {
    padding: 6,
  },
  extractText: {
    fontSize: 13,
    fontFamily: FONTS.regular,
    lineHeight: 19,
  },
  readMoreBtn: {
    marginTop: 6,
    alignSelf: 'flex-start',
  },
  readMoreText: {
    fontSize: 12,
    fontFamily: FONTS.bold,
  },
  factBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    padding: 10,
    borderRadius: RADII.md,
    marginTop: 12,
  },
  factTitle: {
    fontSize: 12,
    fontFamily: FONTS.bold,
    marginBottom: 2,
  },
  factText: {
    fontSize: 12,
    fontFamily: FONTS.medium,
    lineHeight: 17,
  },
  nearbySection: {
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(150,150,150,0.18)',
  },
  nearbyHeading: {
    fontSize: 12,
    fontFamily: FONTS.bold,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 8,
  },
  sitesList: {
    gap: 6,
  },
  siteItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: RADII.md,
  },
  siteInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
  },
  siteTitle: {
    fontSize: 12.5,
    fontFamily: FONTS.medium,
    flex: 1,
  },
  siteRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  distanceText: {
    fontSize: 11,
    fontFamily: FONTS.regular,
  },
  hangoutNearBtn: {
    backgroundColor: 'rgba(245, 158, 11, 0.15)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADII.sm,
  },
  hangoutNearText: {
    fontSize: 11,
    fontFamily: FONTS.bold,
    color: '#D97706',
  },
});
