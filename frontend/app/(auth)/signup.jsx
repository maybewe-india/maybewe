// ============================================================================
// MAYBEWE SIGN UP SCREEN (app/(auth)/signup.jsx)
// Minimal, clean, modern mobile-first Sign Up screen matching approved design
// Responsive across narrow Android screens, iOS, and Web with zero horizontal overflow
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
import { FONTS } from '../../lib/theme';
import { INDIAN_LANGUAGES } from '../../lib/indiaData';
import MaybeWeBrandLogo from '../../components/ui/MaybeWeBrandLogo';
import GoogleLogo from '../../components/ui/GoogleLogo';

const EMAIL_REGEX = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*\.[a-zA-Z]{2,}$/;

export default function SignupScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { signup, signInWithGoogle, loginWithGoogle } = useAuth();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [nameFocused, setNameFocused] = useState(false);
  const [emailFocused, setEmailFocused] = useState(false);
  const [passwordFocused, setPasswordFocused] = useState(false);
  const [confirmPasswordFocused, setConfirmPasswordFocused] = useState(false);

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const isNavigatingRef = useRef(false);

  const handleSignUp = async () => {
    const trimmedName = name.trim();
    const trimmedEmail = email.trim().toLowerCase();

    // Field Validations
    if (!trimmedName) {
      setErrorMessage('Please enter your full name.');
      return;
    }
    if (trimmedName.length < 2) {
      setErrorMessage('Please enter a valid full name.');
      return;
    }
    if (!trimmedEmail || !EMAIL_REGEX.test(trimmedEmail)) {
      setErrorMessage('Please enter a valid email address.');
      return;
    }
    if (!password) {
      setErrorMessage('Please enter a password.');
      return;
    }
    if (password.length < 6) {
      setErrorMessage('Password must be at least 6 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMessage('Passwords do not match. Please re-enter.');
      return;
    }

    setLoading(true);
    setErrorMessage('');

    try {
      const res = await signup({
        name: trimmedName,
        email: trimmedEmail,
        password,
        bio: '',
        travel_styles: [],
        languages: ['English'],
        avatar_url: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=500&auto=format&fit=crop&q=80',
      });

      setLoading(false);

      if (res?.success) {
        // Navigate forward in onboarding flow
        router.push('/(auth)/onboarding');
      } else {
        setErrorMessage(res?.error || 'Failed to create your account. Please try again.');
      }
    } catch (err) {
      setLoading(false);
      setErrorMessage(err.message || 'An unexpected error occurred during registration.');
    }
  };

  const handleGoogleSignUp = async () => {
    setGoogleLoading(true);
    setErrorMessage('');
    try {
      const googleAuth = signInWithGoogle || loginWithGoogle;
      if (typeof googleAuth !== 'function') {
        throw new Error('Google sign-up service is currently initializing. Please try again.');
      }
      const res = await googleAuth();
      if (res?.error) {
        setErrorMessage(typeof res.error === 'string' ? res.error : res.error.message || 'Google sign-up could not be completed.');
      } else if (res?.success) {
        if (!res.redirecting) {
          router.replace('/(tabs)');
        }
      }
    } catch (err) {
      setErrorMessage(err.message || 'An unexpected error occurred with Google sign-up.');
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleBack = () => {
    if (typeof router.canGoBack === 'function' && router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(auth)/welcome');
    }
  };

  const handleNavigateTerms = () => {
    if (isNavigatingRef.current) return;
    isNavigatingRef.current = true;
    router.push('/(auth)/terms');
    setTimeout(() => {
      isNavigatingRef.current = false;
    }, 600);
  };

  const handleNavigatePrivacy = () => {
    if (isNavigatingRef.current) return;
    isNavigatingRef.current = true;
    router.push('/(auth)/privacy');
    setTimeout(() => {
      isNavigatingRef.current = false;
    }, 600);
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
            paddingBottom: Math.max(insets.bottom, 16) + 24,
          },
        ]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.contentContainer}>
          {/* Top Bar with Clean Circular Back Button and Step 1 of 5 Pill */}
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

            <View style={styles.stepIndicatorPill}>
              <Text style={styles.stepIndicatorText}>1 of 5</Text>
            </View>
          </View>

          {/* Step 1/5 Progress Bar */}
          <View style={styles.progressBarTrack}>
            <View style={[styles.progressBarFill, { width: '20%' }]} />
          </View>

          {/* Centered MaybeWe Brand Logo */}
          <View style={styles.logoSection}>
            <MaybeWeBrandLogo width={150} height={42} />
          </View>

          {/* Welcome Text Section */}
          <View style={styles.welcomeSection}>
            <Text style={styles.headingText}>Create Your Account</Text>
            <Text style={styles.subtitleText}>Join a community of travelers and explorers</Text>
          </View>

          {/* Error Message Banner */}
          {errorMessage ? (
            <View style={styles.errorBanner}>
              <Ionicons name="alert-circle" size={17} color="#DC2626" style={{ marginRight: 8 }} />
              <Text style={styles.errorBannerText}>{errorMessage}</Text>
            </View>
          ) : null}

          {/* Form Fields */}
          <View style={styles.formContainer}>
            {/* Full Name Field */}
            <View style={[styles.inputWrapper, nameFocused && styles.inputWrapperFocused]}>
              <Ionicons
                name="person-outline"
                size={18}
                color={nameFocused ? '#0A84FF' : '#64748B'}
                style={styles.inputIcon}
              />
              <TextInput
                style={styles.textInput}
                placeholder="Full Name"
                placeholderTextColor="#94A3B8"
                value={name}
                onChangeText={(val) => {
                  setName(val);
                  if (errorMessage) setErrorMessage('');
                }}
                onFocus={() => setNameFocused(true)}
                onBlur={() => setNameFocused(false)}
                autoCapitalize="words"
                autoCorrect={false}
              />
            </View>

            {/* Email Address Field */}
            <View style={[styles.inputWrapper, emailFocused && styles.inputWrapperFocused]}>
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
              />
            </View>

            {/* Create Password Field */}
            <View style={[styles.inputWrapper, passwordFocused && styles.inputWrapperFocused]}>
              <Ionicons
                name="lock-closed-outline"
                size={18}
                color={passwordFocused ? '#0A84FF' : '#64748B'}
                style={styles.inputIcon}
              />
              <TextInput
                style={styles.textInput}
                placeholder="Create Password"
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

            {/* Confirm Password Field */}
            <View style={[styles.inputWrapper, confirmPasswordFocused && styles.inputWrapperFocused]}>
              <Ionicons
                name="lock-closed-outline"
                size={18}
                color={confirmPasswordFocused ? '#0A84FF' : '#64748B'}
                style={styles.inputIcon}
              />
              <TextInput
                style={styles.textInput}
                placeholder="Confirm Password"
                placeholderTextColor="#94A3B8"
                secureTextEntry={!showConfirmPassword}
                value={confirmPassword}
                onChangeText={(val) => {
                  setConfirmPassword(val);
                  if (errorMessage) setErrorMessage('');
                }}
                onFocus={() => setConfirmPasswordFocused(true)}
                onBlur={() => setConfirmPasswordFocused(false)}
                autoCapitalize="none"
                autoCorrect={false}
              />
              <TouchableOpacity
                onPress={() => setShowConfirmPassword(!showConfirmPassword)}
                style={styles.eyeToggleBtn}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                accessibilityRole="button"
                accessibilityLabel={showConfirmPassword ? 'Hide password' : 'Show password'}
              >
                <Ionicons
                  name={showConfirmPassword ? 'eye-outline' : 'eye-off-outline'}
                  size={19}
                  color={showConfirmPassword ? '#0A84FF' : '#64748B'}
                />
              </TouchableOpacity>
            </View>

            {/* Primary Sign Up Button (Full Width, 50px Height, 14px Radius) */}
            <TouchableOpacity
              style={styles.signUpBtn}
              onPress={handleSignUp}
              disabled={loading || googleLoading}
              activeOpacity={0.88}
              accessibilityRole="button"
              accessibilityLabel="Sign Up"
            >
              {loading ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text style={styles.signUpBtnText}>Sign Up</Text>
              )}
            </TouchableOpacity>

            {/* Divider: "or continue with" */}
            <View style={styles.dividerRow}>
              <View style={styles.dividerLine} />
              <Text style={styles.dividerText}>or continue with</Text>
              <View style={styles.dividerLine} />
            </View>

            {/* Google Sign-Up Button */}
            <TouchableOpacity
              style={styles.googleBtn}
              onPress={handleGoogleSignUp}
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

            {/* Legal Disclaimer: Terms of Service & Privacy Policy */}
            <View style={styles.legalNoticeContainer}>
              <Text style={styles.legalNoticeText}>
                By signing up, you agree to our{' '}
                <Text
                  style={styles.legalLinkText}
                  onPress={handleNavigateTerms}
                >
                  Terms of Service
                </Text>{' '}
                and{' '}
                <Text
                  style={styles.legalLinkText}
                  onPress={handleNavigatePrivacy}
                >
                  Privacy Policy
                </Text>
                .
              </Text>
            </View>
          </View>

          {/* Bottom Link to Sign In */}
          <View style={styles.bottomLinkContainer}>
            <Text style={styles.bottomRegularText}>Already have an account? </Text>
            <TouchableOpacity
              onPress={() => router.push('/(auth)/login')}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel="Sign In"
            >
              <Text style={styles.bottomHighlightText}>Sign In</Text>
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
    backgroundColor: '#F4F8FC',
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
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  stepIndicatorPill: {
    backgroundColor: '#EBF3FE',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#D6E8FF',
  },
  stepIndicatorText: {
    fontFamily: FONTS.bold,
    fontSize: 12,
    fontWeight: '700',
    color: '#0A84FF',
  },
  progressBarTrack: {
    width: '100%',
    height: 4,
    backgroundColor: '#E2E8F0',
    borderRadius: 2,
    overflow: 'hidden',
    marginBottom: 14,
  },
  progressBarFill: {
    height: '100%',
    backgroundColor: '#0A84FF',
    borderRadius: 2,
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
    marginTop: 2,
    marginBottom: 14,
  },
  welcomeSection: {
    alignItems: 'center',
    marginBottom: 18,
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
    marginBottom: 14,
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
    marginBottom: 12,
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
    paddingRight: 6,
  },
  eyeToggleBtn: {
    padding: 6,
    marginLeft: 4,
  },
  signUpBtn: {
    width: '100%',
    alignSelf: 'stretch',
    height: 50,
    borderRadius: 14,
    backgroundColor: '#0A84FF',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
    ...Platform.select({
      web: { boxShadow: '0 4px 14px rgba(10, 132, 255, 0.28)' },
      ios: { shadowColor: '#0A84FF', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.25, shadowRadius: 8 },
      android: { elevation: 3 },
    }),
  },
  signUpBtnText: {
    fontFamily: FONTS.bold,
    fontSize: 16,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: 0.2,
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 14,
    alignSelf: 'stretch',
    width: '100%',
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: 'rgba(10, 132, 255, 0.12)',
  },
  dividerText: {
    marginHorizontal: 12,
    fontFamily: FONTS.regular,
    fontSize: 12.5,
    color: '#94A3B8',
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
    borderColor: 'rgba(10, 132, 255, 0.14)',
    ...Platform.select({
      web: { boxShadow: '0 2px 8px rgba(0, 0, 0, 0.04)' },
      ios: { shadowColor: '#000000', shadowOffset: { width: 0, height: 1.5 }, shadowOpacity: 0.05, shadowRadius: 4 },
      android: { elevation: 1 },
    }),
  },
  googleBtnText: {
    fontFamily: FONTS.semiBold,
    fontSize: 14.5,
    fontWeight: '600',
    color: '#0F172A',
    marginLeft: 10,
  },
  legalNoticeContainer: {
    marginTop: 14,
    paddingHorizontal: 4,
    alignItems: 'center',
    alignSelf: 'stretch',
    width: '100%',
  },
  legalNoticeText: {
    fontFamily: FONTS.regular,
    fontSize: 12.5,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 18,
  },
  legalLinkText: {
    fontFamily: FONTS.semiBold,
    color: '#0A84FF',
    fontWeight: '600',
  },
  bottomLinkContainer: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 18,
    paddingBottom: 4,
  },
  bottomRegularText: {
    fontFamily: FONTS.regular,
    fontSize: 14,
    color: '#64748B',
  },
  bottomHighlightText: {
    fontFamily: FONTS.semiBold,
    fontSize: 14,
    fontWeight: '700',
    color: '#0A84FF',
  },
});
