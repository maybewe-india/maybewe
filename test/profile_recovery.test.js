// ============================================================================
// Focused Unit Tests for Profile Recovery & Updates in MaybeWe
// Tests:
// 1. Existing-profile updates (successful update path & DB error handling)
// 2. Missing-profile recovery (successful upsert path & DB error handling)
// 3. Validation: age < 18, missing age, missing name
// 4. Security: client cannot self-verify (strips 'verified', preserves 'pending' or 'not_started')
// 5. Demo-mode updates and age validation
// ============================================================================

const assert = require('assert');

console.log('🧪 RUNNING FOCUSED TESTS: PROFILE RECOVERY & UPDATEPROFILE...\n');

// Mock helpers to simulate Supabase and AsyncStorage
function createMockContext({
  supabaseConfigured = true,
  initialProfile = null,
  sessionUser = { id: 'test-user-123', email: 'traveler@maybewe.in', user_metadata: {} },
  dbUpdateResult = { data: null, error: null },
  dbUpsertResult = { data: null, error: null },
  verifStatusInDb = null,
} = {}) {
  const asyncStorageData = {};

  const mockAsyncStorage = {
    getItem: async (key) => asyncStorageData[key] || null,
    setItem: async (key, val) => { asyncStorageData[key] = String(val); },
    removeItem: async (key) => { delete asyncStorageData[key]; },
  };

  const dbCalls = {
    updates: [],
    upserts: [],
    authUpdates: [],
  };

  const mockSupabase = {
    auth: {
      getUser: async () => ({ data: { user: sessionUser }, error: null }),
      updateUser: async (payload) => {
        dbCalls.authUpdates.push(payload);
        return { data: payload, error: null };
      },
    },
    from: (table) => {
      if (table === 'user_verifications') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: verifStatusInDb ? { status: verifStatusInDb } : null,
                error: null,
              }),
            }),
          }),
        };
      }
      if (table === 'users') {
        return {
          update: (fields) => {
            dbCalls.updates.push(fields);
            return {
              eq: (col, val) => ({
                select: () => ({
                  maybeSingle: async () => dbUpdateResult,
                }),
              }),
            };
          },
          upsert: (payload, opts) => {
            dbCalls.upserts.push({ payload, opts });
            return {
              select: () => ({
                single: async () => dbUpsertResult,
              }),
            };
          },
        };
      }
      throw new Error(`Unexpected table: ${table}`);
    },
  };

  return {
    mockAsyncStorage,
    mockSupabase,
    dbCalls,
    asyncStorageData,
  };
}

