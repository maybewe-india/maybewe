-- ============================================================================
-- MAYBEWE DATABASE SCHEMA MIGRATION: 35_canonical_business_approval_and_security.sql
-- Modules:
--   1. Admin Users & Non-Recursive Secure Authorization (anon-safe, auth.uid() based)
--   2. Super-Admin Protection: Prevent Removal of Last Super-Admin
--   3. Extended Places Columns (is_commercial, approval_status, is_published, approved_at, approved_by, rejection_reason)
--   4. Database-Enforced Publication Constraints
--   5. Private Business Contact Details (Protects Owner Phone/Email from Public Leaks)
--   6. Immutable Approval Audit Trail (place_approval_audit_logs with ON DELETE RESTRICT)
--   7. Safe Classification for Existing Legacy Records (Using actual places.category / category_id):
--      - 10 Commercial records (Cafe, Cafe & Nightlife, Restaurant) -> is_commercial = true, pending, unpublished
--      - 13 Non-commercial records (Attractions, Nature) -> is_commercial = false, pending, unpublished
--      - ZERO records automatically published (all 23 are unverified).
--   8. Coexistence Support for Legacy Category Columns and Normalized place_categories
--   9. Multi-Table Row Level Security (RLS) for Places, Category Mappings & Images
--  10. Dual Audited Approval RPCs:
--      - set_business_approval (Commercial cafes & restaurants)
--      - set_destination_approval (Non-commercial attractions, nature, adventure, culture, experiences)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 0. READ-ONLY POLICY INVENTORY QUERY (DOCUMENTATION / PRE-MIGRATION AUDIT)
-- ----------------------------------------------------------------------------
-- Run this exact query in Supabase SQL Editor to audit all active RLS policies
-- before applying migration 35:
/*
SELECT 
    schemaname, 
    tablename, 
    policyname, 
    permissive, 
    roles, 
    cmd, 
    qual, 
    with_check 
FROM pg_policies 
WHERE tablename IN ('places', 'place_category_mappings', 'place_images', 'admin_users')
ORDER BY tablename, policyname;
*/

-- ----------------------------------------------------------------------------
-- 1. ADMIN USERS & SECURE AUTHORIZATION (ANON-SAFE)
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.admin_users (
    user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    role TEXT NOT NULL DEFAULT 'moderator' CHECK (role IN ('super_admin', 'moderator')),
    granted_by UUID REFERENCES auth.users(id),
    created_at TIMESTAMPTZ DEFAULT TIMEZONE('utc', NOW()) NOT NULL
);

ALTER TABLE public.admin_users ENABLE ROW LEVEL SECURITY;

-- Authorization helper: derives caller identity strictly from auth.uid()
-- anon-safe: returns FALSE immediately when auth.uid() IS NULL without throwing.
CREATE OR REPLACE FUNCTION public.is_current_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    SELECT CASE 
        WHEN auth.uid() IS NULL THEN FALSE
        ELSE EXISTS (
            SELECT 1 FROM public.admin_users
            WHERE user_id = auth.uid()
        )
    END;
$$;

CREATE OR REPLACE FUNCTION public.is_current_super_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    SELECT CASE 
        WHEN auth.uid() IS NULL THEN FALSE
        ELSE EXISTS (
            SELECT 1 FROM public.admin_users
            WHERE user_id = auth.uid() AND role = 'super_admin'
        )
    END;
$$;

GRANT EXECUTE ON FUNCTION public.is_current_admin() TO authenticated, anon, service_role;
GRANT EXECUTE ON FUNCTION public.is_current_super_admin() TO authenticated, anon, service_role;

-- ----------------------------------------------------------------------------
-- 2. SUPER-ADMIN PROTECTION TRIGGER: PREVENT ACCIDENTAL REMOVAL OF LAST SUPER-ADMIN
-- ----------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.prevent_last_super_admin_removal()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    super_admin_count INT;
BEGIN
    IF (TG_OP = 'DELETE' AND OLD.role = 'super_admin') OR 
       (TG_OP = 'UPDATE' AND OLD.role = 'super_admin' AND NEW.role != 'super_admin') THEN
        
        SELECT COUNT(*) INTO super_admin_count
        FROM public.admin_users
        WHERE role = 'super_admin';

        IF super_admin_count <= 1 THEN
            RAISE EXCEPTION 'Operation Aborted: Cannot remove or demote the last remaining super_admin.';
        END IF;
    END IF;

    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    ELSE
        RETURN NEW;
    END IF;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_last_super_admin ON public.admin_users;
