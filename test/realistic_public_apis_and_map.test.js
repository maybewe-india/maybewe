import test from 'node:test';
import assert from 'node:assert/strict';

import {
  WMO_WEATHER_CODES,
  KNOWN_DESTINATION_COORDINATES,
  resolveCoordinates,
  generateSoloTravelerWeatherAdvice,
  getLiveDestinationWeather,
} from '../frontend/lib/weatherService.js';

import {
  getDestinationLore,
  getNearbyHeritageSites,
  getHeritageExplorationPrompt,
} from '../frontend/lib/cultureService.js';

import {
  SUPPORTED_CURRENCIES,
  FALLBACK_RATES_BASE_USD,
  convertCurrency,
  formatCurrencyValue,
  calculateSplitBill,
  getExchangeRates,
} from '../frontend/lib/currencyService.js';

import {
  ADVENTURE_QUEST_CATEGORIES,
  CURATED_TRAVEL_QUESTS,
  getAdventureQuests,
  generateDestinationIcebreaker,
} from '../frontend/lib/adventureQuests.js';

import { INDIA_STATES_DATA } from '../frontend/data/indiaDestinations.js';

// ============================================================================
// 1. OPEN-METEO WEATHER & GEOCODING REALISTIC TESTING
// ============================================================================
test('Area 1: Open-Meteo Weather & Geocoding Realistic Testing', async (t) => {
  await t.test('Valid coordinates produce complete weather schema with sensible bounds', async () => {
    // Goa coordinates: 15.2993, 74.1240
    const weather = await getLiveDestinationWeather(15.2993, 74.1240, 'test_realistic_goa');
    assert.ok(weather, 'Weather response must exist');
    assert.ok(typeof weather.temperature === 'number', 'Temperature must be a number');
    assert.ok(weather.temperature >= -40 && weather.temperature <= 60, `Temperature ${weather.temperature}°C must be physically reasonable`);
    assert.ok(typeof weather.feelsLike === 'number', 'Feels like must be a number');
    assert.ok(typeof weather.humidity === 'number', 'Humidity must be a number');
    assert.ok(weather.humidity >= 0 && weather.humidity <= 100, 'Humidity must be 0-100%');
    assert.ok(weather.conditionLabel, 'Condition label must not be empty');
    assert.ok(weather.advice, 'Travel advice must be generated');
  });

  await t.test('Invalid coordinates (NaN, out-of-bounds, non-numbers) return null safely', async () => {
    assert.equal(await getLiveDestinationWeather(NaN, 74.12), null);
    assert.equal(await getLiveDestinationWeather(15.29, NaN), null);
    assert.equal(await getLiveDestinationWeather(999, 74.12), null); // Invalid latitude > 90
    assert.equal(await getLiveDestinationWeather(15.29, -999), null); // Invalid longitude < -180
    assert.equal(await getLiveDestinationWeather('15.29', '74.12'), null); // String instead of number
    assert.equal(await getLiveDestinationWeather(null, null), null);
  });

  await t.test('Geocoding handles known, unknown, empty, and special-character queries', async () => {
    const known = await resolveCoordinates('Shimla');
    assert.ok(known);
    assert.equal(known.latitude, 31.1048);

    const empty = await resolveCoordinates('');
    assert.equal(empty, null);

    const nullQuery = await resolveCoordinates(null);
    assert.equal(nullQuery, null);

    // Resilient fallback for arbitrary unknown text
    const unknown = await resolveCoordinates('NonExistentXYZ12345Place');
    assert.ok(unknown);
    assert.ok(typeof unknown.latitude === 'number');
    assert.ok(typeof unknown.longitude === 'number');
  });

  await t.test('Weather advice correctly triggers monsoonal, extreme heat, and alpine cold rules', () => {
    // Monsoonal / Rainy
    const rainy = generateSoloTravelerWeatherAdvice({
      temperature: 23,
      weatherCode: 65, // Heavy rain
      uvIndex: 2,
      rainChance: 90,
      windSpeed: 20,
    });
    assert.ok(rainy.packingSuggestions.some(p => p.toLowerCase().includes('rain') || p.toLowerCase().includes('umbrella')));
    assert.ok(rainy.activityTip.toLowerCase().includes('rain') || rainy.activityTip.toLowerCase().includes('monsoon'));
    assert.equal(rainy.badgeColor, '#3B82F6');

    // Extreme Heat & High UV
    const hot = generateSoloTravelerWeatherAdvice({
      temperature: 38,
      weatherCode: 0,
      uvIndex: 10,
      rainChance: 0,
      windSpeed: 5,
    });
    assert.ok(hot.packingSuggestions.some(p => p.toLowerCase().includes('sunscreen') || p.toLowerCase().includes('sunglasses')));
    assert.equal(hot.badgeColor, '#F59E0B');

    // Mountain cold
    const alpine = generateSoloTravelerWeatherAdvice({
      temperature: 4,
      weatherCode: 71,
      uvIndex: 3,
      rainChance: 10,
      windSpeed: 15,
    });
    assert.ok(alpine.packingSuggestions.some(p => p.toLowerCase().includes('thermal') || p.toLowerCase().includes('fleece')));
    assert.equal(alpine.badgeColor, '#6366F1');
  });
});

