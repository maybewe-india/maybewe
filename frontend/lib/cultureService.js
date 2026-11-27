// ============================================================================
// MaybeWe — Local Lore & Cultural Heritage Explorer Service
// Powered by Wikimedia & Wikipedia Open APIs (public-apis)
// Zero API keys required • HTTPS & CORS enabled • Historical facts & nearby sites
// ============================================================================

import safeStorage from './safeStorage.js';

const LORE_CACHE_PREFIX = '@maybewe_culture_lore_';
const HERITAGE_CACHE_PREFIX = '@maybewe_heritage_geo_';
const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 hour cache for static historical lore

const WIKIPEDIA_USER_AGENT = 'MaybeWe-Travel-Companion/1.0 (travel@maybewe.app)';

/**
 * Curated offline lore fallback for prime destinations
 */
const CURATED_CULTURE_FALLBACKS = {
  hampi: {
    title: 'Hampi Heritage',
    extract: 'A UNESCO World Heritage Site in Karnataka, Hampi was the capital of the 14th-century Vijayanagara Empire. Famous for boulder-strewn hills and monolithic stone architecture like the Virupaksha Temple and Stone Chariot.',
    category: 'UNESCO World Heritage',
    funFact: 'The musical pillars of the Vittala Temple produce 7 distinct musical notes when tapped lightly.',
  },
  jaipur: {
    title: 'Jaipur (The Pink City)',
    extract: 'Founded in 1727 by Maharaja Sawai Jai Singh II, Jaipur is India’s first planned city, painted terracotta pink in 1876 to welcome the Prince of Wales. Renowned for Hawa Mahal, Amer Fort, and astronomical observatories.',
    category: 'Royal Heritage',
    funFact: 'Hawa Mahal has 953 intricately carved jharokhas (casements) designed for royal ladies to view street festivals.',
  },
  varanasi: {
    title: 'Varanasi (Kashi)',
    extract: 'Among the world’s oldest continuously inhabited cities, perched on the sacred banks of the Ganges River. Revered as the spiritual capital of India, renowned for ancient ghats, morning boat rides, and the Ganga Aarti.',
    category: 'Spiritual & Ancient History',
    funFact: 'Mark Twain famously wrote that Varanasi is "older than history, older than tradition, older even than legend."',
  },
  goa: {
    title: 'Goa Heritage & Coastal Culture',
    extract: 'Influenced by over 450 years of Portuguese rule, Goa offers an exquisite fusion of Latin-Mediterranean architecture, whitewashed colonial cathedrals in Old Goa, and pristine Arabian Sea beaches.',
    category: 'Indo-Portuguese Culture',
    funFact: 'The Basilica of Bom Jesus holds the mortal remains of St. Francis Xavier and is an exemplar of baroque architecture.',
  },
  leh: {
    title: 'Leh & Ladakh Monastery Culture',
    extract: 'Perched in the high Himalayas at 3,500m elevation, Leh was a crucial crossroads on the ancient Silk Route, dotted with 1,000-year-old Buddhist gompas, whitewashed stupas, and prayer flags fluttering in the breeze.',
    category: 'High Altitude Himalayan Culture',
    funFact: 'Thiksey Monastery is renowned for its 12-story complex resembling the Potala Palace of Lhasa, Tibet.',
  },
};

/**
 * Clean place name for Wikipedia article search
 */
function normalizeArticleQuery(placeName) {
  if (!placeName) return '';
  return placeName
    .replace(/\s*(Fort|Palace|Beach|Temple|Valley|Lake|Ghat|National Park|Resort)\b/gi, '')
    .trim();
}

/**
 * Fetch verified cultural history and overview for a destination
 */
