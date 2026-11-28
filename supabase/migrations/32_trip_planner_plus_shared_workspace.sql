-- ============================================================================
-- MAYBEWE — MIGRATION 32: TRIP PLANNER PLUS SHARED WORKSPACE & RLS POLICIES
-- Description:
--   Enforces Trip Planner Plus shared workspace permissions:
--   1. Helper security function `is_trip_member(trip_id, user_id)` to check if a user
--      is either the trip host or an accepted member (via matches with status 'accepted').
--   2. Updates RLS on `trip_days` and `trip_activities`:
--      - SELECT: Host or accepted trip members only.
--      - INSERT / UPDATE / DELETE: Trip host only.
--   3. Creates `trip_suggestions`:
--      - Travellers submit place/activity suggestions.
--      - Host approves or rejects them.
--      - SELECT: Host and accepted members.
--      - INSERT: Authenticated accepted members or host.
--      - UPDATE: Host only (for status approval/rejection).
--   4. Creates `trip_budget_settings`:
--      - Shared total budget, currency, daily allowance targets.
--      - SELECT: Host and accepted members.
--      - ALL: Host only.
--   5. Creates `trip_expenses`:
--      - Actual expenditure records with split participants.
--      - SELECT: Host and accepted members.
--      - INSERT: Authenticated accepted members or host (traveller submissions).
--      - UPDATE / DELETE: Host (or submitter if still pending).
--   6. Creates `trip_packing_items`:
--      - Shared recommended packing items managed by host.
--      - SELECT: Host and accepted members.
--      - ALL: Host only.
--   7. Creates `trip_packing_completions`:
--      - Per-user packing progress (independent per traveller).
--      - SELECT: Host and accepted members (to view progress/readiness).
--      - ALL: User can only insert/update/delete their OWN completion record (user_id = auth.uid()).
--   8. Creates `trip_essentials`:
--      - Accommodation, transport, booking confirmations, emergency contacts, notes.
--      - SELECT: Host and accepted members.
--      - ALL: Host only.
--   9. Creates `trip_private_notes`:
--      - Private personal notes per traveller.
--      - STRICT PRIVATE: Only owner (user_id = auth.uid()) can read or write.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. SECURITY DEFINER HELPER FUNCTION: is_trip_member
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_trip_member(p_trip_id UUID, p_user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    SELECT EXISTS (
        -- User is the trip creator / host
        SELECT 1 FROM public.trips t
        WHERE t.id = p_trip_id AND t.user_id = p_user_id
    ) OR EXISTS (
        -- User is an accepted traveller
        SELECT 1 FROM public.matches m
        WHERE m.trip_id = p_trip_id
          AND m.status = 'accepted'::match_status_type
          AND (m.user_a_id = p_user_id OR m.user_b_id = p_user_id)
    );
$$;

COMMENT ON FUNCTION public.is_trip_member(UUID, UUID) IS
'Returns true if the given user is either the trip creator (host) or an accepted member.';

CREATE OR REPLACE FUNCTION public.is_trip_host(p_trip_id UUID, p_user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.trips t
        WHERE t.id = p_trip_id AND t.user_id = p_user_id
    );
$$;

COMMENT ON FUNCTION public.is_trip_host(UUID, UUID) IS
'Returns true if the given user is the host/creator of the specified trip.';

-- ----------------------------------------------------------------------------
-- 2. HARDEN RLS ON EXISTING `trip_days` & `trip_activities`
-- ----------------------------------------------------------------------------

-- Drop old policies
DROP POLICY IF EXISTS "Trip days are readable by authenticated users for visible trips" ON public.trip_days;
DROP POLICY IF EXISTS "Users can manage their own trip days" ON public.trip_days;
DROP POLICY IF EXISTS "Trip days are readable by trip host and accepted members" ON public.trip_days;
DROP POLICY IF EXISTS "Trip host can manage trip days" ON public.trip_days;

-- New Trip Days Policies: Only host and accepted members can read; only host can edit
CREATE POLICY "Trip days are readable by trip host and accepted members"
ON public.trip_days FOR SELECT
TO authenticated
USING (
    public.is_trip_member(trip_days.trip_id, auth.uid())
);

CREATE POLICY "Trip host can manage trip days"
ON public.trip_days FOR ALL
TO authenticated
USING (
    public.is_trip_host(trip_days.trip_id, auth.uid())
)
WITH CHECK (
    public.is_trip_host(trip_days.trip_id, auth.uid())
);

-- Drop old trip_activities policies
DROP POLICY IF EXISTS "Trip activities are readable by authenticated users for visible trips" ON public.trip_activities;
DROP POLICY IF EXISTS "Users can manage their own trip activities" ON public.trip_activities;
DROP POLICY IF EXISTS "Trip activities are readable by trip host and accepted members" ON public.trip_activities;
DROP POLICY IF EXISTS "Trip host can manage trip activities" ON public.trip_activities;

-- New Trip Activities Policies
CREATE POLICY "Trip activities are readable by trip host and accepted members"
ON public.trip_activities FOR SELECT
TO authenticated
USING (
    EXISTS (
        SELECT 1 FROM public.trip_days td
        WHERE td.id = trip_activities.trip_day_id
          AND public.is_trip_member(td.trip_id, auth.uid())
    )
);

CREATE POLICY "Trip host can manage trip activities"
ON public.trip_activities FOR ALL
TO authenticated
USING (
    EXISTS (
        SELECT 1 FROM public.trip_days td
        WHERE td.id = trip_activities.trip_day_id
          AND public.is_trip_host(td.trip_id, auth.uid())
    )
)
WITH CHECK (
    EXISTS (
        SELECT 1 FROM public.trip_days td
        WHERE td.id = trip_activities.trip_day_id
          AND public.is_trip_host(td.trip_id, auth.uid())
    )
);

-- ----------------------------------------------------------------------------
-- 3. TRAVELLER SUGGESTIONS TABLE (`trip_suggestions`)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.trip_suggestions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    trip_id UUID NOT NULL REFERENCES public.trips(id) ON DELETE CASCADE,
    suggested_by UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    day_number INT DEFAULT 1 CHECK (day_number >= 1),
    title TEXT NOT NULL,
    description TEXT,
    place_id UUID REFERENCES public.places(id) ON DELETE SET NULL,
    place_data JSONB DEFAULT '{}'::jsonb,
    estimated_cost NUMERIC(10, 2) DEFAULT 0.00 CHECK (estimated_cost >= 0),
    time_slot TEXT CHECK (time_slot IS NULL OR time_slot IN ('morning', 'afternoon', 'evening', 'night')),
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
    created_at TIMESTAMPTZ DEFAULT TIMEZONE('utc', NOW()) NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT TIMEZONE('utc', NOW()) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_trip_suggestions_trip_id ON public.trip_suggestions(trip_id, status);
CREATE INDEX IF NOT EXISTS idx_trip_suggestions_suggested_by ON public.trip_suggestions(suggested_by);

ALTER TABLE public.trip_suggestions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Trip suggestions readable by trip host and members"
ON public.trip_suggestions FOR SELECT
TO authenticated
USING (
    public.is_trip_member(trip_suggestions.trip_id, auth.uid())
);

CREATE POLICY "Trip members can submit suggestions"
ON public.trip_suggestions FOR INSERT
TO authenticated
WITH CHECK (
    auth.uid() = suggested_by
    AND public.is_trip_member(trip_suggestions.trip_id, auth.uid())
);

CREATE POLICY "Host can approve or reject suggestions"
ON public.trip_suggestions FOR UPDATE
TO authenticated
USING (
    public.is_trip_host(trip_suggestions.trip_id, auth.uid())
    OR (auth.uid() = suggested_by AND status = 'pending')
)
WITH CHECK (
    public.is_trip_host(trip_suggestions.trip_id, auth.uid())
    OR (auth.uid() = suggested_by AND status = 'pending')
);

CREATE POLICY "Host or submitter can delete suggestions"
ON public.trip_suggestions FOR DELETE
TO authenticated
USING (
    public.is_trip_host(trip_suggestions.trip_id, auth.uid())
    OR auth.uid() = suggested_by
);

-- ----------------------------------------------------------------------------
-- 4. SHARED BUDGET SETTINGS (`trip_budget_settings`)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.trip_budget_settings (
    trip_id UUID PRIMARY KEY REFERENCES public.trips(id) ON DELETE CASCADE,
    total_budget NUMERIC(12, 2) DEFAULT 0.00 CHECK (total_budget >= 0) NOT NULL,
    currency TEXT DEFAULT 'INR' NOT NULL,
    daily_budget_target NUMERIC(10, 2) DEFAULT 0.00 CHECK (daily_budget_target >= 0),
    notes TEXT,
    created_at TIMESTAMPTZ DEFAULT TIMEZONE('utc', NOW()) NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT TIMEZONE('utc', NOW()) NOT NULL
);

ALTER TABLE public.trip_budget_settings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Trip budget settings readable by trip host and members"
ON public.trip_budget_settings FOR SELECT
TO authenticated
USING (
    public.is_trip_member(trip_budget_settings.trip_id, auth.uid())
);

CREATE POLICY "Trip host can manage budget settings"
ON public.trip_budget_settings FOR ALL
TO authenticated
USING (
    public.is_trip_host(trip_budget_settings.trip_id, auth.uid())
)
WITH CHECK (
    public.is_trip_host(trip_budget_settings.trip_id, auth.uid())
);

-- ----------------------------------------------------------------------------
-- 5. ACTUAL EXPENSES & SPLITTING (`trip_expenses`)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.trip_expenses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    trip_id UUID NOT NULL REFERENCES public.trips(id) ON DELETE CASCADE,
    created_by UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    paid_by UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    description TEXT NOT NULL,
    amount NUMERIC(10, 2) NOT NULL CHECK (amount > 0),
    currency TEXT DEFAULT 'INR' NOT NULL,
    category TEXT NOT NULL CHECK (category IN ('accommodation', 'food', 'transport', 'activities', 'shopping_misc')),
    expense_date DATE DEFAULT CURRENT_DATE NOT NULL,
    receipt_url TEXT,
    split_type TEXT DEFAULT 'equal' CHECK (split_type IN ('equal', 'custom', 'none')),
    split_participants JSONB DEFAULT '[]'::jsonb NOT NULL, -- Array of user UUIDs included in split
    status TEXT NOT NULL DEFAULT 'approved' CHECK (status IN ('pending', 'approved', 'rejected')),
    created_at TIMESTAMPTZ DEFAULT TIMEZONE('utc', NOW()) NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT TIMEZONE('utc', NOW()) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_trip_expenses_trip ON public.trip_expenses(trip_id, status);
CREATE INDEX IF NOT EXISTS idx_trip_expenses_payer ON public.trip_expenses(paid_by);

ALTER TABLE public.trip_expenses ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Trip expenses readable by trip host and members"
ON public.trip_expenses FOR SELECT
TO authenticated
USING (
    public.is_trip_member(trip_expenses.trip_id, auth.uid())
);

CREATE POLICY "Members can submit expenses and host can record expenses"
ON public.trip_expenses FOR INSERT
TO authenticated
WITH CHECK (
    auth.uid() = created_by
    AND public.is_trip_member(trip_expenses.trip_id, auth.uid())
    -- If non-host creates an expense, force status to 'pending'
    AND (
        public.is_trip_host(trip_expenses.trip_id, auth.uid())
        OR status = 'pending'
    )
);

CREATE POLICY "Host can approve/update expenses, creator can update pending"
ON public.trip_expenses FOR UPDATE
TO authenticated
USING (
    public.is_trip_host(trip_expenses.trip_id, auth.uid())
    OR (auth.uid() = created_by AND status = 'pending')
)
WITH CHECK (
    public.is_trip_host(trip_expenses.trip_id, auth.uid())
    OR (auth.uid() = created_by AND status = 'pending')
);

CREATE POLICY "Host or creator can delete expenses"
ON public.trip_expenses FOR DELETE
TO authenticated
USING (
    public.is_trip_host(trip_expenses.trip_id, auth.uid())
    OR (auth.uid() = created_by AND status = 'pending')
);

-- ----------------------------------------------------------------------------
-- 6. SHARED PACKING RECOMMENDATIONS (`trip_packing_items`)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.trip_packing_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    trip_id UUID NOT NULL REFERENCES public.trips(id) ON DELETE CASCADE,
    category TEXT NOT NULL CHECK (category IN (
        'essentials',
        'clothing',
        'documents',
        'electronics',
        'personal_care',
        'medicines_safety',
        'activity_specific',
        'custom'
    )),
    item_name TEXT NOT NULL,
    is_essential BOOLEAN DEFAULT false NOT NULL,
    order_index INT DEFAULT 0 NOT NULL,
    created_at TIMESTAMPTZ DEFAULT TIMEZONE('utc', NOW()) NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT TIMEZONE('utc', NOW()) NOT NULL,
    CONSTRAINT uq_trip_packing_item UNIQUE (trip_id, item_name)
);

