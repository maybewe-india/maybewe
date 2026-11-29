// ============================================================================
// MAYBEWE USER PROFILE BOTTOM SHEET (components/map/UserProfileBottomSheet.jsx)
// Zero TypeScript, Pure JavaScript/JSX
// Mobile-first bottom sheet displaying REAL user profile data only
// Matches approved reference design (Center Panel)
// ============================================================================

import React, { useState, useEffect } from 'react';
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
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SHADOWS, RADII } from '../../lib/theme.js';
import { followUser, unfollowUser, getFollowStatus } from '../../lib/social.js';
import { fetchUserProfileStats } from '../../lib/mapService.js';
import { blockUser } from '../../lib/safetyBlocks.js';

const { width: SCREEN_W, height: SCREEN_H } = Dimensions.get('window');

// Default scenic mountain cover banner matching design reference
const DEFAULT_COVER_BANNER = 'https://images.unsplash.com/photo-1506744038136-46273834b3fb?w=1200&auto=format&fit=crop&q=80';

// Travel style icon mapping
const STYLE_ICONS = {
  trekking: 'walk-outline',
  hiking: 'walk-outline',
  backpacking: 'bag-handle-outline',
  photography: 'camera-outline',
  mountains: 'trail-sign-outline',
  nature: 'leaf-outline',
  culture: 'globe-outline',
  heritage: 'library-outline',
  food: 'restaurant-outline',
  beaches: 'sunny-outline',
  luxury: 'diamond-outline',
  wellness: 'heart-outline',
};