// Extract updateProfile logic to test it directly against mock dependencies
function buildUpdateProfileFn({
  mockSupabase,
  mockAsyncStorage,
  isSupabaseConfigured,
  session,
  profile,
  setProfile,
}) {
  const AsyncStorage = mockAsyncStorage;
  const supabase = mockSupabase;
  const DEMO_PROFILE_KEY = '@solo_traveler_demo_profile';

  return async function updateProfile(updates) {
    try {
      let activeUser = session?.user;
      if (!activeUser && isSupabaseConfigured) {
        try {
          const { data: userData } = await supabase.auth.getUser();
          if (userData?.user) activeUser = userData.user;
        } catch {}
      }

      if (isSupabaseConfigured && activeUser) {
        const userId = activeUser.id;
        const sanitizedUpdates = { ...updates };
        delete sanitizedUpdates.verified_at;
        delete sanitizedUpdates.needsProfileRepair;
        delete sanitizedUpdates.profileError;

        if (
          sanitizedUpdates.verification_status &&
          ['verified', 'failed', 'rejected'].includes(sanitizedUpdates.verification_status)
        ) {
          delete sanitizedUpdates.verification_status;
        }

        const VALID_DB_COLUMNS = [
          'name', 'age', 'gender', 'bio', 'avatar_url',
          'travel_styles', 'languages', 'theme_preference',
          'subscription_tier'
        ];
        const dbUpdates = {};
        for (const key of Object.keys(sanitizedUpdates)) {
          if (VALID_DB_COLUMNS.includes(key)) {
            dbUpdates[key] = sanitizedUpdates[key];
          }
        }

        if (sanitizedUpdates.age !== undefined) {
          const parsedAge = parseInt(sanitizedUpdates.age, 10);
          if (isNaN(parsedAge) || parsedAge < 18) {
            return {
              success: false,
              error: 'You must be at least 18 years old to join MaybeWe.',
            };
          }
          dbUpdates.age = parsedAge;
        }

        let updatedDbData = null;
        const isKnownMissing = Boolean(profile?.needsProfileRepair);

        if (!isKnownMissing && Object.keys(dbUpdates).length > 0) {
          const { data, error } = await supabase
            .from('users')
            .update(dbUpdates)
            .eq('id', userId)
            .select()
            .maybeSingle();

          if (error) {
            return {
              success: false,
              error: `Failed to update profile: ${error.message || 'Database error'}`,
            };
          }

          if (data) {
            updatedDbData = data;
          }
        }

        if (updatedDbData || (!isKnownMissing && Object.keys(dbUpdates).length === 0 && profile && profile.id === userId)) {
          try {
            await supabase.auth.updateUser({
              data: {
                ...(activeUser.user_metadata || session?.user?.user_metadata || {}),
                ...updates,
              },
            });
          } catch (authMetaErr) {}

          if (updates.city) {
            const locObj = {
              city: updates.city,
              district: updates.city,
              state: updates.state || 'Andhra Pradesh',
              country: 'India',
              status: 'granted',
              isGPS: false,
            };
            AsyncStorage.setItem('@maybewe_user_location', JSON.stringify(locObj)).catch(() => {});
          }

          const merged = {
            ...(profile || {}),
            ...(updatedDbData || {}),
            ...updates,
          };
          delete merged.needsProfileRepair;
          delete merged.profileError;

          setProfile(merged);
          AsyncStorage.setItem('@maybewe_cached_profile', JSON.stringify(merged)).catch(() => {});
          return { success: true, profile: merged };
        }

        const meta = activeUser.user_metadata || session?.user?.user_metadata || {};
        const candName = (updates.name && typeof updates.name === 'string' && updates.name.trim().length > 0)
          ? updates.name.trim()
          : (meta.name && typeof meta.name === 'string' && meta.name.trim().length > 0
              ? meta.name.trim()
              : (meta.full_name && typeof meta.full_name === 'string' && meta.full_name.trim().length > 0
                  ? meta.full_name.trim()
                  : null));

        const rawAge = updates.age !== undefined ? updates.age : meta.age;
        const candAge = parseInt(rawAge, 10);
        const hasValidAge = !isNaN(candAge) && candAge >= 18;

        if (!candName) {
          return {
            success: false,
            error: 'User profile row is missing in the database and full name is required. Profile completion is required.',
          };
        }

        if (!hasValidAge) {
          return {
            success: false,
            error: 'User profile row is missing in the database and a valid age (18 or older) is required. Profile completion is required.',
          };
        }

        let preservedVerifStatus = 'not_started';
        if (profile?.verification_status === 'pending' || sanitizedUpdates.verification_status === 'pending') {
          preservedVerifStatus = 'pending';
        } else {
          try {
            const { data: verif } = await supabase
              .from('user_verifications')
              .select('status')
              .eq('user_id', userId)
              .maybeSingle();
            if (verif?.status === 'pending') {
              preservedVerifStatus = 'pending';
            }
          } catch {}
        }

        const recoveryPayload = {
          id: userId,
          name: candName,
          age: candAge,
          gender: updates.gender || meta.gender || 'Not specified',
          bio: updates.bio !== undefined ? updates.bio : (meta.bio || ''),
          avatar_url: updates.avatar_url || meta.avatar_url || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=500&auto=format&fit=crop&q=80',
          travel_styles: Array.isArray(updates.travel_styles)
            ? updates.travel_styles
            : (Array.isArray(meta.travel_styles) ? meta.travel_styles : []),
          languages: Array.isArray(updates.languages)
            ? updates.languages
            : (Array.isArray(meta.languages) ? meta.languages : ['English']),
          verification_status: preservedVerifStatus === 'pending' ? 'pending' : 'not_started',
          trust_score: 5.00,
          subscription_tier: 'free',
          theme_preference: updates.theme_preference || profile?.theme_preference || 'light',
        };

        const { data: upsertData, error: upsertError } = await supabase
          .from('users')
          .upsert([recoveryPayload], { onConflict: 'id' })
          .select()
          .single();

        if (upsertError) {
          return {
            success: false,
            error: `Failed to create profile: ${upsertError.message || 'Database error'}`,
          };
        }

        try {
          await supabase.auth.updateUser({
            data: {
              ...(activeUser.user_metadata || session?.user?.user_metadata || {}),
              name: candName,
              age: candAge,
              gender: recoveryPayload.gender,
              ...updates,
            },
          });
        } catch (authMetaErr) {}

        if (updates.city) {
          const locObj = {
            city: updates.city,
            district: updates.city,
            state: updates.state || 'Andhra Pradesh',
            country: 'India',
            status: 'granted',
            isGPS: false,
          };
          AsyncStorage.setItem('@maybewe_user_location', JSON.stringify(locObj)).catch(() => {});
        }

        const userEmail = activeUser.email || session?.user?.email;
        const recoveredProfile = {
          ...upsertData,
          email: upsertData.email || userEmail,
        };
        delete recoveredProfile.needsProfileRepair;
        delete recoveredProfile.profileError;

        setProfile(recoveredProfile);
        AsyncStorage.setItem('@maybewe_cached_profile', JSON.stringify(recoveredProfile)).catch(() => {});
        return { success: true, profile: recoveredProfile };
      } else {
        if (updates.age !== undefined) {
          const parsedAge = parseInt(updates.age, 10);
          if (isNaN(parsedAge) || parsedAge < 18) {
            return {
              success: false,
              error: 'You must be at least 18 years old to join MaybeWe.',
            };
          }
        }
        const updated = { ...(profile || {}), ...updates };
        delete updated.needsProfileRepair;
        delete updated.profileError;
        await AsyncStorage.setItem(DEMO_PROFILE_KEY, JSON.stringify(updated));
        setProfile(updated);
        return { success: true, profile: updated };
      }
    } catch (error) {
      return { success: false, error: error.message };
    }
  };
}

