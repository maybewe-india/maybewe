// ============================================================================
// MAYBEWE LIVE LOCATION & REAL-TIME PRESENCE ENGINE (lib/liveLocation.js)
// Zero TypeScript, Pure JavaScript/JSX
// Scoped Realtime + Dual-Mode Storage Adapter + RLS Safe
// Dual-Engine Location Tracking: Native Background TaskManager + Foreground Watcher
// ============================================================================

import AsyncStorage from './safeStorage.js';
import { supabase, isSupabaseConfigured, isValidUUID } from './supabaseClient.js';
import { isUserBlocked } from './safetyBlocks.js';

// Safe cross-runtime resolution for Platform and native Expo modules
// Ensures seamless compatibility across Native builds, Expo Web, and Node.js test runners
let Platform = { OS: 'web' };
try {
  const rn = require('react-native');
  if (rn && rn.Platform) Platform = rn.Platform;
} catch (e) {
  try {
    const rnw = require('react-native-web');
    if (rnw && rnw.Platform) Platform = rnw.Platform;
  } catch (e2) {
    Platform = { OS: 'web' };
  }
}

let Location = null;
try {
  Location = require('expo-location');
} catch (e) {
  // Location native module unavailable in Node.js test environment
}

export const BACKGROUND_LOCATION_TASK = 'MAYBEWE_BACKGROUND_LOCATION_TASK';
export const ACTIVE_TRACKING_KEY = '@maybewe_active_location_tracking_session';

// Safe dynamic resolution of TaskManager (supports native builds, web, and test runners)
let TaskManager = null;
try {
  TaskManager = require('expo-task-manager');
} catch (e) {
  // TaskManager not installed or unsupported in current environment (e.g. Web / Node.js test harness)
}

let foregroundWatcherSubscription = null;

// Register background task with TaskManager if available in native runtime
if (TaskManager && typeof TaskManager.defineTask === 'function') {
  try {
    const isAlreadyDefined = TaskManager.isTaskDefined ? TaskManager.isTaskDefined(BACKGROUND_LOCATION_TASK) : false;
    if (!isAlreadyDefined) {
      TaskManager.defineTask(BACKGROUND_LOCATION_TASK, async ({ data, error }) => {
        if (error) {
          console.warn('[LiveLocation BackgroundTask] Error in background location task:', error.message);
          return;
        }

        if (!data || !data.locations || !data.locations.length) {
          return;
        }

        const latestLocation = data.locations[data.locations.length - 1];
        if (!latestLocation || !latestLocation.coords) {
          return;
        }

        try {
          const rawTracking = await AsyncStorage.getItem(ACTIVE_TRACKING_KEY);
          if (!rawTracking) {
            // No active tracking session: stop background updates immediately to prevent phantom tracking/drain
            if (Location && Location.stopLocationUpdatesAsync) {
              await Location.stopLocationUpdatesAsync(BACKGROUND_LOCATION_TASK).catch(() => {});
            }
            return;
          }

          const trackingMeta = JSON.parse(rawTracking);
          if (!trackingMeta || !trackingMeta.sessionId || trackingMeta.status !== 'active') {
            if (Location && Location.stopLocationUpdatesAsync) {
              await Location.stopLocationUpdatesAsync(BACKGROUND_LOCATION_TASK).catch(() => {});
            }
            return;
          }

          // Check expiration
          if (trackingMeta.expiresAt && new Date(trackingMeta.expiresAt) <= new Date()) {
            console.log('[LiveLocation BackgroundTask] Session expired, stopping background updates');
            await terminateActiveLocationTracking(trackingMeta.sessionId, trackingMeta.ownerId);
            return;
          }

          // Push throttled location update
          await updateLiveLocationCoordinates(
            trackingMeta.sessionId,
            {
              latitude: latestLocation.coords.latitude,
              longitude: latestLocation.coords.longitude,
            },
            latestLocation.coords.accuracy || 15,
            trackingMeta.privacyMode || 'precise'
          );
        } catch (taskErr) {
          console.warn('[LiveLocation BackgroundTask] Update exception:', taskErr.message);
        }
      });
    }
  } catch (defineErr) {
    console.warn('[LiveLocation] TaskManager defineTask warning:', defineErr.message);
  }
}

const LIVE_LOCATION_STORAGE_KEY = '@maybewe_live_location_sessions_v1';

