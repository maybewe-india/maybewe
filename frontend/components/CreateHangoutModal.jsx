// ============================================================================
// MAYBEWE CREATE HANGOUT MODAL (frontend/components/CreateHangoutModal.jsx)
// Premium, clean, minimal mobile UI for hosting genuine travel meetups.
// Real location picker (curated landmarks/cafes + geocoding + GPS).
// Zero fake companion presets. Honest traveler social system.
// ============================================================================

import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Dimensions,
  Platform,
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FONTS } from '../lib/theme';
import { createHangout } from '../lib/hangouts';
import { searchLocations, getCurrentDeviceLocation } from '../lib/locationPickerService';
import { useAuth } from '../lib/authContext';

const { width: SCREEN_W } = Dimensions.get('window');

const DATE_PRESETS = [
  { label: 'Today', value: 'Today' },
  { label: 'Tomorrow', value: 'Tomorrow' },
  { label: 'This Weekend', value: 'This Weekend' },
];

const TIME_PRESETS = [
  { label: 'Next Hour', value: 'Next Hour' },
  { label: 'Sunset (17:30)', value: '17:30' },
  { label: 'Dinner (20:00)', value: '20:00' },
  { label: 'Morning (09:00)', value: '09:00' },
];

const CAPACITY_OPTIONS = [4, 6, 8, 12];

