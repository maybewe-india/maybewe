// ============================================================================
// MAYBEWE COMMUNITY SAFETY & TRAVEL PRINCIPLES (app/(auth)/guidelines.jsx)
// Minimal, clean, modern mobile-first screen matching MaybeWe visual language
// ============================================================================

import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Platform,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FONTS } from '../../lib/theme';
import { useAuth } from '../../lib/authContext';
import MaybeWeBrandLogo from '../../components/ui/MaybeWeBrandLogo';

const PRINCIPLES = [
  {
    id: 'respect',
    icon: 'people-outline',
    title: 'Respect others',
    desc: 'Treat fellow travelers with warmth and courtesy. We celebrate diversity of cultures, backgrounds, and travel rhythms.',
  },
  {
    id: 'conversations',
    icon: 'chatbubble-ellipses-outline',
    title: 'Keep conversations safe',
    desc: 'Get to know your travel matches within MaybeWe before deciding to share external contact details.',
  },
  {
    id: 'public_places',
    icon: 'location-outline',
    title: 'Meet in public places',
    desc: 'For your first meetup, always choose a busy, well-lit cafe, museum, landmark, or public transit hub.',
  },
  {
    id: 'financial',
    icon: 'card-outline',
    title: 'Never share financial info',
    desc: 'Never wire money, cover upfront travel bookings for strangers, or share banking credentials or OTPs.',
  },
  {
    id: 'report',
    icon: 'shield-outline',
    title: 'Report suspicious behavior',
    desc: 'Help protect the community. Easily report or block any traveler who crosses boundaries or acts suspiciously.',
  },
];

export default function GuidelinesScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { session, user, profile, agreeToGuidelines } = useAuth();
  const [loading, setLoading] = useState(false);

  const handleAgree = async () => {
    setLoading(true);
    try {
      await agreeToGuidelines();
      console.log('[Guidelines] session immediately before navigation to verification:', {
        hasSession: Boolean(session),
        userId: session?.user?.id || user?.id || profile?.id || 'NONE',
      });
      router.push('/(auth)/verification');
    } catch (err) {
      console.warn('[Guidelines] Error agreeing to guidelines:', err);
      // Fallback navigation in case of unexpected exception
      router.push('/(auth)/verification');
    } finally {
      setLoading(false);
    }
  };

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
          { paddingTop: Math.max(insets.top, 16) + 6 },
        ]}
      >
        <TouchableOpacity
          onPress={handleBack}
          style={styles.backButton}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel="Back"
        >
          <Ionicons name="chevron-back" size={20} color="#0F172A" />
        </TouchableOpacity>

        <View style={styles.logoWrapper}>
          <MaybeWeBrandLogo width={120} height={34} />
        </View>

        <View style={styles.topBarSpacer} />
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Math.max(insets.bottom, 16) + 24 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.contentContainer}>
          {/* Subtle Safety Indicator Badge */}
          <View style={styles.badgeWrapper}>
            <View style={styles.badge}>
              <Ionicons name="shield-checkmark" size={13} color="#0A84FF" />
              <Text style={styles.badgeText}>COMMUNITY SAFETY</Text>
            </View>
          </View>

          {/* Heading & Subtitle */}
          <View style={styles.headerSection}>
            <Text style={styles.headingText}>Our Travel Principles</Text>
            <Text style={styles.subtitleText}>
              MaybeWe is founded on mutual trust, shared adventures, and personal security.
            </Text>
          </View>

          {/* Compact, Elegant Principles Cards */}
          <View style={styles.principlesContainer}>
            {PRINCIPLES.map((item) => (
              <View key={item.id} style={styles.principleCard}>
                <View style={styles.iconCircle}>
                  <Ionicons name={item.icon} size={19} color="#0A84FF" />
                </View>
                <View style={styles.textContainer}>
                  <Text style={styles.principleTitle}>{item.title}</Text>
                  <Text style={styles.principleDesc}>{item.desc}</Text>
                </View>
              </View>
            ))}
          </View>

          {/* Action Footer: Rounded MaybeWe-Blue Button */}
          <View style={styles.footer}>
            <TouchableOpacity
              style={styles.agreeBtn}
              onPress={handleAgree}
              disabled={loading}
              activeOpacity={0.88}
              accessibilityRole="button"
              accessibilityLabel="I Agree & Continue"
            >
              {loading ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <View style={styles.agreeBtnRow}>
                  <Text style={styles.agreeBtnText}>I Agree & Continue</Text>
                  <Ionicons name="arrow-forward" size={17} color="#FFFFFF" style={styles.agreeBtnIcon} />
                </View>
              )}
            </TouchableOpacity>

            <Text style={styles.legalNotice}>
              By continuing, you agree to uphold our Community Standards during all trips and interactions.
            </Text>
          </View>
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
    flexGrow: 1,
    paddingHorizontal: 20,
    paddingTop: 4,
  },
  contentContainer: {
    width: '100%',
    maxWidth: 440,
    alignSelf: 'center',
  },
  badgeWrapper: {
    alignItems: 'flex-start',
    marginBottom: 8,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(10, 132, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(10, 132, 255, 0.18)',
    borderRadius: 20,
    paddingVertical: 5,
    paddingHorizontal: 12,
    gap: 6,
  },
  badgeText: {
    fontFamily: FONTS.bold,
    fontSize: 11,
    fontWeight: '700',
    color: '#0A84FF',
    letterSpacing: 1.2,
  },
  headerSection: {
    marginBottom: 16,
  },
  headingText: {
    fontFamily: FONTS.bold,
    fontSize: 24,
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: -0.4,
    marginBottom: 6,
  },
  subtitleText: {
    fontFamily: FONTS.regular,
    fontSize: 14,
    color: '#64748B',
    lineHeight: 20,
  },
  principlesContainer: {
    width: '100%',
    marginBottom: 8,
  },
  principleCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: 'rgba(10, 132, 255, 0.10)',
    marginBottom: 10,
    alignSelf: 'stretch',
    width: '100%',
    ...Platform.select({
      web: { boxShadow: '0 2px 8px rgba(10, 132, 255, 0.04)' },
      ios: { shadowColor: '#0A84FF', shadowOffset: { width: 0, height: 1.5 }, shadowOpacity: 0.05, shadowRadius: 4 },
      android: { elevation: 1 },
    }),
  },
  iconCircle: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: 'rgba(10, 132, 255, 0.08)',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  textContainer: {
    flex: 1,
  },
  principleTitle: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 3,
    letterSpacing: -0.2,
  },
  principleDesc: {
    fontFamily: FONTS.regular,
    fontSize: 13,
    color: '#64748B',
    lineHeight: 18.5,
  },
  footer: {
    width: '100%',
    alignSelf: 'stretch',
    paddingTop: 8,
  },
  agreeBtn: {
    width: '100%',
    alignSelf: 'stretch',
    height: 50,
    borderRadius: 14,
    backgroundColor: '#0A84FF',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
    ...Platform.select({
      web: { boxShadow: '0 4px 14px rgba(10, 132, 255, 0.28)' },
      ios: { shadowColor: '#0A84FF', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.25, shadowRadius: 8 },
      android: { elevation: 3 },
    }),
  },
  agreeBtnRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  agreeBtnText: {
    fontFamily: FONTS.bold,
    fontSize: 16,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: 0.2,
  },
  agreeBtnIcon: {
    marginLeft: 8,
  },
  legalNotice: {
    fontFamily: FONTS.regular,
    fontSize: 12,
    color: '#94A3B8',
    textAlign: 'center',
    lineHeight: 17,
    paddingHorizontal: 8,
  },
});