CREATE INDEX IF NOT EXISTS idx_trip_packing_items_trip ON public.trip_packing_items(trip_id, category);

ALTER TABLE public.trip_packing_items ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Packing items readable by trip host and members"
ON public.trip_packing_items FOR SELECT
TO authenticated
USING (
    public.is_trip_member(trip_packing_items.trip_id, auth.uid())
);

CREATE POLICY "Host can manage shared packing items"
ON public.trip_packing_items FOR ALL
TO authenticated
USING (
    public.is_trip_host(trip_packing_items.trip_id, auth.uid())
)
WITH CHECK (
    public.is_trip_host(trip_packing_items.trip_id, auth.uid())
);

-- ----------------------------------------------------------------------------
-- 7. PER-USER PACKING COMPLETION (`trip_packing_completions`)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.trip_packing_completions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    trip_id UUID NOT NULL REFERENCES public.trips(id) ON DELETE CASCADE,
    item_id UUID NOT NULL REFERENCES public.trip_packing_items(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    is_packed BOOLEAN DEFAULT true NOT NULL,
    packed_at TIMESTAMPTZ DEFAULT TIMEZONE('utc', NOW()) NOT NULL,
    CONSTRAINT uq_user_trip_packed_item UNIQUE (user_id, item_id)
);

CREATE INDEX IF NOT EXISTS idx_packing_completions_user_trip ON public.trip_packing_completions(trip_id, user_id);

