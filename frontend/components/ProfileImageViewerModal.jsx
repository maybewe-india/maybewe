// ============================================================================
// MAYBEWE INSTAGRAM-STYLE PROFILE PHOTO VIEWER MODAL
// (frontend/components/ProfileImageViewerModal.jsx)
// Fullscreen dark backdrop, high-res zoom, close button, tap backdrop to dismiss
// Zero TypeScript, Pure JavaScript/JSX
// ============================================================================

import React, { useState } from 'react';
import {
  View,
  Text,
  Modal,
  StyleSheet,
  TouchableOpacity,
  Image,
  Dimensions,
  Platform,
  StatusBar,
  TouchableWithoutFeedback,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';

const { width: SCREEN_W, height: SCREEN_H } = Dimensions.get('window');

export default function ProfileImageViewerModal({
  visible,
  onClose,
  imageUri,
  name = 'Traveler',
  username = null,
}) {
  const insets = useSafeAreaInsets();
  const [scale, setScale] = useState(1);
  const [lastTap, setLastTap] = useState(0);

  const initials = name
    ? name
        .split(' ')
        .map((n) => n[0])
        .join('')
        .toUpperCase()
        .slice(0, 2)
    : 'MW';

  const handleDoubleTap = () => {
    const now = Date.now();
    const DOUBLE_PRESS_DELAY = 300;
    if (lastTap && now - lastTap < DOUBLE_PRESS_DELAY) {
      setScale((prev) => (prev > 1.2 ? 1 : 2));
    } else {
      setLastTap(now);
    }
  };

  const handleClose = () => {
    setScale(1);
    if (onClose) onClose();
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={handleClose}
      statusBarTranslucent
    >
      <View style={styles.backdrop}>
        <StatusBar barStyle="light-content" backgroundColor="#000000" />

        {/* Top Header with Profile Name, Username & Close Button */}
        <View style={[styles.header, { paddingTop: Math.max(insets.top, 20) + 6 }]}>
          <View style={styles.headerInfo}>
            <Text style={styles.nameText} numberOfLines={1}>
              {name}
            </Text>
            <Text style={styles.subText} numberOfLines={1}>
              {username ? `@${username.replace(/^@/, '')} • Profile photo` : 'Profile photo'}
            </Text>
          </View>

          <TouchableOpacity
            onPress={handleClose}
            style={styles.closeBtn}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="Close photo viewer"
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          >
            <Ionicons name="close" size={24} color="#FFFFFF" />
          </TouchableOpacity>
        </View>

        {/* Main Center Image Area with Tap Outside to Dismiss & Double Tap to Zoom */}
        <TouchableWithoutFeedback onPress={handleDoubleTap}>
          <View style={styles.imageContainer}>
            {imageUri ? (
              <Image
                source={{ uri: imageUri }}
                style={[
                  styles.image,
                  {
                    transform: [{ scale }],
                  },
                ]}
                resizeMode="contain"
              />
            ) : (
              <View style={styles.fallbackBox}>
                <LinearGradient
                  colors={['#0A84FF', '#005BBB']}
                  style={styles.fallbackCircle}
                >
                  <Text style={styles.fallbackInitials}>{initials}</Text>
                </LinearGradient>
                <Text style={styles.fallbackName}>{name}</Text>
                <Text style={styles.fallbackDesc}>No public photo uploaded yet</Text>
              </View>
            )}
          </View>
        </TouchableWithoutFeedback>

        {/* Bottom Hint */}
        <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 20) + 10 }]}>
          <Text style={styles.footerHint}>
            {imageUri ? 'Double tap to zoom • Tap close or back to exit' : 'Tap close or back to exit'}
          </Text>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.95)',
    justifyContent: 'space-between',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 14,
    zIndex: 10,
  },
  headerInfo: {
    flex: 1,
    marginRight: 16,
  },
  nameText: {
    fontSize: 17,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: -0.2,
  },
  subText: {
    fontSize: 12,
    color: '#94A3B8',
    marginTop: 2,
  },
  closeBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  imageContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
    paddingHorizontal: 12,
  },
  image: {
    width: SCREEN_W - 24,
    height: Math.min(SCREEN_W - 24, SCREEN_H * 0.65),
    maxWidth: 500,
    maxHeight: 500,
    borderRadius: 8,
  },
  fallbackBox: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 30,
  },
  fallbackCircle: {
    width: 140,
    height: 140,
    borderRadius: 70,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
    borderWidth: 3,
    borderColor: 'rgba(255, 255, 255, 0.2)',
  },
  fallbackInitials: {
    fontSize: 48,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: 1,
  },
  fallbackName: {
    fontSize: 20,
    fontWeight: '700',
    color: '#FFFFFF',
    marginBottom: 6,
  },
  fallbackDesc: {
    fontSize: 13,
    color: '#94A3B8',
  },
  footer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  footerHint: {
    fontSize: 12,
    color: '#64748B',
    textAlign: 'center',
  },
});
