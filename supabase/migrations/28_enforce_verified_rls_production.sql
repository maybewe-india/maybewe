-- ============================================================================
-- Migration: 28_enforce_verified_rls_production.sql
-- Description: Production Stage 1 Identity Verification RLS & RPC Hardening.
--              1. Restricts is_verified_user() so authenticated callers can only
--                 query their own verification status (anti-enumeration).
--              2. Enforces verified status across all 10 core interaction tables.
--              3. Prevents arbitrary location targeting via mutually exclusive modes.
--              4. Enables unverified session owners to stop live location sessions
--                 via stop_live_location_session() while barring continuing/restarting.
--              5. Enforces column immutability on sensitive foreign keys and metrics.
--              6. Bars self-promotion and role tampering in hangout participants.
--              7. Secures SECURITY DEFINER hangout RPCs against unverified invocation.
--              8. Preserves unconditional user leaving, declining, and self-delete rights.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. HELPER FUNCTION: public.is_verified_user
-- Securely checks if user has 'verified' status in public.users.
-- Authenticated users can ONLY query their own status (user_uuid = auth.uid()).
-- Trusted service_role (and superuser) can query any user's status.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_verified_user(user_uuid UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
    -- Authorization check:
    -- Authenticated callers can only inspect their own verification status.
    -- Non-service-role callers probing any other user_uuid are rejected with FALSE.
    IF auth.role() <> 'service_role' AND (auth.uid() IS NULL OR auth.uid() <> user_uuid) THEN
        RETURN FALSE;
    END IF;

    RETURN EXISTS (
        SELECT 1 FROM public.users
        WHERE id = user_uuid AND verification_status = 'verified'
    );
END;
$$;

