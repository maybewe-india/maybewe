import React, { useEffect, useState, useRef } from 'react';
import {
  View,
  Text,
  ActivityIndicator,
  StyleSheet,
  TouchableOpacity,
  Platform,
} from 'react-native';
import { useRouter, useLocalSearchParams, Stack } from 'expo-router';
import * as Linking from 'expo-linking';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { useAuth } from '../../lib/authContext';
import { getOnboardingProgress } from '../../lib/onboardingService';
import { RADII } from '../../lib/theme';

export default function AuthCallbackScreen() {
  const router = useRouter();
  const params = useLocalSearchParams();
  const incomingUrl = Linking.useURL();
  const { session, profile, isLoading, hasAgreedToGuidelines } = useAuth();

  const [status, setStatus] = useState('loading'); // 'loading' | 'error' | 'success'
  const [errorMessage, setErrorMessage] = useState('');
  const hasNavigatedRef = useRef(false);

  useEffect(() => {
    let isCancelled = false;

    // 1. Inspect incoming parameters and URL for OAuth error indications
    let errorParam = params?.error_description || params?.error || null;
    let errorCode = params?.error_code || null;

    if (!errorParam && incomingUrl) {
      try {
        const parsed = new URL(incomingUrl.replace('#', '?'));
        errorParam =
          parsed.searchParams.get('error_description') ||
          parsed.searchParams.get('error');
        errorCode = parsed.searchParams.get('error_code');
      } catch {
        const errorMatch =
          incomingUrl.match(/[?&#]error_description=([^&#]+)/) ||
          incomingUrl.match(/[?&#]error=([^&#]+)/);
        if (errorMatch) errorParam = decodeURIComponent(errorMatch[1]);
      }
    }

    if (errorParam) {
      let friendlyMessage = 'Google sign-in could not be completed.';
      const rawError = String(errorParam).toLowerCase();
      if (rawError.includes('denied') || params?.error === 'access_denied') {
        friendlyMessage = 'Google sign-in was cancelled or access was denied.';
      } else {
        try {
          friendlyMessage = decodeURIComponent(String(errorParam).replace(/\+/g, ' '));
        } catch {
          friendlyMessage = String(errorParam);
        }
      }
      setStatus('error');
      setErrorMessage(friendlyMessage);
      return;
    }

    // 2. Check if authentication and profile loading are already finalized
    if (session && profile && !isLoading) {
      if (hasNavigatedRef.current) return;
      hasNavigatedRef.current = true;
      setStatus('success');

      // Ensure incomplete users finish the 5-step onboarding before verification/Home
      const onboardingProgress = getOnboardingProgress(profile);
      if (onboardingProgress.needsOnboarding) {
        router.replace('/(auth)/onboarding');
        return;
      }

      // Navigate based on verified identity status
      if (profile.verification_status === 'verified') {
        router.replace('/(tabs)');
      } else if (!hasAgreedToGuidelines) {
        router.replace('/(auth)/guidelines');
      } else {
        router.replace('/(auth)/verification');
      }
      return;
    }

    // 3. Safety timeout: if after 10 seconds no session is found and loading has completed
    const timeoutId = setTimeout(() => {
      if (!isCancelled && !hasNavigatedRef.current) {
        if (!session && !isLoading) {
          setStatus('error');
          setErrorMessage('No active sign-in session found. Please try logging in again.');
        }
      }
    }, 10000);

    return () => {
      isCancelled = true;
      clearTimeout(timeoutId);
    };
  }, [session, profile, isLoading, hasAgreedToGuidelines, params, incomingUrl]);

  const handleReturnToLogin = () => {
    if (hasNavigatedRef.current) return;
    hasNavigatedRef.current = true;
    router.replace('/(auth)/login');
  };

  return (
    <>
      <Stack.Screen options={{ headerShown: false }} />
      <StatusBar style="dark" />
      <View style={styles.container}>
        <View style={styles.card}>
          {status === 'error' ? (
            <>
              <View style={styles.errorIconWrapper}>
                <Ionicons name="alert-circle-outline" size={44} color="#C25E5E" />
              </View>
              <Text style={styles.title}>Sign-In Incomplete</Text>
              <Text style={styles.subtitle}>{errorMessage || 'Authentication could not be completed.'}</Text>
              <TouchableOpacity
                style={styles.button}
                onPress={handleReturnToLogin}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel="Return to Login"
              >
                <Text style={styles.buttonText}>Return to Login</Text>
              </TouchableOpacity>
            </>
          ) : status === 'success' ? (
            <>
              <View style={styles.iconWrapper}>
                <Ionicons name="checkmark-circle-outline" size={44} color="#2E7D32" />
              </View>
              <Text style={styles.title}>Welcome to MaybeWe</Text>
              <Text style={styles.subtitle}>Opening your travel sanctuary...</Text>
            </>
          ) : (
            <>
              <View style={styles.iconWrapper}>
                <Ionicons name="sparkles" size={32} color="#B99A5E" />
              </View>
              <Text style={styles.title}>Completing sign-in...</Text>
              <Text style={styles.subtitle}>Preparing your travel sanctuary...</Text>
              <ActivityIndicator size="large" color="#B99A5E" style={styles.spinner} />
            </>
          )}
        </View>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F7F5F0',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    paddingVertical: 36,
    paddingHorizontal: 28,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#EDE5DA',
    ...Platform.select({
      web: {
        boxShadow: '0 12px 32px rgba(23, 24, 23, 0.08)',
      },
      default: {
        shadowColor: '#171817',
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.08,
        shadowRadius: 16,
        elevation: 4,
      },
    }),
  },
  iconWrapper: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: 'rgba(231, 211, 181, 0.25)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
    borderWidth: 1,
    borderColor: 'rgba(185, 154, 94, 0.2)',
  },
  errorIconWrapper: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: 'rgba(194, 94, 94, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
    borderWidth: 1,
    borderColor: 'rgba(194, 94, 94, 0.25)',
  },
  title: {
    fontSize: 22,
    fontWeight: '700',
    color: '#171817',
    textAlign: 'center',
    marginBottom: 8,
    fontFamily: Platform.select({
      web: '"Manrope", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
      default: 'Manrope_700Bold',
    }),
  },
  subtitle: {
    fontSize: 14,
    color: '#77766F',
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 16,
    fontFamily: Platform.select({
      web: '"Manrope", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
      default: 'Manrope_400Regular',
    }),
  },
  spinner: {
    marginTop: 12,
    marginBottom: 4,
  },
  button: {
    backgroundColor: '#171817',
    paddingVertical: 14,
    paddingHorizontal: 28,
    borderRadius: RADII.full,
    marginTop: 12,
    width: '100%',
    alignItems: 'center',
  },
  buttonText: {
    color: '#FBFAF7',
    fontWeight: '700',
    fontSize: 15,
    fontFamily: Platform.select({
      web: '"Manrope", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
      default: 'Manrope_700Bold',
    }),
  },
});
