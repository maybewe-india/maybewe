// ============================================================================
// MAYBEWE LUXURY NOTIFICATION CENTER MODAL (components/NotificationCenterModal.jsx)
// Replicates Image 4 (Notifications) from the approved MaybeWe design reference.
// Pure real data: Messages, Hangouts, Connections, Trips. Zero fabricated items.
// ============================================================================

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  ScrollView,
  Image,
  RefreshControl,
  ActivityIndicator,
  Dimensions,
  Platform,
  ImageBackground,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { COLORS, RADII, SHADOWS, FONTS } from '../lib/theme.js';
import { useTheme } from '../lib/themeContext.jsx';
import {
  fetchUserNotifications,
  markNotificationRead,
  markAllNotificationsRead,
  deleteNotification,
  subscribeToUserNotifications,
} from '../lib/notifications.js';
import { isValidUUID } from '../lib/supabaseClient.js';
import { getOrCreateHangoutChat } from '../lib/groupChat.js';

const HERO_IMAGE = require('../assets/images/dest_ladakh.jpg');
const MAYBEWE_LOGO_CHARCOAL = require('../assets/images/maybewe_horizontal_logo_charcoal.png');

const FILTER_PILLS = [
  { id: 'all', label: 'All' },
  { id: 'messages', label: 'Messages' },
  { id: 'follows', label: 'Follows' },
  { id: 'trips', label: 'Trips' },
];

