-- ============================================================================
-- Rollback: 28_enforce_verified_rls_production_rollback.sql
-- Description: Safely reverts all policies, triggers, and RPCs back to their
--              pre-Migration 28 state (baseline from Migrations 01, 03, 06, 12, 19, 20, 23).
--              Preserves application compatibility by supporting both conversation_id
--              and match_id in 1-on-1 message sending.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. TRIPS
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Users can create their own trips" ON public.trips;
DROP POLICY IF EXISTS "Users can update their own trips" ON public.trips;
DROP POLICY IF EXISTS "Users can delete their own trips" ON public.trips;
DROP POLICY IF EXISTS "Users can manage their own trips" ON public.trips;

CREATE POLICY "Users can manage their own trips"
ON public.trips FOR ALL
TO authenticated
USING (auth.uid() = user_id)
WITH CHECK (auth.uid() = user_id);

-- ----------------------------------------------------------------------------
-- 2. MATCHES
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "User A can initiate a match request" ON public.matches;
CREATE POLICY "User A can initiate a match request"
ON public.matches FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = user_a_id);

DROP POLICY IF EXISTS "Participants can update their match status" ON public.matches;
CREATE POLICY "Participants can update their match status"
ON public.matches FOR UPDATE
TO authenticated
USING (auth.uid() = user_a_id OR auth.uid() = user_b_id)
WITH CHECK (auth.uid() = user_a_id OR auth.uid() = user_b_id);

-- ----------------------------------------------------------------------------
-- 3. 1-ON-1 MESSAGES
-- Restores baseline messaging policy supporting BOTH conversation_id (Migration 19)
-- and match_id (Migration 01) to ensure frontend messages.js does not break.
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Senders can delete own messages" ON public.messages;
DROP POLICY IF EXISTS "Participants of accepted match can send messages" ON public.messages;
DROP POLICY IF EXISTS "Participants can insert messages" ON public.messages;

-- Restores original 1-on-1 message deletion capability
CREATE POLICY "Senders can delete own messages"
ON public.messages FOR DELETE
TO authenticated
USING (auth.uid() = sender_id);

-- Restores Migration 01 original match-based message insertion policy
CREATE POLICY "Participants of accepted match can send messages"
ON public.messages FOR INSERT
TO authenticated
WITH CHECK (
    auth.uid() = sender_id
    AND EXISTS (
        SELECT 1 FROM public.matches m
        WHERE m.id = messages.match_id
          AND (m.user_a_id = auth.uid() OR m.user_b_id = auth.uid())
          AND m.status = 'accepted'::match_status_type
    )
);

-- Restores Migration 19 original conversation-based message insertion policy
CREATE POLICY "Participants can insert messages"
ON public.messages FOR INSERT
TO authenticated
WITH CHECK (
    auth.uid() = sender_id
    AND conversation_id IS NOT NULL
    AND public.is_conversation_participant(conversation_id, auth.uid())
);

-- ----------------------------------------------------------------------------
-- 4. HANGOUTS (Migration 20 baseline)
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Creators can insert hangouts" ON public.hangouts;
CREATE POLICY "Creators can insert hangouts"
ON public.hangouts FOR INSERT
TO authenticated
WITH CHECK (creator_id = auth.uid());

DROP POLICY IF EXISTS "Creators can update hangouts" ON public.hangouts;
CREATE POLICY "Creators can update hangouts"
ON public.hangouts FOR UPDATE
TO authenticated
USING (creator_id = auth.uid())
WITH CHECK (creator_id = auth.uid());

-- ----------------------------------------------------------------------------
-- 5. HANGOUT PARTICIPANTS (Migration 20 baseline)
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Insert hangout participants" ON public.hangout_participants;
CREATE POLICY "Insert hangout participants"
ON public.hangout_participants FOR INSERT
TO authenticated
WITH CHECK (
    user_id = auth.uid() 
    OR public.is_hangout_creator(hangout_id, auth.uid())
);

DROP POLICY IF EXISTS "Update hangout participants" ON public.hangout_participants;
CREATE POLICY "Update hangout participants"
ON public.hangout_participants FOR UPDATE
TO authenticated
USING (
    user_id = auth.uid() OR public.is_hangout_creator(hangout_id, auth.uid())
);

-- ----------------------------------------------------------------------------
-- 6. HANGOUT INVITATIONS (Migration 20 baseline)
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Insert hangout invitations" ON public.hangout_invitations;
CREATE POLICY "Insert hangout invitations"
ON public.hangout_invitations FOR INSERT
TO authenticated
WITH CHECK (
    inviter_id = auth.uid()
    AND NOT public.is_user_blocked(auth.uid(), invitee_id)
);

