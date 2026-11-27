import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Modal,
  Alert,
  Image,
  Dimensions,
  Platform,
  Switch,
  Share,
  ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter, useLocalSearchParams } from 'expo-router';
import AsyncStorage from '../../lib/safeStorage';
import { FONTS, COLORS, RADII, SHADOWS } from '../../lib/theme';
import { useAuth } from '../../lib/authContext';
import { useTheme } from '../../lib/themeContext';
import { supabase, isSupabaseConfigured } from '../../lib/supabaseClient';
import CalendarPickerModal from '../../components/ui/CalendarPickerModal';
import MaybeWeBrandLogo from '../../components/ui/MaybeWeBrandLogo';
import Avatar from '../../components/ui/Avatar';
import TripTimelineView from '../../components/TripTimelineView';
import TripImageGallery from '../../components/TripImageGallery';
import { getDestinationImage, resolveDestinationImageUri } from '../../lib/destinationImageResolver';
import {
  getUserTrips,
  getTripById,
  createTrip,
  updateTrip,
  deleteTrip,
  cancelTrip,
  requestToJoinTrip,
  respondToTripJoinRequest,
  getTripMembers,
  getTripJoinRequests,
  getUserJoinedTrips,
  getUserPendingRequests,
  getUserDeclinedRequests,
  retryTripJoinNotification,
  validateTripDates,
  USER_TRIPS_STORAGE_PREFIX,
  toggleTripSave,
  getSavedTripIds,
  normalizeTrip,
} from '../../lib/tripPlanner';
import { getOrCreateTripChat, getTripChatGroup } from '../../lib/groupChat';
import { formatTripDateRangeIN } from '../../lib/indiaData';

const { width: SCREEN_W } = Dimensions.get('window');

// Form dropdown options matching the reference design
const TRAVEL_STYLES = ['Adventure', 'Culture & Food', 'Relaxed', 'Beach', 'Trek', 'Road Trip', 'Photography'];
const TRANSPORT_OPTIONS = ['Car', 'Flight', 'Train', 'Bus', 'Bike'];
const BUDGET_OPTIONS = ['₹3,000 – 5,000', '₹5,000 – 7,000', '₹7,000 – 10,000', '₹10,000 – 15,000', '₹15,000+'];
const GROUP_SIZE_OPTIONS = ['2 – 4', '4 – 8', '8 – 12', '12 – 16', '16 – 20'];
const ACCOMMODATION_OPTIONS = ['Homestay / Stay', 'Hotel / Resort', 'Hostel / Backpacker', 'Camping / Tents', 'Self-Arranged'];

// Helper to calculate days between dates
function getTripDaysCount(from, to) {
  if (!from || !to) return 2;
  try {
    const d1 = new Date(from);
    const d2 = new Date(to);
    const diff = Math.round((d2 - d1) / (1000 * 60 * 60 * 24)) + 1;
    return isNaN(diff) || diff < 1 ? 1 : diff;
  } catch {
    return 2;
  }
}

// Helper to format single date
function formatSingleDateIN(dateStr) {
  if (!dateStr) return '';
  try {
    const d = new Date(dateStr);
    return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  } catch {
    return dateStr;
  }
}

// Helper to resolve icon and label for travel style badge
function getTravelStyleBadge(style = '') {
  const s = String(style).toLowerCase();
  if (s.includes('trek') || s.includes('hik')) return { icon: 'trail-sign-outline', label: 'Trek' };
  if (s.includes('beach') || s.includes('coast')) return { icon: 'water-outline', label: 'Beach' };
  if (s.includes('advent')) return { icon: 'compass-outline', label: 'Adventure' };
  if (s.includes('food') || s.includes('cultur')) return { icon: 'restaurant-outline', label: 'Culture' };
  if (s.includes('road')) return { icon: 'car-outline', label: 'Road Trip' };
  if (s.includes('photo')) return { icon: 'camera-outline', label: 'Photography' };
  return { icon: 'compass-outline', label: style || 'Adventure' };
}

