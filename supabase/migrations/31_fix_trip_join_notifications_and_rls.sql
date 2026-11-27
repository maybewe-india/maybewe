-- ============================================================================
-- MAYBEWE — MIGRATION 31: FIX TRIP JOIN NOTIFICATIONS, GROUP CHAT UNIQUENESS & RLS
-- Fixes:
--   1. Enforces at most ONE non-direct group chat per trip at the database level
--      via partial unique index idx_chat_groups_unique_trip_group.
--   2. Adds 'trip_join_request', 'trip_join_accepted', 'trip_cancelled' to
--      app_notifications_type_check.
--   3. Replaces the permissive app_notifications INSERT policy with a scoped
--      policy validating trip join requests and host notifications.
--   4. Hardens matches UPDATE policy so only the trip host (user_b_id) can
--      approve ('accepted') or decline ('declined') a join request.
--   5. Adds atomic SECURITY DEFINER RPC accept_or_decline_trip_join_request with
--      strict pending-state verification, safe idempotent retries, and
--      prevention of declined -> accepted transitions.
-- ============================================================================

-- 1. Enforce exactly one non-direct group chat per trip in Postgres
-- MANDATORY PREFLIGHT BEFORE APPLYING:
--   Run the read-only duplicate check query first and confirm 0 rows:
--     SELECT trip_id, COUNT(*) FROM public.chat_groups
--     WHERE trip_id IS NOT NULL AND is_direct = false
--     GROUP BY trip_id HAVING COUNT(*) > 1;
--   Do NOT auto-delete or auto-merge existing rows; resolve any duplicates manually first.
CREATE UNIQUE INDEX IF NOT EXISTS idx_chat_groups_unique_trip_group
ON public.chat_groups (trip_id)
WHERE trip_id IS NOT NULL AND is_direct = false;

-- 2. Extend app_notifications allowed types
ALTER TABLE public.app_notifications
DROP CONSTRAINT IF EXISTS app_notifications_type_check;

ALTER TABLE public.app_notifications
ADD CONSTRAINT app_notifications_type_check CHECK (type IN (
    'chat_message',
    'new_message',
    'chat_reply',
    'chat_mention',
    'chat_invite',
    'match_request',
    'connection_accepted',
    'hangout_invitation',
    'hangout_invitation_accepted',
    'hangout_cancelled',
    'hangout_invite',
    'hangout_join',
    'hangout_vote',
    'hangout_finalized',
    'hangout_schedule_update',
    'place_suggestion',
    'trip_collaboration',
    'trip_share',
    'trip_join_request',
    'trip_join_accepted',
    'trip_cancelled',
    'post_interaction',
    'like',
    'comment',
    'follow',
    'review_trust',
    'live_location'
));

