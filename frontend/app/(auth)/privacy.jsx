// ============================================================================
// MAYBEWE PRIVACY POLICY (app/(auth)/privacy.jsx)
// Minimal, clean, modern mobile-first Privacy Policy screen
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

export default function PrivacyPolicyScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();

  useEffect(() => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      document.title = 'Privacy Policy — MaybeWe';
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
            <Text style={styles.pageTitle}>Privacy Policy</Text>
            <Text style={styles.pageSubtitle}>
              Last updated: November 2026 • Your privacy and location security are paramount at MaybeWe.
            </Text>
          </View>

          {/* Section 1 */}
          <View style={styles.sectionCard}>
            <View style={styles.sectionHeaderRow}>
              <View style={styles.sectionIconBadge}>
                <Ionicons name="lock-closed-outline" size={18} color="#0A84FF" />
              </View>
              <Text style={styles.sectionTitle}>1. Data We Collect</Text>
            </View>
            <Text style={styles.sectionBody}>
              We collect information you provide directly to create your profile: your name, email, avatar, bio, travel preferences, and verified status. We do not sell or monetize personal traveler data.
            </Text>
          </View>

          {/* Section 2 */}
          <View style={styles.sectionCard}>
            <View style={styles.sectionHeaderRow}>
              <View style={styles.sectionIconBadge}>
                <Ionicons name="location-outline" size={18} color="#0A84FF" />
              </View>
              <Text style={styles.sectionTitle}>2. Location Privacy & Fuzzy Positioning</Text>
            </View>
            <Text style={styles.sectionBody}>
              MaybeWe uses approximate hub-based and city-level coordinates to connect you with nearby cafes and community hangouts. Your exact real-time address or residence is never broadcasted to other travelers without your explicit permission.
            </Text>
          </View>

          {/* Section 3 */}
          <View style={styles.sectionCard}>
            <View style={styles.sectionHeaderRow}>
              <View style={styles.sectionIconBadge}>
                <Ionicons name="chatbubbles-outline" size={18} color="#0A84FF" />
              </View>
              <Text style={styles.sectionTitle}>3. Messaging & Communications</Text>
            </View>
            <Text style={styles.sectionBody}>
              Direct chat messages, trip coordination channels, and shared media are protected by access control policies so only authorized conversation participants can access them.
            </Text>
          </View>

          {/* Section 4 */}
          <View style={styles.sectionCard}>
            <View style={styles.sectionHeaderRow}>
              <View style={styles.sectionIconBadge}>
                <Ionicons name="shield-outline" size={18} color="#0A84FF" />
              </View>
              <Text style={styles.sectionTitle}>4. Identity Verification Security</Text>
            </View>
            <Text style={styles.sectionBody}>
              Verification selfies and identity badges are securely processed solely for trust and community safety. Verification materials are encrypted and never shared with third-party advertising brokers.
            </Text>
          </View>

          {/* Section 5 */}
          <View style={styles.sectionCard}>
            <View style={styles.sectionHeaderRow}>
              <View style={styles.sectionIconBadge}>
                <Ionicons name="settings-outline" size={18} color="#0A84FF" />
              </View>
              <Text style={styles.sectionTitle}>5. Your Privacy Controls</Text>
            </View>
            <Text style={styles.sectionBody}>
              You have complete control over your discoverability. Through Settings, you can customize your visibility, block specific users, or permanently delete your account and all associated data at any time.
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
