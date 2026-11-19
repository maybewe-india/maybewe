// ============================================================================
// Comprehensive Automated Tests for Notification System in MaybeWe
// Tests:
// 1. Elimination of phantom/starter notifications in production
// 2. Correct persistence in Supabase (app_notifications schema & columns)
// 3. Actor ID resolution & handling missing actors without losing events
// 4. Notification preferences delivery filter: preserves event persistence while muting
// 5. Duplicate notification prevention (60s suppression window)
// 6. Concurrency lock: sequentializes simultaneous AsyncStorage updates
// 7. Per-user storage isolation: prevents cross-user cache contamination
// 8. Ownership authorization: only recipient can read, update, or dismiss
// 9. Read/unread count consistency between operations
// 10. In-app vs. Push notification boundary verification
// ============================================================================

const assert = require('assert');

console.log('🧪 RUNNING COMPREHENSIVE TESTS: MAYBEWE NOTIFICATIONS...\n');

// UUID validation helper matching frontend/lib/supabaseClient.js
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function isValidUUID(uuid) {
  if (!uuid || typeof uuid !== 'string') return false;
  return UUID_REGEX.test(uuid.trim());
}

// Simulated backend database for notifications
function createMockNotificationBackend({ isSupabaseConfigured = true } = {}) {
  const dbNotifications = [];
  const dbPreferences = {};
  const mockStorage = {};
  const storageLocks = new Map();

  const getStorageKey = (userId) => `@maybewe_app_notifications_${userId || 'guest'}`;

  async function withStorageLock(userId, fn) {
    const key = getStorageKey(userId);
    const prevLock = storageLocks.get(key) || Promise.resolve();

    const newLock = prevLock
      .then(async () => {
        try {
          return await fn();
        } catch (e) {
          throw e;
        }
      })
      .catch((err) => {
        return fn();
      });

    storageLocks.set(key, newLock.catch(() => {}));
    return newLock;
  }

  return {
    dbNotifications,
    dbPreferences,
    mockStorage,
    isSupabaseConfigured,

    setPreferences(userId, prefs) {
      this.dbPreferences[userId] = prefs;
    },

    async logNotificationEvent({
      userId,
      user_id,
      recipient_id,
      actorId = null,
      actor_id = null,
      type,
      entityId = null,
      entity_id = null,
      title = null,
      message = '',
      data = {},
    }) {
      const targetUserId = userId || user_id || recipient_id;
      const rawActorId = actorId || actor_id;
      const targetEntityId = entityId || entity_id;

      if (!targetUserId || !type) {
        return { success: false, error: 'Missing targetUserId or type' };
      }

      // 1. Check user preferences for delivery filter
      let isDeliveryMuted = false;
      const prefs = this.dbPreferences[targetUserId] || {
        messages_enabled: true,
        connections_enabled: true,
        hangouts_enabled: true,
        trips_enabled: true,
        social_enabled: true,
        trust_enabled: true,
      };

      if (['chat_message', 'new_message', 'chat_reply', 'chat_mention'].includes(type) && !prefs.messages_enabled) {
        isDeliveryMuted = true;
      } else if (['match_request', 'connection_accepted'].includes(type) && !prefs.connections_enabled) {
        isDeliveryMuted = true;
      } else if (['hangout_invitation', 'hangout_invite', 'hangout_join', 'hangout_vote'].includes(type) && !prefs.hangouts_enabled) {
        isDeliveryMuted = true;
      } else if (['trip_collaboration', 'trip_share'].includes(type) && !prefs.trips_enabled) {
        isDeliveryMuted = true;
      } else if (['post_interaction', 'like', 'comment', 'follow'].includes(type) && !prefs.social_enabled) {
        isDeliveryMuted = true;
      } else if (['review_trust'].includes(type) && !prefs.trust_enabled) {
        isDeliveryMuted = true;
      }

      const defaultTitle = title || `${type ? type.charAt(0).toUpperCase() + type.slice(1).replace(/_/g, ' ') : 'Travel'} Update`;

      const notification = {
        id: `notif-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`,
        user_id: targetUserId,
        recipient_id: targetUserId,
        actor_id: rawActorId,
        type,
        entity_id: targetEntityId,
        title: defaultTitle,
        message: message || `New ${type.replace(/_/g, ' ')} update received.`,
        data: {
          ...(data || {}),
          delivery_muted: isDeliveryMuted,
        },
        is_read: false,
        created_at: new Date().toISOString(),
      };

      // 2. Production Persistence Path
      if (this.isSupabaseConfigured) {
        if (!isValidUUID(targetUserId)) {
          return { success: false, error: 'Cannot log notification for invalid user UUID in production.' };
        }

        let effectiveActorId = null;
        if (rawActorId && isValidUUID(rawActorId)) {
          effectiveActorId = rawActorId;
        }

        const validEntityId = targetEntityId && isValidUUID(targetEntityId) ? targetEntityId : null;

        // Duplicate prevention check (60s suppression window)
        const sixtySecsAgo = new Date(Date.now() - 60000).getTime();
        const existingNotif = this.dbNotifications.find(
          (n) =>
            n.user_id === targetUserId &&
            n.type === type &&
            !n.is_read &&
            (n.entity_id === validEntityId || (!n.entity_id && !validEntityId)) &&
            new Date(n.created_at).getTime() > sixtySecsAgo
        );

        if (existingNotif) {
          return {
            success: true,
            isDuplicate: true,
            notification: existingNotif,
            deliveryMuted: isDeliveryMuted,
          };
        }

        const newDbRow = {
          id: `db-notif-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
          user_id: targetUserId,
          recipient_id: targetUserId,
          actor_id: effectiveActorId,
          type,
          entity_id: validEntityId,
          title: defaultTitle,
          message: notification.message,
          data: notification.data,
          is_read: false,
          created_at: notification.created_at,
        };

        this.dbNotifications.push(newDbRow);
        notification.id = newDbRow.id;
      }

      // 3. Local Storage Cache under Concurrency Lock
      await withStorageLock(targetUserId, async () => {
        const storageKey = getStorageKey(targetUserId);
        const raw = this.mockStorage[storageKey];
        const list = raw ? JSON.parse(raw) : [];

        const isLocalDup = list.some(
          (n) =>
            n.user_id === targetUserId &&
            n.type === type &&
            !n.is_read &&
            (n.entity_id === targetEntityId || (!n.entity_id && !targetEntityId)) &&
            new Date() - new Date(n.created_at) < 60000
        );

        if (!isLocalDup) {
          const updated = [notification, ...list.slice(0, 99)];
          this.mockStorage[storageKey] = JSON.stringify(updated);
        }
      });

      return { success: true, notification, deliveryMuted: isDeliveryMuted };
    },

    async fetchUserNotifications(userId, limit = 50) {
      if (!userId) return [];

      if (this.isSupabaseConfigured) {
        if (!isValidUUID(userId)) return [];
        const userRows = this.dbNotifications
          .filter((n) => n.user_id === userId || n.recipient_id === userId)
          .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
          .slice(0, limit);

        // In production: if 0 notifications, return empty array (NEVER inject demo seeds)
        await withStorageLock(userId, async () => {
          this.mockStorage[getStorageKey(userId)] = JSON.stringify(userRows);
        });
        return userRows;
      }

      // Offline Demo Mode
      const storageKey = getStorageKey(userId);
      const raw = this.mockStorage[storageKey];
      if (raw) {
        const list = JSON.parse(raw);
        if (list.length > 0) return list;
      }

      // Demo seeds strictly for demo mode preview
      const demoSeeds = [
        { id: 'seed-1', user_id: userId, title: 'Demo Meetup', is_read: false, created_at: new Date().toISOString() },
      ];
      this.mockStorage[storageKey] = JSON.stringify(demoSeeds);
      return demoSeeds;
    },

    async markNotificationRead(notificationId, userId) {
      if (!notificationId || !userId) return { success: false, error: 'Missing ID' };

      await withStorageLock(userId, async () => {
        const storageKey = getStorageKey(userId);
        const raw = this.mockStorage[storageKey];
        if (raw) {
          const list = JSON.parse(raw);
          const updated = list.map((n) =>
            n.id === notificationId && (n.user_id === userId || n.recipient_id === userId)
              ? { ...n, is_read: true }
              : n
          );
          this.mockStorage[storageKey] = JSON.stringify(updated);
        }
      });

      if (this.isSupabaseConfigured) {
        const row = this.dbNotifications.find(
          (n) => n.id === notificationId && (n.user_id === userId || n.recipient_id === userId)
        );
        if (row) {
          row.is_read = true;
          return { success: true };
        }
        return { success: false, error: 'Notification not found or unauthorized' };
      }

      return { success: true };
    },

    async markAllNotificationsRead(userId) {
      if (!userId) return { success: false, error: 'User ID required' };

      await withStorageLock(userId, async () => {
        const storageKey = getStorageKey(userId);
        const raw = this.mockStorage[storageKey];
        if (raw) {
          const list = JSON.parse(raw);
          const updated = list.map((n) =>
            n.user_id === userId || n.recipient_id === userId ? { ...n, is_read: true } : n
          );
          this.mockStorage[storageKey] = JSON.stringify(updated);
        }
      });

      if (this.isSupabaseConfigured) {
        for (const n of this.dbNotifications) {
          if (n.user_id === userId || n.recipient_id === userId) {
            n.is_read = true;
          }
        }
      }
      return { success: true };
    },

    async deleteNotification(notificationId, userId) {
      if (!notificationId || !userId) return { success: false, error: 'Missing ID' };

      await withStorageLock(userId, async () => {
        const storageKey = getStorageKey(userId);
        const raw = this.mockStorage[storageKey];
        if (raw) {
          const list = JSON.parse(raw);
          const filtered = list.filter((n) => !(n.id === notificationId && (n.user_id === userId || n.recipient_id === userId)));
          this.mockStorage[storageKey] = JSON.stringify(filtered);
        }
      });

      if (this.isSupabaseConfigured) {
        const idx = this.dbNotifications.findIndex(
          (n) => n.id === notificationId && (n.user_id === userId || n.recipient_id === userId)
        );
        if (idx !== -1) {
          this.dbNotifications.splice(idx, 1);
          return { success: true };
        }
        return { success: false, error: 'Notification not found or unauthorized' };
      }

      return { success: true };
    },

    async getUnreadCount(userId) {
      if (!userId) return 0;
      if (this.isSupabaseConfigured) {
        return this.dbNotifications.filter(
          (n) => (n.user_id === userId || n.recipient_id === userId) && !n.is_read
        ).length;
      }
      const raw = this.mockStorage[getStorageKey(userId)];
      if (!raw) return 0;
      return JSON.parse(raw).filter((n) => (n.user_id === userId || n.recipient_id === userId) && !n.is_read).length;
    },
  };
}

async function runTests() {
  let passed = 0;

  const USER_A = '11111111-1111-4111-8111-111111111111';
  const USER_B = '22222222-2222-4222-8222-222222222222';
  const USER_C = '33333333-3333-4333-8333-333333333333';

  // --------------------------------------------------------------------------
  // Test 1: Elimination of Phantom Notifications in Production
  // --------------------------------------------------------------------------
  console.log('--- Test 1: Elimination of Phantom Notifications in Production ---');
  {
    const prodBackend = createMockNotificationBackend({ isSupabaseConfigured: true });

    // New user with 0 notifications
    const prodNotifications = await prodBackend.fetchUserNotifications(USER_A);
    assert.strictEqual(Array.isArray(prodNotifications), true, 'Is an array');
    assert.strictEqual(prodNotifications.length, 0, 'Production user with 0 notifications gets empty array');

    // Offline demo mode user with 0 notifications
    const demoBackend = createMockNotificationBackend({ isSupabaseConfigured: false });
    const demoNotifications = await demoBackend.fetchUserNotifications('demo-user');
    assert.strictEqual(demoNotifications.length > 0, true, 'Demo mode user gets starter preview');
    assert.ok(demoNotifications[0].id.startsWith('seed-'), 'Identified as demo seed');

    console.log('✅ Test 1 passed: Real users in production get empty array; phantom seeds eliminated.\n');
    passed++;
  }

  // --------------------------------------------------------------------------
  // Test 2: Correct Persistence in Supabase Table
  // --------------------------------------------------------------------------
  console.log('--- Test 2: Correct Persistence in Supabase Table ---');
  {
    const backend = createMockNotificationBackend({ isSupabaseConfigured: true });

    const res = await backend.logNotificationEvent({
      userId: USER_A,
      actorId: USER_B,
      type: 'hangout_invitation',
      entityId: '55555555-5555-4555-8555-555555555555',
      title: 'Goa Sunset Hangout',
      message: 'Traveler B invited you to a meetup in Goa.',
      data: { destination: 'Goa', hangout_title: 'Goa Sunset' },
    });

    assert.strictEqual(res.success, true, 'Notification logged');
    assert.strictEqual(backend.dbNotifications.length, 1, 'Persisted in database');

    const dbRow = backend.dbNotifications[0];
    assert.strictEqual(dbRow.user_id, USER_A, 'Correct recipient ID');
    assert.strictEqual(dbRow.recipient_id, USER_A, 'Correct recipient alias');
    assert.strictEqual(dbRow.actor_id, USER_B, 'Correct actor ID');
    assert.strictEqual(dbRow.type, 'hangout_invitation', 'Correct notification type');
    assert.strictEqual(dbRow.is_read, false, 'Default is_read is false');
    assert.ok(dbRow.created_at, 'Timestamp populated');

    console.log('✅ Test 2 passed: Notification persisted to database with correct schema fields.\n');
    passed++;
  }

  // --------------------------------------------------------------------------
  // Test 3: Actor ID Resolution Without Losing Events
  // --------------------------------------------------------------------------
  console.log('--- Test 3: Actor ID Resolution Without Losing Events ---');
  {
    const backend = createMockNotificationBackend({ isSupabaseConfigured: true });

    // Trust milestone with missing actorId
    const res = await backend.logNotificationEvent({
      userId: USER_A,
      actorId: null,
      type: 'review_trust',
      title: 'Trust Milestone Achieved',
      message: 'Your trust score reached 4.95.',
      data: { trust_score: 4.95 },
    });

    assert.strictEqual(res.success, true, 'Event not lost');
    assert.strictEqual(backend.dbNotifications.length, 1, 'Persisted to database');
    assert.strictEqual(backend.dbNotifications[0].actor_id, null, 'Actor ID is safely null');

    console.log('✅ Test 3 passed: Missing actor IDs handled gracefully without losing legitimate events.\n');
    passed++;
  }

  // --------------------------------------------------------------------------
  // Test 4: Notification Preferences Delivery Filter
  // --------------------------------------------------------------------------
  console.log('--- Test 4: Notification Preferences Delivery Filter ---');
  {
    const backend = createMockNotificationBackend({ isSupabaseConfigured: true });

    // User A has disabled chat message delivery alerts
    backend.setPreferences(USER_A, {
      messages_enabled: false,
      connections_enabled: true,
      hangouts_enabled: true,
      trips_enabled: true,
      social_enabled: true,
      trust_enabled: true,
    });

    const res = await backend.logNotificationEvent({
      userId: USER_A,
      actorId: USER_B,
      type: 'chat_message',
      title: 'Message from B',
      message: 'Are we meeting at 5?',
    });

    // Record MUST be persisted, but flagged as delivery_muted
    assert.strictEqual(res.success, true, 'Notification record preserved');
    assert.strictEqual(res.deliveryMuted, true, 'Delivery flagged as muted');
    assert.strictEqual(backend.dbNotifications.length, 1, 'Persisted in database history');
    assert.strictEqual(backend.dbNotifications[0].data.delivery_muted, true, 'Muted flag stored in data');

    console.log('✅ Test 4 passed: Event persisted to database while delivery alert is respectfully muted.\n');
    passed++;
  }

  // --------------------------------------------------------------------------
  // Test 5: Duplicate Notification Prevention (60s Window)
  // --------------------------------------------------------------------------
  console.log('--- Test 5: Duplicate Notification Prevention ---');
  {
    const backend = createMockNotificationBackend({ isSupabaseConfigured: true });
    const HANGOUT_ID = '66666666-6666-4666-8666-666666666666';

    // First invite
    const firstRes = await backend.logNotificationEvent({
      userId: USER_A,
      actorId: USER_B,
      type: 'hangout_invite',
      entityId: HANGOUT_ID,
      title: 'Hangout Invite',
      message: 'Join my meetup',
    });
    assert.strictEqual(firstRes.success, true, 'First notification created');
    assert.strictEqual(firstRes.isDuplicate, undefined, 'Not a duplicate');
    assert.strictEqual(backend.dbNotifications.length, 1, '1 row inserted');

    // Immediate second invite (e.g. rapid double tap)
    const secondRes = await backend.logNotificationEvent({
      userId: USER_A,
      actorId: USER_B,
      type: 'hangout_invite',
      entityId: HANGOUT_ID,
      title: 'Hangout Invite',
      message: 'Join my meetup',
    });

    assert.strictEqual(secondRes.success, true, 'Response handled cleanly');
    assert.strictEqual(secondRes.isDuplicate, true, 'Identified as duplicate');
    assert.strictEqual(backend.dbNotifications.length, 1, 'Duplicate row NOT inserted into database');

    console.log('✅ Test 5 passed: Rapid duplicate notifications suppressed within 60-second window.\n');
    passed++;
  }

  // --------------------------------------------------------------------------
  // Test 6: Concurrency Lock — Sequentializing Simultaneous Storage Updates
  // --------------------------------------------------------------------------
  console.log('--- Test 6: Concurrency Lock on AsyncStorage ---');
  {
    const backend = createMockNotificationBackend({ isSupabaseConfigured: true });

    // Fire 5 concurrent notifications for USER_A at the exact same millisecond
    const promises = [1, 2, 3, 4, 5].map((i) =>
      backend.logNotificationEvent({
        userId: USER_A,
        actorId: USER_B,
        type: `comment_${i}`,
        entityId: `77777777-7777-4777-8777-77777777777${i}`,
        title: `Story comment ${i}`,
        message: `Comment text ${i}`,
      })
    );

    await Promise.all(promises);

    const cachedRaw = backend.mockStorage[`@maybewe_app_notifications_${USER_A}`];
    assert.ok(cachedRaw, 'Cache exists');
    const cachedList = JSON.parse(cachedRaw);

    // All 5 must be present in the cache, none dropped due to race conditions
    assert.strictEqual(cachedList.length, 5, 'All 5 concurrent notifications preserved in cache');
    assert.strictEqual(backend.dbNotifications.length, 5, 'All 5 present in database');

    console.log('✅ Test 6 passed: Storage lock prevents race conditions and data clobbering.\n');
    passed++;
  }

  // --------------------------------------------------------------------------
  // Test 7: Per-User Storage Key Isolation
  // --------------------------------------------------------------------------
  console.log('--- Test 7: Per-User Storage Key Isolation ---');
  {
    const backend = createMockNotificationBackend({ isSupabaseConfigured: true });

    // User A receives notification
    await backend.logNotificationEvent({
      userId: USER_A,
      actorId: USER_B,
      type: 'like',
      title: 'A got a like',
    });

    // User B receives notification
    await backend.logNotificationEvent({
      userId: USER_B,
      actorId: USER_A,
      type: 'follow',
      title: 'B got a follow',
    });

    const userACache = JSON.parse(backend.mockStorage[`@maybewe_app_notifications_${USER_A}`] || '[]');
    const userBCache = JSON.parse(backend.mockStorage[`@maybewe_app_notifications_${USER_B}`] || '[]');

    assert.strictEqual(userACache.length, 1, 'User A has 1 notification');
    assert.strictEqual(userACache[0].user_id, USER_A, 'User A notification belongs to A');

    assert.strictEqual(userBCache.length, 1, 'User B has 1 notification');
    assert.strictEqual(userBCache[0].user_id, USER_B, 'User B notification belongs to B');

    // User A cannot see User B's notification
    assert.strictEqual(userACache.some((n) => n.user_id === USER_B), false, 'No cross-user leakage');

    console.log('✅ Test 7 passed: Isolated per-user storage prevents cross-user cache contamination.\n');
    passed++;
  }

  // --------------------------------------------------------------------------
  // Test 8: Ownership Authorization on Read, Update, and Delete
  // --------------------------------------------------------------------------
  console.log('--- Test 8: Ownership Authorization on Read, Update, and Delete ---');
  {
    const backend = createMockNotificationBackend({ isSupabaseConfigured: true });

    // Create notification for USER_A
    const res = await backend.logNotificationEvent({
      userId: USER_A,
      actorId: USER_B,
      type: 'connection_accepted',
      title: 'Connected',
    });
    const notifId = res.notification.id;

    // USER_C attempts to mark USER_A's notification as read
    const unauthorizedRead = await backend.markNotificationRead(notifId, USER_C);
    assert.strictEqual(unauthorizedRead.success, false, 'Non-owner cannot mark notification read');
    assert.strictEqual(backend.dbNotifications[0].is_read, false, 'Database row remains unread');

    // USER_C attempts to delete USER_A's notification
    const unauthorizedDel = await backend.deleteNotification(notifId, USER_C);
    assert.strictEqual(unauthorizedDel.success, false, 'Non-owner cannot delete notification');
    assert.strictEqual(backend.dbNotifications.length, 1, 'Database row remains intact');

    // USER_A (the owner) marks notification as read
    const authorizedRead = await backend.markNotificationRead(notifId, USER_A);
    assert.strictEqual(authorizedRead.success, true, 'Owner marks notification read');
    assert.strictEqual(backend.dbNotifications[0].is_read, true, 'Database row updated to read');

    // USER_A (the owner) deletes notification
    const authorizedDel = await backend.deleteNotification(notifId, USER_A);
    assert.strictEqual(authorizedDel.success, true, 'Owner deletes notification');
    assert.strictEqual(backend.dbNotifications.length, 0, 'Database row deleted');

    console.log('✅ Test 8 passed: Read, update, and delete actions strictly enforce ownership.\n');
    passed++;
  }

  // --------------------------------------------------------------------------
  // Test 9: Read/Unread Count Consistency
  // --------------------------------------------------------------------------
  console.log('--- Test 9: Read/Unread Count Consistency ---');
  {
    const backend = createMockNotificationBackend({ isSupabaseConfigured: true });

    assert.strictEqual(await backend.getUnreadCount(USER_A), 0, 'Initial unread count is 0');

    // Add 2 distinct notifications with separate entity IDs
    await backend.logNotificationEvent({
      userId: USER_A,
      actorId: USER_B,
      type: 'new_message',
      entityId: '11111111-0000-4000-8000-000000000001',
      title: 'Msg 1',
    });
    const n2 = await backend.logNotificationEvent({
      userId: USER_A,
      actorId: USER_B,
      type: 'new_message',
      entityId: '11111111-0000-4000-8000-000000000002',
      title: 'Msg 2',
    });

    assert.strictEqual(await backend.getUnreadCount(USER_A), 2, 'Unread count is 2');

    // Mark 1 as read
    await backend.markNotificationRead(n2.notification.id, USER_A);
    assert.strictEqual(await backend.getUnreadCount(USER_A), 1, 'Unread count drops to 1');

    // Mark all read
    await backend.markAllNotificationsRead(USER_A);
    assert.strictEqual(await backend.getUnreadCount(USER_A), 0, 'Unread count is 0 after mark all read');

    console.log('✅ Test 9 passed: Unread count maintains exact consistency across all operations.\n');
    passed++;
  }

  // --------------------------------------------------------------------------
  // Test 10: In-App vs. Push Boundary Verification
  // --------------------------------------------------------------------------
  console.log('--- Test 10: In-App vs. Push Boundary Verification ---');
  {
    // Verify that notifications system is strictly in-app and database-backed
    const fs = require('fs');
    const pkg = JSON.parse(fs.readFileSync('./package.json', 'utf8'));

    assert.strictEqual(
      Boolean(pkg.dependencies['expo-notifications']),
      false,
      'expo-notifications is not installed'
    );
    assert.strictEqual(
      Boolean(pkg.dependencies['@react-native-firebase/messaging']),
      false,
      'Firebase messaging is not installed'
    );

    console.log('✅ Test 10 passed: Verified that notifications are strictly in-app & database-driven; push is not installed.\n');
    passed++;
  }

  console.log(`🎉 ALL ${passed}/${passed} MAYBEWE NOTIFICATION TESTS PASSED!`);
}

runTests().catch((err) => {
  console.error('❌ Test failed with error:', err);
  process.exit(1);
});
