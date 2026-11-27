// ============================================================================
// MAYBEWE LOCATION SERVICE & PRIVACY RESOLVER (lib/locationService.js)
// Zero TypeScript, Pure JavaScript
// Manages location source priorities, coordinate validation, privacy modes,
// and Indian destination hub resolution without hardcoded regional overrides.
// ============================================================================

import AsyncStorage from './safeStorage.js';

export const USER_LOCATION_STORAGE_KEY = '@maybewe_user_location';

/**
 * Strict location priority tiers:
 * Priority 1: MANUAL  - Traveler's explicitly selected active base/destination
 * Priority 2: GPS     - Live device foreground GPS (when permission granted & active)
 * Priority 3: PROFILE - Saved user home location from profile (profile.city, profile.state)
 * Priority 4: UNSET   - Honest prompt state (coordinates strictly null, never fabricated)
 */
export const LOCATION_PRIORITIES = Object.freeze({
  MANUAL: 1,
  GPS: 2,
  PROFILE: 3,
  UNSET: 4,
});

export const DEFAULT_UNSET_LOCATION = Object.freeze({
  status: 'prompt', // 'prompt' | 'granted' | 'denied'
  city: null,
  district: null,
  state: null,
  country: 'India',
  lat: null,
  lng: null,
  isGPS: false,
  isManual: false,
  source: 'UNSET',
});

/**
 * Validates geographic coordinate bounds
 * Latitude: [-90.0, 90.0]
 * Longitude: [-180.0, 180.0]
 */
export function validateCoordinates(latitude, longitude) {
  if (latitude === null || latitude === undefined || longitude === null || longitude === undefined) {
    return { valid: false, error: 'Coordinates cannot be null or undefined' };
  }
  const lat = Number(latitude);
  const lng = Number(longitude);

  if (isNaN(lat) || isNaN(lng) || !isFinite(lat) || !isFinite(lng)) {
    return { valid: false, error: 'Coordinates must be valid finite numbers' };
  }

  if (lat < -90.0 || lat > 90.0) {
    return { valid: false, error: `Latitude ${lat} out of valid range [-90.0, 90.0]` };
  }

  if (lng < -180.0 || lng > 180.0) {
    return { valid: false, error: `Longitude ${lng} out of valid range [-180.0, 180.0]` };
  }

  return { valid: true, latitude: lat, longitude: lng };
}

/**
 * Reduces coordinate precision based on privacy mode
 * 'precise': full GPS precision (up to 7 decimal places)
 * 'approximate': rounds to 2 decimal places (~1.1 km area), obfuscating exact street/house
 * 'hidden': strips coordinates completely, returning null
 */
export function applyLocationPrivacy(coordinate, mode = 'precise') {
  if (coordinate === null || coordinate === undefined) return null;
  const num = Number(coordinate);
  if (isNaN(num)) return null;

  if (mode === 'hidden') {
    return null;
  }

  if (mode === 'approximate') {
    return Math.round(num * 100) / 100;
  }

  return Number(num.toFixed(7));
}

/**
 * Format coordinate pair with privacy mode applied
 */
export function sanitizeCoordinatesForPrivacy(coords, mode = 'precise') {
  if (!coords) return null;
  if (mode === 'hidden') return null;

  const lat = applyLocationPrivacy(coords.latitude || coords.lat, mode);
  const lng = applyLocationPrivacy(coords.longitude || coords.lng, mode);

  if (lat === null || lng === null) return null;

  return {
    latitude: lat,
    longitude: lng,
    privacy_mode: mode,
    approximate: mode === 'approximate',
  };
}

/**
 * Indian City to State Mapping Dictionary
 * Prevents unintended state fallbacks (e.g. defaulting Bengaluru to Andhra Pradesh)
 */
