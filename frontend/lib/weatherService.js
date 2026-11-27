// ============================================================================
// MaybeWe — Live Destination Weather & Solo Traveler Intelligence Service
// Powered by Open-Meteo Free Weather & Geocoding API (public-apis)
// Zero API keys required • HTTPS & CORS enabled • Real-time meteorological data
// ============================================================================

import safeStorage from './safeStorage.js';

const WEATHER_CACHE_PREFIX = '@maybewe_weather_cache_';
const CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour cache

/**
 * WMO Weather interpretation codes (WW) mapping to descriptions & icons
 * https://open-meteo.com/en/docs
 */
export const WMO_WEATHER_CODES = {
  0: { label: 'Clear sky', icon: 'sunny-outline', iconDay: 'sunny', iconNight: 'moon' },
  1: { label: 'Mainly clear', icon: 'partly-sunny-outline', iconDay: 'partly-sunny', iconNight: 'cloudy-night' },
  2: { label: 'Partly cloudy', icon: 'partly-sunny-outline', iconDay: 'partly-sunny', iconNight: 'cloudy-night' },
  3: { label: 'Overcast', icon: 'cloud-outline', iconDay: 'cloud', iconNight: 'cloud' },
  45: { label: 'Foggy', icon: 'cloudy-outline', iconDay: 'cloudy', iconNight: 'cloudy' },
  48: { label: 'Depositing rime fog', icon: 'cloudy-outline', iconDay: 'cloudy', iconNight: 'cloudy' },
  51: { label: 'Light drizzle', icon: 'rainy-outline', iconDay: 'rainy', iconNight: 'rainy' },
  53: { label: 'Moderate drizzle', icon: 'rainy-outline', iconDay: 'rainy', iconNight: 'rainy' },
  55: { label: 'Dense drizzle', icon: 'rainy-outline', iconDay: 'rainy', iconNight: 'rainy' },
  61: { label: 'Slight rain', icon: 'rainy-outline', iconDay: 'rainy', iconNight: 'rainy' },
  63: { label: 'Moderate rain', icon: 'rainy-outline', iconDay: 'rainy', iconNight: 'rainy' },
  65: { label: 'Heavy rain', icon: 'thunderstorm-outline', iconDay: 'thunderstorm', iconNight: 'thunderstorm' },
  71: { label: 'Slight snow', icon: 'snow-outline', iconDay: 'snow', iconNight: 'snow' },
  73: { label: 'Moderate snow', icon: 'snow-outline', iconDay: 'snow', iconNight: 'snow' },
  75: { label: 'Heavy snow', icon: 'snow-outline', iconDay: 'snow', iconNight: 'snow' },
  80: { label: 'Light rain showers', icon: 'rainy-outline', iconDay: 'rainy', iconNight: 'rainy' },
  81: { label: 'Moderate rain showers', icon: 'rainy-outline', iconDay: 'rainy', iconNight: 'rainy' },
  82: { label: 'Violent rain showers', icon: 'thunderstorm-outline', iconDay: 'thunderstorm', iconNight: 'thunderstorm' },
  95: { label: 'Thunderstorm', icon: 'thunderstorm-outline', iconDay: 'thunderstorm', iconNight: 'thunderstorm' },
  96: { label: 'Thunderstorm with hail', icon: 'thunderstorm-outline', iconDay: 'thunderstorm', iconNight: 'thunderstorm' },
  99: { label: 'Severe thunderstorm', icon: 'thunderstorm-outline', iconDay: 'thunderstorm', iconNight: 'thunderstorm' },
};

/**
 * Curated coordinate lookup for prime India destinations (fallback and instant resolution)
 */
