// ============================================================================
// MAYBEWE LUXURY TRAVEL MESSAGE CARD (components/TravelMessageCard.jsx)
// Renders rich interactive cards for Places, Trips, Activities, and Hangouts
// Upgraded to MaybeWe Blue-and-White theme with high-contrast text and clean cards
// Zero TypeScript, Pure JavaScript/JSX
// ============================================================================

import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Image,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SHADOWS } from '../lib/theme';

export default function TravelMessageCard({
  type,
  data = {},
  onViewPlace,
  onAddToTrip,
  onViewTrip,
  onOpenHangout,
  onViewActivity,
}) {
  if (!data) return null;

  // 1. PLACE CARD (Styled to match the reference horizontal layout with thumbnail, title, destination & chevron)
  if (type === 'place_share' || type === 'place') {
    const placeId = data.place_id || data.id;
    const placeName = data.place_name || data.name || 'Curated Place';
    const destination = data.destination || 'India';
    const distanceText = data.distance ? `${data.distance} km` : '2.4 km';
    const imageUrl = data.image_url || data.image || 'https://images.unsplash.com/photo-1512343879784-a960bf40e7f2?w=800';

    return (
      <TouchableOpacity
        style={styles.referencePlaceCard}
        activeOpacity={0.85}
        onPress={() => onViewPlace && onViewPlace(placeId)}
      >
        <Image source={{ uri: imageUrl }} style={styles.referencePlaceThumb} resizeMode="cover" />
        <View style={styles.referencePlaceInfo}>
          <Text style={styles.referencePlaceTitle} numberOfLines={1}>
            {placeName}
          </Text>
          <Text style={styles.referencePlaceLoc} numberOfLines={1}>
            {destination}
          </Text>
          <View style={styles.referencePlaceDistanceRow}>
            <Ionicons name="location-sharp" size={12} color="#0A84FF" />
            <Text style={styles.referencePlaceDistanceText}>{distanceText}</Text>
          </View>
        </View>
        <Ionicons name="chevron-forward" size={18} color="#0A84FF" style={{ marginLeft: 8 }} />
      </TouchableOpacity>
    );
  }

  // 2. TRIP CARD
  if (type === 'trip_share' || type === 'trip') {
    const tripId = data.trip_id || data.id;
    const tripName = data.trip_name || data.title || 'Curated Itinerary';
    const destination = data.destination || 'India';
    const dates = data.dates || 'Upcoming Journey';
    const coverImage = data.cover_image || data.image_url || 'https://images.unsplash.com/photo-1477587458883-47145ed94245?w=800';

    return (
      <View style={[styles.cardContainer, SHADOWS.card]}>
        <View style={styles.imageContainer}>
          <Image source={{ uri: coverImage }} style={styles.cardImage} resizeMode="cover" />
          <View style={styles.categoryBadge}>
            <Ionicons name="briefcase-outline" size={11} color="#0A84FF" style={{ marginRight: 3 }} />
            <Text style={styles.categoryBadgeText}>Trip Plan</Text>
          </View>
        </View>

        <View style={styles.cardContent}>
          <Text style={styles.cardTitle} numberOfLines={1}>
            {tripName}
          </Text>
          <View style={styles.locationRow}>
            <Ionicons name="compass-outline" size={13} color="#64748B" />
            <Text style={styles.locationText} numberOfLines={1}>
              {destination} • {dates}
            </Text>
          </View>

          <View style={styles.actionRow}>
            <TouchableOpacity
              style={[styles.primaryPill, { flex: 1 }]}
              activeOpacity={0.8}
              onPress={() => onViewTrip && onViewTrip(tripId)}
            >
              <Text style={styles.primaryPillText}>View Trip</Text>
              <Ionicons name="chevron-forward" size={12} color="#FFFFFF" style={{ marginLeft: 3 }} />
            </TouchableOpacity>
          </View>
        </View>
      </View>
    );
  }

  // 3. ACTIVITY / ITINERARY CARD
  if (type === 'activity_share' || type === 'activity') {
    const activity = data.activity || data;
    const activityName = activity.name || activity.title || 'Itinerary Activity';
    const day = activity.day ? `Day ${activity.day}` : 'Itinerary Item';
    const time = activity.time || 'Flexible';
    const location = activity.location || activity.place_name || 'Destination Point';

    return (
      <View style={[styles.cardContainer, { padding: 12 }, SHADOWS.card]}>
        <View style={styles.activityHeaderRow}>
          <View style={styles.activityDayPill}>
            <Text style={styles.activityDayText}>{day}</Text>
          </View>
          <View style={styles.activityTimeRow}>
            <Ionicons name="time-outline" size={12} color="#64748B" />
            <Text style={styles.activityTimeText}>{time}</Text>
          </View>
        </View>

        <Text style={[styles.cardTitle, { marginTop: 8 }]} numberOfLines={1}>
          {activityName}
        </Text>
        <View style={styles.locationRow}>
          <Ionicons name="location-outline" size={13} color="#64748B" />
          <Text style={styles.locationText} numberOfLines={1}>
            {location}
          </Text>
        </View>

        <View style={[styles.actionRow, { marginTop: 10 }]}>
          <TouchableOpacity
            style={[styles.secondaryPill, { flex: 1 }]}
            activeOpacity={0.8}
            onPress={() => onViewActivity && onViewActivity(activity)}
          >
            <Text style={styles.secondaryPillText}>View Activity Details</Text>
            <Ionicons name="arrow-forward" size={12} color="#0A84FF" style={{ marginLeft: 4 }} />
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  // 4. HANGOUT CARD
  if (type === 'hangout_share' || type === 'hangout') {
    const hangoutId = data.hangout_id || data.id;
    const title = data.title || 'Destination Meetup';
    const destination = data.destination || 'India';
    const proposedPlace = data.proposed_place || data.place_name || 'Scenic Meetup Spot';
    const schedule = data.proposed_date ? `${data.proposed_date}${data.proposed_time ? ` at ${data.proposed_time}` : ''}` : 'Planning in progress';
    const count = data.participants_count || data.members_count || 2;
    const status = data.status || 'planning';

    return (
      <View style={[styles.cardContainer, SHADOWS.card]}>
        <View style={styles.hangoutTopRow}>
          <View style={styles.hangoutIconBadge}>
            <Ionicons name="wine" size={14} color="#0A84FF" />
          </View>
          <View style={{ flex: 1, marginLeft: 10 }}>
            <Text style={styles.cardTitle} numberOfLines={1}>
              {title}
            </Text>
            <Text style={styles.hangoutDestSubtitle}>
              {destination}
            </Text>
          </View>
          <View style={[styles.statusBadge, status === 'confirmed' ? styles.statusConfirmed : styles.statusPlanning]}>
            <Text style={[styles.statusBadgeText, status === 'confirmed' ? styles.statusConfirmedText : styles.statusPlanningText]}>
              {status === 'confirmed' ? 'Confirmed' : 'Voting Open'}
            </Text>
          </View>
        </View>

        <View style={styles.hangoutDetailBox}>
          <View style={styles.hangoutInfoRow}>
            <Ionicons name="pin-outline" size={13} color="#64748B" />
            <Text style={styles.hangoutInfoText} numberOfLines={1}>
              {proposedPlace}
            </Text>
          </View>
          <View style={[styles.hangoutInfoRow, { marginTop: 4 }]}>
            <Ionicons name="calendar-outline" size={13} color="#64748B" />
            <Text style={styles.hangoutInfoText} numberOfLines={1}>
              {schedule}
            </Text>
          </View>
          <View style={[styles.hangoutInfoRow, { marginTop: 4 }]}>
            <Ionicons name="people-outline" size={13} color="#64748B" />
            <Text style={styles.hangoutInfoText}>
              {count} {count === 1 ? 'traveler' : 'travelers'} joined
            </Text>
          </View>
        </View>

        <View style={[styles.actionRow, { padding: 12, paddingTop: 6 }]}>
          <TouchableOpacity
            style={[styles.primaryPill, { flex: 1 }]}
            activeOpacity={0.8}
            onPress={() => onOpenHangout && onOpenHangout(hangoutId)}
          >
            <Ionicons name="compass" size={13} color="#FFFFFF" style={{ marginRight: 5 }} />
            <Text style={styles.primaryPillText}>Open Hangout</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return null;
}

const styles = StyleSheet.create({
  cardContainer: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    overflow: 'hidden',
    marginTop: 6,
    marginBottom: 4,
    maxWidth: 290,
  },
  imageContainer: {
    width: '100%',
    height: 110,
    position: 'relative',
    backgroundColor: '#F1F5F9',
  },
  cardImage: {
    width: '100%',
    height: '100%',
  },
  categoryBadge: {
    position: 'absolute',
    top: 8,
    left: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.95)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 0.5,
    borderColor: '#E2E8F0',
  },
  categoryBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#0A84FF',
    letterSpacing: 0.2,
  },
  cardContent: {
    padding: 12,
  },
  cardTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
    letterSpacing: -0.2,
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 3,
    gap: 4,
  },
  locationText: {
    fontSize: 12,
    color: '#64748B',
    fontWeight: '500',
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 10,
  },
  primaryPill: {
    backgroundColor: '#0A84FF',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryPillText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.1,
  },
  secondaryPill: {
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  secondaryPillText: {
    color: '#0A84FF',
    fontSize: 11,
    fontWeight: '700',
  },
  activityHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  activityDayPill: {
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  activityDayText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#0A84FF',
    letterSpacing: 0.3,
    textTransform: 'uppercase',
  },
  activityTimeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  activityTimeText: {
    fontSize: 11,
    color: '#64748B',
    fontWeight: '500',
  },
  hangoutTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    paddingBottom: 8,
  },
  hangoutIconBadge: {
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  hangoutDestSubtitle: {
    fontSize: 11,
    color: '#64748B',
    fontWeight: '500',
  },
  statusBadge: {
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
  },
  statusPlanning: {
    backgroundColor: '#FEF3C7',
  },
  statusConfirmed: {
    backgroundColor: '#DCFCE7',
  },
  statusBadgeText: {
    fontSize: 10,
    fontWeight: '700',
  },
  statusPlanningText: {
    color: '#B45309',
  },
  statusConfirmedText: {
    color: '#15803D',
  },
  hangoutDetailBox: {
    backgroundColor: '#F8FAFC',
    marginHorizontal: 12,
    padding: 9,
    borderRadius: 8,
    borderWidth: 0.5,
    borderColor: '#E2E8F0',
  },
  hangoutInfoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  hangoutInfoText: {
    fontSize: 11,
    color: '#334155',
    fontWeight: '500',
  },
  referencePlaceCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 10,
    marginTop: 4,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    maxWidth: 290,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 3,
    elevation: 1,
  },
  referencePlaceThumb: {
    width: 64,
    height: 52,
    borderRadius: 10,
    backgroundColor: '#E2E8F0',
  },
  referencePlaceInfo: {
    flex: 1,
    marginLeft: 10,
  },
  referencePlaceTitle: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 2,
  },
  referencePlaceLoc: {
    fontSize: 11,
    color: '#64748B',
    marginBottom: 3,
  },
  referencePlaceDistanceRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  referencePlaceDistanceText: {
    fontSize: 10.5,
    color: '#64748B',
    marginLeft: 3,
  },
});
