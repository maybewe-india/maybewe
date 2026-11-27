// ============================================================================
// MAYBEWE LUXURY ACCOUNT & PROFILE SETTINGS MODAL (components/AccountProfileModal.jsx)
// Replicates Image 5 (Account & Profile) from the approved MaybeWe design reference.
// Manages: Edit Profile, Update Login Email, Change Password, Linked Accounts.
// ============================================================================

import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  ScrollView,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  ImageBackground,
  Platform,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { FONTS, RADII, SHADOWS } from '../lib/theme.js';
import { useAuth } from '../lib/authContext.jsx';

const HERO_IMAGE = require('../assets/images/dest_ladakh.jpg');

export default function AccountProfileModal({
  visible,
  onClose,
  onOpenEditProfile,
  onOpenEmailModal,
  authoritativeEmail,
}) {
  const insets = useSafeAreaInsets();
  const { updateUserPassword, session } = useAuth();

  const [passwordModalVisible, setPasswordModalVisible] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState('');

  const isOAuthUser =
    session?.user?.app_metadata?.provider === 'google' ||
    session?.user?.identities?.some((id) => id.provider === 'google');

  const handleChangePassword = async () => {
    if (!newPassword || newPassword.length < 6) {
      setPasswordError('Password must be at least 6 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('Passwords do not match.');
      return;
    }

    setPasswordError('');
    setSavingPassword(true);

    try {
      const res = await updateUserPassword(newPassword);
      if (res?.success) {
        Alert.alert('Success', 'Your account password has been updated.');
        setPasswordModalVisible(false);
        setNewPassword('');
        setConfirmPassword('');
      } else {
        setPasswordError(res?.error || 'Failed to update password.');
      }
    } catch (err) {
      setPasswordError(err?.message || 'Error updating password.');
    } finally {
      setSavingPassword(false);
    }
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <View style={styles.root}>
        {/* Upper Scenic Background */}
        <View style={[styles.heroContainer, { height: insets.top + 180 }]}>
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

        {/* Top Header Navigation */}
        <View style={[styles.headerBar, { paddingTop: insets.top + 6 }]}>
          <TouchableOpacity
            onPress={onClose}
            style={styles.circleBtn}
            activeOpacity={0.8}
            accessibilityLabel="Go back"
          >
            <Ionicons name="arrow-back" size={22} color="#1A2B42" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Account & Profile</Text>
          <View style={{ width: 40 }} />
        </View>

        <ScrollView
          contentContainerStyle={[
            styles.scrollBody,
            { paddingBottom: Math.max(insets.bottom, 24) + 60 },
          ]}
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.titleSection}>
            <Text style={styles.pageHeading}>Account Credentials</Text>
            <Text style={styles.pageSubtitle}>
              Manage your personal login credentials, email authentication, and security.
            </Text>
          </View>

          {/* Group Card matching Image 5 (Account & Profile) */}
          <View style={styles.settingsGroupCard}>
            {/* 1. Edit Profile */}
            <TouchableOpacity
              style={styles.settingRow}
              activeOpacity={0.7}
              onPress={() => {
                onClose();
                onOpenEditProfile && onOpenEditProfile();
              }}
            >
              <View style={styles.settingIconWrap}>
                <Ionicons name="person-outline" size={20} color="#0A84FF" />
              </View>
              <View style={styles.settingTextCol}>
                <Text style={styles.settingTitle}>Edit Profile</Text>
                <Text style={styles.settingSubtitle}>Update name, age, location, bio</Text>
              </View>
              <Ionicons name="chevron-forward" size={19} color="#94A3B8" />
            </TouchableOpacity>

            <View style={styles.rowDivider} />

            {/* 2. Update Login Email */}
            <TouchableOpacity
              style={styles.settingRow}
              activeOpacity={0.7}
              onPress={() => {
                onClose();
                onOpenEmailModal && onOpenEmailModal();
              }}
            >
              <View style={styles.settingIconWrap}>
                <Ionicons name="mail-outline" size={20} color="#0A84FF" />
              </View>
              <View style={styles.settingTextCol}>
                <Text style={styles.settingTitle}>Update Login Email</Text>
                <Text style={styles.settingSubtitle} numberOfLines={1}>
                  {authoritativeEmail || 'testlikith@gmail.com'}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={19} color="#94A3B8" />
            </TouchableOpacity>

            <View style={styles.rowDivider} />

            {/* 3. Change Password */}
            <TouchableOpacity
              style={styles.settingRow}
              activeOpacity={0.7}
              onPress={() => setPasswordModalVisible(true)}
            >
              <View style={styles.settingIconWrap}>
                <Ionicons name="lock-closed-outline" size={20} color="#0A84FF" />
              </View>
              <View style={styles.settingTextCol}>
                <Text style={styles.settingTitle}>Change Password</Text>
                <Text style={styles.settingSubtitle}>Keep your account secure</Text>
              </View>
              <Ionicons name="chevron-forward" size={19} color="#94A3B8" />
            </TouchableOpacity>

            <View style={styles.rowDivider} />

            {/* 4. Linked Accounts */}
            <View style={styles.settingRow}>
              <View style={styles.settingIconWrap}>
                <Ionicons name="link-outline" size={20} color="#0A84FF" />
              </View>
              <View style={styles.settingTextCol}>
                <Text style={styles.settingTitle}>Linked Accounts</Text>
                <Text style={styles.settingSubtitle}>
                  {isOAuthUser ? 'Google (Connected)' : 'Google, Apple (Optional)'}
                </Text>
              </View>
              {isOAuthUser && (
                <View style={styles.connectedBadge}>
                  <Text style={styles.connectedBadgeText}>Active</Text>
                </View>
              )}
            </View>
          </View>
        </ScrollView>

        {/* Change Password Sub-modal */}
        <Modal
          visible={passwordModalVisible}
          animationType="fade"
          transparent
          onRequestClose={() => setPasswordModalVisible(false)}
        >
          <View style={styles.dialogOverlay}>
            <View style={styles.dialogCard}>
              <Text style={styles.dialogTitle}>Change Password</Text>
              <Text style={styles.dialogSubtitle}>
                Enter a new password for your account (minimum 6 characters).
              </Text>

              <TextInput
                value={newPassword}
                onChangeText={setNewPassword}
                placeholder="New password"
                placeholderTextColor="#8C9CAE"
                secureTextEntry
                style={styles.dialogInput}
              />

              <TextInput
                value={confirmPassword}
                onChangeText={setConfirmPassword}
                placeholder="Confirm new password"
                placeholderTextColor="#8C9CAE"
                secureTextEntry
                style={[styles.dialogInput, { marginTop: 10 }]}
              />

              {passwordError ? (
                <Text style={styles.dialogErrorText}>{passwordError}</Text>
              ) : null}

              <View style={styles.dialogActionsRow}>
                <TouchableOpacity
                  style={styles.dialogCancelBtn}
                  onPress={() => setPasswordModalVisible(false)}
                >
                  <Text style={styles.dialogCancelText}>Cancel</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.dialogConfirmBtn, savingPassword && { opacity: 0.7 }]}
                  onPress={handleChangePassword}
                  disabled={savingPassword}
                >
                  {savingPassword ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Text style={styles.dialogConfirmText}>Save Password</Text>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#F4F8FC',
    maxWidth: 480,
    width: '100%',
    alignSelf: 'center',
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
  },
  headerTitle: {
    fontFamily: FONTS.extraBold,
    fontSize: 18,
    fontWeight: '800',
    color: '#1A2B42',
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
    fontSize: 26,
    fontWeight: '800',
    color: '#1A2B42',
    letterSpacing: -0.5,
  },
  pageSubtitle: {
    fontFamily: FONTS.medium,
    fontSize: 13.5,
    color: '#5A6E85',
    marginTop: 3,
  },
  settingsGroupCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderWidth: 1,
    borderColor: 'rgba(10, 132, 255, 0.08)',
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
    marginRight: 12,
  },
  settingTitle: {
    fontFamily: FONTS.bold,
    fontSize: 14.5,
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
  connectedBadge: {
    backgroundColor: '#EBF4FF',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADII.full,
  },
  connectedBadgeText: {
    fontFamily: FONTS.bold,
    fontSize: 11,
    color: '#0A84FF',
  },
  dialogOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  dialogCard: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 24,
    ...Platform.select({
      web: { boxShadow: '0 10px 30px rgba(0, 0, 0, 0.15)' },
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.15, shadowRadius: 16 },
      android: { elevation: 6 },
    }),
  },
  dialogTitle: {
    fontFamily: FONTS.extraBold,
    fontSize: 18,
    fontWeight: '800',
    color: '#1A2B42',
    marginBottom: 6,
  },
  dialogSubtitle: {
    fontFamily: FONTS.regular,
    fontSize: 13,
    color: '#64748B',
    lineHeight: 18,
    marginBottom: 16,
  },
  dialogInput: {
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontFamily: FONTS.medium,
    fontSize: 14,
    color: '#1A2B42',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  dialogErrorText: {
    fontFamily: FONTS.medium,
    fontSize: 12.5,
    color: '#EF4444',
    marginTop: 8,
  },
  dialogActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 20,
  },
  dialogCancelBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: RADII.full,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dialogCancelText: {
    fontFamily: FONTS.semiBold,
    fontSize: 14,
    color: '#5A6E85',
  },
  dialogConfirmBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: RADII.full,
    backgroundColor: '#0A84FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dialogConfirmText: {
    fontFamily: FONTS.bold,
    fontSize: 14,
    color: '#FFFFFF',
  },
});
