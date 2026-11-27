// ============================================================================
// MAYBEWE FULL-SCREEN POST VIEWER MODAL (components/PostViewerModal.jsx)
// Instagram-style full-screen post viewer with real comments, like/save actions,
// and clickable destination navigation directly to MaybeWe Map.
// ============================================================================

import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  ScrollView,
  TouchableOpacity,
  TouchableWithoutFeedback,
  Pressable,
  Image,
  Dimensions,
  Platform,
  ActivityIndicator,
  Share,
  Alert,
  TextInput,
  KeyboardAvoidingView,
  Animated,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../lib/authContext';
import { isValidUUID } from '../lib/uuid';
import {
  getPostMediaList,
  togglePostLike,
  getPostLikeDetails,
  togglePostSave,
  getPostSaveStatus,
  deletePost,
  fetchPostComments,
  createPostComment,
  deletePostComment,
} from '../lib/posts.js';

function getTimeAgo(timestamp) {
  if (!timestamp) return 'Just now';
  const time = new Date(timestamp).getTime();
  if (isNaN(time)) return 'Just now';
  const diffMs = Date.now() - time;
  if (diffMs < 0) return 'Just now';

  const diffSecs = Math.floor(diffMs / 1000);
  if (diffSecs < 60) return 'Just now';

  const diffMins = Math.floor(diffSecs / 60);
  if (diffMins < 60) return `${diffMins}m ago`;

  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `${diffHours}h ago`;

  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 7) return `${diffDays}d ago`;

  const diffWeeks = Math.floor(diffDays / 7);
  if (diffWeeks < 4) return `${diffWeeks}w ago`;

  const diffMonths = Math.floor(diffDays / 30);
  if (diffMonths < 12) return `${diffMonths}mo ago`;

  const diffYears = Math.floor(diffDays / 365);
  return `${diffYears}y ago`;
}

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');

