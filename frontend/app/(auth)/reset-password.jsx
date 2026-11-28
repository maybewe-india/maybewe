// ============================================================================
// MAYBEWE CREATE NEW PASSWORD SCREEN (frontend/app/(auth)/reset-password.jsx)
// Clean MaybeWe blue-and-white authentication experience.
// Preserves full Supabase recovery session verification, PKCE code exchange,
// hash token handling, password update, and recovery session cleanup.
// ============================================================================

import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FONTS, RADII } from '../../lib/theme';
import InputField from '../../components/ui/InputField';
import MaybeWeBrandLogo from '../../components/ui/MaybeWeBrandLogo';
import { useAuth } from '../../lib/authContext';
import { supabase, isSupabaseConfigured } from '../../lib/supabaseClient';

const MIN_PASSWORD_LENGTH = 6; // Matches Supabase Auth configured minimum password length

export default function ResetPasswordScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { session, setIsPasswordRecovery, authRecoveryError, updateUserPassword } = useAuth();
  const isSubmittingRef = useRef(false);

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [checkingSession, setCheckingSession] = useState(true);
  const [hasValidSession, setHasValidSession] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [urlError, setUrlError] = useState('');
  const [isSuccess, setIsSuccess] = useState(false);
  const [sessionCleared, setSessionCleared] = useState(true);
  const [cleanupWarning, setCleanupWarning] = useState('');

  useEffect(() => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      document.title = 'Create New Password — MaybeWe';
    }

    let isMounted = true;

    async function verifyRecoverySession() {
      try {
        setCheckingSession(true);

        if (authRecoveryError) {
          if (isMounted) {
            setUrlError(authRecoveryError);
            setCheckingSession(false);
          }
          return;
        }

        // Check for error parameters or recovery tokens in URL on Web
        if (Platform.OS === 'web' && typeof window !== 'undefined') {
          const urlString = window.location.href;
          let parsedError = null;

          try {
            const parsed = new URL(urlString.replace('#', '?'));
            parsedError =
              parsed.searchParams.get('error_description') ||
              parsed.searchParams.get('error');
          } catch {
            const errorMatch =
              urlString.match(/[?&#]error_description=([^&#]+)/) ||
              urlString.match(/[?&#]error=([^&#]+)/);
            if (errorMatch) parsedError = decodeURIComponent(errorMatch[1]);
          }

          if (parsedError) {
            if (isMounted) {
              setUrlError(
                'This password reset link is invalid or has expired. Please request a new one.'
              );
              setCheckingSession(false);
            }
            return;
          }

          const searchParams = new URLSearchParams(window.location.search);
          const hash = window.location.hash || '';
          const code = searchParams.get('code');

          if (code && isSupabaseConfigured) {
            try {
              const { data: exData, error: exErr } =
                await supabase.auth.exchangeCodeForSession(code);
              if (!exErr && exData?.session) {
                if (isMounted) {
                  setHasValidSession(true);
                  setIsPasswordRecovery(true);
                  setCheckingSession(false);
                }
                return;
              }
            } catch (exchangeCatchErr) {
              console.warn('PKCE code exchange error:', exchangeCatchErr);
              if (isMounted) {
                setUrlError('This password reset link is invalid or has expired. Please request a new one.');
                setCheckingSession(false);
              }
              return;
            }
          } else if (hash.includes('access_token') && isSupabaseConfigured) {
            try {
              const hashParams = new URLSearchParams(hash.replace(/^#/, ''));
              const accessToken = hashParams.get('access_token');
              const refreshToken = hashParams.get('refresh_token');
              if (accessToken && refreshToken) {
                const { data: sData, error: sErr } = await supabase.auth.setSession({
                  access_token: accessToken,
                  refresh_token: refreshToken,
                });
                if (!sErr && sData?.session) {
                  if (isMounted) {
                    setHasValidSession(true);
                    setIsPasswordRecovery(true);
                    setCheckingSession(false);
                  }
                  return;
                }
              }
            } catch (hashCatchErr) {
              console.warn('Hash session parse error:', hashCatchErr);
            }
          }
        }

        // Verify active Supabase recovery session
        if (isSupabaseConfigured) {
          const { data: { session: currentSession } } =
            await supabase.auth.getSession();
          if (isMounted) {
            if (currentSession?.user) {
              setHasValidSession(true);
              setIsPasswordRecovery(true);
            } else {
              setHasValidSession(false);
            }
            setCheckingSession(false);
          }
        } else {
          // Demo / offline fallback
          if (isMounted) {
            setHasValidSession(true);
            setCheckingSession(false);
          }
        }
      } catch (err) {
        console.warn('Error verifying recovery session:', err);
        if (isMounted) {
          setHasValidSession(false);
          setCheckingSession(false);
        }
      }
    }

    verifyRecoverySession();

    return () => {
      isMounted = false;
    };
  }, []);

  const handleNewPasswordChange = (text) => {
    setNewPassword(text);
    if (errorMessage) setErrorMessage('');
  };

  const handleConfirmPasswordChange = (text) => {
    setConfirmPassword(text);
    if (errorMessage) setErrorMessage('');
  };

  const handleUpdatePassword = async () => {
    if (isSubmittingRef.current || loading) return;

    if (!newPassword || newPassword.length < MIN_PASSWORD_LENGTH) {
      setErrorMessage(`Password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
      return;
    }

    if (newPassword !== confirmPassword) {
      setErrorMessage('Passwords do not match. Please try again.');
      return;
    }

    isSubmittingRef.current = true;
    setLoading(true);
    setErrorMessage('');

    try {
      if (typeof updateUserPassword === 'function') {
        const res = await updateUserPassword(newPassword);
        if (!res?.passwordUpdated && !res?.success) {
          setErrorMessage(res?.error || 'Failed to update password. Please try again.');
          return;
        }

        if (res?.sessionCleared === false) {
          setSessionCleared(false);
          setCleanupWarning(
            res?.sessionCleanupError
              ? `Your password was updated, but the local session could not be cleared (${res.sessionCleanupError}). Please close and reopen the app before signing in.`
              : 'Your password was updated, but your recovery session could not be automatically cleared on this device. Please restart the app or sign out before signing in.'
          );
        } else {
          setSessionCleared(true);
          setCleanupWarning('');
        }
        setIsSuccess(true);
      } else if (isSupabaseConfigured) {
        const { error } = await supabase.auth.updateUser({
          password: newPassword,
        });

        if (error) {
          setErrorMessage(error.message || 'Failed to update password. Please try again.');
          return;
        }

        let cleared = false;
        let signOutErrorMsg = null;
        try {
          const { error: signOutErr } = await supabase.auth.signOut({ scope: 'local' });
          if (signOutErr) {
            signOutErrorMsg = signOutErr.message;
          } else {
            cleared = true;
          }
        } catch (signOutCatchErr) {
          signOutErrorMsg = signOutCatchErr?.message;
        }

        setIsPasswordRecovery(false);
        if (!cleared) {
          setSessionCleared(false);
          setCleanupWarning(
            signOutErrorMsg
              ? `Your password was updated, but the local session could not be cleared (${signOutErrorMsg}). Please close and reopen the app before signing in.`
              : 'Your password was updated, but your recovery session could not be automatically cleared on this device. Please restart the app or sign out before signing in.'
          );
        } else {
          setSessionCleared(true);
          setCleanupWarning('');
        }
        setIsSuccess(true);
      } else {
        setSessionCleared(true);
        setCleanupWarning('');
        setIsSuccess(true);
      }
    } catch (err) {
      console.warn('Update user password error:', err);
      setErrorMessage(err.message || 'An unexpected error occurred while resetting password.');
    } finally {
      setLoading(false);
      isSubmittingRef.current = false;
    }
  };

  const handleNavigateToLogin = async () => {
    try {
      await supabase.auth.signOut({ scope: 'local' });
    } catch {}
    setIsPasswordRecovery(false);
    router.replace('/(auth)/login');
  };

  const meetsMinLength = newPassword.length >= MIN_PASSWORD_LENGTH;
  const hasMismatch = confirmPassword.length > 0 && newPassword !== confirmPassword;
  const passwordsMatch = confirmPassword.length > 0 && newPassword === confirmPassword;

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      style={styles.root}
    >
      <StatusBar style="dark" />

      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: Math.max(insets.top, 20) + 12,
            paddingBottom: Math.max(insets.bottom, 20) + 24,
          },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.contentWrapper}>
          {/* Official MaybeWe Logo Header */}
          <View style={styles.logoHeader}>
            <MaybeWeBrandLogo width={156} height={44} />
          </View>

          {checkingSession ? (
            /* Session Verification Loading State */
            <View style={styles.formCard}>
              <View style={styles.centeredState}>
                <ActivityIndicator size="large" color="#0A84FF" style={{ marginBottom: 16 }} />
                <Text style={styles.stateTitle}>Verifying recovery link</Text>
                <Text style={styles.stateSubtitle}>
                  Connecting to your recovery session securely...
                </Text>
              </View>
            </View>
          ) : urlError ? (
            /* Invalid or Expired Link Card */
            <View style={styles.formCard}>
              <View style={styles.centeredState}>
                <View style={styles.errorIconCircle}>
                  <Ionicons name="alert-circle-outline" size={34} color="#DC2626" />
                </View>
                <Text style={styles.stateTitle}>Invalid or Expired Link</Text>
                <Text style={styles.stateSubtitle}>{urlError}</Text>
                <Text style={styles.stateHint}>
                  Password reset links are single-use and expire for your security. Please request a fresh reset link.
                </Text>

                <TouchableOpacity
                  onPress={() => router.replace('/(auth)/forgot-password')}
                  style={styles.primaryBtn}
                  activeOpacity={0.88}
                  accessibilityRole="button"
                  accessibilityLabel="Request New Reset Link"
                >
                  <Text style={styles.primaryBtnText}>Request New Reset Link</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={handleNavigateToLogin}
                  style={styles.textLinkBtn}
                  accessibilityRole="button"
                  accessibilityLabel="Back to Sign In"
                >
                  <Text style={styles.textLinkLabel}>Back to Sign In</Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : !hasValidSession && !session?.user ? (
            /* No Active Recovery Session Found */
            <View style={styles.formCard}>
              <View style={styles.centeredState}>
                <View style={styles.warningIconCircle}>
                  <Ionicons name="key-outline" size={32} color="#D97706" />
                </View>
                <Text style={styles.stateTitle}>Invalid or Expired Link</Text>
                <Text style={styles.stateSubtitle}>
                  This password reset link is invalid or has expired. Please request a new one.
                </Text>

                <TouchableOpacity
                  onPress={() => router.replace('/(auth)/forgot-password')}
                  style={styles.primaryBtn}
                  activeOpacity={0.88}
                  accessibilityRole="button"
                  accessibilityLabel="Request Reset Link"
                >
                  <Text style={styles.primaryBtnText}>Request Reset Link</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={handleNavigateToLogin}
                  style={styles.textLinkBtn}
                  accessibilityRole="button"
                  accessibilityLabel="Back to Sign In"
                >
                  <Text style={styles.textLinkLabel}>Back to Sign In</Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : !isSuccess ? (
            /* Create a New Password Form */
            <View style={styles.formCard}>
              <View style={styles.headingBlock}>
                <Text style={styles.headingTitle}>Create a new password</Text>
                <Text style={styles.headingSubtitle}>
                  Choose a strong password to secure your account.
                </Text>
              </View>

              <InputField
                label="New Password"
                placeholder={`At least ${MIN_PASSWORD_LENGTH} characters`}
                placeholderTextColor="#94A3B8"
                icon="lock-closed-outline"
                secureTextEntry
                autoCapitalize="none"
                autoCorrect={false}
                textContentType="newPassword"
                value={newPassword}
                onChangeText={handleNewPasswordChange}
                returnKeyType="next"
                accentColor="#0A84FF"
                containerBg="#F8FAFC"
                containerBorderColor="#CBD5E1"
                textColor="#0F172A"
                labelColor="#334155"
                iconColor="#64748B"
              />

              <InputField
                label="Confirm New Password"
                placeholder="Re-enter your new password"
                placeholderTextColor="#94A3B8"
                icon="lock-closed-outline"
                secureTextEntry
                autoCapitalize="none"
                autoCorrect={false}
                textContentType="newPassword"
                value={confirmPassword}
                onChangeText={handleConfirmPasswordChange}
                returnKeyType="done"
                onSubmitEditing={handleUpdatePassword}
                accentColor="#0A84FF"
                containerBg="#F8FAFC"
                containerBorderColor="#CBD5E1"
                textColor="#0F172A"
                labelColor="#334155"
                iconColor="#64748B"
                error={hasMismatch ? 'Passwords do not match.' : null}
              />

              {/* Password Requirements */}
              <View style={styles.requirementsBox}>
                <Text style={styles.requirementsTitle}>Password requirements:</Text>
                <View style={styles.reqRow}>
                  <Ionicons
                    name={meetsMinLength ? 'checkmark-circle' : 'ellipse-outline'}
                    size={15}
                    color={meetsMinLength ? '#059669' : '#94A3B8'}
                  />
                  <Text style={[styles.reqText, meetsMinLength && styles.reqTextMet]}>
                    Minimum {MIN_PASSWORD_LENGTH} characters
                  </Text>
                </View>
                <View style={styles.reqRow}>
                  <Ionicons
                    name={passwordsMatch ? 'checkmark-circle' : 'ellipse-outline'}
                    size={15}
                    color={passwordsMatch ? '#059669' : hasMismatch ? '#DC2626' : '#94A3B8'}
                  />
                  <Text
                    style={[
                      styles.reqText,
                      passwordsMatch && styles.reqTextMet,
                      hasMismatch && styles.reqTextError,
                    ]}
                  >
                    {hasMismatch ? 'Passwords do not match' : 'Passwords match'}
                  </Text>
                </View>
              </View>

              {/* Inline Error Box */}
              {errorMessage ? (
                <View style={styles.errorBox}>
                  <Ionicons name="alert-circle" size={17} color="#DC2626" style={{ marginRight: 8 }} />
                  <Text style={styles.errorText}>{errorMessage}</Text>
                </View>
              ) : null}

              {/* Submit Button */}
              <TouchableOpacity
                onPress={handleUpdatePassword}
                disabled={loading}
                style={[styles.primaryBtn, loading && styles.primaryBtnDisabled]}
                activeOpacity={0.88}
                accessibilityRole="button"
                accessibilityLabel="Reset Password"
              >
                {loading ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.primaryBtnText}>Reset Password</Text>
                )}
              </TouchableOpacity>

              <TouchableOpacity
                onPress={handleNavigateToLogin}
                style={styles.textLinkBtn}
                accessibilityRole="button"
                accessibilityLabel="Back to Sign In"
              >
                <Text style={styles.textLinkLabel}>Back to Sign In</Text>
              </TouchableOpacity>
            </View>
          ) : (
            /* Success Confirmation Card */
            <View style={styles.formCard}>
              <View style={styles.centeredState}>
                <View style={sessionCleared ? styles.successIconCircle : styles.warningIconCircle}>
                  <Ionicons
                    name={sessionCleared ? 'checkmark-circle-outline' : 'warning-outline'}
                    size={36}
                    color={sessionCleared ? '#059669' : '#D97706'}
                  />
                </View>

                <Text style={styles.stateTitle}>
                  {sessionCleared ? 'Password Reset Successfully' : 'Password Updated'}
                </Text>
                <Text style={styles.stateSubtitle}>
                  {sessionCleared
                    ? 'Your password has been updated. You can now sign in to your MaybeWe account with your new password.'
                    : 'Your password was updated, but your temporary recovery session could not be automatically cleared on this device.'}
                </Text>

                {!sessionCleared && cleanupWarning ? (
                  <View style={styles.cleanupWarningBox}>
                    <Ionicons
                      name="information-circle-outline"
                      size={18}
                      color="#D97706"
                      style={{ marginRight: 8, marginTop: 1 }}
                    />
                    <Text style={styles.cleanupWarningText}>{cleanupWarning}</Text>
                  </View>
                ) : null}

                <TouchableOpacity
                  onPress={handleNavigateToLogin}
                  style={styles.primaryBtn}
                  activeOpacity={0.88}
                  accessibilityRole="button"
                  accessibilityLabel={sessionCleared ? 'Sign In to MaybeWe' : 'Proceed to Sign In'}
                >
                  <Text style={styles.primaryBtnText}>
                    {sessionCleared ? 'Sign In to MaybeWe' : 'Proceed to Sign In'}
                  </Text>
                </TouchableOpacity>
              </View>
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
    backgroundColor: '#F4F8FC',
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  contentWrapper: {
    width: '100%',
    maxWidth: 440,
    alignSelf: 'center',
  },
  logoHeader: {
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 24,
  },
  formCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: RADII.xl,
    padding: 24,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    ...Platform.select({
      web: { boxShadow: '0 8px 24px rgba(15, 23, 42, 0.06)' },
      ios: { shadowColor: '#0F172A', shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.06, shadowRadius: 16 },
      android: { elevation: 3 },
    }),
  },
  headingBlock: {
    marginBottom: 22,
  },
  headingTitle: {
    fontFamily: FONTS.bold,
    fontSize: 24,
    color: '#0F172A',
    letterSpacing: -0.4,
    marginBottom: 6,
  },
  headingSubtitle: {
    fontFamily: FONTS.regular,
    fontSize: 14,
    lineHeight: 20,
    color: '#475569',
  },
  requirementsBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: RADII.md,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 16,
    gap: 6,
  },
  requirementsTitle: {
    fontFamily: FONTS.semiBold,
    fontSize: 12,
    color: '#334155',
    marginBottom: 2,
  },
  reqRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  reqText: {
    fontFamily: FONTS.regular,
    fontSize: 12,
    color: '#64748B',
  },
  reqTextMet: {
    color: '#059669',
    fontFamily: FONTS.medium,
  },
  reqTextError: {
    color: '#DC2626',
    fontFamily: FONTS.medium,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF2F2',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: '#FECACA',
    marginBottom: 16,
  },
  errorText: {
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: '#DC2626',
    flex: 1,
  },
  primaryBtn: {
    width: '100%',
    backgroundColor: '#0A84FF',
    borderRadius: RADII.md,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  primaryBtnDisabled: {
    opacity: 0.65,
  },
  primaryBtnText: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: '#FFFFFF',
  },
  textLinkBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    marginTop: 6,
  },
  textLinkLabel: {
    fontFamily: FONTS.semiBold,
    fontSize: 14,
    color: '#0A84FF',
  },
  centeredState: {
    alignItems: 'center',
    paddingVertical: 12,
  },
  stateTitle: {
    fontFamily: FONTS.bold,
    fontSize: 20,
    color: '#0F172A',
    textAlign: 'center',
    marginBottom: 8,
  },
  stateSubtitle: {
    fontFamily: FONTS.regular,
    fontSize: 14,
    color: '#475569',
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 16,
  },
  stateHint: {
    fontFamily: FONTS.regular,
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: 20,
  },
  errorIconCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  warningIconCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  successIconCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  cleanupWarningBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#FFFBEB',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: '#FDE68A',
    marginBottom: 16,
  },
  cleanupWarningText: {
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: '#B45309',
    flex: 1,
    lineHeight: 18,
  },
});
