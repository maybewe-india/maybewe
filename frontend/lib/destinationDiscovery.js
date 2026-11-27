// ============================================================================
// MAYBEWE — Destination Discovery & Real Trip Matching Service
// Pure JS, backed by existing Supabase `trips` & `users` tables.
// ============================================================================

import { supabase, isSupabaseConfigured } from './supabaseClient.js';
import {
  normalizeTrip,
  getUserTrips,
  getTripMembers,
  getUserJoinedTrips,
  getUserPendingRequests,
  getUserDeclinedRequests,
} from './tripPlanner.js';

// Exact 8 destinations with original, unmodified user-uploaded photographs
export const CURATED_DESTINATIONS = [
  {
    id: 'coorg',
    name: 'Coorg',
    state: 'Karnataka',
    region: 'Coorg, Karnataka',
    image: require('../assets/images/destinations/coorg.jpg'),
    imageDimensions: { width: 1024, height: 537 },
    aliases: ['coorg', 'kodagu', 'madikeri', 'kushalnagar', 'virajpet'],
  },
  {
    id: 'goa',
    name: 'Goa',
    state: 'Goa',
    region: 'Goa, India',
    image: require('../assets/images/destinations/goa.jpg'),
    imageDimensions: { width: 1024, height: 576 },
    aliases: ['goa', 'panaji', 'panjim', 'north goa', 'south goa', 'anjuna', 'baga', 'calangute', 'palolem', 'vagator', 'arambol', 'morjim'],
  },
  {
    id: 'manali',
    name: 'Manali',
    state: 'Himachal',
    region: 'Manali, Himachal Pradesh',
    image: require('../assets/images/destinations/manali.jpg'),
    imageDimensions: { width: 1024, height: 498 },
    aliases: ['manali', 'old manali', 'solang', 'solang valley', 'kullu', 'sissu', 'rohtang', 'vashisht'],
  },
  {
    id: 'ladakh',
    name: 'Ladakh',
    state: 'Ladakh',
    region: 'Leh, Ladakh',
    image: require('../assets/images/destinations/ladakh.jpg'),
    imageDimensions: { width: 826, height: 508 },
    aliases: ['ladakh', 'leh', 'leh ladakh', 'pangong', 'nubra', 'nubra valley', 'khardung', 'zanskar', 'kargil'],
  },
  {
    id: 'pondicherry',
    name: 'Pondicherry',
    state: 'Puducherry',
    region: 'Pondicherry, Puducherry',
    image: require('../assets/images/destinations/pondicherry.jpg'),
    imageDimensions: { width: 1024, height: 570 },
    aliases: ['pondicherry', 'puducherry', 'pondy', 'auroville', 'white town'],
  },
  {
    id: 'maharashtra',
    name: 'Maharashtra',
    state: 'Maharashtra',
    region: 'Maharashtra, India',
    image: require('../assets/images/destinations/maharashtra.jpg'),
    imageDimensions: { width: 975, height: 600 },
    aliases: [
      'maharashtra',
      'lonavala',
      'mahabaleshwar',
      'pune',
      'mumbai',
      'khandala',
      'raigad',
      'torna',
      'rajgad',
      'alibaug',
      'nashik',
      'ratnagiri',
      'konkan',
      'sahyadri',
      'kalsubai',
      'harishchandragad',
      'panchgani',
      'matheran',
      'aurangabad',
      'tarkarli',
    ],
  },
  {
    id: 'kerala',
    name: 'Kerala',
    state: 'Kerala',
    region: 'Kerala, India',
    image: require('../assets/images/destinations/kerala.jpg'),
    imageDimensions: { width: 1024, height: 512 },
    aliases: [
      'kerala',
      'munnar',
      'alleppey',
      'alappuzha',
      'kochi',
      'cochin',
      'wayanad',
      'varkala',
      'thekkady',
      'kumarakom',
      'kovalam',
      'trivandrum',
      'thiruvananthapuram',
      'fort kochi',
      'vagamon',
      'idukki',
    ],
  },
  {
    id: 'hyderabad',
    name: 'Hyderabad',
    state: 'Telangana',
    region: 'Hyderabad, Telangana',
    image: require('../assets/images/destinations/hyderabad.jpg'),
    imageDimensions: { width: 1024, height: 576 },
    aliases: ['hyderabad', 'secunderabad', 'charminar', 'golconda', 'cyberabad', 'hitech city'],
  },
];

export const HOMEPAGE_TRENDING_DESTINATIONS = CURATED_DESTINATIONS.slice(0, 3);

/**
 * Look up a destination by id or name (case-insensitive, also checks aliases).
 */
export function getDestinationByIdOrName(idOrName) {
  if (!idOrName) return null;
  const q = String(idOrName).trim().toLowerCase();
  if (!q) return null;

  return (
    CURATED_DESTINATIONS.find(
      (d) =>
        d.id === q ||
        d.name.toLowerCase() === q ||
        d.aliases.includes(q)
    ) || null
  );
}

/**
 * Escape regex special characters.
 */
function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Normalize destination text for reliable segment/word-boundary matching.
 */