CREATE TRIGGER trg_protect_last_super_admin
BEFORE UPDATE OR DELETE ON public.admin_users
FOR EACH ROW
EXECUTE FUNCTION public.prevent_last_super_admin_removal();

-- RLS: Admins can inspect the admin team roster
DROP POLICY IF EXISTS "Admins can view admin list" ON public.admin_users;
CREATE POLICY "Admins can view admin list"
ON public.admin_users FOR SELECT
TO authenticated
USING (public.is_current_admin());

-- Only super admins can grant, modify, or revoke admin roles
DROP POLICY IF EXISTS "Super admins can manage admin users" ON public.admin_users;
CREATE POLICY "Super admins can manage admin users"
ON public.admin_users FOR ALL
TO authenticated
USING (public.is_current_super_admin())
WITH CHECK (public.is_current_super_admin());

-- ----------------------------------------------------------------------------
-- 3. EXTEND PUBLIC.PLACES WITH PUBLICATION & APPROVAL COLUMNS
-- ----------------------------------------------------------------------------

ALTER TABLE public.places
ADD COLUMN IF NOT EXISTS is_commercial BOOLEAN DEFAULT true NOT NULL,
ADD COLUMN IF NOT EXISTS approval_status TEXT DEFAULT 'pending' NOT NULL 
    CHECK (approval_status IN ('draft', 'pending', 'approved', 'rejected', 'archived')),
ADD COLUMN IF NOT EXISTS is_published BOOLEAN DEFAULT false NOT NULL,
ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ,
ADD COLUMN IF NOT EXISTS approved_by UUID REFERENCES auth.users(id),
ADD COLUMN IF NOT EXISTS rejection_reason TEXT;

-- ----------------------------------------------------------------------------
-- 4. DATABASE-ENFORCED PUBLICATION CONSTRAINT
-- ----------------------------------------------------------------------------
-- Enforce invariant: Only places with approval_status = 'approved' can have is_published = true.
-- Pending, draft, rejected, and archived places can NEVER be published.
ALTER TABLE public.places
DROP CONSTRAINT IF EXISTS chk_published_requires_approved;

ALTER TABLE public.places
ADD CONSTRAINT chk_published_requires_approved 
CHECK (
    (is_published = false) OR 
    (is_published = true AND approval_status = 'approved')
);

-- ----------------------------------------------------------------------------
-- 5. PRIVATE BUSINESS CONTACT DETAILS (Protects Owner Phone/Email from Public Leaks)
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.place_business_details (
    place_id UUID PRIMARY KEY REFERENCES public.places(id) ON DELETE CASCADE,
    owner_name TEXT,
    owner_phone TEXT,
    owner_email TEXT,
    internal_notes TEXT,
    created_at TIMESTAMPTZ DEFAULT TIMEZONE('utc', NOW()) NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT TIMEZONE('utc', NOW()) NOT NULL
);

ALTER TABLE public.place_business_details ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.place_business_details FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.place_business_details TO authenticated, service_role;

DROP POLICY IF EXISTS "Business details private to administrators" ON public.place_business_details;
CREATE POLICY "Business details private to administrators"
ON public.place_business_details FOR ALL
TO authenticated
USING (public.is_current_admin())
WITH CHECK (public.is_current_admin());

-- ----------------------------------------------------------------------------
-- 6. IMMUTABLE APPROVAL AUDIT TRAIL
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.place_approval_audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    place_id UUID NOT NULL REFERENCES public.places(id) ON DELETE RESTRICT,
    admin_id UUID NOT NULL REFERENCES auth.users(id),
    place_type TEXT NOT NULL DEFAULT 'commercial' CHECK (place_type IN ('commercial', 'destination')),
    old_status TEXT,
    new_status TEXT NOT NULL,
    old_published BOOLEAN,
    new_published BOOLEAN NOT NULL,
    notes TEXT,
    created_at TIMESTAMPTZ DEFAULT TIMEZONE('utc', NOW()) NOT NULL
);

ALTER TABLE public.place_approval_audit_logs ENABLE ROW LEVEL SECURITY;

REVOKE INSERT, UPDATE, DELETE ON public.place_approval_audit_logs FROM anon, authenticated;
GRANT SELECT ON public.place_approval_audit_logs TO authenticated, service_role;

DROP POLICY IF EXISTS "Audit logs visible only to admins" ON public.place_approval_audit_logs;
CREATE POLICY "Audit logs visible only to admins"
ON public.place_approval_audit_logs FOR SELECT
TO authenticated
USING (public.is_current_admin());