// TEST CASES
(async () => {
  // Test 1: Normal existing-profile update
  console.log('--- Test 1: Normal Existing Profile Update ---');
  {
    let currentProfile = {
      id: 'user-001',
      name: 'Priya Sharma',
      age: 25,
      bio: 'Lover of mountain trails',
      verification_status: 'verified',
    };
    const ctx = createMockContext({
      sessionUser: { id: 'user-001' },
      initialProfile: currentProfile,
      dbUpdateResult: {
        data: { id: 'user-001', name: 'Priya Sharma', bio: 'Updated bio: Hill station wanderer', age: 26 },
        error: null,
      },
    });

    const updateProfile = buildUpdateProfileFn({
      mockSupabase: ctx.mockSupabase,
      mockAsyncStorage: ctx.mockAsyncStorage,
      isSupabaseConfigured: true,
      session: { user: { id: 'user-001' } },
      profile: currentProfile,
      setProfile: (p) => { currentProfile = p; },
    });

    const res = await updateProfile({ bio: 'Updated bio: Hill station wanderer', age: 26 });
    assert.strictEqual(res.success, true, 'Existing update must succeed');
    assert.strictEqual(res.profile.bio, 'Updated bio: Hill station wanderer');
    assert.strictEqual(res.profile.age, 26);
    assert.strictEqual(ctx.dbCalls.updates.length, 1, 'Should call supabase update');
    assert.strictEqual(ctx.dbCalls.upserts.length, 0, 'Should not call upsert for existing profile');
    console.log('✅ Test 1 passed: Existing profile update succeeded without triggering recovery.\n');
  }

  // Test 2: Database update error handling for existing profile
  console.log('--- Test 2: Database Update Error Handling ---');
  {
    let currentProfile = { id: 'user-001', name: 'Priya Sharma', age: 25 };
    const ctx = createMockContext({
      sessionUser: { id: 'user-001' },
      initialProfile: currentProfile,
      dbUpdateResult: { data: null, error: { message: 'Network connection lost' } },
    });

    const updateProfile = buildUpdateProfileFn({
      mockSupabase: ctx.mockSupabase,
      mockAsyncStorage: ctx.mockAsyncStorage,
      isSupabaseConfigured: true,
      session: { user: { id: 'user-001' } },
      profile: currentProfile,
      setProfile: (p) => { currentProfile = p; },
    });

    const res = await updateProfile({ bio: 'New bio' });
    assert.strictEqual(res.success, false, 'Should report failure on DB error');
    assert.ok(res.error.includes('Network connection lost'), 'Should return DB error message');
    console.log('✅ Test 2 passed: Database update error reported accurately.\n');
  }

  // Test 3: Missing-profile recovery upsert when row is missing
  console.log('--- Test 3: Missing-Profile Recovery Upsert ---');
  {
    let currentProfile = {
      id: 'google-user-999',
      needsProfileRepair: true,
      profileError: 'Missing public.users row',
      verification_status: 'pending',
    };

    const ctx = createMockContext({
      sessionUser: {
        id: 'google-user-999',
        email: 'rohan.verma@gmail.com',
        user_metadata: { full_name: 'Rohan Verma' },
      },
      initialProfile: currentProfile,
      dbUpdateResult: { data: null, error: null }, // Row does not exist
      dbUpsertResult: {
        data: {
          id: 'google-user-999',
          name: 'Rohan Verma',
          age: 24,
          verification_status: 'pending',
          subscription_tier: 'free',
        },
        error: null,
      },
      verifStatusInDb: 'pending',
    });

    const updateProfile = buildUpdateProfileFn({
      mockSupabase: ctx.mockSupabase,
      mockAsyncStorage: ctx.mockAsyncStorage,
      isSupabaseConfigured: true,
      session: { user: { id: 'google-user-999', email: 'rohan.verma@gmail.com' } },
      profile: currentProfile,
      setProfile: (p) => { currentProfile = p; },
    });

    const res = await updateProfile({ name: 'Rohan Verma', age: 24 });
    assert.strictEqual(res.success, true, 'Recovery upsert must succeed');
    assert.strictEqual(res.profile.name, 'Rohan Verma');
    assert.strictEqual(res.profile.age, 24);
    assert.strictEqual(res.profile.needsProfileRepair, undefined, 'needsProfileRepair flag must be cleared');
    assert.strictEqual(ctx.dbCalls.upserts.length, 1, 'Must execute upsert on users table');
    assert.strictEqual(ctx.dbCalls.upserts[0].payload[0].id, 'google-user-999');
    assert.strictEqual(ctx.dbCalls.upserts[0].payload[0].age, 24);
    assert.strictEqual(ctx.dbCalls.upserts[0].payload[0].verification_status, 'pending', 'Must preserve pending verification');
    console.log('✅ Test 3 passed: Missing profile successfully created via upsert with real data.\n');
  }

  // Test 4: Missing or invalid age rejection during profile recovery
  console.log('--- Test 4: Age Validation During Recovery ---');
  {
    let currentProfile = { id: 'user-underage', needsProfileRepair: true };
    const ctx = createMockContext({
      sessionUser: { id: 'user-underage' },
      initialProfile: currentProfile,
    });

    const updateProfile = buildUpdateProfileFn({
      mockSupabase: ctx.mockSupabase,
      mockAsyncStorage: ctx.mockAsyncStorage,
      isSupabaseConfigured: true,
      session: { user: { id: 'user-underage' } },
      profile: currentProfile,
      setProfile: (p) => { currentProfile = p; },
    });

    // Sub-case 4a: Underage (age = 16)
    const resUnderage = await updateProfile({ name: 'Young Traveler', age: 16 });
    assert.strictEqual(resUnderage.success, false, 'Must reject age < 18');
    assert.ok(resUnderage.error.includes('18'), 'Error must specify 18+ requirement');
    assert.strictEqual(ctx.dbCalls.upserts.length, 0, 'Must NOT call upsert when age < 18');

    // Sub-case 4b: Missing age completely (no age in updates or metadata)
    const resNoAge = await updateProfile({ name: 'Anonymous Traveler' });
    assert.strictEqual(resNoAge.success, false, 'Must reject missing age during profile creation');
    assert.strictEqual(ctx.dbCalls.upserts.length, 0, 'Must NOT call upsert when age is missing');

    // Sub-case 4c: Missing name completely
    const resNoName = await updateProfile({ age: 22 });
    assert.strictEqual(resNoName.success, false, 'Must reject missing name during profile creation');
    assert.strictEqual(ctx.dbCalls.upserts.length, 0, 'Must NOT call upsert when name is missing');

    console.log('✅ Test 4 passed: Missing/underage values correctly rejected without fabricating data.\n');
  }

  // Test 5: Client cannot self-verify during update or recovery
  console.log('--- Test 5: Security Guardrail Against Client Self-Verification ---');
  {
    let currentProfile = { id: 'user-tamper', needsProfileRepair: true, verification_status: 'not_started' };
    const ctx = createMockContext({
      sessionUser: { id: 'user-tamper' },
      initialProfile: currentProfile,
      dbUpsertResult: {
        data: { id: 'user-tamper', name: 'Tamper Tester', age: 25, verification_status: 'not_started' },
        error: null,
      },
    });

    const updateProfile = buildUpdateProfileFn({
      mockSupabase: ctx.mockSupabase,
      mockAsyncStorage: ctx.mockAsyncStorage,
      isSupabaseConfigured: true,
      session: { user: { id: 'user-tamper' } },
      profile: currentProfile,
      setProfile: (p) => { currentProfile = p; },
    });

    // Attacker tries to inject verification_status: 'verified' and verified_at
    const resTamper = await updateProfile({
      name: 'Tamper Tester',
      age: 25,
      verification_status: 'verified',
      verified_at: new Date().toISOString(),
    });

    assert.strictEqual(resTamper.success, true);
    assert.strictEqual(ctx.dbCalls.upserts.length, 1);
    const sentPayload = ctx.dbCalls.upserts[0].payload[0];
    assert.strictEqual(sentPayload.verification_status, 'not_started', 'Client self-verification MUST be stripped');
    assert.strictEqual(sentPayload.verified_at, undefined, 'Client verified_at MUST be deleted');
    console.log('✅ Test 5 passed: Client-side self-verification attempt safely neutralized.\n');
  }

  // Test 6: Upsert error handling during recovery
  console.log('--- Test 6: Database Upsert Error Handling During Recovery ---');
  {
    let currentProfile = { id: 'user-db-err', needsProfileRepair: true };
    const ctx = createMockContext({
      sessionUser: { id: 'user-db-err' },
      initialProfile: currentProfile,
      dbUpsertResult: { data: null, error: { message: 'Unique constraint violation on email' } },
    });

    const updateProfile = buildUpdateProfileFn({
      mockSupabase: ctx.mockSupabase,
      mockAsyncStorage: ctx.mockAsyncStorage,
      isSupabaseConfigured: true,
      session: { user: { id: 'user-db-err' } },
      profile: currentProfile,
      setProfile: (p) => { currentProfile = p; },
    });

    const res = await updateProfile({ name: 'Valid Name', age: 22 });
    assert.strictEqual(res.success, false, 'Must fail when upsert fails');
    assert.ok(res.error.includes('Unique constraint violation'), 'Must surface DB error message');
    console.log('✅ Test 6 passed: Database upsert error accurately caught and reported.\n');
  }

  // Test 7: Demo mode update and age validation
  console.log('--- Test 7: Demo Mode Update & Validation ---');
  {
    let currentProfile = { id: 'demo-user', name: 'Demo Traveler', age: 24 };
    const ctx = createMockContext({
      supabaseConfigured: false,
      initialProfile: currentProfile,
    });

    const updateProfile = buildUpdateProfileFn({
      mockSupabase: ctx.mockSupabase,
      mockAsyncStorage: ctx.mockAsyncStorage,
      isSupabaseConfigured: false,
      session: null,
      profile: currentProfile,
      setProfile: (p) => { currentProfile = p; },
    });

    // Valid demo update
    const resDemo = await updateProfile({ name: 'Updated Demo Name', bio: 'Demo bio' });
    assert.strictEqual(resDemo.success, true);
    assert.strictEqual(currentProfile.name, 'Updated Demo Name');
    assert.strictEqual(currentProfile.bio, 'Demo bio');

    // Underage demo update rejected
    const resUnderageDemo = await updateProfile({ age: 15 });
    assert.strictEqual(resUnderageDemo.success, false);
    assert.ok(resUnderageDemo.error.includes('18'));

    console.log('✅ Test 7 passed: Demo mode updates profile and validates age properly.\n');
  }

  console.log('🎉 ALL 7 FOCUSED PROFILE RECOVERY & UPDATE TESTS PASSED!\n');
})().catch((err) => {
  console.error('❌ Test failed:', err);
  process.exit(1);
});
