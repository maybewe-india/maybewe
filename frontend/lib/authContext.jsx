import React, { createContext, useContext, useState, useEffect } from 'react';
import { Platform } from 'react-native';
import AsyncStorage from './safeStorage.js';
import * as WebBrowser from 'expo-web-browser';
import * as Linking from 'expo-linking';
import { supabase, isSupabaseConfigured } from './supabaseClient.js';
import { DEMO_CURRENT_USER } from './demoData.js';
import { analyzeSelfieOnDevice } from './faceVerification.js';
import { uploadMedia, isLocalMediaUri, CANONICAL_BUCKETS } from './storage.js';
import { resolveStateForCity } from './locationService.js';
import { terminateActiveLocationTracking } from './liveLocation.js';

WebBrowser.maybeCompleteAuthSession();

const AuthContext = createContext({
  session: null,
  user: null,
  profile: null,
  isLoading: true,
  isDemoMode: false,
  isPasswordRecovery: false,
  setIsPasswordRecovery: () => { },
  authRecoveryError: null,
  setAuthRecoveryError: () => { },
  login: async () => { },
  loginWithGoogle: async () => { },
  signInWithGoogle: async () => { },
  signup: async () => { },
  resetPassword: async () => { },
  updateUserPassword: async () => { },
  updateAccountEmail: async () => { },
  checkEmailConfirmationStatus: async () => { },
  cancelPendingEmailChange: async () => { },
  logout: async () => { },
  deleteAccount: async () => { },
  updateProfile: async () => { },
  submitVerification: async () => { },
  setThemePreference: async () => { },
  agreeToGuidelines: async () => { },
});

const DEMO_AUTH_KEY = '@solo_traveler_demo_auth';
const DEMO_PROFILE_KEY = '@solo_traveler_demo_profile';
const GUIDELINES_KEY = '@solo_traveler_guidelines_agreed';


