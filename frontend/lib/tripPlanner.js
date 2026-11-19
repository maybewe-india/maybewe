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

const ITINERARY_STORAGE_PREFIX = '@maybewe_trip_itinerary_';
const PACKING_STORAGE_PREFIX = '@maybewe_trip_packing_';
const NOTES_STORAGE_PREFIX = '@maybewe_trip_notes_';
export const USER_TRIPS_STORAGE_PREFIX = '@maybewe_user_trips_';
const SAVED_TRIPS_STORAGE_KEY = '@maybewe_saved_trips_v1';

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

  return {
    ...rawTrip,
    id,
    user_id: rawTrip.user_id,
    destination,
    title,
    date_from: dateFrom,
    date_to: dateTo,
    start_date: dateFrom,
    end_date: dateTo,
    cover_url: cover,
    cover_image: cover,
    travel_style: rawTrip.travel_style || 'Culture & Food',
    looking_for: rawTrip.looking_for || '',
    status: rawTrip.status || 'active',
    is_public: rawTrip.is_public !== false,
    estimated_budget: rawTrip.estimated_budget != null ? Number(rawTrip.estimated_budget) : null,
    currency: rawTrip.currency || 'INR',
    days: Array.isArray(rawTrip.days) ? rawTrip.days : [],
    matched_count: rawTrip.matched_count || 0,
    created_at: rawTrip.created_at || new Date().toISOString(),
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
        .select('*')
        .eq('id', tripId)
        .maybeSingle();

      if (!error && data) {
        return normalizeTrip(data);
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
      const dbPayload = {
        user_id: currentUserId,
        destination,
        date_from: dateFrom,
        date_to: dateTo,
        travel_style: payload.travel_style || 'Culture & Food',
        looking_for: payload.looking_for || null,
        cover_url: coverUrl,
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
        const normalized = normalizeTrip(data);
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
  const demoTrip = normalizeTrip({
    id: `trip-local-${Date.now()}`,
    user_id: currentUserId,
    destination,
    date_from: dateFrom,
    date_to: dateTo,
    travel_style: payload.travel_style || 'Culture & Food',
    looking_for: payload.looking_for || '',
    cover_url: coverUrl,
    status: 'active',
    is_public: payload.is_public !== false,
    estimated_budget: payload.estimated_budget ? Number(payload.estimated_budget) : null,
    created_at: new Date().toISOString(),
  });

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
      if (updates.destination && !updates.cover_url) {
        dbUpdates.cover_url = resolveDestinationImageUri(updates.destination.trim());
      } else if (updates.cover_url) {
        if (isLocalMediaUri(updates.cover_url)) {
          const uploadRes = await uploadMedia({
            uri: updates.cover_url,
            bucket: CANONICAL_BUCKETS.TRAVEL_PHOTOS,
            userId: currentUserId,
            prefix: 'trip',
          });
          if (uploadRes.success && uploadRes.url) {
            dbUpdates.cover_url = uploadRes.url;
          } else {
            dbUpdates.cover_url = updates.cover_url;
          }
        } else {
          dbUpdates.cover_url = updates.cover_url;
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
        const normalized = normalizeTrip(data);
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

export function getDefaultPackingList(destination = '') {
  const destLower = (destination || '').toLowerCase();
  const isMountain = destLower.includes('manali') || destLower.includes('kashmir') || destLower.includes('ladakh') || destLower.includes('shimla');
  const isBeach = destLower.includes('goa') || destLower.includes('andaman') || destLower.includes('kerala') || destLower.includes('beach');

  const base = [
    { id: 'pack-1', text: 'Passport / Aadhaar & Govt Photo ID', checked: true },
    { id: 'pack-2', text: 'Flight / Train E-tickets & Boarding Passes', checked: true },
    { id: 'pack-3', text: 'Phone fast-charger & 20,000mAh Powerbank', checked: false },
    { id: 'pack-4', text: 'Emergency cash in INR notes', checked: false },
    { id: 'pack-5', text: 'Basic personal medical kit & electrolyte sachets', checked: false },
  ];

  if (isMountain) {
    base.push(
      { id: 'pack-m1', text: 'Thermal base layers & fleece pullover', checked: false },
      { id: 'pack-m2', text: 'Waterproof trekking boots with grip', checked: false },
      { id: 'pack-m3', text: 'UV polarized sunglasses & lip butter', checked: false }
    );
  } else if (isBeach) {
    base.push(
      { id: 'pack-b1', text: 'Reef-safe SPF 50+ mineral sunscreen', checked: false },
      { id: 'pack-b2', text: 'Breathable linen shirts & quick-dry shorts', checked: false },
      { id: 'pack-b3', text: 'Waterproof phone pouch for beach walks', checked: false }
    );
  } else {
    base.push(
      { id: 'pack-c1', text: 'Modest lightweight cottons for heritage temples', checked: false },
      { id: 'pack-c2', text: 'Comfortable slip-on walking footwear', checked: false }
    );
  }

  return base;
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
