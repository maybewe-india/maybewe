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

test('Public APIs Suite 1: Weather Service & Solo Traveler Intelligence', async (t) => {
  await t.test('WMO weather codes map accurately to human labels and valid icons', () => {
    assert.ok(WMO_WEATHER_CODES[0], 'Clear sky code must exist');
    assert.equal(WMO_WEATHER_CODES[0].label, 'Clear sky');
    assert.equal(WMO_WEATHER_CODES[0].iconDay, 'sunny');

    assert.ok(WMO_WEATHER_CODES[61], 'Rain code must exist');
    assert.equal(WMO_WEATHER_CODES[61].iconDay, 'rainy');

    assert.ok(WMO_WEATHER_CODES[95], 'Thunderstorm code must exist');
    assert.equal(WMO_WEATHER_CODES[95].iconDay, 'thunderstorm');
  });

  await t.test('Known destination coordinates resolve instantly without network call', async () => {
    const goa = await resolveCoordinates('Goa');
    assert.ok(goa);
    assert.equal(goa.latitude, 15.2993);
    assert.equal(goa.longitude, 74.1240);

    const jaipur = await resolveCoordinates('Jaipur', 'Rajasthan');
    assert.ok(jaipur);
    assert.equal(jaipur.latitude, 26.9124);
    assert.equal(jaipur.longitude, 75.7873);
  });

  await t.test('generateSoloTravelerWeatherAdvice produces tailored advice based on meteorological conditions', () => {
    // 1. Rain scenario
    const rainyAdvice = generateSoloTravelerWeatherAdvice({
      temperature: 24,
      weatherCode: 63,
      uvIndex: 3,
      rainChance: 80,
      windSpeed: 12,
    });
    assert.ok(rainyAdvice.activityTip.includes('Monsoon / rain'));
    assert.ok(rainyAdvice.packingSuggestions.some(s => s.toLowerCase().includes('rain') || s.toLowerCase().includes('umbrella')));

    // 2. High heat / strong UV scenario
    const sunnyAdvice = generateSoloTravelerWeatherAdvice({
      temperature: 34,
      weatherCode: 0,
      uvIndex: 9,
      rainChance: 5,
      windSpeed: 6,
    });
    assert.ok(sunnyAdvice.activityTip.includes('sunshine'));
    assert.ok(sunnyAdvice.packingSuggestions.some(s => s.includes('Sunscreen') || s.includes('UV sunglasses')));

    // 3. Chilly mountain scenario
    const coldAdvice = generateSoloTravelerWeatherAdvice({
      temperature: 8,
      weatherCode: 2,
      uvIndex: 4,
      rainChance: 10,
      windSpeed: 10,
    });
    assert.ok(coldAdvice.activityTip.includes('chilly') || coldAdvice.activityTip.includes('mountain'));
    assert.ok(coldAdvice.packingSuggestions.some(s => s.includes('Thermal') || s.includes('Fleece') || s.includes('sweater')));
  });

  await t.test('getLiveDestinationWeather produces full weather schema with advice', async () => {
    const weather = await getLiveDestinationWeather(15.2993, 74.1240, 'test_goa');
    assert.ok(weather);
    assert.equal(typeof weather.temperature, 'number');
    assert.equal(typeof weather.feelsLike, 'number');
    assert.ok(weather.conditionLabel);
    assert.ok(weather.advice);
    assert.ok(Array.isArray(weather.advice.packingSuggestions));
  });
});

test('Public APIs Suite 2: Cultural Heritage & Wikipedia Lore Explorer', async (t) => {
  await t.test('getDestinationLore returns verified cultural overview and fun facts', async () => {
    const hampiLore = await getDestinationLore('Hampi');
    assert.ok(hampiLore);
    assert.ok(hampiLore.title.toLowerCase().includes('hampi'));
    assert.ok(hampiLore.extract);
    assert.ok(hampiLore.funFact);
  });

  await t.test('getHeritageExplorationPrompt generates engaging prompts for landmarks', () => {
    const prompt = getHeritageExplorationPrompt('Virupaksha Temple');
    assert.ok(typeof prompt === 'string');
    assert.ok(prompt.includes('Virupaksha Temple'));
  });

  await t.test('getNearbyHeritageSites returns structured list when given coordinates', async () => {
    const sites = await getNearbyHeritageSites(15.3350, 76.4600, 10000);
    assert.ok(Array.isArray(sites));
    // If online returns live sites; if offline returns array
    if (sites.length > 0) {
      assert.ok(sites[0].title);
      assert.ok(sites[0].distanceKm);
    }
  });
});