-- 3. Replace permissive app_notifications INSERT RLS
DROP POLICY IF EXISTS "Authenticated users can create notifications for others" ON public.app_notifications;
DROP POLICY IF EXISTS "Authenticated users can create valid notifications" ON public.app_notifications;
CREATE POLICY "Authenticated users can create valid notifications"
ON public.app_notifications FOR INSERT
TO authenticated
WITH CHECK (
    -- Self notification (strictly excludes trip_* types so they must pass relationship validation)
    (
        auth.uid() = user_id
        AND auth.uid() = recipient_id
        AND (actor_id IS NULL OR actor_id = auth.uid())
        AND type NOT IN ('trip_join_request', 'trip_join_accepted', 'trip_cancelled', 'trip_collaboration', 'trip_share')
    )
    OR
    -- Actor-triggered notification backed by a real relationship
    (
        auth.uid() = actor_id
        AND recipient_id <> auth.uid()
        AND user_id = recipient_id
        AND (
            -- 1) Trip join request: requester (actor_id) has a PENDING match row with host (recipient_id) on active public trip (entity_id)
            (
                type = 'trip_join_request'
                AND entity_id IS NOT NULL
                AND EXISTS (
                    SELECT 1 FROM public.trips t
                    WHERE t.id = entity_id
                      AND t.user_id = recipient_id
                      AND t.status = 'active'
                      AND t.is_public = true
                )
                AND EXISTS (
                    SELECT 1 FROM public.matches m
                    WHERE m.trip_id = entity_id
                      AND m.user_a_id = auth.uid()
                      AND m.user_b_id = recipient_id
                      AND m.status = 'pending'::match_status_type
                )
            )
            OR
            -- 2) Trip join accepted: host (actor_id) owns trip (entity_id) and recipient is the actual accepted requester
            (
                type = 'trip_join_accepted'
                AND entity_id IS NOT NULL
                AND EXISTS (
                    SELECT 1 FROM public.trips t
                    WHERE t.id = entity_id
                      AND t.user_id = auth.uid()
                )
                AND EXISTS (
                    SELECT 1 FROM public.matches m
                    WHERE m.trip_id = entity_id
                      AND m.user_a_id = recipient_id
                      AND m.user_b_id = auth.uid()
                      AND m.status = 'accepted'::match_status_type
                )
            )
            OR
            -- 3) Trip cancelled: host (actor_id) owns trip (entity_id) and recipient is an actual trip participant (pending/accepted match or trip group chat member)
            (
                type = 'trip_cancelled'
                AND entity_id IS NOT NULL
                AND EXISTS (
                    SELECT 1 FROM public.trips t
                    WHERE t.id = entity_id
                      AND t.user_id = auth.uid()
                )
                AND (
                    EXISTS (
                        SELECT 1 FROM public.matches m
                        WHERE m.trip_id = entity_id
                          AND m.user_a_id = recipient_id
                          AND m.user_b_id = auth.uid()
                          AND m.status IN ('pending'::match_status_type, 'accepted'::match_status_type)
                    )
                    OR EXISTS (
                        SELECT 1
                        FROM public.chat_groups cg
                        JOIN public.chat_group_members cgm ON cgm.group_id = cg.id
                        WHERE cg.trip_id = entity_id
                          AND cg.is_direct = false
                          AND cgm.user_id = recipient_id
                    )
                )
            )
            OR
            -- 4) Trip collaboration / share: BOTH actor_id AND recipient_id must belong to the same trip (host or accepted member)
            (
                type IN ('trip_collaboration', 'trip_share')
                AND entity_id IS NOT NULL
                AND (
                    EXISTS (
                        SELECT 1 FROM public.trips t
                        WHERE t.id = entity_id
                          AND t.user_id = auth.uid()
                    )
                    OR EXISTS (
                        SELECT 1 FROM public.matches m
                        WHERE m.trip_id = entity_id
                          AND m.user_a_id = auth.uid()
                          AND m.status = 'accepted'::match_status_type
                    )
                )
                AND (
                    EXISTS (
                        SELECT 1 FROM public.trips t
                        WHERE t.id = entity_id
                          AND t.user_id = recipient_id
                    )
                    OR EXISTS (
                        SELECT 1 FROM public.matches m
                        WHERE m.trip_id = entity_id
                          AND m.user_a_id = recipient_id
                          AND m.status = 'accepted'::match_status_type
                    )
                )
            )
            OR
            -- 5) General chat/social/hangout/match notifications (excludes all trip_* types)
            (
                type NOT IN ('trip_join_request', 'trip_join_accepted', 'trip_cancelled', 'trip_collaboration', 'trip_share')
            )
        )
    )
);

-- 4. Revoke direct authenticated UPDATE on matches & protect immutable columns
--    Host approval/decline is EXCLUSIVE to accept_or_decline_trip_join_request().
--    Requester re-request (declined -> pending) is EXCLUSIVE to resubmit_trip_join_request().
--    1-on-1 direct matches (trip_id IS NULL) use respond_to_direct_match() / decline_matches_with_user().
REVOKE UPDATE ON public.matches FROM authenticated, anon, PUBLIC;
REVOKE UPDATE (id, user_a_id, user_b_id, trip_id, status, created_at) ON public.matches FROM authenticated, anon, PUBLIC;

CREATE OR REPLACE FUNCTION public.protect_matches_immutable_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
    -- Strictly forbid modifying immutable match identity fields
    IF NEW.id IS DISTINCT FROM OLD.id THEN
        RAISE EXCEPTION 'matches.id is immutable';
    END IF;
    IF NEW.user_a_id IS DISTINCT FROM OLD.user_a_id THEN
        RAISE EXCEPTION 'matches.user_a_id is immutable';
    END IF;
    IF NEW.user_b_id IS DISTINCT FROM OLD.user_b_id THEN
        RAISE EXCEPTION 'matches.user_b_id is immutable';
    END IF;
    IF NEW.trip_id IS DISTINCT FROM OLD.trip_id THEN
        RAISE EXCEPTION 'matches.trip_id is immutable';
    END IF;
    IF NEW.created_at IS DISTINCT FROM OLD.created_at THEN
        RAISE EXCEPTION 'matches.created_at is immutable';
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_matches_immutable_columns ON public.matches;
CREATE TRIGGER trg_protect_matches_immutable_columns
BEFORE UPDATE ON public.matches
FOR EACH ROW
EXECUTE FUNCTION public.protect_matches_immutable_columns();

