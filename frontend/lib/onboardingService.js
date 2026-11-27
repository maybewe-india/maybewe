// ============================================================================
// MAYBEWE ONBOARDING SERVICE (frontend/lib/onboardingService.js)
// Production-ready validation, availability checks, age calculation,
// city selection, travel preferences, and resilient step-by-step persistence.
// ============================================================================

import { supabase, isSupabaseConfigured, isValidUUID } from './supabaseClient.js';
import safeStorage from './safeStorage.js';

// Reserved usernames that cannot be claimed
export const RESERVED_USERNAMES = new Set([
  'admin',
  'administrator',
  'maybewe',
  'support',
  'help',
  'root',
  'api',
  'auth',
  'settings',
  'profile',
  'hangouts',
  'trips',
  'chat',
  'explore',
  'login',
  'signup',
  'terms',
  'privacy',
  'verification',
  'guidelines',
  'official',
  'system',
]);

// Curated list of major travel destinations and Indian metro hubs
export const MAJOR_CITIES = [
  'Bengaluru',
  'Mumbai',
  'Delhi NCR',
  'Goa',
  'Manali',
  'Jaipur',
  'Kochi',
  'Leh & Ladakh',
  'Rishikesh',
  'Pondicherry',
  'Hyderabad',
  'Chennai',
  'Kolkata',
  'Pune',
  'Ahmedabad',
  'Udaipur',
  'Varanasi',
  'Shimla',
  'Gangtok',
  'Mysore',
  'Ooty',
  'Munnar',
  'Chandigarh',
  'Amritsar',
  'Agra',
];

// Inclusive gender options
export const GENDER_OPTIONS = [
  { id: 'Woman', label: 'Woman' },
  { id: 'Man', label: 'Man' },
  { id: 'Non-binary', label: 'Non-binary' },
  { id: 'Self-describe', label: 'Self-describe' },
  { id: 'Prefer not to say', label: 'Prefer not to say' },
];

// Travel styles
export const TRAVEL_STYLES = [
  { id: 'Solo', label: 'Solo Traveler', icon: 'person-outline', desc: 'Love independence and personal pace' },
  { id: 'Friends', label: 'With Friends', icon: 'people-outline', desc: 'Enjoy sharing moments with buddies' },
  { id: 'Groups', label: 'Group Trips', icon: 'globe-outline', desc: 'Thrive in energetic group dynamics' },
  { id: 'Flexible', label: 'Flexible / Open', icon: 'shuffle-outline', desc: 'Open to whatever the journey brings' },
];

// Travel interests
export const TRAVEL_INTERESTS = [
  { id: 'Adventure', label: 'Adventure', icon: 'compass-outline' },
  { id: 'Nature', label: 'Nature & Hills', icon: 'leaf-outline' },
  { id: 'Food', label: 'Food & Cafés', icon: 'restaurant-outline' },
  { id: 'Culture', label: 'Culture & Heritage', icon: 'color-palette-outline' },
  { id: 'Photography', label: 'Photography', icon: 'camera-outline' },
  { id: 'Beaches', label: 'Beaches & Ocean', icon: 'sunny-outline' },
  { id: 'Trekking', label: 'Trekking & Hiking', icon: 'footsteps-outline' },
  { id: 'History', label: 'History & Art', icon: 'book-outline' },
  { id: 'Wildlife', label: 'Wildlife Safari', icon: 'paw-outline' },
  { id: 'Road Trips', label: 'Road Trips', icon: 'car-outline' },
  { id: 'Backpacking', label: 'Backpacking', icon: 'bag-handle-outline' },
  { id: 'Wellness', label: 'Wellness & Yoga', icon: 'flower-outline' },
];

// Common spoken languages in travel
export const COMMON_LANGUAGES = [
  'English',
  'Hindi',
  'Kannada',
  'Tamil',
  'Telugu',
  'Malayalam',
  'Marathi',
  'Bengali',
  'Gujarati',
  'Punjabi',
  'Spanish',
  'French',
  'German',
  'Japanese',
];

