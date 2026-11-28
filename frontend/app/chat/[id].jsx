// ============================================================================
// MAYBEWE LUXURY CHAT & REALTIME COLLABORATION SCREEN (app/chat/[id].jsx)
// Phase C: Group Chat, Realtime, Replies, Reactions, Travel Cards & Hangouts
// Zero TypeScript, Pure JavaScript/JSX
// ============================================================================

import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TextInput,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  Dimensions,
  Alert,
  Image,
  ImageBackground,
  Modal,
  AppState,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { COLORS, RADII, SHADOWS, FONTS, PALETTE } from '../../lib/theme';
import Avatar from '../../components/ui/Avatar';
import InChatSafetyWarning from '../../components/InChatSafetyWarning';
import LiveLocationShare from '../../components/LiveLocationShare';
import SafetyReportModal from '../../components/SafetyReportModal';
import TravelMessageCard from '../../components/TravelMessageCard';
import ChatSharePickerModal from '../../components/ChatSharePickerModal';
import MessageActionModal from '../../components/MessageActionModal';
import PlaceDetailModal from '../../components/PlaceDetailModal';
import AddToTripModal from '../../components/AddToTripModal';
import HangoutDetailModal from '../../components/HangoutDetailModal';
import LiveLocationCard from '../../components/LiveLocationCard';
import LiveLocationConsentModal from '../../components/LiveLocationConsentModal';
import LiveLocationMapModal from '../../components/LiveLocationMapModal';
import FeatureNoticeModal from '../../components/FeatureNoticeModal';
import {
  getActiveLiveLocationSession,
  formatRemainingTime,
  subscribeToLiveLocation,
} from '../../lib/liveLocation.js';

import { useAuth } from '../../lib/authContext';
import { useTheme } from '../../lib/themeContext';
import { supabase, isSupabaseConfigured, isValidUUID } from '../../lib/supabaseClient';
import {
  fetchGroupMessages,
  sendChatMessage,
  subscribeToChatGroup,
  toggleMessageReaction,
  deleteChatMessage,
  markConversationRead,
  ALLOWED_REACTIONS,
} from '../../lib/groupChat';
import { getMessages, sendMessage, subscribeToMessages } from '../../lib/messages';
import { scanMessageForSafety } from '../../lib/safety';

const { width: SCREEN_W } = Dimensions.get('window');
const HERO_IMAGE = require('../../assets/images/dest_ladakh.jpg');

