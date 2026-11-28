// ============================================================================
// MAYBEWE FEATURE NOTICE MODAL (components/FeatureNoticeModal.jsx)
// Branded MaybeWe Blue-and-White bottom sheet for voice notes, audio/video calls
// Replaces system/native Alert popups with authentic MaybeWe product UI.
// Zero TypeScript, Pure JavaScript/JSX
// ============================================================================

import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { FONTS, RADII, SHADOWS } from '../lib/theme';

export default function FeatureNoticeModal({
  visible,
  onClose,
  type = 'voice_note', // 'voice_note' | 'voice_call' | 'video_call'
  title,
  message,
}) {
  const configs = {
    voice_note: {
      icon: 'mic',
      iconColor: '#0A84FF',
      bgColor: '#EFF6FF',
      defaultTitle: 'Voice Messaging',
      defaultMessage: 'Voice notes and travel audio memos are arriving in the next MaybeWe release. Stay tuned!',
      badge: 'Coming Soon',
    },
    voice_call: {
      icon: 'call',
      iconColor: '#0A84FF',
      bgColor: '#EFF6FF',
      defaultTitle: 'Direct Voice Calling',
      defaultMessage: 'High-fidelity encrypted voice calling between verified travelers is launching soon for seamless trip coordination.',
      badge: 'Coming Soon',
    },
    video_call: {
      icon: 'videocam',
      iconColor: '#0A84FF',
      bgColor: '#EFF6FF',
      defaultTitle: 'Traveler Video Meet',
      defaultMessage: 'Private encrypted video meetups to connect with your travel circle face-to-face before your journeys begin.',
      badge: 'Coming Soon',
    },
  };

  const current = configs[type] || configs.voice_note;
  const displayTitle = title || current.defaultTitle;
  const displayMessage = message || current.defaultMessage;

  return (
    <Modal
      visible={visible}
      animationType="fade"
      transparent
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <TouchableOpacity
          style={StyleSheet.absoluteFillObject}
          activeOpacity={1}
          onPress={onClose}
        />
        <View style={styles.card}>
          {/* Top Pill / Badge */}
          <View style={styles.badgeRow}>
            <View style={[styles.badge, { backgroundColor: current.bgColor }]}>
              <Ionicons name="sparkles" size={12} color={current.iconColor} style={{ marginRight: 4 }} />
              <Text style={[styles.badgeText, { color: current.iconColor }]}>{current.badge}</Text>
            </View>
            <TouchableOpacity onPress={onClose} style={styles.closeBtn} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <Ionicons name="close" size={18} color="#64748B" />
            </TouchableOpacity>
          </View>

          {/* Icon Circle */}
          <View style={[styles.iconCircle, { backgroundColor: current.bgColor }]}>
            <Ionicons name={current.icon} size={30} color={current.iconColor} />
          </View>

          {/* Content */}
          <Text style={styles.title}>{displayTitle}</Text>
          <Text style={styles.message}>{displayMessage}</Text>

          {/* Action Button */}
          <TouchableOpacity
            style={styles.actionBtn}
            activeOpacity={0.85}
            onPress={onClose}
          >
            <Text style={styles.actionBtnText}>Got It</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  card: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(10, 132, 255, 0.12)',
    ...Platform.select({
      web: { boxShadow: '0 12px 36px rgba(10, 132, 255, 0.14)' },
      ios: { shadowColor: '#0A84FF', shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.14, shadowRadius: 20 },
      android: { elevation: 6 },
    }),
  },
  badgeRow: {
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  badgeText: {
    fontSize: 11,
    fontFamily: FONTS.semiBold,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  closeBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  title: {
    fontSize: 18,
    fontFamily: FONTS.bold,
    fontWeight: '700',
    color: '#0F172A',
    textAlign: 'center',
    marginBottom: 8,
  },
  message: {
    fontSize: 13.5,
    fontFamily: FONTS.regular,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 20,
  },
  actionBtn: {
    width: '100%',
    height: 46,
    borderRadius: 14,
    backgroundColor: '#0A84FF',
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      web: { boxShadow: '0 4px 12px rgba(10, 132, 255, 0.25)' },
      ios: { shadowColor: '#0A84FF', shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.25, shadowRadius: 6 },
      android: { elevation: 3 },
    }),
  },
  actionBtnText: {
    fontSize: 15,
    fontFamily: FONTS.bold,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
