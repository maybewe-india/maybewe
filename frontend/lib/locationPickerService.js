// ============================================================================
// MAYBEWE LOCATION PICKER SERVICE (frontend/lib/locationPickerService.js)
// Zero TypeScript, Pure JavaScript
// Provides authentic location search, device GPS location detection,
// curated India places resolution, and Open-Meteo geocoding fallback.
// NO FAKE DATA. REAL COORDINATES ONLY.
// ============================================================================

import { PLACES_DATA } from '../data/placesData.js';
import { validateCoordinates } from './locationService.js';

let Location = null;
try {
  Location = require('expo-location');
} catch (e) {
  // Expo Location native module unavailable in Node.js / SSR environment
}

/**
 * Normalizes a location object into the canonical shape for Hangouts
 */
export function normalizeLocation(loc) {
  if (!loc) return null;
  const lat = parseFloat(loc.latitude ?? loc.lat);
  const lng = parseFloat(loc.longitude ?? loc.lng);
  const validation = validateCoordinates(lat, lng);

  return {
    id: loc.id || `loc-${lat.toFixed(4)}-${lng.toFixed(4)}`,
    name: loc.name || loc.place_name || loc.title || 'Selected Location',
    address: loc.address || loc.place_address || loc.description || '',
    destination: loc.destination || loc.city || loc.state || 'India',
    state: loc.state || null,
    latitude: validation.valid ? validation.latitude : null,
    longitude: validation.valid ? validation.longitude : null,
    category: loc.category || 'Spot',
    isCurrentLocation: Boolean(loc.isCurrentLocation),
  };
}

/**
 * Search curated places from PLACES_DATA
 * Fast in-memory search over cafes, attractions, viewpoints, stays, etc.
 */
export function searchCuratedPlaces(query, limit = 8) {
  if (!query || typeof query !== 'string' || !query.trim()) {
    return PLACES_DATA.slice(0, limit).map((p) => ({
      id: p.id,
      name: p.name,
      address: p.address || `${p.destination}, ${p.state || 'India'}`,
      destination: p.destination,
      state: p.state,
      latitude: p.latitude,
      longitude: p.longitude,
      category: p.category,
      rating: p.rating,
      image_url: p.image_url,
    }));
  }

  const q = query.trim().toLowerCase();
  const matches = [];

  for (const p of PLACES_DATA) {
    const nameMatch = (p.name || '').toLowerCase().includes(q);
    const destMatch = (p.destination || '').toLowerCase().includes(q);
    const addrMatch = (p.address || '').toLowerCase().includes(q);
    const catMatch = (p.category || '').toLowerCase().includes(q);

    if (nameMatch || destMatch || addrMatch || catMatch) {
      matches.push({
        id: p.id,
        name: p.name,
        address: p.address || `${p.destination}, ${p.state || 'India'}`,
        destination: p.destination,
        state: p.state,
        latitude: p.latitude,
        longitude: p.longitude,
        category: p.category,
        rating: p.rating,
        image_url: p.image_url,
        score: nameMatch ? 2 : 1,
      });
    }
  }

  matches.sort((a, b) => b.score - a.score);
  return matches.slice(0, limit);
}

/**
 * Free geocoding search using Open-Meteo API
 * Allows finding any town, city, landmark, or address in India
 */
export async function searchOpenMeteoGeocoding(query, limit = 5) {
  if (!query || !query.trim() || query.trim().length < 2) return [];

  try {
    const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
      query.trim()
    )}&count=${limit}&language=en&format=json`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);

    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);

    if (!res.ok) return [];
    const data = await res.json();

    if (!data?.results || !Array.isArray(data.results)) return [];

    return data.results.map((r) => {
      const parts = [r.name, r.admin1, r.country].filter(Boolean);
      return {
        id: `geo-${r.id || `${r.latitude}_${r.longitude}`}`,
        name: r.name,
        address: parts.join(', '),
        destination: r.admin1 || r.name,
        state: r.admin1 || null,
        latitude: r.latitude,
        longitude: r.longitude,
        category: 'Geocoded Location',
        isGeocoded: true,
      };
    });
  } catch (err) {
    // Non-critical fallback; fails gracefully if network unreachable
    return [];
  }
}

/**
 * Unified location search combining Curated Places and Geocoding
 */
export async function searchLocations(query, limit = 8) {
  const trimmed = (query || '').trim();
  const curated = searchCuratedPlaces(trimmed, limit);

  // If we already have plenty of exact curated matches, return them
  if (curated.length >= 4 || !trimmed || trimmed.length < 3) {
    return curated.map(normalizeLocation);
  }

  // Otherwise, supplement with Open-Meteo geocoding
  try {
    const external = await searchOpenMeteoGeocoding(trimmed, 5);
    // Deduplicate by proximity/name
    const combined = [...curated];
    for (const ext of external) {
      const exists = combined.some(
        (c) => c.name.toLowerCase() === ext.name.toLowerCase()
      );
      if (!exists) {
        combined.push(ext);
      }
    }
    return combined.slice(0, limit).map(normalizeLocation);
  } catch {
    return curated.map(normalizeLocation);
  }
}

/**
 * Request device foreground GPS location
 */
export async function getCurrentDeviceLocation() {
  try {
    if (!Location || !Location.requestForegroundPermissionsAsync) {
      return {
        success: false,
        error: 'Location service is not available on this platform.',
      };
    }

    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted') {
      return {
        success: false,
        error: 'Location permission was denied. Please grant location access in your device settings.',
      };
    }

    const pos = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.Balanced,
    });

    if (!pos?.coords) {
      return {
        success: false,
        error: 'Could not detect current GPS coordinates.',
      };
    }

    const { latitude, longitude } = pos.coords;

    // Attempt reverse geocoding to get a friendly address
    let address = 'Current Device Location';
    let destination = 'Nearby';
    let state = null;

    try {
      const [rev] = await Location.reverseGeocodeAsync({ latitude, longitude });
      if (rev) {
        const parts = [rev.street, rev.district || rev.subregion, rev.city, rev.region].filter(Boolean);
        if (parts.length > 0) address = parts.join(', ');
        destination = rev.city || rev.subregion || rev.region || 'Nearby';
        state = rev.region || null;
      }
    } catch {
      // Fallback to coordinates label
      address = `GPS Coordinates (${latitude.toFixed(4)}, ${longitude.toFixed(4)})`;
    }

    const locObj = normalizeLocation({
      id: 'current-device-location',
      name: destination !== 'Nearby' ? `Current Location (${destination})` : 'Current Location',
      address,
      destination,
      state,
      latitude,
      longitude,
      isCurrentLocation: true,
      category: 'Current GPS',
    });

    return {
      success: true,
      location: locObj,
    };
  } catch (err) {
    return {
      success: false,
      error: err?.message || 'Error accessing device GPS.',
    };
  }
}

/**
 * Calculates Haversine distance between two coordinates in kilometers
 */
export function calculateDistanceKm(lat1, lon1, lat2, lon2) {
  if (
    lat1 === null || lat1 === undefined ||
    lon1 === null || lon1 === undefined ||
    lat2 === null || lat2 === undefined ||
    lon2 === null || lon2 === undefined
  ) {
    return null;
  }

  const R = 6371; // Earth's radius in km
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const d = R * c;
  return Math.round(d * 10) / 10;
}