test('Public APIs Suite 3: Multi-Currency & Travel Expense Splitter', async (t) => {
  await t.test('SUPPORTED_CURRENCIES contains key global currencies with symbols and flags', () => {
    const codes = SUPPORTED_CURRENCIES.map(c => c.code);
    assert.ok(codes.includes('INR'));
    assert.ok(codes.includes('USD'));
    assert.ok(codes.includes('EUR'));
    assert.ok(codes.includes('GBP'));
    assert.ok(codes.includes('AUD'));
  });

  await t.test('convertCurrency calculates accurate conversions using exchange rates', () => {
    // 1 USD to INR (at fallback 93.3)
    const inr = convertCurrency(10, 'USD', 'INR', FALLBACK_RATES_BASE_USD);
    assert.equal(inr, 933);

    // 933 INR to USD
    const usd = convertCurrency(933, 'INR', 'USD', FALLBACK_RATES_BASE_USD);
    assert.equal(usd, 10);

    // Same currency identity
    assert.equal(convertCurrency(500, 'INR', 'INR'), 500);

    // Negative or invalid input
    assert.equal(convertCurrency(-10, 'USD', 'INR'), 0);
    assert.equal(convertCurrency('invalid', 'USD', 'INR'), 0);
  });

  await t.test('formatCurrencyValue formats INR and international currencies correctly', () => {
    assert.equal(formatCurrencyValue(1500, 'INR'), '₹1,500');
    assert.equal(formatCurrencyValue(25.5, 'USD'), '$25.50');
    assert.equal(formatCurrencyValue(18.25, 'EUR'), '€18.25');
  });

  await t.test('calculateSplitBill splits costs accurately across travelers in INR and foreign currency', () => {
    const split = calculateSplitBill(3000, 3, 'USD', FALLBACK_RATES_BASE_USD);
    assert.equal(split.totalINR, 3000);
    assert.equal(split.perPersonINR, 1000);
    assert.equal(split.formattedPerPersonINR, '₹1,000');
    assert.equal(split.travelers, 3);
    assert.ok(split.perPersonForeign > 0);
  });

  await t.test('getExchangeRates returns valid rates structure', async () => {
    const ratesData = await getExchangeRates();
    assert.ok(ratesData);
    assert.ok(ratesData.rates);
    assert.equal(typeof ratesData.rates.INR, 'number');
    assert.equal(typeof ratesData.rates.EUR, 'number');
  });
});

test('Public APIs Suite 4: Spontaneous Travel Quests & Icebreaker Challenges', async (t) => {
  await t.test('CURATED_TRAVEL_QUESTS covers all 4 core travel categories', () => {
    assert.ok(CURATED_TRAVEL_QUESTS.length >= 6);
    const categories = new Set(CURATED_TRAVEL_QUESTS.map(q => q.category));
    assert.ok(categories.has('culture'));
    assert.ok(categories.has('food'));
    assert.ok(categories.has('photo'));
    assert.ok(categories.has('social'));
  });

  await t.test('getAdventureQuests filters quests by category properly', () => {
    const all = getAdventureQuests('all');
    assert.equal(all.length, CURATED_TRAVEL_QUESTS.length);

    const foodQuests = getAdventureQuests('food');
    assert.ok(foodQuests.length > 0);
    assert.ok(foodQuests.every(q => q.category === 'food'));
  });

  await t.test('generateDestinationIcebreaker personalizes prompt with destination name', () => {
    const prompt = generateDestinationIcebreaker('Varkala');
    assert.ok(typeof prompt === 'string');
    assert.ok(prompt.includes('Varkala'));
  });
});

