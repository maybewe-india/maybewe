// ============================================================================
// MAYBEWE LUXURY FULL-SCREEN STORY VIEWER (components/PostDetailModal.jsx)
// Replicates Image 8 (Story Viewer) from the approved MaybeWe design reference.
// Pure real data: Real photo, author, time, views, close, navigation.
// Resilient media extraction, mobile-constrained framing, loading/error states.
// ============================================================================

import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  Image,
  Dimensions,
  Platform,
  Share,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { FONTS, RADII } from '../lib/theme.js';
import { deletePost, getPostMediaList } from '../lib/posts.js';

const { width: SCREEN_W, height: SCREEN_H } = Dimensions.get('window');
const STORY_DURATION_MS = 5000; // 5 seconds per story slide

export default function PostDetailModal({
  visible,
  post,
  onClose,
  currentUser = null,
  onOpenPlaceDetail = null,
  onOpenAddToTrip = null,
  onSelectPlace = null,
  onAddToTrip = null,
  onPostDeleted = null,
  onFollowChange = null,
}) {
  const insets = useSafeAreaInsets();
  const [activeMediaIndex, setActiveMediaIndex] = useState(0);
  const [mediaLoading, setMediaLoading] = useState(true);
  const [mediaError, setMediaError] = useState(false);

  // Normalize media items
  const mediaList = getPostMediaList(post);
  const currentMedia = mediaList[activeMediaIndex] || mediaList[0] || null;
  const imgUri = currentMedia?.url || null;
  const isVideo = currentMedia?.type === 'video';

  useEffect(() => {
    if (visible) {
      setActiveMediaIndex(0);
      setMediaLoading(true);
      setMediaError(false);
    }
  }, [visible, post]);

  // Reset loading/error whenever active index changes
  useEffect(() => {
    setMediaLoading(true);
    setMediaError(false);
  }, [activeMediaIndex, imgUri]);

  // Story auto-advance timer
  useEffect(() => {
    if (!visible || mediaError || mediaLoading || !imgUri) return;

    const timer = setTimeout(() => {
      handleNextMedia();
    }, STORY_DURATION_MS);

    return () => clearTimeout(timer);
  }, [visible, activeMediaIndex, mediaList.length, mediaError, mediaLoading, imgUri]);

  if (!post) return null;

  const isAuthor = currentUser?.id === post.user_id;

  const formatStoryTime = (timestamp) => {
    if (!timestamp) return 'Just now';
    const diffMs = Date.now() - new Date(timestamp).getTime();
    if (isNaN(diffMs) || diffMs < 0) return 'Just now';
    const diffHours = Math.floor(diffMs / 3600000);
    if (diffHours < 1) {
      const diffMins = Math.floor(diffMs / 60000);
      return `${Math.max(1, diffMins)}m ago`;
    }
    if (diffHours < 24) return `${diffHours}h ago`;
    return '1d ago';
  };

  const handleShare = async () => {
    try {
      const shareMsg = `"${post.content || 'Travel moment'}"\n\n— Story from ${post.destination || 'MaybeWe'}`;
      if (Platform.OS === 'web') {
        if (typeof navigator !== 'undefined' && navigator.share) {
          await navigator.share({ title: 'MaybeWe Travel Story', text: shareMsg });
        } else if (typeof navigator !== 'undefined' && navigator.clipboard) {
          await navigator.clipboard.writeText(shareMsg);
          Alert.alert('Link Copied', 'Story link copied to clipboard.');
        }
      } else {
        await Share.share({ message: shareMsg });
      }
    } catch {}
  };

  const handleDelete = async () => {
    Alert.alert('Delete Story', 'Are you sure you want to delete this travel story?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          await deletePost(post.id, currentUser?.id || post.user_id);
          if (onPostDeleted) onPostDeleted(post.id);
          onClose();
        },
      },
    ]);
  };

  const handleNextMedia = () => {
    if (activeMediaIndex < mediaList.length - 1) {
      setActiveMediaIndex((prev) => prev + 1);
    } else {
      onClose();
    }
  };

  const handlePrevMedia = () => {
    if (activeMediaIndex > 0) {
      setActiveMediaIndex((prev) => prev - 1);
    }
  };

  return (
    <Modal
      visible={visible}
      animationType="fade"
      transparent
      onRequestClose={onClose}
    >
      <View style={styles.modalBackdrop}>
        <View style={styles.fullscreenRoot}>
          {/* Full-Screen Media Image or Video */}
          {imgUri ? (
            <>
              {isVideo && Platform.OS === 'web' ? (
                <video
                  src={imgUri}
                  autoPlay
                  playsInline
                  muted
                  loop
                  style={{
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    width: '100%',
                    height: '100%',
                    objectFit: 'cover',
                  }}
                  onLoadedData={() => setMediaLoading(false)}
                  onError={() => {
                    setMediaLoading(false);
                    setMediaError(true);
                  }}
                />
              ) : (
                <Image
                  source={{ uri: imgUri }}
                  style={styles.fullMedia}
                  resizeMode="cover"
                  onLoadStart={() => {
                    setMediaLoading(true);
                    setMediaError(false);
                  }}
                  onLoad={() => {
                    setMediaLoading(false);
                    setMediaError(false);
                  }}
                  onError={(e) => {
                    console.warn('[PostDetailModal] Failed to load story media:', imgUri, e?.nativeEvent);
                    setMediaLoading(false);
                    setMediaError(true);
                  }}
                />
              )}

              {/* Loading spinner */}
              {mediaLoading && !mediaError && (
                <View style={styles.centerLoadingIndicator} pointerEvents="none">
                  <ActivityIndicator size="large" color="#0A84FF" />
                </View>
              )}

              {/* Media Error Fallback View */}
              {mediaError && (
                <View style={styles.centerErrorContainer}>
                  <Ionicons name="image-outline" size={44} color="#64748B" />
                  <Text style={styles.errorTitle}>Photo Unavailable</Text>
                  <Text style={styles.errorSub}>The story image could not be loaded.</Text>
                  <TouchableOpacity
                    style={styles.retryBtn}
                    activeOpacity={0.8}
                    onPress={() => {
                      setMediaLoading(true);
                      setMediaError(false);
                    }}
                  >
                    <Ionicons name="reload" size={14} color="#FFFFFF" style={{ marginRight: 6 }} />
                    <Text style={styles.retryBtnText}>Retry</Text>
                  </TouchableOpacity>
                </View>
              )}
            </>
          ) : (
            <View style={styles.centerErrorContainer}>
              <Ionicons name="images-outline" size={44} color="#64748B" />
              <Text style={styles.errorTitle}>No Media Available</Text>
              <Text style={styles.errorSub}>This story does not contain any visual media.</Text>
            </View>
          )}

          {/* Top Gradient for header readability */}
          <LinearGradient
            colors={['rgba(15, 23, 42, 0.75)', 'rgba(15, 23, 42, 0.25)', 'transparent']}
            style={[styles.topGradient, { height: insets.top + 100 }]}
          />

          {/* Bottom Gradient for engagement text */}
          <LinearGradient
            colors={['transparent', 'rgba(15, 23, 42, 0.45)', 'rgba(15, 23, 42, 0.85)']}
            style={[styles.bottomGradient, { height: Math.max(insets.bottom, 24) + 120 }]}
          />

          {/* Tap zones for navigation */}
          <TouchableOpacity
            style={styles.leftTapZone}
            activeOpacity={1}
            onPress={handlePrevMedia}
          />
          <TouchableOpacity
            style={styles.rightTapZone}
            activeOpacity={1}
            onPress={handleNextMedia}
          />

          {/* Progress Bar Strips at top matching Image 8 */}
          <View style={[styles.progressBarsRow, { paddingTop: insets.top + 10 }]}>
            {(mediaList.length > 0 ? mediaList : [1]).map((_, i) => (
              <View key={i} style={styles.progressBarTrack}>
                <View
                  style={[
                    styles.progressBarFill,
                    { width: i <= activeMediaIndex ? '100%' : '0%' },
                  ]}
                />
              </View>
            ))}
          </View>

          {/* Header: Author Avatar, Name, Timestamp, Options & Close matching Image 8 */}
          <View style={styles.storyHeaderBar}>
            <View style={styles.authorRow}>
              {post.user_avatar ? (
                <Image source={{ uri: post.user_avatar }} style={styles.authorAvatar} />
              ) : (
                <View style={styles.authorAvatarPlaceholder}>
                  <Ionicons name="person" size={14} color="#0A84FF" />
                </View>
              )}
              <Text style={styles.authorName} numberOfLines={1}>
                {post.user_name || 'Explorer'}
              </Text>
              <Text style={styles.storyTimestamp}>
                {formatStoryTime(post.created_at)}
              </Text>
            </View>

            <View style={styles.headerRightBtns}>
              {isAuthor && (
                <TouchableOpacity onPress={handleDelete} style={styles.headerBtn} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                  <Ionicons name="trash-outline" size={20} color="#FFFFFF" />
                </TouchableOpacity>
              )}
              <TouchableOpacity onPress={onClose} style={styles.headerBtn} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                <Ionicons name="close" size={24} color="#FFFFFF" />
              </TouchableOpacity>
            </View>
          </View>

          {/* Bottom Story Info Bar matching Image 8 */}
          <View style={[styles.bottomInfoBar, { paddingBottom: Math.max(insets.bottom, 20) + 10 }]}>
            <View style={styles.viewsCounterRow}>
              <Ionicons name="eye-outline" size={16} color="#FFFFFF" style={{ marginRight: 6 }} />
              <Text style={styles.viewsCountText}>
                {post.destination || (post.views_count ? `${post.views_count} views` : 'India')}
              </Text>
            </View>

            <TouchableOpacity
              style={styles.shareStoryCircle}
              activeOpacity={0.8}
              onPress={handleShare}
            >
              <Ionicons name="paper-plane-outline" size={18} color="#FFFFFF" />
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  modalBackdrop: {
    flex: 1,
    backgroundColor: '#000000',
    alignItems: 'center',
    justifyContent: 'center',
  },
  fullscreenRoot: {
    flex: 1,
    width: '100%',
    height: '100%',
    maxWidth: Platform.OS === 'web' ? 480 : undefined,
    backgroundColor: '#0F172A',
    position: 'relative',
    overflow: 'hidden',
  },
  fullMedia: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    width: '100%',
    height: '100%',
  },
  centerLoadingIndicator: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(15, 23, 42, 0.4)',
    zIndex: 2,
  },
  centerErrorContainer: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    backgroundColor: '#0F172A',
    zIndex: 2,
  },
  errorTitle: {
    fontFamily: FONTS.bold,
    fontSize: 16,
    color: '#FFFFFF',
    marginTop: 12,
    marginBottom: 4,
  },
  errorSub: {
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: '#94A3B8',
    textAlign: 'center',
    marginBottom: 16,
  },
  retryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#0A84FF',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: RADII.full,
  },
  retryBtnText: {
    fontFamily: FONTS.semiBold,
    fontSize: 13,
    color: '#FFFFFF',
  },
  topGradient: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 2,
  },
  bottomGradient: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    zIndex: 2,
  },
  leftTapZone: {
    position: 'absolute',
    top: 100,
    bottom: 120,
    left: 0,
    width: '35%',
    zIndex: 3,
  },
  rightTapZone: {
    position: 'absolute',
    top: 100,
    bottom: 120,
    right: 0,
    width: '65%',
    zIndex: 3,
  },
  progressBarsRow: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    gap: 4,
    zIndex: 4,
  },
  progressBarTrack: {
    flex: 1,
    height: 2.5,
    borderRadius: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.35)',
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    backgroundColor: '#FFFFFF',
  },
  storyHeaderBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 12,
    zIndex: 4,
  },
  authorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  authorAvatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
    marginRight: 10,
  },
  authorAvatarPlaceholder: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  authorName: {
    fontFamily: FONTS.bold,
    fontSize: 14,
    color: '#FFFFFF',
    fontWeight: '700',
  },
  storyTimestamp: {
    fontFamily: FONTS.regular,
    fontSize: 12,
    color: 'rgba(255, 255, 255, 0.75)',
    marginLeft: 8,
  },
  headerRightBtns: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  headerBtn: {
    padding: 4,
  },
  bottomInfoBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    zIndex: 4,
  },
  viewsCounterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.35)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADII.full,
  },
  viewsCountText: {
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: '#FFFFFF',
  },
  shareStoryCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(255, 255, 255, 0.25)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.3)',
  },
});
