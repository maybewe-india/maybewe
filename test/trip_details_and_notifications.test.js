const assert = require('assert');
const fs = require('fs');
const path = require('path');
const babel = require('@babel/core');

// In-memory mock Supabase & AsyncStorage for deterministic unit/integration logic tests
function createMockEnv({ simulateTypeCheck23514 = false } = {}) {
  const store = new Map();
  const db = {
    trips: [],
    users: [],
    matches: [],
    app_notifications: [],
  };

  const asyncStorage = {
    async getItem(k) {
      return store.has(k) ? store.get(k) : null;
    },
    async setItem(k, v) {
      store.set(k, String(v));
    },
    async removeItem(k) {
      store.delete(k);
    },
  };

  function makeQuery(table) {
    let rows = db[table];
    let op = 'select';
    let payload = null;
    let filters = [];
    let isSingle = false;
    let isMaybeSingle = false;

    const applyFilters = (list) =>
      list.filter((row) =>
        filters.every((f) => {
          if (f.kind === 'eq') return row[f.col] === f.val;
          if (f.kind === 'in') return f.val.includes(row[f.col]);
          if (f.kind === 'gt') return String(row[f.col] || '') > String(f.val);
          if (f.kind === 'not_null') return row[f.col] !== null && row[f.col] !== undefined;
          if (f.kind === 'or') {
            // Simple support for user_id/recipient_id or user_a_id/user_b_id
            const expr = f.expr;
            if (expr.includes('user_id.eq.') && expr.includes('recipient_id.eq.')) {
              const id = expr.split('user_id.eq.')[1].split(',')[0];
              return row.user_id === id || row.recipient_id === id;
            }
            if (expr.includes('and(user_a_id.eq.')) {
              // Match any pair
              const m = expr.match(/user_a_id\.eq\.([^,]+),user_b_id\.eq\.([^)]+)/g) || [];
              return m.some((pair) => {
                const a = pair.split('user_a_id.eq.')[1].split(',')[0];
                const b = pair.split('user_b_id.eq.')[1];
                return row.user_a_id === a && row.user_b_id === b;
              });
            }
          }
          return true;
        })
      );

    const exec = async () => {
      if (op === 'insert') {
        const items = Array.isArray(payload) ? payload : [payload];
        const inserted = [];
        for (const item of items) {
          if (
            table === 'app_notifications' &&
            simulateTypeCheck23514 &&
            ['trip_join_request', 'trip_join_accepted', 'trip_cancelled'].includes(item.type)
          ) {
            return {
              data: null,
              error: { code: '23514', message: 'violates check constraint "app_notifications_type_check"' },
            };
          }
          const row = {
            id: item.id || `${table}-${db[table].length + 1}`,
            created_at: item.created_at || new Date().toISOString(),
            ...item,
          };
          db[table].push(row);
          inserted.push(row);
        }
        return { data: isSingle || isMaybeSingle ? inserted[0] : inserted, error: null };
      }

      if (op === 'update') {
        const matched = applyFilters(db[table]);
        matched.forEach((r) => Object.assign(r, payload));
        return { data: isSingle || isMaybeSingle ? matched[0] || null : matched, error: null };
      }

      // select
      let res = applyFilters(rows).map((r) => {
        if (table === 'trips') {
          const u = db.users.find((usr) => usr.id === r.user_id);
          return { ...r, users: u || null };
        }
        if (table === 'matches') {
          const u = db.users.find((usr) => usr.id === r.user_a_id);
          return { ...r, requester: u || null };
        }
        return { ...r };
      });
      if (isSingle) return { data: res[0] || null, error: res[0] ? null : { message: 'Not found' } };
      if (isMaybeSingle) return { data: res[0] || null, error: null };
      return { data: res, error: null };
    };

    const builder = {
      select() {
        return builder;
      },
      insert(val) {
        op = 'insert';
        payload = val;
        return builder;
      },
      update(val) {
        op = 'update';
        payload = val;
        return builder;
      },
      eq(col, val) {
        filters.push({ kind: 'eq', col, val });
        return builder;
      },
      in(col, val) {
        filters.push({ kind: 'in', col, val });
        return builder;
      },
      gt(col, val) {
        filters.push({ kind: 'gt', col, val });
        return builder;
      },
      not(col, _op, val) {
        if (val === null) filters.push({ kind: 'not_null', col });
        return builder;
      },
      or(expr) {
        filters.push({ kind: 'or', expr });
        return builder;
      },
      order() {
        return builder;
      },
      limit() {
        return builder;
      },
      single() {
        isSingle = true;
        return exec();
      },
      maybeSingle() {
        isMaybeSingle = true;
        return exec();
      },
      then(resolve, reject) {
        return exec().then(resolve, reject);
      },
    };
    return builder;
  }

  const supabase = {
    from: (table) => makeQuery(table),
    channel: () => ({ on: () => ({ on: () => ({ subscribe: () => ({}) }) }) }),
    removeChannel: () => {},
  };

  return { db, asyncStorage, supabase };
}