DROP POLICY IF EXISTS "Update hangout invitations" ON public.hangout_invitations;
CREATE POLICY "Update hangout invitations"
ON public.hangout_invitations FOR UPDATE
TO authenticated
USING (inviter_id = auth.uid() OR invitee_id = auth.uid());

-- ----------------------------------------------------------------------------
-- 7. POSTS (Migration 12 baseline)
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Users can create their own posts" ON public.posts;
CREATE POLICY "Users can create their own posts"
ON public.posts FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update their own posts" ON public.posts;
CREATE POLICY "Users can update their own posts"
ON public.posts FOR UPDATE
TO authenticated
USING (auth.uid() = user_id)
WITH CHECK (auth.uid() = user_id);

-- ----------------------------------------------------------------------------
-- 8. LIVE LOCATION SESSIONS (Migration 06 baseline)
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Owners can start their own live location session" ON public.live_location_sessions;
CREATE POLICY "Owners can start their own live location session"
ON public.live_location_sessions FOR INSERT
TO authenticated
WITH CHECK (
    auth.uid() = owner_user_id
    AND NOT EXISTS (
        SELECT 1 FROM public.user_blocks b
        WHERE (b.blocker_user_id = auth.uid() AND b.blocked_user_id = target_user_id)
           OR (b.blocker_user_id = target_user_id AND b.blocked_user_id = auth.uid())
    )
    AND (
        (target_user_id IS NOT NULL)
        OR (chat_group_id IS NOT NULL AND public.is_chat_group_member(chat_group_id, auth.uid()))
        OR (match_id IS NOT NULL AND EXISTS (
            SELECT 1 FROM public.matches m
            WHERE m.id = match_id
              AND (m.user_a_id = auth.uid() OR m.user_b_id = auth.uid())
              AND m.status = 'accepted'::match_status_type
        ))
    )
);

DROP POLICY IF EXISTS "Owners can update their own active live location" ON public.live_location_sessions;
CREATE POLICY "Owners can update their own active live location"
ON public.live_location_sessions FOR UPDATE
TO authenticated
USING (auth.uid() = owner_user_id)
WITH CHECK (auth.uid() = owner_user_id);

-- ----------------------------------------------------------------------------
-- 9. CHAT GROUPS (Migration 03 baseline)
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Users can create chat groups" ON public.chat_groups;
CREATE POLICY "Users can create chat groups"
ON public.chat_groups FOR INSERT
TO authenticated
WITH CHECK (creator_id = auth.uid());

DROP POLICY IF EXISTS "Group creators or admins can update chat group settings" ON public.chat_groups;
CREATE POLICY "Group creators or admins can update chat group settings"
ON public.chat_groups FOR UPDATE
TO authenticated
USING (
    creator_id = auth.uid()
    OR EXISTS (
        SELECT 1 FROM public.chat_group_members m
        WHERE m.group_id = id AND m.user_id = auth.uid() AND m.role = 'admin'
    )
)
WITH CHECK (
    creator_id = auth.uid()
    OR EXISTS (
        SELECT 1 FROM public.chat_group_members m
        WHERE m.group_id = id AND m.user_id = auth.uid() AND m.role = 'admin'
    )
);

-- ----------------------------------------------------------------------------
-- 10. CHAT GROUP MEMBERS (Migration 03 baseline)
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Users can join or creators can add chat members" ON public.chat_group_members;
CREATE POLICY "Users can join or creators can add chat members"
ON public.chat_group_members FOR INSERT
TO authenticated
WITH CHECK (
    auth.uid() = user_id
    OR EXISTS (
        SELECT 1 FROM public.chat_groups g
        WHERE g.id = group_id AND g.creator_id = auth.uid()
    )
);

DROP POLICY IF EXISTS "Members can update their own read watermark" ON public.chat_group_members;
CREATE POLICY "Members can update their own read watermark"
ON public.chat_group_members FOR UPDATE
TO authenticated
USING (auth.uid() = user_id)
WITH CHECK (auth.uid() = user_id);

-- ----------------------------------------------------------------------------
-- 11. CHAT MESSAGES (Migration 03 baseline)
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Messages writable strictly by group members" ON public.chat_messages;
CREATE POLICY "Messages writable strictly by group members"
ON public.chat_messages FOR INSERT
TO authenticated
WITH CHECK (
    auth.uid() = sender_id
    AND public.is_chat_group_member(group_id, auth.uid())
);

