// ============================================================================
// MAYBEWE IDENTITY VERIFICATION (app/(auth)/verification.jsx)
// Minimal, clean, modern mobile-first screen matching MaybeWe visual language
// Responsive across Android, iOS, and Web with zero horizontal overflow
// ============================================================================

import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Image,
  ScrollView,
  ActivityIndicator,
  Platform,
  Alert,
  Linking,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import { FONTS } from '../../lib/theme';
import TrustBadge from '../../components/ui/TrustBadge';
import { useAuth } from '../../lib/authContext';
import InputField from '../../components/ui/InputField';
import { diagnoseWebCameraError, checkIsSecureContext } from '../../lib/faceVerification';
import MaybeWeBrandLogo from '../../components/ui/MaybeWeBrandLogo';

// Verification State Machine:
// 'NOT_STARTED' | 'CAPTURED' | 'IN_PROGRESS' | 'VERIFIED' | 'FAILED' | 'PENDING'

export default function VerificationScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { session, user, profile, submitVerification, checkVerificationStatus, updateProfile } = useAuth();

  const [selfieUri, setSelfieUri] = useState(null);
  const [verificationState, setVerificationState] = useState('NOT_STARTED');
  const [failureReason, setFailureReason] = useState('');
  const [isChecking, setIsChecking] = useState(false);
  const [statusFeedback, setStatusFeedback] = useState('');
  const [isWebCameraActive, setIsWebCameraActive] = useState(false);
  const webStreamRef = React.useRef(null);

  // Diagnostic logging on mount
  useEffect(() => {
    console.log('[VerificationScreen] mount state:', {
      hasSession: Boolean(session),
      userId: session?.user?.id || user?.id || profile?.id || 'NONE',
      profileStatus: profile?.verification_status || 'not_started',
    });
  }, [session, user, profile]);

  // Profile repair state for accounts missing public.users
  const [repairName, setRepairName] = useState(
    profile?.name && profile.name !== 'Traveler' && !profile.name.includes('@') ? profile.name : ''
  );
  const [repairAge, setRepairAge] = useState(profile?.age ? String(profile.age) : '');
  const [isRepairing, setIsRepairing] = useState(false);
  const [repairError, setRepairError] = useState('');
  const [repairSuccess, setRepairSuccess] = useState('');

  useEffect(() => {
    if (profile?.needsProfileRepair) {
      if (!repairName && profile.name && profile.name !== 'Traveler' && !profile.name.includes('@')) {
        setRepairName(profile.name);
      }
      if (!repairAge && profile.age && profile.age >= 18) {
        setRepairAge(String(profile.age));
      }
    }
  }, [profile?.needsProfileRepair, profile?.name, profile?.age]);

  // Sync with user's stored status on mount
  useEffect(() => {
    if (profile?.verification_status === 'verified') {
      setVerificationState('VERIFIED');
    } else if (profile?.verification_status === 'pending') {
      setVerificationState('PENDING');
    } else if (profile?.verification_status === 'failed' || profile?.verification_status === 'rejected') {
      setVerificationState('FAILED');
      if (profile?.verification_rejection_reason) {
        setFailureReason(profile.verification_rejection_reason);
      }
    } else {
      setVerificationState('NOT_STARTED');
    }
  }, [profile?.verification_status, profile?.verification_rejection_reason]);

  // Cleanup webcam stream tracks on component unmount
  useEffect(() => {
    return () => {
      if (webStreamRef.current) {
        try {
          webStreamRef.current.getTracks().forEach((t) => t.stop());
        } catch {}
        webStreamRef.current = null;
      }
    };
  }, []);

  const handleWebSnapshot = () => {
    try {
      const stream = webStreamRef.current;
      if (!stream) return;
      const video = typeof document !== 'undefined' ? document.getElementById('maybewe-web-webcam-feed') : null;
      if (!video || video.readyState < 2 || !video.videoWidth || !video.videoHeight) {
        Alert.alert(
          'Camera Initializing',
          'The camera stream is still initializing. Please wait a moment for the video feed to appear before taking your photo.'
        );
        return;
      }

      const width = video.videoWidth;
      const height = video.videoHeight;
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      ctx.translate(width, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(video, 0, 0, width, height);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.85);

      if (!dataUrl || dataUrl === 'data:,' || dataUrl.length < 100) {
        Alert.alert('Capture Error', 'Could not generate photo from camera. Please ensure camera lens is uncovered and try again.');
        return;
      }

      stream.getTracks().forEach((t) => t.stop());
      webStreamRef.current = null;
      setIsWebCameraActive(false);

      setSelfieUri(dataUrl);
      setVerificationState('CAPTURED');
    } catch (snapErr) {
      console.warn('Web snapshot error:', snapErr);
      Alert.alert('Capture Error', 'Could not capture photo from webcam stream. Please retry.');
    }
  };

  const handleWebCancel = () => {
    if (webStreamRef.current) {
      webStreamRef.current.getTracks().forEach((t) => t.stop());
      webStreamRef.current = null;
    }
    setIsWebCameraActive(false);
  };

  const handleCaptureSelfie = async () => {
    try {
      if (Platform.OS === 'web') {
        const isSecure = checkIsSecureContext(typeof window !== 'undefined' ? window : null);
        if (!isSecure) {
          const diag = diagnoseWebCameraError(null, { isSecureContext: false });
          Alert.alert(diag.title, diag.message);
          return;
        }

        if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
          Alert.alert(
            'Camera Not Supported',
            'Live camera streaming is not supported in this browser. Please use a modern browser (such as Chrome, Safari, Firefox, or Edge) or verify on your mobile device.'
          );
          return;
        }

        try {
          let stream = null;
          try {
            stream = await navigator.mediaDevices.getUserMedia({
              video: {
                facingMode: 'user',
                width: { ideal: 1280, min: 640 },
                height: { ideal: 720, min: 480 },
              },
              audio: false,
            });
          } catch (constraintErr) {
            if (constraintErr.name === 'OverconstrainedError' || constraintErr.name === 'ConstraintNotSatisfiedError') {
              console.log('[Verification] Retrying getUserMedia with standard video constraints...');
              stream = await navigator.mediaDevices.getUserMedia({
                video: true,
                audio: false,
              });
            } else {
              throw constraintErr;
            }
          }

          webStreamRef.current = stream;
          setIsWebCameraActive(true);
        } catch (camErr) {
          console.warn('Web webcam error:', camErr);
          const diag = diagnoseWebCameraError(camErr, { isSecureContext: isSecure });
          Alert.alert(diag.title, diag.message);
        }
        return;
      }

      // Native (Android / iOS): Live front camera only
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        Alert.alert(
          'Camera Permission Required',
          'Live camera access is mandatory to take your identity verification selfie. Photo uploads from your gallery are not permitted. Please enable camera access in your settings.',
          [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Open Settings', onPress: () => Linking.openSettings() },
          ]
        );
        return;
      }

      const result = await ImagePicker.launchCameraAsync({
        cameraType: ImagePicker.CameraType.front,
        allowsEditing: false,
        quality: 0.85,
      });

      if (!result.canceled && result.assets?.[0]?.uri) {
        setSelfieUri(result.assets[0].uri);
        setVerificationState('CAPTURED');
      }
    } catch (err) {
      console.warn('Camera capture error:', err);
      Alert.alert('Camera Error', 'Could not open camera. Please check your device settings and try again.');
    }
  };

  const handleSubmit = async () => {
    if (verificationState === 'IN_PROGRESS') return;
    if (!selfieUri) {
      Alert.alert('Selfie Required', 'Please take a live front-camera selfie before submitting.');
      return;
    }
    setVerificationState('IN_PROGRESS');

    try {
      const res = await submitVerification(selfieUri);
      if (res?.success) {
        if (res?.status === 'verified') {
          setVerificationState('VERIFIED');
        } else {
          setVerificationState('PENDING');
        }
      } else {
        setFailureReason(res?.error || 'Verification upload failed. Please try again.');
        setVerificationState('FAILED');
      }
    } catch (err) {
      setFailureReason('Verification service unavailable. Please retry.');
      setVerificationState('FAILED');
    }
  };

  const handleRetry = () => {
    setSelfieUri(null);
    setFailureReason('');
    setVerificationState('NOT_STARTED');
  };

  const handleCheckPendingStatus = async () => {
    if (isChecking) return;
    setIsChecking(true);
    setStatusFeedback('');
    try {
      if (checkVerificationStatus) {
        const res = await checkVerificationStatus();
        if (res?.status === 'verified') {
          setVerificationState('VERIFIED');
        } else if (res?.status === 'failed' || res?.status === 'rejected') {
          setFailureReason(res.rejectionReason || res.error || 'Verification was not approved by reviewers. Please retry.');
          setVerificationState('FAILED');
        } else {
          setStatusFeedback('Status checked: Your verification selfie is actively under review by our safety moderators. Please check back shortly.');
        }
      }
    } catch (err) {
      console.warn('Error checking pending verification status:', err);
      setStatusFeedback('Unable to refresh verification status. Please check your connection and retry.');
    } finally {
      setIsChecking(false);
    }
  };

  const handleSaveProfileDetails = async () => {
    if (!repairName.trim()) {
      setRepairError('Please enter your full name.');
      return;
    }
    const ageNum = parseInt(repairAge, 10);
    if (isNaN(ageNum) || ageNum < 18) {
      setRepairError('You must be at least 18 years old to join MaybeWe.');
      return;
    }
    setIsRepairing(true);
    setRepairError('');
    setRepairSuccess('');
    try {
      const res = await updateProfile({
        name: repairName.trim(),
        age: ageNum,
      });
      if (res?.success) {
        setRepairSuccess('Profile details saved! Your traveler profile is created and verification remains under review.');
      } else {
        setRepairError(res?.error || 'Failed to save profile details. Please retry.');
      }
    } catch (err) {
      setRepairError(err.message || 'An error occurred while saving profile.');
    } finally {
      setIsRepairing(false);
    }
  };

  const handleFinish = () => {
    if (verificationState === 'VERIFIED') {
      router.replace('/(tabs)');
    }
  };

  const handleBack = () => {
    if (typeof router.canGoBack === 'function' && router.canGoBack()) {
      router.back();
    } else {
      router.replace('/(tabs)/profile');
    }
  };

  const renderProfileRepairBox = () => {
    if (!profile?.needsProfileRepair && !repairSuccess) return null;

    return (
      <View style={styles.repairBox}>
        <View style={styles.repairHeader}>
          <Ionicons name="person-circle-outline" size={22} color="#0A84FF" style={{ marginRight: 8 }} />
          <Text style={styles.repairTitle}>Complete Profile Details</Text>
        </View>
        <Text style={styles.repairSubtitle}>
          Your verification selfie is on file and pending review, but your authentic name and age (18+) are required to complete your traveler profile.
        </Text>

        {repairError ? (
          <View style={styles.repairErrorBox}>
            <Ionicons name="alert-circle" size={16} color="#DC2626" style={{ marginRight: 6 }} />
            <Text style={styles.repairErrorText}>{repairError}</Text>
          </View>
        ) : null}

        {repairSuccess ? (
          <View style={styles.repairSuccessBox}>
            <Ionicons name="checkmark-circle" size={16} color="#10B981" style={{ marginRight: 6 }} />
            <Text style={styles.repairSuccessText}>{repairSuccess}</Text>
          </View>
        ) : (
          <>
            <InputField
              label="Full Name"
              placeholder="Enter your full name"
              icon="person-outline"
              value={repairName}
              onChangeText={(t) => {
                setRepairName(t);
                if (repairError) setRepairError('');
              }}
              autoCapitalize="words"
            />

            <InputField
              label="Age (Must be 18+)"
              placeholder="e.g. 24"
              icon="calendar-outline"
              value={repairAge}
              onChangeText={(t) => {
                setRepairAge(t);
                if (repairError) setRepairError('');
              }}
              keyboardType="number-pad"
              maxLength={3}
            />

            <TouchableOpacity
              onPress={handleSaveProfileDetails}
              style={[styles.primaryActionBtn, isRepairing && { opacity: 0.7 }]}
              disabled={isRepairing}
              activeOpacity={0.88}
            >
              {isRepairing ? (
                <ActivityIndicator size="small" color="#FFFFFF" style={{ marginRight: 8 }} />
              ) : (
                <Ionicons name="save-outline" size={18} color="#FFFFFF" style={{ marginRight: 8 }} />
              )}
              <Text style={styles.primaryActionBtnText}>
                {isRepairing ? 'Saving Profile...' : 'Save Profile Details'}
              </Text>
            </TouchableOpacity>
          </>
        )}
      </View>
    );
  };

  return (
    <View style={styles.root}>
      <StatusBar style="dark" />

      {/* Top Header Bar */}
      <View
        style={[
          styles.topBar,
          { paddingTop: Math.max(insets.top, 16) + 6 },
        ]}
      >
        <TouchableOpacity
          onPress={handleBack}
          style={styles.backButton}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel="Back"
        >
          <Ionicons name="chevron-back" size={20} color="#0F172A" />
        </TouchableOpacity>

        <View style={styles.logoWrapper}>
          <MaybeWeBrandLogo width={120} height={34} />
        </View>

        <View style={styles.topBarSpacer} />
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Math.max(insets.bottom, 16) + 24 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.contentContainer}>
          {/* Main Headings */}
          <View style={styles.headerSection}>
            <Text style={styles.headingText}>Verify your identity</Text>
            <Text style={styles.subtitleText}>
              A quick selfie helps us build a safer community for travelers.
            </Text>
          </View>

          {/* Unauthenticated Preview Notice */}
          {!session?.user && !profile?.id && (
            <View style={styles.unauthBanner}>
              <Ionicons name="information-circle-outline" size={20} color="#D97706" style={{ marginRight: 10, marginTop: 2 }} />
              <View style={{ flex: 1 }}>
                <Text style={styles.unauthTitle}>Not Signed In</Text>
                <Text style={styles.unauthText}>
                  You are previewing this screen without an active user session. Please sign in or create an account to submit your real selfie verification.
                </Text>
                <TouchableOpacity
                  onPress={() => router.push('/(auth)/login')}
                  style={styles.unauthLoginBtn}
                  activeOpacity={0.8}
                >
                  <Text style={styles.unauthLoginBtnText}>Go to Sign In</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}

          {/* STATE 1 & 2: NOT_STARTED or CAPTURED */}
          {(verificationState === 'NOT_STARTED' || verificationState === 'CAPTURED') && (
            <View style={styles.card}>
              {isWebCameraActive && Platform.OS === 'web' ? (
                <View style={styles.webCameraBox}>
                  <div style={{ position: 'relative', width: '100%', maxWidth: 300, height: 300, borderRadius: 16, overflow: 'hidden', backgroundColor: '#000', margin: '0 auto' }}>
                    <video
                      id="maybewe-web-webcam-feed"
                      ref={(el) => {
                        if (el && webStreamRef.current && el.srcObject !== webStreamRef.current) {
                          el.srcObject = webStreamRef.current;
                          el.play().catch(() => {});
                        }
                      }}
                      autoPlay
                      playsInline
                      muted
                      style={{ width: '100%', height: '100%', objectFit: 'cover', transform: 'scaleX(-1)' }}
                    />
                    <div style={{ position: 'absolute', top: '10%', left: '15%', right: '15%', bottom: '10%', border: '2px dashed rgba(255,255,255,0.8)', borderRadius: '50%', pointerEvents: 'none' }} />
                  </div>
                  <View style={styles.webCameraActions}>
                    <TouchableOpacity
                      onPress={handleWebCancel}
                      style={styles.webCancelBtn}
                      activeOpacity={0.8}
                    >
                      <Text style={styles.webCancelBtnText}>Cancel</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={handleWebSnapshot}
                      style={styles.webSnapBtn}
                      activeOpacity={0.8}
                    >
                      <Ionicons name="camera" size={18} color="#FFFFFF" style={{ marginRight: 6 }} />
                      <Text style={styles.webSnapBtnText}>Take Photo</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ) : selfieUri ? (
                <View style={styles.previewContainer}>
                  <Image source={{ uri: selfieUri }} style={styles.selfiePreview} />
                  <TouchableOpacity
                    onPress={handleCaptureSelfie}
                    style={styles.retakeBtn}
                    activeOpacity={0.7}
                    accessibilityRole="button"
                    accessibilityLabel="Retake Photo"
                  >
                    <Ionicons name="refresh" size={15} color="#0A84FF" style={{ marginRight: 6 }} />
                    <Text style={styles.retakeBtnText}>Retake Photo</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.primaryActionBtn}
                    onPress={handleSubmit}
                    activeOpacity={0.88}
                    accessibilityRole="button"
                    accessibilityLabel="Submit Verification"
                  >
                    <View style={styles.btnRow}>
                      <Text style={styles.primaryActionBtnText}>Submit Verification</Text>
                      <Ionicons name="arrow-forward" size={17} color="#FFFFFF" style={{ marginLeft: 8 }} />
                    </View>
                  </TouchableOpacity>
                </View>
              ) : (
                <View style={styles.selfieCaptureSection}>
                  {/* Clean Camera Icon in Soft Blue Circle */}
                  <View style={styles.cameraIconCircle}>
                    <Ionicons name="camera-outline" size={26} color="#0A84FF" />
                  </View>

                  <Text style={styles.captureHeading}>Take a quick selfie</Text>

                  {/* 3 Concise Tips */}
                  <View style={styles.tipsContainer}>
                    <View style={styles.tipRow}>
                      <Ionicons name="checkmark-circle-outline" size={16} color="#0A84FF" style={styles.tipIcon} />
                      <Text style={styles.tipText}>Face the camera in good lighting.</Text>
                    </View>
                    <View style={styles.tipRow}>
                      <Ionicons name="checkmark-circle-outline" size={16} color="#0A84FF" style={styles.tipIcon} />
                      <Text style={styles.tipText}>Keep your face clearly visible.</Text>
                    </View>
                    <View style={styles.tipRow}>
                      <Ionicons name="checkmark-circle-outline" size={16} color="#0A84FF" style={styles.tipIcon} />
                      <Text style={styles.tipText}>Remove sunglasses or face coverings.</Text>
                    </View>
                  </View>

                  {/* Full-Width MaybeWe Blue Take Selfie Button */}
                  <TouchableOpacity
                    style={styles.primaryActionBtn}
                    onPress={handleCaptureSelfie}
                    activeOpacity={0.88}
                    accessibilityRole="button"
                    accessibilityLabel="Take Selfie"
                  >
                    <View style={styles.btnRow}>
                      <Ionicons name="camera" size={18} color="#FFFFFF" style={{ marginRight: 8 }} />
                      <Text style={styles.primaryActionBtnText}>Take Selfie</Text>
                    </View>
                  </TouchableOpacity>
                </View>
              )}

              {/* Insecure context warning for web */}
              {Platform.OS === 'web' && typeof window !== 'undefined' && !checkIsSecureContext() && (
                <View style={[styles.noticeBox, { backgroundColor: '#FEE2E2', borderColor: '#FCA5A5', marginTop: 12 }]}>
                  <Ionicons name="warning-outline" size={16} color="#DC2626" style={{ marginRight: 8 }} />
                  <Text style={[styles.noticeText, { color: '#B91C1C' }]}>
                    HTTPS Connection Required: Browser webcam streaming is disabled on unencrypted connections. Please access MaybeWe over HTTPS or verify on your mobile phone.
                  </Text>
                </View>
              )}

              {/* Understated Privacy Reassurance */}
              <View style={styles.privacyReassuranceRow}>
                <Ionicons name="lock-closed-outline" size={14} color="#64748B" style={{ marginRight: 6 }} />
                <Text style={styles.privacyReassuranceText}>
                  Your selfie is used for identity verification and community safety.
                </Text>
              </View>
            </View>
          )}

          {/* STATE 3: IN_PROGRESS */}
          {verificationState === 'IN_PROGRESS' && (
            <View style={[styles.card, styles.submittedCard]}>
              <View style={styles.spinnerCircle}>
                <ActivityIndicator size="large" color="#0A84FF" />
              </View>
              <Text style={styles.submittedTitle}>Verifying Your Selfie</Text>
              <Text style={styles.submittedSubtitle}>
                Checking facial lighting, front camera framing, and real-person liveness...
              </Text>
              <View style={styles.progressStepsBox}>
                <Text style={styles.progressStepLine}>✓ Selfie captured</Text>
                <Text style={styles.progressStepLineActive}>⏳ Processing safety verification...</Text>
                <Text style={styles.progressStepLineMuted}>• Unlocking MaybeWe application</Text>
              </View>
            </View>
          )}

          {/* STATE 4: VERIFIED */}
          {verificationState === 'VERIFIED' && (
            <View style={[styles.card, styles.submittedCard]}>
              <View style={styles.statusIconWrap}>
                <Ionicons name="checkmark-done-circle" size={54} color="#10B981" />
              </View>
              <Text style={styles.submittedTitle}>Verification Successful</Text>
              <Text style={styles.submittedSubtitle}>
                Your identity has been verified. Welcome to the MaybeWe community!
              </Text>

              <View style={styles.badgeWrapper}>
                <TrustBadge verificationStatus="verified" score={5.0} variant="full" />
              </View>

              <View style={styles.verifiedBenefitsBox}>
                <Ionicons name="shield-checkmark" size={18} color="#10B981" style={{ marginRight: 8 }} />
                <Text style={styles.verifiedBenefitsText}>
                  Full Verified status active: You can now chat, match, and coordinate journeys securely.
                </Text>
              </View>

              <TouchableOpacity
                style={[styles.primaryActionBtn, { marginTop: 20 }]}
                onPress={handleFinish}
                activeOpacity={0.88}
                accessibilityRole="button"
                accessibilityLabel="Continue to Explore"
              >
                <View style={styles.btnRow}>
                  <Text style={styles.primaryActionBtnText}>Continue to Explore</Text>
                  <Ionicons name="arrow-forward" size={17} color="#FFFFFF" style={{ marginLeft: 8 }} />
                </View>
              </TouchableOpacity>
            </View>
          )}

          {/* STATE 5: FAILED / REJECTED */}
          {verificationState === 'FAILED' && (
            <View style={[styles.card, styles.submittedCard]}>
              <View style={styles.statusIconWrap}>
                <Ionicons name="alert-circle" size={54} color="#EF4444" />
              </View>
              <Text style={styles.submittedTitle}>Verification Unsuccessful</Text>
              <Text style={styles.submittedSubtitle}>
                {failureReason || "We couldn't clearly verify your face. Please ensure you are in good lighting and look directly at the front camera without obstruction."}
              </Text>

              <View style={styles.failedNoticeBox}>
                <Ionicons name="information-circle-outline" size={18} color="#EF4444" style={{ marginRight: 8 }} />
                <Text style={styles.failedNoticeText}>
                  Verification is required to enter MaybeWe. Please retake your selfie following the guidance.
                </Text>
              </View>

              <TouchableOpacity
                style={[styles.primaryActionBtn, { marginTop: 20 }]}
                onPress={handleRetry}
                activeOpacity={0.88}
                accessibilityRole="button"
                accessibilityLabel="Retry Selfie Verification"
              >
                <View style={styles.btnRow}>
                  <Ionicons name="refresh" size={17} color="#FFFFFF" style={{ marginRight: 8 }} />
                  <Text style={styles.primaryActionBtnText}>Retry Selfie Verification</Text>
                </View>
              </TouchableOpacity>
            </View>
          )}

          {/* STATE 6: PENDING */}
          {verificationState === 'PENDING' && (
            <View style={[styles.card, styles.submittedCard]}>
              <View style={styles.statusIconWrap}>
                <Ionicons name="time-outline" size={54} color="#F59E0B" />
              </View>
              <Text style={styles.submittedTitle}>Verification Under Review</Text>
              <Text style={styles.submittedSubtitle}>
                Your verification selfie is being reviewed by our safety moderators. Access to MaybeWe will activate once approved.
              </Text>

              <View style={styles.badgeWrapper}>
                <TrustBadge verificationStatus="pending" score={5.0} variant="full" />
              </View>

              {renderProfileRepairBox()}

              <TouchableOpacity
                onPress={handleCheckPendingStatus}
                style={[styles.primaryActionBtn, { marginTop: 16 }, isChecking && { opacity: 0.7 }]}
                activeOpacity={0.88}
                disabled={isChecking}
                accessibilityRole="button"
                accessibilityLabel="Check Status"
              >
                {isChecking ? (
                  <ActivityIndicator size="small" color="#FFFFFF" style={{ marginRight: 8 }} />
                ) : (
                  <View style={styles.btnRow}>
                    <Ionicons name="refresh-outline" size={18} color="#FFFFFF" style={{ marginRight: 8 }} />
                    <Text style={styles.primaryActionBtnText}>Check Status / Confirm</Text>
                  </View>
                )}
              </TouchableOpacity>

              {statusFeedback ? (
                <View style={styles.pendingFeedbackBox}>
                  <Ionicons name="information-circle-outline" size={16} color="#0A84FF" style={{ marginRight: 6, marginTop: 1 }} />
                  <Text style={styles.pendingFeedbackText}>{statusFeedback}</Text>
                </View>
              ) : null}
            </View>
          )}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#F4F8FC',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 10,
    backgroundColor: '#F4F8FC',
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: 'rgba(10, 132, 255, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      web: { boxShadow: '0 2px 8px rgba(10, 132, 255, 0.06)' },
      ios: { shadowColor: '#0A84FF', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.08, shadowRadius: 5 },
      android: { elevation: 2 },
    }),
  },
  logoWrapper: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  topBarSpacer: {
    width: 40,
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: 20,
    paddingTop: 4,
  },
  contentContainer: {
    width: '100%',
    maxWidth: 440,
    alignSelf: 'center',
  },
  headerSection: {
    alignItems: 'center',
    marginBottom: 16,
  },
  headingText: {
    fontFamily: FONTS.bold,
    fontSize: 24,
    fontWeight: '800',
    color: '#0F172A',
    textAlign: 'center',
    letterSpacing: -0.4,
    marginBottom: 6,
  },
  subtitleText: {
    fontFamily: FONTS.regular,
    fontSize: 14,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 20,
    maxWidth: 340,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 20,
    borderWidth: 1,
    borderColor: 'rgba(10, 132, 255, 0.10)',
    alignSelf: 'stretch',
    width: '100%',
    marginBottom: 16,
    ...Platform.select({
      web: { boxShadow: '0 2px 10px rgba(10, 132, 255, 0.05)' },
      ios: { shadowColor: '#0A84FF', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.06, shadowRadius: 6 },
      android: { elevation: 2 },
    }),
  },
  submittedCard: {
    paddingVertical: 26,
    paddingHorizontal: 20,
    alignItems: 'center',
  },
  selfieCaptureSection: {
    alignItems: 'center',
    width: '100%',
  },
  cameraIconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: 'rgba(10, 132, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(10, 132, 255, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  captureHeading: {
    fontFamily: FONTS.bold,
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 12,
    textAlign: 'center',
  },
  tipsContainer: {
    width: '100%',
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 12,
    marginBottom: 16,
    gap: 8,
  },
  tipRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  tipIcon: {
    marginRight: 8,
  },
  tipText: {
    fontFamily: FONTS.regular,
    fontSize: 13,
    color: '#475569',
    flex: 1,
    lineHeight: 18,
  },
  primaryActionBtn: {
    width: '100%',
    alignSelf: 'stretch',
    height: 50,
    borderRadius: 14,
    backgroundColor: '#0A84FF',
    alignItems: 'center',
    justifyContent: 'center',
    ...Platform.select({
      web: { boxShadow: '0 4px 14px rgba(10, 132, 255, 0.28)' },
      ios: { shadowColor: '#0A84FF', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.25, shadowRadius: 8 },
      android: { elevation: 3 },
    }),
  },
  btnRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryActionBtnText: {
    fontFamily: FONTS.bold,
    fontSize: 15.5,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: 0.2,
  },
  privacyReassuranceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 12,
    paddingHorizontal: 8,
  },
  privacyReassuranceText: {
    fontFamily: FONTS.regular,
    fontSize: 12.5,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 17,
    flex: 1,
  },
  previewContainer: {
    alignItems: 'center',
    width: '100%',
  },
  selfiePreview: {
    width: 150,
    height: 150,
    borderRadius: 75,
    borderWidth: 2.5,
    borderColor: '#0A84FF',
    marginBottom: 10,
  },
  retakeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    paddingHorizontal: 12,
    marginBottom: 12,
  },
  retakeBtnText: {
    fontFamily: FONTS.semiBold,
    fontSize: 13.5,
    fontWeight: '600',
    color: '#0A84FF',
  },
  noticeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderWidth: 1,
    width: '100%',
  },
  noticeText: {
    fontFamily: FONTS.regular,
    fontSize: 12,
    flex: 1,
    lineHeight: 16,
  },
  spinnerCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: 'rgba(10, 132, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(10, 132, 255, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  statusIconWrap: {
    marginBottom: 12,
  },
  submittedTitle: {
    fontFamily: FONTS.bold,
    fontSize: 20,
    fontWeight: '800',
    color: '#0F172A',
    marginBottom: 6,
    textAlign: 'center',
    letterSpacing: -0.3,
  },
  submittedSubtitle: {
    fontFamily: FONTS.regular,
    fontSize: 13.5,
    color: '#64748B',
    textAlign: 'center',
    marginBottom: 16,
    lineHeight: 19,
    paddingHorizontal: 8,
  },
  progressStepsBox: {
    backgroundColor: 'rgba(10, 132, 255, 0.06)',
    borderRadius: 12,
    padding: 14,
    width: '100%',
    gap: 8,
    borderWidth: 1,
    borderColor: 'rgba(10, 132, 255, 0.14)',
  },
  progressStepLine: {
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: '#10B981',
  },
  progressStepLineActive: {
    fontFamily: FONTS.semiBold,
    fontSize: 13,
    color: '#0A84FF',
  },
  progressStepLineMuted: {
    fontFamily: FONTS.regular,
    fontSize: 13,
    color: '#94A3B8',
  },
  badgeWrapper: {
    width: '100%',
    marginBottom: 16,
  },
  verifiedBenefitsBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    borderRadius: 12,
    padding: 12,
    width: '100%',
  },
  verifiedBenefitsText: {
    fontFamily: FONTS.medium,
    flex: 1,
    fontSize: 12.5,
    color: '#065F46',
    lineHeight: 17,
  },
  failedNoticeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FEE2E2',
    borderRadius: 12,
    padding: 12,
    width: '100%',
  },
  failedNoticeText: {
    fontFamily: FONTS.medium,
    flex: 1,
    fontSize: 12.5,
    color: '#991B1B',
    lineHeight: 17,
  },
  pendingFeedbackBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(10, 132, 255, 0.06)',
    borderWidth: 1,
    borderColor: 'rgba(10, 132, 255, 0.16)',
    borderRadius: 12,
    padding: 12,
    width: '100%',
    marginTop: 14,
  },
  pendingFeedbackText: {
    fontFamily: FONTS.regular,
    flex: 1,
    fontSize: 12,
    color: '#0A84FF',
    lineHeight: 17,
  },
  repairBox: {
    width: '100%',
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 14,
    padding: 16,
    marginVertical: 14,
  },
  repairHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 6,
  },
  repairTitle: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
  },
  repairSubtitle: {
    fontFamily: FONTS.regular,
    fontSize: 12.5,
    color: '#64748B',
    lineHeight: 17,
    marginBottom: 14,
  },
  repairErrorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FEE2E2',
    borderRadius: 10,
    padding: 10,
    marginBottom: 12,
  },
  repairErrorText: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: '#DC2626',
    flex: 1,
  },
  repairSuccessBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ECFDF5',
    borderWidth: 1,
    borderColor: '#A7F3D0',
    borderRadius: 10,
    padding: 10,
    marginBottom: 12,
  },
  repairSuccessText: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: '#065F46',
    flex: 1,
    lineHeight: 16,
  },
  unauthBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#FEF3C7',
    borderColor: '#F59E0B',
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
    marginBottom: 16,
  },
  unauthTitle: {
    fontFamily: FONTS.bold,
    fontSize: 13.5,
    color: '#92400E',
    marginBottom: 3,
    fontWeight: '700',
  },
  unauthText: {
    fontFamily: FONTS.regular,
    fontSize: 12,
    color: '#78350F',
    lineHeight: 17,
    marginBottom: 10,
  },
  unauthLoginBtn: {
    backgroundColor: '#0A84FF',
    paddingVertical: 7,
    paddingHorizontal: 14,
    borderRadius: 10,
    alignSelf: 'flex-start',
  },
  unauthLoginBtnText: {
    fontFamily: FONTS.bold,
    fontSize: 12,
    color: '#FFFFFF',
    fontWeight: '700',
  },
  webCameraBox: {
    alignItems: 'center',
    paddingVertical: 10,
  },
  webCameraActions: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 14,
    gap: 12,
  },
  webCancelBtn: {
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  webCancelBtnText: {
    fontFamily: FONTS.semiBold,
    fontSize: 13.5,
    color: '#475569',
    fontWeight: '600',
  },
  webSnapBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: '#0A84FF',
  },
  webSnapBtnText: {
    fontFamily: FONTS.bold,
    fontSize: 13.5,
    color: '#FFFFFF',
    fontWeight: '700',
  },
});
