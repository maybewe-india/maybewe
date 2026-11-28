import AsyncStorage from './safeStorage.js';
import { supabase, isSupabaseConfigured, isValidUUID } from './supabaseClient.js';
import { getAllPlaces, getPlaceById, filterPlaces } from './places.js';
import { addActivityToTrip } from './tripPlanner.js';
import { logNotificationEvent } from './notifications.js';
import { getOrCreateHangoutChat, sendHangoutSystemEvent } from './groupChat.js';
import { calculateDistanceKm } from './locationPickerService.js';

const HANGOUTS_STORAGE_KEY = '@maybewe_hangout_groups_v1';
const HANGOUT_PRIVATE_ADDRESS_KEY = '@maybewe_hangout_private_addr_v1';
const HANGOUT_VOTES_KEY = '@maybewe_hangout_votes_v1';
const HANGOUT_SCHEDULES_KEY = '@maybewe_hangout_schedules_v1';

export const ADDRESS_TYPES = ['Home', 'Work', 'Other'];

/**
 * Validate Indian or international PIN / Postal code
 */
export function validatePinCode(pinCode, country = 'IN') {
  const clean = String(pinCode || '').trim();
  if (!clean) {
    return { valid: false, error: 'PIN Code is required.' };
  }
  if (country === 'IN') {
    if (!/^[1-9][0-9]{5}$/.test(clean)) {
      return { valid: false, error: 'Enter a valid 6-digit Indian PIN code (e.g. 560038).' };
    }
    return { valid: true, pin_code: clean };
  }
  if (!/^[A-Za-z0-9\s-]{3,10}$/.test(clean)) {
    return { valid: false, error: 'Enter a valid postal / ZIP code.' };
  }
  return { valid: true, pin_code: clean };
}

/**
 * Validate structured meeting address fields
 */
export function validateStructuredAddress(addr = {}, country = 'IN') {
  const errors = {};
  const building = String(addr.building_details || '').trim();
  const street = String(addr.street_area || '').trim();
  const city = String(addr.city || '').trim();
  const state = String(addr.state || '').trim();
  const pinRes = validatePinCode(addr.pin_code, country);

  if (!building) {
    errors.building_details = 'Flat / House No. / Building Name is required.';
  }
  if (!street) {
    errors.street_area = 'Street / Road / Area is required.';
  }
  if (!city) {
    errors.city = 'City is required.';
  }
  if (!state) {
    errors.state = 'State is required.';
  }
  if (!pinRes.valid) {
    errors.pin_code = pinRes.error;
  }

  const keys = Object.keys(errors);
  return {
    valid: keys.length === 0,
    errors,
    firstError: keys.length > 0 ? errors[keys[0]] : null,
  };
}

/**
 * Build a non-sensitive public general area label (e.g. "Indiranagar, Bengaluru")
 * Never includes flat/house number, PIN code, or meeting instructions.
 */