/**
 * Validate username format strictly according to Instagram-style rules:
 * - 3 to 30 characters
 * - Letters (a-z), numbers (0-9), periods (.), underscores (_)
 * - Cannot start or end with a period or underscore
 * - Cannot have consecutive periods or consecutive underscores
 */
export function validateUsername(username) {
  if (!username || typeof username !== 'string') {
    return { valid: false, error: 'Username is required.', cleanUsername: '' };
  }

  const clean = username.trim().replace(/^@+/, '').toLowerCase();

  if (clean.length < 3) {
    return { valid: false, error: 'Username must be at least 3 characters long.', cleanUsername: clean };
  }

  if (clean.length > 30) {
    return { valid: false, error: 'Username cannot exceed 30 characters.', cleanUsername: clean };
  }

  if (clean.startsWith('.') || clean.startsWith('_')) {
    return { valid: false, error: 'Username cannot start with a period or underscore.', cleanUsername: clean };
  }

  if (clean.endsWith('.') || clean.endsWith('_')) {
    return { valid: false, error: 'Username cannot end with a period or underscore.', cleanUsername: clean };
  }

  if (clean.includes('..')) {
    return { valid: false, error: 'Username cannot contain consecutive periods.', cleanUsername: clean };
  }

  if (clean.includes('__')) {
    return { valid: false, error: 'Username cannot contain consecutive underscores.', cleanUsername: clean };
  }

  if (!/^[a-z0-9._]+$/.test(clean)) {
    return { valid: false, error: 'Usernames can only contain letters, numbers, periods and underscores.', cleanUsername: clean };
  }

  if (RESERVED_USERNAMES.has(clean)) {
    return { valid: false, error: 'This username is reserved and cannot be claimed.', cleanUsername: clean };
  }

  return { valid: true, error: null, cleanUsername: clean };
}

/**
 * Asynchronously checks username availability against Supabase database.
 * Supports exclusion of current user's ID for editing existing profiles.
 */
export async function checkUsernameAvailability(rawUsername, currentUserId = null) {
  const formatCheck = validateUsername(rawUsername);
  if (!formatCheck.valid) {
    return {
      available: false,
      reason: formatCheck.error,
      username: formatCheck.cleanUsername,
    };
  }

  const clean = formatCheck.cleanUsername;

  if (isSupabaseConfigured) {
    try {
      // 1. Try secure RPC function if available in database
      const { data: rpcAvailable, error: rpcError } = await supabase.rpc('check_username_available', {
        check_username: clean,
        current_user_id: currentUserId && isValidUUID(currentUserId) ? currentUserId : null,
      });

      if (!rpcError && typeof rpcAvailable === 'boolean') {
        return {
          available: rpcAvailable,
          reason: rpcAvailable ? 'Username is available!' : 'This username is already taken.',
          username: clean,
        };
      }

      // If RPC failed due to network / unauthorized (not missing function), return explicit error
      if (rpcError && !rpcError.message?.includes('function') && !rpcError.message?.includes('does not exist')) {
        console.warn('[Onboarding] RPC error checking username:', rpcError.message);
        return {
          available: false,
          error: true,
          reason: 'Unable to verify username availability. Please check your connection.',
          username: clean,
        };
      }

      // 2. Direct query fallback: check users table case-insensitively
      let query = supabase
        .from('users')
        .select('id')
        .ilike('username', clean)
        .limit(1);

      if (currentUserId && isValidUUID(currentUserId)) {
        query = query.neq('id', currentUserId);
      }

      const { data, error } = await query;

      if (error) {
        console.warn('[Onboarding] Error checking username query:', error.message);
        return {
          available: false,
          error: true,
          reason: 'Unable to verify username availability. Database check failed.',
          username: clean,
        };
      }

      const isTaken = Array.isArray(data) && data.length > 0;
      return {
        available: !isTaken,
        reason: isTaken ? 'This username is already taken.' : 'Username is available!',
        username: clean,
      };
    } catch (err) {
      console.warn('[Onboarding] Exception in checkUsernameAvailability:', err);
      return {
        available: false,
        error: true,
        reason: 'Unable to verify username availability. Please check your connection.',
        username: clean,
      };
    }
  }

  // Demo / offline fallback
  try {
    const { DEMO_TRAVELERS } = require('./demoData.js');
    if (Array.isArray(DEMO_TRAVELERS)) {
      const isTaken = DEMO_TRAVELERS.some(
        (t) =>
          t.id !== currentUserId &&
          ((t.username && t.username.toLowerCase() === clean.toLowerCase()) ||
            (t.handle && t.handle.replace(/^@/, '').toLowerCase() === clean.toLowerCase()))
      );
      return {
        available: !isTaken,
        reason: isTaken ? 'This username is already taken.' : 'Username is available!',
        username: clean,
      };
    }
  } catch {}

  return { available: true, reason: 'Username is available!', username: clean };
}

