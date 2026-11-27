// ============================================================================
// MAYBEWE WELCOME SCREEN (app/(auth)/welcome.jsx)
// Minimal, clean, premium mobile-first entry screen matching approved design
// ============================================================================

import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Platform,
  Dimensions,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import MaybeWeBrandLogo from '../../components/ui/MaybeWeBrandLogo';

const { width: SCREEN_W, height: SCREEN_H } = Dimensions.get('window');

export default function WelcomeScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();

  return (
    <View style={styles.root}>
      <StatusBar style="dark" />

      {/* Subtle soft light-blue bottom accent curve matching reference design */}
      <View style={styles.bottomAccentContainer} pointerEvents="none">
        <View style={styles.accentCurvedShape} />
      </View>

      {/* Mobile-Proportioned Centered Container */}
      <View
        style={[
          styles.container,
          {
            paddingTop: Math.max(insets.top, 24) + 60,
            paddingBottom: Math.max(insets.bottom, 24) + 20,
          },
        ]}
      >
        {/* Upper-Middle Brand & Hero Section */}
        <View style={styles.heroSection}>
          {/* Handwritten MaybeWe Logo */}
          <View style={styles.logoWrapper}>
            <MaybeWeBrandLogo width={190} height={52} />
          </View>

          {/* Headline */}
          <Text style={styles.headlineText}>
            Travel, Meet,{'\n'}Explore Together
          </Text>

          {/* Subtitle Description */}
          <Text style={styles.descriptionText}>
            Find travel buddies, join real hangouts, and explore the world with like-minded people.
          </Text>
        </View>

        {/* Bottom Actions Section */}
        <View style={styles.bottomActions}>
          {/* Primary Action Button: "Create an Account" */}
          <TouchableOpacity
            style={styles.primaryBtn}
            onPress={() => router.push('/(auth)/signup')}
            activeOpacity={0.88}
            accessibilityRole="button"
            accessibilityLabel="Create an Account"
          >
            <Text style={styles.primaryBtnText}>Create an Account</Text>
          </TouchableOpacity>

          {/* Secondary Outlined Button: "Sign In" */}
          <TouchableOpacity
            style={styles.secondaryBtn}
            onPress={() => router.push('/(auth)/login')}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel="Sign In"
          >
            <Text style={styles.secondaryBtnText}>Sign In</Text>
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bottomAccentContainer: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 160,
    overflow: 'hidden',
  },
  accentCurvedShape: {
    position: 'absolute',
    bottom: -60,
    right: -40,
    width: 320,
    height: 180,
    borderRadius: 160,
    backgroundColor: 'rgba(224, 242, 254, 0.45)', // subtle light-blue accent
  },
  container: {
    flex: 1,
    width: '100%',
    maxWidth: 440,
    paddingHorizontal: 28,
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  heroSection: {
    width: '100%',
    alignItems: 'center',
    marginTop: SCREEN_H > 750 ? 50 : 20,
  },
  logoWrapper: {
    marginBottom: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headlineText: {
    fontSize: 30,
    fontWeight: '800',
    color: '#0F172A', // Navy-blue heading
    textAlign: 'center',
    lineHeight: 38,
    letterSpacing: -0.4,
    fontFamily: Platform.OS === 'ios' ? 'System' : 'normal',
  },
  descriptionText: {
    fontSize: 15,
    color: '#64748B', // Soft slate
    textAlign: 'center',
    lineHeight: 23,
    marginTop: 16,
    maxWidth: 310,
    fontFamily: Platform.OS === 'ios' ? 'System' : 'normal',
  },
  bottomActions: {
    width: '100%',
    gap: 12,
    marginBottom: 10,
  },
  primaryBtn: {
    width: '100%',
    height: 52,
    borderRadius: 26,
    backgroundColor: '#0A84FF', // Bright royal blue
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#0A84FF',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.22,
    shadowRadius: 8,
    elevation: 3,
  },
  primaryBtnText: {
    fontSize: 16,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: 0.1,
  },
  secondaryBtn: {
    width: '100%',
    height: 52,
    borderRadius: 26,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#0A84FF', // Refined blue border
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnText: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0A84FF',
    letterSpacing: 0.1,
  },
});