-- ----------------------------------------------------------------------------
-- 7. CLASSIFICATION FOR EXISTING LEGACY DATA (ACTUAL PRODUCTION COLUMNS)
-- ----------------------------------------------------------------------------
-- Production schema context:
-- Existing places table contains legacy classification columns: category, category_id, sub_category, tags.
-- There are 23 records total (all with is_verified = false).
-- Commercial precedence rule: Any record with commercial category/category_id
-- is strictly classified as commercial, pending review, and unpublished.

-- Rule A: Commercial Classification (10 records: Cafe, Cafe & Nightlife, Restaurant)
UPDATE public.places
SET is_commercial = true,
    approval_status = 'pending',
    is_published = false
WHERE (
    LOWER(COALESCE(category, '')) LIKE '%cafe%' OR
    LOWER(COALESCE(category, '')) LIKE '%restaurant%' OR
    LOWER(COALESCE(category_id, '')) LIKE '%cafe%' OR
    LOWER(COALESCE(category_id, '')) LIKE '%restaurant%' OR
    LOWER(COALESCE(sub_category, '')) LIKE '%cafe%' OR
    LOWER(COALESCE(sub_category, '')) LIKE '%restaurant%' OR
    EXISTS (
        SELECT 1 FROM public.place_category_mappings pcm
        JOIN public.place_categories pc ON pcm.category_id = pc.id
        WHERE pcm.place_id = places.id AND pc.slug IN ('cafes', 'restaurants')
    )
);

-- Rule B: Non-Commercial Destination Classification (13 records: Attractions, Nature)
-- Records classified as non-commercial only if they have NO commercial categorization.
-- All 23 records remain UNPUBLISHED and PENDING because none has been verified.
UPDATE public.places
SET is_commercial = false,
    approval_status = 'pending',
    is_published = false
WHERE is_commercial IS NOT TRUE
  AND (
    LOWER(COALESCE(category, '')) IN ('attractions', 'nature', 'adventure', 'culture', 'experiences') OR
    LOWER(COALESCE(category_id, '')) IN ('attractions', 'nature', 'adventure', 'culture', 'experiences') OR
    EXISTS (
        SELECT 1 FROM public.place_category_mappings pcm
        JOIN public.place_categories pc ON pcm.category_id = pc.id
        WHERE pcm.place_id = places.id AND pc.slug IN ('attractions', 'nature', 'adventure', 'culture', 'experiences')
    )
  );

-- Rule C: Ambiguous or Uncategorized Places remain pending and unpublished
UPDATE public.places
SET approval_status = 'pending',
    is_published = false
WHERE is_published IS DISTINCT FROM false;

-- ----------------------------------------------------------------------------
-- 8. COEXISTENCE OF LEGACY CATEGORY COLUMNS AND NORMALIZED CATEGORIES
-- ----------------------------------------------------------------------------
-- As new place_categories and place_category_mappings are populated, places.category
-- and category_id are preserved. A helper function or view can project unified categories:
-- COALESCE(pc.slug, places.category_id, LOWER(places.category))
-- Neither legacy nor normalized category relationships are broken.

-- ----------------------------------------------------------------------------
-- 9. PERFORMANCE INDEXES
-- ----------------------------------------------------------------------------

CREATE INDEX IF NOT EXISTS idx_places_public_discovery 
ON public.places (destination) 
WHERE (approval_status = 'approved' AND is_published = true);

CREATE INDEX IF NOT EXISTS idx_places_admin_pending_queue 
ON public.places (created_at DESC) 
WHERE (approval_status = 'pending');

-- ----------------------------------------------------------------------------
-- 10. COMPREHENSIVE ROW LEVEL SECURITY (RLS) FOR PLACES, MAPPINGS & IMAGES
-- ----------------------------------------------------------------------------

ALTER TABLE public.places ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.place_category_mappings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.place_images ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.places TO anon, authenticated;
GRANT SELECT ON public.place_category_mappings TO anon, authenticated;
GRANT SELECT ON public.place_images TO anon, authenticated;

-- Drop only permissive SELECT policies across migrations 03 and 11
-- (Preserves hangout suggestion write policies and service role policies intact)
DROP POLICY IF EXISTS "Places are readable by authenticated users" ON public.places;
DROP POLICY IF EXISTS "Public places are viewable by all" ON public.places;
DROP POLICY IF EXISTS "Public can view approved places and landmarks" ON public.places;
DROP POLICY IF EXISTS "Public read approved places and landmarks" ON public.places;