export default function ChatScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const {
    id: conversationId,
    partnerName,
    partnerAvatar,
    partnerScore,
    partnerVerified,
    destination,
    dates,
    isGroup,
    matchId: paramMatchId,
    chatGroupId: paramChatGroupId,
    partnerId: paramPartnerId,
  } = useLocalSearchParams();

  const { session, user, profile } = useAuth();
  const { colors, isDark } = useTheme();

  const [messages, setMessages] = useState([]);
  const [inputText, setInputText] = useState('');
  const [replyingTo, setReplyingTo] = useState(null);
  const [safetyAlertReason, setSafetyAlertReason] = useState(null);

  // Modals state
  const [sharePickerVisible, setSharePickerVisible] = useState(false);
  const [actionModalMessage, setActionModalMessage] = useState(null);
  const [locationModalVisible, setLocationModalVisible] = useState(false);
  const [reportModalVisible, setReportModalVisible] = useState(false);
  const [locationChoiceModalVisible, setLocationChoiceModalVisible] = useState(false);
  const [liveLocationConsentVisible, setLiveLocationConsentVisible] = useState(false);
  const [liveLocationMapVisible, setLiveLocationMapVisible] = useState(false);
  const [activeLiveSession, setActiveLiveSession] = useState(null);
  const [selectedMapSession, setSelectedMapSession] = useState(null);
  const [stopToastMessage, setStopToastMessage] = useState(null);
  const toastTimeoutRef = useRef(null);

  // Travel detail modals
  const [selectedPlaceId, setSelectedPlaceId] = useState(null);
  const [addToTripPlaceId, setAddToTripPlaceId] = useState(null);
  const [selectedHangoutId, setSelectedHangoutId] = useState(null);
  const [viewingPhoto, setViewingPhoto] = useState(null);
  const [featureNotice, setFeatureNotice] = useState(null); // { visible: boolean, type: string }

  const flatListRef = useRef(null);

  const currentUserId = user?.id || session?.user?.id || profile?.id || (!isSupabaseConfigured ? 'user-demo-priya' : null);
  const currentUserName = profile?.name || user?.user_metadata?.name || 'Explorer';
  const currentUserAvatar = profile?.avatar_url || user?.user_metadata?.avatar_url || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=500';

  const [groupMetadata, setGroupMetadata] = useState(null);
  const [groupMembersCount, setGroupMembersCount] = useState(0);

  const resolvedId = Array.isArray(conversationId) ? conversationId[0] : (conversationId || 'group-goa-circle');
  const isGroupChat =
    resolvedId.startsWith('group-') ||
    resolvedId.startsWith('direct-') ||
    isGroup === true ||
    isGroup === 'true' ||
    Boolean(paramChatGroupId) ||
    Boolean(groupMetadata && groupMetadata.is_direct === false);

  // Resolve real chat_groups metadata & participant count from Supabase when opening by UUID
  useEffect(() => {
    let active = true;
    const lookupId = paramChatGroupId && isValidUUID(paramChatGroupId) ? paramChatGroupId : resolvedId;
    if (!isSupabaseConfigured || !isValidUUID(lookupId) || paramMatchId) return undefined;

    (async () => {
      try {
        const { data: grp } = await supabase
          .from('chat_groups')
          .select('id, name, description, avatar_url, trip_id, is_direct, creator_id')
          .eq('id', lookupId)
          .maybeSingle();

        if (!active || !grp) return;

        const { data: mems } = await supabase
          .from('chat_group_members')
          .select('user_id, role')
          .eq('group_id', grp.id);

        if (!active) return;
        setGroupMetadata(grp);
        setGroupMembersCount(Array.isArray(mems) ? mems.length : 0);
      } catch (err) {
        console.warn('Error loading chat group metadata:', err);
      }
    })();

    return () => {
      active = false;
    };
  }, [resolvedId, paramChatGroupId, paramMatchId]);

  // Authorized target channel resolution:
  // Disambiguates between Chat Group UUID, Match UUID, and Target User UUID
  const targetChatGroupId = (paramChatGroupId && isValidUUID(paramChatGroupId))
    ? paramChatGroupId
    : (isGroupChat && isValidUUID(resolvedId) ? resolvedId : (!isSupabaseConfigured && isGroupChat ? resolvedId : null));

  const targetMatchId = (paramMatchId && isValidUUID(paramMatchId))
    ? paramMatchId
    : (!isGroupChat && isValidUUID(resolvedId) ? resolvedId : (!isSupabaseConfigured && !isGroupChat ? resolvedId : null));

  const targetUserId = (paramPartnerId && isValidUUID(paramPartnerId))
    ? paramPartnerId
    : null;

  const displayName = groupMetadata?.name || partnerName || (isGroupChat ? 'Trip Group Chat' : 'Direct Chat');
  const displayAvatar = groupMetadata?.avatar_url || partnerAvatar || (isGroupChat ? 'https://images.unsplash.com/photo-1512343879784-a960bf40e7f2?w=500' : 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=500');
  const displayDestination = destination || (groupMembersCount > 0 ? `${groupMembersCount} ${groupMembersCount === 1 ? 'participant' : 'participants'}` : 'Trip Circle');

  // Load chat history & initialize realtime subscription
  const loadChat = useCallback(async () => {
    try {
      if (isGroupChat || resolvedId.startsWith('direct-')) {
        const history = await fetchGroupMessages(resolvedId);
        setMessages(history);
        await markConversationRead(resolvedId, currentUserId);
      } else {
        const legacyHistory = await getMessages(resolvedId);
        setMessages(legacyHistory);
      }

      // Check active live location session
      const activeSess = await getActiveLiveLocationSession({
        chatGroupId: targetChatGroupId,
        matchId: targetMatchId,
        targetUserId: targetUserId,
        currentUserId,
      });
      setActiveLiveSession(activeSess);
    } catch (err) {
      console.warn('Error loading chat:', err);
    }
  }, [resolvedId, isGroupChat, currentUserId, targetChatGroupId, targetMatchId, targetUserId]);

  const loadChatRef = useRef(loadChat);
  loadChatRef.current = loadChat;

  useEffect(() => {
    let isMounted = true;
    let cleanup = () => {};

    loadChatRef.current();

    // Subscribe to Realtime messages and reactions
    if (isGroupChat || resolvedId.startsWith('direct-')) {
      cleanup = subscribeToChatGroup(resolvedId, {
        onNewMessage: (newMsg) => {
          if (!isMounted) return;
          setMessages((prev) => {
            if (prev.some((m) => m.id === newMsg.id)) return prev;
            return [...prev, newMsg];
          });
          const isUnexpired = newMsg.metadata?.expires_at && new Date(newMsg.metadata.expires_at).getTime() > Date.now();
          if (newMsg.message_type === 'live_location_share' && newMsg.metadata?.status === 'active' && isUnexpired) {
            setActiveLiveSession(newMsg.metadata);
          }
          if (
            newMsg.message_type === 'live_location_stop' ||
            (newMsg.metadata?.status === 'stopped' && (newMsg.metadata?.live_session_id || newMsg.metadata?.id))
          ) {
            const stoppedId = newMsg.metadata?.live_session_id || newMsg.metadata?.id;
            setActiveLiveSession((prev) => (prev?.id === stoppedId ? null : prev));
            setSelectedMapSession((prev) => (prev?.id === stoppedId ? { ...prev, status: 'stopped', latitude: null, longitude: null } : prev));
            setLiveLocationMapVisible(false);
            triggerStopToast('Live location sharing stopped');
            loadChatRef.current();
          }
          // Keep read watermark up to date for messages read while viewing
          markConversationRead(resolvedId, currentUserId);
          if (paramChatGroupId && paramChatGroupId !== resolvedId) {
            markConversationRead(paramChatGroupId, currentUserId);
          }
          setTimeout(() => {
            flatListRef.current?.scrollToEnd({ animated: true });
          }, 150);
        },
        onReaction: () => {
          if (!isMounted) return;
          loadChatRef.current();
        },
        onMemberChange: () => {
          if (!isMounted) return;
          loadChatRef.current();
        },
      });
    } else {
      cleanup = subscribeToMessages(resolvedId, (newMsg) => {
        if (!isMounted) return;
        setMessages((prev) => {
          if (prev.some((m) => m.id === newMsg.id)) return prev;
          return [...prev, newMsg];
        });
        const isUnexpired = newMsg.metadata?.expires_at && new Date(newMsg.metadata.expires_at).getTime() > Date.now();
        if (newMsg.message_type === 'live_location_share' && newMsg.metadata?.status === 'active' && isUnexpired) {
          setActiveLiveSession(newMsg.metadata);
        }
        if (
          newMsg.message_type === 'live_location_stop' ||
          (newMsg.metadata?.status === 'stopped' && (newMsg.metadata?.live_session_id || newMsg.metadata?.id))
        ) {
          const stoppedId = newMsg.metadata?.live_session_id || newMsg.metadata?.id;
          setActiveLiveSession((prev) => (prev?.id === stoppedId ? null : prev));
          setSelectedMapSession((prev) => (prev?.id === stoppedId ? { ...prev, status: 'stopped', latitude: null, longitude: null } : prev));
          setLiveLocationMapVisible(false);
          triggerStopToast('Live location sharing stopped');
          loadChatRef.current();
        }
      });
    }

    return () => {
      isMounted = false;
      cleanup();
      // Update read status upon leaving the chat
      if (isGroupChat || resolvedId.startsWith('direct-')) {
        markConversationRead(resolvedId, currentUserId);
        if (paramChatGroupId && paramChatGroupId !== resolvedId) {
          markConversationRead(paramChatGroupId, currentUserId);
        }
      }
    };
  }, [resolvedId, isGroupChat]);

  // App foreground/background transition handler: re-synchronize live location & chat on return
  useEffect(() => {
    const handleAppStateChange = (nextAppState) => {
      if (nextAppState === 'active') {
        loadChatRef.current();
      }
    };
    const sub = AppState.addEventListener('change', handleAppStateChange);
    return () => {
      if (sub && typeof sub.remove === 'function') {
        sub.remove();
      }
    };
  }, []);

  // Input change with safety scanner
  const handleTextChange = (text) => {
    setInputText(text);
    const scan = scanMessageForSafety(text);
    if (scan.containsSensitiveInfo) {
      setSafetyAlertReason(scan.reason);
    } else {
      setSafetyAlertReason(null);
    }
  };

  // Send message
  const handleSend = async () => {
    if (!inputText.trim()) return;

    const content = inputText.trim();
    const replyParent = replyingTo;
    setInputText('');
    setReplyingTo(null);
    setSafetyAlertReason(null);

    try {
      if (isGroupChat || resolvedId.startsWith('direct-')) {
        const res = await sendChatMessage({
          groupId: resolvedId,
          senderId: currentUserId,
          senderName: currentUserName,
          senderAvatar: currentUserAvatar,
          content,
          messageType: 'text',
          replyToId: replyParent?.id || null,
        });

        if (res?.success && res.data) {
          setMessages((prev) => {
            if (prev.some((m) => m.id === res.data.id)) return prev;
            return [...prev, res.data];
          });
          setTimeout(() => {
            flatListRef.current?.scrollToEnd({ animated: true });
          }, 100);
        } else {
          // Restore input and reply parent
          setInputText(content);
          if (replyParent) setReplyingTo(replyParent);

          if (res?.isVerificationRequired) {
            Alert.alert(
              'Identity Verification Required',
              'You must verify your government ID and selfie before sending messages to travelers.',
              [
                { text: 'Later', style: 'cancel' },
                {
                  text: 'Verify Now',
                  onPress: () => router.push('/(auth)/verification'),
                },
              ]
            );
          } else {
            Alert.alert('Message Not Sent', res?.error || 'Unable to send message. Please check your connection.');
          }
        }
      } else {
        const res = await sendMessage({
          matchId: resolvedId,
          senderId: currentUserId,
          content,
        });

        if (res?.success && res.data) {
          setMessages((prev) => {
            if (prev.some((m) => m.id === res.data.id)) return prev;
            return [...prev, res.data];
          });
          setTimeout(() => {
            flatListRef.current?.scrollToEnd({ animated: true });
          }, 100);
        } else {
          // Restore input and reply parent
          setInputText(content);
          if (replyParent) setReplyingTo(replyParent);

          if (res?.isVerificationRequired) {
            Alert.alert(
              'Identity Verification Required',
              'You must verify your government ID and selfie before sending messages to travelers.',
              [
                { text: 'Later', style: 'cancel' },
                {
                  text: 'Verify Now',
                  onPress: () => router.push('/(auth)/verification'),
                },
              ]
            );
          } else {
            Alert.alert('Message Not Sent', res?.error || 'Unable to send message. Please check your connection.');
          }
        }
      }
    } catch (err) {
      console.warn('Failed to send message:', err);
      setInputText(content);
      if (replyParent) setReplyingTo(replyParent);
      Alert.alert('Message Not Sent', 'An unexpected error occurred while sending.');
    }
  };

  // Travel Sharing Handlers
  const handleSharePlace = async (place) => {
    try {
      const res = await sendChatMessage({
        groupId: resolvedId,
        senderId: currentUserId,
        senderName: currentUserName,
        senderAvatar: currentUserAvatar,
        content: `Check out ${place.name} in ${place.destination}!`,
        messageType: 'place_share',
        sharedPlaceId: place.id,
      });
      if (res?.success && res.data) {
        setMessages((prev) => {
          if (prev.some((m) => m.id === res.data.id)) return prev;
          return [...prev, res.data];
        });
        setTimeout(() => flatListRef.current?.scrollToEnd({ animated: true }), 100);
      } else if (res?.isVerificationRequired) {
        Alert.alert(
          'Identity Verification Required',
          'You must verify your government ID and selfie before sharing places with travelers.',
          [
            { text: 'Later', style: 'cancel' },
            { text: 'Verify Now', onPress: () => router.push('/(auth)/verification') },
          ]
        );
      } else {
        Alert.alert('Sharing Failed', res?.error || 'Unable to share place.');
      }
    } catch (err) {
      console.warn('handleSharePlace error:', err);
    }
  };

  const handleShareTrip = async (trip) => {
    try {
      const res = await sendChatMessage({
        groupId: resolvedId,
        senderId: currentUserId,
        senderName: currentUserName,
        senderAvatar: currentUserAvatar,
        content: `Take a look at our itinerary for ${trip.destination}!`,
        messageType: 'trip_share',
        sharedTripId: trip.id,
      });
      if (res?.success && res.data) {
        setMessages((prev) => {
          if (prev.some((m) => m.id === res.data.id)) return prev;
          return [...prev, res.data];
        });
        setTimeout(() => flatListRef.current?.scrollToEnd({ animated: true }), 100);
      } else if (res?.isVerificationRequired) {
        Alert.alert(
          'Identity Verification Required',
          'You must verify your government ID and selfie before sharing trips with travelers.',
          [
            { text: 'Later', style: 'cancel' },
            { text: 'Verify Now', onPress: () => router.push('/(auth)/verification') },
          ]
        );
      } else {
        Alert.alert('Sharing Failed', res?.error || 'Unable to share trip.');
      }
    } catch (err) {
      console.warn('handleShareTrip error:', err);
    }
  };

  const handleShareHangout = async (hangout) => {
    try {
      const res = await sendChatMessage({
        groupId: resolvedId,
        senderId: currentUserId,
        senderName: currentUserName,
        senderAvatar: currentUserAvatar,
        content: `Join our meetup "${hangout.title}"!`,
        messageType: 'hangout_share',
        sharedHangoutId: hangout.id,
        metadata: {
          hangout_id: hangout.id,
          title: hangout.title,
          destination: hangout.destination,
          proposed_place: hangout.finalized_plan?.place_name || hangout.suggestions?.[0]?.custom_place_name || 'Meetup Point',
          proposed_date: hangout.target_date,
          proposed_time: hangout.target_time,
          status: hangout.status,
          participants_count: hangout.members?.length || 2,
        },
      });
      if (res?.success && res.data) {
        setMessages((prev) => {
          if (prev.some((m) => m.id === res.data.id)) return prev;
          return [...prev, res.data];
        });
        setTimeout(() => flatListRef.current?.scrollToEnd({ animated: true }), 100);
      } else if (res?.isVerificationRequired) {
        Alert.alert(
          'Identity Verification Required',
          'You must verify your government ID and selfie before sharing hangouts with travelers.',
          [
            { text: 'Later', style: 'cancel' },
            { text: 'Verify Now', onPress: () => router.push('/(auth)/verification') },
          ]
        );
      } else {
        Alert.alert('Sharing Failed', res?.error || 'Unable to share hangout.');
      }
    } catch (err) {
      console.warn('handleShareHangout error:', err);
    }
  };

  const handleSharePhoto = async (photoUrl, caption = '') => {
    try {
      const photoCaption = caption?.trim() || 'Shared a travel photograph';
      let res;

      if (isGroupChat || resolvedId.startsWith('direct-')) {
        res = await sendChatMessage({
          groupId: resolvedId,
          senderId: currentUserId,
          senderName: currentUserName,
          senderAvatar: currentUserAvatar,
          content: photoCaption,
          messageType: 'image',
          attachmentUrl: photoUrl,
        });
      } else {
        // One-to-one match chat
        res = await sendMessage({
          matchId: resolvedId,
          senderId: currentUserId,
          content: photoCaption,
          mediaUrl: photoUrl,
          attachmentUrl: photoUrl,
        });
      }

      if (res?.success && res.data) {
        setMessages((prev) => {
          if (prev.some((m) => m.id === res.data.id)) return prev;
          return [...prev, res.data];
        });
        setTimeout(() => flatListRef.current?.scrollToEnd({ animated: true }), 100);
      } else if (res?.isVerificationRequired) {
        Alert.alert(
          'Identity Verification Required',
          'You must verify your government ID and selfie before sharing photos with travelers.',
          [
            { text: 'Later', style: 'cancel' },
            { text: 'Verify Now', onPress: () => router.push('/(auth)/verification') },
          ]
        );
      } else {
        Alert.alert('Sharing Failed', res?.error || 'Unable to share photo.');
      }
    } catch (err) {
      console.warn('handleSharePhoto error:', err);
      Alert.alert('Sharing Failed', 'An unexpected error occurred while sharing your photo.');
    }
  };

  // Live Location session start / stop handlers
  const handleLiveSessionStarted = async (session) => {
    setActiveLiveSession(session);
    setSelectedMapSession(session);
    setLiveLocationMapVisible(true);
    try {
      const modeText = session.privacy_mode === 'approximate' ? 'Approximate' : 'Precise';
      const res = await sendChatMessage({
        groupId: resolvedId,
        senderId: currentUserId,
        senderName: currentUserName,
        senderAvatar: currentUserAvatar,
        content: `📍 Live Location shared (${modeText})`,
        messageType: 'live_location_share',
        metadata: session,
      });
      if (res?.success && res.data) {
        setMessages((prev) => {
          if (prev.some((m) => m.id === res.data.id)) return prev;
          return [...prev, res.data];
        });
        setTimeout(() => flatListRef.current?.scrollToEnd({ animated: true }), 100);
      } else if (res?.isVerificationRequired) {
        Alert.alert(
          'Identity Verification Required',
          'You must verify your government ID and selfie before sharing live location with travelers.',
          [
            { text: 'Later', style: 'cancel' },
            { text: 'Verify Now', onPress: () => router.push('/(auth)/verification') },
          ]
        );
      }
    } catch (err) {
      console.warn('Live location session message error:', err);
    }
  };

  // Direct Gallery Photo Picker
  const handlePickDirectImage = async () => {
    try {
      if (isSupabaseConfigured && profile && profile.verification_status !== 'verified') {
        Alert.alert(
          'Identity Verification Required',
          'You must verify your government ID and selfie before sharing photos with travelers.',
          [
            { text: 'Later', style: 'cancel' },
            { text: 'Verify Now', onPress: () => router.push('/(auth)/verification') },
          ]
        );
        return;
      }
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Permission Denied', 'Camera roll permissions are required to share photographs.');
        return;
      }
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        quality: 0.8,
      });
      if (!res.canceled && res.assets && res.assets[0]?.uri) {
        await handleSharePhoto(res.assets[0].uri, '');
      }
    } catch (err) {
      console.warn('Direct image picker error:', err);
      Alert.alert('Sharing Error', 'Unable to pick photo from gallery.');
    }
  };

  const handleOpenSharePicker = () => {
    if (isSupabaseConfigured && profile && profile.verification_status !== 'verified') {
      Alert.alert(
        'Identity Verification Required',
        'You must verify your government ID and selfie before sharing travel cards or live location.',
        [
          { text: 'Later', style: 'cancel' },
          { text: 'Verify Now', onPress: () => router.push('/(auth)/verification') },
        ]
      );
      return;
    }
    setSharePickerVisible(true);
  };

  const handleOpenLiveLocationConsent = () => {
    if (isSupabaseConfigured && !targetChatGroupId && !targetMatchId && !targetUserId) {
      Alert.alert(
        'Unable to Share Location',
        'An authorized conversation (chat group or match) is required to share your live location.'
      );
      return;
    }
    setLiveLocationConsentVisible(true);
  };

  const triggerStopToast = useCallback((msg = 'Live location sharing stopped') => {
    if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
    setStopToastMessage(msg);
    toastTimeoutRef.current = setTimeout(() => {
      setStopToastMessage(null);
    }, 3500);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimeoutRef.current) clearTimeout(toastTimeoutRef.current);
    };
  }, []);

  // Subscribe to real-time status updates for the currently active live session
  useEffect(() => {
    if (!activeLiveSession?.id || !isValidUUID(activeLiveSession.id)) return;
    const unsubscribe = subscribeToLiveLocation(activeLiveSession.id, (updated) => {
      if (updated?.status && updated.status !== 'active') {
        setActiveLiveSession(null);
        setSelectedMapSession((prev) => (prev?.id === activeLiveSession.id ? { ...prev, status: updated.status, latitude: null, longitude: null } : prev));
        setLiveLocationMapVisible(false);
        triggerStopToast('Live location sharing stopped');
      }
    });
    return () => {
      if (typeof unsubscribe === 'function') unsubscribe();
    };
  }, [activeLiveSession?.id, triggerStopToast]);

  // Auto-clear activeLiveSession banner and map session when expires_at timestamp is reached
  useEffect(() => {
    if (!activeLiveSession?.expires_at) return;
    const checkExpiry = () => {
      if (Date.now() >= new Date(activeLiveSession.expires_at).getTime()) {
        setActiveLiveSession(null);
        setSelectedMapSession((prev) => (prev?.id === activeLiveSession.id ? { ...prev, status: 'expired', latitude: null, longitude: null } : prev));
        setLiveLocationMapVisible(false);
      }
    };
    checkExpiry();
    const timer = setInterval(checkExpiry, 5000);
    return () => clearInterval(timer);
  }, [activeLiveSession?.id, activeLiveSession?.expires_at]);

  const handleLiveSessionStopped = (sessionId) => {
    setActiveLiveSession((prev) => (prev?.id === sessionId ? null : prev));
    setSelectedMapSession((prev) => (prev?.id === sessionId ? { ...prev, status: 'stopped', latitude: null, longitude: null } : prev));
    setLiveLocationMapVisible(false);
    triggerStopToast('Live location sharing stopped');
    loadChat();
  };

  // Reaction toggle
  const handleToggleReaction = async (messageId, emoji) => {
    try {
      await toggleMessageReaction(messageId, currentUserId, emoji);
      loadChat();
    } catch (err) {
      console.warn('Reaction error:', err);
    }
  };

  // Delete message
  const handleDeleteMessage = async (messageId) => {
    Alert.alert(
      'Delete Message',
      'Are you sure you want to remove this message for everyone?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await deleteChatMessage(messageId, currentUserId);
              setMessages((prev) => prev.filter((m) => m.id !== messageId));
            } catch (err) {
              Alert.alert('Error', err.message);
            }
          },
        },
      ]
    );
  };

  // Copy message text
  const handleCopyMessage = async (text) => {
    if (!text) return;
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(text);
      }
      Alert.alert('Copied', 'Message copied to clipboard.');
    } catch (err) {}
  };

  // Scroll to referenced message when reply is clicked
  const handleScrollToMessage = (targetMsgId) => {
    const idx = messages.findIndex((m) => m.id === targetMsgId);
    if (idx !== -1) {
      flatListRef.current?.scrollToIndex({ index: idx, animated: true, viewPosition: 0.5 });
    }
  };

  // Format message time
  const formatTime = (isoString) => {
    if (!isoString) return '10:45 AM';
    const date = new Date(isoString);
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

  // Render individual message bubble
  const renderMessageItem = ({ item, index }) => {
    const isMine = item.sender_id === currentUserId;
    const isSystem = item.message_type === 'system';
    const photoUrl = item.attachment_url || item.media_url || null;
    const isImage = (item.message_type === 'image' && Boolean(photoUrl)) || Boolean(item.media_url);
    const isTravelCard =
      item.message_type === 'place_share' ||
      item.message_type === 'trip_share' ||
      item.message_type === 'activity_share' ||
      item.message_type === 'hangout_share';
    const isLiveLocation = item.message_type === 'live_location_share';

    // Day separator check
    const showDaySeparator =
      index === 0 ||
      new Date(item.created_at).toDateString() !==
        new Date(messages[index - 1]?.created_at).toDateString();

    const dayText = new Date(item.created_at).toLocaleDateString([], {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    });

    if (isSystem) {
      return (
        <View style={styles.systemMessageWrapper}>
          {showDaySeparator && (
            <View style={styles.daySeparator}>
              <Text style={styles.daySeparatorText}>{dayText}</Text>
            </View>
          )}
          <View style={styles.systemBubble}>
            <Ionicons name="sparkles" size={11} color="#C8B27A" style={{ marginRight: 5 }} />
            <Text style={styles.systemText}>{item.content}</Text>
          </View>
        </View>
      );
    }

    const prevMsg = index > 0 ? messages[index - 1] : null;
    const nextMsg = index < messages.length - 1 ? messages[index + 1] : null;

    const isPrevSameSender = prevMsg && !prevMsg.is_system && (prevMsg.sender_id === item.sender_id);
    const isNextSameSender = nextMsg && !nextMsg.is_system && (nextMsg.sender_id === item.sender_id);

    const bubbleCornerStyle = isMine
      ? {
          borderTopRightRadius: isPrevSameSender && !showDaySeparator ? 6 : 18,
          borderBottomRightRadius: isNextSameSender ? 6 : 4,
          borderTopLeftRadius: 18,
          borderBottomLeftRadius: 18,
        }
      : {
          borderTopLeftRadius: isPrevSameSender && !showDaySeparator ? 6 : 18,
          borderBottomLeftRadius: isNextSameSender ? 6 : 4,
          borderTopRightRadius: 18,
          borderBottomRightRadius: 18,
        };

    return (
      <View style={[
        styles.messageRowWrapper,
        isPrevSameSender && !showDaySeparator ? styles.consecutiveRowWrapper : styles.initialRowWrapper,
      ]}>
        {showDaySeparator && (
          <View style={styles.daySeparator}>
            <Text style={styles.daySeparatorText}>{dayText}</Text>
          </View>
        )}

        <View style={[styles.messageRow, isMine ? styles.myRow : styles.theirRow]}>
          {/* Avatar for group messages */}
          {!isMine && isGroupChat && (
            !isNextSameSender ? (
              <Image
                source={{ uri: item.sender_avatar || 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=500' }}
                style={styles.senderAvatarMini}
              />
            ) : (
              <View style={styles.senderAvatarPlaceholder} />
            )
          )}

          <View style={{ maxWidth: '82%' }}>
            {/* Sender Name in Group Chat */}
            {!isMine && isGroupChat && item.sender_name && !isPrevSameSender && (
              <Text style={styles.senderNameLabel}>{item.sender_name}</Text>
            )}

            <TouchableOpacity
              activeOpacity={0.9}
              onLongPress={() => setActionModalMessage(item)}
              style={[
                styles.messageBubble,
                isMine ? styles.myBubble : styles.theirBubble,
                bubbleCornerStyle,
                SHADOWS.card,
              ]}
            >
              {/* Reply Preview Header if replying to another message */}
              {item.reply_to && (
                <TouchableOpacity
                  style={[styles.replyExcerptBox, isMine ? styles.replyExcerptMine : styles.replyExcerptTheir]}
                  activeOpacity={0.7}
                  onPress={() => handleScrollToMessage(item.reply_to.id)}
                >
                  <View style={styles.replyExcerptBar} />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.replyExcerptSender, isMine && { color: '#FAF8F3' }]}>
                      {item.reply_to.sender_name}
                    </Text>
                    <Text style={[styles.replyExcerptContent, isMine && { color: 'rgba(250, 248, 243, 0.75)' }]} numberOfLines={1}>
                      {item.reply_to.content || 'Travel card'}
                    </Text>
                  </View>
                </TouchableOpacity>
              )}

              {/* Photo Message */}
              {isImage && photoUrl && (
                <TouchableOpacity
                  activeOpacity={0.9}
                  onPress={() =>
                    setViewingPhoto({
                      url: photoUrl,
                      senderName: item.sender_name || (isMine ? currentUserName : displayName),
                      createdAt: item.created_at,
                      caption:
                        item.content && item.content !== 'Shared a travel photograph'
                          ? item.content
                          : null,
                    })
                  }
                  style={styles.imageAttachmentBox}
                >
                  <Image source={{ uri: photoUrl }} style={styles.imageAttachment} resizeMode="cover" />
                  <View style={styles.imageExpandBadge}>
                    <Ionicons name="heart-outline" size={16} color="#FFFFFF" />
                  </View>
                </TouchableOpacity>
              )}

              {/* Text Content */}
              {item.content && (!isTravelCard && !isLiveLocation || item.message_type === 'image') && (
                <Text style={isMine ? styles.myMessageText : styles.theirMessageText}>
                  {item.content}
                </Text>
              )}

              {/* Rich Travel Cards */}
              {isTravelCard && (
                <TravelMessageCard
                  type={item.message_type}
                  data={item.metadata}
                  onViewPlace={(pId) => setSelectedPlaceId(pId)}
                  onAddToTrip={(pId) => setAddToTripPlaceId(pId)}
                  onViewTrip={(tId) => router.push(tId ? `/trips/${tId}` : '/(tabs)/trips')}
                  onOpenHangout={(hId) => setSelectedHangoutId(hId)}
                />
              )}

              {/* Live Location Card */}
              {isLiveLocation && (
                <LiveLocationCard
                  session={item.metadata}
                  currentUserId={currentUserId}
                  onViewLiveMap={(sess) => {
                    setSelectedMapSession(sess || item.metadata);
                    setLiveLocationMapVisible(true);
                  }}
                  onOpenMap={(sess) => {
                    setSelectedMapSession(sess || item.metadata);
                    setLiveLocationMapVisible(true);
                  }}
                  onSessionStopped={handleLiveSessionStopped}
                />
              )}

              {/* Timestamp & Status */}
              <View style={styles.bubbleFooter}>
                <Text style={isMine ? styles.myTimeText : styles.theirTimeText}>
                  {formatTime(item.created_at)}
                </Text>
                {isMine && (
                  <Ionicons name="checkmark-done" size={14} color="#FFFFFF" style={{ marginLeft: 4 }} />
                )}
              </View>
            </TouchableOpacity>

            {/* Reactions Pills Strip */}
            {item.reactions && item.reactions.length > 0 && (
              <View style={[styles.reactionsStrip, isMine ? { justifyContent: 'flex-end' } : { justifyContent: 'flex-start' }]}>
                {item.reactions.map((r) => {
                  const userReacted = r.users?.includes(currentUserId);
                  return (
                    <TouchableOpacity
                      key={r.reaction}
                      style={[styles.reactionPill, userReacted && styles.reactionPillActive]}
                      activeOpacity={0.7}
                      onPress={() => handleToggleReaction(item.id, r.reaction)}
                    >
                      <Text style={styles.reactionPillEmoji}>{r.reaction}</Text>
                      <Text style={[styles.reactionPillCount, userReacted && styles.reactionPillCountActive]}>
                        {r.count}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            )}
          </View>
        </View>
      </View>
    );
  };

  return (
    <View style={styles.root}>
      {/* Clean Subtle Light MaybeWe Background */}
      <View style={[StyleSheet.absoluteFillObject, { backgroundColor: '#F4F8FC' }]}>
        <LinearGradient
          colors={['#F8FAFC', '#EFF6FF', '#F4F8FC']}
          style={StyleSheet.absoluteFillObject}
        />
      </View>

      {/* Header */}
      <View style={[styles.header, { paddingTop: Math.max(insets.top, 12) + 4 }]}>
        <View style={styles.headerLeft}>
          <TouchableOpacity
            onPress={() => router.back()}
            style={styles.backBtn}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="Back to conversations"
          >
            <Ionicons name="arrow-back" size={20} color="#0F172A" />
          </TouchableOpacity>

          <TouchableOpacity
            activeOpacity={isGroupChat ? 1 : 0.85}
            onPress={() => {
              if (!isGroupChat && (paramPartnerId || resolvedId)) {
                router.push(`/profile/${paramPartnerId || resolvedId}`);
              }
            }}
            style={styles.headerProfileTouch}
          >
            <Avatar
              uri={displayAvatar}
              name={displayName}
              size={42}
              online={true}
              verified={partnerVerified === 'true' || partnerVerified === true}
            />

            <View style={styles.headerTitleColumn}>
              <View style={styles.headerNameRow}>
                <Text style={styles.headerName} numberOfLines={1}>
                  {displayName}
                </Text>
                {(partnerVerified === 'true' || partnerVerified === true) && (
                  <Ionicons name="checkmark-circle" size={15} color="#0A84FF" style={{ marginLeft: 4 }} />
                )}
              </View>
              <View style={styles.onlineStatusRow}>
                <View style={styles.onlineDot} />
                <Text style={styles.headerSubtitle} numberOfLines={1}>
                  {isGroupChat ? `${groupMembersCount || 4} travelers in circle` : 'Active now'}
                </Text>
              </View>
            </View>
          </TouchableOpacity>
        </View>

        <View style={styles.headerRight}>
          <TouchableOpacity
            style={styles.headerIconBtn}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="Encrypted Video Call"
            onPress={() => {
              setFeatureNotice({ visible: true, type: 'video_call' });
            }}
          >
            <Ionicons name="videocam-outline" size={20} color="#0F172A" />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.headerIconBtn}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="Voice Call"
            onPress={() => {
              setFeatureNotice({ visible: true, type: 'voice_call' });
            }}
          >
            <Ionicons name="call-outline" size={19} color="#0F172A" />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.headerIconBtn}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="Chat Options and Safety"
            onPress={() => setReportModalVisible(true)}
          >
            <Ionicons name="ellipsis-vertical" size={18} color="#0F172A" />
          </TouchableOpacity>
        </View>
      </View>

      {/* Active Live Location Top Banner */}
      {activeLiveSession && activeLiveSession.status === 'active' && (
        <TouchableOpacity
          style={styles.activeLiveBanner}
          activeOpacity={0.8}
          onPress={() => {
            setSelectedMapSession(activeLiveSession);
            setLiveLocationMapVisible(true);
          }}
        >
          <View style={styles.activeLiveBannerLeft}>
            <View style={styles.outerPulseMini}>
              <View style={styles.innerDotMini} />
            </View>
            <Text style={styles.activeLiveBannerText}>
              Live location on • {formatRemainingTime(activeLiveSession.expires_at)}
            </Text>
          </View>
          <View style={styles.activeLiveBannerRight}>
            <Text style={styles.activeLiveBannerAction}>View Live Map</Text>
            <Ionicons name="chevron-forward" size={13} color="#0A84FF" />
          </View>
        </TouchableOpacity>
      )}

      {/* Clean Non-Blocking Live Location Stop Toast */}
      {stopToastMessage && (
        <View style={styles.stopToastContainer} pointerEvents="none">
          <View style={styles.stopToastCard}>
            <Ionicons name="checkmark-circle" size={17} color="#0A84FF" style={{ marginRight: 7 }} />
            <Text style={styles.stopToastText}>{stopToastMessage}</Text>
          </View>
        </View>
      )}

      {/* Safety Warning Banner if triggered */}
      {safetyAlertReason && (
        <InChatSafetyWarning
          reason={safetyAlertReason}
          onDismiss={() => setSafetyAlertReason(null)}
        />
      )}

      {/* Messages FlatList */}
      <FlatList
        ref={flatListRef}
        data={messages}
        keyExtractor={(item) => item.id || `msg-${Math.random()}`}
        renderItem={renderMessageItem}
        contentContainerStyle={[styles.messagesContainer, { paddingBottom: 16 }]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        onContentSizeChange={() => flatListRef.current?.scrollToEnd({ animated: false })}
      />

      {/* Composer & Safe Keyboard Layout */}
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : Platform.OS === 'android' ? 'height' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 8 : 0}
      >
        {/* Verification Required Notice */}
        {isSupabaseConfigured && profile && profile.verification_status !== 'verified' && (
          <TouchableOpacity
            style={styles.verificationNoticeBar}
            activeOpacity={0.8}
            onPress={() => router.push('/(auth)/verification')}
          >
            <Ionicons name="shield-outline" size={14} color="#D97706" />
            <Text style={styles.verificationNoticeText}>
              ID verification required to send messages.{' '}
              <Text style={styles.verificationNoticeLink}>Verify profile</Text>
            </Text>
            <Ionicons name="chevron-forward" size={12} color="#D97706" />
          </TouchableOpacity>
        )}

        {/* Reply Bar Preview */}
        {replyingTo && (
          <View style={styles.replyPreviewBar}>
            <View style={styles.replyPreviewIndicator} />
            <View style={{ flex: 1 }}>
              <Text style={styles.replyPreviewName}>Replying to {replyingTo.sender_name || 'Traveler'}</Text>
              <Text style={styles.replyPreviewText} numberOfLines={1}>
                {replyingTo.content || 'Travel card'}
              </Text>
            </View>
            <TouchableOpacity onPress={() => setReplyingTo(null)} style={styles.replyDismissBtn}>
              <Ionicons name="close" size={16} color="#8A867E" />
            </TouchableOpacity>
          </View>
        )}

        <View style={[styles.composerContainer, { paddingBottom: Math.max(insets.bottom, 10) + 4 }]}>
          <View style={styles.composerPill}>
            {/* Travel Objects Sharing Button (+) */}
            <TouchableOpacity
              style={styles.attachBtn}
              activeOpacity={0.8}
              onPress={handleOpenSharePicker}
              accessibilityRole="button"
              accessibilityLabel="Share travel cards"
            >
              <Ionicons name="add" size={22} color="#0A84FF" />
            </TouchableOpacity>

            {/* Multiline Text Input */}
            <TextInput
              style={styles.inputField}
              placeholder="Message..."
              placeholderTextColor="#94A3B8"
              multiline
              value={inputText}
              onChangeText={handleTextChange}
            />

            {/* Right-side quick controls */}
            <View style={styles.composerActions}>
              <TouchableOpacity
                style={styles.composerIconBtn}
                activeOpacity={0.7}
                onPress={() => setLocationChoiceModalVisible(true)}
                accessibilityRole="button"
                accessibilityLabel="Share location"
              >
                <Ionicons name="location-outline" size={20} color="#64748B" />
              </TouchableOpacity>

              {/* Send Button if text exists, otherwise Mic */}
              {Boolean(inputText.trim()) ? (
                <TouchableOpacity
                  style={styles.sendBtn}
                  activeOpacity={0.8}
                  onPress={handleSend}
                  accessibilityRole="button"
                  accessibilityLabel="Send message"
                >
                  <Ionicons name="arrow-up" size={17} color="#FFFFFF" />
                </TouchableOpacity>
              ) : (
                <TouchableOpacity
                  style={styles.composerIconBtn}
                  activeOpacity={0.7}
                  onPress={() => {
                    setFeatureNotice({ visible: true, type: 'voice_note' });
                  }}
                  accessibilityRole="button"
                  accessibilityLabel="Voice note"
                >
                  <Ionicons name="mic-outline" size={20} color="#64748B" />
                </TouchableOpacity>
              )}
            </View>
          </View>
        </View>
      </KeyboardAvoidingView>

      {/* Travel Sharing Modal */}
      <ChatSharePickerModal
        visible={sharePickerVisible}
        onClose={() => setSharePickerVisible(false)}
        onSharePlace={handleSharePlace}
        onShareTrip={handleShareTrip}
        onShareHangout={handleShareHangout}
        onSharePhoto={handleSharePhoto}
        onStartLiveLocation={handleOpenLiveLocationConsent}
        onShareMeetingSpot={() => setLocationModalVisible(true)}
        userId={currentUserId}
      />

      {/* Message Long Press Action Sheet */}
      <MessageActionModal
        visible={Boolean(actionModalMessage)}
        message={actionModalMessage}
        currentUserId={currentUserId}
        onClose={() => setActionModalMessage(null)}
        onReact={(emoji) => handleToggleReaction(actionModalMessage?.id, emoji)}
        onReply={(msg) => setReplyingTo(msg)}
        onCopy={handleCopyMessage}
        onDelete={handleDeleteMessage}
      />

      {/* Travel Modals */}
      {selectedPlaceId && (
        <PlaceDetailModal
          visible={Boolean(selectedPlaceId)}
          placeId={selectedPlaceId}
          onClose={() => setSelectedPlaceId(null)}
          onAddToTrip={(p) => setAddToTripPlaceId(p?.id || selectedPlaceId)}
        />
      )}

      {addToTripPlaceId && (
        <AddToTripModal
          visible={Boolean(addToTripPlaceId)}
          place={selectedPlaceId ? { id: addToTripPlaceId } : { id: addToTripPlaceId }}
          onClose={() => setAddToTripPlaceId(null)}
        />
      )}

      {selectedHangoutId && (
        <HangoutDetailModal
          visible={Boolean(selectedHangoutId)}
          hangout={typeof selectedHangoutId === 'object' ? selectedHangoutId : { id: selectedHangoutId }}
          currentUser={user}
          onClose={() => setSelectedHangoutId(null)}
        />
      )}

      {/* Safety & Location Modals */}
      <LiveLocationShare
        visible={locationModalVisible}
        onClose={() => setLocationModalVisible(false)}
        matchId={resolvedId}
        onLocationShared={(msg) => {
          handleSend();
        }}
      />

      {/* Location Sharing Options Dialog */}
      <Modal
        visible={locationChoiceModalVisible}
        animationType="fade"
        transparent
        onRequestClose={() => setLocationChoiceModalVisible(false)}
      >
        <View style={styles.modalOverlayCenter}>
          <View style={[styles.choiceCard, SHADOWS.cardElevated]}>
            <View style={styles.choiceHeaderRow}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <View style={styles.choiceHeaderIconBadge}>
                  <Ionicons name="location" size={18} color="#0A84FF" />
                </View>
                <Text style={styles.choiceHeaderTitle}>Share Location</Text>
              </View>
              <TouchableOpacity
                onPress={() => setLocationChoiceModalVisible(false)}
                style={styles.choiceCloseBtn}
                accessibilityLabel="Close"
              >
                <Ionicons name="close" size={18} color="#64748B" />
              </TouchableOpacity>
            </View>
            <Text style={styles.choiceHeaderSub}>Choose how to coordinate with your travel circle:</Text>

            <TouchableOpacity
              style={styles.choiceOptionBtn}
              activeOpacity={0.8}
              onPress={() => {
                setLocationChoiceModalVisible(false);
                handleOpenLiveLocationConsent();
              }}
            >
              <View style={[styles.choiceIconCircle, { backgroundColor: '#EFF6FF' }]}>
                <Ionicons name="navigate" size={20} color="#0A84FF" />
              </View>
              <View style={{ flex: 1, marginLeft: 12 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Text style={styles.choiceOptionTitle}>Share Live Location</Text>
                  <View style={styles.liveBadgeMini}>
                    <Text style={styles.liveBadgeMiniText}>LIVE</Text>
                  </View>
                </View>
                <Text style={styles.choiceOptionDesc}>Real-time updates while MaybeWe is open (15m, 1h, 4h). Foreground only.</Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color="#94A3B8" />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.choiceOptionBtn}
              activeOpacity={0.8}
              onPress={() => {
                setLocationChoiceModalVisible(false);
                setLocationModalVisible(true);
              }}
            >
              <View style={[styles.choiceIconCircle, { backgroundColor: '#F1F5F9' }]}>
                <Ionicons name="pin" size={20} color="#0A84FF" />
              </View>
              <View style={{ flex: 1, marginLeft: 12 }}>
                <Text style={styles.choiceOptionTitle}>Share Meeting Landmark</Text>
                <Text style={styles.choiceOptionDesc}>Send a static meeting point, café, or station pin.</Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color="#94A3B8" />
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Live Location Consent Sheet */}
      <LiveLocationConsentModal
        visible={liveLocationConsentVisible}
        onClose={() => setLiveLocationConsentVisible(false)}
        targetName={displayName}
        targetUserId={targetUserId}
        matchId={targetMatchId}
        chatGroupId={targetChatGroupId}
        currentUserId={currentUserId}
        onSessionStarted={handleLiveSessionStarted}
      />

      {/* Live Location Luxury Map Modal */}
      <LiveLocationMapModal
        visible={liveLocationMapVisible}
        onClose={() => setLiveLocationMapVisible(false)}
        session={selectedMapSession || activeLiveSession}
        companionName={displayName}
        currentUserId={currentUserId}
        onSessionStopped={handleLiveSessionStopped}
      />

      <SafetyReportModal
        visible={reportModalVisible}
        onClose={() => setReportModalVisible(false)}
        reportedUserId="user-demo-arjun"
        reportedUserName={displayName}
      />

      {/* Interactive Full-Screen Photo Viewer Modal */}
      <Modal
        visible={Boolean(viewingPhoto)}
        transparent
        animationType="fade"
        onRequestClose={() => setViewingPhoto(null)}
      >
        <View style={styles.viewerBackdrop}>
          <View style={[styles.viewerHeader, { paddingTop: Math.max(insets.top, 20) }]}>
            <View style={{ flex: 1, marginRight: 12 }}>
              <Text style={styles.viewerSender} numberOfLines={1}>
                {viewingPhoto?.senderName || 'Travel Photograph'}
              </Text>
              {viewingPhoto?.createdAt && (
                <Text style={styles.viewerTime}>{formatTime(viewingPhoto.createdAt)}</Text>
              )}
            </View>
            <TouchableOpacity
              onPress={() => setViewingPhoto(null)}
              style={styles.viewerCloseBtn}
              activeOpacity={0.7}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <Ionicons name="close" size={22} color="#FAF8F3" />
            </TouchableOpacity>
          </View>

          <View style={styles.viewerImageContainer}>
            {viewingPhoto?.url && (
              <Image
                source={{ uri: viewingPhoto.url }}
                style={styles.viewerFullImage}
                resizeMode="contain"
              />
            )}
          </View>

          {viewingPhoto?.caption && (
            <View style={[styles.viewerCaptionBox, { paddingBottom: Math.max(insets.bottom, 24) }]}>
              <Text style={styles.viewerCaptionText}>{viewingPhoto.caption}</Text>
            </View>
          )}
        </View>
      </Modal>

      {/* Branded Feature Notice (Voice Note, Voice Call, Video Call) */}
      <FeatureNoticeModal
        visible={Boolean(featureNotice?.visible)}
        type={featureNotice?.type || 'voice_note'}
        onClose={() => setFeatureNotice(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#F4F8FC',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 3,
    elevation: 2,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    gap: 10,
  },
  headerProfileTouch: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    gap: 10,
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitleColumn: {
    flex: 1,
    marginLeft: 2,
  },
  headerNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  headerName: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
    letterSpacing: -0.2,
  },
  onlineStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 2,
    gap: 5,
  },
  onlineDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: '#10B981',
  },
  headerSubtitle: {
    fontSize: 12,
    color: '#0A84FF',
    fontWeight: '600',
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  messagesContainer: {
    paddingHorizontal: 16,
    paddingTop: 14,
  },
  daySeparator: {
    alignSelf: 'center',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 14,
    paddingVertical: 5,
    borderRadius: 14,
    marginVertical: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 2,
    elevation: 1,
  },
  daySeparatorText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#64748B',
  },
  systemMessageWrapper: {
    marginVertical: 6,
    alignItems: 'center',
  },
  systemBubble: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
  },
  systemText: {
    fontSize: 11,
    color: '#64748B',
    fontWeight: '500',
  },
  messageRowWrapper: {
    marginVertical: 2,
  },
  consecutiveRowWrapper: {
    marginTop: 2,
    marginBottom: 2,
  },
  initialRowWrapper: {
    marginTop: 10,
    marginBottom: 2,
  },
  messageRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
  },
  myRow: {
    justifyContent: 'flex-end',
  },
  theirRow: {
    justifyContent: 'flex-start',
  },
  senderAvatarMini: {
    width: 28,
    height: 28,
    borderRadius: 14,
    marginBottom: 4,
  },
  senderAvatarPlaceholder: {
    width: 28,
    height: 28,
    marginBottom: 4,
  },
  senderNameLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#0A84FF',
    marginBottom: 3,
    marginLeft: 4,
  },
  messageBubble: {
    paddingHorizontal: 15,
    paddingVertical: 11,
    borderRadius: 18,
  },
  myBubble: {
    backgroundColor: '#0A84FF',
    borderBottomRightRadius: 4,
    shadowColor: '#0A84FF',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 6,
    elevation: 2,
  },
  theirBubble: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderBottomLeftRadius: 4,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 1,
  },
  myMessageText: {
    fontSize: 14.5,
    color: '#FFFFFF',
    lineHeight: 20,
    fontWeight: '500',
  },
  theirMessageText: {
    fontSize: 14.5,
    color: '#0F172A',
    lineHeight: 20,
    fontWeight: '400',
  },
  bubbleFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    marginTop: 4,
  },
  myTimeText: {
    fontSize: 10,
    color: 'rgba(255, 255, 255, 0.85)',
    fontWeight: '500',
  },
  theirTimeText: {
    fontSize: 10,
    color: '#94A3B8',
    fontWeight: '500',
  },
  replyExcerptBox: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 6,
    borderRadius: 8,
    marginBottom: 6,
    gap: 6,
  },
  replyExcerptMine: {
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
  },
  replyExcerptTheir: {
    backgroundColor: '#F1F5F9',
  },
  replyExcerptBar: {
    width: 3,
    height: '100%',
    backgroundColor: '#0A84FF',
    borderRadius: 1.5,
  },
  replyExcerptSender: {
    fontSize: 11,
    fontWeight: '700',
    color: '#0F172A',
  },
  replyExcerptContent: {
    fontSize: 11,
    color: '#64748B',
  },
  imageAttachmentBox: {
    width: 250,
    height: 160,
    borderRadius: 16,
    overflow: 'hidden',
    marginBottom: 6,
    position: 'relative',
  },
  imageAttachment: {
    width: '100%',
    height: '100%',
  },
  imageExpandBadge: {
    position: 'absolute',
    top: 10,
    right: 10,
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  viewerBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.95)',
    justifyContent: 'space-between',
  },
  viewerHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(255, 255, 255, 0.15)',
  },
  viewerSender: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  viewerTime: {
    color: '#94A3B8',
    fontSize: 12,
    marginTop: 2,
  },
  viewerCloseBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  viewerImageContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 12,
  },
  viewerFullImage: {
    width: '100%',
    height: '100%',
  },
  viewerCaptionBox: {
    paddingHorizontal: 20,
    paddingTop: 12,
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.75)',
  },
  viewerCaptionText: {
    color: '#FFFFFF',
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
  },
  reactionsStrip: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 4,
    marginTop: 3,
  },
  reactionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 10,
    gap: 3,
  },
  reactionPillActive: {
    borderColor: '#0A84FF',
    backgroundColor: '#EFF6FF',
  },
  reactionPillEmoji: {
    fontSize: 12,
  },
  reactionPillCount: {
    fontSize: 10,
    fontWeight: '600',
    color: '#64748B',
  },
  reactionPillCountActive: {
    color: '#0A84FF',
    fontWeight: '700',
  },
  replyPreviewBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
  },
  replyPreviewIndicator: {
    width: 3,
    height: 24,
    backgroundColor: '#0A84FF',
    borderRadius: 1.5,
    marginRight: 8,
  },
  replyPreviewName: {
    fontSize: 11,
    fontWeight: '700',
    color: '#0F172A',
  },
  replyPreviewText: {
    fontSize: 11,
    color: '#64748B',
  },
  replyDismissBtn: {
    padding: 4,
  },
  composerContainer: {
    paddingHorizontal: 12,
    paddingTop: 8,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
  },
  composerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderRadius: 24,
    paddingHorizontal: 6,
    paddingVertical: 4,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  attachBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  inputField: {
    flex: 1,
    fontSize: 14.5,
    color: '#1A2B42',
    paddingHorizontal: 10,
    paddingVertical: Platform.OS === 'ios' ? 8 : 4,
    maxHeight: 100,
  },
  composerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  composerIconBtn: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#0A84FF',
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 4,
  },
  sendBtnDisabled: {
    opacity: 0.4,
  },
  /* Active Live Location Floating Banner */
  activeLiveBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#BFDBFE',
  },
  activeLiveBannerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  outerPulseMini: {
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: 'rgba(10, 132, 255, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  innerDotMini: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#0A84FF',
  },
  activeLiveBannerText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#1E40AF',
  },
  activeLiveBannerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  activeLiveBannerAction: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0A84FF',
  },
  /* Clean Non-Blocking Live Location Stop Toast */
  stopToastContainer: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  stopToastCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: RADII.full,
    borderWidth: 1,
    borderColor: 'rgba(10, 132, 255, 0.2)',
  },
  stopToastText: {
    fontFamily: FONTS.semiBold,
    fontSize: 12.5,
    color: '#0F172A',
    fontWeight: '600',
  },
  /* Location Choice Modal */
  modalOverlayCenter: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  choiceCard: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 20,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  choiceHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  choiceHeaderIconBadge: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  choiceCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  choiceHeaderTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#0F172A',
  },
  choiceHeaderSub: {
    fontSize: 13,
    color: '#64748B',
    marginBottom: 16,
    lineHeight: 18,
  },
  choiceOptionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    padding: 14,
    borderRadius: 16,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  choiceIconCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  choiceOptionTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
  },
  choiceOptionDesc: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
    lineHeight: 16,
  },
  liveBadgeMini: {
    backgroundColor: '#0A84FF',
    borderRadius: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  liveBadgeMiniText: {
    fontSize: 9,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: 0.5,
  },
  /* Verification Notice Bar */
  verificationNoticeBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF3C7',
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: '#FDE68A',
    paddingVertical: 8,
    paddingHorizontal: 16,
    gap: 8,
  },
  verificationNoticeText: {
    flex: 1,
    fontSize: 12,
    color: '#92400E',
    fontWeight: '500',
  },
  verificationNoticeLink: {
    fontWeight: '700',
    textDecorationLine: 'underline',
  },
});