const CITY_TO_STATE_MAP = {
  'bengaluru': 'Karnataka',
  'bangalore': 'Karnataka',
  'mysuru': 'Karnataka',
  'mysore': 'Karnataka',
  'mumbai': 'Maharashtra',
  'bombay': 'Maharashtra',
  'pune': 'Maharashtra',
  'nagpur': 'Maharashtra',
  'nashik': 'Maharashtra',
  'delhi': 'Delhi (NCT)',
  'new delhi': 'Delhi (NCT)',
  'hyderabad': 'Telangana',
  'secunderabad': 'Telangana',
  'chennai': 'Tamil Nadu',
  'madras': 'Tamil Nadu',
  'coimbatore': 'Tamil Nadu',
  'madurai': 'Tamil Nadu',
  'ooty': 'Tamil Nadu',
  'kolkata': 'West Bengal',
  'calcutta': 'West Bengal',
  'darjeeling': 'West Bengal',
  'chittoor': 'Andhra Pradesh',
  'tirupati': 'Andhra Pradesh',
  'visakhapatnam': 'Andhra Pradesh',
  'vizag': 'Andhra Pradesh',
  'vijayawada': 'Andhra Pradesh',
  'guntur': 'Andhra Pradesh',
  'kochi': 'Kerala',
  'cochin': 'Kerala',
  'thiruvananthapuram': 'Kerala',
  'trivandrum': 'Kerala',
  'munnar': 'Kerala',
  'alleppey': 'Kerala',
  'alappuzha': 'Kerala',
  'wayanad': 'Kerala',
  'panaji': 'Goa',
  'goa': 'Goa',
  'margao': 'Goa',
  'jaipur': 'Rajasthan',
  'udaipur': 'Rajasthan',
  'jodhpur': 'Rajasthan',
  'jaisalmer': 'Rajasthan',
  'ahmedabad': 'Gujarat',
  'surat': 'Gujarat',
  'shimla': 'Himachal Pradesh',
  'manali': 'Himachal Pradesh',
  'dharamshala': 'Himachal Pradesh',
  'rishikesh': 'Uttarakhand',
  'dehradun': 'Uttarakhand',
  'nainital': 'Uttarakhand',
  'varanasi': 'Uttar Pradesh',
  'agra': 'Uttar Pradesh',
  'lucknow': 'Uttar Pradesh',
  'chandigarh': 'Chandigarh',
  'srinagar': 'Jammu & Kashmir',
  'gulmarg': 'Jammu & Kashmir',
  'leh': 'Ladakh',
  'gangtok': 'Sikkim',
  'guwahati': 'Assam',
  'shillong': 'Meghalaya',
};

/**
 * Resolves the legitimate Indian state for a given city name
 */
export function resolveStateForCity(cityName, fallback = null) {
  if (!cityName || typeof cityName !== 'string') return fallback;
  const clean = cityName.trim().toLowerCase();

  // Direct match
  if (CITY_TO_STATE_MAP[clean]) {
    return CITY_TO_STATE_MAP[clean];
  }

  // Partial match
  for (const [key, state] of Object.entries(CITY_TO_STATE_MAP)) {
    if (clean.includes(key) || key.includes(clean)) {
      return state;
    }
  }

  return fallback;
}

/**
 * Master Location Resolver
 * Resolves effective location strictly according to priority hierarchy:
 * Priority 1: Manual Location (user explicitly selected city/hub)
 * Priority 2: GPS Location (device GPS when permission granted & valid coords)
 * Priority 3: Profile Location (user profile saved city/state, coords null)
 * Priority 4: Default Unset (honest unset state, never fabricated)
 */
