-- ============================================================================
-- MAYBEWE MIGRATION 30: FIX LIVE LOCATION SESSIONS RLS RECURSION (ERROR 42P17)
-- File: supabase/migrations/30_fix_live_location_rls_recursion.sql
-- ============================================================================
--
-- ROOT CAUSE:
-- In Migration 28, the UPDATE RLS policy "Owners can update their own active live location"
-- contained 5 self-referencing subqueries inside its WITH CHECK clause:
--   owner_user_id = (SELECT l.owner_user_id FROM public.live_location_sessions l WHERE l.id = live_location_sessions.id)
--   AND target_user_id IS NOT DISTINCT FROM (SELECT l.target_user_id FROM public.live_location_sessions l WHERE l.id = live_location_sessions.id)
--   AND chat_group_id IS NOT DISTINCT FROM (SELECT l.chat_group_id FROM public.live_location_sessions l WHERE l.id = live_location_sessions.id)
--   AND match_id IS NOT DISTINCT FROM (SELECT l.match_id FROM public.live_location_sessions l WHERE l.id = live_location_sessions.id)
--   AND (SELECT l.status FROM public.live_location_sessions l WHERE l.id = live_location_sessions.id) = 'active'
--
-- In PostgreSQL, querying a relation from within an RLS policy on that same relation
-- triggers recursive policy evaluation, failing with:
--   42P17: infinite recursion detected in policy for relation "live_location_sessions"
--
-- SECURITY ARCHITECTURE & PRESERVATION:
-- 1. All existing security restrictions from Migration 28 are strictly preserved and
--    enforced via the BEFORE UPDATE trigger (public.validate_live_location_session_update):
--    - Owner-only authorization: auth.uid() must match OLD.owner_user_id.
--    - Strict immutability: id, owner_user_id, target_user_id, chat_group_id, match_id,
--      privacy_mode, duration_type, started_at, and created_at cannot be altered.
--    - Stop restrictions: When stopping (OLD.status = 'active' -> NEW.status = 'stopped'),
--      rejects any simultaneous modifications to latitude, longitude, accuracy_meters,
--      or expires_at. Server unconditionally sets NEW.stopped_at := NOW() and
--      NEW.last_updated_at := NOW(). Caller-supplied stop timestamps are never trusted.
--    - Coordinate update restrictions: When active (OLD.status = 'active' -> NEW.status = 'active'),
--      strictly requires public.is_verified_user(auth.uid()), forbids extending expires_at,
--      and validates coordinate bounds.
--    - Inactive session lock: Sessions that are already stopped or expired cannot be
--      modified, restarted, or repeatedly stopped.
-- 2. Replaces the recursive UPDATE policy with an atomic, non-recursive policy:
--    USING (auth.uid() = owner_user_id) WITH CHECK (auth.uid() = owner_user_id).
-- 3. Upgrades public.stop_live_location_session() RPC to SECURITY DEFINER with fixed
--    search_path, validating auth.uid() directly against owner_user_id.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. BEFORE UPDATE TRIGGER FUNCTION: Immutability & Transition Validation
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.validate_live_location_session_update()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_now TIMESTAMPTZ := NOW();
    v_is_service_role BOOLEAN := (auth.role() = 'service_role');