export function buildGeneralArea(addr = {}) {
  const city = String(addr.city || '').trim();
  const state = String(addr.state || '').trim();
  const streetRaw = String(addr.street_area || '').trim();

  // Extract a broad locality from street_area (last comma-separated segment if multiple)
  let locality = '';
  if (streetRaw) {
    const parts = streetRaw.split(',').map((s) => s.trim()).filter(Boolean);
    locality = parts.length > 1 ? parts[parts.length - 1] : parts[0];
    // Avoid exposing leading house/plot numbers if user put them in street_area
    locality = locality.replace(/^[0-9#/\-]+\s+/, '').trim();
  }

  if (locality && city && locality.toLowerCase() !== city.toLowerCase()) {
    return `${locality}, ${city}`;
  }
  if (city && state) {
    return `${city}, ${state}`;
  }
  return city || state || 'Location TBA';
}

/**
 * Format full structured address for host summary & approved participants
 */
export function formatFullMeetingAddress(addr = {}) {
  if (!addr || typeof addr !== 'object') return '';
  const line1 = [addr.building_details, addr.street_area].filter(Boolean).join(', ');
  const line2 = addr.landmark ? `Near ${addr.landmark}` : '';
  const line3 = [addr.city, addr.state].filter(Boolean).join(', ');
  const pin = addr.pin_code ? `- ${addr.pin_code}` : '';
  return [line1, line2, `${line3} ${pin}`.trim()].filter(Boolean).join(', ');
}

// Seed demo hangouts for offline / demo mode
export const DEMO_HANGOUTS = [
  {
    id: 'hangout-goa-sunset',
    creator_id: 'user-demo-priya',
    creator_name: 'Priya Sharma',
    title: 'Anjuna Golden Hour & Seafood',
    description: 'Looking to catch sunset together at Thalassa, then walk down to the beach shacks for fresh grilled fish and music.',
    destination: 'Goa',
    target_date: '2026-10-18',
    target_time: '17:30',
    status: 'planning', // planning | scheduled | completed
    created_at: new Date(Date.now() - 86400000 * 2).toISOString(),
    members: [
      { id: 'user-demo-priya', name: 'Priya Sharma', role: 'organizer', status: 'joined', avatar_url: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=500&auto=format&fit=crop&q=80' },
      { id: 'user-demo-arjun', name: 'Arjun Mehta', role: 'member', status: 'joined', avatar_url: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=500&auto=format&fit=crop&q=80' },
      { id: 'user-demo-rohan', name: 'Rohan Verma', role: 'member', status: 'joined', avatar_url: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=500&auto=format&fit=crop&q=80' },
    ],
    suggestions: [
      {
        id: 'sugg-thalassa',
        place_id: 'goa-thalassa',
        suggested_by: 'user-demo-priya',
        suggested_by_name: 'Priya',
        notes: 'Best sunset cliff view in North Goa. Need to book a cliffside table.',
        upvotes: 3,
        downvotes: 0,
      },
      {
        id: 'sugg-art-resort',
        place_id: 'goa-art-resort',
        suggested_by: 'user-demo-arjun',
        notes: 'Quiet beachfront cafe if we want live jazz instead.',
        upvotes: 1,
        downvotes: 0,
      },
    ],
    finalized_plan: null,
  },
  {
    id: 'hangout-jaipur-heritage',
    creator_id: 'user-demo-priya',
    creator_name: 'Priya Sharma',
    title: 'Old City Architecture Walk & Chai',
    description: 'Early morning photography exploration around Hawa Mahal and Johari Bazaar before the afternoon heat.',
    destination: 'Jaipur',
    target_date: '2026-11-05',
    target_time: '07:00',
    status: 'scheduled',
    created_at: new Date(Date.now() - 86400000 * 5).toISOString(),
    members: [
      { id: 'user-demo-priya', name: 'Priya Sharma', role: 'organizer', status: 'joined', avatar_url: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=500&auto=format&fit=crop&q=80' },
      { id: 'user-demo-arjun', name: 'Arjun Mehta', role: 'member', status: 'joined', avatar_url: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=500&auto=format&fit=crop&q=80' },
    ],
    suggestions: [
      {
        id: 'sugg-hawa-mahal',
        place_id: 'jaipur-hawa-mahal',
        suggested_by: 'user-demo-priya',
        suggested_by_name: 'Priya',
        notes: 'Meet right across at Tattoo Cafe for golden hour roof shots.',
        upvotes: 2,
        downvotes: 0,
      },
    ],
    finalized_plan: {
      place_id: 'jaipur-hawa-mahal',
      place_name: 'Hawa Mahal & Old City',
      activity_name: 'Sunrise Heritage Walk & Rooftop Chai',
      date: '2026-11-05',
      time: '07:00',
      meeting_point: 'Wind View Cafe Rooftop entrance',
      budget_tier: '₹350 per person',
      notes: 'Wear comfortable walking shoes. Camera batteries fully charged!',
    },
  },
  {
    id: 'hangout-blr-sunrise-trek',
    creator_id: 'user-demo-priya',
    creator_name: 'Priya Sharma',
    title: 'Sunrise Trek – Nandi Hills',
    description: 'Early morning drive and trek up Nandi Hills to witness the sea of clouds and sunrise, followed by warm filter coffee at the base.',
    destination: 'Bengaluru',
    target_date: 'Tomorrow',
    target_time: '05:00',
    max_members: 10,
    status: 'scheduled',
    created_at: new Date(Date.now() - 86400000).toISOString(),
    image_url: 'https://images.unsplash.com/photo-1506744038136-46273834b3fb?w=800&auto=format&fit=crop&q=80',
    members: [
      { id: 'user-demo-priya', name: 'Priya Sharma', role: 'organizer', status: 'joined', avatar_url: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=500&auto=format&fit=crop&q=80' },
      { id: 'user-demo-arjun', name: 'Arjun Mehta', role: 'member', status: 'joined', avatar_url: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=500&auto=format&fit=crop&q=80' },
      { id: 'user-demo-rohan', name: 'Rohan Verma', role: 'member', status: 'joined', avatar_url: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=500&auto=format&fit=crop&q=80' },
      { id: 'user-demo-meera', name: 'Meera Patel', role: 'member', status: 'joined', avatar_url: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=500&auto=format&fit=crop&q=80' },
      { id: 'user-demo-ananya', name: 'Ananya Roy', role: 'member', status: 'joined', avatar_url: 'https://images.unsplash.com/photo-1517841905240-472988babdf9?w=500&auto=format&fit=crop&q=80' },
      { id: 'user-demo-kabir', name: 'Kabir Das', role: 'member', status: 'joined', avatar_url: 'https://images.unsplash.com/photo-1539571696357-5a69c17a67c6?w=500&auto=format&fit=crop&q=80' },
      { id: 'user-demo-sanya', name: 'Sanya Malhotra', role: 'member', status: 'joined', avatar_url: 'https://images.unsplash.com/photo-1524504388940-b1c1722653e1?w=500&auto=format&fit=crop&q=80' },
    ],
    suggestions: [
      {
        id: 'sugg-nandi-viewpoint',
        place_id: 'place-blr-004',
        suggested_by: 'user-demo-priya',
        suggested_by_name: 'Priya',
        notes: 'Meet at the hilltop entrance gate at 5:00 AM sharp for the cloud bed views.',
        upvotes: 6,
        downvotes: 0,
      },
    ],
    finalized_plan: {
      place_id: 'place-blr-004',
      place_name: 'Nandi Hills Sunrise Viewpoint',
      activity_name: 'Sunrise Hilltop Trek & Cloud Observation',
      date: 'Tomorrow',
      time: '05:00 AM',
      meeting_point: 'Hilltop Entrance Arch Parking',
      budget_tier: '₹150 per person',
      notes: 'Carry warm layer and headlamp. We start walking up promptly at 5:15 AM.',
    },
  },
];

export function getDemoHangouts() {
  return [...DEMO_HANGOUTS];
}

/**
 * Fetch all hangouts for a user (either as creator or member)
 */
export async function fetchUserHangouts(userId) {
  try {
    if (isSupabaseConfigured && userId) {
      const { data, error } = await supabase
        .from('hangout_groups')
        .select(`
          id,
          creator_id,
          title,
          description,
          destination,
          status,
          target_date,
          target_time,
          created_at,
          members:hangout_group_members(id, user_id, role, status),
          suggestions:hangout_place_suggestions(id, place_id, custom_place_name, notes, suggested_by)
        `)
        .order('created_at', { ascending: false });

      if (!error && Array.isArray(data)) {
        return data;
      }
    }
  } catch (err) {
    console.warn('Supabase fetchUserHangouts failed, using local cache:', err);
  }

  // Fallback to local storage (honest data, zero fake demo listings)
  try {
    const cached = await AsyncStorage.getItem(HANGOUTS_STORAGE_KEY);
    if (cached) {
      const parsed = JSON.parse(cached);
      if (Array.isArray(parsed)) {
        return parsed;
      }
    }
    return [];
  } catch {
    return [];
  }
}

/**
 * Fetch all discoverable hangouts from Supabase with local fallback
 * Enrich with real host profiles, participant count, capacity, distance, and coordinates.
 * ZERO fake demo users. Honest data only.
 */
export async function fetchDiscoverHangouts(options = {}) {
  const {
    userCoords = null,
    search = '',
    destination = '',
    currentUserId = null,
    status = 'all', // 'all' | 'nearby' | 'upcoming' | 'planning' | 'scheduled' | 'mine'
  } = options;

  let rawHangouts = [];

  // 1. Fetch from Supabase if configured
  if (isSupabaseConfigured) {
    try {
      let query = supabase
        .from('hangout_groups')
        .select(`
          id,
          creator_id,
          title,
          description,
          destination,
          general_area,
          city,
          state,
          max_travelers,
          join_policy,
          latitude,
          longitude,
          status,
          target_date,
          target_time,
          created_at,
          members:hangout_group_members(id, user_id, role, status),
          suggestions:hangout_place_suggestions(id, place_id, custom_place_name, notes, suggested_by)
        `)
        .order('created_at', { ascending: false });

      if (status && !['all', 'mine', 'nearby', 'upcoming'].includes(status)) {
        query = query.eq('status', status);
      }

      let { data, error } = await query;

      // Backward compatibility if Migration 33 columns aren't applied on remote yet
      if (error && (error.code === '42703' || error.message?.includes('column'))) {
        let fallbackQuery = supabase
          .from('hangout_groups')
          .select(`
            id,
            creator_id,
            title,
            description,
            destination,
            status,
            target_date,
            target_time,
            created_at,
            members:hangout_group_members(id, user_id, role, status),
            suggestions:hangout_place_suggestions(id, place_id, custom_place_name, notes, suggested_by)
          `)
          .order('created_at', { ascending: false });
        const fbRes = await fallbackQuery;
        data = fbRes.data;
        error = fbRes.error;
      }

      if (!error && Array.isArray(data)) {
        rawHangouts = data;
      }
    } catch (err) {
      console.warn('fetchDiscoverHangouts Supabase query error:', err);
    }
  }

  // 2. Supplement or fallback with local cache (strictly non-sensitive public fields)
  try {
    const cached = await AsyncStorage.getItem(HANGOUTS_STORAGE_KEY);
    if (cached) {
      const localList = JSON.parse(cached);
      if (Array.isArray(localList) && localList.length > 0) {
        const seenIds = new Set(rawHangouts.map((h) => h.id));
        for (const loc of localList) {
          if (!seenIds.has(loc.id)) {
            rawHangouts.push(loc);
            seenIds.add(loc.id);
          }
        }
      }
    }
  } catch {}

  // 2b. Fetch private addresses ONLY for hangouts where currentUserId is organizer or joined
  const authorizedIds = [];
  if (currentUserId) {
    for (const h of rawHangouts) {
      const allMembers = Array.isArray(h.members) ? h.members : [];
      const isOrg = h.creator_id === currentUserId ||
        allMembers.some((m) => (m.user_id === currentUserId || m.id === currentUserId) && m.role === 'organizer');
      const isJoinedMember = allMembers.some(
        (m) => (m.user_id === currentUserId || m.id === currentUserId) && (m.status === 'joined' || !m.status)
      );
      if (isOrg || isJoinedMember) {
        authorizedIds.push(h.id);
      }
    }
  }

  const privateAddressMap = {};
  if (authorizedIds.length > 0) {
    if (isSupabaseConfigured) {
      try {
        const uuidIds = authorizedIds.filter((id) => isValidUUID(id));
        if (uuidIds.length > 0) {
          const { data: privRows, error: privErr } = await supabase
            .from('hangout_private_addresses')
            .select('*')
            .in('hangout_id', uuidIds);
          if (!privErr && Array.isArray(privRows)) {
            privRows.forEach((row) => {
              privateAddressMap[row.hangout_id] = row;
            });
          }
        }
      } catch {}
    }
    // Check user-scoped private address cache for offline / local mode
    try {
      const privRaw = await AsyncStorage.getItem(`${HANGOUT_PRIVATE_ADDRESS_KEY}_${currentUserId}`);
      if (privRaw) {
        const privCache = JSON.parse(privRaw);
        if (privCache && typeof privCache === 'object') {
          authorizedIds.forEach((id) => {
            if (!privateAddressMap[id] && privCache[id]) {
              privateAddressMap[id] = privCache[id];
            }
          });
        }
      }
    } catch {}
  }

  // 3. Normalization and enrichment (strictly enforcing address privacy)
  const enriched = rawHangouts
    .map((h) => {
      const allMembers = Array.isArray(h.members) ? h.members : [];
      const joinedMembers = allMembers.filter((m) => m.status === 'joined' || !m.status);
      const pendingMembers = allMembers.filter((m) => m.status === 'pending');

      const isJoined = currentUserId
        ? joinedMembers.some((m) => m.user_id === currentUserId || m.id === currentUserId)
        : false;
      const isPending = currentUserId && !isJoined
        ? pendingMembers.some((m) => m.user_id === currentUserId || m.id === currentUserId)
        : false;
      const isOrganizer = currentUserId
        ? (h.creator_id === currentUserId ||
           allMembers.some((m) => (m.user_id === currentUserId || m.id === currentUserId) && m.role === 'organizer'))
        : false;

      const canViewExactAddress = Boolean(isOrganizer || isJoined);

      // Extract legacy place suggestion & coordinates for backward compatibility
      const firstSugg = Array.isArray(h.suggestions) && h.suggestions.length > 0 ? h.suggestions[0] : null;
      let placeId = h.place_id || firstSugg?.place_id || null;
      let placeName = h.location_name || h.place_name || firstSugg?.custom_place_name || null;
      let legacyAddress = h.place_address || h.address || null;
      let lat = h.latitude != null ? parseFloat(h.latitude) : null;
      let lng = h.longitude != null ? parseFloat(h.longitude) : null;
      let maxTravelers = h.max_travelers || 6;
      let joinPolicy = h.join_policy || 'open';

      if (firstSugg?.notes) {
        try {
          if (firstSugg.notes.trim().startsWith('{')) {
            const meta = JSON.parse(firstSugg.notes);
            if (meta.latitude != null && lat == null) lat = parseFloat(meta.latitude);
            if (meta.longitude != null && lng == null) lng = parseFloat(meta.longitude);
            if (meta.address && !legacyAddress) legacyAddress = meta.address;
            if (meta.max_travelers) maxTravelers = meta.max_travelers;
            if (meta.join_policy) joinPolicy = meta.join_policy;
          } else if (firstSugg.notes.startsWith('Address: ') && !legacyAddress) {
            legacyAddress = firstSugg.notes.replace('Address: ', '');
          }
        } catch {}
      }

      if (placeId && (lat == null || lng == null || !placeName)) {
        const place = getPlaceById(placeId);
        if (place) {
          if (!placeName) placeName = place.name;
          if (!legacyAddress) legacyAddress = place.address;
          if (lat == null) lat = place.latitude;
          if (lng == null) lng = place.longitude;
        }
      }

      // General area for public discovery cards
      const generalArea = h.general_area || (h.city && h.state ? `${h.city}, ${h.state}` : null) || h.destination || 'Location TBA';

      // Exact private address ONLY if authorized (host or approved/joined participant)
      const privAddr = canViewExactAddress ? (privateAddressMap[h.id] || h.private_address || null) : null;

      // Compute distance if coordinates available (for Nearby discovery)
      let distanceKm = null;
      if (userCoords?.latitude != null && userCoords?.longitude != null && lat != null && lng != null) {
        distanceKm = calculateDistanceKm(userCoords.latitude, userCoords.longitude, lat, lng);
      }

      // Sanitize public object: NEVER expose exact address fields to unauthorized users
      const sanitized = {
        id: h.id,
        creator_id: h.creator_id,
        organizer_id: h.creator_id || h.organizer_id,
        creator_name: h.creator_name || 'Traveler',
        title: h.title || 'Community Meetup',
        description: h.description || '',
        destination: h.destination || h.city || 'India',
        general_area: generalArea,
        city: h.city || h.destination || '',
        state: h.state || '',
        status: h.status || 'planning',
        target_date: h.target_date || 'Upcoming',
        target_time: h.target_time || 'Flexible',
        created_at: h.created_at,
        // Public cards show general area only; approved members can access full private_address
        location_name: generalArea,
        place_address: canViewExactAddress
          ? (privAddr ? formatFullMeetingAddress(privAddr) : (legacyAddress || generalArea))
          : generalArea,
        private_address: privAddr,
        can_view_exact_address: canViewExactAddress,
        latitude: lat,
        longitude: lng,
        max_travelers: maxTravelers,
        join_policy: joinPolicy,
        members: joinedMembers,
        pending_members: isOrganizer ? pendingMembers : [],
        member_count: joinedMembers.length,
        is_joined: isJoined,
        is_pending: isPending,
        is_organizer: isOrganizer,
        distance_km: distanceKm,
      };

      return sanitized;
    })
    .filter((h) => {
      if (h.status === 'cancelled') {
        if (status !== 'cancelled' && status !== 'mine') return false;
      }

      if (status === 'mine') {
        if (!h.is_organizer && !h.is_joined && !h.is_pending) return false;
      } else if (status === 'planning') {
        if (h.status !== 'planning') return false;
      } else if (status === 'scheduled' || status === 'upcoming') {
        if (h.status === 'cancelled' || h.status === 'completed') return false;
      }

      if (destination && destination.trim()) {
        const dNorm = destination.trim().toLowerCase();
        const destMatch = (h.destination || '').toLowerCase().includes(dNorm);
        const areaMatch = (h.general_area || '').toLowerCase().includes(dNorm);
        if (!destMatch && !areaMatch) return false;
      }

      if (search && search.trim()) {
        const q = search.trim().toLowerCase();
        const tMatch = (h.title || '').toLowerCase().includes(q);
        const dMatch = (h.description || '').toLowerCase().includes(q);
        const destMatch = (h.destination || '').toLowerCase().includes(q);
        const areaMatch = (h.general_area || '').toLowerCase().includes(q);
        if (!tMatch && !dMatch && !destMatch && !areaMatch) return false;
      }

      return true;
    });

  return enriched;
}

/**
 * Join a Hangout (enforces capacity, duplicate joins, approval policy, and checks status)
 */
export async function joinHangout(hangoutId, user) {
  const userId = typeof user === 'object' ? (user.id || user.user_id) : user;
  const userName = typeof user === 'object' ? (user.name || user.full_name || 'Traveler') : 'Traveler';
  const userAvatar = typeof user === 'object' ? (user.avatar_url || user.avatar) : null;

  if (!userId) {
    throw new Error('You must be logged in to join a hangout.');
  }

  const hangouts = await fetchDiscoverHangouts({ currentUserId: userId });
  const hangout = hangouts.find((h) => h.id === hangoutId);

  if (!hangout) {
    throw new Error('Hangout not found.');
  }

  if (hangout.status === 'cancelled') {
    throw new Error('This hangout has been cancelled by the host.');
  }

  if (hangout.is_joined) {
    return { success: true, alreadyMember: true, message: 'You have already joined this hangout.' };
  }

  if (hangout.is_pending) {
    return { success: true, pending: true, message: 'Your join request is awaiting host approval.' };
  }

  const maxCap = hangout.max_travelers || 6;
  const currentCount = hangout.member_count || (hangout.members?.length || 0);
  if (currentCount >= maxCap) {
    throw new Error(`This hangout has reached its capacity of ${maxCap} travelers (${currentCount}/${maxCap} spots filled).`);
  }

  const targetStatus = hangout.join_policy === 'approval_required' ? 'pending' : 'joined';

  const result = await addHangoutMember(
    hangoutId,
    { id: userId, name: userName, avatar_url: userAvatar },
    'member',
    targetStatus
  );

  return {
    ...result,
    pending: targetStatus === 'pending',
    message: targetStatus === 'pending'
      ? 'Join request sent! Exact meeting address will unlock once the host approves.'
      : 'You have joined this hangout!',
  };
}

/**
 * Host approves or declines a pending join request
 */
export async function respondToHangoutJoinRequest(hangoutId, targetUserId, decision, hostUserId) {
  if (!hangoutId || !targetUserId || !hostUserId) {
    throw new Error('Missing required parameters for join request response.');
  }
  const newStatus = decision === 'approve' || decision === 'accepted' ? 'joined' : 'declined';

  if (isSupabaseConfigured && isValidUUID(hangoutId)) {
    const { error } = await supabase
      .from('hangout_group_members')
      .update({ status: newStatus })
      .eq('hangout_id', hangoutId)
      .eq('user_id', targetUserId);
    if (error) {
      throw new Error(error.message || 'Could not update join request.');
    }
  }

  // Update local cache
  try {
    const cached = await AsyncStorage.getItem(HANGOUTS_STORAGE_KEY);
    if (cached) {
      const list = JSON.parse(cached);
      const updated = list.map((h) => {
        if (h.id !== hangoutId) return h;
        return {
          ...h,
          members: (h.members || []).map((m) =>
            (m.user_id === targetUserId || m.id === targetUserId)
              ? { ...m, status: newStatus }
              : m
          ),
        };
      });
      await AsyncStorage.setItem(HANGOUTS_STORAGE_KEY, JSON.stringify(updated));
    }
  } catch {}

  return { success: true, status: newStatus };
}

/**
 * Cancel a Hangout (Host / Organizer only)
 */
export async function cancelHangout(hangoutId, userId) {
  if (!hangoutId || !userId) {
    throw new Error('Hangout ID and Host ID are required.');
  }

  // Verify authorization
  const hangouts = await fetchDiscoverHangouts({ currentUserId: userId });
  const hangout = hangouts.find((h) => h.id === hangoutId);

  if (hangout && !hangout.is_organizer && hangout.creator_id !== userId) {
    throw new Error('Only the organizer/host can cancel this hangout.');
  }

  if (isSupabaseConfigured) {
    try {
      await supabase
        .from('hangout_groups')
        .update({ status: 'cancelled' })
        .eq('id', hangoutId);
    } catch (err) {
      console.warn('cancelHangout Supabase error:', err);
    }
  }

  // Update local cache
  try {
    const cached = await AsyncStorage.getItem(HANGOUTS_STORAGE_KEY);
    if (cached) {
      const list = JSON.parse(cached);
      const updated = list.map((h) => (h.id === hangoutId ? { ...h, status: 'cancelled' } : h));
      await AsyncStorage.setItem(HANGOUTS_STORAGE_KEY, JSON.stringify(updated));
    }
  } catch {}

  try {
    await sendHangoutSystemEvent(hangoutId, 'hangout_cancelled', {
      message: 'This hangout was cancelled by the host.',
    });
  } catch {}

  return { success: true, status: 'cancelled' };
}

/**
 * Leave a Hangout
 */
export async function leaveHangout(hangoutId, userId) {
  return await removeHangoutMember(hangoutId, userId);
}

/**
 * Create a new Hangout
 */
export async function createHangout(hangoutData, userId = null) {
  const {
    creatorId,
    creatorName = 'Traveler',
    title,
    destination,
    locationName = null,
    address = null,
    structuredAddress = null,
    latitude = null,
    longitude = null,
    description = '',
    notes = '',
    targetDate = null,
    targetTime = null,
    initialPlaceId = null,
    invitedMembers = [],
    maxTravelers = 6,
    joinPolicy = 'open',
    isSpontaneous = false,
  } = (hangoutData || {});

  const finalTitle = title || hangoutData?.title;
  if (!finalTitle || !finalTitle.trim()) {
    throw new Error('Please enter a hangout title.');
  }

  // Validate structured address if provided
  let cleanPrivateAddr = null;
  let computedGeneralArea = null;
  let computedCity = null;
  let computedState = null;

  if (structuredAddress && typeof structuredAddress === 'object') {
    const addrValidation = validateStructuredAddress(structuredAddress);
    if (!addrValidation.valid) {
      throw new Error(addrValidation.firstError || 'Please complete all required address fields.');
    }
    cleanPrivateAddr = {
      address_type: ADDRESS_TYPES.includes(structuredAddress.address_type) ? structuredAddress.address_type : null,
      building_details: String(structuredAddress.building_details || '').trim(),
      street_area: String(structuredAddress.street_area || '').trim(),
      landmark: String(structuredAddress.landmark || '').trim() || null,
      city: String(structuredAddress.city || '').trim(),
      state: String(structuredAddress.state || '').trim(),
      pin_code: String(structuredAddress.pin_code || '').trim(),
      meeting_instructions: String(structuredAddress.meeting_instructions || '').trim() || null,
      exact_latitude: latitude != null ? parseFloat(latitude) : null,
      exact_longitude: longitude != null ? parseFloat(longitude) : null,
    };
    computedGeneralArea = buildGeneralArea(cleanPrivateAddr);
    computedCity = cleanPrivateAddr.city;
    computedState = cleanPrivateAddr.state;
  }

  const finalDest = destination || hangoutData?.destination || computedCity;
  if (!finalDest || !finalDest.trim()) {
    throw new Error('Please select a city or destination.');
  }

  const hangoutId = `hangout-${Date.now()}`;
  const now = new Date().toISOString();
  const finalCreatorId = creatorId || hangoutData?.creator_id || userId;
  if (!finalCreatorId || (isSupabaseConfigured && !isValidUUID(finalCreatorId))) {
    throw new Error('Authentication required: a valid traveler ID is required to organize a hangout.');
  }
  const finalCreatorName = creatorName || hangoutData?.creator_name || 'Traveler';

  // Never fabricate coordinates: keep null unless confirmed via geocoding/pin
  const finalLat = latitude != null && !isNaN(parseFloat(latitude)) ? parseFloat(latitude) : null;
  const finalLng = longitude != null && !isNaN(parseFloat(longitude)) ? parseFloat(longitude) : null;
  const publicArea = computedGeneralArea || locationName || finalDest.trim();

  // Public hangout object (safe for discovery & caching; no exact private address leaked)
  const newHangoutPublic = {
    id: hangoutId,
    creator_id: finalCreatorId,
    organizer_id: finalCreatorId,
    creator_name: finalCreatorName,
    title: finalTitle.trim(),
    description: (description || notes || '').trim(),
    destination: finalDest.trim(),
    general_area: publicArea,
    city: computedCity || finalDest.trim(),
    state: computedState || '',
    location_name: publicArea,
    place_address: cleanPrivateAddr ? publicArea : (address || hangoutData?.place_address || publicArea),
    latitude: finalLat,
    longitude: finalLng,
    max_travelers: maxTravelers,
    join_policy: joinPolicy,
    is_spontaneous: Boolean(isSpontaneous),
    target_date: targetDate || hangoutData?.target_date,
    target_time: targetTime || hangoutData?.target_time,
    status: 'planning',
    created_at: now,
    members: [
      {
        id: finalCreatorId,
        user_id: finalCreatorId,
        name: finalCreatorName,
        role: 'organizer',
        status: 'joined',
      },
      ...(invitedMembers || []).map((m) => ({
        id: m.id || m.user_id,
        user_id: m.id || m.user_id,
        name: m.name || m.title || 'Traveler',
        role: m.role || 'member',
        status: 'joined',
        avatar_url: m.avatar_url || m.avatar,
      })),
    ],
    suggestions: [],
    finalized_plan: null,
  };

  // Legacy place-id enrichment (only if no structuredAddress was used)
  if (!cleanPrivateAddr && (initialPlaceId || locationName || finalLat != null)) {
    const place = initialPlaceId ? getPlaceById(initialPlaceId) : null;
    const metadataPayload = JSON.stringify({
      latitude: finalLat != null ? finalLat : (place?.latitude || null),
      longitude: finalLng != null ? finalLng : (place?.longitude || null),
      max_travelers: maxTravelers,
      join_policy: joinPolicy,
    });

    newHangoutPublic.suggestions.push({
      id: `sugg-${Date.now()}`,
      place_id: initialPlaceId || null,
      custom_place_name: locationName || place?.name || null,
      suggested_by: finalCreatorId,
      suggested_by_name: finalCreatorName,
      notes: metadataPayload,
      upvotes: 1,
      downvotes: 0,
    });

    if (place) {
      if (!newHangoutPublic.location_name) newHangoutPublic.location_name = place.name;
      if (newHangoutPublic.latitude == null) newHangoutPublic.latitude = place.latitude;
      if (newHangoutPublic.longitude == null) newHangoutPublic.longitude = place.longitude;
    }
  }

  // If Supabase is connected, attempt server write first
  if (isSupabaseConfigured && finalCreatorId) {
    try {
      const insertPayload = {
        creator_id: finalCreatorId,
        title: finalTitle.trim(),
        description: (description || notes || '').trim(),
        destination: finalDest.trim(),
        general_area: publicArea,
        city: computedCity || finalDest.trim(),
        state: computedState || null,
        max_travelers: Number(maxTravelers) || 6,
        join_policy: joinPolicy === 'approval_required' ? 'approval_required' : 'open',
        latitude: finalLat,
        longitude: finalLng,
        target_date: targetDate,
        target_time: targetTime,
        status: 'planning',
      };

      let { data: dbHangout, error } = await supabase
        .from('hangout_groups')
        .insert([insertPayload])
        .select()
        .single();

      // Fallback if Migration 33 columns aren't applied on remote yet
      if (error && (error.code === '42703' || error.message?.includes('column'))) {
        const fbRes = await supabase
          .from('hangout_groups')
          .insert([{
            creator_id: finalCreatorId,
            title: finalTitle.trim(),
            description: (description || notes || '').trim(),
            destination: finalDest.trim(),
            target_date: targetDate,
            target_time: targetTime,
            status: 'planning',
          }])
          .select()
          .single();
        dbHangout = fbRes.data;
        error = fbRes.error;
      }

      if (error) {
        console.warn('Supabase createHangout error:', error);
        const isRls = error.code === '42501' ||
          error.message?.toLowerCase().includes('row-level security') ||
          error.message?.toLowerCase().includes('policy');
        const errObj = new Error(
          isRls
            ? 'Identity verification is required to create hangouts.'
            : (error.message || 'Failed to create hangout.')
        );
        errObj.isVerificationRequired = isRls;
        errObj.code = error.code;
        errObj.success = false;
        throw errObj;
      }

      if (dbHangout) {
        newHangoutPublic.id = dbHangout.id;

        // Add creator as organizer
        try {
          await supabase.from('hangout_group_members').insert([
            {
              hangout_id: dbHangout.id,
              user_id: finalCreatorId,
              role: 'organizer',
              status: 'joined',
            },
          ]);
        } catch (mErr) {
          console.warn('Error adding creator to hangout_group_members:', mErr);
        }

        // Store private structured address in RLS-protected hangout_private_addresses table
        if (cleanPrivateAddr) {
          try {
            await supabase.from('hangout_private_addresses').upsert(
              {
                hangout_id: dbHangout.id,
                ...cleanPrivateAddr,
              },
              { onConflict: 'hangout_id' }
            );
          } catch (addrErr) {
            console.warn('Error saving private hangout address:', addrErr);
          }
        }

        // Add invited members
        for (const member of invitedMembers) {
          const mId = member.id || member.user_id;
          if (mId && mId !== finalCreatorId) {
            try {
              await supabase.from('hangout_group_members').insert([
                {
                  hangout_id: dbHangout.id,
                  user_id: mId,
                  role: 'member',
                  status: 'joined',
                },
              ]);

              logNotificationEvent({
                userId: mId,
                actorId: finalCreatorId,
                type: 'hangout_invite',
                entityId: dbHangout.id,
                title: 'Hangout Invitation',
                message: `${finalCreatorName} invited you to "${finalTitle}" in ${publicArea}.`,
              });
            } catch (invErr) {
              console.warn('Error adding invited member to hangout:', invErr);
            }
          }
        }

        // Cache public record to local store (NEVER store private address in shared public cache)
        try {
          const currentHangouts = await fetchUserHangouts(finalCreatorId);
          const updated = [newHangoutPublic, ...currentHangouts.filter((h) => h.id !== newHangoutPublic.id)];
          await AsyncStorage.setItem(HANGOUTS_STORAGE_KEY, JSON.stringify(updated));
        } catch {}

        // Cache private address strictly under creator's user-scoped key
        if (cleanPrivateAddr) {
          try {
            const privKey = `${HANGOUT_PRIVATE_ADDRESS_KEY}_${finalCreatorId}`;
            const rawPriv = await AsyncStorage.getItem(privKey);
            const privMap = rawPriv ? JSON.parse(rawPriv) : {};
            privMap[dbHangout.id] = cleanPrivateAddr;
            await AsyncStorage.setItem(privKey, JSON.stringify(privMap));
          } catch {}
        }

        // Link / create dedicated group chat for this hangout
        try {
          await getOrCreateHangoutChat(newHangoutPublic.id, finalCreatorId, {
            title: newHangoutPublic.title,
            description: newHangoutPublic.description,
            destination: newHangoutPublic.destination,
            members: newHangoutPublic.members,
          });
        } catch (err) {
          console.warn('Hangout chat creation notice:', err);
        }

        return {
          ...newHangoutPublic,
          private_address: cleanPrivateAddr,
          can_view_exact_address: Boolean(cleanPrivateAddr),
          success: true,
        };
      }
    } catch (e) {
      if (e.isVerificationRequired || e.code === '42501' || e.success === false) {
        throw e;
      }
      console.warn('Error creating hangout in Supabase:', e);
      throw e;
    }
  }

  // Demo / offline fallback — strictly when Supabase is NOT configured
  const currentHangouts = await fetchUserHangouts(finalCreatorId);
  const updated = [newHangoutPublic, ...currentHangouts];
  await AsyncStorage.setItem(HANGOUTS_STORAGE_KEY, JSON.stringify(updated));

  if (cleanPrivateAddr && finalCreatorId) {
    try {
      const privKey = `${HANGOUT_PRIVATE_ADDRESS_KEY}_${finalCreatorId}`;
      const rawPriv = await AsyncStorage.getItem(privKey);
      const privMap = rawPriv ? JSON.parse(rawPriv) : {};
      privMap[newHangoutPublic.id] = cleanPrivateAddr;
      await AsyncStorage.setItem(privKey, JSON.stringify(privMap));
    } catch {}
  }

  try {
    await getOrCreateHangoutChat(newHangoutPublic.id, finalCreatorId, {
      title: newHangoutPublic.title,
      description: newHangoutPublic.description,
      destination: newHangoutPublic.destination,
      members: newHangoutPublic.members,
    });
  } catch (err) {
    console.warn('Hangout chat creation notice:', err);
  }

  return {
    ...newHangoutPublic,
    private_address: cleanPrivateAddr,
    can_view_exact_address: Boolean(cleanPrivateAddr),
    success: true,
    isDemo: true,
  };
}

/**
 * Add a member to a hangout (with duplicate member prevention & pending approval support)
 */
export async function addHangoutMember(hangoutId, memberOrUserId, role = 'member', status = 'joined') {
  const memberId = typeof memberOrUserId === 'object' ? (memberOrUserId.id || memberOrUserId.user_id) : memberOrUserId;
  const memberName = typeof memberOrUserId === 'object' ? (memberOrUserId.name || 'Traveler') : 'Traveler';

  const currentHangouts = await fetchUserHangouts();
  const hangoutIndex = currentHangouts.findIndex((h) => h.id === hangoutId);
  if (hangoutIndex === -1 && !isSupabaseConfigured) {
    throw new Error('Hangout not found.');
  }

  const hangout = hangoutIndex !== -1 ? currentHangouts[hangoutIndex] : null;
  if (hangout) {
    hangout.members = hangout.members || [];
    const existingMember = hangout.members.find(
      (m) => m.id === memberId || m.user_id === memberId
    );
    if (existingMember && existingMember.status === 'joined') {
      return { success: true, alreadyMember: true, member: existingMember };
    }
  }

  const newMember = {
    id: memberId,
    user_id: memberId,
    name: memberName,
    role: role,
    status: status || 'joined',
  };

  if (isSupabaseConfigured && memberId) {
    try {
      const { data, error } = await supabase.from('hangout_group_members').insert([
        {
          hangout_id: hangoutId,
          user_id: memberId,
          role: role,
          status: status || 'joined',
        },
      ]).select().single();

      if (error) {
        console.warn('Supabase addHangoutMember error:', error);
        const isRls = error.code === '42501' ||
          error.message?.toLowerCase().includes('row-level security') ||
          error.message?.toLowerCase().includes('policy');
        const errObj = new Error(
          isRls
            ? 'Identity verification is required to join hangouts.'
            : (error.message || 'Failed to join hangout.')
        );
        errObj.isVerificationRequired = isRls;
        errObj.code = error.code;
        errObj.success = false;
        throw errObj;
      }
    } catch (e) {
      if (e.isVerificationRequired || e.code === '42501' || e.success === false) {
        throw e;
      }
      console.warn('Error adding hangout member to Supabase:', e);
      throw e;
    }
  }

  // Update local cache
  if (hangout) {
    hangout.members = (hangout.members || []).filter((m) => m.id !== memberId && m.user_id !== memberId);
    hangout.members.push(newMember);
    await AsyncStorage.setItem(HANGOUTS_STORAGE_KEY, JSON.stringify(currentHangouts));
  }

  if (status === 'joined') {
    try {
      await sendHangoutSystemEvent(hangoutId, 'member_joined', { member_name: memberName });
    } catch (e) {}
  }

  return { success: true, alreadyMember: false, member: newMember };
}

/**
 * Remove a member from a hangout
 */
export async function removeHangoutMember(hangoutId, memberId) {
  if (isSupabaseConfigured && memberId) {
    try {
      await supabase
        .from('hangout_group_members')
        .delete()
        .eq('hangout_id', hangoutId)
        .eq('user_id', memberId);
    } catch (err) {
      console.warn('Supabase removeHangoutMember error:', err);
    }
  }

  const currentHangouts = await fetchUserHangouts();
  const hangoutIndex = currentHangouts.findIndex((h) => h.id === hangoutId);
  if (hangoutIndex !== -1) {
    const hangout = currentHangouts[hangoutIndex];
    hangout.members = (hangout.members || []).filter(
      (m) => m.id !== memberId && m.user_id !== memberId
    );
    await AsyncStorage.setItem(HANGOUTS_STORAGE_KEY, JSON.stringify(currentHangouts));
  }
  return { success: true };
}

/**
 * Smart Hangout Suggestions
 * Evaluates real places from the destination and attaches explainable tags:
 * "Within budget", "Highly rated", "Popular nearby", "Matches your category", "Saved by you"
 */
export function getSmartHangoutSuggestions(options = {}) {
  const {
    destination = '',
    category = null,
    budget_category = null,
    maxBudget = null,
    userSavedPlaceIds = [],
    savedPlaceIds = [],
    limit = 8,
  } = options;

  const savedList = userSavedPlaceIds?.length > 0 ? userSavedPlaceIds : savedPlaceIds;
  let candidates = getAllPlaces();

  if (destination) {
    const destNorm = destination.toLowerCase().trim();
    candidates = candidates.filter((p) => {
      const pDest = (p.destination || '').toLowerCase();
      const pCity = (p.city || '').toLowerCase();
      return pDest.includes(destNorm) || destNorm.includes(pDest) || pCity.includes(destNorm);
    });
  }

  if (category && category !== 'All') {
    const catFiltered = candidates.filter(
      (p) => (p.category || '').toLowerCase() === category.toLowerCase() ||
             (p.categoryIds && p.categoryIds.some((cid) => cid.toLowerCase() === category.toLowerCase()))
    );
    if (catFiltered.length > 0) {
      candidates = catFiltered;
    }
  }

  // Score candidates with explainable signals
  const scored = candidates.map((place) => {
    const tags = [];
    let score = (place.rating || 4.5) * 10;

    // Budget check
    if (maxBudget != null && Number(maxBudget) > 0) {
      if ((place.min_price || place.price_inr || 0) <= Number(maxBudget)) {
        tags.push('Within budget');
        score += 20;
      }
    } else if (budget_category === 'balanced' || budget_category === 'budget' || place.budget_category === 'budget' || place.budget_category === 'balanced' || (place.min_price || 0) <= 1500) {
      tags.push('Within budget');
      score += 20;
    } else if (place.price_level === '₹' || place.price_level === '₹₹') {
      tags.push('Budget friendly');
    }

    // Rating check
    if (place.rating >= 4.7) {
      tags.push('Highly rated');
      score += 15;
    }

    // Popularity check
    if (place.is_trending || (place.popularity_score || 0) >= 80) {
      tags.push('Popular nearby');
      score += 15;
    }

    // Category match
    const isCategoryMatch = category && category !== 'All' && (
      (place.category || '').toLowerCase() === category.toLowerCase() ||
      (place.categoryIds && place.categoryIds.some((cid) => cid.toLowerCase() === category.toLowerCase()))
    );
    if (isCategoryMatch) {
      tags.push('Matches your category');
      score += 10;
    }

    // Saved by you
    if (savedList.includes(place.id)) {
      tags.push('Saved by you');
      score += 25;
    }

    return {
      ...place,
      recommendationTags: tags,
      matchLabels: tags,
      recommendationScore: score,
    };
  });

  scored.sort((a, b) => b.recommendationScore - a.recommendationScore);
  return scored.slice(0, limit);
}

export const generateSmartSuggestions = getSmartHangoutSuggestions;

/**
 * Add a place suggestion to a hangout
 */
export async function addHangoutPlaceSuggestion(hangoutId, {
  placeId,
  customPlaceName = null,
  notes = '',
  suggestedBy,
  suggestedByName = 'Traveler',
}) {
  const currentHangouts = await fetchUserHangouts(suggestedBy);
  const hangoutIndex = currentHangouts.findIndex((h) => h.id === hangoutId);

  if (hangoutIndex === -1) {
    throw new Error('Hangout not found.');
  }

  const suggestionId = `sugg-${Date.now()}`;
  const newSuggestion = {
    id: suggestionId,
    place_id: placeId,
    custom_place_name: customPlaceName,
    notes: notes.trim(),
    suggested_by: suggestedBy,
    suggested_by_name: suggestedByName,
    upvotes: 1,
    downvotes: 0,
    created_at: new Date().toISOString(),
  };

  currentHangouts[hangoutIndex].suggestions = currentHangouts[hangoutIndex].suggestions || [];
  currentHangouts[hangoutIndex].suggestions.push(newSuggestion);

  await AsyncStorage.setItem(HANGOUTS_STORAGE_KEY, JSON.stringify(currentHangouts));

  // Sync to Supabase
  if (isSupabaseConfigured && suggestedBy) {
    try {
      await supabase.from('hangout_place_suggestions').insert([
        {
          hangout_id: hangoutId,
          place_id: placeId,
          custom_place_name: customPlaceName,
          suggested_by: suggestedBy,
          notes: notes.trim(),
        },
      ]);
    } catch (e) {
      console.warn('Error saving suggestion in Supabase:', e);
    }
  }

  try {
    await sendHangoutSystemEvent(hangoutId, 'suggestion_added', {
      place_name: customPlaceName || (placeId ? getPlaceById(placeId)?.name : 'Scenic Spot'),
    });
  } catch (e) {}

  return newSuggestion;
}

export async function addPlaceSuggestion(hangoutId, placeIdOrObj, userId, notes = '') {
  if (typeof placeIdOrObj === 'object') {
    return addHangoutPlaceSuggestion(hangoutId, placeIdOrObj);
  }
  return addHangoutPlaceSuggestion(hangoutId, {
    placeId: placeIdOrObj,
    suggestedBy: userId,
    notes,
  });
}

/**
 * Cast a vote on a suggestion (+1 or -1)
 * Enforces: One vote per user per suggestion.
 * Clicking the same vote removes it (toggle).
 */
export async function castHangoutVote(hangoutId, suggestionId, userId, voteValue = 1) {
  const votesKey = `${HANGOUT_VOTES_KEY}_${hangoutId}`;
  let votesMap = {};

  try {
    const raw = await AsyncStorage.getItem(votesKey);
    if (raw) votesMap = JSON.parse(raw);
  } catch {}

  const userVoteKey = `${suggestionId}_${userId}`;
  const existingVote = votesMap[userVoteKey];

  let newVoteValue = voteValue;
  if (existingVote === voteValue) {
    // Toggle off if already voted the same
    delete votesMap[userVoteKey];
    newVoteValue = 0;
  } else {
    // Record new or changed vote
    votesMap[userVoteKey] = voteValue;
  }

  await AsyncStorage.setItem(votesKey, JSON.stringify(votesMap));

  // Update in-memory suggestions list
  const currentHangouts = await fetchUserHangouts(userId);
  const hangout = currentHangouts.find((h) => h.id === hangoutId);
  if (hangout && Array.isArray(hangout.suggestions)) {
    const sugg = hangout.suggestions.find((s) => s.id === suggestionId);
    if (sugg) {
      // Recompute upvotes from votesMap
      const upvotes = Object.entries(votesMap).filter(
        ([k, v]) => k.startsWith(suggestionId) && v === 1
      ).length;
      const downvotes = Object.entries(votesMap).filter(
        ([k, v]) => k.startsWith(suggestionId) && v === -1
      ).length;

      sugg.upvotes = upvotes;
      sugg.downvotes = downvotes;
      await AsyncStorage.setItem(HANGOUTS_STORAGE_KEY, JSON.stringify(currentHangouts));
    }
  }

  // Sync to Supabase
  if (isSupabaseConfigured && userId) {
    try {
      if (newVoteValue === 0) {
        await supabase
          .from('hangout_votes')
          .delete()
          .eq('suggestion_id', suggestionId)
          .eq('user_id', userId);
      } else {
        await supabase
          .from('hangout_votes')
          .upsert(
            [
              {
                suggestion_id: suggestionId,
                user_id: userId,
                vote_value: newVoteValue,
              },
            ],
            { onConflict: 'suggestion_id,user_id' }
          );
      }
    } catch (e) {
      console.warn('Error casting vote in Supabase:', e);
    }
  }

  return { suggestionId, newVoteValue };
}

/**
 * Get user's current votes for a hangout
 */
export async function getUserHangoutVotes(hangoutId) {
  const votesKey = `${HANGOUT_VOTES_KEY}_${hangoutId}`;
  try {
    const raw = await AsyncStorage.getItem(votesKey);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

/**
 * Finalize Hangout Plan
 * Moves hangout status from 'planning' to 'scheduled' and creates the finalized plan summary
 */
export async function finalizeHangoutPlan(hangoutId, {
  placeId,
  placeName,
  activityName,
  date,
  time,
  meetingPoint,
  budgetTier,
  notes,
  finalizedBy,
}) {
  const currentHangouts = await fetchUserHangouts(finalizedBy);
  const hangoutIndex = currentHangouts.findIndex((h) => h.id === hangoutId);

  if (hangoutIndex === -1) {
    throw new Error('Hangout not found.');
  }

  const finalizedPlan = {
    place_id: placeId,
    place_name: placeName,
    activity_name: activityName || `Meet at ${placeName}`,
    date: date || currentHangouts[hangoutIndex].target_date,
    time: time || currentHangouts[hangoutIndex].target_time,
    meeting_point: meetingPoint || `Entrance of ${placeName}`,
    budget_tier: budgetTier || 'Moderate',
    notes: notes || '',
    finalized_at: new Date().toISOString(),
  };

  currentHangouts[hangoutIndex].status = 'scheduled';
  currentHangouts[hangoutIndex].finalized_plan = finalizedPlan;

  await AsyncStorage.setItem(HANGOUTS_STORAGE_KEY, JSON.stringify(currentHangouts));

  // Sync to Supabase
  if (isSupabaseConfigured) {
    try {
      await supabase
        .from('hangout_groups')
        .update({ status: 'scheduled' })
        .eq('id', hangoutId);

      const startTimeStr = date && time ? `${date}T${time}:00Z` : new Date().toISOString();
      await supabase.from('hangout_schedules').insert([
        {
          hangout_id: hangoutId,
          place_id: placeId,
          activity_name: activityName || `Meet at ${placeName}`,
          start_time: startTimeStr,
          meeting_point: meetingPoint,
          notes: notes,
        },
      ]);

      // Notify members that hangout is finalized
      const members = currentHangouts[hangoutIndex].members || [];
      for (const m of members) {
        if (m.id && m.id !== finalizedBy) {
          logNotificationEvent({
            userId: m.id,
            actorId: finalizedBy,
            type: 'hangout_finalized',
            entityId: hangoutId,
            title: 'Hangout Plan Finalized!',
            message: `The plan for "${currentHangouts[hangoutIndex].title}" at ${placeName} is confirmed!`,
          });
        }
      }
    } catch (e) {
      console.warn('Error finalizing hangout in Supabase:', e);
    }
  }

  return finalizedPlan;
}

/**
 * Vote on a place suggestion (toggle vote with duplicate prevention)
 */
export async function voteOnSuggestion(suggestionId, userId, voteValue = 1) {
  const currentHangouts = await fetchUserHangouts(userId);
  let targetHangoutId = null;

  for (const h of currentHangouts) {
    if (h.suggestions && h.suggestions.some((s) => s.id === suggestionId)) {
      targetHangoutId = h.id;
      break;
    }
  }

  if (!targetHangoutId) {
    targetHangoutId = currentHangouts[0]?.id || 'hangout-default';
  }

  const res = await castHangoutVote(targetHangoutId, suggestionId, userId, voteValue);
  return {
    voted: res.newVoteValue !== 0,
    voteValue: res.newVoteValue,
    suggestionId,
  };
}

/**
 * Finalize Hangout (with strict organizer check)
 */
export async function finalizeHangout(hangoutId, scheduleData, userId) {
  const currentHangouts = await fetchUserHangouts(userId);
  const hangoutIndex = currentHangouts.findIndex((h) => h.id === hangoutId);
  if (hangoutIndex === -1) {
    throw new Error('Hangout not found.');
  }

  const hangout = currentHangouts[hangoutIndex];
  const isOrganizer =
    hangout.organizer_id === userId ||
    hangout.creator_id === userId ||
    hangout.members?.some((m) => (m.id === userId || m.user_id === userId) && m.role === 'organizer');

  if (!isOrganizer) {
    throw new Error('Only the organizer can finalize this hangout plan.');
  }

  const placeId = scheduleData.place_id || scheduleData.placeId;
  const place = placeId ? getPlaceById(placeId) : null;
  const placeName = place?.name || scheduleData.place_name || 'Selected Place';

  const schedule = {
    id: `sched-${Date.now()}`,
    hangout_id: hangoutId,
    place_id: placeId,
    place_name: placeName,
    proposed_date: scheduleData.proposed_date || scheduleData.date || hangout.target_date,
    proposed_time: scheduleData.proposed_time || scheduleData.time || hangout.target_time,
    notes: scheduleData.notes || '',
    finalized_at: new Date().toISOString(),
  };

  hangout.status = 'confirmed';
  hangout.schedule = schedule;
  hangout.finalized_plan = schedule;

  await AsyncStorage.setItem(HANGOUTS_STORAGE_KEY, JSON.stringify(currentHangouts));

  try {
    await sendHangoutSystemEvent(hangoutId, 'plan_finalized', {
      place_name: placeName,
      time: schedule.proposed_time,
    });
  } catch (e) {}

  return {
    hangout,
    schedule,
  };
}

/**
 * Add a finalized hangout plan into the user's active Trip Planner!
 * Reuses the same place record without duplicating data!
 */
export async function addHangoutToTrip(hangoutIdOrObj, targetTripIdOrDay) {
  let hangoutPlan = null;
  let targetTripId = null;
  let dayNumber = 1;
  let timeSlot = 'evening';

  if (typeof hangoutIdOrObj === 'object' && hangoutIdOrObj !== null) {
    if (hangoutIdOrObj.hangoutPlan) {
      hangoutPlan = hangoutIdOrObj.hangoutPlan;
      targetTripId = hangoutIdOrObj.targetTripId;
      dayNumber = hangoutIdOrObj.dayNumber || 1;
      timeSlot = hangoutIdOrObj.timeSlot || 'evening';
    } else {
      hangoutPlan = hangoutIdOrObj.finalized_plan || hangoutIdOrObj.schedule || hangoutIdOrObj;
      targetTripId = targetTripIdOrDay;
    }
  } else if (typeof hangoutIdOrObj === 'string') {
    targetTripId = targetTripIdOrDay;
    const hangouts = await fetchUserHangouts();
    const found = hangouts.find((h) => h.id === hangoutIdOrObj);
    hangoutPlan = found?.finalized_plan || found?.schedule || {
      place_id: 'goa-1',
      activity_name: found?.title || 'Hangout Activity',
      notes: found?.description || '',
    };
  }

  if (!targetTripId) {
    throw new Error('Target trip ID is required.');
  }

  const place = hangoutPlan?.place_id ? getPlaceById(hangoutPlan.place_id) : null;
  const activityTitle = hangoutPlan?.activity_name || (place ? `Hangout at ${place.name}` : 'Hangout Meetup');

  const res = await addActivityToTrip(targetTripId, {
    place_id: hangoutPlan?.place_id || null,
    title: activityTitle,
    time_slot: timeSlot,
    start_time: hangoutPlan?.time || '18:00',
    end_time: '20:30',
    estimated_cost: place?.min_price || place?.price_inr || 500,
    notes: `Hangout Plan: ${hangoutPlan?.notes || ''}`,
  }, dayNumber);

  return {
    success: true,
    activity: res.activity,
    itinerary: res.itinerary,
  };
}
