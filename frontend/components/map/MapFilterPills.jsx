// ============================================================================
// MAYBEWE MAP FILTER PILLS (components/map/MapFilterPills.jsx)
// Two clear filters: People and Hangouts matching approved reference design
// ============================================================================

import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SHADOWS } from '../../lib/theme.js';

export default function MapFilterPills({
  showPeople = true,
  showHangouts = true,
  onTogglePeople,
  onToggleHangouts,
  style,
}) {
  return (
    <View style={[styles.container, style]}>
      {/* People Pill */}
      <TouchableOpacity
        style={[
          styles.pill,
          showPeople ? styles.peopleActive : styles.pillInactive,
          SHADOWS.card,
        ]}
        onPress={onTogglePeople}
        activeOpacity={0.8}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: showPeople }}
        accessibilityLabel="Filter by People"
      >
        <Ionicons
          name={showPeople ? 'person' : 'person-outline'}
          size={16}
          color={showPeople ? '#FFFFFF' : '#475569'}
          style={styles.pillIcon}
        />
        <Text style={[styles.pillText, showPeople ? styles.pillTextActive : styles.pillTextInactive]}>
          People
        </Text>
      </TouchableOpacity>

      {/* Hangouts Pill */}
      <TouchableOpacity
        style={[
          styles.pill,
          showHangouts ? styles.hangoutsActive : styles.pillInactive,
          SHADOWS.card,
        ]}
        onPress={onToggleHangouts}
        activeOpacity={0.8}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: showHangouts }}
        accessibilityLabel="Filter by Hangouts"
      >
        <Ionicons
          name={showHangouts ? 'people' : 'people-outline'}
          size={17}
          color={showHangouts ? '#FFFFFF' : '#475569'}
          style={styles.pillIcon}
        />
        <Text style={[styles.pillText, showHangouts ? styles.pillTextActive : styles.pillTextInactive]}>
          Hangouts
        </Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
  },
  pillIcon: {
    marginRight: 6,
  },
  pillText: {
    fontSize: 14,
    fontWeight: '600',
  },
  peopleActive: {
    backgroundColor: '#0A84FF',
    borderColor: '#0A84FF',
  },
  hangoutsActive: {
    backgroundColor: '#7C3AED',
    borderColor: '#7C3AED',
  },
  pillInactive: {
    backgroundColor: '#FFFFFF',
    borderColor: '#E2E8F0',
  },
  pillTextActive: {
    color: '#FFFFFF',
  },
  pillTextInactive: {
    color: '#475569',
  },
});