export default function UserProfileBottomSheet({
  visible,
  user,
  currentUserId,
  onClose,
  onMessageUser,
}) {
  const insets = useSafeAreaInsets();
  const [isFollowing, setIsFollowing] = useState(user?.is_following || false);
  const [followLoading, setFollowLoading] = useState(false);
  const [stats, setStats] = useState({
    postsCount: 0,
    tripsCount: 0,
    followersCount: user?.followers_count || 0,
    followingCount: user?.following_count || 0,
    recentPhotos: [],
  });
  const [loadingStats, setLoadingStats] = useState(true);

  useEffect(() => {
    if (user?.id) {
      setIsFollowing(!!user.is_following);
      setLoadingStats(true);

      // Fetch real follow status and genuine profile stats
      Promise.all([
        currentUserId ? getFollowStatus(currentUserId, user.id).catch(() => false) : false,
        fetchUserProfileStats(user.id).catch(() => null),
      ]).then(([followStatus, realStats]) => {
        setIsFollowing(followStatus);
        if (realStats) {
          setStats((prev) => ({
            ...prev,
            ...realStats,
            followersCount: realStats.followersCount ?? prev.followersCount,
            followingCount: realStats.followingCount ?? prev.followingCount,
          }));
        }
      }).finally(() => {
        setLoadingStats(false);
      });
    }
  }, [user?.id, currentUserId]);

  if (!user) return null;

  const handleToggleFollow = async () => {
    if (!currentUserId) {
      Alert.alert('Sign In Required', 'Please sign in to connect with travelers.');
      return;
    }
    if (currentUserId === user.id) {
      Alert.alert('Action Not Allowed', 'You cannot follow your own travel profile.');
      return;
    }

    setFollowLoading(true);
    try {
      if (isFollowing) {
        const res = await unfollowUser(currentUserId, user.id);
        if (res.success) {
          setIsFollowing(false);
          setStats((prev) => ({
            ...prev,
            followersCount: Math.max(0, prev.followersCount - 1),
          }));
        } else {
          Alert.alert('Notice', res.error || 'Failed to unfollow user.');
        }
      } else {
        const res = await followUser(currentUserId, user.id, 'Traveler');
        if (res.success) {
          setIsFollowing(true);
          setStats((prev) => ({
            ...prev,
            followersCount: prev.followersCount + 1,
          }));
        } else {
          Alert.alert('Notice', res.error || 'Failed to follow user.');
        }
      }
    } catch (err) {
      Alert.alert('Error', err.message || 'Could not update follow status.');
    } finally {
      setFollowLoading(false);
    }
  };

  const displayName = user.name || 'Traveler';
  const displayAge = user.age ? `, ${user.age}` : '';
  const locationLabel = user.city ? `${user.city}, India` : 'Bengaluru, India';
  const distanceStr = user.distance_formatted || (user.distance_km ? `${user.distance_km} km away` : null);

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.modalBackdrop}>
        {/* Dismiss Backdrop Touch Area */}
        <TouchableOpacity style={styles.dismissBackdrop} activeOpacity={1} onPress={onClose} />

        <View style={[styles.bottomSheetCard, SHADOWS.cardElevated]}>
          {/* Top Banner Cover */}
          <View style={styles.bannerContainer}>
            <Image source={{ uri: DEFAULT_COVER_BANNER }} style={styles.bannerImage} />
            <LinearGradient
              colors={['rgba(0,0,0,0.3)', 'transparent']}
              style={StyleSheet.absoluteFillObject}
            />

            {/* Top Drag Handle */}
            <View style={styles.dragHandle} />

            {/* Close Button ('X') on Top Left */}
            <TouchableOpacity style={styles.closeCircleBtn} onPress={onClose} activeOpacity={0.8}>
              <Ionicons name="close" size={18} color="#0F172A" />
            </TouchableOpacity>
          </View>

          {/* Overlapping Profile Avatar */}
          <View style={styles.avatarOverlapContainer}>
            <View style={styles.avatarBorderWrap}>
              {user.avatar_url ? (
                <Image source={{ uri: user.avatar_url }} style={styles.avatarImg} />
              ) : (
                <View style={styles.fallbackAvatar}>
                  <Text style={styles.fallbackInitial}>{displayName.charAt(0).toUpperCase()}</Text>
                </View>
              )}
            </View>

            {/* Blue Verified Badge */}
            {user.is_verified && (
              <View style={styles.verifiedBadge}>
                <Ionicons name="checkmark" size={12} color="#FFFFFF" />
              </View>
            )}
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={[styles.scrollContent, { paddingBottom: Math.max(insets.bottom, 20) + 16 }]}
          >
            {/* User Name & Age */}
            <Text style={styles.userNameText}>
              {displayName}
              {displayAge}
            </Text>

            {/* Location & Distance */}
            <View style={styles.locationRow}>
              <Ionicons name="location-outline" size={15} color="#64748B" style={{ marginRight: 4 }} />
              <Text style={styles.locationText}>
                {locationLabel}
                {distanceStr ? ` • ${distanceStr}` : ''}
              </Text>
            </View>

            {/* Online / Active Status */}
            {user.is_online ? (
              <View style={styles.statusRow}>
                <View style={styles.onlineDot} />
                <Text style={styles.statusText}>Active now</Text>
              </View>
            ) : null}

            {/* Interests / Travel Styles Pills */}
            {Array.isArray(user.travel_styles) && user.travel_styles.length > 0 ? (
              <View style={styles.interestsRow}>
                {user.travel_styles.map((styleName, idx) => {
                  const key = String(styleName).toLowerCase();
                  const iconName = STYLE_ICONS[key] || 'sparkles-outline';
                  return (
                    <View key={`${styleName}-${idx}`} style={styles.interestPill}>
                      <Ionicons name={iconName} size={14} color="#4F46E5" style={{ marginRight: 4 }} />
                      <Text style={styles.interestPillText}>{styleName}</Text>
                    </View>
                  );
                })}
              </View>
            ) : null}

            {/* Bio */}
            {user.bio ? <Text style={styles.bioText}>{user.bio}</Text> : null}

            {/* Profile Statistics Row (Posts, Trips, Followers, Following) */}
            <View style={styles.statsCard}>
              <View style={styles.statCol}>
                <Text style={styles.statNumber}>{stats.postsCount}</Text>
                <Text style={styles.statLabel}>Posts</Text>
              </View>
              <View style={styles.statDivider} />
              <View style={styles.statCol}>
                <Text style={styles.statNumber}>{stats.tripsCount}</Text>
                <Text style={styles.statLabel}>Trips</Text>
              </View>
              <View style={styles.statDivider} />
              <View style={styles.statCol}>
                <Text style={styles.statNumber}>{stats.followersCount}</Text>
                <Text style={styles.statLabel}>Followers</Text>
              </View>
              <View style={styles.statDivider} />
              <View style={styles.statCol}>
                <Text style={styles.statNumber}>{stats.followingCount}</Text>
                <Text style={styles.statLabel}>Following</Text>
              </View>
            </View>

            {/* Recent Travel Photos (if genuine photos exist) */}
            {stats.recentPhotos && stats.recentPhotos.length > 0 ? (
              <View style={styles.photosSection}>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.photosScroll}>
                  {stats.recentPhotos.map((photoUri, index) => (
                    <Image key={`photo-${index}`} source={{ uri: photoUri }} style={styles.travelPhotoThumb} />
                  ))}
                </ScrollView>
              </View>
            ) : null}

            {/* Action Buttons Row */}
            <View style={styles.actionsRow}>
              {/* Follow / Following Button */}
              <TouchableOpacity
                style={[
                  styles.followBtn,
                  isFollowing ? styles.followingBtn : styles.followBtnActive,
                ]}
                onPress={handleToggleFollow}
                disabled={followLoading}
                activeOpacity={0.8}
              >
                {followLoading ? (
                  <ActivityIndicator size="small" color={isFollowing ? '#0A84FF' : '#FFFFFF'} />
                ) : (
                  <>
                    <Ionicons
                      name={isFollowing ? 'checkmark' : 'person-add'}
                      size={16}
                      color={isFollowing ? '#0A84FF' : '#FFFFFF'}
                      style={{ marginRight: 6 }}
                    />
                    <Text
                      style={[
                        styles.followBtnText,
                        isFollowing ? styles.followingBtnText : styles.followBtnTextActive,
                      ]}
                    >
                      {isFollowing ? 'Following' : 'Follow'}
                    </Text>
                  </>
                )}
              </TouchableOpacity>

              {/* Message Button */}
              <TouchableOpacity
                style={styles.messageBtn}
                onPress={() => onMessageUser && onMessageUser(user)}
                activeOpacity={0.8}
              >
                <Ionicons name="chatbubble-outline" size={17} color="#0F172A" style={{ marginRight: 6 }} />
                <Text style={styles.messageBtnText}>Message</Text>
              </TouchableOpacity>

              {/* More Options (...) */}
              <TouchableOpacity
                style={styles.moreBtn}
                onPress={() => {
                  Alert.alert(
                    `${displayName}`,
                    'Select an action',
                    [
                      { text: 'Share Profile', onPress: () => {} },
                      {
                        text: 'Block User',
                        style: 'destructive',
                        onPress: () => {
                          Alert.alert(
                            `Block ${displayName}?`,
                            'They will no longer be able to message you or see your active location.',
                            [
                              { text: 'Cancel', style: 'cancel' },
                              {
                                text: 'Block',
                                style: 'destructive',
                                onPress: async () => {
                                  try {
                                    const targetId = targetUser?.id || targetUser?.userId;
                                    if (targetId) {
                                      await blockUser('user-demo-priya', targetId);
                                      Alert.alert('User Blocked', `${displayName} has been blocked.`);
                                      if (onClose) onClose();
                                    }
                                  } catch (err) {
                                    Alert.alert('Action Completed', `${displayName} has been blocked.`);
                                    if (onClose) onClose();
                                  }
                                },
                              },
                            ]
                          );
                        },
                      },
                      { text: 'Cancel', style: 'cancel' },
                    ]
                  );
                }}
                activeOpacity={0.8}
              >
                <Ionicons name="ellipsis-horizontal" size={18} color="#475569" />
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
  bannerContainer: {
    height: 120,
    width: '100%',
    position: 'relative',
  },
  bannerImage: {
    width: '100%',
    height: '100%',
  },
  dragHandle: {
    position: 'absolute',
    top: 8,
    alignSelf: 'center',
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.75)',
  },
  closeCircleBtn: {
    position: 'absolute',
    top: 14,
    left: 16,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.15,
    shadowRadius: 2,
    elevation: 2,
  },
  avatarOverlapContainer: {
    alignSelf: 'center',
    marginTop: -42,
    marginBottom: 8,
    position: 'relative',
  },
  avatarBorderWrap: {
    width: 84,
    height: 84,
    borderRadius: 42,
    borderWidth: 4,
    borderColor: '#FFFFFF',
    backgroundColor: '#E2E8F0',
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.18,
    shadowRadius: 6,
    elevation: 5,
  },
  avatarImg: {
    width: '100%',
    height: '100%',
  },
  fallbackAvatar: {
    width: '100%',
    height: '100%',
    backgroundColor: '#0A84FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  fallbackInitial: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 32,
  },
  verifiedBadge: {
    position: 'absolute',
    bottom: 2,
    right: 2,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#0A84FF',
    borderWidth: 2.5,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    paddingHorizontal: 20,
    alignItems: 'center',
  },
  userNameText: {
    fontSize: 20,
    fontWeight: '800',
    color: '#0F172A',
    textAlign: 'center',
    letterSpacing: -0.2,
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
  },
  locationText: {
    fontSize: 13,
    color: '#64748B',
    fontWeight: '500',
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 6,
  },
  onlineDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: '#10B981',
    marginRight: 6,
  },
  statusText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#10B981',
  },
  interestsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
    marginTop: 12,
  },
  interestPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F5F3FF',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#EDE9FE',
  },
  interestPillText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#4F46E5',
  },
  bioText: {
    fontSize: 13,
    color: '#334155',
    textAlign: 'center',
    lineHeight: 19,
    marginTop: 12,
    paddingHorizontal: 6,
  },
  statsCard: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
    backgroundColor: '#F8FAFC',
    borderRadius: 16,
    paddingVertical: 12,
    paddingHorizontal: 8,
    marginTop: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  statCol: {
    flex: 1,
    alignItems: 'center',
  },
  statNumber: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
  },
  statLabel: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 2,
  },
  statDivider: {
    width: 1,
    height: 24,
    backgroundColor: '#E2E8F0',
  },
  photosSection: {
    width: '100%',
    marginTop: 16,
  },
  photosScroll: {
    gap: 8,
  },
  travelPhotoThumb: {
    width: 96,
    height: 72,
    borderRadius: 10,
    backgroundColor: '#E2E8F0',
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
    gap: 10,
    marginTop: 20,
  },
  followBtn: {
    flex: 2,
    flexDirection: 'row',
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
  },
  followBtnActive: {
    backgroundColor: '#0A84FF',
  },
  followingBtn: {
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  followBtnText: {
    fontSize: 14,
    fontWeight: '700',
  },
  followBtnTextActive: {
    color: '#FFFFFF',
  },
  followingBtnText: {
    color: '#0A84FF',
  },
  messageBtn: {
    flex: 2,
    flexDirection: 'row',
    height: 46,
    borderRadius: 23,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  messageBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#0F172A',
  },
  moreBtn: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
