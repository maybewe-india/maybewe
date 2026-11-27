// ============================================================================
// MAYBEWE USER ONBOARDING SCREEN (frontend/app/(auth)/onboarding.jsx)
// Step-by-step onboarding for new and migrating existing users:
// Step 1: Unique username (@handle) with real-time availability checking
// Step 2: Date of Birth with live age calculation and 18+ enforcement (private DOB)
// Step 3: Inclusive gender selection (with optional custom self-description)
// Step 4: Searchable home city with manual entry fallback (no forced GPS)
// Step 5: Travel style, interests, languages, and optional bio (skippable)
// Step 6/7: Saves progress per step, syncs to Supabase, and routes to guidelines/verification or Home
// ============================================================================

import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Image,
  Alert,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../lib/authContext';
import {
  calculateAge,
  getOnboardingProgress,
  saveOnboardingStep,
  MAJOR_CITIES,
  GENDER_OPTIONS,
  TRAVEL_STYLES,
  TRAVEL_INTERESTS,
  COMMON_LANGUAGES,
} from '../../lib/onboardingService';

const MAYBEWE_LOGO_CHARCOAL = require('../../assets/images/maybewe_horizontal_logo_charcoal.png');

function parseDobParts(dobValue) {
  if (!dobValue) return { day: '', month: '', year: '' };
  const str = String(dobValue).trim();
  const isoMatch = str.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    return {
      year: isoMatch[1],
      month: String(parseInt(isoMatch[2], 10)),
      day: String(parseInt(isoMatch[3], 10)),
    };
  }
  const parsed = new Date(str);
  if (isNaN(parsed.getTime())) return { day: '', month: '', year: '' };
  return {
    day: String(parsed.getDate()),
    month: String(parsed.getMonth() + 1),
    year: String(parsed.getFullYear()),
  };
}

function resolveValidGender(genderVal) {
  if (!genderVal || typeof genderVal !== 'string') return '';
  return GENDER_OPTIONS.some((opt) => opt.id === genderVal) ? genderVal : '';
}

