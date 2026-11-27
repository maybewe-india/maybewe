-- ============================================================================
-- 09_enforce_verified_rls_rollback.sql
-- Safely reverts policies back to migration 01 and 03 baseline state.
-- ============================================================================

-- 1. TRIPS
DROP POLICY IF EXISTS "Users can manage their own trips" ON public.trips;
CREATE POLICY "Users can manage their own trips"
ON public.trips FOR ALL
TO authenticated
USING (auth.uid() = user_id)
WITH CHECK (auth.uid() = user_id);

-- 2. MATCHES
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

-- 3. MESSAGES
DROP POLICY IF EXISTS "Participants of accepted match can send messages" ON public.messages;
CREATE POLICY "Participants of accepted match can send messages"
ON public.messages FOR INSERT
TO authenticated
WITH CHECK (
    sender_id = auth.uid()
    AND EXISTS (
        SELECT 1 FROM public.matches m
        WHERE m.id = messages.match_id
          AND (m.user_a_id = auth.uid() OR m.user_b_id = auth.uid())
          AND m.status = 'accepted'
    )
);

-- 4. HANGOUTS
DROP POLICY IF EXISTS "Authenticated users can create hangouts" ON public.hangout_groups;
CREATE POLICY "Authenticated users can create hangouts"
ON public.hangout_groups FOR INSERT
TO authenticated
WITH CHECK (creator_id = auth.uid());

DROP POLICY IF EXISTS "Users can join or creators can add hangout members" ON public.hangout_group_members;
CREATE POLICY "Users can join or creators can add hangout members"
ON public.hangout_group_members FOR INSERT
TO authenticated
WITH CHECK (
    auth.uid() = user_id
    OR EXISTS (
        SELECT 1 FROM public.hangout_groups h
        WHERE h.id = hangout_id AND h.creator_id = auth.uid()
    )
);

-- 5. POSTS
DROP POLICY IF EXISTS "Users can create their own posts" ON public.posts;
CREATE POLICY "Users can create their own posts"
ON public.posts FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = user_id);

-- 6. LIVE LOCATION
DROP POLICY IF EXISTS "Users can share their own ephemeral active location" ON public.active_location_shares;
CREATE POLICY "Users can share their own ephemeral active location"
ON public.active_location_shares FOR INSERT
TO authenticated
WITH CHECK (
    auth.uid() = user_id
    AND (
        (chat_group_id IS NOT NULL AND public.is_chat_group_member(chat_group_id, auth.uid()))
        OR
        (match_id IS NOT NULL AND EXISTS (
            SELECT 1 FROM public.matches m
            WHERE m.id = match_id
              AND (m.user_a_id = auth.uid() OR m.user_b_id = auth.uid())
              AND m.status = 'accepted'
        ))
    )
);

-- 7. CHAT GROUPS
DROP POLICY IF EXISTS "Users can create chat groups" ON public.chat_groups;
CREATE POLICY "Users can create chat groups"
ON public.chat_groups FOR INSERT
TO authenticated
WITH CHECK (creator_id = auth.uid());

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

DROP POLICY IF EXISTS "Messages writable strictly by group members" ON public.chat_messages;
CREATE POLICY "Messages writable strictly by group members"
ON public.chat_messages FOR INSERT
TO authenticated
WITH CHECK (
    auth.uid() = sender_id
    AND public.is_chat_group_member(group_id, auth.uid())
);

-- 8. Clean up helper function
DROP FUNCTION IF EXISTS public.is_verified_user(UUID);
