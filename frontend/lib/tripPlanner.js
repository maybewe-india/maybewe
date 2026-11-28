// ============================================================================
// MaybeWe — Trip Planner Plus Intelligence Engine
// Phase A: Scheduling Conflict Detection, Empty-Day Auto-Suggestions,
// Packing Checklist, Itinerary Storage & Sharing, Supabase Persistence
// ============================================================================

import AsyncStorage from './safeStorage.js';
import { PLACES_DATA } from '../data/placesData.js';
import { supabase, isSupabaseConfigured, isValidUUID } from './supabaseClient.js';
import { resolveDestinationImageUri } from './destinationImageResolver.js';
import { uploadMedia, isLocalMediaUri, CANONICAL_BUCKETS } from './storage.js';
import { getOrCreateTripChat, addUserToTripChat, getTripChatGroup } from './groupChat.js';
import { notifyTripJoinRequest, notifyTripJoinAccepted, notifyTripCancelled } from './notifications.js';

const ITINERARY_STORAGE_PREFIX = '@maybewe_trip_itinerary_';
const PACKING_STORAGE_PREFIX = '@maybewe_trip_packing_';
const NOTES_STORAGE_PREFIX = '@maybewe_trip_notes_';
export const USER_TRIPS_STORAGE_PREFIX = '@maybewe_user_trips_';
const SAVED_TRIPS_STORAGE_KEY = '@maybewe_saved_trips_v1';
export const TRIP_REQUESTS_PREFIX = '@maybewe_trip_requests_';
export const TRIP_MEMBERS_PREFIX = '@maybewe_trip_members_';
export const USER_JOINED_TRIPS_PREFIX = '@maybewe_user_joined_trips_';
export const USER_REQUESTED_TRIPS_PREFIX = '@maybewe_user_requested_trips_';

export const TIME_SLOTS = [
  { id: 'morning', label: 'Morning', icon: 'sunny-outline', timeRange: '08:00 AM – 12:00 PM' },
  { id: 'afternoon', label: 'Afternoon', icon: 'partly-sunny-outline', timeRange: '12:00 PM – 05:00 PM' },
  { id: 'evening', label: 'Evening', icon: 'sunset-outline', timeRange: '05:00 PM – 09:00 PM' },
  { id: 'night', label: 'Night', icon: 'moon-outline', timeRange: '09:00 PM onwards' },
];

/**
 * Validate trip date strings and ensure date_to >= date_from
 */
export function validateTripDates(from, to) {
  if (!from || !to) {
    return { valid: false, error: 'Departure and return dates are required.' };
  }
  const cleanFrom = typeof from === 'string' ? from.trim() : '';
  const cleanTo = typeof to === 'string' ? to.trim() : '';

  if (!cleanFrom || !cleanTo) {
    return { valid: false, error: 'Departure and return dates cannot be empty.' };
  }

  const dFrom = new Date(cleanFrom);
  const dTo = new Date(cleanTo);

  if (isNaN(dFrom.getTime()) || isNaN(dTo.getTime())) {
    return { valid: false, error: 'Invalid travel date format. Please select valid dates.' };
  }

  // Postgres constraint: chk_trip_dates CHECK (date_to >= date_from)
  if (cleanTo < cleanFrom && dTo < dFrom) {
    return {
      valid: false,
      error: 'Return date must be on or after departure date.',
      isConstraintViolation: true,
    };
  }

  return { valid: true, date_from: cleanFrom, date_to: cleanTo };
}

/**
 * Normalize trip record to guarantee consistent property names across all callers
 * (both date_from/date_to and start_date/end_date, cover_url/cover_image, title)
 */
export function normalizeTrip(rawTrip) {
  if (!rawTrip || typeof rawTrip !== 'object') return null;

  const id = rawTrip.id;
  const destination = rawTrip.destination || 'Destination';
  const dateFrom = rawTrip.date_from || rawTrip.start_date || '';
  const dateTo = rawTrip.date_to || rawTrip.end_date || '';
  const cover = rawTrip.cover_url || rawTrip.cover_image || resolveDestinationImageUri(destination);
  const title = rawTrip.title || `${destination} Journey`;

  // Extract starting location if present or parse from structured prefix in looking_for
  let startingLocation = rawTrip.starting_location || rawTrip.start_location || rawTrip.from_location || '';
  let lookingFor = rawTrip.looking_for || '';
  if (!startingLocation && typeof lookingFor === 'string' && lookingFor.startsWith('[From: ')) {
    const endBracket = lookingFor.indexOf(']');
    if (endBracket > 7) {
      startingLocation = lookingFor.slice(7, endBracket).trim();
      lookingFor = lookingFor.slice(endBracket + 1).trim();
    }
  }

  // Extract cancellation reason if present in looking_for
  let cancellationReason = rawTrip.cancellation_reason || '';
  if (!cancellationReason && typeof lookingFor === 'string' && lookingFor.includes('[Cancelled: ')) {
    const startIdx = lookingFor.indexOf('[Cancelled: ');
    const endBracket = lookingFor.indexOf(']', startIdx);
    if (endBracket > startIdx + 12) {
      cancellationReason = lookingFor.slice(startIdx + 12, endBracket).trim();
      lookingFor = (lookingFor.slice(0, startIdx) + lookingFor.slice(endBracket + 1)).trim();
    }
  }

  return {
    ...rawTrip,
    id,
    user_id: rawTrip.user_id,
    destination,
    starting_location: startingLocation,
    title,
    date_from: dateFrom,
    date_to: dateTo,
    start_date: dateFrom,
    end_date: dateTo,
    cover_url: cover,
    cover_image: cover,
    travel_style: rawTrip.travel_style || 'Culture & Food',
    transport: rawTrip.transport || 'Car',
    budget: rawTrip.budget || (rawTrip.estimated_budget ? `₹${rawTrip.estimated_budget}` : '₹5,000 – 7,000'),
    group_size: rawTrip.group_size || '4 – 8',
    accommodation: rawTrip.accommodation || 'Homestay / Stay',
    description: rawTrip.description || lookingFor,
    require_approval: rawTrip.require_approval !== false,
    looking_for: lookingFor,
    status: rawTrip.status || 'active',
    cancellation_reason: cancellationReason,
    cancelled_at: rawTrip.cancelled_at || null,
    is_public: rawTrip.is_public !== false,
    estimated_budget: rawTrip.estimated_budget != null ? Number(rawTrip.estimated_budget) : null,
    currency: rawTrip.currency || 'INR',
    days: Array.isArray(rawTrip.days) ? rawTrip.days : [],
    matched_count: rawTrip.matched_count || 0,
    created_at: rawTrip.created_at || new Date().toISOString(),
    chat_group_id: rawTrip.chat_group_id || null,
  };
}

/**
 * Generate default seed itinerary days for a trip duration
 */
export function generateDefaultItinerary(trip) {
  const daysCount = calculateTripDaysCount(trip?.date_from || trip?.start_date, trip?.date_to || trip?.end_date);
  const days = [];

  for (let i = 1; i <= daysCount; i++) {
    days.push({
      day_number: i,
      title: i === 1 ? 'Arrival & First Impressions' : i === daysCount ? 'Farewells & Golden Hour' : `Exploring ${trip?.destination || 'Destination'}`,
      notes: '',
      activities: [],
    });
  }

  // Pre-seed 1-2 curated activities for Day 1 and Day 2 if destination matches
  const matchingPlaces = PLACES_DATA.filter((p) =>
    (trip?.destination || '').toLowerCase().includes((p.destination || '').toLowerCase())
  );

  if (matchingPlaces.length > 0 && days.length > 0) {
    days[0].activities.push({
      id: `act-seed-${Date.now()}-1`,
      title: matchingPlaces[0].name,
      description: matchingPlaces[0].description,
      place_id: matchingPlaces[0].id,
      time_slot: 'afternoon',
      start_time: '14:30',
      end_time: '16:30',
      estimated_cost: matchingPlaces[0].min_price || 350,
      currency: 'INR',
      order_index: 0,
    });
  }

  if (matchingPlaces.length > 1 && days.length > 1) {
    days[1].activities.push({
      id: `act-seed-${Date.now()}-2`,
      title: matchingPlaces[1].name,
      description: matchingPlaces[1].description,
      place_id: matchingPlaces[1].id,
      time_slot: 'morning',
      start_time: '09:30',
      end_time: '12:00',
      estimated_cost: matchingPlaces[1].min_price || 500,
      currency: 'INR',
      order_index: 0,
    });
  }

  return days;
}

/**
 * Calculate total days count between two YYYY-MM-DD dates
 */
export function calculateTripDaysCount(from, to) {
  if (!from || !to) return 3;
  try {
    const d1 = new Date(from);
    const d2 = new Date(to);
    const diff = Math.round((d2 - d1) / (1000 * 60 * 60 * 24));
    return Math.max(1, Math.min(30, diff + 1));
  } catch {
    return 3;
  }
}