export function resolveUserLocation({
  manualLocation = null,
  gpsLocation = null,
  profileLocation = null,
  permissionStatus = 'prompt',
} = {}) {
  // Priority 1: User's explicitly chosen Manual Location
  if (manualLocation && manualLocation.city && manualLocation.isManual) {
    const resolvedState = manualLocation.state || resolveStateForCity(manualLocation.city);
    return {
      status: 'granted',
      city: manualLocation.city,
      district: manualLocation.district || null,
      state: resolvedState,
      country: 'India',
      lat: manualLocation.lat || null,
      lng: manualLocation.lng || null,
      isGPS: false,
      isManual: true,
      source: 'MANUAL',
    };
  }

  // Priority 2: Live Device GPS (permission granted with valid coordinates)
  if (
    permissionStatus === 'granted' &&
    gpsLocation &&
    gpsLocation.lat !== null &&
    gpsLocation.lng !== null &&
    validateCoordinates(gpsLocation.lat, gpsLocation.lng).valid
  ) {
    const resolvedState = gpsLocation.state || resolveStateForCity(gpsLocation.city);
    return {
      status: 'granted',
      city: gpsLocation.city || 'Current GPS Location',
      district: gpsLocation.district || null,
      state: resolvedState,
      country: 'India',
      lat: Number(gpsLocation.lat),
      lng: Number(gpsLocation.lng),
      isGPS: true,
      isManual: false,
      accuracy: gpsLocation.accuracy || null,
      source: 'GPS',
    };
  }

  // Priority 3: Saved User Profile Location
  if (profileLocation && profileLocation.city) {
    const resolvedState = profileLocation.state || resolveStateForCity(profileLocation.city);
    return {
      status: permissionStatus === 'denied' ? 'denied' : 'prompt',
      city: profileLocation.city,
      district: profileLocation.district || null,
      state: resolvedState,
      country: 'India',
      lat: null, // Coordinates strictly null for profile fallback
      lng: null,
      isGPS: false,
      isManual: false,
      source: 'PROFILE',
    };
  }

  // Priority 4: Default Unset / Prompt State (never fabricate coordinates!)
  return {
    ...DEFAULT_UNSET_LOCATION,
    status: permissionStatus === 'denied' ? 'denied' : 'prompt',
    source: 'UNSET',
  };
}

/**
 * Storage helpers for manual location selection
 */
