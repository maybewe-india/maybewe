// ============================================================================
// MAYBEWE LUXURY SETTINGS SCREEN (app/settings.jsx)
// Replicates Image 3 (Settings) from the approved MaybeWe design reference.
// Strictly authentic: grouped into Account & Profile, Privacy & Discoverability,
// Notifications, Travel Preferences, Help & Support, About MaybeWe, and Sign Out.
// ============================================================================

import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  Platform,
  ImageBackground,
  Image,
  ActivityIndicator,
  Modal,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../lib/authContext';
import { useTheme } from '../lib/themeContext';
import AsyncStorage from '../lib/safeStorage.js';
import { FONTS, RADII, SHADOWS } from '../lib/theme';
import PrivacySettingsModal from '../components/PrivacySettingsModal.jsx';
import UpdateEmailModal from '../components/UpdateEmailModal.jsx';
import AccountProfileModal from '../components/AccountProfileModal.jsx';
import NotificationPreferencesModal from '../components/NotificationPreferencesModal.jsx';

const HERO_IMAGE = require('../assets/images/dest_ladakh.jpg');
const MAYBEWE_LOGO_CHARCOAL = require('../assets/images/maybewe_horizontal_logo_charcoal.png');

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
  const { isDark } = useTheme();

  const [isDeleting, setIsDeleting] = useState(false);
  const [accountProfileModalVisible, setAccountProfileModalVisible] = useState(false);
  const [emailModalVisible, setEmailModalVisible] = useState(false);
  const [privacyModalVisible, setPrivacyModalVisible] = useState(false);
  const [privacyModalTab, setPrivacyModalTab] = useState('privacy');
  const [notifPrefsModalVisible, setNotifPrefsModalVisible] = useState(false);
  const [aboutModalVisible, setAboutModalVisible] = useState(false);
  const [confirmSignOutVisible, setConfirmSignOutVisible] = useState(false);
  const [confirmDeleteVisible, setConfirmDeleteVisible] = useState(false);
  const [pendingEmail, setPendingEmail] = useState(null);
  const [checkingPendingStatus, setCheckingPendingStatus] = useState(false);

  // Authoritative email derivation from session account state
  const authoritativeEmail = user?.email || session?.user?.email || profile?.email || null;

  // Load pending email confirmation status on mount
  useEffect(() => {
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
    setConfirmSignOutVisible(true);
  };

  const handleConfirmLogout = async () => {
    setConfirmSignOutVisible(false);
    try {
      await logout();
      router.replace('/(auth)/welcome');
    } catch (err) {
      console.warn('Sign out error:', err);
    }
  };

  const handleDeleteAccount = () => {
    setConfirmDeleteVisible(true);
  };

  const handleConfirmDelete = async () => {
    setIsDeleting(true);
    try {
      const result = await deleteAccount({ skipConfirmation: true });
      setConfirmDeleteVisible(false);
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
      setConfirmDeleteVisible(false);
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

  return (
    <View style={styles.root}>
      {/* Upper Atmospheric Himalayan Scenic Mountain Gradient Background */}
      <View style={[styles.heroContainer, { height: insets.top + 210 }]}>
        <ImageBackground
          source={HERO_IMAGE}
          style={StyleSheet.absoluteFillObject}
          imageStyle={styles.heroImage}
          resizeMode="cover"
        >
          <LinearGradient
            colors={[
              'rgba(238, 246, 255, 0.20)',
              'rgba(238, 246, 255, 0.55)',
              'rgba(238, 246, 255, 0.92)',
              '#F4F8FC',
            ]}
            locations={[0, 0.35, 0.75, 1]}
            style={StyleSheet.absoluteFillObject}
          />
        </ImageBackground>
      </View>

      {/* Top Header Navigation Bar */}
      <View style={[styles.headerBar, { paddingTop: insets.top + 6 }]}>
        <TouchableOpacity
          onPress={() => router.back()}
          style={styles.circleBtn}
          activeOpacity={0.8}
          accessibilityLabel="Go back"
        >
          <Ionicons name="arrow-back" size={22} color="#1A2B42" />
        </TouchableOpacity>

        {/* Centered MaybeWe Branding */}
        <Image
          source={MAYBEWE_LOGO_CHARCOAL}
          style={styles.headerLogo}
          resizeMode="contain"
        />

        <View style={{ width: 40 }} />
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.scrollBody,
          { paddingBottom: Math.max(insets.bottom, 24) + 60 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* Title Block */}
        <View style={styles.titleSection}>
          <Text style={styles.pageHeading}>Settings</Text>
          <Text style={styles.pageSubtitle}>Manage your account and preferences</Text>
        </View>

        {/* Pending Email Confirmation Banner */}
        {pendingEmail && (
          <View style={styles.pendingCard}>
            <View style={styles.pendingIconWrap}>
              <Ionicons name="mail-unread-outline" size={20} color="#0A84FF" />
            </View>
            <View style={{ flex: 1, marginLeft: 12 }}>
              <Text style={styles.pendingTitle}>Confirmation Pending</Text>
              <Text style={styles.pendingDesc} numberOfLines={2}>
                Verification sent to {pendingEmail}.
              </Text>
              <View style={styles.pendingActionsRow}>
                <TouchableOpacity onPress={handleCheckConfirmation} style={styles.pendingCheckBtn}>
                  {checkingPendingStatus ? (
                    <ActivityIndicator size="small" color="#0A84FF" />
                  ) : (
                    <Text style={styles.pendingCheckText}>Check Status</Text>
                  )}
                </TouchableOpacity>
                <TouchableOpacity onPress={handleCancelPending} style={styles.pendingCancelBtn}>
                  <Text style={styles.pendingCancelText}>Cancel</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        )}

        {/* Settings Navigation Menu Card matching Image 3 */}
        <View style={styles.settingsGroupCard}>
          {/* 1. Account & Profile */}
          <TouchableOpacity
            style={styles.settingRow}
            activeOpacity={0.7}
            onPress={() => setAccountProfileModalVisible(true)}
          >
            <View style={styles.settingIconWrap}>
              <Ionicons name="person-outline" size={20} color="#0A84FF" />
            </View>
            <View style={styles.settingTextCol}>
              <Text style={styles.settingTitle}>Account & Profile</Text>
              <Text style={styles.settingSubtitle}>
                {authoritativeEmail || 'Update your details, photo and bio'}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={19} color="#94A3B8" />
          </TouchableOpacity>

          <View style={styles.rowDivider} />

          {/* 2. Privacy & Discoverability */}
          <TouchableOpacity
            style={styles.settingRow}
            activeOpacity={0.7}
            onPress={() => {
              setPrivacyModalTab('privacy');
              setPrivacyModalVisible(true);
            }}
          >
            <View style={styles.settingIconWrap}>
              <Ionicons name="lock-closed-outline" size={20} color="#0A84FF" />
            </View>
            <View style={styles.settingTextCol}>
              <Text style={styles.settingTitle}>Privacy & Discoverability</Text>
              <Text style={styles.settingSubtitle}>Control who can find and follow you</Text>
            </View>
            <Ionicons name="chevron-forward" size={19} color="#94A3B8" />
          </TouchableOpacity>

          <View style={styles.rowDivider} />

          {/* 2b. Blocked Users */}
          <TouchableOpacity
            style={styles.settingRow}
            activeOpacity={0.7}
            onPress={() => {
              setPrivacyModalTab('safety');
              setPrivacyModalVisible(true);
            }}
          >
            <View style={styles.settingIconWrap}>
              <Ionicons name="shield-outline" size={20} color="#0A84FF" />
            </View>
            <View style={styles.settingTextCol}>
              <Text style={styles.settingTitle}>Blocked Users</Text>
              <Text style={styles.settingSubtitle}>Manage blocked travelers and safety barriers</Text>
            </View>
            <Ionicons name="chevron-forward" size={19} color="#94A3B8" />
          </TouchableOpacity>

          <View style={styles.rowDivider} />

          {/* 3. Notifications Preferences */}
          <TouchableOpacity
            style={styles.settingRow}
            activeOpacity={0.7}
            onPress={() => setNotifPrefsModalVisible(true)}
          >
            <View style={styles.settingIconWrap}>
              <Ionicons name="notifications-outline" size={20} color="#0A84FF" />
            </View>
            <View style={styles.settingTextCol}>
              <Text style={styles.settingTitle}>Notifications</Text>
              <Text style={styles.settingSubtitle}>Choose what updates you receive</Text>
            </View>
            <Ionicons name="chevron-forward" size={19} color="#94A3B8" />
          </TouchableOpacity>

          <View style={styles.rowDivider} />

          {/* 4. Travel Preferences */}
          <TouchableOpacity
            style={styles.settingRow}
            activeOpacity={0.7}
            onPress={() => router.push('/(tabs)/trips')}
          >
            <View style={styles.settingIconWrap}>
              <Ionicons name="compass-outline" size={20} color="#0A84FF" />
            </View>
            <View style={styles.settingTextCol}>
              <Text style={styles.settingTitle}>Travel Preferences</Text>
              <Text style={styles.settingSubtitle}>Your travel style and interests</Text>
            </View>
            <Ionicons name="chevron-forward" size={19} color="#94A3B8" />
          </TouchableOpacity>

          <View style={styles.rowDivider} />

          {/* 5. Trust & Verification */}
          <TouchableOpacity
            style={styles.settingRow}
            activeOpacity={0.7}
            onPress={() => router.push('/(auth)/verification')}
          >
            <View style={styles.settingIconWrap}>
              <Ionicons name="shield-checkmark-outline" size={20} color="#0A84FF" />
            </View>
            <View style={styles.settingTextCol}>
              <Text style={styles.settingTitle}>Identity Verification</Text>
              <Text style={styles.settingSubtitle}>Verify your government ID & selfie</Text>
            </View>
            <Ionicons name="chevron-forward" size={19} color="#94A3B8" />
          </TouchableOpacity>

          <View style={styles.rowDivider} />

          {/* 6. Help & Support */}
          <TouchableOpacity
            style={styles.settingRow}
            activeOpacity={0.7}
            onPress={() => router.push('/(auth)/guidelines')}
          >
            <View style={styles.settingIconWrap}>
              <Ionicons name="help-buoy-outline" size={20} color="#0A84FF" />
            </View>
            <View style={styles.settingTextCol}>
              <Text style={styles.settingTitle}>Help & Support</Text>
              <Text style={styles.settingSubtitle}>Community safety guidelines & help</Text>
            </View>
            <Ionicons name="chevron-forward" size={19} color="#94A3B8" />
          </TouchableOpacity>

          <View style={styles.rowDivider} />

          {/* 7. About MaybeWe */}
          <TouchableOpacity
            style={styles.settingRow}
            activeOpacity={0.7}
            onPress={() => setAboutModalVisible(true)}
          >
            <View style={styles.settingIconWrap}>
              <Ionicons name="information-circle-outline" size={20} color="#0A84FF" />
            </View>
            <View style={styles.settingTextCol}>
              <Text style={styles.settingTitle}>About MaybeWe</Text>
              <Text style={styles.settingSubtitle}>App version, terms and policies</Text>
            </View>
            <Ionicons name="chevron-forward" size={19} color="#94A3B8" />
          </TouchableOpacity>
        </View>

        {/* Sign Out Button (matching Image 3) */}
        <TouchableOpacity
          style={styles.signOutBtn}
          activeOpacity={0.8}
          onPress={handleLogout}
        >
          <Ionicons name="log-out-outline" size={18} color="#EF4444" style={{ marginRight: 8 }} />
          <Text style={styles.signOutText}>Sign Out</Text>
        </TouchableOpacity>

        {/* Delete Account Link */}
        <TouchableOpacity
          style={styles.deleteAccountLink}
          activeOpacity={0.7}
          onPress={handleDeleteAccount}
          disabled={isDeleting}
        >
          {isDeleting ? (
            <ActivityIndicator size="small" color="#94A3B8" />
          ) : (
            <Text style={styles.deleteAccountText}>Delete Account Permanently</Text>
          )}
        </TouchableOpacity>
      </ScrollView>

      {/* Account & Profile Modal matching Image 5 */}
      <AccountProfileModal
        visible={accountProfileModalVisible}
        onClose={() => setAccountProfileModalVisible(false)}
        onOpenEditProfile={() => {
          setAccountProfileModalVisible(false);
          router.push('/(tabs)/profile');
        }}
        onOpenEmailModal={() => {
          setAccountProfileModalVisible(false);
          setEmailModalVisible(true);
        }}
        authoritativeEmail={authoritativeEmail}
      />

      {/* Notification Preferences Modal */}
      <NotificationPreferencesModal
        visible={notifPrefsModalVisible}
        onClose={() => setNotifPrefsModalVisible(false)}
        userId={session?.user?.id || profile?.id}
      />

      {/* Privacy Settings Modal */}
      <PrivacySettingsModal
        visible={privacyModalVisible}
        onClose={() => setPrivacyModalVisible(false)}
        userId={session?.user?.id || profile?.id || 'user-demo-priya'}
        initialTab={privacyModalTab}
      />

      {/* Update Email Modal */}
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

      {/* About MaybeWe Modal */}
      <Modal
        visible={aboutModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setAboutModalVisible(false)}
      >
        <View style={styles.dialogOverlay}>
          <View style={styles.dialogCard}>
            <View style={styles.aboutModalHeader}>
              <View style={styles.dialogIconWrap}>
                <Ionicons name="information-circle" size={26} color="#0A84FF" />
              </View>
              <Text style={styles.dialogTitle}>About MaybeWe</Text>
              <Text style={styles.aboutVersionBadge}>Version 1.0.0 (Release)</Text>
            </View>

            <Text style={styles.dialogDesc}>
              MaybeWe is a luxury travel-social companion app crafted for authentic explorers in India to discover scenic spots, plan journeys, and connect safely with verified travelers.
            </Text>

            <View style={styles.aboutMetaBox}>
              <View style={styles.aboutMetaRow}>
                <Text style={styles.aboutMetaLabel}>Community Guidelines</Text>
                <TouchableOpacity onPress={() => { setAboutModalVisible(false); router.push('/(auth)/guidelines'); }}>
                  <Text style={styles.aboutMetaLink}>View →</Text>
                </TouchableOpacity>
              </View>
              <View style={styles.aboutMetaRow}>
                <Text style={styles.aboutMetaLabel}>Identity Verification</Text>
                <TouchableOpacity onPress={() => { setAboutModalVisible(false); router.push('/(auth)/verification'); }}>
                  <Text style={styles.aboutMetaLink}>Details →</Text>
                </TouchableOpacity>
              </View>
            </View>

            <TouchableOpacity
              style={styles.dialogCancelBtn}
              activeOpacity={0.8}
              onPress={() => setAboutModalVisible(false)}
            >
              <Text style={styles.dialogCancelBtnText}>Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Sign Out In-App Confirmation Modal matching Image 9 */}
      <Modal
        visible={confirmSignOutVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setConfirmSignOutVisible(false)}
      >
        <View style={styles.dialogOverlay}>
          <View style={styles.dialogCard}>
            <TouchableOpacity
              style={styles.dialogCloseTop}
              onPress={() => setConfirmSignOutVisible(false)}
              activeOpacity={0.8}
            >
              <Ionicons name="close" size={20} color="#7A8B9E" />
            </TouchableOpacity>

            <View style={styles.dialogRedIconWrap}>
              <Ionicons name="log-out-outline" size={26} color="#EF4444" />
            </View>

            <Text style={styles.dialogTitle}>Sign Out</Text>
            <Text style={styles.dialogDesc}>
              Are you sure you want to sign out of MaybeWe?
            </Text>

            <View style={styles.dialogBtnRow}>
              <TouchableOpacity
                style={styles.dialogCancelBtnFlex}
                activeOpacity={0.8}
                onPress={() => setConfirmSignOutVisible(false)}
              >
                <Text style={styles.dialogCancelBtnText}>Cancel</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.dialogPrimaryBtnFlex}
                activeOpacity={0.85}
                onPress={handleConfirmLogout}
              >
                <Text style={styles.dialogPrimaryBtnText}>Sign Out</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Delete Account Permanently Destructive Modal matching Image 10 */}
      <Modal
        visible={confirmDeleteVisible}
        transparent
        animationType="fade"
        onRequestClose={() => !isDeleting && setConfirmDeleteVisible(false)}
      >
        <View style={styles.dialogOverlay}>
          <View style={styles.dialogCard}>
            <TouchableOpacity
              style={styles.dialogCloseTop}
              onPress={() => !isDeleting && setConfirmDeleteVisible(false)}
              activeOpacity={0.8}
              disabled={isDeleting}
            >
              <Ionicons name="close" size={20} color="#7A8B9E" />
            </TouchableOpacity>

            <View style={styles.dialogDestructiveIconWrap}>
              <Ionicons name="trash-outline" size={26} color="#DC2626" />
            </View>

            <Text style={[styles.dialogTitle, { color: '#DC2626' }]}>
              Delete Account Permanently
            </Text>
            <Text style={styles.dialogDesc}>
              This will permanently erase your profile, trips, posts, photos, messages and verification data. This action cannot be undone.
            </Text>

            <View style={styles.dialogBtnRow}>
              <TouchableOpacity
                style={styles.dialogCancelBtnFlex}
                activeOpacity={0.8}
                onPress={() => setConfirmDeleteVisible(false)}
                disabled={isDeleting}
              >
                <Text style={styles.dialogCancelBtnText}>Cancel</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.dialogDestructiveBtnFlex, isDeleting && { opacity: 0.6 }]}
                activeOpacity={0.85}
                onPress={handleConfirmDelete}
                disabled={isDeleting}
              >
                {isDeleting ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.dialogDestructiveBtnText}>Delete Account</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#F4F8FC',
  },
  heroContainer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 0,
  },
  heroImage: {
    opacity: 0.9,
    width: '100%',
    height: '100%',
  },
  headerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 8,
    zIndex: 2,
  },
  circleBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.85)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.6)',
    ...Platform.select({
      web: { boxShadow: '0 2px 8px rgba(0, 0, 0, 0.06)' },
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.08, shadowRadius: 4 },
      android: { elevation: 2 },
    }),
  },
  headerLogo: {
    width: 120,
    height: 34,
  },
  scrollBody: {
    paddingHorizontal: 20,
    paddingTop: 8,
  },
  titleSection: {
    marginTop: 4,
    marginBottom: 20,
  },
  pageHeading: {
    fontFamily: FONTS.extraBold,
    fontSize: 28,
    fontWeight: '800',
    color: '#1A2B42',
    letterSpacing: -0.6,
  },
  pageSubtitle: {
    fontFamily: FONTS.medium,
    fontSize: 13.5,
    color: '#5A6E85',
    marginTop: 3,
  },
  pendingCard: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: 'rgba(10, 132, 255, 0.15)',
    marginBottom: 16,
  },
  pendingIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#EBF4FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pendingTitle: {
    fontFamily: FONTS.bold,
    fontSize: 14.5,
    color: '#1A2B42',
  },
  pendingDesc: {
    fontFamily: FONTS.regular,
    fontSize: 12.5,
    color: '#5A6E85',
    marginTop: 2,
  },
  pendingActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 8,
  },
  pendingCheckBtn: {
    backgroundColor: '#EBF4FF',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADII.full,
  },
  pendingCheckText: {
    fontFamily: FONTS.bold,
    fontSize: 12,
    color: '#0A84FF',
  },
  pendingCancelBtn: {
    paddingVertical: 6,
  },
  pendingCancelText: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: '#EF4444',
  },
  settingsGroupCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderWidth: 1,
    borderColor: 'rgba(10, 132, 255, 0.08)',
    marginBottom: 20,
    ...Platform.select({
      web: { boxShadow: '0 4px 20px rgba(10, 132, 255, 0.05)' },
      ios: { shadowColor: '#0A84FF', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.06, shadowRadius: 8 },
      android: { elevation: 2 },
    }),
  },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
  },
  settingIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#EBF4FF',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  settingTextCol: {
    flex: 1,
  },
  settingTitle: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: '#1A2B42',
  },
  settingSubtitle: {
    fontFamily: FONTS.regular,
    fontSize: 12.5,
    color: '#7A8B9E',
    marginTop: 2,
  },
  rowDivider: {
    height: 1,
    backgroundColor: '#F1F5F9',
    marginLeft: 54,
  },
  signOutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
    paddingVertical: 14,
    borderRadius: RADII.full,
    borderWidth: 1,
    borderColor: '#FEE2E2',
    marginBottom: 16,
    ...Platform.select({
      web: { boxShadow: '0 2px 8px rgba(239, 68, 68, 0.08)' },
      ios: { shadowColor: '#EF4444', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.08, shadowRadius: 4 },
      android: { elevation: 1 },
    }),
  },
  signOutText: {
    fontFamily: FONTS.bold,
    fontSize: 14.5,
    color: '#EF4444',
  },
  deleteAccountLink: {
    alignItems: 'center',
    paddingVertical: 10,
    marginBottom: 20,
  },
  deleteAccountText: {
    fontFamily: FONTS.medium,
    fontSize: 12.5,
    color: '#94A3B8',
    textDecorationLine: 'underline',
  },

  /* In-App Dialog / Modal Styles matching Images 9 & 10 */
  dialogOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  dialogCard: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 24,
    alignItems: 'center',
    position: 'relative',
    ...Platform.select({
      web: { boxShadow: '0 20px 40px rgba(0, 0, 0, 0.15)' },
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.15, shadowRadius: 16 },
      android: { elevation: 8 },
    }),
  },
  dialogCloseTop: {
    position: 'absolute',
    top: 16,
    right: 16,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dialogIconWrap: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#EBF4FF',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  dialogRedIconWrap: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#FEE2E2',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  dialogDestructiveIconWrap: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#FEE2E2',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  dialogTitle: {
    fontFamily: FONTS.bold,
    fontSize: 18,
    color: '#1A2B42',
    textAlign: 'center',
    marginBottom: 8,
  },
  dialogDesc: {
    fontFamily: FONTS.regular,
    fontSize: 13.5,
    color: '#5A6E85',
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 20,
  },
  aboutModalHeader: {
    alignItems: 'center',
    marginBottom: 8,
  },
  aboutVersionBadge: {
    fontFamily: FONTS.semiBold,
    fontSize: 12,
    color: '#0A84FF',
    backgroundColor: '#EBF4FF',
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: RADII.full,
    marginTop: 4,
    marginBottom: 8,
  },
  aboutMetaBox: {
    width: '100%',
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    padding: 12,
    marginBottom: 18,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  aboutMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 6,
  },
  aboutMetaLabel: {
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: '#1A2B42',
  },
  aboutMetaLink: {
    fontFamily: FONTS.semiBold,
    fontSize: 13,
    color: '#0A84FF',
  },
  dialogBtnRow: {
    flexDirection: 'row',
    gap: 12,
    width: '100%',
  },
  dialogCancelBtnFlex: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: RADII.full,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dialogCancelBtn: {
    width: '100%',
    paddingVertical: 12,
    borderRadius: RADII.full,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dialogCancelBtnText: {
    fontFamily: FONTS.semiBold,
    fontSize: 14,
    color: '#475569',
  },
  dialogPrimaryBtnFlex: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: RADII.full,
    backgroundColor: '#0A84FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dialogPrimaryBtnText: {
    fontFamily: FONTS.bold,
    fontSize: 14,
    color: '#FFFFFF',
  },
  dialogDestructiveBtnFlex: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: RADII.full,
    backgroundColor: '#DC2626',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dialogDestructiveBtnText: {
    fontFamily: FONTS.bold,
    fontSize: 14,
    color: '#FFFFFF',
  },
});