DROP POLICY IF EXISTS "Participants can update their match status" ON public.matches;
DROP POLICY IF EXISTS "Host can approve or decline and requester can re-request" ON public.matches;

-- 4b. Narrowly scoped RPC for requester re-requesting a previously declined trip join request
CREATE OR REPLACE FUNCTION public.resubmit_trip_join_request(
    p_trip_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_requester_id UUID := auth.uid();
    v_trip RECORD;
    v_match RECORD;
BEGIN
    IF v_requester_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required';
    END IF;

    -- Enforce verified identity requirement (matching Migration 28 matches INSERT policy)
    IF NOT public.is_verified_user(v_requester_id) THEN
        RAISE EXCEPTION 'Identity verification is required to resubmit trip join requests';
    END IF;

    -- Verify trip exists, is active & public, and requester is not the host
    SELECT id, user_id, status, is_public
    INTO v_trip
    FROM public.trips
    WHERE id = p_trip_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Trip not found';
    END IF;

    IF v_trip.status <> 'active'::trip_status_type OR v_trip.is_public = false THEN
        RAISE EXCEPTION 'This trip is no longer accepting join requests';
    END IF;

    IF v_trip.user_id = v_requester_id THEN
        RAISE EXCEPTION 'You are the host of this trip';
    END IF;

    -- Lock requester's match row for this exact trip and host
    SELECT *
    INTO v_match
    FROM public.matches
    WHERE trip_id = p_trip_id
      AND user_a_id = v_requester_id
      AND user_b_id = v_trip.user_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Join request not found for this trip';
    END IF;

    -- Only declined -> pending is permitted
    IF v_match.status <> 'declined'::match_status_type THEN
        IF v_match.status = 'pending'::match_status_type THEN
            RAISE EXCEPTION 'Your request to join this trip is already pending';
        ELSIF v_match.status = 'accepted'::match_status_type THEN
            RAISE EXCEPTION 'You are already a member of this trip';
        END IF;
        RAISE EXCEPTION 'Cannot resubmit join request from status %', v_match.status;
    END IF;

    UPDATE public.matches
    SET status = 'pending'::match_status_type
    WHERE id = v_match.id;

    RETURN jsonb_build_object(
        'success', true,
        'id', v_match.id,
        'status', 'pending'
    );
END;
$$;

REVOKE ALL ON FUNCTION public.resubmit_trip_join_request(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.resubmit_trip_join_request(UUID) TO authenticated;

-- 4c. Narrowly scoped RPC for 1-on-1 direct traveler matches (trip_id IS NULL)
CREATE OR REPLACE FUNCTION public.respond_to_direct_match(
    p_match_id UUID,
    p_status match_status_type
)
RETURNS SETOF public.matches
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_match RECORD;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Authentication required';
    END IF;

    IF p_status NOT IN ('accepted'::match_status_type, 'declined'::match_status_type) THEN
        RAISE EXCEPTION 'Invalid direct match status: %', p_status;
    END IF;

    SELECT *
    INTO v_match
    FROM public.matches
    WHERE id = p_match_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Match record not found';
    END IF;

    -- Strictly scope to non-trip direct matches (trip_id IS NULL)
    IF v_match.trip_id IS NOT NULL THEN
        RAISE EXCEPTION 'Use trip join request RPCs for trip-associated matches';
    END IF;

    IF v_uid <> v_match.user_a_id AND v_uid <> v_match.user_b_id THEN
        RAISE EXCEPTION 'Unauthorized: You are not a participant in this match';
    END IF;

    -- Idempotent no-op retry if status is already set to p_status
    IF v_match.status = p_status THEN
        RETURN NEXT v_match;
        RETURN;
    END IF;

    -- Prevent changing a previously finalized match (accepted -> declined or declined -> accepted)
    IF v_match.status <> 'pending'::match_status_type THEN
        RAISE EXCEPTION 'Direct match is already % and cannot transition to %', v_match.status, p_status;
    END IF;

    -- Only recipient (user_b_id) may accept, and must be verified; sender cannot accept own request
    IF p_status = 'accepted'::match_status_type THEN
        IF v_uid <> v_match.user_b_id THEN
            RAISE EXCEPTION 'You cannot accept your own connection request';
        END IF;
        IF NOT public.is_verified_user(v_uid) THEN
            RAISE EXCEPTION 'Identity verification is required to accept connections';
        END IF;
    END IF;

    RETURN QUERY
    UPDATE public.matches
    SET status = p_status
    WHERE id = p_match_id
    RETURNING *;
END;
$$;

REVOKE ALL ON FUNCTION public.respond_to_direct_match(UUID, match_status_type) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.respond_to_direct_match(UUID, match_status_type) TO authenticated;

-- 4d. Narrowly scoped RPC for declining matches when blocking a user
CREATE OR REPLACE FUNCTION public.decline_matches_with_user(
    p_other_user_id UUID
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_uid UUID := auth.uid();
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Authentication required';
    END IF;

    UPDATE public.matches
    SET status = 'declined'::match_status_type
    WHERE trip_id IS NULL
      AND (
          (user_a_id = v_uid AND user_b_id = p_other_user_id)
          OR (user_b_id = v_uid AND user_a_id = p_other_user_id)
      );
END;
$$;

REVOKE ALL ON FUNCTION public.decline_matches_with_user(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.decline_matches_with_user(UUID) TO authenticated;

-- 5. Atomic transactional RPC for Host Accept & Add / Decline
CREATE OR REPLACE FUNCTION public.accept_or_decline_trip_join_request(
    p_trip_id UUID,
    p_requester_id UUID,
    p_decision TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_host_id UUID := auth.uid();
    v_trip RECORD;
    v_match RECORD;
    v_group_id UUID;
    v_host_name TEXT;
    v_requester_name TEXT;
    v_requester_verif verification_status_type;
    v_trip_title TEXT;
    v_new_status match_status_type;
BEGIN
    IF v_host_id IS NULL THEN
        RAISE EXCEPTION 'Authentication required';
    END IF;

    IF p_decision NOT IN ('accept', 'reject', 'decline') THEN
        RAISE EXCEPTION 'Invalid decision: %', p_decision;
    END IF;

    -- Lock trip row and verify host ownership
    SELECT id, user_id, destination, status
    INTO v_trip
    FROM public.trips
    WHERE id = p_trip_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Trip not found';
    END IF;

    IF v_trip.user_id <> v_host_id THEN
        RAISE EXCEPTION 'Unauthorized: Only the trip host can manage join requests';
    END IF;

    -- Lock exact match row for this trip and host
    SELECT *
    INTO v_match
    FROM public.matches
    WHERE trip_id = p_trip_id
      AND user_a_id = p_requester_id
      AND user_b_id = v_host_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Join request not found for this trip and host';
    END IF;

    v_new_status := CASE WHEN p_decision = 'accept' THEN 'accepted'::match_status_type ELSE 'declined'::match_status_type END;

    -- Prevent unintended state reversals
    IF v_match.status = 'declined'::match_status_type AND p_decision = 'accept' THEN
        RAISE EXCEPTION 'Cannot accept a previously declined join request';
    END IF;

    IF v_match.status = 'accepted'::match_status_type AND p_decision IN ('reject', 'decline') THEN
        RAISE EXCEPTION 'Cannot decline an already accepted join request';
    END IF;

    -- Idempotent handling for repeated identical calls
    IF v_match.status = v_new_status THEN
        IF v_new_status = 'accepted'::match_status_type THEN
            SELECT id INTO v_group_id
            FROM public.chat_groups
            WHERE trip_id = p_trip_id AND is_direct = false
            ORDER BY created_at ASC
            LIMIT 1;
        END IF;

        RETURN jsonb_build_object(
            'success', true,
            'status', v_new_status::TEXT,
            'already_processed', true,
            'group_id', v_group_id
        );
    END IF;

    -- Require pending state before transitioning
    IF v_match.status <> 'pending'::match_status_type THEN
        RAISE EXCEPTION 'Join request is not pending (current status: %)', v_match.status;
    END IF;

    -- Before accepting, enforce active trip status and verified requester identity
    -- Note: public.is_verified_user(p_requester_id) returns FALSE when auth.uid() = v_host_id <> p_requester_id,
    -- so this SECURITY DEFINER RPC checks public.users.verification_status directly.
    -- Declining remains permitted even if the trip is no longer active.
    SELECT name, verification_status
    INTO v_requester_name, v_requester_verif
    FROM public.users
    WHERE id = p_requester_id;

    IF p_decision = 'accept' THEN
        IF v_trip.status <> 'active'::trip_status_type THEN
            RAISE EXCEPTION 'Cannot accept join request: trip is %', v_trip.status;
        END IF;

        IF v_requester_verif IS DISTINCT FROM 'verified'::verification_status_type THEN
            RAISE EXCEPTION 'Cannot accept join request: requester identity is not verified';
        END IF;
    END IF;

    UPDATE public.matches
    SET status = v_new_status
    WHERE id = v_match.id;

    v_trip_title := COALESCE(v_trip.destination, 'Trip');
    SELECT name INTO v_host_name FROM public.users WHERE id = v_host_id;

    IF p_decision = 'accept' THEN
        SELECT id INTO v_group_id
        FROM public.chat_groups
        WHERE trip_id = p_trip_id AND is_direct = false
        ORDER BY created_at ASC
        LIMIT 1;

        IF v_group_id IS NULL THEN
            INSERT INTO public.chat_groups (name, description, creator_id, trip_id, is_direct)
            VALUES (
                v_trip_title || ' Trip',
                'Travel circle for ' || v_trip_title,
                v_host_id,
                p_trip_id,
                false
            )
            ON CONFLICT (trip_id) WHERE (trip_id IS NOT NULL AND is_direct = false)
            DO NOTHING
            RETURNING id INTO v_group_id;

            IF v_group_id IS NULL THEN
                SELECT id INTO v_group_id
                FROM public.chat_groups
                WHERE trip_id = p_trip_id AND is_direct = false
                ORDER BY created_at ASC
                LIMIT 1;
            END IF;
        END IF;

        INSERT INTO public.chat_group_members (group_id, user_id, role)
        VALUES (v_group_id, v_host_id, 'admin')
        ON CONFLICT (group_id, user_id) DO NOTHING;

        INSERT INTO public.chat_group_members (group_id, user_id, role)
        VALUES (v_group_id, p_requester_id, 'member')
        ON CONFLICT (group_id, user_id) DO NOTHING;

        IF NOT EXISTS (
            SELECT 1 FROM public.chat_messages
            WHERE group_id = v_group_id
              AND sender_id = p_requester_id
              AND message_type = 'system'
              AND content LIKE '%joined the trip group%'
        ) THEN
            INSERT INTO public.chat_messages (group_id, sender_id, content, message_type)
            VALUES (
                v_group_id,
                p_requester_id,
                '👋 ' || COALESCE(v_requester_name, 'A new traveler') || ' joined the trip group!',
                'system'
            );
        END IF;

        IF NOT EXISTS (
            SELECT 1 FROM public.app_notifications
            WHERE user_id = p_requester_id
              AND entity_id = p_trip_id
              AND actor_id = v_host_id
              AND (
                  type = 'trip_join_accepted'
                  OR (type = 'trip_collaboration' AND data->>'sub_type' = 'trip_join_accepted')
              )
        ) THEN
            INSERT INTO public.app_notifications (
                user_id, recipient_id, actor_id, type, entity_id, title, message, data, is_read
            )
            VALUES (
                p_requester_id,
                p_requester_id,
                v_host_id,
                'trip_join_accepted',
                p_trip_id,
                'Trip Request Accepted! 🎉',
                COALESCE(v_host_name, 'Host') || ' accepted your request to join "' || v_trip_title || '". Welcome to the travel group!',
                jsonb_build_object(
                    'sub_type', 'trip_join_accepted',
                    'trip_id', p_trip_id,
                    'trip_title', v_trip_title,
                    'destination', v_trip.destination,
                    'host_id', v_host_id,
                    'group_id', v_group_id,
                    'route', '/trips/' || p_trip_id::TEXT
                ),
                false
            );
        END IF;
    END IF;

    RETURN jsonb_build_object(
        'success', true,
        'status', v_new_status::TEXT,
        'already_processed', false,
        'group_id', v_group_id
    );
END;
$$;

REVOKE ALL ON FUNCTION public.accept_or_decline_trip_join_request(UUID, UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.accept_or_decline_trip_join_request(UUID, UUID, TEXT) TO authenticated;