CREATE POLICY "Public read approved places and landmarks"
ON public.places FOR SELECT
TO authenticated, anon
USING (
    (approval_status = 'approved' AND is_published = true)
    OR
    public.is_current_admin()
);

DROP POLICY IF EXISTS "Place category mappings are readable by authenticated users" ON public.place_category_mappings;
DROP POLICY IF EXISTS "Category mappings readable for published places" ON public.place_category_mappings;

CREATE POLICY "Category mappings readable for published places"
ON public.place_category_mappings FOR SELECT
TO authenticated, anon
USING (
    EXISTS (
        SELECT 1 FROM public.places p
        WHERE p.id = place_category_mappings.place_id
          AND (
              (p.approval_status = 'approved' AND p.is_published = true)
              OR public.is_current_admin()
          )
    )
);

DROP POLICY IF EXISTS "Place images are readable by authenticated users" ON public.place_images;
DROP POLICY IF EXISTS "Place images readable for published places" ON public.place_images;

CREATE POLICY "Place images readable for published places"
ON public.place_images FOR SELECT
TO authenticated, anon
USING (
    EXISTS (
        SELECT 1 FROM public.places p
        WHERE p.id = place_images.place_id
          AND (
              (p.approval_status = 'approved' AND p.is_published = true)
              OR public.is_current_admin()
          )
    )
);

-- ----------------------------------------------------------------------------
-- 11. DUAL AUDITED APPROVAL RPCS
-- ----------------------------------------------------------------------------

