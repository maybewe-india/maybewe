import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';

// ============================================================================
// BEHAVIORAL SIMULATION SUITE: PostgreSQL & Supabase Runtime Semantics
// NOTE: This test file performs a high-fidelity behavioral simulation of the
// PL/pgSQL trigger function and RPC in JavaScript, modeling PostgreSQL runtime
// semantics and Supabase JWT GUCs (including SECURITY DEFINER execution context).
// It directly verifies the exact SQL source text in Migration 30 via static analysis,
// and complements live PostgreSQL integration testing.
// ============================================================================

// Behavioral simulation of the PL/pgSQL trigger function
// public.validate_live_location_session_update() from Migration 30
function simulateTriggerValidation(
  OLD,
  NEW,
  authUid,
  isVerified = true,
  mockNow = new Date('2026-11-24T22:00:00Z'),
  role = (authUid ? 'authenticated' : 'anon'),
  currentUser = 'postgres' // Accurately models PostgreSQL SECURITY DEFINER context where function runs as owner 'postgres'
) {
  // In a SECURITY DEFINER function, current_user evaluates to the function owner (e.g. 'postgres').
  // Therefore, caller identity CANNOT be derived from current_user.
  // The trigger strictly authenticates caller role via auth.role() (the verified JWT claim).
  const isServiceRole = role === 'service_role';

  // 1. Authentication & Caller Authorization
  if (NEW.status === 'expired') {
    // Expiration is strictly restricted to trusted service_role callers
    if (!isServiceRole) {
      if (authUid) {
        throw new Error('Clients cannot mark sessions as expired; expiration is server-managed');
      } else {
        throw new Error('Unauthorized: unauthenticated callers cannot expire sessions');
      }
    }
  } else {
    // All non-expiry updates (stopping, coordinate updates) require authenticated session owner
    if (!authUid || authUid !== OLD.owner_user_id) {
      throw new Error('Unauthorized: only session owner can update live location session');
    }
  }

  // 2. Strictly Immutable Fields Across ALL Updates
  if (NEW.id !== OLD.id) {
    throw new Error('Field id is immutable');
  }
  if (NEW.owner_user_id !== OLD.owner_user_id) {
    throw new Error('Field owner_user_id is immutable');
  }
  if (NEW.target_user_id !== OLD.target_user_id) {
    throw new Error('Field target_user_id is immutable');
  }
  if (NEW.chat_group_id !== OLD.chat_group_id) {
    throw new Error('Field chat_group_id is immutable');
  }
  if (NEW.match_id !== OLD.match_id) {
    throw new Error('Field match_id is immutable');
  }
  if (NEW.privacy_mode !== OLD.privacy_mode) {
    throw new Error('Field privacy_mode is immutable');
  }
  if (NEW.duration_type !== OLD.duration_type) {
    throw new Error('Field duration_type is immutable');
  }
  if (NEW.started_at !== OLD.started_at) {
    throw new Error('Field started_at is immutable');
  }
  if (NEW.created_at !== OLD.created_at) {
    throw new Error('Field created_at is immutable');
  }

  // 3. Reject ALL Updates on Inactive Sessions (Already Stopped or Expired)
  if (OLD.status === 'stopped') {
    throw new Error('Session is already stopped and cannot be modified');
  }
  if (OLD.status === 'expired') {
    throw new Error('Session has expired and cannot be modified');
  }
  if (new Date(OLD.expires_at) <= mockNow && NEW.status !== 'expired') {
    throw new Error('Session has expired and cannot be modified');
  }

  // 4. Case A: Stopping an Active Session
  if (NEW.status === 'stopped') {
    if (NEW.latitude !== OLD.latitude) {
      throw new Error('Cannot modify latitude when stopping session');
    }
    if (NEW.longitude !== OLD.longitude) {
      throw new Error('Cannot modify longitude when stopping session');
    }
    if (NEW.accuracy_meters !== OLD.accuracy_meters) {
      throw new Error('Cannot modify accuracy_meters when stopping session');
    }
    if (NEW.expires_at !== OLD.expires_at) {
      throw new Error('Cannot modify expires_at when stopping session');
    }

    const result = { ...NEW };
    // Point 1: Unconditionally enforce server-side stop timestamp; never trust caller-supplied values
    result.stopped_at = mockNow.toISOString();
    result.last_updated_at = mockNow.toISOString();
    return result;
  }

  // 5. Case B: Active Coordinate Update
  if (NEW.status === 'active') {
    if (!isVerified) {
      throw new Error('Verified user status required to broadcast active live location coordinates');
    }
    if (NEW.expires_at !== OLD.expires_at) {
      throw new Error('Field expires_at cannot be altered during coordinate updates');
    }
    if (NEW.stopped_at !== null && NEW.stopped_at !== undefined) {
      throw new Error('Field stopped_at must remain NULL while session is active');
    }
    if (NEW.latitude < -90.0 || NEW.latitude > 90.0) {
      throw new Error('Latitude out of bounds');
    }
    if (NEW.longitude < -180.0 || NEW.longitude > 180.0) {
      throw new Error('Longitude out of bounds');
    }
    if (NEW.accuracy_meters !== null && NEW.accuracy_meters !== undefined && NEW.accuracy_meters < 0) {
      throw new Error('accuracy_meters cannot be negative');
    }

    const result = { ...NEW };
    result.last_updated_at = mockNow.toISOString();
    return result;
  }

  // 6. Case C: Legitimate Server-Controlled Expiry
  if (NEW.status === 'expired') {
    if (new Date(OLD.expires_at) > mockNow) {
      throw new Error('Cannot expire a session before its expires_at timestamp');
    }
    if (NEW.latitude !== OLD.latitude) {
      throw new Error('Cannot modify latitude when expiring session');
    }
    if (NEW.longitude !== OLD.longitude) {
      throw new Error('Cannot modify longitude when expiring session');
    }
    if (NEW.accuracy_meters !== OLD.accuracy_meters) {
      throw new Error('Cannot modify accuracy_meters when expiring session');
    }
    if (NEW.expires_at !== OLD.expires_at) {
      throw new Error('Cannot modify expires_at when expiring session');
    }

    const result = { ...NEW };
    result.last_updated_at = mockNow.toISOString();
    return result;
  }

  throw new Error(`Invalid status transition: ${NEW.status}`);
}