export default function CreateHangoutModal({
  visible,
  onClose,
  onCreated,
  initialDestination = null,
  initialPlace = null,
  currentUser = null,
  isSpontaneous = false,
}) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const auth = useAuth?.() || {};
  const activeUser = currentUser || auth.user || auth.profile || null;

  // Form states
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [targetDate, setTargetDate] = useState('Today');
  const [targetTime, setTargetTime] = useState('17:30');
  const [maxTravelers, setMaxTravelers] = useState(6);
  const [joinPolicy, setJoinPolicy] = useState('open'); // 'open' | 'approval'

  // Location search states
  const [locationSearch, setLocationSearch] = useState('');
  const [locationSuggestions, setLocationSuggestions] = useState([]);
  const [selectedLocation, setSelectedLocation] = useState(null);
  const [isSearchingLocation, setIsSearchingLocation] = useState(false);
  const [isLocatingGPS, setIsLocatingGPS] = useState(false);

  // Submission & errors
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Search debounce ref
  const searchTimeoutRef = useRef(null);

  // Initialize form when opening
  useEffect(() => {
    if (visible) {
      setErrorMsg('');
      if (initialPlace) {
        setSelectedLocation({
          id: initialPlace.id,
          name: initialPlace.name,
          address: initialPlace.address || initialPlace.destination,
          destination: initialPlace.destination || 'India',
          latitude: initialPlace.latitude,
          longitude: initialPlace.longitude,
          category: initialPlace.category,
        });
      } else if (initialDestination && !selectedLocation) {
        setSelectedLocation({
          name: initialDestination,
          address: `${initialDestination}, India`,
          destination: initialDestination,
          latitude: null,
          longitude: null,
        });
      }

      if (isSpontaneous) {
        setTargetDate('Today');
        setTargetTime('Next Hour');
        if (!title) {
          setTitle('Spontaneous Coffee & Walk');
        }
      }
    }
  }, [visible, initialDestination, initialPlace, isSpontaneous]);

  // Handle location search typing
  const handleLocationSearchChange = (text) => {
    setLocationSearch(text);
    if (searchTimeoutRef.current) {
      clearTimeout(searchTimeoutRef.current);
    }

    if (!text || text.trim().length < 2) {
      setLocationSuggestions([]);
      setIsSearchingLocation(false);
      return;
    }

    setIsSearchingLocation(true);
    searchTimeoutRef.current = setTimeout(async () => {
      try {
        const results = await searchLocations(text, 6);
        setLocationSuggestions(results);
      } catch {
        setLocationSuggestions([]);
      } finally {
        setIsSearchingLocation(false);
      }
    }, 250);
  };

  // Select a location from results
  const handleSelectLocation = (loc) => {
    setSelectedLocation(loc);
    setLocationSearch('');
    setLocationSuggestions([]);
    setErrorMsg('');
  };

  // Clear selected location
  const handleClearLocation = () => {
    setSelectedLocation(null);
    setLocationSearch('');
    setLocationSuggestions([]);
  };

  // Trigger GPS detection
  const handleUseCurrentLocation = async () => {
    setIsLocatingGPS(true);
    setErrorMsg('');
    try {
      const res = await getCurrentDeviceLocation();
      if (res.success && res.location) {
        setSelectedLocation(res.location);
        setLocationSearch('');
        setLocationSuggestions([]);
      } else {
        setErrorMsg(res.error || 'Could not fetch device location.');
      }
    } catch (err) {
      setErrorMsg(err.message || 'GPS location error.');
    } finally {
      setIsLocatingGPS(false);
    }
  };

  // Handle hangout publication
  const handleSubmit = async () => {
    if (!title.trim()) {
      setErrorMsg('Please enter a title for your hangout.');
      return;
    }
    if (!selectedLocation && !locationSearch.trim()) {
      setErrorMsg('Please select or enter a meetup location.');
      return;
    }

    setErrorMsg('');
    setSubmitting(true);

    try {
      const loc = selectedLocation || {
        name: locationSearch.trim(),
        address: locationSearch.trim(),
        destination: initialDestination || 'India',
        latitude: null,
        longitude: null,
      };

      const creatorId = activeUser?.id || activeUser?.user_id;
      if (!creatorId || (isSupabaseConfigured && !isValidUUID(creatorId))) {
        Alert.alert('Sign In Required', 'Please sign in to organize a spontaneous hangout.');
        setSubmitting(false);
        return;
      }
      const creatorName =
        activeUser?.name || activeUser?.full_name || activeUser?.user_metadata?.full_name || 'Traveler';

      const res = await createHangout({
        creatorId,
        creatorName,
        title: title.trim(),
        destination: loc.destination || initialDestination || 'India',
        locationName: loc.name,
        address: loc.address,
        latitude: loc.latitude,
        longitude: loc.longitude,
        placeId: loc.id && !loc.id.startsWith('geo-') && !loc.id.startsWith('loc-') ? loc.id : null,
        targetDate: targetDate.trim(),
        targetTime: targetTime.trim(),
        description: description.trim(),
        maxTravelers: Number(maxTravelers),
        joinPolicy,
        isSpontaneous,
      }, creatorId);

      if (res?.success === false) {
        if (res.isVerificationRequired) {
          Alert.alert(
            'Identity Verification Required',
            'You must complete your selfie verification before publishing a meetup for travelers.',
            [
              { text: 'Later', style: 'cancel' },
              {
                text: 'Verify Now',
                onPress: () => {
                  onClose();
                  router.push('/(auth)/verification');
                },
              },
            ]
          );
          return;
        }
        throw new Error(res.error || 'Failed to publish hangout.');
      }

      // Reset and close
      setTitle('');
      setDescription('');
      setSelectedLocation(null);
      if (onCreated) {
        onCreated(res);
      } else {
        onClose();
      }
    } catch (err) {
      if (err.isVerificationRequired) {
        Alert.alert(
          'Identity Verification Required',
          'You must complete your selfie verification before publishing a meetup for travelers.',
          [
            { text: 'Later', style: 'cancel' },
            {
              text: 'Verify Now',
              onPress: () => {
                onClose();
                router.push('/(auth)/verification');
              },
            },
          ]
        );
      } else {
        setErrorMsg(err.message || 'Could not publish hangout. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.modalOverlay}
      >
        <View
          style={[
            styles.modalSheet,
            {
              paddingTop: insets.top ? Math.max(insets.top, 16) : 20,
              paddingBottom: insets.bottom ? Math.max(insets.bottom, 20) : 24,
            },
          ]}
        >
          {/* Header */}
          <View style={styles.headerRow}>
            <View style={styles.headerLeft}>
              {isSpontaneous ? (
                <View style={styles.spontaneousPill}>
                  <Ionicons name="flash" size={12} color="#0A84FF" />
                  <Text style={styles.spontaneousPillText}>Spontaneous Meetup</Text>
                </View>
              ) : (
                <Text style={styles.eyebrow}>COMMUNITY HANGOUTS</Text>
              )}
              <Text style={styles.headerTitle}>Host a Hangout</Text>
              <Text style={styles.headerSubtitle}>
                Meet up with verified travelers in real life
              </Text>
            </View>
            <TouchableOpacity
              onPress={onClose}
              style={styles.closeBtn}
              activeOpacity={0.7}
              accessibilityLabel="Close"
            >
              <Ionicons name="close" size={20} color="#475569" />
            </TouchableOpacity>
          </View>

          {/* Form Content */}
          <ScrollView
            style={styles.scrollBody}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {errorMsg ? (
              <View style={styles.errorBanner}>
                <Ionicons name="alert-circle" size={17} color="#DC2626" />
                <Text style={styles.errorText}>{errorMsg}</Text>
              </View>
            ) : null}

            {/* Title Field */}
            <View style={styles.fieldSection}>
              <Text style={styles.fieldLabel}>Hangout Title *</Text>
              <TextInput
                style={styles.textInput}
                placeholder="e.g. Sunset Chai & Photography Walk"
                placeholderTextColor="#94A3B8"
                value={title}
                onChangeText={(t) => {
                  setTitle(t);
                  setErrorMsg('');
                }}
                maxLength={70}
              />
            </View>

            {/* Location Field */}
            <View style={styles.fieldSection}>
              <View style={styles.labelRow}>
                <Text style={styles.fieldLabel}>Location & Meetup Spot *</Text>
                {!selectedLocation && (
                  <TouchableOpacity
                    onPress={handleUseCurrentLocation}
                    disabled={isLocatingGPS}
                    style={styles.gpsQuickBtn}
                    activeOpacity={0.75}
                  >
                    {isLocatingGPS ? (
                      <ActivityIndicator size="small" color="#0A84FF" />
                    ) : (
                      <>
                        <Ionicons name="navigate" size={12} color="#0A84FF" />
                        <Text style={styles.gpsQuickBtnText}>Use My GPS</Text>
                      </>
                    )}
                  </TouchableOpacity>
                )}
              </View>

              {/* Selected Location Card */}
              {selectedLocation ? (
                <View style={styles.selectedLocCard}>
                  <View style={styles.selectedLocIconBox}>
                    <Ionicons name="location" size={18} color="#0A84FF" />
                  </View>
                  <View style={styles.selectedLocInfo}>
                    <Text style={styles.selectedLocName} numberOfLines={1}>
                      {selectedLocation.name}
                    </Text>
                    <Text style={styles.selectedLocAddress} numberOfLines={2}>
                      {selectedLocation.address || selectedLocation.destination}
                    </Text>
                    {selectedLocation.latitude != null && (
                      <View style={styles.coordsChip}>
                        <Ionicons name="compass-outline" size={11} color="#64748B" />
                        <Text style={styles.coordsChipText}>
                          {selectedLocation.latitude.toFixed(3)}°N,{' '}
                          {selectedLocation.longitude.toFixed(3)}°E
                        </Text>
                      </View>
                    )}
                  </View>
                  <TouchableOpacity
                    onPress={handleClearLocation}
                    style={styles.clearLocBtn}
                    activeOpacity={0.7}
                  >
                    <Ionicons name="close-circle" size={20} color="#94A3B8" />
                  </TouchableOpacity>
                </View>
              ) : (
                <View>
                  <View style={styles.searchBoxWrapper}>
                    <Ionicons name="search" size={16} color="#94A3B8" style={styles.searchIcon} />
                    <TextInput
                      style={styles.searchTextInput}
                      placeholder="Search landmark, cafe, beach, or city..."
                      placeholderTextColor="#94A3B8"
                      value={locationSearch}
                      onChangeText={handleLocationSearchChange}
                    />
                    {isSearchingLocation && (
                      <ActivityIndicator size="small" color="#0A84FF" style={{ marginRight: 8 }} />
                    )}
                  </View>

                  {/* Suggestions list */}
                  {locationSuggestions.length > 0 && (
                    <View style={styles.suggestionsList}>
                      {locationSuggestions.map((sug) => (
                        <TouchableOpacity
                          key={sug.id || `${sug.name}_${sug.latitude}`}
                          onPress={() => handleSelectLocation(sug)}
                          style={styles.suggestionItem}
                          activeOpacity={0.8}
                        >
                          <Ionicons
                            name={sug.category === 'Cafes' ? 'cafe-outline' : 'location-outline'}
                            size={16}
                            color="#0A84FF"
                            style={{ marginRight: 10 }}
                          />
                          <View style={{ flex: 1 }}>
                            <Text style={styles.suggestionName} numberOfLines={1}>
                              {sug.name}
                            </Text>
                            <Text style={styles.suggestionAddress} numberOfLines={1}>
                              {sug.address || sug.destination}
                            </Text>
                          </View>
                        </TouchableOpacity>
                      ))}
                    </View>
                  )}
                </View>
              )}
            </View>

            {/* Date Selection */}
            <View style={styles.fieldSection}>
              <Text style={styles.fieldLabel}>When (Date) *</Text>
              <View style={styles.presetsRow}>
                {DATE_PRESETS.map((preset) => {
                  const active = targetDate === preset.value;
                  return (
                    <TouchableOpacity
                      key={preset.value}
                      onPress={() => setTargetDate(preset.value)}
                      style={[styles.presetChip, active && styles.presetChipActive]}
                      activeOpacity={0.8}
                    >
                      <Text style={[styles.presetChipText, active && styles.presetChipTextActive]}>
                        {preset.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              <TextInput
                style={[styles.textInput, { marginTop: 8 }]}
                placeholder="Or custom date (e.g. 2026-11-28 or Tomorrow)"
                placeholderTextColor="#94A3B8"
                value={targetDate}
                onChangeText={setTargetDate}
              />
            </View>

            {/* Time Selection */}
            <View style={styles.fieldSection}>
              <Text style={styles.fieldLabel}>Time *</Text>
              <View style={styles.presetsRow}>
                {TIME_PRESETS.map((preset) => {
                  const active = targetTime === preset.value;
                  return (
                    <TouchableOpacity
                      key={preset.value}
                      onPress={() => setTargetTime(preset.value)}
                      style={[styles.presetChip, active && styles.presetChipActive]}
                      activeOpacity={0.8}
                    >
                      <Text style={[styles.presetChipText, active && styles.presetChipTextActive]}>
                        {preset.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
              <TextInput
                style={[styles.textInput, { marginTop: 8 }]}
                placeholder="Or custom time (e.g. 18:30)"
                placeholderTextColor="#94A3B8"
                value={targetTime}
                onChangeText={setTargetTime}
              />
            </View>

            {/* Description / Notes */}
            <View style={styles.fieldSection}>
              <Text style={styles.fieldLabel}>Vibe & Details (Optional)</Text>
              <TextInput
                style={styles.textArea}
                placeholder="What's the plan? E.g., meeting outside the main entrance, grabbing iced chai, walking to the viewpoint."
                placeholderTextColor="#94A3B8"
                value={description}
                onChangeText={setDescription}
                multiline
                numberOfLines={3}
                textAlignVertical="top"
              />
            </View>

            {/* Capacity & Policy */}
            <View style={styles.fieldSection}>
              <Text style={styles.fieldLabel}>Max Travelers</Text>
              <View style={styles.presetsRow}>
                {CAPACITY_OPTIONS.map((cap) => {
                  const active = maxTravelers === cap;
                  return (
                    <TouchableOpacity
                      key={cap}
                      onPress={() => setMaxTravelers(cap)}
                      style={[styles.presetChip, active && styles.presetChipActive]}
                      activeOpacity={0.8}
                    >
                      <Text style={[styles.presetChipText, active && styles.presetChipTextActive]}>
                        {cap} Spots
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          </ScrollView>

          {/* Bottom Submit Bar */}
          <View style={styles.bottomBar}>
            <TouchableOpacity
              onPress={handleSubmit}
              disabled={submitting}
              style={[styles.publishBtn, submitting && styles.publishBtnDisabled]}
              activeOpacity={0.85}
            >
              {submitting ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text style={styles.publishBtnText}>Publish Hangout</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: '#F8FAFC',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    maxHeight: '92%',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.12,
    shadowRadius: 16,
    elevation: 20,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    paddingHorizontal: 20,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  headerLeft: {
    flex: 1,
    paddingRight: 12,
  },
  eyebrow: {
    fontFamily: FONTS.bold,
    fontSize: 10,
    color: '#0A84FF',
    letterSpacing: 1,
    marginBottom: 4,
  },
  spontaneousPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#E0F2FE',
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
    gap: 4,
    marginBottom: 4,
  },
  spontaneousPillText: {
    fontFamily: FONTS.semiBold,
    fontSize: 11,
    color: '#0A84FF',
  },
  headerTitle: {
    fontFamily: FONTS.bold,
    fontSize: 20,
    color: '#0F172A',
    fontWeight: '700',
  },
  headerSubtitle: {
    fontFamily: FONTS.regular,
    fontSize: 13,
    color: '#64748B',
    marginTop: 2,
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollBody: {
    flexGrow: 0,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 24,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 12,
    padding: 12,
    marginBottom: 16,
    gap: 8,
  },
  errorText: {
    flex: 1,
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: '#B91C1C',
  },
  fieldSection: {
    marginBottom: 18,
  },
  labelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  fieldLabel: {
    fontFamily: FONTS.semiBold,
    fontSize: 13,
    color: '#334155',
    marginBottom: 6,
  },
  gpsQuickBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F0F9FF',
    borderWidth: 1,
    borderColor: '#BAE6FD',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    gap: 4,
  },
  gpsQuickBtnText: {
    fontFamily: FONTS.semiBold,
    fontSize: 11,
    color: '#0A84FF',
  },
  textInput: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 14,
    fontFamily: FONTS.regular,
    color: '#0F172A',
  },
  textArea: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14,
    fontFamily: FONTS.regular,
    color: '#0F172A',
    minHeight: 76,
  },
  searchBoxWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 12,
    paddingLeft: 12,
  },
  searchIcon: {
    marginRight: 6,
  },
  searchTextInput: {
    flex: 1,
    paddingVertical: 11,
    paddingRight: 12,
    fontSize: 14,
    fontFamily: FONTS.regular,
    color: '#0F172A',
  },
  suggestionsList: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    marginTop: 6,
    overflow: 'hidden',
  },
  suggestionItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  suggestionName: {
    fontFamily: FONTS.semiBold,
    fontSize: 13,
    color: '#0F172A',
  },
  suggestionAddress: {
    fontFamily: FONTS.regular,
    fontSize: 11,
    color: '#64748B',
    marginTop: 1,
  },
  selectedLocCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#BAE6FD',
    borderRadius: 14,
    padding: 12,
  },
  selectedLocIconBox: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#F0F9FF',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  selectedLocInfo: {
    flex: 1,
  },
  selectedLocName: {
    fontFamily: FONTS.bold,
    fontSize: 14,
    color: '#0F172A',
  },
  selectedLocAddress: {
    fontFamily: FONTS.regular,
    fontSize: 12,
    color: '#64748B',
    marginTop: 1,
  },
  coordsChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 4,
  },
  coordsChipText: {
    fontFamily: FONTS.medium,
    fontSize: 10,
    color: '#64748B',
  },
  clearLocBtn: {
    padding: 4,
    marginLeft: 6,
  },
  presetsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  presetChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  presetChipActive: {
    backgroundColor: '#0A84FF',
    borderColor: '#0A84FF',
  },
  presetChipText: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: '#475569',
  },
  presetChipTextActive: {
    color: '#FFFFFF',
    fontFamily: FONTS.semiBold,
  },
  bottomBar: {
    paddingHorizontal: 20,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    backgroundColor: '#F8FAFC',
  },
  publishBtn: {
    backgroundColor: '#0A84FF',
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#0A84FF',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.25,
    shadowRadius: 6,
    elevation: 4,
  },
  publishBtnDisabled: {
    opacity: 0.65,
  },
  publishBtnText: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: '#FFFFFF',
    fontWeight: '700',
  },
});
