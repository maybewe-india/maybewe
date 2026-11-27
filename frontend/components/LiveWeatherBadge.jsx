// ============================================================================
// MaybeWe — Live Destination Weather & Solo Traveler Intel Card
// Uses Open-Meteo API • Real-time temperature, rain probability & packing advice
// ============================================================================

import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, RADII, SHADOWS, FONTS } from '../lib/theme';
import { useTheme } from '../lib/themeContext';
import { getLiveDestinationWeather, resolveCoordinates } from '../lib/weatherService';

export default function LiveWeatherBadge({
  placeName,
  stateName = '',
  latitude = null,
  longitude = null,
  compact = false,
}) {
  const { colors, isDark } = useTheme();
  const [weather, setWeather] = useState(null);
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    let isMounted = true;

    async function loadWeather() {
      setLoading(true);
      try {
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
          const res = await getLiveDestinationWeather(lat, lng, placeName);
          if (isMounted && res) {
            setWeather(res);
          }
        }
      } catch (err) {
        // Keep resilient fallback
      } finally {
        if (isMounted) setLoading(false);
      }
    }

    if (placeName || (latitude != null && longitude != null)) {
      loadWeather();
    }

    return () => {
      isMounted = false;
    };
  }, [placeName, stateName, latitude, longitude]);

  if (loading) {
    return (
      <View style={[styles.loadingContainer, { backgroundColor: isDark ? 'rgba(255,255,255,0.05)' : '#F1F5F9' }]}>
        <ActivityIndicator size="small" color={colors.primary} />
        <Text style={[styles.loadingText, { color: colors.textSecondary }]}>Fetching live weather...</Text>
      </View>
    );
  }

  if (!weather) return null;

  if (compact) {
    return (
      <View style={[styles.compactBadge, { backgroundColor: isDark ? 'rgba(30, 41, 59, 0.85)' : '#FFFFFF' }]}>
        <Ionicons name={weather.iconName || 'partly-sunny'} size={16} color={weather.advice?.badgeColor || colors.primary} />
        <Text style={[styles.compactTemp, { color: colors.text }]}>{weather.temperature}°C</Text>
        <Text style={[styles.compactCondition, { color: colors.textSecondary }]}>{weather.conditionLabel}</Text>
      </View>
    );
  }

  return (
    <View style={[styles.card, { backgroundColor: isDark ? 'rgba(30, 41, 59, 0.7)' : '#FFFFFF', borderColor: isDark ? 'rgba(255,255,255,0.08)' : '#E2E8F0' }]}>
      <TouchableOpacity
        style={styles.headerRow}
        activeOpacity={0.8}
        onPress={() => setExpanded(!expanded)}
      >
        <View style={styles.headerLeft}>
          <View style={[styles.iconContainer, { backgroundColor: `${weather.advice?.badgeColor || colors.primary}18` }]}>
            <Ionicons name={weather.iconName || 'partly-sunny'} size={24} color={weather.advice?.badgeColor || colors.primary} />
          </View>
          <View>
            <View style={styles.tempRow}>
              <Text style={[styles.tempText, { color: colors.text }]}>{weather.temperature}°C</Text>
              <Text style={[styles.feelsLikeText, { color: colors.textSecondary }]}>
                Feels like {weather.feelsLike}°C
              </Text>
            </View>
            <Text style={[styles.conditionText, { color: colors.textSecondary }]}>
              {weather.conditionLabel}
              {weather.highTemp != null && ` • High: ${weather.highTemp}° / Low: ${weather.lowTemp}°`}
            </Text>
          </View>
        </View>

        <View style={styles.headerRight}>
          {weather.rainChance > 0 && (
            <View style={styles.rainBadge}>
              <Ionicons name="umbrella-outline" size={13} color="#3B82F6" />
              <Text style={styles.rainText}>{weather.rainChance}%</Text>
            </View>
          )}
          <Ionicons
            name={expanded ? 'chevron-up-outline' : 'chevron-down-outline'}
            size={18}
            color={colors.textSecondary}
          />
        </View>
      </TouchableOpacity>

      {/* Solo Traveler Weather Intel Summary */}
      <View style={[styles.adviceBanner, { backgroundColor: `${weather.advice?.badgeColor || colors.primary}10`, borderLeftColor: weather.advice?.badgeColor || colors.primary }]}>
        <Ionicons name="sparkles" size={14} color={weather.advice?.badgeColor || colors.primary} style={{ marginTop: 2 }} />
        <Text style={[styles.adviceText, { color: colors.text }]}>
          {weather.advice?.activityTip}
        </Text>
      </View>

      {/* Expanded Packing and Weather Intelligence */}
      {expanded && (
        <View style={styles.expandedSection}>
          <Text style={[styles.sectionTitle, { color: colors.text }]}>Recommended Packing for Current Forecast</Text>
          <View style={styles.packingList}>
            {weather.advice?.packingSuggestions?.map((item, idx) => (
              <View key={idx} style={styles.packingItem}>
                <Ionicons name="checkmark-circle" size={15} color={colors.primary} />
                <Text style={[styles.packingText, { color: colors.textSecondary }]}>{item}</Text>
              </View>
            ))}
          </View>

          <View style={styles.metricsRow}>
            <View style={styles.metricItem}>
              <Text style={[styles.metricLabel, { color: colors.textSecondary }]}>Humidity</Text>
              <Text style={[styles.metricValue, { color: colors.text }]}>{weather.humidity}%</Text>
            </View>
            <View style={styles.metricItem}>
              <Text style={[styles.metricLabel, { color: colors.textSecondary }]}>Wind Speed</Text>
              <Text style={[styles.metricValue, { color: colors.text }]}>{weather.windSpeed} km/h</Text>
            </View>
            <View style={styles.metricItem}>
              <Text style={[styles.metricLabel, { color: colors.textSecondary }]}>UV Index</Text>
              <Text style={[styles.metricValue, { color: colors.text }]}>{weather.uvIndex} / 11</Text>
            </View>
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  loadingContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: RADII.md,
    marginVertical: 8,
  },
  loadingText: {
    fontSize: 12,
    fontFamily: FONTS.medium,
  },
  compactBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADII.full,
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.06)',
  },
  compactTemp: {
    fontSize: 13,
    fontFamily: FONTS.bold,
  },
  compactCondition: {
    fontSize: 11,
    fontFamily: FONTS.regular,
  },
  card: {
    borderRadius: RADII.lg,
    padding: 14,
    marginVertical: 10,
    borderWidth: 1,
    ...SHADOWS.sm,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  iconContainer: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tempRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 8,
  },
  tempText: {
    fontSize: 22,
    fontFamily: FONTS.bold,
  },
  feelsLikeText: {
    fontSize: 12,
    fontFamily: FONTS.regular,
  },
  conditionText: {
    fontSize: 12,
    fontFamily: FONTS.medium,
    marginTop: 2,
  },
  headerRight: {
    alignItems: 'flex-end',
    gap: 6,
  },
  rainBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: RADII.sm,
  },
  rainText: {
    fontSize: 11,
    fontFamily: FONTS.bold,
    color: '#2563EB',
  },
  adviceBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    padding: 10,
    borderRadius: RADII.md,
    borderLeftWidth: 3,
    marginTop: 12,
  },
  adviceText: {
    fontSize: 12.5,
    fontFamily: FONTS.medium,
    flex: 1,
    lineHeight: 18,
  },
  expandedSection: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(150,150,150,0.2)',
  },
  sectionTitle: {
    fontSize: 12,
    fontFamily: FONTS.bold,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 8,
  },
  packingList: {
    gap: 6,
    marginBottom: 12,
  },
  packingItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  packingText: {
    fontSize: 12.5,
    fontFamily: FONTS.regular,
  },
  metricsRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(150,150,150,0.15)',
  },
  metricItem: {
    alignItems: 'center',
  },
  metricLabel: {
    fontSize: 11,
    fontFamily: FONTS.regular,
    marginBottom: 2,
  },
  metricValue: {
    fontSize: 14,
    fontFamily: FONTS.bold,
  },
});
