// ============================================================================
// MAYBEWE FORGOT PASSWORD SCREEN (app/(auth)/forgot-password.jsx)
// Minimal, clean, modern mobile-first Reset Password screen
// ============================================================================

import React, { useState, useEffect, useRef } from 'react';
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
import MaybeWeBrandLogo from '../../components/ui/MaybeWeBrandLogo';

export default function ForgotPasswordScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { resetPassword } = useAuth();

  const [email, setEmail] = useState('');
  const [emailFocused, setEmailFocused] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [submittedEmail, setSubmittedEmail] = useState('');
  const isSubmittingRef = useRef(false);

  useEffect(() => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      document.title = 'Reset Password — MaybeWe';
    }
  }, []);

  const handleResetPassword = async () => {
    if (isSubmittingRef.current || loading) return;

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) {
      setErrorMessage('Please enter your email address.');
      return;
    }

    // Basic email format validation
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(cleanEmail)) {
      setErrorMessage('Please enter a valid email address.');
      return;
    }

    // Check offline status
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setErrorMessage("You're offline. Check your internet connection and try again.");
      return;
    }

    isSubmittingRef.current = true;
    setLoading(true);
    setErrorMessage('');

    try {
      const res = await resetPassword(cleanEmail);
      if (res?.rateLimited) {
        setErrorMessage('Too many reset requests. Please wait a few minutes before trying again.');
        return;
      }
      if (res?.isOffline) {
        setErrorMessage("You're offline. Check your internet connection and try again.");
        return;
      }
      if (res?.success) {
        setSubmittedEmail(cleanEmail);
        setIsSubmitted(true);
      } else {
        setErrorMessage(res?.error || 'Failed to send password reset email. Please try again.');
      }
    } catch (err) {
      console.warn('Reset password error:', err);
      setErrorMessage('An unexpected error occurred. Please try again.');
    } finally {
      setLoading(false);
      isSubmittingRef.current = false;
    }
  };

  const handleTryAgain = () => {
    setIsSubmitted(false);
    setErrorMessage('');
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
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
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

          {!isSubmitted ? (
            <>
              {/* Heading Section */}
              <View style={styles.welcomeSection}>
                <Text style={styles.headingText}>Reset Password</Text>
                <Text style={styles.subtitleText}>
                  Enter the email associated with your account and we'll send you a link to reset your password.
                </Text>
              </View>

              {/* Error Message Banner */}
              {errorMessage ? (
                <View style={styles.errorBanner}>
                  <Ionicons name="alert-circle" size={17} color="#DC2626" style={{ marginRight: 8 }} />
                  <Text style={styles.errorBannerText}>{errorMessage}</Text>
                </View>
              ) : null}

              {/* Form Container */}
              <View style={styles.formContainer}>
                {/* Email Input */}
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
                    placeholder="name@example.com"
                    placeholderTextColor="#94A3B8"
                    value={email}
                    onChangeText={(text) => {
                      setEmail(text);
                      if (errorMessage) setErrorMessage('');
                    }}
                    onFocus={() => setEmailFocused(true)}
                    onBlur={() => setEmailFocused(false)}
                    keyboardType="email-address"
                    autoCapitalize="none"
                    autoCorrect={false}
                    returnKeyType="done"
                    onSubmitEditing={handleResetPassword}
                  />
                </View>

                {/* Send Reset Link CTA Button */}
                <TouchableOpacity
                  style={[
                    styles.resetBtn,
                    loading && styles.resetBtnDisabled,
                  ]}
                  onPress={handleResetPassword}
                  disabled={loading}
                  activeOpacity={0.88}
                  accessibilityRole="button"
                  accessibilityLabel="Send Reset Link"
                >
                  {loading ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Text style={styles.resetBtnText}>Send Reset Link</Text>
                  )}
                </TouchableOpacity>

                {/* Bottom Link: "Remember your password? Sign In" */}
                <View style={styles.bottomLinkContainer}>
                  <Text style={styles.bottomRegularText}>Remember your password? </Text>
                  <TouchableOpacity
                    onPress={() => router.push('/(auth)/login')}
                    activeOpacity={0.7}
                    accessibilityRole="button"
                    accessibilityLabel="Sign In"
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <Text style={styles.bottomHighlightText}>Sign In</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </>
          ) : (
            /* Success Confirmation View */
            <View style={styles.successContainer}>
              <View style={styles.successIconBadge}>
                <Ionicons name="mail-unread-outline" size={32} color="#0A84FF" />
              </View>

              <Text style={styles.successTitle}>Check your inbox</Text>
              <Text style={styles.successMessage}>
                If an account exists for this email, we've sent instructions to reset your password:
              </Text>
              <Text style={styles.successEmail}>{submittedEmail}</Text>

              <Text style={styles.successHint}>
                Follow the link in that email to create a new password. If you don't see it within a few minutes, please check your spam folder.
              </Text>

              <TouchableOpacity
                style={styles.resetBtn}
                onPress={() => router.replace('/(auth)/login')}
                activeOpacity={0.88}
                accessibilityRole="button"
                accessibilityLabel="Back to Sign In"
              >
                <Text style={styles.resetBtnText}>Back to Sign In</Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={handleTryAgain}
                style={styles.tryAgainButton}
                activeOpacity={0.75}
                accessibilityRole="button"
                accessibilityLabel="Try a different email"
              >
                <Text style={styles.tryAgainText}>Didn't receive it? Try a different email</Text>
              </TouchableOpacity>
            </View>
          )}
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
    marginBottom: 22,
  },
  headingText: {
    fontFamily: FONTS.bold,
    fontSize: 24,
    fontWeight: '800',
    color: '#0F172A',
    textAlign: 'center',
    letterSpacing: -0.4,
    marginBottom: 8,
  },
  subtitleText: {
    fontFamily: FONTS.regular,
    fontSize: 14,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 20,
    paddingHorizontal: 6,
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
    marginBottom: 16,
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
  resetBtn: {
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
  resetBtnDisabled: {
    opacity: 0.7,
  },
  resetBtnText: {
    fontFamily: FONTS.bold,
    fontSize: 15.5,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: -0.2,
  },
  bottomLinkContainer: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 24,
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

  // Success View Styles
  successContainer: {
    alignItems: 'center',
    width: '100%',
    alignSelf: 'stretch',
  },
  successIconBadge: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(10, 132, 255, 0.2)',
    backgroundColor: 'rgba(10, 132, 255, 0.08)',
    marginBottom: 16,
  },
  successTitle: {
    fontFamily: FONTS.bold,
    fontSize: 22,
    fontWeight: '800',
    color: '#0F172A',
    textAlign: 'center',
    letterSpacing: -0.3,
    marginBottom: 8,
  },
  successMessage: {
    fontFamily: FONTS.regular,
    fontSize: 14,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 20,
    paddingHorizontal: 8,
  },
  successEmail: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: '#0A84FF',
    textAlign: 'center',
    marginVertical: 10,
  },
  successHint: {
    fontFamily: FONTS.regular,
    fontSize: 12.5,
    color: '#94A3B8',
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: 24,
    paddingHorizontal: 8,
  },
  tryAgainButton: {
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 12,
  },
  tryAgainText: {
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: '#0A84FF',
  },
});