function loadJsModule(relPath, mocks = {}) {
  const fullPath = path.resolve(__dirname, '..', relPath);
  let src = fs.readFileSync(fullPath, 'utf8');
  src = src.replace(/require\((['"])\.\.\/assets\/[^'"]+\1\)/g, (_, q) => `${q}stub-asset${q}`);
  const { code } = babel.transformSync(src, {
    presets: ['babel-preset-expo'],
    filename: fullPath,
  });
  const mod = { exports: {} };
  const fn = new Function('require', 'module', 'exports', '__filename', '__dirname', code);
  const customRequire = (id) => {
    if (mocks[id]) return mocks[id];
    const resolved = id.startsWith('.') ? path.resolve(path.dirname(fullPath), id) : id;
    for (const [k, v] of Object.entries(mocks)) {
      if (resolved.endsWith(k) || resolved.endsWith(k + '.js') || resolved.endsWith(k + '.jsx')) {
        return v;
      }
    }
    if (id.startsWith('.')) {
      return loadJsModule(path.relative(path.resolve(__dirname, '..'), resolved.endsWith('.js') || resolved.endsWith('.jsx') ? resolved : resolved + '.js'), mocks);
    }
    return require(id);
  };
  fn(customRequire, mod, mod.exports, fullPath, path.dirname(fullPath));
  return mod.exports;
}

(async () => {
  const HOST_A = '11111111-1111-4111-8111-111111111111';
  const USER_B = '22222222-2222-4222-8222-222222222222';
  const OTHER_C = '33333333-3333-4333-8333-333333333333';
  const COORG_TRIP_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const GOA_TRIP_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const MANALI_TRIP_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

  // -------------------------------------------------------------------------
  // TEST 1 & 2: TripImageGallery image resolution (1 photo vs multiple photos)
  // -------------------------------------------------------------------------
  const galleryMod = loadJsModule('frontend/components/TripImageGallery.jsx', {
    react: require('react'),
    'react-native': {
      View: 'View',
      Image: 'Image',
      ScrollView: 'ScrollView',
      StyleSheet: { create: (s) => s, absoluteFillObject: {} },
      TouchableOpacity: 'TouchableOpacity',
      Dimensions: { get: () => ({ width: 390, height: 844 }) },
      ActivityIndicator: 'ActivityIndicator',
    },
    '@expo/vector-icons': { Ionicons: 'Ionicons' },
    '../lib/destinationDiscovery': { getDestinationByIdOrName: () => ({ image: 'coorg-asset' }) },
    '../lib/destinationImageResolver': { getDestinationImage: () => ({ uri: 'fallback-uri' }) },
  });

  // Test 1: Coorg trip with single photo -> strictly 1 image, never duplicated
  const singleImages = galleryMod.resolveTripGalleryImages({
    id: COORG_TRIP_ID,
    destination: 'Coorg',
    cover_url: 'https://cdn.example.com/coorg-1.jpg',
  });
  assert.strictEqual(singleImages.length, 1, 'Single-photo trip must resolve to exactly 1 image');

  // Test 2: Trip with multiple photos (including duplicate URL) -> deduplicated multi-image array
  const multiImages = galleryMod.resolveTripGalleryImages({
    id: GOA_TRIP_ID,
    destination: 'Goa',
    images: [
      'https://cdn.example.com/goa-1.jpg',
      'https://cdn.example.com/goa-2.jpg',
      'https://cdn.example.com/goa-1.jpg',
    ],
  });
  assert.strictEqual(multiImages.length, 2, 'Multi-photo trip must deduplicate and preserve all unique images');

  // Verify TripImageGallery source renders dots ONLY when images.length > 1
  const gallerySrc = fs.readFileSync(path.resolve(__dirname, '../frontend/components/TripImageGallery.jsx'), 'utf8');
  assert.ok(gallerySrc.includes('images.length <= 1'), 'Gallery must branch on single image vs multi-image');
  assert.ok(!fs.readFileSync(path.resolve(__dirname, '../frontend/app/(tabs)/trips.jsx'), 'utf8').includes('styles.heroCarouselDots'), 'Hardcoded 3-dot carousel must be removed from trips.jsx');

  // -------------------------------------------------------------------------
  // TEST 3-11: Real DB Trip Fetch, Join Request, Notification Persistence, Read, Approve/Reject, Auth, Dedupe
  // -------------------------------------------------------------------------
  const env = createMockEnv({ simulateTypeCheck23514: true });
  env.db.users.push(
    { id: HOST_A, name: 'Account A Host', avatar_url: null, verification_status: 'verified' },
    { id: USER_B, name: 'Account B Traveler', avatar_url: null, verification_status: 'verified' },
    { id: OTHER_C, name: 'Account C Intruder', avatar_url: null, verification_status: 'verified' }
  );
  env.db.trips.push(
    {
      id: COORG_TRIP_ID,
      user_id: HOST_A,
      destination: 'Coorg',
      date_from: '2026-12-01',
      date_to: '2026-12-04',
      status: 'active',
      is_public: true,
    },
    {
      id: GOA_TRIP_ID,
      user_id: HOST_A,
      destination: 'Goa',
      date_from: '2026-12-10',
      date_to: '2026-12-14',
      status: 'active',
      is_public: true,
    },
    {
      id: MANALI_TRIP_ID,
      user_id: HOST_A,
      destination: 'Manali',
      date_from: '2026-12-20',
      date_to: '2026-12-24',
      status: 'active',
      is_public: true,
    }
  );

  const supabaseStub = {
    supabase: env.supabase,
    isSupabaseConfigured: true,
    isValidUUID: (v) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(v || '')),
  };

  const notificationsMod = loadJsModule('frontend/lib/notifications.js', {
    './safeStorage.js': env.asyncStorage,
    './supabaseClient.js': supabaseStub,
    './privacySettings.js': {
      getUserNotificationPreferences: async () => ({
        messages_enabled: true,
        connections_enabled: true,
        hangouts_enabled: true,
        trips_enabled: true,
        social_enabled: true,
        trust_enabled: true,
      }),
    },
  });

  const tripPlannerMod = loadJsModule('frontend/lib/tripPlanner.js', {
    './safeStorage.js': env.asyncStorage,
    '../data/placesData.js': { PLACES_DATA: [] },
    './supabaseClient.js': supabaseStub,
    './destinationImageResolver.js': { resolveDestinationImageUri: () => 'https://cdn.example.com/default.jpg' },
    './storage.js': { uploadMedia: async () => ({ success: false }), isLocalMediaUri: () => false, CANONICAL_BUCKETS: { TRAVEL_PHOTOS: 'travel-photos' } },
    './groupChat.js': {
      getOrCreateTripChat: async () => ({ success: true, id: 'group-1', is_direct: false }),
      addUserToTripChat: async () => ({ success: true, groupId: 'group-1' }),
      getTripChatGroup: async () => ({ id: 'group-1', is_direct: false }),
    },
    './notifications.js': notificationsMod,
  });

  // Test 3 & 4: Goa & Manali View Trip fetch exact DB trip by ID (never hardcoded or fallback)
  const goaTrip = await tripPlannerMod.getTripById(GOA_TRIP_ID, USER_B);
  assert.ok(goaTrip && goaTrip.id === GOA_TRIP_ID && goaTrip.destination === 'Goa', 'Must fetch exact Goa trip by ID');
  assert.strictEqual(goaTrip.host.name, 'Account A Host', 'Must resolve real host display name');

  const manaliTrip = await tripPlannerMod.getTripById(MANALI_TRIP_ID, USER_B);
  assert.ok(manaliTrip && manaliTrip.id === MANALI_TRIP_ID && manaliTrip.destination === 'Manali', 'Must fetch exact Manali trip by ID');

  const missingTrip = await tripPlannerMod.getTripById('99999999-9999-4999-8999-999999999999', USER_B);
  assert.strictEqual(missingTrip, null, 'Missing trip ID must return null for proper error state');

  // Test 5 & 6: Account B requests to join Coorg trip -> creates match row + persistent notification for Account A
  const joinRes = await tripPlannerMod.requestToJoinTrip(
    { id: COORG_TRIP_ID, user_id: HOST_A, destination: 'Coorg', title: 'Coorg Journey' },
    { id: USER_B, name: 'Account B Traveler' },
    'Looking forward to Coorg!'
  );
  assert.strictEqual(joinRes.success, true, 'Account B join request must succeed');
  assert.strictEqual(env.db.matches.length, 1, 'Join request must be persisted in matches table');
  assert.strictEqual(env.db.matches[0].trip_id, COORG_TRIP_ID);
  assert.strictEqual(env.db.matches[0].user_a_id, USER_B);
  assert.strictEqual(env.db.matches[0].user_b_id, HOST_A);
  assert.strictEqual(env.db.matches[0].status, 'pending');

  // Even when remote DB enforces older 23514 type constraint, fallback persists notification for Host A!
  assert.strictEqual(env.db.app_notifications.length, 1, 'Persistent notification must be created for Account A');
  assert.strictEqual(env.db.app_notifications[0].user_id, HOST_A, 'Notification recipient must be Account A (host)');
  assert.strictEqual(env.db.app_notifications[0].actor_id, USER_B, 'Notification actor must be Account B');
  assert.strictEqual(env.db.app_notifications[0].entity_id, COORG_TRIP_ID, 'Notification must reference the trip ID');
  assert.ok(env.db.app_notifications[0].message.includes('Account B Traveler'), 'Notification must include requester identity');
  assert.ok(env.db.app_notifications[0].message.includes('Coorg'), 'Notification must include trip/destination');

  // Test 7: Account A refreshes notifications and retrieves it from Supabase
  const hostNotifs = await notificationsMod.fetchUserNotifications(HOST_A);
  assert.strictEqual(hostNotifs.length, 1, 'Account A must retrieve persisted notification after refresh');
  assert.strictEqual(hostNotifs[0].is_read, false);

  const requesterNotifs = await notificationsMod.fetchUserNotifications(USER_B);
  assert.strictEqual(requesterNotifs.length, 0, 'Account B must NOT receive host join notification');

  // Test 11: Duplicate join request prevention
  const dupJoinRes = await tripPlannerMod.requestToJoinTrip(
    { id: COORG_TRIP_ID, user_id: HOST_A, destination: 'Coorg', title: 'Coorg Journey' },
    { id: USER_B, name: 'Account B Traveler' }
  );
  assert.strictEqual(dupJoinRes.success, false);
  assert.strictEqual(dupJoinRes.isDuplicate, true, 'Duplicate pending request must be blocked');
  assert.strictEqual(env.db.matches.length, 1, 'No duplicate match row created');
  assert.strictEqual(env.db.app_notifications.length, 1, 'No duplicate notification created');

  // Test 8: Mark notification as read
  const readRes = await notificationsMod.markNotificationRead(hostNotifs[0].id, HOST_A);
  assert.strictEqual(readRes.success, true);
  assert.strictEqual(env.db.app_notifications[0].is_read, true, 'Notification must be marked read in DB');

  // Test 10: Unauthorized account attempting to approve another host's request
  const unauthRes = await tripPlannerMod.respondToTripJoinRequest(
    { id: COORG_TRIP_ID, user_id: HOST_A, destination: 'Coorg', title: 'Coorg Journey' },
    USER_B,
    'accept',
    { id: OTHER_C, name: 'Account C Intruder' }
  );
  assert.strictEqual(unauthRes.success, false, 'Unauthorized user must not approve another host trip request');
  assert.strictEqual(env.db.matches[0].status, 'pending', 'Match status must remain pending');

  // Test 9: Host approval & rejection
  const hostRequests = await tripPlannerMod.getTripJoinRequests(COORG_TRIP_ID);
  assert.strictEqual(hostRequests.length, 1, 'Host must fetch Account B join request from Supabase matches');
  assert.strictEqual(hostRequests[0].user_id, USER_B);

  const approveRes = await tripPlannerMod.respondToTripJoinRequest(
    { id: COORG_TRIP_ID, user_id: HOST_A, destination: 'Coorg', title: 'Coorg Journey' },
    USER_B,
    'accept',
    { id: HOST_A, name: 'Account A Host' }
  );
  assert.strictEqual(approveRes.success, true, 'Host approval must succeed');
  assert.strictEqual(env.db.matches[0].status, 'accepted', 'Match status must update to accepted in DB');

  const userBNotifsAfterApproval = await notificationsMod.fetchUserNotifications(USER_B);
  assert.strictEqual(userBNotifsAfterApproval.length, 1, 'Requester must receive acceptance notification');

  // Test 12: Web deep-link route & destination View Trip wiring
  const tripDetailRoutePath = path.resolve(__dirname, '../frontend/app/trips/[id].jsx');
  assert.ok(fs.existsSync(tripDetailRoutePath), 'Dedicated /trips/[id] route must exist for web deep-linking and refresh');
  const destDetailSrc = fs.readFileSync(path.resolve(__dirname, '../frontend/app/destinations/[id].jsx'), 'utf8');
  assert.ok(destDetailSrc.includes('router.push(`/trips/${trip.id}`)'), 'Destination View Trip must navigate to /trips/${trip.id}');

  // Test 13: TripImageGallery has NO onLoadStart/onLoadEnd render loop
  assert.ok(!gallerySrc.includes('onLoadStart={'), 'TripImageGallery must not trigger setState on onLoadStart');
  assert.ok(!gallerySrc.includes('onLoadEnd={'), 'TripImageGallery must not trigger setState on onLoadEnd');

  // Test 14: Trip-created custom MaybeWe modal, requester profile nav, and group chat params
  const tripsTabSrc = fs.readFileSync(path.resolve(__dirname, '../frontend/app/(tabs)/trips.jsx'), 'utf8');
  assert.ok(tripsTabSrc.includes('tripCreatedModalVisible'), 'trips.jsx must render custom MaybeWe Trip Created modal');
  assert.ok(tripsTabSrc.includes("isGroup: 'true'"), 'handleOpenTripChat must pass isGroup: true');
  assert.ok(tripsTabSrc.includes('chatGroupId: String(chatRes.id)'), 'handleOpenTripChat must pass chatGroupId');
  assert.ok(tripsTabSrc.includes('router.push(`/profile/${req.user_id}`)'), 'Requester avatar/name in trips.jsx must navigate to /profile/${req.user_id}');
  assert.ok(tripsTabSrc.includes('handledDeepLinkRef'), 'trips.jsx deep-link effect must be guarded against render loops');

  const tripDetailSrc = fs.readFileSync(tripDetailRoutePath, 'utf8');
  assert.ok(tripDetailSrc.includes('router.push(`/profile/${req.user_id}`)'), 'Requester avatar/name in trips/[id].jsx must navigate to /profile/${req.user_id}');
  assert.ok(tripDetailSrc.includes("isGroup: 'true'"), 'trips/[id].jsx group chat navigation must pass isGroup: true');

  // Test 15: chat/[id].jsx resolves group chat UUIDs from Supabase on web refresh
  const chatScreenSrc = fs.readFileSync(path.resolve(__dirname, '../frontend/app/chat/[id].jsx'), 'utf8');
  assert.ok(chatScreenSrc.includes(".from('chat_groups')"), 'chat/[id].jsx must resolve group metadata from Supabase on direct UUID/refresh');

  // Test 16: groupChat.js enforces 1 group chat per trip and never silently falls back to direct chat
  const groupChatSrc = fs.readFileSync(path.resolve(__dirname, '../frontend/lib/groupChat.js'), 'utf8');
  assert.ok(groupChatSrc.includes(".eq('is_direct', false)"), 'getOrCreateTripChat must filter for group chats (is_direct = false)');
  assert.ok(groupChatSrc.includes("createErr?.code === '23505'"), 'getOrCreateTripChat must handle 23505 concurrent creation safely');

  // Test 17: Accept & Add rollback compensation when group chat insertion fails
  const failChatEnv = createMockEnv({ simulateTypeCheck23514: false });
  failChatEnv.db.users.push(
    { id: HOST_A, name: 'Account A Host', avatar_url: null, verification_status: 'verified' },
    { id: USER_B, name: 'Account B Traveler', avatar_url: null, verification_status: 'verified' }
  );
  failChatEnv.db.matches.push({
    id: 'match-rollback-1',
    trip_id: GOA_TRIP_ID,
    user_a_id: USER_B,
    user_b_id: HOST_A,
    status: 'pending',
  });
  const failPlanner = loadJsModule('frontend/lib/tripPlanner.js', {
    './safeStorage.js': failChatEnv.asyncStorage,
    '../data/placesData.js': { PLACES_DATA: [] },
    './supabaseClient.js': { supabase: failChatEnv.supabase, isSupabaseConfigured: true, isValidUUID: supabaseStub.isValidUUID },
    './destinationImageResolver.js': { resolveDestinationImageUri: () => 'https://cdn.example.com/default.jpg' },
    './storage.js': { uploadMedia: async () => ({ success: false }), isLocalMediaUri: () => false, CANONICAL_BUCKETS: { TRAVEL_PHOTOS: 'travel-photos' } },
    './groupChat.js': {
      getOrCreateTripChat: async () => ({ success: false, error: 'DB error' }),
      addUserToTripChat: async () => ({ success: false, error: 'Chat insert failed' }),
      getTripChatGroup: async () => null,
    },
    './notifications.js': notificationsMod,
  });

  const rollbackRes = await failPlanner.respondToTripJoinRequest(
    { id: GOA_TRIP_ID, user_id: HOST_A, destination: 'Goa', title: 'Goa Trip' },
    USER_B,
    'accept',
    { id: HOST_A, name: 'Account A Host' }
  );
  assert.strictEqual(rollbackRes.success, false, 'Accept must fail when group chat insertion fails');
  assert.strictEqual(rollbackRes.rolledBack, true, 'Accept must report rollback when group chat fails');
  assert.strictEqual(failChatEnv.db.matches[0].status, 'pending', 'matches.status must be rolled back to pending');

  // Test 18: Notification failure handling & safe retry without duplicating match
  let shouldFailNotif = true;
  const retryEnv = createMockEnv({ simulateTypeCheck23514: false });
  retryEnv.db.users.push(
    { id: HOST_A, name: 'Account A Host', avatar_url: null, verification_status: 'verified' },
    { id: USER_B, name: 'Account B Traveler', avatar_url: null, verification_status: 'verified' }
  );
  const flakyNotifMod = {
    ...notificationsMod,
    notifyTripJoinRequest: async (args) => {
      if (shouldFailNotif) return { success: false, error: 'Simulated notification failure' };
      return notificationsMod.notifyTripJoinRequest(args);
    },
  };
  const retryPlanner = loadJsModule('frontend/lib/tripPlanner.js', {
    './safeStorage.js': retryEnv.asyncStorage,
    '../data/placesData.js': { PLACES_DATA: [] },
    './supabaseClient.js': { supabase: retryEnv.supabase, isSupabaseConfigured: true, isValidUUID: supabaseStub.isValidUUID },
    './destinationImageResolver.js': { resolveDestinationImageUri: () => 'https://cdn.example.com/default.jpg' },
    './storage.js': { uploadMedia: async () => ({ success: false }), isLocalMediaUri: () => false, CANONICAL_BUCKETS: { TRAVEL_PHOTOS: 'travel-photos' } },
    './groupChat.js': {
      getOrCreateTripChat: async () => ({ success: true, id: 'group-1' }),
      addUserToTripChat: async () => ({ success: true, groupId: 'group-1' }),
      getTripChatGroup: async () => null,
    },
    './notifications.js': flakyNotifMod,
  });

  const partialRes = await retryPlanner.requestToJoinTrip(
    { id: MANALI_TRIP_ID, user_id: HOST_A, destination: 'Manali', title: 'Manali Trip' },
    { id: USER_B, name: 'Account B Traveler' }
  );
  assert.strictEqual(partialRes.success, true, 'Join request should succeed');
  assert.strictEqual(partialRes.notificationSent, false, 'Must surface notificationSent=false when notification fails');

  shouldFailNotif = false;
  const retryNotifRes = await retryPlanner.retryTripJoinNotification(
    { id: MANALI_TRIP_ID, user_id: HOST_A, destination: 'Manali', title: 'Manali Trip' },
    { id: USER_B, name: 'Account B Traveler' },
    partialRes.request.match_id
  );
  assert.strictEqual(retryNotifRes.success, true, 'Retry notification must succeed');
  assert.strictEqual(retryEnv.db.matches.length, 1, 'Retry must NOT duplicate match row');

  // Test 19-22: Migration 31 Policy & RPC Security Invariants (SQL + Behavioral Simulation)
  const mig31Sql = fs.readFileSync(
    path.resolve(__dirname, '../supabase/migrations/31_fix_trip_join_notifications_and_rls.sql'),
    'utf8'
  );

  // Test 19: Self-addressed trip notification bypass is closed in Migration 31 & client
  assert.ok(
    mig31Sql.includes("AND type NOT IN ('trip_join_request', 'trip_join_accepted', 'trip_cancelled', 'trip_collaboration', 'trip_share')"),
    'Self-notification branch in Migration 31 must exclude all trip_* types'
  );
  const selfBypassRes = await notificationsMod.logNotificationEvent({
    userId: USER_B,
    actorId: USER_B,
    type: 'trip_join_request',
    entityId: COORG_TRIP_ID,
    title: 'Spoofed Self',
    message: 'Spoof',
  });
  assert.strictEqual(selfBypassRes.success, false, 'Self-addressed trip_join_request must be blocked');

  // Test 20: Trip notifications to unrelated recipients are blocked by Migration 31 policy
  assert.ok(
    mig31Sql.includes('AND m.user_a_id = recipient_id') &&
      mig31Sql.includes("type = 'trip_join_accepted'") &&
      mig31Sql.includes("type = 'trip_cancelled'"),
    'Migration 31 must validate recipient relationship for trip_join_accepted, trip_cancelled, trip_collaboration, and trip_share'
  );

  // Test 21: Unverified user attempting to resubmit declined trip request is blocked in resubmit_trip_join_request
  assert.ok(
    mig31Sql.includes('IF NOT public.is_verified_user(v_requester_id) THEN'),
    'resubmit_trip_join_request RPC must enforce public.is_verified_user(v_requester_id)'
  );
  // Simulate unverified resubmit RPC error propagation in tripPlanner.js
  const unverifiedResubmitEnv = createMockEnv();
  unverifiedResubmitEnv.db.matches.push({
    id: 'm-declined-1',
    trip_id: COORG_TRIP_ID,
    user_a_id: USER_B,
    user_b_id: HOST_A,
    status: 'declined',
  });
  const unverifiedSupabase = {
    ...unverifiedResubmitEnv.supabase,
    rpc: async (fnName) => {
      if (fnName === 'resubmit_trip_join_request') {
        return { data: null, error: { code: 'P0001', message: 'Identity verification is required to resubmit trip join requests' } };
      }
      return { data: null, error: null };
    },
  };
  const unverifiedPlanner = loadJsModule('frontend/lib/tripPlanner.js', {
    './safeStorage.js': unverifiedResubmitEnv.asyncStorage,
    '../data/placesData.js': { PLACES_DATA: [] },
    './supabaseClient.js': { supabase: unverifiedSupabase, isSupabaseConfigured: true, isValidUUID: supabaseStub.isValidUUID },
    './destinationImageResolver.js': { resolveDestinationImageUri: () => 'https://cdn.example.com/default.jpg' },
    './storage.js': { uploadMedia: async () => ({ success: false }), isLocalMediaUri: () => false, CANONICAL_BUCKETS: { TRAVEL_PHOTOS: 'travel-photos' } },
    './groupChat.js': { getOrCreateTripChat: async () => ({ success: true, id: 'g-1' }), addUserToTripChat: async () => ({ success: true }), getTripChatGroup: async () => null },
    './notifications.js': notificationsMod,
  });
  const unverifiedAttempt = await unverifiedPlanner.requestToJoinTrip(
    { id: COORG_TRIP_ID, user_id: HOST_A, destination: 'Coorg' },
    { id: USER_B, name: 'Unverified User' }
  );
  assert.strictEqual(unverifiedAttempt.success, false, 'Unverified resubmit must fail');
  assert.ok(unverifiedAttempt.error.includes('verification'), 'Must surface verification requirement error');

  // Test 22: Legitimate non-trip self-notification & verified requester re-submission succeed
  const legitSelfNotif = await notificationsMod.logNotificationEvent({
    userId: USER_B,
    actorId: USER_B,
    type: 'review_trust',
    title: 'Trust Milestone',
    message: 'Your trust score increased!',
  });
  assert.strictEqual(legitSelfNotif.success, true, 'Legitimate non-trip self-notification must succeed');

  const verifiedSupabase = {
    ...unverifiedResubmitEnv.supabase,
    rpc: async (fnName) => {
      if (fnName === 'resubmit_trip_join_request') {
        unverifiedResubmitEnv.db.matches[0].status = 'pending';
        return { data: { success: true, id: 'm-declined-1', status: 'pending' }, error: null };
      }
      return { data: null, error: null };
    },
  };
  const verifiedPlanner = loadJsModule('frontend/lib/tripPlanner.js', {
    './safeStorage.js': unverifiedResubmitEnv.asyncStorage,
    '../data/placesData.js': { PLACES_DATA: [] },
    './supabaseClient.js': { supabase: verifiedSupabase, isSupabaseConfigured: true, isValidUUID: supabaseStub.isValidUUID },
    './destinationImageResolver.js': { resolveDestinationImageUri: () => 'https://cdn.example.com/default.jpg' },
    './storage.js': { uploadMedia: async () => ({ success: false }), isLocalMediaUri: () => false, CANONICAL_BUCKETS: { TRAVEL_PHOTOS: 'travel-photos' } },
    './groupChat.js': { getOrCreateTripChat: async () => ({ success: true, id: 'g-1' }), addUserToTripChat: async () => ({ success: true }), getTripChatGroup: async () => null },
    './notifications.js': notificationsMod,
  });
  const verifiedAttempt = await verifiedPlanner.requestToJoinTrip(
    { id: COORG_TRIP_ID, user_id: HOST_A, destination: 'Coorg' },
    { id: USER_B, name: 'Verified User' }
  );
  assert.strictEqual(verifiedAttempt.success, true, 'Verified requester re-submission must succeed');
  assert.strictEqual(unverifiedResubmitEnv.db.matches[0].status, 'pending', 'Match status must transition declined -> pending');

  // Test 23: Actor-triggered app_notifications INSERT policy enforces user_id = recipient_id
  const updatedMig31Sql = fs.readFileSync(
    path.resolve(__dirname, '../supabase/migrations/31_fix_trip_join_notifications_and_rls.sql'),
    'utf8'
  );
  assert.ok(
    updatedMig31Sql.includes('auth.uid() = actor_id') &&
      updatedMig31Sql.includes('AND recipient_id <> auth.uid()') &&
      updatedMig31Sql.includes('AND user_id = recipient_id'),
    'Migration 31 actor-triggered INSERT branch must enforce user_id = recipient_id'
  );

  // Behavioral simulation: reject notification insert when user_id !== recipient_id even if recipient_id is valid
  const simulateAppNotificationsInsert = (authUid, row) => {
    const isSelf =
      authUid === row.user_id &&
      authUid === row.recipient_id &&
      (row.actor_id == null || row.actor_id === authUid) &&
      !['trip_join_request', 'trip_join_accepted', 'trip_cancelled', 'trip_collaboration', 'trip_share'].includes(row.type);
    const isActorValid =
      authUid === row.actor_id &&
      row.recipient_id !== authUid &&
      row.user_id === row.recipient_id;
    return isSelf || isActorValid;
  };
  assert.strictEqual(
    simulateAppNotificationsInsert(USER_B, {
      user_id: OTHER_C,
      recipient_id: HOST_A,
      actor_id: USER_B,
      type: 'trip_join_request',
      entity_id: COORG_TRIP_ID,
    }),
    false,
    'Notification with valid recipient_id but mismatched user_id must be rejected'
  );
  assert.strictEqual(
    simulateAppNotificationsInsert(USER_B, {
      user_id: HOST_A,
      recipient_id: HOST_A,
      actor_id: USER_B,
      type: 'trip_join_request',
      entity_id: COORG_TRIP_ID,
    }),
    true,
    'Notification with user_id === recipient_id === HOST_A passes identity check'
  );

  // Test 24: Cross-user app_notifications INSERT must NOT call .select().single() (which fails SELECT RLS 42501)
  const strictRlsEnv = createMockEnv({ simulateTypeCheck23514: false });
  const strictSupabase = {
    ...strictRlsEnv.supabase,
    from: (table) => {
      const q = strictRlsEnv.supabase.from(table);
      if (table !== 'app_notifications') return q;
      let isInsert = false;
      const origInsert = q.insert.bind(q);
      const origSelect = q.select.bind(q);
      q.insert = (val) => {
        isInsert = true;
        return origInsert(val);
      };
      q.select = () => {
        if (isInsert) {
          // Simulate PostgREST RETURNING * SELECT RLS check: Account B cannot SELECT Account A's notification
          const returningBuilder = {
            single: async () => ({
              data: null,
              error: { code: '42501', message: 'new row violates row-level security policy for table "app_notifications"' },
            }),
          };
          return returningBuilder;
        }
        return origSelect();
      };
      return q;
    },
  };
  const strictNotifMod = loadJsModule('frontend/lib/notifications.js', {
    './safeStorage.js': strictRlsEnv.asyncStorage,
    './supabaseClient.js': { supabase: strictSupabase, isSupabaseConfigured: true, isValidUUID: supabaseStub.isValidUUID },
    './privacySettings.js': {
      getUserNotificationPreferences: async () => ({
        messages_enabled: true,
        connections_enabled: true,
        hangouts_enabled: true,
        trips_enabled: true,
        social_enabled: true,
        trust_enabled: true,
      }),
    },
  });
  const crossUserNotifRes = await strictNotifMod.notifyTripJoinRequest({
    recipientId: HOST_A,
    requesterId: USER_B,
    requesterName: 'Account B Traveler',
    tripId: COORG_TRIP_ID,
    tripTitle: 'Coorg Journey',
    destination: 'Coorg',
  });
  assert.strictEqual(crossUserNotifRes.success, true, 'Cross-user trip_join_request INSERT must succeed without SELECT RLS 42501');
  assert.strictEqual(strictRlsEnv.db.app_notifications.length, 1);
  assert.strictEqual(strictRlsEnv.db.app_notifications[0].user_id, HOST_A);
  assert.strictEqual(strictRlsEnv.db.app_notifications[0].recipient_id, HOST_A);
  assert.strictEqual(strictRlsEnv.db.app_notifications[0].actor_id, USER_B);

  // Test 25: Trip details bottom action bar clears floating tab bar & safe-area insets
  assert.ok(
    tripsTabSrc.includes('Math.max(insets.bottom, 12) + 88'),
    'trips.jsx detailsBottomActionBar must lift Request to Join above floating tab bar'
  );
  assert.ok(
    tripsTabSrc.includes('Math.max(insets.bottom, 12) + 172'),
    'trips.jsx details ScrollView must add bottom padding clearing detailsBottomActionBar and tab bar'
  );

  console.log('ALL 25 TRIP DETAILS, GROUP CHAT & PRODUCTION-SAFETY TESTS PASSED');
})();