// Helper: Prune legacy client-side verification override keys to ensure DB authority
async function pruneLegacyVerificationKeys(userId) {
  if (!userId) return;
  try {
    await AsyncStorage.multiRemove([
      `@maybewe_verified_${userId}`,
      `@maybewe_verified_at_${userId}`,
      `@maybewe_dev_verified_${userId}`,
    ]);
  } catch {}
}

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isDemoMode, setIsDemoMode] = useState(!isSupabaseConfigured);
  const [isPasswordRecovery, setIsPasswordRecovery] = useState(false);
  const [authRecoveryError, setAuthRecoveryError] = useState(null);
  const [hasAgreedToGuidelines, setHasAgreedToGuidelines] = useState(false);
  const processedUrlsRef = React.useRef(new Set());
  const isUpdatingEmailRef = React.useRef(false);
  const lastEmailRequestTimeRef = React.useRef(0);

  // Initialize auth state
  useEffect(() => {
    let isMounted = true;

    async function initAuth() {
      try {
        const storedGuidelines = await AsyncStorage.getItem(GUIDELINES_KEY);
        if (storedGuidelines === 'true' && isMounted) {
          setHasAgreedToGuidelines(true);
        }

        // Fast hydration: load locally cached profile immediately so app opens with 0ms delay
        try {
          const cachedProfileStr = await AsyncStorage.getItem('@maybewe_cached_profile');
          if (cachedProfileStr && isMounted) {
            const parsedProfile = JSON.parse(cachedProfileStr);
            if (parsedProfile && parsedProfile.id) {
              setProfile(parsedProfile);
            }
          }
        } catch (e) { }

        // Check if Web URL contains password recovery context
        if (Platform.OS === 'web' && typeof window !== 'undefined') {
          const hash = window.location.hash || '';
          const search = window.location.search || '';
          const pathname = window.location.pathname || '';
          if (
            hash.includes('type=recovery') ||
            search.includes('type=recovery') ||
            pathname.includes('reset-password')
          ) {
            if (isMounted) setIsPasswordRecovery(true);
          }
        }

        if (isSupabaseConfigured) {
          const { data: sessionData, error: sessionErr } = await supabase.auth.getSession();
          const initialSession = sessionData?.session;
          console.log('[Auth] getSession result during init:', {
            hasSession: !!initialSession,
            userId: initialSession?.user?.id || 'NONE',
            error: sessionErr?.message || null,
          });

          if (isMounted) {
            if (initialSession?.user) {
              setSession(initialSession);
              setIsDemoMode(false);
              await fetchSupabaseProfile(initialSession.user.id, initialSession);
            } else {
              // Check if local demo session was active or fallback to demo
              await checkLocalDemoSession();
            }
          }
        } else {
          // Demo mode by default if Supabase is not configured
          await checkLocalDemoSession();
        }
      } catch (err) {
        console.warn('Auth initialization error:', err);
      } finally {
        if (isMounted) setIsLoading(false);
      }
    }

    initAuth();

    // Listen to Supabase auth events (e.g. PASSWORD_RECOVERY, SIGNED_IN, INITIAL_SESSION, SIGNED_OUT)
    let subscription = null;
    if (isSupabaseConfigured) {
      const { data } = supabase.auth.onAuthStateChange(async (event, newSession) => {
        console.log('[Auth] onAuthStateChange event:', event, 'session user:', newSession?.user?.id || 'NONE');
        if (!isMounted) return;

        if (event === 'PASSWORD_RECOVERY') {
          setIsPasswordRecovery(true);
          setAuthRecoveryError(null);
          setSession(newSession);
          setIsDemoMode(false);
          return;
        }

        if (newSession?.user) {
          setSession(newSession);
          setIsDemoMode(false);
          await fetchSupabaseProfile(newSession.user.id, newSession);
          // If pending email was confirmed, clear stored pending record
          try {
            const storedPending = await AsyncStorage.getItem(`@maybewe_pending_email_${newSession.user.id}`);
            if (storedPending && newSession.user.email?.toLowerCase() === storedPending.toLowerCase()) {
              await AsyncStorage.removeItem(`@maybewe_pending_email_${newSession.user.id}`);
            }
          } catch {}
        } else if (event === 'SIGNED_OUT') {
          setSession(null);
          setProfile(null);
          AsyncStorage.removeItem('@maybewe_cached_profile').catch(() => { });
        }
      });
      subscription = data.subscription;
    }

    // Handle deep links (such as maybewe://auth/callback or legacy solo-traveler://auth/callback with recovery tokens or PKCE codes)
    const handleIncomingDeepLink = async ({ url }) => {
      if (!url || !isSupabaseConfigured) return;
      if (processedUrlsRef.current.has(url)) return;
      processedUrlsRef.current.add(url);
      if (processedUrlsRef.current.size > 50) {
        processedUrlsRef.current.clear();
        processedUrlsRef.current.add(url);
      }

      try {
        let code = null;
        let accessToken = null;
        let refreshToken = null;
        let type = null;
        let errorParam = null;
        let errorCode = null;

        try {
          const parsedUrl = new URL(url.replace('#', '?'));
          code = parsedUrl.searchParams.get('code');
          accessToken = parsedUrl.searchParams.get('access_token');
          refreshToken = parsedUrl.searchParams.get('refresh_token');
          type = parsedUrl.searchParams.get('type');
          errorParam =
            parsedUrl.searchParams.get('error_description') ||
            parsedUrl.searchParams.get('error');
          errorCode = parsedUrl.searchParams.get('error_code');
        } catch {
          const codeMatch = url.match(/[?&]code=([^&#]+)/);
          if (codeMatch) code = decodeURIComponent(codeMatch[1]);
          const accessMatch = url.match(/[?&#]access_token=([^&#]+)/);
          if (accessMatch) accessToken = decodeURIComponent(accessMatch[1]);
          const refreshMatch = url.match(/[?&#]refresh_token=([^&#]+)/);
          if (refreshMatch) refreshToken = decodeURIComponent(refreshMatch[1]);
          const typeMatch = url.match(/[?&#]type=([^&#]+)/);
          if (typeMatch) type = decodeURIComponent(typeMatch[1]);
          const errorMatch =
            url.match(/[?&#]error_description=([^&#]+)/) ||
            url.match(/[?&#]error=([^&#]+)/);
          if (errorMatch) errorParam = decodeURIComponent(errorMatch[1]);
          const errCodeMatch = url.match(/[?&#]error_code=([^&#]+)/);
          if (errCodeMatch) errorCode = decodeURIComponent(errCodeMatch[1]);
        }

        // Handle expired, invalid, or reused link error parameters
        if (errorParam || errorCode) {
          if (isMounted) {
            setAuthRecoveryError(
              errorParam || 'This password reset link is invalid or has expired. Please request a new one.'
            );
            setIsPasswordRecovery(true);
          }
          return;
        }

        const isRecovery =
          type === 'recovery' ||
          url.includes('type=recovery') ||
          url.includes('reset-password');

        let incomingSession = null;
        if (code) {
          const { data: activeSessionData } = await supabase.auth.getSession();
          if (activeSessionData?.session) {
            incomingSession = activeSessionData.session;
          } else {
            const { data, error: exchangeErr } =
              await supabase.auth.exchangeCodeForSession(code);
            if (exchangeErr) {
              const { data: checkSession } = await supabase.auth.getSession();
              if (checkSession?.session) {
                incomingSession = checkSession.session;
              } else {
                if (isMounted) {
                  setAuthRecoveryError(
                    'This password reset link is invalid or has expired. Please request a new one.'
                  );
                  setIsPasswordRecovery(true);
                }
                return;
              }
            } else if (data?.session) {
              incomingSession = data.session;
            }
          }
        } else if (accessToken && refreshToken) {
          const { data, error: setSessionErr } =
            await supabase.auth.setSession({
              access_token: accessToken,
              refresh_token: refreshToken,
            });
          if (setSessionErr) {
            if (isMounted) {
              setAuthRecoveryError(
                'This password reset link is invalid or has expired. Please request a new one.'
              );
              setIsPasswordRecovery(true);
            }
            return;
          }
          if (data?.session) {
            incomingSession = data.session;
          }
        }

        if (isRecovery && isMounted) {
          setIsPasswordRecovery(true);
          setAuthRecoveryError(null);
          if (incomingSession) {
            setSession(incomingSession);
          }
          return;
        }

        if (incomingSession?.user && isMounted) {
          setSession(incomingSession);
          setIsDemoMode(false);
          await fetchSupabaseProfile(incomingSession.user.id);
        }
      } catch (err) {
        console.warn('Error processing auth deep link:', err);
      }
    };

    const linkSub = Linking.addEventListener('url', handleIncomingDeepLink);
    Linking.getInitialURL().then((initialUrl) => {
      if (initialUrl && isMounted) {
        handleIncomingDeepLink({ url: initialUrl });
      }
    });

    return () => {
      isMounted = false;
      if (subscription) subscription.unsubscribe();
      linkSub.remove();
    };
  }, []);

  async function checkLocalDemoSession() {
    const demoAuth = await AsyncStorage.getItem(DEMO_AUTH_KEY);
    if (demoAuth === 'true') {
      const savedProfile = await AsyncStorage.getItem(DEMO_PROFILE_KEY);
      if (savedProfile) {
        try {
          setProfile(JSON.parse(savedProfile));
        } catch {
          setProfile(DEMO_CURRENT_USER);
        }
      } else {
        setProfile(DEMO_CURRENT_USER);
      }
      setIsDemoMode(true);
    }
  }

  async function fetchSupabaseProfile(userId, passedSession = null) {
    if (!userId) return null;
    try {
      // 1. Resolve active session and auth user metadata reliably
      let currentSession = passedSession || session;
      if (!currentSession?.user && isSupabaseConfigured) {
        try {
          const { data: sData } = await supabase.auth.getSession();
          if (sData?.session?.user) currentSession = sData.session;
        } catch {}
      }

      let authUser = currentSession?.user;
      if (!authUser && isSupabaseConfigured) {
        try {
          const { data: uData } = await supabase.auth.getUser();
          if (uData?.user) authUser = uData.user;
        } catch {}
      }

      const meta = authUser?.user_metadata || currentSession?.user?.user_metadata || {};
      const userEmail = authUser?.email || currentSession?.user?.email;

      // 2. Read local cached profile and dedicated persistent user keys
      let localCachedProfile = null;
      try {
        const rawCached = await AsyncStorage.getItem('@maybewe_cached_profile');
        if (rawCached) {
          const parsed = JSON.parse(rawCached);
          if (parsed && (parsed.id === userId || !parsed.id)) {
            localCachedProfile = parsed;
          }
        }
      } catch {}

      let localOnboardingCompleted = false;
      let localOnboardingStep = null;
      let localUsername = null;
      let localDob = null;
      let localHomeCity = null;
      try {
        const storedComp = await AsyncStorage.getItem(`@maybewe_onboarding_completed_${userId}`);
        if (storedComp === 'true') localOnboardingCompleted = true;
        const storedStep = await AsyncStorage.getItem(`@maybewe_onboarding_step_${userId}`);
        if (storedStep) localOnboardingStep = parseInt(storedStep, 10);
        const storedUname = await AsyncStorage.getItem(`@maybewe_username_${userId}`);
        if (storedUname) localUsername = storedUname;
        const storedDob = await AsyncStorage.getItem(`@maybewe_dob_${userId}`);
        if (storedDob) localDob = storedDob;
        const storedCity = await AsyncStorage.getItem(`@maybewe_home_city_${userId}`);
        if (storedCity) localHomeCity = storedCity;
      } catch {}

      const fetchPromise = supabase
        .from('users')
        .select('*')
        .eq('id', userId)
        .maybeSingle();
      const timeoutPromise = new Promise((resolve) =>
        setTimeout(() => resolve({ data: null, error: new Error('Profile fetch timeout') }), 8000)
      );
      const { data, error } = await Promise.race([fetchPromise, timeoutPromise]);

      if (error) {
        console.warn('[Auth] Supabase profile fetch error or timeout:', error.message);
        // If we already have a valid local cached profile, keep it and do not overwrite with empty profile!
        if (localCachedProfile && (localCachedProfile.id === userId || localCachedProfile.email === userEmail)) {
          console.log('[Auth] Preserving valid cached profile across network/query interruption');
          setProfile(localCachedProfile);
          return localCachedProfile;
        }
      }

      if (data) {
        // Enforce DB authority: prune any legacy client-side verification override flags
        pruneLegacyVerificationKeys(userId);

        const isCompleted =
          data.onboarding_completed === true ||
          meta.onboarding_completed === true ||
          localOnboardingCompleted === true ||
          localCachedProfile?.onboarding_completed === true ||
          profile?.onboarding_completed === true;

        const resolvedUsername =
          data.username ||
          meta.username ||
          localUsername ||
          localCachedProfile?.username ||
          profile?.username ||
          null;

        const resolvedDob =
          data.date_of_birth ||
          meta.date_of_birth ||
          localDob ||
          localCachedProfile?.date_of_birth ||
          profile?.date_of_birth ||
          null;

        const resolvedHomeCity =
          data.home_city ||
          meta.home_city ||
          data.city ||
          meta.city ||
          localHomeCity ||
          localCachedProfile?.home_city ||
          localCachedProfile?.city ||
          profile?.home_city ||
          profile?.city ||
          null;

        const resolvedHomeState =
          data.home_state ||
          meta.home_state ||
          data.state ||
          meta.state ||
          (resolvedHomeCity ? resolveStateForCity(resolvedHomeCity) : null) ||
          localCachedProfile?.home_state ||
          profile?.home_state ||
          null;

        const resolvedGender =
          data.gender ||
          meta.gender ||
          localCachedProfile?.gender ||
          profile?.gender ||
          null;

        const resolvedGenderCustom =
          data.gender_custom ||
          meta.gender_custom ||
          localCachedProfile?.gender_custom ||
          profile?.gender_custom ||
          null;

        const resolvedTravelStyles =
          (Array.isArray(data.travel_styles) && data.travel_styles.length > 0)
            ? data.travel_styles
            : (Array.isArray(meta.travel_styles) && meta.travel_styles.length > 0)
              ? meta.travel_styles
              : (Array.isArray(localCachedProfile?.travel_styles) && localCachedProfile.travel_styles.length > 0)
                ? localCachedProfile.travel_styles
                : (Array.isArray(profile?.travel_styles) && profile.travel_styles.length > 0)
                  ? profile.travel_styles
                  : [];

        const resolvedStep =
          data.onboarding_step ||
          meta.onboarding_step ||
          localOnboardingStep ||
          localCachedProfile?.onboarding_step ||
          profile?.onboarding_step ||
          (isCompleted ? 5 : 1);

        // Spread data FIRST so that non-null coalesced values are never overwritten with null/undefined
        const enrichedProfile = {
          ...data,
          username: resolvedUsername,
          date_of_birth: resolvedDob,
          home_city: resolvedHomeCity,
          home_state: resolvedHomeState,
          city: resolvedHomeCity,
          state: resolvedHomeState,
          gender: resolvedGender,
          gender_custom: resolvedGenderCustom,
          travel_styles: resolvedTravelStyles,
          onboarding_completed: data.onboarding_completed === true || meta.onboarding_completed === true || isCompleted,
          onboarding_step: resolvedStep,
          email: data.email || userEmail,
        };
        setProfile(enrichedProfile);
        AsyncStorage.setItem('@maybewe_cached_profile', JSON.stringify(enrichedProfile)).catch(() => { });
        if (isCompleted) {
          AsyncStorage.setItem(`@maybewe_onboarding_completed_${userId}`, 'true').catch(() => { });
        }
        if (resolvedUsername) {
          AsyncStorage.setItem(`@maybewe_username_${userId}`, resolvedUsername).catch(() => { });
        }
        if (resolvedStep) {
          AsyncStorage.setItem(`@maybewe_onboarding_step_${userId}`, String(resolvedStep)).catch(() => { });
        }
        return enrichedProfile;
      }

      // If public.users row is missing for the authenticated user, query user_verifications to capture real status (pending/unverified)
      pruneLegacyVerificationKeys(userId);

      // If we have a local cached profile, preserve it rather than replacing with repair state
      if (localCachedProfile && (localCachedProfile.id === userId || localCachedProfile.email === userEmail)) {
        console.log('[Auth] Preserving cached profile for user with missing DB row');
        setProfile(localCachedProfile);
        return localCachedProfile;
      }

      let verifStatus = 'unverified';
      try {
        const { data: verif } = await supabase
          .from('user_verifications')
          .select('status')
          .eq('user_id', userId)
          .maybeSingle();
        if (verif?.status) {
          verifStatus = verif.status;
        }
      } catch { }

      const { data: authUserData } = await supabase.auth.getUser();
      const recoveryMeta = authUserData?.user?.user_metadata || meta || {};
      const recoveryEmail = authUserData?.user?.email || userEmail;

      const realName = recoveryMeta?.name && typeof recoveryMeta.name === 'string' && recoveryMeta.name.trim().length > 0 ? recoveryMeta.name.trim() : null;
      const parsedAge = parseInt(recoveryMeta?.age, 10);
      const hasValidAge = !isNaN(parsedAge) && parsedAge >= 18;

      // Recover ONLY when sufficient real profile data exists (real name and real age >= 18 from signup metadata)
      // Do NOT fabricate age, gender, avatar, or other profile fields!
      if (realName && hasValidAge) {
        const recoveredPayload = {
          id: userId,
          name: realName,
          age: parsedAge,
          gender: recoveryMeta.gender || null,
          bio: recoveryMeta.bio || '',
          avatar_url: recoveryMeta.avatar_url || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=500&auto=format&fit=crop&q=80',
          travel_styles: Array.isArray(recoveryMeta.travel_styles) ? recoveryMeta.travel_styles : [],
          languages: Array.isArray(recoveryMeta.languages) ? recoveryMeta.languages : ['English'],
          verification_status: verifStatus,
          trust_score: 5.00,
          subscription_tier: 'free',
          theme_preference: 'light',
        };

        const { data: createdProfile, error: createError } = await supabase
          .from('users')
          .upsert([recoveredPayload], { onConflict: 'id' })
          .select()
          .single();

        if (!createError && createdProfile) {
          setProfile(createdProfile);
          return;
        }
      }

      // If sufficient real profile data does not exist in auth.users, do NOT invent fields.
      // Clearly surface that the profile needs to be completed/repaired.
      setProfile({
        id: userId,
        email: userEmail,
        name: realName || userEmail?.split('@')[0] || 'Traveler',
        verification_status: verifStatus,
        theme_preference: 'light',
        needsProfileRepair: true,
        profileError: 'User profile row is missing in public.users and required data (name, age 18+) is incomplete. Profile completion is required.',
      });

      console.warn('Profile missing or incomplete for user:', userId, error);
    } catch (err) {
      console.warn('Error fetching user profile:', err);
    }
  }

  // Login handler
  const login = async (email, password) => {
    setIsLoading(true);
    try {
      const trimmedEmail = (email || '').trim().toLowerCase();
      if (trimmedEmail === 'demo@maybewe.com' || trimmedEmail === 'demo@solo.com' || trimmedEmail === 'demo') {
        const demoUser = {
          ...DEMO_CURRENT_USER,
          id: 'user-demo-priya',
          name: 'Priya Sharma',
          username: 'priya_travels',
          avatar_url: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=500',
          city: 'Bengaluru',
          state: 'Karnataka',
          verification_status: 'verified',
          is_verified: true,
          bio: 'Solo traveler exploring hidden spots across India.',
          tours_completed: 17,
          countries_visited: 7,
          cities_explored: 18,
        };
        await AsyncStorage.setItem(DEMO_AUTH_KEY, 'true');
        await AsyncStorage.setItem(GUIDELINES_KEY, 'true');
        await AsyncStorage.setItem(DEMO_PROFILE_KEY, JSON.stringify(demoUser));
        await AsyncStorage.setItem('@maybewe_cached_profile', JSON.stringify(demoUser));
        setProfile(demoUser);
        setIsDemoMode(true);
        return { success: true, isDemo: true, user: demoUser };
      }

      if (isSupabaseConfigured) {
        console.log('[Auth] Attempting signInWithPassword for:', email);
        const { data, error } = await supabase.auth.signInWithPassword({
          email,
          password,
        });
        console.log('[Auth] signInWithPassword result:', {
          hasSession: !!data?.session,
          userId: data?.session?.user?.id || 'NONE',
          error: error?.message || null,
        });
        if (error) throw error;
        // Clear leftover demo session flags and reset profile before fetching real Supabase profile
        await AsyncStorage.multiRemove([DEMO_AUTH_KEY, DEMO_PROFILE_KEY]);
        setProfile(null);
        setSession(data.session);
        setIsDemoMode(false);
        await fetchSupabaseProfile(data.session.user.id);
        return { success: true, session: data.session, user: data.session.user };
      } else {
        return {
          success: false,
          error: 'Supabase authentication is not configured. Real Supabase connection required.',
        };
      }
    } catch (error) {
      console.warn('Login error:', error.message);
      let userMessage = error.message || 'Failed to sign in. Please verify your credentials.';
      if (error.message?.includes('Invalid login credentials')) {
        userMessage = 'Invalid email or password. Please check your credentials or reset your password.';
      } else if (error.message?.includes('Email not confirmed')) {
        userMessage = 'Your email address has not been confirmed yet. Please check your inbox.';
      } else if (
        error.name === 'AuthRetryableFetchError' ||
        error.message?.includes('fetch failed') ||
        error.message?.includes('Network request failed')
      ) {
        userMessage = 'Network connection error. Please check your internet connection and try again.';
      }
      return { success: false, error: userMessage };
    } finally {
      setIsLoading(false);
    }
  };

  // Google OAuth sign-in via Supabase
  const loginWithGoogle = async () => {
    setIsLoading(true);
    try {
      if (!isSupabaseConfigured) {
        // Fallback for offline / demo environment
        const demoGoogleUser = {
          ...DEMO_CURRENT_USER,
          id: 'google-demo-user',
          name: 'Priya Sharma',
          email: 'priya.sharma@gmail.com',
        };
        await AsyncStorage.setItem(DEMO_AUTH_KEY, 'true');
        await AsyncStorage.setItem(DEMO_PROFILE_KEY, JSON.stringify(demoGoogleUser));
        setProfile(demoGoogleUser);
        setIsDemoMode(true);
        return { success: true, isDemo: true };
      }

      if (Platform.OS === 'web') {
        // Preserve localhost/LAN origin for local development; use EXPO_PUBLIC_APP_URL on production web
        const rawOrigin = typeof window !== 'undefined' ? window.location.origin : '';
        const configuredAppUrl = (process.env.EXPO_PUBLIC_APP_URL || '').trim().replace(/\/+$/, '');
        const isLocalWeb = /^https?:\/\/(localhost|127\.0\.0\.1|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/i.test(rawOrigin);
        const redirectTo = (isLocalWeb ? rawOrigin : (configuredAppUrl || rawOrigin)) || undefined;
        const { data, error } = await supabase.auth.signInWithOAuth({
          provider: 'google',
          options: {
            redirectTo,
            queryParams: {
              access_type: 'offline',
              prompt: 'select_account',
            },
          },
        });
        if (error) throw error;
        if (typeof window !== 'undefined' && data?.url) {
          window.location.assign(data.url);
        }
        return { success: true, redirecting: true };
      } else {
        // Native (Android / iOS)
        const redirectUrl = Linking.createURL('auth/callback', { scheme: 'maybewe' });
        const { data, error } = await supabase.auth.signInWithOAuth({
          provider: 'google',
          options: {
            redirectTo: redirectUrl,
            skipBrowserRedirect: true,
          },
        });
        if (error) throw error;

        if (data?.url) {
          const res = await WebBrowser.openAuthSessionAsync(data.url, redirectUrl);
          if (res.type === 'success' && res.url) {
            const urlString = res.url;
            let code = null;
            let accessToken = null;
            let refreshToken = null;
            let errorParam = null;

            try {


              const parsedUrl = new URL(urlString.replace('#', '?'));
              code = parsedUrl.searchParams.get('code');
              accessToken = parsedUrl.searchParams.get('access_token');
              refreshToken = parsedUrl.searchParams.get('refresh_token');
              errorParam =
                parsedUrl.searchParams.get('error_description') ||
                parsedUrl.searchParams.get('error');
            } catch {
              const codeMatch = urlString.match(/[?&]code=([^&#]+)/);
              if (codeMatch) code = decodeURIComponent(codeMatch[1]);
              const accessMatch = urlString.match(/[?&#]access_token=([^&#]+)/);
              if (accessMatch) accessToken = decodeURIComponent(accessMatch[1]);
              const refreshMatch = urlString.match(/[?&#]refresh_token=([^&#]+)/);
              if (refreshMatch) refreshToken = decodeURIComponent(refreshMatch[1]);
              const errorMatch =
                urlString.match(/[?&#]error_description=([^&#]+)/) ||
                urlString.match(/[?&#]error=([^&#]+)/);
              if (errorMatch) errorParam = decodeURIComponent(errorMatch[1]);
            }

            if (errorParam) {
              return { success: false, error: errorParam };
            }

            if (processedUrlsRef.current.has(urlString)) {
              console.log('[Auth] Callback URL already processed, retrieving active session...');
              const { data: existingSessionData } = await supabase.auth.getSession();
              if (existingSessionData?.session) {
                await AsyncStorage.multiRemove([DEMO_AUTH_KEY, DEMO_PROFILE_KEY]);
                setProfile(null);
                setSession(existingSessionData.session);
                setIsDemoMode(false);
                await fetchSupabaseProfile(existingSessionData.session.user.id);
                return { success: true };
              }
            }
            processedUrlsRef.current.add(urlString);

            if (code) {
              const { data: activeSessionData } = await supabase.auth.getSession();
              if (activeSessionData?.session) {
                await AsyncStorage.multiRemove([DEMO_AUTH_KEY, DEMO_PROFILE_KEY]);
                setProfile(null);
                setSession(activeSessionData.session);
                setIsDemoMode(false);
                await fetchSupabaseProfile(activeSessionData.session.user.id);
                return { success: true };
              }

              const { data: sessionData, error: exchangeError } =
                await supabase.auth.exchangeCodeForSession(code);
              if (exchangeError) {
                const { data: checkSession } = await supabase.auth.getSession();
                if (checkSession?.session) {
                  await AsyncStorage.multiRemove([DEMO_AUTH_KEY, DEMO_PROFILE_KEY]);
                  setProfile(null);
                  setSession(checkSession.session);
                  setIsDemoMode(false);
                  await fetchSupabaseProfile(checkSession.session.user.id);
                  return { success: true };
                }
                throw exchangeError;
              }
              if (sessionData?.session) {
                await AsyncStorage.multiRemove([DEMO_AUTH_KEY, DEMO_PROFILE_KEY]);
                setProfile(null);
                setSession(sessionData.session);
                setIsDemoMode(false);
                await fetchSupabaseProfile(sessionData.session.user.id);
                return { success: true };
              }
            } else if (accessToken && refreshToken) {
              const { data: sessionData, error: setSessionError } =
                await supabase.auth.setSession({
                  access_token: accessToken,
                  refresh_token: refreshToken,
                });
              if (setSessionError) throw setSessionError;
              if (sessionData?.session) {
                await AsyncStorage.multiRemove([DEMO_AUTH_KEY, DEMO_PROFILE_KEY]);
                setProfile(null);
                setSession(sessionData.session);
                setIsDemoMode(false);
                await fetchSupabaseProfile(sessionData.session.user.id);
                return { success: true };
              }
            }
            return { success: true };
          } else if (res.type === 'cancel' || res.type === 'dismiss') {
            return { success: false, cancelled: true };
          }
          return { success: false, error: 'Google sign-in was not completed.' };
        } else {
          return { success: false, error: 'Failed to retrieve Google sign-in URL from Supabase.' };
        }
      }
    } catch (error) {
      console.warn('Google Sign-In error:', error.message);
      let userMessage = error.message || 'Failed to sign in with Google. Please try again.';
      if (
        error.name === 'AuthRetryableFetchError' ||
        error.message?.includes('fetch failed') ||
        error.message?.includes('Network request failed')
      ) {
        userMessage = 'Network connection error. Please check your internet connection and try again.';
      }
      return { success: false, error: userMessage };
    } finally {
      setIsLoading(false);
    }
  };


  // Password reset handler via Supabase
  const resetPassword = async (emailToReset, customRedirectUrl) => {
    try {
      const cleanEmail = emailToReset?.trim().toLowerCase();
      if (!cleanEmail) {
        return { success: false, error: 'Please enter your email address.' };
      }

      // Check offline status
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        return {
          success: false,
          isOffline: true,
          error: "You're offline. Check your internet connection and try again.",
        };
      }

      if (isSupabaseConfigured) {
        let redirectTo = customRedirectUrl;
        if (!redirectTo) {
          const appUrl = process.env.EXPO_PUBLIC_APP_URL;
          if (appUrl) {
            redirectTo = `${appUrl}/reset-password`;
          } else if (Platform.OS === 'web') {
            const origin =
              typeof window !== 'undefined' && window.location?.origin
                ? window.location.origin
                : undefined;
            redirectTo = origin ? `${origin}/reset-password` : undefined;
          } else {
            // Mobile: use maybewe scheme route
            redirectTo = Linking.createURL('reset-password', { scheme: 'maybewe' });
          }
        }

        const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
          redirectTo,
        });

        if (error) {
          const isRateLimit =
            error.status === 429 ||
            /rate limit|too many|security purposes/i.test(error.message || '');
          if (isRateLimit) {
            return {
              success: false,
              rateLimited: true,
              error: 'Too many reset requests. Please wait a few minutes before trying again.',
            };
          }
          if (/network|fetch|offline|failed to fetch/i.test(error.message || '')) {
            return {
              success: false,
              isOffline: true,
              error: "You're offline. Check your internet connection and try again.",
            };
          }
          // Anti-enumeration: do not leak whether account exists
          return { success: true };
        }
        return { success: true };
      } else {
        return { success: true };
      }
    } catch (error) {
      if (/network|fetch|offline|failed to fetch/i.test(error?.message || '')) {
        return {
          success: false,
          isOffline: true,
          error: "You're offline. Check your internet connection and try again.",
        };
      }
      // Anti-enumeration
      return { success: true };
    }
  };

  // Update password for user in recovery session
  const updateUserPassword = async (newPassword) => {
    setIsLoading(true);
    try {
      if (!isSupabaseConfigured) {
        setIsPasswordRecovery(false);
        setAuthRecoveryError(null);
        setSession(null);
        setProfile(null);
        return {
          success: true,
          passwordUpdated: true,
          sessionCleared: true,
        };
      }

      // Step 1: Password update outcome
      const { data, error } = await supabase.auth.updateUser({
        password: newPassword,
      });

      if (error) {
        return {
          success: false,
          passwordUpdated: false,
          sessionCleared: false,
          error: error.message || 'Failed to update password.',
        };
      }

      // Step 2: Local recovery session cleanup outcome (must NEVER use global sign-out)
      let sessionCleared = false;
      let sessionCleanupError = null;

      try {
        const { error: signOutErr } = await supabase.auth.signOut({ scope: 'local' });
        if (signOutErr) {
          sessionCleanupError = signOutErr.message || 'Failed to clear local session';
          console.warn('[Auth] local signOut error after password reset:', signOutErr);
        } else {
          sessionCleared = true;
        }
      } catch (signOutCatchErr) {
        sessionCleanupError = signOutCatchErr?.message || 'Local sign-out failed';
        console.warn('[Auth] local signOut exception after password reset:', signOutCatchErr);
      }

      // Safety: Prevent user from accidentally returning to an authenticated screen
      // with a stale recovery session by immediately wiping in-memory auth state
      setIsPasswordRecovery(false);
      setAuthRecoveryError(null);
      setSession(null);
      setProfile(null);

      // Defensively remove cached user profile from storage to avoid accidental auto-login
      try {
        await AsyncStorage.multiRemove(['@maybewe_cached_profile', DEMO_AUTH_KEY, DEMO_PROFILE_KEY]);
      } catch {}

      return {
        success: true,
        passwordUpdated: true,
        sessionCleared,
        sessionCleanupError: sessionCleared ? null : sessionCleanupError,
        data,
      };
    } catch (err) {
      console.warn('Update user password error:', err);
      return {
        success: false,
        passwordUpdated: false,
        sessionCleared: false,
        error: err.message || 'Failed to update password. Please try again.',
      };
    } finally {
      setIsLoading(false);
    }
  };

  // Update account login email via Supabase Auth
  // Strictly invokes supabase.auth.updateUser({ email: cleanEmail })
  const updateAccountEmail = async (newEmail) => {
    // 1. Validation & normalization
    if (!newEmail || typeof newEmail !== 'string') {
      return { success: false, error: 'Email address is required.' };
    }
    const cleanEmail = newEmail.trim().toLowerCase();
    if (!cleanEmail) {
      return { success: false, error: 'Email address is required.' };
    }
    const emailRegex = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;
    if (!emailRegex.test(cleanEmail)) {
      return { success: false, error: 'Please enter a valid email address.' };
    }
    if (cleanEmail.length > 254) {
      return { success: false, error: 'Email address exceeds maximum allowed length.' };
    }

    // 2. Compare against current active email
    const activeCurrent = (session?.user?.email || profile?.email || '').trim().toLowerCase();
    if (activeCurrent && cleanEmail === activeCurrent) {
      return {
        success: false,
        error: 'New email address must be different from your current email address.',
      };
    }

    // 3. Check for third-party OAuth providers (Google)
    const activeUser = session?.user;
    const isOAuth = activeUser?.app_metadata?.provider === 'google' ||
      activeUser?.identities?.some((id) => id.provider === 'google');
    if (isOAuth) {
      return {
        success: false,
        isOAuth: true,
        error: 'Your account is authenticated via Google. Email changes must be managed through your Google account settings.',
      };
    }

    // 4. Concurrency lock
    if (isUpdatingEmailRef.current) {
      return {
        success: false,
        error: 'An email update request is already in progress. Please wait.',
      };
    }

    // 5. Cooldown check (5 seconds)
    const now = Date.now();
    if (now - lastEmailRequestTimeRef.current < 5000) {
      return {
        success: false,
        error: 'Please wait a moment before submitting another email change request.',
      };
    }

    // 6. Session validity check
    if (isSupabaseConfigured && !activeUser) {
      return {
        success: false,
        isSessionExpired: true,
        error: 'Your session has expired. Please log in again to update your email.',
      };
    }

    // Offline / demo fallback
    if (!isSupabaseConfigured) {
      const demoUserId = activeUser?.id || profile?.id || 'demo-user';
      await AsyncStorage.setItem(`@maybewe_pending_email_${demoUserId}`, cleanEmail);
      return {
        success: true,
        isDemo: true,
        pendingConfirmation: true,
        newEmail: cleanEmail,
        oldEmail: activeCurrent,
        message: `A confirmation link has been sent to ${cleanEmail}. In production, your login email will update once confirmed.`,
      };
    }

    isUpdatingEmailRef.current = true;
    lastEmailRequestTimeRef.current = now;

    try {
      const { data, error } = await supabase.auth.updateUser({ email: cleanEmail });

      if (error) {
        let userMsg = error.message;
        const lowerMsg = (error.message || '').toLowerCase();
        if (
          lowerMsg.includes('already registered') ||
          lowerMsg.includes('email_exists') ||
          lowerMsg.includes('duplicate') ||
          error.status === 422
        ) {
          userMsg = 'This email address is already registered with another MaybeWe account. Please use a different email.';
        } else if (
          lowerMsg.includes('rate limit') ||
          lowerMsg.includes('security purposes') ||
          lowerMsg.includes('once every') ||
          error.status === 429
        ) {
          userMsg = 'For security purposes, you can only request an email update once every 60 seconds. Please try again shortly.';
        } else if (lowerMsg.includes('invalid') || lowerMsg.includes('format')) {
          userMsg = 'Please enter a valid email address.';
        }
        return { success: false, error: userMsg };
      }

      const userId = activeUser.id;
      const isPending = Boolean(data?.user?.new_email);
      const isImmediate = data?.user?.email === cleanEmail && !isPending;

      if (isPending) {
        await AsyncStorage.setItem(`@maybewe_pending_email_${userId}`, cleanEmail);
        return {
          success: true,
          pendingConfirmation: true,
          newEmail: cleanEmail,
          oldEmail: activeUser.email,
          message: `A confirmation link has been sent to ${cleanEmail}. Your login email will update once confirmed.`,
        };
      } else if (isImmediate) {
        await AsyncStorage.removeItem(`@maybewe_pending_email_${userId}`);
        setSession((prev) => ({
          ...prev,
          user: {
            ...prev.user,
            email: cleanEmail,
          },
        }));
        setProfile((prev) => (prev ? { ...prev, email: cleanEmail } : null));
        return {
          success: true,
          pendingConfirmation: false,
          newEmail: cleanEmail,
          message: 'Your login email has been updated successfully.',
        };
      }

      return {
        success: true,
        pendingConfirmation: true,
        newEmail: cleanEmail,
        message: `Confirmation email sent to ${cleanEmail}.`,
      };
    } catch (err) {
      console.warn('updateAccountEmail error:', err);
      return {
        success: false,
        error: err.message || 'Failed to update email address. Please try again.',
      };
    } finally {
      isUpdatingEmailRef.current = false;
    }
  };

  // Check whether a pending email change has been confirmed on Supabase
  const checkEmailConfirmationStatus = async () => {
    const userId = session?.user?.id || profile?.id;
    if (!userId) return { confirmed: false, pendingEmail: null };

    const storedPending = await AsyncStorage.getItem(`@maybewe_pending_email_${userId}`);
    const pendingEmail = session?.user?.new_email || storedPending || null;

    if (!isSupabaseConfigured) {
      return {
        confirmed: false,
        pendingEmail,
        activeEmail: session?.user?.email || profile?.email || null,
        isDemo: true,
      };
    }

    try {
      const { data: { session: refreshedSession }, error: refreshErr } = await supabase.auth.refreshSession();
      if (!refreshErr && refreshedSession?.user) {
        setSession(refreshedSession);
        const refreshedUser = refreshedSession.user;

        if (
          (pendingEmail && refreshedUser.email?.toLowerCase() === pendingEmail.toLowerCase()) ||
          (!refreshedUser.new_email && storedPending && refreshedUser.email?.toLowerCase() === storedPending.toLowerCase())
        ) {
          await AsyncStorage.removeItem(`@maybewe_pending_email_${userId}`);
          setProfile((prev) => (prev ? { ...prev, email: refreshedUser.email } : null));
          return {
            confirmed: true,
            pendingEmail: null,
            activeEmail: refreshedUser.email,
          };
        }

        return {
          confirmed: false,
          pendingEmail: refreshedUser.new_email || storedPending,
          activeEmail: refreshedUser.email,
        };
      }
    } catch (e) {
      console.warn('checkEmailConfirmationStatus error:', e);
    }

    return {
      confirmed: false,
      pendingEmail,
      activeEmail: session?.user?.email || profile?.email || null,
    };
  };

  // Cancel or dismiss a pending email change locally
  const cancelPendingEmailChange = async () => {
    const userId = session?.user?.id || profile?.id;
    if (userId) {
      await AsyncStorage.removeItem(`@maybewe_pending_email_${userId}`);
    }
    return { success: true };
  };

  // Signup handler
  const signup = async (userData) => {
    setIsLoading(true);
    try {
      // Validate age if explicitly provided; otherwise satisfy DB NOT NULL age >= 18 constraint
      // until the user selects their real Date of Birth in Step 2/5 of onboarding.
      const hasExplicitAge = userData.age !== undefined && userData.age !== null && userData.age !== '';
      const parsedAge = hasExplicitAge ? parseInt(userData.age, 10) : null;
      if (hasExplicitAge && (isNaN(parsedAge) || parsedAge < 18)) {
        throw new Error('You must be at least 18 years old to join MaybeWe.');
      }
      const ageNum = parsedAge !== null ? parsedAge : 18;
      const initialGender = userData.gender && String(userData.gender).trim().length > 0 ? String(userData.gender).trim() : null;

      if (isSupabaseConfigured) {
        console.log('[Auth] Attempting signUp for:', userData.email);
        const { data: authData, error: authError } = await supabase.auth.signUp({
          email: userData.email,
          password: userData.password,
          options: {
            data: {
              name: userData.name,
              age: ageNum,
              date_of_birth: null,
              gender: initialGender,
              bio: userData.bio || '',
              avatar_url: userData.avatar_url || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=500&auto=format&fit=crop&q=80',
              travel_styles: userData.travel_styles || [],
              languages: userData.languages || ['English'],
              onboarding_step: 1,
              onboarding_completed: false,
            },
          },
        });

        console.log('[Auth] signUp result:', {
          hasUser: !!authData?.user,
          hasSession: !!authData?.session,
          userId: authData?.user?.id || 'NONE',
          error: authError?.message || null,
        });

        if (authError) throw authError;

        if (authData.user) {
          // Confirm Email is OFF for development: require the returned session before attempting the authenticated upsert
          if (!authData.session) {
            return {
              success: false,
              error: 'Signup requires email confirmation before profile creation can proceed.',
            };
          }

          let finalAvatarUrl = userData.avatar_url || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=500&auto=format&fit=crop&q=80';
          if (finalAvatarUrl && isLocalMediaUri(finalAvatarUrl)) {
            try {
              const uploadRes = await uploadMedia({
                uri: finalAvatarUrl,
                bucket: CANONICAL_BUCKETS.TRAVEL_PHOTOS,
                userId: authData.user.id,
                prefix: 'avatar',
              });
              if (uploadRes.success && uploadRes.url) {
                finalAvatarUrl = uploadRes.url;
              } else {
                finalAvatarUrl = 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=500&auto=format&fit=crop&q=80';
              }
            } catch {
              finalAvatarUrl = 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=500&auto=format&fit=crop&q=80';
            }
          }

          const profilePayload = {
            id: authData.user.id,
            name: userData.name,
            age: ageNum,
            date_of_birth: null,
            gender: initialGender,
            bio: userData.bio || '',
            avatar_url: finalAvatarUrl,
            travel_styles: userData.travel_styles || [],
            languages: userData.languages || ['English'],
            onboarding_step: 1,
            onboarding_completed: false,
            verification_status: 'unverified',
            trust_score: 5.00,
            subscription_tier: 'free',
            theme_preference: 'light',
          };

          const { error: profileError } = await supabase
            .from('users')
            .upsert([profilePayload], { onConflict: 'id' });

          if (profileError) {
            console.warn('Profile creation error during signup:', profileError);
            return {
              success: false,
              error: `Profile creation failed: ${profileError.message || 'Database error'}.`,
            };
          }

          await AsyncStorage.multiRemove([DEMO_AUTH_KEY, DEMO_PROFILE_KEY, '@maybewe_cached_profile', GUIDELINES_KEY]);
          setHasAgreedToGuidelines(false);
          setProfile({ ...profilePayload, email: userData.email });
          setSession(authData.session);
          setIsDemoMode(false);
        } else {
          return {
            success: false,
            error: 'User registration failed to establish session credentials.',
          };
        }
        return { success: true, session: authData.session, user: authData.user };
      } else {
        // Demo signup: start strictly as unverified
        const newProfile = {
          id: `user-${Date.now()}`,
          name: userData.name || 'Solo Explorer',
          email: userData.email || 'explorer@traveler.io',
          age: ageNum,
          date_of_birth: null,
          gender: initialGender,
          bio: userData.bio || 'Eager to discover hidden corners and friendly travel companions.',
          avatar_url: userData.avatar_url || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=500&auto=format&fit=crop&q=80',
          travel_styles: userData.travel_styles || ['Culture', 'Adventure'],
          languages: userData.languages || ['English'],
          onboarding_step: 1,
          onboarding_completed: false,
          verification_status: 'unverified',
          trust_score: 5.00,
          subscription_tier: 'free',
          theme_preference: 'light',
          created_at: new Date().toISOString(),
        };

        await AsyncStorage.setItem(DEMO_AUTH_KEY, 'true');
        await AsyncStorage.setItem(DEMO_PROFILE_KEY, JSON.stringify(newProfile));
        await AsyncStorage.removeItem(GUIDELINES_KEY);
        setHasAgreedToGuidelines(false);
        setProfile(newProfile);
        setIsDemoMode(true);
        return { success: true };
      }
    } catch (error) {
      console.warn('Signup error:', error.message);
      return { success: false, error: error.message || 'Unable to complete signup.' };
    } finally {
      setIsLoading(false);
    }
  };

  // Logout handler
  const logout = async () => {
    setIsLoading(true);
    try {
      if (isSupabaseConfigured) {
        try {
          await supabase.auth.signOut();
        } catch (signOutError) {
          console.warn('Supabase signOut error, continuing with local cleanup:', signOutError);
        }
      }
      if (session?.user?.id) {
        pruneLegacyVerificationKeys(session.user.id);
      }
      await terminateActiveLocationTracking().catch(() => {});
      await AsyncStorage.multiRemove([DEMO_AUTH_KEY, DEMO_PROFILE_KEY, '@maybewe_cached_profile', GUIDELINES_KEY]);
      setHasAgreedToGuidelines(false);
      setSession(null);
      setProfile(null);
      setIsPasswordRecovery(false);
      setIsDemoMode(!isSupabaseConfigured);
    } catch (error) {
      console.warn('Logout error:', error);
    } finally {
      setIsLoading(false);
    }
  };

  // Update profile
  const updateProfile = async (updates) => {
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
        // Security restriction: client cannot set verified/failed/rejected or alter verified_at
        const sanitizedUpdates = { ...updates };
        delete sanitizedUpdates.verified_at;
        delete sanitizedUpdates.needsProfileRepair;
        delete sanitizedUpdates.profileError;

        // Security restriction: client cannot change authentication login email via updateProfile
        delete sanitizedUpdates.email;
        delete sanitizedUpdates.new_email;
        delete sanitizedUpdates.email_confirmed_at;
        delete sanitizedUpdates.confirmed_at;

        if (
          sanitizedUpdates.verification_status &&
          ['verified', 'failed', 'rejected'].includes(sanitizedUpdates.verification_status)
        ) {
          delete sanitizedUpdates.verification_status;
        }

        // If avatar_url is a local device URI, safely upload to Supabase Storage before updating DB
        if (sanitizedUpdates.avatar_url && isLocalMediaUri(sanitizedUpdates.avatar_url)) {
          const uploadRes = await uploadMedia({
            uri: sanitizedUpdates.avatar_url,
            bucket: CANONICAL_BUCKETS.TRAVEL_PHOTOS,
            userId,
            prefix: 'avatar',
          });
          if (!uploadRes.success) {
            return {
              success: false,
              error: `Failed to upload profile photo: ${uploadRes.error}`,
            };
          }
          sanitizedUpdates.avatar_url = uploadRes.url;
        }

        // DB columns strictly present in public.users table
        const VALID_DB_COLUMNS = [
          'name', 'age', 'gender', 'bio', 'avatar_url',
          'travel_styles', 'languages', 'theme_preference',
          'subscription_tier',
          'username', 'date_of_birth', 'home_city', 'home_state',
          'gender_custom', 'onboarding_completed', 'onboarding_step'
        ];
        const dbUpdates = {};
        for (const key of Object.keys(sanitizedUpdates)) {
          if (VALID_DB_COLUMNS.includes(key)) {
            dbUpdates[key] = sanitizedUpdates[key];
          }
        }

        // Validate age if provided in updates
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

        // Step 1: If profile is not known to be missing, attempt updating the existing row in public.users
        const isKnownMissing = Boolean(profile?.needsProfileRepair);

        if (!isKnownMissing && Object.keys(dbUpdates).length > 0) {
          const { data, error } = await supabase
            .from('users')
            .update(dbUpdates)
            .eq('id', userId)
            .select()
            .maybeSingle();

          if (error) {
            console.warn('Supabase profile update error:', error.message);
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

            // If the error is due to missing columns in schema cache (e.g. pending migration 29)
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
              const coreDbUpdates = {};
              for (const k of Object.keys(dbUpdates)) {
                if (coreColumns.includes(k)) coreDbUpdates[k] = dbUpdates[k];
              }
              const fallbackRes = Object.keys(coreDbUpdates).length > 0
                ? await supabase.from('users').update(coreDbUpdates).eq('id', userId).select().maybeSingle()
                : { data: profile || {}, error: null };

              if (!fallbackRes.error) {
                updatedDbData = fallbackRes.data || {};
              } else {
                return {
                  success: false,
                  error: `Failed to update profile: ${fallbackRes.error.message || error.message}`,
                };
              }
            } else {
              return {
                success: false,
                error: `Failed to update profile: ${error.message || 'Database error'}`,
              };
            }
          }

          if (data) {
            updatedDbData = data;
          }
        }

        // Step 2: Existing profile success path
        // If row was updated, or if non-DB fields were updated on an existing valid profile
        if (updatedDbData || (!isKnownMissing && Object.keys(dbUpdates).length === 0 && profile && profile.id === userId)) {
          // Sync auth user_metadata so custom fields persist (strictly excluding login email)
          try {
            await supabase.auth.updateUser({
              data: {
                ...(activeUser.user_metadata || session?.user?.user_metadata || {}),
                ...sanitizedUpdates,
              },
            });
          } catch (authMetaErr) {
            console.warn('Sync auth user_metadata note:', authMetaErr);
          }

          if (updates.city) {
            const resolvedState = updates.state || resolveStateForCity(updates.city) || null;
            const locObj = {
              city: updates.city,
              district: updates.city,
              state: resolvedState,
              country: 'India',
              status: 'granted',
              isGPS: false,
              isManual: true,
            };
            AsyncStorage.setItem('@maybewe_user_location', JSON.stringify(locObj)).catch(() => {});
          }

          const merged = {
            ...(profile || {}),
            ...(updatedDbData || {}),
            ...sanitizedUpdates,
            email: activeUser?.email || session?.user?.email || profile?.email || null,
          };
          delete merged.needsProfileRepair;
          delete merged.profileError;

          // Enforce DB authority: client updateProfile never elevates to verified
          pruneLegacyVerificationKeys(userId);

          setProfile(merged);
          try {
            await AsyncStorage.setItem('@maybewe_cached_profile', JSON.stringify(merged));
            if (merged.onboarding_completed === true) {
              await AsyncStorage.setItem(`@maybewe_onboarding_completed_${userId}`, 'true');
            }
            if (merged.username) {
              await AsyncStorage.setItem(`@maybewe_username_${userId}`, merged.username);
            }
            if (merged.onboarding_step) {
              await AsyncStorage.setItem(`@maybewe_onboarding_step_${userId}`, String(merged.onboarding_step));
            }
          } catch {}
          return { success: true, profile: merged };
        }

        // Step 3: Missing-profile recovery path
        // When public.users row does not exist, recover ONLY when real name and age >= 18 are available.
        // Never fabricate name, age, or required fields!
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

        // Determine preserved verification status:
        // Client can NEVER self-verify. Preserve 'pending' if user_verifications or profile indicates pending
        let preservedVerifStatus = 'unverified';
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
          gender: updates.gender || meta.gender || null,
          bio: updates.bio !== undefined ? updates.bio : (meta.bio || ''),
          avatar_url: updates.avatar_url || meta.avatar_url || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=500&auto=format&fit=crop&q=80',
          travel_styles: Array.isArray(updates.travel_styles)
            ? updates.travel_styles
            : (Array.isArray(meta.travel_styles) ? meta.travel_styles : []),
          languages: Array.isArray(updates.languages)
            ? updates.languages
            : (Array.isArray(meta.languages) ? meta.languages : ['English']),
          verification_status: preservedVerifStatus === 'pending' ? 'pending' : 'unverified',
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
          console.warn('Supabase profile recovery upsert error:', upsertError.message);
          return {
            success: false,
            error: `Failed to create profile: ${upsertError.message || 'Database error'}`,
          };
        }

        // Update auth user_metadata with validated name and age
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
        } catch (authMetaErr) {
          console.warn('Could not sync user_metadata with auth:', authMetaErr);
        }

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

        // Enforce DB authority: client updateProfile recovery path never elevates to verified
        pruneLegacyVerificationKeys(userId);

        setProfile(recoveredProfile);
        AsyncStorage.setItem('@maybewe_cached_profile', JSON.stringify(recoveredProfile)).catch(() => {});
        return { success: true, profile: recoveredProfile };
      } else {
        // Demo mode fallback
        if (updates.age !== undefined) {
          const parsedAge = parseInt(updates.age, 10);
          if (isNaN(parsedAge) || parsedAge < 18) {
            return {
              success: false,
              error: 'You must be at least 18 years old to join MaybeWe.',
            };
          }
        }
        const sanitizedUpdates = { ...updates };
        delete sanitizedUpdates.email;
        delete sanitizedUpdates.new_email;
        const updated = {
          ...(profile || {}),
          ...sanitizedUpdates,
          email: profile?.email || null,
        };
        delete updated.needsProfileRepair;
        delete updated.profileError;
        await AsyncStorage.setItem(DEMO_PROFILE_KEY, JSON.stringify(updated));
        setProfile(updated);
        return { success: true, profile: updated };
      }
    } catch (error) {
      console.warn('updateProfile exception:', error);
      return { success: false, error: error.message || 'An unexpected error occurred while updating profile.' };
    }
  };
  // In-flight submission lock to prevent concurrent duplicate submissions
  let isVerificationSubmitting = false;

  // Submit verification selfie - uploads image to private storage bucket, calls validate-selfie Edge Function,
  // and updates user profile based on Google Cloud Vision face detection.
  // Rules:
  // - Exactly 1 face -> VERIFIED
  // - 0 faces -> FAILED ("No face detected. Please upload a clear photo showing your face.")
  // - >1 faces -> FAILED ("Multiple faces detected. Please upload a photo with only you visible.")
  const submitVerification = async (selfieUri) => {
    if (isVerificationSubmitting) {
      return {
        success: false,
        status: 'failed',
        error: 'A verification submission is already being processed. Please wait.',
      };
    }
    isVerificationSubmitting = true;

    try {
      let activeSession = session;
      if (!activeSession && isSupabaseConfigured) {
        try {
          const { data: sessionData } = await supabase.auth.getSession();
          if (sessionData?.session) {
            activeSession = sessionData.session;
            setSession(activeSession);
          }
        } catch (err) {
          console.warn('[Verification] Error retrieving session from Supabase:', err);
        }
      }

      let activeUser = activeSession?.user;
      if (!activeUser && isSupabaseConfigured) {
        try {
          const { data: userData } = await supabase.auth.getUser();
          if (userData?.user) {
            activeUser = userData.user;
          }
        } catch (err) {
          console.warn('[Verification] Error retrieving user from Supabase:', err);
        }
      }

      if (isSupabaseConfigured && !activeUser) {
        return {
          success: false,
          status: 'failed',
          error: 'Authentication session expired or invalid. Please log in again to verify your account.',
        };
      }

      console.log('[Verification] session exists:', !!activeSession);
      console.log('[Verification] user exists:', !!activeUser);
      console.log('[Verification] user ID:', activeUser?.id || 'NONE');

      if (!selfieUri) {
        return {
          success: false,
          status: 'failed',
          error: 'Please capture your selfie before submitting verification.',
        };
      }

      // 1. Local On-Device Face Analysis via MediaPipe BlazeFace
      // Analyzes selfie on-device: requires exactly 1 face, confidence >= 0.60, and valid landmark pose
      const localResult = await analyzeSelfieOnDevice(selfieUri);
      if (!localResult.success) {
        return {
          success: false,
          status: 'failed',
          faceCount: localResult.faceCount ?? 0,
          error: localResult.error || 'Face verification failed on-device analysis.',
        };
      }

      if (isSupabaseConfigured && activeUser) {
        const userId = activeUser.id;
        // 2. Upload actual selfie to private storage bucket 'verification-selfies' (NO public URL)
        const uploadRes = await uploadMedia({
          uri: selfieUri,
          bucket: CANONICAL_BUCKETS.VERIFICATION_SELFIES,
          userId,
          prefix: 'selfie',
          contentType: 'image/jpeg',
        });

        if (!uploadRes.success) {
          console.warn('Verification selfie upload failed:', uploadRes.error);
          return {
            success: false,
            status: 'failed',
            error: `Failed to upload verification selfie: ${uploadRes.error}. Please retry.`,
          };
        }

        const selfiePath = uploadRes.path;

        // 3. Record pending state in user_verifications
        try {
          await supabase
            .from('user_verifications')
            .upsert({
              user_id: userId,
              selfie_path: selfiePath,
              status: 'pending',
              submitted_at: new Date().toISOString(),
              reviewed_at: null,
            }, { onConflict: 'user_id' });
        } catch (uvErr) {
          console.warn('Error recording user_verifications:', uvErr);
        }

        // 4. Update public.users verification_status to pending (allowed by RLS)
        try {
          await supabase
            .from('users')
            .update({ verification_status: 'pending' })
            .eq('id', userId);
        } catch (uErr) {
          console.warn('Error updating users table to pending:', uErr);
        }

        // 5. Try validate-selfie Edge Function invocation
        let validatedStatus = 'pending';
        try {
          const { data: edgeData } = await supabase.functions.invoke('validate-selfie', {
            body: { selfiePath },
          });
          if (edgeData?.status === 'verified' || edgeData?.success) {
            validatedStatus = 'verified';
          }
        } catch (edgeErr) {
          console.log('[Verification] Edge function note:', edgeErr?.message || edgeErr);
        }

        // 6. Complete submission and refresh real database verification status
        pruneLegacyVerificationKeys(userId);
        let finalStatus = validatedStatus;
        try {
          const { data: freshUser } = await supabase
            .from('users')
            .select('verification_status, verified_at')
            .eq('id', userId)
            .maybeSingle();
          if (freshUser?.verification_status) {
            finalStatus = freshUser.verification_status;
          }
        } catch {}

        const updatedProfile = {
          ...(profile || {}),
          id: userId,
          verification_status: finalStatus,
        };
        delete updatedProfile.verification_rejection_reason;
        setProfile(updatedProfile);
        AsyncStorage.setItem('@maybewe_cached_profile', JSON.stringify(updatedProfile)).catch(() => {});

        return {
          success: true,
          status: finalStatus,
          faceCount: 1,
          message: finalStatus === 'verified'
            ? 'Verification successful! Your identity has been verified.'
            : 'Verification selfie received. Your submission is pending security review.',
        };
      } else {
        return {
          success: false,
          status: 'failed',
          error: 'Verification service requires an active network session.',
        };
      }
    } catch (error) {
      return { success: false, status: 'failed', error: error.message };
    } finally {
      isVerificationSubmitting = false;
    }
  };

  // Check current verification status from trusted database
  const checkVerificationStatus = async () => {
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
        pruneLegacyVerificationKeys(userId);

        let userVerificationStatus = null;
        let userVerifiedAt = null;

        // 1. Try reading verification status from public.users (valid schema columns only)
        try {
          const { data, error } = await supabase
            .from('users')
            .select('verification_status, verified_at')
            .eq('id', userId)
            .maybeSingle();

          if (!error && data) {
            userVerificationStatus = data.verification_status;
            userVerifiedAt = data.verified_at;
          }
        } catch (usersErr) {
          console.warn('Could not read verification status from users table:', usersErr);
        }

        if (userVerificationStatus) {
          setProfile((prev) => ({
            ...prev,
            verification_status: userVerificationStatus,
            verified_at: userVerifiedAt,
            verification_rejection_reason: userRejectionReason,
          }));
          return {
            success: true,
            status: userVerificationStatus,
            verified_at: userVerifiedAt,
            rejectionReason: userRejectionReason,
            isVerified: userVerificationStatus === 'verified',
            isPending: userVerificationStatus === 'pending',
            isRejected: userVerificationStatus === 'rejected' || userVerificationStatus === 'failed',
          };
        }

        // 2. Fallback: If public.users is missing or unreadable, query user_verifications for the real status
        try {
          const { data: verif, error: verifErr } = await supabase
            .from('user_verifications')
            .select('status, reviewed_at')
            .eq('user_id', userId)
            .maybeSingle();

          if (!verifErr && verif?.status) {
            setProfile((prev) => ({
              ...prev,
              verification_status: verif.status,
            }));
            return {
              success: true,
              status: verif.status,
              isVerified: verif.status === 'verified',
              isPending: verif.status === 'pending',
              isRejected: verif.status === 'rejected' || verif.status === 'failed',
            };
          }
        } catch (verifCatchErr) {
          console.warn('Error reading from user_verifications:', verifCatchErr);
        }

        const fallbackStatus = profile?.verification_status || 'unverified';
        return {
          success: true,
          status: fallbackStatus,
          isVerified: fallbackStatus === 'verified',
          isPending: fallbackStatus === 'pending',
          isRejected: fallbackStatus === 'rejected' || fallbackStatus === 'failed',
        };
      } else {
        // Fail-closed fallback: offline / unconfigured clients cannot self-verify
        const demoStatus = profile?.verification_status || 'unverified';
        return {
          success: true,
          status: demoStatus,
          isVerified: demoStatus === 'verified',
          isPending: demoStatus === 'pending',
          isRejected: demoStatus === 'rejected' || demoStatus === 'failed',
          isDemo: true,
        };
      }
    } catch (error) {
      console.warn('Error checking verification status:', error);
      return { success: false, error: error.message };
    }
  };

  // Status update guard: Normal clients cannot assign 'verified', 'failed', or 'rejected'
  const setVerificationStatus = async (status) => {
    try {
      if (isSupabaseConfigured && session?.user) {
        if (status === 'verified' || status === 'failed' || status === 'rejected') {
          return {
            success: false,
            error: 'Security restriction: Verification decisions can only be assigned by trusted backend.',
          };
        }
        await supabase
          .from('user_verifications')
          .update({ status })
          .eq('user_id', session.user.id);
        await updateProfile({ verification_status: status });
      } else {
        // Demo mode simulation only
        const verifiedAt = status === 'verified' ? new Date().toISOString() : null;
        await updateProfile({ verification_status: status, verified_at: verifiedAt });
      }
      return { success: true };
    } catch (error) {
      return { success: false, error: error.message };
    }
  };

  const setThemePreference = async (theme) => {
    try {
      await updateProfile({ theme_preference: theme });
      await AsyncStorage.setItem('@maybewe_theme_preference', theme);
      return { success: true };
    } catch (error) {
      return { success: false, error: error.message };
    }
  };

  const agreeToGuidelines = async () => {
    await AsyncStorage.setItem(GUIDELINES_KEY, 'true');
    setHasAgreedToGuidelines(true);
  };

  // Profile repair helper for accounts missing public.users row
  const repairProfile = async (profileData) => {
    return await updateProfile(profileData);
  };

  // Delete account flow
  // 1. Interactive confirmation dialog (can be bypassed if skipConfirmation: true)
  // 2. Recent authentication verification: calls supabase.auth.refreshSession()
  // 3. Server-side deletion: invokes 'delete-account' Edge Function (server-side storage + admin DB RPC)
  //    Fallback: calls supabase.rpc('delete_user_account') if Edge Function is unreachable
  // 4. Honest error handling: aborts if RPC/Edge Function fails, keeping user logged in
  // 5. Success cleanup: clears all local storage tokens, signs out, and resets state
  const deleteAccount = async ({ skipConfirmation = false } = {}) => {
    try {
      if (!skipConfirmation) {
        const confirmed = Platform.OS === 'web'
          ? (typeof window !== 'undefined' ? window.confirm('Are you sure you want to permanently delete your account? All trips, matches, posts, messages, and photos will be permanently removed. This cannot be undone.') : true)
          : await new Promise((resolve) => {
              Alert.alert(
                'Delete Account',
                'Are you sure you want to permanently delete your account? All trips, matches, posts, messages, and photos will be permanently removed. This cannot be undone.',
                [
                  { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
                  { text: 'Delete Permanently', style: 'destructive', onPress: () => resolve(true) },
                ],
                { cancelable: true }
              );
            });
        if (!confirmed) {
          return { success: false, cancelled: true };
        }
      }

      setIsLoading(true);

      // Demo mode fallback
      if (isDemoMode || !isSupabaseConfigured) {
        await AsyncStorage.multiRemove([
          DEMO_AUTH_KEY,
          DEMO_PROFILE_KEY,
          '@maybewe_cached_profile',
          GUIDELINES_KEY,
          '@maybewe_user_location',
        ]);
        setHasAgreedToGuidelines(false);
        setSession(null);
        setProfile(null);
        setIsLoading(false);
        return { success: true, isDemo: true };
      }

      // 1. Verify active authentication & recent auth
      let activeSession = session;
      const { data: sessionData, error: sessionErr } = await supabase.auth.getSession();
      if (sessionErr || !sessionData?.session) {
        setIsLoading(false);
        return {
          success: false,
          error: 'Authentication session expired. Please sign in again before deleting your account.',
        };
      }
      activeSession = sessionData.session;
      setSession(activeSession);

      // Verify freshness via refreshSession to guarantee token validity
      const { data: refreshData, error: refreshErr } = await supabase.auth.refreshSession();
      if (refreshErr) {
        setIsLoading(false);
        return {
          success: false,
          error: `Recent authentication verification failed: ${refreshErr.message || 'Please log in again'}.`,
        };
      }
      if (refreshData?.session) {
        activeSession = refreshData.session;
        setSession(activeSession);
      }

      const userId = activeSession.user.id;

      // 2. Attempt server-side Edge Function (handles storage purge + admin deletion)
      let deletionSucceeded = false;
      let storageCleaned = false;
      let deletionError = null;

      try {
        const { data: edgeData, error: edgeError } = await supabase.functions.invoke('delete-account', {
          body: {},
        });

        if (!edgeError && edgeData?.success) {
          deletionSucceeded = true;
          const allClean = edgeData.storageCleaned !== false && !edgeData.partialStorageFailure;
          storageCleaned = allClean;
        } else if (edgeError) {
          console.warn('[deleteAccount] Edge function note:', edgeError.message);
        }
      } catch (invokeErr) {
        console.warn('[deleteAccount] Edge function invoke exception:', invokeErr.message);
      }

      // 3. Fallback to direct authenticated RPC if Edge Function didn't complete
      // Note: Direct RPC deletes database and auth records, but cannot purge Supabase Storage objects.
      if (!deletionSucceeded) {
        const { data: rpcData, error: rpcError } = await supabase.rpc('delete_user_account');
        if (rpcError) {
          deletionError = rpcError.message || 'Database account deletion failed.';
        } else if (rpcData && rpcData.success === false) {
          deletionError = rpcData.error || 'Database account deletion failed.';
        } else {
          deletionSucceeded = true;
          storageCleaned = false;
        }
      }

      // 4. Honest error check: DO NOT log out user if deletion failed
      if (!deletionSucceeded) {
        setIsLoading(false);
        return {
          success: false,
          error: deletionError || 'Account deletion failed. Your account remains active.',
        };
      }

      // 5. Success cleanup
      pruneLegacyVerificationKeys(userId);
      await terminateActiveLocationTracking().catch(() => {});
      await AsyncStorage.multiRemove([
        DEMO_AUTH_KEY,
        DEMO_PROFILE_KEY,
        '@maybewe_cached_profile',
        GUIDELINES_KEY,
        '@maybewe_user_location',
      ]);

      try {
        await supabase.auth.signOut();
      } catch (signOutErr) {
        console.warn('Supabase signOut error after deletion:', signOutErr);
      }

      setHasAgreedToGuidelines(false);
      setSession(null);
      setProfile(null);
      setIsLoading(false);

      return {
        success: true,
        storageCleaned,
        message: storageCleaned
          ? 'Your account, associated data, and storage photos have been permanently deleted.'
          : 'Your account and database records were deleted, but server storage cleanup was unavailable.',
      };
    } catch (err) {
      setIsLoading(false);
      console.error('Unexpected error during deleteAccount:', err);
      return {
        success: false,
        error: err.message || 'An unexpected error occurred during account deletion.',
      };
    }
  };

  return (
    <AuthContext.Provider
      value={{
        session,
        user: session?.user || (profile ? { id: profile.id, email: profile.email } : null),
        profile,
        isLoading,
        isDemoMode,
        isPasswordRecovery,
        setIsPasswordRecovery,
        authRecoveryError,
        setAuthRecoveryError,
        hasAgreedToGuidelines,
        login,
        loginWithGoogle,
        signInWithGoogle: loginWithGoogle,
        signup,
        resetPassword,
        updateUserPassword,
        updateAccountEmail,
        checkEmailConfirmationStatus,
        cancelPendingEmailChange,
        logout,
        deleteAccount,
        updateProfile,
        repairProfile,
        submitVerification,
        checkVerificationStatus,
        setVerificationStatus,
        setThemePreference,
        agreeToGuidelines,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}

export default AuthContext;
