// ============================================================================
// MAYBEWE PROFILE STATS & MATCH HELPERS (frontend/lib/profileStats.js)
// Computes honest Traveler Stats strictly from non-cancelled trip records.
// Zero fabricated numbers or placeholder metrics.
// ============================================================================

import { calculateCompatibility } from './discovery.js';

/**
 * Format integer counts compactly (e.g. 1400 -> "1.4K")
 */
export function formatCompactCount(value) {
  const num = Number(value) || 0;
  if (num >= 1000000) {
    return `${(num / 1000000).toFixed(1).replace(/\.0$/, '')}M`;
  }
  if (num >= 1000) {
    return `${(num / 1000).toFixed(1).replace(/\.0$/, '')}K`;
  }
  return String(num);
}

/**
 * Compute Traveler Stats strictly from actual trip records:
 * - Tours Completed: non-cancelled trips whose end date is in the past (or status === 'completed')
 * - Countries Visited: unique countries from completed/active trips (0 if none)
 * - Cities Explored: unique destination cities from non-cancelled trips (0 if none)
 */
export function computeTravelerStats(trips = []) {
  if (!Array.isArray(trips) || trips.length === 0) {
    return {
      toursCompleted: 0,
      countriesVisited: 0,
      citiesExplored: 0,
      upcomingTrips: [],
      completedTrips: [],
    };
  }

  const now = new Date();
  now.setHours(0, 0, 0, 0);

  const activeOrCompleted = trips.filter((t) => t && t.status !== 'cancelled');
  const completedTrips = [];
  const upcomingTrips = [];
  const uniqueCities = new Set();
  const uniqueCountries = new Set();

  for (const trip of activeOrCompleted) {
    const dest = String(trip.destination || '').trim();
    if (dest) {
      uniqueCities.add(dest.toLowerCase());
    }

    const country = String(trip.country || '').trim();
    if (country) {
      uniqueCountries.add(country.toLowerCase());
    } else if (dest) {
      // MaybeWe trips default to India when country is omitted
      uniqueCountries.add('india');
    }

    const endRaw = trip.date_to || trip.end_date || trip.date_from || trip.start_date;
    const endDate = endRaw ? new Date(endRaw) : null;
    const isPast = endDate && !isNaN(endDate.getTime()) && endDate < now;

    if (trip.status === 'completed' || isPast) {
      completedTrips.push(trip);
    } else {
      upcomingTrips.push(trip);
    }
  }

  return {
    toursCompleted: completedTrips.length,
    countriesVisited: uniqueCountries.size,
    citiesExplored: uniqueCities.size,
    upcomingTrips,
    completedTrips,
  };
}

/**
 * Compute real match percentage only when both profiles have travel_styles
 * and viewer is looking at another user's profile.
 */
export function computeRealMatchPercentage(viewerProfile, targetProfile) {
  if (!viewerProfile || !targetProfile) return null;
  const viewerId = viewerProfile.id || viewerProfile.user_id;
  const targetId = targetProfile.id || targetProfile.user_id;
  if (viewerId && targetId && viewerId === targetId) return null;

  const vStyles = Array.isArray(viewerProfile.travel_styles) ? viewerProfile.travel_styles : [];
  const tStyles = Array.isArray(targetProfile.travel_styles) ? targetProfile.travel_styles : [];
  if (vStyles.length === 0 || tStyles.length === 0) return null;

  return calculateCompatibility(vStyles, tStyles, false);
}