export async function getDestinationLore(placeName) {
  if (!placeName || typeof placeName !== 'string' || !placeName.trim()) return null;

  const cacheKey = `${LORE_CACHE_PREFIX}${placeName.toLowerCase().replace(/\s+/g, '_')}`;

  try {
    const cached = await safeStorage.getItem(cacheKey);
    if (cached) {
      const parsed = JSON.parse(cached);
      if (Date.now() - parsed.timestamp < CACHE_TTL_MS) {
        return parsed.data;
      }
    }
  } catch {}

  const cleanQuery = normalizeArticleQuery(placeName) || placeName;

  try {
    const url = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(cleanQuery)}`;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4000);

    const response = await fetch(url, {
      headers: { 'User-Agent': WIKIPEDIA_USER_AGENT },
      signal: controller.signal,
    });
    clearTimeout(timeout);

    if (response.ok) {
      const json = await response.json();
      if (json.extract) {
        const loreData = {
          title: json.title || placeName,
          description: json.description || 'Historic Destination',
          extract: json.extract,
          thumbnailUrl: json.thumbnail?.source || null,
          pageUrl: json.content_urls?.mobile?.page || `https://en.wikipedia.org/wiki/${encodeURIComponent(cleanQuery)}`,
          funFact: generateFunFactForPlace(cleanQuery),
          isLive: true,
        };

        safeStorage.setItem(cacheKey, JSON.stringify({ timestamp: Date.now(), data: loreData })).catch(() => {});
        return loreData;
      }
    }
  } catch (err) {
    // Offline or timeout
  }

  // Lookup in curated fallback
  const fallbackKey = Object.keys(CURATED_CULTURE_FALLBACKS).find(k => cleanQuery.toLowerCase().includes(k));
  if (fallbackKey) {
    const fb = CURATED_CULTURE_FALLBACKS[fallbackKey];
    return {
      title: fb.title,
      description: fb.category,
      extract: fb.extract,
      funFact: fb.funFact,
      thumbnailUrl: null,
      pageUrl: `https://en.wikipedia.org/wiki/${encodeURIComponent(cleanQuery)}`,
      isFallback: true,
    };
  }

  return {
    title: placeName,
    description: 'Cultural Landmark',
    extract: `${placeName} features rich cultural heritage, local traditions, and scenic exploration opportunities for curious solo travelers.`,
    funFact: 'Ask local shopkeepers or chai vendors for centuries-old oral stories that never made it into modern guidebooks.',
    thumbnailUrl: null,
    pageUrl: `https://en.wikipedia.org/wiki/${encodeURIComponent(cleanQuery)}`,
    isFallback: true,
  };
}

/**
 * Fetch nearby historical monuments and cultural points of interest using Wikipedia Geosearch
 */
export async function getNearbyHeritageSites(latitude, longitude, radiusMeters = 10000) {
  if (
    typeof latitude !== 'number' ||
    typeof longitude !== 'number' ||
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    Math.abs(latitude) > 90 ||
    Math.abs(longitude) > 180
  ) {
    return [];
  }

  const cacheKey = `${HERITAGE_CACHE_PREFIX}${latitude.toFixed(2)}_${longitude.toFixed(2)}`;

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
    const url = `https://en.wikipedia.org/w/api.php?action=query&list=geosearch&gscoord=${latitude}|${longitude}&gsradius=${radiusMeters}&gslimit=6&format=json&origin=*`;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 4500);

    const response = await fetch(url, {
      headers: { 'User-Agent': WIKIPEDIA_USER_AGENT },
      signal: controller.signal,
    });
    clearTimeout(timeout);

    if (response.ok) {
      const json = await response.json();
      const results = json?.query?.geosearch || [];

      const sites = results.map(site => ({
        id: String(site.pageid),
        title: site.title,
        distanceMeters: Math.round(site.dist),
        distanceKm: (site.dist / 1000).toFixed(1),
        latitude: site.lat,
        longitude: site.lon,
        wikiUrl: `https://en.wikipedia.org/?curid=${site.pageid}`,
      }));

      safeStorage.setItem(cacheKey, JSON.stringify({ timestamp: Date.now(), data: sites })).catch(() => {});
      return sites;
    }
  } catch (err) {
    // Offline or request failure
  }

  return [];
}

/**
 * Solo traveler adventure prompt generator for heritage spots
 */
export function getHeritageExplorationPrompt(siteTitle) {
  const prompts = [
    `Take an early morning photo of ${siteTitle} before crowds arrive.`,
    `Find a quiet vantage point near ${siteTitle} to journal or sketch.`,
    `Notice the masonry and architectural carvings at ${siteTitle}.`,
    `Meet up with a travel buddy to explore ${siteTitle} together.`,
  ];
  const idx = Math.abs(siteTitle.split('').reduce((acc, c) => acc + c.charCodeAt(0), 0)) % prompts.length;
  return prompts[idx];
}

function generateFunFactForPlace(placeName) {
  const key = placeName.toLowerCase();
  if (key.includes('hampi')) return CURATED_CULTURE_FALLBACKS.hampi.funFact;
  if (key.includes('jaipur')) return CURATED_CULTURE_FALLBACKS.jaipur.funFact;
  if (key.includes('varanasi')) return CURATED_CULTURE_FALLBACKS.varanasi.funFact;
  if (key.includes('goa')) return CURATED_CULTURE_FALLBACKS.goa.funFact;
  if (key.includes('leh')) return CURATED_CULTURE_FALLBACKS.leh.funFact;
  return 'Local architecture and folklore often encode astronomy, climate adaptations, and centuries of community celebrations.';
}
