import React, { useEffect, useState } from 'react';
import { Stack, useRouter, useSegments, useGlobalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { StyleSheet, Platform, View, Text, TouchableOpacity, ActivityIndicator } from 'react-native';
import { useFonts } from 'expo-font';
import { Asset } from 'expo-asset';
import { AuthProvider, useAuth } from '../lib/authContext';
import { ThemeProvider, useTheme } from '../lib/themeContext';
import { COLORS, FONTS } from '../lib/theme';
import TestNavigatorModal from '../components/TestNavigatorModal';
import { getOnboardingProgress } from '../lib/onboardingService';

function AuthRouteGuard({ children }) {
  const { session, user, profile, isLoading, isPasswordRecovery, hasAgreedToGuidelines } = useAuth();
  const segments = useSegments();
  const router = useRouter();


  useEffect(() => {
    if (isLoading) return;

    // Allow dedicated showcase screen strictly in local development

    const firstSegment = segments[0] || '';
    const inAuthGroup = firstSegment === '(auth)';
    const inShowcase = firstSegment === 'showcase';

    if (__DEV__ && inShowcase) return;

    const currentSubRoute = segments[1] || '';

    // Allow dedicated auth callback route to manage its own completion and navigation
    const isAuthCallback = firstSegment === 'auth' && (currentSubRoute === 'callback' || segments.join('/') === 'auth/callback');
    if (isAuthCallback) return;

    // CRITICAL: When on reset-password or in password recovery mode, do NOT redirect to verification, tabs, or login!
    if (currentSubRoute === 'reset-password' || isPasswordRecovery) {
      if (currentSubRoute !== 'reset-password') {
        router.replace('/(auth)/reset-password');
      }
      return;
    }

    const isVerified = profile?.verification_status === 'verified';
    const isAuthenticated = Boolean(user || session?.user || profile?.id);

    console.log('[AuthGuard] route:', segments.join('/'), 'isAuthenticated:', isAuthenticated, 'isVerified:', isVerified, 'hasAgreedToGuidelines:', hasAgreedToGuidelines);

    if (isAuthenticated) {
      // Wait until profile has finished loading before making onboarding routing decisions
      if (!profile) return;

      // 1. Check if required onboarding steps are complete
      const onboardingProgress = getOnboardingProgress(profile);
      if (onboardingProgress.needsOnboarding) {
        if (currentSubRoute !== 'onboarding' && currentSubRoute !== 'terms' && currentSubRoute !== 'privacy') {
          console.log('[AuthGuard] User needs onboarding -> Redirecting to /(auth)/onboarding');
          router.replace('/(auth)/onboarding');
          return;
        }
        return;
      }

      // 2. User has completed onboarding:
      // If user is on any pre-login auth screen, navigate directly to Home!
      const isPreLoginAuthScreen =
        currentSubRoute === 'welcome' ||
        currentSubRoute === 'login' ||
        currentSubRoute === 'signup' ||
        currentSubRoute === 'forgot-password' ||
        currentSubRoute === 'theme-selection';

      if (inAuthGroup && isPreLoginAuthScreen) {
        console.log('[AuthGuard] Onboarding completed -> Navigating to /(tabs)');
        router.replace('/(tabs)');
        return;
      }

      // When finishing onboarding, continue to identity verification (or Home if already verified)
      if (inAuthGroup && currentSubRoute === 'onboarding') {
        if (!isVerified && !hasAgreedToGuidelines) {
          console.log('[AuthGuard] Onboarding completed -> Navigating to /(auth)/guidelines');
          router.replace('/(auth)/guidelines');
        } else if (!isVerified) {
          console.log('[AuthGuard] Onboarding completed -> Navigating to /(auth)/verification');
          router.replace('/(auth)/verification');
        } else {
          console.log('[AuthGuard] Onboarding completed -> Navigating to /(tabs)');
          router.replace('/(tabs)');
        }
        return;
      }

      // For unverified users outside the tab experience who haven't completed safety guidelines
      if (!isVerified && !hasAgreedToGuidelines && inAuthGroup && currentSubRoute !== 'guidelines' && currentSubRoute !== 'terms' && currentSubRoute !== 'privacy') {
        router.replace('/(auth)/guidelines');
        return;
      }
    } else {
      // User is not logged in: only public auth screens are allowed
      const isPublicAuthScreen =
        currentSubRoute === 'welcome' ||
        currentSubRoute === 'login' ||
        currentSubRoute === 'signup' ||
        currentSubRoute === 'forgot-password' ||
        currentSubRoute === 'reset-password' ||
        currentSubRoute === 'terms' ||
        currentSubRoute === 'privacy';

      if (!inAuthGroup || !isPublicAuthScreen) {
        console.log('[AuthGuard] Unauthenticated access to', segments.join('/'), '-> Redirecting to /(auth)/welcome');
        router.replace('/(auth)/welcome');
      }
    }
  }, [session, user, profile, isLoading, isPasswordRecovery, hasAgreedToGuidelines, segments]);

  return children;
}

function ThemedAppContainer({ children }) {
  const { colors } = useTheme();

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <StatusBar style="dark" />
      {children}
    </View>
  );
}

