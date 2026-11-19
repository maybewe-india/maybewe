// ============================================================================
// MAYBEWE UPDATE EMAIL MODAL (components/UpdateEmailModal.jsx)
// Luxury modal dialog for updating authenticated account login email.
// Strictly validates input, prevents duplicates, handles Supabase confirmation,
// and respects Warm Champagne Pearl design system with full dark/light theme support.
// ============================================================================

import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  Modal,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  TouchableWithoutFeedback,
  Keyboard,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FONTS, SHADOWS, RADII, SPACING } from '../lib/theme';
import { useTheme } from '../lib/themeContext';
import { useAuth } from '../lib/authContext';

export default function UpdateEmailModal({
  visible,
  onClose,
  currentEmail = '',
  onEmailUpdated,
}) {
  const insets = useSafeAreaInsets();
  const { colors, isDark } = useTheme();
  const { updateAccountEmail } = useAuth();

  const [newEmail, setNewEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState(null);

  // Reset state when modal visibility changes
  useEffect(() => {
    if (visible) {
      setNewEmail('');
      setErrorMessage(null);
      setLoading(false);
    }
  }, [visible]);

  const handleSubmit = async () => {
    Keyboard.dismiss();
    const cleanEmail = newEmail.trim().toLowerCase();

    if (!cleanEmail) {
      setErrorMessage('Please enter your new email address.');
      return;
    }

    const emailRegex = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;
    if (!emailRegex.test(cleanEmail)) {
      setErrorMessage('Please enter a valid email address (e.g. name@domain.com).');
      return;
    }

    const activeCurrent = (currentEmail || '').trim().toLowerCase();
    if (activeCurrent && cleanEmail === activeCurrent) {
      setErrorMessage('New email address must be different from your current email address.');
      return;
    }

    setErrorMessage(null);
    setLoading(true);

    try {
      const res = await updateAccountEmail(cleanEmail);

      if (!res.success) {
        setErrorMessage(res.error || 'Failed to update email address. Please try again.');
        setLoading(false);
        return;
      }

      setLoading(false);
      onClose();

      if (res.pendingConfirmation) {
        Alert.alert(
          'Confirmation Link Sent',
          res.message || `A confirmation link has been sent to ${cleanEmail}. Please verify the link in your inbox. Your current login email remains active until confirmed.`,
          [{ text: 'Got It' }]
        );
      } else {
        Alert.alert(
          'Email Updated',
          'Your account login email has been updated successfully.',
          [{ text: 'OK' }]
        );
      }

      if (onEmailUpdated) {
        onEmailUpdated(res);
      }
    } catch (err) {
      setLoading(false);
      setErrorMessage(err.message || 'An unexpected error occurred. Please try again.');
    }
  };

  const handleCancel = () => {
    Keyboard.dismiss();
    setNewEmail('');
    setErrorMessage(null);
    onClose();
  };

  return (
    <Modal
      visible={visible}
      animationType="fade"
      transparent
      onRequestClose={handleCancel}
    >
      <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
        <View style={styles.overlay}>
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            style={styles.keyboardWrap}
          >
            <View
              style={[
                styles.modalCard,
                {
                  backgroundColor: isDark ? '#1C1D1C' : '#FAF8F3',
                  borderColor: isDark ? '#333533' : '#E6E1D6',
                  paddingBottom: Math.max(insets.bottom, 20),
                },
              ]}
            >
              {/* Header */}
              <View style={styles.headerRow}>
                <View style={styles.headerIconBadge}>
                  <Ionicons name="mail" size={20} color="#B99A5E" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.headerTitle, { color: colors.textPrimary || '#171817' }]}>
                    Update Login Email
                  </Text>
                  <Text style={[styles.headerSubtitle, { color: colors.textSecondary || '#77766F' }]}>
                    Manage your authenticated MaybeWe credentials
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={handleCancel}
                  style={[styles.closeBtn, { backgroundColor: isDark ? '#2B2C2B' : '#ECE8DF' }]}
                  activeOpacity={0.7}
                  accessibilityLabel="Close email modal"
                >
                  <Ionicons name="close" size={18} color={colors.textPrimary || '#171817'} />
                </TouchableOpacity>
              </View>

              {/* Current Active Email Card */}
              <View
                style={[
                  styles.currentEmailCard,
                  {
                    backgroundColor: isDark ? '#262826' : '#F2EFE8',
                    borderColor: isDark ? '#3A3C3A' : '#E0DBD0',
                  },
                ]}
              >
                <Ionicons name="shield-checkmark" size={15} color="#B99A5E" style={{ marginRight: 8 }} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.currentEmailLabel}>CURRENT ACTIVE LOGIN EMAIL</Text>
                  <Text
                    style={[styles.currentEmailValue, { color: colors.textPrimary || '#171817' }]}
                    numberOfLines={1}
                  >
                    {currentEmail || 'Not signed in'}
                  </Text>
                </View>
              </View>

              {/* Input Group */}
              <View style={styles.inputGroup}>
                <Text style={[styles.inputLabel, { color: colors.textPrimary || '#171817' }]}>
                  NEW EMAIL ADDRESS
                </Text>
                <View
                  style={[
                    styles.inputWrap,
                    {
                      backgroundColor: isDark ? '#262826' : '#FFFFFF',
                      borderColor: errorMessage ? '#DC2626' : (isDark ? '#3A3C3A' : '#D7D2C8'),
                    },
                  ]}
                >
                  <Ionicons name="mail-outline" size={18} color="#77766F" style={{ marginRight: 10 }} />
                  <TextInput
                    style={[styles.textInput, { color: colors.textPrimary || '#171817' }]}
                    value={newEmail}
                    onChangeText={(text) => {
                      setNewEmail(text);
                      if (errorMessage) setErrorMessage(null);
                    }}
                    placeholder="e.g. traveler@domain.com"
                    placeholderTextColor="#99978F"
                    keyboardType="email-address"
                    autoCapitalize="none"
                    autoCorrect={false}
                    autoComplete="email"
                    editable={!loading}
                    returnKeyType="done"
                    onSubmitEditing={handleSubmit}
                  />
                  {newEmail.length > 0 && !loading && (
                    <TouchableOpacity
                      onPress={() => setNewEmail('')}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    >
                      <Ionicons name="close-circle" size={16} color="#77766F" />
                    </TouchableOpacity>
                  )}
                </View>
              </View>

              {/* Error Message */}
              {errorMessage && (
                <View style={styles.errorBox}>
                  <Ionicons name="alert-circle" size={16} color="#DC2626" style={{ marginRight: 6 }} />
                  <Text style={styles.errorText}>{errorMessage}</Text>
                </View>
              )}

              {/* Security Explainer Notice */}
              <View style={styles.securityNotice}>
                <Ionicons name="information-circle-outline" size={15} color="#B99A5E" style={{ marginRight: 6, marginTop: 1 }} />
                <Text style={styles.securityNoticeText}>
                  A confirmation link will be sent to your new email by Supabase Auth. For your safety, your current address remains active until the new address is confirmed.
                </Text>
              </View>

              {/* Action Buttons */}
              <View style={styles.actionsRow}>
                <TouchableOpacity
                  style={[
                    styles.cancelButton,
                    {
                      backgroundColor: isDark ? '#2B2C2B' : '#EAE6DC',
                      borderColor: isDark ? '#3A3C3A' : '#D7D2C8',
                    },
                  ]}
                  onPress={handleCancel}
                  activeOpacity={0.7}
                  disabled={loading}
                >
                  <Text style={[styles.cancelButtonText, { color: colors.textPrimary || '#171817' }]}>
                    Cancel
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.submitButton,
                    loading && { opacity: 0.75 },
                  ]}
                  onPress={handleSubmit}
                  activeOpacity={0.85}
                  disabled={loading}
                >
                  {loading ? (
                    <ActivityIndicator size="small" color="#FAF8F3" style={{ marginRight: 8 }} />
                  ) : (
                    <Ionicons name="send-outline" size={16} color="#FAF8F3" style={{ marginRight: 6 }} />
                  )}
                  <Text style={styles.submitButtonText}>
                    {loading ? 'Sending Link...' : 'Send Confirmation'}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          </KeyboardAvoidingView>
        </View>
      </TouchableWithoutFeedback>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(23, 24, 23, 0.65)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: SPACING.md,
  },
  keyboardWrap: {
    width: '100%',
    maxWidth: 440,
  },
  modalCard: {
    borderRadius: RADII.xl,
    padding: SPACING.lg,
    borderWidth: 1,
    ...SHADOWS.luxury,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: SPACING.md,
  },
  headerIconBadge: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(185, 154, 94, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(185, 154, 94, 0.35)',
  },
  headerTitle: {
    fontFamily: FONTS.bold,
    fontSize: 18,
    letterSpacing: -0.2,
  },
  headerSubtitle: {
    fontFamily: FONTS.regular,
    fontSize: 12,
    marginTop: 2,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  currentEmailCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: RADII.md,
    borderWidth: 1,
    marginBottom: SPACING.md,
  },
  currentEmailLabel: {
    fontFamily: FONTS.bold,
    fontSize: 9,
    letterSpacing: 1.1,
    color: '#B99A5E',
  },
  currentEmailValue: {
    fontFamily: FONTS.semiBold,
    fontSize: 13,
    marginTop: 2,
  },
  inputGroup: {
    marginBottom: SPACING.sm,
  },
  inputLabel: {
    fontFamily: FONTS.bold,
    fontSize: 11,
    letterSpacing: 0.8,
    marginBottom: 6,
  },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 48,
    borderRadius: RADII.md,
    borderWidth: 1,
    paddingHorizontal: 14,
  },
  textInput: {
    flex: 1,
    fontFamily: FONTS.regular,
    fontSize: 14,
    height: '100%',
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(220, 38, 38, 0.08)',
    borderRadius: RADII.sm,
    padding: 10,
    marginTop: 4,
    marginBottom: 6,
    borderWidth: 1,
    borderColor: 'rgba(220, 38, 38, 0.25)',
  },
  errorText: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: '#DC2626',
    flex: 1,
  },
  securityNotice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: 'rgba(185, 154, 94, 0.08)',
    borderRadius: RADII.md,
    padding: 10,
    marginTop: 8,
    marginBottom: SPACING.lg,
    borderWidth: 1,
    borderColor: 'rgba(185, 154, 94, 0.2)',
  },
  securityNoticeText: {
    fontFamily: FONTS.regular,
    fontSize: 11,
    color: '#77766F',
    flex: 1,
    lineHeight: 16,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  cancelButton: {
    flex: 1,
    height: 46,
    borderRadius: RADII.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelButtonText: {
    fontFamily: FONTS.semiBold,
    fontSize: 14,
  },
  submitButton: {
    flex: 2,
    height: 46,
    borderRadius: RADII.md,
    backgroundColor: '#171817',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    ...SHADOWS.sm,
  },
  submitButtonText: {
    fontFamily: FONTS.bold,
    fontSize: 14,
    color: '#FAF8F3',
  },
});