export default function OnboardingScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user, profile, updateProfile, isLoading, hasAgreedToGuidelines } = useAuth();

  const currentUserId = user?.id || profile?.id;
  const hasNavigatedRef = useRef(false);

  // Current step: 2 (DOB/Age), 3 (Gender), 4 (Home City), 5 (Travel Profile)
  // Step 1/5 is Account creation in signup.jsx
  const [currentStep, setCurrentStep] = useState(() => {
    const p = getOnboardingProgress(profile);
    if (p.isCompleted) return 5;
    return p.firstIncompleteStep >= 2 && p.firstIncompleteStep <= 5 ? p.firstIncompleteStep : 2;
  });
  const [stepInitialized, setStepInitialized] = useState(Boolean(profile));
  const [saving, setSaving] = useState(false);

  const finishOnboardingNavigation = useCallback(() => {
    if (hasNavigatedRef.current) return;
    hasNavigatedRef.current = true;

    const isVerified = profile?.verification_status === 'verified';
    if (!isVerified) {
      if (!hasAgreedToGuidelines) {
        router.replace('/(auth)/guidelines');
      } else {
        router.replace('/(auth)/verification');
      }
      return;
    }

    // Navigate directly to Home on completed onboarding
    router.replace('/(tabs)');
  }, [router, profile?.verification_status, hasAgreedToGuidelines]);

  // Sync step initialization once profile loads from storage/DB
  useEffect(() => {
    if (profile) {
      const p = getOnboardingProgress(profile);
      if (p.isCompleted || profile.onboarding_completed === true) {
        finishOnboardingNavigation();
        return;
      }
      if (!stepInitialized) {
        const targetStep = p.firstIncompleteStep >= 2 && p.firstIncompleteStep <= 5 ? p.firstIncompleteStep : 2;
        setCurrentStep(targetStep);
        if (profile.date_of_birth) {
          const parts = parseDobParts(profile.date_of_birth);
          setBirthDay(parts.day);
          setBirthMonth(parts.month);
          setBirthYear(parts.year);
        }
        const savedGender = resolveValidGender(profile.gender);
        if (savedGender) setSelectedGender(savedGender);
        if (profile.gender_custom) setCustomGenderText(profile.gender_custom);
        if (profile.home_city || profile.city) setCityInput(profile.home_city || profile.city);
        setStepInitialized(true);
      }
    }
  }, [profile, stepInitialized, finishOnboardingNavigation]);

  // --------------------------------------------------------------------------
  // STEP 2: DATE OF BIRTH STATE (empty for new users; preserved on resume)
  // --------------------------------------------------------------------------
  const currentYear = new Date().getFullYear();
  const initialDob = parseDobParts(profile?.date_of_birth);
  const [birthDay, setBirthDay] = useState(initialDob.day);
  const [birthMonth, setBirthMonth] = useState(initialDob.month);
  const [birthYear, setBirthYear] = useState(initialDob.year);

  const hasAnyDobInput = Boolean(birthDay.trim() || birthMonth.trim() || birthYear.trim());

  const calculatedAgeInfo = useMemo(() => {
    if (!birthDay.trim() && !birthMonth.trim() && !birthYear.trim()) {
      return { valid: false, age: null, isAdult: false, error: 'Please enter your date of birth.' };
    }

    const d = parseInt(birthDay, 10);
    const m = parseInt(birthMonth, 10);
    const y = parseInt(birthYear, 10);

    if (isNaN(d) || isNaN(m) || isNaN(y) || y < 1920 || y > currentYear || m < 1 || m > 12 || d < 1 || d > 31) {
      return { valid: false, age: null, isAdult: false, error: 'Please enter a valid date.' };
    }

    // Reject impossible calendar dates (e.g. Feb 30/31) before constructing ISO string
    const checkDate = new Date(Date.UTC(y, m - 1, d));
    if (
      checkDate.getUTCFullYear() !== y ||
      checkDate.getUTCMonth() !== m - 1 ||
      checkDate.getUTCDate() !== d
    ) {
      return { valid: false, age: null, isAdult: false, error: 'Please enter a valid calendar date.' };
    }

    // Format ISO YYYY-MM-DD
    const pad = (n) => String(n).padStart(2, '0');
    const isoDate = `${y}-${pad(m)}-${pad(d)}`;
    const ageRes = calculateAge(isoDate);
    if (ageRes.valid && !ageRes.isAdult) {
      return {
        ...ageRes,
        valid: false,
        error: 'You must be at least 18 years old to join MaybeWe.',
      };
    }
    return ageRes;
  }, [birthDay, birthMonth, birthYear, currentYear]);

  // --------------------------------------------------------------------------
  // STEP 3: GENDER STATE (unselected for new users; preserved on resume)
  // --------------------------------------------------------------------------
  const [selectedGender, setSelectedGender] = useState(() => resolveValidGender(profile?.gender));
  const [customGenderText, setCustomGenderText] = useState(profile?.gender_custom || '');

  // --------------------------------------------------------------------------
  // STEP 4: HOME CITY STATE
  // --------------------------------------------------------------------------
  const [cityInput, setCityInput] = useState(profile?.home_city || profile?.city || '');
  const [citySearchFilter, setCitySearchFilter] = useState('');

  const filteredCities = useMemo(() => {
    if (!citySearchFilter.trim()) return MAJOR_CITIES;
    const q = citySearchFilter.toLowerCase().trim();
    return MAJOR_CITIES.filter((c) => c.toLowerCase().includes(q));
  }, [citySearchFilter]);

  // --------------------------------------------------------------------------
  // STEP 5: TRAVEL PROFILE STATE
  // --------------------------------------------------------------------------
  const [selectedStyle, setSelectedStyle] = useState(
    Array.isArray(profile?.travel_styles) && profile.travel_styles.length > 0
      ? profile.travel_styles[0]
      : 'Solo'
  );
  const [selectedInterests, setSelectedInterests] = useState(
    Array.isArray(profile?.travel_styles) ? profile.travel_styles.slice(1) : ['Adventure', 'Nature', 'Food']
  );
  const [selectedLanguages, setSelectedLanguages] = useState(
    Array.isArray(profile?.languages) && profile.languages.length > 0 ? profile.languages : ['English']
  );
  const [bioInput, setBioInput] = useState(profile?.bio || '');

  const toggleInterest = (interest) => {
    setSelectedInterests((prev) =>
      prev.includes(interest) ? prev.filter((i) => i !== interest) : [...prev, interest]
    );
  };

  const toggleLanguage = (lang) => {
    setSelectedLanguages((prev) =>
      prev.includes(lang) ? prev.filter((l) => l !== lang) : [...prev, lang]
    );
  };

  // --------------------------------------------------------------------------
  // NAVIGATION & STEP PERSISTENCE
  // --------------------------------------------------------------------------
  const handleNextStep = async () => {
    if (saving) return;

    // STEP 2 VALIDATION & PERSISTENCE
    if (currentStep === 2) {
      if (!calculatedAgeInfo.valid) {
        Alert.alert('Date of Birth', calculatedAgeInfo.error || 'Please enter a valid date of birth.');
        return;
      }

      setSaving(true);
      try {
        const step2Payload = {
          date_of_birth: calculatedAgeInfo.isoDate,
          age: calculatedAgeInfo.age,
        };
        const saveRes = await saveOnboardingStep(currentUserId, step2Payload, 2, false);
        if (!saveRes?.success) {
          throw new Error(saveRes?.error || 'Could not save date of birth.');
        }

        if (updateProfile) {
          const upRes = await updateProfile({ ...step2Payload, onboarding_step: 2 });
          if (!upRes?.success) {
            throw new Error(upRes?.error || 'Could not update profile date of birth.');
          }
        }
        setCurrentStep(3);
      } catch (e) {
        Alert.alert('Error', e.message || 'Could not save birth date. Please try again.');
      } finally {
        setSaving(false);
      }
      return;
    }

    // STEP 3 VALIDATION & PERSISTENCE
    if (currentStep === 3) {
      if (!selectedGender) {
        Alert.alert('Selection Required', 'Please select a gender option to continue.');
        return;
      }

      setSaving(true);
      try {
        const step3Payload = {
          gender: selectedGender,
          gender_custom: selectedGender === 'Self-describe' ? customGenderText.trim() : null,
        };
        const saveRes = await saveOnboardingStep(currentUserId, step3Payload, 3, false);
        if (!saveRes?.success) {
          throw new Error(saveRes?.error || 'Could not save gender.');
        }

        if (updateProfile) {
          const upRes = await updateProfile({ ...step3Payload, onboarding_step: 3 });
          if (!upRes?.success) {
            throw new Error(upRes?.error || 'Could not update profile gender.');
          }
        }
        setCurrentStep(4);
      } catch (e) {
        Alert.alert('Error', e.message || 'Could not save gender selection. Please try again.');
      } finally {
        setSaving(false);
      }
      return;
    }

    // STEP 4 VALIDATION & PERSISTENCE
    if (currentStep === 4) {
      const city = cityInput.trim();
      if (!city) {
        Alert.alert('City Required', 'Please select or enter your home city.');
        return;
      }

      setSaving(true);
      try {
        const step4Payload = {
          home_city: city,
          city: city,
        };
        const saveRes = await saveOnboardingStep(currentUserId, step4Payload, 4, false);
        if (!saveRes?.success) {
          throw new Error(saveRes?.error || 'Could not save home city.');
        }

        if (updateProfile) {
          const upRes = await updateProfile({ ...step4Payload, onboarding_step: 4 });
          if (!upRes?.success) {
            throw new Error(upRes?.error || 'Could not update profile home city.');
          }
        }
        setCurrentStep(5);
      } catch (e) {
        Alert.alert('Error', e.message || 'Could not save home city. Please try again.');
      } finally {
        setSaving(false);
      }
      return;
    }

    // STEP 5: FINAL ONBOARDING COMPLETION
    if (currentStep === 5) {
      // 1. Verify prior steps are valid before allowing final completion
      if (!calculatedAgeInfo.valid) {
        Alert.alert('Incomplete Profile', 'Please complete Step 2: ' + (calculatedAgeInfo.error || 'Valid date of birth required.'));
        setCurrentStep(2);
        return;
      }
      if (!selectedGender) {
        Alert.alert('Incomplete Profile', 'Please complete Step 3: Gender selection is required.');
        setCurrentStep(3);
        return;
      }
      const city = cityInput.trim();
      if (!city) {
        Alert.alert('Incomplete Profile', 'Please complete Step 4: Home city is required.');
        setCurrentStep(4);
        return;
      }

      setSaving(true);
      try {
        const combinedStyles = [selectedStyle, ...selectedInterests.filter((i) => i !== selectedStyle)];
        const fullPayload = {
          date_of_birth: calculatedAgeInfo.isoDate,
          age: calculatedAgeInfo.age,
          gender: selectedGender,
          gender_custom: selectedGender === 'Self-describe' ? customGenderText.trim() : null,
          home_city: city,
          city: city,
          travel_styles: combinedStyles,
          languages: selectedLanguages,
          bio: bioInput.trim() || null,
          onboarding_step: 5,
          onboarding_completed: true,
        };

        // 2. Save full 5-step payload to database
        const saveRes = await saveOnboardingStep(currentUserId, fullPayload, 5, true);
        if (!saveRes?.success) {
          throw new Error(saveRes?.error || 'Failed to save onboarding data.');
        }

        // 3. Update auth profile context and invalidate stale cache
        if (updateProfile) {
          const updateRes = await updateProfile(fullPayload);
          if (!updateRes?.success) {
            throw new Error(updateRes?.error || 'Failed to finalize profile.');
          }
        }

        // 4. Complete onboarding & navigate only after database save confirmed
        finishOnboardingNavigation();
      } catch (e) {
        Alert.alert('Error Completing Onboarding', e.message || 'Could not finalize profile. Please try again.');
      } finally {
        setSaving(false);
      }
    }
  };

  const handleSkipStep5 = async () => {
    if (saving) return;

    // Verify Steps 2-4 are valid before allowing skip of Step 5
    if (!calculatedAgeInfo.valid) {
      Alert.alert('Incomplete Profile', 'Please complete Step 2: ' + (calculatedAgeInfo.error || 'Valid date of birth required.'));
      setCurrentStep(2);
      return;
    }
    if (!selectedGender) {
      Alert.alert('Incomplete Profile', 'Please complete Step 3: Gender selection is required.');
      setCurrentStep(3);
      return;
    }
    const city = cityInput.trim();
    if (!city) {
      Alert.alert('Incomplete Profile', 'Please complete Step 4: Home city is required.');
      setCurrentStep(4);
      return;
    }

    setSaving(true);
    try {
      const fullPayload = {
        date_of_birth: calculatedAgeInfo.isoDate,
        age: calculatedAgeInfo.age,
        gender: selectedGender,
        gender_custom: selectedGender === 'Self-describe' ? customGenderText.trim() : null,
        home_city: city,
        city: city,
        travel_styles: Array.isArray(profile?.travel_styles) && profile.travel_styles.length > 0 ? profile.travel_styles : ['Solo'],
        languages: Array.isArray(profile?.languages) && profile.languages.length > 0 ? profile.languages : ['English'],
        bio: profile?.bio || null,
        onboarding_step: 5,
        onboarding_completed: true,
      };

      const saveRes = await saveOnboardingStep(currentUserId, fullPayload, 5, true);
      if (!saveRes?.success) {
        const err = new Error(saveRes?.error || 'Failed to finalize profile.');
        if (saveRes?.code) err.code = saveRes.code;
        throw err;
      }
      if (updateProfile) {
        const updateRes = await updateProfile(fullPayload);
        if (!updateRes?.success) {
          const err = new Error(updateRes?.error || 'Failed to update profile.');
          if (updateRes?.code) err.code = updateRes.code;
          throw err;
        }
      }
      finishOnboardingNavigation();
    } catch (e) {
      Alert.alert('Error', e.message || 'Could not skip step. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const handleBack = () => {
    if (saving) return;
    if (currentStep > 2) {
      setCurrentStep((prev) => prev - 1);
    } else if (typeof router.canGoBack === 'function' && router.canGoBack()) {
      router.back();
    }
  };

  const progressPercentage = (currentStep / 5) * 100;

  if (isLoading || !stepInitialized || (!profile && !user)) {
    return (
      <View style={[styles.root, styles.centerLoadingRoot, { paddingTop: insets.top }]}>
        <Image source={MAYBEWE_LOGO_CHARCOAL} style={styles.logoLoading} resizeMode="contain" />
        <ActivityIndicator size="large" color="#0A84FF" style={{ marginTop: 24 }} />
        <Text style={styles.loadingText}>Preparing your onboarding experience...</Text>
      </View>
    );
  }

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {/* Top Header Bar */}
        <View style={styles.header}>
          <TouchableOpacity
            style={styles.backButton}
            onPress={handleBack}
            activeOpacity={0.7}
            accessibilityLabel="Go back"
          >
            <Ionicons name="arrow-back" size={22} color="#1A2B42" />
          </TouchableOpacity>

          <Image
            source={MAYBEWE_LOGO_CHARCOAL}
            style={styles.logo}
            resizeMode="contain"
          />

          <View style={styles.stepIndicatorPill}>
            <Text style={styles.stepIndicatorText}>{currentStep} of 5</Text>
          </View>
        </View>

        {/* Progress Bar */}
        <View style={styles.progressBarTrack}>
          <View style={[styles.progressBarFill, { width: `${progressPercentage}%` }]} />
        </View>

        {/* Scrollable Content Body */}
        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: Math.max(insets.bottom, 24) + 90 },
          ]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* ================================================================ */}
          {/* STEP 2: DATE OF BIRTH */}
          {/* ================================================================ */}
          {currentStep === 2 && (
            <View style={styles.stepContainer}>
              <View style={styles.stepIconWrap}>
                <Ionicons name="calendar-outline" size={28} color="#0A84FF" />
              </View>
              <Text style={styles.stepTitle}>When is your birthday?</Text>
              <Text style={styles.stepSubtitle}>
                We calculate your age automatically. Your exact date of birth is strictly confidential and never displayed on your public profile.
              </Text>

              <View style={styles.inputCard}>
                <View style={styles.dobSelectorsRow}>
                  {/* Day */}
                  <View style={styles.dobCol}>
                    <Text style={styles.dobLabel}>DAY</Text>
                    <TextInput
                      style={styles.dobInput}
                      keyboardType="number-pad"
                      maxLength={2}
                      placeholder="DD"
                      placeholderTextColor="#94A3B8"
                      value={birthDay}
                      onChangeText={(t) => setBirthDay(t.replace(/[^0-9]/g, ''))}
                    />
                  </View>

                  {/* Month */}
                  <View style={styles.dobCol}>
                    <Text style={styles.dobLabel}>MONTH</Text>
                    <TextInput
                      style={styles.dobInput}
                      keyboardType="number-pad"
                      maxLength={2}
                      placeholder="MM"
                      placeholderTextColor="#94A3B8"
                      value={birthMonth}
                      onChangeText={(t) => setBirthMonth(t.replace(/[^0-9]/g, ''))}
                    />
                  </View>

                  {/* Year */}
                  <View style={[styles.dobCol, { flex: 1.4 }]}>
                    <Text style={styles.dobLabel}>YEAR</Text>
                    <TextInput
                      style={styles.dobInput}
                      keyboardType="number-pad"
                      maxLength={4}
                      placeholder="YYYY"
                      placeholderTextColor="#94A3B8"
                      value={birthYear}
                      onChangeText={(t) => setBirthYear(t.replace(/[^0-9]/g, ''))}
                    />
                  </View>
                </View>

                {/* Age calculation display badge */}
                {calculatedAgeInfo.valid ? (
                  <View
                    style={[
                      styles.ageBadge,
                      {
                        backgroundColor: '#EFF6FF',
                        borderColor: '#BFDBFE',
                      },
                    ]}
                  >
                    <Ionicons
                      name="information-circle"
                      size={18}
                      color="#0A84FF"
                    />
                    <Text
                      style={[
                        styles.ageBadgeText,
                        { color: '#1E40AF' },
                      ]}
                    >
                      {`Calculated Age: ${calculatedAgeInfo.age} years old`}
                    </Text>
                  </View>
                ) : hasAnyDobInput ? (
                  <Text style={styles.dobErrorText}>{calculatedAgeInfo.error}</Text>
                ) : null}
              </View>

              <View style={styles.privacyNoteBox}>
                <Ionicons name="shield-checkmark-outline" size={18} color="#0A84FF" />
                <Text style={styles.privacyNoteText}>
                  Privacy Protected: Only your calculated age ({calculatedAgeInfo.valid ? calculatedAgeInfo.age : '—'}) will appear on your public profile.
                </Text>
              </View>
            </View>
          )}

          {/* ================================================================ */}
          {/* STEP 3: GENDER */}
          {/* ================================================================ */}
          {currentStep === 3 && (
            <View style={styles.stepContainer}>
              <View style={styles.stepIconWrap}>
                <Ionicons name="people-outline" size={28} color="#0A84FF" />
              </View>
              <Text style={styles.stepTitle}>What's your gender?</Text>
              <Text style={styles.stepSubtitle}>
                Select the option that best describes you. This information is kept secure.
              </Text>

              <View style={styles.genderOptionsList}>
                {GENDER_OPTIONS.map((opt) => {
                  const isSelected = selectedGender === opt.id;
                  return (
                    <TouchableOpacity
                      key={opt.id}
                      style={[styles.genderCard, isSelected && styles.genderCardSelected]}
                      onPress={() => setSelectedGender(opt.id)}
                      activeOpacity={0.8}
                    >
                      <View style={styles.genderCardLeft}>
                        <View style={[styles.radioOuter, isSelected && styles.radioOuterSelected]}>
                          {isSelected && <View style={styles.radioInner} />}
                        </View>
                        <Text style={[styles.genderLabel, isSelected && styles.genderLabelSelected]}>
                          {opt.label}
                        </Text>
                      </View>
                      {isSelected && <Ionicons name="checkmark" size={18} color="#0A84FF" />}
                    </TouchableOpacity>
                  );
                })}

                {selectedGender === 'Self-describe' && (
                  <View style={styles.customGenderContainer}>
                    <Text style={styles.customGenderLabel}>How would you describe your gender?</Text>
                    <TextInput
                      style={styles.customGenderInput}
                      placeholder="e.g. Genderfluid, Agender"
                      placeholderTextColor="#94A3B8"
                      value={customGenderText}
                      onChangeText={setCustomGenderText}
                      maxLength={50}
                    />
                  </View>
                )}
              </View>
            </View>
          )}

          {/* ================================================================ */}
          {/* STEP 4: HOME CITY */}
          {/* ================================================================ */}
          {currentStep === 4 && (
            <View style={styles.stepContainer}>
              <View style={styles.stepIconWrap}>
                <Ionicons name="location-outline" size={28} color="#0A84FF" />
              </View>
              <Text style={styles.stepTitle}>Where is your home base?</Text>
              <Text style={styles.stepSubtitle}>
                Connect with travelers in your hometown or find travel companions departing from the same area.
              </Text>

              {/* City Input & Search Box */}
              <View style={styles.inputCard}>
                <View style={styles.cityInputRow}>
                  <Ionicons name="search-outline" size={20} color="#64748B" />
                  <TextInput
                    style={styles.cityInput}
                    placeholder="Search or enter your city..."
                    placeholderTextColor="#94A3B8"
                    value={cityInput}
                    onChangeText={(text) => {
                      setCityInput(text);
                      setCitySearchFilter(text);
                    }}
                  />
                  {cityInput.trim().length > 0 && (
                    <TouchableOpacity onPress={() => { setCityInput(''); setCitySearchFilter(''); }}>
                      <Ionicons name="close-circle" size={18} color="#94A3B8" />
                    </TouchableOpacity>
                  )}
                </View>
              </View>

              <Text style={styles.sectionMiniLabel}>POPULAR TRAVEL HUBS</Text>
              <View style={styles.cityChipsWrapper}>
                {filteredCities.slice(0, 15).map((city) => {
                  const isSelected = cityInput.toLowerCase() === city.toLowerCase();
                  return (
                    <TouchableOpacity
                      key={city}
                      style={[styles.cityChip, isSelected && styles.cityChipSelected]}
                      onPress={() => {
                        setCityInput(city);
                        setCitySearchFilter('');
                      }}
                      activeOpacity={0.7}
                    >
                      <Ionicons
                        name="location-sharp"
                        size={14}
                        color={isSelected ? '#FFFFFF' : '#0A84FF'}
                        style={{ marginRight: 4 }}
                      />
                      <Text style={[styles.cityChipText, isSelected && styles.cityChipTextSelected]}>
                        {city}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          )}

          {/* ================================================================ */}
          {/* STEP 5: TRAVEL PROFILE */}
          {/* ================================================================ */}
          {currentStep === 5 && (
            <View style={styles.stepContainer}>
              <View style={styles.stepIconWrap}>
                <Ionicons name="sparkles-outline" size={28} color="#0A84FF" />
              </View>
              <View style={styles.stepHeaderRow}>
                <Text style={styles.stepTitle}>Your travel vibe</Text>
                <TouchableOpacity onPress={handleSkipStep5} activeOpacity={0.7}>
                  <Text style={styles.skipText}>Skip for now</Text>
                </TouchableOpacity>
              </View>
              <Text style={styles.stepSubtitle}>
                Tell travelers how you like to journey and what inspires your wanderlust.
              </Text>

              {/* Travel Style Selector */}
              <Text style={styles.sectionMiniLabel}>PREFERRED TRAVEL STYLE</Text>
              <View style={styles.styleGrid}>
                {TRAVEL_STYLES.map((style) => {
                  const isSelected = selectedStyle === style.id;
                  return (
                    <TouchableOpacity
                      key={style.id}
                      style={[styles.styleCard, isSelected && styles.styleCardSelected]}
                      onPress={() => setSelectedStyle(style.id)}
                      activeOpacity={0.8}
                    >
                      <Ionicons
                        name={style.icon}
                        size={22}
                        color={isSelected ? '#0A84FF' : '#475569'}
                      />
                      <Text style={[styles.styleCardTitle, isSelected && styles.styleCardTitleSelected]}>
                        {style.label}
                      </Text>
                      <Text style={styles.styleCardDesc}>{style.desc}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {/* Travel Interests Chips */}
              <Text style={[styles.sectionMiniLabel, { marginTop: 20 }]}>TRAVEL INTERESTS</Text>
              <View style={styles.chipsGrid}>
                {TRAVEL_INTERESTS.map((interest) => {
                  const isSelected = selectedInterests.includes(interest.label);
                  return (
                    <TouchableOpacity
                      key={interest.id}
                      style={[styles.interestChip, isSelected && styles.interestChipSelected]}
                      onPress={() => toggleInterest(interest.label)}
                      activeOpacity={0.7}
                    >
                      <Ionicons
                        name={interest.icon}
                        size={15}
                        color={isSelected ? '#FFFFFF' : '#0A84FF'}
                        style={{ marginRight: 6 }}
                      />
                      <Text style={[styles.interestChipText, isSelected && styles.interestChipTextSelected]}>
                        {interest.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {/* Languages Spoken */}
              <Text style={[styles.sectionMiniLabel, { marginTop: 20 }]}>LANGUAGES SPOKEN</Text>
              <View style={styles.chipsGrid}>
                {COMMON_LANGUAGES.map((lang) => {
                  const isSelected = selectedLanguages.includes(lang);
                  return (
                    <TouchableOpacity
                      key={lang}
                      style={[styles.langChip, isSelected && styles.langChipSelected]}
                      onPress={() => toggleLanguage(lang)}
                      activeOpacity={0.7}
                    >
                      <Text style={[styles.langChipText, isSelected && styles.langChipTextSelected]}>
                        {lang}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {/* Short Bio */}
              <Text style={[styles.sectionMiniLabel, { marginTop: 20 }]}>SHORT INTRO / BIO (OPTIONAL)</Text>
              <View style={styles.bioCard}>
                <TextInput
                  style={styles.bioInput}
                  placeholder="Share a bit about yourself, favorite destinations or upcoming plans..."
                  placeholderTextColor="#94A3B8"
                  value={bioInput}
                  onChangeText={setBioInput}
                  multiline
                  maxLength={160}
                />
                <Text style={styles.bioCounter}>{bioInput.length} / 160</Text>
              </View>
            </View>
          )}
        </ScrollView>

        {/* Bottom Action Footer */}
        <View style={[styles.bottomBar, { paddingBottom: Math.max(insets.bottom, 16) }]}>
          <TouchableOpacity
            style={[
              styles.primaryBtn,
              (currentStep === 2 && !calculatedAgeInfo.valid) ||
              (currentStep === 3 && !selectedGender) ||
              (currentStep === 4 && !cityInput.trim()) ||
              saving
                ? styles.primaryBtnDisabled
                : null,
            ]}
            onPress={handleNextStep}
            disabled={
              saving ||
              (currentStep === 2 && !calculatedAgeInfo.valid) ||
              (currentStep === 3 && !selectedGender) ||
              (currentStep === 4 && !cityInput.trim())
            }
            activeOpacity={0.8}
          >
            {saving ? (
              <ActivityIndicator color="#FFFFFF" size="small" />
            ) : (
              <Text style={styles.primaryBtnText}>
                {currentStep === 5 ? 'Complete Profile' : 'Continue'}
              </Text>
            )}
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#F4F8FC',
  },
  centerLoadingRoot: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  logoLoading: {
    width: 140,
    height: 38,
  },
  loadingText: {
    fontFamily: 'Manrope_600SemiBold',
    fontSize: 14,
    color: '#64748B',
    marginTop: 14,
    textAlign: 'center',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  logo: {
    width: 120,
    height: 32,
  },
  stepIndicatorPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
    backgroundColor: '#EBF4FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  stepIndicatorText: {
    fontFamily: 'Manrope_600SemiBold',
    fontSize: 12,
    color: '#0A84FF',
  },
  progressBarTrack: {
    height: 3,
    backgroundColor: '#E2E8F0',
    width: '100%',
  },
  progressBarFill: {
    height: '100%',
    backgroundColor: '#0A84FF',
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 22,
    paddingTop: 24,
  },
  stepContainer: {
    width: '100%',
  },
  stepIconWrap: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: '#EBF4FF',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  stepHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  stepTitle: {
    fontFamily: 'Manrope_700Bold',
    fontSize: 24,
    color: '#0F172A',
    marginBottom: 8,
    letterSpacing: -0.3,
  },
  skipText: {
    fontFamily: 'Manrope_600SemiBold',
    fontSize: 14,
    color: '#0A84FF',
  },
  stepSubtitle: {
    fontFamily: 'Manrope_400Regular',
    fontSize: 14,
    color: '#475569',
    lineHeight: 21,
    marginBottom: 24,
  },
  inputCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
    marginBottom: 20,
  },
  usernameInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    paddingHorizontal: 14,
    height: 52,
  },
  atSymbol: {
    fontFamily: 'Manrope_700Bold',
    fontSize: 18,
    color: '#0A84FF',
    marginRight: 6,
  },
  usernameInput: {
    flex: 1,
    fontFamily: 'Manrope_600SemiBold',
    fontSize: 16,
    color: '#0F172A',
    height: '100%',
  },
  feedbackRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 10,
    paddingHorizontal: 4,
  },
  feedbackText: {
    fontFamily: 'Manrope_500Medium',
    fontSize: 13,
  },
  guidanceBox: {
    backgroundColor: '#F1F5F9',
    borderRadius: 12,
    padding: 14,
    marginTop: 8,
  },
  guidanceHeader: {
    fontFamily: 'Manrope_600SemiBold',
    fontSize: 13,
    color: '#334155',
    marginBottom: 4,
  },
  guidanceItem: {
    fontFamily: 'Manrope_400Regular',
    fontSize: 12,
    color: '#64748B',
    lineHeight: 18,
  },
  // Step 2 DOB
  dobSelectorsRow: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 16,
  },
  dobCol: {
    flex: 1,
  },
  dobLabel: {
    fontFamily: 'Manrope_700Bold',
    fontSize: 11,
    color: '#64748B',
    marginBottom: 6,
    letterSpacing: 0.5,
  },
  dobInput: {
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    height: 50,
    textAlign: 'center',
    fontFamily: 'Manrope_600SemiBold',
    fontSize: 16,
    color: '#0F172A',
  },
  ageBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    gap: 8,
  },
  ageBadgeText: {
    fontFamily: 'Manrope_600SemiBold',
    fontSize: 13,
  },
  dobErrorText: {
    fontFamily: 'Manrope_500Medium',
    fontSize: 13,
    color: '#DC2626',
    textAlign: 'center',
    paddingVertical: 4,
  },
  privacyNoteBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EFF6FF',
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: '#DBEAFE',
    gap: 10,
  },
  privacyNoteText: {
    flex: 1,
    fontFamily: 'Manrope_400Regular',
    fontSize: 12,
    color: '#1E40AF',
    lineHeight: 17,
  },
  // Step 3 Gender
  genderOptionsList: {
    gap: 12,
  },
  genderCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    paddingVertical: 16,
    paddingHorizontal: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  genderCardSelected: {
    borderColor: '#0A84FF',
    backgroundColor: '#F0F7FF',
  },
  genderCardLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  radioOuter: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: '#CBD5E1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioOuterSelected: {
    borderColor: '#0A84FF',
  },
  radioInner: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#0A84FF',
  },
  genderLabel: {
    fontFamily: 'Manrope_600SemiBold',
    fontSize: 15,
    color: '#334155',
  },
  genderLabelSelected: {
    color: '#0A84FF',
  },
  customGenderContainer: {
    marginTop: 8,
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  customGenderLabel: {
    fontFamily: 'Manrope_600SemiBold',
    fontSize: 13,
    color: '#334155',
    marginBottom: 8,
  },
  customGenderInput: {
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    paddingHorizontal: 12,
    height: 46,
    fontFamily: 'Manrope_500Medium',
    fontSize: 14,
    color: '#0F172A',
  },
  // Step 4 City
  cityInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    paddingHorizontal: 12,
    height: 50,
    gap: 8,
  },
  cityInput: {
    flex: 1,
    fontFamily: 'Manrope_600SemiBold',
    fontSize: 15,
    color: '#0F172A',
  },
  sectionMiniLabel: {
    fontFamily: 'Manrope_700Bold',
    fontSize: 11,
    color: '#64748B',
    marginBottom: 10,
    letterSpacing: 0.5,
  },
  cityChipsWrapper: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  cityChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  cityChipSelected: {
    backgroundColor: '#0A84FF',
    borderColor: '#0A84FF',
  },
  cityChipText: {
    fontFamily: 'Manrope_600SemiBold',
    fontSize: 13,
    color: '#334155',
  },
  cityChipTextSelected: {
    color: '#FFFFFF',
  },
  // Step 5 Travel Profile
  styleGrid: {
    gap: 10,
  },
  styleCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  styleCardSelected: {
    borderColor: '#0A84FF',
    backgroundColor: '#F0F7FF',
  },
  styleCardTitle: {
    fontFamily: 'Manrope_700Bold',
    fontSize: 15,
    color: '#1E293B',
    marginTop: 6,
    marginBottom: 2,
  },
  styleCardTitleSelected: {
    color: '#0A84FF',
  },
  styleCardDesc: {
    fontFamily: 'Manrope_400Regular',
    fontSize: 12,
    color: '#64748B',
  },
  chipsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  interestChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  interestChipSelected: {
    backgroundColor: '#0A84FF',
    borderColor: '#0A84FF',
  },
  interestChipText: {
    fontFamily: 'Manrope_600SemiBold',
    fontSize: 12,
    color: '#334155',
  },
  interestChipTextSelected: {
    color: '#FFFFFF',
  },
  langChip: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  langChipSelected: {
    backgroundColor: '#0A84FF',
    borderColor: '#0A84FF',
  },
  langChipText: {
    fontFamily: 'Manrope_600SemiBold',
    fontSize: 12,
    color: '#334155',
  },
  langChipTextSelected: {
    color: '#FFFFFF',
  },
  bioCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  bioInput: {
    height: 70,
    fontFamily: 'Manrope_400Regular',
    fontSize: 14,
    color: '#0F172A',
    textAlignVertical: 'top',
  },
  bioCounter: {
    fontFamily: 'Manrope_500Medium',
    fontSize: 11,
    color: '#94A3B8',
    textAlign: 'right',
    marginTop: 4,
  },
  // Bottom Bar
  bottomBar: {
    paddingHorizontal: 22,
    paddingTop: 12,
    backgroundColor: '#F4F8FC',
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
  },
  primaryBtn: {
    height: 52,
    borderRadius: 26,
    backgroundColor: '#0A84FF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#0A84FF',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 10,
    elevation: 3,
  },
  primaryBtnDisabled: {
    backgroundColor: '#94A3B8',
    shadowOpacity: 0,
    elevation: 0,
  },
  primaryBtnText: {
    fontFamily: 'Manrope_700Bold',
    fontSize: 16,
    color: '#FFFFFF',
  },
});