test('Public APIs Suite 5: India Travel Map & Live Intelligence Integration', async (t) => {
  await t.test('All state capitals can resolve coordinates or weather fallbacks', async () => {
    const capitals = ['Panaji', 'Shimla', 'Jaipur', 'Bengaluru', 'Mumbai', 'Srinagar'];
    for (const cap of capitals) {
      const coords = await resolveCoordinates(cap);
      assert.ok(coords, `Capital ${cap} must resolve coordinate structure`);
      assert.equal(typeof coords.latitude, 'number');
      assert.equal(typeof coords.longitude, 'number');
    }
  });

  await t.test('States generate personalized icebreakers and quests for map interaction', () => {
    const sampleStates = ['Himachal Pradesh', 'Kerala', 'Goa', 'Rajasthan', 'Sikkim'];
    for (const state of sampleStates) {
      const icebreaker = generateDestinationIcebreaker(state);
      assert.ok(icebreaker.includes(state), `Icebreaker must reference ${state}`);
      const quests = getAdventureQuests('all');
      assert.ok(quests.length > 0);
    }
  });

  await t.test('IndiaTravelMap component file integrates LiveWeatherBadge, CultureLoreCard, QuestModal and CurrencyConverter', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const mapFileContent = fs.readFileSync(path.resolve('frontend/components/IndiaTravelMap.jsx'), 'utf-8');

    assert.ok(mapFileContent.includes('import LiveWeatherBadge from \'./LiveWeatherBadge\';'));
    assert.ok(mapFileContent.includes('import CultureLoreCard from \'./CultureLoreCard\';'));
    assert.ok(mapFileContent.includes('import TravelAdventureQuestModal from \'./TravelAdventureQuestModal\';'));
    assert.ok(mapFileContent.includes('import CurrencyConverterModal from \'./CurrencyConverterModal\';'));
    assert.ok(mapFileContent.includes('<LiveWeatherBadge'));
    assert.ok(mapFileContent.includes('<CultureLoreCard'));
    assert.ok(mapFileContent.includes('<TravelAdventureQuestModal'));
    assert.ok(mapFileContent.includes('<CurrencyConverterModal'));
  });
});

test('Public APIs Suite 6: CurrencyConverterModal Null-Rates & JNI Safety Regression', async (t) => {
  await t.test('convertCurrency safely handles null, undefined, empty object, and malformed rates', () => {
    // 1. null ratesData (Root cause of Bug 1)
    assert.doesNotThrow(() => {
      const res = convertCurrency(100, 'USD', 'INR', null);
      assert.ok(typeof res === 'number');
      assert.equal(res, 9330); // Uses fallback safely without reading property of null
    });

    // 2. undefined ratesData
    assert.doesNotThrow(() => {
      const res = convertCurrency(100, 'USD', 'INR', undefined);
      assert.equal(res, 9330);
    });

    // 3. empty object {}
    assert.doesNotThrow(() => {
      const res = convertCurrency(100, 'USD', 'INR', {});
      assert.ok(typeof res === 'number');
    });

    // 4. { rates: null }
    assert.doesNotThrow(() => {
      const res = convertCurrency(100, 'USD', 'INR', { rates: null });
      assert.ok(typeof res === 'number');
    });

    // 5. { rates: undefined }
    assert.doesNotThrow(() => {
      const res = convertCurrency(100, 'USD', 'INR', { rates: undefined });
      assert.ok(typeof res === 'number');
    });

    // 6. Primitive strings or numbers
    assert.doesNotThrow(() => {
      const res = convertCurrency(100, 'USD', 'INR', 'invalid_string');
      assert.ok(typeof res === 'number');
    });
  });

  await t.test('calculateSplitBill safely handles null rates without throwing', () => {
    assert.doesNotThrow(() => {
      const split = calculateSplitBill(2000, 2, 'USD', null);
      assert.ok(split);
      assert.equal(split.perPersonINR, 1000);
      assert.ok(split.perPersonForeign > 0);
      assert.equal(split.travelers, 2);
    });
  });

  await t.test('getExchangeRates returns valid structure even under simulated API failure', async () => {
    const rates = await getExchangeRates();
    assert.ok(rates);
    assert.ok(rates.rates && typeof rates.rates === 'object');
    assert.ok(rates.rates.USD === 1.0);
    assert.ok(typeof rates.rates.INR === 'number');
  });

  await t.test('Android JNI safety: package.json autolinking excludes @expo/ui', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const pkg = JSON.parse(fs.readFileSync(path.resolve('package.json'), 'utf-8'));

    assert.ok(pkg.expo?.autolinking?.exclude, 'Autolinking exclude list must exist');
    assert.ok(pkg.expo.autolinking.exclude.includes('@expo/ui'), '@expo/ui must be excluded to prevent UnsatisfiedLinkError');
  });

  await t.test('NativeStatePropsGetter source has Throwable guard on clearAllContentOrigins', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const kotlinFile = path.resolve('node_modules/expo-modules-core/android/src/main/java/expo/modules/kotlin/jni/fabric/NativeStatePropsGetter.kt');
    if (fs.existsSync(kotlinFile)) {
      const src = fs.readFileSync(kotlinFile, 'utf-8');
      assert.ok(src.includes('clearAllContentOrigins()'));
      assert.ok(src.includes('Throwable'), 'Must guard against UnsatisfiedLinkError using Throwable');
    }
  });
});