// ============================================================================
// 2. WIKIPEDIA / WIKIMEDIA CULTURE & HERITAGE REALISTIC TESTING
// ============================================================================
test('Area 2: Wikipedia/Wikimedia Culture & Heritage Realistic Testing', async (t) => {
  await t.test('Destination lore returns rich extract, fun fact, and valid page link', async () => {
    const lore = await getDestinationLore('Hampi');
    assert.ok(lore);
    assert.ok(lore.title.includes('Hampi'));
    assert.ok(lore.extract.length > 30);
    assert.ok(lore.funFact, 'Must include interesting travel fun fact');
    assert.ok(lore.pageUrl.startsWith('https://'), 'Must provide HTTPS Wikipedia link');
  });

  await t.test('Destinations without Wikipedia article fall back gracefully without breaking', async () => {
    const unknownLore = await getDestinationLore('NonExistentMonastery99999XYZ');
    assert.ok(unknownLore);
    assert.equal(unknownLore.title, 'NonExistentMonastery99999XYZ');
    assert.ok(unknownLore.extract.length > 20);
    assert.ok(unknownLore.funFact);
    assert.equal(unknownLore.isFallback, true);
  });

  await t.test('Invalid inputs (null, empty, non-string) return null safely', async () => {
    assert.equal(await getDestinationLore(''), null);
    assert.equal(await getDestinationLore('   '), null);
    assert.equal(await getDestinationLore(null), null);
    assert.equal(await getDestinationLore(undefined), null);
  });

  await t.test('getNearbyHeritageSites validates coordinates and returns structured array', async () => {
    // Valid coordinates
    const sites = await getNearbyHeritageSites(15.3350, 76.4600, 10000);
    assert.ok(Array.isArray(sites));

    // Invalid coordinates
    assert.deepEqual(await getNearbyHeritageSites(NaN, 76.46), []);
    assert.deepEqual(await getNearbyHeritageSites(15.33, NaN), []);
    assert.deepEqual(await getNearbyHeritageSites(999, 76.46), []);
    assert.deepEqual(await getNearbyHeritageSites(15.33, 999), []);
    assert.deepEqual(await getNearbyHeritageSites('15.33', '76.46'), []);
  });

  await t.test('getHeritageExplorationPrompt generates engaging deterministic prompts', () => {
    const prompt1 = getHeritageExplorationPrompt('Virupaksha Temple');
    assert.ok(typeof prompt1 === 'string');
    assert.ok(prompt1.includes('Virupaksha Temple'));

    const prompt2 = getHeritageExplorationPrompt('Amer Fort');
    assert.ok(prompt2.includes('Amer Fort'));
  });
});

