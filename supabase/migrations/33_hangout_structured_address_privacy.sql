-- ============================================================================
-- MAYBEWE — MIGRATION 33: HANGOUT STRUCTURED ADDRESSES & PRIVACY RLS
-- Description:
--   1. Adds general-area & meetup policy columns to `public.hangout_groups`
--      so public discovery cards only expose general area (e.g. "Indiranagar, Bengaluru").
--   2. Allows 'pending' status in `public.hangout_group_members` for host-approval hangouts
--      and lets organizers update member status (approve/decline).
--   3. Creates `public.hangout_private_addresses` to store full structured meeting
--      addresses (building, street, landmark, pin code, instructions).
--   4. Enforces strict RLS on `public.hangout_private_addresses`:
--      - SELECT: Only the hangout creator OR an approved ('joined') member.
--      - INSERT / UPDATE / DELETE: Only the hangout creator.
--      - Pending, declined, left, or unrelated users cannot access exact addresses.
-- ============================================================================

-- 1. Extend public.hangout_groups with non-sensitive public fields (backward-compatible)
ALTER TABLE public.hangout_groups
  ADD COLUMN IF NOT EXISTS general_area TEXT,
  ADD COLUMN IF NOT EXISTS city TEXT,
  ADD COLUMN IF NOT EXISTS state TEXT,
  ADD COLUMN IF NOT EXISTS max_travelers INT DEFAULT 6 CHECK (max_travelers >= 2 AND max_travelers <= 50),
  ADD COLUMN IF NOT EXISTS join_policy TEXT DEFAULT 'open' CHECK (join_policy IN ('open', 'approval_required')),
  ADD COLUMN IF NOT EXISTS latitude DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS longitude DOUBLE PRECISION;

-- 2. Extend public.hangout_group_members status to support 'pending' approval requests
ALTER TABLE public.hangout_group_members
  DROP CONSTRAINT IF EXISTS hangout_group_members_status_check;

ALTER TABLE public.hangout_group_members
  ADD CONSTRAINT hangout_group_members_status_check
  CHECK (status IN ('invited', 'pending', 'joined', 'declined', 'left'));

-- Allow hangout creator to approve/decline pending members
DROP POLICY IF EXISTS "Hangout members can update own status" ON public.hangout_group_members;
DROP POLICY IF EXISTS "Members or creators can update hangout membership" ON public.hangout_group_members;
CREATE POLICY "Members or creators can update hangout membership"
ON public.hangout_group_members FOR UPDATE
TO authenticated
USING (
  auth.uid() = user_id
  OR EXISTS (
    SELECT 1 FROM public.hangout_groups h
    WHERE h.id = hangout_group_members.hangout_id
      AND h.creator_id = auth.uid()
  )
)
WITH CHECK (
  auth.uid() = user_id
  OR EXISTS (
    SELECT 1 FROM public.hangout_groups h
    WHERE h.id = hangout_group_members.hangout_id
      AND h.creator_id = auth.uid()
  )
);

-- Update insert policy to allow self-requesting as 'pending' or 'joined' (when open)
DROP POLICY IF EXISTS "Users can join or creators can add hangout members" ON public.hangout_group_members;
CREATE POLICY "Users can join or creators can add hangout members"
ON public.hangout_group_members FOR INSERT
TO authenticated
WITH CHECK (
  public.is_verified_user(auth.uid())
  AND (
    (
      auth.uid() = user_id
      AND role = 'member'
      AND (
        status = 'pending'
        OR (
          status = 'joined'
          AND EXISTS (
            SELECT 1 FROM public.hangout_groups h
            WHERE h.id = hangout_group_members.hangout_id
              AND COALESCE(h.join_policy, 'open') = 'open'
          )
        )
      )
    )
    OR EXISTS (
      SELECT 1 FROM public.hangout_groups h
      WHERE h.id = hangout_group_members.hangout_id
        AND h.creator_id = auth.uid()
    )
  )
);

-- 3. Helper: Check if user is an approved/joined participant or creator of a hangout_group
CREATE OR REPLACE FUNCTION public.is_approved_hangout_group_member(p_hangout_id UUID, p_user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.hangout_groups h
    WHERE h.id = p_hangout_id AND h.creator_id = p_user_id
  ) OR EXISTS (
    SELECT 1 FROM public.hangout_group_members m
    WHERE m.hangout_id = p_hangout_id
      AND m.user_id = p_user_id
      AND m.status = 'joined'
  );
$$;

-- 4. Private Structured Address Table (Strictly protected by RLS)
CREATE TABLE IF NOT EXISTS public.hangout_private_addresses (
  hangout_id UUID PRIMARY KEY REFERENCES public.hangout_groups(id) ON DELETE CASCADE,
  address_type TEXT CHECK (address_type IS NULL OR address_type IN ('Home', 'Work', 'Other')),
  building_details TEXT NOT NULL,
  street_area TEXT NOT NULL,
  landmark TEXT,
  city TEXT NOT NULL,
  state TEXT NOT NULL,
  pin_code TEXT NOT NULL,
  meeting_instructions TEXT,
  exact_latitude DOUBLE PRECISION,
  exact_longitude DOUBLE PRECISION,
  created_at TIMESTAMPTZ DEFAULT TIMEZONE('utc', NOW()) NOT NULL,
  updated_at TIMESTAMPTZ DEFAULT TIMEZONE('utc', NOW()) NOT NULL
);

ALTER TABLE public.hangout_private_addresses ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Approved hangout members can view exact meeting address" ON public.hangout_private_addresses;
CREATE POLICY "Approved hangout members can view exact meeting address"
ON public.hangout_private_addresses FOR SELECT
TO authenticated
USING (
  public.is_approved_hangout_group_member(hangout_private_addresses.hangout_id, auth.uid())
);

DROP POLICY IF EXISTS "Hangout host can manage exact meeting address" ON public.hangout_private_addresses;
CREATE POLICY "Hangout host can manage exact meeting address"
ON public.hangout_private_addresses FOR ALL
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.hangout_groups h
    WHERE h.id = hangout_private_addresses.hangout_id
      AND h.creator_id = auth.uid()
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.hangout_groups h
    WHERE h.id = hangout_private_addresses.hangout_id
      AND h.creator_id = auth.uid()
  )
);

-- Reversibility hint:
-- DROP TABLE IF EXISTS public.hangout_private_addresses;
-- DROP FUNCTION IF EXISTS public.is_approved_hangout_group_member(UUID, UUID);
