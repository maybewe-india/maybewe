// ============================================================================
// MAYBEWE HANGOUT DETAIL BOTTOM SHEET (components/map/HangoutDetailBottomSheet.jsx)
// Zero TypeScript, Pure JavaScript/JSX
// Mobile-first bottom sheet displaying REAL Hangout data and genuine Join action
// Matches approved reference design (Right Panel)
// ============================================================================

import React, { useState } from 'react';
import {
  View,
  Text,
  Modal,
  StyleSheet,
  TouchableOpacity,
  Image,
  ScrollView,
  Dimensions,
  ActivityIndicator,
  Alert,
  Share,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SHADOWS } from '../../lib/theme.js';
import { joinHangoutAction } from '../../lib/mapService.js';

const { height: SCREEN_H } = Dimensions.get('window');

const DEFAULT_HANGOUT_COVER = 'https://images.unsplash.com/photo-1506744038136-46273834b3fb?w=1200&auto=format&fit=crop&q=80';

export default function HangoutDetailBottomSheet({
  visible,
  hangout,
  currentUser,
  userProfile,
  onClose,
  onHangoutJoined,
  onHostPress,
}) {
  const insets = useSafeAreaInsets();
  const [isSaved, setIsSaved] = useState(false);
  const [joining, setJoining] = useState(false);
  const [localJoined, setLocalJoined] = useState(false);

  if (!hangout) return null;

  const currentUserId = currentUser?.id;
  const members = Array.isArray(hangout.members) ? hangout.members : [];
  const isAlreadyMember =
    localJoined ||
    (currentUserId &&
      members.some((m) => m.id === currentUserId || m.user_id === currentUserId));

  const totalMembers = members.length + (localJoined && !isAlreadyMember ? 1 : 0);
  const maxCapacity = hangout.max_capacity || 10;
  const isFull = totalMembers >= maxCapacity && !isAlreadyMember;

  const handleShare = async () => {
    try {
      await Share.share({
        message: `Join our MaybeWe Hangout: "${hangout.title}" in ${hangout.destination}!`,
        title: hangout.title,
      });
    } catch {}
  };

  const handleJoinPress = async () => {
    if (isAlreadyMember) {
      Alert.alert('Already Joined', 'You are already a confirmed participant in this hangout!');
      return;
    }

    if (isFull) {
      Alert.alert('Hangout Full', 'This hangout has reached its maximum participant capacity.');
      return;
    }

    if (!currentUser || !currentUserId) {
      Alert.alert('Sign In Required', 'Please sign in to join this hangout.');
      return;
    }

    setJoining(true);
    try {
      const res = await joinHangoutAction(hangout.id, {
        id: currentUserId,
        name: userProfile?.name || currentUser.name || 'Traveler',
        avatar_url: userProfile?.avatar_url || currentUser.avatar_url || null,
      });

      if (res.success) {
        setLocalJoined(true);
        Alert.alert('Joined Hangout! 🎉', `You have successfully joined "${hangout.title}".`);
        if (onHangoutJoined) {
          onHangoutJoined(hangout.id);
        }
      } else if (res.isVerificationRequired) {
        Alert.alert(
          'Identity Verification Required 🛡️',
          res.error || 'To join group hangouts with fellow travelers, identity verification is required.',
          [{ text: 'OK', style: 'cancel' }]
        );
      } else {
        // Show real error honestly
        Alert.alert('Could Not Join Hangout', res.error || 'Unable to join at this time. Please try again.');
      }
    } catch (err) {
      Alert.alert('Error', err.message || 'An unexpected error occurred.');
    } finally {
      setJoining(false);
    }
  };

  const coverUrl = hangout.image_url || DEFAULT_HANGOUT_COVER;
  const distanceStr = hangout.distance_formatted || (hangout.distance_km ? `${hangout.distance_km} km` : '');

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.modalBackdrop}>
        {/* Dismiss Backdrop */}
        <TouchableOpacity style={styles.dismissBackdrop} activeOpacity={1} onPress={onClose} />

        <View style={[styles.bottomSheetCard, SHADOWS.cardElevated]}>
          {/* Top Banner Cover Photo */}
          <View style={styles.coverContainer}>
            <Image source={{ uri: coverUrl }} style={styles.coverImage} />
            <LinearGradient
              colors={['rgba(0,0,0,0.4)', 'transparent', 'rgba(0,0,0,0.6)']}
              style={StyleSheet.absoluteFillObject}
            />

            {/* Top Close Button ('X') on Top Left */}
            <TouchableOpacity style={styles.topCircleBtn} onPress={onClose} activeOpacity={0.8}>
              <Ionicons name="close" size={18} color="#0F172A" />
            </TouchableOpacity>

            {/* Top Right Action Icons: Share & Favorite */}
            <View style={styles.topRightActions}>
              <TouchableOpacity style={styles.topCircleBtn} onPress={handleShare} activeOpacity={0.8}>
                <Ionicons name="share-outline" size={18} color="#0F172A" />
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.topCircleBtn, isSaved && styles.savedBtnBg]}
                onPress={() => setIsSaved(!isSaved)}
                activeOpacity={0.8}
              >
                <Ionicons
                  name={isSaved ? 'heart' : 'heart-outline'}
                  size={18}
                  color={isSaved ? '#EF4444' : '#0F172A'}
                />
              </TouchableOpacity>
            </View>
          </View>

          {/* Curved Content Card */}
          <View style={styles.curvedContentHeader}>
            {/* Category Pill: "Hangout" in purple */}
            <View style={styles.categoryBadge}>
              <Ionicons name="people" size={13} color="#FFFFFF" style={{ marginRight: 5 }} />
              <Text style={styles.categoryBadgeText}>Hangout</Text>
            </View>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={[styles.scrollBody, { paddingBottom: Math.max(insets.bottom, 20) + 16 }]}
          >
            {/* Title */}
            <Text style={styles.titleText}>{hangout.title}</Text>

            {/* Location & Distance */}
            <View style={styles.locationRow}>
              <Ionicons name="location-outline" size={16} color="#64748B" style={{ marginRight: 4 }} />
              <Text style={styles.locationText}>
                {hangout.location_label || hangout.destination}
                {distanceStr ? ` • ${distanceStr}` : ''}
              </Text>
            </View>

            {/* Info Chips Row: Date, Time, Joined Capacity */}
            <View style={styles.infoChipsRow}>
              {/* Date Chip */}
              <View style={styles.infoChip}>
                <Ionicons name="calendar-outline" size={14} color="#64748B" style={{ marginRight: 6 }} />
                <Text style={styles.infoChipText}>{hangout.target_date || 'Upcoming'}</Text>
              </View>

              {/* Time Chip */}
              {hangout.target_time ? (
                <View style={styles.infoChip}>
                  <Ionicons name="time-outline" size={14} color="#64748B" style={{ marginRight: 6 }} />
                  <Text style={styles.infoChipText}>{hangout.target_time}</Text>
                </View>
              ) : null}

              {/* Joined / Capacity Chip */}
              <View style={styles.infoChip}>
                <Ionicons name="people-outline" size={14} color="#64748B" style={{ marginRight: 6 }} />
                <Text style={styles.infoChipText}>
                  {totalMembers}/{maxCapacity} Joined
                </Text>
              </View>
            </View>

            {/* Host Info Row */}
            <TouchableOpacity
              style={styles.hostRow}
              onPress={() => onHostPress && onHostPress(hangout)}
              activeOpacity={0.7}
            >
              <View style={styles.hostAvatarCircle}>
                {hangout.host_avatar ? (
                  <Image source={{ uri: hangout.host_avatar }} style={styles.hostAvatarImg} />
                ) : (
                  <View style={styles.hostFallbackAvatar}>
                    <Text style={styles.hostFallbackInitial}>
                      {(hangout.host_name || 'H').charAt(0).toUpperCase()}
                    </Text>
                  </View>
                )}
              </View>
              <View style={styles.hostTextCol}>
                <Text style={styles.hostedByLabel}>Hosted by</Text>
                <Text style={styles.hostNameText}>{hangout.host_name || 'Traveler'}</Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color="#94A3B8" />
            </TouchableOpacity>

            {/* Description */}
            {hangout.description ? (
              <Text style={styles.descriptionText}>{hangout.description}</Text>
            ) : null}

            {/* Category / Topic Tags */}
            {Array.isArray(hangout.tags) && hangout.tags.length > 0 ? (
              <View style={styles.tagsRow}>
                {hangout.tags.map((tag, idx) => (
                  <View key={`tag-${idx}`} style={styles.tagPill}>
                    <Ionicons name="trail-sign-outline" size={12} color="#7C3AED" style={{ marginRight: 4 }} />
                    <Text style={styles.tagPillText}>{tag}</Text>
                  </View>
                ))}
              </View>
            ) : null}

            {/* Participants Section */}
            <View style={styles.participantsSection}>
              <View style={styles.participantsHeader}>
                <Text style={styles.participantsTitle}>Participants ({totalMembers})</Text>
                <Ionicons name="chevron-forward" size={16} color="#94A3B8" />
              </View>

              <View style={styles.participantsAvatarsRow}>
                {members.slice(0, 5).map((member, idx) => (
                  <View key={member.id || idx} style={styles.memberAvatarWrapper}>
                    {member.avatar_url ? (
                      <Image source={{ uri: member.avatar_url }} style={styles.memberAvatarImg} />
                    ) : (
                      <View style={styles.memberFallbackAvatar}>
                        <Text style={styles.memberFallbackInitial}>
                          {(member.name || 'T').charAt(0).toUpperCase()}
                        </Text>
                      </View>
                    )}
                  </View>
                ))}

                {/* Overflow circle if more than 5 members */}
                {totalMembers > 5 && (
                  <View style={styles.overflowCircle}>
                    <Text style={styles.overflowText}>+{totalMembers - 5}</Text>
                  </View>
                )}
              </View>
            </View>

            {/* Bottom Join CTA Button */}
            <View style={styles.ctaWrapper}>
              <TouchableOpacity
                style={[
                  styles.joinBtn,
                  isAlreadyMember ? styles.joinedBtn : isFull ? styles.fullBtn : styles.joinBtnActive,
                ]}
                onPress={handleJoinPress}
                disabled={joining || isFull}
                activeOpacity={0.85}
              >
                {joining ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <>
                    <Ionicons
                      name={isAlreadyMember ? 'checkmark-circle' : 'person-add'}
                      size={18}
                      color="#FFFFFF"
                      style={{ marginRight: 8 }}
                    />
                    <Text style={styles.joinBtnText}>
                      {isAlreadyMember ? 'Joined Hangout' : isFull ? 'Hangout Full' : 'Join Hangout'}
                    </Text>
                  </>
                )}
              </TouchableOpacity>
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  modalBackdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    alignItems: 'center',
  },
  dismissBackdrop: {
    ...StyleSheet.absoluteFillObject,
  },
  bottomSheetCard: {
    width: '100%',
    maxWidth: 440,
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    maxHeight: SCREEN_H * 0.88,
    overflow: 'hidden',
    zIndex: 10,
  },
  coverContainer: {
    height: 160,
    width: '100%',
    position: 'relative',
  },
  coverImage: {
    width: '100%',
    height: '100%',
  },
  topCircleBtn: {
    position: 'absolute',
    top: 14,
    left: 16,
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.15,
    shadowRadius: 2,
    elevation: 2,
  },
  topRightActions: {
    position: 'absolute',
    top: 14,
    right: 16,
    flexDirection: 'row',
    gap: 8,
  },
  savedBtnBg: {
    backgroundColor: '#FEE2E2',
  },
  curvedContentHeader: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    marginTop: -20,
    paddingTop: 16,
    paddingHorizontal: 20,
  },
  categoryBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: '#7C3AED',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 14,
  },
  categoryBadgeText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  scrollBody: {
    paddingHorizontal: 20,
    paddingTop: 8,
  },
  titleText: {
    fontSize: 22,
    fontWeight: '800',
    color: '#0F172A',
    marginTop: 6,
    letterSpacing: -0.2,
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 6,
  },
  locationText: {
    fontSize: 14,
    color: '#64748B',
    fontWeight: '500',
  },
  infoChipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 14,
  },
  infoChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 16,
  },
  infoChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#334155',
  },
  hostRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderRadius: 16,
    padding: 12,
    marginTop: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  hostAvatarCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#E2E8F0',
    overflow: 'hidden',
    marginRight: 10,
  },
  hostAvatarImg: {
    width: '100%',
    height: '100%',
  },
  hostFallbackAvatar: {
    width: '100%',
    height: '100%',
    backgroundColor: '#7C3AED',
    alignItems: 'center',
    justifyContent: 'center',
  },
  hostFallbackInitial: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 16,
  },
  hostTextCol: {
    flex: 1,
  },
  hostedByLabel: {
    fontSize: 11,
    color: '#64748B',
  },
  hostNameText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
    marginTop: 1,
  },
  descriptionText: {
    fontSize: 14,
    color: '#334155',
    lineHeight: 20,
    marginTop: 14,
  },
  tagsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 14,
  },
  tagPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F5F3FF',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#EDE9FE',
  },
  tagPillText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#7C3AED',
  },
  participantsSection: {
    marginTop: 18,
  },
  participantsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  participantsTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
  },
  participantsAvatarsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  memberAvatarWrapper: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#E2E8F0',
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  memberAvatarImg: {
    width: '100%',
    height: '100%',
  },
  memberFallbackAvatar: {
    width: '100%',
    height: '100%',
    backgroundColor: '#0A84FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  memberFallbackInitial: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 14,
  },
  overflowCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  overflowText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#475569',
  },
  ctaWrapper: {
    marginTop: 24,
    width: '100%',
  },
  joinBtn: {
    flexDirection: 'row',
    height: 50,
    borderRadius: 25,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#0A84FF',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.3,
    shadowRadius: 5,
    elevation: 4,
  },
  joinBtnActive: {
    backgroundColor: '#0A84FF',
  },
  joinedBtn: {
    backgroundColor: '#10B981',
  },
  fullBtn: {
    backgroundColor: '#94A3B8',
  },
  joinBtnText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
});