-- Revoke default PUBLIC and anon execution privileges to prevent enumeration
REVOKE ALL ON FUNCTION public.is_verified_user(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_verified_user(UUID) FROM anon;
GRANT EXECUTE ON FUNCTION public.is_verified_user(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_verified_user(UUID) TO service_role;

-- ----------------------------------------------------------------------------
-- 2. TRIPS
-- Creating and editing trips requires verified status. User ID is immutable.
-- Deleting own trips is permitted for any trip owner (verified or unverified).
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Users can manage their own trips" ON public.trips;
DROP POLICY IF EXISTS "Users can create their own trips" ON public.trips;
DROP POLICY IF EXISTS "Users can update their own trips" ON public.trips;
DROP POLICY IF EXISTS "Users can delete their own trips" ON public.trips;

CREATE POLICY "Users can create their own trips"
ON public.trips FOR INSERT
TO authenticated
WITH CHECK (
    auth.uid() = user_id 
    AND public.is_verified_user(auth.uid())
);

CREATE POLICY "Users can update their own trips"
ON public.trips FOR UPDATE
TO authenticated
USING (
    auth.uid() = user_id 
    AND public.is_verified_user(auth.uid())
)
WITH CHECK (
    auth.uid() = user_id 
    AND public.is_verified_user(auth.uid())
    AND user_id = (SELECT t.user_id FROM public.trips t WHERE t.id = trips.id)
);

CREATE POLICY "Users can delete their own trips"
ON public.trips FOR DELETE
TO authenticated
USING (auth.uid() = user_id);

-- ----------------------------------------------------------------------------
-- 3. MATCHES
-- Initiating a match requires verified status.
-- Accepting a match requires verified status.
-- Declining an existing match is permitted for verified or unverified participants.
-- Participant IDs are strictly immutable.
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "User A can initiate a match request" ON public.matches;
CREATE POLICY "User A can initiate a match request"
ON public.matches FOR INSERT
TO authenticated
WITH CHECK (
    auth.uid() = user_a_id 
    AND public.is_verified_user(auth.uid())
);

DROP POLICY IF EXISTS "Participants can update their match status" ON public.matches;
CREATE POLICY "Participants can update their match status"
ON public.matches FOR UPDATE
TO authenticated
USING (
    -- OLD row check: caller must be a participant in the match
    auth.uid() = user_a_id OR auth.uid() = user_b_id
)
WITH CHECK (
    -- NEW row check:
    (auth.uid() = user_a_id OR auth.uid() = user_b_id)
    -- Participant IDs are strictly immutable (anti-hijacking)
    AND user_a_id = (SELECT m.user_a_id FROM public.matches m WHERE m.id = matches.id)
    AND user_b_id = (SELECT m.user_b_id FROM public.matches m WHERE m.id = matches.id)
    -- Accepting requires verified status; declining or unchanged status is permitted
    AND (
        (status = 'accepted'::match_status_type AND public.is_verified_user(auth.uid()))
        OR (status = 'declined'::match_status_type)
        OR (status = (SELECT m.status FROM public.matches m WHERE m.id = matches.id))
    )
);

-- ----------------------------------------------------------------------------
-- 4. 1-ON-1 MESSAGES
-- Sending messages requires verified status and participant membership.
-- Supports both conversation_id (Migration 18/19) and match_id (Migration 01).
-- Senders can always delete their own messages.
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Participants of accepted match can send messages" ON public.messages;
DROP POLICY IF EXISTS "Participants can insert messages" ON public.messages;
CREATE POLICY "Participants can insert messages"
ON public.messages FOR INSERT
TO authenticated
WITH CHECK (
    auth.uid() = sender_id
    AND public.is_verified_user(auth.uid())
    AND (
        (conversation_id IS NOT NULL AND public.is_conversation_participant(conversation_id, auth.uid()))
        OR
        (match_id IS NOT NULL AND EXISTS (
            SELECT 1 FROM public.matches m
            WHERE m.id = messages.match_id
              AND (m.user_a_id = auth.uid() OR m.user_b_id = auth.uid())
              AND m.status = 'accepted'::match_status_type
        ))
    )
);

DROP POLICY IF EXISTS "Senders can delete own messages" ON public.messages;
CREATE POLICY "Senders can delete own messages"
ON public.messages FOR DELETE
TO authenticated
USING (auth.uid() = sender_id);

-- ----------------------------------------------------------------------------
-- 5. HANGOUTS (Production table from Migration 20)
-- Creating and editing hangouts requires verified status.
-- Creator ID, linked conversation ID, and attendee count are immutable.
-- Creators can delete their own hangouts regardless of verification status.
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Creators can insert hangouts" ON public.hangouts;
CREATE POLICY "Creators can insert hangouts"
ON public.hangouts FOR INSERT
TO authenticated
WITH CHECK (
    creator_id = auth.uid() 
    AND public.is_verified_user(auth.uid())
);

DROP POLICY IF EXISTS "Creators can update hangouts" ON public.hangouts;
CREATE POLICY "Creators can update hangouts"
ON public.hangouts FOR UPDATE
TO authenticated
USING (
    creator_id = auth.uid() 
    AND public.is_verified_user(auth.uid())
)
WITH CHECK (
    creator_id = auth.uid() 
    AND public.is_verified_user(auth.uid())
    AND creator_id = (SELECT h.creator_id FROM public.hangouts h WHERE h.id = hangouts.id)
    AND conversation_id IS NOT DISTINCT FROM (SELECT h.conversation_id FROM public.hangouts h WHERE h.id = hangouts.id)
    AND current_travelers_count = (SELECT h.current_travelers_count FROM public.hangouts h WHERE h.id = hangouts.id)
);

-- ----------------------------------------------------------------------------
-- 6. HANGOUT PARTICIPANTS (Production table from Migration 20)
-- Joining a meetup requires verified status.
-- Updating participant rows prevents self-promotion to organizer.
-- Leaving a meetup (DELETE) is always permitted for the member.
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Insert hangout participants" ON public.hangout_participants;
CREATE POLICY "Insert hangout participants"
ON public.hangout_participants FOR INSERT
TO authenticated
WITH CHECK (
    public.is_verified_user(auth.uid())
    AND (
        -- Case 1: Hangout creator adding themselves as organizer upon creation
        (
            user_id = auth.uid()
            AND role = 'organizer'
            AND public.is_hangout_creator(hangout_id, auth.uid())
        )
        OR
        -- Case 2: Hangout creator adding a member:
        -- Must not bypass hangout date, join-policy, capacity, or block restrictions
        (
            public.is_hangout_creator(hangout_id, auth.uid())
            AND role = 'member'
            AND user_id <> auth.uid()
            AND NOT public.is_user_blocked(auth.uid(), user_id)
            AND EXISTS (
                SELECT 1 FROM public.hangouts h
                WHERE h.id = hangout_participants.hangout_id
                  AND h.status = 'active'
                  AND h.start_time > NOW()
                  AND h.current_travelers_count < h.max_travelers
                  AND (
                      h.join_policy = 'open'
                      OR EXISTS (
                          SELECT 1 FROM public.hangout_invitations hi
                          WHERE hi.hangout_id = h.id
                            AND hi.invitee_id = hangout_participants.user_id
                            AND hi.status = 'accepted'
                      )
                  )
            )
        )
        OR
        -- Case 3: User self-joining or accepting an invitation:
        -- Must be active, future start time, under capacity, no creator block, role 'member',
        -- and either join_policy is 'open' OR the user has an accepted invitation
        (
            user_id = auth.uid()
            AND role = 'member'
            AND EXISTS (
                SELECT 1 FROM public.hangouts h
                WHERE h.id = hangout_participants.hangout_id
                  AND h.status = 'active'
                  AND h.start_time > NOW()
                  AND h.current_travelers_count < h.max_travelers
                  AND NOT public.is_user_blocked(h.creator_id, auth.uid())
                  AND (
                      h.join_policy = 'open'
                      OR EXISTS (
                          SELECT 1 FROM public.hangout_invitations hi
                          WHERE hi.hangout_id = h.id
                            AND hi.invitee_id = auth.uid()
                            AND hi.status = 'accepted'
                      )
                  )
            )
        )
    )
);

DROP POLICY IF EXISTS "Update hangout participants" ON public.hangout_participants;
CREATE POLICY "Update hangout participants"
ON public.hangout_participants FOR UPDATE
TO authenticated
USING (
    user_id = auth.uid() OR public.is_hangout_creator(hangout_id, auth.uid())
)
WITH CHECK (
    -- Participant identity and hangout associations are strictly immutable
    user_id = (SELECT hp.user_id FROM public.hangout_participants hp WHERE hp.id = hangout_participants.id)
    AND hangout_id = (SELECT hp.hangout_id FROM public.hangout_participants hp WHERE hp.id = hangout_participants.id)
    AND (
        -- Case 1: Hangout creator can manage participant roles/status, but must be verified
        (public.is_hangout_creator(hangout_id, auth.uid()) AND public.is_verified_user(auth.uid()))
        OR
        -- Case 2: Normal member updating their own row CANNOT modify their role (no self-promotion)
        (
            user_id = auth.uid()
            AND role = (SELECT hp.role FROM public.hangout_participants hp WHERE hp.id = hangout_participants.id)
        )
    )
);

-- ----------------------------------------------------------------------------
-- 7. HANGOUT INVITATIONS (Production table from Migration 20)
-- Sending invitations requires verified status.
-- Responding: accepting requires verified status; declining is always permitted.
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Insert hangout invitations" ON public.hangout_invitations;
CREATE POLICY "Insert hangout invitations"
ON public.hangout_invitations FOR INSERT
TO authenticated
WITH CHECK (
    inviter_id = auth.uid()
    AND public.is_verified_user(auth.uid())
    AND inviter_id <> invitee_id
    AND (status IS NULL OR status = 'pending')
    AND NOT public.is_user_blocked(auth.uid(), invitee_id)
    AND EXISTS (
        SELECT 1 FROM public.hangouts h
        WHERE h.id = hangout_invitations.hangout_id
          AND h.status = 'active'
          AND h.current_travelers_count < h.max_travelers
          AND (h.creator_id = auth.uid() OR public.is_hangout_participant(h.id, auth.uid()))
    )
    AND NOT public.is_hangout_participant(hangout_id, invitee_id)
);

DROP POLICY IF EXISTS "Update hangout invitations" ON public.hangout_invitations;
CREATE POLICY "Update hangout invitations"
ON public.hangout_invitations FOR UPDATE
TO authenticated
USING (
    inviter_id = auth.uid() OR invitee_id = auth.uid()
)
WITH CHECK (
    inviter_id = (SELECT hi.inviter_id FROM public.hangout_invitations hi WHERE hi.id = hangout_invitations.id)
    AND invitee_id = (SELECT hi.invitee_id FROM public.hangout_invitations hi WHERE hi.id = hangout_invitations.id)
    AND hangout_id = (SELECT hi.hangout_id FROM public.hangout_invitations hi WHERE hi.id = hangout_invitations.id)
    AND (
        -- Only invitee can accept, and requires verified status
        (invitee_id = auth.uid() AND status = 'accepted' AND public.is_verified_user(auth.uid()))
        -- Only invitee can decline (permitted without verification)
        OR (invitee_id = auth.uid() AND status = 'declined')
        -- Only inviter can cancel
        OR (inviter_id = auth.uid() AND status = 'cancelled')
        -- Status unchanged
        OR (status = (SELECT hi.status FROM public.hangout_invitations hi WHERE hi.id = hangout_invitations.id))
    )
);

-- ----------------------------------------------------------------------------
-- 8. POSTS (Production table from Migration 12)
-- Publishing and editing posts requires verified status. User ID is immutable.
-- Deleting own posts is always permitted for the owner.
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Users can create their own posts" ON public.posts;
CREATE POLICY "Users can create their own posts"
ON public.posts FOR INSERT
TO authenticated
WITH CHECK (
    auth.uid() = user_id 
    AND public.is_verified_user(auth.uid())
);

DROP POLICY IF EXISTS "Users can update their own posts" ON public.posts;
CREATE POLICY "Users can update their own posts"
ON public.posts FOR UPDATE
TO authenticated
USING (
    auth.uid() = user_id 
    AND public.is_verified_user(auth.uid())
)
WITH CHECK (
    auth.uid() = user_id 
    AND public.is_verified_user(auth.uid())
    AND user_id = (SELECT p.user_id FROM public.posts p WHERE p.id = posts.id)
);

-- ----------------------------------------------------------------------------
-- 9. LIVE LOCATION SESSIONS (Production table from Migration 06/27)
-- Starting a session requires verified status.
-- Enforces mutually exclusive sharing channels (Direct, Group, Match).
-- Stopping an active session via stop_live_location_session() is permitted for
-- verified OR unverified owners (safe self-termination).
-- Continuing/updating coordinates requires verified status on an already active session.
-- Restarting a stopped session is strictly barred.
-- Checks both user_blocks and blocks tables.
-- Owner can always delete their live location session.
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Owners can start their own live location session" ON public.live_location_sessions;
CREATE POLICY "Owners can start their own live location session"
ON public.live_location_sessions FOR INSERT
TO authenticated
WITH CHECK (
    auth.uid() = owner_user_id
    AND public.is_verified_user(auth.uid())
    AND (target_user_id IS NULL OR target_user_id <> auth.uid())
    AND (target_user_id IS NULL OR (
        NOT EXISTS (
            SELECT 1 FROM public.user_blocks ub
            WHERE (ub.blocker_user_id = auth.uid() AND ub.blocked_user_id = target_user_id)
               OR (ub.blocker_user_id = target_user_id AND ub.blocked_user_id = auth.uid())
        )
        AND NOT EXISTS (
            SELECT 1 FROM public.blocks b
            WHERE (b.user_id = auth.uid() AND b.blocked_id = target_user_id)
               OR (b.user_id = target_user_id AND b.blocked_id = auth.uid())
        )
    ))
    AND (
        -- MODE 1: Direct 1-on-1 Target
        (
            target_user_id IS NOT NULL 
            AND chat_group_id IS NULL 
            AND match_id IS NULL
            AND (
                EXISTS (
                    SELECT 1 FROM public.matches m
                    WHERE ((m.user_a_id = auth.uid() AND m.user_b_id = target_user_id)
                        OR (m.user_a_id = target_user_id AND m.user_b_id = auth.uid()))
                      AND m.status = 'accepted'::match_status_type
                )
                OR EXISTS (
                    SELECT 1 FROM public.conversation_participants cp1
                    JOIN public.conversation_participants cp2 ON cp1.conversation_id = cp2.conversation_id
                    WHERE cp1.user_id = auth.uid() AND cp2.user_id = target_user_id
                )
            )
        )
        OR
        -- MODE 2: Group Target (target_user_id and match_id MUST be NULL)
        (
            chat_group_id IS NOT NULL 
            AND target_user_id IS NULL 
            AND match_id IS NULL
            AND public.is_chat_group_member(chat_group_id, auth.uid())
        )
        OR
        -- MODE 3: Match Target (chat_group_id MUST be NULL; target_user_id must be partner or NULL)
        (
            match_id IS NOT NULL 
            AND chat_group_id IS NULL
            AND EXISTS (
                SELECT 1 FROM public.matches m
                WHERE m.id = match_id
                  AND m.status = 'accepted'::match_status_type
                  AND (
                      (m.user_a_id = auth.uid() AND (target_user_id IS NULL OR target_user_id = m.user_b_id))
                      OR
                      (m.user_b_id = auth.uid() AND (target_user_id IS NULL OR target_user_id = m.user_a_id))
                  )
            )
        )
    )
);

DROP POLICY IF EXISTS "Owners can update their own active live location" ON public.live_location_sessions;
CREATE POLICY "Owners can update their own active live location"
ON public.live_location_sessions FOR UPDATE
TO authenticated
USING (
    -- Any owner can select their session for update
    auth.uid() = owner_user_id
)
WITH CHECK (
    auth.uid() = owner_user_id 
    -- Protected ownership and channel fields are strictly immutable
    AND owner_user_id = (SELECT l.owner_user_id FROM public.live_location_sessions l WHERE l.id = live_location_sessions.id)
    AND target_user_id IS NOT DISTINCT FROM (SELECT l.target_user_id FROM public.live_location_sessions l WHERE l.id = live_location_sessions.id)
    AND chat_group_id IS NOT DISTINCT FROM (SELECT l.chat_group_id FROM public.live_location_sessions l WHERE l.id = live_location_sessions.id)
    AND match_id IS NOT DISTINCT FROM (SELECT l.match_id FROM public.live_location_sessions l WHERE l.id = live_location_sessions.id)
    -- State transition & verification rules:
    AND (
        -- Transition 1: Stopping a session (allowed for unverified or verified owners)
        (status = 'stopped')
        OR
        -- Transition 2: Continuing an active session (updating coordinates, etc.)
        (
            status = 'active'
            AND public.is_verified_user(auth.uid())
            -- Session must ALREADY be active (strictly prevents restarting a stopped or expired session)
            AND (SELECT l.status FROM public.live_location_sessions l WHERE l.id = live_location_sessions.id) = 'active'
        )
        OR
        -- Transition 3: Status unchanged
        (
            status = (SELECT l.status FROM public.live_location_sessions l WHERE l.id = live_location_sessions.id)
            AND (
                status <> 'active'
                OR public.is_verified_user(auth.uid())
            )
        )
    )
);

-- ----------------------------------------------------------------------------
-- 10. CHAT GROUPS
-- Creating chat groups requires verified status.
-- Group creators/admins can update settings only if verified. Creator ID is immutable.
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Users can create chat groups" ON public.chat_groups;
CREATE POLICY "Users can create chat groups"
ON public.chat_groups FOR INSERT
TO authenticated
WITH CHECK (
    creator_id = auth.uid() 
    AND public.is_verified_user(auth.uid())
);

DROP POLICY IF EXISTS "Group creators or admins can update chat group settings" ON public.chat_groups;
CREATE POLICY "Group creators or admins can update chat group settings"
ON public.chat_groups FOR UPDATE
TO authenticated
USING (
    (creator_id = auth.uid() OR EXISTS (
        SELECT 1 FROM public.chat_group_members m
        WHERE m.group_id = id AND m.user_id = auth.uid() AND m.role = 'admin'
    ))
    AND public.is_verified_user(auth.uid())
)
WITH CHECK (
    (creator_id = auth.uid() OR EXISTS (
        SELECT 1 FROM public.chat_group_members m
        WHERE m.group_id = id AND m.user_id = auth.uid() AND m.role = 'admin'
    ))
    AND public.is_verified_user(auth.uid())
    AND creator_id = (SELECT g.creator_id FROM public.chat_groups g WHERE g.id = chat_groups.id)
);

-- ----------------------------------------------------------------------------
-- 11. CHAT GROUP MEMBERS
-- Joining chat groups requires verified status.
-- Updating read watermark (last_read_at) is permitted for unverified members.
-- Role escalation is strictly barred (role, user_id, group_id are immutable).
-- Leaving a group (DELETE) is permitted for the member.
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Users can join or creators can add chat members" ON public.chat_group_members;
CREATE POLICY "Users can join or creators can add chat members"
ON public.chat_group_members FOR INSERT
TO authenticated
WITH CHECK (
    public.is_verified_user(auth.uid())
    AND (
        -- Group creator can add members or add themselves as admin upon group creation
        EXISTS (
            SELECT 1 FROM public.chat_groups g
            WHERE g.id = group_id AND g.creator_id = auth.uid()
        )
        OR
        -- Normal user self-joining must have role 'member' (cannot self-promote to admin or moderator)
        (auth.uid() = user_id AND role = 'member')
    )
);

DROP POLICY IF EXISTS "Members can update their own read watermark" ON public.chat_group_members;
CREATE POLICY "Members can update their own read watermark"
ON public.chat_group_members FOR UPDATE
TO authenticated
USING (auth.uid() = user_id)
WITH CHECK (
    auth.uid() = user_id
    AND user_id = (SELECT m.user_id FROM public.chat_group_members m WHERE m.id = chat_group_members.id)
    AND group_id = (SELECT m.group_id FROM public.chat_group_members m WHERE m.id = chat_group_members.id)
    AND role = (SELECT m.role FROM public.chat_group_members m WHERE m.id = chat_group_members.id)
);

-- ----------------------------------------------------------------------------
-- 12. CHAT MESSAGES
-- Sending and editing group chat messages requires verified status.
-- Sender ID and group ID are immutable.
-- Senders can always delete their own messages.
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Messages writable strictly by group members" ON public.chat_messages;
CREATE POLICY "Messages writable strictly by group members"
ON public.chat_messages FOR INSERT
TO authenticated
WITH CHECK (
    auth.uid() = sender_id
    AND public.is_verified_user(auth.uid())
    AND public.is_chat_group_member(group_id, auth.uid())
);

DROP POLICY IF EXISTS "Senders can edit their own messages" ON public.chat_messages;
CREATE POLICY "Senders can edit their own messages"
ON public.chat_messages FOR UPDATE
TO authenticated
USING (
    auth.uid() = sender_id 
    AND public.is_verified_user(auth.uid())
)
WITH CHECK (
    auth.uid() = sender_id 
    AND public.is_verified_user(auth.uid())
    AND sender_id = (SELECT cm.sender_id FROM public.chat_messages cm WHERE cm.id = chat_messages.id)
    AND group_id = (SELECT cm.group_id FROM public.chat_messages cm WHERE cm.id = chat_messages.id)
);

-- ----------------------------------------------------------------------------
-- 13. SECURITY DEFINER HANGOUT RPCS HARDENING
-- Restricts create_hangout, join_hangout, invite_to_hangout, and respond_to_invitation
-- so unverified callers cannot bypass table RLS.
-- Preserves unverified invitation decline rights.
-- ----------------------------------------------------------------------------

-- 13a. create_hangout
CREATE OR REPLACE FUNCTION public.create_hangout(
    p_creator_id UUID,
    p_title TEXT,
    p_description TEXT DEFAULT NULL,
    p_place_id UUID DEFAULT NULL,
    p_place_name TEXT DEFAULT 'Destination',
    p_place_address TEXT DEFAULT NULL,
    p_lat DOUBLE PRECISION DEFAULT NULL,
    p_lng DOUBLE PRECISION DEFAULT NULL,
    p_start_time TIMESTAMPTZ DEFAULT NULL,
    p_end_time TIMESTAMPTZ DEFAULT NULL,
    p_timezone TEXT DEFAULT 'UTC',
    p_max_travelers INT DEFAULT 6,
    p_visibility TEXT DEFAULT 'public',
    p_join_policy TEXT DEFAULT 'open',
    p_cover_url TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions, pg_temp
AS $$
DECLARE
    v_start_time TIMESTAMPTZ;
    v_conv_id UUID;
    v_hangout_id UUID;
    v_geom extensions.geography(Point, 4326) := NULL;
    v_hangout RECORD;
BEGIN
    -- Caller authorization check:
    IF auth.role() <> 'service_role' AND (auth.uid() IS NULL OR auth.uid() <> p_creator_id) THEN
        RAISE EXCEPTION 'Unauthorized: creator must match authenticated caller';
    END IF;

    -- Verification check:
    IF NOT public.is_verified_user(p_creator_id) THEN
        RAISE EXCEPTION 'Verification required: only verified users can create hangouts';
    END IF;

    IF char_length(trim(COALESCE(p_title, ''))) < 3 OR char_length(p_title) > 120 THEN
        RAISE EXCEPTION 'Title must be between 3 and 120 characters';
    END IF;

    IF p_start_time IS NULL THEN
        v_start_time := TIMEZONE('utc', NOW()) + INTERVAL '1 day';
    ELSE
        v_start_time := p_start_time;
    END IF;

    IF v_start_time <= TIMEZONE('utc', NOW()) THEN
        RAISE EXCEPTION 'Start time must be in the future';
    END IF;

    IF p_lat IS NOT NULL AND p_lng IS NOT NULL THEN
        v_geom := ST_SetSRID(ST_MakePoint(p_lng, p_lat), 4326)::extensions.geography;
    END IF;

    -- 1. Group conversation
    INSERT INTO public.conversations (type, title, direct_key)
    VALUES ('group', trim(p_title), NULL)
    RETURNING id INTO v_conv_id;

    -- 2. Creator participant in conversation
    INSERT INTO public.conversation_participants (conversation_id, user_id)
    VALUES (v_conv_id, p_creator_id)
    ON CONFLICT (conversation_id, user_id) DO NOTHING;

    -- 3. Hangout record
    INSERT INTO public.hangouts (
        creator_id,
        title,
        description,
        place_id,
        place_name,
        place_address,
        coordinates,
        start_time,
        end_time,
        timezone,
        max_travelers,
        current_travelers_count,
        visibility,
        join_policy,
        status,
        cover_url,
        conversation_id
    ) VALUES (
        p_creator_id,
        trim(p_title),
        p_description,
        p_place_id,
        p_place_name,
        p_place_address,
        v_geom,
        v_start_time,
        p_end_time,
        COALESCE(p_timezone, 'UTC'),
        COALESCE(p_max_travelers, 6),
        1,
        COALESCE(p_visibility, 'public'),
        COALESCE(p_join_policy, 'open'),
        'active',
        p_cover_url,
        v_conv_id
    )
    RETURNING id INTO v_hangout_id;

    -- 4. Creator participant in hangout
    INSERT INTO public.hangout_participants (hangout_id, user_id, role)
    VALUES (v_hangout_id, p_creator_id, 'organizer')
    ON CONFLICT (hangout_id, user_id) DO UPDATE SET role = 'organizer';

    SELECT * INTO v_hangout FROM public.hangouts WHERE id = v_hangout_id;
    RETURN to_jsonb(v_hangout);
END;
$$;

-- 13b. join_hangout
CREATE OR REPLACE FUNCTION public.join_hangout(
    p_hangout_id UUID,
    p_user_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_hangout RECORD;
    v_is_blocked BOOLEAN;
    v_participant_id UUID;
BEGIN
    -- Caller authorization check:
    IF auth.role() <> 'service_role' AND (auth.uid() IS NULL OR auth.uid() <> p_user_id) THEN
        RAISE EXCEPTION 'Unauthorized: caller must match user ID';
    END IF;

    -- Verification check:
    IF NOT public.is_verified_user(p_user_id) THEN
        RAISE EXCEPTION 'Verification required: only verified users can join hangouts';
    END IF;

    SELECT * INTO v_hangout FROM public.hangouts WHERE id = p_hangout_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Hangout not found';
    END IF;

    IF v_hangout.status <> 'active' THEN
        RAISE EXCEPTION 'Cannot join hangout: status is %', v_hangout.status;
    END IF;

    IF v_hangout.start_time <= NOW() THEN
        RAISE EXCEPTION 'Cannot join past or ongoing hangout';
    END IF;

    IF v_hangout.join_policy <> 'open' THEN
        RAISE EXCEPTION 'Cannot join hangout directly: join policy is %', v_hangout.join_policy;
    END IF;

    SELECT public.is_user_blocked(v_hangout.creator_id, p_user_id) INTO v_is_blocked;
    IF v_is_blocked THEN
        RAISE EXCEPTION 'Action blocked due to safety restrictions';
    END IF;

    IF v_hangout.current_travelers_count >= v_hangout.max_travelers THEN
        RAISE EXCEPTION 'Hangout is at full capacity';
    END IF;

    INSERT INTO public.hangout_participants (hangout_id, user_id, role)
    VALUES (p_hangout_id, p_user_id, 'member')
    ON CONFLICT (hangout_id, user_id) DO UPDATE SET role = 'member'
    RETURNING id INTO v_participant_id;

    IF v_hangout.conversation_id IS NOT NULL THEN
        INSERT INTO public.conversation_participants (conversation_id, user_id)
        VALUES (v_hangout.conversation_id, p_user_id)
        ON CONFLICT (conversation_id, user_id) DO NOTHING;
    END IF;

    RETURN jsonb_build_object(
        'success', true,
        'hangout_id', p_hangout_id,
        'participant_id', v_participant_id,
        'role', 'member'
    );
END;
$$;

-- 13c. invite_to_hangout
CREATE OR REPLACE FUNCTION public.invite_to_hangout(
    p_hangout_id UUID,
    p_inviter_id UUID,
    p_invitee_id UUID
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_hangout RECORD;
    v_inv_id UUID;
    v_inviter_name TEXT;
BEGIN
    -- Caller authorization check:
    IF auth.role() <> 'service_role' AND (auth.uid() IS NULL OR auth.uid() <> p_inviter_id) THEN
        RAISE EXCEPTION 'Unauthorized: caller must match inviter user ID';
    END IF;

    -- Verification check:
    IF NOT public.is_verified_user(p_inviter_id) THEN
        RAISE EXCEPTION 'Verification required: only verified users can invite others to hangouts';
    END IF;

    IF p_inviter_id = p_invitee_id THEN
        RAISE EXCEPTION 'Cannot invite yourself';
    END IF;

    IF public.is_user_blocked(p_inviter_id, p_invitee_id) THEN
        RAISE EXCEPTION 'Cannot invite user: An active block exists between participants.';
    END IF;

    SELECT * INTO v_hangout FROM public.hangouts WHERE id = p_hangout_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Hangout not found';
    END IF;

    -- Authorization check: Inviter must be the hangout creator or an active participant
    IF v_hangout.creator_id <> p_inviter_id AND NOT public.is_hangout_participant(p_hangout_id, p_inviter_id) THEN
        RAISE EXCEPTION 'Unauthorized: only the host or active members can invite users to this hangout';
    END IF;

    -- Pre-membership check: Cannot invite someone who is already a participant
    IF public.is_hangout_participant(p_hangout_id, p_invitee_id) THEN
        RAISE EXCEPTION 'User is already a participant of this hangout';
    END IF;

    IF v_hangout.status <> 'active' THEN
        RAISE EXCEPTION 'Cannot invite to % hangout', v_hangout.status;
    END IF;

    IF v_hangout.current_travelers_count >= v_hangout.max_travelers THEN
        RAISE EXCEPTION 'Hangout is at full capacity';
    END IF;

    INSERT INTO public.hangout_invitations (hangout_id, inviter_id, invitee_id, status)
    VALUES (p_hangout_id, p_inviter_id, p_invitee_id, 'pending')
    ON CONFLICT (hangout_id, invitee_id) DO UPDATE SET status = 'pending', updated_at = TIMEZONE('utc', NOW())
    RETURNING id INTO v_inv_id;

    SELECT COALESCE(name, 'Traveler') INTO v_inviter_name FROM public.users WHERE id = p_inviter_id;

    IF NOT public.is_user_blocked(p_inviter_id, p_invitee_id) THEN
        IF NOT EXISTS (
            SELECT 1 FROM public.app_notifications
            WHERE (user_id = p_invitee_id OR recipient_id = p_invitee_id)
              AND entity_id = p_hangout_id
              AND type = 'hangout_invitation'
        ) THEN
            INSERT INTO public.app_notifications (
                user_id,
                recipient_id,
                actor_id,
                type,
                entity_id,
                title,
                message,
                data,
                is_read,
                created_at
            ) VALUES (
                p_invitee_id,
                p_invitee_id,
                p_inviter_id,
                'hangout_invitation',
                p_hangout_id,
                'Hangout Invitation',
                v_inviter_name || ' invited you to "' || v_hangout.title || '" in ' || v_hangout.place_name,
                jsonb_build_object(
                    'hangout_id', p_hangout_id,
                    'invitation_id', v_inv_id,
                    'title', v_hangout.title,
                    'place_name', v_hangout.place_name
                ),
                false,
                TIMEZONE('utc', NOW())
            );
        END IF;
    END IF;

    RETURN jsonb_build_object(
        'success', true,
        'invitation_id', v_inv_id,
        'status', 'pending'
    );
END;
$$;

-- 13d. respond_to_invitation
CREATE OR REPLACE FUNCTION public.respond_to_invitation(
    p_invitation_id UUID,
    p_action TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_inv RECORD;
    v_hangout RECORD;
    v_invitee_name TEXT;
BEGIN
    SELECT * INTO v_inv FROM public.hangout_invitations WHERE id = p_invitation_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Invitation not found';
    END IF;

    -- Caller authorization check:
    IF auth.role() <> 'service_role' AND (auth.uid() IS NULL OR auth.uid() <> v_inv.invitee_id) THEN
        RAISE EXCEPTION 'Unauthorized: only the invitee can respond to this invitation';
    END IF;

    IF v_inv.status <> 'pending' THEN
        RAISE EXCEPTION 'Invitation is no longer pending (current status: %)', v_inv.status;
    END IF;

    IF p_action = 'accept' THEN
        -- Verification check on acceptance:
        IF NOT public.is_verified_user(v_inv.invitee_id) THEN
            RAISE EXCEPTION 'Verification required: only verified users can accept hangout invitations';
        END IF;

        SELECT * INTO v_hangout FROM public.hangouts WHERE id = v_inv.hangout_id;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'Hangout not found';
        END IF;

        IF v_hangout.status <> 'active' THEN
            RAISE EXCEPTION 'Cannot accept invitation: hangout is %', v_hangout.status;
        END IF;

        IF v_hangout.start_time <= NOW() THEN
            RAISE EXCEPTION 'Cannot accept invitation for past or ongoing hangout';
        END IF;

        IF v_hangout.current_travelers_count >= v_hangout.max_travelers THEN
            RAISE EXCEPTION 'Hangout is at full capacity';
        END IF;

        -- Block check: invitee and creator must not be blocked in either direction
        IF public.is_user_blocked(v_hangout.creator_id, v_inv.invitee_id) THEN
            RAISE EXCEPTION 'Cannot accept invitation: An active block exists with the hangout creator';
        END IF;

        UPDATE public.hangout_invitations
        SET status = 'accepted', updated_at = TIMEZONE('utc', NOW())
        WHERE id = p_invitation_id;

        INSERT INTO public.hangout_participants (hangout_id, user_id, role)
        VALUES (v_inv.hangout_id, v_inv.invitee_id, 'member')
        ON CONFLICT (hangout_id, user_id) DO UPDATE SET role = 'member';

        IF v_hangout.conversation_id IS NOT NULL THEN
            INSERT INTO public.conversation_participants (conversation_id, user_id)
            VALUES (v_hangout.conversation_id, v_inv.invitee_id)
            ON CONFLICT (conversation_id, user_id) DO NOTHING;
        END IF;

        SELECT COALESCE(name, 'Traveler') INTO v_invitee_name FROM public.users WHERE id = v_inv.invitee_id;

        IF NOT public.is_user_blocked(v_hangout.creator_id, v_inv.invitee_id) THEN
            IF NOT EXISTS (
                SELECT 1 FROM public.app_notifications
                WHERE (user_id = v_hangout.creator_id OR recipient_id = v_hangout.creator_id)
                  AND entity_id = v_hangout.id
                  AND actor_id = v_inv.invitee_id
                  AND type = 'hangout_invitation_accepted'
            ) THEN
                INSERT INTO public.app_notifications (
                    user_id,
                    recipient_id,
                    actor_id,
                    type,
                    entity_id,
                    title,
                    message,
                    data,
                    is_read,
                    created_at
                ) VALUES (
                    v_hangout.creator_id,
                    v_hangout.creator_id,
                    v_inv.invitee_id,
                    'hangout_invitation_accepted',
                    v_hangout.id,
                    'Invitation Accepted',
                    v_invitee_name || ' accepted your invitation to "' || v_hangout.title || '"',
                    jsonb_build_object(
                        'hangout_id', v_hangout.id,
                        'user_id', v_inv.invitee_id,
                        'title', v_hangout.title
                    ),
                    false,
                    TIMEZONE('utc', NOW())
                );
            END IF;
        END IF;

        RETURN jsonb_build_object('success', true, 'status', 'accepted');
    ELSIF p_action = 'decline' THEN
        -- Declining an invitation is permitted without verification
        UPDATE public.hangout_invitations
        SET status = 'declined', updated_at = TIMEZONE('utc', NOW())
        WHERE id = p_invitation_id;

        RETURN jsonb_build_object('success', true, 'status', 'declined');
    ELSE
        RAISE EXCEPTION 'Invalid action: % (must be accept or decline)', p_action;
    END IF;
END;
$$;

-- 13e. is_user_blocked (Hardens block checking across both blocks and user_blocks tables,
-- strictly prevents third-party block enumeration while preserving RLS functionality)
CREATE OR REPLACE FUNCTION public.is_user_blocked(p_user_a UUID, p_user_b UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
STABLE
SET search_path = public, pg_temp
AS $$
BEGIN
    -- Null safety: if either parameter is NULL, no block relationship exists
    IF p_user_a IS NULL OR p_user_b IS NULL THEN
        RETURN FALSE;
    END IF;

    -- Privacy & anti-enumeration authorization check:
    -- Authenticated callers can only inspect block relationships involving themselves.
    -- Anonymous callers or third parties cannot probe block status between other users.
    IF auth.role() <> 'service_role' AND (auth.uid() IS NULL OR (auth.uid() <> p_user_a AND auth.uid() <> p_user_b)) THEN
        RETURN FALSE;
    END IF;

    -- Check both blocks (Migration 01/20) and user_blocks (Migration 06) bidirectionally
    RETURN EXISTS (
        SELECT 1
        FROM public.blocks
        WHERE (user_id = p_user_a AND blocked_id = p_user_b)
           OR (user_id = p_user_b AND blocked_id = p_user_a)
    ) OR EXISTS (
        SELECT 1
        FROM public.user_blocks
        WHERE (blocker_user_id = p_user_a AND blocked_user_id = p_user_b)
           OR (blocker_user_id = p_user_b AND blocked_user_id = p_user_a)
    );
END;
$$;

GRANT EXECUTE ON FUNCTION public.is_user_blocked(UUID, UUID) TO authenticated, anon, service_role;

-- ----------------------------------------------------------------------------
-- 14. PROTOTYPE / LEGACY TABLE GUARDS
-- Dynamically applies verified enforcement if legacy prototype tables exist.
-- ----------------------------------------------------------------------------
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'hangout_groups') THEN
        EXECUTE 'DROP POLICY IF EXISTS "Authenticated users can create hangouts" ON public.hangout_groups;';
        EXECUTE 'CREATE POLICY "Authenticated users can create hangouts" ON public.hangout_groups FOR INSERT TO authenticated WITH CHECK (creator_id = auth.uid() AND public.is_verified_user(auth.uid()));';
    END IF;

    IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'hangout_group_members') THEN
        EXECUTE 'DROP POLICY IF EXISTS "Users can join or creators can add hangout members" ON public.hangout_group_members;';
        EXECUTE 'CREATE POLICY "Users can join or creators can add hangout members" ON public.hangout_group_members FOR INSERT TO authenticated WITH CHECK (public.is_verified_user(auth.uid()) AND ((auth.uid() = user_id AND role = ''member'') OR EXISTS (SELECT 1 FROM public.hangout_groups h WHERE h.id = hangout_id AND h.creator_id = auth.uid())));';
    END IF;

    IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'active_location_shares') THEN
        EXECUTE 'DROP POLICY IF EXISTS "Users can share their own ephemeral active location" ON public.active_location_shares;';
        EXECUTE 'CREATE POLICY "Users can share their own ephemeral active location" ON public.active_location_shares FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id AND public.is_verified_user(auth.uid()));';
    END IF;
END $$;
