// ============================================================================
// MAYBEWE SIGN IN SCREEN (app/(auth)/login.jsx)
// Minimal, clean, modern mobile-first Sign In screen matching approved design
// ============================================================================

import React, { useState, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  ActivityIndicator,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../lib/authContext';
import { FONTS, RADII } from '../../lib/theme';
import MaybeWeBrandLogo from '../../components/ui/MaybeWeBrandLogo';
import GoogleLogo from '../../components/ui/GoogleLogo';

export default function LoginScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { login, signInWithGoogle, loginWithGoogle } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [emailFocused, setEmailFocused] = useState(false);
  const [passwordFocused, setPasswordFocused] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const isNavigatingRef = useRef(false);

  const handleSignIn = async () => {
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setErrorMessage('Please enter both your email and password.');
      return;
    }

    setLoading(true);
    setErrorMessage('');

    try {
      const res = await login(trimmedEmail, password);
      if (!res?.success) {
        setErrorMessage(res?.error || 'Unable to sign in. Please check your credentials.');
        setLoading(false);
        return;
      }

      setLoading(false);
      router.replace('/(tabs)');
    } catch (err) {
      setLoading(false);
      setErrorMessage(err.message || 'An unexpected error occurred during sign-in.');
    }
  };

  const handleGoogleSignIn = async () => {
    setGoogleLoading(true);
    setErrorMessage('');
    try {
      const googleAuth = signInWithGoogle || loginWithGoogle;
      if (typeof googleAuth !== 'function') {
        throw new Error('Google sign-in service is currently initializing. Please try again.');
      }
      const res = await googleAuth();
      if (res?.error) {
        setErrorMessage(typeof res.error === 'string' ? res.error : res.error.message || 'Google sign-in could not be completed.');
      } else if (res?.success) {
        if (!res.redirecting) {
          router.replace('/(tabs)');
        }
      }
    } catch (err) {
      setErrorMessage(err.message || 'An unexpected error occurred with Google sign-in.');
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleDemoSignIn = async () => {
    setLoading(true);
    setErrorMessage('');
    try {
      const res = await login('demo@maybewe.com', 'demo');
      if (res?.success) {
        router.replace('/(tabs)');
      }
    } catch (e) {
      setErrorMessage('Could not initialize demo traveler session.');
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = () => {
    if (isNavigatingRef.current) return;
    isNavigatingRef.current = true;
    router.push('/(auth)/forgot-password');
    setTimeout(() => {
      isNavigatingRef.current = false;
    }, 1000);
  };

  const handleBack = () => {
    if (typeof router.canGoBack === 'function' && router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(auth)/welcome');
    }
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={styles.root}
    >
      <StatusBar style="dark" />

      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: Math.max(insets.top, 16) + 8,
            paddingBottom: Math.max(insets.bottom, 16) + 20,
          },
        ]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.contentContainer}>
          {/* Top Bar with Clean Back Button */}
          <View style={styles.topBar}>
            <TouchableOpacity
              onPress={handleBack}
              style={styles.backButton}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel="Back"
            >
              <Ionicons name="chevron-back" size={20} color="#0F172A" />
            </TouchableOpacity>
          </View>

          {/* MaybeWe Brand Logo */}
          <View style={styles.logoSection}>
            <MaybeWeBrandLogo width={150} height={42} />
          </View>

          {/* Welcome Text Section */}
          <View style={styles.welcomeSection}>
            <Text style={styles.headingText}>Welcome Back 👋</Text>
            <Text style={styles.subtitleText}>Sign in to continue your journey</Text>
          </View>

          {/* Error Message Banner */}
          {errorMessage ? (
            <View style={styles.errorBanner}>
              <Ionicons name="alert-circle" size={17} color="#DC2626" style={{ marginRight: 8 }} />
              <Text style={styles.errorBannerText}>{errorMessage}</Text>
            </View>
          ) : null}

          {/* Form Fields Container */}
          <View style={styles.formContainer}>
            {/* Email Field */}
            <View
              style={[
                styles.inputWrapper,
                emailFocused && styles.inputWrapperFocused,
              ]}
            >
              <Ionicons
                name="mail-outline"
                size={18}
                color={emailFocused ? '#0A84FF' : '#64748B'}
                style={styles.inputIcon}
              />
              <TextInput
                style={styles.textInput}
                placeholder="Email Address"
                placeholderTextColor="#94A3B8"
                value={email}
                onChangeText={(val) => {
                  setEmail(val);
                  if (errorMessage) setErrorMessage('');
                }}
                onFocus={() => setEmailFocused(true)}
                onBlur={() => setEmailFocused(false)}
                autoCapitalize="none"
                keyboardType="email-address"
                autoCorrect={false}
                returnKeyType="next"
              />
            </View>

            {/* Password Field */}
            <View
              style={[
                styles.inputWrapper,
                passwordFocused && styles.inputWrapperFocused,
              ]}
            >
              <Ionicons
                name="lock-closed-outline"
                size={18}
                color={passwordFocused ? '#0A84FF' : '#64748B'}
                style={styles.inputIcon}
              />
              <TextInput
                style={styles.textInput}
                placeholder="Password"
                placeholderTextColor="#94A3B8"
                secureTextEntry={!showPassword}
                value={password}
                onChangeText={(val) => {
                  setPassword(val);
                  if (errorMessage) setErrorMessage('');
                }}
                onFocus={() => setPasswordFocused(true)}
                onBlur={() => setPasswordFocused(false)}
                autoCapitalize="none"
                autoCorrect={false}
                returnKeyType="done"
                onSubmitEditing={handleSignIn}
              />
              <TouchableOpacity
                onPress={() => setShowPassword(!showPassword)}
                style={styles.eyeToggleBtn}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                accessibilityRole="button"
                accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
              >
                <Ionicons
                  name={showPassword ? 'eye-outline' : 'eye-off-outline'}
                  size={19}
                  color={showPassword ? '#0A84FF' : '#64748B'}
                />
              </TouchableOpacity>
            </View>

            {/* Forgot Password Link */}
            <TouchableOpacity
              onPress={handleForgotPassword}
              style={styles.forgotPasswordBtn}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel="Forgot Password"
            >
              <Text style={styles.forgotPasswordText}>Forgot Password?</Text>
            </TouchableOpacity>

            {/* Primary Sign In CTA Button */}
            <TouchableOpacity
              style={[
                styles.signInBtn,
                (loading || googleLoading) && styles.signInBtnDisabled,
              ]}
              onPress={handleSignIn}
              disabled={loading || googleLoading}
              activeOpacity={0.88}
              accessibilityRole="button"
              accessibilityLabel="Sign In"
            >
              {loading ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text style={styles.signInBtnText}>Sign In</Text>
              )}
            </TouchableOpacity>

            {/* Divider: "or continue with" */}
            <View style={styles.dividerRow}>
              <View style={styles.dividerLine} />
              <Text style={styles.dividerText}>or continue with</Text>
              <View style={styles.dividerLine} />
            </View>

            {/* Google Sign-In Button */}
            <TouchableOpacity
              style={[
                styles.googleBtn,
                (loading || googleLoading) && styles.googleBtnDisabled,
              ]}
              onPress={handleGoogleSignIn}
              disabled={loading || googleLoading}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel="Continue with Google"
            >
              {googleLoading ? (
                <ActivityIndicator size="small" color="#0A84FF" />
              ) : (
                <>
                  <GoogleLogo size={20} />
                  <Text style={styles.googleBtnText}>Continue with Google</Text>
                </>
              )}
            </TouchableOpacity>

            {/* Demo Traveler Access for Verification and Preview */}
            <TouchableOpacity
              style={styles.demoBtn}
              onPress={handleDemoSignIn}
              disabled={loading || googleLoading}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel="Explore as Demo Traveler"
            >
              <Ionicons name="sparkles" size={16} color="#0A84FF" style={{ marginRight: 8 }} />
              <Text style={styles.demoBtnText}>Explore as Demo Traveler</Text>
            </TouchableOpacity>
          </View>

          {/* Bottom Link: "Don't have an account? Sign Up" */}
          <View style={styles.bottomLinkContainer}>
            <Text style={styles.bottomRegularText}>Don't have an account? </Text>
            <TouchableOpacity
              onPress={() => router.push('/(auth)/signup')}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel="Sign Up"
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Text style={styles.bottomHighlightText}>Sign Up</Text>
            </TouchableOpacity>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#F4F8FC', // Consistent soft blue atmosphere
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  contentContainer: {
    width: '100%',
    maxWidth: 420,
    alignSelf: 'center',
  },
  topBar: {
    width: '100%',
    alignItems: 'flex-start',
    marginBottom: 8,
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: 'rgba(10, 132, 255, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      web: { boxShadow: '0 2px 8px rgba(10, 132, 255, 0.06)' },
      ios: { shadowColor: '#0A84FF', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.08, shadowRadius: 5 },
      android: { elevation: 2 },
    }),
  },
  logoSection: {
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
    marginBottom: 18,
  },
  welcomeSection: {
    alignItems: 'center',
    marginBottom: 20,
  },
  headingText: {
    fontFamily: FONTS.bold,
    fontSize: 24,
    fontWeight: '800',
    color: '#0F172A',
    textAlign: 'center',
    letterSpacing: -0.4,
    marginBottom: 6,
  },
  subtitleText: {
    fontFamily: FONTS.regular,
    fontSize: 14,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 20,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.25)',
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginBottom: 16,
  },
  errorBannerText: {
    flex: 1,
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: '#DC2626',
    lineHeight: 18,
  },
  formContainer: {
    width: '100%',
    alignSelf: 'stretch',
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 50,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: 'rgba(10, 132, 255, 0.12)',
    borderRadius: 14,
    paddingHorizontal: 14,
    marginBottom: 14,
    alignSelf: 'stretch',
    width: '100%',
    ...Platform.select({
      web: { boxShadow: '0 2px 6px rgba(10, 132, 255, 0.04)' },
      ios: { shadowColor: '#0A84FF', shadowOffset: { width: 0, height: 1.5 }, shadowOpacity: 0.05, shadowRadius: 4 },
      android: { elevation: 1 },
    }),
  },
  inputWrapperFocused: {
    borderColor: '#0A84FF',
    ...Platform.select({
      web: { boxShadow: '0 0 0 2px rgba(10, 132, 255, 0.16)' },
      ios: { shadowColor: '#0A84FF', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.15, shadowRadius: 6 },
      android: { elevation: 2 },
    }),
  },
  inputIcon: {
    marginRight: 10,
  },
  textInput: {
    flex: 1,
    height: '100%',
    fontFamily: FONTS.medium,
    fontSize: 14.5,
    color: '#0F172A',
    paddingVertical: 0,
  },
  eyeToggleBtn: {
    padding: 6,
    marginLeft: 4,
  },
  forgotPasswordBtn: {
    alignSelf: 'flex-end',
    marginTop: -2,
    marginBottom: 18,
    paddingVertical: 4,
    paddingHorizontal: 2,
  },
  forgotPasswordText: {
    fontFamily: FONTS.semiBold,
    fontSize: 13,
    fontWeight: '600',
    color: '#0A84FF',
  },
  signInBtn: {
    width: '100%',
    alignSelf: 'stretch',
    height: 50,
    borderRadius: 14,
    backgroundColor: '#0A84FF',
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      web: { boxShadow: '0 4px 14px rgba(10, 132, 255, 0.28)' },
      ios: { shadowColor: '#0A84FF', shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.25, shadowRadius: 8 },
      android: { elevation: 3 },
    }),
  },
  signInBtnDisabled: {
    opacity: 0.7,
  },
  signInBtnText: {
    fontFamily: FONTS.bold,
    fontSize: 15.5,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: -0.2,
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 18,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: 'rgba(10, 132, 255, 0.12)',
  },
  dividerText: {
    marginHorizontal: 12,
    fontFamily: FONTS.medium,
    fontSize: 12.5,
    color: '#64748B',
  },
  googleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
    alignSelf: 'stretch',
    height: 50,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: 'rgba(10, 132, 255, 0.12)',
    ...Platform.select({
      web: { boxShadow: '0 2px 8px rgba(10, 132, 255, 0.05)' },
      ios: { shadowColor: '#0A84FF', shadowOffset: { width: 0, height: 1.5 }, shadowOpacity: 0.06, shadowRadius: 5 },
      android: { elevation: 1.5 },
    }),
  },
  googleBtnDisabled: {
    opacity: 0.7,
  },
  demoBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
    alignSelf: 'stretch',
    height: 48,
    borderRadius: 14,
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    marginTop: 12,
  },
  demoBtnText: {
    fontFamily: FONTS.semiBold,
    fontSize: 14,
    fontWeight: '700',
    color: '#0A84FF',
  },
  googleBtnText: {
    fontFamily: FONTS.semiBold,
    fontSize: 14.5,
    fontWeight: '600',
    color: '#0F172A',
    marginLeft: 10,
  },
  bottomLinkContainer: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 26,
    paddingVertical: 4,
  },
  bottomRegularText: {
    fontFamily: FONTS.regular,
    fontSize: 14,
    color: '#64748B',
  },
  bottomHighlightText: {
    fontFamily: FONTS.bold,
    fontSize: 14,
    fontWeight: '700',
    color: '#0A84FF',
  },
});
