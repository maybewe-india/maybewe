// ============================================================================
// MAYBEWE EXPLORE SERVICE (lib/exploreService.js)
// Zero TypeScript, Pure JavaScript
// Manages Indian State/UT resolution, persistence, and future-ready schema for
// manually approved Featured Cafes & Featured Restaurants.
// ============================================================================

import AsyncStorage from './safeStorage.js';
import { INDIA_STATES_DATA } from '../data/indiaDestinations.js';
import { resolveStateForCity } from './locationService.js';
import { supabase, isSupabaseConfigured } from './supabaseClient.js';

export const EXPLORE_SELECTED_STATE_KEY = '@maybewe_explore_selected_state';
export const EXPLORE_LOCATION_PROMPTED_KEY = '@maybewe_explore_location_prompted';

export const EXPLORE_CATEGORIES = Object.freeze({
  CAFE: 'cafe',
  RESTAURANT: 'restaurant',
});

export const EXPLORE_APPROVAL_STATUS = Object.freeze({
  DRAFT: 'draft',
  PENDING_REVIEW: 'pending_review',
  APPROVED: 'approved',
  REJECTED: 'rejected',
  ARCHIVED: 'archived',
});

export const EXPLORE_STATE_SOURCES = Object.freeze({
  MANUAL: 'MANUAL',
  PROFILE: 'PROFILE',
  GPS: 'GPS',
  UNSET: 'UNSET',
});

const STATE_ALIASES = {
  'orissa': 'Odisha',
  'pondicherry': 'Puducherry',
  'delhi': 'Delhi',
  'new delhi': 'Delhi',
  'nct of delhi': 'Delhi',
  'delhi ncr': 'Delhi',
  'jammu & kashmir': 'Jammu and Kashmir',
  'j&k': 'Jammu and Kashmir',
  'andaman & nicobar': 'Andaman and Nicobar Islands',
  'andaman and nicobar': 'Andaman and Nicobar Islands',
  'dadra & nagar haveli': 'Dadra and Nagar Haveli and Daman and Diu',
  'daman & diu': 'Dadra and Nagar Haveli and Daman and Diu',
  'dadra and nagar haveli': 'Dadra and Nagar Haveli and Daman and Diu',
  'daman and diu': 'Dadra and Nagar Haveli and Daman and Diu',
  'uttaranchal': 'Uttarakhand',
};

/**
 * Returns all 28 Indian States & 8 Union Territories from INDIA_STATES_DATA.
 */
export function getAllIndianStates() {
  return INDIA_STATES_DATA;
}

/**
 * Normalizes a raw state, UT, or city string to a canonical Indian State/UT name
 * present in INDIA_STATES_DATA, or returns null if not recognized.
 */
export function normalizeIndianStateName(rawValue) {
  if (!rawValue || typeof rawValue !== 'string') return null;
  const trimmed = rawValue.trim();
  if (!trimmed) return null;

  const lower = trimmed.toLowerCase();

  // 1. Direct canonical match
  const direct = INDIA_STATES_DATA.find((s) => s.name.toLowerCase() === lower);
  if (direct) return direct.name;

  // 2. Alias match
  if (STATE_ALIASES[lower]) {
    return STATE_ALIASES[lower];
  }

  // 3. Partial containment match for geocoder strings (e.g. "State of Karnataka")
  const partial = INDIA_STATES_DATA.find(
    (s) => lower.includes(s.name.toLowerCase()) || s.name.toLowerCase().includes(lower)
  );
  if (partial && lower.length >= 4) return partial.name;

  // 4. City-to-state fallback via locationService
  const fromCity = resolveStateForCity(trimmed);
  if (fromCity) {
    const matched = INDIA_STATES_DATA.find(
      (s) => s.name.toLowerCase() === fromCity.toLowerCase()
    );
    if (matched) return matched.name;
  }

  return null;
}

/**
 * Persists the user's manually chosen Explore state across app restarts.
 */
export async function savePersistedExploreState(stateName) {
  const normalized = normalizeIndianStateName(stateName);
  if (!normalized) return null;
  try {
    await AsyncStorage.setItem(
      EXPLORE_SELECTED_STATE_KEY,
      JSON.stringify({
        state: normalized,
        source: EXPLORE_STATE_SOURCES.MANUAL,
        updatedAt: Date.now(),
      })
    );
    return normalized;
  } catch (err) {
    console.warn('[Explore] Error saving persisted state:', err);
    return normalized;
  }
}

/**
 * Reads any manually persisted Explore state from storage.
 */