function normalizeText(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[()\[\]]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Check if a trip is eligible to appear in public destination discovery.
 * Filters out cancelled, completed, deleted, or private trips.
 */
export function isTripEligibleForDiscovery(trip) {
  if (!trip || typeof trip !== 'object') return false;
  if (trip.deleted_at) return false;
  if (trip.status !== 'active') return false;
  if (trip.is_public === false) return false;
  return true;
}

/**
 * Reliable destination-to-trip matching using exact alias / word-boundary / segment matching.
 * Checks `trip.destination` (and does NOT loosely match unrelated words).
 */
export function doesTripMatchDestination(trip, destOrId) {
  if (!trip || !destOrId) return false;
  const dest =
    typeof destOrId === 'string'
      ? getDestinationByIdOrName(destOrId)
      : destOrId;
  if (!dest) return false;

  const rawDest = normalizeText(trip.destination);
  if (!rawDest) return false;

  // Split by comma/slash/dash to inspect individual location segments as well as full phrase
  const segments = rawDest
    .split(/[,/|\-]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  for (const alias of dest.aliases) {
    const cleanAlias = alias.toLowerCase();
    // Exact segment match (e.g. "Coorg" in "Coorg, Karnataka" or "Leh, Ladakh")
    if (segments.includes(cleanAlias)) {
      return true;
    }
    // Word-boundary match in the destination string (e.g. "Trip to Coorg Hills" or "North Goa")
    const boundaryRegex = new RegExp(`(^|\\b)${escapeRegExp(cleanAlias)}(\\b|$)`, 'i');
    if (boundaryRegex.test(rawDest)) {
      return true;
    }
  }

  return false;
}

/**
 * Fetch real, eligible, user-created trips matching a destination from Supabase
 * (plus local user-scoped trips if not yet synced), deduplicated by trip ID.
 */
export async function fetchTripsForDestination(destOrId, currentUserId = null) {
  const dest =
    typeof destOrId === 'string'
      ? getDestinationByIdOrName(destOrId)
      : destOrId;

  if (!dest) {
    return { destination: null, trips: [], error: 'Destination not found' };
  }

  let loaded = [];
  let queryError = null;

  // 1. Fetch active public trips with creator profile from Supabase
  if (isSupabaseConfigured) {
    try {
      const timeoutPromise = new Promise((_, reject) =>
        setTimeout(() => reject(new Error('Destination trips query timeout')), 6000)
      );

      const queryPromise = supabase
        .from('trips')
        .select('*, users:user_id(id, name, avatar_url, verification_status)')
        .eq('status', 'active')
        .eq('is_public', true)
        .order('date_from', { ascending: true });

      const { data, error } = await Promise.race([queryPromise, timeoutPromise]);
      if (error) {
        queryError = error.message || 'Could not load trips';
      } else if (Array.isArray(data)) {
        loaded = data.map((t) => {
          const norm = normalizeTrip(t);
          if (t.users) {
            norm.host = {
              id: t.users.id,
              name: t.users.name || 'Explorer',
              avatar: t.users.avatar_url || null,
              is_verified: t.users.verification_status === 'verified',
            };
          }
          return norm;
        });
      }
    } catch (err) {
      queryError = err?.message || 'Could not load trips';
      console.warn('Supabase destination trips fetch warning:', err);
    }
  }

  // 2. Merge authenticated user's own cached active public trips (without duplicates)
  if (currentUserId) {
    try {
      const userTrips = await getUserTrips(currentUserId);
      if (Array.isArray(userTrips)) {
        const existingIds = new Set(loaded.map((t) => t.id));
        const uniqueLocal = userTrips.filter(
          (t) => !existingIds.has(t.id) && isTripEligibleForDiscovery(t)
        );
        loaded = [...uniqueLocal, ...loaded];
      }
    } catch (err) {
      console.warn('Local user trips merge warning:', err);
    }
  }

  // 3. Apply strict discovery eligibility + reliable destination matching
  const matchingTrips = loaded.filter(
    (trip) => isTripEligibleForDiscovery(trip) && doesTripMatchDestination(trip, dest)
  );

  // 4. Enrich with real member counts / joined / pending / declined state where available
  let joinedSet = new Set();
  let pendingSet = new Set();
  let declinedSet = new Set();
  if (currentUserId) {
    try {
      const [joinedIds, pendingIds, declinedIds] = await Promise.all([
        getUserJoinedTrips(currentUserId),
        getUserPendingRequests(currentUserId),
        getUserDeclinedRequests(currentUserId),
      ]);
      joinedSet = new Set(Array.isArray(joinedIds) ? joinedIds : []);
      pendingSet = new Set(Array.isArray(pendingIds) ? pendingIds : []);
      declinedSet = new Set(Array.isArray(declinedIds) ? declinedIds : []);
    } catch {}
  }

  const enrichedTrips = await Promise.all(
    matchingTrips.map(async (trip) => {
      let memberCount = null;
      try {
        const members = await getTripMembers(trip.id);
        if (Array.isArray(members) && members.length > 0) {
          memberCount = members.length;
        }
      } catch {}

      const isJoined = joinedSet.has(trip.id);
      const isPending = !isJoined && pendingSet.has(trip.id);
      const isDeclined = !isJoined && !isPending && declinedSet.has(trip.id);

      return {
        ...trip,
        member_count: memberCount,
        is_host: Boolean(currentUserId && trip.user_id === currentUserId),
        is_joined: isJoined,
        is_pending: isPending,
        is_declined: isDeclined,
      };
    })
  );

  return {
    destination: dest,
    trips: enrichedTrips,
    error: queryError,
  };
}