ALTER TABLE public.trip_packing_completions ENABLE ROW LEVEL SECURITY;

-- Host and members can view packing progress of everyone in the trip (team readiness)
CREATE POLICY "Packing completions readable by trip host and members"
ON public.trip_packing_completions FOR SELECT
TO authenticated
USING (
    public.is_trip_member(trip_packing_completions.trip_id, auth.uid())
);

-- But each traveller can ONLY update/insert/delete their OWN packing status!
CREATE POLICY "Users can only modify their own packing status"
ON public.trip_packing_completions FOR ALL
TO authenticated
USING (
    auth.uid() = user_id
    AND public.is_trip_member(trip_packing_completions.trip_id, auth.uid())
)
WITH CHECK (
    auth.uid() = user_id
    AND public.is_trip_member(trip_packing_completions.trip_id, auth.uid())
);

-- ----------------------------------------------------------------------------
-- 8. TRIP ESSENTIALS (`trip_essentials`)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.trip_essentials (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    trip_id UUID NOT NULL REFERENCES public.trips(id) ON DELETE CASCADE,
    type TEXT NOT NULL CHECK (type IN ('accommodation', 'transport', 'booking_ref', 'emergency_contact', 'shared_note')),
    title TEXT NOT NULL,
    details TEXT,
    contact_phone TEXT,
    location_address TEXT,
    booking_reference TEXT,
    link_url TEXT,
    is_important BOOLEAN DEFAULT false NOT NULL,
    order_index INT DEFAULT 0 NOT NULL,
    created_at TIMESTAMPTZ DEFAULT TIMEZONE('utc', NOW()) NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT TIMEZONE('utc', NOW()) NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_trip_essentials_trip ON public.trip_essentials(trip_id, type);

ALTER TABLE public.trip_essentials ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Trip essentials readable by trip host and members"
ON public.trip_essentials FOR SELECT
TO authenticated
USING (
    public.is_trip_member(trip_essentials.trip_id, auth.uid())
);

CREATE POLICY "Host can manage trip essentials"
ON public.trip_essentials FOR ALL
TO authenticated
USING (
    public.is_trip_host(trip_essentials.trip_id, auth.uid())
)
WITH CHECK (
    public.is_trip_host(trip_essentials.trip_id, auth.uid())
);

-- ----------------------------------------------------------------------------
-- 9. PRIVATE PERSONAL NOTES (`trip_private_notes`)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.trip_private_notes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    trip_id UUID NOT NULL REFERENCES public.trips(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    content TEXT DEFAULT '' NOT NULL,
    created_at TIMESTAMPTZ DEFAULT TIMEZONE('utc', NOW()) NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT TIMEZONE('utc', NOW()) NOT NULL,
    CONSTRAINT uq_user_trip_private_note UNIQUE (trip_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_trip_private_notes_user_trip ON public.trip_private_notes(trip_id, user_id);

ALTER TABLE public.trip_private_notes ENABLE ROW LEVEL SECURITY;

-- Strictly private: Only the note's creator can read, insert, update or delete!
CREATE POLICY "Private notes only accessible by note owner"
ON public.trip_private_notes FOR ALL
TO authenticated
USING (
    auth.uid() = user_id
)
WITH CHECK (
    auth.uid() = user_id
);

-- ----------------------------------------------------------------------------
-- 10. REVERSIBILITY COMMENT & ROLLBACK HINT
-- ----------------------------------------------------------------------------
-- To rollback:
-- DROP TABLE IF EXISTS public.trip_private_notes;
-- DROP TABLE IF EXISTS public.trip_essentials;
-- DROP TABLE IF EXISTS public.trip_packing_completions;
-- DROP TABLE IF EXISTS public.trip_packing_items;
-- DROP TABLE IF EXISTS public.trip_expenses;
-- DROP TABLE IF EXISTS public.trip_budget_settings;
-- DROP TABLE IF EXISTS public.trip_suggestions;
-- DROP FUNCTION IF EXISTS public.is_trip_host(UUID, UUID);
-- DROP FUNCTION IF EXISTS public.is_trip_member(UUID, UUID);