/**
 * Load trip itinerary from local storage
 */
export async function loadTripItinerary(trip) {
  if (!trip?.id) return [];
  try {
    const raw = await AsyncStorage.getItem(ITINERARY_STORAGE_PREFIX + trip.id);
    if (raw) {
      return JSON.parse(raw);
    }
  } catch {
    // Fall back to generated default
  }
  const defaultItinerary = generateDefaultItinerary(trip);
  await saveTripItinerary(trip.id, defaultItinerary);
  return defaultItinerary;
}

/**
 * Save trip itinerary to storage
 */
export async function saveTripItinerary(tripId, days) {
  if (!tripId || !Array.isArray(days)) return;
  try {
    await AsyncStorage.setItem(ITINERARY_STORAGE_PREFIX + tripId, JSON.stringify(days));
  } catch {
    // Silent
  }
}

/**
 * Add an activity to a specific trip itinerary day
 */
export async function addActivityToTrip(tripId, activityData, dayNumber = 1) {
  const itinerary = await loadTripItinerary({ id: tripId });
  const targetDay = itinerary.find((d) => d.day_number === dayNumber) || itinerary[0];
  const newActivity = {
    id: `act-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
    title: activityData.title || 'Activity',
    description: activityData.notes || activityData.description || '',
    place_id: activityData.place_id || null,
    time_slot: activityData.time_slot || 'afternoon',
    start_time: activityData.start_time || '15:00',
    end_time: activityData.end_time || '17:00',
    estimated_cost: activityData.estimated_cost || 500,
    currency: 'INR',
    order_index: targetDay ? (targetDay.activities?.length || 0) : 0,
  };

  if (targetDay) {
    if (!Array.isArray(targetDay.activities)) {
      targetDay.activities = [];
    }
    targetDay.activities.push(newActivity);
  }
  await saveTripItinerary(tripId, itinerary);
  return { success: true, activity: newActivity, itinerary };
}

/**
 * Fetch trips for the active user.
 * In production with Supabase configured:
 *  - Queries public.trips by user_id
 *  - Returns real trips, or [] if 0 trips exist. NEVER leaks demo trips!
 * In demo/offline mode:
 *  - Reads user-scoped storage, or demo trips ONLY if demo user ID.
 */
export async function getUserTrips(userId) {
  const isProdBackend = isSupabaseConfigured && userId && isValidUUID(userId);

  if (isProdBackend) {
    try {
      const { data, error } = await supabase
        .from('trips')
        .select('*')
        .eq('user_id', userId)
        .order('date_from', { ascending: true });

      if (error) {
        console.warn('Supabase trips query error:', error);
        // Fall back to local user-scoped cache if offline
        const cached = await AsyncStorage.getItem(USER_TRIPS_STORAGE_PREFIX + userId);
        if (cached) {
          const parsed = JSON.parse(cached);
          return Array.isArray(parsed) ? parsed.map(normalizeTrip) : [];
        }
        return [];
      }

      if (Array.isArray(data)) {
        const normalized = data.map(normalizeTrip);
        await AsyncStorage.setItem(USER_TRIPS_STORAGE_PREFIX + userId, JSON.stringify(normalized)).catch(() => {});
        return normalized;
      }
      return [];
    } catch (err) {
      console.warn('Supabase trips fetch exception:', err);
      const cached = await AsyncStorage.getItem(USER_TRIPS_STORAGE_PREFIX + userId);
      if (cached) {
        const parsed = JSON.parse(cached);
        return Array.isArray(parsed) ? parsed.map(normalizeTrip) : [];
      }
      return [];
    }
  }

  // Demo / Offline unconfigured fallback
  const storageKey = USER_TRIPS_STORAGE_PREFIX + (userId || 'guest');
  try {
    const raw = await AsyncStorage.getItem(storageKey);
    if (raw) {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.map(normalizeTrip) : [];
    }
  } catch {}

  // Only return demo trips if explicitly running as demo user and Supabase is not configured
  if (!isSupabaseConfigured && (!userId || String(userId).startsWith('user-demo'))) {
    return [
      {
        id: 'trip-demo-goa',
        user_id: userId || 'user-demo-priya',
        title: 'Goa Coastal Exploration',
        destination: 'Goa',
        date_from: '2026-10-15',
        date_to: '2026-10-20',
        start_date: '2026-10-15',
        end_date: '2026-10-20',
        travel_style: 'Beach & Food',
        looking_for: 'Beach companion & sunset explorer',
        status: 'active',
        days: [{}, {}, {}, {}],
      },
      {
        id: 'trip-demo-hampi',
        user_id: userId || 'user-demo-priya',
        title: 'Hampi Heritage Wandering',
        destination: 'Hampi',
        date_from: '2026-11-04',
        date_to: '2026-11-08',
        start_date: '2026-11-04',
        end_date: '2026-11-08',
        travel_style: 'Culture & Food',
        looking_for: 'Quiet co-traveler & road trip buddy',
        status: 'active',
        days: [{}, {}, {}, {}],
      },
    ].map(normalizeTrip);
  }

  return [];
}

/**
 * Fetch a single trip by ID.
 * Queries Supabase when configured with valid UUID, or inspects cached user trips.
 */
export async function getTripById(tripId, userId) {
  if (!tripId) return null;

  if (isSupabaseConfigured && isValidUUID(tripId)) {
    try {
      const { data, error } = await supabase
        .from('trips')
        .select('*, users:user_id(id, name, avatar_url, verification_status)')
        .eq('id', tripId)
        .maybeSingle();

      if (!error && data) {
        if (data.deleted_at) return null;
        if (data.is_public === false && data.user_id !== userId) return null;
        const norm = normalizeTrip(data);
        if (data.users) {
          norm.host = {
            id: data.users.id,
            name: data.users.name || 'Explorer',
            avatar: data.users.avatar_url || null,
            is_verified: data.users.verification_status === 'verified',
          };
        }
        return norm;
      }
    } catch (err) {
      console.warn('Error fetching trip by ID from Supabase:', err);
    }
  }

  // Search in user-scoped cache
  if (userId) {
    const userTrips = await getUserTrips(userId);
    const found = userTrips.find((t) => t.id === tripId);
    if (found) return found;
  }

  return null;
}

/**
 * Create a new trip.
 * Validates input, prevents duplicate active trips, enforces identity verification,
 * and saves to Supabase. Never creates a misleading local trip if backend fails.
 */
export async function createTrip(payload = {}, currentUserId) {
  if (!currentUserId) {
    return { success: false, error: 'Authentication required to create a trip.' };
  }

  const destination = (payload.destination || '').trim();
  if (!destination || destination.length < 2) {
    return { success: false, error: 'Please enter a valid destination (at least 2 characters).' };
  }
  if (destination.length > 120) {
    return { success: false, error: 'Destination name is too long (maximum 120 characters).' };
  }

  const dateFrom = (payload.date_from || payload.start_date || '').trim();
  const dateTo = (payload.date_to || payload.end_date || '').trim();
  const dateCheck = validateTripDates(dateFrom, dateTo);
  if (!dateCheck.valid) {
    return {
      success: false,
      error: dateCheck.error,
      isConstraintViolation: !!dateCheck.isConstraintViolation,
    };
  }

  // Companion limits check
  if (payload.max_companions != null) {
    const maxComp = Number(payload.max_companions);
    if (isNaN(maxComp) || maxComp < 1 || maxComp > 20) {
      return { success: false, error: 'Maximum companions must be between 1 and 20.' };
    }
  }

  // Duplicate active trip prevention for the same user, destination, and overlapping dates
  try {
    const existingTrips = await getUserTrips(currentUserId);
    const hasDuplicate = existingTrips.some((t) => {
      if (t.status !== 'active') return false;
      const isSameDest = (t.destination || '').toLowerCase().trim() === destination.toLowerCase();
      // Overlap: existing.date_from <= new.date_to AND existing.date_to >= new.date_from
      const overlaps = (t.date_from <= dateTo && t.date_to >= dateFrom);
      return isSameDest && overlaps;
    });

    if (hasDuplicate) {
      return {
        success: false,
        error: `You already have an active trip planned to ${destination} during overlapping dates.`,
        isDuplicate: true,
      };
    }
  } catch (err) {
    // Proceed if duplicate check encounters local storage parsing issue
  }

  let coverUrl = payload.cover_url || payload.cover_image || resolveDestinationImageUri(destination);

  // In production with Supabase configured
  if (isSupabaseConfigured) {
    if (!isValidUUID(currentUserId)) {
      return { success: false, error: 'Invalid user account identifier. Please log in again.' };
    }

    // Upload local cover image to 'travel-photos' bucket pre-flight to prevent broken image references
    if (isLocalMediaUri(coverUrl)) {
      const uploadRes = await uploadMedia({
        uri: coverUrl,
        bucket: CANONICAL_BUCKETS.TRAVEL_PHOTOS,
        userId: currentUserId,
        prefix: 'trip',
      });
      if (uploadRes.success && uploadRes.url) {
        coverUrl = uploadRes.url;
      }
    }

    try {
      const startingLocation = (payload.starting_location || payload.start_location || payload.from_location || '').trim();
      const rawLookingFor = (payload.looking_for || '').trim();
      const dbLookingFor = startingLocation ? `[From: ${startingLocation}] ${rawLookingFor}`.trim() : (rawLookingFor || null);

      const dbPayload = {
        user_id: currentUserId,
        destination,
        date_from: dateFrom,
        date_to: dateTo,
        travel_style: payload.travel_style || 'Culture & Food',
        looking_for: dbLookingFor,
        status: 'active',
        is_public: payload.is_public !== false,
      };

      if (payload.estimated_budget != null && !isNaN(Number(payload.estimated_budget))) {
        dbPayload.estimated_budget = Number(payload.estimated_budget);
      }
      if (payload.currency) {
        dbPayload.currency = payload.currency;
      }

      const { data, error } = await supabase
        .from('trips')
        .insert([dbPayload])
        .select()
        .single();

      if (error) {
        console.warn('Supabase trip insert error:', error);
        const isRls = error.code === '42501' ||
          error.message?.toLowerCase().includes('row-level security') ||
          error.message?.toLowerCase().includes('policy');

        if (isRls) {
          return {
            success: false,
            error: 'Identity verification is required to publish trips on MaybeWe.',
            isVerificationRequired: true,
          };
        }

        if (error.code === '23514' || error.message?.includes('chk_trip_dates')) {
          return {
            success: false,
            error: 'Return date must be on or after departure date.',
            isConstraintViolation: true,
          };
        }

        return {
          success: false,
          error: error.message || 'Could not save trip to server. Please try again.',
        };
      }

      if (data) {
        const normalized = normalizeTrip({
          ...data,
          title: payload.title || `${destination} Trip`,
          starting_location: startingLocation || data.starting_location,
          transport: payload.transport || 'Car',
          budget: payload.budget || (payload.estimated_budget ? `₹${payload.estimated_budget}` : '₹5,000 – 7,000'),
          group_size: payload.group_size || '4 – 8',
          accommodation: payload.accommodation || 'Homestay / Stay',
          description: payload.description || payload.looking_for || '',
          require_approval: payload.require_approval !== false,
        });

        // Automatically create dedicated group chat for this trip
        try {
          const chatRes = await getOrCreateTripChat(normalized.id, currentUserId, {
            title: normalized.title,
            destination,
            cover_url: coverUrl,
            description: normalized.description,
            date_from: dateFrom,
            date_to: dateTo,
          });
          if (chatRes?.success && chatRes.id) {
            normalized.chat_group_id = chatRes.id;
          }
        } catch (chatErr) {
          console.warn('Trip group chat creation warning:', chatErr);
        }

        // Update user-scoped cache
        try {
          const currentList = await getUserTrips(currentUserId);
          const updated = [normalized, ...currentList.filter((t) => t.id !== normalized.id)];
          await AsyncStorage.setItem(USER_TRIPS_STORAGE_PREFIX + currentUserId, JSON.stringify(updated));
        } catch {}
        return { success: true, trip: normalized };
      }
    } catch (err) {
      console.warn('Supabase trip insert exception:', err);
      return {
        success: false,
        error: err.message || 'Connection failure. Could not reach server to save trip.',
      };
    }
  }

  // Demo / Offline Mode ONLY when Supabase is not configured
  const startingLocation = (payload.starting_location || payload.start_location || payload.from_location || '').trim();
  const demoTrip = normalizeTrip({
    id: `trip-local-${Date.now()}`,
    user_id: currentUserId,
    title: payload.title || `${destination} Trip`,
    destination,
    starting_location: startingLocation,
    date_from: dateFrom,
    date_to: dateTo,
    travel_style: payload.travel_style || 'Culture & Food',
    transport: payload.transport || 'Car',
    budget: payload.budget || (payload.estimated_budget ? `₹${payload.estimated_budget}` : '₹5,000 – 7,000'),
    group_size: payload.group_size || '4 – 8',
    accommodation: payload.accommodation || 'Homestay / Stay',
    description: payload.description || payload.looking_for || '',
    require_approval: payload.require_approval !== false,
    looking_for: payload.looking_for || '',
    cover_url: coverUrl,
    status: 'active',
    is_public: payload.is_public !== false,
    estimated_budget: payload.estimated_budget ? Number(payload.estimated_budget) : null,
    created_at: new Date().toISOString(),
  });

  // Automatically create dedicated group chat for this trip locally
  try {
    const chatRes = await getOrCreateTripChat(demoTrip.id, currentUserId, {
      title: demoTrip.title,
      destination,
      cover_url: coverUrl,
      description: demoTrip.description,
      date_from: dateFrom,
      date_to: dateTo,
    });
    if (chatRes?.success && chatRes.id) {
      demoTrip.chat_group_id = chatRes.id;
    }
  } catch (chatErr) {
    console.warn('Demo trip chat creation warning:', chatErr);
  }

  try {
    const storageKey = USER_TRIPS_STORAGE_PREFIX + currentUserId;
    const currentList = await getUserTrips(currentUserId);
    const updated = [demoTrip, ...currentList];
    await AsyncStorage.setItem(storageKey, JSON.stringify(updated));
  } catch {}

  return { success: true, trip: demoTrip, isDemo: true };
}

/**
 * Update an existing trip.
 * Enforces ownership (user_id is strictly immutable per Migration 28),
 * validates dates, and updates Supabase.
 */
export async function updateTrip(tripId, updates = {}, currentUserId) {
  if (!tripId || !currentUserId) {
    return { success: false, error: 'Trip identifier and user authorization required.' };
  }

  // Disallow modifying user_id
  if (updates.user_id && updates.user_id !== currentUserId) {
    return { success: false, error: 'Unauthorized: Trip ownership cannot be transferred.' };
  }

  // Validate dates if either is updated
  if (updates.date_from || updates.date_to || updates.start_date || updates.end_date) {
    const fromVal = updates.date_from || updates.start_date;
    const toVal = updates.date_to || updates.end_date;
    if (fromVal && toVal) {
      const dateCheck = validateTripDates(fromVal, toVal);
      if (!dateCheck.valid) {
        return {
          success: false,
          error: dateCheck.error,
          isConstraintViolation: !!dateCheck.isConstraintViolation,
        };
      }
    }
  }

  if (isSupabaseConfigured) {
    if (!isValidUUID(tripId)) {
      return { success: false, error: 'Invalid trip ID format.' };
    }
    if (!isValidUUID(currentUserId)) {
      return { success: false, error: 'Invalid user account identifier.' };
    }

    try {
      const dbUpdates = {};
      if (updates.destination) dbUpdates.destination = updates.destination.trim();
      if (updates.date_from || updates.start_date) dbUpdates.date_from = (updates.date_from || updates.start_date).trim();
      if (updates.date_to || updates.end_date) dbUpdates.date_to = (updates.date_to || updates.end_date).trim();
      if (updates.travel_style) dbUpdates.travel_style = updates.travel_style;
      if (updates.looking_for !== undefined) dbUpdates.looking_for = updates.looking_for;
      if (updates.status) dbUpdates.status = updates.status;
      if (updates.is_public !== undefined) dbUpdates.is_public = updates.is_public;
      if (updates.estimated_budget !== undefined) {
        dbUpdates.estimated_budget = updates.estimated_budget != null ? Number(updates.estimated_budget) : null;
      }
      let resolvedCoverUrl = updates.cover_url;
      if (updates.destination && !updates.cover_url) {
        resolvedCoverUrl = resolveDestinationImageUri(updates.destination.trim());
      } else if (updates.cover_url) {
        if (isLocalMediaUri(updates.cover_url)) {
          const uploadRes = await uploadMedia({
            uri: updates.cover_url,
            bucket: CANONICAL_BUCKETS.TRAVEL_PHOTOS,
            userId: currentUserId,
            prefix: 'trip',
          });
          if (uploadRes.success && uploadRes.url) {
            resolvedCoverUrl = uploadRes.url;
          }
        }
      }

      const { data, error } = await supabase
        .from('trips')
        .update(dbUpdates)
        .eq('id', tripId)
        .eq('user_id', currentUserId)
        .select()
        .single();

      if (error) {
        console.warn('Error updating Supabase trip:', error);
        const isRls = error.code === '42501' ||
          error.message?.toLowerCase().includes('row-level security') ||
          error.message?.toLowerCase().includes('policy');

        if (isRls) {
          return {
            success: false,
            error: 'Identity verification is required to update trips on MaybeWe.',
            isVerificationRequired: true,
          };
        }

        if (error.code === '23514' || error.message?.includes('chk_trip_dates')) {
          return {
            success: false,
            error: 'Return date must be on or after departure date.',
            isConstraintViolation: true,
          };
        }

        return { success: false, error: error.message || 'Could not update trip on server.' };
      }

      if (data) {
        const normalized = normalizeTrip({
          ...data,
          ...(resolvedCoverUrl ? { cover_url: resolvedCoverUrl, cover_image: resolvedCoverUrl } : {}),
        });
        // Update user-scoped cache
        try {
          const list = await getUserTrips(currentUserId);
          const updatedList = list.map((t) => (t.id === tripId ? normalized : t));
          await AsyncStorage.setItem(USER_TRIPS_STORAGE_PREFIX + currentUserId, JSON.stringify(updatedList));
        } catch {}
        return { success: true, trip: normalized };
      }
    } catch (err) {
      console.warn('Exception updating trip in Supabase:', err);
      return { success: false, error: err.message || 'Server connection error.' };
    }
  }

  // Offline / Demo fallback
  try {
    const list = await getUserTrips(currentUserId);
    const updatedList = list.map((t) => {
      if (t.id === tripId) {
        return normalizeTrip({ ...t, ...updates });
      }
      return t;
    });
    await AsyncStorage.setItem(USER_TRIPS_STORAGE_PREFIX + currentUserId, JSON.stringify(updatedList));
    const updated = updatedList.find((t) => t.id === tripId);
    return { success: true, trip: updated };
  } catch (err) {
    return { success: false, error: 'Failed to update local trip storage.' };
  }
}

/**
 * Delete a trip.
 * Enforces ownership, deletes from Supabase (triggering cascade cleanup of trip_days & saved_trips,
 * and SET NULL on matches/reviews), and cleans up local itinerary, packing, and notes storage.
 */
export async function deleteTrip(tripId, currentUserId) {
  if (!tripId || !currentUserId) {
    return { success: false, error: 'Trip identifier and user authorization required.' };
  }

  if (isSupabaseConfigured) {
    if (!isValidUUID(tripId)) {
      return { success: false, error: 'Invalid trip ID format.' };
    }
    if (!isValidUUID(currentUserId)) {
      return { success: false, error: 'Invalid user account identifier.' };
    }

    try {
      const { error } = await supabase
        .from('trips')
        .delete()
        .eq('id', tripId)
        .eq('user_id', currentUserId);

      if (error) {
        console.warn('Supabase trip delete error:', error);
        return { success: false, error: error.message || 'Could not delete trip from server.' };
      }
    } catch (err) {
      console.warn('Supabase trip delete exception:', err);
      return { success: false, error: err.message || 'Server connection error during deletion.' };
    }
  }

  // Clean up user-scoped cache
  try {
    const list = await getUserTrips(currentUserId);
    const updated = list.filter((t) => t.id !== tripId);
    await AsyncStorage.setItem(USER_TRIPS_STORAGE_PREFIX + currentUserId, JSON.stringify(updated));
  } catch {}

  // Clean up associated local itinerary, packing, and notes storage
  try {
    await AsyncStorage.removeItem(ITINERARY_STORAGE_PREFIX + tripId);
    await AsyncStorage.removeItem(PACKING_STORAGE_PREFIX + tripId);
    await AsyncStorage.removeItem(NOTES_STORAGE_PREFIX + tripId);
  } catch {}

  return { success: true };
}

/**
 * Cancel a trip (status change, NOT deletion).
 * Updates status to 'cancelled', records cancellation reason,
 * notifies all actual trip members, posts cancellation to group chat,
 * and preserves group chat and historical records.
 */
export async function cancelTrip(tripId, currentUserId, reason = '', hostInfo = {}) {
  if (!tripId || !currentUserId) {
    return { success: false, error: 'Trip identifier and user authorization required.' };
  }
  if (!reason || !reason.trim()) {
    return { success: false, error: 'A cancellation reason is required.' };
  }

  const cancelledAt = new Date().toISOString();
  const cleanReason = reason.trim();

  // 1. Supabase update if configured
  if (isSupabaseConfigured && isValidUUID(tripId) && isValidUUID(currentUserId)) {
    try {
      const { data: currentData } = await supabase
        .from('trips')
        .select('looking_for')
        .eq('id', tripId)
        .eq('user_id', currentUserId)
        .maybeSingle();

      const baseLookingFor = currentData?.looking_for || '';
      const updatedLookingFor = `[Cancelled: ${cleanReason}] ${baseLookingFor}`.trim();

      const { error: updErr } = await supabase
        .from('trips')
        .update({
          status: 'cancelled',
          looking_for: updatedLookingFor,
          updated_at: cancelledAt,
        })
        .eq('id', tripId)
        .eq('user_id', currentUserId);

      if (updErr) {
        console.warn('Supabase cancel trip error:', updErr);
      }
    } catch (err) {
      console.warn('Supabase cancel trip exception:', err);
    }
  }

  // 2. Update user trips storage & local cache
  try {
    const list = await getUserTrips(currentUserId);
    const updatedList = list.map((t) => {
      if (t.id === tripId) {
        return {
          ...t,
          status: 'cancelled',
          cancellation_reason: cleanReason,
          cancelled_at: cancelledAt,
        };
      }
      return t;
    });
    await AsyncStorage.setItem(USER_TRIPS_STORAGE_PREFIX + currentUserId, JSON.stringify(updatedList));
  } catch (err) {
    console.warn('Local storage cancel error:', err);
  }

  // 3. Notify trip members and post cancellation notice to trip group chat
  try {
    const members = await getTripMembers(tripId);
    for (const member of members) {
      if (member.user_id && member.user_id !== currentUserId) {
        await notifyTripCancelled({
          recipientId: member.user_id,
          hostId: currentUserId,
          hostName: hostInfo.name || hostInfo.full_name || 'Trip Host',
          tripId,
          tripTitle: hostInfo.tripTitle || hostInfo.title || 'Trip',
          reason: cleanReason,
        });
      }
    }

    // Post cancellation notice to group chat
    const chatGroup = await getTripChatGroup(tripId);
    if (chatGroup?.id) {
      // Send a system message in the trip chat group
      try {
        const { sendChatMessage } = await import('./groupChat.js');
        await sendChatMessage({
          groupId: chatGroup.id,
          senderId: currentUserId,
          senderName: hostInfo.name || 'Trip Host',
          content: `⚠️ TRIP CANCELLED: The host has cancelled this trip.\nReason: ${cleanReason}`,
          messageType: 'system',
        });
      } catch {}
    }
  } catch (err) {
    console.warn('Trip cancellation member notification warning:', err);
  }

  return { success: true, status: 'cancelled', cancellation_reason: cleanReason, cancelled_at: cancelledAt };
}

/**
 * Request to join a trip.
 * Stores the join request and notifies the trip admin.
 */
export async function requestToJoinTrip(trip, user, note = '') {
  if (!trip?.id || !user?.id) {
    return { success: false, error: 'Trip and traveler details required.' };
  }

  let hostId = trip.user_id;
  let tripTitle = trip.title || trip.destination;
  let tripDestination = trip.destination || '';

  // Resolve host ID from actual Supabase trip record if missing
  if (!hostId && isSupabaseConfigured && isValidUUID(trip.id)) {
    try {
      const { data: dbTrip } = await supabase
        .from('trips')
        .select('user_id, destination, status, is_public')
        .eq('id', trip.id)
        .maybeSingle();
      if (dbTrip) {
        if (dbTrip.status !== 'active' || dbTrip.is_public === false) {
          return { success: false, error: 'This trip is no longer accepting join requests.' };
        }
        hostId = dbTrip.user_id;
        tripDestination = tripDestination || dbTrip.destination || '';
        tripTitle = tripTitle || dbTrip.destination || 'Trip';
      }
    } catch {}
  }

  if (!hostId) {
    return { success: false, error: 'Could not resolve trip host.' };
  }

  if (hostId === user.id) {
    return { success: false, error: 'You are the host of this trip.' };
  }

  const requesterName = user.name || user.full_name || user.username || 'Traveler';
  const requestId = `req-${trip.id}-${user.id}`;
  const requestObj = {
    id: requestId,
    trip_id: trip.id,
    trip_title: tripTitle,
    trip_destination: tripDestination,
    user_id: user.id,
    user_name: requesterName,
    user_avatar: user.avatar_url || user.avatar || null,
    user_verification_status: user.verification_status || 'not_started',
    note: note.trim(),
    status: 'pending',
    created_at: new Date().toISOString(),
  };

  let persistedMatchId = null;

  // 1. Supabase matches record if configured
  if (isSupabaseConfigured && isValidUUID(trip.id) && isValidUUID(user.id) && isValidUUID(hostId)) {
    try {
      // Check for existing match row on this trip (avoids 42P10 expression-index upsert error)
      const { data: existingMatch, error: checkErr } = await supabase
        .from('matches')
        .select('id, status')
        .eq('trip_id', trip.id)
        .or(`and(user_a_id.eq.${user.id},user_b_id.eq.${hostId}),and(user_a_id.eq.${hostId},user_b_id.eq.${user.id})`)
        .maybeSingle();

      if (checkErr) {
        return { success: false, error: checkErr.message || 'Could not verify existing request.' };
      }

      if (existingMatch) {
        if (existingMatch.status === 'pending') {
          return {
            success: false,
            isDuplicate: true,
            error: 'Your request to join this trip is already pending host approval.',
          };
        }
        if (existingMatch.status === 'accepted') {
          return {
            success: false,
            isDuplicate: true,
            error: 'You are already a member of this trip.',
          };
        }
        // Previously declined -> re-request via secure resubmit_trip_join_request RPC
        let resubmittedId = null;
        if (typeof supabase.rpc === 'function') {
          const { data: rpcRes, error: rpcErr } = await supabase.rpc('resubmit_trip_join_request', {
            p_trip_id: trip.id,
          });
          if (!rpcErr && rpcRes?.success) {
            resubmittedId = rpcRes.id || existingMatch.id;
          } else if (rpcErr) {
            const msg = String(rpcErr.message || '').toLowerCase();
            const isMissingRpc =
              rpcErr.code === '42883' ||
              rpcErr.code === 'PGRST202' ||
              msg.includes('could not find the function') ||
              msg.includes('does not exist');
            if (!isMissingRpc) {
              return { success: false, error: rpcErr.message || 'Could not resubmit join request.' };
            }
          }
        }

        if (!resubmittedId) {
          const { data: updatedMatch, error: updateErr } = await supabase
            .from('matches')
            .update({ status: 'pending' })
            .eq('id', existingMatch.id)
            .select('id')
            .single();

          if (updateErr) {
            return { success: false, error: updateErr.message || 'Could not resubmit join request.' };
          }
          resubmittedId = updatedMatch?.id || existingMatch.id;
        }
        persistedMatchId = resubmittedId;
      } else {
        const { data: insertedMatch, error: insertErr } = await supabase
          .from('matches')
          .insert([
            {
              user_a_id: user.id,
              user_b_id: hostId,
              trip_id: trip.id,
              status: 'pending',
            },
          ])
          .select('id')
          .single();

        if (insertErr) {
          return { success: false, error: insertErr.message || 'Could not submit join request.' };
        }
        persistedMatchId = insertedMatch?.id || null;
      }
    } catch (err) {
      console.warn('Supabase match insert error:', err);
      return { success: false, error: err?.message || 'Network error submitting join request.' };
    }
  }

  // 2. Local storage for trip requests (with duplicate protection)
  try {
    const raw = await AsyncStorage.getItem(TRIP_REQUESTS_PREFIX + trip.id);
    const existing = raw ? JSON.parse(raw) : [];
    const existingLocal = existing.find((r) => r.user_id === user.id);
    if (!isSupabaseConfigured && existingLocal && existingLocal.status === 'pending') {
      return {
        success: false,
        isDuplicate: true,
        error: 'Your request to join this trip is already pending host approval.',
      };
    }
    const filtered = existing.filter((r) => r.user_id !== user.id);
    filtered.push({ ...requestObj, match_id: persistedMatchId });
    await AsyncStorage.setItem(TRIP_REQUESTS_PREFIX + trip.id, JSON.stringify(filtered));

    // Also update user's requested trips
    const uRaw = await AsyncStorage.getItem(USER_REQUESTED_TRIPS_PREFIX + user.id);
    const uExisting = uRaw ? JSON.parse(uRaw) : [];
    const uFiltered = uExisting.filter((id) => id !== trip.id);
    uFiltered.push(trip.id);
    await AsyncStorage.setItem(USER_REQUESTED_TRIPS_PREFIX + user.id, JSON.stringify(uFiltered));
  } catch (err) {
    console.warn('Local storage request error:', err);
  }

  // 3. Notify host through persistent notification system (only after request succeeded)
  let notificationSent = false;
  let notificationError = null;
  try {
    const notifRes = await notifyTripJoinRequest({
      recipientId: hostId,
      requesterId: user.id,
      requesterName,
      tripId: trip.id,
      tripTitle,
      destination: tripDestination,
      matchId: persistedMatchId,
    });
    notificationSent = Boolean(notifRes?.success);
    if (!notificationSent) {
      notificationError = notifRes?.error || 'Host notification could not be delivered.';
    }
  } catch (err) {
    notificationError = err?.message || 'Host notification could not be delivered.';
    console.warn('Notification warning:', err);
  }

  return {
    success: true,
    notificationSent,
    notificationError,
    request: { ...requestObj, match_id: persistedMatchId },
  };
}

/**
 * Safely retry ONLY the host join-request notification without duplicating the match row.
 */
export async function retryTripJoinNotification(trip, user, matchId = null) {
  if (!trip?.id || !user?.id) {
    return { success: false, error: 'Trip and traveler details required.' };
  }
  const hostId = trip.user_id;
  if (!hostId) {
    return { success: false, error: 'Trip host not found.' };
  }
  const requesterName = user.name || user.full_name || user.username || 'Traveler';
  const res = await notifyTripJoinRequest({
    recipientId: hostId,
    requesterId: user.id,
    requesterName,
    tripId: trip.id,
    tripTitle: trip.title || trip.destination,
    destination: trip.destination || '',
    matchId,
  });
  return {
    success: Boolean(res?.success),
    isDuplicate: Boolean(res?.isDuplicate),
    error: res?.success ? null : (res?.error || 'Could not deliver notification.'),
  };
}

/**
 * Accept or reject a trip join request.
 * When accepted:
 * - Updates join request status to 'accepted'
 * - Adds user to trip members
 * - Automatically adds user to the trip group chat
 * - Updates available spots
 * - Notifies applicant
 */
export async function respondToTripJoinRequest(trip, requesterId, decision, hostUser) {
  if (!trip?.id || !requesterId || !hostUser?.id) {
    return { success: false, error: 'Invalid parameters for join request response.' };
  }
  if (trip.user_id !== hostUser.id) {
    return { success: false, error: 'Unauthorized: Only the trip host can approve or decline requests.' };
  }

  const isAccept = decision === 'accept';
  const newStatus = isAccept ? 'accepted' : 'rejected';

  // Read cached requester info for local cache sync after DB commit
  let requesterInfo = null;
  let existingLocalRequests = [];
  try {
    const raw = await AsyncStorage.getItem(TRIP_REQUESTS_PREFIX + trip.id);
    existingLocalRequests = raw ? JSON.parse(raw) : [];
    requesterInfo = existingLocalRequests.find((r) => r.user_id === requesterId) || null;
  } catch {}

  let usedAtomicRpc = false;

  // 1. Supabase Atomic RPC first (single transaction for matches + chat_groups + chat_group_members + notification)
  if (isSupabaseConfigured && isValidUUID(trip.id) && isValidUUID(requesterId) && isValidUUID(hostUser.id)) {
    let rpcAvailable = typeof supabase.rpc === 'function';
    if (rpcAvailable) {
      try {
        const { data: rpcData, error: rpcErr } = await supabase.rpc('accept_or_decline_trip_join_request', {
          p_trip_id: trip.id,
          p_requester_id: requesterId,
          p_decision: isAccept ? 'accept' : 'decline',
        });

        if (!rpcErr && rpcData?.success) {
          usedAtomicRpc = true;
        } else if (rpcErr) {
          const msg = String(rpcErr.message || '').toLowerCase();
          const isMissingRpc =
            rpcErr.code === '42883' ||
            rpcErr.code === 'PGRST202' ||
            msg.includes('could not find the function') ||
            msg.includes('does not exist');
          if (!isMissingRpc) {
            return { success: false, error: rpcErr.message || 'Could not process join request.' };
          }
          rpcAvailable = false;
        }
      } catch {
        rpcAvailable = false;
      }
    }

    // 1b. Compensated fallback when Migration 31 RPC is not yet deployed
    if (!usedAtomicRpc && !rpcAvailable) {
      try {
        const { error: updateErr } = await supabase
          .from('matches')
          .update({ status: isAccept ? 'accepted' : 'declined' })
          .eq('trip_id', trip.id)
          .eq('user_a_id', requesterId)
          .eq('user_b_id', hostUser.id);

        if (updateErr) {
          return { success: false, error: updateErr.message || 'Could not update request status.' };
        }

        if (isAccept) {
          const chatRes = await addUserToTripChat(trip.id, requesterId, {
            name: requesterInfo?.user_name || 'Traveler',
            avatar_url: requesterInfo?.user_avatar || null,
            host_id: hostUser.id,
            trip_title: trip.title || trip.destination,
            destination: trip.destination,
          });

          if (!chatRes || !chatRes.success) {
            // Rollback compensation: revert match status back to pending so state never lies
            try {
              await supabase
                .from('matches')
                .update({ status: 'pending' })
                .eq('trip_id', trip.id)
                .eq('user_a_id', requesterId)
                .eq('user_b_id', hostUser.id);
            } catch {}
            return {
              success: false,
              rolledBack: true,
              error: chatRes?.error || 'Could not add traveler to the trip group chat. Request remains pending.',
            };
          }
        }
      } catch (err) {
        console.warn('Supabase match update error:', err);
        return { success: false, error: err?.message || 'Network error updating request.' };
      }
    }
  } else if (isAccept) {
    // Offline / non-UUID demo mode
    const chatRes = await addUserToTripChat(trip.id, requesterId, {
      name: requesterInfo?.user_name || 'Traveler',
      avatar_url: requesterInfo?.user_avatar || null,
    });
    if (!chatRes || !chatRes.success) {
      return { success: false, error: chatRes?.error || 'Could not add traveler to group chat.' };
    }
  }

  // 2. Sync local caches ONLY AFTER database & group chat succeeded
  try {
    const updatedRequests = existingLocalRequests.map((r) =>
      r.user_id === requesterId ? { ...r, status: newStatus } : r
    );
    await AsyncStorage.setItem(TRIP_REQUESTS_PREFIX + trip.id, JSON.stringify(updatedRequests));

    if (isAccept) {
      const mRaw = await AsyncStorage.getItem(TRIP_MEMBERS_PREFIX + trip.id);
      const members = mRaw ? JSON.parse(mRaw) : [];
      if (!members.some((m) => m.user_id === requesterId)) {
        members.push({
          user_id: requesterId,
          name: requesterInfo?.user_name || 'Traveler',
          avatar_url: requesterInfo?.user_avatar || null,
          role: 'member',
          joined_at: new Date().toISOString(),
        });
        await AsyncStorage.setItem(TRIP_MEMBERS_PREFIX + trip.id, JSON.stringify(members));
      }

      const uRaw = await AsyncStorage.getItem(USER_JOINED_TRIPS_PREFIX + requesterId);
      const uJoined = uRaw ? JSON.parse(uRaw) : [];
      if (!uJoined.includes(trip.id)) {
        uJoined.push(trip.id);
        await AsyncStorage.setItem(USER_JOINED_TRIPS_PREFIX + requesterId, JSON.stringify(uJoined));
      }

      // If atomic RPC wasn't used, send acceptance notification via client helper
      if (!usedAtomicRpc) {
        await notifyTripJoinAccepted({
          recipientId: requesterId,
          hostId: hostUser.id,
          hostName: hostUser.name || hostUser.full_name || 'Host',
          tripId: trip.id,
          tripTitle: trip.title || trip.destination,
          destination: trip.destination,
        });
      }
    }
  } catch (err) {
    console.warn('Local cache sync error:', err);
  }

  return { success: true, status: newStatus };
}

/**
 * Retrieve members for a trip (authoritative Supabase accepted matches when online; local cache fallback offline).
 */
export async function getTripMembers(tripId) {
  if (!tripId) return [];
  const merged = [];
  const seen = new Set();

  if (isSupabaseConfigured && isValidUUID(tripId)) {
    try {
      const { data, error } = await supabase
        .from('matches')
        .select('id, user_a_id, created_at, requester:user_a_id(id, name, avatar_url, verification_status)')
        .eq('trip_id', tripId)
        .eq('status', 'accepted');
      if (!error && Array.isArray(data)) {
        data.forEach((m) => {
          if (m.user_a_id && !seen.has(m.user_a_id)) {
            seen.add(m.user_a_id);
            merged.push({
              user_id: m.user_a_id,
              name: m.requester?.name || 'Traveler',
              avatar_url: m.requester?.avatar_url || null,
              verification_status: m.requester?.verification_status || null,
              is_verified: m.requester?.verification_status === 'verified',
              role: 'member',
              joined_at: m.created_at,
            });
          }
        });
        try {
          await AsyncStorage.setItem(TRIP_MEMBERS_PREFIX + tripId, JSON.stringify(merged));
        } catch {}
        return merged;
      }
    } catch {}
  }

  try {
    const raw = await AsyncStorage.getItem(TRIP_MEMBERS_PREFIX + tripId);
    if (raw) {
      const localList = JSON.parse(raw);
      if (Array.isArray(localList)) {
        localList.forEach((m) => {
          if (m.user_id && !seen.has(m.user_id)) {
            seen.add(m.user_id);
            merged.push({
              ...m,
              is_verified: Boolean(m.is_verified || m.verification_status === 'verified'),
            });
          }
        });
      }
    }
  } catch {}
  return merged;
}

/**
 * Retrieve join requests for a trip (from Supabase matches + local cache).
 */
export async function getTripJoinRequests(tripId) {
  if (!tripId) return [];
  const merged = [];
  const seen = new Set();

  if (isSupabaseConfigured && isValidUUID(tripId)) {
    try {
      const { data, error } = await supabase
        .from('matches')
        .select('id, user_a_id, status, created_at, requester:user_a_id(id, name, avatar_url, verification_status)')
        .eq('trip_id', tripId)
        .order('created_at', { ascending: false });

      if (!error && Array.isArray(data)) {
        data.forEach((m) => {
          if (m.user_a_id && !seen.has(m.user_a_id)) {
            seen.add(m.user_a_id);
            merged.push({
              id: m.id,
              trip_id: tripId,
              user_id: m.user_a_id,
              user_name: m.requester?.name || 'Traveler',
              user_avatar: m.requester?.avatar_url || null,
              user_verification_status: m.requester?.verification_status || 'not_started',
              status: m.status === 'declined' ? 'rejected' : m.status,
              created_at: m.created_at,
            });
          }
        });
      }
    } catch {}
  }

  try {
    const raw = await AsyncStorage.getItem(TRIP_REQUESTS_PREFIX + tripId);
    if (raw) {
      const localList = JSON.parse(raw);
      if (Array.isArray(localList)) {
        localList.forEach((r) => {
          if (r.user_id && !seen.has(r.user_id)) {
            seen.add(r.user_id);
            merged.push(r);
          }
        });
      }
    }
  } catch {}
  return merged;
}

/**
 * Retrieve IDs of trips joined by a user (Supabase accepted matches + local cache).
 */
export async function getUserJoinedTrips(userId) {
  if (!userId) return [];
  const set = new Set();

  if (isSupabaseConfigured && isValidUUID(userId)) {
    try {
      const { data, error } = await supabase
        .from('matches')
        .select('trip_id')
        .eq('user_a_id', userId)
        .eq('status', 'accepted')
        .not('trip_id', 'is', null);
      if (!error && Array.isArray(data)) {
        data.forEach((m) => m.trip_id && set.add(m.trip_id));
      }
    } catch {}
  }

  try {
    const raw = await AsyncStorage.getItem(USER_JOINED_TRIPS_PREFIX + userId);
    const local = raw ? JSON.parse(raw) : [];
    if (Array.isArray(local)) local.forEach((id) => set.add(id));
  } catch {}
  return [...set];
}

/**
 * Retrieve IDs of trips requested by a user (Supabase pending matches + local cache).
 */
export async function getUserPendingRequests(userId) {
  if (!userId) return [];
  const set = new Set();

  if (isSupabaseConfigured && isValidUUID(userId)) {
    try {
      const { data, error } = await supabase
        .from('matches')
        .select('trip_id')
        .eq('user_a_id', userId)
        .eq('status', 'pending')
        .not('trip_id', 'is', null);
      if (!error && Array.isArray(data)) {
        data.forEach((m) => m.trip_id && set.add(m.trip_id));
      }
    } catch {}
  }

  try {
    const raw = await AsyncStorage.getItem(USER_REQUESTED_TRIPS_PREFIX + userId);
    const local = raw ? JSON.parse(raw) : [];
    if (Array.isArray(local)) local.forEach((id) => set.add(id));
  } catch {}
  return [...set];
}

/**
 * Retrieve IDs of trips where the user's join request was declined in Supabase.
 */
export async function getUserDeclinedRequests(userId) {
  if (!userId) return [];
  const set = new Set();

  if (isSupabaseConfigured && isValidUUID(userId)) {
    try {
      const { data, error } = await supabase
        .from('matches')
        .select('trip_id')
        .eq('user_a_id', userId)
        .eq('status', 'declined')
        .not('trip_id', 'is', null);
      if (!error && Array.isArray(data)) {
        data.forEach((m) => m.trip_id && set.add(m.trip_id));
      }
    } catch {}
  }

  return [...set];
}

/**
 * PLANNING INTELLIGENCE:
 * 1. Detect overlapping activities
 * 2. Detect impossible or suspicious scheduling (end <= start)
 * 3. Warn about excessive activities in one day (> 5)
 */
export function analyzeDaySchedule(activities = []) {
  const issues = [];
  const overlaps = [];

  // Check count
  if (activities.length > 5) {
    issues.push({
      id: 'issue-excessive',
      type: 'warning',
      title: 'Dense Schedule',
      message: `${activities.length} activities scheduled today. We recommend pacing yourself with at least 1 free-time block.`,
    });
  }

  // Sort by start_time if available
  const timed = activities.filter((a) => a.start_time && a.end_time);

  for (let i = 0; i < timed.length; i++) {
    const a1 = timed[i];
    const [h1Start, m1Start] = (a1.start_time || '00:00').split(':').map(Number);
    const [h1End, m1End] = (a1.end_time || '00:00').split(':').map(Number);
    const startMins1 = h1Start * 60 + m1Start;
    const endMins1 = h1End * 60 + m1End;

    // Impossible timing: end before start
    if (endMins1 <= startMins1) {
      issues.push({
        id: `issue-timing-${a1.id}`,
        type: 'danger',
        activityId: a1.id,
        title: 'Suspicious Duration',
        message: `"${a1.title}" has an end time before or equal to start time (${a1.start_time} - ${a1.end_time}).`,
      });
    }

    // Overlap comparison against subsequent activities
    for (let j = i + 1; j < timed.length; j++) {
      const a2 = timed[j];
      const [h2Start, m2Start] = (a2.start_time || '00:00').split(':').map(Number);
      const [h2End, m2End] = (a2.end_time || '00:00').split(':').map(Number);
      const startMins2 = h2Start * 60 + m2Start;
      const endMins2 = h2End * 60 + m2End;

      // Overlap condition: start1 < end2 AND start2 < end1
      if (startMins1 < endMins2 && startMins2 < endMins1) {
        overlaps.push({ a1Id: a1.id, a2Id: a2.id });
        issues.push({
          id: `issue-overlap-${a1.id}-${a2.id}`,
          type: 'danger',
          title: 'Schedule Conflict',
          message: `Overlap detected between "${a1.title}" (${a1.start_time}) and "${a2.title}" (${a2.start_time}).`,
        });
      }
    }
  }

  return {
    hasIssues: issues.length > 0,
    issues,
    overlaps,
  };
}

/**
 * PLANNING INTELLIGENCE:
 * Suggest empty-day or light-day activities based on trip destination and style
 */
export function suggestEmptyDayPlaces(destination, existingActivityPlaceIds = []) {
  const destNorm = (destination || '').toLowerCase();
  const pool = PLACES_DATA.filter((p) => {
    const pDest = (p.destination || '').toLowerCase();
    const isMatching = pDest.includes(destNorm) || destNorm.includes(pDest);
    const notScheduled = !existingActivityPlaceIds.includes(p.id);
    return isMatching && notScheduled;
  });

  return pool.sort((a, b) => (b.rating || 0) - (a.rating || 0)).slice(0, 4);
}

/**
 * Detect free-time blocks in a day's schedule
 */
export function detectFreeTimeBlocks(activities = []) {
  const activeSlots = new Set((activities || []).map((a) => a.time_slot || 'morning'));
  return TIME_SLOTS.filter((slot) => !activeSlots.has(slot.id));
}

// ============================================================================
// PACKING CHECKLIST MANAGEMENT
// ============================================================================

export function getDefaultPackingList(destination = '', travelStyle = '', weatherAdvice = null) {
  const destLower = (destination || '').toLowerCase();
  const isMountain = destLower.includes('manali') || destLower.includes('kashmir') || destLower.includes('ladakh') || destLower.includes('shimla') || destLower.includes('ooty') || destLower.includes('munnar');
  const isBeach = destLower.includes('goa') || destLower.includes('andaman') || destLower.includes('kerala') || destLower.includes('pondicherry') || destLower.includes('beach');
  const isTrek = (travelStyle || '').toLowerCase().includes('trek') || (travelStyle || '').toLowerCase().includes('adventure');

  const items = [
    // Documents
    { id: 'p-doc-1', category: 'documents', item_name: 'Aadhaar / Govt Photo ID / Passport', is_essential: true },
    { id: 'p-doc-2', category: 'documents', item_name: 'Train / Flight E-Tickets & Hotel Confirmations', is_essential: true },
    { id: 'p-doc-3', category: 'documents', item_name: 'Emergency contacts & travel insurance card', is_essential: false },

    // Electronics
    { id: 'p-elec-1', category: 'electronics', item_name: 'Fast Phone Charger & Type-C/Lightning cables', is_essential: true },
    { id: 'p-elec-2', category: 'electronics', item_name: '10,000–20,000 mAh Power Bank', is_essential: true },
    { id: 'p-elec-3', category: 'electronics', item_name: 'Noise-canceling earphones or AirPods', is_essential: false },

    // Medicines & Safety
    { id: 'p-med-1', category: 'medicines_safety', item_name: 'Basic first-aid kit & band-aids', is_essential: true },
    { id: 'p-med-2', category: 'medicines_safety', item_name: 'ORS / Electrolyte sachets & motion sickness tablets', is_essential: true },
    { id: 'p-med-3', category: 'medicines_safety', item_name: 'Hand sanitizer & disinfectant wipes', is_essential: false },

    // Personal Care
    { id: 'p-care-1', category: 'personal_care', item_name: 'Toothbrush, paste & biodegradable travel soap', is_essential: true },
    { id: 'p-care-2', category: 'personal_care', item_name: 'Broad spectrum Sunscreen (SPF 50+)', is_essential: true },
    { id: 'p-care-3', category: 'personal_care', item_name: 'Mosquito repellent spray/roll-on', is_essential: false },
  ];

  // Clothing & Activity Specific
  if (isMountain) {
    items.push(
      { id: 'p-cloth-m1', category: 'clothing', item_name: 'Thermal base layers & thermal socks', is_essential: true },
      { id: 'p-cloth-m2', category: 'clothing', item_name: 'Fleece jacket or down windcheater', is_essential: true },
      { id: 'p-cloth-m3', category: 'clothing', item_name: 'Water-resistant trekking pants', is_essential: false },
      { id: 'p-act-m1', category: 'activity_specific', item_name: 'High-grip hiking boots & woolen beanie', is_essential: true },
      { id: 'p-act-m2', category: 'activity_specific', item_name: 'UV polarized sunglasses & cold-cream balm', is_essential: false }
    );
  } else if (isBeach) {
    items.push(
      { id: 'p-cloth-b1', category: 'clothing', item_name: 'Breathable linen shirts & cotton t-shirts', is_essential: true },
      { id: 'p-cloth-b2', category: 'clothing', item_name: 'Quick-dry shorts & swimwear', is_essential: true },
      { id: 'p-cloth-b3', category: 'clothing', item_name: 'Light cotton shrug or summer hat', is_essential: false },
      { id: 'p-act-b1', category: 'activity_specific', item_name: 'Waterproof phone pouch for beach & boat rides', is_essential: true },
      { id: 'p-act-b2', category: 'activity_specific', item_name: 'Comfortable slip-on flip-flops', is_essential: true }
    );
  } else {
    items.push(
      { id: 'p-cloth-c1', category: 'clothing', item_name: 'Comfortable casual breathable cotton shirts & pants', is_essential: true },
      { id: 'p-cloth-c2', category: 'clothing', item_name: 'Modest wear suitable for heritage temples & monuments', is_essential: true },
      { id: 'p-act-c1', category: 'activity_specific', item_name: 'Cushioned walking sneakers for city tours', is_essential: true }
    );
  }

  // Weather-informed additions
  if (weatherAdvice?.rainChance > 30) {
    items.push({ id: 'p-wet-1', category: 'medicines_safety', item_name: 'Compact travel umbrella or lightweight raincoat', is_essential: true });
  }

  return items;
}

/**
 * Calculate distance in km between two GPS coordinates using Haversine formula
 */
export function calculateCoordinatesDistanceKm(lat1, lon1, lat2, lon2) {
  if (lat1 == null || lon1 == null || lat2 == null || lon2 == null) return null;
  const R = 6371; // Radius of the Earth in km
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const d = R * c;
  return Math.round(d * 10) / 10; // Round to 1 decimal
}

/**
 * Estimate travel time in minutes based on distance in km (realistic Indian road speed: 25-35 km/h)
 */
export function estimateTravelTimeMinutes(distanceKm) {
  if (distanceKm == null || distanceKm <= 0) return null;
  // Assume ~30 km/h average speed in tourist/city traffic plus 5 min buffer
  const mins = Math.round((distanceKm / 30) * 60) + 5;
  return Math.max(10, mins);
}

export async function loadPackingList(trip) {
  if (!trip?.id) return [];
  try {
    const raw = await AsyncStorage.getItem(PACKING_STORAGE_PREFIX + trip.id);
    if (raw) return JSON.parse(raw);
  } catch {}
  const list = getDefaultPackingList(trip.destination);
  await savePackingList(trip.id, list);
  return list;
}

export async function savePackingList(tripId, items) {
  try {
    await AsyncStorage.setItem(PACKING_STORAGE_PREFIX + tripId, JSON.stringify(items));
  } catch {}
}

// ============================================================================
// TRIP NOTES MANAGEMENT
// ============================================================================

export async function loadTripNotes(tripId) {
  try {
    const notes = await AsyncStorage.getItem(NOTES_STORAGE_PREFIX + tripId);
    return notes || '';
  } catch {
    return '';
  }
}

export async function saveTripNotes(tripId, notes) {
  try {
    await AsyncStorage.setItem(NOTES_STORAGE_PREFIX + tripId, notes);
  } catch {}
}

// ============================================================================
// ITINERARY SHARING FORMATTER
// ============================================================================

export function formatItineraryForSharing(trip, day) {
  if (!trip) return '';
  const lines = [
    `✨ MAYBEWE ITINERARY: ${(trip.destination || 'TRIP').toUpperCase()}`,
    `📅 ${trip.date_from || trip.start_date || 'Upcoming'} – ${trip.date_to || trip.end_date || 'Return'}`,
  ];

  if (day) {
    lines.push(`\n📌 DAY ${day.day_number}: ${day.title}`);
    if (day.activities?.length > 0) {
      day.activities.forEach((act) => {
        lines.push(`• [${(act.time_slot || 'Plan').toUpperCase()}] ${act.title} (${act.start_time || ''} - ${act.end_time || ''}) ~ ₹${act.estimated_cost}`);
      });
    } else {
      lines.push('• Leisure day / Open exploration');
    }
  }

  lines.push('\nSent via MaybeWe — Curated Solo Traveler Companion');
  return lines.join('\n');
}

// ============================================================================
// SAVED / BOOKMARKED TRIPS (Section 13)
// ============================================================================

export async function getSavedTripIds(userId) {
  if (!userId) return [];

  if (isSupabaseConfigured && isValidUUID(userId)) {
    try {
      const { data, error } = await supabase
        .from('saved_trips')
        .select('trip_id')
        .eq('user_id', userId);

      if (!error && Array.isArray(data)) {
        return data.map((d) => d.trip_id);
      }
    } catch {}
  }

  try {
    const raw = await AsyncStorage.getItem(`${SAVED_TRIPS_STORAGE_KEY}_${userId}`);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export async function isTripSaved(tripId, userId) {
  if (!tripId || !userId) return false;
  const saved = await getSavedTripIds(userId);
  return saved.includes(tripId);
}

export async function toggleTripSave(tripId, userId) {
  if (!tripId || !userId) return { saved: false };

  if (isSupabaseConfigured && isValidUUID(userId) && isValidUUID(tripId)) {
    try {
      const { data: existing } = await supabase
        .from('saved_trips')
        .select('id')
        .eq('user_id', userId)
        .eq('trip_id', tripId)
        .maybeSingle();

      if (existing) {
        await supabase
          .from('saved_trips')
          .delete()
          .eq('user_id', userId)
          .eq('trip_id', tripId);
        return { saved: false };
      } else {
        await supabase
          .from('saved_trips')
          .insert([{ user_id: userId, trip_id: tripId }]);
        return { saved: true };
      }
    } catch (err) {
      console.warn('Error toggling saved trip in Supabase:', err);
    }
  }

  // Local storage fallback
  const current = await getSavedTripIds(userId);
  let updated;
  let isSavedNow;

  if (current.includes(tripId)) {
    updated = current.filter((id) => id !== tripId);
    isSavedNow = false;
  } else {
    updated = [tripId, ...current];
    isSavedNow = true;
  }

  try {
    await AsyncStorage.setItem(`${SAVED_TRIPS_STORAGE_KEY}_${userId}`, JSON.stringify(updated));
  } catch (e) {
    console.warn('Error persisting saved trips:', e);
  }

  return { saved: isSavedNow };
}

export async function getSavedTrips(userId) {
  if (!userId) return [];

  if (isSupabaseConfigured && isValidUUID(userId)) {
    try {
      const { data, error } = await supabase
        .from('saved_trips')
        .select('trip_id, trips(*)')
        .eq('user_id', userId);

      if (!error && Array.isArray(data)) {
        return data.map((d) => normalizeTrip(d.trips)).filter(Boolean);
      }
      return [];
    } catch (err) {
      console.warn('Error fetching saved trips from Supabase:', err);
    }
  }

  const savedIds = await getSavedTripIds(userId);
  const allTrips = await getUserTrips(userId);
  return allTrips.filter((t) => savedIds.includes(t.id));
}

/**
 * Parse upper capacity limit from group_size (e.g. "4 – 8" -> 8, "6" -> 6).
 * Returns null if capacity cannot be determined reliably.
 */
export function parseTripMaxCapacity(groupSize) {
  if (typeof groupSize === 'number') {
    return Number.isFinite(groupSize) && groupSize >= 1 ? Math.floor(groupSize) : null;
  }
  if (typeof groupSize !== 'string') return null;
  const trimmed = groupSize.trim();
  if (!trimmed) return null;
  const matches = trimmed.match(/\d+/g);
  if (!matches || matches.length === 0) return null;
  const nums = matches.map((n) => parseInt(n, 10)).filter((n) => !isNaN(n) && n >= 1);
  if (nums.length === 0) return null;
  return Math.max(...nums);
}

/**
 * Build deduplicated traveller roster: Trip Host (exactly once) + accepted members only.
 * Pending and declined requests are strictly excluded.
 */
export function buildTripTravellerRoster(trip, acceptedMembers = []) {
  const roster = [];
  const seen = new Set();

  const hostId = trip?.user_id || trip?.host?.id || null;
  if (hostId) {
    seen.add(hostId);
    roster.push({
      user_id: hostId,
      name: trip?.host?.name || trip?.user_name || 'Trip Host',
      avatar_url: trip?.host?.avatar || trip?.host?.avatar_url || null,
      is_verified: Boolean(
        trip?.host?.is_verified || trip?.host?.verification_status === 'verified'
      ),
      role: 'host',
      roleLabel: 'Trip Host',
    });
  }

  if (Array.isArray(acceptedMembers)) {
    acceptedMembers.forEach((m) => {
      if (!m || !m.user_id || seen.has(m.user_id)) return;
      if (m.status && m.status !== 'accepted') return;
      seen.add(m.user_id);
      roster.push({
        user_id: m.user_id,
        name: m.name || m.user_name || 'Traveler',
        avatar_url: m.avatar_url || m.user_avatar || null,
        is_verified: Boolean(m.is_verified || m.verification_status === 'verified'),
        role: 'member',
        roleLabel: 'Traveller',
        joined_at: m.joined_at || null,
      });
    });
  }

  return roster;
}

/**
 * Compute authoritative trip availability from trip.group_size and deduplicated roster.
 */
export function computeTripAvailability(trip, acceptedMembers = []) {
  const roster = buildTripTravellerRoster(trip, acceptedMembers);
  const joinedCount = roster.length;
  const maxCapacity = parseTripMaxCapacity(trip?.group_size);

  if (maxCapacity !== null) {
    const remainingSpots = Math.max(0, maxCapacity - joinedCount);
    const isFull = remainingSpots === 0;
    const fillRatio = maxCapacity > 0 ? Math.min(1, joinedCount / maxCapacity) : 0;
    return {
      roster,
      joinedCount,
      maxCapacity,
      remainingSpots,
      isFull,
      fillRatio,
      capacityLabel: `${joinedCount} / ${maxCapacity} joined`,
      availabilityLabel: isFull
        ? 'Trip Full'
        : `${remainingSpots} ${remainingSpots === 1 ? 'spot' : 'spots'} remaining`,
    };
  }

  return {
    roster,
    joinedCount,
    maxCapacity: null,
    remainingSpots: null,
    isFull: false,
    fillRatio: null,
    capacityLabel: `${joinedCount} ${joinedCount === 1 ? 'traveller' : 'travellers'} joined`,
    availabilityLabel: trip?.group_size
      ? `Group size: ${trip.group_size}`
      : 'Open group availability',
  };
}

/**
 * Calculate inclusive day count between date_from and date_to.
 */
export function getTripDaysCount(from, to) {
  if (!from || !to) return 2;
  try {
    const d1 = new Date(from);
    const d2 = new Date(to);
    const diff = Math.round((d2 - d1) / (1000 * 60 * 60 * 24)) + 1;
    return isNaN(diff) || diff < 1 ? 1 : diff;
  } catch {
    return 2;
  }
}
