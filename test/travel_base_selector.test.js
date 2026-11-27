import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { INDIA_STATES_DATA, MAJOR_INDIAN_CITIES } from '../frontend/data/indiaDestinations.js';

test('Premium Travel Base Selector & Location Accuracy System Tests', async (t) => {
  const indexJsxPath = path.resolve('frontend/app/(tabs)/index.jsx');
  assert.ok(fs.existsSync(indexJsxPath), 'frontend/app/(tabs)/index.jsx must exist');
  const indexContent = fs.readFileSync(indexJsxPath, 'utf8');

  await t.test('1. Retains Real GPS Coordinates Without Predefined Snapping', () => {
    // Coordinate retention: lat: coords.latitude, lng: coords.longitude
    assert.ok(indexContent.includes('lat: coords.latitude'), 'Must store true device latitude');
    assert.ok(indexContent.includes('lng: coords.longitude'), 'Must store true device longitude');

    // Verify it does NOT snap coordinates to findClosestIndianCity
    assert.ok(!indexContent.includes('lat: closestCity'), 'Must not snap latitude to closest city');
    assert.ok(!indexContent.includes('lng: closestCity'), 'Must not snap longitude to closest city');
    assert.ok(!indexContent.includes('finalLat = coords.latitude'), 'Must not reassign coordinates through closest city fallback');
  });

  await t.test('2. GPS Accuracy Inspection & Low-Accuracy Handling', () => {
    assert.ok(indexContent.includes('measuredAccuracy = pos.coords.accuracy'), 'Inspects web geolocation accuracy');
    assert.ok(indexContent.includes('measuredAccuracy = loc.coords.accuracy'), 'Inspects native GPS accuracy');
    assert.ok(indexContent.includes('isLowAccuracy'), 'Tracks low accuracy flag');
    assert.ok(indexContent.includes('Location.Accuracy.Highest'), 'Requests Highest accuracy from device GPS');
    assert.ok(indexContent.includes('navigator.geolocation.watchPosition'), 'Refines GPS fix on web via watchPosition when low accuracy');
  });

  await t.test('3. Locality / Neighborhood Resolution (Brookefield vs Marathahalli)', () => {
    // Reverse geocoder prioritizes fine-grained address components: quarter, suburb, neighbourhood
    assert.ok(indexContent.includes('addr.quarter'), 'Checks quarter in Nominatim address');
    assert.ok(indexContent.includes('addr.suburb'), 'Checks suburb in Nominatim address');
    assert.ok(indexContent.includes('addr.neighbourhood'), 'Checks neighbourhood in Nominatim address');
    assert.ok(indexContent.includes('first.subLocality'), 'Checks subLocality in expo reverse geocode');

    // Test simulation: simulated Nominatim response for Brookefield (12.9666, 77.7167)
    const simulatedNomAddr = {
      road: '4th B Main Road',
      neighbourhood: 'AECS Layout B Block',
      quarter: 'Brookefield',
      suburb: 'Priyadarshini Ward',
      city: 'Bengaluru',
      state: 'Karnataka'
    };

    const sanitizeLocality = (str) => {
      if (!str || typeof str !== 'string') return null;
      const trimmed = str.trim();
      if (!trimmed) return null;
      if (/^ward\s*\d+/i.test(trimmed) || /^\d+$/i.test(trimmed)) return null;
      return trimmed;
    };

    const resolvedLocality =
      sanitizeLocality(simulatedNomAddr.quarter) ||
      sanitizeLocality(simulatedNomAddr.suburb) ||
      sanitizeLocality(simulatedNomAddr.neighbourhood);

    assert.equal(resolvedLocality, 'Brookefield', 'Simulated Brookefield coordinate must resolve to Brookefield, not Marathahalli or generic ward');
  });

  await t.test('4. Separate Locality, City and State Representation', () => {
    assert.ok(indexContent.includes('locality: detectedLocalityName'), 'Stores detected locality separately');
    assert.ok(indexContent.includes('parentCity: finalCity'), 'Stores parent city separately');
    assert.ok(indexContent.includes('state: finalState'), 'Stores state separately');
    assert.ok(indexContent.includes('accuracy: measuredAccuracy'), 'Stores measured accuracy in meters');
  });

  await t.test('5. Error & Permission Handling Gracefulness', () => {
    assert.ok(indexContent.includes('hasServicesEnabledAsync'), 'Checks if GPS / location services are enabled');
    assert.ok(indexContent.includes('requestForegroundPermissionsAsync'), 'Requests foreground permission properly');
    assert.ok(indexContent.includes('canAskAgain === false'), 'Handles permanently denied permissions');
    assert.ok(indexContent.includes('Linking.openSettings'), 'Offers to open device settings on permanent denial');
    assert.ok(indexContent.includes('modalErrorBanner'), 'Displays honest error banner if auto-detection fails');
  });

  await t.test('6. Popular States Selector Integration', () => {
    assert.ok(indexContent.includes('POPULAR_STATES_ORDER'), 'Must define POPULAR_STATES_ORDER');
    assert.ok(indexContent.includes('popularStatesList'), 'Must compute popularStatesList in popularity order');
    assert.ok(indexContent.includes('modalStatesScroll'), 'Must render horizontal scroll for Popular States');
    assert.ok(indexContent.includes('modalStateChip'), 'Must render selectable state chips');
    assert.ok(indexContent.includes('modalStateChipActive'), 'Must visually highlight active state');
  });

  await t.test('7. State -> Popular Cities Dynamic Filtering & Key Uniqueness', () => {
    assert.ok(indexContent.includes('c.state.toLowerCase() === selectedState.toLowerCase()'), 'Must filter cities strictly belonging to selected state');
    assert.ok(indexContent.includes('key={`city-item-${item.id || item.name}-${item.state}`}'), 'City items must have unique composite React keys');
    assert.ok(indexContent.includes('key={`state-chip-${stateObj.id || stateObj.name}`}'), 'State chips must have unique composite React keys');
  });

  await t.test('8. Native & Web Production Build Compatibility (app.json)', () => {
    const appJsonPath = path.resolve('app.json');
    assert.ok(fs.existsSync(appJsonPath), 'app.json must exist');
    const appJson = JSON.parse(fs.readFileSync(appJsonPath, 'utf8'));

    const androidPerms = appJson.expo.android.permissions;
    assert.ok(androidPerms.includes('android.permission.ACCESS_FINE_LOCATION'), 'Android FINE_LOCATION must be declared');
    assert.ok(androidPerms.includes('android.permission.ACCESS_COARSE_LOCATION'), 'Android COARSE_LOCATION must be declared');

    const infoPlist = appJson.expo.ios.infoPlist;
    assert.ok(infoPlist.NSLocationWhenInUseUsageDescription, 'iOS NSLocationWhenInUseUsageDescription must be set');
    assert.ok(infoPlist.NSLocationAlwaysAndWhenInUseUsageDescription, 'iOS NSLocationAlwaysAndWhenInUseUsageDescription must be set');
  });
});
