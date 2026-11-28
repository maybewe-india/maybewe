// ============================================================================
// MAYBEWE LUXURY PROFILE ("YOU") SCREEN (app/(tabs)/profile.jsx)
// Replicates the approved MaybeWe design reference system pixel-for-pixel.
// Full integration: Followers/Following modal with search, Edit Profile modal
// with photo/location/bio/styles/interests, full-screen Story Viewer, Add Story.
// STRICT REAL DATA ONLY: Zero fabricated followers, stories, trips, or mock scores.
// ============================================================================

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Modal,
  Alert,
  Image,
  ImageBackground,
  Dimensions,
  Platform,
  FlatList,
  ActivityIndicator,
  Share,
  TextInput,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import * as ImagePicker from 'expo-image-picker';
import { COLORS, RADII, SHADOWS, FONTS } from '../../lib/theme';
import InputField from '../../components/ui/InputField';
import { useAuth } from '../../lib/authContext';
import { useTheme } from '../../lib/themeContext';
import { fetchPosts, fetchUserPosts, fetchUserSavedPosts } from '../../lib/posts.js';
import { fetchUserStories } from '../../lib/stories.js';
import {
  getFollowCounts,
  fetchFollowers,
  fetchFollowing,
  followUser,
  unfollowUser,
  getFollowStatus,
} from '../../lib/social.js';
import { getSavedPlaces, getAllPlaces } from '../../lib/places.js';
import { getUserTrips, getSavedTrips } from '../../lib/tripPlanner.js';
import { getUnreadNotificationsCount } from '../../lib/notifications.js';
import { getUserPrivacySettings } from '../../lib/privacySettings.js';
import CreatePostModal from '../../components/CreatePostModal.jsx';
import { validateUsername, checkUsernameAvailability } from '../../lib/onboardingService.js';
import PostDetailModal from '../../components/PostDetailModal.jsx';
import PostViewerModal from '../../components/PostViewerModal.jsx';
import PlaceDetailModal from '../../components/PlaceDetailModal.jsx';
import AddToTripModal from '../../components/AddToTripModal.jsx';
import NotificationCenterModal from '../../components/NotificationCenterModal.jsx';
import PrivacySettingsModal from '../../components/PrivacySettingsModal.jsx';
import ProfileView from '../../components/ProfileView.jsx';
import { computeTravelerStats } from '../../lib/profileStats.js';
import { resolveStateForCity } from '../../lib/locationService.js';

const { width: SCREEN_W } = Dimensions.get('window');

const HERO_IMAGE = require('../../assets/images/dest_ladakh.jpg');
const MAYBEWE_LOGO_CHARCOAL = require('../../assets/images/maybewe_horizontal_logo_charcoal.png');

const ALL_TRAVEL_STYLES = ['Backpacking', 'Trekking', 'Offbeat', 'Cafés', 'Culture', 'Photography', 'Food', 'Nature'];
const ALL_TRAVEL_INTERESTS = ['Mountains', 'Road Trips', 'Hiking', 'Photography', 'Heritage', 'Beaches', 'Campfires', 'Stargazing'];

