import React, { useState, useRef, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  Image,
  Animated,
  Modal,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import { COLORS, GRADIENTS, RADII, SHADOWS, FONTS, PALETTE } from '../../lib/theme';
import PrimaryButton from '../../components/ui/PrimaryButton';
import InputField from '../../components/ui/InputField';
import FilterChip from '../../components/ui/FilterChip';
import { useAuth } from '../../lib/authContext';

import { INDIAN_LANGUAGES } from '../../lib/indiaData';

const TRAVEL_STYLES = [
  { id: 'Adventure', icon: 'trail-sign-outline' },
  { id: 'Beach', icon: 'sunny-outline' },
  { id: 'Food', icon: 'restaurant-outline' },
  { id: 'Culture', icon: 'earth-outline' },
  { id: 'Nature', icon: 'leaf-outline' },
  { id: 'Photography', icon: 'camera-outline' },
  { id: 'Nightlife', icon: 'moon-outline' },
  { id: 'Luxury', icon: 'diamond-outline' },
  { id: 'Backpacking', icon: 'bag-outline' },
  { id: 'Wellness', icon: 'heart-outline' },
];

const GENDERS = ['Female', 'Male', 'Non-binary', 'Prefer not to say'];

// Indian languages — sourced from lib/indiaData.js
const POPULAR_LANGUAGES = INDIAN_LANGUAGES;

const NAME_REGEX = /^[\p{L}\s'-]+$/u;
const EMAIL_REGEX = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*\.[a-zA-Z]{2,}$/;

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const MONTH_NAMES_SHORT = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

function getDaysInMonth(year, month) {
  return new Date(year, month, 0).getDate();
}

function calculateAge(birthYear, birthMonth, birthDay, referenceDate = new Date()) {
  const currentYear = referenceDate.getFullYear();
  const currentMonth = referenceDate.getMonth() + 1;
  const currentDay = referenceDate.getDate();

  let age = currentYear - birthYear;
  if (currentMonth < birthMonth || (currentMonth === birthMonth && currentDay < birthDay)) {
    age--;
  }
  return age;
}

function formatDobDisplay(year, month, day) {
  if (!year || !month || !day) return '';
  const mName = MONTH_NAMES_SHORT[month - 1] || '';
  return `${day} ${mName} ${year}`;
}

const SAMPLE_AVATARS = [
  'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=500&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=500&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=500&auto=format&fit=crop&q=80',
  'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=500&auto=format&fit=crop&q=80',
];

export default function SignupScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { signup } = useAuth();

  const [step, setStep] = useState(1); // 1 to 5
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const today = useMemo(() => new Date(), []);
  const currentYear = today.getFullYear();
  const defaultYear = currentYear - 22;
  const defaultMonth = today.getMonth() + 1;
  const defaultDay = Math.min(today.getDate(), 28);

  const [dobString, setDobString] = useState('');
  const [calculatedAge, setCalculatedAge] = useState(null);
  const [dobYear, setDobYear] = useState(null);
  const [dobMonth, setDobMonth] = useState(null);
  const [dobDay, setDobDay] = useState(null);
  const [showDobModal, setShowDobModal] = useState(false);

  // Calendar navigation state
  const [viewYear, setViewYear] = useState(defaultYear);
  const [viewMonth, setViewMonth] = useState(defaultMonth - 1); // 0 to 11
  const [pickerMode, setPickerMode] = useState('calendar'); // 'calendar' | 'yearMonthPicker'

  // Selected date inside modal (temp)
  const [tempYear, setTempYear] = useState(defaultYear);
  const [tempMonth, setTempMonth] = useState(defaultMonth);
  const [tempDay, setTempDay] = useState(defaultDay);

  const availableYears = useMemo(() => {
    const years = [];
    for (let y = currentYear; y >= currentYear - 100; y--) {
      years.push(y);
    }
    return years;
  }, [currentYear]);

  const daysInMonth = useMemo(() => {
    return new Date(viewYear, viewMonth + 1, 0).getDate();
  }, [viewYear, viewMonth]);

  const firstDayIndex = useMemo(() => {
    return new Date(viewYear, viewMonth, 1).getDay();
  }, [viewYear, viewMonth]);

  const tempAge = useMemo(() => {
    return calculateAge(tempYear, tempMonth, tempDay, today);
  }, [tempYear, tempMonth, tempDay, today]);

  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      if (viewYear + 1 <= currentYear) {
        setViewMonth(0);
        setViewYear((y) => y + 1);
      }
    } else {
      if (viewYear < currentYear || viewMonth + 1 <= today.getMonth()) {
        setViewMonth((m) => m + 1);
      }
    }
  };

  const isNextMonthDisabled =
    viewYear >= currentYear && viewMonth >= today.getMonth();

  const isPrevMonthDisabled =
    viewYear <= currentYear - 100 && viewMonth === 0;

  const handleSelectCalendarDay = (dayNum) => {
    setTempYear(viewYear);
    setTempMonth(viewMonth + 1);
    setTempDay(dayNum);
  };

  const handleOpenDobModal = () => {
    if (dobYear && dobMonth && dobDay) {
      setViewYear(dobYear);
      setViewMonth(dobMonth - 1);
      setTempYear(dobYear);
      setTempMonth(dobMonth);
      setTempDay(dobDay);
    } else {
      setViewYear(defaultYear);
      setViewMonth(defaultMonth - 1);
      setTempYear(defaultYear);
      setTempMonth(defaultMonth);
      setTempDay(defaultDay);
    }
    setPickerMode('calendar');
    setShowDobModal(true);
    if (errorMsg === 'You must be 18 or older to join MaybeWe.' || errorMsg === 'Please select your date of birth.') {
      setErrorMsg('');
    }
  };

  const handleConfirmDob = () => {
    const formatted = `${tempYear}-${String(tempMonth).padStart(2, '0')}-${String(tempDay).padStart(2, '0')}`;
    const age = calculateAge(tempYear, tempMonth, tempDay, today);
    setDobYear(tempYear);
    setDobMonth(tempMonth);
    setDobDay(tempDay);
    setDobString(formatted);
    setCalculatedAge(age);
    setShowDobModal(false);

    if (age < 18) {
      setErrorMsg('You must be 18 or older to join MaybeWe.');
    } else {
      if (errorMsg === 'You must be 18 or older to join MaybeWe.' || errorMsg === 'Please select your date of birth.') {
        setErrorMsg('');
      }
    }
  };

  const [gender, setGender] = useState('Female');
  const [bio, setBio] = useState('');
  const [selectedStyles, setSelectedStyles] = useState(['Culture', 'Food']);
  const [selectedLanguages, setSelectedLanguages] = useState(['English']);
  const [avatarUri, setAvatarUri] = useState(SAMPLE_AVATARS[0]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleNameChange = (text) => {
    setName(text);
    if (errorMsg === 'Please enter a valid full name.') {
      setErrorMsg('');
    }
  };

  const handleEmailChange = (text) => {
    setEmail(text);
    if (errorMsg === 'Please enter a valid email address.') {
      setErrorMsg('');
    }
  };

  const handlePasswordChange = (text) => {
    setPassword(text);
    if (errorMsg === 'Passwords do not match. Please try again.' || errorMsg === 'Password must be at least 6 characters.') {
      setErrorMsg('');
    }
  };

  const handleConfirmPasswordChange = (text) => {
    setConfirmPassword(text);
    if (errorMsg === 'Passwords do not match. Please try again.') {
      setErrorMsg('');
    }
  };

  const progressAnim = useRef(new Animated.Value(0.2)).current;

  const updateProgress = (targetStep) => {
    Animated.timing(progressAnim, {
      toValue: targetStep / 5,
      duration: 300,
      useNativeDriver: false,
    }).start();
  };

  const toggleStyle = (styleId) => {
    if (selectedStyles.includes(styleId)) {
      setSelectedStyles(selectedStyles.filter((s) => s !== styleId));
    } else {
      setSelectedStyles([...selectedStyles, styleId]);
    }
  };

  const toggleLanguage = (lang) => {
    if (selectedLanguages.includes(lang)) {
      if (selectedLanguages.length > 1) {
        setSelectedLanguages(selectedLanguages.filter((l) => l !== lang));
      }
    } else {
      setSelectedLanguages([...selectedLanguages, lang]);
    }
  };

  const handlePickPhoto = async () => {
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        alert('Permission is needed to access your photo library.');
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
      });

      if (!result.canceled && result.assets[0]?.uri) {
        setAvatarUri(result.assets[0].uri);
      }
    } catch (err) {
      console.warn('Image picker error:', err);
    }
  };

  const handleNext = () => {
    setErrorMsg('');

    // Step 1 validation
    if (step === 1) {
      const trimmedName = name.trim();
      const letterCount = (trimmedName.match(/\p{L}/gu) || []).length;
      if (!trimmedName || letterCount < 2 || !NAME_REGEX.test(trimmedName)) {
        setErrorMsg('Please enter a valid full name.');
        return;
      }
      const trimmedEmail = email.trim();
      if (!trimmedEmail || !EMAIL_REGEX.test(trimmedEmail)) {
        setErrorMsg('Please enter a valid email address.');
        return;
      }
      if (!password || password.length < 6) {
        setErrorMsg('Password must be at least 6 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setErrorMsg('Passwords do not match. Please try again.');
        return;
      }
      if (!dobString || calculatedAge === null) {
        setErrorMsg('Please select your date of birth.');
        return;
      }
      if (calculatedAge < 18) {
        setErrorMsg('You must be 18 or older to join MaybeWe.');
        return;
      }
      setStep(2);
      updateProgress(2);
    }
    // Step 2 validation
    else if (step === 2) {
      if (!bio.trim()) {
        setErrorMsg('Please share a sentence or two about your travel rhythm.');
        return;
      }
      setStep(3);
      updateProgress(3);
    }
    // Step 3 validation
    else if (step === 3) {
      if (selectedStyles.length === 0) {
        setErrorMsg('Please select at least one travel style.');
        return;
      }
      setStep(4);
      updateProgress(4);
    }
    // Step 4 validation
    else if (step === 4) {
      if (selectedLanguages.length === 0) {
        setErrorMsg('Please select at least one language.');
        return;
      }
      setStep(5);
      updateProgress(5);
    }
    // Step 5: Final submission
    else if (step === 5) {
      handleSubmit();
    }
  };

  const handleBack = () => {
    if (showDobModal) {
      setShowDobModal(false);
      return;
    }
    if (step > 1) {
      const prev = step - 1;
      setStep(prev);
      updateProgress(prev);
    } else {
      if (typeof router.canGoBack === 'function' && router.canGoBack()) {
        router.back();
      } else {
        router.replace('/(auth)/welcome');
      }
    }
  };

  const handleSubmit = async () => {
    setLoading(true);
    setErrorMsg('');
    const normalizedEmail = email.trim().toLowerCase();
    console.log('[Signup] Submitting registration for:', normalizedEmail);
    const res = await signup({
      name: name.trim(),
      email: normalizedEmail,
      password,
      age: calculatedAge,
      dob: dobString,
      gender,
      bio: bio.trim(),
      travel_styles: selectedStyles,
      languages: selectedLanguages,
      avatar_url: avatarUri,
    });
    console.log('[Signup] handleSubmit result:', { success: res?.success, error: res?.error });
    setLoading(false);

    if (res.success) {
      router.push('/(auth)/guidelines');
    } else {
      setErrorMsg(res.error || 'Failed to create account. Please try again.');
    }
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      style={styles.container}
    >
      <View style={styles.innerWrapper}>
        {/* Top Header & Animated Progress Bar */}
        <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
          <TouchableOpacity
            onPress={handleBack}
            style={styles.backBtn}
            accessibilityLabel="Go back"
          >
            <Ionicons name="arrow-back" size={20} color="#171716" />
          </TouchableOpacity>

        <View style={styles.stepInfo}>
          <Text style={styles.stepCounterText}>STEP {step} OF 5</Text>
          <View style={styles.progressBarBg}>
            <Animated.View
              style={[
                styles.progressBarFill,
                {
                  width: progressAnim.interpolate({
                    inputRange: [0, 1],
                    outputRange: ['0%', '100%'],
                  }),
                },
              ]}
            />
          </View>
        </View>

        <View style={{ width: 40 }} />
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.scrollBody,
          { paddingBottom: insets.bottom + 28 },
        ]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* Step 1: What's your name & essentials */}
        {step === 1 && (
          <View style={styles.stepContainer}>
            <Text style={styles.stepTitle}>What's your name?</Text>
            <Text style={styles.stepSubtitle}>
              Let's create your traveler credentials. You must be 18+ to join our trusted community.
            </Text>

            <InputField
              label="Full Name"
              placeholder="e.g. Maya Lin"
              icon="person-outline"
              value={name}
              onChangeText={handleNameChange}
            />

            <InputField
              label="Email Address"
              placeholder="maya@traveler.io"
              icon="mail-outline"
              keyboardType="email-address"
              autoCapitalize="none"
              value={email}
              onChangeText={handleEmailChange}
            />

            <InputField
              label="Password"
              placeholder="At least 6 characters"
              icon="lock-closed-outline"
              secureTextEntry
              value={password}
              onChangeText={handlePasswordChange}
            />

            <InputField
              label="Confirm Password"
              placeholder="Re-enter your password"
              icon="lock-closed-outline"
              secureTextEntry
              value={confirmPassword}
              onChangeText={handleConfirmPasswordChange}
            />

            {/* Date of Birth Selector (18+) */}
            <View style={styles.dobContainer}>
              <Text style={styles.fieldLabel}>Date of Birth (18+)</Text>
              <TouchableOpacity
                onPress={handleOpenDobModal}
                style={[
                  styles.dobSelectorButton,
                  showDobModal && styles.dobSelectorButtonActive,
                  (errorMsg.includes('18') || errorMsg.includes('date of birth')) && styles.dobSelectorButtonError,
                ]}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel="Select Date of Birth"
              >
                <View style={styles.dobButtonLeft}>
                  <Ionicons
                    name="calendar-outline"
                    size={18}
                    color={showDobModal ? COLORS.primary : COLORS.textMuted}
                    style={styles.dobLeftIcon}
                  />
                  <View style={styles.dobTextColumn}>
                    <Text style={dobString ? styles.dobValueText : styles.dobPlaceholderText}>
                      {dobString ? formatDobDisplay(dobYear, dobMonth, dobDay) : 'Select date of birth'}
                    </Text>
                  </View>
                </View>
                <View style={styles.dobChevronWrap}>
                  <Ionicons name="chevron-forward" size={16} color={COLORS.textMuted} />
                </View>
              </TouchableOpacity>

              {/* Refined Eligibility Status Row */}
              {calculatedAge !== null ? (
                <View style={styles.dobStatusRow}>
                  {calculatedAge >= 18 ? (
                    <View style={styles.dobStatusPillSuccess}>
                      <Ionicons name="checkmark-circle" size={13} color="#059669" style={{ marginRight: 5 }} />
                      <Text style={styles.dobStatusTextSuccess}>
                        Age: {calculatedAge} • Verified 18+ for MaybeWe
                      </Text>
                    </View>
                  ) : (
                    <View style={styles.dobStatusPillError}>
                      <Ionicons name="alert-circle" size={13} color="#DC2626" style={{ marginRight: 5 }} />
                      <Text style={styles.dobStatusTextError}>
                        Age: {calculatedAge} • You must be 18 or older to join MaybeWe
                      </Text>
                    </View>
                  )}
                </View>
              ) : (
                <Text style={styles.dobHelperText}>
                  Safety requirement: MaybeWe matchmaking is exclusively 18+. Your birthdate is kept private.
                </Text>
              )}
            </View>

            {/* Premium Calendar Date of Birth Picker Modal */}
            <Modal
              visible={showDobModal}
              transparent
              animationType="fade"
              onRequestClose={() => setShowDobModal(false)}
            >
              <View style={styles.dobModalBackdrop}>
                <View style={styles.dobModalCard}>
                  {/* Top Header Row */}
                  <View style={styles.dobModalHeader}>
                    <View>
                      <Text style={styles.dobModalTitle}>Date of Birth</Text>
                      <Text style={styles.dobModalSubtitle}>Must be 18 or older to join</Text>
                    </View>
                    <TouchableOpacity
                      onPress={() => setShowDobModal(false)}
                      style={styles.dobCloseBtn}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      accessibilityLabel="Close"
                    >
                      <Ionicons name="close" size={20} color="#171817" />
                    </TouchableOpacity>
                  </View>

                  {/* Month & Year Navigation Bar */}
                  <View style={styles.calendarNavBar}>
                    <TouchableOpacity
                      onPress={handlePrevMonth}
                      disabled={isPrevMonthDisabled}
                      style={[styles.calendarNavBtn, isPrevMonthDisabled && styles.calendarNavBtnDisabled]}
                      activeOpacity={0.7}
                    >
                      <Ionicons name="chevron-back" size={18} color="#171817" />
                    </TouchableOpacity>

                    <TouchableOpacity
                      onPress={() => setPickerMode((m) => (m === 'calendar' ? 'yearMonthPicker' : 'calendar'))}
                      style={[
                        styles.calendarMonthYearBtn,
                        pickerMode === 'yearMonthPicker' && styles.calendarMonthYearBtnActive,
                      ]}
                      activeOpacity={0.8}
                    >
                      <Text style={styles.calendarMonthYearText}>
                        {MONTH_NAMES[viewMonth]} {viewYear}
                      </Text>
                      <Ionicons
                        name={pickerMode === 'yearMonthPicker' ? 'chevron-up' : 'chevron-down'}
                        size={14}
                        color="#171817"
                        style={{ marginLeft: 5 }}
                      />
                    </TouchableOpacity>

                    <TouchableOpacity
                      onPress={handleNextMonth}
                      disabled={isNextMonthDisabled}
                      style={[styles.calendarNavBtn, isNextMonthDisabled && styles.calendarNavBtnDisabled]}
                      activeOpacity={0.7}
                    >
                      <Ionicons name="chevron-forward" size={18} color="#171817" />
                    </TouchableOpacity>
                  </View>

                  {/* Body: Calendar Grid or Quick Year/Month Selector */}
                  {pickerMode === 'yearMonthPicker' ? (
                    <View style={styles.quickPickerBody}>
                      <View style={styles.quickPickerSection}>
                        <View style={styles.quickPickerSectionHeader}>
                          <Text style={styles.quickPickerHeading}>SELECT YEAR</Text>
                          <Text style={styles.quickPickerSubheading}>{viewYear}</Text>
                        </View>
                        <ScrollView
                          style={styles.yearScrollContainer}
                          contentContainerStyle={styles.yearGridContent}
                          showsVerticalScrollIndicator={true}
                          nestedScrollEnabled={true}
                          keyboardShouldPersistTaps="handled"
                        >
                          {availableYears.map((yr) => (
                            <TouchableOpacity
                              key={yr}
                              onPress={() => setViewYear(yr)}
                              style={[
                                styles.quickYearChip,
                                viewYear === yr && styles.quickYearChipActive,
                              ]}
                              activeOpacity={0.7}
                            >
                              <Text
                                style={[
                                  styles.quickYearText,
                                  viewYear === yr && styles.quickYearTextActive,
                                ]}
                              >
                                {yr}
                              </Text>
                            </TouchableOpacity>
                          ))}
                        </ScrollView>
                      </View>

                      <View style={[styles.quickPickerSection, { marginTop: 14 }]}>
                        <View style={styles.quickPickerSectionHeader}>
                          <Text style={styles.quickPickerHeading}>SELECT MONTH</Text>
                          <Text style={styles.quickPickerSubheading}>{MONTH_NAMES_SHORT[viewMonth]}</Text>
                        </View>
                        <View style={styles.quickMonthGrid}>
                          {MONTH_NAMES_SHORT.map((mStr, idx) => (
                            <TouchableOpacity
                              key={mStr}
                              onPress={() => {
                                setViewMonth(idx);
                                setPickerMode('calendar');
                              }}
                              style={[
                                styles.quickMonthCell,
                                viewMonth === idx && styles.quickMonthCellActive,
                              ]}
                              activeOpacity={0.7}
                            >
                              <Text
                                style={[
                                  styles.quickMonthText,
                                  viewMonth === idx && styles.quickMonthTextActive,
                                ]}
                              >
                                {mStr}
                              </Text>
                            </TouchableOpacity>
                          ))}
                        </View>
                      </View>
                    </View>
                  ) : (
                    <View style={styles.calendarGridContainer}>
                      {/* Weekday headers */}
                      <View style={styles.weekdaysRow}>
                        {WEEKDAYS.map((wd, i) => (
                          <View key={i} style={styles.weekdayHeaderCell}>
                            <Text style={styles.weekdayHeaderText}>{wd}</Text>
                          </View>
                        ))}
                      </View>

                      {/* Days Grid */}
                      <View style={styles.daysMatrix}>
                        {/* Leading empty filler cells */}
                        {Array.from({ length: firstDayIndex }).map((_, i) => (
                          <View key={'filler-' + i} style={styles.emptyDayCell} />
                        ))}

                        {/* Actual day cells */}
                        {Array.from({ length: daysInMonth }).map((_, i) => {
                          const dayNum = i + 1;
                          const isSelected =
                            tempYear === viewYear &&
                            tempMonth === (viewMonth + 1) &&
                            tempDay === dayNum;
                          const isFuture =
                            viewYear > currentYear ||
                            (viewYear === currentYear && (viewMonth + 1) > (today.getMonth() + 1)) ||
                            (viewYear === currentYear && (viewMonth + 1) === (today.getMonth() + 1) && dayNum > today.getDate());

                          return (
                            <TouchableOpacity
                              key={'day-' + dayNum}
                              onPress={() => handleSelectCalendarDay(dayNum)}
                              disabled={isFuture}
                              style={styles.dayCellTouchable}
                              activeOpacity={0.7}
                            >
                              <View
                                style={[
                                  styles.dayCellCircle,
                                  isSelected && styles.dayCellCircleSelected,
                                ]}
                              >
                                <Text
                                  style={[
                                    styles.dayCellText,
                                    isFuture && styles.dayCellTextDisabled,
                                    isSelected && styles.dayCellTextSelected,
                                  ]}
                                >
                                  {dayNum}
                                </Text>
                              </View>
                            </TouchableOpacity>
                          );
                        })}

                        {/* Trailing empty filler cells to complete the 7-column grid */}
                        {Array.from({ length: (7 - ((firstDayIndex + daysInMonth) % 7)) % 7 }).map((_, i) => (
                          <View key={'trailing-' + i} style={styles.emptyDayCell} />
                        ))}
                      </View>
                    </View>
                  )}

                                    {/* Selected Date Summary & Action Footer */}
                  <View style={styles.dobModalFooter}>
                    <View style={styles.dobFooterInfo}>
                      <Text style={styles.dobFooterDateLabel}>
                        {tempYear && tempMonth && tempDay
                          ? formatDobDisplay(tempYear, tempMonth, tempDay)
                          : 'Tap a day'}
                      </Text>
                      {tempYear && tempMonth && tempDay ? (
                        <View style={[styles.dobFooterAgePill, tempAge < 18 ? styles.dobFooterAgePillUnderage : styles.dobFooterAgePillValid]}>
                          <Text style={[styles.dobFooterAgeText, tempAge < 18 ? styles.dobFooterAgeTextUnderage : styles.dobFooterAgeTextValid]}>
                            {tempAge >= 18 ? ('Age: ' + tempAge + ' • Eligible') : ('Age: ' + tempAge + ' • Under 18')}
                          </Text>
                        </View>
                      ) : null}
                    </View>

                    <View style={styles.dobFooterActions}>
                      <TouchableOpacity
                        onPress={() => setShowDobModal(false)}
                        style={styles.dobFooterCancelBtn}
                      >
                        <Text style={styles.dobFooterCancelText}>Cancel</Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        onPress={handleConfirmDob}
                        style={styles.dobFooterConfirmBtn}
                        activeOpacity={0.85}
                      >
                        <Text style={styles.dobFooterConfirmText}>Confirm</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                </View>
              </View>
            </Modal>
          </View>
        )}

        {/* Step 2: Tell us about yourself */}
        {step === 2 && (
          <View style={styles.stepContainer}>
            <Text style={styles.stepTitle}>Tell us about yourself.</Text>
            <Text style={styles.stepSubtitle}>
              A thoughtful bio helps potential travel companions understand your rhythm and travel style.
            </Text>

            <Text style={styles.fieldLabel}>Gender Identity</Text>
            <View style={styles.chipRow}>
              {GENDERS.map((g) => (
                <FilterChip
                  key={g}
                  label={g}
                  selected={gender === g}
                  onPress={() => setGender(g)}
                />
              ))}
            </View>

            <InputField
              label="Your Travel Bio & Vibe"
              placeholder="e.g. Heading to Manali and Kasol for mountain treks, dhaba stops, and stargazing nights by a bonfire..."
              multiline
              numberOfLines={4}
              value={bio}
              onChangeText={setBio}
              maxLength={280}
              helperText="Share what kind of experiences you seek and what you appreciate in a travel companion."
              style={{ marginTop: 12 }}
            />
          </View>
        )}

        {/* Step 3: How do you travel? */}
        {step === 3 && (
          <View style={styles.stepContainer}>
            <Text style={styles.stepTitle}>How do you travel?</Text>
            <Text style={styles.stepSubtitle}>
              Select the travel styles and vibes that match your journey style.
            </Text>

            <View style={styles.chipRow}>
              {TRAVEL_STYLES.map((st) => (
                <FilterChip
                  key={st.id}
                  label={st.id}
                  selected={selectedStyles.includes(st.id)}
                  onPress={() => toggleStyle(st.id)}
                />
              ))}
            </View>
          </View>
        )}

        {/* Step 4: Which languages do you speak? */}
        {step === 4 && (
          <View style={styles.stepContainer}>
            <Text style={styles.stepTitle}>Which languages do you speak?</Text>
            <Text style={styles.stepSubtitle}>
              Select the languages you speak — this helps you find the right travel companion.
            </Text>

            <View style={styles.chipRow}>
              {POPULAR_LANGUAGES.map((lang) => (
                <FilterChip
                  key={lang}
                  label={lang}
                  selected={selectedLanguages.includes(lang)}
                  onPress={() => toggleLanguage(lang)}
                />
              ))}
            </View>
          </View>
        )}

        {/* Step 5: Let's build your travel profile */}
        {step === 5 && (
          <View style={styles.stepContainer}>
            <Text style={styles.stepTitle}>Let's build your travel profile.</Text>
            <Text style={styles.stepSubtitle}>
              Clear profile photography fosters confidence and trust with fellow travelers.
            </Text>

            <View style={styles.avatarPickerContainer}>
              <View style={styles.avatarGlowWrapper}>
                <Image source={{ uri: avatarUri }} style={styles.largeAvatar} />
              </View>

              <TouchableOpacity
                onPress={handlePickPhoto}
                style={styles.uploadBtn}
                activeOpacity={0.8}
              >
                <Ionicons name="camera" size={18} color="#0F172A" style={{ marginRight: 8 }} />
                <Text style={styles.uploadBtnText}>Upload from Photos</Text>
              </TouchableOpacity>
            </View>

            <Text style={styles.presetHeading}>Or pick a preset travel avatar:</Text>
            <View style={styles.presetRow}>
              {SAMPLE_AVATARS.map((uri, idx) => {
                const isSelected = avatarUri === uri;
                return (
                  <TouchableOpacity
                    key={idx}
                    onPress={() => setAvatarUri(uri)}
                    style={[
                      styles.presetThumbWrapper,
                      isSelected && styles.selectedPresetWrapper,
                    ]}
                    activeOpacity={0.8}
                  >
                    <Image source={{ uri }} style={styles.presetThumb} />
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        )}

        {/* Error message */}
        {errorMsg ? (
          <View style={styles.errorContainer}>
            <Ionicons name="alert-circle" size={16} color={COLORS.danger} style={{ marginRight: 8 }} />
            <Text style={styles.errorText}>{errorMsg}</Text>
          </View>
        ) : null}

        {/* Next / Submit CTA Button */}
        <PrimaryButton
          title={step === 5 ? 'Create Travel Profile' : 'Continue  →'}
          loading={loading}
          onPress={handleNext}
          size="lg"
          style={{ marginTop: 24 }}
        />
      </ScrollView>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F7F5F0',
  },
  innerWrapper: {
    flex: 1,
    width: '100%',
    maxWidth: 520,
    alignSelf: 'center',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 14,
    backgroundColor: 'transparent',
    borderBottomWidth: 1,
    borderBottomColor: '#D7D2C8',
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: RADII.full,
    backgroundColor: 'rgba(251, 250, 247, 0.90)',
    borderWidth: 1,
    borderColor: '#D7D2C8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepInfo: {
    alignItems: 'center',
  },
  stepCounterText: {
    fontFamily: FONTS.bold,
    fontSize: 10,
    fontWeight: '700',
    color: '#77766F',
    letterSpacing: 1.5,
    marginBottom: 6,
  },
  progressBarBg: {
    width: 140,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#E5D8C8',
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    backgroundColor: '#171817',
    borderRadius: 2,
  },
  scrollBody: {
    padding: 24,
  },
  stepContainer: {
    width: '100%',
    backgroundColor: 'rgba(251, 250, 247, 0.95)',
    borderRadius: RADII['2xl'],
    padding: 24,
    borderWidth: 1,
    borderColor: '#D7D2C8',
    ...Platform.select({
      web: {
        backdropFilter: 'blur(20px) saturate(180%)',
        boxShadow: '0 8px 24px -4px rgba(23, 24, 23, 0.06), inset 0 1px 0 rgba(255, 255, 255, 0.95)',
      },
      default: {},
    }),
  },
  stepTitle: {
    fontFamily: FONTS.extraBold,
    fontSize: 28,
    fontWeight: '800',
    color: '#171817',
    letterSpacing: -0.6,
    marginBottom: 8,
  },
  stepSubtitle: {
    fontFamily: FONTS.regular,
    fontSize: 14,
    color: '#45453F',
    lineHeight: 22,
    marginBottom: 26,
  },
  fieldLabel: {
    fontFamily: FONTS.semiBold,
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textSecondary,
    marginBottom: 7,
    letterSpacing: 0.2,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginBottom: 16,
  },
  avatarPickerContainer: {
    alignItems: 'center',
    marginVertical: 20,
  },
  avatarGlowWrapper: {
    padding: 4,
    borderRadius: 70,
    backgroundColor: '#F1F5F9',
    marginBottom: 18,
    ...SHADOWS.soft,
  },
  largeAvatar: {
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: COLORS.surfaceElevated,
    borderWidth: 3,
    borderColor: '#CBD5E1',
  },
  uploadBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.inputBg,
    borderWidth: 1,
    borderColor: COLORS.inputBorder,
    paddingVertical: 12,
    paddingHorizontal: 22,
    borderRadius: RADII.full,
  },
  uploadBtnText: {
    fontFamily: FONTS.bold,
    color: COLORS.textPrimary,
    fontSize: 14,
    fontWeight: '700',
  },
  presetHeading: {
    fontFamily: FONTS.semiBold,
    fontSize: 13,
    color: COLORS.textSecondary,
    textAlign: 'center',
    marginTop: 18,
    marginBottom: 12,
    fontWeight: '600',
  },
  presetRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 14,
  },
  presetThumbWrapper: {
    width: 58,
    height: 58,
    borderRadius: 29,
    padding: 2,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  selectedPresetWrapper: {
    borderColor: '#FFFFFF',
  },
  presetThumb: {
    width: '100%',
    height: '100%',
    borderRadius: 27,
  },
  errorContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 125, 138, 0.15)',
    borderWidth: 1,
    borderColor: 'rgba(255, 125, 138, 0.35)',
    padding: 12,
    borderRadius: RADII.md,
    marginTop: 16,
  },
  errorText: {
    fontFamily: FONTS.semiBold,
    color: COLORS.danger,
    fontSize: 13,
    fontWeight: '600',
    flex: 1,
  },
  dobContainer: {
    marginBottom: 14,
  },
  dobSelectorButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.inputBg,
    borderWidth: 1,
    borderColor: COLORS.inputBorder,
    borderRadius: RADII.lg,
    minHeight: 52,
    paddingHorizontal: 14,
    paddingVertical: 14,
  },
  dobSelectorButtonActive: {
    borderColor: COLORS.primary,
    borderWidth: 1.5,
  },
  dobSelectorButtonError: {
    borderColor: COLORS.danger,
  },
  dobButtonLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  dobLeftIcon: {
    marginRight: 10,
  },
  dobTextColumn: {
    flex: 1,
  },
  dobValueText: {
    fontFamily: FONTS.regular,
    fontSize: 15,
    color: COLORS.textPrimary,
  },
  dobPlaceholderText: {
    fontFamily: FONTS.regular,
    fontSize: 15,
    color: COLORS.textMuted,
  },
  dobChevronWrap: {
    marginLeft: 10,
  },
  dobStatusRow: {
    marginTop: 7,
    marginLeft: 2,
  },
  dobStatusPillSuccess: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(5, 150, 105, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(5, 150, 105, 0.22)',
    paddingVertical: 3,
    paddingHorizontal: 8,
    borderRadius: RADII.full,
  },
  dobStatusTextSuccess: {
    fontFamily: FONTS.semiBold,
    fontSize: 12,
    fontWeight: '600',
    color: '#059669',
  },
  dobStatusPillError: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(220, 38, 38, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(220, 38, 38, 0.22)',
    paddingVertical: 3,
    paddingHorizontal: 8,
    borderRadius: RADII.full,
  },
  dobStatusTextError: {
    fontFamily: FONTS.semiBold,
    fontSize: 12,
    fontWeight: '600',
    color: '#DC2626',
  },
  dobHelperText: {
    fontFamily: FONTS.regular,
    fontSize: 12,
    color: '#8A8984',
    marginTop: 6,
    marginLeft: 4,
    lineHeight: 17,
  },
  // Calendar Modal Styles
  dobModalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(23, 24, 23, 0.45)', // Warm charcoal overlay matching MaybeWe theme
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
    ...Platform.select({
      web: {
        backdropFilter: 'blur(6px)',
      },
      default: {},
    }),
  },
  dobModalCard: {
    width: '100%',
    maxWidth: 350,
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#EDE5DA',
    overflow: 'hidden',
    ...SHADOWS.card,
  },
  dobModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F5EEE5',
  },
  dobModalTitle: {
    fontFamily: FONTS.bold,
    fontSize: 16,
    fontWeight: '700',
    color: '#171817',
    letterSpacing: -0.2,
  },
  dobModalSubtitle: {
    fontFamily: FONTS.regular,
    fontSize: 12,
    color: '#77766F',
    marginTop: 2,
  },
  dobCloseBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#FBF8F3',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#EDE5DA',
  },
  calendarNavBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F5EEE5',
  },
  calendarNavBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#FBF8F3',
    borderWidth: 1,
    borderColor: '#EDE5DA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  calendarNavBtnDisabled: {
    opacity: 0.25,
  },
  calendarMonthYearBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FBF8F3',
    paddingVertical: 6,
    paddingHorizontal: 14,
    borderRadius: RADII.full,
    borderWidth: 1,
    borderColor: '#EDE5DA',
  },
  calendarMonthYearBtnActive: {
    backgroundColor: '#E7D3B5',
    borderColor: '#D9C8B2',
  },
  calendarMonthYearText: {
    fontFamily: FONTS.bold,
    fontSize: 13,
    fontWeight: '700',
    color: '#171817',
  },
  quickPickerBody: {
    padding: 16,
  },
  quickPickerSection: {
    width: '100%',
  },
  quickPickerSectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  quickPickerHeading: {
    fontFamily: FONTS.bold,
    fontSize: 11,
    fontWeight: '700',
    color: '#8A8984',
    letterSpacing: 0.8,
  },
  quickPickerSubheading: {
    fontFamily: FONTS.bold,
    fontSize: 12,
    fontWeight: '700',
    color: '#171817',
  },
  yearScrollContainer: {
    height: 140,
    width: '100%',
    ...Platform.select({
      web: {
        overflowY: 'auto',
      },
      default: {},
    }),
  },
  yearGridContent: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    paddingRight: 4,
    paddingBottom: 4,
  },
  quickYearChip: {
    width: '23.5%',
    paddingVertical: 7,
    borderRadius: RADII.sm,
    borderWidth: 1,
    borderColor: '#EDE5DA',
    backgroundColor: '#FBF8F3',
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickYearChipActive: {
    backgroundColor: '#171817',
    borderColor: '#171817',
  },
  quickYearText: {
    fontFamily: FONTS.semiBold,
    fontSize: 13,
    fontWeight: '600',
    color: '#171817',
  },
  quickYearTextActive: {
    fontFamily: FONTS.bold,
    color: '#FFFFFF',
  },
  quickMonthGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  quickMonthCell: {
    width: '23.5%',
    paddingVertical: 8,
    borderRadius: RADII.sm,
    borderWidth: 1,
    borderColor: '#EDE5DA',
    backgroundColor: '#FBF8F3',
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickMonthCellActive: {
    backgroundColor: '#171817',
    borderColor: '#171817',
  },
  quickMonthText: {
    fontFamily: FONTS.semiBold,
    fontSize: 13,
    fontWeight: '600',
    color: '#171817',
  },
  quickMonthTextActive: {
    fontFamily: FONTS.bold,
    color: '#FFFFFF',
  },
  calendarGridContainer: {
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  weekdaysRow: {
    flexDirection: 'row',
    width: '100%',
    marginBottom: 6,
  },
  weekdayHeaderCell: {
    width: '14.2857%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  weekdayHeaderText: {
    fontFamily: FONTS.semiBold,
    fontSize: 11,
    color: '#8A8984',
    textAlign: 'center',
  },
  daysMatrix: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    width: '100%',
    justifyContent: 'flex-start',
  },
  emptyDayCell: {
    width: '14.2857%',
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayCellTouchable: {
    width: '14.2857%',
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 1,
  },
  dayCellCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dayCellCircleSelected: {
    backgroundColor: '#171817',
  },
  dayCellText: {
    fontFamily: FONTS.medium,
    fontSize: 13,
    fontWeight: '500',
    color: '#171817',
  },
  dayCellTextDisabled: {
    color: '#D7D2C8',
    opacity: 0.35,
  },
  dayCellTextSelected: {
    fontFamily: FONTS.bold,
    color: '#FFFFFF',
    fontWeight: '700',
  },
  dobModalFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: '#F5EEE5',
    backgroundColor: '#FBF8F3',
  },
  dobFooterInfo: {
    flex: 1,
    marginRight: 8,
  },
  dobFooterDateLabel: {
    fontFamily: FONTS.bold,
    fontSize: 13,
    fontWeight: '700',
    color: '#171817',
  },
  dobFooterAgePill: {
    alignSelf: 'flex-start',
    marginTop: 2,
    paddingVertical: 1,
    paddingHorizontal: 6,
    borderRadius: RADII.xs,
  },
  dobFooterAgePillValid: {
    backgroundColor: 'rgba(5, 150, 105, 0.10)',
  },
  dobFooterAgePillUnderage: {
    backgroundColor: 'rgba(220, 38, 38, 0.10)',
  },
  dobFooterAgeText: {
    fontFamily: FONTS.semiBold,
    fontSize: 11,
    fontWeight: '600',
  },
  dobFooterAgeTextValid: {
    color: '#059669',
  },
  dobFooterAgeTextUnderage: {
    color: '#DC2626',
  },
  dobFooterActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  dobFooterCancelBtn: {
    paddingVertical: 7,
    paddingHorizontal: 10,
  },
  dobFooterCancelText: {
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: '#77766F',
  },
  dobFooterConfirmBtn: {
    backgroundColor: '#171817',
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: RADII.full,
  },
  dobFooterConfirmText: {
    fontFamily: FONTS.bold,
    fontSize: 13,
    color: '#FBFAF7',
    fontWeight: '700',
  },
});