BEGIN
    -- 1. Authentication & Caller Authorization
    IF NEW.status = 'expired' THEN
        -- Expiry transition is strictly restricted to trusted service_role callers.
        -- Note: current_user is intentionally NOT used here because in a SECURITY DEFINER
        -- function, current_user reflects the function owner (postgres), not the calling client.
        IF NOT v_is_service_role THEN
            IF auth.uid() IS NOT NULL THEN
                RAISE EXCEPTION 'Clients cannot mark sessions as expired; expiration is server-managed';
            ELSE
                RAISE EXCEPTION 'Unauthorized: unauthenticated callers cannot expire sessions';
            END IF;
        END IF;
    ELSE
        -- All non-expiry updates (stopping, coordinate updates) require authenticated session owner
        IF auth.uid() IS NULL OR auth.uid() <> OLD.owner_user_id THEN
            RAISE EXCEPTION 'Unauthorized: only session owner can update live location session';
        END IF;
    END IF;

    -- 2. Strictly Immutable Fields Across ALL Updates
    IF NEW.id <> OLD.id THEN
        RAISE EXCEPTION 'Field id is immutable';
    END IF;
    IF NEW.owner_user_id <> OLD.owner_user_id THEN
        RAISE EXCEPTION 'Field owner_user_id is immutable';
    END IF;
    IF NEW.target_user_id IS DISTINCT FROM OLD.target_user_id THEN
        RAISE EXCEPTION 'Field target_user_id is immutable';
    END IF;
    IF NEW.chat_group_id IS DISTINCT FROM OLD.chat_group_id THEN
        RAISE EXCEPTION 'Field chat_group_id is immutable';
    END IF;
    IF NEW.match_id IS DISTINCT FROM OLD.match_id THEN
        RAISE EXCEPTION 'Field match_id is immutable';
    END IF;
    IF NEW.privacy_mode <> OLD.privacy_mode THEN
        RAISE EXCEPTION 'Field privacy_mode is immutable';
    END IF;
    IF NEW.duration_type <> OLD.duration_type THEN
        RAISE EXCEPTION 'Field duration_type is immutable';
    END IF;
    IF NEW.started_at <> OLD.started_at THEN
        RAISE EXCEPTION 'Field started_at is immutable';
    END IF;
    IF NEW.created_at <> OLD.created_at THEN
        RAISE EXCEPTION 'Field created_at is immutable';
    END IF;

    -- 3. Reject ALL Updates on Inactive Sessions (Already Stopped or Expired)
    IF OLD.status = 'stopped' THEN
        RAISE EXCEPTION 'Session is already stopped and cannot be modified';
    END IF;
    IF OLD.status = 'expired' THEN
        RAISE EXCEPTION 'Session has expired and cannot be modified';
    END IF;
    IF OLD.expires_at <= v_now AND NEW.status <> 'expired' THEN
        RAISE EXCEPTION 'Session has expired and cannot be modified';
    END IF;

    -- 4. Case A: Stopping an Active Session (OLD.status = 'active' -> NEW.status = 'stopped')
    IF NEW.status = 'stopped' THEN
        -- Reject any simultaneous changes to coordinates, accuracy, or expires_at
        IF NEW.latitude <> OLD.latitude THEN
            RAISE EXCEPTION 'Cannot modify latitude when stopping session';
        END IF;
        IF NEW.longitude <> OLD.longitude THEN
            RAISE EXCEPTION 'Cannot modify longitude when stopping session';
        END IF;
        IF NEW.accuracy_meters IS DISTINCT FROM OLD.accuracy_meters THEN
            RAISE EXCEPTION 'Cannot modify accuracy_meters when stopping session';
        END IF;
        IF NEW.expires_at <> OLD.expires_at THEN
            RAISE EXCEPTION 'Cannot modify expires_at when stopping session';
        END IF;

        -- Unconditionally enforce server-side stop timestamp; never trust caller-supplied values
        NEW.stopped_at := v_now;
        NEW.last_updated_at := v_now;
        RETURN NEW;

    -- 5. Case B: Active Coordinate Update (OLD.status = 'active' -> NEW.status = 'active')
    ELSIF NEW.status = 'active' THEN
        -- Active coordinate broadcasting requires verified user status
        IF NOT public.is_verified_user(auth.uid()) THEN
            RAISE EXCEPTION 'Verified user status required to broadcast active live location coordinates';
        END IF;

        -- Prevent extending or altering expires_at through coordinate updates
        IF NEW.expires_at <> OLD.expires_at THEN
            RAISE EXCEPTION 'Field expires_at cannot be altered during coordinate updates';
        END IF;

        -- stopped_at must remain NULL while active
        IF NEW.stopped_at IS NOT NULL THEN
            RAISE EXCEPTION 'Field stopped_at must remain NULL while session is active';
        END IF;

        -- Validate coordinate bounds
        IF NEW.latitude < -90.0 OR NEW.latitude > 90.0 THEN
            RAISE EXCEPTION 'Latitude out of bounds';
        END IF;
        IF NEW.longitude < -180.0 OR NEW.longitude > 180.0 THEN
            RAISE EXCEPTION 'Longitude out of bounds';
        END IF;
        IF NEW.accuracy_meters IS NOT NULL AND NEW.accuracy_meters < 0 THEN
            RAISE EXCEPTION 'accuracy_meters cannot be negative';
        END IF;

        NEW.last_updated_at := v_now;
        RETURN NEW;

    -- 6. Case C: Legitimate Server-Controlled Expiry (OLD.status = 'active' -> NEW.status = 'expired')
    ELSIF NEW.status = 'expired' THEN
        -- Only allowed if session has reached its expiry deadline
        IF OLD.expires_at > v_now THEN
            RAISE EXCEPTION 'Cannot expire a session before its expires_at timestamp';
        END IF;

        -- Strictly reject any simultaneous modification to coordinates, accuracy, or expires_at
        IF NEW.latitude <> OLD.latitude THEN
            RAISE EXCEPTION 'Cannot modify latitude when expiring session';
        END IF;
        IF NEW.longitude <> OLD.longitude THEN
            RAISE EXCEPTION 'Cannot modify longitude when expiring session';
        END IF;
        IF NEW.accuracy_meters IS DISTINCT FROM OLD.accuracy_meters THEN
            RAISE EXCEPTION 'Cannot modify accuracy_meters when expiring session';
        END IF;
        IF NEW.expires_at <> OLD.expires_at THEN
            RAISE EXCEPTION 'Cannot modify expires_at when expiring session';
        END IF;

        NEW.last_updated_at := v_now;
        RETURN NEW;

    -- 7. Case D: Any other status transition is strictly rejected
    ELSE
        RAISE EXCEPTION 'Invalid status transition: %', NEW.status;
    END IF;