// ============================================================================
// 3. FRANKFURTER CURRENCY REALISTIC TESTING
// ============================================================================
test('Area 3: Frankfurter Currency Realistic Testing', async (t) => {
  await t.test('Real or fallback exchange rate structure is complete', async () => {
    const ratesData = await getExchangeRates();
    assert.ok(ratesData);
    assert.ok(ratesData.rates);
    assert.equal(typeof ratesData.rates.USD, 'number');
    assert.equal(typeof ratesData.rates.INR, 'number');
    assert.equal(typeof ratesData.rates.EUR, 'number');
    assert.equal(typeof ratesData.rates.GBP, 'number');
  });

  await t.test('Conversions, reverse conversions, and cross-currency conversions calculate accurately', () => {
    // 100 USD -> INR
    const usdToInr = convertCurrency(100, 'USD', 'INR', FALLBACK_RATES_BASE_USD);
    assert.equal(usdToInr, 9330);

    // Reverse: 9330 INR -> USD
    const inrToUsd = convertCurrency(9330, 'INR', 'USD', FALLBACK_RATES_BASE_USD);
    assert.equal(inrToUsd, 100);

    // Cross: EUR -> GBP
    const eurToGbp = convertCurrency(100, 'EUR', 'GBP', FALLBACK_RATES_BASE_USD);
    assert.ok(eurToGbp > 0);
    assert.equal(Math.round(eurToGbp), 84); // (100 / 0.91) * 0.76 ≈ 83.52 -> 84

    // Same currency identity
    assert.equal(convertCurrency(250, 'EUR', 'EUR'), 250);
  });

  await t.test('Invalid amounts (negative, NaN, strings) are guarded and clamped to 0', () => {
    assert.equal(convertCurrency(-500, 'USD', 'INR'), 0);
    assert.equal(convertCurrency(NaN, 'USD', 'INR'), 0);
    assert.equal(convertCurrency('abc', 'USD', 'INR'), 0);
  });

  await t.test('Bill splitting calculates accurate per-person amounts in INR and foreign currency', () => {
    const split3 = calculateSplitBill(3000, 3, 'USD', FALLBACK_RATES_BASE_USD);
    assert.equal(split3.perPersonINR, 1000);
    assert.equal(split3.travelers, 3);
    assert.equal(split3.formattedPerPersonINR, '₹1,000');
    assert.ok(split3.formattedPerPersonForeign.includes('$'));

    // Edge cases: 0 travelers, negative bill
    const splitZero = calculateSplitBill(1000, 0, 'USD', FALLBACK_RATES_BASE_USD);
    assert.equal(splitZero.travelers, 1); // Clamped to at least 1 traveler

    const splitNegative = calculateSplitBill(-500, 2, 'USD', FALLBACK_RATES_BASE_USD);
    assert.equal(splitNegative.totalINR, 0);
    assert.equal(splitNegative.perPersonINR, 0);
  });

  await t.test('Currency formatting uses proper locale symbols', () => {
    assert.equal(formatCurrencyValue(150000, 'INR'), '₹1,50,000');
    assert.equal(formatCurrencyValue(125.5, 'USD'), '$125.50');
    assert.equal(formatCurrencyValue(89.9, 'EUR'), '€89.90');
    assert.equal(formatCurrencyValue(50, 'GBP'), '£50.00');
  });
});

// ============================================================================
// 4. TRAVEL ADVENTURE QUESTS REALISTIC TESTING
// ============================================================================
test('Area 4: Travel Adventure Quests Realistic Testing', async (t) => {
  await t.test('All categories and difficulty tiers are covered in curated quests', () => {
    const categories = ['culture', 'food', 'photo', 'social'];
    for (const cat of categories) {
      const quests = getAdventureQuests(cat);
      assert.ok(quests.length > 0, `Category ${cat} must have quests`);
      for (const q of quests) {
        assert.ok(q.id && q.title && q.description && q.points > 0);
        assert.ok(['Easy', 'Medium', 'Hard'].includes(q.difficulty));
        assert.ok(q.badge && q.icebreaker);
      }
    }
  });

  await t.test('Personalized icebreaker generation works for all destinations', () => {
    const dests = ['Goa', 'Kerala', 'Himachal Pradesh', 'Meghalaya', 'Ladakh'];
    for (const d of dests) {
      const prompt = generateDestinationIcebreaker(d);
      assert.ok(prompt.includes(d));
    }
  });

  await t.test('Quest sharing message format is clean and chat-compatible', () => {
    const quest = CURATED_TRAVEL_QUESTS[0];
    const destination = 'Manali';
    const message = `🎒 MaybeWe Solo Travel Quest: ${quest.title} (+${quest.points} XP)\n\n${quest.description}\n\n💡 Icebreaker: ${quest.icebreaker}\n\nAre you up for this challenge in ${destination}? Let's do it together!`;

    assert.ok(message.includes('🎒 MaybeWe Solo Travel Quest'));
    assert.ok(message.includes(quest.title));
    assert.ok(message.includes(destination));
    // Verify it doesn't contain undefined or NaN
    assert.ok(!message.includes('undefined'));
    assert.ok(!message.includes('NaN'));
  });
});

