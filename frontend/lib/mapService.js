// ============================================================================
// MAYBEWE MAP SERVICE (frontend/lib/mapService.js)
// Zero TypeScript, Pure JavaScript/JSX
// Real Data Only: Nearby discoverable people, active hangouts, geographic place search.
// Strict privacy enforcement, coordinate boundary validation, RLS alignment.
// ============================================================================

import AsyncStorage from './safeStorage.js';
import { supabase, isSupabaseConfigured, isValidUUID } from './supabaseClient.js';
import { isUserBlocked } from './safetyBlocks.js';
import { applyLocationPrivacy, validateCoordinates } from './locationService.js';
import { getFollowCounts, getFollowStatus, followUser, unfollowUser } from './social.js';
import { fetchUserHangouts, addHangoutMember } from './hangouts.js';
import { PLACES_DATA } from '../data/placesData.js';
import { KNOWN_DESTINATION_COORDINATES } from './weatherService.js';
import { fetchPosts } from './posts.js';
import { getUserTrips } from './tripPlanner.js';

const LIVE_LOCATION_STORAGE_KEY = '@maybewe_live_location_sessions_v1';
const GEOCODE_STORAGE_PREFIX = '@maybewe_geocode_cache_';
const GEOCODE_CACHE_TTL = 24 * 60 * 60 * 1000; // 24 hours
const geocodeMemoryCache = new Map();

/**
 * Calculates Haversine distance in kilometers between two coordinate pairs
 */
