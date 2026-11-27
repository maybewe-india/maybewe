-- ============================================================================
-- 09_enforce_verified_rls.sql
-- Hardens database Row Level Security (RLS) to enforce identity verification
-- on high-trust interactions (trips, matches, messages, hangouts, posts, locations).
-- Preserves onboarding, profile editing, and verification submissions intact.
-- ============================================================================

-- 1. Helper function: checks if user has verified status in public.users
CREATE OR REPLACE FUNCTION public.is_verified_user(user_uuid UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.users
        WHERE id = user_uuid AND verification_status = 'verified'
    );
$$;

-- Grant execution to authenticated users for RLS evaluation
GRANT EXECUTE ON FUNCTION public.is_verified_user(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_verified_user(UUID) TO service_role;

-- 2. TRIPS: Only verified users can manage trips
DROP POLICY IF EXISTS "Users can manage their own trips" ON public.trips;
CREATE POLICY "Users can manage their own trips"
ON public.trips FOR ALL
TO authenticated
USING (auth.uid() = user_id AND public.is_verified_user(auth.uid()))
WITH CHECK (auth.uid() = user_id AND public.is_verified_user(auth.uid()));

-- 3. MATCHES: Only verified users can initiate match requests
DROP POLICY IF EXISTS "User A can initiate a match request" ON public.matches;
CREATE POLICY "User A can initiate a match request"
ON public.matches FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = user_a_id AND public.is_verified_user(auth.uid()));

-- Only verified users can accept or update match status
DROP POLICY IF EXISTS "Participants can update their match status" ON public.matches;
CREATE POLICY "Participants can update their match status"
ON public.matches FOR UPDATE
TO authenticated
USING ((auth.uid() = user_a_id OR auth.uid() = user_b_id) AND public.is_verified_user(auth.uid()))
WITH CHECK ((auth.uid() = user_a_id OR auth.uid() = user_b_id) AND public.is_verified_user(auth.uid()));

-- 4. MESSAGES: Only verified participants of accepted matches can send messages
DROP POLICY IF EXISTS "Participants of accepted match can send messages" ON public.messages;
CREATE POLICY "Participants of accepted match can send messages"
ON public.messages FOR INSERT
TO authenticated
WITH CHECK (
    sender_id = auth.uid()
    AND public.is_verified_user(auth.uid())
    AND EXISTS (
        SELECT 1 FROM public.matches m
        WHERE m.id = messages.match_id
          AND (m.user_a_id = auth.uid() OR m.user_b_id = auth.uid())
          AND m.status = 'accepted'
    )
);

-- 5. HANGOUTS: Only verified users can create hangouts
DROP POLICY IF EXISTS "Authenticated users can create hangouts" ON public.hangout_groups;
CREATE POLICY "Authenticated users can create hangouts"
ON public.hangout_groups FOR INSERT
TO authenticated
WITH CHECK (creator_id = auth.uid() AND public.is_verified_user(auth.uid()));

-- Only verified users can join hangouts
DROP POLICY IF EXISTS "Users can join or creators can add hangout members" ON public.hangout_group_members;
CREATE POLICY "Users can join or creators can add hangout members"
ON public.hangout_group_members FOR INSERT
TO authenticated
WITH CHECK (
    public.is_verified_user(auth.uid())
    AND (
        auth.uid() = user_id
        OR EXISTS (
            SELECT 1 FROM public.hangout_groups h
            WHERE h.id = hangout_id AND h.creator_id = auth.uid()
        )
    )
);

-- 6. POSTS: Only verified users can create feed posts
DROP POLICY IF EXISTS "Users can create their own posts" ON public.posts;
CREATE POLICY "Users can create their own posts"
ON public.posts FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = user_id AND public.is_verified_user(auth.uid()));

-- 7. LIVE LOCATION: Only verified users can broadcast live location
DROP POLICY IF EXISTS "Users can share their own ephemeral active location" ON public.active_location_shares;
CREATE POLICY "Users can share their own ephemeral active location"
ON public.active_location_shares FOR INSERT
TO authenticated
WITH CHECK (
    auth.uid() = user_id
    AND public.is_verified_user(auth.uid())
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

-- 8. CHAT GROUPS: Only verified users can create chat groups or write messages
DROP POLICY IF EXISTS "Users can create chat groups" ON public.chat_groups;
CREATE POLICY "Users can create chat groups"
ON public.chat_groups FOR INSERT
TO authenticated
WITH CHECK (creator_id = auth.uid() AND public.is_verified_user(auth.uid()));

DROP POLICY IF EXISTS "Users can join or creators can add chat members" ON public.chat_group_members;
CREATE POLICY "Users can join or creators can add chat members"
ON public.chat_group_members FOR INSERT
TO authenticated
WITH CHECK (
    public.is_verified_user(auth.uid())
    AND (
        auth.uid() = user_id
        OR EXISTS (
            SELECT 1 FROM public.chat_groups g
            WHERE g.id = group_id AND g.creator_id = auth.uid()
        )
    )
);

DROP POLICY IF EXISTS "Messages writable strictly by group members" ON public.chat_messages;
CREATE POLICY "Messages writable strictly by group members"
ON public.chat_messages FOR INSERT
TO authenticated
WITH CHECK (
    auth.uid() = sender_id
    AND public.is_verified_user(auth.uid())
    AND public.is_chat_group_member(group_id, auth.uid())
);