END;
$$;

-- Restrict execution permissions
REVOKE ALL ON FUNCTION public.validate_live_location_session_update() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.validate_live_location_session_update() FROM anon;
GRANT EXECUTE ON FUNCTION public.validate_live_location_session_update() TO authenticated;
GRANT EXECUTE ON FUNCTION public.validate_live_location_session_update() TO service_role;

-- Attach BEFORE UPDATE trigger
DROP TRIGGER IF EXISTS trg_validate_live_location_session_update ON public.live_location_sessions;
CREATE TRIGGER trg_validate_live_location_session_update
BEFORE UPDATE ON public.live_location_sessions
FOR EACH ROW
EXECUTE FUNCTION public.validate_live_location_session_update();

-- ----------------------------------------------------------------------------
-- 2. RECREATE UPDATE RLS POLICY ON live_location_sessions (NON-RECURSIVE)
-- Explicitly drops the recursive UPDATE policy while preserving SELECT, INSERT,
-- and DELETE policies intact.
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Owners can update their own active live location" ON public.live_location_sessions;
DROP POLICY IF EXISTS "Owners can update their own live location" ON public.live_location_sessions;
DROP POLICY IF EXISTS "Users can update their own live location" ON public.live_location_sessions;

CREATE POLICY "Owners can update their own active live location"
ON public.live_location_sessions FOR UPDATE
TO authenticated
USING (
    auth.uid() = owner_user_id
)
WITH CHECK (
    auth.uid() = owner_user_id
);

-- ----------------------------------------------------------------------------
-- 3. UPGRADE stop_live_location_session RPC TO SECURITY DEFINER
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.stop_live_location_session(p_session_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_now TIMESTAMPTZ := NOW();
    v_session public.live_location_sessions%ROWTYPE;
BEGIN
    -- 1. Enforce authenticated caller
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Not authenticated';
    END IF;

    IF p_session_id IS NULL THEN
        RAISE EXCEPTION 'Session ID is required';
    END IF;

    -- 2. Fetch the session and strictly verify ownership
    SELECT * INTO v_session
    FROM public.live_location_sessions
    WHERE id = p_session_id;

    IF NOT FOUND THEN
        RETURN FALSE;
    END IF;

    -- Cannot modify another user's session
    IF v_session.owner_user_id <> v_uid THEN
        RAISE EXCEPTION 'Unauthorized: only session owner can stop live location';
    END IF;

    -- If already stopped or expired, return FALSE without modifying
    IF v_session.status = 'stopped' THEN
        RETURN FALSE;
    END IF;

    IF v_session.status = 'expired' OR v_session.expires_at <= v_now THEN
        RETURN FALSE;
    END IF;

    -- 3. Execute update: fires trg_validate_live_location_session_update trigger
    -- Modifies ONLY status, stopped_at, last_updated_at; preserves all coordinates and immutable fields
    UPDATE public.live_location_sessions
    SET 
        status = 'stopped',
        stopped_at = v_now,
        last_updated_at = v_now
    WHERE id = p_session_id 
      AND owner_user_id = v_uid;

    RETURN FOUND;
END;
$$;

REVOKE ALL ON FUNCTION public.stop_live_location_session(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.stop_live_location_session(UUID) FROM anon;
GRANT EXECUTE ON FUNCTION public.stop_live_location_session(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.stop_live_location_session(UUID) TO service_role;
