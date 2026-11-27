// ============================================================================
// MAYBEWE TERMS OF SERVICE (app/(auth)/terms.jsx)
// Minimal, clean, modern mobile-first Terms of Service screen
// ============================================================================

import React, { useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Platform,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FONTS } from '../../lib/theme';
import MaybeWeBrandLogo from '../../components/ui/MaybeWeBrandLogo';

export default function TermsOfServiceScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();

  useEffect(() => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      document.title = 'Terms of Service — MaybeWe';
    }
  }, []);

  const handleBack = () => {
    if (typeof router.canGoBack === 'function' && router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(auth)/signup');
    }
  };

  return (
    <View style={styles.root}>
      <StatusBar style="dark" />

      {/* Top Header Bar */}
      <View
        style={[
          styles.topBar,
          { paddingTop: Math.max(insets.top, 16) + 8 },
        ]}
      >
        <TouchableOpacity
          onPress={handleBack}
          style={styles.backButton}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel="Back to Sign Up"
        >
          <Ionicons name="chevron-back" size={20} color="#0F172A" />
        </TouchableOpacity>

        <View style={styles.logoWrapper}>
          <MaybeWeBrandLogo width={130} height={36} />
        </View>

        <View style={styles.topBarSpacer} />
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Math.max(insets.bottom, 16) + 30 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.contentContainer}>
          {/* Header Title */}
          <View style={styles.headerSection}>
            <Text style={styles.pageTitle}>Terms of Service</Text>
            <Text style={styles.pageSubtitle}>
              Last updated: November 2026 • Please read carefully before joining the MaybeWe community.
            </Text>
          </View>

          {/* Section 1 */}
          <View style={styles.sectionCard}>
            <View style={styles.sectionHeaderRow}>
              <View style={styles.sectionIconBadge}>
                <Ionicons name="globe-outline" size={18} color="#0A84FF" />
              </View>
              <Text style={styles.sectionTitle}>1. Welcome to MaybeWe</Text>
            </View>
            <Text style={styles.sectionBody}>
              MaybeWe is a trusted travel discovery and community platform connecting travelers, explorers, and local creators. By accessing or creating an account on MaybeWe, you agree to comply with and be bound by these Terms of Service.
            </Text>
          </View>

          {/* Section 2 */}
          <View style={styles.sectionCard}>
            <View style={styles.sectionHeaderRow}>
              <View style={styles.sectionIconBadge}>
                <Ionicons name="shield-checkmark-outline" size={18} color="#0A84FF" />
              </View>
              <Text style={styles.sectionTitle}>2. Eligibility & Authentic Profiles</Text>
            </View>
            <Text style={styles.sectionBody}>
              You must be at least 18 years old to use MaybeWe. You agree to provide accurate and authentic profile information. Impersonation, automated bot accounts, and fabricated identity materials are strictly prohibited and result in immediate termination.
            </Text>
          </View>

          {/* Section 3 */}
          <View style={styles.sectionCard}>
            <View style={styles.sectionHeaderRow}>
              <View style={styles.sectionIconBadge}>
                <Ionicons name="compass-outline" size={18} color="#0A84FF" />
              </View>
              <Text style={styles.sectionTitle}>3. Trips, Hangouts & Meetups</Text>
            </View>
            <Text style={styles.sectionBody}>
              MaybeWe provides coordination tools for travelers to plan trips and spontaneous hangouts. All travelers participate voluntarily and are responsible for their own safety, bookings, and conduct. Never wire funds or share sensitive financial credentials with strangers. Always meet in public, well-lit venues for first-time meetups.
            </Text>
          </View>

          {/* Section 4 */}
          <View style={styles.sectionCard}>
            <View style={styles.sectionHeaderRow}>
              <View style={styles.sectionIconBadge}>
                <Ionicons name="people-outline" size={18} color="#0A84FF" />
              </View>
              <Text style={styles.sectionTitle}>4. Community Standards & Zero Harassment</Text>
            </View>
            <Text style={styles.sectionBody}>
              We maintain a zero-tolerance policy against hate speech, harassment, stalking, fraud, and non-consensual sharing of media. Travelers may block or report any member directly through the interface for rapid moderation.
            </Text>
          </View>

          {/* Section 5 */}
          <View style={styles.sectionCard}>
            <View style={styles.sectionHeaderRow}>
              <View style={styles.sectionIconBadge}>
                <Ionicons name="trash-outline" size={18} color="#0A84FF" />
              </View>
              <Text style={styles.sectionTitle}>5. Account Deletion & Data Rights</Text>
            </View>
            <Text style={styles.sectionBody}>
              You retain full ownership of your photos and stories. You may permanently erase your profile, chats, trips, and account at any time through Account Settings.
            </Text>
          </View>

          {/* Bottom Back Button */}
          <TouchableOpacity
            style={styles.actionBtn}
            onPress={handleBack}
            activeOpacity={0.88}
            accessibilityRole="button"
            accessibilityLabel="Return to Sign Up"
          >
            <Text style={styles.actionBtnText}>Return to Sign Up</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#F4F8FC',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 10,
    backgroundColor: '#F4F8FC',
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
  logoWrapper: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  topBarSpacer: {
    width: 40,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 10,
  },
  contentContainer: {
    width: '100%',
    maxWidth: 520,
    alignSelf: 'center',
  },
  headerSection: {
    marginBottom: 20,
  },
  pageTitle: {
    fontFamily: FONTS.bold,
    fontSize: 24,
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: -0.4,
    marginBottom: 6,
  },
  pageSubtitle: {
    fontFamily: FONTS.regular,
    fontSize: 13,
    color: '#64748B',
    lineHeight: 19,
  },
  sectionCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: 'rgba(10, 132, 255, 0.10)',
    marginBottom: 14,
    ...Platform.select({
      web: { boxShadow: '0 2px 8px rgba(10, 132, 255, 0.04)' },
      ios: { shadowColor: '#0A84FF', shadowOffset: { width: 0, height: 1.5 }, shadowOpacity: 0.05, shadowRadius: 4 },
      android: { elevation: 1 },
    }),
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  sectionIconBadge: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: 'rgba(10, 132, 255, 0.08)',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  sectionTitle: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
    flex: 1,
  },
  sectionBody: {
    fontFamily: FONTS.regular,
    fontSize: 13.5,
    color: '#334155',
    lineHeight: 20,
  },
  actionBtn: {
    width: '100%',
    height: 48,
    borderRadius: 14,
    backgroundColor: '#0A84FF',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 10,
    marginBottom: 16,
    ...Platform.select({
      web: { boxShadow: '0 4px 14px rgba(10, 132, 255, 0.25)' },
      ios: { shadowColor: '#0A84FF', shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.22, shadowRadius: 6 },
      android: { elevation: 2 },
    }),
  },
  actionBtnText: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