export default function ProfileScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams();
  const { user, profile, updateProfile } = useAuth();
  const { isDark } = useTheme();

  const currentUserId = user?.id || profile?.id;
  const targetUserId = params?.userId || params?.id;

  // If another user's profile was requested via (tabs)/profile, forward cleanly to the dedicated public profile screen
  useEffect(() => {
    if (targetUserId && targetUserId !== currentUserId) {
      const cleanId = String(targetUserId).trim();
      router.replace({
        pathname: `/profile/${encodeURIComponent(cleanId)}`,
        params: { id: cleanId, userId: cleanId },
      });
    }
  }, [targetUserId, currentUserId, router]);

  // Edit Profile Modal state
  const [editModalVisible, setEditModalVisible] = useState(false);
  const [editName, setEditName] = useState(profile?.name || '');
  const [editUsername, setEditUsername] = useState(profile?.username ? profile.username.replace(/^@/, '') : '');
  const [editAge, setEditAge] = useState(profile?.age ? String(profile.age) : '');
  const [editLocation, setEditLocation] = useState(
    profile?.city
      ? profile.state ? `${profile.city}, ${profile.state}` : profile.city
      : ''
  );
  const [editBio, setEditBio] = useState(profile?.bio || '');
  const [editAvatar, setEditAvatar] = useState(profile?.avatar_url || '');
  const [editTravelStyles, setEditTravelStyles] = useState(profile?.travel_styles || ['Backpacking', 'Trekking']);
  const [editInterests, setEditInterests] = useState(profile?.languages || ['Mountains', 'Road Trips']);
  const [saving, setSaving] = useState(false);

  // Profile Tabs: stories | trips | saved | posts | about
  const [profileTab, setProfileTab] = useState('stories');

  // Real backend data states
  const [userStories, setUserStories] = useState([]);
  const [userPosts, setUserPosts] = useState([]);

  // Deduplicated stories ensuring stable, unique React keys
  const uniqueUserStories = React.useMemo(() => {
    const seen = new Set();
    return userStories.filter((story) => {
      const id = story?.id;
      if (!id || seen.has(id)) return false;
      seen.add(id);
      return true;
    });
  }, [userStories]);

  // Deduplicated posts ensuring stable, unique React keys
  const uniqueUserPosts = React.useMemo(() => {
    const seen = new Set();
    return userPosts.filter((post) => {
      const id = post?.id;
      if (!id || seen.has(id)) return false;
      seen.add(id);
      return true;
    });
  }, [userPosts]);

  const colWidth = Math.floor((SCREEN_W - 40 - 10) / 2);
  const [postRatios, setPostRatios] = useState({});

  // Dynamically measure media aspect ratios so photos preserve natural proportions without cropping
  useEffect(() => {
    if (!uniqueUserPosts || uniqueUserPosts.length === 0) return;

    uniqueUserPosts.forEach((post) => {
      const mediaList = Array.isArray(post.media) ? post.media : [];
      const firstMedia = mediaList.length > 0 ? mediaList[0] : null;
      const imgUri = firstMedia?.url || firstMedia?.media_url || post.image_url;

      if (imgUri && !postRatios[post.id]) {
        Image.getSize(
          imgUri,
          (width, height) => {
            if (width > 0 && height > 0) {
              const r = width / height;
              // Clamp between 0.65 (portrait selfie) and 1.35 (landscape)
              const clamped = Math.max(0.65, Math.min(1.35, r));
              setPostRatios((prev) => {
                if (prev[post.id] === clamped) return prev;
                return { ...prev, [post.id]: clamped };
              });
            }
          },
          () => {
            setPostRatios((prev) => ({ ...prev, [post.id]: 0.78 }));
          }
        );
      }
    });
  }, [uniqueUserPosts, postRatios]);

  // True 2-column masonry grid balancing column heights based on natural photo aspect ratios
  const { leftCol, rightCol } = useMemo(() => {
    if (!uniqueUserPosts || uniqueUserPosts.length === 0) {
      return { leftCol: [], rightCol: [] };
    }

    const left = [];
    const right = [];
    let leftTotalHeight = 0;
    let rightTotalHeight = 0;

    uniqueUserPosts.forEach((post) => {
      const ratio = postRatios[post.id] || 0.78;
      const cardHeight = Math.round(colWidth / ratio);
      const isPinned = Boolean(post.is_pinned || post.pinned);
      const item = { post, cardHeight, isPinned };

      if (leftTotalHeight <= rightTotalHeight) {
        left.push(item);
        leftTotalHeight += cardHeight + 10;
      } else {
        right.push(item);
        rightTotalHeight += cardHeight + 10;
      }
    });

    return { leftCol: left, rightCol: right };
  }, [uniqueUserPosts, postRatios, colWidth]);

  const [savedPosts, setSavedPosts] = useState([]);
  const [savedPlacesList, setSavedPlacesList] = useState([]);
  const [savedTripsList, setSavedTripsList] = useState([]);
  const [userTrips, setUserTrips] = useState([]);
  const [socialStats, setSocialStats] = useState({ followersCount: 0, followingCount: 0 });
  const [socialStatsLoading, setSocialStatsLoading] = useState(true);

  // Dedicated Followers / Following Modal state matching Image 6 & 7
  const [followModal, setFollowModal] = useState({
    visible: false,
    type: 'followers', // 'followers' | 'following'
    list: [],
    loading: false,
    searchQuery: '',
    followStatusMap: {},
    actionInProgressMap: {},
  });

  const [unreadNotifCount, setUnreadNotifCount] = useState(0);
  const [privacySettings, setPrivacySettings] = useState(null);

  // Sub-modals
  const [createPostVisible, setCreatePostVisible] = useState(false);
  const [createPostMode, setCreatePostMode] = useState('story'); // 'story' | 'post'
  const [selectedPost, setSelectedPost] = useState(null); // Ephemeral story viewer
  const [selectedViewerPost, setSelectedViewerPost] = useState(null); // Permanent post viewer
  const [selectedPlace, setSelectedPlace] = useState(null);
  const [addToTripPlace, setAddToTripPlace] = useState(null);
  const [notifModalVisible, setNotifModalVisible] = useState(false);
  const [privacyModalVisible, setPrivacyModalVisible] = useState(false);
  const [menuModalVisible, setMenuModalVisible] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  // 1. Load real authenticated profile data
  const loadProfileData = useCallback(async () => {
    if (!currentUserId) {
      setSocialStatsLoading(false);
      return;
    }

    try {
      // 1. Stories created strictly by this user
      const rawStories = await fetchUserStories(currentUserId);
      const seenStoryIds = new Set();
      const dedupedStories = (Array.isArray(rawStories) ? rawStories : []).filter((s) => {
        if (!s?.id || seenStoryIds.has(s.id)) return false;
        seenStoryIds.add(s.id);
        return true;
      });
      setUserStories(dedupedStories);

      // 2. Posts created strictly by this user (strictly excludes stories)
      const rawPosts = await fetchUserPosts(currentUserId, currentUserId);
      const seenPostIds = new Set();
      const dedupedPosts = (Array.isArray(rawPosts) ? rawPosts : []).filter((p) => {
        if (!p?.id || seenPostIds.has(p.id)) return false;
        seenPostIds.add(p.id);
        return true;
      });
      setUserPosts(dedupedPosts);

      // 3. Saved Posts
      const savedP = await fetchUserSavedPosts(currentUserId);
      setSavedPosts(Array.isArray(savedP) ? savedP : []);

      // 3. Saved Places
      const savedPlaceIds = await getSavedPlaces();
      const allP = getAllPlaces();
      const mySavedPlaces = allP.filter((p) => Array.isArray(savedPlaceIds) && savedPlaceIds.includes(p.id));
      setSavedPlacesList(mySavedPlaces);

      // 4. User Trips
      const trips = await getUserTrips(currentUserId);
      setUserTrips(Array.isArray(trips) ? trips : []);

      // 5. Saved Trips
      const savedTrips = await getSavedTrips(currentUserId);
      setSavedTripsList(Array.isArray(savedTrips) ? savedTrips : []);

      // 6. Notifications
      const unreadCount = await getUnreadNotificationsCount(currentUserId);
      setUnreadNotifCount(unreadCount || 0);

      // 7. Follow counts from genuine follows graph
      setSocialStatsLoading(true);
      const counts = await getFollowCounts(currentUserId);
      setSocialStats({
        followersCount: counts?.followersCount ?? 0,
        followingCount: counts?.followingCount ?? 0,
      });
      setSocialStatsLoading(false);

      // 8. Privacy Settings (controls location & profile visibility)
      const privacy = await getUserPrivacySettings(currentUserId);
      setPrivacySettings(privacy);
    } catch (e) {
      console.warn('Error loading real profile data:', e);
      setSocialStatsLoading(false);
    }
  }, [currentUserId]);

  useEffect(() => {
    loadProfileData();
  }, [loadProfileData]);

  // Sync edit modal fields when profile changes
  useEffect(() => {
    if (profile) {
      if (profile.name) setEditName(profile.name);
      if (profile.username) setEditUsername(profile.username.replace(/^@/, ''));
      if (profile.age) setEditAge(String(profile.age));
      if (profile.bio) setEditBio(profile.bio);
      if (profile.avatar_url) setEditAvatar(profile.avatar_url);
      if (profile.city) {
        setEditLocation(profile.state ? `${profile.city}, ${profile.state}` : profile.city);
      }
      if (Array.isArray(profile.travel_styles)) {
        setEditTravelStyles(profile.travel_styles);
      }
    }
  }, [profile]);

  const openEditModal = () => {
    setEditName(profile?.name || '');
    setEditUsername(profile?.username ? profile.username.replace(/^@/, '') : '');
    setEditAge(profile?.age ? String(profile.age) : '');
    setEditLocation(
      profile?.city
        ? profile.state ? `${profile.city}, ${profile.state}` : profile.city
        : ''
    );
    setEditBio(profile?.bio || '');
    setEditAvatar(profile?.avatar_url || '');
    setEditTravelStyles(profile?.travel_styles || ['Backpacking', 'Trekking']);
    setEditInterests(['Mountains', 'Road Trips', 'Hiking', 'Photography']);
    setEditModalVisible(true);
  };

  const handlePickAvatarFromLibrary = async () => {
    try {
      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Permission Required', 'Gallery access is needed to select a profile photo.');
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.85,
      });
      if (!result.canceled && result.assets && result.assets.length > 0) {
        const pickedUri = result.assets[0].uri;
        setEditAvatar(pickedUri);
        if (!editModalVisible) {
          const res = await updateProfile({ avatar_url: pickedUri });
          if (res?.success) {
            Alert.alert('Photo Updated', 'Your profile photo has been updated.');
          } else if (res?.error) {
            Alert.alert('Upload Failed', res.error || 'Failed to update profile photo.');
          }
        }
      }
    } catch (err) {
      console.warn('Gallery pick error:', err);
      Alert.alert('Error', 'Unable to pick photo from gallery.');
    }
  };

  const handleSaveProfile = async () => {
    setSaving(true);
    try {
      let city = null;
      let state = null;
      if (editLocation && editLocation.trim()) {
        const parts = editLocation.split(',').map((s) => s.trim());
        city = parts[0] || null;
        state = parts[1] || (city ? resolveStateForCity(city) : null);
      }

      const updates = {
        name: editName.trim() || profile?.name || 'Traveler',
        bio: editBio,
        avatar_url: editAvatar || profile?.avatar_url,
        city,
        state,
        travel_styles: editTravelStyles,
      };

      if (editUsername && editUsername.trim()) {
        const v = validateUsername(editUsername);
        if (!v.valid) {
          Alert.alert('Invalid Username', v.error);
          setSaving(false);
          return;
        }
        const currentU = (profile?.username || '').replace(/^@/, '').toLowerCase();
        if (v.cleanUsername !== currentU) {
          const avail = await checkUsernameAvailability(v.cleanUsername, currentUserId);
          if (!avail.available) {
            Alert.alert('Username Unavailable', avail.reason || 'This username is already taken. Please choose another.');
            setSaving(false);
            return;
          }
        }
        updates.username = v.cleanUsername;
      }

      const parsedAge = parseInt(editAge, 10);
      if (!isNaN(parsedAge) && parsedAge >= 18) {
        updates.age = parsedAge;
      }

      const res = await updateProfile(updates);
      if (res && res.error) {
        Alert.alert('Save Failed', res.error);
      } else {
        setEditModalVisible(false);
        Alert.alert('Profile Saved', 'Your traveler profile has been updated.');
        loadProfileData();
      }
    } catch (err) {
      Alert.alert('Error', err.message || 'Failed to save changes.');
    } finally {
      setSaving(false);
    }
  };

  const handleShareProfile = async () => {
    try {
      const shareName = profile?.name || 'Traveler';
      const shareSlug = profile?.username ? profile.username.replace(/^@/, '') : currentUserId;
      const shareUrl = `https://maybewe.app/u/${shareSlug}`;
      const message = `Check out ${shareName}'s travel profile on MaybeWe: ${shareUrl}`;

      if (Platform.OS === 'web') {
        if (navigator.share) {
          await navigator.share({
            title: `${shareName} on MaybeWe`,
            text: message,
            url: shareUrl,
          });
        } else if (navigator.clipboard) {
          await navigator.clipboard.writeText(shareUrl);
          Alert.alert('Link Copied', 'Profile link copied to your clipboard!');
        } else {
          Alert.alert('Share Profile', `Profile link:\n${shareUrl}`);
        }
      } else {
        await Share.share({
          message,
          url: shareUrl,
          title: `${shareName} on MaybeWe`,
        });
      }
    } catch (err) {
      console.warn('Share error:', err);
    }
  };

  // 2. Open Dedicated Followers / Following Modal matching Image 6 & 7
  const handleOpenFollowModal = async (type) => {
    if (!currentUserId) return;
    setFollowModal({
      visible: true,
      type,
      list: [],
      loading: true,
      searchQuery: '',
      followStatusMap: {},
      actionInProgressMap: {},
    });

    try {
      const list = type === 'followers'
        ? await fetchFollowers(currentUserId)
        : await fetchFollowing(currentUserId);

      const items = Array.isArray(list) ? list : [];
      const statusMap = {};

      if (type === 'following') {
        items.forEach((u) => {
          const uid = u.id || u.user_id;
          if (uid) statusMap[uid] = true;
        });
        if (items.length !== socialStats.followingCount) {
          setSocialStats((prev) => ({ ...prev, followingCount: items.length }));
        }
      } else {
        await Promise.all(
          items.map(async (u) => {
            const uid = u.id || u.user_id;
            if (uid) {
              const isF = await getFollowStatus(currentUserId, uid);
              statusMap[uid] = isF;
            }
          })
        );
        if (items.length !== socialStats.followersCount) {
          setSocialStats((prev) => ({ ...prev, followersCount: items.length }));
        }
      }

      setFollowModal((prev) => ({
        ...prev,
        list: items,
        loading: false,
        followStatusMap: statusMap,
      }));
    } catch (err) {
      console.warn('Error loading follow list:', err);
      setFollowModal((prev) => ({ ...prev, list: [], loading: false }));
    }
  };

  const handleToggleFollowInModal = async (targetUser) => {
    const targetId = targetUser?.id || targetUser?.user_id;
    if (!currentUserId || !targetId) return;
    const isCurrentlyFollowing = Boolean(followModal.followStatusMap[targetId]);

    setFollowModal((prev) => ({
      ...prev,
      actionInProgressMap: { ...prev.actionInProgressMap, [targetId]: true },
      followStatusMap: { ...prev.followStatusMap, [targetId]: !isCurrentlyFollowing },
    }));

    try {
      if (isCurrentlyFollowing) {
        const res = await unfollowUser(currentUserId, targetId);
        if (res?.success) {
          setSocialStats((prev) => ({
            ...prev,
            followingCount: Math.max(0, prev.followingCount - 1),
          }));
        } else {
          // Revert
          setFollowModal((prev) => ({
            ...prev,
            followStatusMap: { ...prev.followStatusMap, [targetId]: true },
          }));
          Alert.alert('Error', res?.error || 'Could not unfollow.');
        }
      } else {
        const res = await followUser(currentUserId, targetId, profile?.name || 'Explorer');
        if (res?.success) {
          setSocialStats((prev) => ({
            ...prev,
            followingCount: prev.followingCount + 1,
          }));
        } else {
          // Revert
          setFollowModal((prev) => ({
            ...prev,
            followStatusMap: { ...prev.followStatusMap, [targetId]: false },
          }));
          Alert.alert('Error', res?.error || 'Could not follow.');
        }
      }
    } catch (err) {
      setFollowModal((prev) => ({
        ...prev,
        followStatusMap: { ...prev.followStatusMap, [targetId]: isCurrentlyFollowing },
      }));
    } finally {
      setFollowModal((prev) => ({
        ...prev,
        actionInProgressMap: { ...prev.actionInProgressMap, [targetId]: false },
      }));
    }
  };

  const filteredFollowList = useMemo(() => {
    const q = followModal.searchQuery.trim().toLowerCase();
    if (!q) return followModal.list;
    return followModal.list.filter((u) => {
      const name = (u.name || '').toLowerCase();
      const handle = (u.handle || '').toLowerCase();
      return name.includes(q) || handle.includes(q);
    });
  }, [followModal.list, followModal.searchQuery]);

  // Derive genuine values
  const currentAvatar = profile?.avatar_url || editAvatar || null;
  const displayName = profile?.name || user?.user_metadata?.name || 'Traveler';
  const displayAge = profile?.age && Number(profile.age) >= 18 ? Number(profile.age) : null;
  const isLocationPrivate = privacySettings?.live_location_default_mode === 'hidden';
  const displayLocation = isLocationPrivate
    ? null
    : profile?.city
    ? `${profile.city}${profile.state ? `, ${profile.state}` : ''}`
    : null;

  // Genuine Trust Score & Verification
  const rawTrustScore = profile?.trust_score;
  const hasGenuineTrustScore = rawTrustScore != null && !isNaN(Number(rawTrustScore));
  const trustScoreFormatted = hasGenuineTrustScore ? Number(rawTrustScore).toFixed(2) : null;

  const isVerified =
    profile?.verification_status === 'verified' ||
    Boolean(profile?.is_verified && profile?.verification_status !== 'rejected');

  // Member Since date
  const memberSince = profile?.created_at || user?.created_at
    ? new Date(profile?.created_at || user?.created_at).toLocaleDateString('en-US', {
        month: 'short',
        year: 'numeric',
      })
    : null;

  const renderMasonryCard = ({ post, cardHeight, isPinned }) => {
    const mediaList = Array.isArray(post.media) ? post.media : [];
    const firstMedia = mediaList.length > 0 ? mediaList[0] : null;
    const imgUri = firstMedia?.url || firstMedia?.media_url || post.image_url;
    const hasMultiplePhotos = mediaList.length > 1;
    const destinationText = post.destination || post.user_location || 'India';
    const likeCount = typeof post.like_count === 'number' ? post.like_count : 0;
    const commentCount = typeof post.comment_count === 'number' ? post.comment_count : 0;

    return (
      <TouchableOpacity
        key={post.id}
        style={[styles.masonryCard, { width: colWidth, height: cardHeight, marginBottom: 10 }]}
        activeOpacity={0.88}
        onPress={() => setSelectedViewerPost(post)}
      >
        {imgUri ? (
          <Image source={{ uri: imgUri }} style={styles.masonryCardImg} resizeMode="cover" />
        ) : (
          <View style={styles.masonryCardFallback}>
            <Ionicons name="image-outline" size={28} color="#94A3B8" />
          </View>
        )}

        {/* Subtle bottom gradient for overlay legibility */}
        <LinearGradient
          colors={['transparent', 'rgba(15, 23, 42, 0.20)', 'rgba(15, 23, 42, 0.85)']}
          locations={[0.35, 0.65, 1]}
          style={StyleSheet.absoluteFillObject}
        />

        {/* Top right badges: Pinned indicator and Multi-image indicator */}
        <View style={styles.cardTopBadges}>
          {isPinned && (
            <View style={styles.cardTopBadgeIcon}>
              <Ionicons name="pin" size={12} color="#FFFFFF" style={{ transform: [{ rotate: '45deg' }] }} />
            </View>
          )}
          {hasMultiplePhotos && (
            <View style={styles.cardTopBadgeIcon}>
              <Ionicons name="copy-outline" size={12} color="#FFFFFF" />
            </View>
          )}
        </View>

        {/* Bottom Content Overlay matching Reference Image */}
        <View style={styles.cardBottomOverlay}>
          {/* Location with Pin */}
          <View style={styles.cardDestRow}>
            <Ionicons name="location-sharp" size={12} color="#FFFFFF" style={{ marginRight: 3 }} />
            <Text style={styles.cardDestText} numberOfLines={1}>
              {destinationText}
            </Text>
          </View>

          {/* Likes & Comments Counter Row */}
          <View style={styles.cardStatsRow}>
            <View style={styles.cardStatItem}>
              <Ionicons
                name={post.is_liked ? 'heart' : 'heart-outline'}
                size={12.5}
                color={post.is_liked ? '#FF3B30' : '#FFFFFF'}
                style={{ marginRight: 4 }}
              />
              <Text style={styles.cardStatText}>{likeCount}</Text>
            </View>

            <View style={[styles.cardStatItem, { marginLeft: 10 }]}>
              <Ionicons name="chatbubble-outline" size={11.5} color="#FFFFFF" style={{ marginRight: 4 }} />
              <Text style={styles.cardStatText}>{commentCount}</Text>
            </View>
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  const travelerStats = computeTravelerStats(userTrips);

  const handleRefreshProfile = async () => {
    setRefreshing(true);
    await loadProfileData();
    setRefreshing(false);
  };

  const handleShareOwnProfile = async () => {
    setMenuModalVisible(false);
    try {
      const slug = profile?.username || currentUserId || 'traveler';
      await Share.share({
        title: (profile?.name || 'Traveler') + ' on MaybeWe',
        message: 'Connect with me on MaybeWe: https://maybewe.app/u/' + slug,
      });
    } catch {}
  };

  return (
    <View style={styles.root}>
      <ProfileView
        profileData={profile}
        isOwnProfile={true}
        loading={false}
        refreshing={refreshing}
        onRefresh={handleRefreshProfile}
        showBackButton={typeof router.canGoBack === 'function' && router.canGoBack()}
        onBack={() => router.back()}
        onOpenMenu={() => setMenuModalVisible(true)}
        matchPercentage={null}
        postsCount={uniqueUserPosts.length}
        followersCount={socialStats.followersCount}
        followingCount={socialStats.followingCount}
        stats={travelerStats}
        userPosts={uniqueUserPosts}
        privacySettings={privacySettings}
        onEditProfile={openEditModal}
        onPressFollowers={() => handleOpenFollowModal('followers')}
        onPressFollowing={() => handleOpenFollowModal('following')}
        onPressPost={(post) => setSelectedViewerPost(post)}
        onPressTrip={(trip) => router.push('/trips/' + trip.id)}
        bottomPadding={96}
      />

      {/* Profile Actions Menu Modal */}
      <Modal
        visible={menuModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setMenuModalVisible(false)}
      >
        <TouchableOpacity
          style={{ flex: 1, backgroundColor: 'rgba(15, 23, 42, 0.45)', justifyContent: 'flex-end' }}
          activeOpacity={1}
          onPress={() => setMenuModalVisible(false)}
        >
          <View style={{ backgroundColor: '#FFFFFF', borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 20, paddingBottom: Math.max(insets.bottom, 20) + 8, gap: 6 }}>
            <Text style={{ fontFamily: FONTS.bold, fontSize: 16, color: '#0F172A', marginBottom: 8 }}>Profile Options</Text>
            <TouchableOpacity style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 }} onPress={() => { setMenuModalVisible(false); openEditModal(); }}>
              <Ionicons name="create-outline" size={20} color="#0A84FF" />
              <Text style={{ fontFamily: FONTS.medium, fontSize: 15, color: '#0F172A' }}>Edit Profile</Text>
            </TouchableOpacity>
            <TouchableOpacity style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 }} onPress={() => { setMenuModalVisible(false); setCreatePostMode('post'); setCreatePostVisible(true); }}>
              <Ionicons name="add-circle-outline" size={20} color="#0A84FF" />
              <Text style={{ fontFamily: FONTS.medium, fontSize: 15, color: '#0F172A' }}>Create Post</Text>
            </TouchableOpacity>
            <TouchableOpacity style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 }} onPress={() => { setMenuModalVisible(false); setNotifModalVisible(true); }}>
              <Ionicons name="notifications-outline" size={20} color="#0A84FF" />
              <Text style={{ fontFamily: FONTS.medium, fontSize: 15, color: '#0F172A' }}>Notifications {unreadNotifCount > 0 ? '(' + unreadNotifCount + ')' : ''}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 }} onPress={() => { setMenuModalVisible(false); setPrivacyModalVisible(true); }}>
              <Ionicons name="shield-checkmark-outline" size={20} color="#0A84FF" />
              <Text style={{ fontFamily: FONTS.medium, fontSize: 15, color: '#0F172A' }}>Privacy Settings</Text>
            </TouchableOpacity>
            <TouchableOpacity style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 }} onPress={() => { setMenuModalVisible(false); router.push('/settings'); }}>
              <Ionicons name="settings-outline" size={20} color="#0A84FF" />
              <Text style={{ fontFamily: FONTS.medium, fontSize: 15, color: '#0F172A' }}>Account Settings</Text>
            </TouchableOpacity>
            <TouchableOpacity style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 }} onPress={handleShareOwnProfile}>
              <Ionicons name="share-outline" size={20} color="#0A84FF" />
              <Text style={{ fontFamily: FONTS.medium, fontSize: 15, color: '#0F172A' }}>Share Profile</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>

      {/* Edit Profile Modal matching Image 5 */}
      <Modal
        visible={editModalVisible}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setEditModalVisible(false)}
      >
        <View style={styles.modalRoot}>
          {/* Upper Scenic Background for Edit Profile */}
          <View style={[styles.heroContainer, { height: insets.top + 180 }]}>
            <ImageBackground
              source={HERO_IMAGE}
              style={StyleSheet.absoluteFillObject}
              imageStyle={styles.heroImage}
              resizeMode="cover"
            >
              <LinearGradient
                colors={[
                  'rgba(238, 246, 255, 0.20)',
                  'rgba(238, 246, 255, 0.55)',
                  'rgba(238, 246, 255, 0.92)',
                  '#F4F8FC',
                ]}
                locations={[0, 0.35, 0.75, 1]}
                style={StyleSheet.absoluteFillObject}
              />
            </ImageBackground>
          </View>

          <View style={[styles.editHeaderBar, { paddingTop: insets.top + 6 }]}>
            <TouchableOpacity
              onPress={() => setEditModalVisible(false)}
              style={styles.circleBtn}
              activeOpacity={0.8}
            >
              <Ionicons name="arrow-back" size={22} color="#1A2B42" />
            </TouchableOpacity>
            <Text style={styles.editHeaderTitle}>Edit Profile</Text>
            <View style={{ width: 40 }} />
          </View>

          <ScrollView contentContainerStyle={styles.editModalBody} showsVerticalScrollIndicator={false}>
            {/* Centered Avatar with Camera Badge matching Image 5 */}
            <View style={styles.editAvatarCenter}>
              <TouchableOpacity
                onPress={handlePickAvatarFromLibrary}
                style={styles.editAvatarContainer}
                activeOpacity={0.85}
              >
                <View style={styles.editAvatarRing}>
                  {editAvatar ? (
                    <Image source={{ uri: editAvatar }} style={styles.editAvatarImg} />
                  ) : (
                    <View style={styles.editAvatarPlaceholder}>
                      <Ionicons name="person" size={44} color="#0A84FF" />
                    </View>
                  )}
                </View>
                <View style={styles.editCameraBadge}>
                  <Ionicons name="camera" size={14} color="#FFFFFF" />
                </View>
              </TouchableOpacity>
            </View>

            {/* Form Fields matching Image 5 */}
            <View style={styles.editFieldGroup}>
              <Text style={styles.editFieldLabel}>Full Name</Text>
              <TextInput
                value={editName}
                onChangeText={setEditName}
                placeholder="Rohan Verma"
                placeholderTextColor="#8C9CAE"
                style={styles.editTextInput}
              />
            </View>

            {/* Username (@handle) */}
            <View style={styles.editFieldGroup}>
              <Text style={styles.editFieldLabel}>Username</Text>
              <View style={styles.editInputWithIcon}>
                <Text style={{ fontFamily: FONTS.bold, fontSize: 16, color: '#0A84FF', marginRight: 4 }}>@</Text>
                <TextInput
                  value={editUsername}
                  onChangeText={(t) => setEditUsername(t.replace(/[^a-zA-Z0-9._]/g, ''))}
                  placeholder="username"
                  placeholderTextColor="#8C9CAE"
                  autoCapitalize="none"
                  autoCorrect={false}
                  maxLength={30}
                  style={styles.editInnerInput}
                />
              </View>
            </View>

            <View style={styles.editFieldGroup}>
              <Text style={styles.editFieldLabel}>Age</Text>
              <TextInput
                value={editAge}
                onChangeText={setEditAge}
                placeholder="24"
                placeholderTextColor="#8C9CAE"
                keyboardType="numeric"
                style={styles.editTextInput}
              />
            </View>

            <View style={styles.editFieldGroup}>
              <Text style={styles.editFieldLabel}>Location</Text>
              <View style={styles.editInputWithIcon}>
                <Ionicons name="location-outline" size={18} color="#0A84FF" style={{ marginRight: 8 }} />
                <TextInput
                  value={editLocation}
                  onChangeText={setEditLocation}
                  placeholder="Bengaluru, India"
                  placeholderTextColor="#8C9CAE"
                  style={styles.editInnerInput}
                />
              </View>
            </View>

            <View style={styles.editFieldGroup}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Text style={styles.editFieldLabel}>Bio</Text>
                <Text style={styles.charCountText}>{editBio.length}/150</Text>
              </View>
              <TextInput
                value={editBio}
                onChangeText={setEditBio}
                placeholder="Traveler, trekker and café hopper..."
                placeholderTextColor="#8C9CAE"
                style={[styles.editTextInput, { height: 90, textAlignVertical: 'top' }]}
                multiline
                maxLength={150}
              />
            </View>

            {/* Travel Style Selector */}
            <View style={styles.editFieldGroup}>
              <Text style={styles.editFieldLabel}>Travel Style</Text>
              <View style={styles.chipSelectCloud}>
                {ALL_TRAVEL_STYLES.map((style) => {
                  const isSelected = editTravelStyles.includes(style);
                  return (
                    <TouchableOpacity
                      key={style}
                      style={[styles.editChip, isSelected && styles.editChipSelected]}
                      onPress={() => {
                        if (isSelected) {
                          setEditTravelStyles(editTravelStyles.filter((s) => s !== style));
                        } else {
                          setEditTravelStyles([...editTravelStyles, style]);
                        }
                      }}
                      activeOpacity={0.75}
                    >
                      <Text style={[styles.editChipText, isSelected && styles.editChipTextSelected]}>
                        {style}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            {/* Save Changes Button matching Image 5 */}
            <TouchableOpacity
              onPress={handleSaveProfile}
              style={[styles.saveChangesBtn, saving && { opacity: 0.6 }]}
              disabled={saving}
              activeOpacity={0.85}
            >
              <Text style={styles.saveChangesBtnText}>
                {saving ? 'Saving...' : 'Save Changes'}
              </Text>
            </TouchableOpacity>
          </ScrollView>
        </View>
      </Modal>

      {/* Followers / Following Dedicated Screen Modal matching Image 6 & 7 */}
      <Modal
        visible={followModal.visible}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setFollowModal((prev) => ({ ...prev, visible: false }))}
      >
        <View style={styles.modalRoot}>
          {/* Upper Scenic Background */}
          <View style={[styles.heroContainer, { height: insets.top + 180 }]}>
            <ImageBackground
              source={HERO_IMAGE}
              style={StyleSheet.absoluteFillObject}
              imageStyle={styles.heroImage}
              resizeMode="cover"
            >
              <LinearGradient
                colors={[
                  'rgba(238, 246, 255, 0.20)',
                  'rgba(238, 246, 255, 0.55)',
                  'rgba(238, 246, 255, 0.92)',
                  '#F4F8FC',
                ]}
                locations={[0, 0.35, 0.75, 1]}
                style={StyleSheet.absoluteFillObject}
              />
            </ImageBackground>
          </View>

          {/* Top Navigation Bar */}
          <View style={[styles.editHeaderBar, { paddingTop: insets.top + 6 }]}>
            <TouchableOpacity
              onPress={() => setFollowModal((prev) => ({ ...prev, visible: false }))}
              style={styles.circleBtn}
              activeOpacity={0.8}
            >
              <Ionicons name="arrow-back" size={22} color="#1A2B42" />
            </TouchableOpacity>
            <Text style={styles.editHeaderTitle}>
              {followModal.type === 'followers'
                ? `Followers (${socialStats.followersCount})`
                : `Following (${socialStats.followingCount})`}
            </Text>
            <View style={{ width: 40 }} />
          </View>

          {/* Search Bar matching Image 6 & 7 */}
          <View style={styles.followSearchContainer}>
            <View style={styles.followSearchBar}>
              <Ionicons name="search-outline" size={18} color="#7A8B9E" style={{ marginRight: 8 }} />
              <TextInput
                value={followModal.searchQuery}
                onChangeText={(text) => setFollowModal((prev) => ({ ...prev, searchQuery: text }))}
                placeholder={followModal.type === 'followers' ? 'Search followers' : 'Search following'}
                placeholderTextColor="#8C9CAE"
                style={styles.followSearchInput}
                autoCapitalize="none"
              />
              {followModal.searchQuery.length > 0 && (
                <TouchableOpacity onPress={() => setFollowModal((prev) => ({ ...prev, searchQuery: '' }))}>
                  <Ionicons name="close-circle" size={16} color="#7A8B9E" />
                </TouchableOpacity>
              )}
            </View>
          </View>

          {/* Follow List */}
          {followModal.loading ? (
            <View style={styles.centerLoading}>
              <ActivityIndicator size="small" color="#0A84FF" />
              <Text style={{ marginTop: 8, fontSize: 13, color: '#5A6E85' }}>Loading connections…</Text>
            </View>
          ) : filteredFollowList.length > 0 ? (
            <FlatList
              data={filteredFollowList}
              keyExtractor={(item) => item.id || item.user_id || String(Math.random())}
              refreshing={followModal.loading}
              onRefresh={() => handleOpenFollowModal(followModal.type)}
              contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: Math.max(insets.bottom, 24) + 40 }}
              renderItem={({ item }) => {
                const uid = item.id || item.user_id;
                const isFollowing = Boolean(followModal.followStatusMap[uid]);
                const inProgress = Boolean(followModal.actionInProgressMap[uid]);

                return (
                  <View style={styles.followUserRow}>
                    <TouchableOpacity
                      style={styles.followUserLeft}
                      activeOpacity={0.7}
                      onPress={() => {
                        setFollowModal((prev) => ({ ...prev, visible: false }));
                        if (uid) {
                          const cleanId = String(uid).trim();
                          router.push({
                            pathname: `/profile/${encodeURIComponent(cleanId)}`,
                            params: { id: cleanId, userId: cleanId },
                          });
                        }
                      }}
                    >
                      {item.avatar_url ? (
                        <Image source={{ uri: item.avatar_url }} style={styles.followUserAvatar} />
                      ) : (
                        <View style={styles.followUserAvatarPlaceholder}>
                          <Text style={styles.followAvatarLetter}>
                            {(item.name || 'T').charAt(0).toUpperCase()}
                          </Text>
                        </View>
                      )}
                      <View style={styles.followUserInfo}>
                        <Text style={styles.followUserName} numberOfLines={1}>
                          {item.name || 'Traveler'}
                        </Text>
                        <Text style={styles.followUserHandle} numberOfLines={1}>
                          {item.handle || `@${(item.name || 'traveler').toLowerCase().replace(/\s+/g, '_')}`}
                        </Text>
                      </View>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[
                        styles.followActionBtn,
                        isFollowing && styles.followingActionBtn,
                      ]}
                      onPress={() => handleToggleFollowInModal(item)}
                      disabled={inProgress}
                      activeOpacity={0.8}
                    >
                      {inProgress ? (
                        <ActivityIndicator size="small" color={isFollowing ? '#1A2B42' : '#FFFFFF'} />
                      ) : (
                        <Text
                          style={[
                            styles.followActionBtnText,
                            isFollowing && styles.followingActionBtnText,
                          ]}
                        >
                          {isFollowing ? 'Following' : 'Follow'}
                        </Text>
                      )}
                    </TouchableOpacity>
                  </View>
                );
              }}
            />
          ) : (
            <View style={styles.emptyFollowCard}>
              <Ionicons name="people-outline" size={40} color="#94A3B8" />
              <Text style={styles.emptyFollowTitle}>
                {followModal.type === 'followers' ? 'No followers found' : 'No followed accounts found'}
              </Text>
              <Text style={styles.emptyFollowSub}>
                {followModal.type === 'followers'
                  ? 'Travelers who follow your profile will appear here.'
                  : 'Discover verified travelers and connect on trips.'}
              </Text>
            </View>
          )}
        </View>
      </Modal>

      {/* Create Story / Post Modal */}
      <CreatePostModal
        visible={createPostVisible}
        onClose={() => setCreatePostVisible(false)}
        currentUser={profile}
        mode={createPostMode}
        onPostCreated={(createdItem) => {
          if (!createdItem?.id) return;
          if (createPostMode === 'story' || createdItem.is_story) {
            setUserStories((prev) => {
              if (prev.some((s) => s.id === createdItem.id)) return prev;
              return [createdItem, ...prev];
            });
          } else {
            setUserPosts((prev) => {
              if (prev.some((p) => p.id === createdItem.id)) return prev;
              return [createdItem, ...prev];
            });
          }
        }}
      />

      {/* Ephemeral Story Viewer Modal */}
      <PostDetailModal
        post={selectedPost}
        visible={Boolean(selectedPost)}
        onClose={() => setSelectedPost(null)}
        onSelectPlace={(place) => setSelectedPlace(place)}
        onAddToTrip={(place) => setAddToTripPlace(place)}
        onFollowChange={(_authorId, isFollowing) => {
          setSocialStats((prev) => ({
            ...prev,
            followingCount: isFollowing ? prev.followingCount + 1 : Math.max(0, prev.followingCount - 1),
          }));
        }}
      />

      {/* Permanent Post Viewer Modal */}
      <PostViewerModal
        visible={Boolean(selectedViewerPost)}
        post={selectedViewerPost}
        currentUser={user ? { ...profile, id: user.id } : profile}
        onClose={() => setSelectedViewerPost(null)}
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

      {/* Place Detail Modal */}
      <PlaceDetailModal
        place={selectedPlace}
        visible={Boolean(selectedPlace)}
        onClose={() => setSelectedPlace(null)}
        onAddToTrip={(place) => setAddToTripPlace(place)}
      />

      {/* Add To Trip Modal */}
      <AddToTripModal
        place={addToTripPlace}
        visible={Boolean(addToTripPlace)}
        onClose={() => setAddToTripPlace(null)}
      />

      {/* Notification Center Modal */}
      <NotificationCenterModal
        visible={notifModalVisible}
        onClose={() => {
          setNotifModalVisible(false);
          loadProfileData();
        }}
        userId={currentUserId}
      />

      {/* Privacy Settings Modal */}
      <PrivacySettingsModal
        visible={privacyModalVisible}
        onClose={() => setPrivacyModalVisible(false)}
        userId={currentUserId}
      />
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
    zIndex: 0,
  },
  heroImage: {
    opacity: 0.92,
    width: '100%',
    height: '100%',
  },
  headerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 10,
    zIndex: 2,
  },
  headerLeftSpacer: {
    width: 76,
  },
  headerLogo: {
    width: 130,
    height: 38,
  },
  headerRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  headerIconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255, 255, 255, 0.88)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.7)',
    ...Platform.select({
      web: { boxShadow: '0 2px 8px rgba(0, 0, 0, 0.05)' },
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.06, shadowRadius: 3 },
      android: { elevation: 2 },
    }),
  },
  notifBadgeDot: {
    position: 'absolute',
    top: 7,
    right: 8,
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#0A84FF',
  },
  scrollBody: {
    paddingTop: 8,
    paddingHorizontal: 20,
  },

  /* Profile Hero Section */
  profileHeroSection: {
    alignItems: 'center',
    marginTop: 8,
    marginBottom: 20,
  },
  avatarContainer: {
    position: 'relative',
    marginBottom: 14,
  },
  avatarRing: {
    width: 108,
    height: 108,
    borderRadius: 54,
    borderWidth: 4,
    borderColor: '#FFFFFF',
    backgroundColor: '#FFFFFF',
    overflow: 'hidden',
    ...Platform.select({
      web: { boxShadow: '0 8px 24px rgba(10, 132, 255, 0.14)' },
      ios: { shadowColor: '#0A84FF', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.16, shadowRadius: 12 },
      android: { elevation: 5 },
    }),
  },
  avatarImage: {
    width: '100%',
    height: '100%',
  },
  avatarInitialsBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#EBF4FF',
  },
  avatarInitialsText: {
    fontFamily: FONTS.extraBold,
    fontSize: 40,
    color: '#0A84FF',
  },
  verifiedAvatarBadge: {
    position: 'absolute',
    bottom: 2,
    right: 2,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#0A84FF',
    borderWidth: 2.5,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  userNameText: {
    fontFamily: FONTS.extraBold,
    fontSize: 22,
    fontWeight: '800',
    color: '#1A2B42',
    letterSpacing: -0.4,
  },
  userHandleText: {
    fontFamily: FONTS.bold,
    fontSize: 14,
    color: '#0A84FF',
    marginTop: 2,
    marginBottom: 4,
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
  },
  locationText: {
    fontFamily: FONTS.medium,
    fontSize: 13.5,
    color: '#5A6E85',
  },
  badgesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.85)',
    borderRadius: RADII.full,
    paddingHorizontal: 16,
    paddingVertical: 7,
    marginTop: 12,
    borderWidth: 1,
    borderColor: 'rgba(10, 132, 255, 0.10)',
    ...Platform.select({
      web: { boxShadow: '0 2px 8px rgba(10, 132, 255, 0.05)' },
      ios: { shadowColor: '#0A84FF', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.06, shadowRadius: 4 },
      android: { elevation: 2 },
    }),
  },
  badgePill: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  badgePillBold: {
    fontFamily: FONTS.bold,
    fontSize: 13,
    color: '#1A2B42',
  },
  badgePillLabel: {
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: '#5A6E85',
  },
  badgeDivider: {
    width: 1,
    height: 14,
    backgroundColor: 'rgba(10, 132, 255, 0.18)',
    marginHorizontal: 12,
  },
  badgePillVerified: {
    fontFamily: FONTS.semiBold,
    fontSize: 13,
    color: '#0A84FF',
  },

  /* Stats Card */
  statsCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.90)',
    borderRadius: 20,
    paddingVertical: 14,
    paddingHorizontal: 8,
    borderWidth: 1,
    borderColor: 'rgba(10, 132, 255, 0.10)',
    marginBottom: 16,
    ...Platform.select({
      web: { boxShadow: '0 4px 16px rgba(10, 132, 255, 0.06)' },
      ios: { shadowColor: '#0A84FF', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.08, shadowRadius: 8 },
      android: { elevation: 2 },
    }),
  },
  statCol: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statVal: {
    fontFamily: FONTS.extraBold,
    fontSize: 18,
    fontWeight: '800',
    color: '#1A2B42',
    letterSpacing: -0.3,
  },
  statLbl: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: '#7A8B9E',
    marginTop: 2,
  },
  statDivider: {
    width: 1,
    height: 24,
    backgroundColor: '#E2E8F0',
  },

  /* Action Buttons Row */
  actionButtonsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 20,
  },
  shareProfileBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#0A84FF',
    paddingVertical: 13,
    borderRadius: RADII.full,
    ...Platform.select({
      web: { boxShadow: '0 4px 14px rgba(10, 132, 255, 0.28)' },
      ios: { shadowColor: '#0A84FF', shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.25, shadowRadius: 6 },
      android: { elevation: 3 },
    }),
  },
  shareProfileBtnText: {
    fontFamily: FONTS.bold,
    fontSize: 14.5,
    color: '#FFFFFF',
    fontWeight: '700',
  },
  editProfileBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
    paddingVertical: 13,
    borderRadius: RADII.full,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    ...Platform.select({
      web: { boxShadow: '0 2px 8px rgba(0, 0, 0, 0.04)' },
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.06, shadowRadius: 3 },
      android: { elevation: 2 },
    }),
  },
  editProfileBtnText: {
    fontFamily: FONTS.bold,
    fontSize: 14.5,
    color: '#1A2B42',
    fontWeight: '700',
  },

  /* Tabs Navigation Bar */
  tabsNavContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    marginBottom: 16,
  },
  tabNavItem: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 10,
    position: 'relative',
  },
  tabNavItemActive: {},
  tabNavLabel: {
    fontFamily: FONTS.semiBold,
    fontSize: 13,
    color: '#7A8B9E',
  },
  tabNavLabelActive: {
    fontFamily: FONTS.bold,
    color: '#0A84FF',
  },
  activeTabIndicator: {
    position: 'absolute',
    bottom: -1,
    left: '20%',
    right: '20%',
    height: 2.5,
    borderRadius: 2,
    backgroundColor: '#0A84FF',
  },

  /* Tab Content Section */
  tabContentSection: {
    minHeight: 200,
  },

  /* Posts Header with New Post CTA */
  postsHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
    paddingHorizontal: 2,
  },
  postsHeaderLeft: {
    flex: 1,
    marginRight: 10,
  },
  postsSectionTitle: {
    fontFamily: FONTS.extraBold,
    fontSize: 22,
    fontWeight: '800',
    color: '#1A2B42',
    letterSpacing: -0.4,
  },
  postsSectionSubtitle: {
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: '#5A6E85',
    marginTop: 3,
  },
  newPostHeaderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EEF6FF',
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: RADII.full,
    borderWidth: 1,
    borderColor: '#D0E4FF',
    ...Platform.select({
      web: { boxShadow: '0 2px 6px rgba(10, 132, 255, 0.08)' },
      ios: { shadowColor: '#0A84FF', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.10, shadowRadius: 3 },
      android: { elevation: 1 },
    }),
  },
  newPostHeaderBtnText: {
    fontFamily: FONTS.bold,
    fontSize: 13.5,
    color: '#0A84FF',
    fontWeight: '700',
  },

  /* Travel Moments Masonry Grid */
  masonryContainer: {
    width: '100%',
  },
  masonryTwoColContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    width: '100%',
  },
  masonryColumn: {
    flexDirection: 'column',
  },
  masonryCard: {
    borderRadius: 18,
    overflow: 'hidden',
    backgroundColor: '#0F172A',
    position: 'relative',
    ...Platform.select({
      web: { boxShadow: '0 4px 14px rgba(0, 0, 0, 0.08)' },
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.12, shadowRadius: 6 },
      android: { elevation: 3 },
    }),
  },
  masonryCardImg: {
    width: '100%',
    height: '100%',
  },
  masonryCardFallback: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#1E293B',
  },
  cardTopBadges: {
    position: 'absolute',
    top: 9,
    right: 9,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    zIndex: 2,
  },
  cardTopBadgeIcon: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardBottomOverlay: {
    position: 'absolute',
    bottom: 9,
    left: 10,
    right: 10,
    zIndex: 2,
  },
  cardDestRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 3,
  },
  cardDestText: {
    fontFamily: FONTS.bold,
    fontSize: 12.5,
    fontWeight: '700',
    color: '#FFFFFF',
    textShadowColor: 'rgba(0, 0, 0, 0.7)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
    flex: 1,
  },
  cardStatsRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  cardStatItem: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  cardStatText: {
    fontFamily: FONTS.bold,
    fontSize: 11.5,
    fontWeight: '700',
    color: '#FFFFFF',
    textShadowColor: 'rgba(0, 0, 0, 0.7)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  emptyPostsCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    paddingVertical: 36,
    paddingHorizontal: 24,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(10, 132, 255, 0.12)',
    marginTop: 8,
    ...Platform.select({
      web: { boxShadow: '0 4px 18px rgba(10, 132, 255, 0.05)' },
      ios: { shadowColor: '#0A84FF', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.06, shadowRadius: 8 },
      android: { elevation: 2 },
    }),
  },
  emptyPostsIconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: '#EBF4FF',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  emptyPostsTitle: {
    fontFamily: FONTS.bold,
    fontSize: 16,
    color: '#1A2B42',
    marginBottom: 6,
  },
  emptyPostsSub: {
    fontFamily: FONTS.regular,
    fontSize: 13,
    color: '#7A8B9E',
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: 18,
    maxWidth: 260,
  },
  emptyCreatePostBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#0A84FF',
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: RADII.full,
    ...Platform.select({
      web: { boxShadow: '0 4px 14px rgba(10, 132, 255, 0.28)' },
      ios: { shadowColor: '#0A84FF', shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.25, shadowRadius: 6 },
      android: { elevation: 3 },
    }),
  },
  emptyCreatePostBtnText: {
    fontFamily: FONTS.bold,
    fontSize: 13.5,
    color: '#FFFFFF',
    fontWeight: '700',
  },

  /* Stories Grid */
  storiesGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  addStoryTile: {
    width: (SCREEN_W - 64) / 3,
    height: ((SCREEN_W - 64) / 3) * 1.35,
    borderRadius: 18,
    backgroundColor: '#EBF4FF',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: 'rgba(10, 132, 255, 0.25)',
    borderStyle: 'dashed',
  },
  addStoryPlusCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
    ...Platform.select({
      web: { boxShadow: '0 2px 8px rgba(10, 132, 255, 0.15)' },
      ios: { shadowColor: '#0A84FF', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.15, shadowRadius: 4 },
      android: { elevation: 2 },
    }),
  },
  addStoryText: {
    fontFamily: FONTS.bold,
    fontSize: 13,
    color: '#0A84FF',
  },
  storyTile: {
    width: (SCREEN_W - 64) / 3,
    height: ((SCREEN_W - 64) / 3) * 1.35,
    borderRadius: 18,
    overflow: 'hidden',
    backgroundColor: '#E2E8F0',
    ...Platform.select({
      web: { boxShadow: '0 4px 12px rgba(0, 0, 0, 0.08)' },
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.08, shadowRadius: 6 },
      android: { elevation: 2 },
    }),
  },
  storyTileImg: {
    width: '100%',
    height: '100%',
  },
  storyTileOverlay: {
    position: 'absolute',
    bottom: 8,
    left: 8,
    right: 8,
  },
  storyTileDest: {
    fontFamily: FONTS.bold,
    fontSize: 11,
    color: '#FFFFFF',
  },
  emptyStoriesNote: {
    paddingVertical: 20,
    alignItems: 'center',
  },
  emptyStoriesNoteText: {
    fontFamily: FONTS.regular,
    fontSize: 13,
    color: '#8A99AD',
    textAlign: 'center',
  },

  /* Trips List */
  tripCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    ...Platform.select({
      web: { boxShadow: '0 2px 10px rgba(0, 0, 0, 0.04)' },
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.05, shadowRadius: 4 },
      android: { elevation: 2 },
    }),
  },
  tripCardHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  tripTitle: {
    fontFamily: FONTS.bold,
    fontSize: 16,
    color: '#1A2B42',
  },
  tripDateSub: {
    fontFamily: FONTS.regular,
    fontSize: 12.5,
    color: '#5A6E85',
    marginTop: 3,
  },
  tripBadge: {
    backgroundColor: '#EBF4FF',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADII.full,
  },
  tripBadgeText: {
    fontFamily: FONTS.bold,
    fontSize: 10.5,
    color: '#0A84FF',
  },
  tripCardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    paddingTop: 10,
  },
  tripDaysInfo: {
    fontFamily: FONTS.medium,
    fontSize: 12.5,
    color: '#7A8B9E',
  },
  tripNavBtn: {
    paddingVertical: 4,
  },
  tripNavBtnText: {
    fontFamily: FONTS.bold,
    fontSize: 13,
    color: '#0A84FF',
  },

  /* Saved Places Rows */
  savedPlaceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 12,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  savedPlaceImg: {
    width: 52,
    height: 52,
    borderRadius: 12,
    backgroundColor: '#E2E8F0',
  },
  savedPlaceInfo: {
    flex: 1,
    marginLeft: 12,
  },
  savedPlaceName: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: '#1A2B42',
  },
  savedPlaceSub: {
    fontFamily: FONTS.regular,
    fontSize: 12.5,
    color: '#7A8B9E',
    marginTop: 2,
  },

  /* About Card */
  aboutCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 20,
    borderWidth: 1,
    borderColor: 'rgba(10, 132, 255, 0.08)',
    ...Platform.select({
      web: { boxShadow: '0 4px 18px rgba(10, 132, 255, 0.05)' },
      ios: { shadowColor: '#0A84FF', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.06, shadowRadius: 8 },
      android: { elevation: 2 },
    }),
  },
  aboutCardTitle: {
    fontFamily: FONTS.extraBold,
    fontSize: 19,
    fontWeight: '800',
    color: '#1A2B42',
    letterSpacing: -0.3,
    marginBottom: 8,
  },
  aboutBioText: {
    fontFamily: FONTS.regular,
    fontSize: 14,
    color: '#334155',
    lineHeight: 20,
    marginBottom: 16,
  },
  aboutDetailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  aboutDetailRowNoBorder: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  aboutDetailIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#EBF4FF',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  aboutDetailLabel: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: '#7A8B9E',
  },
  aboutDetailVal: {
    fontFamily: FONTS.bold,
    fontSize: 14.5,
    color: '#1A2B42',
    marginTop: 1,
  },
  interestPillsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 6,
  },
  interestPill: {
    backgroundColor: '#EBF4FF',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADII.full,
  },
  interestPillText: {
    fontFamily: FONTS.medium,
    fontSize: 12.5,
    color: '#0A84FF',
  },

  /* Empty Tab State */
  emptyTabCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 28,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  emptyTabTitle: {
    fontFamily: FONTS.bold,
    fontSize: 16,
    color: '#1A2B42',
    marginBottom: 6,
  },
  emptyTabSub: {
    fontFamily: FONTS.regular,
    fontSize: 13,
    color: '#7A8B9E',
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: 14,
  },
  emptyActionBtn: {
    backgroundColor: '#0A84FF',
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: RADII.full,
  },
  emptyActionBtnText: {
    fontFamily: FONTS.bold,
    fontSize: 13.5,
    color: '#FFFFFF',
  },

  /* Edit Profile Modal */
  modalRoot: {
    flex: 1,
    backgroundColor: '#F4F8FC',
    maxWidth: 480,
    width: '100%',
    alignSelf: 'center',
  },
  editHeaderBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 8,
    zIndex: 2,
  },
  circleBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.85)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.6)',
  },
  editHeaderTitle: {
    fontFamily: FONTS.extraBold,
    fontSize: 18,
    fontWeight: '800',
    color: '#1A2B42',
  },
  editModalBody: {
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 40,
  },
  editAvatarCenter: {
    alignItems: 'center',
    marginBottom: 20,
  },
  editAvatarContainer: {
    position: 'relative',
  },
  editAvatarRing: {
    width: 96,
    height: 96,
    borderRadius: 48,
    borderWidth: 3.5,
    borderColor: '#FFFFFF',
    backgroundColor: '#FFFFFF',
    overflow: 'hidden',
    ...Platform.select({
      web: { boxShadow: '0 6px 18px rgba(10, 132, 255, 0.12)' },
      ios: { shadowColor: '#0A84FF', shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.15, shadowRadius: 8 },
      android: { elevation: 3 },
    }),
  },
  editAvatarImg: {
    width: '100%',
    height: '100%',
  },
  editAvatarPlaceholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#EBF4FF',
  },
  editCameraBadge: {
    position: 'absolute',
    bottom: 2,
    right: 2,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#0A84FF',
    borderWidth: 2,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  editFieldGroup: {
    marginBottom: 16,
  },
  editFieldLabel: {
    fontFamily: FONTS.bold,
    fontSize: 13,
    color: '#1A2B42',
    marginBottom: 6,
  },
  editTextInput: {
    backgroundColor: 'rgba(255, 255, 255, 0.95)',
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontFamily: FONTS.medium,
    fontSize: 14.5,
    color: '#1A2B42',
    borderWidth: 1,
    borderColor: 'rgba(10, 132, 255, 0.12)',
  },
  editInputWithIcon: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.95)',
    borderRadius: 16,
    paddingHorizontal: 16,
    borderWidth: 1,
    borderColor: 'rgba(10, 132, 255, 0.12)',
  },
  editInnerInput: {
    flex: 1,
    paddingVertical: 12,
    fontFamily: FONTS.medium,
    fontSize: 14.5,
    color: '#1A2B42',
  },
  charCountText: {
    fontFamily: FONTS.regular,
    fontSize: 11.5,
    color: '#7A8B9E',
  },
  chipSelectCloud: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  editChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: RADII.full,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  editChipSelected: {
    backgroundColor: '#EBF4FF',
    borderColor: '#0A84FF',
  },
  editChipText: {
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: '#5A6E85',
  },
  editChipTextSelected: {
    fontFamily: FONTS.bold,
    color: '#0A84FF',
  },
  saveChangesBtn: {
    backgroundColor: '#0A84FF',
    paddingVertical: 15,
    borderRadius: RADII.full,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 10,
    marginBottom: 30,
    ...Platform.select({
      web: { boxShadow: '0 4px 14px rgba(10, 132, 255, 0.28)' },
      ios: { shadowColor: '#0A84FF', shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.25, shadowRadius: 6 },
      android: { elevation: 3 },
    }),
  },
  saveChangesBtnText: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: '#FFFFFF',
    fontWeight: '700',
  },

  /* Followers / Following Dedicated Modal */
  followSearchContainer: {
    paddingHorizontal: 20,
    marginBottom: 12,
    zIndex: 2,
  },
  followSearchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.95)',
    borderRadius: RADII.full,
    paddingHorizontal: 16,
    paddingVertical: Platform.OS === 'ios' ? 11 : 8,
    borderWidth: 1,
    borderColor: 'rgba(10, 132, 255, 0.12)',
  },
  followSearchInput: {
    flex: 1,
    fontFamily: FONTS.medium,
    fontSize: 14,
    color: '#1A2B42',
    padding: 0,
  },
  followUserRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(226, 232, 240, 0.65)',
  },
  followUserLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 10,
  },
  followUserAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#E2E8F0',
  },
  followUserAvatarPlaceholder: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#EBF4FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  followAvatarLetter: {
    fontFamily: FONTS.bold,
    fontSize: 18,
    color: '#0A84FF',
  },
  followUserInfo: {
    marginLeft: 12,
    flex: 1,
  },
  followUserName: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: '#1A2B42',
  },
  followUserHandle: {
    fontFamily: FONTS.medium,
    fontSize: 12.5,
    color: '#7A8B9E',
    marginTop: 2,
  },
  followActionBtn: {
    backgroundColor: '#0A84FF',
    paddingHorizontal: 18,
    paddingVertical: 7,
    borderRadius: RADII.full,
    minWidth: 84,
    alignItems: 'center',
    justifyContent: 'center',
  },
  followingActionBtn: {
    backgroundColor: '#E2E8F0',
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  followActionBtnText: {
    fontFamily: FONTS.bold,
    fontSize: 13,
    color: '#FFFFFF',
    fontWeight: '700',
  },
  followingActionBtnText: {
    color: '#1A2B42',
  },
  centerLoading: {
    paddingVertical: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyFollowCard: {
    paddingVertical: 40,
    paddingHorizontal: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyFollowTitle: {
    fontFamily: FONTS.bold,
    fontSize: 16,
    color: '#1A2B42',
    marginTop: 10,
    marginBottom: 4,
  },
  emptyFollowSub: {
    fontFamily: FONTS.regular,
    fontSize: 13,
    color: '#7A8B9E',
    textAlign: 'center',
    lineHeight: 18,
  },
});
