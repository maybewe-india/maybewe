import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  Alert,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { COLORS, RADII, SHADOWS, FONTS, PALETTE } from '../../lib/theme';
import { useTheme } from '../../lib/themeContext';
import GradientHeader from '../../components/ui/GradientHeader';
import Avatar from '../../components/ui/Avatar';
import TrustBadge from '../../components/ui/TrustBadge';
import SkeletonCard from '../../components/ui/SkeletonCard';
import EmptyState from '../../components/ui/EmptyState';
import { useAuth } from '../../lib/authContext';
import { getMatches, updateMatchStatus } from '../../lib/matches';
import HangoutsListView from '../../components/HangoutsListView.jsx';
import CreateHangoutModal from '../../components/CreateHangoutModal.jsx';
import HangoutDetailModal from '../../components/HangoutDetailModal.jsx';
import AddToTripModal from '../../components/AddToTripModal.jsx';
import PlaceDetailModal from '../../components/PlaceDetailModal.jsx';
import ChatInboxView from '../../components/ChatInboxView.jsx';

export default function MatchesScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user, profile } = useAuth();
  const { colors, isDark } = useTheme();

  const [mainSection, setMainSection] = useState('chats'); // 'chats' | 'hangouts' | 'requests'
  const [activeTab, setActiveTab] = useState('requests'); // 'requests' | 'connections'
  const [matches, setMatches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [createHangoutVisible, setCreateHangoutVisible] = useState(false);
  const [selectedHangout, setSelectedHangout] = useState(null);
  const [addToTripPlace, setAddToTripPlace] = useState(null);
  const [selectedPlace, setSelectedPlace] = useState(null);
  const [hangoutsKey, setHangoutsKey] = useState(0);

  const fetchMatches = useCallback(async () => {
    try {
      const data = await getMatches(user?.id);
      setMatches(data);
    } catch (err) {
      console.warn('Matches fetch error:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [user?.id]);

  useEffect(() => {
    fetchMatches();
  }, [fetchMatches]);

  const onRefresh = () => {
    setRefreshing(true);
    fetchMatches();
  };

  const handleAccept = async (matchId) => {
    const senderName = profile?.name || user?.user_metadata?.name || 'A fellow traveler';
    const res = await updateMatchStatus(matchId, 'accepted', user?.id, senderName);
    if (res?.success) {
      Alert.alert('Connected! 🎉', 'You can now coordinate itineraries and chat directly.');
      fetchMatches();
    } else if (res?.isVerificationRequired) {
      Alert.alert(
        'Identity Verification Required 🛡️',
        res.error || 'To accept connections and coordinate trips, identity verification is required.',
        [
          { text: 'Later', style: 'cancel' },
          { text: 'Verify Identity', onPress: () => router.push('/(auth)/verification') },
        ]
      );
    } else {
      Alert.alert('Connection Failed', res?.error || 'Could not accept connection. Please try again.');
    }
  };

  const handleDecline = async (matchId) => {
    const res = await updateMatchStatus(matchId, 'declined', user?.id);
    if (!res?.success && !res?.isDemo) {
      Alert.alert('Error', res?.error || 'Could not update connection request.');
    }
    fetchMatches();
  };

  const openChat = (match) => {
    router.push({
      pathname: `/chat/${match.id}`,
      params: {
        matchId: match.id,
        partnerId: match.user?.id,
        partnerName: match.user?.name,
        partnerAvatar: match.user?.avatar_url,
        partnerScore: match.user?.trust_score,
        partnerVerified: match.user?.verification_status === 'verified',
        destination: match.trip?.destination || 'Upcoming Trip',
        isGroup: 'false',
      },
    });
  };

  const openReview = (match) => {
    router.push({
      pathname: `/review/${match.id}`,
      params: {
        matchId: match.id,
        reviewedId: match.user?.id,
        reviewedName: match.user?.name,
        tripId: match.trip?.id || match.trip_id || null,
        tripDestination: match.trip?.destination,
      },
    });
  };

  const pendingRequests = matches.filter((m) => m.status === 'pending');
  const connections = matches.filter((m) => m.status === 'accepted');

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <View style={styles.container}>
        <GradientHeader
          title="Connections & Chat"
          subtitle="Shared journeys & active chats"
          rightIcon="shield-checkmark-outline"
          rightAction={() => router.push('/(auth)/guidelines')}
        />

        {/* Main Section Switcher: Inbox & Circles vs Hangouts vs Requests */}
        <View style={styles.mainSwitcherWrapper}>
          <View style={[styles.mainSwitcherContainer, { backgroundColor: 'rgba(251, 250, 247, 0.95)', borderColor: '#D7D2C8' }]}>
            <TouchableOpacity
              onPress={() => setMainSection('chats')}
              style={[
                styles.mainSwitcherBtn,
                mainSection === 'chats' && styles.mainSwitcherBtnActive,
              ]}
              activeOpacity={0.8}
            >
              <Ionicons
                name="chatbubbles"
                size={14}
                color={mainSection === 'chats' ? '#FAF8F3' : '#756345'}
                style={{ marginRight: 5 }}
              />
              <Text
                style={[
                  styles.mainSwitcherTxt,
                  mainSection === 'chats' && styles.mainSwitcherTxtActive,
                ]}
              >
                Inbox & Circles
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => setMainSection('hangouts')}
              style={[
                styles.mainSwitcherBtn,
                mainSection === 'hangouts' && styles.mainSwitcherBtnActive,
              ]}
              activeOpacity={0.8}
            >
              <Ionicons
                name="wine"
                size={14}
                color={mainSection === 'hangouts' ? '#FAF8F3' : '#756345'}
                style={{ marginRight: 5 }}
              />
              <Text
                style={[
                  styles.mainSwitcherTxt,
                  mainSection === 'hangouts' && styles.mainSwitcherTxtActive,
                ]}
              >
                Hangouts
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => setMainSection('requests')}
              style={[
                styles.mainSwitcherBtn,
                mainSection === 'requests' && styles.mainSwitcherBtnActive,
              ]}
              activeOpacity={0.8}
            >
              <Ionicons
                name="mail-outline"
                size={14}
                color={mainSection === 'requests' ? '#FAF8F3' : '#756345'}
                style={{ marginRight: 5 }}
              />
              <Text
                style={[
                  styles.mainSwitcherTxt,
                  mainSection === 'requests' && styles.mainSwitcherTxtActive,
                ]}
              >
                Requests {pendingRequests.length > 0 ? `(${pendingRequests.length})` : ''}
              </Text>
              {pendingRequests.length > 0 && <View style={[styles.tabNotificationDot, { backgroundColor: '#B99A5E' }]} />}
            </TouchableOpacity>
          </View>
        </View>

        {mainSection === 'hangouts' ? (
          <HangoutsListView
            key={hangoutsKey}
            onSelectHangout={(h) => setSelectedHangout(h)}
            onCreateHangout={() => setCreateHangoutVisible(true)}
          />
        ) : mainSection === 'chats' ? (
          <ChatInboxView
            userId={user?.id}
            onSelectConversation={(conv) => {
              router.push({
                pathname: `/chat/${conv.id}`,
                params: {
                  chatGroupId: conv.id,
                  partnerName: conv.name,
                  partnerAvatar: conv.avatar_url,
                  destination: conv.destination,
                  isGroup: !conv.is_direct ? 'true' : 'false',
                  dates: 'Upcoming Journey',
                },
              });
            }}
            onCreateHangout={() => setCreateHangoutVisible(true)}
          />
        ) : (
          <ScrollView
            contentContainerStyle={[
              styles.scrollBody,
              { paddingBottom: Math.max(insets.bottom, 24) + 160 },
            ]}
            showsVerticalScrollIndicator={false}
            refreshControl={
              <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />
            }
          >
            {/* Segmented Sub-Tabs: Requests vs Connected Partners */}
            <View style={styles.subTabRow}>
              <TouchableOpacity
                style={[styles.subTabPill, activeTab === 'requests' && styles.subTabPillActive]}
                onPress={() => setActiveTab('requests')}
                activeOpacity={0.8}
              >
                <Text style={[styles.subTabPillText, activeTab === 'requests' && styles.subTabPillTextActive]}>
                  Pending Requests ({pendingRequests.length})
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.subTabPill, activeTab === 'connections' && styles.subTabPillActive]}
                onPress={() => setActiveTab('connections')}
                activeOpacity={0.8}
              >
                <Text style={[styles.subTabPillText, activeTab === 'connections' && styles.subTabPillTextActive]}>
                  Connected Partners ({connections.length})
                </Text>
              </TouchableOpacity>
            </View>

            {activeTab === 'requests' ? (
              pendingRequests.length > 0 ? (
                pendingRequests.map((req) => {
                  const isIncoming = req.is_incoming !== false && req.user_a_id !== user?.id;
                  return (
                    <View key={req.id} style={[styles.requestCard, { backgroundColor: 'rgba(251, 250, 247, 0.95)', borderColor: '#D7D2C8' }, SHADOWS.card]}>
                      <View style={styles.cardTopRow}>
                        <Avatar
                          uri={req.user?.avatar_url}
                          name={req.user?.name}
                          size={56}
                          verified={req.user?.verification_status === 'verified'}
                          ringVariant="peach"
                        />

                        <View style={styles.cardInfo}>
                          <View style={styles.nameScoreRow}>
                            <Text style={[styles.userName, { color: colors.textPrimary }]}>{req.user?.name}</Text>
                            <TrustBadge
                              score={req.user?.trust_score || 4.8}
                              verificationStatus={req.user?.verification_status}
                              variant="compact"
                            />
                          </View>

                          <Text style={[styles.tripMeta, { color: colors.textSecondary }]} numberOfLines={1}>
                            📍 {req.trip?.destination || 'Upcoming Trip'} ({req.trip?.dates || `${req.trip?.date_from || ''} – ${req.trip?.date_to || ''}`})
                          </Text>

                          {req.user?.travel_styles && (
                            <Text style={[styles.stylesNote, { color: colors.textMuted }]}>
                              Travel styles: {Array.isArray(req.user.travel_styles) ? req.user.travel_styles.slice(0, 2).join(', ') : req.user.travel_styles}
                            </Text>
                          )}
                        </View>
                      </View>

                      {/* Initial Note */}
                      {req.initialNote && (
                        <View style={[styles.noteBox, { backgroundColor: '#F1EEE6', borderColor: '#D7D2C8', borderWidth: 1 }]}>
                          <Text style={[styles.noteText, { color: colors.textSecondary }]}>"{req.initialNote}"</Text>
                        </View>
                      )}

                      {/* Actions */}
                      {isIncoming ? (
                        <View style={styles.requestActionsRow}>
                          <TouchableOpacity
                            onPress={() => handleDecline(req.id)}
                            style={[styles.declineBtn, { backgroundColor: '#F1EEE6', borderColor: '#D7D2C8', borderWidth: 1 }]}
                            activeOpacity={0.7}
                          >
                            <Text style={[styles.declineBtnText, { color: '#171817' }]}>Decline</Text>
                          </TouchableOpacity>

                          <TouchableOpacity
                            onPress={() => handleAccept(req.id)}
                            style={[styles.acceptBtn, { backgroundColor: '#171817', borderWidth: 1, borderColor: 'rgba(255, 255, 255, 0.12)' }]}
                            activeOpacity={0.85}
                          >
                            <Ionicons name="checkmark-circle" size={17} color="#B99A5E" style={{ marginRight: 6 }} />
                            <Text style={[styles.acceptBtnText, { color: '#FBFAF7' }]}>Accept Connection</Text>
                          </TouchableOpacity>
                        </View>
                      ) : (
                        <View style={styles.requestActionsRow}>
                          <View style={styles.pendingBadge}>
                            <Ionicons name="time-outline" size={14} color="#756345" style={{ marginRight: 5 }} />
                            <Text style={styles.pendingBadgeText}>Request Sent • Awaiting Response</Text>
                          </View>
                          <TouchableOpacity
                            onPress={() => handleDecline(req.id)}
                            style={[styles.declineBtn, { backgroundColor: '#F1EEE6', borderColor: '#D7D2C8', borderWidth: 1, paddingHorizontal: 12 }]}
                            activeOpacity={0.7}
                          >
                            <Text style={[styles.declineBtnText, { color: '#756345', fontSize: 12 }]}>Withdraw</Text>
                          </TouchableOpacity>
                        </View>
                      )}
                    </View>
                  );
                })
              ) : (
                <EmptyState
                  icon="mail-unread-outline"
                  title="No pending requests"
                  description="When other MaybeWe travelers reach out to join your trips, their connection requests will appear here."
                />
              )
            ) : (
              /* Connected Partners Tab */
              connections.length > 0 ? (
                connections.map((conn) => (
                  <View key={conn.id} style={[styles.requestCard, { backgroundColor: 'rgba(251, 250, 247, 0.95)', borderColor: '#D7D2C8' }, SHADOWS.card]}>
                    <View style={styles.cardTopRow}>
                      <Avatar
                        uri={conn.user?.avatar_url}
                        name={conn.user?.name}
                        size={56}
                        verified={conn.user?.verification_status === 'verified'}
                        ringVariant="peach"
                      />

                      <View style={styles.cardInfo}>
                        <View style={styles.nameScoreRow}>
                          <Text style={[styles.userName, { color: colors.textPrimary }]}>{conn.user?.name}</Text>
                          <TrustBadge
                            score={conn.user?.trust_score || 4.9}
                            verificationStatus={conn.user?.verification_status}
                            variant="compact"
                          />
                        </View>

                        <Text style={[styles.tripMeta, { color: colors.textSecondary }]} numberOfLines={1}>
                          📍 {conn.trip?.destination || 'Upcoming Trip'} ({conn.trip?.dates || `${conn.trip?.date_from || ''} – ${conn.trip?.date_to || ''}`})
                        </Text>

                        <Text style={[styles.stylesNote, { color: '#756345' }]}>
                          Connected Travel Partner
                        </Text>
                      </View>
                    </View>

                    <View style={styles.requestActionsRow}>
                      <TouchableOpacity
                        onPress={() => openReview(conn)}
                        style={[styles.declineBtn, { backgroundColor: '#F1EEE6', borderColor: '#D7D2C8', borderWidth: 1, flexDirection: 'row', alignItems: 'center' }]}
                        activeOpacity={0.7}
                      >
                        <Ionicons name="star-outline" size={14} color="#756345" style={{ marginRight: 5 }} />
                        <Text style={[styles.declineBtnText, { color: '#756345' }]}>Review</Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        onPress={() => openChat(conn)}
                        style={[styles.acceptBtn, { backgroundColor: '#171817', borderWidth: 1, borderColor: 'rgba(255, 255, 255, 0.12)', flexDirection: 'row', alignItems: 'center' }]}
                        activeOpacity={0.85}
                      >
                        <Ionicons name="chatbubbles" size={15} color="#B99A5E" style={{ marginRight: 6 }} />
                        <Text style={[styles.acceptBtnText, { color: '#FBFAF7' }]}>Open Chat</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                ))
              ) : (
                <EmptyState
                  icon="people-outline"
                  title="No connected partners yet"
                  description="When you accept connection requests from fellow travelers, you can coordinate trips, chat directly, and write reviews here."
                />
              )
            )}
          </ScrollView>
        )}
      </View>

      {/* Create Hangout Modal */}
      <CreateHangoutModal
        visible={createHangoutVisible}
        onClose={() => setCreateHangoutVisible(false)}
        onCreated={(hangout) => {
          setHangoutsKey((k) => k + 1);
          setSelectedHangout(hangout);
        }}
      />

      {/* Hangout Detail Modal */}
      <HangoutDetailModal
        hangout={selectedHangout}
        visible={!!selectedHangout}
        onClose={() => setSelectedHangout(null)}
        currentUser={user}
        onUpdate={() => setHangoutsKey((k) => k + 1)}
        onAddToTrip={(place) => {
          setAddToTripPlace(place);
        }}
        onSelectPlace={(place) => {
          setSelectedPlace(place);
        }}
      />

      {/* Add To Trip Modal */}
      <AddToTripModal
        place={addToTripPlace}
        visible={!!addToTripPlace}
        onClose={() => setAddToTripPlace(null)}
      />

      {/* Place Detail Modal */}
      <PlaceDetailModal
        place={selectedPlace}
        visible={!!selectedPlace}
        onClose={() => setSelectedPlace(null)}
        onAddToTrip={(place) => setAddToTripPlace(place)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  container: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  tabBarWrapper: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 4,
  },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: '#F1F5F9',
    borderRadius: RADII.xl,
    padding: 4,
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  tabBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderRadius: RADII.lg,
  },
  activeTabBtn: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  tabBtnText: {
    fontFamily: FONTS.semiBold,
    fontSize: 13,
    fontWeight: '600',
    color: '#64748B',
  },
  activeTabBtnText: {
    fontFamily: FONTS.bold,
    color: '#0F172A',
    fontWeight: '700',
  },
  tabNotificationDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#0F172A',
    marginLeft: 6,
  },
  scrollBody: {
    padding: 16,
  },
  connectionCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: RADII['2xl'],
    padding: 16,
    marginBottom: 18,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    ...SHADOWS.card,
  },
  requestCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: RADII['2xl'],
    padding: 16,
    marginBottom: 18,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    ...SHADOWS.card,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  cardInfo: {
    flex: 1,
    marginLeft: 14,
  },
  nameScoreRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 3,
  },
  userName: {
    fontFamily: FONTS.bold,
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.textPrimary,
    letterSpacing: -0.2,
  },
  tripMeta: {
    fontFamily: FONTS.semiBold,
    fontSize: 12,
    color: '#475569',
    fontWeight: '600',
    marginBottom: 4,
  },
  stylesNote: {
    fontFamily: FONTS.regular,
    fontSize: 11,
    color: COLORS.textSecondary,
    marginBottom: 2,
  },
  lastMessagePreview: {
    fontFamily: FONTS.regular,
    fontSize: 13,
    color: COLORS.textSecondary,
    lineHeight: 18,
  },
  chatActionIndicator: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 8,
  },
  connectionBottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
  },
  reviewQuickBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 4,
    paddingHorizontal: 6,
  },
  reviewQuickText: {
    fontFamily: FONTS.bold,
    fontSize: 12,
    color: COLORS.sunset,
    fontWeight: '700',
  },
  openChatPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: RADII.full,
  },
  openChatPillText: {
    fontFamily: FONTS.bold,
    fontSize: 12,
    color: '#0F172A',
    fontWeight: '700',
  },
  noteBox: {
    backgroundColor: '#F1F5F9',
    borderRadius: RADII.lg,
    padding: 12,
    marginVertical: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  noteText: {
    fontFamily: FONTS.regular,
    fontSize: 13,
    color: COLORS.textSecondary,
    fontStyle: 'italic',
    lineHeight: 18,
  },
  requestActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  declineBtn: {
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: RADII.xl,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  declineBtnText: {
    fontFamily: FONTS.bold,
    fontSize: 13,
    fontWeight: '700',
    color: '#475569',
  },
  acceptBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: RADII.xl,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    ...SHADOWS.soft,
  },
  acceptBtnText: {
    fontFamily: FONTS.bold,
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
  },

  /* Sub Tab Row for Requests & Connected Partners */
  subTabRow: {
    flexDirection: 'row',
    marginBottom: 16,
    gap: 8,
  },
  subTabPill: {
    paddingVertical: 7,
    paddingHorizontal: 14,
    borderRadius: RADII.full,
    backgroundColor: 'rgba(251, 250, 247, 0.95)',
    borderWidth: 1,
    borderColor: '#D7D2C8',
  },
  subTabPillActive: {
    backgroundColor: '#171817',
    borderColor: '#171817',
  },
  subTabPillText: {
    fontFamily: FONTS.semiBold,
    fontSize: 12,
    color: '#756345',
  },
  subTabPillTextActive: {
    color: '#FAF8F3',
    fontWeight: '700',
  },
  pendingBadge: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 10,
    backgroundColor: '#F1EEE6',
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: '#D7D2C8',
  },
  pendingBadgeText: {
    fontFamily: FONTS.regular,
    fontSize: 12,
    color: '#756345',
  },

  /* Main Switcher */
  mainSwitcherWrapper: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 4,
  },
  mainSwitcherContainer: {
    flexDirection: 'row',
    backgroundColor: '#F1F5F9',
    borderRadius: RADII.xl,
    padding: 4,
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  mainSwitcherBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderRadius: RADII.lg,
  },
  mainSwitcherBtnActive: {
    backgroundColor: '#171817',
    borderWidth: 1,
    borderColor: '#171817',
  },
  mainSwitcherTxt: {
    fontFamily: FONTS.semiBold,
    fontSize: 13,
    fontWeight: '600',
    color: '#77766F',
  },
  mainSwitcherTxtActive: {
    color: '#FBFAF7',
    fontWeight: '700',
  },
});