const FONT_ASSETS = {
  ionicons: require('../assets/fonts/Ionicons.ttf'),
  Ionicons: require('../assets/fonts/Ionicons.ttf'),
  Manrope_400Regular: require('../assets/fonts/Manrope_400Regular.ttf'),
  Manrope_500Medium: require('../assets/fonts/Manrope_500Medium.ttf'),
  Manrope_600SemiBold: require('../assets/fonts/Manrope_600SemiBold.ttf'),
  Manrope_700Bold: require('../assets/fonts/Manrope_700Bold.ttf'),
  Manrope_800ExtraBold: require('../assets/fonts/Manrope_800ExtraBold.ttf'),
};

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts(FONT_ASSETS);
  const [fontWaitExpired, setFontWaitExpired] = useState(false);

  useEffect(() => {
    if (fontsLoaded || fontError) return;
    const timer = setTimeout(() => setFontWaitExpired(true), 4000);
    return () => clearTimeout(timer);
  }, [fontsLoaded, fontError]);

  useEffect(() => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      document.title = 'MaybeWe — Solo Travel Matching';

      // Register explicit local @font-face rules with weight ranges so:
      // 1. Ionicons & Manrope load from first-party /assets/frontend/assets/fonts/ (never node_modules)
      // 2. Specifying fontWeight alongside Manrope_700Bold never triggers faux double-bold
      const fontStyleId = 'maybewe-local-font-faces';
      if (!document.getElementById(fontStyleId)) {
        try {
          const resolveUri = (mod) => {
            const asset = Asset.fromModule(mod);
            return asset?.uri || '';
          };
          const ionUri = resolveUri(FONT_ASSETS.ionicons);
          const m400 = resolveUri(FONT_ASSETS.Manrope_400Regular);
          const m500 = resolveUri(FONT_ASSETS.Manrope_500Medium);
          const m600 = resolveUri(FONT_ASSETS.Manrope_600SemiBold);
          const m700 = resolveUri(FONT_ASSETS.Manrope_700Bold);
          const m800 = resolveUri(FONT_ASSETS.Manrope_800ExtraBold);

          const fontStyle = document.createElement('style');
          fontStyle.id = fontStyleId;
          fontStyle.innerHTML = `
            ${ionUri ? `@font-face { font-family: 'ionicons'; src: url('${ionUri}') format('truetype'); font-display: block; }` : ''}
            ${ionUri ? `@font-face { font-family: 'Ionicons'; src: url('${ionUri}') format('truetype'); font-display: block; }` : ''}
            ${m400 ? `@font-face { font-family: 'Manrope_400Regular'; src: url('${m400}') format('truetype'); font-weight: 100 900; font-display: swap; }` : ''}
            ${m500 ? `@font-face { font-family: 'Manrope_500Medium'; src: url('${m500}') format('truetype'); font-weight: 100 900; font-display: swap; }` : ''}
            ${m600 ? `@font-face { font-family: 'Manrope_600SemiBold'; src: url('${m600}') format('truetype'); font-weight: 100 900; font-display: swap; }` : ''}
            ${m700 ? `@font-face { font-family: 'Manrope_700Bold'; src: url('${m700}') format('truetype'); font-weight: 100 900; font-display: swap; }` : ''}
            ${m800 ? `@font-face { font-family: 'Manrope_800ExtraBold'; src: url('${m800}') format('truetype'); font-weight: 100 900; font-display: swap; }` : ''}
            ${m400 ? `@font-face { font-family: 'Manrope'; src: url('${m400}') format('truetype'); font-weight: 400; font-display: swap; }` : ''}
            ${m500 ? `@font-face { font-family: 'Manrope'; src: url('${m500}') format('truetype'); font-weight: 500; font-display: swap; }` : ''}
            ${m600 ? `@font-face { font-family: 'Manrope'; src: url('${m600}') format('truetype'); font-weight: 600; font-display: swap; }` : ''}
            ${m700 ? `@font-face { font-family: 'Manrope'; src: url('${m700}') format('truetype'); font-weight: 700; font-display: swap; }` : ''}
            ${m800 ? `@font-face { font-family: 'Manrope'; src: url('${m800}') format('truetype'); font-weight: 800; font-display: swap; }` : ''}
          `;
          document.head.appendChild(fontStyle);
        } catch {}
      }

      const styleId = 'maybewe-global-style';
      if (!document.getElementById(styleId)) {
        const style = document.createElement('style');
        style.id = styleId;
        style.innerHTML = `
          html, body {
            width: 100%;
            height: 100%;
            margin: 0 !important;
            padding: 0 !important;
            overflow-x: hidden !important;
            background-color: #F7F5F0 !important;
            -webkit-font-smoothing: antialiased;
          }
          html[data-theme="light"], body[data-theme="light"] {
            background-color: #F7F5F0 !important;
          }
          * {
            box-sizing: border-box;
          }

          /* Remove browser default blue outline / focus ring on inputs, textareas, and buttons */
          input, textarea, select {
            outline: none !important;
            outline-style: none !important;
            box-shadow: none !important;
            -webkit-tap-highlight-color: transparent !important;
          }
          input:focus, textarea:focus, select:focus, button:focus {
            outline: none !important;
            outline-style: none !important;
            box-shadow: none !important;
          }
          *:focus {
            outline: none !important;
          }

          /* Suppress browser-native password reveal and clear controls (e.g. Edge, IE) to prevent duplicate eye icons on web */
          input::-ms-reveal,
          input::-ms-clear {
            display: none !important;
            width: 0 !important;
            height: 0 !important;
          }

          /* Force all React Native Web background images and image wrappers to cover 100% width and height */
          [style*="background-image"] {
            background-size: cover !important;
            background-position: center !important;
            background-repeat: no-repeat !important;
            width: 100% !important;
            height: 100% !important;
          }
          div[style*="position: absolute"] > div[style*="background-image"],
          div[style*="position: absolute"] > img {
            width: 100% !important;
            height: 100% !important;
            object-fit: cover !important;
          }

          /* LAPTOP & DESKTOP RESPONSIVE CONTAINER (Screen width > 768px) */
          @media (min-width: 769px) {
            body {
              background-color: #F6FAFF !important;
              min-height: 100vh !important;
              overflow-x: hidden !important;
            }
            #root {
              width: 100% !important;
              max-width: 100% !important;
              min-height: 100vh !important;
              height: 100vh !important;
              margin: 0 !important;
              position: relative !important;
              overflow: hidden !important;
            }
          }

          /* MOBILE VIEW (Screen width <= 768px): Edge-to-edge native appearance */
          @media (max-width: 768px) {
            #root {
              width: 100% !important;
              max-width: 100% !important;
              height: 100% !important;
              margin: 0 !important;
              box-shadow: none !important;
              border-radius: 0 !important;
            }
          }
        `;
        document.head.appendChild(style);
      }
    }
  }, []);

  if (!fontsLoaded && !fontError && !fontWaitExpired) {
    return (
      <View style={styles.fontLoadingRoot}>
        <ActivityIndicator size="small" color="#0A84FF" />
      </View>
    );
  }

  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider>
        <AuthProvider>
          <ThemeProvider>
            <AuthRouteGuard>
              <ThemedAppContainer>
                {__DEV__ && process.env.EXPO_PUBLIC_ENABLE_TEST_NAVIGATOR === 'true' ? (
                  <TestNavigatorModal />
                ) : null}
                <Stack
                  screenOptions={{
                    headerShown: false,
                    animation: 'slide_from_right',
                  }}
                >
                  <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
                  <Stack.Screen name="(auth)" options={{ headerShown: false }} />
                  <Stack.Screen
                    name="chat/[id]"
                    options={{
                      headerShown: false,
                      presentation: 'card',
                    }}
                  />
                  <Stack.Screen
                    name="review/[id]"
                    options={{
                      headerShown: false,
                      presentation: 'modal',
                    }}
                  />
                  <Stack.Screen
                    name="settings"
                    options={{
                      headerShown: false,
                      presentation: 'card',
                    }}
                  />
                  <Stack.Screen
                    name="hangouts"
                    options={{
                      headerShown: false,
                      presentation: 'card',
                    }}
                  />
                  <Stack.Screen
                    name="add-friends"
                    options={{
                      headerShown: false,
                      presentation: 'card',
                    }}
                  />
                  <Stack.Screen
                    name="profile/[id]"
                    options={{
                      headerShown: false,
                      presentation: 'card',
                    }}
                  />
                  <Stack.Screen
                    name="showcase"
                    options={{
                      headerShown: false,
                    }}
                  />
                  <Stack.Screen
                    name="auth/callback"
                    options={{
                      headerShown: false,
                    }}
                  />
                  <Stack.Screen
                    name="+not-found"
                    options={{
                      headerShown: false,
                    }}
                  />
                </Stack>
              </ThemedAppContainer>
            </AuthRouteGuard>
          </ThemeProvider>
        </AuthProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

export function ErrorBoundary({ error, retry }) {
  return (
    <View style={styles.errorContainer}>
      <Text style={styles.errorTitle}>Something went wrong</Text>
      <Text style={styles.errorMsg}>{error?.message || 'An unexpected error occurred.'}</Text>
      <TouchableOpacity style={styles.errorBtn} onPress={retry} activeOpacity={0.8}>
        <Text style={styles.errorBtnText}>Reload App</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#F7F5F0',
  },
  fontLoadingRoot: {
    flex: 1,
    backgroundColor: '#F4F8FC',
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorContainer: {
    flex: 1,
    backgroundColor: '#F7F5F0',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  errorTitle: {
    fontFamily: FONTS.bold,
    fontSize: 22,
    fontWeight: '700',
    color: '#171817',
    marginBottom: 8,
  },
  errorMsg: {
    fontFamily: FONTS.regular,
    fontSize: 14,
    color: '#475569',
    textAlign: 'center',
    marginBottom: 20,
  },
  errorBtn: {
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    paddingHorizontal: 28,
    paddingVertical: 14,
    borderRadius: 30,
  },
  errorBtnText: {
    fontFamily: FONTS.bold,
    color: '#0F172A',
    fontWeight: '700',
    fontSize: 15,
  },
});
