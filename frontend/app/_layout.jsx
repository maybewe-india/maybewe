import React, { useEffect } from 'react';
import { Stack, useRouter, useSegments, useGlobalSearchParams } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { StyleSheet, Platform, View, Text, TouchableOpacity } from 'react-native';
import {
  useFonts,
  Manrope_400Regular,
  Manrope_500Medium,
  Manrope_600SemiBold,
  Manrope_700Bold,
  Manrope_800ExtraBold,
} from '@expo-google-fonts/manrope';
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

export default function RootLayout() {
  const [fontsLoaded] = useFonts({
    Manrope_400Regular,
    Manrope_500Medium,
    Manrope_600SemiBold,
    Manrope_700Bold,
    Manrope_800ExtraBold,
  });

  useEffect(() => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      document.title = 'MaybeWe — Solo Travel Matching';

      const linkId = 'expo-google-font-manrope';
      if (!document.getElementById(linkId)) {
        const link = document.createElement('link');
        link.id = linkId;
        link.rel = 'stylesheet';
        link.href = 'https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700;800&display=swap';
        document.head.appendChild(link);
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
              display: flex !important;
              align-items: center !important;
              justify-content: center !important;
              background: radial-gradient(circle at 50% 25%, #FBFAF7 0%, #F1EEE6 45%, #E5D8C8 100%) !important;
              min-height: 100vh !important;
              overflow: hidden !important;
            }
            #root {
              max-width: 480px !important;
              width: 100% !important;
              height: 100vh !important;
              margin: 0 auto !important;
              position: relative !important;
              box-shadow: 0 20px 60px rgba(23, 24, 23, 0.12), 0 0 0 1px rgba(215, 210, 200, 0.65) !important;
              overflow: hidden !important;
              background-color: #F7F5F0 !important;
            }
            html[data-theme="light"] #root,
            body[data-theme="light"] #root {
              background-color: #F7F5F0 !important;
              box-shadow: 0 20px 60px rgba(23, 24, 23, 0.12), 0 0 0 1px rgba(215, 210, 200, 0.65) !important;
            }

            /* React Native Web Modal Portal Constraint on Desktop:
               ModalPortal appends a plain <div> to document.body, inside of which ModalContent has [aria-modal="true"].
               Constrain both the portal container and modal element to mobile-width (480px) and center them */
            body > div:not(#root) {
              max-width: 480px !important;
              left: 50% !important;
              right: auto !important;
              transform: translateX(-50%) !important;
              position: fixed !important;
              top: 0 !important;
              bottom: 0 !important;
              width: 100% !important;
              overflow: hidden !important;
              box-shadow: 0 20px 60px rgba(23, 24, 23, 0.25) !important;
              pointer-events: none !important;
            }
            body > div:not(#root) > * {
              pointer-events: auto !important;
            }
            div[aria-modal="true"] {
              max-width: 480px !important;
              left: 50% !important;
              right: auto !important;
              transform: translateX(-50%) !important;
              width: 100% !important;
            }

            /* When showcase screen is opened on laptop, allow full desktop width */
            body.showcase-wide #root,
            #root:has([data-showcase="true"]) {
              max-width: 100% !important;
              height: 100vh !important;
              box-shadow: none !important;
              border-radius: 0 !important;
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

  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider>
        <AuthProvider>
          <ThemeProvider>
            <AuthRouteGuard>
              <ThemedAppContainer>
                <TestNavigatorModal />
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