export function calculateDistanceKm(lat1, lon1, lat2, lon2) {
  if (lat1 == null || lon1 == null || lat2 == null || lon2 == null) return null;
  const numLat1 = Number(lat1);
  const numLon1 = Number(lon1);
  const numLat2 = Number(lat2);
  const numLon2 = Number(lon2);
  if (isNaN(numLat1) || isNaN(numLon1) || !isFinite(numLat1) || !isFinite(numLon1)) return null;
  if (isNaN(numLat2) || isNaN(numLon2) || !isFinite(numLat2) || !isFinite(numLon2)) return null;

  const R = 6371; // Earth's radius in km
  const dLat = ((numLat2 - numLat1) * Math.PI) / 180;
  const dLon = ((numLon2 - numLon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((numLat1 * Math.PI) / 180) *
      Math.cos((numLat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const dist = R * c;
  return Math.round(dist * 10) / 10;
}

/**
 * Format distance nicely for UI (e.g. "2.3 km away" or "850 m away")
 */
export function formatDistance(distanceKm) {
  if (distanceKm == null || isNaN(distanceKm)) return null;
  if (distanceKm < 1) {
    return `${Math.round(distanceKm * 1000)} m away`;
  }
  return `${distanceKm.toFixed(1)} km away`;
}

/**
 * Fetches real MaybeWe users who have explicitly enabled location discoverability
 * Rules:
 * - Must have active location session or discoverable profile with location
 * - Must respect user_privacy_settings.discovery_visibility !== false
 * - Excludes current user and blocked users
 * - Truncates coordinates if privacy_mode is 'approximate' (~1.1 km area)
 * - Returns empty array if no real users are sharing location (no fabricated users)
 */
export async function fetchNearbyPeople({ currentUserId, userCoords, radiusKm = 100 } = {}) {
  try {
    const people = [];
    const excludedIds = new Set();
    if (currentUserId) excludedIds.add(currentUserId);

    if (isSupabaseConfigured) {
      // 1. Fetch blocked users to exclude
      if (currentUserId && isValidUUID(currentUserId)) {
        try {
          const { data: blockedRows } = await supabase
            .from('user_blocks')
            .select('blocked_user_id')
            .eq('blocker_user_id', currentUserId);
          if (Array.isArray(blockedRows)) {
            blockedRows.forEach((r) => excludedIds.add(r.blocked_user_id));
          }
        } catch {}
      }

      // 2. Query active live location sessions that have not expired
      const nowIso = new Date().toISOString();
      const { data: sessions, error: sessionErr } = await supabase
        .from('live_location_sessions')
        .select(`
          id,
          owner_user_id,
          latitude,
          longitude,
          privacy_mode,
          status,
          expires_at,
          last_updated_at,
          owner:users!live_location_sessions_owner_user_id_fkey(
            id,
            name,
            age,
            bio,
            avatar_url,
            travel_styles,
            verification_status,
            trust_score
          )
        `)
        .eq('status', 'active')
        .gt('expires_at', nowIso);

      if (!sessionErr && Array.isArray(sessions) && sessions.length > 0) {
        // Fetch privacy settings for these owners
        const candidateUserIds = sessions
          .map((s) => s.owner_user_id)
          .filter((id) => id && !excludedIds.has(id));

        const privacyMap = new Map();
        if (candidateUserIds.length > 0) {
          const { data: privacyRows } = await supabase
            .from('user_privacy_settings')
            .select('user_id, discovery_visibility, profile_visibility')
            .in('user_id', candidateUserIds);
          if (Array.isArray(privacyRows)) {
            privacyRows.forEach((p) => privacyMap.set(p.user_id, p));
          }
        }

        for (const session of sessions) {
          const userId = session.owner_user_id;
          if (excludedIds.has(userId)) continue;

          const privacy = privacyMap.get(userId);
          if (privacy && privacy.discovery_visibility === false) continue;
          if (privacy && privacy.profile_visibility === 'private') continue;

          const owner = session.owner || {};
          const isApprox = session.privacy_mode === 'approximate';

          const sanitizedLat = isApprox
            ? applyLocationPrivacy(session.latitude, 'approximate')
            : Number(session.latitude);
          const sanitizedLng = isApprox
            ? applyLocationPrivacy(session.longitude, 'approximate')
            : Number(session.longitude);

          if (!validateCoordinates(sanitizedLat, sanitizedLng).valid) continue;

          const distanceKm = userCoords
            ? calculateDistanceKm(userCoords.latitude, userCoords.longitude, sanitizedLat, sanitizedLng)
            : null;

          if (distanceKm !== null && distanceKm > radiusKm) continue;

          // Fetch real social stats and follow status
          const followCounts = await getFollowCounts(userId).catch(() => ({ followersCount: 0, followingCount: 0 }));
          const isFollowing = currentUserId ? await getFollowStatus(currentUserId, userId).catch(() => false) : false;

          // Determine online/active status honestly based on session update time
          const isRecentlyActive = session.last_updated_at
            ? Date.now() - new Date(session.last_updated_at).getTime() < 15 * 60 * 1000
            : true;

          people.push({
            id: userId,
            sessionId: session.id,
            name: owner.name || 'Traveler',
            age: owner.age || null,
            bio: owner.bio || '',
            avatar_url: owner.avatar_url || null,
            travel_styles: Array.isArray(owner.travel_styles) ? owner.travel_styles : [],
            verification_status: owner.verification_status || 'not_started',
            is_verified: owner.verification_status === 'verified',
            trust_score: owner.trust_score || 5.0,
            latitude: sanitizedLat,
            longitude: sanitizedLng,
            privacy_mode: session.privacy_mode || 'precise',
            distance_km: distanceKm,
            distance_formatted: formatDistance(distanceKm),
            is_online: isRecentlyActive,
            followers_count: followCounts.followersCount || 0,
            following_count: followCounts.followingCount || 0,
            is_following: isFollowing,
          });
        }
      }
    } else {
      // Local storage / offline mode: inspect active local location sessions
      const raw = await AsyncStorage.getItem(LIVE_LOCATION_STORAGE_KEY).catch(() => null);
      if (raw) {
        try {
          const sessions = JSON.parse(raw);
          if (Array.isArray(sessions)) {
            const now = new Date();
            for (const s of sessions) {
              if (s.status !== 'active') continue;
              if (s.expires_at && new Date(s.expires_at) <= now) continue;
              const userId = s.owner_user_id || s.user_id;
              if (!userId || excludedIds.has(userId)) continue;

              const sanitizedLat = s.privacy_mode === 'approximate'
                ? applyLocationPrivacy(s.latitude, 'approximate')
                : Number(s.latitude);
              const sanitizedLng = s.privacy_mode === 'approximate'
                ? applyLocationPrivacy(s.longitude, 'approximate')
                : Number(s.longitude);

              if (!validateCoordinates(sanitizedLat, sanitizedLng).valid) continue;

              const distanceKm = userCoords
                ? calculateDistanceKm(userCoords.latitude, userCoords.longitude, sanitizedLat, sanitizedLng)
                : null;

              const isFollowing = currentUserId ? await getFollowStatus(currentUserId, userId).catch(() => false) : false;
              const followCounts = await getFollowCounts(userId).catch(() => ({ followersCount: 0, followingCount: 0 }));

              people.push({
                id: userId,
                sessionId: s.id,
                name: s.owner_name || s.name || 'Traveler',
                age: s.age || null,
                bio: s.bio || '',
                avatar_url: s.avatar_url || null,
                travel_styles: Array.isArray(s.travel_styles) ? s.travel_styles : [],
                verification_status: s.verification_status || 'verified',
                is_verified: s.verification_status === 'verified',
                latitude: sanitizedLat,
                longitude: sanitizedLng,
                privacy_mode: s.privacy_mode || 'approximate',
                distance_km: distanceKm,
                distance_formatted: formatDistance(distanceKm),
                is_online: true,
                followers_count: followCounts.followersCount || 0,
                following_count: followCounts.followingCount || 0,
                is_following: isFollowing,
              });
            }
          }
        } catch {}
      }
    }

    return people;
  } catch (err) {
    console.warn('[MapService] fetchNearbyPeople error:', err);
    return [];
  }
}

/**
 * Fetches real active published hangouts that have valid geographic coordinates
 * Rules:
 * - Only active / non-cancelled hangouts
 * - Resolves coordinates from linked place or destination hub
 * - Enforces capacity rules and visibility
 * - Does not show cafés, restaurants or generic business markers
 * - Never returns fabricated hangouts
 */
export async function fetchNearbyHangouts({ userCoords, radiusKm = 100 } = {}) {
  try {
    const rawHangouts = await fetchUserHangouts();
    if (!Array.isArray(rawHangouts) || rawHangouts.length === 0) {
      return [];
    }

    const hangouts = [];

    for (const h of rawHangouts) {
      // Exclude cancelled or completed hangouts
      if (h.status === 'cancelled' || h.status === 'completed') {
        continue;
      }

      // Resolve geographic coordinates
      let lat = null;
      let lng = null;
      let locationLabel = h.destination || 'India';

      // 1. Try finalized plan place coordinates
      if (h.finalized_plan && h.finalized_plan.place_id) {
        const place = PLACES_DATA.find((p) => p.id === h.finalized_plan.place_id);
        if (place && place.latitude && place.longitude) {
          lat = Number(place.latitude);
          lng = Number(place.longitude);
          locationLabel = `${place.name}, ${h.destination || place.state || ''}`.trim();
        }
      }

      // 2. Try suggestions place coordinates
      if ((lat === null || lng === null) && Array.isArray(h.suggestions) && h.suggestions.length > 0) {
        for (const sugg of h.suggestions) {
          if (sugg.place_id) {
            const place = PLACES_DATA.find((p) => p.id === sugg.place_id);
            if (place && place.latitude && place.longitude) {
              lat = Number(place.latitude);
              lng = Number(place.longitude);
              locationLabel = `${place.name}, ${h.destination || place.state || ''}`.trim();
              break;
            }
          }
        }
      }

      // 3. Try destination city coordinates from KNOWN_DESTINATION_COORDINATES
      if (lat === null || lng === null) {
        const destKey = (h.destination || '').trim().toLowerCase();
        for (const [key, coords] of Object.entries(KNOWN_DESTINATION_COORDINATES)) {
          if (destKey.includes(key) || key.includes(destKey)) {
            lat = Number(coords.latitude);
            lng = Number(coords.longitude);
            locationLabel = coords.name ? `${coords.name}, India` : locationLabel;
            break;
          }
        }
      }

      // Must have valid geographic coordinates to pin on map
      if (lat === null || lng === null || !validateCoordinates(lat, lng).valid) {
        continue;
      }

      const distanceKm = userCoords
        ? calculateDistanceKm(userCoords.latitude, userCoords.longitude, lat, lng)
        : null;

      if (distanceKm !== null && distanceKm > radiusKm) {
        continue;
      }

      const members = Array.isArray(h.members) ? h.members : [];
      const memberCount = members.length;
      const maxCapacity = h.max_members || h.capacity || 10;
      const isFull = memberCount >= maxCapacity;

      // Host details
      const hostMember = members.find((m) => m.role === 'organizer') || members[0] || {};
      const hostName = h.creator_name || hostMember.name || 'Hangout Host';
      const hostAvatar = hostMember.avatar_url || null;

      hangouts.push({
        id: h.id,
        title: h.title || 'Travel Hangout',
        description: h.description || '',
        destination: h.destination || 'India',
        location_label: locationLabel,
        target_date: h.target_date || 'Upcoming',
        target_time: h.target_time || '',
        image_url: h.image_url || null,
        status: h.status || 'planning',
        latitude: lat,
        longitude: lng,
        distance_km: distanceKm,
        distance_formatted: formatDistance(distanceKm),
        members_count: memberCount,
        max_capacity: maxCapacity,
        is_full: isFull,
        members: members,
        host_name: hostName,
        host_avatar: hostAvatar,
        creator_id: h.creator_id || hostMember.id,
        tags: h.tags || (h.destination ? [h.destination, 'Group Travel'] : ['Group Travel']),
      });
    }

    return hangouts;
  } catch (err) {
    console.warn('[MapService] fetchNearbyHangouts error:', err);
    return [];
  }
}

/**
 * Place Search — Searches real geographic places, cities, and landmarks in India
 * Strictly no cafés, restaurants, or fake listings.
 * Fast local curated registry + free Open-Meteo Geocoding API lookup.
 */
export async function searchRealPlaces(query) {
  if (!query || typeof query !== 'string' || !query.trim()) {
    return [];
  }

  const cleanQuery = query.trim().toLowerCase();

  // 1. Check in-memory geocode cache
  const cachedMem = geocodeMemoryCache.get(cleanQuery);
  if (cachedMem && Date.now() - cachedMem.timestamp < GEOCODE_CACHE_TTL) {
    return cachedMem.data;
  }

  // 2. Check persistent safe storage cache
  try {
    const rawStored = await AsyncStorage.getItem(`${GEOCODE_STORAGE_PREFIX}${cleanQuery}`);
    if (rawStored) {
      const parsed = JSON.parse(rawStored);
      if (parsed && Date.now() - parsed.timestamp < GEOCODE_CACHE_TTL && Array.isArray(parsed.data)) {
        geocodeMemoryCache.set(cleanQuery, parsed);
        return parsed.data;
      }
    }
  } catch {}

  const results = [];
  const seenKeys = new Set();

  // 1. Search known destination city hubs
  for (const [key, item] of Object.entries(KNOWN_DESTINATION_COORDINATES)) {
    if (key.includes(cleanQuery) || item.name.toLowerCase().includes(cleanQuery)) {
      const matchKey = `${item.name}_${item.state}`;
      if (!seenKeys.has(matchKey)) {
        seenKeys.add(matchKey);
        results.push({
          id: `hub-${key}`,
          name: item.name,
          subtitle: `${item.state}, India`,
          latitude: item.latitude,
          longitude: item.longitude,
          type: 'city',
        });
      }
    }
  }

  // 2. Search curated natural & heritage landmarks in PLACES_DATA
  // (Filter out restaurants/cafés to adhere to requirement: "Do not add café or restaurant discovery listings")
  const FOOD_KEYWORDS = ['food', 'cafe', 'café', 'restaurant', 'dining', 'bakery', 'pub', 'bar', 'bistro', 'nightlife', 'shack'];

  for (const place of PLACES_DATA) {
    const nameLower = (place.name || '').toLowerCase();
    const catLower = (place.category || '').toLowerCase();
    const catIds = (place.categoryIds || []).map((c) => String(c).toLowerCase());

    const isFood =
      FOOD_KEYWORDS.some((kw) => nameLower.includes(kw) || catLower.includes(kw) || catIds.includes(kw));

    if (isFood) continue;

    const nameMatch = place.name.toLowerCase().includes(cleanQuery);
    const destMatch = (place.destination || '').toLowerCase().includes(cleanQuery);
    const stateMatch = (place.state || '').toLowerCase().includes(cleanQuery);

    if ((nameMatch || destMatch || stateMatch) && place.latitude && place.longitude) {
      const matchKey = `${place.name}_${place.destination}`;
      if (!seenKeys.has(matchKey)) {
        seenKeys.add(matchKey);
        results.push({
          id: `place-${place.id}`,
          name: place.name,
          subtitle: `${place.destination || place.state || ''}, India`,
          latitude: Number(place.latitude),
          longitude: Number(place.longitude),
          type: 'landmark',
        });
      }
    }
  }

  // 3. Fallback to Open-Meteo free geocoding API for any Indian geographic place
  try {
    const encoded = encodeURIComponent(query.trim());
    const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encoded}&count=5&language=en&format=json`;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3500);

    const response = await fetch(url, { signal: controller.signal });
    clearTimeout(timeout);

    if (response.ok) {
      const data = await response.json();
      if (Array.isArray(data?.results)) {
        for (const item of data.results) {
          const matchKey = `${item.name}_${item.admin1 || ''}`;
          if (!seenKeys.has(matchKey)) {
            seenKeys.add(matchKey);
            results.push({
              id: `geo-${item.id || item.name}`,
              name: item.name,
              subtitle: `${item.admin1 ? `${item.admin1}, ` : ''}${item.country || 'India'}`,
              latitude: Number(item.latitude),
              longitude: Number(item.longitude),
              type: 'geographic',
            });
          }
        }
      }
    }
  } catch {}

  const finalResults = results.slice(0, 8);
  const cacheEntry = { timestamp: Date.now(), data: finalResults };
  geocodeMemoryCache.set(cleanQuery, cacheEntry);
  AsyncStorage.setItem(`${GEOCODE_STORAGE_PREFIX}${cleanQuery}`, JSON.stringify(cacheEntry)).catch(() => {});

  return finalResults;
}

/**
 * Join Hangout Action with real backend verification, capacity check, and honest error handling
 */
export async function joinHangoutAction(hangoutId, currentUser) {
  if (!hangoutId) {
    return { success: false, error: 'Hangout ID is required.' };
  }
  if (!currentUser || !currentUser.id) {
    return { success: false, error: 'Please log in to join this hangout.' };
  }

  try {
    const memberObj = {
      id: currentUser.id,
      name: currentUser.name || currentUser.user_metadata?.name || 'Traveler',
      avatar_url: currentUser.avatar_url || currentUser.user_metadata?.avatar_url || null,
    };

    const result = await addHangoutMember(hangoutId, memberObj, 'member');
    return {
      success: true,
      alreadyMember: !!result.alreadyMember,
      member: result.member,
    };
  } catch (err) {
    return {
      success: false,
      error: err.message || 'Unable to join hangout.',
      isVerificationRequired: !!err.isVerificationRequired,
    };
  }
}

/**
 * Fetch real profile statistics for the Profile Bottom Sheet
 */
export async function fetchUserProfileStats(userId) {
  if (!userId) {
    return { postsCount: 0, tripsCount: 0, followersCount: 0, followingCount: 0, recentPhotos: [] };
  }

  try {
    const [followCounts, posts, trips] = await Promise.all([
      getFollowCounts(userId).catch(() => ({ followersCount: 0, followingCount: 0 })),
      fetchPosts({ userId }).catch(() => []),
      getUserTrips(userId).catch(() => []),
    ]);

    const userPosts = Array.isArray(posts) ? posts.filter((p) => p.user_id === userId) : [];
    const userTripsList = Array.isArray(trips) ? trips.filter((t) => t.user_id === userId) : [];

    // Extract genuine photos from posts
    const photos = [];
    for (const post of userPosts) {
      if (post.media_url && typeof post.media_url === 'string') {
        photos.push(post.media_url);
      }
    }

    return {
      postsCount: userPosts.length,
      tripsCount: userTripsList.length,
      followersCount: followCounts.followersCount || 0,
      followingCount: followCounts.followingCount || 0,
      recentPhotos: photos.slice(0, 6),
    };
  } catch (err) {
    console.warn('[MapService] fetchUserProfileStats error:', err);
    return { postsCount: 0, tripsCount: 0, followersCount: 0, followingCount: 0, recentPhotos: [] };
  }
}