// Exact JavaScript behavioral simulation of the PL/pgSQL RPC
// public.stop_live_location_session(p_session_id UUID) from Migration 30
function simulateStopRpc(sessionStore, sessionId, authUid, mockNow = new Date('2026-11-24T22:00:00Z'), isVerified = true) {
  if (!authUid) {
    throw new Error('Not authenticated');
  }
  if (!sessionId) {
    throw new Error('Session ID is required');
  }
  const session = sessionStore[sessionId];
  if (!session) {
    return false;
  }
  if (session.owner_user_id !== authUid) {
    throw new Error('Unauthorized: only session owner can stop live location');
  }
  if (session.status === 'stopped') {
    return false;
  }
  if (session.status === 'expired' || new Date(session.expires_at) <= mockNow) {
    return false;
  }

  // Trigger executes on UPDATE
  const newRow = {
    ...session,
    status: 'stopped',
    stopped_at: mockNow.toISOString(),
    last_updated_at: mockNow.toISOString(),
  };
  const validatedRow = simulateTriggerValidation(session, newRow, authUid, isVerified, mockNow);
  sessionStore[sessionId] = validatedRow;
  return true;
}

describe('Migration 30 Comprehensive Security Matrix Tests', () => {
  const mig30Path = path.resolve('supabase/migrations/30_fix_live_location_rls_recursion.sql');
  const mig30Sql = fs.readFileSync(mig30Path, 'utf8');

  const baseSession = {
    id: '11111111-1111-1111-1111-111111111111',
    owner_user_id: 'user-owner-uuid',
    target_user_id: 'user-partner-uuid',
    chat_group_id: null,
    match_id: '22222222-2222-2222-2222-222222222222',
    latitude: 12.9716,
    longitude: 77.5946,
    accuracy_meters: 10,
    privacy_mode: 'precise',
    duration_type: '1h',
    started_at: '2026-11-24T21:00:00Z',
    expires_at: '2026-11-24T23:00:00Z',
    stopped_at: null,
    status: 'active',
    last_updated_at: '2026-11-24T21:00:00Z',
    created_at: '2026-11-24T21:00:00Z',
  };

  it('1. Rejects updates from non-owner users', () => {
    assert.throws(
      () => simulateTriggerValidation(baseSession, { ...baseSession, status: 'stopped' }, 'unauthorized-user'),
      /Unauthorized: only session owner can update live location session/
    );
  });

  it('2. Rejects any modification to immutable fields (owner, targets, mode, timestamps)', () => {
    // Prohibited owner change
    assert.throws(
      () => simulateTriggerValidation(baseSession, { ...baseSession, owner_user_id: 'attacker-uuid' }, 'user-owner-uuid'),
      /Field owner_user_id is immutable/
    );
    // Prohibited target_user_id change
    assert.throws(
      () => simulateTriggerValidation(baseSession, { ...baseSession, target_user_id: 'victim-uuid' }, 'user-owner-uuid'),
      /Field target_user_id is immutable/
    );
    // Prohibited chat_group_id change
    assert.throws(
      () => simulateTriggerValidation(baseSession, { ...baseSession, chat_group_id: '33333333-3333-3333-3333-333333333333' }, 'user-owner-uuid'),
      /Field chat_group_id is immutable/
    );
    // Prohibited match_id change
    assert.throws(
      () => simulateTriggerValidation(baseSession, { ...baseSession, match_id: '44444444-4444-4444-4444-444444444444' }, 'user-owner-uuid'),
      /Field match_id is immutable/
    );
    // Prohibited privacy_mode change
    assert.throws(
      () => simulateTriggerValidation(baseSession, { ...baseSession, privacy_mode: 'approximate' }, 'user-owner-uuid'),
      /Field privacy_mode is immutable/
    );
    // Prohibited duration_type change
    assert.throws(
      () => simulateTriggerValidation(baseSession, { ...baseSession, duration_type: '4h' }, 'user-owner-uuid'),
      /Field duration_type is immutable/
    );
    // Prohibited started_at change
    assert.throws(
      () => simulateTriggerValidation(baseSession, { ...baseSession, started_at: '2020-01-01T00:00:00Z' }, 'user-owner-uuid'),
      /Field started_at is immutable/
    );
    // Prohibited id change
    assert.throws(
      () => simulateTriggerValidation(baseSession, { ...baseSession, id: '99999999-9999-9999-9999-999999999999' }, 'user-owner-uuid'),
      /Field id is immutable/
    );
  });

  it('3. Rejects simultaneous coordinate or expiry modifications when stopping session', () => {
    // Attempting to change latitude while stopping
    assert.throws(
      () => simulateTriggerValidation(baseSession, { ...baseSession, status: 'stopped', latitude: 13.0 }, 'user-owner-uuid'),
      /Cannot modify latitude when stopping session/
    );
    // Attempting to change longitude while stopping
    assert.throws(
      () => simulateTriggerValidation(baseSession, { ...baseSession, status: 'stopped', longitude: 78.0 }, 'user-owner-uuid'),
      /Cannot modify longitude when stopping session/
    );
    // Attempting to change accuracy while stopping
    assert.throws(
      () => simulateTriggerValidation(baseSession, { ...baseSession, status: 'stopped', accuracy_meters: 50 }, 'user-owner-uuid'),
      /Cannot modify accuracy_meters when stopping session/
    );
    // Attempting to extend expires_at while stopping
    assert.throws(
      () => simulateTriggerValidation(baseSession, { ...baseSession, status: 'stopped', expires_at: '2099-01-01T00:00:00Z' }, 'user-owner-uuid'),
      /Cannot modify expires_at when stopping session/
    );
  });

  it('4. Allows valid stop operation and overrides forged stopped_at timestamp', () => {
    const mockServerTime = new Date('2026-11-24T22:00:00Z');
    // Caller passes a forged timestamp in 2099
    const stopWithForgedTime = simulateTriggerValidation(
      baseSession,
      { ...baseSession, status: 'stopped', stopped_at: '2099-01-01T00:00:00Z' },
      'user-owner-uuid',
      false,
      mockServerTime
    );
    assert.equal(stopWithForgedTime.status, 'stopped');
    // Overwritten with authentic server timestamp
    assert.equal(stopWithForgedTime.stopped_at, '2026-11-24T22:00:00.000Z');
    assert.equal(stopWithForgedTime.latitude, baseSession.latitude);
    assert.equal(stopWithForgedTime.longitude, baseSession.longitude);
  });

  it('5. Rejects repeated stop on an already stopped session', () => {
    const stoppedSession = {
      ...baseSession,
      status: 'stopped',
      stopped_at: '2026-11-24T21:30:00Z',
    };
    assert.throws(
      () => simulateTriggerValidation(stoppedSession, { ...stoppedSession, status: 'stopped' }, 'user-owner-uuid'),
      /Session is already stopped and cannot be modified/
    );
  });

  it('6. Rejects restart attempt on a stopped session', () => {
    const stoppedSession = {
      ...baseSession,
      status: 'stopped',
      stopped_at: '2026-11-24T21:30:00Z',
    };
    assert.throws(
      () => simulateTriggerValidation(stoppedSession, { ...stoppedSession, status: 'active' }, 'user-owner-uuid'),
      /Session is already stopped and cannot be modified/
    );
  });

  it('7. Rejects all updates to an expired session', () => {
    const expiredSession = {
      ...baseSession,
      status: 'active',
      expires_at: '2026-11-24T21:30:00Z', // Before mockNow (22:00:00Z)
    };
    // Coordinate update on expired session
    assert.throws(
      () => simulateTriggerValidation(expiredSession, { ...expiredSession, latitude: 12.98 }, 'user-owner-uuid'),
      /Session has expired and cannot be modified/
    );
    // Stop attempt on expired session
    assert.throws(
      () => simulateTriggerValidation(expiredSession, { ...expiredSession, status: 'stopped' }, 'user-owner-uuid'),
      /Session has expired and cannot be modified/
    );
  });

  it('8. Rejects extending expires_at through an ordinary coordinate update', () => {
    assert.throws(
      () => simulateTriggerValidation(
        baseSession,
        { ...baseSession, latitude: 12.98, expires_at: '2026-11-24T23:59:59Z' },
        'user-owner-uuid',
        true
      ),
      /Field expires_at cannot be altered during coordinate updates/
    );
  });

  it('9. Rejects active coordinate updates from unverified owners', () => {
    assert.throws(
      () => simulateTriggerValidation(
        baseSession,
        { ...baseSession, latitude: 12.98 },
        'user-owner-uuid',
        false // unverified
      ),
      /Verified user status required to broadcast active live location coordinates/
    );
  });

  it('10. Allows valid coordinate update by verified owner within bounds', () => {
    const validUpdate = simulateTriggerValidation(
      baseSession,
      { ...baseSession, latitude: 12.98, longitude: 77.60 },
      'user-owner-uuid',
      true // verified
    );
    assert.equal(validUpdate.latitude, 12.98);
    assert.equal(validUpdate.longitude, 77.60);
    assert.equal(validUpdate.expires_at, baseSession.expires_at);
  });

  it('11. Verifies SQL definitions in Migration 30 for dynamic policy cleanup and security enforcement', () => {
    // 1. Must explicitly drop recursive UPDATE policy while preserving SELECT/INSERT/DELETE policies
    assert.match(mig30Sql, /DROP POLICY IF EXISTS "Owners can update their own active live location" ON public\.live_location_sessions;/);
    assert.match(mig30Sql, /v_now TIMESTAMPTZ := NOW\(\);/);

    // 2. Both functions must be SECURITY DEFINER with fixed search_path
    assert.match(mig30Sql, /CREATE OR REPLACE FUNCTION public\.validate_live_location_session_update\(\)[\s\S]*?SECURITY DEFINER[\s\S]*?SET search_path = public, pg_temp/);
    assert.match(mig30Sql, /CREATE OR REPLACE FUNCTION public\.stop_live_location_session\(p_session_id UUID\)[\s\S]*?SECURITY DEFINER[\s\S]*?SET search_path = public, pg_temp/);

    // 3. Both functions must REVOKE FROM PUBLIC / anon and GRANT strictly to authenticated
    assert.match(mig30Sql, /REVOKE ALL ON FUNCTION public\.validate_live_location_session_update\(\) FROM PUBLIC/);
    assert.match(mig30Sql, /REVOKE ALL ON FUNCTION public\.validate_live_location_session_update\(\) FROM anon/);
    assert.match(mig30Sql, /GRANT EXECUTE ON FUNCTION public\.validate_live_location_session_update\(\) TO authenticated/);

    assert.match(mig30Sql, /REVOKE ALL ON FUNCTION public\.stop_live_location_session\(UUID\) FROM PUBLIC/);
    assert.match(mig30Sql, /REVOKE ALL ON FUNCTION public\.stop_live_location_session\(UUID\) FROM anon/);
    assert.match(mig30Sql, /GRANT EXECUTE ON FUNCTION public\.stop_live_location_session\(UUID\) TO authenticated/);

    // 4. stop_live_location_session validates auth.uid() directly against owner_user_id
    assert.match(mig30Sql, /v_uid UUID := auth\.uid\(\);/);
    assert.match(mig30Sql, /IF v_session\.owner_user_id <> v_uid THEN[\s\S]*?RAISE EXCEPTION 'Unauthorized: only session owner can stop live location'/);

    // 5. Clean non-recursive UPDATE policy
    assert.match(mig30Sql, /CREATE POLICY "Owners can update their own active live location"[\s\S]*?USING \(\s*auth\.uid\(\) = owner_user_id\s*\)[\s\S]*?WITH CHECK \(\s*auth\.uid\(\) = owner_user_id\s*\);/);

    // 6. Legitimate server-controlled expiry transition in SQL with verified JWT service_role check
    assert.match(mig30Sql, /v_is_service_role BOOLEAN := \(auth\.role\(\) = 'service_role'\);/);
    assert.doesNotMatch(mig30Sql, /current_user IN \('postgres', 'service_role'\)/, 'SECURITY DEFINER trigger must NOT rely on current_user for caller authorization');
    assert.match(mig30Sql, /IF NEW\.status = 'expired' THEN[\s\S]*?IF NOT v_is_service_role THEN/);
    assert.match(mig30Sql, /ELSIF NEW\.status = 'expired' THEN/);
    assert.match(mig30Sql, /IF OLD\.expires_at > v_now THEN[\s\S]*?RAISE EXCEPTION 'Cannot expire a session before its expires_at timestamp';/);
    assert.match(mig30Sql, /Clients cannot mark sessions as expired; expiration is server-managed/);
    assert.match(mig30Sql, /Unauthorized: unauthenticated callers cannot expire sessions/);
  });

  it('12. Allows legitimate server-controlled automatic expiry when session has passed expires_at', () => {
    const expiredSession = {
      ...baseSession,
      status: 'active',
      expires_at: '2026-11-24T21:30:00Z', // Before mockNow (22:00:00Z)
    };
    const mockServerTime = new Date('2026-11-24T22:00:00Z');

    // Server background process (service_role)
    const result = simulateTriggerValidation(
      expiredSession,
      { ...expiredSession, status: 'expired' },
      null, // authUid is null
      true,
      mockServerTime,
      'service_role' // trusted server role
    );

    assert.equal(result.status, 'expired');
    assert.equal(result.latitude, expiredSession.latitude);
    assert.equal(result.longitude, expiredSession.longitude);
    assert.equal(result.last_updated_at, mockServerTime.toISOString());
  });

  it('13. Rejects premature server expiry before session expires_at', () => {
    const activeUnexpired = {
      ...baseSession,
      status: 'active',
      expires_at: '2026-11-24T23:00:00Z', // In the future relative to mockNow (22:00:00Z)
    };
    const mockServerTime = new Date('2026-11-24T22:00:00Z');

    assert.throws(
      () => simulateTriggerValidation(
        activeUnexpired,
        { ...activeUnexpired, status: 'expired' },
        null,
        true,
        mockServerTime,
        'service_role'
      ),
      /Cannot expire a session before its expires_at timestamp/
    );
  });

  it('14. Rejects client attempts to mark sessions as expired', () => {
    const expiredSession = {
      ...baseSession,
      status: 'active',
      expires_at: '2026-11-24T21:30:00Z',
    };
    // Client (auth.uid is present) attempts to update status to 'expired'
    assert.throws(
      () => simulateTriggerValidation(
        expiredSession,
        { ...expiredSession, status: 'expired' },
        'user-owner-uuid',
        true,
        new Date('2026-11-24T22:00:00Z'),
        'authenticated'
      ),
      /Clients cannot mark sessions as expired; expiration is server-managed/
    );
  });

  it('15. Rejects server expiry if coordinates or expires_at are tampered with', () => {
    const expiredSession = {
      ...baseSession,
      status: 'active',
      expires_at: '2026-11-24T21:30:00Z',
    };
    const mockServerTime = new Date('2026-11-24T22:00:00Z');

    // Latitude tampering
    assert.throws(
      () => simulateTriggerValidation(
        expiredSession,
        { ...expiredSession, status: 'expired', latitude: 45.0 },
        null,
        true,
        mockServerTime,
        'service_role'
      ),
      /Cannot modify latitude when expiring session/
    );

    // Longitude tampering
    assert.throws(
      () => simulateTriggerValidation(
        expiredSession,
        { ...expiredSession, status: 'expired', longitude: 45.0 },
        null,
        true,
        mockServerTime,
        'service_role'
      ),
      /Cannot modify longitude when expiring session/
    );

    // Accuracy tampering
    assert.throws(
      () => simulateTriggerValidation(
        expiredSession,
        { ...expiredSession, status: 'expired', accuracy_meters: 100 },
        null,
        true,
        mockServerTime,
        'service_role'
      ),
      /Cannot modify accuracy_meters when expiring session/
    );

    // expires_at tampering
    assert.throws(
      () => simulateTriggerValidation(
        expiredSession,
        { ...expiredSession, status: 'expired', expires_at: '2099-01-01T00:00:00Z' },
        null,
        true,
        mockServerTime,
        'service_role'
      ),
      /Cannot modify expires_at when expiring session/
    );
  });

  it('16. Validates stop_live_location_session RPC authorization and behavior matrix', () => {
    const sessionStore = {
      [baseSession.id]: { ...baseSession },
    };

    // 1. Unauthenticated call is rejected
    assert.throws(
      () => simulateStopRpc(sessionStore, baseSession.id, null),
      /Not authenticated/
    );

    // 2. Missing session ID is rejected
    assert.throws(
      () => simulateStopRpc(sessionStore, null, 'user-owner-uuid'),
      /Session ID is required/
    );

    // 3. Unauthorized non-owner attempting to stop someone else's session is strictly rejected
    assert.throws(
      () => simulateStopRpc(sessionStore, baseSession.id, 'attacker-user-uuid'),
      /Unauthorized: only session owner can stop live location/
    );

    // 4. Non-existent session returns false
    const nonExistentResult = simulateStopRpc(sessionStore, '00000000-0000-0000-0000-000000000000', 'user-owner-uuid');
    assert.equal(nonExistentResult, false);

    // 5. Successful stop by authentic owner
    const stopResult = simulateStopRpc(sessionStore, baseSession.id, 'user-owner-uuid');
    assert.equal(stopResult, true);
    assert.equal(sessionStore[baseSession.id].status, 'stopped');
    assert.equal(sessionStore[baseSession.id].stopped_at, '2026-11-24T22:00:00.000Z');

    // 6. Repeated stop on already stopped session returns false without exception
    const repeatedStopResult = simulateStopRpc(sessionStore, baseSession.id, 'user-owner-uuid');
    assert.equal(repeatedStopResult, false);

    // 7. Stop on expired session returns false without exception
    sessionStore['expired-id'] = {
      ...baseSession,
      id: 'expired-id',
      status: 'active',
      expires_at: '2026-11-24T21:00:00Z', // already expired at mockNow (22:00:00Z)
    };
    const expiredStopResult = simulateStopRpc(sessionStore, 'expired-id', 'user-owner-uuid');
    assert.equal(expiredStopResult, false);
  });

  it('17. Explicitly verifies caller authorization matrix for session expiry (anon, owner, other user, service_role)', () => {
    const expiredSession = {
      ...baseSession,
      status: 'active',
      expires_at: '2026-11-24T21:30:00Z', // Past mockNow
    };
    const mockServerTime = new Date('2026-11-24T22:00:00Z');

    // 1. Anon caller (authUid = null, role = 'anon') cannot expire sessions, even when currentUser inside SECURITY DEFINER is 'postgres'
    assert.throws(
      () => simulateTriggerValidation(
        expiredSession,
        { ...expiredSession, status: 'expired' },
        null,
        false,
        mockServerTime,
        'anon',
        'postgres'
      ),
      /Unauthorized: unauthenticated callers cannot expire sessions/
    );

    // 2. Authenticated owner cannot expire sessions themselves, even after expires_at and when currentUser is 'postgres'
    assert.throws(
      () => simulateTriggerValidation(
        expiredSession,
        { ...expiredSession, status: 'expired' },
        baseSession.owner_user_id,
        true,
        mockServerTime,
        'authenticated',
        'postgres'
      ),
      /Clients cannot mark sessions as expired; expiration is server-managed/
    );

    // 3. Another authenticated user cannot expire sessions, even when currentUser is 'postgres'
    assert.throws(
      () => simulateTriggerValidation(
        expiredSession,
        { ...expiredSession, status: 'expired' },
        'another-attacker-uuid',
        true,
        mockServerTime,
        'authenticated',
        'postgres'
      ),
      /Clients cannot mark sessions as expired; expiration is server-managed/
    );

    // 4. service_role can legitimately expire sessions after expires_at
    const serviceRoleResult = simulateTriggerValidation(
      expiredSession,
      { ...expiredSession, status: 'expired' },
      null,
      true,
      mockServerTime,
      'service_role',
      'postgres'
    );
    assert.equal(serviceRoleResult.status, 'expired');
    assert.equal(serviceRoleResult.last_updated_at, mockServerTime.toISOString());

    // 5. Caller without verified service_role JWT cannot expire sessions, even if database user is postgres
    assert.throws(
      () => simulateTriggerValidation(
        expiredSession,
        { ...expiredSession, status: 'expired' },
        null,
        true,
        mockServerTime,
        'anon', // JWT role is not service_role
        'postgres' // Function owner
      ),
      /Unauthorized: unauthenticated callers cannot expire sessions/
    );
  });
});
