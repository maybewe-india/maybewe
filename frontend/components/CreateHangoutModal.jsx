// ============================================================================
// MAYBEWE HOST A HANGOUT MODAL (frontend/components/CreateHangoutModal.jsx)
// Clean, structured 3-section meetup creation flow:
//   A. Hangout Details (Title, Description)
//   B. Meeting Details ("Where should everyone meet?" Swiggy-inspired address form,
//      Address Summary, optional Geocoding Map-Pin Confirmation, Date & Time)
//   C. Participants (Max Capacity, Open Joining vs Host Approval)
// Zero GPS auto-population of meeting address. Zero fake coordinates.
// ============================================================================

import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Platform,
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FONTS } from '../lib/theme';
import {
  createHangout,
  validateStructuredAddress,
  buildGeneralArea,
  formatFullMeetingAddress,
  ADDRESS_TYPES,
} from '../lib/hangouts';
import { searchOpenMeteoGeocoding } from '../lib/locationPickerService';
import { isSupabaseConfigured, isValidUUID } from '../lib/supabaseClient';
import { useAuth } from '../lib/authContext';

const DATE_PRESETS = [
  { label: 'Today', value: 'Today' },
  { label: 'Tomorrow', value: 'Tomorrow' },
  { label: 'This Weekend', value: 'This Weekend' },
];

const TIME_PRESETS = [
  { label: 'Morning (09:00)', value: '09:00' },
  { label: 'Sunset (17:30)', value: '17:30' },
  { label: 'Dinner (20:00)', value: '20:00' },
];

const CAPACITY_OPTIONS = [4, 6, 8, 12];

const INITIAL_ADDRESS = {
  address_type: null,
  building_details: '',
  street_area: '',
  landmark: '',
  city: '',
  state: '',
  pin_code: '',
  meeting_instructions: '',
};

