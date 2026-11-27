// ============================================================================
// MAYBEWE PUBLIC USER PROFILE SCREEN (app/profile/[id].jsx)
// Dedicated screen for viewing any user's authentic profile by real user ID.
// Fully distinct profiles for identical names. Real database data only.
// Follow/Unfollow, direct message, posts, stories, trips, and safe back navigation.
// ============================================================================

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Image,
  ImageBackground,
  Dimensions,
  ActivityIndicator,
  Share,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { FONTS, RADII, SHADOWS } from '../../lib/theme';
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
import { fetchUserStories } from '../../lib/stories';
import { getUserTrips } from '../../lib/tripPlanner';
import { getOrCreateDirectChat } from '../../lib/groupChat';
import PostViewerModal from '../../components/PostViewerModal';

const { width: SCREEN_W } = Dimensions.get('window');
const HERO_IMAGE = require('../../assets/images/dest_ladakh.jpg');
const MAYBEWE_LOGO_CHARCOAL = require('../../assets/images/maybewe_horizontal_logo_charcoal.png');

export default function PublicUserProfileScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams();
  const { user, profile: authProfile } = useAuth();

  const currentUserId = user?.id || authProfile?.id;
  const currentUserName = authProfile?.name || user?.user_metadata?.name || 'Explorer';

  // Target user ID from route parameter safely handling string, array, or object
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

      // Strip enclosing quotes, braces, brackets, and @
      strVal = strVal.replace(/^['"{\[@]+|['"}\]]+$/g, '').trim();

      // Reject route template placeholders or literal 'undefined'/'null'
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

  // Profile data states
  const [profileData, setProfileData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  // Social stats & follow states
  const [isFollowing, setIsFollowing] = useState(false);
  const [followActionLoading, setFollowActionLoading] = useState(false);
  const [followersCount, setFollowersCount] = useState(0);
  const [followingCount, setFollowingCount] = useState(0);

  // Content states
  const [activeTab, setActiveTab] = useState('posts'); // 'posts' | 'trips' | 'stories' | 'about'
  const [userPosts, setUserPosts] = useState([]);
  const [userStories, setUserStories] = useState([]);
  const [userTrips, setUserTrips] = useState([]);

  // Post viewer modal state
  const [selectedViewerPost, setSelectedViewerPost] = useState(null);

  // 1. Fetch user data by exact real user ID from database
  const loadTargetUserProfile = useCallback(async () => {
    if (!targetUserId) return;

    setLoading(true);
    setErrorMsg('');

    try {
      // 1. Fetch user profile from DB using real user UUID / handle
      let profile = await getUserProfileById(targetUserId);

      // If initial targetId query did not find user, try secondary parameter fallbacks if present
      if (!profile && params?.username) {
        profile = await getUserProfileById(params.username);
      }
      if (!profile && params?.name) {
        profile = await getUserProfileById(params.name);
      }

      // If viewing own profile and DB query returned null, fallback safely to authenticated profile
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

      // 2. Fetch follow status & counts
      if (currentUserId && currentUserId !== targetUserId) {
        try {
          const following = await getFollowStatus(currentUserId, targetUserId);
          setIsFollowing(Boolean(following));
        } catch {}
      }

      try {
        const counts = await getFollowCounts(targetUserId);
        setFollowersCount(counts?.followersCount ?? 0);
        setFollowingCount(counts?.followingCount ?? 0);
      } catch {}

      // 3. Fetch user posts, stories, and trips safely in parallel
      const [posts, stories, trips] = await Promise.all([
        fetchUserPosts(targetUserId, currentUserId).catch(() => []),
        fetchUserStories(targetUserId).catch(() => []),
        getUserTrips(targetUserId).catch(() => []),
      ]);

      setUserPosts(Array.isArray(posts) ? posts : []);
      setUserStories(Array.isArray(stories) ? stories : []);
      setUserTrips(Array.isArray(trips) ? trips : []);
    } catch (err) {
      console.warn('Error loading public profile:', err);
      setErrorMsg('Could not load traveler profile.');
    } finally {
      setLoading(false);
    }
  }, [targetUserId, currentUserId]);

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

  // 2. Toggle Follow / Unfollow
  const handleToggleFollow = async () => {
    if (!currentUserId) {
      Alert.alert('Sign In Required', 'Please sign in to follow travelers.');
      return;
    }
    if (followActionLoading || !targetUserId) return;

    setFollowActionLoading(true);
    const prevFollowing = isFollowing;
    const prevFollowersCount = followersCount;

    // Optimistic UI update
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
    } catch (err) {
      setIsFollowing(prevFollowing);
      setFollowersCount(prevFollowersCount);
      Alert.alert('Network Error', 'Please check your connection and try again.');
    } finally {
      setFollowActionLoading(false);
    }
  };

  // 3. Share profile link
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

  // 4. Open direct message
  const handleMessage = async () => {
    if (!targetUserId) return;
    try {
      const directChat = await getOrCreateDirectChat(currentUserId, targetUserId, {
        name: profileData?.name || displayName,
        avatar_url: profileData?.avatar_url || displayAvatar,
      });

      router.push({
        pathname: `/chat/${directChat.id}`,
        params: {
          chatGroupId: directChat.id,
          partnerName: profileData?.name || displayName,
          partnerAvatar: profileData?.avatar_url || displayAvatar || '',
          isGroup: 'false',
        },
      });
    } catch (e) {
      console.warn('Error opening direct chat, falling back to direct route:', e);
      router.push({
        pathname: `/chat/${targetUserId}`,
        params: {
          partnerName: profileData?.name || displayName,
          partnerAvatar: profileData?.avatar_url || displayAvatar || '',
          isGroup: 'false',
        },
      });
    }
  };

  // Display fields
  const displayName = profileData?.name || 'Traveler';
  const displayHandle =
    profileData?.handle ||
    `@${displayName.toLowerCase().replace(/\s+/g, '_')}_${targetUserId ? targetUserId.substring(0, 4) : ''}`;
  const displayAvatar = profileData?.avatar_url;
  const displayBio = profileData?.bio;
  const displayCity = profileData?.city;
  const displayState = profileData?.state;
  const displayLocation = displayCity
    ? displayState
      ? `${displayCity}, ${displayState}`
      : displayCity
    : null;

  const isVerified =
    profileData?.verification_status === 'verified' ||
    Boolean(profileData?.is_verified);
  const trustScore = profileData?.trust_score
    ? Number(profileData.trust_score).toFixed(2)
    : null;

  const travelStyles = Array.isArray(profileData?.travel_styles)
    ? profileData.travel_styles
    : [];

  const memberSince = profileData?.created_at
    ? new Date(profileData.created_at).toLocaleDateString('en-US', {
        month: 'short',
        year: 'numeric',
      })
    : null;

  const colWidth = Math.floor((SCREEN_W - 40 - 10) / 2);

  return (
    <View style={styles.root}>
      {/* Background Hero Image */}
      <View style={[styles.heroContainer, { height: insets.top + 260 }]}>
        <ImageBackground
          source={HERO_IMAGE}
          style={StyleSheet.absoluteFillObject}
          imageStyle={styles.heroImage}
          resizeMode="cover"
        >
          <LinearGradient
            colors={[
              'rgba(238, 246, 255, 0.20)',
              'rgba(238, 246, 255, 0.60)',
              'rgba(238, 246, 255, 0.95)',
              '#F4F8FC',
            ]}
            locations={[0, 0.35, 0.75, 1]}
            style={StyleSheet.absoluteFillObject}
          />
        </ImageBackground>
      </View>

      {/* Header Bar with Safe Back Button */}
      <View style={[styles.headerBar, { paddingTop: insets.top + 8 }]}>
        <TouchableOpacity
          onPress={() => router.back()}
          style={styles.circleBtn}
          activeOpacity={0.8}
          accessibilityLabel="Go back"
        >
          <Ionicons name="arrow-back" size={22} color="#1A2B42" />
        </TouchableOpacity>

        <Image source={MAYBEWE_LOGO_CHARCOAL} style={styles.headerLogo} resizeMode="contain" />

        <TouchableOpacity
          onPress={handleShareProfile}
          style={styles.circleBtn}
          activeOpacity={0.8}
          accessibilityLabel="Share profile"
        >
          <Ionicons name="share-social-outline" size={20} color="#1A2B42" />
        </TouchableOpacity>
      </View>

      {/* Body Content */}
      {loading ? (
        <View style={styles.centerLoading}>
          <ActivityIndicator size="large" color="#0A84FF" />
          <Text style={styles.loadingText}>Loading traveler profile...</Text>
        </View>
      ) : errorMsg ? (
        <View style={styles.centerError}>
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
      ) : (
        <ScrollView
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: Math.max(insets.bottom, 24) + 60 },
          ]}
          showsVerticalScrollIndicator={false}
        >
          {/* Profile Hero Section */}
          <View style={styles.profileHeroSection}>
            {/* Avatar */}
            <View style={styles.avatarContainer}>
              <View style={styles.avatarRing}>
                {displayAvatar ? (
                  <Image source={{ uri: displayAvatar }} style={styles.avatarImage} />
                ) : (
                  <View style={styles.avatarInitialsBox}>
                    <Text style={styles.avatarInitialsText}>
                      {displayName.charAt(0).toUpperCase()}
                    </Text>
                  </View>
                )}
              </View>

              {isVerified && (
                <View style={styles.verifiedAvatarBadge}>
                  <Ionicons name="checkmark" size={15} color="#FFFFFF" />
                </View>
              )}
            </View>

            {/* Display Name */}
            <Text style={styles.userNameText}>{displayName}</Text>

            {/* Username / Handle */}
            <Text style={styles.userHandleText}>{displayHandle}</Text>

            {/* Location */}
            {displayLocation && (
              <View style={styles.locationRow}>
                <Ionicons name="location-outline" size={14} color="#5A6E85" style={{ marginRight: 4 }} />
                <Text style={styles.locationText}>{displayLocation}</Text>
              </View>
            )}

            {/* Badges Pill Row */}
            <View style={styles.badgesRow}>
              {trustScore && (
                <View style={styles.badgePill}>
                  <Ionicons name="star" size={13} color="#F59E0B" style={{ marginRight: 5 }} />
                  <Text style={styles.badgePillBold}>{trustScore}</Text>
                  <Text style={styles.badgePillLabel}> Trust Score</Text>
                </View>
              )}

              {trustScore && isVerified && <View style={styles.badgeDivider} />}

              {isVerified && (
                <View style={styles.badgePill}>
                  <Ionicons name="shield-checkmark" size={14} color="#0A84FF" style={{ marginRight: 5 }} />
                  <Text style={styles.badgePillVerified}>Verified Explorer</Text>
                </View>
              )}
            </View>

            {/* Bio */}
            {displayBio ? <Text style={styles.bioText}>{displayBio}</Text> : null}
          </View>

          {/* Statistics Card: Posts | Followers | Following | Trips */}
          <View style={styles.statsCard}>
            <TouchableOpacity style={styles.statCol} onPress={() => setActiveTab('posts')} activeOpacity={0.7}>
              <Text style={styles.statVal}>{userPosts.length}</Text>
              <Text style={styles.statLbl}>Posts</Text>
            </TouchableOpacity>

            <View style={styles.statDivider} />

            <View style={styles.statCol}>
              <Text style={styles.statVal}>{followersCount}</Text>
              <Text style={styles.statLbl}>Followers</Text>
            </View>

            <View style={styles.statDivider} />

            <View style={styles.statCol}>
              <Text style={styles.statVal}>{followingCount}</Text>
              <Text style={styles.statLbl}>Following</Text>
            </View>

            <View style={styles.statDivider} />

            <TouchableOpacity style={styles.statCol} onPress={() => setActiveTab('trips')} activeOpacity={0.7}>
              <Text style={styles.statVal}>{userTrips.length}</Text>
              <Text style={styles.statLbl}>Trips</Text>
            </TouchableOpacity>
          </View>

          {/* Action Buttons: [Follow / Following] (Blue) & [Message] (White) */}
          {!isOwnProfile && (
            <View style={styles.actionButtonsRow}>
              <TouchableOpacity
                style={[styles.primaryActionBtn, isFollowing && styles.followingActionBtn]}
                onPress={handleToggleFollow}
                disabled={followActionLoading}
                activeOpacity={0.85}
              >
                {followActionLoading ? (
                  <ActivityIndicator size="small" color={isFollowing ? '#1A2B42' : '#FFFFFF'} />
                ) : (
                  <>
                    <Ionicons
                      name={isFollowing ? 'checkmark' : 'person-add-outline'}
                      size={16}
                      color={isFollowing ? '#1A2B42' : '#FFFFFF'}
                      style={{ marginRight: 6 }}
                    />
                    <Text style={[styles.primaryActionBtnText, isFollowing && styles.followingActionBtnText]}>
                      {isFollowing ? 'Following' : 'Follow'}
                    </Text>
                  </>
                )}
              </TouchableOpacity>

              <TouchableOpacity style={styles.secondaryActionBtn} onPress={handleMessage} activeOpacity={0.85}>
                <Ionicons name="chatbubble-outline" size={16} color="#1A2B42" style={{ marginRight: 6 }} />
                <Text style={styles.secondaryActionBtnText}>Message</Text>
              </TouchableOpacity>
            </View>
          )}

          {/* Navigation Tabs */}
          <View style={styles.tabsNavRow}>
            {[
              { id: 'posts', label: 'Posts', icon: 'grid-outline' },
              { id: 'trips', label: 'Trips', icon: 'airplane-outline' },
              { id: 'stories', label: 'Stories', icon: 'sparkles-outline' },
              { id: 'about', label: 'About', icon: 'information-circle-outline' },
            ].map((tab) => {
              const active = activeTab === tab.id;
              return (
                <TouchableOpacity
                  key={tab.id}
                  style={[styles.tabButton, active && styles.tabButtonActive]}
                  onPress={() => setActiveTab(tab.id)}
                  activeOpacity={0.8}
                >
                  <Ionicons
                    name={tab.icon}
                    size={15}
                    color={active ? '#0A84FF' : '#5A6E85'}
                    style={{ marginRight: 4 }}
                  />
                  <Text style={[styles.tabButtonText, active && styles.tabButtonTextActive]}>
                    {tab.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* Tab Content */}
          {activeTab === 'posts' && (
            <View style={styles.tabContentContainer}>
              {userPosts.length === 0 ? (
                <View style={styles.tabEmptyBox}>
                  <Ionicons name="images-outline" size={40} color="#CBD5E1" />
                  <Text style={styles.tabEmptyTitle}>No posts yet</Text>
                  <Text style={styles.tabEmptySub}>
                    {displayName} hasn't published any travel posts yet.
                  </Text>
                </View>
              ) : (
                <View style={styles.masonryGridRow}>
                  {userPosts.map((post) => {
                    const mediaList = Array.isArray(post.media) ? post.media : [];
                    const imgUri = mediaList[0]?.url || mediaList[0]?.media_url || post.image_url;
                    return (
                      <TouchableOpacity
                        key={post.id}
                        style={[styles.postGridCard, { width: colWidth }]}
                        activeOpacity={0.88}
                        onPress={() => setSelectedViewerPost(post)}
                      >
                        {imgUri ? (
                          <Image source={{ uri: imgUri }} style={styles.postGridImg} resizeMode="cover" />
                        ) : (
                          <View style={styles.postGridFallback}>
                            <Ionicons name="image-outline" size={24} color="#94A3B8" />
                          </View>
                        )}
                        <View style={styles.postBottomOverlay}>
                          <Text style={styles.postDestText} numberOfLines={1}>
                            {post.destination || 'India'}
                          </Text>
                        </View>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              )}
            </View>
          )}

          {activeTab === 'trips' && (
            <View style={styles.tabContentContainer}>
              {userTrips.length === 0 ? (
                <View style={styles.tabEmptyBox}>
                  <Ionicons name="airplane-outline" size={40} color="#CBD5E1" />
                  <Text style={styles.tabEmptyTitle}>No public trips</Text>
                  <Text style={styles.tabEmptySub}>
                    {displayName} has not planned or published public trips.
                  </Text>
                </View>
              ) : (
                <View style={{ gap: 12 }}>
                  {userTrips.map((trip) => (
                    <View key={trip.id} style={styles.tripCard}>
                      <View style={styles.tripHeader}>
                        <Ionicons name="location" size={16} color="#0A84FF" />
                        <Text style={styles.tripDestName}>{trip.destination || trip.title}</Text>
                      </View>
                      <Text style={styles.tripDates}>
                        {trip.start_date || 'Flexible Date'} • {trip.duration_days || 3} days
                      </Text>
                    </View>
                  ))}
                </View>
              )}
            </View>
          )}

          {activeTab === 'stories' && (
            <View style={styles.tabContentContainer}>
              {userStories.length === 0 ? (
                <View style={styles.tabEmptyBox}>
                  <Ionicons name="sparkles-outline" size={40} color="#CBD5E1" />
                  <Text style={styles.tabEmptyTitle}>No active stories</Text>
                  <Text style={styles.tabEmptySub}>
                    Stories disappear after 24 hours. Check back later!
                  </Text>
                </View>
              ) : (
                <View style={styles.storiesWrap}>
                  {userStories.map((story) => (
                    <View key={story.id} style={styles.storyCard}>
                      <Image source={{ uri: story.media_url }} style={styles.storyImg} />
                      <Text style={styles.storyCaption} numberOfLines={1}>
                        {story.caption || 'Story'}
                      </Text>
                    </View>
                  ))}
                </View>
              )}
            </View>
          )}

          {activeTab === 'about' && (
            <View style={styles.aboutContainer}>
              {displayBio ? (
                <View style={styles.aboutSection}>
                  <Text style={styles.aboutSectionHeading}>Bio</Text>
                  <Text style={styles.aboutText}>{displayBio}</Text>
                </View>
              ) : null}

              {travelStyles.length > 0 && (
                <View style={styles.aboutSection}>
                  <Text style={styles.aboutSectionHeading}>Travel Styles</Text>
                  <View style={styles.chipWrap}>
                    {travelStyles.map((style) => (
                      <View key={style} style={styles.aboutChip}>
                        <Text style={styles.aboutChipText}>{style}</Text>
                      </View>
                    ))}
                  </View>
                </View>
              )}

              {memberSince && (
                <View style={styles.aboutSection}>
                  <Text style={styles.aboutSectionHeading}>Member Since</Text>
                  <Text style={styles.aboutText}>{memberSince}</Text>
                </View>
              )}
            </View>
          )}
        </ScrollView>
      )}

      {/* Post Viewer Modal */}
      {selectedViewerPost && (
        <PostViewerModal
          visible={Boolean(selectedViewerPost)}
          post={selectedViewerPost}
          onClose={() => setSelectedViewerPost(null)}
          currentUser={user ? { ...authProfile, id: user.id } : authProfile}
          currentUserId={currentUserId}
          currentUserName={currentUserName}
          currentUserAvatar={authProfile?.avatar_url}
          onPostUpdated={(updatedPost) => {
            setSelectedViewerPost(updatedPost);
            setUserPosts((prev) =>
              prev.map((p) => (p.id === updatedPost.id ? { ...p, ...updatedPost } : p))
            );
          }}
          onPostDeleted={(deletedId) => {
            setUserPosts((prev) => prev.filter((p) => p.id !== deletedId));
            setSelectedViewerPost(null);
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#F4F8FC',
  },
  heroContainer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
  heroImage: {
    opacity: 0.85,
  },
  headerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 12,
    zIndex: 10,
  },
  circleBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 3,
    elevation: 2,
  },
  headerLogo: {
    height: 22,
    width: 105,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 16,
  },
  centerLoading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 100,
    gap: 12,
  },
  loadingText: {
    fontFamily: FONTS.medium,
    fontSize: 14,
    color: '#64748B',
  },
  centerError: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 80,
    paddingHorizontal: 30,
    gap: 12,
  },
  errorTitle: {
    fontFamily: FONTS.bold,
    fontSize: 16,
    color: '#0F172A',
    textAlign: 'center',
  },
  errorSubtitle: {
    fontFamily: FONTS.regular,
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 18,
    marginTop: -4,
  },
  errorBtnRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 8,
  },
  retryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F1F5F9',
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
  profileHeroSection: {
    alignItems: 'center',
    marginBottom: 20,
  },
  avatarContainer: {
    position: 'relative',
    marginBottom: 12,
  },
  avatarRing: {
    width: 96,
    height: 96,
    borderRadius: 48,
    borderWidth: 3,
    borderColor: '#D4AF37', // Gold ring
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
    overflow: 'hidden',
  },
  avatarImage: {
    width: 90,
    height: 90,
    borderRadius: 45,
  },
  avatarInitialsBox: {
    width: 90,
    height: 90,
    borderRadius: 45,
    backgroundColor: '#E0F2FE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitialsText: {
    fontFamily: FONTS.bold,
    fontSize: 34,
    color: '#0A84FF',
  },
  verifiedAvatarBadge: {
    position: 'absolute',
    bottom: 2,
    right: 2,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#0A84FF',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  userNameText: {
    fontFamily: FONTS.bold,
    fontSize: 22,
    color: '#0F172A',
    fontWeight: '700',
    textAlign: 'center',
  },
  userHandleText: {
    fontFamily: FONTS.medium,
    fontSize: 14,
    color: '#5A6E85',
    marginTop: 2,
    marginBottom: 4,
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 2,
  },
  locationText: {
    fontFamily: FONTS.regular,
    fontSize: 13,
    color: '#5A6E85',
  },
  badgesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginTop: 10,
    gap: 8,
  },
  badgePill: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  badgePillBold: {
    fontFamily: FONTS.bold,
    fontSize: 12,
    color: '#0F172A',
    fontWeight: '700',
  },
  badgePillLabel: {
    fontFamily: FONTS.regular,
    fontSize: 12,
    color: '#64748B',
  },
  badgePillVerified: {
    fontFamily: FONTS.semiBold,
    fontSize: 12,
    color: '#0A84FF',
  },
  badgeDivider: {
    width: 1,
    height: 14,
    backgroundColor: '#CBD5E1',
  },
  bioText: {
    fontFamily: FONTS.regular,
    fontSize: 13.5,
    color: '#334155',
    textAlign: 'center',
    marginTop: 12,
    lineHeight: 19,
    paddingHorizontal: 16,
  },
  statsCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    paddingVertical: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 2,
  },
  statCol: {
    flex: 1,
    alignItems: 'center',
  },
  statVal: {
    fontFamily: FONTS.bold,
    fontSize: 18,
    color: '#0F172A',
    fontWeight: '700',
  },
  statLbl: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  statDivider: {
    width: 1,
    height: 24,
    backgroundColor: '#F1F5F9',
  },
  actionButtonsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 20,
  },
  primaryActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#0A84FF',
    paddingVertical: 12,
    borderRadius: RADII.full,
    shadowColor: '#0A84FF',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 5,
    elevation: 3,
  },
  followingActionBtn: {
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    shadowOpacity: 0,
    elevation: 0,
  },
  primaryActionBtnText: {
    fontFamily: FONTS.bold,
    fontSize: 14,
    color: '#FFFFFF',
    fontWeight: '700',
  },
  followingActionBtnText: {
    color: '#1A2B42',
  },
  secondaryActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    paddingVertical: 12,
    borderRadius: RADII.full,
  },
  secondaryActionBtnText: {
    fontFamily: FONTS.semiBold,
    fontSize: 14,
    color: '#1A2B42',
  },
  tabsNavRow: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 4,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 16,
  },
  tabButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    borderRadius: 10,
  },
  tabButtonActive: {
    backgroundColor: '#F0F9FF',
  },
  tabButtonText: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: '#5A6E85',
  },
  tabButtonTextActive: {
    fontFamily: FONTS.bold,
    color: '#0A84FF',
  },
  tabContentContainer: {
    minHeight: 180,
  },
  tabEmptyBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 36,
    gap: 8,
  },
  tabEmptyTitle: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: '#0F172A',
  },
  tabEmptySub: {
    fontFamily: FONTS.regular,
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
    maxWidth: 240,
  },
  masonryGridRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  postGridCard: {
    height: 180,
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: '#E2E8F0',
  },
  postGridImg: {
    width: '100%',
    height: '100%',
  },
  postGridFallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  postBottomOverlay: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  postDestText: {
    fontFamily: FONTS.medium,
    fontSize: 11,
    color: '#FFFFFF',
  },
  tripCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  tripHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
  },
  tripDestName: {
    fontFamily: FONTS.bold,
    fontSize: 14,
    color: '#0F172A',
  },
  tripDates: {
    fontFamily: FONTS.regular,
    fontSize: 12,
    color: '#64748B',
  },
  storiesWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  storyCard: {
    width: 90,
    height: 130,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: '#E2E8F0',
  },
  storyImg: {
    width: '100%',
    height: '100%',
  },
  storyCaption: {
    position: 'absolute',
    bottom: 4,
    left: 4,
    right: 4,
    fontSize: 10,
    color: '#FFFFFF',
    fontFamily: FONTS.medium,
  },
  aboutContainer: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 16,
  },
  aboutSection: {
    gap: 6,
  },
  aboutSectionHeading: {
    fontFamily: FONTS.bold,
    fontSize: 13,
    color: '#0F172A',
  },
  aboutText: {
    fontFamily: FONTS.regular,
    fontSize: 13,
    color: '#475569',
    lineHeight: 18,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  aboutChip: {
    backgroundColor: '#F0F9FF',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#BAE6FD',
  },
  aboutChipText: {
    fontFamily: FONTS.medium,
    fontSize: 11,
    color: '#0A84FF',
  },
});