/**
 * Calculate user's age from birthdate and enforce 18+ requirement.
 * Accepts YYYY-MM-DD string or Date object.
 */
export function calculateAge(dobInput) {
  if (!dobInput) {
    return { valid: false, age: null, isAdult: false, error: 'Date of birth is required.' };
  }

  const birthDate = typeof dobInput === 'string' ? new Date(dobInput) : dobInput;

  if (isNaN(birthDate.getTime())) {
    return { valid: false, age: null, isAdult: false, error: 'Invalid date format.' };
  }

  const today = new Date();

  // Prevent future dates
  if (birthDate > today) {
    return { valid: false, age: null, isAdult: false, error: 'Date of birth cannot be in the future.' };
  }

  let age = today.getFullYear() - birthDate.getFullYear();
  const m = today.getMonth() - birthDate.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < birthDate.getDate())) {
    age--;
  }

  if (age < 0) {
    return { valid: false, age: 0, isAdult: false, error: 'Invalid birth date.' };
  }

  if (age > 120) {
    return { valid: false, age, isAdult: true, error: 'Please enter a realistic date of birth.' };
  }

  const isAdult = age >= 18;
  return {
    valid: true,
    age,
    isAdult,
    error: null,
    isoDate: birthDate.toISOString().split('T')[0],
  };
}

/**
 * Inspect profile data and determine missing onboarding steps.
 * Allows existing users to resume at the exact step they left off.
 * Requires all 5 steps to be completed; does NOT mark completed until step 5 is finalized.
 */
export function getOnboardingProgress(profile) {
  if (!profile) {
    return {
      needsOnboarding: true,
      firstIncompleteStep: 2,
      missingFields: ['date_of_birth', 'gender', 'home_city', 'travel_profile'],
      isCompleted: false,
    };
  }

  // 1. If explicitly flagged completed in database or cached profile
  if (profile.onboarding_completed === true) {
    return {
      needsOnboarding: false,
      firstIncompleteStep: 6,
      missingFields: [],
      isCompleted: true,
    };
  }

  const missingFields = [];

  // Step 2: Date of Birth (must be explicitly selected by user; DB `age` column has NOT NULL >= 18 constraint at signup)
  const hasDob = Boolean(profile.date_of_birth && String(profile.date_of_birth).trim().length > 0);
  if (!hasDob) missingFields.push('date_of_birth');

  // Step 3: Gender
  const hasGender = Boolean(profile.gender && profile.gender.trim().length > 0);
  if (!hasGender) missingFields.push('gender');

  // Step 4: Home City
  const hasCity = Boolean((profile.home_city && profile.home_city.trim().length > 0) || (profile.city && profile.city.trim().length > 0));
  if (!hasCity) missingFields.push('home_city');

  // Step 5: Travel Profile & Finalization
  // CRITICAL: Step 5 must be completed or skipped by the user, setting onboarding_completed = true.
  // Do NOT mark onboarding as completed until the user successfully completes/skips step 5!
  if (profile.onboarding_completed !== true) {
    missingFields.push('travel_profile');
  }

  let firstIncompleteStep = 6;
  if (!hasDob) firstIncompleteStep = 2;
  else if (!hasGender) firstIncompleteStep = 3;
  else if (!hasCity) firstIncompleteStep = 4;
  else firstIncompleteStep = 5; // Step 5 travel profile

  const isCompleted = profile.onboarding_completed === true;

  return {
    needsOnboarding: !isCompleted,
    firstIncompleteStep,
    missingFields,
    isCompleted,
  };
}