DROP POLICY IF EXISTS "Senders can edit their own messages" ON public.chat_messages;
CREATE POLICY "Senders can edit their own messages"
ON public.chat_messages FOR UPDATE
TO authenticated
USING (auth.uid() = sender_id)
WITH CHECK (auth.uid() = sender_id);

-- ----------------------------------------------------------------------------
-- 12. PROTOTYPE / LEGACY TABLE GUARDS (Migration 03 baseline)
-- ----------------------------------------------------------------------------
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'hangout_groups') THEN
        EXECUTE 'DROP POLICY IF EXISTS "Authenticated users can create hangouts" ON public.hangout_groups;';
        EXECUTE 'CREATE POLICY "Authenticated users can create hangouts" ON public.hangout_groups FOR INSERT TO authenticated WITH CHECK (creator_id = auth.uid());';
    END IF;

    IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'hangout_group_members') THEN
        EXECUTE 'DROP POLICY IF EXISTS "Users can join or creators can add hangout members" ON public.hangout_group_members;';
        EXECUTE 'CREATE POLICY "Users can join or creators can add hangout members" ON public.hangout_group_members FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id OR EXISTS (SELECT 1 FROM public.hangout_groups h WHERE h.id = hangout_id AND h.creator_id = auth.uid()));';
    END IF;

    IF EXISTS (SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'active_location_shares') THEN
        EXECUTE 'DROP POLICY IF EXISTS "Users can share their own ephemeral active location" ON public.active_location_shares;';
        EXECUTE 'CREATE POLICY "Users can share their own ephemeral active location" ON public.active_location_shares FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);';
    END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 13. RESTORE HANGOUT RPCS TO PRE-MIGRATION 28 STATE (Migrations 20 & 23)
-- ----------------------------------------------------------------------------

-- 13a. create_hangout (reverts to Migration 20 version)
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

    INSERT INTO public.conversations (type, title, direct_key)
    VALUES ('group', trim(p_title), NULL)
    RETURNING id INTO v_conv_id;

    INSERT INTO public.conversation_participants (conversation_id, user_id)
    VALUES (v_conv_id, p_creator_id)
    ON CONFLICT (conversation_id, user_id) DO NOTHING;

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

    INSERT INTO public.hangout_participants (hangout_id, user_id, role)
    VALUES (v_hangout_id, p_creator_id, 'organizer')
    ON CONFLICT (hangout_id, user_id) DO UPDATE SET role = 'organizer';

    SELECT * INTO v_hangout FROM public.hangouts WHERE id = v_hangout_id;
    RETURN to_jsonb(v_hangout);
END;
$$;

-- 13b. join_hangout (reverts to Migration 20 version)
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

-- 13c. invite_to_hangout (reverts to Migration 23 version)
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

-- 13d. respond_to_invitation (reverts to Migration 23 version)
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

    IF v_inv.status <> 'pending' THEN
        RAISE EXCEPTION 'Invitation is no longer pending (current status: %)', v_inv.status;
    END IF;

    IF p_action = 'accept' THEN
        SELECT * INTO v_hangout FROM public.hangouts WHERE id = v_inv.hangout_id;
        IF v_hangout.status <> 'active' THEN
            RAISE EXCEPTION 'Cannot accept invitation: hangout is %', v_hangout.status;
        END IF;

        IF v_hangout.current_travelers_count >= v_hangout.max_travelers THEN
            RAISE EXCEPTION 'Hangout is at full capacity';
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
        UPDATE public.hangout_invitations
        SET status = 'declined', updated_at = TIMEZONE('utc', NOW())
        WHERE id = p_invitation_id;

        RETURN jsonb_build_object('success', true, 'status', 'declined');
    ELSE
        RAISE EXCEPTION 'Invalid action: % (must be accept or decline)', p_action;
    END IF;
END;
$$;

-- 13e. is_user_blocked (reverts to Migration 20 baseline checking only blocks)
CREATE OR REPLACE FUNCTION public.is_user_blocked(p_user_a UUID, p_user_b UUID)
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
STABLE
SET search_path = public, pg_temp
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM public.blocks
        WHERE (user_id = p_user_a AND blocked_id = p_user_b)
           OR (user_id = p_user_b AND blocked_id = p_user_a)
    );
$$;

GRANT EXECUTE ON FUNCTION public.is_user_blocked(UUID, UUID) TO authenticated, anon, service_role;

-- ----------------------------------------------------------------------------
-- 14. HELPER FUNCTION CLEANUP
-- ----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.is_verified_user(UUID);
