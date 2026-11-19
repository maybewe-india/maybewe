import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Switch,
  Alert,
  Platform,
  ActivityIndicator,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../lib/authContext';
import { useTheme } from '../lib/themeContext';
import AsyncStorage from '../lib/safeStorage.js';
import { COLORS, GRADIENTS, RADIUS, SPACING, SHADOWS, PALETTE } from '../lib/theme';
import { INDIA_PHONE_CODE, INDIA_CURRENCY_SYMBOL, INDIA_LOCALE } from '../lib/indiaData';

import GlassCard from '../components/ui/GlassCard';
import UpdateEmailModal from '../components/UpdateEmailModal.jsx';

export default function SettingsScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const {
    user,
    profile,
    session,
    logout,
    deleteAccount,
    checkEmailConfirmationStatus,
    cancelPendingEmailChange,
  } = useAuth();
  const { isDark, colors } = useTheme();
  const [isDeleting, setIsDeleting] = React.useState(false);
  const [emailModalVisible, setEmailModalVisible] = React.useState(false);
  const [pendingEmail, setPendingEmail] = React.useState(null);
  const [checkingPendingStatus, setCheckingPendingStatus] = React.useState(false);

  // Authoritative email derivation from session account state
  const authoritativeEmail = user?.email || session?.user?.email || profile?.email || null;
  const isOAuthUser =
    session?.user?.app_metadata?.provider === 'google' ||
    session?.user?.identities?.some((id) => id.provider === 'google');

  // Load pending email confirmation status on mount
  React.useEffect(() => {
    let mounted = true;
    const loadPendingEmail = async () => {
      const userId = session?.user?.id || profile?.id;
      if (!userId) return;
      try {
        const stored = await AsyncStorage.getItem(`@maybewe_pending_email_${userId}`);
        const pending = session?.user?.new_email || stored || null;
        if (mounted && pending) {
          setPendingEmail(pending);
        }
      } catch {}
    };
    loadPendingEmail();
    return () => {
      mounted = false;
    };
  }, [session?.user?.id, session?.user?.new_email, profile?.id]);

  const handleCheckConfirmation = async () => {
    if (checkingPendingStatus) return;
    setCheckingPendingStatus(true);
    try {
      const res = await checkEmailConfirmationStatus();
      if (res.confirmed) {
        setPendingEmail(null);
        Alert.alert(
          'Email Confirmed! ✨',
          `Your login email has been updated to ${res.activeEmail}.`,
          [{ text: 'OK' }]
        );
      } else {
        Alert.alert(
          'Confirmation Pending',
          `A verification link was sent to ${res.pendingEmail || pendingEmail}. Please check your inbox and click the link to activate the change.`,
          [{ text: 'OK' }]
        );
      }
    } catch {
      Alert.alert('Status Check Note', 'Unable to refresh email status right now. Please try again.');
    } finally {
      setCheckingPendingStatus(false);
    }
  };

  const handleCancelPending = () => {
    Alert.alert(
      'Cancel Email Update',
      `Are you sure you want to cancel the pending email change to "${pendingEmail}"? Your current email will remain active.`,
      [
        { text: 'Keep Waiting', style: 'cancel' },
        {
          text: 'Cancel Update',
          style: 'destructive',
          onPress: async () => {
            await cancelPendingEmailChange();
            setPendingEmail(null);
          },
        },
      ]
    );
  };

  const handleLogout = () => {
    if (Platform.OS === 'web') {
      const confirmed = window.confirm('Are you sure you want to sign out of MaybeWe?');
      if (confirmed) {
        logout().then(() => router.replace('/(auth)/welcome'));
      }
    } else {
      Alert.alert(
        'Sign Out',
        'Are you sure you want to sign out of MaybeWe?',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Sign Out',
            style: 'destructive',
            onPress: async () => {
              await logout();
              router.replace('/(auth)/welcome');
            },
          },
        ]
      );
    }
  };

  const handleDeleteAccount = async () => {
    const confirmMessage =
      'Are you sure you want to permanently delete your MaybeWe account? This will permanently erase your profile, travel trips, chats, posts, photos, and safety verification data. This action CANNOT be undone.';

    const proceed = async () => {
      setIsDeleting(true);
      try {
        const result = await deleteAccount({ skipConfirmation: true });
        if (result?.success) {
          if (Platform.OS === 'web') {
            window.alert('Your MaybeWe account has been permanently deleted.');
          } else {
            Alert.alert('Account Deleted', 'Your MaybeWe account has been permanently deleted.');
          }
          router.replace('/(auth)/welcome');
        } else if (!result?.cancelled) {
          const errMsg = result?.error || 'Unable to delete account. Please try again.';
          if (Platform.OS === 'web') {
            window.alert(`Deletion Failed: ${errMsg}`);
          } else {
            Alert.alert('Deletion Failed', errMsg);
          }
        }
      } catch (err) {
        const errMsg = err?.message || 'An unexpected error occurred.';
        if (Platform.OS === 'web') {
          window.alert(`Deletion Failed: ${errMsg}`);
        } else {
          Alert.alert('Deletion Failed', errMsg);
        }
      } finally {
        setIsDeleting(false);
      }
    };

    if (Platform.OS === 'web') {
      const confirmed = window.confirm(confirmMessage);
      if (confirmed) {
        await proceed();
      }
    } else {
      Alert.alert(
        'Delete Account Permanently',
        confirmMessage,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Delete Permanently',
            style: 'destructive',
            onPress: proceed,
          },
        ]
      );
    }
  };

  const isVerified = profile?.verification_status === 'verified';
  const isPending = profile?.verification_status === 'pending';
  const isRejected = profile?.verification_status === 'rejected' || profile?.verification_status === 'failed';

  return (
    <View style={[styles.container, { backgroundColor: '#F7F5F0' }]}>
      {/* Top Header */}
      <View style={[styles.header, { paddingTop: Math.max(insets.top, 16) + 8 }]}>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={() => router.back()}
          activeOpacity={0.8}
          accessibilityLabel="Go back"
        >
          <Ionicons name="chevron-back" size={20} color="#171817" />
        </TouchableOpacity>
        <View style={styles.headerCenter}>
          <Text style={styles.headerSubtitle}>MAYBEWE • LUXURY CONCIERGE</Text>
          <Text style={styles.headerTitle}>Account & Region</Text>
        </View>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.scrollContent, { paddingBottom: insets.bottom + 100 }]}
        showsVerticalScrollIndicator={false}
      >
        {/* User Card */}
        <GlassCard material="pearl" style={styles.cardPadding}>
          <View style={styles.userRow}>
            <View style={styles.userAvatarPlaceholder}>
              <Text style={styles.userAvatarInitial}>
                {profile?.name ? profile.name[0].toUpperCase() : 'P'}
              </Text>
            </View>
            <View style={styles.userInfo}>
              <View style={styles.userNameRow}>
                <Text style={styles.userName}>
                  {profile?.name || 'Priya Sharma'}
                </Text>
                {isVerified && (
                  <Ionicons name="shield-checkmark" size={16} color="#B99A5E" />
                )}
              </View>
              <Text style={styles.userEmail}>
                {authoritativeEmail || 'Not signed in'}
              </Text>
              <View style={styles.trustRow}>
                <Ionicons name="sparkles" size={13} color="#B99A5E" />
                <Text style={styles.trustText}>
                  {Number(profile?.trust_score || 5.0).toFixed(2)} Community Trust
                </Text>
              </View>
            </View>
          </View>
        </GlassCard>

        {/* Section: Trust & Verification */}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>TRUST & SAFETY</Text>
        </View>
        <GlassCard material="pearl" style={styles.cardNoPadding}>
          <TouchableOpacity
            style={styles.rowButton}
            onPress={() => router.push('/(auth)/verification')}
            activeOpacity={0.7}
          >
            <View style={styles.settingLeft}>
              <View style={styles.iconWrap}>
                <Ionicons name="shield-checkmark-outline" size={18} color="#B99A5E" />
              </View>
              <View>
                <Text style={styles.settingLabel}>Selfie ID Verification</Text>
                <Text style={[styles.settingDesc, { color: isVerified ? '#33463C' : isRejected ? '#D32F2F' : '#B99A5E' }]}>
                  {isVerified
                    ? '✓ Verified Community Member'
                    : isPending
                    ? '⏳ Under Review: Verification pending approval'
                    : isRejected
                    ? '⚠ Action Required: Verification rejected — tap to retry'
                    : 'Action Required: Submit verification'}
                </Text>
              </View>
            </View>
            <Ionicons name="chevron-forward" size={18} color="#77766F" />
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.rowButton, { borderTopWidth: 1, borderTopColor: '#D7D2C8' }]}
            onPress={() => router.push('/(auth)/guidelines')}
            activeOpacity={0.7}
          >
            <View style={styles.settingLeft}>
              <View style={styles.iconWrap}>
                <Ionicons name="book-outline" size={18} color="#171817" />
              </View>
              <View>
                <Text style={styles.settingLabel}>Community Guidelines</Text>
                <Text style={styles.settingDesc}>
                  Zero tolerance harassment pledge & safety rules
                </Text>
              </View>
            </View>
            <Ionicons name="chevron-forward" size={18} color="#77766F" />
          </TouchableOpacity>
        </GlassCard>

        {/* Section: India-Only Localization */}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>REGION & LOCALIZATION</Text>
        </View>
        <GlassCard material="pearl" style={styles.cardNoPadding}>
          <View style={styles.infoRow}>
            <Text style={styles.infoLabel}>Target Market</Text>
            <View style={styles.badgeWrap}>
              <Text style={styles.badgeText}>🇮🇳 India Only (IN)</Text>
            </View>
          </View>
          <View style={[styles.infoRow, { borderTopWidth: 1, borderTopColor: '#D7D2C8' }]}>
            <Text style={styles.infoLabel}>Currency</Text>
            <Text style={styles.infoValue}>
              {INDIA_CURRENCY_SYMBOL} INR (Indian Rupee)
            </Text>
          </View>
          <View style={[styles.infoRow, { borderTopWidth: 1, borderTopColor: '#D7D2C8' }]}>
            <Text style={styles.infoLabel}>Phone Code</Text>
            <Text style={styles.infoValue}>{INDIA_PHONE_CODE}</Text>
          </View>
          <View style={[styles.infoRow, { borderTopWidth: 1, borderTopColor: '#D7D2C8' }]}>
            <Text style={styles.infoLabel}>Locale</Text>
            <Text style={styles.infoValue}>{INDIA_LOCALE}</Text>
          </View>
        </GlassCard>

        {/* Section: Account & Login Credentials */}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>LOGIN & CREDENTIALS</Text>
        </View>
        <GlassCard material="pearl" style={styles.cardNoPadding}>
          {/* Pending Email Confirmation Banner */}
          {pendingEmail && (
            <View style={styles.pendingEmailBanner}>
              <View style={styles.pendingEmailHeader}>
                <Ionicons name="time-outline" size={16} color="#B99A5E" />
                <Text style={styles.pendingEmailTitle}>Confirmation Pending</Text>
              </View>
              <Text style={styles.pendingEmailDesc}>
                Verification link sent to: <Text style={{ fontWeight: '700' }}>{pendingEmail}</Text>.
                Your current login email remains active until confirmed.
              </Text>
              <View style={styles.pendingEmailActions}>
                <TouchableOpacity
                  style={styles.pendingActionBtn}
                  onPress={handleCheckConfirmation}
                  activeOpacity={0.7}
                  disabled={checkingPendingStatus}
                >
                  {checkingPendingStatus ? (
                    <ActivityIndicator size="small" color="#171817" style={{ marginRight: 4 }} />
                  ) : (
                    <Ionicons name="refresh-outline" size={14} color="#171817" style={{ marginRight: 4 }} />
                  )}
                  <Text style={styles.pendingActionText}>
                    {checkingPendingStatus ? 'Checking...' : 'Check Status'}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.pendingActionBtn, styles.pendingCancelBtn]}
                  onPress={handleCancelPending}
                  activeOpacity={0.7}
                >
                  <Text style={styles.pendingCancelText}>Cancel</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}

          {/* Email Row */}
          <TouchableOpacity
            style={styles.rowButton}
            onPress={() => setEmailModalVisible(true)}
            activeOpacity={0.7}
            disabled={isOAuthUser || isDeleting}
          >
            <View style={styles.settingLeft}>
              <View style={styles.iconWrap}>
                <Ionicons name="mail-outline" size={18} color="#B99A5E" />
              </View>
              <View style={{ flex: 1, paddingRight: 8 }}>
                <Text style={styles.settingLabel}>Authentication Email</Text>
                <Text style={styles.settingDesc} numberOfLines={1}>
                  {authoritativeEmail || 'Not signed in'}
                  {isOAuthUser ? ' • Managed via Google' : ''}
                </Text>
              </View>
            </View>
            {!isOAuthUser ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <Text style={styles.changeEmailLabel}>Update</Text>
                <Ionicons name="chevron-forward" size={18} color="#77766F" />
              </View>
            ) : (
              <View style={styles.oauthBadge}>
                <Text style={styles.oauthBadgeText}>Google</Text>
              </View>
            )}
          </TouchableOpacity>
        </GlassCard>

        {/* Section: Account Actions */}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>ACCOUNT ACTIONS</Text>
        </View>
        <GlassCard material="pearl" style={styles.cardNoPadding}>
          <TouchableOpacity
            style={styles.logoutButton}
            onPress={handleLogout}
            activeOpacity={0.8}
            disabled={isDeleting}
          >
            <Ionicons name="log-out-outline" size={18} color="#A96F5C" />
            <Text style={styles.logoutText}>Sign Out of MaybeWe</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.deleteAccountButton, { borderTopWidth: 1, borderTopColor: '#D7D2C8' }]}
            onPress={handleDeleteAccount}
            activeOpacity={0.8}
            disabled={isDeleting}
            testID="delete-account-button"
          >
            {isDeleting ? (
              <ActivityIndicator size="small" color="#DC2626" />
            ) : (
              <Ionicons name="trash-outline" size={18} color="#DC2626" />
            )}
            <Text style={styles.deleteAccountText}>
              {isDeleting ? 'Deleting Account...' : 'Delete Account Permanently'}
            </Text>
          </TouchableOpacity>
        </GlassCard>

        <View style={styles.footerNote}>
          <Text style={styles.footerText}>
            MaybeWe v1.0.0 • Luxury Travel Companion
          </Text>
          <Text style={[styles.footerText, { marginTop: 2 }]}>
            Curated verified travel pairing for India
          </Text>
        </View>
      </ScrollView>

      {/* Update Authentication Email Modal */}
      <UpdateEmailModal
        visible={emailModalVisible}
        onClose={() => setEmailModalVisible(false)}
        currentEmail={authoritativeEmail}
        onEmailUpdated={(res) => {
          if (res?.pendingConfirmation && res?.newEmail) {
            setPendingEmail(res.newEmail);
          } else if (res?.success) {
            setPendingEmail(null);
          }
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.md,
    paddingBottom: SPACING.sm,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(251, 250, 247, 0.88)',
    borderWidth: 1,
    borderColor: '#D7D2C8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerCenter: {
    alignItems: 'center',
  },
  headerSubtitle: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.5,
    color: '#77766F',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '700',
    marginTop: 1,
    color: '#171817',
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    padding: SPACING.md,
    gap: SPACING.md,
  },
  cardPadding: {
    padding: 0,
    overflow: 'hidden',
  },
  cardNoPadding: {
    padding: 0,
    overflow: 'hidden',
  },
  userRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: SPACING.md,
  },
  userAvatarPlaceholder: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#F1EEE6',
    borderWidth: 1,
    borderColor: '#D7D2C8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  userAvatarInitial: {
    color: '#171817',
    fontSize: 22,
    fontWeight: '700',
  },
  userInfo: {
    flex: 1,
    gap: 3,
  },
  userNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  userName: {
    fontSize: 17,
    fontWeight: '700',
    color: '#171817',
  },
  userEmail: {
    fontSize: 12,
    color: '#77766F',
  },
  trustRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 2,
  },
  trustText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#171817',
  },
  sectionHeader: {
    marginTop: SPACING.xs,
    paddingHorizontal: SPACING.xs,
  },
  sectionTitle: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.2,
    color: '#77766F',
  },
  settingLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  iconWrap: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#F1EEE6',
    borderWidth: 1,
    borderColor: '#D7D2C8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  settingLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: '#171817',
  },
  settingDesc: {
    fontSize: 12,
    marginTop: 2,
    color: '#77766F',
  },
  rowButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: SPACING.md,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    paddingHorizontal: SPACING.md,
  },
  infoLabel: {
    fontSize: 13,
    color: '#77766F',
  },
  infoValue: {
    fontSize: 13,
    fontWeight: '600',
    color: '#171817',
  },
  badgeWrap: {
    backgroundColor: 'rgba(185, 154, 94, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(185, 154, 94, 0.35)',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
  },
  badgeText: {
    color: '#171817',
    fontSize: 12,
    fontWeight: '700',
  },
  logoutButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    padding: SPACING.md,
    backgroundColor: 'rgba(169, 111, 92, 0.06)',
  },
  logoutText: {
    color: '#A96F5C',
    fontSize: 14,
    fontWeight: '700',
  },
  deleteAccountButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    padding: SPACING.md,
    backgroundColor: 'rgba(220, 38, 38, 0.06)',
  },
  deleteAccountText: {
    color: '#DC2626',
    fontSize: 14,
    fontWeight: '700',
  },
  footerNote: {
    alignItems: 'center',
    marginTop: SPACING.sm,
  },
  footerText: {
    fontSize: 11,
    color: '#77766F',
  },
  pendingEmailBanner: {
    backgroundColor: 'rgba(185, 154, 94, 0.09)',
    borderBottomWidth: 1,
    borderBottomColor: '#D7D2C8',
    padding: SPACING.md,
  },
  pendingEmailHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
  },
  pendingEmailTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: '#B99A5E',
    letterSpacing: 0.5,
  },
  pendingEmailDesc: {
    fontSize: 12,
    color: '#55544E',
    lineHeight: 17,
    marginBottom: 10,
  },
  pendingEmailActions: {
    flexDirection: 'row',
    gap: 10,
  },
  pendingActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FAF8F3',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#D7D2C8',
  },
  pendingActionText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#171817',
  },
  pendingCancelBtn: {
    backgroundColor: 'transparent',
    borderColor: 'transparent',
  },
  pendingCancelText: {
    fontSize: 12,
    color: '#DC2626',
    fontWeight: '600',
  },
  changeEmailLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: '#B99A5E',
  },
  oauthBadge: {
    backgroundColor: 'rgba(185, 154, 94, 0.12)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  oauthBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#B99A5E',
  },
});