export const DURATION_OPTIONS = [
  { id: '15m', label: '15 minutes', minutes: 15 },
  { id: '1h', label: '1 hour', minutes: 60 },
  { id: '4h', label: '4 hours', minutes: 240 },
  { id: 'until_stopped', label: 'Until I stop', minutes: 1440 }, // 24-hr safety cap
];

export const PRIVACY_MODES = [
  { id: 'precise', label: 'Precise Location', description: 'Shares exact GPS coordinates for easy navigation' },
  { id: 'approximate', label: 'Approximate Location', description: 'Approximate location hides your exact position (~1 km)' },
];

/**
 * Reduce coordinate precision for approximate privacy mode
 * Rounds to 2 decimal places (~1.1 km accuracy) without artificial jitter
 */
export function applyPrivacyMode(coordinate, mode = 'precise') {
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

// Helper: load stored sessions
async function getStoredSessions() {
  try {
    const raw = await AsyncStorage.getItem(LIVE_LOCATION_STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch (err) {
    console.warn('Error reading live location sessions from storage:', err);
  }
  return [];
}

// Helper: save stored sessions
async function saveStoredSessions(sessions) {
  try {
    await AsyncStorage.setItem(LIVE_LOCATION_STORAGE_KEY, JSON.stringify(sessions));
  } catch (err) {
    console.warn('Error saving live location sessions to storage:', err);
  }
}

/**
 * 1. Start a live location session
 * Explicit foreground activation only.
 */
export async function startLiveLocationSession({
  ownerId = null,
  targetUserId = null,
  chatGroupId = null,
  matchId = null,
  coords = null,
  duration = '1h',
  privacyMode = 'precise',
  accuracy = 12,
}) {
  if (!ownerId) throw new Error('Owner ID is required to start live location');
  if (!targetUserId && !chatGroupId && !matchId) {
    throw new Error('An authorized target (user, chat group, or match) is required');
  }

  // Validate coordinates: never fabricate or accept null/invalid coordinates
  if (
    !coords ||
    typeof coords.latitude !== 'number' ||
    typeof coords.longitude !== 'number' ||
    isNaN(coords.latitude) ||
    isNaN(coords.longitude)
  ) {
    throw new Error('Valid GPS coordinates are required to start a live location session');
  }

  if (
    coords.latitude < -90.0 ||
    coords.latitude > 90.0 ||
    coords.longitude < -180.0 ||
    coords.longitude > 180.0
  ) {
    throw new Error('Coordinates out of valid geographic range');
  }

  // Safety check: verify recipient is not blocked
  if (targetUserId) {
    const blocked = await isUserBlocked(ownerId, targetUserId);
    if (blocked) {
      throw new Error('Cannot share location with a blocked user');
    }
  }

  const durationConfig = DURATION_OPTIONS.find((d) => d.id === duration) || DURATION_OPTIONS[1];
  const durationMs = durationConfig.minutes * 60 * 1000;
  const now = new Date();
  const expiresAt = new Date(now.getTime() + durationMs).toISOString();

  const finalLat = applyPrivacyMode(coords.latitude, privacyMode);
  const finalLng = applyPrivacyMode(coords.longitude, privacyMode);

  const sessionId = `loc-session-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`;

  const session = {
    id: sessionId,
    owner_user_id: ownerId,
    target_user_id: targetUserId,
    chat_group_id: chatGroupId,
    match_id: matchId,
    latitude: finalLat,
    longitude: finalLng,
    accuracy_meters: privacyMode === 'approximate' ? 1000 : (accuracy || 10),
    privacy_mode: privacyMode,
    duration_type: duration,
    started_at: now.toISOString(),
    expires_at: expiresAt,
    stopped_at: null,
    status: 'active',
    last_updated_at: now.toISOString(),
    created_at: now.toISOString(),
  };

  // If Supabase is connected, write to server first
  if (isSupabaseConfigured && ownerId) {
    if (!isValidUUID(ownerId)) {
      throw new Error('Cannot share location from an unverified or demo user in production.');
    }

    const validChatGroupId = isValidUUID(chatGroupId) ? chatGroupId : null;
    const validMatchId = isValidUUID(matchId) ? matchId : null;
    const validTargetUserId = isValidUUID(targetUserId) ? targetUserId : null;

    if (!validChatGroupId && !validMatchId && !validTargetUserId) {
      throw new Error('An authorized target (user, chat group, or match) is required');
    }

    // Mutually exclusive target channels matching Migration 28 RLS policy:
    // MODE 1: target_user_id IS NOT NULL, chat_group_id IS NULL, match_id IS NULL
    // MODE 2: chat_group_id IS NOT NULL, target_user_id IS NULL, match_id IS NULL
    // MODE 3: match_id IS NOT NULL, chat_group_id IS NULL
    let dbChatGroupId = null;
    let dbMatchId = null;
    let dbTargetUserId = null;

    if (validChatGroupId) {
      dbChatGroupId = validChatGroupId;
    } else if (validMatchId) {
      dbMatchId = validMatchId;
      dbTargetUserId = validTargetUserId;
    } else if (validTargetUserId) {
      dbTargetUserId = validTargetUserId;
    }

    try {
      // Deactivate any previous active live session by this owner for this target in Supabase
      try {
        let deactQuery = supabase
          .from('live_location_sessions')
          .update({
            status: 'stopped',
            stopped_at: now.toISOString(),
            last_updated_at: now.toISOString(),
          })
          .eq('owner_user_id', ownerId)
          .eq('status', 'active');

        if (dbChatGroupId) deactQuery = deactQuery.eq('chat_group_id', dbChatGroupId);
        else if (dbMatchId) deactQuery = deactQuery.eq('match_id', dbMatchId);
        else if (dbTargetUserId) deactQuery = deactQuery.eq('target_user_id', dbTargetUserId);

        await deactQuery;
      } catch (deactErr) {
        console.warn('Deactivating previous active sessions note:', deactErr);
      }

      const { data, error } = await supabase
        .from('live_location_sessions')
        .insert([
          {
            owner_user_id: ownerId,
            target_user_id: dbTargetUserId,
            chat_group_id: dbChatGroupId,
            match_id: dbMatchId,
            latitude: session.latitude,
            longitude: session.longitude,
            accuracy_meters: session.accuracy_meters,
            privacy_mode: session.privacy_mode,
            duration_type: session.duration_type,
            started_at: session.started_at,
            expires_at: session.expires_at,
            status: 'active',
          },
        ])
        .select()
        .single();

      if (error) {
        console.warn('Supabase startLiveLocationSession error:', error);
        const isRls = error.code === '42501' ||
          error.message?.toLowerCase().includes('row-level security') ||
          error.message?.toLowerCase().includes('policy');
        const errObj = new Error(
          isRls
            ? 'Identity verification is required to share live location.'
            : (error.message || 'Failed to start live location session.')
        );
        errObj.isVerificationRequired = isRls;
        errObj.code = error.code;
        errObj.success = false;
        throw errObj;
      }

      if (data) {
        session.id = data.id;

        // Update local store: mark any previous active session by this owner for this target as stopped
        const sessions = await getStoredSessions();
        for (const s of sessions) {
          if (s.owner_user_id === ownerId && s.status === 'active' && (
            (targetUserId && s.target_user_id === targetUserId) ||
            (chatGroupId && s.chat_group_id === chatGroupId) ||
            (matchId && s.match_id === matchId)
          )) {
            s.status = 'stopped';
            s.stopped_at = now.toISOString();
          }
        }

        sessions.unshift(session);
        await saveStoredSessions(sessions);

        // Automatically start continuous location tracking (background task on Native + foreground watcher)
        let tracking = null;
        try {
          tracking = await startLiveLocationTracking({
            sessionId: session.id,
            ownerId: session.owner_user_id,
            privacyMode: session.privacy_mode,
            expiresAt: session.expires_at,
            initialCoords: coords,
          });
        } catch (trackErr) {
          console.warn('[LiveLocation] startLiveLocationTracking warning:', trackErr.message);
          tracking = {
            success: false,
            trackingMode: 'none',
            isBackgroundActive: false,
            isForegroundActive: false,
            backgroundStarted: false,
            foregroundStarted: false,
            backgroundError: trackErr.message,
          };
        }

        return { ...session, success: true, tracking };
      }
    } catch (err) {
      if (err.isVerificationRequired || err.code === '42501' || err.success === false) {
        throw err;
      }
      console.warn('Supabase start live location session error:', err);
      throw err;
    }
  }

  // Demo fallback — strictly when Supabase is NOT configured
  const sessions = await getStoredSessions();
  for (const s of sessions) {
    if (s.owner_user_id === ownerId && s.status === 'active' && (
      (targetUserId && s.target_user_id === targetUserId) ||
      (chatGroupId && s.chat_group_id === chatGroupId) ||
      (matchId && s.match_id === matchId)
    )) {
      s.status = 'stopped';
      s.stopped_at = now.toISOString();
    }
  }

  sessions.unshift(session);
  await saveStoredSessions(sessions);

  let demoTracking = null;
  try {
    demoTracking = await startLiveLocationTracking({
      sessionId: session.id,
      ownerId: session.owner_user_id,
      privacyMode: session.privacy_mode,
      expiresAt: session.expires_at,
      initialCoords: coords,
    });
  } catch (err) {
    demoTracking = {
      success: false,
      trackingMode: 'none',
      isBackgroundActive: false,
      isForegroundActive: false,
      backgroundStarted: false,
      foregroundStarted: false,
      backgroundError: err.message,
    };
  }

  return { ...session, success: true, isDemo: true, tracking: demoTracking };
}

/**
 * Checks whether native background location is supported and permitted
 */
export async function isBackgroundLocationAvailable() {
  if (Platform.OS === 'web') {
    return { available: false, reason: 'Background location tasks are not supported on Web.' };
  }
  if (!TaskManager || typeof TaskManager.defineTask !== 'function') {
    return { available: false, reason: 'Expo TaskManager native module is not available in this environment.' };
  }
  if (!Location || !Location.startLocationUpdatesAsync) {
    return { available: false, reason: 'expo-location background tracking API is not available.' };
  }
  try {
    const bgPerm = await Location.getBackgroundPermissionsAsync().catch(() => null);
    return {
      available: true,
      granted: bgPerm?.status === 'granted',
      canAskAgain: bgPerm?.canAskAgain ?? true,
    };
  } catch (e) {
    return { available: false, reason: e.message };
  }
}

/**
 * Returns active tracking session metadata from storage
 */
export async function getActiveTrackingMetadata() {
  try {
    const raw = await AsyncStorage.getItem(ACTIVE_TRACKING_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

/**
 * Starts continuous location tracking (background task on Native + foreground watcher)
 * - Native: Requests foreground & background permissions, registers TaskManager background service
 * - Web: Uses foreground watchPosition (background tasks are a native-only OS feature)
 * - Preserves battery with balanced accuracy, distance filters, and throttled network updates
 */
export async function startLiveLocationTracking({
  sessionId,
  ownerId,
  privacyMode = 'precise',
  expiresAt = null,
  initialCoords = null,
}) {
  if (!sessionId || !ownerId) {
    throw new Error('Valid sessionId and ownerId are required to start location tracking.');
  }

  // 1. Save active tracking session metadata
  const trackingMeta = {
    sessionId,
    ownerId,
    privacyMode,
    expiresAt,
    status: 'active',
    startedAt: new Date().toISOString(),
  };
  await AsyncStorage.setItem(ACTIVE_TRACKING_KEY, JSON.stringify(trackingMeta));

  // 2. Start Native Background Updates (if on Android or iOS and supported)
  let backgroundStarted = false;
  let backgroundError = null;

  if (Platform.OS !== 'web') {
    try {
      if (!TaskManager || typeof TaskManager.defineTask !== 'function') {
        backgroundError = 'TaskManager module is not available in the current runtime environment.';
      } else if (!Location || !Location.startLocationUpdatesAsync) {
        backgroundError = 'expo-location background tracking API is not available.';
      } else {
        let bgPerm = await Location.getBackgroundPermissionsAsync().catch(() => null);
        if (!bgPerm || bgPerm.status !== 'granted') {
          bgPerm = await Location.requestBackgroundPermissionsAsync().catch(() => null);
        }

        if (bgPerm && bgPerm.status === 'granted') {
          if (TaskManager.isTaskDefined && !TaskManager.isTaskDefined(BACKGROUND_LOCATION_TASK)) {
            throw new Error(`Background location task '${BACKGROUND_LOCATION_TASK}' is not registered with TaskManager.`);
          }

          const isTaskRunning = Location.hasStartedLocationUpdatesAsync
            ? await Location.hasStartedLocationUpdatesAsync(BACKGROUND_LOCATION_TASK).catch(() => false)
            : false;

          if (!isTaskRunning) {
            await Location.startLocationUpdatesAsync(BACKGROUND_LOCATION_TASK, {
              accuracy: Location.Accuracy.Balanced,
              timeInterval: 10000, // 10 seconds
              distanceInterval: 15, // 15 meters
              deferredUpdatesInterval: 10000,
              foregroundService: {
                notificationTitle: 'MaybeWe Live Location',
                notificationBody: 'Sharing your live location with your travel companion.',
                notificationColor: '#C8B27A',
              },
              showsBackgroundLocationIndicator: true, // iOS status bar indicator
              pausesLocationUpdatesAutomatically: false,
            });
            backgroundStarted = true;
          } else {
            backgroundStarted = true;
          }
        } else {
          backgroundError = 'Background location permission not granted; falling back to foreground tracking.';
        }
      }
    } catch (bgErr) {
      backgroundError = bgErr.message || 'Background location unavailable.';
      console.warn('[LiveLocation] Background start warning:', bgErr.message);
    }
  } else {
    backgroundError = 'Background location tasks are not supported on Web (foreground only).';
  }

  // 3. Start Foreground Watcher (Cross-platform: Web, Android, iOS)
  let foregroundStarted = false;
  let foregroundError = null;
  try {
    if (foregroundWatcherSubscription) {
      foregroundWatcherSubscription.remove();
      foregroundWatcherSubscription = null;
    }

    if (Location && Location.watchPositionAsync) {
      foregroundWatcherSubscription = await Location.watchPositionAsync(
        {
          accuracy: Location.Accuracy.Balanced,
          timeInterval: 8000, // 8 seconds
          distanceInterval: 10, // 10 meters
        },
        async (loc) => {
          if (!loc || !loc.coords) return;
          try {
            await updateLiveLocationCoordinates(
              sessionId,
              {
                latitude: loc.coords.latitude,
                longitude: loc.coords.longitude,
              },
              loc.coords.accuracy || 12,
              privacyMode
            );
          } catch (e) {
            // Ignore throttled or transient updates
          }
        }
      );
      foregroundStarted = true;
    }
  } catch (fgErr) {
    foregroundError = fgErr.message || 'Foreground location watcher unavailable.';
    console.warn('[LiveLocation] Foreground watchPosition warning:', fgErr.message);
  }

  const isBackgroundActive = Boolean(backgroundStarted);
  const isForegroundActive = Boolean(foregroundStarted);
  const trackingMode = isBackgroundActive
    ? 'background'
    : (isForegroundActive ? 'foreground_only' : 'none');

  return {
    success: isBackgroundActive || isForegroundActive,
    trackingMode,
    isBackgroundActive,
    isForegroundActive,
    backgroundStarted: isBackgroundActive,
    foregroundStarted: isForegroundActive,
    backgroundError,
    foregroundError,
    platform: Platform.OS,
  };
}

/**
 * Terminates active tracking immediately:
 * - Unregisters native background task
 * - Removes foreground watcher subscription
 * - Purges active tracking metadata
 * - Stops database session if specified
 */
export async function terminateActiveLocationTracking(sessionId = null, userId = null) {
  try {
    // 1. Remove foreground watcher
    if (foregroundWatcherSubscription) {
      foregroundWatcherSubscription.remove();
      foregroundWatcherSubscription = null;
    }

    // 2. Unregister background task if running
    if (Platform.OS !== 'web' && Location && Location.stopLocationUpdatesAsync && TaskManager) {
      const isRunning = Location.hasStartedLocationUpdatesAsync
        ? await Location.hasStartedLocationUpdatesAsync(BACKGROUND_LOCATION_TASK).catch(() => false)
        : false;
      if (isRunning) {
        await Location.stopLocationUpdatesAsync(BACKGROUND_LOCATION_TASK).catch(() => {});
      }
    }

    // 3. Clear active tracking storage metadata
    const raw = await AsyncStorage.getItem(ACTIVE_TRACKING_KEY);
    await AsyncStorage.removeItem(ACTIVE_TRACKING_KEY);

    // 4. If sessionId provided (or found in metadata), stop the session in DB
    const targetSessionId = sessionId || (raw ? JSON.parse(raw)?.sessionId : null);
    const targetUserId = userId || (raw ? JSON.parse(raw)?.ownerId : null);

    if (targetSessionId && targetUserId) {
      await stopLiveLocationSession(targetSessionId, targetUserId).catch(() => {});
    }

    return { success: true };
  } catch (err) {
    console.warn('[LiveLocation] terminateActiveLocationTracking error:', err.message);
    return { success: false, error: err.message };
  }
}

/**
 * 2. Update coordinates of an active session
 * Throttled to prevent excessive database writes
 */
let lastUpdateTimestamp = 0;
const THROTTLE_INTERVAL_MS = 6000; // 6-second throttle for foreground travel use

export async function updateLiveLocationCoordinates(sessionId, coords, accuracy = null, privacyMode = null) {
  const now = Date.now();
  if (now - lastUpdateTimestamp < THROTTLE_INTERVAL_MS) {
    return { throttled: true };
  }
  lastUpdateTimestamp = now;

  const sessions = await getStoredSessions();
  const session = sessions.find((s) => s.id === sessionId);
  if (!session || session.status !== 'active') {
    return { error: 'Session not active' };
  }

  // Check expiration
  if (new Date(session.expires_at) <= new Date()) {
    session.status = 'expired';
    await saveStoredSessions(sessions);
    // Unregister background tracking immediately on session expiration to preserve battery
    await terminateActiveLocationTracking(sessionId, session.owner_user_id).catch(() => {});
    return { error: 'Session expired' };
  }

  const mode = privacyMode || session.privacy_mode;
  session.latitude = applyPrivacyMode(coords.latitude, mode);
  session.longitude = applyPrivacyMode(coords.longitude, mode);
  session.accuracy_meters = mode === 'approximate' ? 1000 : (accuracy || session.accuracy_meters);
  session.last_updated_at = new Date().toISOString();

  await saveStoredSessions(sessions);

  if (isSupabaseConfigured) {
    try {
      await supabase
        .from('live_location_sessions')
        .update({
          latitude: session.latitude,
          longitude: session.longitude,
          accuracy_meters: session.accuracy_meters,
          last_updated_at: session.last_updated_at,
        })
        .eq('id', sessionId)
        .eq('status', 'active');
    } catch (err) {
      console.warn('Supabase update live location error:', err);
    }
  }

  return { success: true, session };
}

/**
 * 3. Stop a live location session immediately
 */
export async function stopLiveLocationSession(sessionId, userId) {
  const sessions = await getStoredSessions();
  const session = sessions.find((s) => s.id === sessionId);

  if (session && session.owner_user_id !== userId) {
    throw new Error('Unauthorized: only session owner can stop live location');
  }

  const nowIso = new Date().toISOString();
  if (session) {
    session.status = 'stopped';
    session.stopped_at = nowIso;
    session.last_updated_at = nowIso;
    await saveStoredSessions(sessions);
  }

  // Terminate any ongoing background updates or foreground watchers
  try {
    if (foregroundWatcherSubscription) {
      foregroundWatcherSubscription.remove();
      foregroundWatcherSubscription = null;
    }
    if (Platform.OS !== 'web' && Location && Location.stopLocationUpdatesAsync && TaskManager) {
      await Location.stopLocationUpdatesAsync(BACKGROUND_LOCATION_TASK).catch(() => {});
    }
    await AsyncStorage.removeItem(ACTIVE_TRACKING_KEY);
  } catch (termErr) {
    console.warn('[LiveLocation] Terminate tracking note:', termErr.message);
  }

  if (isSupabaseConfigured && userId) {
    try {
      const { error: rpcErr } = await supabase.rpc('stop_live_location_session', { p_session_id: sessionId });
      if (rpcErr) {
        // Fallback to direct update if RPC is unavailable (Migration 28 unconditionally permits status = 'stopped')
        await supabase
          .from('live_location_sessions')
          .update({
            status: 'stopped',
            stopped_at: nowIso,
            last_updated_at: nowIso,
          })
          .eq('id', sessionId)
          .eq('owner_user_id', userId);
      }
    } catch (err) {
      console.warn('Supabase stop live location error:', err);
    }
  }

  return { success: true, session: session || { id: sessionId, status: 'stopped' } };
}

/**
 * 4. Fetch the current active live location session for a conversation/companion
 * Server-side expiration semantics: status === 'active' AND expires_at > now()
 */
export async function getActiveLiveLocationSession({
  chatGroupId = null,
  matchId = null,
  targetUserId = null,
  currentUserId = 'user-demo-priya',
}) {
  // If target user is blocked, return null immediately
  if (targetUserId) {
    const blocked = await isUserBlocked(currentUserId, targetUserId);
    if (blocked) return null;
  }

  if (isSupabaseConfigured && currentUserId) {
    if (!isValidUUID(currentUserId)) return null;

    const validChatGroupId = isValidUUID(chatGroupId) ? chatGroupId : null;
    const validMatchId = isValidUUID(matchId) ? matchId : null;
    const validTargetUserId = isValidUUID(targetUserId) ? targetUserId : null;

    // If caller specified an ID filter that is NOT a valid UUID in production, it cannot match any production record
    if ((chatGroupId && !validChatGroupId) || (matchId && !validMatchId) || (targetUserId && !validTargetUserId)) {
      return null;
    }

    try {
      let query = supabase
        .from('live_location_sessions')
        .select('*')
        .eq('status', 'active')
        .gt('expires_at', new Date().toISOString())
        .order('last_updated_at', { ascending: false })
        .limit(1);

      if (validChatGroupId) query = query.eq('chat_group_id', validChatGroupId);
      else if (validMatchId) query = query.eq('match_id', validMatchId);
      else if (validTargetUserId) {
        query = query.or(`and(owner_user_id.eq.${currentUserId},target_user_id.eq.${validTargetUserId}),and(owner_user_id.eq.${validTargetUserId},target_user_id.eq.${currentUserId})`);
      }

      const { data, error } = await query;
      if (!error && Array.isArray(data)) {
        if (data.length > 0) return data[0];
        return null;
      }
    } catch (err) {
      console.warn('Supabase getActiveLiveLocationSession error:', err);
    }
    // In production, never return fabricated or local demo sessions
    return null;
  }

  // Local / Demo mode fallback — strictly for offline demo preview
  const sessions = await getStoredSessions();
  const now = new Date();

  return sessions.find((s) => {
    if (s.status !== 'active') return false;
    if (new Date(s.expires_at) <= now) return false;

    // Check target matching
    if (chatGroupId && s.chat_group_id === chatGroupId) return true;
    if (matchId && s.match_id === matchId) return true;
    if (targetUserId) {
      const isOwner = s.owner_user_id === currentUserId && s.target_user_id === targetUserId;
      const isRecipient = s.owner_user_id === targetUserId && (s.target_user_id === currentUserId || !s.target_user_id);
      return isOwner || isRecipient;
    }
    return false;
  }) || null;
}

/**
 * 5. Scoped Realtime Subscription
 * Listens only to updates for this specific authorized session
 */
export function subscribeToLiveLocation(sessionId, onLocationUpdate) {
  if (isSupabaseConfigured && sessionId) {
    const channelName = `live_loc_${sessionId}`;
    const channel = supabase
      .channel(channelName)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'live_location_sessions',
          filter: `id=eq.${sessionId}`,
        },
        (payload) => {
          if (payload.new && onLocationUpdate) {
            onLocationUpdate(payload.new);
          }
        }
      )
      .subscribe();

    return () => {
      try {
        supabase.removeChannel(channel);
      } catch (err) {}
    };
  }

  return () => {};
}

/**
 * 6. Calculate distance between two GPS coordinates using Haversine formula
 */
export function calculateDistance(lat1, lon1, lat2, lon2) {
  if (!lat1 || !lon1 || !lat2 || !lon2) return null;

  const R = 6371; // Earth radius in km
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

  if (d < 1) {
    return `${Math.round(d * 1000)} m away`;
  }
  return `${d.toFixed(1)} km away`;
}

/**
 * 7. Human-friendly countdown formatter
 */
export function formatRemainingTime(expiresAt) {
  if (!expiresAt) return 'Ended';
  const diffMs = new Date(expiresAt).getTime() - Date.now();
  if (diffMs <= 0) return 'Location expired';

  const diffMins = Math.round(diffMs / 60000);
  if (diffMins < 60) {
    return `Ends in ${diffMins} min`;
  }
  const hours = Math.floor(diffMins / 60);
  const remainingMins = diffMins % 60;
  return `Ends in ${hours}h ${remainingMins > 0 ? `${remainingMins}m` : ''}`.trim();
}