export default function TripsScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const params = useLocalSearchParams();
  const { user, profile } = useAuth();
  const { colors, isDark } = useTheme();

  // Screen View: 'join' (discovery/my-trips) | 'plan' (form) | 'details' (single trip view)
  const [currentScreen, setCurrentScreen] = useState('join');
  // Top segment in 'join' view: 'explore' (community discovery) | 'my-trips' (user's trips)
  const [activeTab, setActiveTab] = useState('explore');
  // Sub-tabs in 'my-trips': 'created' | 'joined' | 'pending' | 'cancelled'
  const [myTripsSubTab, setMyTripsSubTab] = useState('created');

  // Trips data & loading
  const [trips, setTrips] = useState([]);
  const [loading, setLoading] = useState(true);

  // FROM -> TO Travel Route Search State
  const [searchFrom, setSearchFrom] = useState('');
  const [searchTo, setSearchTo] = useState('');

  // Active Filters State (Dates, Style, Transport)
  const [filterDateFrom, setFilterDateFrom] = useState('');
  const [filterDateTo, setFilterDateTo] = useState('');
  const [filterStyle, setFilterStyle] = useState('');
  const [filterTransport, setFilterTransport] = useState('');

  // Saved / Favorite state
  const [savedTripIds, setSavedTripIds] = useState(new Set());
  // User's joined trips, pending requests & declined requests state
  const [joinedTripIds, setJoinedTripIds] = useState(new Set());
  const [pendingTripIds, setPendingTripIds] = useState(new Set());
  const [declinedTripIds, setDeclinedTripIds] = useState(new Set());

  // Custom MaybeWe blue-and-white modals (Trip Created & Request/Approval Confirmation)
  const [tripCreatedModalVisible, setTripCreatedModalVisible] = useState(false);
  const [createdTripData, setCreatedTripData] = useState(null);
  const [infoDialog, setInfoDialog] = useState({ visible: false, icon: 'checkmark-circle', title: '', message: '' });
  const handledDeepLinkRef = useRef('');

  // Plan a Trip form state
  const [tripTitle, setTripTitle] = useState('');
  const [startingLocation, setStartingLocation] = useState('');
  const [destination, setDestination] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [travelStyle, setTravelStyle] = useState('Adventure');
  const [transport, setTransport] = useState('Car');
  const [budget, setBudget] = useState('₹5,000 – 7,000');
  const [groupSize, setGroupSize] = useState('4 – 8');
  const [accommodation, setAccommodation] = useState('Homestay / Stay');
  const [description, setDescription] = useState('');
  const [requireApproval, setRequireApproval] = useState(true);
  const [isPosting, setIsPosting] = useState(false);

  // Form Inline & Modal Validation Errors State (No ugly alerts!)
  const [formErrors, setFormErrors] = useState({});
  const [validationModalVisible, setValidationModalVisible] = useState(false);
  const [validationMissingFields, setValidationMissingFields] = useState([]);

  // Edit trip state
  const [editingTripId, setEditingTripId] = useState(null);

  // Trip Details screen state
  const [selectedTrip, setSelectedTrip] = useState(null);
  const [selectedTripMembers, setSelectedTripMembers] = useState([]);
  const [selectedTripRequests, setSelectedTripRequests] = useState([]);
  const [selectedTripChatGroup, setSelectedTripChatGroup] = useState(null);

  // Trip Planner Plus (Timeline / Budget / Packing) Modal
  const [tripPlannerPlusVisible, setTripPlannerPlusVisible] = useState(false);

  // Trip Cancellation Modal State
  const [cancellationModalVisible, setCancellationModalVisible] = useState(false);
  const [tripToCancel, setTripToCancel] = useState(null);
  const [cancellationReason, setCancellationReason] = useState('');
  const [cancellationInformed, setCancellationInformed] = useState(null); // null | 'yes' | 'no'
  const [cancellationReasonError, setCancellationReasonError] = useState(null);
  const [isCancelling, setIsCancelling] = useState(false);

  // Modal Pickers state
  const [calendarVisible, setCalendarVisible] = useState(false);
  const [calendarMode, setCalendarMode] = useState('plan'); // 'plan' | 'filter'
  const [calendarActiveField, setCalendarActiveField] = useState('departure'); // 'departure' | 'return'
  const [pickerModalVisible, setPickerModalVisible] = useState(false);
  const [pickerConfig, setPickerConfig] = useState({ title: '', options: [], onSelect: () => {} });

  // 1. Initial Load: Fetch all trips and user state
  useEffect(() => {
    loadAllTrips();
    loadSavedAndMembershipState();
  }, [user?.id]);

  // 1b. Handle deep-link params from Destination Discovery (?action=create&destination=... or ?tripId=...)
  useEffect(() => {
    const actionParam = Array.isArray(params?.action) ? params.action[0] : params?.action;
    const destParam = Array.isArray(params?.destination) ? params.destination[0] : params?.destination;
    const tripIdParam = Array.isArray(params?.tripId) ? params.tripId[0] : params?.tripId;

    const sig = `${actionParam || ''}|${destParam || ''}|${tripIdParam || ''}`;
    if (sig === '||' || handledDeepLinkRef.current === sig) return;

    if (actionParam === 'create') {
      handledDeepLinkRef.current = sig;
      handleOpenCreateTrip(destParam ? String(destParam) : '');
      return;
    }

    if (tripIdParam) {
      const target = trips.find((t) => String(t.id) === String(tripIdParam));
      if (target) {
        handledDeepLinkRef.current = sig;
        setSelectedTrip(target);
        loadTripDetailsExtra(target);
        setCurrentScreen('details');
      } else {
        let active = true;
        getTripById(String(tripIdParam), user?.id || null).then((fetched) => {
          if (active && fetched) {
            handledDeepLinkRef.current = sig;
            setSelectedTrip(fetched);
            loadTripDetailsExtra(fetched);
            setCurrentScreen('details');
          }
        });
        return () => {
          active = false;
        };
      }
    }
  }, [params?.action, params?.destination, params?.tripId, trips, user?.id]);

  const loadSavedAndMembershipState = async () => {
    if (!user?.id) return;
    try {
      const savedIds = await getSavedTripIds(user.id);
      setSavedTripIds(new Set(savedIds));

      const [joined, pending, declined] = await Promise.all([
        getUserJoinedTrips(user.id),
        getUserPendingRequests(user.id),
        getUserDeclinedRequests(user.id),
      ]);
      setJoinedTripIds(new Set(joined));
      setDeclinedTripIds(new Set(declined));

      const reqStr = await AsyncStorage.getItem(`@maybewe_requested_trips_${user.id}`);
      if (reqStr) {
        try {
          const reqList = JSON.parse(reqStr);
          if (Array.isArray(reqList)) {
            reqList.forEach((id) => {
              if (!joined.includes(id) && !declined.includes(id) && !pending.includes(id)) {
                pending.push(id);
              }
            });
          }
        } catch {}
      }
      setPendingTripIds(new Set(pending));
    } catch (err) {
      console.warn('Error loading saved/membership trips state:', err);
    }
  };

  const loadAllTrips = async () => {
    setLoading(true);
    let loaded = [];

    // 1. If Supabase is configured, fetch all active public trips
    if (isSupabaseConfigured) {
      try {
        const timeoutPromise = new Promise((_, reject) =>
          setTimeout(() => reject(new Error('Trips query timeout')), 4000)
        );
        const queryPromise = supabase
          .from('trips')
          .select('*, users:user_id(id, name, avatar_url, verification_status)')
          .order('date_from', { ascending: true });

        const { data, error } = await Promise.race([queryPromise, timeoutPromise]);
        if (!error && Array.isArray(data)) {
          loaded = data.map((t) => {
            const norm = normalizeTrip(t);
            if (t.users) {
              norm.host = {
                id: t.users.id,
                name: t.users.name || 'Explorer',
                avatar: t.users.avatar_url,
                is_verified: t.users.verification_status === 'verified',
              };
            }
            return norm;
          });
        }
      } catch (err) {
        console.warn('Supabase trips fetch error/timeout:', err);
      }
    }

    // 2. Fetch user's trips from local storage / user-scoped cache
    if (user?.id) {
      try {
        const userTrips = await getUserTrips(user.id);
        if (Array.isArray(userTrips)) {
          const existingIds = new Set(loaded.map((t) => t.id));
          const uniqueUserTrips = userTrips.filter((t) => !existingIds.has(t.id));
          // Merge and prioritize local user trips
          loaded = [...uniqueUserTrips, ...loaded];
        }
      } catch (err) {
        console.warn('Local trips fetch error:', err);
      }
    }

    setTrips(loaded);
    setLoading(false);
  };

  // Load details-level data (members, requests, chat group)
  const loadTripDetailsExtra = async (trip) => {
    if (!trip?.id) return;
    try {
      const members = await getTripMembers(trip.id);
      setSelectedTripMembers(members);

      if (user?.id && trip.user_id === user.id) {
        const requests = await getTripJoinRequests(trip.id);
        setSelectedTripRequests(requests.filter((r) => r.status === 'pending'));
      } else {
        setSelectedTripRequests([]);
      }

      const chat = await getTripChatGroup(trip.id);
      setSelectedTripChatGroup(chat);
    } catch (err) {
      console.warn('Error loading trip details extra:', err);
    }
  };

  // Date range picker handler - connects Plan a Trip form and Search Date Filter
  const handleSelectDateRange = (result, secondArg) => {
    let fromVal = '';
    let toVal = '';
    if (typeof result === 'string') {
      fromVal = result;
      toVal = secondArg || result;
    } else if (result && typeof result === 'object') {
      fromVal = result.dateFrom || result.start_date || result.departureDate || result.from || '';
      toVal = result.dateTo || result.end_date || result.returnDate || result.to || fromVal;
    }

    if (calendarMode === 'plan') {
      setDateFrom(fromVal);
      setDateTo(toVal);
      if (formErrors.dates || formErrors.dateFrom || formErrors.dateTo) {
        setFormErrors((prev) => ({ ...prev, dates: null, dateFrom: null, dateTo: null }));
      }
    } else {
      setFilterDateFrom(fromVal);
      setFilterDateTo(toVal);
    }
    setCalendarVisible(false);
  };

  // Open Calendar Picker for form or filter
  const openCalendarModal = (mode = 'plan', field = 'departure') => {
    setCalendarMode(mode);
    setCalendarActiveField(field);
    setCalendarVisible(true);
  };

  // Open generic picker modal
  const openOptionPicker = (title, options, onSelect) => {
    setPickerConfig({
      title,
      options,
      onSelect: (val) => {
        onSelect(val);
        setPickerModalVisible(false);
      },
    });
    setPickerModalVisible(true);
  };

  // Swap Route (From <-> To)
  const handleSwapRoute = () => {
    const temp = searchFrom;
    setSearchFrom(searchTo);
    setSearchTo(temp);
  };

  // Clear all filters
  const handleClearAllFilters = () => {
    setSearchFrom('');
    setSearchTo('');
    setFilterDateFrom('');
    setFilterDateTo('');
    setFilterStyle('');
    setFilterTransport('');
  };

  // Toggle Save (Heart)
  const handleToggleSave = async (tripId) => {
    if (!user?.id) {
      Alert.alert('Sign In Required', 'Please sign in to save trips to your wishlist.');
      return;
    }
    try {
      const res = await toggleTripSave(tripId, user.id);
      const updated = new Set(savedTripIds);
      if (res.saved) {
        updated.add(tripId);
      } else {
        updated.delete(tripId);
      }
      setSavedTripIds(updated);
    } catch (err) {
      console.warn('Save toggle error:', err);
    }
  };

  // Request to Join trip
  const handleRequestToJoin = async (trip) => {
    if (!user?.id) {
      Alert.alert('Sign In Required', 'Please sign in to request to join this trip.');
      return;
    }
    if (trip.user_id === user.id) {
      Alert.alert('Your Trip', 'You are the host of this trip.');
      return;
    }
    if (pendingTripIds.has(trip.id)) {
      Alert.alert('Request Already Sent', 'Your request to join this trip is already pending host approval.');
      return;
    }
    if (joinedTripIds.has(trip.id)) {
      Alert.alert('Already Joined', 'You are already a confirmed traveler in this trip group!');
      return;
    }

    try {
      const res = await requestToJoinTrip(
        trip,
        {
          id: user.id,
          name: profile?.full_name || profile?.username || 'Traveler',
          avatar_url: profile?.avatar_url,
          verification_status: profile?.verification_status,
        },
        'Excited to join this journey!'
      );

      if (res.success) {
        const updated = new Set(pendingTripIds);
        updated.add(trip.id);
        setPendingTripIds(updated);
        if (declinedTripIds.has(trip.id)) {
          const nextDeclined = new Set(declinedTripIds);
          nextDeclined.delete(trip.id);
          setDeclinedTripIds(nextDeclined);
        }
        try {
          await AsyncStorage.setItem(`@maybewe_requested_trips_${user.id}`, JSON.stringify([...updated]));
        } catch {}

        if (res.notificationSent === false) {
          const userPayload = {
            id: user.id,
            name: profile?.name || profile?.full_name || profile?.username || 'Traveler',
          };
          setInfoDialog({
            visible: true,
            icon: 'alert-circle',
            title: 'Request Saved — Notification Pending',
            message: `Your request to join "${trip.title || trip.destination}" was saved, but notifying the host failed (${res.notificationError || 'network error'}). You can safely retry sending the notification.`,
            retryLabel: 'Retry Notification',
            onRetry: async () => {
              const retryRes = await retryTripJoinNotification(trip, userPayload, res.request?.match_id || null);
              setInfoDialog({
                visible: true,
                icon: retryRes.success ? 'paper-plane' : 'alert-circle',
                title: retryRes.success ? 'Notification Sent' : 'Retry Failed',
                message: retryRes.success
                  ? `The host of "${trip.title || trip.destination}" has been notified.`
                  : (retryRes.error || 'Could not deliver notification. Your join request remains saved.'),
              });
            },
          });
        } else {
          setInfoDialog({
            visible: true,
            icon: 'paper-plane',
            title: 'Request Sent',
            message: `Your request to join "${trip.title || trip.destination}" has been sent to the host. You'll be notified as soon as they respond.`,
          });
        }
      } else {
        setInfoDialog({
          visible: true,
          icon: 'alert-circle',
          title: 'Request Failed',
          message: res.error || 'Could not send join request.',
        });
      }
    } catch (err) {
      console.warn('Request to join error:', err);
    }
  };

  // Host accepts or rejects a join request
  const handleRespondToRequest = async (trip, requesterId, decision) => {
    if (!user?.id) return;
    try {
      const res = await respondToTripJoinRequest(
        trip,
        requesterId,
        decision,
        {
          id: user.id,
          name: profile?.name || profile?.full_name || profile?.username || 'Host',
        }
      );

      if (res.success) {
        // Refresh requests and members
        const updatedRequests = selectedTripRequests.filter((r) => r.user_id !== requesterId);
        setSelectedTripRequests(updatedRequests);
        const updatedMembers = await getTripMembers(trip.id);
        setSelectedTripMembers(updatedMembers);

        if (decision === 'accept') {
          setInfoDialog({
            visible: true,
            icon: 'checkmark-circle',
            title: 'Traveler Approved',
            message: 'The traveler has been added to this trip and its group chat.',
          });
        } else {
          setInfoDialog({
            visible: true,
            icon: 'close-circle',
            title: 'Request Declined',
            message: 'The join request has been declined.',
          });
        }
      } else {
        setInfoDialog({
          visible: true,
          icon: 'alert-circle',
          title: 'Action Failed',
          message: res.error || 'Could not process request.',
        });
      }
    } catch (err) {
      console.warn('Respond to request error:', err);
    }
  };

  // Open dedicated Trip Group Chat (never falls back to 1-on-1 chat)
  const handleOpenTripChat = async (trip) => {
    if (!user?.id) {
      Alert.alert('Sign In Required', 'Please sign in to access group chats.');
      return;
    }

    try {
      const chatRes = await getOrCreateTripChat(trip.id, trip.user_id || user.id, {
        title: trip.title,
        destination: trip.destination,
        cover_url: trip.cover_url,
        description: trip.description || trip.looking_for,
        date_from: trip.date_from,
        date_to: trip.date_to,
      });

      if (chatRes?.success && chatRes.id) {
        router.push({
          pathname: `/chat/${chatRes.id}`,
          params: {
            isGroup: 'true',
            chatGroupId: String(chatRes.id),
            partnerName: chatRes.name || trip.title || `${trip.destination} Trip`,
            partnerAvatar: chatRes.avatar_url || trip.cover_url || '',
            destination: trip.destination || '',
          },
        });
      } else {
        setInfoDialog({
          visible: true,
          icon: 'alert-circle',
          title: 'Group Chat Unavailable',
          message: chatRes?.error || 'Could not open trip group chat.',
        });
      }
    } catch (err) {
      console.warn('Open trip chat error:', err);
      setInfoDialog({
        visible: true,
        icon: 'alert-circle',
        title: 'Group Chat Unavailable',
        message: 'Could not open trip group chat right now.',
      });
    }
  };

  // Share trip
  const handleShareTrip = async (trip) => {
    try {
      const routeDesc = trip.starting_location
        ? `from ${trip.starting_location} to ${trip.destination}`
        : `to ${trip.destination}`;
      await Share.share({
        message: `Join me on MaybeWe! Check out this trip ${routeDesc}: "${trip.title || trip.destination}"`,
        title: trip.title || trip.destination,
      });
    } catch (err) {
      console.warn('Share error:', err);
    }
  };

  // Open Plan a Trip form (for creating a new trip, with optional prefilled destination)
  const handleOpenCreateTrip = (prefillDestination = '') => {
    if (isSupabaseConfigured && profile && profile.verification_status !== 'verified') {
      Alert.alert(
        'Identity Verification Required 🛡️',
        'To publish trips on MaybeWe, identity verification is required to keep all travelers safe.',
        [
          { text: 'Later', style: 'cancel' },
          { text: 'Verify Identity', onPress: () => router.push('/(auth)/verification') },
        ]
      );
      return;
    }

    const cleanDest = typeof prefillDestination === 'string' ? prefillDestination.trim() : '';
    setEditingTripId(null);
    setTripTitle('');
    setStartingLocation('');
    setDestination(cleanDest);
    setDateFrom('');
    setDateTo('');
    setTravelStyle('Adventure');
    setTransport('Car');
    setBudget('₹5,000 – 7,000');
    setGroupSize('4 – 8');
    setAccommodation('Homestay / Stay');
    setDescription('');
    setRequireApproval(true);
    setFormErrors({});
    setCurrentScreen('plan');
  };

  // Open Plan a Trip form (for editing an existing trip)
  const handleOpenEditTrip = (trip) => {
    setEditingTripId(trip.id);
    setTripTitle(trip.title || '');
    setStartingLocation(trip.starting_location || '');
    setDestination(trip.destination || '');
    setDateFrom(trip.date_from || trip.start_date || '');
    setDateTo(trip.date_to || trip.end_date || '');
    setTravelStyle(trip.travel_style || 'Adventure');
    setTransport(trip.transport || 'Car');
    setBudget(trip.budget || '₹5,000 – 7,000');
    setGroupSize(trip.group_size || '4 – 8');
    setAccommodation(trip.accommodation || 'Homestay / Stay');
    setDescription(trip.description || trip.looking_for || '');
    setRequireApproval(trip.require_approval !== false);
    setFormErrors({});
    setCurrentScreen('plan');
  };

  // Validate form strictly per Requirement 4
  const validateForm = () => {
    const missing = [];
    const errors = {};

    if (!tripTitle.trim()) {
      missing.push('Trip Name');
      errors.tripTitle = 'Please enter a name for your trip.';
    }
    if (!startingLocation.trim()) {
      missing.push('Starting Location (Departing From)');
      errors.startingLocation = 'Please specify where this trip departs from.';
    }
    if (!destination.trim() || destination.trim().length < 2) {
      missing.push('Destination (Going To)');
      errors.destination = 'Please enter a valid destination (at least 2 characters).';
    }
    if (!dateFrom.trim()) {
      missing.push('Start Date');
      errors.dateFrom = 'Please select a departure start date.';
    }
    if (!dateTo.trim()) {
      missing.push('Return Date');
      errors.dateTo = 'Please select a return end date.';
    }
    if (dateFrom.trim() && dateTo.trim()) {
      const dateCheck = validateTripDates(dateFrom, dateTo);
      if (!dateCheck.valid) {
        missing.push(dateCheck.error || 'Return date must be on or after start date.');
        errors.dates = dateCheck.error || 'Return date cannot precede start date.';
      }
    }
    if (!travelStyle.trim()) {
      missing.push('Travel Style');
      errors.travelStyle = 'Please select a travel style.';
    }
    if (!transport.trim()) {
      missing.push('Transport');
      errors.transport = 'Please select a transport mode.';
    }
    if (!budget.trim()) {
      missing.push('Budget (per person)');
      errors.budget = 'Please select estimated budget.';
    }
    if (!groupSize.trim()) {
      missing.push('Group Size');
      errors.groupSize = 'Please select desired group size.';
    }

    return { isValid: missing.length === 0, missing, errors };
  };

  // Save / Submit Trip (Create or Edit) with Premium App-Styled Validation
  const handleSaveTrip = async () => {
    if (isPosting) return;

    // Validate fields inline & via modal
    const { isValid, missing, errors } = validateForm();
    if (!isValid) {
      setFormErrors(errors);
      setValidationMissingFields(missing);
      setValidationModalVisible(true);
      return;
    }

    setFormErrors({});

    if (!user?.id) {
      Alert.alert('Sign In Required', 'Please sign in to plan and publish trips.');
      return;
    }

    setIsPosting(true);
    const coverUrl = resolveDestinationImageUri(destination.trim());

    if (editingTripId) {
      // Update existing trip
      const res = await updateTrip(
        editingTripId,
        {
          title: tripTitle.trim(),
          starting_location: startingLocation.trim(),
          destination: destination.trim(),
          date_from: dateFrom.trim(),
          date_to: dateTo.trim(),
          travel_style: travelStyle,
          transport,
          budget,
          group_size: groupSize,
          accommodation,
          description: description.trim(),
          looking_for: description.trim() || tripTitle.trim(),
        },
        user.id
      );

      setIsPosting(false);
      if (!res.success) {
        setFormErrors({ submit: res.error || 'Could not save trip changes. Please try again.' });
        return;
      }

      // Update local state
      const updatedTrip = {
        ...res.trip,
        title: tripTitle.trim() || `${destination.trim()} Trip`,
        starting_location: startingLocation.trim(),
        transport,
        budget,
        group_size: groupSize,
        accommodation,
        description: description.trim(),
        require_approval: requireApproval,
      };

      setTrips((prev) => prev.map((t) => (t.id === editingTripId ? updatedTrip : t)));
      if (selectedTrip && selectedTrip.id === editingTripId) {
        setSelectedTrip(updatedTrip);
      }
      setCurrentScreen('join');
      setActiveTab('my-trips');
      setMyTripsSubTab('created');
    } else {
      // Create new trip
      const res = await createTrip(
        {
          title: tripTitle.trim(),
          starting_location: startingLocation.trim(),
          destination: destination.trim(),
          date_from: dateFrom.trim(),
          date_to: dateTo.trim(),
          travel_style: travelStyle,
          transport,
          budget,
          group_size: groupSize,
          accommodation,
          description: description.trim(),
          require_approval: requireApproval,
          looking_for: description.trim() || tripTitle.trim(),
          cover_url: coverUrl,
        },
        user.id
      );

      setIsPosting(false);
      if (!res.success) {
        if (res.isVerificationRequired) {
          Alert.alert(
            'Identity Verification Required 🛡️',
            res.error || 'To publish trips on MaybeWe, identity verification is required.',
            [
              { text: 'Later', style: 'cancel' },
              { text: 'Verify Identity', onPress: () => router.push('/(auth)/verification') },
            ]
          );
        } else {
          setFormErrors({ submit: res.error || 'Could not save trip to server. Please try again.' });
        }
        return;
      }

      const newTrip = {
        ...res.trip,
        title: tripTitle.trim() || `${destination.trim()} Trip`,
        starting_location: startingLocation.trim(),
        transport,
        budget,
        group_size: groupSize,
        accommodation,
        description: description.trim(),
        require_approval: requireApproval,
        host: {
          id: user.id,
          name: profile?.full_name || profile?.username || 'You',
          avatar: profile?.avatar_url,
          is_verified: profile?.verification_status === 'verified',
        },
      };

      setTrips((prev) => [newTrip, ...prev.filter((t) => t.id !== newTrip.id)]);
      setCurrentScreen('join');
      setActiveTab('my-trips');
      setMyTripsSubTab('created');
      setCreatedTripData(newTrip);
      setTripCreatedModalVisible(true);
    }
  };

  // Open Cancellation Confirmation Modal (Requirement 8)
  const handleOpenCancellationModal = (trip) => {
    setTripToCancel(trip);
    setCancellationReason('');
    setCancellationInformed(null);
    setCancellationReasonError(null);
    setCancellationModalVisible(true);
  };

  // Confirm Trip Cancellation (Requirement 8)
  const handleConfirmCancellation = async () => {
    if (!tripToCancel || !user?.id) return;

    if (!cancellationReason.trim()) {
      setCancellationReasonError('Please enter a cancellation reason.');
      return;
    }
    if (cancellationInformed !== 'yes') {
      return;
    }

    setIsCancelling(true);
    setCancellationReasonError(null);

    const res = await cancelTrip(tripToCancel.id, user.id, cancellationReason.trim(), {
      name: profile?.full_name || profile?.username || 'Host',
      tripTitle: tripToCancel.title || tripToCancel.destination,
    });

    setIsCancelling(false);
    if (!res.success) {
      Alert.alert('Cancellation Failed', res.error || 'Could not cancel trip.');
      return;
    }

    // Update local state
    setTrips((prev) =>
      prev.map((t) =>
        t.id === tripToCancel.id
          ? {
              ...t,
              status: 'cancelled',
              cancellation_reason: cancellationReason.trim(),
              cancelled_at: res.cancelled_at,
            }
          : t
      )
    );

    if (selectedTrip?.id === tripToCancel.id) {
      setSelectedTrip((prev) => ({
        ...prev,
        status: 'cancelled',
        cancellation_reason: cancellationReason.trim(),
        cancelled_at: res.cancelled_at,
      }));
    }

    setCancellationModalVisible(false);
    setCurrentScreen('join');
    setActiveTab('my-trips');
    setMyTripsSubTab('cancelled');

    Alert.alert(
      'Trip Cancelled ⚠️',
      'This trip has been cancelled. All group members have been notified and the group chat remains accessible for wrap-up.'
    );
  };

  // Filtered trips for Explore (Join a Trip): strictly active trips matching filters
  const filteredExploreTrips = useMemo(() => {
    let list = Array.isArray(trips) ? trips.filter((t) => t.status === 'active') : [];

    // 1. Starting Location filter
    if (searchFrom.trim()) {
      const qFrom = searchFrom.toLowerCase().trim();
      list = list.filter((t) => {
        const start = (t.starting_location || '').toLowerCase();
        const dest = (t.destination || '').toLowerCase();
        return start.includes(qFrom) || (start === '' && dest.includes(qFrom));
      });
    }

    // 2. Destination filter
    if (searchTo.trim()) {
      const qTo = searchTo.toLowerCase().trim();
      list = list.filter((t) => {
        const dest = (t.destination || '').toLowerCase();
        const title = (t.title || '').toLowerCase();
        return dest.includes(qTo) || title.includes(qTo);
      });
    }

    // 3. Date range filter
    if (filterDateFrom && filterDateTo) {
      list = list.filter((t) => {
        if (!t.date_from || !t.date_to) return true;
        return t.date_from <= filterDateTo && t.date_to >= filterDateFrom;
      });
    }

    // 4. Travel style filter
    if (filterStyle) {
      list = list.filter((t) => (t.travel_style || '').toLowerCase() === filterStyle.toLowerCase());
    }

    // 5. Transport filter
    if (filterTransport) {
      list = list.filter((t) => (t.transport || '').toLowerCase() === filterTransport.toLowerCase());
    }

    return list;
  }, [trips, searchFrom, searchTo, filterDateFrom, filterDateTo, filterStyle, filterTransport]);

  // My Trips lists segregated by status and relationship
  const myTripsLists = useMemo(() => {
    const all = Array.isArray(trips) ? trips : [];
    const myId = user?.id;

    const created = all.filter((t) => t.user_id === myId && t.status !== 'cancelled');
    const joined = all.filter((t) => joinedTripIds.has(t.id) && t.user_id !== myId && t.status !== 'cancelled');
    const pending = all.filter((t) => pendingTripIds.has(t.id) && !joinedTripIds.has(t.id) && t.status !== 'cancelled');
    const cancelled = all.filter((t) => t.status === 'cancelled' && (t.user_id === myId || joinedTripIds.has(t.id)));

    return { created, joined, pending, cancelled };
  }, [trips, user?.id, joinedTripIds, pendingTripIds]);

  const hasActiveFilters = Boolean(
    searchFrom ||
      searchTo ||
      filterStyle ||
      filterTransport ||
      filterDateFrom
  );

  // ==========================================================================
  // RENDER SCREEN B: PLAN A TRIP
  // ==========================================================================
  const renderPlanScreen = () => {
    const previewCover = getDestinationImage(destination || 'coorg');

    return (
      <View style={[styles.screenRoot, { backgroundColor: '#F8FAFC' }]}>
        {/* Soft Blue Top Gradient */}
        <LinearGradient
          colors={['#E0F2FE', '#F0F9FF', '#F8FAFC']}
          style={[styles.topGradientBg, { height: 160 }]}
        />

        {/* Header Bar */}
        <View style={[styles.navHeaderBar, { paddingTop: Math.max(insets.top, 16) + 6 }]}>
          <TouchableOpacity
            style={styles.navBackBtn}
            onPress={() => setCurrentScreen('join')}
            activeOpacity={0.7}
          >
            <Ionicons name="arrow-back" size={22} color="#0F172A" />
          </TouchableOpacity>
          <Text style={styles.navHeaderTitle}>{editingTripId ? 'Edit Trip' : 'Plan a Trip'}</Text>
          <View style={{ width: 40 }} />
        </View>

        <ScrollView
          style={styles.formScrollView}
          contentContainerStyle={[styles.formContentContainer, { paddingBottom: insets.bottom + 120 }]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* Submit Error Callout */}
          {formErrors.submit && (
            <View style={[styles.errorBannerBox, styles.formErrorBanner]}>
              <Ionicons name="alert-circle" size={18} color="#EF4444" />
              <Text style={styles.errorBannerText}>{formErrors.submit}</Text>
            </View>
          )}

          {/* 1. Trip Name & Destination Preview Banner */}
          <View style={styles.destinationPreviewCard}>
            <Image source={previewCover} style={styles.destinationThumbnail} resizeMode="cover" />
            <View style={styles.destinationInputBlock}>
              <Text style={styles.fieldLabel}>Trip Name *</Text>
              <TextInput
                style={[styles.singleLineInput, formErrors.tripTitle && styles.inputErrorBorder]}
                placeholder="e.g. Coorg Weekend Escape"
                placeholderTextColor="#94A3B8"
                value={tripTitle}
                onChangeText={(text) => {
                  setTripTitle(text);
                  if (formErrors.tripTitle) setFormErrors((p) => ({ ...p, tripTitle: null }));
                }}
              />
              {formErrors.tripTitle && <Text style={styles.inlineErrorText}>{formErrors.tripTitle}</Text>}
            </View>
          </View>

          {/* 2 & 3. Route Form Block: Starting Location -> Destination */}
          <View style={styles.formSectionCard}>
            {/* Starting Location (Departing From) - MANDATORY */}
            <View style={styles.formFieldGroup}>
              <View style={styles.fieldLabelRow}>
                <Ionicons name="radio-button-on" size={15} color="#0A84FF" />
                <Text style={styles.fieldLabel}>Starting Location (Departing From) *</Text>
              </View>
              <View style={[styles.inputWithIconRow, formErrors.startingLocation && styles.inputErrorBorder]}>
                <Ionicons name="location-outline" size={18} color="#0A84FF" />
                <TextInput
                  style={styles.flexTextInput}
                  placeholder="e.g. Bengaluru, Chittoor, Mumbai"
                  placeholderTextColor="#94A3B8"
                  value={startingLocation}
                  onChangeText={(text) => {
                    setStartingLocation(text);
                    if (formErrors.startingLocation) setFormErrors((p) => ({ ...p, startingLocation: null }));
                  }}
                />
                {startingLocation.length > 0 && (
                  <TouchableOpacity onPress={() => setStartingLocation('')}>
                    <Ionicons name="close-circle" size={16} color="#94A3B8" />
                  </TouchableOpacity>
                )}
              </View>
              {formErrors.startingLocation && (
                <Text style={styles.inlineErrorText}>{formErrors.startingLocation}</Text>
              )}
            </View>

            {/* Vertical Connector Line */}
            <View style={styles.routeConnectorContainer}>
              <View style={styles.routeVerticalDash} />
              <Ionicons name="arrow-down" size={14} color="#0A84FF" />
            </View>

            {/* Destination (Going To) - MANDATORY */}
            <View style={styles.formFieldGroup}>
              <View style={styles.fieldLabelRow}>
                <Ionicons name="navigate-circle" size={16} color="#0A84FF" />
                <Text style={styles.fieldLabel}>Destination (Going To) *</Text>
              </View>
              <View style={[styles.inputWithIconRow, formErrors.destination && styles.inputErrorBorder]}>
                <Ionicons name="navigate-outline" size={18} color="#0A84FF" />
                <TextInput
                  style={styles.flexTextInput}
                  placeholder="e.g. Coorg, Goa, Manali, Wayanad"
                  placeholderTextColor="#94A3B8"
                  value={destination}
                  onChangeText={(text) => {
                    setDestination(text);
                    if (formErrors.destination) setFormErrors((p) => ({ ...p, destination: null }));
                  }}
                />
                {destination.length > 0 && (
                  <TouchableOpacity onPress={() => setDestination('')}>
                    <Ionicons name="close-circle" size={16} color="#94A3B8" />
                  </TouchableOpacity>
                )}
              </View>
              {formErrors.destination && (
                <Text style={styles.inlineErrorText}>{formErrors.destination}</Text>
              )}
            </View>
          </View>

          {/* 4 & 5. Start Date & Return Date: 2-column cards */}
          <View style={styles.twoColumnRow}>
            {/* Start Date */}
            <TouchableOpacity
              style={[styles.twoColumnCard, formErrors.dates && styles.inputErrorBorder]}
              onPress={() => openCalendarModal('plan', 'departure')}
              activeOpacity={0.7}
            >
              <View style={styles.twoColumnHeader}>
                <Ionicons name="calendar-outline" size={16} color="#0A84FF" />
                <Text style={styles.twoColumnLabel}>Start Date *</Text>
              </View>
              <Text style={dateFrom ? styles.twoColumnValue : styles.twoColumnPlaceholder} numberOfLines={1}>
                {dateFrom ? formatSingleDateIN(dateFrom) : 'Select date'}
              </Text>
            </TouchableOpacity>

            {/* Return Date */}
            <TouchableOpacity
              style={[styles.twoColumnCard, formErrors.dates && styles.inputErrorBorder]}
              onPress={() => openCalendarModal('plan', 'return')}
              activeOpacity={0.7}
            >
              <View style={styles.twoColumnHeader}>
                <Ionicons name="calendar-outline" size={16} color="#0A84FF" />
                <Text style={styles.twoColumnLabel}>End Date *</Text>
              </View>
              <Text style={dateTo ? styles.twoColumnValue : styles.twoColumnPlaceholder} numberOfLines={1}>
                {dateTo ? formatSingleDateIN(dateTo) : 'Select date'}
              </Text>
            </TouchableOpacity>
          </View>
          {formErrors.dates && (
            <Text style={[styles.inlineErrorText, { marginTop: -4, marginBottom: 12 }]}>{formErrors.dates}</Text>
          )}

          {/* 6 & 7. Travel Style & Transport: 2-column dropdowns */}
          <View style={styles.twoColumnRow}>
            {/* Travel Style */}
            <TouchableOpacity
              style={styles.twoColumnCard}
              onPress={() => openOptionPicker('Select Travel Style', TRAVEL_STYLES, setTravelStyle)}
              activeOpacity={0.7}
            >
              <View style={styles.twoColumnHeader}>
                <Ionicons name="compass-outline" size={16} color="#0A84FF" />
                <Text style={styles.twoColumnLabel}>Travel Style *</Text>
              </View>
              <View style={styles.twoColumnValueRow}>
                <Text style={styles.twoColumnValue} numberOfLines={1}>{travelStyle}</Text>
                <Ionicons name="chevron-down" size={14} color="#64748B" />
              </View>
            </TouchableOpacity>

            {/* Transport */}
            <TouchableOpacity
              style={styles.twoColumnCard}
              onPress={() => openOptionPicker('Select Transport Mode', TRANSPORT_OPTIONS, setTransport)}
              activeOpacity={0.7}
            >
              <View style={styles.twoColumnHeader}>
                <Ionicons name="car-outline" size={16} color="#0A84FF" />
                <Text style={styles.twoColumnLabel}>Transport *</Text>
              </View>
              <View style={styles.twoColumnValueRow}>
                <Text style={styles.twoColumnValue} numberOfLines={1}>{transport}</Text>
                <Ionicons name="chevron-down" size={14} color="#64748B" />
              </View>
            </TouchableOpacity>
          </View>

          {/* 8 & 9. Budget & Group Size: 2-column dropdowns */}
          <View style={styles.twoColumnRow}>
            {/* Budget */}
            <TouchableOpacity
              style={styles.twoColumnCard}
              onPress={() => openOptionPicker('Estimated Budget (per person)', BUDGET_OPTIONS, setBudget)}
              activeOpacity={0.7}
            >
              <View style={styles.twoColumnHeader}>
                <Ionicons name="wallet-outline" size={16} color="#0A84FF" />
                <Text style={styles.twoColumnLabel}>Budget (per person) *</Text>
              </View>
              <View style={styles.twoColumnValueRow}>
                <Text style={styles.twoColumnValue} numberOfLines={1}>{budget}</Text>
                <Ionicons name="chevron-down" size={14} color="#64748B" />
              </View>
            </TouchableOpacity>

            {/* Group Size */}
            <TouchableOpacity
              style={styles.twoColumnCard}
              onPress={() => openOptionPicker('Select Group Size', GROUP_SIZE_OPTIONS, setGroupSize)}
              activeOpacity={0.7}
            >
              <View style={styles.twoColumnHeader}>
                <Ionicons name="people-outline" size={16} color="#0A84FF" />
                <Text style={styles.twoColumnLabel}>Group Size *</Text>
              </View>
              <View style={styles.twoColumnValueRow}>
                <Text style={styles.twoColumnValue} numberOfLines={1}>{groupSize}</Text>
                <Ionicons name="chevron-down" size={14} color="#64748B" />
              </View>
            </TouchableOpacity>
          </View>

          {/* 10. Accommodation */}
          <TouchableOpacity
            style={styles.singleRowCard}
            onPress={() => openOptionPicker('Select Accommodation Type', ACCOMMODATION_OPTIONS, setAccommodation)}
            activeOpacity={0.7}
          >
            <View style={styles.singleRowLeft}>
              <Ionicons name="bed-outline" size={18} color="#0A84FF" />
              <View style={{ marginLeft: 10 }}>
                <Text style={styles.singleRowLabel}>Accommodation</Text>
                <Text style={styles.singleRowValue}>{accommodation}</Text>
              </View>
            </View>
            <Ionicons name="chevron-forward" size={16} color="#94A3B8" />
          </TouchableOpacity>

          {/* 11. About the Trip */}
          <View style={styles.fullWidthCard}>
            <View style={styles.fieldLabelRow}>
              <Ionicons name="document-text-outline" size={16} color="#0A84FF" />
              <Text style={styles.fieldLabel}>About the Trip</Text>
            </View>
            <TextInput
              style={styles.textAreaInput}
              placeholder="Short description, highlights, route stops or itinerary..."
              placeholderTextColor="#94A3B8"
              multiline
              numberOfLines={4}
              maxLength={300}
              value={description}
              onChangeText={setDescription}
            />
            <Text style={styles.characterCountText}>{description.length} / 300</Text>
          </View>

          {/* 12. Join Approval Setting */}
          <View style={styles.switchRowCard}>
            <View style={styles.switchLabelBlock}>
              <Ionicons name="shield-checkmark-outline" size={18} color="#0A84FF" />
              <View style={{ marginLeft: 10 }}>
                <Text style={styles.switchMainLabel}>Join Approval</Text>
                <Text style={styles.switchSubLabel}>Require my approval before travelers join</Text>
              </View>
            </View>
            <Switch
              value={requireApproval}
              onValueChange={setRequireApproval}
              trackColor={{ false: '#CBD5E1', true: '#0A84FF' }}
              thumbColor="#FFFFFF"
            />
          </View>

          {/* 13. Create / Save Trip Primary Button */}
          <TouchableOpacity
            style={[styles.primaryActionBtn, isPosting && styles.primaryActionBtnDisabled]}
            onPress={handleSaveTrip}
            disabled={isPosting}
            activeOpacity={0.8}
          >
            {isPosting ? (
              <ActivityIndicator color="#FFFFFF" size="small" />
            ) : (
              <Text style={styles.primaryActionBtnText}>
                {editingTripId ? 'Save Trip Changes' : 'Create Trip'}
              </Text>
            )}
          </TouchableOpacity>
        </ScrollView>
      </View>
    );
  };

  // ==========================================================================
  // RENDER SCREEN C: TRIP DETAILS
  // ==========================================================================
  const renderDetailsScreen = () => {
    if (!selectedTrip) return null;
    const trip = selectedTrip;

    const coverSource = trip.cover_url
      ? { uri: trip.cover_url }
      : getDestinationImage(trip.destination || 'coorg');
    const isSaved = savedTripIds.has(trip.id);
    const isHost = user?.id && trip.user_id === user.id;
    const isJoined = joinedTripIds.has(trip.id);
    const isPending = pendingTripIds.has(trip.id);
    const isCancelled = trip.status === 'cancelled';
    const hostName = trip.host?.name || 'Fellow Traveler';
    const hostAvatar = trip.host?.avatar ? { uri: trip.host.avatar } : null;
    const daysCount = getTripDaysCount(trip.date_from, trip.date_to);

    return (
      <View style={[styles.screenRoot, { backgroundColor: '#FFFFFF' }]}>
        <ScrollView
          style={styles.detailsScrollView}
          contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 12) + 172 }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* Top Hero Image Gallery (Single image = no dots; Multi-image = real swipeable gallery) */}
          <View style={styles.detailsHeroContainer}>
            <TripImageGallery trip={trip} height={280} />

            {/* Top Navigation Overlays */}
            <View style={[styles.detailsHeroTopBar, { paddingTop: Math.max(insets.top, 16) + 4 }]}>
              {/* Back Button */}
              <TouchableOpacity
                style={styles.detailsHeroCircleBtn}
                onPress={() => setCurrentScreen('join')}
                activeOpacity={0.8}
              >
                <Ionicons name="arrow-back" size={20} color="#0F172A" />
              </TouchableOpacity>

              {/* Right Action Buttons */}
              <View style={styles.detailsHeroRightActions}>
                <TouchableOpacity
                  style={styles.detailsHeroCircleBtn}
                  onPress={() => handleShareTrip(trip)}
                  activeOpacity={0.8}
                >
                  <Ionicons name="share-outline" size={20} color="#0F172A" />
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.detailsHeroCircleBtn, { marginLeft: 10 }]}
                  onPress={() => handleToggleSave(trip.id)}
                  activeOpacity={0.8}
                >
                  <Ionicons
                    name={isSaved ? 'heart' : 'heart-outline'}
                    size={20}
                    color={isSaved ? '#EF4444' : '#0F172A'}
                  />
                </TouchableOpacity>
              </View>
            </View>
          </View>

          {/* Details Content Sheet */}
          <View style={styles.detailsContentSheet}>
            {/* Cancelled Banner if applicable */}
            {isCancelled && (
              <View style={styles.cancelledBannerCard}>
                <Ionicons name="alert-circle" size={20} color="#EF4444" />
                <View style={{ marginLeft: 10, flex: 1 }}>
                  <Text style={styles.cancelledBannerTitle}>This Trip Has Been Cancelled</Text>
                  {trip.cancellation_reason ? (
                    <Text style={styles.cancelledBannerReason}>Reason: {trip.cancellation_reason}</Text>
                  ) : null}
                </View>
              </View>
            )}

            {/* Trip Title */}
            <Text style={styles.detailsTripTitle}>{trip.title || `${trip.destination} Journey`}</Text>

            {/* Starting City -> Destination Route */}
            <View style={[styles.detailsRouteBadge, styles.detailsRouteBox]}>
              <Ionicons name="navigate-circle" size={18} color="#0A84FF" />
              <Text style={styles.detailsRouteText}>
                {trip.starting_location
                  ? `${trip.starting_location}  →  ${trip.destination}`
                  : `Flexible Departure  →  ${trip.destination}`}
              </Text>
            </View>

            {/* Host Information Card */}
            <View style={styles.hostCardContainer}>
              <View style={styles.hostAvatarWrapper}>
                {hostAvatar ? (
                  <Image source={hostAvatar} style={styles.hostAvatarImage} />
                ) : (
                  <View style={styles.hostAvatarFallback}>
                    <Text style={styles.hostAvatarInitials}>{hostName.charAt(0).toUpperCase()}</Text>
                  </View>
                )}
              </View>
              <View style={styles.hostInfoBlock}>
                <View style={styles.hostNameRow}>
                  <Text style={styles.hostedByPrefix}>Hosted by </Text>
                  <Text style={styles.hostNameText}>{isHost ? 'You (Admin)' : hostName}</Text>
                  {trip.host?.is_verified && (
                    <Ionicons name="checkmark-circle" size={15} color="#0A84FF" style={{ marginLeft: 4 }} />
                  )}
                </View>
                <Text style={styles.hostSubText}>
                  {isHost ? 'Trip Organizer' : 'Verified MaybeWe Traveler'}
                </Text>
              </View>
            </View>

            {/* 3-Column Highlights Card */}
            <View style={styles.detailsThreeColumnCard}>
              {/* Column 1: Dates */}
              <View style={styles.detailsColumnItem}>
                <Ionicons name="calendar-outline" size={18} color="#0A84FF" />
                <Text style={styles.detailsColumnValue}>
                  {formatTripDateRangeIN(trip.date_from, trip.date_to)}
                </Text>
                <Text style={styles.detailsColumnLabel}>({daysCount} Days)</Text>
              </View>

              <View style={styles.detailsColumnDivider} />

              {/* Column 2: Spots */}
              <View style={styles.detailsColumnItem}>
                <Ionicons name="people-outline" size={18} color="#0A84FF" />
                <Text style={styles.detailsColumnValue}>
                  {selectedTripMembers.length > 0 ? `${selectedTripMembers.length} joined` : trip.group_size || '4 – 8 spots'}
                </Text>
                <Text style={styles.detailsColumnLabel}>Group Size</Text>
              </View>

              <View style={styles.detailsColumnDivider} />

              {/* Column 3: Budget */}
              <View style={styles.detailsColumnItem}>
                <Ionicons name="wallet-outline" size={18} color="#0A84FF" />
                <Text style={styles.detailsColumnValue}>
                  {trip.budget || (trip.estimated_budget ? `₹${trip.estimated_budget}` : '₹5,000 – 7,000')}
                </Text>
                <Text style={styles.detailsColumnLabel}>per person</Text>
              </View>
            </View>

            {/* Tag Badges: Style, Transport, Accommodation */}
            <View style={styles.detailsTagsRow}>
              {/* Style Badge */}
              <View style={styles.detailsTagPill}>
                <Ionicons name={getTravelStyleBadge(trip.travel_style).icon} size={15} color="#0A84FF" />
                <Text style={styles.detailsTagText}>{trip.travel_style || 'Adventure'}</Text>
              </View>

              {/* Transport Badge */}
              <View style={styles.detailsTagPill}>
                <Ionicons name="car-outline" size={15} color="#0A84FF" />
                <Text style={styles.detailsTagText}>{trip.transport || 'Car'}</Text>
              </View>

              {/* Accommodation Badge */}
              <View style={styles.detailsTagPill}>
                <Ionicons name="bed-outline" size={15} color="#0A84FF" />
                <Text style={styles.detailsTagText}>{trip.accommodation || 'Homestay'}</Text>
              </View>
            </View>

            {/* About this Trip */}
            <View style={styles.detailsSectionBlock}>
              <Text style={styles.detailsSectionTitle}>About this Trip</Text>
              <Text style={styles.detailsSectionBody}>
                {trip.description ||
                  trip.looking_for ||
                  `Join fellow travelers for an unforgettable journey exploring ${trip.destination}. Connect, share memories, and travel together.`}
              </Text>
            </View>

            {/* Trip Group Chat Card */}
            <TouchableOpacity
              style={styles.detailsChatAccessCard}
              onPress={() => handleOpenTripChat(trip)}
              activeOpacity={0.8}
            >
              <View style={styles.detailsChatAccessLeft}>
                <View style={styles.chatIconBadge}>
                  <Ionicons name="chatbubbles" size={22} color="#0A84FF" />
                </View>
                <View style={{ marginLeft: 12, flex: 1 }}>
                  <Text style={styles.detailsChatAccessTitle}>Trip Travel Circle</Text>
                  <Text style={styles.detailsChatAccessSub}>
                    {isHost || isJoined
                      ? 'Open real-time group chat with all travelers'
                      : 'Dedicated chat unlocks upon joining this trip'}
                  </Text>
                </View>
              </View>
              <Ionicons name="chevron-forward" size={18} color="#0A84FF" />
            </TouchableOpacity>

            {/* Trip Planner Plus (Timeline, Budget Intelligence, Packing Checklist) */}
            <TouchableOpacity
              style={styles.detailsPlannerPlusCard}
              onPress={() => setTripPlannerPlusVisible(true)}
              activeOpacity={0.8}
            >
              <View style={styles.detailsPlannerPlusLeft}>
                <View style={[styles.chatIconBadge, { backgroundColor: '#EFF6FF' }]}>
                  <Ionicons name="map-outline" size={22} color="#0A84FF" />
                </View>
                <View style={{ marginLeft: 12, flex: 1 }}>
                  <Text style={styles.detailsPlannerPlusTitle}>
                    Itinerary ({daysCount} Days) • Trip Planner Plus
                  </Text>
                  <Text style={styles.detailsPlannerPlusSub}>
                    Day-by-day Itinerary • Budget Intelligence • Packing Checklist
                  </Text>
                </View>
              </View>
              <Ionicons name="chevron-forward" size={18} color="#0A84FF" />
            </TouchableOpacity>

            {/* Host Review: Pending Join Requests */}
            {isHost && selectedTripRequests.length > 0 && (
              <View style={styles.pendingRequestsReviewSection}>
                <Text style={styles.detailsSectionTitle}>
                  Pending Join Requests ({selectedTripRequests.length})
                </Text>
                {selectedTripRequests.map((req) => (
                  <View key={req.id} style={styles.requestReviewCard}>
                    <TouchableOpacity
                      style={styles.requestUserInfoRow}
                      activeOpacity={0.75}
                      onPress={() => {
                        if (req.user_id) router.push(`/profile/${req.user_id}`);
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={`View ${req.user_name || 'traveler'} profile`}
                    >
                      <Avatar uri={req.user_avatar} name={req.user_name || 'Traveler'} size={40} />
                      <View style={{ marginLeft: 10, flex: 1 }}>
                        <Text style={styles.requestUserName}>{req.user_name}</Text>
                        <Text style={styles.requestViewProfileHint}>Tap to view profile</Text>
                        {req.note ? <Text style={styles.requestUserNote}>"{req.note}"</Text> : null}
                      </View>
                      <Ionicons name="chevron-forward" size={16} color="#94A3B8" />
                    </TouchableOpacity>
                    <View style={styles.requestActionsRow}>
                      <TouchableOpacity
                        style={[styles.requestBtn, styles.requestAcceptBtn]}
                        onPress={() => handleRespondToRequest(trip, req.user_id, 'accept')}
                      >
                        <Text style={styles.requestAcceptBtnText}>Accept & Add to Group</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[styles.requestBtn, styles.requestDeclineBtn]}
                        onPress={() => handleRespondToRequest(trip, req.user_id, 'reject')}
                      >
                        <Text style={styles.requestDeclineBtnText}>Decline</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                ))}
              </View>
            )}

            {/* Admin Management Section */}
            {isHost && (
              <View style={styles.adminManagementCard}>
                <Text style={styles.adminManagementTitle}>Trip Host Controls</Text>
                <View style={styles.adminActionButtonsRow}>
                  <TouchableOpacity
                    style={[styles.adminActionBtn, styles.adminEditBtn]}
                    onPress={() => handleOpenEditTrip(trip)}
                  >
                    <Ionicons name="create-outline" size={16} color="#0A84FF" />
                    <Text style={styles.adminEditBtnText}>Edit Trip</Text>
                  </TouchableOpacity>

                  {!isCancelled && (
                    <TouchableOpacity
                      style={[styles.adminActionBtn, styles.adminCancelBtn]}
                      onPress={() => handleOpenCancellationModal(trip)}
                    >
                      <Ionicons name="close-circle-outline" size={16} color="#EF4444" />
                      <Text style={styles.adminCancelBtnText}>Cancel Trip</Text>
                    </TouchableOpacity>
                  )}
                </View>
              </View>
            )}
          </View>
        </ScrollView>

        {/* Bottom Floating Action Bar (Positioned cleanly above the floating tab bar!) */}
        <View style={[styles.detailsBottomActionBar, { paddingBottom: Math.max(insets.bottom, 12) + 88 }]}>
          {isHost ? (
            <TouchableOpacity
              style={[styles.primaryActionBtn, { backgroundColor: '#0A84FF' }]}
              onPress={() => handleOpenTripChat(trip)}
              activeOpacity={0.8}
            >
              <Ionicons name="chatbubbles" size={18} color="#FFFFFF" style={{ marginRight: 8 }} />
              <Text style={styles.primaryActionBtnText}>Open Trip Group Chat</Text>
            </TouchableOpacity>
          ) : isCancelled ? (
            <View style={[styles.primaryActionBtn, { backgroundColor: '#94A3B8' }]}>
              <Text style={styles.primaryActionBtnText}>Trip Cancelled</Text>
            </View>
          ) : isJoined ? (
            <TouchableOpacity
              style={[styles.primaryActionBtn, { backgroundColor: '#10B981' }]}
              onPress={() => handleOpenTripChat(trip)}
              activeOpacity={0.8}
            >
              <Ionicons name="checkmark-circle" size={18} color="#FFFFFF" style={{ marginRight: 8 }} />
              <Text style={styles.primaryActionBtnText}>Joined • Open Group Chat</Text>
            </TouchableOpacity>
          ) : isPending ? (
            <View style={[styles.primaryActionBtn, { backgroundColor: '#F59E0B' }]}>
              <Ionicons name="time-outline" size={18} color="#FFFFFF" style={{ marginRight: 8 }} />
              <Text style={styles.primaryActionBtnText}>Requested</Text>
            </View>
          ) : declinedTripIds.has(trip.id) ? (
            <View style={[styles.primaryActionBtn, { backgroundColor: '#EF4444' }]}>
              <Ionicons name="close-circle-outline" size={18} color="#FFFFFF" style={{ marginRight: 8 }} />
              <Text style={styles.primaryActionBtnText}>Declined</Text>
            </View>
          ) : (
            <TouchableOpacity
              style={styles.primaryActionBtn}
              onPress={() => handleRequestToJoin(trip)}
              activeOpacity={0.8}
            >
              <Text style={styles.primaryActionBtnText}>Request to Join</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
    );
  };

  // ==========================================================================
  // RENDER SCREEN A: DISCOVERY / MY TRIPS
  // ==========================================================================
  const renderJoinScreen = () => (
    <View style={styles.screenRoot}>
      {/* Soft Blue Top Gradient */}
      <LinearGradient
        colors={['#E0F2FE', '#F0F9FF', '#FFFFFF']}
        style={[styles.topGradientBg, { height: 260 }]}
      />

      <ScrollView
        style={styles.exploreScrollView}
        contentContainerStyle={[styles.exploreContentContainer, { paddingBottom: insets.bottom + 110 }]}
        showsVerticalScrollIndicator={false}
      >
        {/* App Header: MaybeWe Brand Logo, Notifications & User Avatar */}
        <View style={[styles.appHeaderRow, { paddingTop: Math.max(insets.top, 16) + 4 }]}>
          <MaybeWeBrandLogo width={120} height={38} />

          <View style={styles.appHeaderRight}>
            <TouchableOpacity
              style={styles.headerIconButton}
              onPress={() => router.push('/(tabs)/profile')}
              activeOpacity={0.7}
            >
              <Ionicons name="notifications-outline" size={22} color="#0F172A" />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.headerAvatarButton}
              onPress={() => router.push('/(tabs)/profile')}
              activeOpacity={0.7}
            >
              {profile?.avatar_url ? (
                <Image source={{ uri: profile.avatar_url }} style={styles.headerAvatarImg} />
              ) : (
                <View style={styles.headerAvatarFallback}>
                  <Text style={styles.headerAvatarText}>
                    {(profile?.full_name || user?.email || 'M').charAt(0).toUpperCase()}
                  </Text>
                </View>
              )}
            </TouchableOpacity>
          </View>
        </View>

        {/* Top Segmented Switcher: Explore Trips <-> My Trips */}
        <View style={styles.segmentedControlContainer}>
          <TouchableOpacity
            style={[styles.segmentedTab, activeTab === 'explore' && styles.segmentedTabActive]}
            onPress={() => setActiveTab('explore')}
            activeOpacity={0.8}
          >
            <Ionicons
              name="compass-outline"
              size={16}
              color={activeTab === 'explore' ? '#0A84FF' : '#64748B'}
              style={{ marginRight: 6 }}
            />
            <Text style={[styles.segmentedTabText, activeTab === 'explore' && styles.segmentedTabTextActive]}>
              Explore Trips
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.segmentedTab, activeTab === 'my-trips' && styles.segmentedTabActive]}
            onPress={() => setActiveTab('my-trips')}
            activeOpacity={0.8}
          >
            <Ionicons
              name="briefcase-outline"
              size={16}
              color={activeTab === 'my-trips' ? '#0A84FF' : '#64748B'}
              style={{ marginRight: 6 }}
            />
            <Text style={[styles.segmentedTabText, activeTab === 'my-trips' && styles.segmentedTabTextActive]}>
              My Trips ({myTripsLists.created.length + myTripsLists.joined.length})
            </Text>
          </TouchableOpacity>
        </View>

        {/* Quick Action Bar: Plan a Trip Primary Button */}
        <View style={styles.quickActionBar}>
          <TouchableOpacity
            style={styles.quickPlanBtn}
            onPress={handleOpenCreateTrip}
            activeOpacity={0.8}
          >
            <Ionicons name="add-circle" size={18} color="#FFFFFF" style={{ marginRight: 6 }} />
            <Text style={styles.quickPlanBtnText}>Plan a Trip</Text>
          </TouchableOpacity>
        </View>

        {/* ==================== EXPLORE TRIPS VIEW ==================== */}
        {activeTab === 'explore' && (
          <View>
            {/* Screen Title & Subtitle */}
            <View style={styles.titleSectionBlock}>
              <Text style={styles.screenMainTitle}>Join a Trip</Text>
              <Text style={styles.screenSubTitle}>
                Explore trips planned by fellow travelers and be part of their journey.
              </Text>
            </View>

            {/* FROM -> TO Travel Route Search Card */}
            <View style={styles.routeSearchCard}>
              {/* Departing From Row */}
              <View style={styles.routeInputRow}>
                <Ionicons name="radio-button-on" size={18} color="#0A84FF" />
                <TextInput
                  style={styles.routeTextInput}
                  placeholder="Where are you starting? (e.g. Bengaluru)"
                  placeholderTextColor="#94A3B8"
                  value={searchFrom}
                  onChangeText={setSearchFrom}
                />
                {searchFrom.length > 0 && (
                  <TouchableOpacity onPress={() => setSearchFrom('')} style={{ padding: 4 }}>
                    <Ionicons name="close-circle" size={16} color="#94A3B8" />
                  </TouchableOpacity>
                )}
              </View>

              {/* Route Swap & Divider Row */}
              <View style={styles.routeDividerRow}>
                <View style={styles.routeDividerLine} />
                <TouchableOpacity
                  style={styles.routeSwapCircleBtn}
                  onPress={handleSwapRoute}
                  activeOpacity={0.7}
                  accessibilityLabel="Swap departure and destination"
                >
                  <Ionicons name="swap-vertical" size={18} color="#0A84FF" />
                </TouchableOpacity>
                <View style={styles.routeDividerLine} />
              </View>

              {/* Going To Row */}
              <View style={styles.routeInputRow}>
                <Ionicons name="navigate-circle" size={18} color="#0A84FF" />
                <TextInput
                  style={styles.routeTextInput}
                  placeholder="Where do you want to go? (e.g. Coorg)"
                  placeholderTextColor="#94A3B8"
                  value={searchTo}
                  onChangeText={setSearchTo}
                />
                {searchTo.length > 0 && (
                  <TouchableOpacity onPress={() => setSearchTo('')} style={{ padding: 4 }}>
                    <Ionicons name="close-circle" size={16} color="#94A3B8" />
                  </TouchableOpacity>
                )}
              </View>
            </View>

            {/* Filter Pills: All, Dates, Style, Transport */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.filterPillsScroll}
            >
              {/* All / Reset Pill */}
              <TouchableOpacity
                style={[styles.filterPill, !hasActiveFilters && styles.filterPillActive]}
                onPress={handleClearAllFilters}
                activeOpacity={0.7}
              >
                <Text style={[styles.filterPillText, !hasActiveFilters && styles.filterPillTextActive]}>
                  All
                </Text>
              </TouchableOpacity>

              {/* Dates Filter Pill */}
              <TouchableOpacity
                style={[styles.filterPill, (filterDateFrom || filterDateTo) && styles.filterPillActive]}
                onPress={() => openCalendarModal('filter', 'departure')}
                activeOpacity={0.7}
              >
                <Ionicons
                  name="calendar-outline"
                  size={14}
                  color={filterDateFrom ? '#FFFFFF' : '#475569'}
                  style={{ marginRight: 5 }}
                />
                <Text
                  style={[
                    styles.filterPillText,
                    (filterDateFrom || filterDateTo) && styles.filterPillTextActive,
                  ]}
                >
                  {filterDateFrom ? formatTripDateRangeIN(filterDateFrom, filterDateTo) : 'Dates'}
                </Text>
                {filterDateFrom ? (
                  <TouchableOpacity
                    onPress={(e) => {
                      e.stopPropagation();
                      setFilterDateFrom('');
                      setFilterDateTo('');
                    }}
                    style={{ marginLeft: 4 }}
                  >
                    <Ionicons name="close-circle" size={14} color="#FFFFFF" />
                  </TouchableOpacity>
                ) : null}
              </TouchableOpacity>

              {/* Travel Style Filter Pill */}
              <TouchableOpacity
                style={[styles.filterPill, filterStyle && styles.filterPillActive]}
                onPress={() => openOptionPicker('Filter by Travel Style', TRAVEL_STYLES, setFilterStyle)}
                activeOpacity={0.7}
              >
                <Ionicons
                  name="compass-outline"
                  size={14}
                  color={filterStyle ? '#FFFFFF' : '#475569'}
                  style={{ marginRight: 5 }}
                />
                <Text style={[styles.filterPillText, filterStyle && styles.filterPillTextActive]}>
                  {filterStyle || 'Style'}
                </Text>
                {filterStyle ? (
                  <TouchableOpacity
                    onPress={(e) => {
                      e.stopPropagation();
                      setFilterStyle('');
                    }}
                    style={{ marginLeft: 4 }}
                  >
                    <Ionicons name="close-circle" size={14} color="#FFFFFF" />
                  </TouchableOpacity>
                ) : null}
              </TouchableOpacity>

              {/* Transport Filter Pill */}
              <TouchableOpacity
                style={[styles.filterPill, filterTransport && styles.filterPillActive]}
                onPress={() => openOptionPicker('Filter by Transport', TRANSPORT_OPTIONS, setFilterTransport)}
                activeOpacity={0.7}
              >
                <Ionicons
                  name="car-outline"
                  size={14}
                  color={filterTransport ? '#FFFFFF' : '#475569'}
                  style={{ marginRight: 5 }}
                />
                <Text style={[styles.filterPillText, filterTransport && styles.filterPillTextActive]}>
                  {filterTransport || 'Transport'}
                </Text>
                {filterTransport ? (
                  <TouchableOpacity
                    onPress={(e) => {
                      e.stopPropagation();
                      setFilterTransport('');
                    }}
                    style={{ marginLeft: 4 }}
                  >
                    <Ionicons name="close-circle" size={14} color="#FFFFFF" />
                  </TouchableOpacity>
                ) : null}
              </TouchableOpacity>
            </ScrollView>

            {/* Trips List / Honest Empty State */}
            {loading ? (
              <View style={styles.loadingContainer}>
                <ActivityIndicator size="large" color="#0A84FF" />
                <Text style={styles.loadingText}>Discovering active travel journeys...</Text>
              </View>
            ) : filteredExploreTrips.length === 0 ? (
              <View style={styles.emptyStateCard}>
                <View style={styles.emptyStateIconCircle}>
                  <Ionicons name="compass-outline" size={36} color="#0A84FF" />
                </View>
                <Text style={styles.emptyStateTitle}>
                  {hasActiveFilters ? 'No matching trips found' : 'No Trips Planned Yet'}
                </Text>
                <Text style={styles.emptyStateSubText}>
                  {hasActiveFilters
                    ? 'No trips currently match your route and filter selection. Try adjusting your search or create your own trip!'
                    : 'No active community trips right now. Be the first to start a journey!'}
                </Text>
                <View style={styles.emptyStateActionsRow}>
                  {hasActiveFilters && (
                    <TouchableOpacity style={styles.emptyStateClearBtn} onPress={handleClearAllFilters}>
                      <Text style={styles.emptyStateClearBtnText}>Clear Filters</Text>
                    </TouchableOpacity>
                  )}
                  <TouchableOpacity style={styles.emptyStatePlanBtn} onPress={handleOpenCreateTrip}>
                    <Text style={styles.emptyStatePlanBtnText}>Plan a Trip</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : (
              <View style={styles.tripsCardList}>
                {filteredExploreTrips.map((trip) => {
                  const cover = trip.cover_url
                    ? { uri: trip.cover_url }
                    : getDestinationImage(trip.destination || 'coorg');
                  const isSaved = savedTripIds.has(trip.id);
                  const isHost = user?.id && trip.user_id === user.id;
                  const isJoined = joinedTripIds.has(trip.id);
                  const isPending = pendingTripIds.has(trip.id);
                  const styleBadge = getTravelStyleBadge(trip.travel_style);
                  const days = getTripDaysCount(trip.date_from, trip.date_to);

                  return (
                    <TouchableOpacity
                      key={trip.id}
                      style={styles.tripCardRoot}
                      onPress={() => {
                        setSelectedTrip(trip);
                        loadTripDetailsExtra(trip);
                        setCurrentScreen('details');
                      }}
                      activeOpacity={0.92}
                    >
                      {/* Top Card Image Banner */}
                      <View style={styles.cardImageContainer}>
                        <Image source={cover} style={styles.cardCoverImage} resizeMode="cover" />

                        {/* Travel Style Badge on Top Left */}
                        <View style={styles.cardStyleBadge}>
                          <Ionicons name={styleBadge.icon} size={13} color="#FFFFFF" />
                          <Text style={styles.cardStyleBadgeText}>{styleBadge.label}</Text>
                        </View>

                        {/* Wishlist Heart on Top Right */}
                        <TouchableOpacity
                          style={styles.cardHeartBtn}
                          onPress={() => handleToggleSave(trip.id)}
                          activeOpacity={0.8}
                        >
                          <Ionicons
                            name={isSaved ? 'heart' : 'heart-outline'}
                            size={18}
                            color={isSaved ? '#EF4444' : '#FFFFFF'}
                          />
                        </TouchableOpacity>
                      </View>

                      {/* Card Content Details */}
                      <View style={styles.cardContentSection}>
                        {/* Trip Title */}
                        <Text style={styles.cardTripTitle} numberOfLines={1}>
                          {trip.title || `${trip.destination} Journey`}
                        </Text>

                        {/* Starting City -> Destination Route */}
                        <View style={styles.cardRouteRow}>
                          <Ionicons name="location-outline" size={14} color="#0A84FF" />
                          <Text style={styles.cardRouteText} numberOfLines={1}>
                            {trip.starting_location
                              ? `${trip.starting_location}  →  ${trip.destination}`
                              : trip.destination}
                          </Text>
                        </View>

                        {/* Dates & Duration */}
                        <View style={styles.cardDateRow}>
                          <Ionicons name="calendar-outline" size={14} color="#64748B" />
                          <Text style={styles.cardDateText}>
                            {formatTripDateRangeIN(trip.date_from, trip.date_to)} ({days} Days)
                          </Text>
                        </View>

                        {/* Spots & Budget Row */}
                        <View style={styles.cardFooterStatsRow}>
                          {/* Left: Avatar Stack & Spots */}
                          <View style={styles.cardSpotsLeft}>
                            <View style={styles.cardAvatarStack}>
                              <View style={[styles.cardMiniAvatar, { backgroundColor: '#0A84FF', zIndex: 3 }]}>
                                <Text style={styles.cardMiniAvatarText}>
                                  {(trip.host?.name || 'H').charAt(0).toUpperCase()}
                                </Text>
                              </View>
                              <View
                                style={[
                                  styles.cardMiniAvatar,
                                  { backgroundColor: '#38BDF8', marginLeft: -8, zIndex: 2 },
                                ]}
                              >
                                <Text style={styles.cardMiniAvatarText}>M</Text>
                              </View>
                            </View>
                            <Text style={styles.cardSpotsText}>
                              {trip.group_size ? `${trip.group_size} spots` : '4 / 8 spots'}
                            </Text>
                          </View>

                          {/* Right: Budget */}
                          <Text style={styles.cardBudgetText}>
                            {trip.budget || (trip.estimated_budget ? `₹${trip.estimated_budget}` : '₹5,000 – 7,000')}
                          </Text>
                        </View>
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </View>
            )}
          </View>
        )}

        {/* ==================== MY TRIPS VIEW ==================== */}
        {activeTab === 'my-trips' && (
          <View>
            {/* Screen Title */}
            <View style={styles.titleSectionBlock}>
              <Text style={styles.screenMainTitle}>My Trips</Text>
              <Text style={styles.screenSubTitle}>
                Manage trips you organized, joined journeys, and pending applications.
              </Text>
            </View>

            {/* Sub-tabs: Created, Joined, Pending, Cancelled */}
            <View style={styles.myTripsSubTabsRow}>
              <TouchableOpacity
                style={[styles.myTripsSubTabBtn, myTripsSubTab === 'created' && styles.myTripsSubTabActive]}
                onPress={() => setMyTripsSubTab('created')}
              >
                <Text style={[styles.myTripsSubTabText, myTripsSubTab === 'created' && styles.myTripsSubTabTextActive]}>
                  Created ({myTripsLists.created.length})
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.myTripsSubTabBtn, myTripsSubTab === 'joined' && styles.myTripsSubTabActive]}
                onPress={() => setMyTripsSubTab('joined')}
              >
                <Text style={[styles.myTripsSubTabText, myTripsSubTab === 'joined' && styles.myTripsSubTabTextActive]}>
                  Joined ({myTripsLists.joined.length})
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.myTripsSubTabBtn, myTripsSubTab === 'pending' && styles.myTripsSubTabActive]}
                onPress={() => setMyTripsSubTab('pending')}
              >
                <Text style={[styles.myTripsSubTabText, myTripsSubTab === 'pending' && styles.myTripsSubTabTextActive]}>
                  Pending ({myTripsLists.pending.length})
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.myTripsSubTabBtn, myTripsSubTab === 'cancelled' && styles.myTripsSubTabActive]}
                onPress={() => setMyTripsSubTab('cancelled')}
              >
                <Text style={[styles.myTripsSubTabText, myTripsSubTab === 'cancelled' && styles.myTripsSubTabTextActive]}>
                  Cancelled ({myTripsLists.cancelled.length})
                </Text>
              </TouchableOpacity>
            </View>

            {/* Render List for Selected Sub-tab */}
            {(() => {
              const currentList =
                myTripsSubTab === 'created'
                  ? myTripsLists.created
                  : myTripsSubTab === 'joined'
                  ? myTripsLists.joined
                  : myTripsSubTab === 'pending'
                  ? myTripsLists.pending
                  : myTripsLists.cancelled;

              if (currentList.length === 0) {
                return (
                  <View style={styles.emptyStateCard}>
                    <View style={styles.emptyStateIconCircle}>
                      <Ionicons
                        name={
                          myTripsSubTab === 'created'
                            ? 'trail-sign-outline'
                            : myTripsSubTab === 'joined'
                            ? 'people-outline'
                            : myTripsSubTab === 'pending'
                            ? 'time-outline'
                            : 'alert-circle-outline'
                        }
                        size={36}
                        color="#0A84FF"
                      />
                    </View>
                    <Text style={styles.emptyStateTitle}>
                      {myTripsSubTab === 'created'
                        ? 'No Trips Created Yet'
                        : myTripsSubTab === 'joined'
                        ? 'No Joined Trips Yet'
                        : myTripsSubTab === 'pending'
                        ? 'No Pending Requests'
                        : 'No Cancelled Trips'}
                    </Text>
                    <Text style={styles.emptyStateSubText}>
                      {myTripsSubTab === 'created'
                        ? 'Plan a new trip and invite travelers to join your journey!'
                        : myTripsSubTab === 'joined'
                        ? 'Explore upcoming trips and join groups travelling to your dream destinations.'
                        : myTripsSubTab === 'pending'
                        ? 'Trips you apply to will appear here until approved by the host.'
                        : 'Trips that were cancelled by you or hosts will be logged here.'}
                    </Text>
                    {myTripsSubTab === 'created' && (
                      <TouchableOpacity style={styles.emptyStatePlanBtn} onPress={handleOpenCreateTrip}>
                        <Text style={styles.emptyStatePlanBtnText}>Plan a Trip Now</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                );
              }

              return (
                <View style={styles.tripsCardList}>
                  {currentList.map((trip) => {
                    const cover = trip.cover_url
                      ? { uri: trip.cover_url }
                      : getDestinationImage(trip.destination || 'coorg');
                    const isHost = user?.id && trip.user_id === user.id;

                    return (
                      <View key={trip.id} style={styles.myTripManagementCard}>
                        {/* Top Thumbnail & Info */}
                        <TouchableOpacity
                          style={styles.myTripHeaderRow}
                          onPress={() => {
                            setSelectedTrip(trip);
                            loadTripDetailsExtra(trip);
                            setCurrentScreen('details');
                          }}
                          activeOpacity={0.8}
                        >
                          <Image source={cover} style={styles.myTripThumbImage} resizeMode="cover" />
                          <View style={styles.myTripInfoCol}>
                            <View style={styles.myTripBadgeRow}>
                              {isHost ? (
                                <View style={[styles.rolePill, { backgroundColor: '#EFF6FF' }]}>
                                  <Text style={[styles.rolePillText, { color: '#0A84FF' }]}>Host / Admin</Text>
                                </View>
                              ) : (
                                <View style={[styles.rolePill, { backgroundColor: '#F0FDF4' }]}>
                                  <Text style={[styles.rolePillText, { color: '#16A34A' }]}>Member</Text>
                                </View>
                              )}

                              {trip.status === 'cancelled' && (
                                <View style={[styles.rolePill, { backgroundColor: '#FEF2F2', marginLeft: 6 }]}>
                                  <Text style={[styles.rolePillText, { color: '#EF4444' }]}>Cancelled</Text>
                                </View>
                              )}
                            </View>

                            <Text style={styles.myTripTitleText} numberOfLines={1}>
                              {trip.title || `${trip.destination} Journey`}
                            </Text>

                            <Text style={styles.myTripRouteText} numberOfLines={1}>
                              {trip.starting_location
                                ? `${trip.starting_location}  →  ${trip.destination}`
                                : trip.destination}
                            </Text>

                            <Text style={styles.myTripDateText}>
                              {formatTripDateRangeIN(trip.date_from, trip.date_to)}
                            </Text>
                          </View>
                        </TouchableOpacity>

                        {/* Cancellation Reason if cancelled */}
                        {trip.status === 'cancelled' && trip.cancellation_reason ? (
                          <View style={styles.cancellationNoteBlock}>
                            <Text style={styles.cancellationNoteLabel}>Cancellation Reason:</Text>
                            <Text style={styles.cancellationNoteText}>{trip.cancellation_reason}</Text>
                          </View>
                        ) : null}

                        {/* Action Buttons Row */}
                        <View style={styles.myTripActionsRow}>
                          <TouchableOpacity
                            style={styles.myTripSecondaryActionBtn}
                            onPress={() => {
                              setSelectedTrip(trip);
                              loadTripDetailsExtra(trip);
                              setCurrentScreen('details');
                            }}
                          >
                            <Ionicons name="eye-outline" size={15} color="#0A84FF" />
                            <Text style={styles.myTripSecondaryActionText}>Details</Text>
                          </TouchableOpacity>

                          <TouchableOpacity
                            style={styles.myTripPrimaryActionBtn}
                            onPress={() => handleOpenTripChat(trip)}
                          >
                            <Ionicons name="chatbubbles-outline" size={15} color="#FFFFFF" />
                            <Text style={styles.myTripPrimaryActionText}>Group Chat</Text>
                          </TouchableOpacity>

                          {isHost && trip.status !== 'cancelled' && (
                            <TouchableOpacity
                              style={styles.myTripCancelActionBtn}
                              onPress={() => handleOpenCancellationModal(trip)}
                            >
                              <Ionicons name="close-circle-outline" size={15} color="#EF4444" />
                              <Text style={styles.myTripCancelActionText}>Cancel</Text>
                            </TouchableOpacity>
                          )}
                        </View>
                      </View>
                    );
                  })}
                </View>
              );
            })()}
          </View>
        )}
      </ScrollView>
    </View>
  );

  // ==========================================================================
  // ROOT COMPONENT RETURN & MODALS
  // ==========================================================================
  return (
    <View style={styles.screenRoot}>
      {currentScreen === 'plan' && renderPlanScreen()}
      {currentScreen === 'details' && selectedTrip && renderDetailsScreen()}
      {currentScreen === 'join' && renderJoinScreen()}

      {/* 1. Reusable Calendar Picker Modal */}
      <CalendarPickerModal
        visible={calendarVisible}
        onClose={() => setCalendarVisible(false)}
        onSelectRange={handleSelectDateRange}
        onSelect={handleSelectDateRange}
        initialDateFrom={calendarMode === 'plan' ? dateFrom : filterDateFrom}
        initialDepartureDate={calendarMode === 'plan' ? dateFrom : filterDateFrom}
        initialDateTo={calendarMode === 'plan' ? dateTo : filterDateTo}
        initialReturnDate={calendarMode === 'plan' ? dateTo : filterDateTo}
        activeField={calendarActiveField}
        title={calendarMode === 'plan' ? 'Select Trip Dates' : 'Filter by Dates'}
      />

      {/* 2. Reusable Options Picker Modal (Dropdowns) */}
      <Modal
        visible={pickerModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setPickerModalVisible(false)}
      >
        <TouchableOpacity
          style={styles.modalOverlay}
          activeOpacity={1}
          onPress={() => setPickerModalVisible(false)}
        >
          <View style={styles.pickerModalContainer}>
            <View style={styles.pickerModalHeader}>
              <Text style={styles.pickerModalTitle}>{pickerConfig.title}</Text>
              <TouchableOpacity onPress={() => setPickerModalVisible(false)}>
                <Ionicons name="close" size={22} color="#64748B" />
              </TouchableOpacity>
            </View>
            <ScrollView style={styles.pickerModalOptionsList}>
              {pickerConfig.options.map((opt) => (
                <TouchableOpacity
                  key={opt}
                  style={styles.pickerModalOptionItem}
                  onPress={() => pickerConfig.onSelect(opt)}
                  activeOpacity={0.7}
                >
                  <Text style={styles.pickerModalOptionText}>{opt}</Text>
                  <Ionicons name="chevron-forward" size={16} color="#CBD5E1" />
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        </TouchableOpacity>
      </Modal>

      {/* 3. Premium App-Styled Form Validation Error Modal (Requirement 4) */}
      <Modal
        visible={validationModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setValidationModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.validationModalBox}>
            <View style={styles.validationIconCircle}>
              <Ionicons name="warning-outline" size={32} color="#EF4444" />
            </View>
            <Text style={styles.validationModalTitle}>Please Complete Required Fields</Text>
            <Text style={styles.validationModalDesc}>
              To publish your trip, please provide the following details:
            </Text>

            <View style={styles.validationMissingList}>
              {validationMissingFields.map((field, idx) => (
                <View key={idx} style={styles.validationMissingItem}>
                  <Ionicons name="alert-circle" size={15} color="#EF4444" style={{ marginRight: 8 }} />
                  <Text style={styles.validationMissingText}>{field}</Text>
                </View>
              ))}
            </View>

            <TouchableOpacity
              style={styles.validationDismissBtn}
              onPress={() => setValidationModalVisible(false)}
              activeOpacity={0.8}
            >
              <Text style={styles.validationDismissBtnText}>Return to Form & Complete</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* 4. Professional Trip Cancellation Confirmation Modal (Requirement 8) */}
      <Modal
        visible={cancellationModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setCancellationModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.cancellationModalBox}>
            {/* Header */}
            <View style={styles.cancellationHeaderRow}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Ionicons name="alert-circle" size={24} color="#EF4444" style={{ marginRight: 8 }} />
                <Text style={styles.cancellationTitle}>Cancel Trip?</Text>
              </View>
              <TouchableOpacity onPress={() => setCancellationModalVisible(false)}>
                <Ionicons name="close" size={22} color="#64748B" />
              </TouchableOpacity>
            </View>

            {/* Warning Message */}
            <View style={styles.cancellationWarningBox}>
              <Text style={styles.cancellationWarningText}>
                Cancelling this trip affects everyone who has joined. Please review the requirements below.
              </Text>
            </View>

            {/* Cancellation Reason Field (Mandatory) */}
            <View style={styles.cancellationFieldGroup}>
              <Text style={styles.cancellationFieldLabel}>Cancellation Reason *</Text>
              <TextInput
                style={[
                  styles.cancellationTextArea,
                  cancellationReasonError && styles.inputErrorBorder,
                ]}
                placeholder="Explain why this trip is being cancelled..."
                placeholderTextColor="#94A3B8"
                multiline
                numberOfLines={3}
                value={cancellationReason}
                onChangeText={(text) => {
                  setCancellationReason(text);
                  if (cancellationReasonError) setCancellationReasonError(null);
                }}
              />
              {cancellationReasonError && (
                <Text style={styles.inlineErrorText}>{cancellationReasonError}</Text>
              )}
            </View>

            {/* Mandatory Question */}
            <View style={styles.cancellationQuestionBox}>
              <Text style={styles.cancellationQuestionText}>
                Have you informed all group members about this trip cancellation?
              </Text>

              <View style={styles.cancellationChoicesRow}>
                <TouchableOpacity
                  style={[
                    styles.cancellationChoiceBtn,
                    cancellationInformed === 'no' && styles.cancellationChoiceBtnActiveNo,
                  ]}
                  onPress={() => setCancellationInformed('no')}
                >
                  <Text
                    style={[
                      styles.cancellationChoiceText,
                      cancellationInformed === 'no' && styles.cancellationChoiceTextActiveNo,
                    ]}
                  >
                    No
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.cancellationChoiceBtn,
                    cancellationInformed === 'yes' && styles.cancellationChoiceBtnActiveYes,
                  ]}
                  onPress={() => setCancellationInformed('yes')}
                >
                  <Text
                    style={[
                      styles.cancellationChoiceText,
                      cancellationInformed === 'yes' && styles.cancellationChoiceTextActiveYes,
                    ]}
                  >
                    Yes
                  </Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* If NO is selected: show caution card and stop */}
            {cancellationInformed === 'no' && (
              <View style={styles.cancellationCautionCard}>
                <View style={styles.cancellationCautionHeader}>
                  <Ionicons name="warning" size={20} color="#D97706" />
                  <Text style={styles.cancellationCautionTitle}>Please inform your group members first</Text>
                </View>
                <Text style={styles.cancellationCautionBody}>
                  Cancelling this trip affects everyone who has joined. Please inform your members about the
                  cancellation and the reason before proceeding.
                </Text>
                {tripToCancel && (
                  <TouchableOpacity
                    style={styles.cancellationChatBtn}
                    onPress={() => {
                      setCancellationModalVisible(false);
                      handleOpenTripChat(tripToCancel);
                    }}
                  >
                    <Ionicons name="chatbubbles-outline" size={16} color="#FFFFFF" style={{ marginRight: 6 }} />
                    <Text style={styles.cancellationChatBtnText}>Open Group Chat</Text>
                  </TouchableOpacity>
                )}
              </View>
            )}

            {/* If YES is selected: allow final confirmation button */}
            {cancellationInformed === 'yes' && (
              <TouchableOpacity
                style={[styles.confirmCancelBtn, isCancelling && styles.primaryActionBtnDisabled]}
                onPress={handleConfirmCancellation}
                disabled={isCancelling}
                activeOpacity={0.8}
              >
                {isCancelling ? (
                  <ActivityIndicator color="#FFFFFF" size="small" />
                ) : (
                  <Text style={styles.confirmCancelBtnText}>Confirm Trip Cancellation</Text>
                )}
              </TouchableOpacity>
            )}
          </View>
        </View>
      </Modal>

      {/* 5. Trip Planner Plus (Timeline, Budget Intelligence, Packing Checklist) Modal */}
      <Modal
        visible={tripPlannerPlusVisible}
        animationType="slide"
        onRequestClose={() => setTripPlannerPlusVisible(false)}
      >
        {selectedTrip && (
          <TripTimelineView
            trip={selectedTrip}
            onClose={() => setTripPlannerPlusVisible(false)}
            onEditTrip={() => {
              setTripPlannerPlusVisible(false);
              handleOpenEditTrip(selectedTrip);
            }}
          />
        )}
      </Modal>

      {/* 6. MaybeWe Blue-and-White Trip Created Success Modal */}
      <Modal
        visible={tripCreatedModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setTripCreatedModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.mwDialogBox}>
            <View style={styles.mwDialogIconCircle}>
              <Ionicons name="airplane" size={28} color="#0A84FF" />
            </View>
            <Text style={styles.mwDialogTitle}>Trip Created!</Text>
            <Text style={styles.mwDialogDesc}>
              "{createdTripData?.title || createdTripData?.destination || 'Your trip'}" has been published and its dedicated group chat is ready.
            </Text>

            <TouchableOpacity
              style={styles.mwDialogPrimaryBtn}
              activeOpacity={0.85}
              onPress={() => {
                const target = createdTripData;
                setTripCreatedModalVisible(false);
                if (target) {
                  handleOpenTripChat(target);
                }
              }}
            >
              <Ionicons name="chatbubbles" size={18} color="#FFFFFF" style={{ marginRight: 8 }} />
              <Text style={styles.mwDialogPrimaryBtnText}>Open Group Chat</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.mwDialogSecondaryBtn}
              activeOpacity={0.85}
              onPress={() => {
                const target = createdTripData;
                setTripCreatedModalVisible(false);
                if (target) {
                  setSelectedTrip(target);
                  loadTripDetailsExtra(target);
                  setCurrentScreen('details');
                }
              }}
            >
              <Text style={styles.mwDialogSecondaryBtnText}>View in My Trips</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* 7. MaybeWe Blue-and-White In-App Confirmation / Info Modal */}
      <Modal
        visible={infoDialog.visible}
        transparent
        animationType="fade"
        onRequestClose={() => setInfoDialog((prev) => ({ ...prev, visible: false }))}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.mwDialogBox}>
            <View
              style={[
                styles.mwDialogIconCircle,
                infoDialog.icon === 'alert-circle' || infoDialog.icon === 'close-circle'
                  ? { backgroundColor: '#FEE2E2' }
                  : null,
              ]}
            >
              <Ionicons
                name={infoDialog.icon || 'checkmark-circle'}
                size={28}
                color={
                  infoDialog.icon === 'alert-circle' || infoDialog.icon === 'close-circle'
                    ? '#EF4444'
                    : '#0A84FF'
                }
              />
            </View>
            <Text style={styles.mwDialogTitle}>{infoDialog.title}</Text>
            <Text style={styles.mwDialogDesc}>{infoDialog.message}</Text>

            {typeof infoDialog.onRetry === 'function' && (
              <TouchableOpacity
                style={styles.mwDialogPrimaryBtn}
                activeOpacity={0.85}
                onPress={infoDialog.onRetry}
              >
                <Ionicons name="refresh" size={16} color="#FFFFFF" style={{ marginRight: 6 }} />
                <Text style={styles.mwDialogPrimaryBtnText}>
                  {infoDialog.retryLabel || 'Retry'}
                </Text>
              </TouchableOpacity>
            )}

            <TouchableOpacity
              style={typeof infoDialog.onRetry === 'function' ? styles.mwDialogSecondaryBtn : styles.mwDialogPrimaryBtn}
              activeOpacity={0.85}
              onPress={() => setInfoDialog((prev) => ({ ...prev, visible: false, onRetry: null }))}
            >
              <Text style={typeof infoDialog.onRetry === 'function' ? styles.mwDialogSecondaryBtnText : styles.mwDialogPrimaryBtnText}>
                {typeof infoDialog.onRetry === 'function' ? 'Close' : 'Got It'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

// ============================================================================
// STYLESHEET
// ============================================================================
const styles = StyleSheet.create({
  screenRoot: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  topGradientBg: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 0,
  },

  // App Header
  appHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 12,
  },
  appHeaderRight: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  headerIconButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
    ...SHADOWS.sm,
  },
  headerAvatarButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    overflow: 'hidden',
    ...SHADOWS.sm,
  },
  headerAvatarImg: {
    width: '100%',
    height: '100%',
  },
  headerAvatarFallback: {
    width: '100%',
    height: '100%',
    backgroundColor: '#0A84FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerAvatarText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 15,
  },

  // Segmented Switcher
  segmentedControlContainer: {
    flexDirection: 'row',
    backgroundColor: '#E2E8F0',
    borderRadius: 14,
    padding: 3,
    marginHorizontal: 20,
    marginBottom: 10,
  },
  segmentedTab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 9,
    borderRadius: 11,
  },
  segmentedTabActive: {
    backgroundColor: '#FFFFFF',
    ...SHADOWS.sm,
  },
  segmentedTabText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#64748B',
  },
  segmentedTabTextActive: {
    color: '#0A84FF',
    fontWeight: '700',
  },

  // Quick Action Bar
  quickActionBar: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    paddingHorizontal: 20,
    marginBottom: 14,
  },
  quickPlanBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#0A84FF',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    ...SHADOWS.sm,
  },
  quickPlanBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 13,
  },

  // Title Section
  titleSectionBlock: {
    paddingHorizontal: 20,
    marginBottom: 16,
  },
  screenMainTitle: {
    fontSize: 28,
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: -0.5,
    fontFamily: FONTS.heading,
  },
  screenSubTitle: {
    fontSize: 14,
    color: '#64748B',
    marginTop: 4,
    lineHeight: 20,
  },

  // Route Search Card
  routeSearchCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    marginHorizontal: 20,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    ...SHADOWS.sm,
    marginBottom: 14,
  },
  routeInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
  },
  routeTextInput: {
    flex: 1,
    marginLeft: 10,
    fontSize: 14,
    color: '#0F172A',
    fontWeight: '500',
  },
  routeDividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 4,
  },
  routeDividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: '#F1F5F9',
  },
  routeSwapCircleBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
    marginHorizontal: 10,
  },

  // Filter Pills Scroll
  filterPillsScroll: {
    paddingHorizontal: 20,
    paddingBottom: 14,
  },
  filterPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 20,
    marginRight: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  filterPillActive: {
    backgroundColor: '#0A84FF',
    borderColor: '#0A84FF',
  },
  filterPillText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#475569',
  },
  filterPillTextActive: {
    color: '#FFFFFF',
  },

  // Explore Scroll
  exploreScrollView: {
    flex: 1,
  },
  exploreContentContainer: {
    paddingTop: 4,
  },

  // Trips List & Cards
  tripsCardList: {
    paddingHorizontal: 20,
  },
  tripCardRoot: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    marginBottom: 18,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    ...SHADOWS.md,
  },
  cardImageContainer: {
    height: 180,
    width: '100%',
    position: 'relative',
    backgroundColor: '#E2E8F0',
  },
  cardCoverImage: {
    width: '100%',
    height: '100%',
  },
  cardStyleBadge: {
    position: 'absolute',
    top: 12,
    left: 12,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 14,
  },
  cardStyleBadgeText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
    marginLeft: 4,
  },
  cardHeartBtn: {
    position: 'absolute',
    top: 12,
    right: 12,
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardContentSection: {
    padding: 16,
  },
  cardTripTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#0F172A',
    marginBottom: 6,
    letterSpacing: -0.3,
  },
  cardRouteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 6,
  },
  cardRouteText: {
    fontSize: 13,
    color: '#0A84FF',
    fontWeight: '600',
    marginLeft: 6,
  },
  cardDateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  cardDateText: {
    fontSize: 13,
    color: '#64748B',
    marginLeft: 6,
  },
  cardFooterStatsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  cardSpotsLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  cardAvatarStack: {
    flexDirection: 'row',
    marginRight: 8,
  },
  cardMiniAvatar: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
  },
  cardMiniAvatarText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '700',
  },
  cardSpotsText: {
    fontSize: 12,
    color: '#64748B',
    fontWeight: '600',
  },
  cardBudgetText: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0A84FF',
  },

  // My Trips Sub-Tabs
  myTripsSubTabsRow: {
    flexDirection: 'row',
    paddingHorizontal: 20,
    marginBottom: 14,
  },
  myTripsSubTabBtn: {
    paddingVertical: 7,
    paddingHorizontal: 12,
    borderRadius: 16,
    backgroundColor: '#F1F5F9',
    marginRight: 8,
  },
  myTripsSubTabActive: {
    backgroundColor: '#0A84FF',
  },
  myTripsSubTabText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#64748B',
  },
  myTripsSubTabTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },

  // My Trip Management Card
  myTripManagementCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 14,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    ...SHADOWS.sm,
  },
  myTripHeaderRow: {
    flexDirection: 'row',
  },
  myTripThumbImage: {
    width: 80,
    height: 80,
    borderRadius: 12,
    backgroundColor: '#E2E8F0',
  },
  myTripInfoCol: {
    flex: 1,
    marginLeft: 12,
    justifyContent: 'center',
  },
  myTripBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  rolePill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  rolePillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  myTripTitleText: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 2,
  },
  myTripRouteText: {
    fontSize: 13,
    color: '#0A84FF',
    fontWeight: '600',
    marginBottom: 2,
  },
  myTripDateText: {
    fontSize: 12,
    color: '#64748B',
  },
  cancellationNoteBlock: {
    backgroundColor: '#FEF2F2',
    padding: 10,
    borderRadius: 10,
    marginTop: 10,
    borderLeftWidth: 3,
    borderLeftColor: '#EF4444',
  },
  cancellationNoteLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#EF4444',
    marginBottom: 2,
  },
  cancellationNoteText: {
    fontSize: 12,
    color: '#991B1B',
  },
  myTripActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  myTripSecondaryActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
    backgroundColor: '#EFF6FF',
    marginRight: 8,
  },
  myTripSecondaryActionText: {
    color: '#0A84FF',
    fontWeight: '700',
    fontSize: 12,
    marginLeft: 4,
  },
  myTripPrimaryActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
    backgroundColor: '#0A84FF',
    marginRight: 8,
  },
  myTripPrimaryActionText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 12,
    marginLeft: 4,
  },
  myTripCancelActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
    backgroundColor: '#FEF2F2',
  },
  myTripCancelActionText: {
    color: '#EF4444',
    fontWeight: '700',
    fontSize: 12,
    marginLeft: 4,
  },

  // Empty State Card
  emptyStateCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 24,
    alignItems: 'center',
    marginHorizontal: 20,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    ...SHADOWS.sm,
    marginTop: 10,
  },
  emptyStateIconCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  emptyStateTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 6,
  },
  emptyStateSubText: {
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: 18,
  },
  emptyStateActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  emptyStateClearBtn: {
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 14,
    backgroundColor: '#F1F5F9',
    marginRight: 10,
  },
  emptyStateClearBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#475569',
  },
  emptyStatePlanBtn: {
    paddingHorizontal: 18,
    paddingVertical: 9,
    borderRadius: 14,
    backgroundColor: '#0A84FF',
  },
  emptyStatePlanBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },

  loadingContainer: {
    paddingVertical: 40,
    alignItems: 'center',
  },
  loadingText: {
    fontSize: 13,
    color: '#64748B',
    marginTop: 10,
  },

  // Nav Header Bar (Plan Screen)
  navHeaderBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 12,
  },
  navBackBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    ...SHADOWS.sm,
  },
  navHeaderTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#0F172A',
  },

  // Form Content
  formScrollView: {
    flex: 1,
  },
  formContentContainer: {
    paddingHorizontal: 20,
    paddingTop: 6,
  },
  errorBannerBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FCA5A5',
    padding: 12,
    borderRadius: 14,
    marginBottom: 14,
  },
  formErrorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FCA5A5',
    padding: 12,
    borderRadius: 14,
    marginBottom: 14,
  },
  errorBannerText: {
    color: '#EF4444',
    fontSize: 13,
    fontWeight: '600',
    marginLeft: 8,
    flex: 1,
  },
  destinationPreviewCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 12,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    ...SHADOWS.sm,
  },
  destinationThumbnail: {
    width: 64,
    height: 64,
    borderRadius: 14,
    backgroundColor: '#E2E8F0',
  },
  destinationInputBlock: {
    flex: 1,
    marginLeft: 12,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: '#475569',
    marginBottom: 4,
  },
  singleLineInput: {
    fontSize: 15,
    fontWeight: '600',
    color: '#0F172A',
    paddingVertical: 4,
  },
  formSectionCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 14,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    ...SHADOWS.sm,
  },
  formFieldGroup: {
    marginBottom: 4,
  },
  fieldLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 6,
  },
  inputWithIconRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  flexTextInput: {
    flex: 1,
    marginLeft: 8,
    fontSize: 14,
    color: '#0F172A',
    fontWeight: '500',
  },
  routeConnectorContainer: {
    alignItems: 'center',
    marginVertical: 4,
  },
  routeVerticalDash: {
    width: 1.5,
    height: 10,
    backgroundColor: '#BFDBFE',
    marginBottom: 2,
  },

  // 2-Column Row
  twoColumnRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  twoColumnCard: {
    flex: 0.485,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    ...SHADOWS.sm,
  },
  twoColumnHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 6,
  },
  twoColumnLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#475569',
    marginLeft: 5,
  },
  twoColumnValue: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
  },
  twoColumnPlaceholder: {
    fontSize: 13,
    color: '#94A3B8',
  },
  twoColumnValueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  singleRowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    ...SHADOWS.sm,
  },
  singleRowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  singleRowLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#64748B',
  },
  singleRowValue: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
  },
  fullWidthCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    ...SHADOWS.sm,
  },
  textAreaInput: {
    fontSize: 14,
    color: '#0F172A',
    minHeight: 70,
    textAlignVertical: 'top',
  },
  characterCountText: {
    fontSize: 11,
    color: '#94A3B8',
    textAlign: 'right',
    marginTop: 4,
  },
  switchRowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 14,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    ...SHADOWS.sm,
  },
  switchLabelBlock: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  switchMainLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
  },
  switchSubLabel: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 2,
  },
  primaryActionBtn: {
    backgroundColor: '#0A84FF',
    borderRadius: 18,
    paddingVertical: 15,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    ...SHADOWS.md,
  },
  primaryActionBtnDisabled: {
    opacity: 0.6,
  },
  primaryActionBtnText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 16,
  },
  inputErrorBorder: {
    borderColor: '#EF4444',
  },
  inlineErrorText: {
    color: '#EF4444',
    fontSize: 11,
    fontWeight: '600',
    marginTop: 3,
  },

  // Details Screen
  detailsScrollView: {
    flex: 1,
  },
  detailsHeroContainer: {
    height: 320,
    width: '100%',
    position: 'relative',
    backgroundColor: '#0F172A',
  },
  detailsHeroImage: {
    width: '100%',
    height: '100%',
  },
  detailsHeroTopBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
  },
  detailsHeroCircleBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.9)',
    alignItems: 'center',
    justifyContent: 'center',
    ...SHADOWS.sm,
  },
  detailsHeroRightActions: {
    flexDirection: 'row',
  },
  heroCarouselDots: {
    position: 'absolute',
    bottom: 30,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'center',
  },
  heroDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(255, 255, 255, 0.5)',
    marginHorizontal: 3,
  },
  heroDotActive: {
    backgroundColor: '#FFFFFF',
    width: 18,
  },
  detailsContentSheet: {
    marginTop: -24,
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 20,
    paddingTop: 24,
  },
  cancelledBannerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FCA5A5',
    padding: 12,
    borderRadius: 14,
    marginBottom: 16,
  },
  cancelledBannerTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#EF4444',
  },
  cancelledBannerReason: {
    fontSize: 12,
    color: '#991B1B',
    marginTop: 2,
  },
  detailsTripTitle: {
    fontSize: 24,
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: -0.5,
    marginBottom: 8,
  },
  detailsRouteBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
  },
  detailsRouteBox: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
  },
  detailsRouteText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0A84FF',
    marginLeft: 6,
  },
  hostCardContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderRadius: 18,
    padding: 12,
    marginBottom: 16,
  },
  hostAvatarWrapper: {
    width: 44,
    height: 44,
    borderRadius: 22,
    overflow: 'hidden',
    backgroundColor: '#0A84FF',
  },
  hostAvatarImage: {
    width: '100%',
    height: '100%',
  },
  hostAvatarFallback: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  hostAvatarInitials: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 16,
  },
  hostInfoBlock: {
    flex: 1,
    marginLeft: 12,
  },
  hostNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  hostedByPrefix: {
    fontSize: 13,
    color: '#64748B',
  },
  hostNameText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
  },
  hostSubText: {
    fontSize: 11,
    color: '#94A3B8',
    marginTop: 1,
  },
  detailsThreeColumnCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    paddingVertical: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    ...SHADOWS.sm,
    marginBottom: 16,
  },
  detailsColumnItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  detailsColumnValue: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
    marginTop: 4,
    textAlign: 'center',
  },
  detailsColumnLabel: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 2,
  },
  detailsColumnDivider: {
    width: 1,
    height: 36,
    backgroundColor: '#F1F5F9',
  },
  detailsTagsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginBottom: 18,
  },
  detailsTagPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
    marginRight: 8,
    marginBottom: 8,
  },
  detailsTagText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0A84FF',
    marginLeft: 5,
  },
  detailsSectionBlock: {
    marginBottom: 20,
  },
  detailsSectionTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
    marginBottom: 8,
  },
  detailsSectionBody: {
    fontSize: 14,
    color: '#475569',
    lineHeight: 22,
  },
  detailsChatAccessCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#EFF6FF',
    borderRadius: 18,
    padding: 14,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  detailsChatAccessLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  chatIconBadge: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    ...SHADOWS.sm,
  },
  detailsChatAccessTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
  },
  detailsChatAccessSub: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 2,
  },
  detailsPlannerPlusCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 14,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    ...SHADOWS.sm,
  },
  detailsPlannerPlusLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  detailsPlannerPlusTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
  },
  detailsPlannerPlusSub: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 2,
  },
  pendingRequestsReviewSection: {
    marginBottom: 20,
  },
  requestReviewCard: {
    backgroundColor: '#F8FAFC',
    borderRadius: 16,
    padding: 12,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  requestUserInfoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  requestUserAvatarFallback: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#0A84FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  requestUserInitials: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 13,
  },
  requestUserName: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
  },
  requestUserNote: {
    fontSize: 12,
    color: '#64748B',
    fontStyle: 'italic',
  },
  requestActionsRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
  },
  requestBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
    marginLeft: 8,
  },
  requestAcceptBtn: {
    backgroundColor: '#0A84FF',
  },
  requestAcceptBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 12,
  },
  requestDeclineBtn: {
    backgroundColor: '#E2E8F0',
  },
  requestDeclineBtnText: {
    color: '#64748B',
    fontWeight: '600',
    fontSize: 12,
  },
  adminManagementCard: {
    backgroundColor: '#F8FAFC',
    borderRadius: 18,
    padding: 14,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  adminManagementTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 10,
  },
  adminActionButtonsRow: {
    flexDirection: 'row',
  },
  adminActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderRadius: 12,
  },
  adminEditBtn: {
    backgroundColor: '#EFF6FF',
    marginRight: 8,
  },
  adminEditBtnText: {
    color: '#0A84FF',
    fontWeight: '700',
    fontSize: 13,
    marginLeft: 6,
  },
  adminCancelBtn: {
    backgroundColor: '#FEF2F2',
  },
  adminCancelBtnText: {
    color: '#EF4444',
    fontWeight: '700',
    fontSize: 13,
    marginLeft: 6,
  },
  detailsBottomActionBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: 'rgba(255, 255, 255, 0.96)',
    paddingHorizontal: 20,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    ...SHADOWS.lg,
  },

  // Modal Overlays & Pickers
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 20,
  },
  pickerModalContainer: {
    width: '100%',
    maxWidth: 380,
    maxHeight: 450,
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    overflow: 'hidden',
    ...SHADOWS.lg,
  },
  pickerModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  pickerModalTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
  },
  pickerModalOptionsList: {
    maxHeight: 350,
  },
  pickerModalOptionItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#F8FAFC',
  },
  pickerModalOptionText: {
    fontSize: 14,
    color: '#0F172A',
    fontWeight: '600',
  },

  // Validation Modal Box
  validationModalBox: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 24,
    alignItems: 'center',
    ...SHADOWS.lg,
  },
  validationIconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: '#FEF2F2',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  validationModalTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#0F172A',
    marginBottom: 6,
    textAlign: 'center',
  },
  validationModalDesc: {
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: 16,
  },
  validationMissingList: {
    width: '100%',
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    padding: 12,
    marginBottom: 18,
  },
  validationMissingItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 4,
  },
  validationMissingText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#EF4444',
  },
  validationDismissBtn: {
    width: '100%',
    backgroundColor: '#0A84FF',
    paddingVertical: 13,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  validationDismissBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 14,
  },

  // Cancellation Modal Box
  cancellationModalBox: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 22,
    ...SHADOWS.lg,
  },
  cancellationHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  cancellationTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#0F172A',
  },
  cancellationWarningBox: {
    backgroundColor: '#FEF2F2',
    padding: 10,
    borderRadius: 12,
    marginBottom: 14,
  },
  cancellationWarningText: {
    fontSize: 12,
    color: '#B91C1C',
    lineHeight: 16,
  },
  cancellationFieldGroup: {
    marginBottom: 14,
  },
  cancellationFieldLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 6,
  },
  cancellationTextArea: {
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    padding: 12,
    fontSize: 13,
    color: '#0F172A',
    minHeight: 60,
    textAlignVertical: 'top',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  cancellationQuestionBox: {
    marginBottom: 14,
  },
  cancellationQuestionText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 10,
  },
  cancellationChoicesRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  cancellationChoiceBtn: {
    flex: 0.48,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
  },
  cancellationChoiceBtnActiveNo: {
    borderColor: '#D97706',
    backgroundColor: '#FFFBEB',
  },
  cancellationChoiceBtnActiveYes: {
    borderColor: '#EF4444',
    backgroundColor: '#FEF2F2',
  },
  cancellationChoiceText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#475569',
  },
  cancellationChoiceTextActiveNo: {
    color: '#D97706',
  },
  cancellationChoiceTextActiveYes: {
    color: '#EF4444',
  },
  cancellationCautionCard: {
    backgroundColor: '#FFFBEB',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: '#FDE68A',
    marginBottom: 10,
  },
  cancellationCautionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  cancellationCautionTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#B45309',
    marginLeft: 6,
  },
  cancellationCautionBody: {
    fontSize: 12,
    color: '#92400E',
    lineHeight: 16,
    marginBottom: 10,
  },
  cancellationChatBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#D97706',
    paddingVertical: 8,
    borderRadius: 10,
  },
  cancellationChatBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 12,
  },
  confirmCancelBtn: {
    backgroundColor: '#EF4444',
    paddingVertical: 13,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
  },
  confirmCancelBtnText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 14,
  },
  requestViewProfileHint: {
    fontSize: 11.5,
    color: '#0A84FF',
    fontWeight: '600',
    marginTop: 1,
  },
  mwDialogBox: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E3ECF5',
    ...Platform.select({
      web: { boxShadow: '0 16px 36px rgba(11, 27, 48, 0.16)' },
      ios: { shadowColor: '#0B1B30', shadowOffset: { width: 0, height: 10 }, shadowOpacity: 0.18, shadowRadius: 20 },
      android: { elevation: 8 },
    }),
  },
  mwDialogIconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: '#EAF3FF',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  mwDialogTitle: {
    fontFamily: FONTS.extraBold,
    fontSize: 20,
    fontWeight: '800',
    color: '#0B1B30',
    textAlign: 'center',
    marginBottom: 8,
  },
  mwDialogDesc: {
    fontFamily: FONTS.regular,
    fontSize: 14,
    lineHeight: 20,
    color: '#475569',
    textAlign: 'center',
    marginBottom: 20,
  },
  mwDialogPrimaryBtn: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#0A84FF',
    paddingVertical: 13.5,
    borderRadius: 14,
    marginBottom: 10,
  },
  mwDialogPrimaryBtnText: {
    fontFamily: FONTS.bold,
    fontSize: 14.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  mwDialogSecondaryBtn: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F0F6FD',
    paddingVertical: 13,
    borderRadius: 14,
  },
  mwDialogSecondaryBtnText: {
    fontFamily: FONTS.bold,
    fontSize: 14.5,
    fontWeight: '700',
    color: '#0A84FF',
  },
});
