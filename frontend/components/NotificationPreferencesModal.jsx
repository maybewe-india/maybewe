// ============================================================================
// MAYBEWE LUXURY NOTIFICATION PREFERENCES MODAL (components/NotificationPreferencesModal.jsx)
// Dedicated Notification Preferences screen for settings.
// Manages real user preferences: Messages, Follows, Trips, Hangouts.
// ============================================================================

import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  ScrollView,
  TouchableOpacity,
  Switch,
  ActivityIndicator,
  ImageBackground,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { FONTS, RADII, SHADOWS } from '../lib/theme.js';
import {
  getUserNotificationPreferences,
  updateUserNotificationPreferences,
  DEFAULT_NOTIFICATION_PREFERENCES,
} from '../lib/privacySettings.js';

const HERO_IMAGE = require('../assets/images/dest_ladakh.jpg');

export default function NotificationPreferencesModal({
  visible,
  onClose,
  userId,
}) {
  const insets = useSafeAreaInsets();
  const [preferences, setPreferences] = useState(DEFAULT_NOTIFICATION_PREFERENCES);
  const [loading, setLoading] = useState(true);
  const [savingKey, setSavingKey] = useState(null);

  useEffect(() => {
    if (visible && userId) {
      loadPrefs();
    }
  }, [visible, userId]);

  const loadPrefs = async () => {
    try {
      setLoading(true);
      const data = await getUserNotificationPreferences(userId);
      setPreferences(data || DEFAULT_NOTIFICATION_PREFERENCES);
    } catch (err) {
      console.warn('Error loading notif prefs:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleToggle = async (key) => {
    if (!userId || savingKey) return;
    const newVal = !preferences[key];
    const updated = { ...preferences, [key]: newVal };
    setPreferences(updated);
    setSavingKey(key);

    try {
      await updateUserNotificationPreferences(userId, updated);
    } catch (err) {
      console.warn('Error updating notif pref:', err);
      // Revert on error
      setPreferences((prev) => ({ ...prev, [key]: !newVal }));
    } finally {
      setSavingKey(null);
    }
  };

  const settingsList = [
    {
      key: 'messages_enabled',
      title: 'Direct Messages & Chats',
      subtitle: 'Get notified when travel companions send you direct or group messages.',
      icon: 'chatbubble-ellipses-outline',
    },
    {
      key: 'connections_enabled',
      title: 'Follows & Connections',
      subtitle: 'Alerts when travelers follow you or accept connection invitations.',
      icon: 'people-outline',
    },
    {
      key: 'trips_enabled',
      title: 'Trips & Itinerary Updates',
      subtitle: 'Reminders and updates for upcoming collaborative itineraries.',
      icon: 'briefcase-outline',
    },
    {
      key: 'hangouts_enabled',
      title: 'Hangouts & Meetups',
      subtitle: 'Invites and activity updates for local hangouts and café stops.',
      icon: 'calendar-outline',
    },
    {
      key: 'trust_enabled',
      title: 'Security & Verification Milestones',
      subtitle: 'Important safety reviews, badges, and trust confirmations.',
      icon: 'shield-checkmark-outline',
    },
  ];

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
          <Text style={styles.headerTitle}>Notification Settings</Text>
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
            <Text style={styles.pageHeading}>Notification Preferences</Text>
            <Text style={styles.pageSubtitle}>
              Choose what notifications and updates you want to receive on your device.
            </Text>
          </View>

          {loading ? (
            <View style={styles.centerLoading}>
              <ActivityIndicator size="small" color="#0A84FF" />
            </View>
          ) : (
            <View style={styles.settingsGroupCard}>
              {settingsList.map((item, idx) => {
                const isEnabled = Boolean(preferences[item.key]);
                return (
                  <React.Fragment key={item.key}>
                    {idx > 0 && <View style={styles.rowDivider} />}
                    <View style={styles.settingRow}>
                      <View style={styles.settingIconWrap}>
                        <Ionicons name={item.icon} size={20} color="#0A84FF" />
                      </View>
                      <View style={styles.settingTextCol}>
                        <Text style={styles.settingTitle}>{item.title}</Text>
                        <Text style={styles.settingSubtitle}>{item.subtitle}</Text>
                      </View>
                      <Switch
                        value={isEnabled}
                        onValueChange={() => handleToggle(item.key)}
                        trackColor={{ false: '#CBD5E1', true: '#0A84FF' }}
                        thumbColor="#FFFFFF"
                        disabled={savingKey === item.key}
                      />
                    </View>
                  </React.Fragment>
                );
              })}
            </View>
          )}
        </ScrollView>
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
    fontSize: 12,
    color: '#7A8B9E',
    marginTop: 2,
    lineHeight: 16,
  },
  rowDivider: {
    height: 1,
    backgroundColor: '#F1F5F9',
    marginLeft: 54,
  },
  centerLoading: {
    paddingVertical: 40,
    alignItems: 'center',
  },
});
