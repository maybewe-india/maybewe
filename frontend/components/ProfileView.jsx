// ============================================================================
// MAYBEWE SHARED PROFILE VIEW (frontend/components/ProfileView.jsx)
// Unified blue-and-white profile experience for BOTH:
//   - Current user's own profile ((tabs)/profile.jsx)
//   - Other users' public profiles (profile/[id].jsx)
// Closely matches the approved reference design with 3 Traveler Stats cards:
//   1. Tours Completed
//   2. Countries Visited
//   3. Cities Explored
// ============================================================================

import React, { useState, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Image,
  Dimensions,
  Platform,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FONTS, RADII } from '../lib/theme';
import { formatCompactCount } from '../lib/profileStats';
import { resolveDestinationImageUri } from '../lib/destinationImageResolver';
import Avatar from './ui/Avatar';
import ProfileImageViewerModal from './ProfileImageViewerModal';

const { width: SCREEN_W } = Dimensions.get('window');

export default function ProfileView({
  profileData,
  isOwnProfile = false,
  loading = false,
  refreshing = false,
  onRefresh = null,
  showBackButton = false,
  onBack = null,
  onOpenMenu = null,
  matchPercentage = null,
  postsCount = 0,
  followersCount = 0,
  followingCount = 0,
  stats = { toursCompleted: 0, countriesVisited: 0, citiesExplored: 0, upcomingTrips: [], completedTrips: [] },
  userPosts = [],
  privacySettings = null,
  isFollowing = false,
  followActionLoading = false,
  onToggleFollow = null,
  onMessage = null,
  onEditProfile = null,
  onPressFollowers = null,
  onPressFollowing = null,
  onPressPost = null,
  onPressTrip = null,
  bottomPadding = 24,
}) {
  const insets = useSafeAreaInsets();
  const scrollRef = useRef(null);
  const [tripInfoTab, setTripInfoTab] = useState('overview'); // 'overview' | 'trips' | 'posts'
  const [tripInfoY, setTripInfoY] = useState(0);
  const [avatarViewerOpen, setAvatarViewerOpen] = useState(false);

  const isDesktop = SCREEN_W >= 768;

  const displayName = profileData?.name || 'Traveler';
  const isVerified =
    profileData?.verification_status === 'verified' ||
    Boolean(profileData?.is_verified);

  const showLocation = isOwnProfile || privacySettings?.show_location !== false;
  const displayCity = profileData?.city || '';
  const displayState = profileData?.state || '';
  const displayLocation = showLocation && displayCity
    ? (displayState ? `${displayCity}, ${displayState}` : displayCity)
    : null;

  const coverUri =
    profileData?.cover_url ||
    profileData?.avatar_url ||
    resolveDestinationImageUri(displayCity || 'India');

  const travelStyles = Array.isArray(profileData?.travel_styles) ? profileData.travel_styles : [];
  const travelInterests = Array.isArray(profileData?.languages) ? profileData.languages : [];
  const allTrips = [...(stats.upcomingTrips || []), ...(stats.completedTrips || [])];

  const handlePressPostsStat = () => {
    setTripInfoTab('posts');
    if (scrollRef.current && tripInfoY > 0) {
      scrollRef.current.scrollTo({ y: Math.max(0, tripInfoY - 12), animated: true });
    }
  };

  if (loading && !profileData) {
    return (
      <View style={styles.loadingRoot}>
        <ActivityIndicator size="large" color="#0A84FF" />
        <Text style={styles.loadingText}>Loading profile...</Text>
      </View>
    );
  }

  return (
    <LinearGradient
      colors={['#EAF3FF', '#F8FBFF', '#E8F2FF']}
      style={styles.root}
    >
      <ScrollView
        ref={scrollRef}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Math.max(insets.bottom, 16) + bottomPadding },
        ]}
        refreshControl={
          onRefresh ? (
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#0A84FF" />
          ) : undefined
        }
      >
        <View style={[styles.responsiveContainer, isDesktop && styles.responsiveContainerDesktop]}>
          {/* ============================================================== */}
          {/* 1. COVER IMAGE & OVERLAPPING IDENTITY CARD */}
          {/* ============================================================== */}
          <View style={styles.heroWrapper}>
            <View style={[styles.coverImageBox, isDesktop && styles.coverImageBoxDesktop]}>
              {coverUri ? (
                <Image
                  source={typeof coverUri === 'string' ? { uri: coverUri } : coverUri}
                  style={styles.coverImage}
                  resizeMode="cover"
                />
              ) : (
                <LinearGradient colors={['#0A84FF', '#38BDF8']} style={styles.coverImage} />
              )}

              {/* Subtle top gradient for icon legibility */}
              <LinearGradient
                colors={['rgba(15, 23, 42, 0.35)', 'transparent']}
                style={styles.coverTopOverlay}
              />

              {/* Top Bar Overlay Buttons */}
              <View style={[styles.coverTopBar, { paddingTop: Math.max(insets.top, 14) + 4 }]}>
                {showBackButton && onBack ? (
                  <TouchableOpacity
                    onPress={onBack}
                    style={styles.glassCircleBtn}
                    activeOpacity={0.8}
                    accessibilityRole="button"
                    accessibilityLabel="Go back"
                  >
                    <Ionicons name="chevron-back" size={22} color="#FFFFFF" />
                  </TouchableOpacity>
                ) : (
                  <View style={{ width: 40 }} />
                )}

                {onOpenMenu ? (
                  <TouchableOpacity
                    onPress={onOpenMenu}
                    style={styles.glassCircleBtn}
                    activeOpacity={0.8}
                    accessibilityRole="button"
                    accessibilityLabel="Profile options"
                  >
                    <Ionicons name="ellipsis-vertical" size={20} color="#FFFFFF" />
                  </TouchableOpacity>
                ) : null}
              </View>
            </View>

            {/* Overlapping White Identity Card */}
            <View style={styles.identityCard}>
              {/* Match Percentage Badge (Only when valid match computed) */}
              {matchPercentage != null && !isOwnProfile ? (
                <View style={styles.matchBadge}>
                  <Text style={styles.matchBadgeText}>{matchPercentage}% Match</Text>
                </View>
              ) : null}

              <View style={styles.identityRow}>
                <TouchableOpacity
                  activeOpacity={0.85}
                  onPress={() => setAvatarViewerOpen(true)}
                  accessibilityRole="button"
                  accessibilityLabel="View profile photo"
                >
                  <Avatar
                    uri={profileData?.avatar_url}
                    name={displayName}
                    size={54}
                    showVerified={isVerified}
                  />
                </TouchableOpacity>
                <View style={styles.identityTextCol}>
                  <View style={styles.nameRow}>
                    <Text style={styles.profileName} numberOfLines={1}>
                      {displayName}
                    </Text>
                    {isVerified ? (
                      <Ionicons name="checkmark-circle" size={18} color="#0A84FF" style={{ marginLeft: 5 }} />
                    ) : null}
                  </View>

                  {displayLocation ? (
                    <View style={styles.locationRow}>
                      <Ionicons name="location-outline" size={14} color="#64748B" />
                      <Text style={styles.locationText} numberOfLines={1}>
                        {displayLocation}
                      </Text>
                    </View>
                  ) : profileData?.username ? (
                    <Text style={styles.locationText}>@{profileData.username.replace(/^@/, '')}</Text>
                  ) : null}
                </View>
              </View>

              {/* Profile Primary Action Row */}
              <View style={styles.identityActionsRow}>
                {isOwnProfile ? (
                  <TouchableOpacity
                    onPress={onEditProfile}
                    style={styles.editProfilePill}
                    activeOpacity={0.85}
                    accessibilityRole="button"
                    accessibilityLabel="Edit Profile"
                  >
                    <Ionicons name="create-outline" size={15} color="#0A84FF" />
                    <Text style={styles.editProfilePillText}>Edit Profile</Text>
                  </TouchableOpacity>
                ) : (
                  <>
                    <TouchableOpacity
                      onPress={onToggleFollow}
                      disabled={followActionLoading}
                      style={[
                        styles.followBtn,
                        isFollowing && styles.followingBtn,
                      ]}
                      activeOpacity={0.85}
                      accessibilityRole="button"
                      accessibilityLabel={isFollowing ? 'Following' : 'Follow'}
                    >
                      {followActionLoading ? (
                        <ActivityIndicator size="small" color={isFollowing ? '#0A84FF' : '#FFFFFF'} />
                      ) : (
                        <>
                          <Ionicons
                            name={isFollowing ? 'checkmark' : 'person-add-outline'}
                            size={15}
                            color={isFollowing ? '#0A84FF' : '#FFFFFF'}
                          />
                          <Text style={[styles.followBtnText, isFollowing && styles.followingBtnText]}>
                            {isFollowing ? 'Following' : 'Follow'}
                          </Text>
                        </>
                      )}
                    </TouchableOpacity>

                    <TouchableOpacity
                      onPress={onMessage}
                      style={styles.messageBtn}
                      activeOpacity={0.85}
                      accessibilityRole="button"
                      accessibilityLabel="Message"
                    >
                      <Ionicons name="chatbubble-outline" size={15} color="#0F172A" />
                      <Text style={styles.messageBtnText}>Message</Text>
                    </TouchableOpacity>
                  </>
                )}
              </View>
            </View>
          </View>

          {/* ============================================================== */}
          {/* 2. SOCIAL STATS HORIZONTAL CARD (Posts | Followers | Following) */}
          {/* ============================================================== */}
          <View style={styles.socialCard}>
            <TouchableOpacity
              onPress={handlePressPostsStat}
              style={styles.socialStatCol}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityLabel={`${postsCount} Posts`}
            >
              <Ionicons name="images-outline" size={20} color="#0A84FF" style={styles.socialIcon} />
              <View>
                <Text style={styles.socialValue}>{formatCompactCount(postsCount)}</Text>
                <Text style={styles.socialLabel}>Posts</Text>
              </View>
            </TouchableOpacity>

            <View style={styles.socialDivider} />

            <TouchableOpacity
              onPress={onPressFollowers}
              style={styles.socialStatCol}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityLabel={`${followersCount} Followers`}
            >
              <Ionicons name="people-outline" size={20} color="#0A84FF" style={styles.socialIcon} />
              <View>
                <Text style={styles.socialValue}>{formatCompactCount(followersCount)}</Text>
                <Text style={styles.socialLabel}>Followers</Text>
              </View>
            </TouchableOpacity>

            <View style={styles.socialDivider} />

            <TouchableOpacity
              onPress={onPressFollowing}
              style={styles.socialStatCol}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityLabel={`${followingCount} Following`}
            >
              <Ionicons name="person-add-outline" size={20} color="#0A84FF" style={styles.socialIcon} />
              <View>
                <Text style={styles.socialValue}>{formatCompactCount(followingCount)}</Text>
                <Text style={styles.socialLabel}>Following</Text>
              </View>
            </TouchableOpacity>
          </View>

          {/* ============================================================== */}
          {/* 3. TRAVELER STATS (EXACTLY 3 CARDS — NO TRAVEL EXPERIENCE) */}
          {/* ============================================================== */}
          <View style={styles.sectionBlock}>
            <Text style={styles.sectionHeading}>Traveler Stats</Text>

            <View style={styles.statsTopRow}>
              {/* Card 1: Tours Completed (Soft Blue Highlighted Card) */}
              <LinearGradient
                colors={['#E0F2FE', '#FFFFFF']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={[styles.statCard, styles.statCardHalf, styles.statCardHighlight]}
              >
                <View style={styles.statCardContent}>
                  <Text style={styles.statNumber}>{stats.toursCompleted}</Text>
                  <Text style={styles.statTitle}>Tours{'\n'}Completed</Text>
                </View>
                <View style={styles.statIconWrap}>
                  <Ionicons name="trail-sign-outline" size={26} color="#60A5FA" />
                </View>
              </LinearGradient>

              {/* Card 2: Countries Visited */}
              <View style={[styles.statCard, styles.statCardHalf]}>
                <View style={styles.statCardContent}>
                  <Text style={styles.statNumber}>{stats.countriesVisited}</Text>
                  <Text style={styles.statTitle}>Countries{'\n'}Visited</Text>
                </View>
                <View style={styles.statIconWrap}>
                  <Ionicons name="globe-outline" size={26} color="#60A5FA" />
                </View>
              </View>
            </View>

            {/* Card 3: Cities Explored (Clean Full-Width Card — Zero Empty 4th Slot) */}
            <View style={[styles.statCard, styles.statCardFull]}>
              <View style={styles.statCardFullLeft}>
                <Text style={styles.statNumber}>{stats.citiesExplored}</Text>
                <Text style={styles.statTitleInline}>Cities Explored</Text>
              </View>
              <View style={styles.statIconWrap}>
                <Ionicons name="business-outline" size={26} color="#60A5FA" />
              </View>
            </View>
          </View>

          {/* ============================================================== */}
          {/* 4. TRIP INFO SECTION */}
          {/* ============================================================== */}
          <View
            style={styles.sectionBlock}
            onLayout={(e) => setTripInfoY(e.nativeEvent.layout.y)}
          >
            <View style={styles.tripInfoHeaderRow}>
              <Text style={styles.sectionHeading}>Trip Info</Text>

              <View style={styles.tripInfoTabs}>
                {[
                  { id: 'overview', label: 'Overview' },
                  { id: 'trips', label: `Trips (${allTrips.length})` },
                  { id: 'posts', label: `Posts (${userPosts.length})` },
                ].map((tab) => {
                  const active = tripInfoTab === tab.id;
                  return (
                    <TouchableOpacity
                      key={tab.id}
                      onPress={() => setTripInfoTab(tab.id)}
                      style={[styles.infoTabPill, active && styles.infoTabPillActive]}
                      activeOpacity={0.8}
                    >
                      <Text style={[styles.infoTabText, active && styles.infoTabTextActive]}>
                        {tab.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            {/* OVERVIEW SUB-VIEW */}
            {tripInfoTab === 'overview' && (
              <View style={styles.infoCard}>
                {profileData?.bio ? (
                  <View style={styles.infoGroup}>
                    <Text style={styles.infoGroupLabel}>About</Text>
                    <Text style={styles.bioText}>{profileData.bio}</Text>
                  </View>
                ) : null}

                {travelStyles.length > 0 && (
                  <View style={styles.infoGroup}>
                    <Text style={styles.infoGroupLabel}>Travel Preferences</Text>
                    <View style={styles.chipsWrap}>
                      {travelStyles.map((styleName) => (
                        <View key={styleName} style={styles.blueChip}>
                          <Text style={styles.blueChipText}>{styleName}</Text>
                        </View>
                      ))}
                    </View>
                  </View>
                )}

                {travelInterests.length > 0 && (
                  <View style={styles.infoGroup}>
                    <Text style={styles.infoGroupLabel}>Travel Interests</Text>
                    <View style={styles.chipsWrap}>
                      {travelInterests.map((item) => (
                        <View key={item} style={styles.neutralChip}>
                          <Text style={styles.neutralChipText}>{item}</Text>
                        </View>
                      ))}
                    </View>
                  </View>
                )}

                {/* Upcoming Trips Preview */}
                <View style={styles.infoGroup}>
                  <Text style={styles.infoGroupLabel}>
                    Upcoming Trips ({(stats.upcomingTrips || []).length})
                  </Text>
                  {(stats.upcomingTrips || []).length === 0 ? (
                    <Text style={styles.emptyInfoText}>No upcoming trips scheduled.</Text>
                  ) : (
                    stats.upcomingTrips.slice(0, 3).map((trip) => (
                      <TouchableOpacity
                        key={trip.id}
                        style={styles.tripRow}
                        onPress={() => onPressTrip && onPressTrip(trip)}
                        activeOpacity={0.8}
                      >
                        <View style={styles.tripIconBox}>
                          <Ionicons name="airplane-outline" size={16} color="#0A84FF" />
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.tripRowTitle} numberOfLines={1}>
                            {trip.title || trip.destination}
                          </Text>
                          <Text style={styles.tripRowSub}>
                            {trip.destination} • {trip.date_from || trip.start_date || 'Dates TBA'}
                          </Text>
                        </View>
                        <Ionicons name="chevron-forward" size={16} color="#94A3B8" />
                      </TouchableOpacity>
                    ))
                  )}
                </View>
              </View>
            )}

            {/* TRIPS SUB-VIEW */}
            {tripInfoTab === 'trips' && (
              <View style={styles.infoCard}>
                {allTrips.length === 0 ? (
                  <Text style={styles.emptyInfoText}>No trips recorded yet.</Text>
                ) : (
                  allTrips.map((trip) => {
                    const isCompleted = (stats.completedTrips || []).some((c) => c.id === trip.id);
                    return (
                      <TouchableOpacity
                        key={trip.id}
                        style={styles.tripRow}
                        onPress={() => onPressTrip && onPressTrip(trip)}
                        activeOpacity={0.8}
                      >
                        <View style={[styles.tripIconBox, isCompleted && { backgroundColor: '#ECFDF5' }]}>
                          <Ionicons
                            name={isCompleted ? 'checkmark-circle-outline' : 'calendar-outline'}
                            size={16}
                            color={isCompleted ? '#059669' : '#0A84FF'}
                          />
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.tripRowTitle} numberOfLines={1}>
                            {trip.title || trip.destination}
                          </Text>
                          <Text style={styles.tripRowSub}>
                            {trip.destination} • {trip.date_from || trip.start_date || ''}
                          </Text>
                        </View>
                        <View style={[styles.tripStatusPill, isCompleted && styles.tripStatusDone]}>
                          <Text style={[styles.tripStatusText, isCompleted && styles.tripStatusDoneText]}>
                            {isCompleted ? 'Completed' : 'Upcoming'}
                          </Text>
                        </View>
                      </TouchableOpacity>
                    );
                  })
                )}
              </View>
            )}

            {/* POSTS SUB-VIEW */}
            {tripInfoTab === 'posts' && (
              <View style={styles.infoCard}>
                {userPosts.length === 0 ? (
                  <Text style={styles.emptyInfoText}>No posts shared yet.</Text>
                ) : (
                  <View style={styles.postsGrid}>
                    {userPosts.map((post) => {
                      const mediaList = Array.isArray(post.media) ? post.media : [];
                      const firstMedia = mediaList.length > 0 ? mediaList[0] : null;
                      const imgUri = firstMedia?.url || firstMedia?.media_url || post.image_url;
                      return (
                        <TouchableOpacity
                          key={post.id}
                          style={styles.postTile}
                          onPress={() => onPressPost && onPressPost(post)}
                          activeOpacity={0.85}
                        >
                          {imgUri ? (
                            <Image source={{ uri: imgUri }} style={styles.postTileImg} resizeMode="cover" />
                          ) : (
                            <View style={styles.postTileFallback}>
                              <Ionicons name="document-text-outline" size={22} color="#0A84FF" />
                              <Text style={styles.postTileText} numberOfLines={2}>
                                {post.content || 'Travel Moment'}
                              </Text>
                            </View>
                          )}
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                )}
              </View>
            )}
          </View>
        </View>
      </ScrollView>

      {/* Fullscreen Instagram-Style Profile Photo Viewer */}
      <ProfileImageViewerModal
        visible={avatarViewerOpen}
        onClose={() => setAvatarViewerOpen(false)}
        imageUri={profileData?.avatar_url}
        name={displayName}
        username={profileData?.username}
      />
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  loadingRoot: {
    flex: 1,
    backgroundColor: '#F4F8FC',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  loadingText: {
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: '#64748B',
  },
  scrollContent: {
    flexGrow: 1,
  },
  responsiveContainer: {
    width: '100%',
    alignSelf: 'center',
  },
  responsiveContainerDesktop: {
    maxWidth: 680,
    paddingHorizontal: 16,
    paddingTop: 12,
  },
  heroWrapper: {
    position: 'relative',
    marginBottom: 16,
  },
  coverImageBox: {
    width: '100%',
    height: 300,
    overflow: 'hidden',
    borderBottomLeftRadius: 32,
    borderBottomRightRadius: 32,
    backgroundColor: '#DBEAFE',
  },
  coverImageBoxDesktop: {
    height: 330,
    borderRadius: 28,
  },
  coverImage: {
    width: '100%',
    height: '100%',
  },
  coverTopOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 96,
  },
  coverTopBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
  },
  glassCircleBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(15, 23, 42, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  identityCard: {
    marginHorizontal: 24,
    marginTop: -52,
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    paddingHorizontal: 18,
    paddingTop: 18,
    paddingBottom: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    ...Platform.select({
      web: { boxShadow: '0 8px 24px rgba(15, 23, 42, 0.08)' },
      ios: { shadowColor: '#0F172A', shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.08, shadowRadius: 14 },
      android: { elevation: 4 },
    }),
  },
  matchBadge: {
    alignSelf: 'center',
    backgroundColor: '#BAE6FD',
    paddingHorizontal: 14,
    paddingVertical: 4,
    borderRadius: 14,
    marginTop: -32,
    marginBottom: 10,
  },
  matchBadgeText: {
    fontFamily: FONTS.bold,
    fontSize: 12,
    color: '#0F172A',
  },
  identityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  identityTextCol: {
    flex: 1,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  profileName: {
    fontFamily: FONTS.bold,
    fontSize: 22,
    color: '#0F172A',
    letterSpacing: -0.3,
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 3,
  },
  locationText: {
    fontFamily: FONTS.regular,
    fontSize: 13,
    color: '#64748B',
  },
  identityActionsRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  editProfilePill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#EFF6FF',
    paddingVertical: 9,
    borderRadius: 12,
  },
  editProfilePillText: {
    fontFamily: FONTS.bold,
    fontSize: 13,
    color: '#0A84FF',
  },
  followBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#0A84FF',
    paddingVertical: 9,
    borderRadius: 12,
  },
  followingBtn: {
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  followBtnText: {
    fontFamily: FONTS.bold,
    fontSize: 13,
    color: '#FFFFFF',
  },
  followingBtnText: {
    color: '#0A84FF',
  },
  messageBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#F1F5F9',
    paddingVertical: 9,
    borderRadius: 12,
  },
  messageBtnText: {
    fontFamily: FONTS.bold,
    fontSize: 13,
    color: '#0F172A',
  },
  socialCard: {
    marginHorizontal: 16,
    marginBottom: 20,
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    paddingVertical: 14,
    paddingHorizontal: 10,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    ...Platform.select({
      web: { boxShadow: '0 4px 16px rgba(15, 23, 42, 0.05)' },
      ios: { shadowColor: '#0F172A', shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.05, shadowRadius: 10 },
      android: { elevation: 2 },
    }),
  },
  socialStatCol: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  socialIcon: {
    marginTop: 1,
  },
  socialValue: {
    fontFamily: FONTS.bold,
    fontSize: 16,
    color: '#0F172A',
  },
  socialLabel: {
    fontFamily: FONTS.regular,
    fontSize: 11,
    color: '#64748B',
  },
  socialDivider: {
    width: 1,
    height: 30,
    backgroundColor: '#E2E8F0',
  },
  sectionBlock: {
    paddingHorizontal: 16,
    marginBottom: 20,
  },
  sectionHeading: {
    fontFamily: FONTS.bold,
    fontSize: 18,
    color: '#0F172A',
    marginBottom: 12,
  },
  statsTopRow: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 12,
  },
  statCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    ...Platform.select({
      web: { boxShadow: '0 4px 14px rgba(15, 23, 42, 0.04)' },
      ios: { shadowColor: '#0F172A', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.04, shadowRadius: 8 },
      android: { elevation: 2 },
    }),
  },
  statCardHalf: {
    flex: 1,
    minHeight: 104,
  },
  statCardHighlight: {
    borderColor: '#BFDBFE',
  },
  statCardFull: {
    width: '100%',
    minHeight: 74,
  },
  statCardContent: {
    flex: 1,
  },
  statCardFullLeft: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 10,
    flex: 1,
  },
  statNumber: {
    fontFamily: FONTS.bold,
    fontSize: 22,
    color: '#0F172A',
  },
  statTitle: {
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: '#334155',
    marginTop: 4,
    lineHeight: 17,
  },
  statTitleInline: {
    fontFamily: FONTS.medium,
    fontSize: 14,
    color: '#334155',
  },
  statIconWrap: {
    width: 42,
    height: 42,
    borderRadius: 14,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tripInfoHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 10,
  },
  tripInfoTabs: {
    flexDirection: 'row',
    gap: 6,
  },
  infoTabPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  infoTabPillActive: {
    backgroundColor: '#0A84FF',
    borderColor: '#0A84FF',
  },
  infoTabText: {
    fontFamily: FONTS.medium,
    fontSize: 11,
    color: '#475569',
  },
  infoTabTextActive: {
    color: '#FFFFFF',
    fontFamily: FONTS.semiBold,
  },
  infoCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 14,
  },
  infoGroup: {
    gap: 6,
  },
  infoGroupLabel: {
    fontFamily: FONTS.bold,
    fontSize: 12,
    color: '#64748B',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  bioText: {
    fontFamily: FONTS.regular,
    fontSize: 14,
    color: '#1E293B',
    lineHeight: 20,
  },
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  blueChip: {
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 12,
  },
  blueChipText: {
    fontFamily: FONTS.semiBold,
    fontSize: 12,
    color: '#0A84FF',
  },
  neutralChip: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: 12,
  },
  neutralChipText: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: '#334155',
  },
  emptyInfoText: {
    fontFamily: FONTS.regular,
    fontSize: 13,
    color: '#64748B',
  },
  tripRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  tripIconBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tripRowTitle: {
    fontFamily: FONTS.bold,
    fontSize: 14,
    color: '#0F172A',
  },
  tripRowSub: {
    fontFamily: FONTS.regular,
    fontSize: 12,
    color: '#64748B',
    marginTop: 1,
  },
  tripStatusPill: {
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  tripStatusDone: {
    backgroundColor: '#ECFDF5',
  },
  tripStatusText: {
    fontFamily: FONTS.semiBold,
    fontSize: 11,
    color: '#0A84FF',
  },
  tripStatusDoneText: {
    color: '#059669',
  },
  postsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  postTile: {
    width: '31.5%',
    aspectRatio: 1,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: '#F1F5F9',
  },
  postTileImg: {
    width: '100%',
    height: '100%',
  },
  postTileFallback: {
    flex: 1,
    padding: 8,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  postTileText: {
    fontFamily: FONTS.regular,
    fontSize: 10,
    color: '#334155',
    textAlign: 'center',
  },
});