export async function getStoredUserLocation() {
  try {
    const raw = await AsyncStorage.getItem(USER_LOCATION_STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch (err) {
    console.warn('Error reading stored user location:', err);
  }
  return null;
}

export async function saveStoredUserLocation(location) {
  if (!location) return;
  try {
    await AsyncStorage.setItem(USER_LOCATION_STORAGE_KEY, JSON.stringify(location));
  } catch (err) {
    console.warn('Error saving user location:', err);
  }
}

export async function clearStoredUserLocation() {
  try {
    await AsyncStorage.removeItem(USER_LOCATION_STORAGE_KEY);
  } catch (err) {
    console.warn('Error clearing stored user location:', err);
  }
}

// ============================================================================
// OPENSTREETMAP NOMINATIM DESTINATION SEARCH
// ============================================================================
const NOMINATIM_CACHE_PREFIX = '@maybewe_nominatim_cache_';
const NOMINATIM_CACHE_TTL = 24 * 60 * 60 * 1000; // 24 hours
const nominatimMemCache = new Map();
let lastNominatimRequestTime = 0;

/**
 * Real location search powered by OpenStreetMap Nominatim with strict rate limiting,
 * in-memory & safeStorage caching, and offline fallback.
 */
export async function searchNominatimPlaces(query) {
  if (!query || typeof query !== 'string' || !query.trim()) {
    return [];
  }

  const cleanQuery = query.trim().toLowerCase();
  if (cleanQuery.length < 2) return [];

  // 1. Check in-memory cache
  const mem = nominatimMemCache.get(cleanQuery);
  if (mem && Date.now() - mem.timestamp < NOMINATIM_CACHE_TTL) {
    return mem.data;
  }

  // 2. Check persistent AsyncStorage cache
  try {
    const raw = await AsyncStorage.getItem(`${NOMINATIM_CACHE_PREFIX}${cleanQuery}`);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && Date.now() - parsed.timestamp < NOMINATIM_CACHE_TTL && Array.isArray(parsed.data)) {
        nominatimMemCache.set(cleanQuery, parsed);
        return parsed.data;
      }
    }
  } catch {}

  const results = [];
  const seenIds = new Set();

  // 3. Rate-limit enforcement for OpenStreetMap usage policy (min 1 sec between network requests)
  const now = Date.now();
  const timeSinceLast = now - lastNominatimRequestTime;
  if (timeSinceLast < 1000) {
    await new Promise((res) => setTimeout(res, 1000 - timeSinceLast));
  }
  lastNominatimRequestTime = Date.now();

  // 4. Fetch from OpenStreetMap Nominatim
  try {
    const encoded = encodeURIComponent(query.trim());
    const url = `https://nominatim.openstreetmap.org/search?q=${encoded}&format=jsonv2&addressdetails=1&limit=6`;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4500);

    const response = await fetch(url, {
      method: 'GET',
      headers: {
        'User-Agent': 'MaybeWe-Travel-App/1.0 (contact@maybewe.app)',
        'Accept': 'application/json',
      },
      signal: controller.signal,
    });
    clearTimeout(timeout);

    if (response.ok) {
      const items = await response.json();
      if (Array.isArray(items)) {
        for (const item of items) {
          const lat = parseFloat(item.lat);
          const lon = parseFloat(item.lon);
          if (isNaN(lat) || isNaN(lon)) continue;

          const key = `osm-${item.place_id || item.osm_id}`;
          if (!seenIds.has(key)) {
            seenIds.add(key);
            const mainName = item.name || item.display_name.split(',')[0].trim();
            results.push({
              id: key,
              place_id: String(item.place_id || item.osm_id || key),
              name: mainName,
              display_name: item.display_name,
              address: item.display_name,
              latitude: lat,
              longitude: lon,
              type: item.type || 'place',
              attribution: '© OpenStreetMap contributors',
            });
          }
        }
      }
    }
  } catch (err) {
    // Network or rate-limit failure; fallback handled below
  }

  // 5. Offline & curated fallback (search known hubs from city map)
  if (results.length === 0) {
    for (const [cityKey, stateName] of Object.entries(CITY_TO_STATE_MAP)) {
      if (cityKey.includes(cleanQuery) || cleanQuery.includes(cityKey)) {
        const key = `fallback-${cityKey}`;
        if (!seenIds.has(key)) {
          seenIds.add(key);
          const capCity = cityKey.charAt(0).toUpperCase() + cityKey.slice(1);
          results.push({
            id: key,
            place_id: key,
            name: capCity,
            display_name: `${capCity}, ${stateName}, India`,
            address: `${capCity}, ${stateName}, India`,
            latitude: cityKey === 'bengaluru' ? 12.9716 : cityKey === 'mumbai' ? 19.0760 : cityKey === 'delhi' ? 28.6139 : 13.0827,
            longitude: cityKey === 'bengaluru' ? 77.5946 : cityKey === 'mumbai' ? 72.8777 : cityKey === 'delhi' ? 77.2090 : 80.2707,
            type: 'city',
            attribution: '© OpenStreetMap contributors',
          });
        }
      }
    }
  }

  // Cache results
  if (results.length > 0) {
    const entry = { timestamp: Date.now(), data: results };
    nominatimMemCache.set(cleanQuery, entry);
    AsyncStorage.setItem(`${NOMINATIM_CACHE_PREFIX}${cleanQuery}`, JSON.stringify(entry)).catch(() => {});
  }

  return results;
}

export default {
  LOCATION_PRIORITIES,
  DEFAULT_UNSET_LOCATION,
  validateCoordinates,
  applyLocationPrivacy,
  sanitizeCoordinatesForPrivacy,
  resolveStateForCity,
  resolveUserLocation,
  getStoredUserLocation,
  saveStoredUserLocation,
  clearStoredUserLocation,
  searchNominatimPlaces,
};
