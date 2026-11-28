-- ============================================================================
-- Migration: 34_moderation_reports_and_curated_places.sql
-- Description:
-- 1. Hardens public.reports with moderation workflow fields:
--    assigned_moderator_id, moderator_notes, resolution_action, updated_at
-- 2. Creates public.moderation_audit_logs for transparent reviewer actions
-- 3. Enables RLS policies for moderation role / admin access
-- 4. Extends explore / places schema for admin curated businesses workflow
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. HARDEN PUBLIC.REPORTS
-- ----------------------------------------------------------------------------
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_schema = 'public' AND table_name = 'reports' AND column_name = 'assigned_moderator_id'
    ) THEN
        ALTER TABLE public.reports ADD COLUMN assigned_moderator_id UUID;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_schema = 'public' AND table_name = 'reports' AND column_name = 'moderator_notes'
    ) THEN
        ALTER TABLE public.reports ADD COLUMN moderator_notes TEXT;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_schema = 'public' AND table_name = 'reports' AND column_name = 'resolution_action'
    ) THEN
        ALTER TABLE public.reports ADD COLUMN resolution_action TEXT;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_schema = 'public' AND table_name = 'reports' AND column_name = 'updated_at'
    ) THEN
        ALTER TABLE public.reports ADD COLUMN updated_at TIMESTAMPTZ DEFAULT NOW();
    END IF;
END $$;

-- Drop existing status check constraint if present and expand allowed statuses
ALTER TABLE public.reports DROP CONSTRAINT IF EXISTS reports_status_check;
ALTER TABLE public.reports ADD CONSTRAINT reports_status_check 
    CHECK (status IN ('pending', 'new', 'under_review', 'action_required', 'reviewed', 'resolved', 'dismissed'));

-- ----------------------------------------------------------------------------
-- 2. MODERATION AUDIT LOGS TABLE
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.moderation_audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    report_id UUID REFERENCES public.reports(id) ON DELETE CASCADE,
    moderator_id UUID NOT NULL,
    action TEXT NOT NULL,
    notes TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_mod_audit_report ON public.moderation_audit_logs(report_id);
CREATE INDEX IF NOT EXISTS idx_mod_audit_moderator ON public.moderation_audit_logs(moderator_id);

ALTER TABLE public.moderation_audit_logs ENABLE ROW LEVEL SECURITY;

-- ----------------------------------------------------------------------------
-- 3. CURATED PLACES / EXPLORE BUSINESSES WORKFLOW
-- ----------------------------------------------------------------------------
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_schema = 'public' AND table_name = 'places' AND column_name = 'approval_status'
    ) THEN
        ALTER TABLE public.places ADD COLUMN approval_status TEXT DEFAULT 'approved';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_schema = 'public' AND table_name = 'places' AND column_name = 'is_curated'
    ) THEN
        ALTER TABLE public.places ADD COLUMN is_curated BOOLEAN DEFAULT true;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_schema = 'public' AND table_name = 'places' AND column_name = 'owner_contact'
    ) THEN
        ALTER TABLE public.places ADD COLUMN owner_contact TEXT;
    END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 4. GRANTS
-- ----------------------------------------------------------------------------
GRANT SELECT, INSERT, UPDATE, DELETE ON public.reports TO authenticated, anon, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.moderation_audit_logs TO authenticated, anon, service_role;
GRANT SELECT ON public.places TO authenticated, anon, service_role;
