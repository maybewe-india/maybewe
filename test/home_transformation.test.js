import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

test('MaybeWe Home Page Transformation & Reference UI Verification', async (t) => {
  const indexJsxPath = path.resolve('frontend/app/(tabs)/index.jsx');
  const layoutJsxPath = path.resolve('frontend/app/(tabs)/_layout.jsx');
  const placesDataPath = path.resolve('frontend/data/placesData.js');
  const hangoutsLibPath = path.resolve('frontend/lib/hangouts.js');

  assert.ok(fs.existsSync(indexJsxPath), 'index.jsx must exist');
  assert.ok(fs.existsSync(layoutJsxPath), '_layout.jsx must exist');
  assert.ok(fs.existsSync(placesDataPath), 'placesData.js must exist');
  assert.ok(fs.existsSync(hangoutsLibPath), 'hangouts.js must exist');

  const indexContent = fs.readFileSync(indexJsxPath, 'utf8');
  const layoutContent = fs.readFileSync(layoutJsxPath, 'utf8');
  const placesContent = fs.readFileSync(placesDataPath, 'utf8');
  const hangoutsContent = fs.readFileSync(hangoutsLibPath, 'utf8');

  await t.test('1. Home Header Structure (Avatar, Centered Logo, Notifications)', () => {
    assert.ok(indexContent.includes('styles.homeHeader'), 'Home header container present');
    assert.ok(indexContent.includes('styles.headerAvatarBtn'), 'Avatar button on left');
    assert.ok(indexContent.includes('styles.headerLogoCenter'), 'Brand logo centered');
    assert.ok(indexContent.includes('styles.headerNotifBtn'), 'Notification bell on right');
    assert.ok(indexContent.includes('setNotifModalVisible(true)'), 'Preserves real notification modal');
  });

  await t.test('2. Hero Section & Atmospheric Mountain Background', () => {
    assert.ok(indexContent.includes('styles.heroSection'), 'Hero section present');
    assert.ok(indexContent.includes('Discover Places.'), 'Headline text 1');
    assert.ok(indexContent.includes('Meet People.'), 'Headline text 2');
    assert.ok(indexContent.includes('Create '), 'Headline text 3 prefix');
    assert.ok(indexContent.includes('Hangouts.'), 'Accent word Hangouts');
    assert.ok(indexContent.includes('styles.heroTitleAccent'), 'Distinctive accent styling for Hangouts');
  });

  await t.test('3. Search Bar with Location Filter Access', () => {
    assert.ok(indexContent.includes('searchBarWrapper'), 'Search bar wrapper present');
    assert.ok(indexContent.includes('placeholder="Search cafés, places, hangouts..."'), 'Placeholder matching design');
    assert.ok(indexContent.includes('styles.searchFilterBtn'), 'Filter button present');
    assert.ok(indexContent.includes('setShowLocationPicker(true)'), 'Filter button opens Travel Base Selector');
  });

  await t.test('4. Four Quick Action Cards (Explore, Cafes, Hangouts, Trips)', () => {
    assert.ok(indexContent.includes('quickActionsGrid'), 'Quick actions grid container');
    assert.ok(indexContent.includes('Explore'), 'Explore action card');
    assert.ok(indexContent.includes('Cafés'), 'Cafes action card');
    assert.ok(indexContent.includes('Hangouts'), 'Hangouts action card');
    assert.ok(indexContent.includes('Trips'), 'Trips action card');
  });

  await t.test('5. Spontaneous Hangout Banner', () => {
    assert.ok(indexContent.includes('spontaneousBannerWrapper'), 'Spontaneous hangout banner wrapper');
    assert.ok(indexContent.includes('Spontaneous Hangout'), 'Banner title');
    assert.ok(indexContent.includes('Find or create a plan right now.'), 'Banner description');
    assert.ok(indexContent.includes('Create Now'), 'Create now button');
    assert.ok(indexContent.includes('setCreateHangoutVisible(true)'), 'Opens CreateHangoutModal');
  });

  await t.test('6. Featured Cafés Horizontal Carousel with Real Data', () => {
    assert.ok(indexContent.includes('Featured Cafés'), 'Section title for Featured Cafes');
    assert.ok(indexContent.includes('cafesCarouselScroll'), 'Horizontal scroll container');
    assert.ok(indexContent.includes('handleToggleSaveCafe'), 'Heart favorite toggle');
    assert.ok(indexContent.includes('carouselPaginationRow'), 'Pagination indicators');
    // Verify real verified places in placesData.js
    assert.ok(placesContent.includes('Third Wave Coffee'), 'Includes verified Third Wave Coffee');
    assert.ok(placesContent.includes("Glen's Bakehouse"), 'Includes verified Glen\'s Bakehouse');
  });

  await t.test('7. Happening Near You with Real Joined Counts & Join Action', () => {
    assert.ok(indexContent.includes('Happening Near You'), 'Section title for Happening Near You');
    assert.ok(indexContent.includes('hangoutsVerticalList'), 'Vertical list for hangouts');
    assert.ok(indexContent.includes('handleJoinHangout'), 'Real join hangout action');
    assert.ok(hangoutsContent.includes('Sunrise Trek – Nandi Hills'), 'Includes authentic Sunrise Trek – Nandi Hills');
    assert.ok(hangoutsContent.includes('place-blr-004'), 'Links to authentic Nandi Hills place');
  });

  await t.test('8. Floating Bottom Navigation Bar with Central "+" Button', () => {
    assert.ok(layoutContent.includes('centralCircleBtn'), 'Central circular floating button');
    assert.ok(layoutContent.includes('centralGradient'), 'Linear gradient on + button');
    assert.ok(layoutContent.includes('Home'), 'Home tab');
    assert.ok(layoutContent.includes('Map'), 'Map tab');
    assert.ok(layoutContent.includes('Chats'), 'Chats tab');
    assert.ok(layoutContent.includes('You'), 'You tab');
    assert.ok(layoutContent.includes('setCreateHangoutVisible(true)'), 'Central button triggers Create flow');
  });
});