export async function getPersistedExploreState() {
  try {
    const raw = await AsyncStorage.getItem(EXPLORE_SELECTED_STATE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const normalized = normalizeIndianStateName(parsed?.state || parsed);
    return normalized || null;
  } catch (err) {
    console.warn('[Explore] Error reading persisted state:', err);
    return null;
  }
}

export async function clearPersistedExploreState() {
  try {
    await AsyncStorage.removeItem(EXPLORE_SELECTED_STATE_KEY);
  } catch (err) {
    console.warn('[Explore] Error clearing persisted state:', err);
  }
}

export async function hasExploreLocationBeenPrompted() {
  try {
    const val = await AsyncStorage.getItem(EXPLORE_LOCATION_PROMPTED_KEY);
    return val === 'true';
  } catch {
    return false;
  }
}

export async function markExploreLocationPrompted() {
  try {
    await AsyncStorage.setItem(EXPLORE_LOCATION_PROMPTED_KEY, 'true');
  } catch {}
}

/**
 * Resolves the active Explore state strictly following priority:
 * 1. Persisted manual selection (survives app restart)
 * 2. Saved user profile state (profile.home_state / profile.state)
 * 3. Device current location resolved to an Indian state
 * 4. Honest UNSET prompt (never fabricates a location or defaults to Bengaluru)
 */
export function resolveExploreState({
  persistedManualState = null,
  profile = null,
  detectedLocationState = null,
  permissionStatus = 'prompt',
} = {}) {
  const manual = normalizeIndianStateName(persistedManualState);
  if (manual) {
    return {
      selectedState: manual,
      source: EXPLORE_STATE_SOURCES.MANUAL,
      needsManualSelection: false,
      permissionStatus,
    };
  }

  const profileState = normalizeIndianStateName(profile?.home_state || profile?.state);
  if (profileState) {
    return {
      selectedState: profileState,
      source: EXPLORE_STATE_SOURCES.PROFILE,
      needsManualSelection: false,
      permissionStatus,
    };
  }

  const gpsState = normalizeIndianStateName(detectedLocationState);
  if (gpsState) {
    return {
      selectedState: gpsState,
      source: EXPLORE_STATE_SOURCES.GPS,
      needsManualSelection: false,
      permissionStatus: 'granted',
    };
  }

  return {
    selectedState: null,
    source: EXPLORE_STATE_SOURCES.UNSET,
    needsManualSelection: true,
    permissionStatus,
  };
}

/**
 * Resolves an Indian State/UT from device GPS coordinates using Nominatim reverse
 * geocoding (for web/fallback) or Expo reverseGeocodeAsync address fields.
 */
export function extractStateFromGeocodeAddress(addressObj) {
  if (!addressObj || typeof addressObj !== 'object') return null;
  const candidates = [
    addressObj.region,
    addressObj.state,
    addressObj.subregion,
    addressObj.city,
    addressObj.district,
  ];
  for (const cand of candidates) {
    const normalized = normalizeIndianStateName(cand);
    if (normalized) return normalized;
  }
  return null;
}

// ============================================================================
// FUTURE-READY APPROVED BUSINESS LISTINGS ARCHITECTURE
// ============================================================================
// Integration note for future Supabase onboarding:
// When MaybeWe administrators onboard partner cafes and restaurants, query the
// future `explore_businesses` table filtered by:
//   - approval_status = 'approved'
//   - is_published = true
//   - state = <selectedState>
//   - category IN ('cafe', 'restaurant')
// Never fall back to demoData, placesData.js, or third-party places APIs.
// ============================================================================

/**
 * Normalizes a future admin-approved business listing record.
 */
export function normalizeBusinessListing(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const category = raw.category === EXPLORE_CATEGORIES.CAFE || raw.category === EXPLORE_CATEGORIES.RESTAURANT
    ? raw.category
    : null;
  const state = normalizeIndianStateName(raw.state);
  const businessName = typeof raw.business_name === 'string' ? raw.business_name.trim() : '';

  if (!businessName || !category || !state) return null;

  return {
    id: raw.id || null,
    business_name: businessName,
    category,
    state,
    city: typeof raw.city === 'string' ? raw.city.trim() : '',
    address: typeof raw.address === 'string' ? raw.address.trim() : '',
    description: typeof raw.description === 'string' ? raw.description.trim() : '',
    images: Array.isArray(raw.images) ? raw.images.filter(Boolean) : [],
    owner_contact: raw.owner_contact || null,
    approval_status: raw.approval_status || EXPLORE_APPROVAL_STATUS.DRAFT,
    is_published: Boolean(raw.is_published),
    approved_at: raw.approved_at || null,
    approved_by: raw.approved_by || null,
  };
}

/**
 * Strictly filters listings so ONLY admin-approved, published businesses
 * matching the selected state and category can appear in Explore.
 */
export function filterApprovedListingsForState(listings, stateName, category) {
  if (!Array.isArray(listings) || !stateName) return [];
  const normalizedTarget = normalizeIndianStateName(stateName);
  if (!normalizedTarget) return [];

  return listings
    .map(normalizeBusinessListing)
    .filter(
      (item) =>
        item &&
        item.approval_status === EXPLORE_APPROVAL_STATUS.APPROVED &&
        item.is_published === true &&
        item.state === normalizedTarget &&
        (!category || item.category === category)
    );
}

/**
 * Fetches approved Explore listings for a given state & category from the canonical `public.places` table.
 * Strictly queries records where approval_status = 'approved' AND is_published = true.
 * If offline or unconfigured, returns an honest empty array with zero mock/demo fallbacks.
 */
export async function getApprovedExploreListings({ state, category } = {}) {
  const normalizedState = normalizeIndianStateName(state);
  if (!normalizedState) {
    return {
      items: [],
      totalCount: 0,
      state: null,
      category: category || null,
      source: 'UNSET_STATE',
    };
  }

  // Canonical query against public.places with strict publication filters
  if (isSupabaseConfigured) {
    try {
      const categorySlug = category === EXPLORE_CATEGORIES.CAFE ? 'cafes' : 'restaurants';
      
      // Query canonical places with approved & published filters
      const { data, error } = await supabase
        .from('places')
        .select(`
          id,
          name,
          slug,
          destination,
          state,
          description,
          latitude,
          longitude,
          address,
          min_price,
          max_price,
          currency,
          rating,
          review_count,
          highlights,
          best_time_to_visit,
          opening_hours,
          is_verified,
          is_commercial,
          approval_status,
          is_published,
          place_category_mappings!inner (
            place_categories!inner (
              slug,
              name
            )
          ),
          place_images (
            image_url,
            is_cover,
            display_order
          )
        `)
        .eq('state', normalizedState)
        .eq('approval_status', EXPLORE_APPROVAL_STATUS.APPROVED)
        .eq('is_published', true)
        .eq('place_category_mappings.place_categories.slug', categorySlug);

      if (error) {
        // If approval_status column does not exist yet (pre-migration), gracefully return empty without throwing
        console.warn('[Explore] Supabase error querying canonical places (graceful empty fallback):', error.message || error);
        return {
          items: [],
          totalCount: 0,
          state: normalizedState,
          category: category || null,
          source: 'PRE_MIGRATION_OR_EMPTY',
          error: null,
        };
      }

      if (Array.isArray(data) && data.length > 0) {
        const normalizedItems = data.map((row) => ({
          id: row.id,
          business_name: row.name,
          category: category,
          state: row.state,
          city: row.destination,
          address: row.address || '',
          description: row.description || '',
          images: Array.isArray(row.place_images) ? row.place_images.map((img) => img.image_url) : [],
          approval_status: row.approval_status,
          is_published: row.is_published,
          rating: row.rating,
          review_count: row.review_count,
          min_price: row.min_price,
          max_price: row.max_price,
        }));

        return {
          items: normalizedItems,
          totalCount: normalizedItems.length,
          state: normalizedState,
          category: category || null,
          source: 'DATABASE_APPROVED',
        };
      }
    } catch (err) {
      console.warn('[Explore] Exception querying approved explore listings:', err);
      return {
        items: [],
        totalCount: 0,
        state: normalizedState,
        category: category || null,
        source: 'EXCEPTION',
        error: err,
      };
    }
  }

  // When unconfigured or without approved businesses: honest empty state (zero mock fallbacks)
  return {
    items: [],
    totalCount: 0,
    state: normalizedState,
    category: category || null,
    source: 'NO_APPROVED_LISTINGS',
  };
}

export default {
  EXPLORE_SELECTED_STATE_KEY,
  EXPLORE_LOCATION_PROMPTED_KEY,
  EXPLORE_CATEGORIES,
  EXPLORE_APPROVAL_STATUS,
  EXPLORE_STATE_SOURCES,
  getAllIndianStates,
  normalizeIndianStateName,
  savePersistedExploreState,
  getPersistedExploreState,
  clearPersistedExploreState,
  hasExploreLocationBeenPrompted,
  markExploreLocationPrompted,
  resolveExploreState,
  extractStateFromGeocodeAddress,
  normalizeBusinessListing,
  filterApprovedListingsForState,
  getApprovedExploreListings,
};
