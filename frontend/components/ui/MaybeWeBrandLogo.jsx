// ============================================================================
// MAYBEWE BRAND LOGO (components/ui/MaybeWeBrandLogo.jsx)
// Standalone handwritten cursive "MaybeWe" logo
// Zero circles, zero mountains, zero decorative symbols, zero waves around the logo.
// Navy/Royal bright blue (#0A84FF)
// ============================================================================

import React from 'react';
import { View, Image, StyleSheet, Platform, Text } from 'react-native';

const LOGO_SRC = require('../../assets/images/maybewe_horizontal_logo.png');

export default function MaybeWeBrandLogo({ width = 170, height = 48, style }) {
  return (
    <View style={[styles.container, { width, height }, style]}>
      <Image
        source={LOGO_SRC}
        style={[
          styles.logoImage,
          {
            tintColor: '#0A84FF',
          },
        ]}
        resizeMode="contain"
        accessibilityLabel="MaybeWe"
        accessibilityRole="image"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoImage: {
    width: '100%',
    height: '100%',
  },
});
