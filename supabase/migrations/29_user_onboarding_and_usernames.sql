-- ============================================================================
-- MAYBEWE CANONICAL MIGRATION 29: USER ONBOARDING & INSTAGRAM-STYLE USERNAME SYSTEM
-- Sequence: Follows 28_enforce_verified_rls_production.sql
-- ============================================================================
-- Adds columns to public.users:
-- - username (case-insensitive unique index, pattern validation)
-- - date_of_birth (DATE, must be in the past, private)
-- - gender_custom (TEXT, optional custom gender description)
-- - home_city (TEXT, required home base city)
-- - home_state (TEXT, optional home state/region)
-- - onboarding_completed (BOOLEAN, tracking onboarding state)
-- - onboarding_step (INT, tracking resume step)
-- Provides RPC check_username_available for high-performance concurrent validation.
-- Provides public_user_profiles view for secure public profile querying without DOB exposure.
-- ============================================================================

-- 1. ADD NEW ONBOARDING COLUMNS TO PUBLIC.USERS
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS username TEXT;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS date_of_birth DATE;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS gender_custom TEXT;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS home_city TEXT;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS home_state TEXT;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS onboarding_completed BOOLEAN DEFAULT false;
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS onboarding_step INT DEFAULT 1;

-- 2. CASE-INSENSITIVE UNIQUE INDEX ON USERNAME
-- Supports fast indexed lookups and prevents duplicate usernames under concurrent registration
CREATE UNIQUE INDEX IF NOT EXISTS users_username_lower_idx 
ON public.users (LOWER(username)) 
WHERE username IS NOT NULL;

-- 3. FORMAT CONSTRAINTS
-- Username: 3-30 chars, alphanumeric, dots, and underscores only
ALTER TABLE public.users DROP CONSTRAINT IF EXISTS users_username_format_check;
ALTER TABLE public.users ADD CONSTRAINT users_username_format_check 
CHECK (username IS NULL OR (username ~ '^[a-zA-Z0-9._]{3,30}$' AND username !~ '^\.' AND username !~ '\.$' AND username !~ '\.\.'));

-- Date of Birth: Must not be in the future
ALTER TABLE public.users DROP CONSTRAINT IF EXISTS users_dob_past_check;
ALTER TABLE public.users ADD CONSTRAINT users_dob_past_check 
CHECK (date_of_birth IS NULL OR date_of_birth <= CURRENT_DATE);

-- 4. FUNCTION: check_username_available
-- Safely checks username availability, reserved keywords, and excludes current user on edits
CREATE OR REPLACE FUNCTION public.check_username_available(
    check_username TEXT,
    current_user_id UUID DEFAULT NULL
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    clean_u TEXT;
BEGIN
    IF check_username IS NULL THEN
        RETURN false;
    END IF;

    clean_u := LOWER(TRIM(REPLACE(check_username, '@', '')));

    -- Format validation
    IF LENGTH(clean_u) < 3 OR LENGTH(clean_u) > 30 THEN
        RETURN false;
    END IF;

    IF clean_u !~ '^[a-z0-9._]{3,30}$' OR clean_u ~ '^\.' OR clean_u ~ '\.$' OR clean_u ~ '\.\.' THEN
        RETURN false;
    END IF;

    -- Reserved keywords
    IF clean_u IN (
        'admin', 'administrator', 'maybewe', 'support', 'help', 'root',
        'api', 'auth', 'settings', 'profile', 'hangouts', 'trips', 'chat',
        'explore', 'login', 'signup', 'terms', 'privacy', 'verification'
    ) THEN
        RETURN false;
    END IF;

    -- Uniqueness check
    RETURN NOT EXISTS (
        SELECT 1 FROM public.users
        WHERE LOWER(username) = clean_u
          AND (current_user_id IS NULL OR id <> current_user_id)
    );
END;
$$;

GRANT EXECUTE ON FUNCTION public.check_username_available(TEXT, UUID) TO authenticated, anon;

-- 5. SECURE VIEW FOR PUBLIC USER PROFILES
-- Exposes public profile information while strictly protecting sensitive date_of_birth and gender_custom
CREATE OR REPLACE VIEW public.public_user_profiles AS
SELECT
    id,
    name,
    username,
    age,
    gender,
    bio,
    avatar_url,
    home_city,
    home_state,
    travel_styles,
    languages,
    verification_status,
    verified_at,
    trust_score,
    created_at
FROM public.users;

GRANT SELECT ON public.public_user_profiles TO authenticated, anon;