export default function PostViewerModal({
  visible,
  post,
  currentUser = null,
  currentUserId = null,
  currentUserName = null,
  currentUserAvatar = null,
  onClose,
  onPostUpdated,
  onPostDeleted,
}) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const auth = useAuth();

  const authUser = auth?.user || auth?.session?.user || auth?.profile;
  const effectiveUserId =
    (currentUser?.id && isValidUUID(currentUser.id) ? currentUser.id : null) ||
    (currentUserId && isValidUUID(currentUserId) ? currentUserId : null) ||
    (authUser?.id && isValidUUID(authUser.id) ? authUser.id : null);
  const effectiveUserName = currentUser?.name || currentUserName || authUser?.name || 'Explorer';
  const effectiveUserAvatar =
    currentUser?.avatar_url ||
    currentUserAvatar ||
    authUser?.avatar_url ||
    'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=500&auto=format&fit=crop&q=80';

  const scrollRef = useRef(null);
  const commentInputRef = useRef(null);
  const likeInProgressRef = useRef(false);
  const saveInProgressRef = useRef(false);
  const lastTapRef = useRef(0);
  const heartScale = useRef(new Animated.Value(0)).current;
  const heartOpacity = useRef(new Animated.Value(0)).current;
  const heartAnimRef = useRef(null);
  const heartTimerRef = useRef(null);
  const dialogFadeAnim = useRef(new Animated.Value(0)).current;

  // Post states
  const [activeMediaIndex, setActiveMediaIndex] = useState(0);
  const [imageError, setImageError] = useState(false);
  const [imageAspectRatio, setImageAspectRatio] = useState(1);
  const [showHeartPop, setShowHeartPop] = useState(false);
  const [liked, setLiked] = useState(false);
  const [likeCount, setLikeCount] = useState(0);
  const [saved, setSaved] = useState(false);
  const [saveCount, setSaveCount] = useState(0);

  // Custom themed delete confirmation modal states
  const [deleteConfirmState, setDeleteConfirmState] = useState({
    visible: false,
    type: null, // 'post' | 'comment'
    targetId: null,
    title: '',
    message: '',
  });
  const [deleteInProgress, setDeleteInProgress] = useState(false);
  const [deleteErrorMsg, setDeleteErrorMsg] = useState(null);

  // Comments states
  const [comments, setComments] = useState([]);
  const [commentsLoading, setCommentsLoading] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [submittingComment, setSubmittingComment] = useState(false);

  useEffect(() => {
    if (post) {
      setActiveMediaIndex(0);
      setImageError(false);
      setShowHeartPop(false);
      heartScale.setValue(0);
      heartOpacity.setValue(0);
      if (heartAnimRef.current) {
        heartAnimRef.current.stop();
        heartAnimRef.current = null;
      }
      if (heartTimerRef.current) {
        clearTimeout(heartTimerRef.current);
        heartTimerRef.current = null;
      }
      setLikeCount(typeof post.like_count === 'number' ? post.like_count : 0);
      setSaveCount(typeof post.save_count === 'number' ? post.save_count : 0);
      setLiked(Boolean(post.is_liked));
      setSaved(Boolean(post.is_saved));
      setCommentText('');

      const uid = effectiveUserId;
      if (post.id && uid) {
        getPostLikeDetails(post.id, uid)
          .then((res) => {
            if (res) {
              setLiked(Boolean(res.liked));
              if (typeof res.likeCount === 'number') {
                setLikeCount(res.likeCount);
              }
            }
          })
          .catch(() => {});

        getPostSaveStatus(post.id, uid)
          .then((isSaved) => {
            setSaved(Boolean(isSaved));
          })
          .catch(() => {});
      }

      // Load genuine post comments
      setCommentsLoading(true);
      fetchPostComments(post.id)
        .then((list) => {
          setComments(list || []);
        })
        .catch(() => {
          setComments([]);
        })
        .finally(() => {
          setCommentsLoading(false);
        });
    }
  }, [post, currentUser?.id]);

  const mediaList = post ? getPostMediaList(post) : [];
  const currentMedia = mediaList[activeMediaIndex] || mediaList[0] || null;
  const rawMediaUrl = currentMedia?.url || post?.media_url || post?.image_url || null;
  const currentMediaUrl = typeof rawMediaUrl === 'string'
    ? rawMediaUrl
    : (rawMediaUrl?.uri || rawMediaUrl?.url || null);

  // Measure media natural aspect ratio to display portrait & landscape photos without cropping
  // MUST remain at the top level with all other hooks to satisfy React Rules of Hooks
  useEffect(() => {
    if (!currentMediaUrl) {
      setImageAspectRatio(1);
      return;
    }
    Image.getSize(
      currentMediaUrl,
      (w, h) => {
        if (w > 0 && h > 0) {
          const r = w / h;
          // Clamp between 0.75 (portrait 3:4) and 1.78 (landscape 16:9)
          const clamped = Math.max(0.75, Math.min(1.78, r));
          setImageAspectRatio(clamped);
        }
      },
      () => {
        setImageAspectRatio(1);
      }
    );
  }, [currentMediaUrl]);

  useEffect(() => {
    return () => {
      if (heartAnimRef.current) {
        heartAnimRef.current.stop();
        heartAnimRef.current = null;
      }
      if (heartTimerRef.current) {
        clearTimeout(heartTimerRef.current);
        heartTimerRef.current = null;
      }
    };
  }, []);

  // ALL hooks are declared above. Safe conditional return now that hook order is guaranteed stable.
  if (!visible || !post) return null;

  const isOwner = currentUser?.id && post.user_id && currentUser.id === post.user_id;
  const authorName = post.user_name || post.user?.name || 'Explorer';
  const authorAvatar =
    post.user_avatar ||
    post.user?.avatar_url ||
    'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=500&auto=format&fit=crop&q=80';
  const authorUsername =
    post.user_username ||
    post.user?.username ||
    `@${authorName.toLowerCase().replace(/[^a-z0-9]/g, '')}`;
  const timeAgo = getTimeAgo(post.created_at);

  const triggerHeartAnimation = () => {
    if (heartAnimRef.current) {
      heartAnimRef.current.stop();
      heartAnimRef.current = null;
    }
    if (heartTimerRef.current) {
      clearTimeout(heartTimerRef.current);
      heartTimerRef.current = null;
    }

    heartScale.setValue(0);
    heartOpacity.setValue(0);
    setShowHeartPop(true);

    const anim = Animated.sequence([
      // 1. Pop up & spring scale to 1.15 while fading in
      Animated.parallel([
        Animated.spring(heartScale, {
          toValue: 1.15,
          friction: 4,
          tension: 80,
          useNativeDriver: true,
        }),
        Animated.timing(heartOpacity, {
          toValue: 1,
          duration: 140,
          useNativeDriver: true,
        }),
      ]),
      // 2. Settle gently to 1.0
      Animated.spring(heartScale, {
        toValue: 1.0,
        friction: 5,
        useNativeDriver: true,
      }),
      // 3. Briefly stay visible
      Animated.delay(260),
      // 4. Smoothly fade out and scale down
      Animated.parallel([
        Animated.timing(heartOpacity, {
          toValue: 0,
          duration: 180,
          useNativeDriver: true,
        }),
        Animated.timing(heartScale, {
          toValue: 0.8,
          duration: 180,
          useNativeDriver: true,
        }),
      ]),
    ]);

    heartAnimRef.current = anim;
    anim.start(() => {
      setShowHeartPop(false);
      heartAnimRef.current = null;
    });

    // Safety fallback timer guarantees overlay dismissal even if native animation is interrupted
    heartTimerRef.current = setTimeout(() => {
      setShowHeartPop(false);
      heartScale.setValue(0);
      heartOpacity.setValue(0);
      heartTimerRef.current = null;
    }, 800);
  };

  const handleImageDoubleTap = () => {
    const now = Date.now();
    const DOUBLE_TAP_DELAY = 400;
    const timeSinceLastTap = now - lastTapRef.current;

    if (lastTapRef.current > 0 && timeSinceLastTap > 40 && timeSinceLastTap < DOUBLE_TAP_DELAY) {
      // Double tap triggered
      lastTapRef.current = 0;
      triggerHeartAnimation();
      if (!liked) {
        handleToggleLike();
      }
    } else {
      lastTapRef.current = now;
    }
  };

  const handleToggleLike = async () => {
    if (likeInProgressRef.current) return;
    likeInProgressRef.current = true;

    const prevLiked = liked;
    const prevCount = likeCount;
    const nextState = !prevLiked;
    const nextCount = nextState ? prevCount + 1 : Math.max(0, prevCount - 1);

    setLiked(nextState);
    setLikeCount(nextCount);

    if (!effectiveUserId) {
      Alert.alert('Sign In Required', 'Please sign in to like traveler posts.');
      setLiked(prevLiked);
      setLikeCount(prevCount);
      likeInProgressRef.current = false;
      return;
    }

    try {
      const res = await togglePostLike(
        post.id,
        effectiveUserId,
        effectiveUserName
      );
      if (res && res.success !== false) {
        const finalLiked = typeof res.liked === 'boolean' ? res.liked : nextState;
        const finalCount = typeof res.likeCount === 'number' ? res.likeCount : nextCount;
        setLiked(finalLiked);
        setLikeCount(finalCount);

        if (onPostUpdated) {
          onPostUpdated({
            ...post,
            is_liked: finalLiked,
            like_count: finalCount,
          });
        }
      } else {
        // Revert on failure
        setLiked(prevLiked);
        setLikeCount(prevCount);
        if (res?.isVerificationRequired || res?.error) {
          Alert.alert('Notice', res.error || 'Could not update like.');
        }
      }
    } catch (e) {
      // Revert on error
      setLiked(prevLiked);
      setLikeCount(prevCount);
    } finally {
      likeInProgressRef.current = false;
    }
  };

  const handleToggleSave = async () => {
    if (saveInProgressRef.current) return;
    saveInProgressRef.current = true;

    const prevSaved = saved;
    const prevCount = saveCount;
    const nextState = !prevSaved;
    const nextCount = nextState ? prevCount + 1 : Math.max(0, prevCount - 1);

    setSaved(nextState);
    setSaveCount(nextCount);

    if (!effectiveUserId) {
      Alert.alert('Sign In Required', 'Please sign in to save traveler posts.');
      setSaved(prevSaved);
      setSaveCount(prevCount);
      saveInProgressRef.current = false;
      return;
    }

    try {
      const res = await togglePostSave(post.id, effectiveUserId);
      if (res && res.saved !== undefined) {
        const finalSaved = Boolean(res.saved);
        const finalCount = typeof res.saveCount === 'number' ? res.saveCount : nextCount;
        setSaved(finalSaved);
        setSaveCount(finalCount);

        if (onPostUpdated) {
          onPostUpdated({
            ...post,
            is_saved: finalSaved,
            save_count: finalCount,
          });
        }
      }
    } catch (e) {
      setSaved(prevSaved);
      setSaveCount(prevCount);
    } finally {
      saveInProgressRef.current = false;
    }
  };

  const handleShare = async () => {
    try {
      const shareText = `${post.destination ? `📍 ${post.destination} • ` : ''}${post.content || 'Travel moment on MaybeWe'}`;
      await Share.share({
        message: shareText,
        title: post.destination || 'MaybeWe Post',
      });
    } catch (e) {
      console.warn('Share error:', e);
    }
  };

  // Open custom themed delete confirmation for post
  const handlePromptDeletePost = () => {
    if (deleteInProgress) return;
    setDeleteErrorMsg(null);
    setDeleteConfirmState({
      visible: true,
      type: 'post',
      targetId: post?.id,
      title: 'Delete Post',
      message: 'Are you sure you want to permanently delete this travel post? This action cannot be undone.',
    });
    dialogFadeAnim.setValue(0);
    Animated.timing(dialogFadeAnim, {
      toValue: 1,
      duration: 150,
      useNativeDriver: true,
    }).start();
  };

  // Open custom themed delete confirmation for comment
  const handlePromptDeleteComment = (commentId) => {
    if (deleteInProgress) return;
    setDeleteErrorMsg(null);
    setDeleteConfirmState({
      visible: true,
      type: 'comment',
      targetId: commentId,
      title: 'Delete Comment',
      message: 'Are you sure you want to delete this comment? This action cannot be undone.',
    });
    dialogFadeAnim.setValue(0);
    Animated.timing(dialogFadeAnim, {
      toValue: 1,
      duration: 150,
      useNativeDriver: true,
    }).start();
  };

  const handleCancelDelete = () => {
    if (deleteInProgress) return;
    Animated.timing(dialogFadeAnim, {
      toValue: 0,
      duration: 120,
      useNativeDriver: true,
    }).start(() => {
      setDeleteConfirmState({ visible: false, type: null, targetId: null, title: '', message: '' });
      setDeleteErrorMsg(null);
    });
  };

  const handleExecuteDelete = async () => {
    if (deleteInProgress || !deleteConfirmState.visible) return;
    setDeleteInProgress(true);
    setDeleteErrorMsg(null);

    if (deleteConfirmState.type === 'post') {
      try {
        await deletePost(post.id, effectiveUserId || post.user_id);
        setDeleteConfirmState({ visible: false, type: null, targetId: null, title: '', message: '' });
        if (onPostDeleted) {
          onPostDeleted(post.id);
        }
        onClose();
      } catch (err) {
        setDeleteErrorMsg(err.message || 'Could not delete post. Please try again.');
      } finally {
        setDeleteInProgress(false);
      }
    } else if (deleteConfirmState.type === 'comment') {
      const commentId = deleteConfirmState.targetId;
      try {
        await deletePostComment(post.id, commentId, effectiveUserId);
        setComments((prev) => prev.filter((c) => c.id !== commentId));
        setDeleteConfirmState({ visible: false, type: null, targetId: null, title: '', message: '' });
      } catch (err) {
        setDeleteErrorMsg('Could not delete comment. Please try again.');
      } finally {
        setDeleteInProgress(false);
      }
    }
  };

  // Clickable Destination Location Navigation directly to MaybeWe Map
  const handleOpenMapLocation = () => {
    if (!post?.destination) return;
    const lat = post.latitude || post.location_data?.latitude;
    const lng = post.longitude || post.location_data?.longitude;

    onClose();
    router.push({
      pathname: '/(tabs)/discovery',
      params: {
        destination: post.destination,
        name: post.destination,
        lat: lat ? String(lat) : '',
        lng: lng ? String(lng) : '',
        address: post.address || post.location_data?.address || '',
      },
    });
  };

  // Add Comment
  const handleAddComment = async () => {
    if (!commentText || !commentText.trim() || submittingComment) return;

    if (!effectiveUserId) {
      Alert.alert('Sign In Required', 'Please sign in to leave a comment.');
      return;
    }

    const textToPost = commentText.trim();
    setSubmittingComment(true);

    try {
      const newComment = await createPostComment(
        post.id,
        effectiveUserId,
        textToPost,
        {
          id: effectiveUserId,
          name: effectiveUserName,
          avatar_url: effectiveUserAvatar,
          username: currentUser?.username,
        }
      );

      setComments((prev) => [...prev, newComment]);
      setCommentText('');

      // Auto-scroll to end of comments
      setTimeout(() => {
        scrollRef.current?.scrollToEnd({ animated: true });
      }, 150);
    } catch (err) {
      setDeleteErrorMsg(err.message || 'Could not post comment.');
    } finally {
      setSubmittingComment(false);
    }
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        style={styles.keyboardContainer}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={[styles.fullScreenRoot, { paddingTop: insets.top, paddingBottom: Math.max(insets.bottom, 12) }]}>
          {/* Top Navigation Bar */}
          <View style={styles.topNavBar}>
            <TouchableOpacity
              style={styles.navBackBtn}
              activeOpacity={0.7}
              onPress={onClose}
              accessibilityLabel="Back"
            >
              <Ionicons name="arrow-back" size={24} color="#1A2B42" />
            </TouchableOpacity>

            <View style={styles.navTitleWrap}>
              <Text style={styles.navTitleText}>Post</Text>
            </View>

            <View style={styles.navRightActions}>
              {isOwner && (
                <TouchableOpacity
                  style={styles.navDeleteBtn}
                  activeOpacity={0.7}
                  onPress={handlePromptDeletePost}
                  disabled={deleteInProgress}
                  accessibilityLabel="Delete post"
                >
                  {deleteInProgress && deleteConfirmState.type === 'post' ? (
                    <ActivityIndicator size="small" color="#EF4444" />
                  ) : (
                    <Ionicons name="trash-outline" size={20} color="#EF4444" />
                  )}
                </TouchableOpacity>
              )}
              <TouchableOpacity
                style={styles.navShareBtn}
                activeOpacity={0.7}
                onPress={handleShare}
                accessibilityLabel="Share post"
              >
                <Ionicons name="share-outline" size={22} color="#1A2B42" />
              </TouchableOpacity>
            </View>
          </View>

          {/* Main Scroll Content */}
          <ScrollView
            ref={scrollRef}
            style={styles.scrollView}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
          >
            {/* Author Header Row (Instagram-style) - Tappable to open traveler profile */}
            <TouchableOpacity
              style={styles.authorHeaderRow}
              activeOpacity={0.75}
              onPress={() => {
                if (post.user_id && isValidUUID(post.user_id)) {
                  onClose();
                  const cleanUid = String(post.user_id).trim();
                  router.push({
                    pathname: `/profile/${encodeURIComponent(cleanUid)}`,
                    params: { id: cleanUid, userId: cleanUid },
                  });
                }
              }}
            >
              <Image source={{ uri: authorAvatar }} style={styles.authorAvatar} />
              <View style={styles.authorInfoCol}>
                <View style={styles.authorNameRow}>
                  <Text style={styles.authorNameText} numberOfLines={1}>
                    {authorName}
                  </Text>
                  <Text style={styles.authorUsernameText} numberOfLines={1}>
                    {authorUsername}
                  </Text>
                </View>

                {/* Clickable Destination Pill directly below Author Details */}
                {post.destination ? (
                  <TouchableOpacity
                    style={styles.locationLinkPill}
                    activeOpacity={0.75}
                    onPress={handleOpenMapLocation}
                  >
                    <Ionicons name="location" size={13} color="#0A84FF" style={{ marginRight: 4 }} />
                    <Text style={styles.locationLinkText} numberOfLines={1}>
                      {post.destination}
                    </Text>
                    <Ionicons name="chevron-forward" size={12} color="#0A84FF" style={{ marginLeft: 3 }} />
                  </TouchableOpacity>
                ) : null}
              </View>
            </TouchableOpacity>

            {/* Post Photo / Media with dynamic aspect ratio and double-tap to like */}
            <View style={[styles.imageContainer, { aspectRatio: imageAspectRatio, maxHeight: SCREEN_HEIGHT * 0.68 }]}>
              {currentMediaUrl ? (
                <TouchableOpacity
                  activeOpacity={1}
                  style={styles.imageWrapper}
                  onPress={handleImageDoubleTap}
                >
                  <Image
                    source={{ uri: currentMediaUrl }}
                    style={styles.postImage}
                    resizeMode="cover"
                    onError={() => {
                      setImageError(true);
                    }}
                  />

                  {imageError && (
                    <View pointerEvents="none" style={styles.errorPlaceholder}>
                      <Ionicons name="image-outline" size={48} color="#94A3B8" />
                      <Text style={styles.errorPlaceholderText}>Photo unavailable</Text>
                    </View>
                  )}

                  {/* Instagram-style animated floating pop-up heart strictly centered over the photo */}
                  {showHeartPop && (
                    <View pointerEvents="none" style={styles.floatingHeartWrap}>
                      <Animated.View
                        style={[
                          styles.heartAnimContainer,
                          {
                            opacity: heartOpacity,
                            transform: [{ scale: heartScale }],
                          },
                        ]}
                      >
                        <Ionicons name="heart" size={90} color="#FF2D55" style={styles.heartShadow} />
                      </Animated.View>
                    </View>
                  )}
                </TouchableOpacity>
              ) : (
                <View style={styles.noMediaFallback}>
                  <Ionicons name="images-outline" size={44} color="#94A3B8" />
                </View>
              )}

              {/* Multi-image pagination dots */}
              {mediaList.length > 1 && (
                <View style={styles.paginationRow}>
                  {mediaList.map((_, idx) => (
                    <TouchableOpacity
                      key={`page-${idx}`}
                      style={[
                        styles.pageDot,
                        idx === activeMediaIndex && styles.pageDotActive,
                      ]}
                      onPress={() => {
                        setActiveMediaIndex(idx);
                        setImageError(false);
                      }}
                    />
                  ))}
                </View>
              )}
            </View>

            {/* Actions Bar (Like, Comment, Share, Save) */}
            <View style={styles.actionBar}>
              <View style={styles.actionLeftRow}>
                <TouchableOpacity
                  style={styles.actionIconBtn}
                  activeOpacity={0.75}
                  onPress={handleToggleLike}
                >
                  <Ionicons
                    name={liked ? 'heart' : 'heart-outline'}
                    size={26}
                    color={liked ? '#EF4444' : '#1A2B42'}
                  />
                  <Text style={[styles.actionCountText, liked && { color: '#EF4444' }]}>
                    {likeCount}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.actionIconBtn, { marginLeft: 16 }]}
                  activeOpacity={0.75}
                  onPress={() => commentInputRef.current?.focus()}
                >
                  <Ionicons name="chatbubble-outline" size={24} color="#1A2B42" />
                  <Text style={styles.actionCountText}>
                    {comments.length}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.actionIconBtn, { marginLeft: 16 }]}
                  activeOpacity={0.75}
                  onPress={handleShare}
                >
                  <Ionicons name="share-outline" size={24} color="#1A2B42" />
                </TouchableOpacity>
              </View>

              <TouchableOpacity
                style={styles.actionIconBtn}
                activeOpacity={0.75}
                onPress={handleToggleSave}
              >
                <Ionicons
                  name={saved ? 'bookmark' : 'bookmark-outline'}
                  size={24}
                  color={saved ? '#0A84FF' : '#1A2B42'}
                />
              </TouchableOpacity>
            </View>

            {/* Caption & Timestamp Section */}
            <View style={styles.captionSection}>
              <Text style={styles.captionParagraph}>
                <Text style={styles.captionAuthorBold}>{authorName} </Text>
                {post.content || post.caption || ''}
              </Text>
              <Text style={styles.timestampText}>
                {timeAgo}
              </Text>
            </View>

            {/* Comments Divider */}
            <View style={styles.sectionDivider} />

            {/* Comments Section */}
            <View style={styles.commentsSection}>
              <View style={styles.commentsHeaderRow}>
                <Text style={styles.commentsHeaderTitle}>Comments</Text>
                <View style={styles.commentsCountBadge}>
                  <Text style={styles.commentsCountBadgeText}>{comments.length}</Text>
                </View>
              </View>

              {commentsLoading ? (
                <View style={styles.commentsLoadingWrap}>
                  <ActivityIndicator size="small" color="#0A84FF" />
                </View>
              ) : comments.length === 0 ? (
                <View style={styles.emptyCommentsWrap}>
                  <Ionicons name="chatbubbles-outline" size={32} color="#CBD5E1" style={{ marginBottom: 6 }} />
                  <Text style={styles.emptyCommentsTitle}>No comments yet</Text>
                  <Text style={styles.emptyCommentsSub}>
                    Be the first to share your thoughts on this journey.
                  </Text>
                </View>
              ) : (
                <View style={styles.commentsList}>
                  {comments.map((comment) => {
                    const isMyComment =
                      currentUser?.id && comment.user_id && currentUser.id === comment.user_id;

                    return (
                      <View key={comment.id} style={styles.commentItem}>
                        <Image source={{ uri: comment.user_avatar }} style={styles.commentAvatar} />
                        <View style={styles.commentContentCol}>
                          <View style={styles.commentMetaRow}>
                            <Text style={styles.commentAuthorName} numberOfLines={1}>
                              {comment.user_name}
                            </Text>
                            <Text style={styles.commentTimeAgo}>
                              • {getTimeAgo(comment.created_at)}
                            </Text>
                          </View>
                          <Text style={styles.commentText}>{comment.content}</Text>
                        </View>
                        {isMyComment && (
                          <TouchableOpacity
                            style={styles.commentDeleteBtn}
                            activeOpacity={0.7}
                            onPress={() => handlePromptDeleteComment(comment.id)}
                            disabled={deleteInProgress}
                            accessibilityLabel="Delete comment"
                          >
                            <Ionicons name="trash-outline" size={15} color="#94A3B8" />
                          </TouchableOpacity>
                        )}
                      </View>
                    );
                  })}
                </View>
              )}
            </View>
          </ScrollView>

          {/* Fixed Bottom Comment Input Bar */}
          <View style={styles.commentInputBar}>
            <Image source={{ uri: effectiveUserAvatar }} style={styles.inputBarAvatar} />
            <TextInput
              ref={commentInputRef}
              value={commentText}
              onChangeText={setCommentText}
              placeholder={`Add a comment as ${currentUser?.name || 'Explorer'}...`}
              placeholderTextColor="#94A3B8"
              style={styles.commentTextInput}
              multiline={false}
              returnKeyType="send"
              onSubmitEditing={handleAddComment}
            />
            <TouchableOpacity
              style={[
                styles.sendCommentBtn,
                (!commentText.trim() || submittingComment) && styles.sendCommentBtnDisabled,
              ]}
              activeOpacity={0.8}
              onPress={handleAddComment}
              disabled={!commentText.trim() || submittingComment}
            >
              {submittingComment ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Ionicons name="arrow-up" size={18} color="#FFFFFF" />
              )}
            </TouchableOpacity>
          </View>

          {/* MaybeWe Themed Custom Delete Confirmation Modal */}
          {deleteConfirmState.visible && (
            <Animated.View style={[styles.dialogOverlay, { opacity: dialogFadeAnim }]}>
              <View style={styles.dialogCard}>
                <View style={styles.dialogIconBadge}>
                  <Ionicons name="trash-outline" size={24} color="#EF4444" />
                </View>

                <Text style={styles.dialogTitle}>{deleteConfirmState.title}</Text>
                <Text style={styles.dialogMessage}>{deleteConfirmState.message}</Text>

                {deleteErrorMsg ? (
                  <Text style={styles.dialogErrorText}>{deleteErrorMsg}</Text>
                ) : null}

                <View style={styles.dialogButtonsRow}>
                  <TouchableOpacity
                    style={styles.dialogCancelButton}
                    activeOpacity={0.75}
                    onPress={handleCancelDelete}
                    disabled={deleteInProgress}
                  >
                    <Text style={styles.dialogCancelButtonText}>Cancel</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[
                      styles.dialogDeleteButton,
                      deleteInProgress && { opacity: 0.6 },
                    ]}
                    activeOpacity={0.75}
                    onPress={handleExecuteDelete}
                    disabled={deleteInProgress}
                  >
                    {deleteInProgress ? (
                      <ActivityIndicator size="small" color="#DC2626" />
                    ) : (
                      <Text style={styles.dialogDeleteButtonText}>Delete</Text>
                    )}
                  </TouchableOpacity>
                </View>
              </View>
            </Animated.View>
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  keyboardContainer: {
    flex: 1,
  },
  fullScreenRoot: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    maxWidth: 480,
    width: '100%',
    alignSelf: 'center',
  },
  topNavBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    backgroundColor: '#FFFFFF',
    zIndex: 10,
  },
  navBackBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#F8FAFC',
    alignItems: 'center',
    justifyContent: 'center',
  },
  navTitleWrap: {
    flex: 1,
    alignItems: 'center',
  },
  navTitleText: {
    fontSize: 16,
    fontWeight: '700',
    color: '#1A2B42',
  },
  navRightActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  navDeleteBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#FEE2E2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  navShareBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#F8FAFC',
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingBottom: 24,
  },
  authorHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  authorAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#E2E8F0',
    borderWidth: 1.5,
    borderColor: '#0A84FF',
  },
  authorInfoCol: {
    marginLeft: 12,
    flex: 1,
  },
  authorNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
  },
  authorNameText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#1A2B42',
    marginRight: 6,
  },
  authorUsernameText: {
    fontSize: 13,
    color: '#64748B',
  },
  locationLinkPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EEF6FF',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
    marginTop: 4,
    alignSelf: 'flex-start',
    maxWidth: '90%',
  },
  locationLinkText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#0A84FF',
  },
  imageContainer: {
    width: '100%',
    backgroundColor: '#F8FAFC',
    position: 'relative',
    overflow: 'hidden',
    justifyContent: 'center',
    alignItems: 'center',
  },
  imageWrapper: {
    width: '100%',
    height: '100%',
    position: 'relative',
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  postImage: {
    width: '100%',
    height: '100%',
  },
  floatingHeartWrap: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 99,
  },
  heartAnimContainer: {
    width: 96,
    height: 96,
    justifyContent: 'center',
    alignItems: 'center',
  },
  heartShadow: {
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.45, shadowRadius: 12 },
      android: { elevation: 12 },
      web: { filter: 'drop-shadow(0 4px 12px rgba(0, 0, 0, 0.45))' },
    }),
  },
  errorPlaceholder: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#1E293B',
  },
  errorPlaceholderText: {
    color: '#94A3B8',
    fontSize: 13,
    marginTop: 8,
  },
  noMediaFallback: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
  },
  paginationRow: {
    position: 'absolute',
    bottom: 12,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
  },
  pageDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(255, 255, 255, 0.5)',
  },
  pageDotActive: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#FFFFFF',
  },
  actionBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 8,
  },
  actionLeftRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  actionIconBtn: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  actionCountText: {
    marginLeft: 6,
    fontSize: 14,
    fontWeight: '600',
    color: '#1A2B42',
  },
  captionSection: {
    paddingHorizontal: 16,
    paddingTop: 6,
  },
  captionParagraph: {
    fontSize: 14.5,
    color: '#1E293B',
    lineHeight: 21,
  },
  captionAuthorBold: {
    fontWeight: '700',
    color: '#0F172A',
  },
  timestampText: {
    fontSize: 12,
    color: '#94A3B8',
    marginTop: 6,
  },
  sectionDivider: {
    height: 1,
    backgroundColor: '#F1F5F9',
    marginVertical: 14,
    marginHorizontal: 16,
  },
  commentsSection: {
    paddingHorizontal: 16,
  },
  commentsHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  commentsHeaderTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#1A2B42',
    marginRight: 6,
  },
  commentsCountBadge: {
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 10,
  },
  commentsCountBadgeText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0A84FF',
  },
  commentsLoadingWrap: {
    paddingVertical: 20,
    alignItems: 'center',
  },
  emptyCommentsWrap: {
    alignItems: 'center',
    paddingVertical: 24,
  },
  emptyCommentsTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#64748B',
  },
  emptyCommentsSub: {
    fontSize: 12,
    color: '#94A3B8',
    marginTop: 3,
    textAlign: 'center',
  },
  commentsList: {
    gap: 12,
  },
  commentItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  commentAvatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#E2E8F0',
    marginRight: 10,
    marginTop: 2,
  },
  commentContentCol: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  commentMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 3,
  },
  commentAuthorName: {
    fontSize: 13,
    fontWeight: '700',
    color: '#1A2B42',
  },
  commentTimeAgo: {
    fontSize: 11,
    color: '#94A3B8',
    marginLeft: 4,
  },
  commentText: {
    fontSize: 13.5,
    color: '#334155',
    lineHeight: 19,
  },
  commentDeleteBtn: {
    padding: 6,
    marginLeft: 4,
  },
  commentInputBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    backgroundColor: '#FFFFFF',
  },
  inputBarAvatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#E2E8F0',
    marginRight: 10,
  },
  commentTextInput: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 8,
    fontSize: 13.5,
    color: '#1A2B42',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    maxHeight: 80,
  },
  sendCommentBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#0A84FF',
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 8,
  },
  sendCommentBtnDisabled: {
    backgroundColor: '#CBD5E1',
  },
  /* MaybeWe Themed Custom Confirmation Dialog */
  dialogOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 9999,
    elevation: 20,
    paddingHorizontal: 24,
  },
  dialogCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    paddingHorizontal: 24,
    paddingTop: 24,
    paddingBottom: 20,
    width: '100%',
    maxWidth: 340,
    alignItems: 'center',
    ...Platform.select({
      ios: {
        shadowColor: '#0F172A',
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.16,
        shadowRadius: 20,
      },
      android: {
        elevation: 10,
      },
      web: {
        boxShadow: '0 8px 28px rgba(15, 23, 42, 0.15)',
      },
    }),
  },
  dialogIconBadge: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#FEE2E2',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 14,
  },
  dialogTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#1A2B42',
    marginBottom: 8,
    textAlign: 'center',
  },
  dialogMessage: {
    fontSize: 14,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 18,
  },
  dialogErrorText: {
    fontSize: 13,
    color: '#EF4444',
    textAlign: 'center',
    marginBottom: 14,
    fontWeight: '600',
  },
  dialogButtonsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    width: '100%',
  },
  dialogCancelButton: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 14,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dialogCancelButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#475569',
  },
  dialogDeleteButton: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 14,
    backgroundColor: '#FEE2E2',
    borderWidth: 1,
    borderColor: '#FECACA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dialogDeleteButtonText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#DC2626',
  },
});
