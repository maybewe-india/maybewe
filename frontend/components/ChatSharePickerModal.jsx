// ============================================================================
// MAYBEWE CHAT TRAVEL SHARING MODAL (components/ChatSharePickerModal.jsx)
// Allows travelers to share Places, Trips, Itineraries, Hangouts, and Photos
// Upgraded to MaybeWe Blue-and-White theme
// Zero TypeScript, Pure JavaScript/JSX
// ============================================================================

import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  ScrollView,
  TextInput,
  Image,
  Alert,
  Linking,
  ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getAllPlaces, getPlaces } from '../lib/places.js';
import { getUserTrips } from '../lib/tripPlanner.js';
import { fetchUserHangouts } from '../lib/hangouts.js';
import { isSupabaseConfigured } from '../lib/supabaseClient.js';
import * as ImagePicker from 'expo-image-picker';

const DEMO_PHOTO_OPTIONS = [
  'https://images.unsplash.com/photo-1512343879784-a960bf40e7f2?w=800',
  'https://images.unsplash.com/photo-1506744038136-46273834b3fb?w=800',
  'https://images.unsplash.com/photo-1477587458883-47145ed94245?w=800',
];

export default function ChatSharePickerModal({
  visible,
  onClose,
  onSharePlace,
  onShareTrip,
  onShareHangout,
  onSharePhoto,
  onStartLiveLocation,
  onShareMeetingSpot,
  userId = 'user-demo-priya',
}) {
  const insets = useSafeAreaInsets();
  const [activeTab, setActiveTab] = useState('place'); // 'place' | 'trip' | 'hangout' | 'photo' | 'live'
  const [searchQuery, setSearchQuery] = useState('');
  const [places, setPlaces] = useState([]);
  const [trips, setTrips] = useState([]);
  const [hangouts, setHangouts] = useState([]);

  // Photo preview & caption state
  const [selectedPhoto, setSelectedPhoto] = useState(null);
  const [photoCaption, setPhotoCaption] = useState('');
  const [isSendingPhoto, setIsSendingPhoto] = useState(false);

  useEffect(() => {
    if (visible) {
      let isMounted = true;
      getPlaces({ limit: 50 })
        .then((loadedPlaces) => {
          if (!isMounted) return;
          // Filter strictly: only approved AND published places
          // Do not use is_verified alone as publication check.
          // Do not substitute mock or fallback cafes/restaurants.
          const strictlyApproved = (loadedPlaces || []).filter(
            (p) => p && p.approval_status === 'approved' && p.is_published === true
          );
          setPlaces(strictlyApproved);
        })
        .catch(() => {
          if (isMounted) setPlaces([]);
        });
      getUserTrips(userId).then(setTrips).catch(() => {});
      fetchUserHangouts(userId).then(setHangouts).catch(() => {});
      return () => {
        isMounted = false;
      };
    } else {
      setSelectedPhoto(null);
      setPhotoCaption('');
      setIsSendingPhoto(false);
    }
  }, [visible, userId]);

  const handlePickFromDevice = async () => {
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        if (perm.canAskAgain === false) {
          Alert.alert(
            'Gallery Permission Required',
            'Please allow photo library access in device settings to share travel photos in chat.',
            [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Open Settings', onPress: () => Linking.openSettings() },
            ]
          );
        } else {
          Alert.alert('Permission Needed', 'Gallery access is needed to select and share photos.');
        }
        return;
      }

      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        quality: 0.8,
      });

      if (!res.canceled && res.assets && res.assets[0]?.uri) {
        setSelectedPhoto(res.assets[0]);
      }
    } catch (err) {
      console.warn('Pick photo error:', err);
      Alert.alert('Selection Error', 'Unable to pick photo from gallery. Please try again.');
    }
  };

  const handleConfirmSendPhoto = async () => {
    if (!selectedPhoto?.uri) return;
    setIsSendingPhoto(true);
    try {
      if (onSharePhoto) {
        await onSharePhoto(selectedPhoto.uri, photoCaption.trim());
      }
      onClose();
    } catch (err) {
      console.warn('Failed to send photo:', err);
      Alert.alert('Send Error', 'Could not share the selected photo.');
    } finally {
      setIsSendingPhoto(false);
    }
  };

  const filteredPlaces = places.filter((p) => {
    if (!p || p.approval_status !== 'approved' || p.is_published !== true) return false;
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      p.name?.toLowerCase().includes(q) ||
      p.destination?.toLowerCase().includes(q) ||
      p.category?.toLowerCase().includes(q)
    );
  });

  const filteredTrips = trips.filter((t) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      t.title?.toLowerCase().includes(q) ||
      t.destination?.toLowerCase().includes(q) ||
      t.starting_location?.toLowerCase().includes(q)
    );
  });

  const filteredHangouts = hangouts.filter((h) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      h.title?.toLowerCase().includes(q) ||
      h.destination?.toLowerCase().includes(q) ||
      h.general_area?.toLowerCase().includes(q) ||
      h.city?.toLowerCase().includes(q)
    );
  });

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.container}>
          {/* Header */}
          <View style={styles.header}>
            <View style={styles.dragHandle} />
            <View style={styles.headerTitleRow}>
              <View>
                <Text style={styles.headerTitle}>Share with Travel Circle</Text>
                <Text style={styles.headerSubtitle}>Discover and share spots, journeys & moments</Text>
              </View>
              <TouchableOpacity
                onPress={onClose}
                style={styles.closeBtn}
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityLabel="Close share picker"
              >
                <Ionicons name="close" size={18} color="#64748B" />
              </TouchableOpacity>
            </View>

            {/* Segmented Category Tabs */}
            <View style={styles.tabBar}>
              <TouchableOpacity
                style={[styles.tabItem, activeTab === 'place' && styles.tabItemActive]}
                onPress={() => setActiveTab('place')}
                activeOpacity={0.8}
              >
                <Ionicons name="location" size={13} color={activeTab === 'place' ? '#FFFFFF' : '#64748B'} />
                <Text style={[styles.tabText, activeTab === 'place' && styles.tabTextActive]}>Places</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.tabItem, activeTab === 'trip' && styles.tabItemActive]}
                onPress={() => setActiveTab('trip')}
                activeOpacity={0.8}
              >
                <Ionicons name="briefcase" size={13} color={activeTab === 'trip' ? '#FFFFFF' : '#64748B'} />
                <Text style={[styles.tabText, activeTab === 'trip' && styles.tabTextActive]}>Trips</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.tabItem, activeTab === 'hangout' && styles.tabItemActive]}
                onPress={() => setActiveTab('hangout')}
                activeOpacity={0.8}
              >
                <Ionicons name="wine" size={13} color={activeTab === 'hangout' ? '#FFFFFF' : '#64748B'} />
                <Text style={[styles.tabText, activeTab === 'hangout' && styles.tabTextActive]}>Meetups</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.tabItem, activeTab === 'photo' && styles.tabItemActive]}
                onPress={() => setActiveTab('photo')}
                activeOpacity={0.8}
              >
                <Ionicons name="image" size={13} color={activeTab === 'photo' ? '#FFFFFF' : '#64748B'} />
                <Text style={[styles.tabText, activeTab === 'photo' && styles.tabTextActive]}>Photos</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.tabItem, activeTab === 'live' && styles.tabItemActive]}
                onPress={() => setActiveTab('live')}
                activeOpacity={0.8}
              >
                <Ionicons name="navigate" size={13} color={activeTab === 'live' ? '#FFFFFF' : '#64748B'} />
                <Text style={[styles.tabText, activeTab === 'live' && styles.tabTextActive]}>Live</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* Search Bar for Places, Trips, Hangouts */}
          {(activeTab === 'place' || activeTab === 'trip' || activeTab === 'hangout') && (
            <View style={styles.searchWrapper}>
              <Ionicons name="search" size={16} color="#64748B" style={{ marginRight: 8 }} />
              <TextInput
                style={styles.searchInput}
                placeholder={
                  activeTab === 'place'
                    ? 'Search spots in Goa, Jaipur, Udaipur...'
                    : activeTab === 'trip'
                    ? 'Search trips by title or destination...'
                    : 'Search meetups by title or area...'
                }
                placeholderTextColor="#94A3B8"
                value={searchQuery}
                onChangeText={setSearchQuery}
              />
              {searchQuery.length > 0 && (
                <TouchableOpacity onPress={() => setSearchQuery('')}>
                  <Ionicons name="close-circle" size={16} color="#94A3B8" />
                </TouchableOpacity>
              )}
            </View>
          )}

          {/* Body Content */}
          <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
            {/* 1. PLACES TAB */}
            {activeTab === 'place' && (
              <View style={styles.listSection}>
                {filteredPlaces.length > 0 ? (
                  filteredPlaces.slice(0, 12).map((place) => (
                    <TouchableOpacity
                      key={place.id}
                      style={styles.optionRow}
                      activeOpacity={0.7}
                      onPress={() => {
                        if (onSharePlace) onSharePlace(place);
                        onClose();
                      }}
                    >
                      <Image source={{ uri: place.image_url }} style={styles.rowThumbnail} />
                      <View style={styles.rowInfo}>
                        <Text style={styles.rowTitle} numberOfLines={1}>{place.name}</Text>
                        <Text style={styles.rowSubtitle} numberOfLines={1}>
                          📍 {place.destination} • {place.category}
                        </Text>
                      </View>
                      <View style={styles.shareBadge}>
                        <Text style={styles.shareBadgeText}>Share</Text>
                        <Ionicons name="arrow-forward" size={12} color="#FFFFFF" />
                      </View>
                    </TouchableOpacity>
                  ))
                ) : (
                  <View style={styles.emptyState}>
                    <Ionicons name="location-outline" size={32} color="#94A3B8" style={{ marginBottom: 8 }} />
                    <Text style={styles.emptyText}>
                      {searchQuery
                        ? 'No approved places match your search.'
                        : 'No approved places available to share yet.'}
                    </Text>
                  </View>
                )}
              </View>
            )}

            {/* 2. TRIPS TAB */}
            {activeTab === 'trip' && (
              <View style={styles.listSection}>
                {filteredTrips.length > 0 ? (
                  filteredTrips.map((trip) => (
                    <TouchableOpacity
                      key={trip.id}
                      style={styles.optionRow}
                      activeOpacity={0.7}
                      onPress={() => {
                        if (onShareTrip) onShareTrip(trip);
                        onClose();
                      }}
                    >
                      <Image
                        source={{ uri: trip.cover_image || 'https://images.unsplash.com/photo-1512343879784-a960bf40e7f2?w=800' }}
                        style={styles.rowThumbnail}
                      />
                      <View style={styles.rowInfo}>
                        <Text style={styles.rowTitle} numberOfLines={1}>{trip.title}</Text>
                        <Text style={styles.rowSubtitle} numberOfLines={1}>
                          📍 {trip.destination} ({trip.start_date || 'Upcoming'} — {trip.end_date || 'Return'})
                        </Text>
                      </View>
                      <View style={styles.shareBadge}>
                        <Text style={styles.shareBadgeText}>Share</Text>
                        <Ionicons name="arrow-forward" size={12} color="#FFFFFF" />
                      </View>
                    </TouchableOpacity>
                  ))
                ) : (
                  <View style={styles.emptyState}>
                    <Ionicons name="briefcase-outline" size={32} color="#94A3B8" style={{ marginBottom: 8 }} />
                    <Text style={styles.emptyText}>
                      {searchQuery ? 'No trips match your search.' : 'No saved trips found. Create a trip to share!'}
                    </Text>
                  </View>
                )}
              </View>
            )}

            {/* 3. HANGOUTS TAB */}
            {activeTab === 'hangout' && (
              <View style={styles.listSection}>
                {filteredHangouts.length > 0 ? (
                  filteredHangouts.map((h) => (
                    <TouchableOpacity
                      key={h.id}
                      style={styles.optionRow}
                      activeOpacity={0.7}
                      onPress={() => {
                        if (onShareHangout) onShareHangout(h);
                        onClose();
                      }}
                    >
                      <View style={[styles.rowThumbnail, styles.hangoutIconBox]}>
                        <Ionicons name="wine" size={20} color="#0A84FF" />
                      </View>
                      <View style={styles.rowInfo}>
                        <Text style={styles.rowTitle} numberOfLines={1}>{h.title}</Text>
                        <Text style={styles.rowSubtitle} numberOfLines={1}>
                          📍 {h.destination || h.general_area} • {h.status === 'confirmed' ? 'Confirmed' : 'Planning'}
                        </Text>
                      </View>
                      <View style={styles.shareBadge}>
                        <Text style={styles.shareBadgeText}>Share</Text>
                        <Ionicons name="arrow-forward" size={12} color="#FFFFFF" />
                      </View>
                    </TouchableOpacity>
                  ))
                ) : (
                  <View style={styles.emptyState}>
                    <Ionicons name="wine-outline" size={32} color="#94A3B8" style={{ marginBottom: 8 }} />
                    <Text style={styles.emptyText}>
                      {searchQuery ? 'No meetups match your search.' : 'No active hangouts found.'}
                    </Text>
                  </View>
                )}
              </View>
            )}

            {/* 4. PHOTOS TAB */}
            {activeTab === 'photo' && (
              <View style={styles.listSection}>
                <View style={styles.photoDisabledNoticeCard}>
                  <View style={styles.photoDisabledIconWrap}>
                    <Ionicons name="images-outline" size={28} color="#0A84FF" />
                  </View>
                  <Text style={styles.photoDisabledTitle}>Photo Sharing in Chat Is Disabled</Text>
                  <Text style={styles.photoDisabledSubtext}>
                    To keep MaybeWe lean, ultra-fast and preserve storage capacity, arbitrary photo upload in chat conversations is paused.
                  </Text>
                  <Text style={styles.photoDisabledHelp}>
                    You can still share verified trips, community meetups, curated spots, and live locations with your circle.
                  </Text>
                </View>
              </View>
            )}

            {/* 5. LIVE LOCATION & MEETING SPOT TAB */}
            {activeTab === 'live' && (
              <View style={styles.listSection}>
                {/* Real-time Live Location */}
                <TouchableOpacity
                  style={[styles.optionRow, styles.liveLocationRow]}
                  activeOpacity={0.7}
                  onPress={() => {
                    onClose();
                    if (onStartLiveLocation) onStartLiveLocation();
                  }}
                >
                  <View style={[styles.rowThumbnail, styles.liveIconBox]}>
                    <Ionicons name="navigate" size={22} color="#0A84FF" />
                  </View>
                  <View style={styles.rowInfo}>
                    <View style={styles.liveTitleRow}>
                      <View style={styles.pulseDot} />
                      <Text style={styles.rowTitle}>Start Live Location</Text>
                    </View>
                    <Text style={styles.rowSubtitle}>
                      Ephemeral real-time presence (15m, 1h, 4h). Foreground only.
                    </Text>
                  </View>
                  <View style={styles.shareBadge}>
                    <Text style={styles.shareBadgeText}>Start</Text>
                    <Ionicons name="arrow-forward" size={12} color="#FFFFFF" />
                  </View>
                </TouchableOpacity>

                {/* One-time Meeting Spot */}
                <TouchableOpacity
                  style={styles.optionRow}
                  activeOpacity={0.7}
                  onPress={() => {
                    onClose();
                    if (onShareMeetingSpot) onShareMeetingSpot();
                  }}
                >
                  <View style={[styles.rowThumbnail, { backgroundColor: '#F1F5F9', alignItems: 'center', justifyContent: 'center' }]}>
                    <Ionicons name="location" size={22} color="#0A84FF" />
                  </View>
                  <View style={styles.rowInfo}>
                    <Text style={styles.rowTitle}>Share Meeting Landmark</Text>
                    <Text style={styles.rowSubtitle}>
                      One-time static public cafe, transit hub, or meetup spot.
                    </Text>
                  </View>
                  <View style={styles.shareBadgeSecondary}>
                    <Text style={styles.shareBadgeSecondaryText}>Pin</Text>
                    <Ionicons name="pin" size={11} color="#0A84FF" />
                  </View>
                </TouchableOpacity>
              </View>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'flex-end',
  },
  container: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    maxHeight: '85%',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.1,
    shadowRadius: 12,
    elevation: 8,
  },
  header: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  dragHandle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#CBD5E1',
    alignSelf: 'center',
    marginBottom: 12,
  },
  headerTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#0F172A',
    letterSpacing: -0.3,
  },
  headerSubtitle: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: '#F1F5F9',
    padding: 3,
    borderRadius: 12,
    gap: 4,
  },
  tabItem: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    borderRadius: 10,
    gap: 5,
  },
  tabItemActive: {
    backgroundColor: '#0A84FF',
    shadowColor: '#0A84FF',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 2,
  },
  tabText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#64748B',
  },
  tabTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  searchWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    marginHorizontal: 16,
    marginTop: 12,
    marginBottom: 4,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    color: '#0F172A',
    padding: 0,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 28,
  },
  listSection: {
    gap: 8,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  liveLocationRow: {
    borderColor: '#BFDBFE',
    backgroundColor: '#EFF6FF',
  },
  liveIconBox: {
    backgroundColor: '#DBEAFE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  liveTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  pulseDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: '#0A84FF',
    marginRight: 6,
  },
  rowThumbnail: {
    width: 48,
    height: 48,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
  },
  hangoutIconBox: {
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowInfo: {
    flex: 1,
    marginLeft: 12,
  },
  rowTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
  },
  rowSubtitle: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  shareBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#0A84FF',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
  shareBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  shareBadgeSecondary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
  shareBadgeSecondaryText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#0A84FF',
  },
  emptyState: {
    padding: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyText: {
    color: '#64748B',
    fontSize: 13,
    fontWeight: '500',
    textAlign: 'center',
  },
  devicePickBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    borderRadius: 12,
    paddingVertical: 14,
    marginBottom: 12,
  },
  devicePickBtnText: {
    color: '#0A84FF',
    fontSize: 13,
    fontWeight: '700',
  },
  photoGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  photoGridItem: {
    width: '31%',
    aspectRatio: 1,
    borderRadius: 10,
    overflow: 'hidden',
    position: 'relative',
    backgroundColor: '#F1F5F9',
  },
  photoGridImg: {
    width: '100%',
    height: '100%',
  },
  photoOverlayBadge: {
    position: 'absolute',
    bottom: 6,
    right: 6,
    backgroundColor: 'rgba(15, 23, 42, 0.75)',
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewContainer: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 12,
  },
  previewHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  previewTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
  },
  previewImage: {
    width: '100%',
    height: 220,
    borderRadius: 10,
    marginBottom: 12,
    backgroundColor: '#F1F5F9',
  },
  captionInput: {
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    color: '#0F172A',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 12,
  },
  previewActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 8,
  },
  previewBtnChange: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 8,
    backgroundColor: '#EFF6FF',
  },
  previewBtnCancel: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 8,
    backgroundColor: '#F1F5F9',
  },
  previewBtnCancelText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#64748B',
  },
  previewBtnSend: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 8,
    backgroundColor: '#0A84FF',
  },
  previewBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  previewBtnSecondaryText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#0A84FF',
  },
  demoSectionLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#64748B',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 8,
  },
  productionPhotoNotice: {
    padding: 24,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginTop: 8,
  },
  productionNoticeText: {
    fontSize: 12,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 18,
  },
  photoDisabledNoticeCard: {
    backgroundColor: '#F8FAFC',
    borderRadius: 18,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginTop: 10,
  },
  photoDisabledIconWrap: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  photoDisabledTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 6,
    textAlign: 'center',
  },
  photoDisabledSubtext: {
    fontSize: 12.5,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: 10,
  },
  photoDisabledHelp: {
    fontSize: 11.5,
    color: '#0A84FF',
    textAlign: 'center',
    lineHeight: 16,
    fontWeight: '500',
  },
});