export default function NotificationCenterModal({
  visible,
  onClose,
  userId,
  onOpenHangout = null,
  onOpenPlace = null,
  onOpenPost = null,
}) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors, isDark } = useTheme();

  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [activeFilter, setActiveFilter] = useState('all');

  const loadNotifications = useCallback(async () => {
    if (!userId) {
      setLoading(false);
      setRefreshing(false);
      return;
    }
    try {
      const items = await fetchUserNotifications(userId);
      setNotifications(Array.isArray(items) ? items : []);
    } catch (e) {
      console.warn('Error loading notifications:', e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [userId]);

  useEffect(() => {
    if (visible && userId) {
      setLoading(true);
      loadNotifications();

      const unsub = subscribeToUserNotifications(userId, (newNotif) => {
        setNotifications((prev) => {
          const exists = prev.some((n) => n.id === newNotif.id);
          if (exists) {
            return prev.map((n) => (n.id === newNotif.id ? newNotif : n));
          }
          return [newNotif, ...prev];
        });
      });

      return () => {
        if (typeof unsub === 'function') unsub();
      };
    }
  }, [visible, userId, loadNotifications]);

  const handleMarkAllRead = async () => {
    if (!userId) return;
    await markAllNotificationsRead(userId);
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
  };

  const handleNotificationPress = async (item) => {
    if (!item.is_read && userId) {
      markNotificationRead(item.id, userId);
      setNotifications((prev) =>
        prev.map((n) => (n.id === item.id ? { ...n, is_read: true } : n))
      );
    }

    onClose && onClose();

    const data = item.data || {};
    const type = item.type;

    if (
      type === 'chat_message' ||
      type === 'new_message' ||
      type === 'chat_reply' ||
      type === 'chat_mention'
    ) {
      const convId = data.conversation_id || item.entity_id || 'group-goa-circle';
      router.push({
        pathname: `/chat/${convId}`,
        params: {
          partnerName: data.sender_name || 'Travel Companion',
          isGroup: convId.startsWith('group-') ? 'true' : 'false',
        },
      });
      return;
    }

    if (type === 'match_request' || type === 'connection_accepted') {
      router.push('/(tabs)/matches');
      return;
    }

    if (type === 'follow') {
      router.push('/(tabs)/profile');
      return;
    }

    if (
      type === 'hangout_invitation' ||
      type === 'hangout_invite' ||
      type === 'hangout_join' ||
      type === 'hangout_vote' ||
      type === 'hangout_finalized' ||
      type === 'hangout_schedule_update'
    ) {
      const hId = data.hangout_id || item.entity_id;
      if (onOpenHangout && hId) {
        onOpenHangout(hId);
        return;
      }
      if (data?.group_id && isValidUUID(data.group_id)) {
        router.push({
          pathname: `/chat/${data.group_id}`,
          params: { isGroup: 'true', partnerName: data.hangout_title || 'Hangout' },
        });
        return;
      }
      router.push('/(tabs)/matches');
      return;
    }

    if (
      type === 'trip_join_request' ||
      type === 'trip_join_accepted' ||
      type === 'trip_cancelled' ||
      type === 'trip_collaboration' ||
      type === 'trip_share'
    ) {
      const targetTripId = data.trip_id || item.entity_id;
      if (targetTripId) {
        router.push(`/trips/${targetTripId}`);
        return;
      }
      router.push('/(tabs)/trips');
      return;
    }

    if (type === 'place_suggestion' && (data.place_id || item.entity_id)) {
      if (onOpenPlace) onOpenPlace(data.place_id || item.entity_id);
      return;
    }

    if ((type === 'like' || type === 'comment' || type === 'post_save') && (data.post_id || item.entity_id)) {
      if (onOpenPost) onOpenPost(data.post_id || item.entity_id);
      return;
    }
  };

  const filteredNotifications = useMemo(() => {
    if (activeFilter === 'all') return notifications;
    if (activeFilter === 'messages') {
      return notifications.filter((n) =>
        ['chat_message', 'new_message', 'chat_reply', 'chat_mention', 'chat_invite'].includes(n.type)
      );
    }
    if (activeFilter === 'follows') {
      return notifications.filter((n) =>
        ['follow', 'match_request', 'connection_accepted'].includes(n.type)
      );
    }
    if (activeFilter === 'trips') {
      return notifications.filter((n) =>
        [
          'trip_join_request',
          'trip_join_accepted',
          'trip_cancelled',
          'trip_collaboration',
          'trip_share',
          'hangout_invitation',
          'hangout_invite',
          'hangout_join',
          'hangout_finalized',
        ].includes(n.type)
      );
    }
    return notifications;
  }, [notifications, activeFilter]);

  const formatRelativeTime = (timestamp) => {
    if (!timestamp) return 'Just now';
    const diffMs = Date.now() - new Date(timestamp).getTime();
    const diffMins = Math.floor(diffMs / 60000);
    if (diffMins < 1) return 'Just now';
    if (diffMins < 60) return `${diffMins}m ago`;
    const diffHours = Math.floor(diffMins / 60);
    if (diffHours < 24) return `${diffHours}h ago`;
    const diffDays = Math.floor(diffHours / 24);
    return `${diffDays}d ago`;
  };

  const getNotificationIcon = (type) => {
    switch (type) {
      case 'chat_message':
      case 'new_message':
      case 'chat_reply':
        return { name: 'chatbubble-ellipses', color: '#0A84FF', bg: '#EBF4FF' };
      case 'hangout_invitation':
      case 'hangout_invite':
      case 'hangout_join':
      case 'hangout_finalized':
        return { name: 'calendar', color: '#0A84FF', bg: '#EBF4FF' };
      case 'follow':
      case 'match_request':
      case 'connection_accepted':
        return { name: 'person-add', color: '#0A84FF', bg: '#EBF4FF' };
      case 'trip_join_request':
      case 'trip_join_accepted':
      case 'trip_cancelled':
      case 'trip_collaboration':
      case 'trip_share':
        return { name: 'briefcase', color: '#0A84FF', bg: '#EBF4FF' };
      case 'like':
        return { name: 'heart', color: '#EF4444', bg: '#FEE2E2' };
      default:
        return { name: 'notifications', color: '#0A84FF', bg: '#EBF4FF' };
    }
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <View style={styles.root}>
        {/* Upper Atmospheric Scenic Background */}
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
                'rgba(238, 246, 255, 0.92)',
                '#F4F8FC',
              ]}
              locations={[0, 0.35, 0.75, 1]}
              style={StyleSheet.absoluteFillObject}
            />
          </ImageBackground>
        </View>

        {/* Top Header Navigation Bar */}
        <View style={[styles.headerBar, { paddingTop: insets.top + 6 }]}>
          <TouchableOpacity
            onPress={onClose}
            style={styles.circleBtn}
            activeOpacity={0.8}
            accessibilityLabel="Close"
          >
            <Ionicons name="arrow-back" size={22} color="#1A2B42" />
          </TouchableOpacity>

          <Image
            source={MAYBEWE_LOGO_CHARCOAL}
            style={styles.headerLogo}
            resizeMode="contain"
          />

          <View style={{ width: 40 }} />
        </View>

        {/* Title Block */}
        <View style={styles.titleSection}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Text style={styles.pageHeading}>Notifications</Text>
            {notifications.some((n) => !n.is_read) && (
              <TouchableOpacity onPress={handleMarkAllRead} activeOpacity={0.7}>
                <Text style={styles.markAllReadText}>Mark all read</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>

        {/* Filter Pills matching Image 4 (All, Messages, Follows, Trips) */}
        <View style={styles.filterPillsRow}>
          {FILTER_PILLS.map((pill) => {
            const isActive = activeFilter === pill.id;
            return (
              <TouchableOpacity
                key={pill.id}
                style={[styles.filterPill, isActive && styles.filterPillActive]}
                onPress={() => setActiveFilter(pill.id)}
                activeOpacity={0.8}
              >
                <Text style={[styles.filterPillText, isActive && styles.filterPillTextActive]}>
                  {pill.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Notifications List */}
        <ScrollView
          contentContainerStyle={[
            styles.scrollBody,
            { paddingBottom: Math.max(insets.bottom, 24) + 60 },
          ]}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                loadNotifications();
              }}
              tintColor="#0A84FF"
            />
          }
        >
          {loading ? (
            <View style={styles.centerLoading}>
              <ActivityIndicator size="small" color="#0A84FF" />
              <Text style={styles.loadingText}>Loading notifications...</Text>
            </View>
          ) : filteredNotifications.length > 0 ? (
            filteredNotifications.map((item) => {
              const iconCfg = getNotificationIcon(item.type);
              const actorAvatar = item.data?.actor_avatar || item.data?.sender_avatar;

              return (
                <TouchableOpacity
                  key={item.id}
                  style={styles.notificationRow}
                  activeOpacity={0.75}
                  onPress={() => handleNotificationPress(item)}
                >
                  {/* Left Avatar or Icon */}
                  {actorAvatar ? (
                    <Image source={{ uri: actorAvatar }} style={styles.actorAvatar} />
                  ) : (
                    <View style={[styles.iconAvatar, { backgroundColor: iconCfg.bg }]}>
                      <Ionicons name={iconCfg.name} size={20} color={iconCfg.color} />
                    </View>
                  )}

                  {/* Body Text */}
                  <View style={styles.notifBodyCol}>
                    <Text style={styles.notifMessage} numberOfLines={2}>
                      <Text style={styles.notifTitle}>
                        {item.title ? `${item.title} ` : ''}
                      </Text>
                      {item.message}
                    </Text>
                    <Text style={styles.notifTimestamp}>
                      {formatRelativeTime(item.created_at)}
                    </Text>
                  </View>

                  {/* Unread Blue Indicator Dot on right (matching Image 4) */}
                  {!item.is_read && (
                    <View style={styles.unreadDot} />
                  )}
                </TouchableOpacity>
              );
            })
          ) : (
            <View style={styles.emptyCard}>
              <Ionicons name="notifications-outline" size={40} color="#94A3B8" style={{ marginBottom: 10 }} />
              <Text style={styles.emptyTitle}>No Notifications</Text>
              <Text style={styles.emptySub}>
                Updates about your travel stories, connections, and hangouts will appear here.
              </Text>
            </View>
          )}
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#F4F8FC',
    maxWidth: 480,
    width: '100%',
    alignSelf: 'center',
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
  headerLogo: {
    width: 120,
    height: 34,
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
  markAllReadText: {
    fontFamily: FONTS.semiBold,
    fontSize: 13,
    color: '#0A84FF',
  },
  filterPillsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    gap: 8,
    marginBottom: 14,
    zIndex: 2,
  },
  filterPill: {
    paddingHorizontal: 16,
    paddingVertical: 7,
    borderRadius: RADII.full,
    backgroundColor: 'rgba(255, 255, 255, 0.85)',
    borderWidth: 1,
    borderColor: 'rgba(10, 132, 255, 0.12)',
  },
  filterPillActive: {
    backgroundColor: '#0A84FF',
    borderColor: '#0A84FF',
  },
  filterPillText: {
    fontFamily: FONTS.semiBold,
    fontSize: 13,
    color: '#5A6E85',
  },
  filterPillTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  scrollBody: {
    paddingHorizontal: 20,
    paddingTop: 4,
  },
  notificationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(226, 232, 240, 0.65)',
  },
  actorAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#E2E8F0',
  },
  iconAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  notifBodyCol: {
    flex: 1,
    marginLeft: 14,
    marginRight: 10,
  },
  notifTitle: {
    fontFamily: FONTS.bold,
    fontWeight: '700',
    color: '#1A2B42',
  },
  notifMessage: {
    fontFamily: FONTS.regular,
    fontSize: 13.5,
    color: '#334155',
    lineHeight: 18,
  },
  notifTimestamp: {
    fontFamily: FONTS.regular,
    fontSize: 12,
    color: '#7A8B9E',
    marginTop: 4,
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#0A84FF',
  },
  centerLoading: {
    paddingVertical: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingText: {
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: '#7A8B9E',
    marginTop: 8,
  },
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 32,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginTop: 20,
  },
  emptyTitle: {
    fontFamily: FONTS.bold,
    fontSize: 16,
    color: '#1A2B42',
    marginBottom: 6,
  },
  emptySub: {
    fontFamily: FONTS.regular,
    fontSize: 13,
    color: '#7A8B9E',
    textAlign: 'center',
    lineHeight: 18,
  },
});
