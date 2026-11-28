// ============================================================================
// MaybeWe — Trip Planner Plus Service Layer
// Full Supabase-backed persistence with offline AsyncStorage caching
// Handles Itinerary, Suggestions, Budget, Expenses, Packing & Essentials
// ============================================================================

import AsyncStorage from './safeStorage.js';
import { supabase, isSupabaseConfigured, isValidUUID } from './supabaseClient.js';
import { PLACES_DATA } from '../data/placesData.js';

// Cache keys prefixes
const CACHE_PREFIX = '@maybewe_trip_planner_plus_';
const QUEUE_PREFIX = '@maybewe_trip_planner_sync_queue_';

/**
 * Cache helper to get cached data
 */
async function getCached(key) {
  try {
    const raw = await AsyncStorage.getItem(CACHE_PREFIX + key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

/**
 * Cache helper to save cached data
 */
async function setCached(key, data) {
  try {
    await AsyncStorage.setItem(CACHE_PREFIX + key, JSON.stringify(data));
  } catch {
    // Silent
  }
}

/**
 * Determine user role in trip: 'host' | 'member' | 'none'
 */
export async function getTripAccessRole(tripId, userId) {
  if (!tripId || !userId) return { role: 'none', isHost: false, isMember: false };

  // Check cache first for instant UI response
  const cacheKey = `role_${tripId}_${userId}`;
  const cached = await getCached(cacheKey);

  if (!isSupabaseConfigured || !isValidUUID(tripId) || !isValidUUID(userId)) {
    // Local / fallback mode
    return cached || { role: 'host', isHost: true, isMember: true };
  }

  try {
    // Check if host
    const { data: trip } = await supabase
      .from('trips')
      .select('user_id')
      .eq('id', tripId)
      .single();

    if (trip?.user_id === userId) {
      const res = { role: 'host', isHost: true, isMember: true };
      await setCached(cacheKey, res);
      return res;
    }

    // Check if accepted member
    const { data: match } = await supabase
      .from('matches')
      .select('id, status')
      .eq('trip_id', tripId)
      .eq('status', 'accepted')
      .or(`user_a_id.eq.${userId},user_b_id.eq.${userId}`)
      .limit(1);

    if (match && match.length > 0) {
      const res = { role: 'member', isHost: false, isMember: true };
      await setCached(cacheKey, res);
      return res;
    }

    const res = { role: 'none', isHost: false, isMember: false };
    await setCached(cacheKey, res);
    return res;
  } catch (err) {
    console.warn('getTripAccessRole error:', err);
    return cached || { role: 'none', isHost: false, isMember: false };
  }
}

// ============================================================================
// 1. ITINERARY DAYS & ACTIVITIES (SUPABASE PERSISTENCE)
// ============================================================================

/**
 * Load Itinerary Days with Activities from Supabase (or cached)
 */
export async function fetchTripItinerary(tripId, fallbackTrip = null) {
  if (!tripId) return [];
  const cacheKey = `itinerary_${tripId}`;
  const cachedDays = await getCached(cacheKey);

  if (!isSupabaseConfigured || !isValidUUID(tripId)) {
    return cachedDays || [];
  }

  try {
    // Query trip_days with nested trip_activities
    const { data: days, error } = await supabase
      .from('trip_days')
      .select(`
        id,
        trip_id,
        day_number,
        date,
        title,
        notes,
        created_at,
        trip_activities (
          id,
          trip_day_id,
          place_id,
          title,
          description,
          time_slot,
          start_time,
          end_time,
          estimated_cost,
          currency,
          order_index,
          created_at
        )
      `)
      .eq('trip_id', tripId)
      .order('day_number', { ascending: true });

    if (error) {
      console.warn('fetchTripItinerary DB error:', error);
      return cachedDays || [];
    }

    if (days && days.length > 0) {
      // Sort activities by order_index
      const normalizedDays = days.map((d) => ({
        ...d,
        activities: (d.trip_activities || []).sort((a, b) => (a.order_index || 0) - (b.order_index || 0)),
      }));
      await setCached(cacheKey, normalizedDays);
      return normalizedDays;
    }

    // If no days in DB yet, return cached or empty
    return cachedDays || [];
  } catch (err) {
    console.warn('fetchTripItinerary exception:', err);
    return cachedDays || [];
  }
}

/**
 * Save / Sync Itinerary Days to Supabase (Host only)
 */
export async function syncTripItinerary(tripId, days) {
  if (!tripId || !Array.isArray(days)) return { success: false, error: 'Invalid itinerary data' };
  const cacheKey = `itinerary_${tripId}`;
  await setCached(cacheKey, days);

  if (!isSupabaseConfigured || !isValidUUID(tripId)) {
    return { success: true, localOnly: true };
  }

  try {
    // Upsert days and their activities
    for (const d of days) {
      let dayId = d.id;
      // If day does not have UUID, insert day first
      if (!isValidUUID(dayId)) {
        const { data: insertedDay, error: dayErr } = await supabase
          .from('trip_days')
          .upsert(
            {
              trip_id: tripId,
              day_number: d.day_number,
              date: d.date || null,
              title: d.title || `Day ${d.day_number}`,
              notes: d.notes || '',
              updated_at: new Date().toISOString(),
            },
            { onConflict: 'trip_id,day_number' }
          )
          .select('id')
          .single();

        if (dayErr) {
          console.warn('syncTripItinerary day error:', dayErr);
          continue;
        }
        dayId = insertedDay?.id;
      } else {
        await supabase
          .from('trip_days')
          .update({
            title: d.title,
            notes: d.notes,
            updated_at: new Date().toISOString(),
          })
          .eq('id', dayId);
      }

      // Upsert activities
      if (dayId && Array.isArray(d.activities)) {
        for (let i = 0; i < d.activities.length; i++) {
          const act = d.activities[i];
          const actPayload = {
            trip_day_id: dayId,
            place_id: isValidUUID(act.place_id) ? act.place_id : null,
            title: act.title,
            description: act.description || '',
            time_slot: act.time_slot || 'morning',
            start_time: act.start_time ? (act.start_time.length === 5 ? `${act.start_time}:00` : act.start_time) : null,
            end_time: act.end_time ? (act.end_time.length === 5 ? `${act.end_time}:00` : act.end_time) : null,
            estimated_cost: Number(act.estimated_cost) || 0,
            currency: act.currency || 'INR',
            order_index: i,
            updated_at: new Date().toISOString(),
          };

          if (isValidUUID(act.id)) {
            await supabase.from('trip_activities').upsert({ id: act.id, ...actPayload });
          } else {
            const { data: newAct } = await supabase.from('trip_activities').insert([actPayload]).select('id').single();
            if (newAct?.id) act.id = newAct.id;
          }
        }
      }
    }

    return { success: true };
  } catch (err) {
    console.warn('syncTripItinerary exception:', err);
    return { success: false, error: err.message };
  }
}

/**
 * Delete an activity from day
 */
export async function deleteTripActivity(activityId) {
  if (!isSupabaseConfigured || !isValidUUID(activityId)) return { success: true };
  try {
    const { error } = await supabase.from('trip_activities').delete().eq('id', activityId);
    return { success: !error, error: error?.message };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

// ============================================================================
// 2. TRAVELLER SUGGESTIONS
// ============================================================================

export async function fetchTripSuggestions(tripId) {
  if (!tripId) return [];
  const cacheKey = `suggestions_${tripId}`;
  const cached = await getCached(cacheKey);

  if (!isSupabaseConfigured || !isValidUUID(tripId)) {
    return cached || [];
  }

  try {
    const { data, error } = await supabase
      .from('trip_suggestions')
      .select(`
        id,
        trip_id,
        suggested_by,
        day_number,
        title,
        description,
        place_id,
        place_data,
        estimated_cost,
        time_slot,
        status,
        created_at,
        suggester:suggested_by (id, name, avatar_url)
      `)
      .eq('trip_id', tripId)
      .order('created_at', { ascending: false });

    if (!error && Array.isArray(data)) {
      await setCached(cacheKey, data);
      return data;
    }
    return cached || [];
  } catch (err) {
    return cached || [];
  }
}

export async function submitTripSuggestion(tripId, userId, payload) {
  if (!tripId || !userId) return { success: false, error: 'Missing trip or user id' };

  const insertData = {
    trip_id: tripId,
    suggested_by: userId,
    day_number: payload.day_number || 1,
    title: payload.title,
    description: payload.description || '',
    place_id: isValidUUID(payload.place_id) ? payload.place_id : null,
    place_data: payload.place_data || {},
    estimated_cost: Number(payload.estimated_cost) || 0,
    time_slot: payload.time_slot || 'morning',
    status: 'pending',
  };

  if (!isSupabaseConfigured || !isValidUUID(tripId)) {
    const cached = (await getCached(`suggestions_${tripId}`)) || [];
    const newSug = { id: `sug_${Date.now()}`, ...insertData, created_at: new Date().toISOString() };
    await setCached(`suggestions_${tripId}`, [newSug, ...cached]);
    return { success: true, suggestion: newSug };
  }

  try {
    const { data, error } = await supabase
      .from('trip_suggestions')
      .insert([insertData])
      .select(`*, suggester:suggested_by(id, name, avatar_url)`)
      .single();

    if (error) return { success: false, error: error.message };

    // Refresh cache
    const current = (await getCached(`suggestions_${tripId}`)) || [];
    await setCached(`suggestions_${tripId}`, [data, ...current]);
    return { success: true, suggestion: data };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

export async function respondToSuggestion(suggestionId, tripId, decision) {
  // decision: 'approved' | 'rejected'
  if (!suggestionId || !tripId) return { success: false, error: 'Invalid parameters' };

  if (!isSupabaseConfigured || !isValidUUID(suggestionId)) {
    const cached = (await getCached(`suggestions_${tripId}`)) || [];
    const updated = cached.map((s) => (s.id === suggestionId ? { ...s, status: decision } : s));
    await setCached(`suggestions_${tripId}`, updated);
    return { success: true };
  }

  try {
    const { data, error } = await supabase
      .from('trip_suggestions')
      .update({ status: decision, updated_at: new Date().toISOString() })
      .eq('id', suggestionId)
      .select()
      .single();

    if (error) return { success: false, error: error.message };

    // Update cache
    const cached = (await getCached(`suggestions_${tripId}`)) || [];
    const updated = cached.map((s) => (s.id === suggestionId ? { ...s, status: decision } : s));
    await setCached(`suggestions_${tripId}`, updated);

    return { success: true, suggestion: data };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

// ============================================================================
// 3. BUDGET SETTINGS & ACTUAL EXPENSES
// ============================================================================

export async function fetchTripBudgetSettings(tripId) {
  if (!tripId) return null;
  const cacheKey = `budget_settings_${tripId}`;
  const cached = await getCached(cacheKey);

  if (!isSupabaseConfigured || !isValidUUID(tripId)) {
    return cached;
  }

  try {
    const { data, error } = await supabase
      .from('trip_budget_settings')
      .select('*')
      .eq('trip_id', tripId)
      .single();

    if (!error && data) {
      await setCached(cacheKey, data);
      return data;
    }
    return cached;
  } catch {
    return cached;
  }
}

export async function saveTripBudgetSettings(tripId, settings) {
  if (!tripId) return { success: false };
  const payload = {
    trip_id: tripId,
    total_budget: Number(settings.total_budget) || 0,
    currency: settings.currency || 'INR',
    daily_budget_target: Number(settings.daily_budget_target) || 0,
    notes: settings.notes || '',
    updated_at: new Date().toISOString(),
  };

  await setCached(`budget_settings_${tripId}`, payload);

  if (!isSupabaseConfigured || !isValidUUID(tripId)) {
    return { success: true };
  }

  try {
    const { data, error } = await supabase
      .from('trip_budget_settings')
      .upsert(payload, { onConflict: 'trip_id' })
      .select()
      .single();

    if (error) return { success: false, error: error.message };
    return { success: true, settings: data };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

export async function fetchTripExpenses(tripId) {
  if (!tripId) return [];
  const cacheKey = `expenses_${tripId}`;
  const cached = await getCached(cacheKey);

  if (!isSupabaseConfigured || !isValidUUID(tripId)) {
    return cached || [];
  }

  try {
    const { data, error } = await supabase
      .from('trip_expenses')
      .select(`
        id,
        trip_id,
        created_by,
        paid_by,
        description,
        amount,
        currency,
        category,
        expense_date,
        receipt_url,
        split_type,
        split_participants,
        status,
        created_at,
        payer:paid_by (id, name, avatar_url),
        creator:created_by (id, name, avatar_url)
      `)
      .eq('trip_id', tripId)
      .order('expense_date', { ascending: false });

    if (!error && Array.isArray(data)) {
      await setCached(cacheKey, data);
      return data;
    }
    return cached || [];
  } catch (err) {
    return cached || [];
  }
}

export async function createTripExpense(tripId, userId, expenseData, isHost = false) {
  if (!tripId || !userId) return { success: false, error: 'User or trip missing' };

  const payload = {
    trip_id: tripId,
    created_by: userId,
    paid_by: expenseData.paid_by || userId,
    description: expenseData.description,
    amount: Number(expenseData.amount) || 0,
    currency: expenseData.currency || 'INR',
    category: expenseData.category || 'shopping_misc',
    expense_date: expenseData.expense_date || new Date().toISOString().split('T')[0],
    receipt_url: expenseData.receipt_url || null,
    split_type: expenseData.split_type || 'equal',
    split_participants: Array.isArray(expenseData.split_participants) ? expenseData.split_participants : [],
    status: isHost ? 'approved' : 'pending',
  };

  if (!isSupabaseConfigured || !isValidUUID(tripId)) {
    const cached = (await getCached(`expenses_${tripId}`)) || [];
    const item = { id: `exp_${Date.now()}`, ...payload, created_at: new Date().toISOString() };
    await setCached(`expenses_${tripId}`, [item, ...cached]);
    return { success: true, expense: item };
  }

  try {
    const { data, error } = await supabase
      .from('trip_expenses')
      .insert([payload])
      .select(`*, payer:paid_by(id, name, avatar_url), creator:created_by(id, name, avatar_url)`)
      .single();

    if (error) return { success: false, error: error.message };

    const cached = (await getCached(`expenses_${tripId}`)) || [];
    await setCached(`expenses_${tripId}`, [data, ...cached]);
    return { success: true, expense: data };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

export async function updateExpenseStatus(expenseId, tripId, newStatus) {
  // newStatus: 'approved' | 'rejected'
  if (!expenseId) return { success: false };

  if (!isSupabaseConfigured || !isValidUUID(expenseId)) {
    const cached = (await getCached(`expenses_${tripId}`)) || [];
    const updated = cached.map((e) => (e.id === expenseId ? { ...e, status: newStatus } : e));
    await setCached(`expenses_${tripId}`, updated);
    return { success: true };
  }

  try {
    const { data, error } = await supabase
      .from('trip_expenses')
      .update({ status: newStatus, updated_at: new Date().toISOString() })
      .eq('id', expenseId)
      .select()
      .single();

    if (error) return { success: false, error: error.message };

    const cached = (await getCached(`expenses_${tripId}`)) || [];
    const updated = cached.map((e) => (e.id === expenseId ? { ...e, status: newStatus } : e));
    await setCached(`expenses_${tripId}`, updated);
    return { success: true, expense: data };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

export async function deleteTripExpense(expenseId, tripId) {
  if (!expenseId) return { success: false };

  const cached = (await getCached(`expenses_${tripId}`)) || [];
  await setCached(`expenses_${tripId}`, cached.filter((e) => e.id !== expenseId));

  if (!isSupabaseConfigured || !isValidUUID(expenseId)) {
    return { success: true };
  }

  try {
    const { error } = await supabase.from('trip_expenses').delete().eq('id', expenseId);
    return { success: !error, error: error?.message };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

// ============================================================================
// 4. PACKING RECOMMENDATIONS & PER-USER COMPLETION
// ============================================================================

export async function fetchTripPackingItems(tripId) {
  if (!tripId) return [];
  const cacheKey = `packing_items_${tripId}`;
  const cached = await getCached(cacheKey);

  if (!isSupabaseConfigured || !isValidUUID(tripId)) {
    return cached || [];
  }

  try {
    const { data, error } = await supabase
      .from('trip_packing_items')
      .select('*')
      .eq('trip_id', tripId)
      .order('order_index', { ascending: true });

    if (!error && Array.isArray(data)) {
      await setCached(cacheKey, data);
      return data;
    }
    return cached || [];
  } catch {
    return cached || [];
  }
}

export async function saveTripPackingItems(tripId, items) {
  if (!tripId || !Array.isArray(items)) return { success: false };
  await setCached(`packing_items_${tripId}`, items);

  if (!isSupabaseConfigured || !isValidUUID(tripId)) {
    return { success: true };
  }

  try {
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const payload = {
        trip_id: tripId,
        category: it.category || 'essentials',
        item_name: it.item_name || it.text || it.name,
        is_essential: Boolean(it.is_essential),
        order_index: i,
        updated_at: new Date().toISOString(),
      };

      if (isValidUUID(it.id)) {
        await supabase.from('trip_packing_items').upsert({ id: it.id, ...payload });
      } else {
        const { data: inserted } = await supabase
          .from('trip_packing_items')
          .insert([payload])
          .select('id')
          .single();
        if (inserted?.id) it.id = inserted.id;
      }
    }
    return { success: true };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

export async function deleteTripPackingItem(itemId, tripId) {
  if (!itemId) return { success: false };
  const cached = (await getCached(`packing_items_${tripId}`)) || [];
  await setCached(`packing_items_${tripId}`, cached.filter((i) => i.id !== itemId));

  if (!isSupabaseConfigured || !isValidUUID(itemId)) {
    return { success: true };
  }

  try {
    const { error } = await supabase.from('trip_packing_items').delete().eq('id', itemId);
    return { success: !error, error: error?.message };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

/**
 * Fetch packing completions for all users or current user
 */
export async function fetchTripPackingCompletions(tripId) {
  if (!tripId) return [];
  const cacheKey = `packing_completions_${tripId}`;
  const cached = await getCached(cacheKey);

  if (!isSupabaseConfigured || !isValidUUID(tripId)) {
    return cached || [];
  }

  try {
    const { data, error } = await supabase
      .from('trip_packing_completions')
      .select('*')
      .eq('trip_id', tripId);

    if (!error && Array.isArray(data)) {
      await setCached(cacheKey, data);
      return data;
    }
    return cached || [];
  } catch {
    return cached || [];
  }
}

/**
 * Toggle packing completion for specific user & item
 */
export async function togglePackingCompletion(tripId, itemId, userId, isPacked) {
  if (!tripId || !itemId || !userId) return { success: false };

  const cacheKey = `packing_completions_${tripId}`;
  const current = (await getCached(cacheKey)) || [];
  const filtered = current.filter((c) => !(c.item_id === itemId && c.user_id === userId));
  const updated = isPacked
    ? [...filtered, { trip_id: tripId, item_id: itemId, user_id: userId, is_packed: true, packed_at: new Date().toISOString() }]
    : filtered;
  await setCached(cacheKey, updated);

  if (!isSupabaseConfigured || !isValidUUID(tripId) || !isValidUUID(itemId) || !isValidUUID(userId)) {
    return { success: true };
  }

  try {
    if (isPacked) {
      await supabase
        .from('trip_packing_completions')
        .upsert(
          {
            trip_id: tripId,
            item_id: itemId,
            user_id: userId,
            is_packed: true,
            packed_at: new Date().toISOString(),
          },
          { onConflict: 'user_id,item_id' }
        );
    } else {
      await supabase
        .from('trip_packing_completions')
        .delete()
        .eq('item_id', itemId)
        .eq('user_id', userId);
    }
    return { success: true };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

// ============================================================================
// 5. TRIP ESSENTIALS (SHARED)
// ============================================================================

export async function fetchTripEssentials(tripId) {
  if (!tripId) return [];
  const cacheKey = `essentials_${tripId}`;
  const cached = await getCached(cacheKey);

  if (!isSupabaseConfigured || !isValidUUID(tripId)) {
    return cached || [];
  }

  try {
    const { data, error } = await supabase
      .from('trip_essentials')
      .select('*')
      .eq('trip_id', tripId)
      .order('order_index', { ascending: true });

    if (!error && Array.isArray(data)) {
      await setCached(cacheKey, data);
      return data;
    }
    return cached || [];
  } catch {
    return cached || [];
  }
}

export async function saveTripEssential(tripId, item) {
  if (!tripId) return { success: false };
  const payload = {
    trip_id: tripId,
    type: item.type || 'accommodation',
    title: item.title,
    details: item.details || '',
    contact_phone: item.contact_phone || null,
    location_address: item.location_address || null,
    booking_reference: item.booking_reference || null,
    link_url: item.link_url || null,
    is_important: Boolean(item.is_important),
    order_index: item.order_index || 0,
    updated_at: new Date().toISOString(),
  };

  if (!isSupabaseConfigured || !isValidUUID(tripId)) {
    const cached = (await getCached(`essentials_${tripId}`)) || [];
    const newItem = { id: `ess_${Date.now()}`, ...payload, created_at: new Date().toISOString() };
    await setCached(`essentials_${tripId}`, [...cached, newItem]);
    return { success: true, essential: newItem };
  }

  try {
    if (isValidUUID(item.id)) {
      const { data, error } = await supabase
        .from('trip_essentials')
        .update(payload)
        .eq('id', item.id)
        .select()
        .single();
      if (error) return { success: false, error: error.message };
      return { success: true, essential: data };
    } else {
      const { data, error } = await supabase
        .from('trip_essentials')
        .insert([payload])
        .select()
        .single();
      if (error) return { success: false, error: error.message };
      return { success: true, essential: data };
    }
  } catch (err) {
    return { success: false, error: err.message };
  }
}

export async function deleteTripEssential(essentialId, tripId) {
  if (!essentialId) return { success: false };
  const cached = (await getCached(`essentials_${tripId}`)) || [];
  await setCached(`essentials_${tripId}`, cached.filter((e) => e.id !== essentialId));

  if (!isSupabaseConfigured || !isValidUUID(essentialId)) {
    return { success: true };
  }

  try {
    const { error } = await supabase.from('trip_essentials').delete().eq('id', essentialId);
    return { success: !error, error: error?.message };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

// ============================================================================
// 6. PRIVATE PERSONAL NOTES (STRICTLY PRIVATE PER USER)
// ============================================================================

export async function fetchPrivateTripNotes(tripId, userId) {
  if (!tripId || !userId) return '';
  const cacheKey = `private_notes_${tripId}_${userId}`;
  const cached = await AsyncStorage.getItem(CACHE_PREFIX + cacheKey);

  if (!isSupabaseConfigured || !isValidUUID(tripId) || !isValidUUID(userId)) {
    return cached || '';
  }

  try {
    const { data, error } = await supabase
      .from('trip_private_notes')
      .select('content')
      .eq('trip_id', tripId)
      .eq('user_id', userId)
      .single();

    if (!error && data?.content != null) {
      await AsyncStorage.setItem(CACHE_PREFIX + cacheKey, data.content);
      return data.content;
    }
    return cached || '';
  } catch {
    return cached || '';
  }
}

export async function savePrivateTripNotes(tripId, userId, content) {
  if (!tripId || !userId) return { success: false };
  const cacheKey = `private_notes_${tripId}_${userId}`;
  await AsyncStorage.setItem(CACHE_PREFIX + cacheKey, content || '');

  if (!isSupabaseConfigured || !isValidUUID(tripId) || !isValidUUID(userId)) {
    return { success: true };
  }

  try {
    const { error } = await supabase
      .from('trip_private_notes')
      .upsert(
        {
          trip_id: tripId,
          user_id: userId,
          content: content || '',
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'trip_id,user_id' }
      );

    return { success: !error, error: error?.message };
  } catch (err) {
    return { success: false, error: err.message };
  }
}
