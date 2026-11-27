// ============================================================================
// MAYBEWE LUXURY CHAT INBOX VIEW (components/ChatInboxView.jsx)
// Boutique travel concierge inbox for Direct Chats, Hangouts, and Groups
// Replicates the visual reference pixel-for-pixel with REAL authenticated data
// ============================================================================

import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  TextInput,
  RefreshControl,
  Image,
  Platform,
  ActivityIndicator,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter, useFocusEffect } from 'expo-router';
import { fetchConversations, searchConversations, markConversationRead } from '../lib/groupChat.js';
import { getUnreadNotificationsCount } from '../lib/notifications.js';
import NotificationCenterModal from './NotificationCenterModal.jsx';
import MaybeWeBrandLogo from './ui/MaybeWeBrandLogo.jsx';
import { FONTS, RADII, SHADOWS } from '../lib/theme';
import { useAuth } from '../lib/authContext';
import { useTheme } from '../lib/themeContext';

export default function ChatInboxView({
  userId,
  onSelectConversation,
  onCreateHangout,
}) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user, profile } = useAuth();
  const { isDark } = useTheme();

  const [conversations, setConversations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [filterType, setFilterType] = useState('all'); // 'all' | 'direct' | 'groups' | 'hangouts'
  const [searchQuery, setSearchQuery] = useState('');
  const [notifModalVisible, setNotifModalVisible] = useState(false);
  const [unreadNotifCount, setUnreadNotifCount] = useState(0);

  // Authenticated user ID resolution
  const effectiveUserId = userId || user?.id;

  useEffect(() => {
    if (effectiveUserId) {
      getUnreadNotificationsCount(effectiveUserId)
        .then((cnt) => setUnreadNotifCount(cnt || 0))
        .catch(() => {});
    }
  }, [effectiveUserId]);

  const loadConversations = useCallback(async (query = '') => {
    if (!effectiveUserId) {
      setConversations([]);
      setLoading(false);
      return;
    }
    try {
      if (query.trim()) {
        const results = await searchConversations(effectiveUserId, query);
        setConversations(Array.isArray(results) ? results : []);
      } else {
        const data = await fetchConversations(effectiveUserId);
        setConversations(Array.isArray(data) ? data : []);
      }
    } catch (err) {
      console.warn('Error loading conversations:', err);
      setConversations([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [effectiveUserId]);

  // Refresh conversations automatically whenever the Chats tab comes into focus
  useFocusEffect(
    useCallback(() => {
      loadConversations(searchQuery);
    }, [loadConversations, searchQuery])
  );

  const onRefresh = () => {
    setRefreshing(true);
    loadConversations(searchQuery);
  };

  // Filter categorization:
  // - Direct: is_direct is true
  // - Hangouts: has hangout_id
  // - Groups: not direct and not hangout (or trip groups)
  const filteredList = conversations.filter((c) => {
    if (filterType === 'direct') return c.is_direct;
    if (filterType === 'hangouts') return Boolean(c.hangout_id);
    if (filterType === 'groups') return !c.is_direct && !c.hangout_id;
    return true;
  });

  const formatTimestamp = (isoString) => {
    if (!isoString) return '';
    const date = new Date(isoString);
    const now = new Date();
    const diffMs = now - date;
    const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

    if (diffDays === 0) {
      return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', hour12: true });
    } else if (diffDays === 1) {
      return 'Yesterday';
    } else if (diffDays < 7) {
      return date.toLocaleDateString([], { weekday: 'short' });
    }
    return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
  };

  return (
    <View style={styles.container}>
      <ScrollView
        contentContainerStyle={[
          styles.scrollBody,
          { paddingBottom: Math.max(insets.bottom, 24) + 96 },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor="#0A84FF"
            colors={['#0A84FF']}
          />
        }
      >
        {/* ============================================================ */}
        {/* 1. CLEAN COMPACT HEADER (Brand Logo on Left, High Contrast)  */}
        {/* ============================================================ */}
        <View style={[styles.headerSection, { paddingTop: Math.max(insets.top, 16) + 6 }]}>
          <View style={styles.topBar}>
            <TouchableOpacity
              onPress={() => router.push('/(tabs)/index')}
              activeOpacity={0.85}
              accessibilityLabel="MaybeWe Home"
              style={styles.headerLogoWrapper}
            >
              <MaybeWeBrandLogo width={125} height={38} />
            </TouchableOpacity>
          </View>

          {/* Title & Subtitle */}
          <View style={styles.titleSection}>
            <Text style={styles.chatsTitle}>Chats</Text>
            <Text style={styles.chatsSubtitle}>Your conversations and hangouts</Text>
          </View>
        </View>

        {/* ============================================================ */}
        {/* 2. SEARCH & CIRCULAR FILTER BUTTON                          */}
        {/* ============================================================ */}
        <View style={styles.searchRow}>
          <View style={styles.searchBarContainer}>
            <Ionicons name="search-outline" size={19} color="#7A8B9E" style={styles.searchIcon} />
            <TextInput
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder="Search chats, people, or groups"
              placeholderTextColor="#8C9CAE"
              style={styles.searchInput}
              returnKeyType="search"
            />
            {searchQuery.length > 0 && (
              <TouchableOpacity onPress={() => setSearchQuery('')} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                <Ionicons name="close-circle" size={17} color="#7A8B9E" />
              </TouchableOpacity>
            )}
          </View>

          <TouchableOpacity
            style={styles.filterCircleBtn}
            activeOpacity={0.8}
            onPress={() => {
              // Cycle or open quick filter view
              const nextFilter = filterType === 'all' ? 'direct' : filterType === 'direct' ? 'groups' : filterType === 'groups' ? 'hangouts' : 'all';
              setFilterType(nextFilter);
            }}
            accessibilityLabel="Filter chats"
          >
            <Ionicons name="options-outline" size={20} color="#1A2B42" />
          </TouchableOpacity>
        </View>

        {/* ============================================================ */}
        {/* 3. FILTER PILLS (All, Direct, Groups, Hangouts, Add Friends) */}
        {/* ============================================================ */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterPillsRow}
        >
          <TouchableOpacity
            style={[styles.filterPill, filterType === 'all' && styles.filterPillActive]}
            onPress={() => setFilterType('all')}
            activeOpacity={0.8}
          >
            <Text style={[styles.filterPillText, filterType === 'all' && styles.filterPillTextActive]}>
              All
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.filterPill, filterType === 'direct' && styles.filterPillActive]}
            onPress={() => setFilterType('direct')}
            activeOpacity={0.8}
          >
            <Text style={[styles.filterPillText, filterType === 'direct' && styles.filterPillTextActive]}>
              Direct
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.filterPill, filterType === 'groups' && styles.filterPillActive]}
            onPress={() => setFilterType('groups')}
            activeOpacity={0.8}
          >
            <Text style={[styles.filterPillText, filterType === 'groups' && styles.filterPillTextActive]}>
              Groups
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.filterPill, filterType === 'hangouts' && styles.filterPillActive]}
            onPress={() => setFilterType('hangouts')}
            activeOpacity={0.8}
          >
            <Ionicons
              name="calendar-outline"
              size={13}
              color={filterType === 'hangouts' ? '#FFFFFF' : '#475569'}
              style={{ marginRight: 4 }}
            />
            <Text style={[styles.filterPillText, filterType === 'hangouts' && styles.filterPillTextActive]}>
              Hangouts
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.filterPill, styles.addFriendsPill]}
            onPress={() => router.push('/add-friends')}
            activeOpacity={0.8}
          >
            <Ionicons
              name="person-add-outline"
              size={14}
              color="#0A84FF"
              style={{ marginRight: 5 }}
            />
            <Text style={[styles.filterPillText, styles.addFriendsPillText]}>
              Add Friends
            </Text>
          </TouchableOpacity>
        </ScrollView>

        {/* ============================================================ */}
        {/* 4. CONVERSATION LIST (Real Authenticated Data Only)          */}
        {/* ============================================================ */}
        <View style={styles.conversationsList}>
          {loading ? (
            <View style={styles.loadingContainer}>
              <ActivityIndicator size="small" color="#0A84FF" />
            </View>
          ) : filteredList.length > 0 ? (
            filteredList.map((item, index) => {
              const isGroup = !item.is_direct;
              const hasUnread = Number(item.unread_count) > 0;
              const isOnline = Boolean(item.online && item.is_direct);

              return (
                <TouchableOpacity
                  key={item.id || `conv-${index}`}
                  style={styles.conversationRow}
                  activeOpacity={0.7}
                  onPress={() => {
                    if (Number(item.unread_count) > 0) {
                      setConversations((prev) =>
                        prev.map((c) => (c.id === item.id ? { ...c, unread_count: 0 } : c))
                      );
                      markConversationRead(item.id, effectiveUserId);
                    }
                    onSelectConversation && onSelectConversation(item);
                  }}
                >
                  {/* Left Avatar */}
                  <View style={styles.avatarWrapper}>
                    <Image
                      source={{
                        uri:
                          item.avatar_url ||
                          (isGroup
                            ? 'https://images.unsplash.com/photo-1512343879784-a960bf40e7f2?w=500'
                            : 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=500'),
                      }}
                      style={styles.avatarImage}
                    />
                    {/* Real Online Dot if authenticated presence is active */}
                    {isOnline && <View style={styles.onlineBadgeDot} />}
                  </View>

                  {/* Center Content */}
                  <View style={styles.conversationInfo}>
                    <View style={styles.nameRow}>
                      <Text style={styles.conversationName} numberOfLines={1}>
                        {item.name || (isGroup ? 'Group Chat' : 'Travel Companion')}
                      </Text>

                      {/* Group Indicator or Verified Checkmark */}
                      {isGroup ? (
                        <Ionicons
                          name="people"
                          size={15}
                          color="#7A8B9E"
                          style={{ marginLeft: 5 }}
                        />
                      ) : item.verified ? (
                        <Ionicons
                          name="checkmark-circle"
                          size={15}
                          color="#0A84FF"
                          style={{ marginLeft: 5 }}
                        />
                      ) : null}
                    </View>

                    <Text
                      style={[
                        styles.lastMessagePreview,
                        hasUnread && styles.lastMessagePreviewUnread,
                      ]}
                      numberOfLines={1}
                    >
                      {item.last_message || 'No messages yet'}
                    </Text>
                  </View>

                  {/* Right Column: Time & Unread Badge or Muted Bell */}
                  <View style={styles.rightColumn}>
                    <Text style={[styles.timeText, hasUnread && styles.timeTextUnread]}>
                      {formatTimestamp(item.last_message_time)}
                    </Text>

                    {hasUnread ? (
                      <View style={styles.unreadCountBadge}>
                        <Text style={styles.unreadCountText}>
                          {item.unread_count > 99 ? '99+' : item.unread_count}
                        </Text>
                      </View>
                    ) : item.is_muted ? (
                      <Ionicons
                        name="notifications-off-outline"
                        size={15}
                        color="#A0AEC0"
                        style={{ marginTop: 4 }}
                      />
                    ) : (
                      <View style={{ height: 18 }} />
                    )}
                  </View>
                </TouchableOpacity>
              );
            })
          ) : (
            /* Premium Authentic Empty State */
            <View style={styles.emptyCard}>
              <View style={styles.emptyIconCircle}>
                <Ionicons name="chatbubbles-outline" size={34} color="#0A84FF" />
              </View>
              <Text style={styles.emptyTitle}>
                {searchQuery.trim()
                  ? 'No matching conversations'
                  : filterType === 'hangouts'
                  ? 'No hangout chats yet'
                  : filterType === 'groups'
                  ? 'No group circles yet'
                  : filterType === 'direct'
                  ? 'No direct messages yet'
                  : 'Start Your First Conversation'}
              </Text>
              <Text style={styles.emptySubtitle}>
                {searchQuery.trim()
                  ? `No chats found matching "${searchQuery}". Try a different name or group.`
                  : 'Connect with fellow travelers exploring the same destinations, join an active hangout, or plan a meetup together.'}
              </Text>

              {onCreateHangout && (
                <TouchableOpacity
                  style={styles.emptyActionBtn}
                  activeOpacity={0.85}
                  onPress={onCreateHangout}
                >
                  <Ionicons name="add" size={17} color="#FFFFFF" style={{ marginRight: 6 }} />
                  <Text style={styles.emptyActionBtnText}>Create a Hangout</Text>
                </TouchableOpacity>
              )}
            </View>
          )}
        </View>
      </ScrollView>

      {/* ============================================================ */}
      {/* 5. FLOATING BLUE COMPOSE/PENCIL BUTTON                       */}
      {/* ============================================================ */}
      <View
        style={[
          styles.fabWrapper,
          { bottom: Math.max(insets.bottom, 16) + 84 },
        ]}
        pointerEvents="box-none"
      >
        <TouchableOpacity
          style={styles.fabButton}
          activeOpacity={0.88}
          onPress={() => {
            if (onCreateHangout) {
              onCreateHangout();
            } else {
              router.push('/(tabs)/discovery');
            }
          }}
          accessibilityLabel="Compose or Start Hangout"
        >
          <LinearGradient
            colors={['#2A92FF', '#0A84FF', '#0066DD']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.fabGradient}
          >
            <Ionicons name="pencil" size={22} color="#FFFFFF" />
          </LinearGradient>
        </TouchableOpacity>
      </View>

      {/* Notifications Modal */}
      <NotificationCenterModal
        visible={notifModalVisible}
        userId={effectiveUserId}
        onClose={() => {
          setNotifModalVisible(false);
          if (effectiveUserId) {
            getUnreadNotificationsCount(effectiveUserId)
              .then(setUnreadNotifCount)
              .catch(() => {});
          }
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F4F8FC',
  },
  scrollBody: {
    paddingBottom: 120,
  },

  // 1. Clean Header
  headerSection: {
    paddingHorizontal: 20,
    paddingBottom: 12,
    backgroundColor: '#F4F8FC',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 4,
    width: '100%',
  },
  headerLogoWrapper: {
    alignItems: 'flex-start',
    justifyContent: 'center',
  },
  titleSection: {
    marginTop: 8,
    marginBottom: 4,
  },
  chatsTitle: {
    fontFamily: FONTS.extraBold,
    fontSize: 30,
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: -0.6,
  },
  chatsSubtitle: {
    fontFamily: FONTS.medium,
    fontSize: 14,
    color: '#64748B',
    marginTop: 2,
    lineHeight: 20,
  },

  // 2. Search & Filter
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    marginBottom: 14,
    gap: 10,
  },
  searchBarContainer: {
    flex: 1,
    height: 46,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: RADII.full,
    paddingHorizontal: 16,
    borderWidth: 1,
    borderColor: 'rgba(10, 132, 255, 0.14)',
    ...Platform.select({
      web: { boxShadow: '0 2px 8px rgba(10, 132, 255, 0.05)' },
      ios: { shadowColor: '#0A84FF', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.06, shadowRadius: 6 },
      android: { elevation: 2 },
    }),
  },
  searchIcon: {
    marginRight: 10,
  },
  searchInput: {
    flex: 1,
    fontFamily: FONTS.medium,
    fontSize: 14,
    color: '#0F172A',
    padding: 0,
    height: '100%',
  },
  filterCircleBtn: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(10, 132, 255, 0.14)',
    ...Platform.select({
      web: { boxShadow: '0 2px 8px rgba(10, 132, 255, 0.05)' },
      ios: { shadowColor: '#0A84FF', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.06, shadowRadius: 6 },
      android: { elevation: 2 },
    }),
  },

  // 3. Filter Pills
  filterPillsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    marginBottom: 16,
    gap: 8,
  },
  filterPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 36,
    paddingHorizontal: 16,
    borderRadius: RADII.full,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: 'rgba(10, 132, 255, 0.12)',
    ...Platform.select({
      web: { boxShadow: '0 1px 4px rgba(0, 0, 0, 0.02)' },
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.04, shadowRadius: 3 },
      android: { elevation: 1 },
    }),
  },
  filterPillActive: {
    backgroundColor: '#0A84FF',
    borderColor: '#0A84FF',
  },
  addFriendsPill: {
    backgroundColor: '#EFF6FF',
    borderColor: 'rgba(10, 132, 255, 0.25)',
  },
  addFriendsPillText: {
    color: '#0A84FF',
    fontFamily: FONTS.bold,
  },
  filterPillText: {
    fontFamily: FONTS.semiBold,
    fontSize: 13,
    color: '#475569',
    fontWeight: '600',
  },
  filterPillTextActive: {
    color: '#FFFFFF',
    fontFamily: FONTS.bold,
  },

  // 4. Conversation List
  conversationsList: {
    paddingHorizontal: 20,
  },
  loadingContainer: {
    paddingVertical: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  conversationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(226, 232, 240, 0.75)',
  },
  avatarWrapper: {
    position: 'relative',
    width: 52,
    height: 52,
  },
  avatarImage: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#E2E8F0',
  },
  onlineBadgeDot: {
    position: 'absolute',
    bottom: 1,
    right: 1,
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: '#10B981',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  conversationInfo: {
    flex: 1,
    marginLeft: 13,
    marginRight: 8,
    justifyContent: 'center',
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  conversationName: {
    fontFamily: FONTS.bold,
    fontSize: 15.5,
    fontWeight: '700',
    color: '#0F172A',
    letterSpacing: -0.2,
  },
  lastMessagePreview: {
    fontFamily: FONTS.regular,
    fontSize: 13.5,
    color: '#64748B',
    lineHeight: 18,
  },
  lastMessagePreviewUnread: {
    fontFamily: FONTS.semiBold,
    fontWeight: '600',
    color: '#0F172A',
  },
  rightColumn: {
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    minWidth: 54,
  },
  timeText: {
    fontFamily: FONTS.medium,
    fontSize: 11.5,
    color: '#A0AEC0',
    marginBottom: 6,
  },
  timeTextUnread: {
    color: '#0A84FF',
    fontFamily: FONTS.bold,
  },
  unreadCountBadge: {
    backgroundColor: '#0A84FF',
    borderRadius: 10,
    minWidth: 20,
    height: 20,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unreadCountText: {
    fontFamily: FONTS.bold,
    fontSize: 11,
    color: '#FFFFFF',
    fontWeight: '700',
  },

  // Empty State
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 30,
    alignItems: 'center',
    marginTop: 10,
    borderWidth: 1,
    borderColor: 'rgba(10, 132, 255, 0.10)',
    ...Platform.select({
      web: { boxShadow: '0 6px 20px rgba(10, 132, 255, 0.05)' },
      ios: { shadowColor: '#0A84FF', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.08, shadowRadius: 10 },
      android: { elevation: 2 },
    }),
  },
  emptyIconCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: '#EEF6FF',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  emptyTitle: {
    fontFamily: FONTS.bold,
    fontSize: 17,
    color: '#1A2B42',
    marginBottom: 6,
    textAlign: 'center',
  },
  emptySubtitle: {
    fontFamily: FONTS.regular,
    fontSize: 13,
    color: '#718096',
    textAlign: 'center',
    lineHeight: 19,
    marginBottom: 20,
    paddingHorizontal: 10,
  },
  emptyActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#0A84FF',
    paddingHorizontal: 20,
    paddingVertical: 11,
    borderRadius: RADII.full,
  },
  emptyActionBtnText: {
    fontFamily: FONTS.bold,
    fontSize: 13,
    color: '#FFFFFF',
    fontWeight: '700',
  },

  // 5. FAB Compose Button
  fabWrapper: {
    position: 'absolute',
    right: 20,
    zIndex: 99,
  },
  fabButton: {
    width: 56,
    height: 56,
    borderRadius: 28,
    overflow: 'hidden',
    ...Platform.select({
      web: { boxShadow: '0 8px 24px rgba(10, 132, 255, 0.38)' },
      ios: { shadowColor: '#0A84FF', shadowOffset: { width: 0, height: 5 }, shadowOpacity: 0.35, shadowRadius: 10 },
      android: { elevation: 6 },
    }),
  },
  fabGradient: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