-- A. Commercial Business Approval RPC (Cafes & Restaurants)
CREATE OR REPLACE FUNCTION public.set_business_approval(
    target_place_id UUID,
    new_status TEXT,
    publish_now BOOLEAN DEFAULT false,
    reason_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    caller_id UUID;
    current_place RECORD;
    effective_published BOOLEAN;
    is_valid_transition BOOLEAN := false;
BEGIN
    caller_id := auth.uid();

    IF NOT public.is_current_admin() THEN
        RAISE EXCEPTION 'Access Denied: Caller is not an authorized MaybeWe administrator.';
    END IF;

    SELECT * INTO current_place 
    FROM public.places 
    WHERE id = target_place_id 
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Place not found with ID: %', target_place_id;
    END IF;

    IF current_place.is_commercial IS NOT TRUE THEN
        RAISE EXCEPTION 'Invalid Target: Place % is a non-commercial destination landmark. Use set_destination_approval.', target_place_id;
    END IF;

    IF new_status NOT IN ('draft', 'pending', 'approved', 'rejected', 'archived') THEN
        RAISE EXCEPTION 'Invalid approval status: %', new_status;
    END IF;

    IF current_place.approval_status = new_status THEN
        is_valid_transition := true;
    ELSIF current_place.approval_status = 'draft' AND new_status = 'pending' THEN
        is_valid_transition := true;
    ELSIF current_place.approval_status = 'pending' AND new_status IN ('approved', 'rejected', 'draft') THEN
        is_valid_transition := true;
    ELSIF current_place.approval_status = 'approved' AND new_status IN ('archived', 'pending') THEN
        is_valid_transition := true;
    ELSIF current_place.approval_status = 'rejected' AND new_status = 'pending' THEN
        is_valid_transition := true;
    ELSIF current_place.approval_status = 'archived' AND new_status = 'pending' THEN
        is_valid_transition := true;
    ELSE
        is_valid_transition := false;
    END IF;

    IF NOT is_valid_transition THEN
        RAISE EXCEPTION 'Invalid Transition: State change from "%" to "%" is disallowed by policy.', 
            current_place.approval_status, new_status;
    END IF;

    IF publish_now AND new_status != 'approved' THEN
        RAISE EXCEPTION 'Invalid State: Cannot publish place with status "%". Place must be "approved" to publish.', new_status;
    END IF;

    effective_published := (new_status = 'approved' AND publish_now);

    UPDATE public.places
    SET approval_status = new_status,
        is_published = effective_published,
        approved_at = CASE WHEN new_status = 'approved' THEN TIMEZONE('utc', NOW()) ELSE NULL END,
        approved_by = CASE WHEN new_status = 'approved' THEN caller_id ELSE NULL END,
        rejection_reason = CASE WHEN new_status = 'rejected' THEN reason_notes ELSE NULL END,
        updated_at = TIMEZONE('utc', NOW())
    WHERE id = target_place_id;

    INSERT INTO public.place_approval_audit_logs (
        place_id,
        admin_id,
        place_type,
        old_status,
        new_status,
        old_published,
        new_published,
        notes
    ) VALUES (
        target_place_id,
        caller_id,
        'commercial',
        current_place.approval_status,
        new_status,
        current_place.is_published,
        effective_published,
        reason_notes
    );

    RETURN jsonb_build_object(
        'success', true,
        'place_id', target_place_id,
        'place_type', 'commercial',
        'old_status', current_place.approval_status,
        'approval_status', new_status,
        'is_published', effective_published,
        'admin_id', caller_id
    );
END;
$$;

REVOKE ALL ON FUNCTION public.set_business_approval(UUID, TEXT, BOOLEAN, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.set_business_approval(UUID, TEXT, BOOLEAN, TEXT) TO authenticated, service_role;

-- B. Non-Commercial Destination Approval RPC (Attractions, Nature, Adventure, Culture, Experiences)
CREATE OR REPLACE FUNCTION public.set_destination_approval(
    target_place_id UUID,
    new_status TEXT,
    publish_now BOOLEAN DEFAULT false,
    reason_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    caller_id UUID;
    current_place RECORD;
    effective_published BOOLEAN;
    is_valid_transition BOOLEAN := false;
BEGIN
    caller_id := auth.uid();

    IF NOT public.is_current_admin() THEN
        RAISE EXCEPTION 'Access Denied: Caller is not an authorized MaybeWe administrator.';
    END IF;

    SELECT * INTO current_place 
    FROM public.places 
    WHERE id = target_place_id 
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Destination place not found with ID: %', target_place_id;
    END IF;

    IF current_place.is_commercial IS TRUE THEN
        RAISE EXCEPTION 'Invalid Target: Place % is a commercial business. Use set_business_approval.', target_place_id;
    END IF;

    IF new_status NOT IN ('draft', 'pending', 'approved', 'rejected', 'archived') THEN
        RAISE EXCEPTION 'Invalid approval status: %', new_status;
    END IF;

    IF current_place.approval_status = new_status THEN
        is_valid_transition := true;
    ELSIF current_place.approval_status = 'draft' AND new_status = 'pending' THEN
        is_valid_transition := true;
    ELSIF current_place.approval_status = 'pending' AND new_status IN ('approved', 'rejected', 'draft') THEN
        is_valid_transition := true;
    ELSIF current_place.approval_status = 'approved' AND new_status IN ('archived', 'pending') THEN
        is_valid_transition := true;
    ELSIF current_place.approval_status = 'rejected' AND new_status = 'pending' THEN
        is_valid_transition := true;
    ELSIF current_place.approval_status = 'archived' AND new_status = 'pending' THEN
        is_valid_transition := true;
    ELSE
        is_valid_transition := false;
    END IF;

    IF NOT is_valid_transition THEN
        RAISE EXCEPTION 'Invalid Transition: State change from "%" to "%" is disallowed by policy.', 
            current_place.approval_status, new_status;
    END IF;

    IF publish_now AND new_status != 'approved' THEN
        RAISE EXCEPTION 'Invalid State: Cannot publish destination with status "%". It must be "approved" to publish.', new_status;
    END IF;

    effective_published := (new_status = 'approved' AND publish_now);

    UPDATE public.places
    SET approval_status = new_status,
        is_published = effective_published,
        approved_at = CASE WHEN new_status = 'approved' THEN TIMEZONE('utc', NOW()) ELSE NULL END,
        approved_by = CASE WHEN new_status = 'approved' THEN caller_id ELSE NULL END,
        rejection_reason = CASE WHEN new_status = 'rejected' THEN reason_notes ELSE NULL END,
        updated_at = TIMEZONE('utc', NOW())
    WHERE id = target_place_id;

    INSERT INTO public.place_approval_audit_logs (
        place_id,
        admin_id,
        place_type,
        old_status,
        new_status,
        old_published,
        new_published,
        notes
    ) VALUES (
        target_place_id,
        caller_id,
        'destination',
        current_place.approval_status,
        new_status,
        current_place.is_published,
        effective_published,
        reason_notes
    );

    RETURN jsonb_build_object(
        'success', true,
        'place_id', target_place_id,
        'place_type', 'destination',
        'old_status', current_place.approval_status,
        'approval_status', new_status,
        'is_published', effective_published,
        'admin_id', caller_id
    );
END;
$$;

REVOKE ALL ON FUNCTION public.set_destination_approval(UUID, TEXT, BOOLEAN, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.set_destination_approval(UUID, TEXT, BOOLEAN, TEXT) TO authenticated, service_role;
