// ============================================================================
// MAYBEWE MAP SUMMARY CARD (components/map/MapSummaryCard.jsx)
// Floating bottom summary for Nearby People and Active Hangouts
// Matches approved design reference
// ============================================================================

import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SHADOWS } from '../../lib/theme.js';

export default function MapSummaryCard({
  peopleCount = 0,
  hangoutsCount = 0,
  onPressPeople,
  onPressHangouts,
  style,
}) {
  return (
    <View style={[styles.container, SHADOWS.cardElevated, style]}>
      {/* Nearby People Section */}
      <TouchableOpacity
        style={styles.summarySection}
        onPress={onPressPeople}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel={`Nearby People, ${peopleCount} explorers nearby`}
      >
        <View style={[styles.iconCircle, styles.peopleIconBg]}>
          <Ionicons name="person-outline" size={18} color="#0A84FF" />
        </View>
        <View style={styles.textCol}>
          <Text style={styles.titleText} numberOfLines={1}>
            Nearby People
          </Text>
          <Text style={styles.subtitleText} numberOfLines={1}>
            {peopleCount > 0 ? `${peopleCount} explorer${peopleCount === 1 ? '' : 's'} nearby` : 'No explorers active'}
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={16} color="#94A3B8" />
      </TouchableOpacity>

      <View style={styles.divider} />

      {/* Nearby Hangouts Section */}
      <TouchableOpacity
        style={styles.summarySection}
        onPress={onPressHangouts}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel={`Nearby Hangouts, ${hangoutsCount} active hangouts`}
      >
        <View style={[styles.iconCircle, styles.hangoutsIconBg]}>
          <Ionicons name="people-outline" size={18} color="#7C3AED" />
        </View>
        <View style={styles.textCol}>
          <Text style={styles.titleText} numberOfLines={1}>
            Nearby Hangouts
          </Text>
          <Text style={styles.subtitleText} numberOfLines={1}>
            {hangoutsCount > 0 ? `${hangoutsCount} active hangout${hangoutsCount === 1 ? '' : 's'}` : 'No active hangouts'}
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={16} color="#94A3B8" />
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  summarySection: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 4,
  },
  iconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
  },
  peopleIconBg: {
    backgroundColor: '#EFF6FF',
  },
  hangoutsIconBg: {
    backgroundColor: '#F5F3FF',
  },
  textCol: {
    flex: 1,
  },
  titleText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
  },
  subtitleText: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 2,
  },
  divider: {
    width: 1,
    height: 32,
    backgroundColor: '#F1F5F9',
    marginHorizontal: 6,
  },
});
