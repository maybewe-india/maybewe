// ============================================================================
// MAYBEWE LUXURY ADD STORY MODAL (components/CreatePostModal.jsx)
// Replicates Image 2 (Add Story) from the approved MaybeWe design reference.
// Pure real data: Choose from Gallery, Take a Photo, Record a Video.
// Uploads to canonical Supabase travel-photos bucket. Zero fake content.
// ============================================================================

import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Image,
  Dimensions,
  Platform,
  ActivityIndicator,
  Alert,
  ImageBackground,
} from 'react-native';
import { useRouter } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { useTheme } from '../lib/themeContext.jsx';
import { COLORS, RADII, SHADOWS, FONTS } from '../lib/theme.js';
import { createPost } from '../lib/posts.js';
import { createStory } from '../lib/stories.js';
import { searchNominatimPlaces } from '../lib/locationService.js';

const HERO_IMAGE = require('../assets/images/dest_ladakh.jpg');

export default function CreatePostModal({
  visible,
  onClose,
  onPostCreated,
  onCreated,
  currentUser = null,
  mode = 'post', // 'post' | 'story'
}) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors, isDark } = useTheme();

  const [selectedMediaUri, setSelectedMediaUri] = useState(null);
  const [selectedMediaAsset, setSelectedMediaAsset] = useState(null);
  const [caption, setCaption] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Destination Location search state (OpenStreetMap Nominatim)
  const [selectedLocation, setSelectedLocation] = useState(null);
  const [destQuery, setDestQuery] = useState('');
  const [destSuggestions, setDestSuggestions] = useState([]);
  const [searchingDest, setSearchingDest] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const searchTimeoutRef = React.useRef(null);

  const handleDestSearchChange = (text) => {
    setDestQuery(text);
    if (searchTimeoutRef.current) {
      clearTimeout(searchTimeoutRef.current);
    }
    if (!text || text.trim().length < 2) {
      setDestSuggestions([]);
      setSearchingDest(false);
      setHasSearched(false);
      return;
    }

    setSearchingDest(true);
    searchTimeoutRef.current = setTimeout(async () => {
      try {
        const results = await searchNominatimPlaces(text);
        setDestSuggestions(results || []);
        setHasSearched(true);
      } catch (err) {
        setDestSuggestions([]);
      } finally {
        setSearchingDest(false);
      }
    }, 350);
  };

  const handleSelectLocation = (loc) => {
    setSelectedLocation(loc);
    setDestQuery('');
    setDestSuggestions([]);
    setHasSearched(false);
  };

  const handleClearLocation = () => {
    setSelectedLocation(null);
    setDestQuery('');
    setDestSuggestions([]);
    setHasSearched(false);
  };

  const handlePickFromGallery = async () => {
    try {
      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Permission Required', 'Gallery access is needed to select story photos or videos.');
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images', 'videos'],
        allowsEditing: true,
        quality: 0.85,
      });
      if (!result.canceled && result.assets && result.assets.length > 0) {
        const asset = result.assets[0];
        setSelectedMediaUri(asset.uri);
        setSelectedMediaAsset(asset);
        setErrorMsg('');
      }
    } catch (err) {
      console.warn('Gallery pick error:', err);
      Alert.alert('Error', 'Unable to pick media from gallery.');
    }
  };

  const handleTakePhoto = async () => {
    try {
      const { status } = await ImagePicker.requestCameraPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Permission Required', 'Camera access is needed to take a story photo.');
        return;
      }
      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        quality: 0.85,
      });
      if (!result.canceled && result.assets && result.assets.length > 0) {
        const asset = result.assets[0];
        setSelectedMediaUri(asset.uri);
        setSelectedMediaAsset(asset);
        setErrorMsg('');
      }
    } catch (err) {
      console.warn('Camera photo error:', err);
      Alert.alert('Error', 'Unable to capture photo.');
    }
  };

  const handleRecordVideo = async () => {
    try {
      const { status } = await ImagePicker.requestCameraPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Permission Required', 'Camera access is needed to record a story video.');
        return;
      }
      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ['videos'],
        videoMaxDuration: 30,
        quality: 0.85,
      });
      if (!result.canceled && result.assets && result.assets.length > 0) {
        const asset = result.assets[0];
        setSelectedMediaUri(asset.uri);
        setSelectedMediaAsset(asset);
        setErrorMsg('');
      }
    } catch (err) {
      console.warn('Camera video error:', err);
      Alert.alert('Error', 'Unable to record video.');
    }
  };

  const isStory = mode === 'story';

  const handlePublish = async () => {
    if (!selectedMediaUri) {
      setErrorMsg(isStory ? 'Please select a photo or video to share.' : 'Please select a photo to share.');
      return;
    }

    const authorId = currentUser?.id;
    if (!authorId || (isSupabaseConfigured && !isValidUUID(authorId))) {
      setErrorMsg('Please sign in to publish travel posts.');
      Alert.alert('Sign In Required', 'Please sign in to publish travel posts.');
      return;
    }

    setErrorMsg('');
    setSubmitting(true);

    try {
      let res;
      const locationName = selectedLocation?.name || null;
      if (isStory) {
        res = await createStory({
          userId: authorId,
          userName: currentUser?.name || 'Explorer',
          userAvatar: currentUser?.avatar_url,
          userLocation: locationName || currentUser?.city || 'India',
          caption: caption.trim(),
          destination: locationName || '',
          mediaUrls: [selectedMediaAsset || selectedMediaUri],
          visibility: 'public',
        });
      } else {
        res = await createPost({
          userId: authorId,
          userName: currentUser?.name || 'Explorer',
          userAvatar: currentUser?.avatar_url,
          userLocation: locationName || currentUser?.city || 'India',
          content: caption.trim() || locationName || 'Travel moment',
          destination: locationName,
          latitude: selectedLocation?.latitude || null,
          longitude: selectedLocation?.longitude || null,
          address: selectedLocation?.address || null,
          location_data: selectedLocation || null,
          mediaUrls: [selectedMediaAsset || selectedMediaUri],
          visibility: 'public',
        });
      }

      if (res?.success === false) {
        if (res.isVerificationRequired) {
          Alert.alert(
            'Identity Verification Required',
            isStory
              ? 'You must verify your government ID and selfie before publishing travel stories.'
              : 'You must verify your government ID and selfie before publishing travel posts.',
            [
              { text: 'Later', style: 'cancel' },
              { text: 'Verify Now', onPress: () => { onClose(); router.push('/(auth)/verification'); } },
            ]
          );
        } else {
          setErrorMsg(res.error || (isStory ? 'Could not publish story.' : 'Could not publish post.'));
        }
        return;
      }

      const createdItem = res?.data || res;
      if (onPostCreated) {
        onPostCreated(createdItem);
      } else if (onCreated) {
        onCreated(createdItem);
      }
      handleClose();
    } catch (err) {
      if (err.isVerificationRequired || err.code === '42501') {
        Alert.alert(
          'Identity Verification Required',
          isStory
            ? 'You must verify your government ID and selfie before publishing travel stories.'
            : 'You must verify your government ID and selfie before publishing travel posts.',
          [
            { text: 'Later', style: 'cancel' },
            { text: 'Verify Now', onPress: () => { onClose(); router.push('/(auth)/verification'); } },
          ]
        );
      } else {
        setErrorMsg(err.message || (isStory ? 'Could not publish story.' : 'Could not publish post.'));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleClose = () => {
    setSelectedMediaUri(null);
    setSelectedMediaAsset(null);
    setCaption('');
    setSelectedLocation(null);
    setDestQuery('');
    setDestSuggestions([]);
    setHasSearched(false);
    setErrorMsg('');
    onClose();
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={handleClose}
    >
      <View style={styles.root}>
        {/* Upper Scenic Mountain Background */}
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

        {/* Top Navigation Bar */}
        <View style={[styles.headerBar, { paddingTop: insets.top + 6 }]}>
          <TouchableOpacity
            onPress={handleClose}
            style={styles.circleBtn}
            activeOpacity={0.8}
            accessibilityLabel="Close"
          >
            <Ionicons name="arrow-back" size={22} color="#1A2B42" />
          </TouchableOpacity>

          <Text style={styles.headerTitle}>{isStory ? 'Add Story' : 'Create Post'}</Text>

          <View style={{ width: 40 }} />
        </View>

        <ScrollView
          contentContainerStyle={[
            styles.scrollBody,
            { paddingBottom: Math.max(insets.bottom, 24) + 60 },
          ]}
          showsVerticalScrollIndicator={false}
        >
          {/* Main Media Upload Card */}
          {selectedMediaUri ? (
            <View style={styles.previewContainer}>
              <Image source={{ uri: selectedMediaUri }} style={styles.previewImage} resizeMode="cover" />
              <TouchableOpacity
                style={styles.removeMediaBtn}
                onPress={() => setSelectedMediaUri(null)}
              >
                <Ionicons name="close-circle" size={26} color="#FFFFFF" />
              </TouchableOpacity>
            </View>
          ) : (
            <TouchableOpacity
              style={styles.dropZoneCard}
              activeOpacity={0.8}
              onPress={handlePickFromGallery}
            >
              <View style={styles.dropZoneIconWrap}>
                <Ionicons name="image-outline" size={36} color="#0A84FF" />
              </View>
              <Text style={styles.dropZoneTitle}>
                {isStory ? 'Add Photos or Videos' : 'Add Travel Photo'}
              </Text>
              <Text style={styles.dropZoneSubtitle}>
                {isStory ? 'Share a moment from your journey' : 'Share a photo from your adventures'}
              </Text>
            </TouchableOpacity>
          )}

          {/* Action Button 1: Choose from Gallery (Primary Blue Pill) */}
          <TouchableOpacity
            style={styles.primaryChooseBtn}
            activeOpacity={0.85}
            onPress={handlePickFromGallery}
          >
            <Text style={styles.primaryChooseBtnText}>Choose from Gallery</Text>
          </TouchableOpacity>

          {/* Action Tiles: Take a Photo & Record a Video (for stories) */}
          <View style={styles.cameraTilesGroup}>
            <TouchableOpacity
              style={styles.cameraRow}
              activeOpacity={0.75}
              onPress={handleTakePhoto}
            >
              <Ionicons name="camera-outline" size={22} color="#0A84FF" style={{ marginRight: 14 }} />
              <Text style={styles.cameraRowText}>Take a Photo</Text>
              <Ionicons name="chevron-forward" size={18} color="#94A3B8" />
            </TouchableOpacity>

            {isStory && (
              <>
                <View style={styles.cameraDivider} />
                <TouchableOpacity
                  style={styles.cameraRow}
                  activeOpacity={0.75}
                  onPress={handleRecordVideo}
                >
                  <Ionicons name="videocam-outline" size={22} color="#0A84FF" style={{ marginRight: 14 }} />
                  <Text style={styles.cameraRowText}>Record a Video</Text>
                  <Ionicons name="chevron-forward" size={18} color="#94A3B8" />
                </TouchableOpacity>
              </>
            )}
          </View>

          {/* Optional Caption and Location when media is chosen */}
          {selectedMediaUri ? (
            <View style={styles.storyDetailsSection}>
              <Text style={styles.inputLabel}>DESTINATION LOCATION (OPTIONAL)</Text>

              {/* If a real location has been selected: show verified place chip */}
              {selectedLocation ? (
                <View style={styles.selectedLocCard}>
                  <View style={styles.selectedLocIconCircle}>
                    <Ionicons name="location" size={18} color="#0A84FF" />
                  </View>
                  <View style={styles.selectedLocTextCol}>
                    <Text style={styles.selectedLocName} numberOfLines={1}>
                      {selectedLocation.name}
                    </Text>
                    <Text style={styles.selectedLocAddress} numberOfLines={1}>
                      {selectedLocation.address}
                    </Text>
                  </View>
                  <TouchableOpacity
                    style={styles.clearLocBtn}
                    onPress={handleClearLocation}
                    accessibilityLabel="Clear destination"
                  >
                    <Ionicons name="close-circle" size={20} color="#94A3B8" />
                  </TouchableOpacity>
                </View>
              ) : (
                /* Search input with live OpenStreetMap Nominatim search */
                <View style={styles.destSearchWrapper}>
                  <View style={styles.destSearchInputRow}>
                    <Ionicons name="search-outline" size={18} color="#0A84FF" style={{ marginRight: 8 }} />
                    <TextInput
                      value={destQuery}
                      onChangeText={handleDestSearchChange}
                      placeholder="Search real place (e.g. Cubbon Park)..."
                      placeholderTextColor="#8C9CAE"
                      style={styles.destSearchInput}
                    />
                    {searchingDest && (
                      <ActivityIndicator size="small" color="#0A84FF" style={{ marginLeft: 6 }} />
                    )}
                    {destQuery.length > 0 && !searchingDest && (
                      <TouchableOpacity onPress={() => handleDestSearchChange('')}>
                        <Ionicons name="close" size={18} color="#94A3B8" />
                      </TouchableOpacity>
                    )}
                  </View>

                  {/* Suggestions Dropdown */}
                  {destSuggestions.length > 0 && (
                    <View style={styles.suggestionsContainer}>
                      {destSuggestions.map((item) => (
                        <TouchableOpacity
                          key={item.id}
                          style={styles.suggestionRow}
                          activeOpacity={0.75}
                          onPress={() => handleSelectLocation(item)}
                        >
                          <Ionicons name="location-outline" size={16} color="#0A84FF" style={{ marginRight: 10, marginTop: 2 }} />
                          <View style={{ flex: 1 }}>
                            <Text style={styles.suggestionName} numberOfLines={1}>
                              {item.name}
                            </Text>
                            <Text style={styles.suggestionAddress} numberOfLines={1}>
                              {item.address}
                            </Text>
                          </View>
                        </TouchableOpacity>
                      ))}
                      <View style={styles.osmAttributionBar}>
                        <Text style={styles.osmAttributionText}>
                          Search results powered by © OpenStreetMap contributors
                        </Text>
                      </View>
                    </View>
                  )}

                  {/* Empty search notice */}
                  {destQuery.trim().length >= 2 && !searchingDest && destSuggestions.length === 0 && hasSearched && (
                    <View style={styles.emptyDestNotice}>
                      <Text style={styles.emptyDestNoticeText}>
                        No verified places found. Search city, town, or landmark.
                      </Text>
                    </View>
                  )}
                </View>
              )}

              <Text style={[styles.inputLabel, { marginTop: 14 }]}>
                {isStory ? 'STORY CAPTION (OPTIONAL)' : 'CAPTION'}
              </Text>
              <TextInput
                value={caption}
                onChangeText={setCaption}
                placeholder={isStory ? 'Write a thought about this moment...' : 'Write a caption for your post...'}
                placeholderTextColor="#8C9CAE"
                style={[styles.textInput, { height: 80, textAlignVertical: 'top' }]}
                multiline
              />

              {errorMsg ? (
                <Text style={styles.errorText}>{errorMsg}</Text>
              ) : null}

              <TouchableOpacity
                style={[styles.publishBtn, submitting && { opacity: 0.6 }]}
                activeOpacity={0.85}
                onPress={handlePublish}
                disabled={submitting}
              >
                {submitting ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.publishBtnText}>
                    {isStory ? 'Publish Story' : 'Publish Post'}
                  </Text>
                )}
              </TouchableOpacity>
            </View>
          ) : (
            /* Expiry / Info Note */
            <View style={styles.infoNoteRow}>
              <Ionicons
                name={isStory ? 'time-outline' : 'globe-outline'}
                size={16}
                color="#7A8B9E"
                style={{ marginRight: 6 }}
              />
              <Text style={styles.infoNoteText}>
                {isStory
                  ? 'Stories are visible for 24 hours'
                  : 'Posts are shared permanently on your profile'}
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
  headerTitle: {
    fontFamily: FONTS.extraBold,
    fontSize: 18,
    fontWeight: '800',
    color: '#1A2B42',
    letterSpacing: -0.3,
  },
  scrollBody: {
    paddingHorizontal: 20,
    paddingTop: 16,
  },
  dropZoneCard: {
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    borderRadius: 20,
    paddingVertical: 32,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: 'rgba(10, 132, 255, 0.25)',
    borderStyle: 'dashed',
    marginBottom: 16,
    ...Platform.select({
      web: { boxShadow: '0 4px 16px rgba(10, 132, 255, 0.04)' },
      ios: { shadowColor: '#0A84FF', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.06, shadowRadius: 6 },
      android: { elevation: 2 },
    }),
  },
  dropZoneIconWrap: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#EBF4FF',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  dropZoneTitle: {
    fontFamily: FONTS.extraBold,
    fontSize: 16,
    fontWeight: '800',
    color: '#1A2B42',
  },
  dropZoneSubtitle: {
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: '#7A8B9E',
    marginTop: 4,
  },
  previewContainer: {
    width: '100%',
    height: 260,
    borderRadius: 24,
    overflow: 'hidden',
    position: 'relative',
    marginBottom: 20,
    backgroundColor: '#E2E8F0',
  },
  previewImage: {
    width: '100%',
    height: '100%',
  },
  removeMediaBtn: {
    position: 'absolute',
    top: 12,
    right: 12,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    borderRadius: 16,
  },
  primaryChooseBtn: {
    backgroundColor: '#0A84FF',
    paddingVertical: 15,
    borderRadius: RADII.full,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
    ...Platform.select({
      web: { boxShadow: '0 4px 14px rgba(10, 132, 255, 0.28)' },
      ios: { shadowColor: '#0A84FF', shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.25, shadowRadius: 6 },
      android: { elevation: 3 },
    }),
  },
  primaryChooseBtnText: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: '#FFFFFF',
    fontWeight: '700',
  },
  cameraTilesGroup: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    paddingHorizontal: 16,
    borderWidth: 1,
    borderColor: 'rgba(10, 132, 255, 0.08)',
    marginBottom: 24,
    ...Platform.select({
      web: { boxShadow: '0 2px 10px rgba(0, 0, 0, 0.04)' },
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.05, shadowRadius: 4 },
      android: { elevation: 2 },
    }),
  },
  cameraRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 16,
  },
  cameraRowText: {
    flex: 1,
    fontFamily: FONTS.semiBold,
    fontSize: 15,
    color: '#1A2B42',
  },
  cameraDivider: {
    height: 1,
    backgroundColor: '#F1F5F9',
  },
  storyDetailsSection: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 20,
  },
  inputLabel: {
    fontFamily: FONTS.bold,
    fontSize: 12,
    color: '#5A6E85',
    letterSpacing: 0.5,
    marginBottom: 6,
  },
  textInput: {
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontFamily: FONTS.medium,
    fontSize: 14,
    color: '#1A2B42',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  /* Selected Location Card */
  selectedLocCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EEF6FF',
    borderRadius: 14,
    padding: 10,
    borderWidth: 1,
    borderColor: '#BFDBFE',
    marginBottom: 4,
  },
  selectedLocIconCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#DBEAFE',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  selectedLocTextCol: {
    flex: 1,
  },
  selectedLocName: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#0A84FF',
  },
  selectedLocAddress: {
    fontSize: 11.5,
    color: '#64748B',
    marginTop: 1,
  },
  clearLocBtn: {
    padding: 4,
    marginLeft: 6,
  },
  /* Search Location Input & Suggestions */
  destSearchWrapper: {
    marginBottom: 4,
  },
  destSearchInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  destSearchInput: {
    flex: 1,
    fontSize: 13.5,
    fontFamily: FONTS.medium,
    color: '#1A2B42',
    paddingVertical: 0,
  },
  suggestionsContainer: {
    marginTop: 6,
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    overflow: 'hidden',
    ...Platform.select({
      web: { boxShadow: '0 4px 12px rgba(0, 0, 0, 0.08)' },
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.08, shadowRadius: 6 },
      android: { elevation: 3 },
    }),
  },
  suggestionRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  suggestionName: {
    fontSize: 13.5,
    fontWeight: '600',
    color: '#1A2B42',
  },
  suggestionAddress: {
    fontSize: 11.5,
    color: '#64748B',
    marginTop: 2,
  },
  osmAttributionBar: {
    backgroundColor: '#F8FAFC',
    paddingVertical: 6,
    paddingHorizontal: 10,
    alignItems: 'center',
  },
  osmAttributionText: {
    fontSize: 10.5,
    color: '#94A3B8',
  },
  emptyDestNotice: {
    paddingVertical: 8,
    paddingHorizontal: 6,
  },
  emptyDestNoticeText: {
    fontSize: 12,
    color: '#94A3B8',
    fontStyle: 'italic',
  },
  errorText: {
    fontFamily: FONTS.medium,
    fontSize: 12.5,
    color: '#EF4444',
    marginTop: 8,
  },
  publishBtn: {
    backgroundColor: '#0A84FF',
    paddingVertical: 14,
    borderRadius: RADII.full,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 16,
  },
  publishBtnText: {
    fontFamily: FONTS.bold,
    fontSize: 14.5,
    color: '#FFFFFF',
    fontWeight: '700',
  },
  infoNoteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 10,
  },
  infoNoteText: {
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: '#7A8B9E',
  },
});