/**
 * Save an onboarding step incrementally to Supabase and local cache.
 * Ensures data is preserved even if user disconnects or closes the app.
 */
export async function saveOnboardingStep(userId, stepData, stepNumber = null, isFinal = false) {
  if (!userId) {
    return { success: false, error: 'User ID is required to save onboarding progress.' };
  }

  const payload = {
    ...stepData,
  };

  if (stepNumber) {
    payload.onboarding_step = stepNumber;
  }

  if (isFinal) {
    payload.onboarding_completed = true;
  }

  // 1. Sync to Supabase
  if (isSupabaseConfigured && isValidUUID(userId)) {
    try {
      const { data, error } = await supabase
        .from('users')
        .update(payload)
        .eq('id', userId)
        .select()
        .maybeSingle();

      if (error) {
        console.warn('[OnboardingService] Supabase update warning:', error.message);
        if (
          error.code === '23505' ||
          error.message?.includes('duplicate key') ||
          error.message?.includes('unique constraint') ||
          error.message?.includes('users_username_lower_idx')
        ) {
          return {
            success: false,
            code: '23505',
            error: 'This username is already taken by another account. Please choose a different username.',
          };
        }

        const isColumnError = error.message && (
          error.message.includes('column') ||
          error.message.includes('schema cache') ||
          error.message.includes('does not exist')
        );

        if (isColumnError) {
          const coreColumns = [
            'name', 'age', 'gender', 'bio', 'avatar_url',
            'travel_styles', 'languages', 'theme_preference', 'subscription_tier'
          ];
          const corePayload = {};
          for (const key of coreColumns) {
            if (payload[key] !== undefined) corePayload[key] = payload[key];
          }
          if (Object.keys(corePayload).length > 0) {
            const { error: coreErr } = await supabase.from('users').update(corePayload).eq('id', userId);
            if (coreErr) {
              console.warn('[OnboardingService] Core fallback update error:', coreErr.message);
            }
          }
        } else {
          return { success: false, error: error.message };
        }
      }
    } catch (err) {
      console.warn('[OnboardingService] Exception saving step to Supabase:', err);
      return { success: false, error: err.message };
    }
  }

  // 2. Sync to local cached profile so app state updates immediately
  try {
    const rawCached = await safeStorage.getItem('@maybewe_cached_profile');
    let cached = rawCached ? JSON.parse(rawCached) : {};
    cached = {
      ...cached,
      ...payload,
      id: userId,
    };
    await safeStorage.setItem('@maybewe_cached_profile', JSON.stringify(cached));

    // Persist dedicated per-user keys across app restarts
    if (isFinal || payload.onboarding_completed === true) {
      await safeStorage.setItem(`@maybewe_onboarding_completed_${userId}`, 'true');
    }
    if (stepNumber) {
      await safeStorage.setItem(`@maybewe_onboarding_step_${userId}`, String(stepNumber));
    }
    if (payload.username) {
      await safeStorage.setItem(`@maybewe_username_${userId}`, payload.username);
    }
    if (payload.date_of_birth) {
      await safeStorage.setItem(`@maybewe_dob_${userId}`, String(payload.date_of_birth));
    }
    if (payload.home_city) {
      await safeStorage.setItem(`@maybewe_home_city_${userId}`, payload.home_city);
    }
  } catch {}

  return { success: true, data: payload };
}

export default {
  validateUsername,
  checkUsernameAvailability,
  calculateAge,
  getOnboardingProgress,
  saveOnboardingStep,
  MAJOR_CITIES,
  GENDER_OPTIONS,
  TRAVEL_STYLES,
  TRAVEL_INTERESTS,
  COMMON_LANGUAGES,
};