export default function CreateHangoutModal({
  visible,
  onClose,
  onCreated,
  currentUser = null,
  isSpontaneous = false,
}) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const auth = useAuth?.() || {};
  const activeUser = currentUser || auth.user || auth.profile || null;

  // Section A: Hangout Details
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');

  // Section B: Meeting Details — Structured Address (always starts empty; never auto-filled from GPS)
  const [address, setAddress] = useState({ ...INITIAL_ADDRESS });
  const [addressConfirmed, setAddressConfirmed] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const [pinCoords, setPinCoords] = useState(null); // { latitude, longitude } | null (optional geocoding)
  const [isGeocodingPin, setIsGeocodingPin] = useState(false);
  const [pinStatusMsg, setPinStatusMsg] = useState('');

  // Section B: Date & Time
  const [targetDate, setTargetDate] = useState('Today');
  const [targetTime, setTargetTime] = useState('17:30');

  // Section C: Participants
  const [maxTravelers, setMaxTravelers] = useState(6);
  const [joinPolicy, setJoinPolicy] = useState('open'); // 'open' | 'approval_required'

  // Submission & errors
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (visible) {
      setErrorMsg('');
      setFieldErrors({});
      if (isSpontaneous) {
        setTargetDate('Today');
        setTargetTime('17:30');
      }
    }
  }, [visible, isSpontaneous]);

  const updateAddressField = (key, value) => {
    setAddress((prev) => ({ ...prev, [key]: value }));
    if (fieldErrors[key]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
    setErrorMsg('');
  };

  const handleConfirmAddressSummary = () => {
    const validation = validateStructuredAddress(address);
    if (!validation.valid) {
      setFieldErrors(validation.errors);
      setErrorMsg(validation.firstError || 'Please complete all required address fields.');
      return;
    }
    setFieldErrors({});
    setErrorMsg('');
    setAddressConfirmed(true);
  };

  const handleEditAddress = () => {
    setAddressConfirmed(false);
  };

  const handleClearAddress = () => {
    setAddress({ ...INITIAL_ADDRESS });
    setAddressConfirmed(false);
    setFieldErrors({});
    setPinCoords(null);
    setPinStatusMsg('');
    setErrorMsg('');
  };

  // Optional geocoding pin confirmation (never blocks manual entry, never fabricates coordinates)
  const handleConfirmMapPin = async () => {
    const validation = validateStructuredAddress(address);
    if (!validation.valid) {
      setFieldErrors(validation.errors);
      setErrorMsg('Please enter City, State, Street, and PIN Code before checking map pin.');
      return;
    }

    setIsGeocodingPin(true);
    setPinStatusMsg('');
    try {
      const query = `${address.street_area.trim()}, ${address.city.trim()}, ${address.state.trim()}`;
      const results = await searchOpenMeteoGeocoding(query, 1);
      if (Array.isArray(results) && results.length > 0 && results[0].latitude != null && results[0].longitude != null) {
        setPinCoords({
          latitude: results[0].latitude,
          longitude: results[0].longitude,
        });
        setPinStatusMsg(`Map pin confirmed (${results[0].latitude.toFixed(3)}°N, ${results[0].longitude.toFixed(3)}°E)`);
      } else {
        setPinCoords(null);
        setPinStatusMsg('Map pin unavailable for this street — your manual address is still ready to publish.');
      }
    } catch {
      setPinCoords(null);
      setPinStatusMsg('Geocoding service unavailable — your manual address is still ready to publish.');
    } finally {
      setIsGeocodingPin(false);
    }
  };

  const handleSubmit = async () => {
    const nextErrors = {};
    if (!title.trim() || title.trim().length < 3) {
      nextErrors.title = 'Enter a hangout title (at least 3 characters).';
    }

    const addrValidation = validateStructuredAddress(address);
    if (!addrValidation.valid) {
      Object.assign(nextErrors, addrValidation.errors);
    }

    if (!targetDate.trim()) {
      nextErrors.targetDate = 'Please select or enter a date.';
    }
    if (!targetTime.trim()) {
      nextErrors.targetTime = 'Please select or enter a time.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      setErrorMsg(nextErrors.title || addrValidation.firstError || nextErrors.targetDate || nextErrors.targetTime);
      if (!addrValidation.valid) {
        setAddressConfirmed(false);
      }
      return;
    }

    setFieldErrors({});
    setErrorMsg('');
    setSubmitting(true);

    try {
      const creatorId = activeUser?.id || activeUser?.user_id;
      if (!creatorId || (isSupabaseConfigured && !isValidUUID(creatorId))) {
        Alert.alert('Sign In Required', 'Please sign in to host a community hangout.');
        setSubmitting(false);
        return;
      }

      const creatorName =
        activeUser?.name || activeUser?.full_name || activeUser?.user_metadata?.full_name || 'Traveler';

      const res = await createHangout(
        {
          creatorId,
          creatorName,
          title: title.trim(),
          description: description.trim(),
          destination: address.city.trim(),
          structuredAddress: address,
          latitude: pinCoords?.latitude ?? null,
          longitude: pinCoords?.longitude ?? null,
          targetDate: targetDate.trim(),
          targetTime: targetTime.trim(),
          maxTravelers: Number(maxTravelers),
          joinPolicy,
          isSpontaneous,
        },
        creatorId
      );

      if (res?.success === false) {
        if (res.isVerificationRequired) {
          Alert.alert(
            'Identity Verification Required',
            'You must complete your selfie verification before publishing a community hangout.',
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

      // Reset form cleanly
      setTitle('');
      setDescription('');
      setAddress({ ...INITIAL_ADDRESS });
      setAddressConfirmed(false);
      setPinCoords(null);
      setPinStatusMsg('');
      if (onCreated) {
        onCreated(res);
      } else {
        onClose();
      }
    } catch (err) {
      if (err.isVerificationRequired) {
        Alert.alert(
          'Identity Verification Required',
          'You must complete your selfie verification before publishing a community hangout.',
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

  const generalAreaPreview = buildGeneralArea(address);
  const fullAddressPreview = formatFullMeetingAddress(address);

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.modalOverlay}
      >
        <View
          style={[
            styles.modalSheet,
            {
              paddingTop: insets.top ? Math.max(insets.top, 16) : 20,
            },
          ]}
        >
          {/* Header */}
          <View style={styles.headerRow}>
            <View style={styles.headerLeft}>
              <Text style={styles.eyebrow}>COMMUNITY HANGOUTS</Text>
              <Text style={styles.headerTitle}>Host a Hangout</Text>
              <Text style={styles.headerSubtitle}>
                Share a general area publicly; exact address unlocks only for approved guests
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

          {/* Form Body */}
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

            {/* ============================================================ */}
            {/* SECTION A: HANGOUT DETAILS */}
            {/* ============================================================ */}
            <View style={styles.sectionCard}>
              <Text style={styles.sectionBadge}>A. HANGOUT DETAILS</Text>

              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>Hangout Title *</Text>
                <TextInput
                  style={[styles.textInput, fieldErrors.title && styles.inputError]}
                  placeholder="e.g. Evening Board Games & Filter Coffee"
                  placeholderTextColor="#94A3B8"
                  value={title}
                  onChangeText={(t) => {
                    setTitle(t);
                    if (fieldErrors.title) {
                      setFieldErrors((prev) => ({ ...prev, title: null }));
                    }
                    setErrorMsg('');
                  }}
                  maxLength={80}
                />
                {fieldErrors.title ? <Text style={styles.inlineError}>{fieldErrors.title}</Text> : null}
              </View>

              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>Description</Text>
                <TextInput
                  style={styles.textArea}
                  placeholder="Share what everyone will do, who it is best for, and what to bring."
                  placeholderTextColor="#94A3B8"
                  value={description}
                  onChangeText={setDescription}
                  multiline
                  numberOfLines={3}
                  textAlignVertical="top"
                  maxLength={500}
                />
              </View>
            </View>

            {/* ============================================================ */}
            {/* SECTION B: MEETING DETAILS */}
            {/* ============================================================ */}
            <View style={styles.sectionCard}>
              <Text style={styles.sectionBadge}>B. MEETING DETAILS</Text>
              <Text style={styles.meetingHeading}>Where should everyone meet?</Text>
              <Text style={styles.privacyHint}>
                Only your general area (e.g. Indiranagar, Bengaluru) is shown publicly. Full address is shared only with confirmed participants.
              </Text>

              {addressConfirmed ? (
                /* Confirmed Address Summary Card */
                <View style={styles.summaryCard}>
                  <View style={styles.summaryTopRow}>
                    <View style={styles.summaryTitleWrap}>
                      <Ionicons name="location" size={18} color="#0A84FF" />
                      <Text style={styles.summaryAreaTitle}>{generalAreaPreview}</Text>
                      {address.address_type ? (
                        <View style={styles.typeTag}>
                          <Text style={styles.typeTagText}>{address.address_type}</Text>
                        </View>
                      ) : null}
                    </View>
                    <View style={styles.summaryActions}>
                      <TouchableOpacity onPress={handleEditAddress} style={styles.summaryEditBtn}>
                        <Text style={styles.summaryEditText}>Edit</Text>
                      </TouchableOpacity>
                      <TouchableOpacity onPress={handleClearAddress} style={styles.summaryClearBtn}>
                        <Text style={styles.summaryClearText}>Clear</Text>
                      </TouchableOpacity>
                    </View>
                  </View>

                  <Text style={styles.summaryFullAddress}>{fullAddressPreview}</Text>

                  {address.meeting_instructions ? (
                    <View style={styles.summaryInstructionsBox}>
                      <Ionicons name="chatbox-ellipses-outline" size={13} color="#475569" />
                      <Text style={styles.summaryInstructionsText}>{address.meeting_instructions}</Text>
                    </View>
                  ) : null}

                  {/* Optional Map-Pin Confirmation */}
                  <TouchableOpacity
                    onPress={handleConfirmMapPin}
                    disabled={isGeocodingPin}
                    style={styles.mapPinBtn}
                    activeOpacity={0.8}
                  >
                    {isGeocodingPin ? (
                      <ActivityIndicator size="small" color="#0A84FF" />
                    ) : (
                      <>
                        <Ionicons name="map-outline" size={14} color="#0A84FF" />
                        <Text style={styles.mapPinBtnText}>
                          {pinCoords ? 'Re-verify Map Pin (Optional)' : 'Confirm Pin on Map (Optional)'}
                        </Text>
                      </>
                    )}
                  </TouchableOpacity>

                  {pinStatusMsg ? (
                    <Text style={[styles.pinStatusText, pinCoords ? styles.pinStatusSuccess : styles.pinStatusInfo]}>
                      {pinStatusMsg}
                    </Text>
                  ) : null}
                </View>
              ) : (
                /* Swiggy-Inspired Structured Address Form */
                <View>
                  {/* 1. Address Type (Optional) */}
                  <View style={styles.fieldGroup}>
                    <Text style={styles.fieldLabel}>Address Type (Optional)</Text>
                    <View style={styles.presetsRow}>
                      {ADDRESS_TYPES.map((type) => {
                        const active = address.address_type === type;
                        return (
                          <TouchableOpacity
                            key={type}
                            onPress={() => updateAddressField('address_type', active ? null : type)}
                            style={[styles.presetChip, active && styles.presetChipActive]}
                            activeOpacity={0.8}
                          >
                            <Ionicons
                              name={type === 'Home' ? 'home-outline' : type === 'Work' ? 'briefcase-outline' : 'bookmark-outline'}
                              size={13}
                              color={active ? '#FFFFFF' : '#475569'}
                            />
                            <Text style={[styles.presetChipText, active && styles.presetChipTextActive]}>
                              {type}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </View>

                  {/* 2. Flat / House Number / Building Name */}
                  <View style={styles.fieldGroup}>
                    <Text style={styles.fieldLabel}>Flat / House No. / Building Name *</Text>
                    <TextInput
                      style={[styles.textInput, fieldErrors.building_details && styles.inputError]}
                      placeholder="e.g. Flat 402, Sunshine Residency"
                      placeholderTextColor="#94A3B8"
                      value={address.building_details}
                      onChangeText={(v) => updateAddressField('building_details', v)}
                    />
                    {fieldErrors.building_details ? (
                      <Text style={styles.inlineError}>{fieldErrors.building_details}</Text>
                    ) : null}
                  </View>

                  {/* 3. Street / Road / Area */}
                  <View style={styles.fieldGroup}>
                    <Text style={styles.fieldLabel}>Street / Road / Area *</Text>
                    <TextInput
                      style={[styles.textInput, fieldErrors.street_area && styles.inputError]}
                      placeholder="e.g. 100 Feet Road, Indiranagar"
                      placeholderTextColor="#94A3B8"
                      value={address.street_area}
                      onChangeText={(v) => updateAddressField('street_area', v)}
                    />
                    {fieldErrors.street_area ? (
                      <Text style={styles.inlineError}>{fieldErrors.street_area}</Text>
                    ) : null}
                  </View>

                  {/* 4. Nearby Landmark (Optional) */}
                  <View style={styles.fieldGroup}>
                    <Text style={styles.fieldLabel}>Nearby Landmark (Optional)</Text>
                    <TextInput
                      style={styles.textInput}
                      placeholder="e.g. Opposite Indiranagar Metro Station"
                      placeholderTextColor="#94A3B8"
                      value={address.landmark}
                      onChangeText={(v) => updateAddressField('landmark', v)}
                    />
                  </View>

                  {/* 5 & 6. City & State */}
                  <View style={styles.twoColRow}>
                    <View style={[styles.fieldGroup, { flex: 1, marginRight: 8 }]}>
                      <Text style={styles.fieldLabel}>City *</Text>
                      <TextInput
                        style={[styles.textInput, fieldErrors.city && styles.inputError]}
                        placeholder="e.g. Bengaluru"
                        placeholderTextColor="#94A3B8"
                        value={address.city}
                        onChangeText={(v) => updateAddressField('city', v)}
                      />
                      {fieldErrors.city ? <Text style={styles.inlineError}>{fieldErrors.city}</Text> : null}
                    </View>

                    <View style={[styles.fieldGroup, { flex: 1, marginLeft: 8 }]}>
                      <Text style={styles.fieldLabel}>State *</Text>
                      <TextInput
                        style={[styles.textInput, fieldErrors.state && styles.inputError]}
                        placeholder="e.g. Karnataka"
                        placeholderTextColor="#94A3B8"
                        value={address.state}
                        onChangeText={(v) => updateAddressField('state', v)}
                      />
                      {fieldErrors.state ? <Text style={styles.inlineError}>{fieldErrors.state}</Text> : null}
                    </View>
                  </View>

                  {/* 7. PIN Code */}
                  <View style={styles.fieldGroup}>
                    <Text style={styles.fieldLabel}>PIN Code *</Text>
                    <TextInput
                      style={[styles.textInput, fieldErrors.pin_code && styles.inputError]}
                      placeholder="e.g. 560038"
                      placeholderTextColor="#94A3B8"
                      keyboardType="number-pad"
                      maxLength={6}
                      value={address.pin_code}
                      onChangeText={(v) => updateAddressField('pin_code', v.replace(/[^0-9]/g, ''))}
                    />
                    {fieldErrors.pin_code ? (
                      <Text style={styles.inlineError}>{fieldErrors.pin_code}</Text>
                    ) : null}
                  </View>

                  {/* 8. Meeting Instructions (Optional) */}
                  <View style={styles.fieldGroup}>
                    <Text style={styles.fieldLabel}>Meeting Instructions (Optional)</Text>
                    <TextInput
                      style={styles.textArea}
                      placeholder="e.g. Ring intercom #402 or meet at the main courtyard gate"
                      placeholderTextColor="#94A3B8"
                      value={address.meeting_instructions}
                      onChangeText={(v) => updateAddressField('meeting_instructions', v)}
                      multiline
                      numberOfLines={2}
                      textAlignVertical="top"
                    />
                  </View>

                  <View style={styles.addrConfirmRow}>
                    <TouchableOpacity
                      onPress={handleConfirmAddressSummary}
                      style={styles.confirmAddrBtn}
                      activeOpacity={0.85}
                    >
                      <Ionicons name="checkmark-circle-outline" size={16} color="#0A84FF" />
                      <Text style={styles.confirmAddrBtnText}>Review Address Summary</Text>
                    </TouchableOpacity>
                    {(address.building_details || address.street_area || address.city || address.pin_code) ? (
                      <TouchableOpacity onPress={handleClearAddress} style={styles.clearInlineBtn}>
                        <Text style={styles.clearInlineText}>Clear</Text>
                      </TouchableOpacity>
                    ) : null}
                  </View>
                </View>
              )}

              {/* Date Selection */}
              <View style={[styles.fieldGroup, { marginTop: 16 }]}>
                <Text style={styles.fieldLabel}>Date *</Text>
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
                  style={[styles.textInput, { marginTop: 8 }, fieldErrors.targetDate && styles.inputError]}
                  placeholder="Or enter date (e.g. 2026-12-05)"
                  placeholderTextColor="#94A3B8"
                  value={targetDate}
                  onChangeText={setTargetDate}
                />
              </View>

              {/* Time Selection */}
              <View style={styles.fieldGroup}>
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
                  style={[styles.textInput, { marginTop: 8 }, fieldErrors.targetTime && styles.inputError]}
                  placeholder="Or enter time (e.g. 18:30)"
                  placeholderTextColor="#94A3B8"
                  value={targetTime}
                  onChangeText={setTargetTime}
                />
              </View>
            </View>

            {/* ============================================================ */}
            {/* SECTION C: PARTICIPANTS */}
            {/* ============================================================ */}
            <View style={styles.sectionCard}>
              <Text style={styles.sectionBadge}>C. PARTICIPANTS</Text>

              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>Maximum Participants</Text>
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
                          {cap} People
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>

              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>Joining Policy</Text>
                <View style={styles.policyRow}>
                  <TouchableOpacity
                    onPress={() => setJoinPolicy('open')}
                    style={[styles.policyCard, joinPolicy === 'open' && styles.policyCardActive]}
                    activeOpacity={0.8}
                  >
                    <Ionicons
                      name="globe-outline"
                      size={18}
                      color={joinPolicy === 'open' ? '#0A84FF' : '#64748B'}
                    />
                    <Text style={[styles.policyTitle, joinPolicy === 'open' && styles.policyTitleActive]}>
                      Open Joining
                    </Text>
                    <Text style={styles.policySub}>
                      Verified travelers can join immediately
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={() => setJoinPolicy('approval_required')}
                    style={[styles.policyCard, joinPolicy === 'approval_required' && styles.policyCardActive]}
                    activeOpacity={0.8}
                  >
                    <Ionicons
                      name="shield-checkmark-outline"
                      size={18}
                      color={joinPolicy === 'approval_required' ? '#0A84FF' : '#64748B'}
                    />
                    <Text style={[styles.policyTitle, joinPolicy === 'approval_required' && styles.policyTitleActive]}>
                      Host Approval
                    </Text>
                    <Text style={styles.policySub}>
                      You approve guests before address unlocks
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            </View>
          </ScrollView>

          {/* Fixed Bottom Publish Bar */}
          <View
            style={[
              styles.bottomBar,
              { paddingBottom: insets.bottom ? Math.max(insets.bottom, 16) : 20 },
            ]}
          >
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
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '94%',
    flex: 1,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    paddingHorizontal: 20,
    paddingBottom: 14,
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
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
  headerTitle: {
    fontFamily: FONTS.bold,
    fontSize: 20,
    color: '#0F172A',
  },
  headerSubtitle: {
    fontFamily: FONTS.regular,
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
    lineHeight: 17,
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollBody: {
    flex: 1,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 32,
    gap: 14,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 12,
    padding: 12,
    gap: 8,
  },
  errorText: {
    flex: 1,
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: '#DC2626',
  },
  sectionCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  sectionBadge: {
    fontFamily: FONTS.bold,
    fontSize: 11,
    color: '#0A84FF',
    letterSpacing: 0.8,
    marginBottom: 10,
  },
  meetingHeading: {
    fontFamily: FONTS.bold,
    fontSize: 17,
    color: '#0F172A',
    marginBottom: 4,
  },
  privacyHint: {
    fontFamily: FONTS.regular,
    fontSize: 12,
    color: '#64748B',
    lineHeight: 17,
    marginBottom: 14,
  },
  fieldGroup: {
    marginBottom: 12,
  },
  fieldLabel: {
    fontFamily: FONTS.semiBold,
    fontSize: 12,
    color: '#334155',
    marginBottom: 6,
  },
  textInput: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    fontFamily: FONTS.regular,
    color: '#0F172A',
  },
  textArea: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    fontFamily: FONTS.regular,
    color: '#0F172A',
    minHeight: 72,
  },
  inputError: {
    borderColor: '#DC2626',
    backgroundColor: '#FEF2F2',
  },
  inlineError: {
    fontFamily: FONTS.medium,
    fontSize: 11,
    color: '#DC2626',
    marginTop: 4,
  },
  twoColRow: {
    flexDirection: 'row',
  },
  presetsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  presetChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 18,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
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
  addrConfirmRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  confirmAddrBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  confirmAddrBtnText: {
    fontFamily: FONTS.semiBold,
    fontSize: 13,
    color: '#0A84FF',
  },
  clearInlineBtn: {
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  clearInlineText: {
    fontFamily: FONTS.semiBold,
    fontSize: 13,
    color: '#64748B',
  },
  summaryCard: {
    backgroundColor: '#F0F9FF',
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: '#BAE6FD',
  },
  summaryTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  summaryTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
  },
  summaryAreaTitle: {
    fontFamily: FONTS.bold,
    fontSize: 14,
    color: '#0F172A',
  },
  typeTag: {
    backgroundColor: '#DBEAFE',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  typeTagText: {
    fontFamily: FONTS.semiBold,
    fontSize: 10,
    color: '#0A84FF',
  },
  summaryActions: {
    flexDirection: 'row',
    gap: 10,
  },
  summaryEditBtn: {
    paddingVertical: 2,
  },
  summaryEditText: {
    fontFamily: FONTS.bold,
    fontSize: 12,
    color: '#0A84FF',
  },
  summaryClearBtn: {
    paddingVertical: 2,
  },
  summaryClearText: {
    fontFamily: FONTS.semiBold,
    fontSize: 12,
    color: '#64748B',
  },
  summaryFullAddress: {
    fontFamily: FONTS.regular,
    fontSize: 13,
    color: '#334155',
    lineHeight: 19,
  },
  summaryInstructionsBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#DBEAFE',
  },
  summaryInstructionsText: {
    flex: 1,
    fontFamily: FONTS.regular,
    fontSize: 12,
    color: '#475569',
  },
  mapPinBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    marginTop: 10,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  mapPinBtnText: {
    fontFamily: FONTS.semiBold,
    fontSize: 12,
    color: '#0A84FF',
  },
  pinStatusText: {
    fontFamily: FONTS.medium,
    fontSize: 11,
    marginTop: 6,
  },
  pinStatusSuccess: {
    color: '#059669',
  },
  pinStatusInfo: {
    color: '#475569',
  },
  policyRow: {
    flexDirection: 'row',
    gap: 10,
  },
  policyCard: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 4,
  },
  policyCardActive: {
    backgroundColor: '#EFF6FF',
    borderColor: '#0A84FF',
  },
  policyTitle: {
    fontFamily: FONTS.bold,
    fontSize: 13,
    color: '#334155',
  },
  policyTitleActive: {
    color: '#0A84FF',
  },
  policySub: {
    fontFamily: FONTS.regular,
    fontSize: 11,
    color: '#64748B',
    lineHeight: 15,
  },
  bottomBar: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 20,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
  },
  publishBtn: {
    backgroundColor: '#0A84FF',
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  publishBtnDisabled: {
    opacity: 0.6,
  },
  publishBtnText: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: '#FFFFFF',
  },
});