export const KNOWN_DESTINATION_COORDINATES = {
  goa: { latitude: 15.2993, longitude: 74.1240, name: 'Goa', state: 'Goa' },
  manali: { latitude: 32.2432, longitude: 77.1892, name: 'Manali', state: 'Himachal Pradesh' },
  jaipur: { latitude: 26.9124, longitude: 75.7873, name: 'Jaipur', state: 'Rajasthan' },
  leh: { latitude: 34.1526, longitude: 77.5771, name: 'Leh', state: 'Ladakh' },
  hampi: { latitude: 15.3350, longitude: 76.4600, name: 'Hampi', state: 'Karnataka' },
  rishikesh: { latitude: 30.0869, longitude: 78.2676, name: 'Rishikesh', state: 'Uttarakhand' },
  varkala: { latitude: 8.7379, longitude: 76.7163, name: 'Varkala', state: 'Kerala' },
  gokarna: { latitude: 14.5479, longitude: 74.3188, name: 'Gokarna', state: 'Karnataka' },
  pondicherry: { latitude: 11.9416, longitude: 79.8083, name: 'Pondicherry', state: 'Puducherry' },
  srinagar: { latitude: 34.0837, longitude: 74.7973, name: 'Srinagar', state: 'Jammu & Kashmir' },
  darjeeling: { latitude: 27.0410, longitude: 88.2663, name: 'Darjeeling', state: 'West Bengal' },
  mumbai: { latitude: 19.0760, longitude: 72.8777, name: 'Mumbai', state: 'Maharashtra' },
  bengaluru: { latitude: 12.9716, longitude: 77.5946, name: 'Bengaluru', state: 'Karnataka' },
  delhi: { latitude: 28.6139, longitude: 77.2090, name: 'Delhi', state: 'Delhi' },
  varanasi: { latitude: 25.3176, longitude: 82.9739, name: 'Varanasi', state: 'Uttar Pradesh' },
  udaipur: { latitude: 24.5854, longitude: 73.7125, name: 'Udaipur', state: 'Rajasthan' },
  shimla: { latitude: 31.1048, longitude: 77.1734, name: 'Shimla', state: 'Himachal Pradesh' },
  kasol: { latitude: 32.0100, longitude: 77.3150, name: 'Kasol', state: 'Himachal Pradesh' },
};

/**
 * Resolve coordinates for a destination by query name.
 * Uses local fast lookup first, then falls back to Open-Meteo Geocoding API.
 */
export async function resolveCoordinates(placeName, stateName = '') {
  if (!placeName) return null;

  const cleanName = placeName.trim().toLowerCase();
  
  // 1. Instant match in known destination registry
  for (const [key, coords] of Object.entries(KNOWN_DESTINATION_COORDINATES)) {
    if (cleanName.includes(key) || key.includes(cleanName)) {
      return coords;
    }
  }

  // 2. Open-Meteo Geocoding API lookup (zero keys)
  try {
    const query = encodeURIComponent(stateName ? `${placeName}, ${stateName}` : placeName);
    const url = `https://geocoding-api.open-meteo.com/v1/search?name=${query}&count=1&language=en&format=json`;
    
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4000);

    const response = await fetch(url, { signal: controller.signal });
    clearTimeout(timeout);

    if (response.ok) {
      const data = await response.json();
      if (data?.results && data.results.length > 0) {
        const top = data.results[0];
        return {
          latitude: top.latitude,
          longitude: top.longitude,
          name: top.name,
          state: top.admin1 || stateName || '',
          country: top.country || 'India',
        };
      }
    }
  } catch (err) {
    // Network timeout or offline fallback
  }

  // Default coordinate fallback: Central India
  return { latitude: 20.5937, longitude: 78.9629, name: placeName, state: stateName };
}

/**
 * Fetch real-time weather and short forecast for given coordinates
 */
