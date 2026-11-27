import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';

describe('RLS 42P17 Infinite Recursion Investigation and Repair Suite', () => {
  const mig28Path = path.resolve('supabase/migrations/28_enforce_verified_rls_production.sql');
  const mig30Path = path.resolve('supabase/migrations/30_fix_live_location_rls_recursion.sql');
  const liveLocPath = path.resolve('frontend/lib/liveLocation.js');

  const mig28Sql = fs.readFileSync(mig28Path, 'utf8');
  const mig30Sql = fs.readFileSync(mig30Path, 'utf8');
  const liveLocCode = fs.readFileSync(liveLocPath, 'utf8');

  it('1. Pinpoints exact recursive subqueries in Migration 28 UPDATE policy', () => {
    // Migration 28 defined "Owners can update their own active live location"
    assert.match(mig28Sql, /CREATE POLICY "Owners can update their own active live location"/);

    // Pinpoint the 5 recursive subqueries selecting from live_location_sessions inside the policy on live_location_sessions
    assert.match(mig28Sql, /owner_user_id = \(SELECT l\.owner_user_id FROM public\.live_location_sessions l/);
    assert.match(mig28Sql, /target_user_id IS NOT DISTINCT FROM \(SELECT l\.target_user_id FROM public\.live_location_sessions l/);
    assert.match(mig28Sql, /chat_group_id IS NOT DISTINCT FROM \(SELECT l\.chat_group_id FROM public\.live_location_sessions l/);
    assert.match(mig28Sql, /match_id IS NOT DISTINCT FROM \(SELECT l\.match_id FROM public\.live_location_sessions l/);
    assert.match(mig28Sql, /\(SELECT l\.status FROM public\.live_location_sessions l WHERE l\.id = live_location_sessions\.id\) = 'active'/);
  });

  it('2. Verifies Migration 30 eliminates self-referencing subqueries in UPDATE RLS policy', () => {
    // The recreated UPDATE policy must NOT contain any subquery on live_location_sessions
    const updatePolicyMatch = mig30Sql.match(/CREATE POLICY "Owners can update their own active live location"[\s\S]*?;/);
    assert.ok(updatePolicyMatch, 'Recreated policy must exist in Migration 30');
    const updatePolicySql = updatePolicyMatch[0];

    assert.doesNotMatch(updatePolicySql, /SELECT/i, 'UPDATE RLS policy must contain zero SELECT subqueries');
    assert.match(updatePolicySql, /USING \(\s*auth\.uid\(\) = owner_user_id\s*\)/);
    assert.match(updatePolicySql, /WITH CHECK \(\s*auth\.uid\(\) = owner_user_id\s*\)/);
  });

  it('3. Verifies Migration 30 implements BEFORE UPDATE trigger for column immutability & transition rules', () => {
    // Check trigger function definition
    assert.match(mig30Sql, /CREATE OR REPLACE FUNCTION public\.validate_live_location_session_update\(\)/);
    assert.match(mig30Sql, /SECURITY DEFINER/);
    assert.match(mig30Sql, /SET search_path = public, pg_temp/);

    // Verify auth.uid() check against OLD.owner_user_id
    assert.match(mig30Sql, /auth\.uid\(\) <> OLD\.owner_user_id/);

    // Verify column immutability rules without SQL subqueries (direct OLD vs NEW tuple comparison)
    assert.match(mig30Sql, /NEW\.owner_user_id <> OLD\.owner_user_id/);
    assert.match(mig30Sql, /NEW\.target_user_id IS DISTINCT FROM OLD\.target_user_id/);
    assert.match(mig30Sql, /NEW\.chat_group_id IS DISTINCT FROM OLD\.chat_group_id/);
    assert.match(mig30Sql, /NEW\.match_id IS DISTINCT FROM OLD\.match_id/);

    // Verify state transition protections:
    // - Stopping permitted for verified or unverified owners
    assert.match(mig30Sql, /IF NEW\.status = 'stopped' THEN/);
    // - Prohibit modifying stopped or expired session
    assert.match(mig30Sql, /IF OLD\.status = 'stopped' THEN/);
    assert.match(mig30Sql, /IF OLD\.status = 'expired' THEN/);
    assert.match(mig30Sql, /IF OLD\.expires_at <= v_now AND NEW\.status <> 'expired' THEN/);
    // - Active update requires verified user
    assert.match(mig30Sql, /IF NOT public\.is_verified_user\(auth\.uid\(\)\) THEN/);

    // Trigger binding
    assert.match(mig30Sql, /BEFORE UPDATE ON public\.live_location_sessions/);
    assert.match(mig30Sql, /EXECUTE FUNCTION public\.validate_live_location_session_update\(\)/);
  });

  it('4. Verifies Migration 30 upgrades stop_live_location_session RPC to SECURITY DEFINER', () => {
    assert.match(mig30Sql, /CREATE OR REPLACE FUNCTION public\.stop_live_location_session\(p_session_id UUID\)/);
    assert.match(mig30Sql, /SECURITY DEFINER/);
    assert.match(mig30Sql, /SET search_path = public, pg_temp/);

    // Validates auth.uid() directly, never trusts caller ID
    assert.match(mig30Sql, /v_uid UUID := auth\.uid\(\);/);
    assert.match(mig30Sql, /IF v_uid IS NULL THEN/);
    assert.match(mig30Sql, /WHERE id = p_session_id\s+AND owner_user_id = v_uid/);

    // Permissions restricted
    assert.match(mig30Sql, /REVOKE ALL ON FUNCTION public\.stop_live_location_session\(UUID\) FROM PUBLIC/);
    assert.match(mig30Sql, /GRANT EXECUTE ON FUNCTION public\.stop_live_location_session\(UUID\) TO authenticated/);
  });

  it('5. Verifies stopLiveLocationSession in frontend handles both RPC and Direct update without recursion', () => {
    // RPC invocation
    assert.match(liveLocCode, /supabase\.rpc\('stop_live_location_session', \{ p_session_id: sessionId \}\)/);
    // Direct update fallback
    assert.match(liveLocCode, /supabase\s*\.from\('live_location_sessions'\)\s*\.update\(\{/);
    // Status and stopped_at set
    assert.match(liveLocCode, /status:\s*'stopped'/);
    assert.match(liveLocCode, /stopped_at:\s*nowIso/);
    // Verifies updateSuccess before reporting success
    assert.match(liveLocCode, /if \(!updateSuccess && stopError\)/);
    assert.match(liveLocCode, /if \(!updateSuccess\)/);
  });
});