// ============================================================================
// 5. EXISTING INDIA TRAVEL MAP ARCHITECTURE & INTERACTIONS
// ============================================================================
test('Area 5: IndiaTravelMap State & Region Interaction Testing', async (t) => {
  await t.test('All 36 States & UTs in INDIA_STATES_DATA have defined regions and capitals', () => {
    assert.ok(INDIA_STATES_DATA.length >= 36);
    const validRegions = new Set(['North', 'South', 'West', 'East', 'Central', 'North-East', 'Union Territory']);

    for (const state of INDIA_STATES_DATA) {
      assert.ok(state.id && state.name && state.capital);
      assert.ok(state.region, `State ${state.name} must have a region`);
      assert.ok(state.description, `State ${state.name} must have a description`);
    }
  });

  await t.test('Region filters partition states accurately', () => {
    const northStates = INDIA_STATES_DATA.filter(s => s.region === 'North');
    const southStates = INDIA_STATES_DATA.filter(s => s.region === 'South');
    const eastStates = INDIA_STATES_DATA.filter(s => s.region === 'East');
    const westStates = INDIA_STATES_DATA.filter(s => s.region === 'West');
    const centralStates = INDIA_STATES_DATA.filter(s => s.region === 'Central');
    const neStates = INDIA_STATES_DATA.filter(s => s.region === 'North-East');
    const islandsStates = INDIA_STATES_DATA.filter(s => s.region === 'Islands');
    const utStates = INDIA_STATES_DATA.filter(s => s.type === 'Union Territory');

    assert.ok(northStates.length > 0);
    assert.ok(southStates.length > 0);
    assert.ok(eastStates.length > 0);
    assert.ok(westStates.length > 0);
    assert.ok(centralStates.length > 0);
    assert.ok(neStates.length > 0);
    assert.ok(islandsStates.length > 0);
    assert.ok(utStates.length > 0);

    const totalFiltered =
      northStates.length +
      southStates.length +
      eastStates.length +
      westStates.length +
      centralStates.length +
      neStates.length +
      islandsStates.length;
    assert.equal(totalFiltered, INDIA_STATES_DATA.length);
  });
});

// ============================================================================
// 6. INTEGRATION WITH PLACEDETAILMODAL & TRIPTIMELINEVIEW
// ============================================================================
test('Area 6: PlaceDetailModal & TripTimelineView Component Integration', async (t) => {
  const fs = await import('node:fs');
  const path = await import('node:path');

  await t.test('PlaceDetailModal imports and renders LiveWeatherBadge, CultureLoreCard, and QuestModal', () => {
    const content = fs.readFileSync(path.resolve('frontend/components/PlaceDetailModal.jsx'), 'utf-8');
    assert.ok(content.includes('import LiveWeatherBadge from \'./LiveWeatherBadge\';'));
    assert.ok(content.includes('import CultureLoreCard from \'./CultureLoreCard\';'));
    assert.ok(content.includes('import TravelAdventureQuestModal from \'./TravelAdventureQuestModal\';'));
    assert.ok(content.includes('<LiveWeatherBadge'));
    assert.ok(content.includes('<CultureLoreCard'));
    assert.ok(content.includes('<TravelAdventureQuestModal'));
  });

  await t.test('TripTimelineView imports and renders LiveWeatherBadge and CurrencyConverterModal', () => {
    const content = fs.readFileSync(path.resolve('frontend/components/TripTimelineView.jsx'), 'utf-8');
    assert.ok(content.includes('import LiveWeatherBadge from \'./LiveWeatherBadge\';'));
    assert.ok(content.includes('import CurrencyConverterModal from \'./CurrencyConverterModal\';'));
    assert.ok(content.includes('<LiveWeatherBadge'));
    assert.ok(content.includes('<CurrencyConverterModal'));
  });
});