export async function getLiveDestinationWeather(latitude, longitude, destinationKey = '') {
  if (
    typeof latitude !== 'number' ||
    typeof longitude !== 'number' ||
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    Math.abs(latitude) > 90 ||
    Math.abs(longitude) > 180
  ) {
    return null;
  }

  const cacheKey = `${WEATHER_CACHE_PREFIX}${destinationKey || `${latitude.toFixed(2)}_${longitude.toFixed(2)}`}`;

  // Check storage cache
  try {
    const cached = await safeStorage.getItem(cacheKey);
    if (cached) {
      const parsed = JSON.parse(cached);
      if (Date.now() - parsed.timestamp < CACHE_TTL_MS) {
        return parsed.data;
      }
    }
  } catch {}

  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}&current=temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,uv_index_max&timezone=auto`;

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4500);

    const response = await fetch(url, { signal: controller.signal });
    clearTimeout(timeout);

    if (!response.ok) {
      throw new Error(`Weather service returned HTTP ${response.status}`);
    }

    const json = await response.json();
    const current = json.current || {};
    const daily = json.daily || {};

    const weatherCode = current.weather_code ?? 0;
    const weatherMeta = WMO_WEATHER_CODES[weatherCode] || { label: 'Fair', icon: 'partly-sunny-outline', iconDay: 'partly-sunny' };

    const weatherResult = {
      temperature: Math.round(current.temperature_2m ?? 24),
      feelsLike: Math.round(current.apparent_temperature ?? current.temperature_2m ?? 24),
      humidity: current.relative_humidity_2m ?? 50,
      windSpeed: Math.round(current.wind_speed_10m ?? 8),
      precipitation: current.precipitation ?? 0,
      weatherCode,
      conditionLabel: weatherMeta.label,
      iconName: weatherMeta.iconDay || 'partly-sunny',
      highTemp: daily.temperature_2m_max?.[0] != null ? Math.round(daily.temperature_2m_max[0]) : null,
      lowTemp: daily.temperature_2m_min?.[0] != null ? Math.round(daily.temperature_2m_min[0]) : null,
      rainChance: daily.precipitation_probability_max?.[0] ?? 0,
      uvIndex: daily.uv_index_max?.[0] != null ? Math.round(daily.uv_index_max[0]) : 5,
      fetchedAt: new Date().toISOString(),
    };

    // Calculate smart packing and solo travel recommendations
    weatherResult.advice = generateSoloTravelerWeatherAdvice(weatherResult);

    // Save to cache
    safeStorage.setItem(cacheKey, JSON.stringify({ timestamp: Date.now(), data: weatherResult })).catch(() => {});

    return weatherResult;
  } catch (err) {
    // Generate resilient offline estimate
    return getFallbackWeather(latitude, longitude);
  }
}

/**
 * Solo traveler contextual intelligence based on live weather data
 */
export function generateSoloTravelerWeatherAdvice(weather) {
  const { temperature, weatherCode, uvIndex, rainChance, windSpeed } = weather;
  const recommendedPacking = [];
  let activityTip = 'Great day for outdoor wandering and meeting other travelers.';
  let badgeColor = '#10B981'; // Green

  // Precipitation & Rain
  if (weatherCode >= 51 || rainChance >= 40) {
    recommendedPacking.push('Rain jacket or compact umbrella', 'Waterproof pouch for phone');
    activityTip = 'Monsoon / rain showers active. Perfect for cozy local cafe meetups, bookshops & art galleries.';
    badgeColor = '#3B82F6'; // Blue
  }

  // Extreme Sun / UV
  if (uvIndex >= 7 || temperature >= 30) {
    recommendedPacking.push('UV sunglasses', 'SPF 50+ Sunscreen', 'Breathable cotton apparel', 'Reusable water flask');
    activityTip = 'Strong sunshine. Best to explore temples/historic sights early morning or after 4:30 PM for sunset.';
    badgeColor = '#F59E0B'; // Amber
  }

  // Chilly / Mountain Cold
  if (temperature <= 16) {
    recommendedPacking.push('Thermal base layer', 'Fleece jacket or wool sweater', 'Warm beanie & socks');
    activityTip = 'Chilly mountain air. Ideal time for evening bonfires, hot chai sessions, and sunset ridge views.';
    badgeColor = '#6366F1'; // Indigo
  }

  // High Wind
  if (windSpeed >= 20) {
    recommendedPacking.push('Windbreaker jacket');
  }

  if (recommendedPacking.length === 0) {
    recommendedPacking.push('Comfortable walking sneakers', 'Light daypack', 'Hydration bottle');
  }

  return {
    activityTip,
    packingSuggestions: recommendedPacking,
    badgeColor,
  };
}

/**
 * Resilient fallback when offline
 */
function getFallbackWeather(lat, lng) {
  const isHighAltitude = lat > 30; // Northern Himalayas
  const temp = isHighAltitude ? 14 : 26;

  return {
    temperature: temp,
    feelsLike: temp,
    humidity: 50,
    windSpeed: 8,
    precipitation: 0,
    weatherCode: 1,
    conditionLabel: 'Partly sunny',
    iconName: 'partly-sunny',
    highTemp: temp + 3,
    lowTemp: temp - 4,
    rainChance: 10,
    uvIndex: 6,
    isFallback: true,
    advice: {
      activityTip: 'Favorable travel conditions. Ideal for casual destination exploration.',
      packingSuggestions: ['Comfortable walking shoes', 'Daypack', 'Water bottle'],
      badgeColor: '#10B981',
    },
  };
}
