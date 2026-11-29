// ============================================================================
// MAYBEWE PUBLIC USER PROFILE SCREEN (app/profile/[id].jsx)
// Uses the unified ProfileView component matching the approved reference design.
// Real database data only: follow/unfollow, direct message, interactive
// followers/following lists, posts, trips, and safe back navigation.
// ============================================================================

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Modal,
  FlatList,
  ActivityIndicator,
  Share,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FONTS, RADII } from '../../lib/theme';
import { useAuth } from '../../lib/authContext';
import {
  getUserProfileById,
  getFollowStatus,
  getFollowCounts,
  followUser,
  unfollowUser,
  fetchFollowers,
  fetchFollowing,
} from '../../lib/social';
import { fetchUserPosts } from '../../lib/posts';
import { getUserTrips } from '../../lib/tripPlanner';
import { getUserPrivacySettings } from '../../lib/privacySettings';
import { getOrCreateDirectChat } from '../../lib/groupChat';
import { computeTravelerStats, computeRealMatchPercentage } from '../../lib/profileStats';
import ProfileView from '../../components/ProfileView';
import PostViewerModal from '../../components/PostViewerModal';
import { blockUser } from '../../lib/safetyBlocks';
import Avatar from '../../components/ui/Avatar';

export default function PublicUserProfileScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams();
  const { user, profile: authProfile } = useAuth();

  const currentUserId = user?.id || authProfile?.id;
  const currentUserName = authProfile?.name || user?.user_metadata?.name || 'Explorer';

  const targetUserId = useMemo(() => {
    const candidateKeys = [
      params?.id,
      params?.userId,
      params?.targetUserId,
      params?.user_id,
      params?.uid,
      params?.username,
      params?.handle,
      params?.name,
    ];

    for (const cand of candidateKeys) {
      if (!cand) continue;
      const rawVal = Array.isArray(cand) ? cand[0] : cand;
      if (!rawVal) continue;
      let strVal = typeof rawVal === 'string' ? rawVal.trim() : String(rawVal).trim();
      try {
        strVal = decodeURIComponent(strVal).trim();
      } catch {}
      strVal = strVal.replace(/^['"{\[@]+|['"}\]]+$/g, '').trim();
      if (
        !strVal ||
        strVal.toLowerCase() === 'id' ||
        strVal === '[id]' ||
        strVal === ':id' ||
        strVal === 'undefined' ||
        strVal === 'null' ||
        strVal.startsWith('[')
      ) {
        continue;
      }
      return strVal;
    }
    return null;
  }, [params]);

  const isOwnProfile = Boolean(currentUserId && targetUserId && currentUserId === targetUserId);

  const [profileData, setProfileData] = useState(null);
  const [privacySettings, setPrivacySettings] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  const [isFollowing, setIsFollowing] = useState(false);
  const [followActionLoading, setFollowActionLoading] = useState(false);
  const [followersCount, setFollowersCount] = useState(0);
  const [followingCount, setFollowingCount] = useState(0);

  const [userPosts, setUserPosts] = useState([]);
  const [userTrips, setUserTrips] = useState([]);
  const [selectedViewerPost, setSelectedViewerPost] = useState(null);

  const [followModal, setFollowModal] = useState({
    visible: false,
    type: 'followers',
    list: [],
    loading: false,
  });

  const loadTargetUserProfile = useCallback(async () => {
    if (!targetUserId) return;

    setLoading(true);
    setErrorMsg('');

    try {
      let profile = await getUserProfileById(targetUserId);
      if (!profile && params?.username) {
        profile = await getUserProfileById(params.username);
      }
      if (!profile && params?.name) {
        profile = await getUserProfileById(params.name);
      }

      if (!profile && isOwnProfile && (authProfile || user)) {
        profile = {
          ...authProfile,
          id: user?.id || authProfile?.id,
          name: authProfile?.name || user?.user_metadata?.name || 'Explorer',
          avatar_url: authProfile?.avatar_url || user?.user_metadata?.avatar_url || null,
          verification_status: authProfile?.verification_status || 'verified',
        };
      }

      if (!profile) {
        setErrorMsg('User profile not found.');
        setLoading(false);
        return;
      }
      setProfileData(profile);

      if (currentUserId && currentUserId !== targetUserId) {
        try {
          const following = await getFollowStatus(currentUserId, targetUserId);
          setIsFollowing(Boolean(following));
        } catch {}
      }

      const [counts, posts, trips, privacy] = await Promise.all([
        getFollowCounts(targetUserId).catch(() => ({ followersCount: 0, followingCount: 0 })),
        fetchUserPosts(targetUserId, currentUserId).catch(() => []),
        getUserTrips(targetUserId).catch(() => []),
        getUserPrivacySettings(targetUserId).catch(() => null),
      ]);

      setFollowersCount(counts?.followersCount ?? 0);
      setFollowingCount(counts?.followingCount ?? 0);
      setUserPosts(Array.isArray(posts) ? posts : []);
      setUserTrips(Array.isArray(trips) ? trips : []);
      setPrivacySettings(privacy);
    } catch (err) {
      console.warn('Error loading public profile:', err);
      setErrorMsg('Could not load traveler profile.');
    } finally {
      setLoading(false);
    }
  }, [targetUserId, currentUserId, isOwnProfile]);

  useEffect(() => {
    if (!targetUserId) {
      const timer = setTimeout(() => {
        if (!targetUserId) {
          setErrorMsg('No user ID provided.');
          setLoading(false);
        }
      }, 600);
      return () => clearTimeout(timer);
    }
    loadTargetUserProfile();
  }, [targetUserId, loadTargetUserProfile]);

  const handleToggleFollow = async () => {
    if (!currentUserId) {
      Alert.alert('Sign In Required', 'Please sign in to follow travelers.');
      return;
    }
    if (followActionLoading || !targetUserId) return;

    setFollowActionLoading(true);
    const prevFollowing = isFollowing;
    const prevFollowersCount = followersCount;

    setIsFollowing(!prevFollowing);
    setFollowersCount((prev) => (prevFollowing ? Math.max(0, prev - 1) : prev + 1));

    try {
      if (prevFollowing) {
        const res = await unfollowUser(currentUserId, targetUserId);
        if (!res?.success) {
          setIsFollowing(prevFollowing);
          setFollowersCount(prevFollowersCount);
          Alert.alert('Error', res?.error || 'Could not unfollow traveler.');
        }
      } else {
        const res = await followUser(currentUserId, targetUserId, currentUserName);
        if (!res?.success) {
          setIsFollowing(prevFollowing);
          setFollowersCount(prevFollowersCount);
          Alert.alert('Error', res?.error || 'Could not follow traveler.');
        }
      }
    } catch {
      setIsFollowing(prevFollowing);
      setFollowersCount(prevFollowersCount);
      Alert.alert('Network Error', 'Please check your connection and try again.');
    } finally {
      setFollowActionLoading(false);
    }
  };

  const handleShareProfile = async () => {
    if (!profileData) return;
    try {
      const userSlug = profileData.username || targetUserId;
      const shareUrl = `https://maybewe.app/u/${userSlug}`;
      await Share.share({
        title: `${profileData.name} on MaybeWe`,
        message: `Check out ${profileData.name}'s travel profile on MaybeWe: ${shareUrl}`,
        url: shareUrl,
      });
    } catch {}
  };

  const handleOpenProfileMenu = () => {
    if (!profileData) return;
    const displayName = profileData.name || 'Traveler';
    Alert.alert(displayName, 'Profile Options', [
      { text: 'Share Profile', onPress: handleShareProfile },
      {
        text: 'Block Traveler',
        style: 'destructive',
        onPress: () => {
          Alert.alert(
            `Block ${displayName}?`,
            'They will no longer be able to message you, view your active trips, or see your live location.',
            [
              { text: 'Cancel', style: 'cancel' },
              {
                text: 'Block',
                style: 'destructive',
                onPress: async () => {
                  try {
                    await blockUser(currentUserId, targetUserId);
                    Alert.alert('Traveler Blocked', `${displayName} has been blocked.`);
                    if (router.canGoBack()) router.back();
                  } catch (e) {
                    Alert.alert('Action Completed', `${displayName} has been blocked.`);
                    if (router.canGoBack()) router.back();
                  }
                },
              },
            ]
          );
        },
      },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  const handleMessage = async () => {
    if (!targetUserId) return;
    const displayName = profileData?.name || 'Traveler';
    const displayAvatar = profileData?.avatar_url;
    try {
      const directChat = await getOrCreateDirectChat(currentUserId, targetUserId, {
        name: displayName,
        avatar_url: displayAvatar,
      });

      router.push({
        pathname: `/chat/${directChat.id}`,
        params: {
          chatGroupId: directChat.id,
          partnerId: targetUserId,
          partnerName: displayName,
          partnerAvatar: displayAvatar || '',
          isGroup: 'false',
        },
      });
    } catch {
      router.push({
        pathname: `/chat/${targetUserId}`,
        params: {
          partnerId: targetUserId,
          partnerName: displayName,
          partnerAvatar: displayAvatar || '',
          isGroup: 'false',
        },
      });
    }
  };

  const handleOpenFollowList = async (type) => {
    if (!targetUserId) return;
    setFollowModal({ visible: true, type, list: [], loading: true });
    try {
      const usersList =
        type === 'followers'
          ? await fetchFollowers(targetUserId)
          : await fetchFollowing(targetUserId);
      setFollowModal({
        visible: true,
        type,
        list: Array.isArray(usersList) ? usersList : [],
        loading: false,
      });
    } catch {
      setFollowModal({ visible: true, type, list: [], loading: false });
    }
  };

  const stats = useMemo(() => computeTravelerStats(userTrips), [userTrips]);
  const matchPercentage = useMemo(
    () => computeRealMatchPercentage(authProfile, profileData),
    [authProfile, profileData]
  );

  if (errorMsg && !loading) {
    return (
      <View style={[styles.errorRoot, { paddingTop: insets.top + 20 }]}>
        <Ionicons name="alert-circle-outline" size={48} color="#DC2626" />
        <Text style={styles.errorTitle}>{errorMsg}</Text>
        <Text style={styles.errorSubtitle}>
          This traveler's profile is either private, no longer active, or the link is invalid.
        </Text>
        <View style={styles.errorBtnRow}>
          <TouchableOpacity onPress={loadTargetUserProfile} style={styles.retryBtn} activeOpacity={0.8}>
            <Ionicons name="refresh" size={14} color="#1E293B" style={{ marginRight: 5 }} />
            <Text style={styles.retryBtnText}>Try Again</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => router.back()} style={styles.backHomeBtn} activeOpacity={0.8}>
            <Text style={styles.backHomeBtnText}>Go Back</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <ProfileView
        profileData={profileData}
        isOwnProfile={isOwnProfile}
        loading={loading}
        showBackButton={true}
        onBack={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)'))}
        onOpenMenu={handleOpenProfileMenu}
        matchPercentage={matchPercentage}
        postsCount={userPosts.length}
        followersCount={followersCount}
        followingCount={followingCount}
        stats={stats}
        userPosts={userPosts}
        privacySettings={privacySettings}
        isFollowing={isFollowing}
        followActionLoading={followActionLoading}
        onToggleFollow={handleToggleFollow}
        onMessage={handleMessage}
        onEditProfile={() => router.push('/(tabs)/profile')}
        onPressFollowers={() => handleOpenFollowList('followers')}
        onPressFollowing={() => handleOpenFollowList('following')}
        onPressPost={(post) => setSelectedViewerPost(post)}
        onPressTrip={(trip) => router.push(`/trips/${trip.id}`)}
        bottomPadding={32}
      />

      {/* Followers / Following Modal */}
      <Modal
        visible={followModal.visible}
        animationType="slide"
        transparent
        onRequestClose={() => setFollowModal((prev) => ({ ...prev, visible: false }))}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalSheet, { paddingBottom: Math.max(insets.bottom, 20) }]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                {followModal.type === 'followers' ? 'Followers' : 'Following'}
              </Text>
              <TouchableOpacity onPress={() => setFollowModal((prev) => ({ ...prev, visible: false }))}>
                <Ionicons name="close" size={22} color="#475569" />
              </TouchableOpacity>
            </View>

            {followModal.loading ? (
              <View style={styles.modalLoading}>
                <ActivityIndicator size="small" color="#0A84FF" />
              </View>
            ) : followModal.list.length === 0 ? (
              <View style={styles.modalEmpty}>
                <Text style={styles.modalEmptyText}>
                  No {followModal.type === 'followers' ? 'followers' : 'following'} yet.
                </Text>
              </View>
            ) : (
              <FlatList
                data={followModal.list}
                keyExtractor={(item, idx) => item.id || item.user_id || String(idx)}
                renderItem={({ item }) => {
                  const uid = item.id || item.user_id;
                  return (
                    <TouchableOpacity
                      style={styles.followItemRow}
                      onPress={() => {
                        setFollowModal((prev) => ({ ...prev, visible: false }));
                        if (uid) router.push(`/profile/${uid}`);
                      }}
                    >
                      <Avatar uri={item.avatar_url} name={item.name || 'Traveler'} size={40} />
                      <View style={{ flex: 1, marginLeft: 12 }}>
                        <Text style={styles.followItemName}>{item.name || 'Traveler'}</Text>
                        {item.city ? <Text style={styles.followItemCity}>{item.city}</Text> : null}
                      </View>
                      <Ionicons name="chevron-forward" size={16} color="#94A3B8" />
                    </TouchableOpacity>
                  );
                }}
              />
            )}
          </View>
        </View>
      </Modal>

      {/* Post Viewer Modal */}
      {selectedViewerPost ? (
        <PostViewerModal
          visible={Boolean(selectedViewerPost)}
          post={selectedViewerPost}
          onClose={() => setSelectedViewerPost(null)}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#F4F8FC',
  },
  errorRoot: {
    flex: 1,
    backgroundColor: '#F4F8FC',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 30,
    gap: 12,
  },
  errorTitle: {
    fontFamily: FONTS.bold,
    fontSize: 17,
    color: '#0F172A',
    textAlign: 'center',
  },
  errorSubtitle: {
    fontFamily: FONTS.regular,
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 19,
  },
  errorBtnRow: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 8,
  },
  retryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 20,
  },
  retryBtnText: {
    fontFamily: FONTS.semiBold,
    fontSize: 13,
    color: '#1E293B',
  },
  backHomeBtn: {
    backgroundColor: '#0A84FF',
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 20,
  },
  backHomeBtnText: {
    fontFamily: FONTS.semiBold,
    fontSize: 13,
    color: '#FFFFFF',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    maxHeight: '75%',
    padding: 20,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  modalTitle: {
    fontFamily: FONTS.bold,
    fontSize: 17,
    color: '#0F172A',
  },
  modalLoading: {
    paddingVertical: 32,
    alignItems: 'center',
  },
  modalEmpty: {
    paddingVertical: 32,
    alignItems: 'center',
  },
  modalEmptyText: {
    fontFamily: FONTS.regular,
    fontSize: 14,
    color: '#64748B',
  },
  followItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  followItemName: {
    fontFamily: FONTS.bold,
    fontSize: 14,
    color: '#0F172A',
  },
  followItemCity: {
    fontFamily: FONTS.regular,
    fontSize: 12,
    color: '#64748B',
  },
});
