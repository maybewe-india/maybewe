// ============================================================================
// MAYBEWE ADD FRIENDS & DISCOVERY SCREEN (app/add-friends.jsx)
// Replicates Image 2 (Right Screen) with near pixel-for-pixel visual fidelity.
// STRICT REAL DATA ONLY: genuine users, privacy settings, follows & blocks.
// ============================================================================

import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  TextInput,
  ImageBackground,
  ActivityIndicator,
  Platform,
  Alert,
  Modal,
  Switch,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Avatar from '../components/ui/Avatar';
import { FONTS, RADII, SHADOWS } from '../lib/theme';
import { useAuth } from '../lib/authContext';
import { useTheme } from '../lib/themeContext';
import {
  followUser,
  unfollowUser,
  getFollowStatus,
  searchUsersByMaybeWeId,
  getDiscoverableTravelers,
} from '../lib/social';
import {
  getUserPrivacySettings,
  updateUserPrivacySettings,
} from '../lib/privacySettings';

const HERO_IMAGE = require('../assets/images/dest_ladakh.jpg');

export default function AddFriendsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user, profile } = useAuth();
  const { isDark } = useTheme();

  const currentUserId = user?.id || profile?.id;
  const currentUserName = profile?.name || user?.user_metadata?.name || 'Explorer';

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [isSearching, setIsSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [searchError, setSearchError] = useState(null);

  const [suggestedUsers, setSuggestedUsers] = useState([]);
  const [trendingUsers, setTrendingUsers] = useState([]);
  const [loadingDiscovery, setLoadingDiscovery] = useState(true);

  // Map of userId -> boolean (true if currently following)
  const [followMap, setFollowMap] = useState({});
  const [followActionInProgress, setFollowActionInProgress] = useState({});

  // Privacy & Discoverability Modal state
  const [privacyModalVisible, setPrivacyModalVisible] = useState(false);
  const [discoveryVisibility, setDiscoveryVisibility] = useState(true);
  const [savingPrivacy, setSavingPrivacy] = useState(false);

  // Load user privacy settings
  useEffect(() => {
    async function loadPrivacy() {
      if (!currentUserId) return;
      try {
        const settings = await getUserPrivacySettings(currentUserId);
        if (settings && typeof settings.discovery_visibility === 'boolean') {
          setDiscoveryVisibility(settings.discovery_visibility);
        }
      } catch (e) {
        console.warn('Error loading privacy settings:', e);
      }
    }
    loadPrivacy();
  }, [currentUserId]);

  const handleToggleDiscoveryVisibility = async (value) => {
    setDiscoveryVisibility(value);
    if (!currentUserId) return;
    setSavingPrivacy(true);
    try {
      await updateUserPrivacySettings(currentUserId, {
        discovery_visibility: value,
      });
    } catch (e) {
      console.warn('Error updating discovery visibility:', e);
    } finally {
      setSavingPrivacy(false);
    }
  };

  // 1. Load initial discoverable real users
  const loadDiscovery = useCallback(async () => {
    try {
      setLoadingDiscovery(true);
      const { suggested, trending } = await getDiscoverableTravelers(currentUserId);
      setSuggestedUsers(suggested || []);
      setTrendingUsers(trending || []);

      // Check follow status for all returned users
      const allUsers = [...(suggested || []), ...(trending || [])];
      if (currentUserId && allUsers.length > 0) {
        const statuses = {};
        await Promise.all(
          allUsers.map(async (u) => {
            const isFollowing = await getFollowStatus(currentUserId, u.id);
            statuses[u.id] = isFollowing;
          })
        );
        setFollowMap((prev) => ({ ...prev, ...statuses }));
      }
    } catch (err) {
      console.warn('Error loading discoverable users:', err);
    } finally {
      setLoadingDiscovery(false);
    }
  }, [currentUserId]);

  useEffect(() => {
    loadDiscovery();
  }, [loadDiscovery]);

  // 2. Perform live search on MaybeWe ID or name
  // 2. Perform live search on MaybeWe ID, username, or name
  const triggerSearch = useCallback(async (queryText) => {
    const q = (typeof queryText === 'string' ? queryText : searchQuery).trim();
    if (!q) {
      setSearchResults([]);
      setHasSearched(false);
      setIsSearching(false);
      setSearchError(null);
      return;
    }

    setIsSearching(true);
    setHasSearched(true);
    setSearchError(null);

    try {
      const results = await searchUsersByMaybeWeId(q, currentUserId);
      if (results?.success === false) {
        setSearchError(results.error || 'Unable to connect to traveler directory.');
        setSearchResults([]);
      } else {
        setSearchError(null);
        const list = Array.isArray(results) ? results : [];
        setSearchResults(list);

        if (currentUserId && list.length > 0) {
          const statuses = {};
          await Promise.all(
            list.map(async (u) => {
              const isFollowing = await getFollowStatus(currentUserId, u.id);
              statuses[u.id] = isFollowing;
            })
          );
          setFollowMap((prev) => ({ ...prev, ...statuses }));
        }
      }
    } catch (err) {
      console.warn('Error searching users:', err);
      setSearchError('Connection error while searching travelers.');
      setSearchResults([]);
    } finally {
      setIsSearching(false);
    }
  }, [searchQuery, currentUserId]);

  useEffect(() => {
    if (!searchQuery.trim()) {
      setSearchResults([]);
      setHasSearched(false);
      setIsSearching(false);
      setSearchError(null);
      return;
    }

    const timer = setTimeout(() => {
      triggerSearch(searchQuery);
    }, 300);

    return () => clearTimeout(timer);
  }, [searchQuery, triggerSearch]);

  // 3. Toggle Follow / Unfollow
  const handleToggleFollow = async (targetUser) => {
    if (!currentUserId) {
      Alert.alert('Sign In Required', 'Please sign in to follow travelers.');
      return;
    }

    if (followActionInProgress[targetUser.id]) return;

    const currentlyFollowing = Boolean(followMap[targetUser.id]);
    setFollowActionInProgress((prev) => ({ ...prev, [targetUser.id]: true }));

    // Optimistic UI update
    setFollowMap((prev) => ({ ...prev, [targetUser.id]: !currentlyFollowing }));

    try {
      if (currentlyFollowing) {
        const res = await unfollowUser(currentUserId, targetUser.id);
        if (!res?.success) {
          // Revert on failure
          setFollowMap((prev) => ({ ...prev, [targetUser.id]: true }));
          Alert.alert('Error', res?.error || 'Could not unfollow traveler.');
        }
      } else {
        const res = await followUser(currentUserId, targetUser.id, currentUserName);
        if (!res?.success) {
          // Revert on failure
          setFollowMap((prev) => ({ ...prev, [targetUser.id]: false }));
          Alert.alert('Error', res?.error || 'Could not follow traveler.');
        }
      }
    } catch (err) {
      // Revert on exception
      setFollowMap((prev) => ({ ...prev, [targetUser.id]: currentlyFollowing }));
      console.warn('Follow toggle error:', err);
      Alert.alert('Network Error', 'Please check your connection and try again.');
    } finally {
      setFollowActionInProgress((prev) => ({ ...prev, [targetUser.id]: false }));
    }
  };

  // Navigate to user's real public profile with fallback identifiers
  const handleOpenUserProfile = (targetUserId) => {
    if (!targetUserId) return;
    const cleanId = typeof targetUserId === 'object' && targetUserId !== null
      ? (targetUserId.id || targetUserId.username || targetUserId.name)
      : String(targetUserId).trim();
    if (!cleanId) return;

    router.push({
      pathname: `/profile/${encodeURIComponent(cleanId)}`,
      params: {
        id: cleanId,
        userId: cleanId,
      },
    });
  };

  // Render an individual user row (matches Image 2 user card row)
  const renderUserRow = (item, isMutual = false) => {
    const isFollowing = Boolean(followMap[item.id]);
    const inProgress = Boolean(followActionInProgress[item.id]);

    return (
      <View key={item.id} style={styles.userRow}>
        <TouchableOpacity
          style={styles.userRowLeft}
          onPress={() => handleOpenUserProfile(item.id)}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel={`View profile of ${item.name}`}
        >
          <Avatar
            uri={item.avatar_url}
            name={item.name}
            size={52}
            verified={item.verification_status === 'verified'}
            ringVariant="gold"
          />
          <View style={styles.userInfo}>
            <View style={styles.userNameRow}>
              <Text style={styles.userName} numberOfLines={1}>
                {item.name}
              </Text>
              {item.verification_status === 'verified' && (
                <Ionicons
                  name="checkmark-circle"
                  size={15}
                  color="#0A84FF"
                  style={{ marginLeft: 4 }}
                />
              )}
            </View>
            <Text style={styles.userHandle} numberOfLines={1}>
              {item.handle || (item.username ? `@${item.username}` : `@${item.name.toLowerCase().replace(/\s+/g, '_')}`)}
            </Text>
            {isMutual && item.mutualCount > 0 ? (
              <Text style={styles.mutualFriendsText} numberOfLines={1}>
                {item.mutualCount} mutual friend{item.mutualCount > 1 ? 's' : ''}
              </Text>
            ) : item.followerCount > 0 ? (
              <Text style={styles.mutualFriendsText} numberOfLines={1}>
                {item.followerCount} follower{item.followerCount > 1 ? 's' : ''}
              </Text>
            ) : item.bio ? (
              <Text style={styles.userBio} numberOfLines={1}>
                {item.bio}
              </Text>
            ) : null}
          </View>
        </TouchableOpacity>

        <TouchableOpacity
          style={[
            styles.followBtn,
            isFollowing && styles.followingBtn,
          ]}
          onPress={(e) => {
            if (e?.stopPropagation) e.stopPropagation();
            handleToggleFollow(item);
          }}
          activeOpacity={0.8}
          disabled={inProgress}
          accessibilityLabel={isFollowing ? `Unfollow ${item.name}` : `Follow ${item.name}`}
        >
          {inProgress ? (
            <ActivityIndicator size="small" color={isFollowing ? '#1A2B42' : '#FFFFFF'} />
          ) : (
            <Text style={[styles.followBtnText, isFollowing && styles.followingBtnText]}>
              {isFollowing ? 'Following' : 'Follow'}
            </Text>
          )}
        </TouchableOpacity>
      </View>
    );
  };

  return (
    <View style={styles.root}>
      {/* Upper Atmospheric Scenic Himalayan Mountain Gradient Background */}
      <View style={[styles.heroContainer, { height: insets.top + 210 }]}>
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
              'rgba(238, 246, 255, 0.90)',
              '#F4F8FC',
            ]}
            locations={[0, 0.35, 0.75, 1]}
            style={StyleSheet.absoluteFillObject}
          />
        </ImageBackground>
      </View>

      {/* Top Header Navigation Bar (Back button on left, 3-dot privacy menu on right) */}
      <View style={[styles.headerBar, { paddingTop: insets.top + 6 }]}>
        <TouchableOpacity
          onPress={() => router.back()}
          style={styles.circleBtn}
          activeOpacity={0.8}
          accessibilityLabel="Go back"
        >
          <Ionicons name="arrow-back" size={22} color="#1A2B42" />
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.circleBtn}
          activeOpacity={0.8}
          onPress={() => setPrivacyModalVisible(true)}
          accessibilityLabel="Discoverability & Privacy Settings"
        >
          <Ionicons name="ellipsis-horizontal" size={20} color="#1A2B42" />
        </TouchableOpacity>
      </View>

      {/* Screen Title Block - Left Aligned directly above Search Bar with comfortable spacing */}
      <View style={styles.titleSection}>
        <Text style={styles.pageHeading}>Add Friends</Text>
        <Text style={styles.pageSubtitle}>Find and connect with fellow explorers</Text>
      </View>

      {/* Search Bar matching Image 2 */}
      <View style={styles.searchContainer}>
        <View style={styles.searchBar}>
          <Ionicons name="search-outline" size={19} color="#7A8B9E" style={styles.searchIcon} />
          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Search by MaybeWe ID..."
            placeholderTextColor="#8C9CAE"
            style={styles.searchInput}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
          />
          {searchQuery.length > 0 && (
            <TouchableOpacity
              onPress={() => setSearchQuery('')}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Ionicons name="close-circle" size={17} color="#7A8B9E" />
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* Main Content Area */}
      <ScrollView
        contentContainerStyle={[
          styles.scrollBody,
          { paddingBottom: Math.max(insets.bottom, 24) + 60 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* Search Results Branch */}
        {hasSearched ? (
          <View style={styles.sectionContainer}>
            <Text style={styles.sectionHeading}>Search Results</Text>
            {isSearching ? (
              <View style={styles.centerLoading}>
                <ActivityIndicator size="small" color="#0A84FF" />
                <Text style={styles.searchingText}>Searching travelers...</Text>
              </View>
            ) : searchError ? (
              <View style={styles.emptyStateBox}>
                <Ionicons name="alert-circle-outline" size={48} color="#DC2626" />
                <Text style={[styles.emptyTitle, { color: '#DC2626' }]}>Search Unavailable</Text>
                <Text style={styles.emptySub}>{searchError}</Text>
                <TouchableOpacity
                  onPress={() => triggerSearch(searchQuery)}
                  style={styles.retrySearchBtn}
                  activeOpacity={0.8}
                >
                  <Ionicons name="refresh" size={14} color="#FFFFFF" style={{ marginRight: 6 }} />
                  <Text style={styles.retrySearchBtnText}>Try Again</Text>
                </TouchableOpacity>
              </View>
            ) : searchResults.length > 0 ? (
              searchResults.map((item) => renderUserRow(item, false))
            ) : (
              <View style={styles.emptyStateBox}>
                <Ionicons name="person-circle-outline" size={48} color="#94A3B8" />
                <Text style={styles.emptyTitle}>No Travelers Found</Text>
                <Text style={styles.emptySub}>
                  We couldn't find anyone matching "{searchQuery}". Check the MaybeWe username, display name, or connect with explorers below.
                </Text>
              </View>
            )}
          </View>
        ) : (
          /* Default Discovery Sections matching Image 2 */
          <>
            {/* 1. People You Might Know */}
            <View style={styles.sectionContainer}>
              <View style={styles.sectionHeaderRow}>
                <Text style={styles.sectionHeading}>People You Might Know</Text>
                {suggestedUsers.length > 0 && (
                  <TouchableOpacity
                    activeOpacity={0.7}
                    onPress={() => router.push('/(tabs)/discovery')}
                    style={styles.seeAllBtn}
                  >
                    <Text style={styles.seeAllText}>See All</Text>
                    <Ionicons name="arrow-forward" size={14} color="#0A84FF" style={{ marginLeft: 3 }} />
                  </TouchableOpacity>
                )}
              </View>

              {loadingDiscovery ? (
                <View style={styles.centerLoading}>
                  <ActivityIndicator size="small" color="#0A84FF" />
                </View>
              ) : suggestedUsers.length > 0 ? (
                suggestedUsers.map((item) => renderUserRow(item, true))
              ) : (
                <View style={styles.emptyStateBoxMini}>
                  <Ionicons name="people-outline" size={24} color="#94A3B8" style={{ marginBottom: 6 }} />
                  <Text style={styles.emptyMiniTitle}>No mutual connections yet</Text>
                  <Text style={styles.emptyMiniText}>
                    As you follow fellow travelers and explore trips together, travelers you have mutual connections with will be suggested here.
                  </Text>
                </View>
              )}
            </View>

            {/* 2. Trending Explorers */}
            <View style={[styles.sectionContainer, { marginTop: 24 }]}>
              <View style={styles.sectionHeaderRow}>
                <Text style={styles.sectionHeading}>Trending Explorers</Text>
                {trendingUsers.length > 0 && (
                  <TouchableOpacity
                    activeOpacity={0.7}
                    onPress={() => router.push('/(tabs)/discovery')}
                    style={styles.seeAllBtn}
                  >
                    <Text style={styles.seeAllText}>See All</Text>
                    <Ionicons name="arrow-forward" size={14} color="#0A84FF" style={{ marginLeft: 3 }} />
                  </TouchableOpacity>
                )}
              </View>

              {loadingDiscovery ? (
                <View style={styles.centerLoading}>
                  <ActivityIndicator size="small" color="#0A84FF" />
                </View>
              ) : trendingUsers.length > 0 ? (
                trendingUsers.map((item) => renderUserRow(item, false))
              ) : (
                <View style={styles.emptyStateBoxMini}>
                  <Ionicons name="compass-outline" size={24} color="#94A3B8" style={{ marginBottom: 6 }} />
                  <Text style={styles.emptyMiniTitle}>Trending explorers</Text>
                  <Text style={styles.emptyMiniText}>
                    Verified travelers actively connecting on MaybeWe will appear here based on genuine follow relationships.
                  </Text>
                </View>
              )}
            </View>
          </>
        )}
      </ScrollView>

      {/* Discoverability & Privacy Settings Modal */}
      <Modal
        visible={privacyModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setPrivacyModalVisible(false)}
      >
        <TouchableOpacity
          style={styles.modalOverlay}
          activeOpacity={1}
          onPress={() => setPrivacyModalVisible(false)}
        >
          <View style={styles.modalCard} onStartShouldSetResponder={() => true}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Discoverability & Privacy</Text>
              <TouchableOpacity
                onPress={() => setPrivacyModalVisible(false)}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Ionicons name="close" size={22} color="#5A6E85" />
              </TouchableOpacity>
            </View>

            <Text style={styles.modalDescription}>
              Control how you appear to other travelers in search and recommended connections.
            </Text>

            <View style={styles.modalSettingRow}>
              <View style={{ flex: 1, marginRight: 16 }}>
                <Text style={styles.modalSettingLabel}>Show in Discovery</Text>
                <Text style={styles.modalSettingHint}>
                  Allow other verified travelers to find your profile via MaybeWe ID search and suggestions.
                </Text>
              </View>
              <Switch
                value={discoveryVisibility}
                onValueChange={handleToggleDiscoveryVisibility}
                trackColor={{ false: '#CBD5E1', true: '#0A84FF' }}
                thumbColor="#FFFFFF"
                disabled={savingPrivacy}
              />
            </View>

            <TouchableOpacity
              style={styles.modalActionRow}
              activeOpacity={0.7}
              onPress={() => {
                setPrivacyModalVisible(false);
                loadDiscovery();
              }}
            >
              <Ionicons name="refresh-outline" size={20} color="#0A84FF" style={{ marginRight: 12 }} />
              <Text style={styles.modalActionText}>Refresh Recommendations</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.modalActionRow}
              activeOpacity={0.7}
              onPress={() => {
                setPrivacyModalVisible(false);
                router.push('/(tabs)/profile');
              }}
            >
              <Ionicons name="shield-checkmark-outline" size={20} color="#1A2B42" style={{ marginRight: 12 }} />
              <Text style={[styles.modalActionText, { color: '#1A2B42' }]}>View Full Privacy & Safety</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>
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
    opacity: 0.9,
    width: '100%',
    height: '100%',
  },
  headerBar: {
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
    ...Platform.select({
      web: { boxShadow: '0 2px 8px rgba(0, 0, 0, 0.06)' },
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.08, shadowRadius: 4 },
      android: { elevation: 2 },
    }),
  },
  titleSection: {
    paddingHorizontal: 20,
    marginTop: 4,
    marginBottom: 12,
    zIndex: 2,
  },
  pageHeading: {
    fontFamily: FONTS.extraBold,
    fontSize: 28,
    fontWeight: '800',
    color: '#1A2B42',
    letterSpacing: -0.6,
  },
  pageSubtitle: {
    fontFamily: FONTS.medium,
    fontSize: 13.5,
    color: '#5A6E85',
    marginTop: 3,
  },
  searchContainer: {
    paddingHorizontal: 20,
    marginBottom: 8,
    zIndex: 2,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.95)',
    borderRadius: RADII.full,
    paddingHorizontal: 16,
    paddingVertical: Platform.OS === 'ios' ? 12 : 9,
    borderWidth: 1,
    borderColor: 'rgba(10, 132, 255, 0.14)',
    ...Platform.select({
      web: { boxShadow: '0 4px 16px rgba(10, 132, 255, 0.06)' },
      ios: { shadowColor: '#0A84FF', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.08, shadowRadius: 8 },
      android: { elevation: 2 },
    }),
  },
  searchIcon: {
    marginRight: 10,
  },
  searchInput: {
    flex: 1,
    fontFamily: FONTS.medium,
    fontSize: 14.5,
    color: '#1A2B42',
    padding: 0,
  },
  scrollBody: {
    paddingTop: 4,
    paddingHorizontal: 20,
  },
  sectionContainer: {
    marginTop: 10,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  sectionHeading: {
    fontFamily: FONTS.extraBold,
    fontSize: 19,
    fontWeight: '800',
    color: '#1A2B42',
    letterSpacing: -0.3,
  },
  seeAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 4,
  },
  seeAllText: {
    fontFamily: FONTS.bold,
    fontSize: 14,
    color: '#0A84FF',
  },
  userRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(226, 232, 240, 0.6)',
  },
  userRowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 12,
  },
  userInfo: {
    marginLeft: 14,
    flex: 1,
  },
  userNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  userName: {
    fontFamily: FONTS.bold,
    fontSize: 15.5,
    fontWeight: '700',
    color: '#1A2B42',
  },
  userHandle: {
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: '#5A6E85',
    marginTop: 2,
  },
  mutualFriendsText: {
    fontFamily: FONTS.semiBold,
    fontSize: 12,
    color: '#0A84FF',
    marginTop: 2,
  },
  userBio: {
    fontFamily: FONTS.regular,
    fontSize: 12,
    color: '#8A99AD',
    marginTop: 2,
  },
  followBtn: {
    backgroundColor: '#0A84FF',
    paddingHorizontal: 22,
    paddingVertical: 9,
    borderRadius: RADII.full,
    minWidth: 84,
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      web: { boxShadow: '0 2px 8px rgba(10, 132, 255, 0.25)' },
      ios: { shadowColor: '#0A84FF', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.2, shadowRadius: 4 },
      android: { elevation: 2 },
    }),
  },
  followingBtn: {
    backgroundColor: '#E2E8F0',
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  followBtnText: {
    fontFamily: FONTS.bold,
    fontSize: 13.5,
    color: '#FFFFFF',
    fontWeight: '700',
  },
  followingBtnText: {
    color: '#1A2B42',
  },
  centerLoading: {
    paddingVertical: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchingText: {
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: '#7A8B9E',
    marginTop: 8,
  },
  emptyStateBox: {
    paddingVertical: 36,
    paddingHorizontal: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(10, 132, 255, 0.08)',
    marginTop: 10,
  },
  emptyTitle: {
    fontFamily: FONTS.bold,
    fontSize: 16,
    color: '#1A2B42',
    marginTop: 12,
  },
  emptySub: {
    fontFamily: FONTS.regular,
    fontSize: 13,
    color: '#7A8B9E',
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 18,
  },
  emptyStateBoxMini: {
    paddingVertical: 24,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.7)',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(226, 232, 240, 0.8)',
    marginTop: 6,
  },
  emptyMiniTitle: {
    fontFamily: FONTS.bold,
    fontSize: 14,
    color: '#1A2B42',
    marginBottom: 4,
  },
  emptyMiniText: {
    fontFamily: FONTS.regular,
    fontSize: 12.5,
    color: '#7A8B9E',
    textAlign: 'center',
    lineHeight: 17,
    maxWidth: 280,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 20,
  },
  modalCard: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 24,
    ...Platform.select({
      web: { boxShadow: '0 20px 40px rgba(0, 0, 0, 0.18)' },
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 10 }, shadowOpacity: 0.15, shadowRadius: 20 },
      android: { elevation: 8 },
    }),
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  modalTitle: {
    fontFamily: FONTS.extraBold,
    fontSize: 18,
    fontWeight: '800',
    color: '#1A2B42',
  },
  modalDescription: {
    fontFamily: FONTS.regular,
    fontSize: 13,
    color: '#64748B',
    lineHeight: 18,
    marginBottom: 20,
  },
  modalSettingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: '#F1F5F9',
    marginBottom: 16,
  },
  modalSettingLabel: {
    fontFamily: FONTS.bold,
    fontSize: 14.5,
    color: '#1A2B42',
    marginBottom: 2,
  },
  modalSettingHint: {
    fontFamily: FONTS.regular,
    fontSize: 12,
    color: '#8A99AD',
    lineHeight: 16,
  },
  modalActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
  },
  modalActionText: {
    fontFamily: FONTS.semiBold,
    fontSize: 14,
    color: '#0A84FF',
  },
  retrySearchBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#0A84FF',
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 20,
    marginTop: 14,
  },
  retrySearchBtnText: {
    fontFamily: FONTS.semiBold,
    fontSize: 13.5,
    color: '#FFFFFF',
  },
});
