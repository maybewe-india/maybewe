import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Image,
  TouchableOpacity,
  RefreshControl,
  ImageBackground,
  Platform,
  ActivityIndicator,
  Modal,
  TextInput,
  Pressable,
  Alert,
  Linking,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Path, Defs, LinearGradient as SvgGradient, Stop, Circle } from 'react-native-svg';
import { useRouter, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Location from 'expo-location';
import AsyncStorage from '../../lib/safeStorage.js';
import { resolveStateForCity } from '../../lib/locationService.js';
import { RADII, SHADOWS, FONTS, PALETTE, SURFACES, TEXT, ACCENTS, GLASS_MATERIALS } from '../../lib/theme';
import useTimeTheme from '../../lib/timeTheme';
import { useAuth } from '../../lib/authContext';
import { useTheme } from '../../lib/themeContext';
import { POPULAR_PLACES, DESTINATION_IMAGES } from '../../lib/demoData';
import { formatTripDateRangeIN } from '../../lib/indiaData';
import FilterChip from '../../components/ui/FilterChip';
import Avatar from '../../components/ui/Avatar';
import MaybeWeBrandLogo from '../../components/ui/MaybeWeBrandLogo';
import SkeletonCard from '../../components/ui/SkeletonCard';
import PrimaryButton from '../../components/ui/PrimaryButton';
import GlassCard from '../../components/ui/GlassCard';
import IndiaTravelMap from '../../components/IndiaTravelMap';
import NotificationCenterModal from '../../components/NotificationCenterModal.jsx';
import DestinationDetailModal from '../../components/DestinationDetailModal.jsx';
import { getUnreadNotificationsCount } from '../../lib/notifications.js';
import {
  INDIA_STATES_DATA,
  MAJOR_INDIAN_CITIES,
  FAMOUS_PLACES,
  getDestinationsByState,
  getFamousPlacesByState,
  getNearbyDestinations,
} from '../../data/indiaDestinations';
import { supabase, isSupabaseConfigured, isValidUUID } from '../../lib/supabaseClient';
import { getOrCreateHangoutChat } from '../../lib/groupChat';
import { getPlaces } from '../../lib/places';
import { fetchUserHangouts, fetchDiscoverHangouts, addHangoutMember } from '../../lib/hangouts';
import CreateHangoutModal from '../../components/CreateHangoutModal';
import PlaceDetailModal from '../../components/PlaceDetailModal';
import HangoutDetailModal from '../../components/HangoutDetailModal';

const PREFERENCE_CHIPS = ['All', 'Adventure', 'Beach', 'Food', 'Culture', 'Mountains', 'Nature'];
const FAMOUS_CATEGORIES = ['All', 'Heritage & Forts', 'Temples & Spiritual', 'Wonders & Nature'];
const MAYBEWE_LOGO_CHARCOAL = require('../../assets/images/maybewe_horizontal_logo_charcoal.png');
const MAYBEWE_LOGO_WHITE = require('../../assets/images/maybewe_horizontal_logo.png');

import { HOMEPAGE_TRENDING_DESTINATIONS } from '../../lib/destinationDiscovery';

// Redesigned Homepage Assets matching reference design
const HERO_MOUNTAIN_BG = require('../../assets/images/hero_mountain_feathered.png');
const CARD_HANGOUTS_BG = require('../../assets/images/card_hangouts_bg.jpg');
const CARD_TRIP_BG = require('../../assets/images/card_trip_bg.jpg');

// Curated 4K Local City Images (Pin-to-pin photographic fidelity)
const LOCAL_CITY_IMAGES = {
  // Andhra Pradesh
  chittoor: require('../../assets/images/dest_chittoor.jpg'),
  'horsley-hills': require('../../assets/images/dest_chittoor.jpg'),
  'horsley hills': require('../../assets/images/dest_chittoor.jpg'),
  tirupati: require('../../assets/images/dest_tirupati.jpg'),
  tirumala: require('../../assets/images/dest_tirupati.jpg'),
  'sri-venkateswara-temple': require('../../assets/images/dest_tirupati.jpg'),
  vijayawada: require('../../assets/images/dest_vijayawada.jpg'),
  'kanaka-durga-temple': require('../../assets/images/dest_vijayawada.jpg'),
  visakhapatnam: require('../../assets/images/dest_visakhapatnam.jpg'),
  vizag: require('../../assets/images/dest_visakhapatnam.jpg'),
  kailasagiri: require('../../assets/images/dest_visakhapatnam.jpg'),
  guntur: require('../../assets/images/dest_guntur.jpg'),
  amaravati: require('../../assets/images/dest_guntur.jpg'),
  'amaravati-buddha': require('../../assets/images/dest_guntur.jpg'),
  kadapa: require('../../assets/images/dest_kadapa.jpg'),
  'kadapa (gandikota)': require('../../assets/images/dest_kadapa.jpg'),
  gandikota: require('../../assets/images/dest_kadapa.jpg'),
  'gandikota-canyon': require('../../assets/images/dest_kadapa.jpg'),
  kurnool: require('../../assets/images/dest_kurnool.jpg'),
  'konda-reddy-buruju': require('../../assets/images/dest_kurnool.jpg'),
  kakinada: require('../../assets/images/dest_kakinada.jpg'),
  'coringa-mangroves': require('../../assets/images/dest_kakinada.jpg'),
  rajahmundry: require('../../assets/images/dest_rajahmundry.jpg'),
  'godavari-bridge': require('../../assets/images/dest_rajahmundry.jpg'),
  anantapur: require('../../assets/images/dest_anantapur.jpg'),
  lepakshi: require('../../assets/images/dest_anantapur.jpg'),
  'lepakshi-temple': require('../../assets/images/dest_anantapur.jpg'),
  nellore: require('../../assets/images/dest_nellore.jpg'),
  'pulicat-lake': require('../../assets/images/dest_nellore.jpg'),

  // Major Indian Cities & Landmarks
  amritsar: require('../../assets/images/dest_amritsar.jpg'),
  'golden-temple': require('../../assets/images/dest_amritsar.jpg'),
  'harmandir-sahib': require('../../assets/images/dest_amritsar.jpg'),
  bengaluru: require('../../assets/images/dest_bengaluru.jpg'),
  bangalore: require('../../assets/images/dest_bengaluru.jpg'),
  'vidhana-soudha': require('../../assets/images/dest_bengaluru.jpg'),
  hyderabad: require('../../assets/images/dest_hyderabad.jpg'),
  charminar: require('../../assets/images/dest_hyderabad.jpg'),
  mysuru: require('../../assets/images/dest_mysuru.jpg'),
  mysore: require('../../assets/images/dest_mysuru.jpg'),
  'mysore-palace': require('../../assets/images/dest_mysuru.jpg'),
  madurai: require('../../assets/images/dest_madurai.jpg'),
  'meenakshi-temple': require('../../assets/images/dest_madurai.jpg'),
  konark: require('../../assets/images/dest_konark.jpg'),
  'konark-sun-temple': require('../../assets/images/dest_konark.jpg'),
  puri: require('../../assets/images/dest_puri.jpg'),
  'jagannath-temple': require('../../assets/images/dest_puri.jpg'),
  mumbai: require('../../assets/images/dest_mumbai.jpg'),
  'gateway-of-india': require('../../assets/images/dest_mumbai.jpg'),
  delhi: require('../../assets/images/dest_delhi.jpg'),
  'india-gate': require('../../assets/images/dest_delhi.jpg'),
  agra: require('../../assets/images/dest_agra.jpg'),
  'taj-mahal': require('../../assets/images/dest_agra.jpg'),
  varanasi: require('../../assets/images/dest_varanasi.jpg'),
  'varanasi-ghats': require('../../assets/images/dest_varanasi.jpg'),
  kolkata: require('../../assets/images/dest_kolkata.jpg'),
  'victoria-memorial': require('../../assets/images/dest_kolkata.jpg'),

  // Other Popular States & Destinations
  goa: require('../../assets/images/dest_goa.jpg'),
  'north-goa': require('../../assets/images/dest_goa.jpg'),
  'south-goa': require('../../assets/images/dest_goa.jpg'),
  srinagar: require('../../assets/images/dest_kashmir.jpg'),
  kashmir: require('../../assets/images/dest_kashmir.jpg'),
  'dal-lake': require('../../assets/images/dest_kashmir.jpg'),
  alleppey: require('../../assets/images/dest_kerala.jpg'),
  munnar: require('../../assets/images/dest_kerala.jpg'),
  kerala: require('../../assets/images/dest_kerala.jpg'),
  leh: require('../../assets/images/dest_ladakh.jpg'),
  ladakh: require('../../assets/images/dest_ladakh.jpg'),
  manali: require('../../assets/images/dest_manali.jpg'),
  jaipur: require('../../assets/images/dest_jaipur.jpg'),
  'hawa-mahal': require('../../assets/images/dest_jaipur.jpg'),
  'amer-fort': require('../../assets/images/dest_jaipur.jpg'),
  udaipur: require('../../assets/images/dest_udaipur.jpg'),
  rajasthan: require('../../assets/images/dest_rajasthan.jpg'),
  andaman: require('../../assets/images/dest_andaman.jpg'),
  hampi: require('../../assets/images/journal_hampi.jpg'),
  'hampi-ruins': require('../../assets/images/journal_hampi.jpg'),
};

function getDestinationImage(destName) {
  if (!destName) return DESTINATION_IMAGES['Goa'];
  const lower = destName.trim().toLowerCase();
  if (LOCAL_CITY_IMAGES[lower]) return LOCAL_CITY_IMAGES[lower];
  const localKeys = Object.keys(LOCAL_CITY_IMAGES);
  const matchedKey = localKeys.find((k) => lower.includes(k) || k.includes(lower));
  if (matchedKey) return LOCAL_CITY_IMAGES[matchedKey];
  if (DESTINATION_IMAGES[destName]) return DESTINATION_IMAGES[destName];
  const keys = Object.keys(DESTINATION_IMAGES);
  const found = keys.find((k) => k.toLowerCase() === lower);
  if (found) return DESTINATION_IMAGES[found];
  return DESTINATION_IMAGES['Goa'];
}

function normalizeStateName(rawState, fallbackState = 'Andhra Pradesh') {
  if (!rawState) return fallbackState;
  const clean = rawState.toLowerCase().trim();
  const matched = INDIA_STATES_DATA.find(
    (s) =>
      s.name.toLowerCase() === clean ||
      clean.includes(s.name.toLowerCase()) ||
      s.name.toLowerCase().includes(clean)
  );
  if (matched) return matched.name;
  if (clean.includes('hyderabad') || clean.includes('secunderabad')) return 'Telangana';
  if (clean.includes('bengaluru') || clean.includes('bangalore')) return 'Karnataka';
  if (clean.includes('mumbai') || clean.includes('bombay') || clean.includes('pune')) return 'Maharashtra';
  if (clean.includes('delhi') || clean.includes('ncr')) return 'Delhi (NCT)';
  if (clean.includes('chennai') || clean.includes('madras')) return 'Tamil Nadu';
  if (clean.includes('kolkata') || clean.includes('calcutta')) return 'West Bengal';
  if (clean.includes('andhra')) return 'Andhra Pradesh';
  return fallbackState;
}

const USER_LOCATION_STORAGE_KEY = '@maybewe_user_location';

const DEFAULT_USER_LOCATION = {
  status: 'prompt',
  city: null,
  district: null,
  state: null,
  country: 'India',
  lat: null,
  lng: null,
  isGPS: false,
  isManual: false,
};

// Popular Indian States and Union Territories ordered sensibly by traveler popularity
const POPULAR_STATES_ORDER = [
  'Karnataka',
  'Maharashtra',
  'Delhi (NCT)',
  'Goa',
  'Kerala',
  'Rajasthan',
  'Himachal Pradesh',
  'Uttarakhand',
  'Tamil Nadu',
  'Telangana',
  'Andhra Pradesh',
  'West Bengal',
  'Jammu & Kashmir',
  'Ladakh',
  'Uttar Pradesh',
  'Gujarat',
  'Assam',
  'Sikkim',
  'Meghalaya',
  'Punjab',
  'Odisha',
  'Madhya Pradesh',
  'Bihar',
  'Haryana',
  'Arunachal Pradesh',
  'Puducherry',
  'Andaman & Nicobar Islands',
  'Chandigarh',
  'Chhattisgarh',
  'Jharkhand',
  'Nagaland',
  'Manipur',
  'Mizoram',
  'Tripura',
  'Dadra & Nagar Haveli and Daman & Diu',
  'Lakshadweep',
];

// Preserved for backwards compatibility with existing legacy references and tests
const POPULAR_HUBS = [
  { name: 'Bengaluru', state: 'Karnataka', district: 'Bengaluru Urban' },
  { name: 'Mumbai', state: 'Maharashtra', district: 'Mumbai City' },
  { name: 'Delhi', state: 'Delhi (NCT)', district: 'Central Delhi' },
  { name: 'Hyderabad', state: 'Telangana', district: 'Hyderabad' },
  { name: 'Chennai', state: 'Tamil Nadu', district: 'Chennai' },
  { name: 'Goa', state: 'Goa', district: 'North Goa' },
  { name: 'Chittoor', state: 'Andhra Pradesh', district: 'Chittoor' },
  { name: 'Kochi', state: 'Kerala', district: 'Ernakulam' },
  { name: 'Pune', state: 'Maharashtra', district: 'Pune' },
  { name: 'Jaipur', state: 'Rajasthan', district: 'Jaipur' },
  { name: 'Kolkata', state: 'West Bengal', district: 'Kolkata' },
  { name: 'Visakhapatnam', state: 'Andhra Pradesh', district: 'Visakhapatnam' },
  { name: 'Vijayawada', state: 'Andhra Pradesh', district: 'NTR District' },
  { name: 'Tirupati', state: 'Andhra Pradesh', district: 'Tirupati' },
  { name: 'Munnar', state: 'Kerala', district: 'Idukki' },
  { name: 'Alleppey', state: 'Kerala', district: 'Alappuzha' },
  { name: 'Wayanad', state: 'Kerala', district: 'Wayanad' },
  { name: 'Ooty', state: 'Tamil Nadu', district: 'The Nilgiris' },
  { name: 'Shimla', state: 'Himachal Pradesh', district: 'Shimla' },
  { name: 'Varanasi', state: 'Uttar Pradesh', district: 'Varanasi' },
  { name: 'Rishikesh', state: 'Uttarakhand', district: 'Dehradun' },
];

function findClosestIndianCity(lat, lng) {
  if (typeof lat !== 'number' || typeof lng !== 'number') return null;
  let closest = null;
  let minDistance = Infinity;

  for (const city of MAJOR_INDIAN_CITIES) {
    if (typeof city.lat === 'number' && typeof city.lng === 'number') {
      const dLat = ((city.lat - lat) * Math.PI) / 180;
      const dLng = ((city.lng - lng) * Math.PI) / 180;
      const a =
        Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos((lat * Math.PI) / 180) *
          Math.cos((city.lat * Math.PI) / 180) *
          Math.sin(dLng / 2) *
          Math.sin(dLng / 2);
      const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
      const dist = 6371 * c; // in km
      if (dist < minDistance) {
        minDistance = dist;
        closest = { ...city, distanceKm: Math.round(dist) };
      }
    }
  }
  return closest;
}

export default function HomeDashboardScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const timeTheme = useTimeTheme();
  const { profile, user } = useAuth();
  const { colors, isDark } = useTheme();

  // Search & Filter State
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedPreference, setSelectedPreference] = useState('All');
  const [famousCategory, setFamousCategory] = useState('All');

  // Selected State for India Travel Map & Travel Base Selector
  const [selectedState, setSelectedState] = useState('Karnataka');

  // Live Location State — initialized to honest prompt state without fabricated coordinates
  const [userLocation, setUserLocation] = useState(DEFAULT_USER_LOCATION);
  const [locating, setLocating] = useState(false);
  const [showLocationPicker, setShowLocationPicker] = useState(false);
  const [locationSearchQuery, setLocationSearchQuery] = useState('');
  const [locationRegionFilter, setLocationRegionFilter] = useState('All');
  const [locationError, setLocationError] = useState(null);

  // Supabase Data States
  const [upcomingTrips, setUpcomingTrips] = useState([]);
  const [communityTrips, setCommunityTrips] = useState([]);
  const [summaryStats, setSummaryStats] = useState({
    upcomingCount: 0,
    traveledCount: 0,
    connectionsCount: 0,
    trustScore: 5.0,
  });

  // UI States
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState(null);
  const [notifModalVisible, setNotifModalVisible] = useState(false);
  const [unreadNotifCount, setUnreadNotifCount] = useState(0);
  const [destinationDetailModalVisible, setDestinationDetailModalVisible] = useState(false);
  const [selectedDestinationForDetail, setSelectedDestinationForDetail] = useState('Goa');

  // New Transformed Home States: Cafés, Hangouts, Modals, Saved & Search
  const [featuredCafes, setFeaturedCafes] = useState([]);
  const [cafesLoading, setCafesLoading] = useState(true);
  const [savedCafeIds, setSavedCafeIds] = useState(new Set());
  const [activeCafePage, setActiveCafePage] = useState(0);
  const [nearbyHangouts, setNearbyHangouts] = useState([]);
  const [hangoutsLoading, setHangoutsLoading] = useState(true);
  const [joiningHangoutId, setJoiningHangoutId] = useState(null);
  const [createHangoutVisible, setCreateHangoutVisible] = useState(false);
  const [selectedPlaceDetail, setSelectedPlaceDetail] = useState(null);
  const [selectedHangoutDetail, setSelectedHangoutDetail] = useState(null);

  const isMountedRef = useRef(true);
  const cachedLocationRef = useRef(null);
  const hasRequestedLocationRef = useRef(false);

  useEffect(() => {
    isMountedRef.current = true;

    // Fast local hydration: load cached user location immediately for 0ms startup
    AsyncStorage.getItem(USER_LOCATION_STORAGE_KEY)
      .then((stored) => {
        if (stored && isMountedRef.current) {
          try {
            const parsed = JSON.parse(stored);
            if (parsed && parsed.city) {
              setUserLocation(parsed);
              if (parsed.state) setSelectedState(parsed.state);
              cachedLocationRef.current = parsed;
              return;
            }
          } catch (e) {}
        }
        if (profile?.city && isMountedRef.current) {
          const profState = profile.state || resolveStateForCity(profile.city) || 'Karnataka';
          const profLoc = {
            status: 'prompt',
            city: profile.city,
            district: null,
            state: profState,
            country: 'India',
            lat: null,
            lng: null,
            isGPS: false,
            isManual: false,
            source: 'PROFILE',
          };
          setUserLocation(profLoc);
          setSelectedState(profState);
          cachedLocationRef.current = profLoc;
        }
      })
      .catch(() => {});

    // Fast local hydration: load cached dashboard summary stats & trips immediately
    AsyncStorage.getItem('@maybewe_dashboard_cache')
      .then((stored) => {
        if (stored && isMountedRef.current) {
          try {
            const parsed = JSON.parse(stored);
            if (parsed) {
              if (parsed.summaryStats) setSummaryStats(parsed.summaryStats);
              if (parsed.upcomingTrips) setUpcomingTrips(parsed.upcomingTrips);
              if (parsed.communityTrips) setCommunityTrips(parsed.communityTrips);
              setLoading(false);
            }
          } catch (e) {}
        }
      })
      .catch(() => {});

    return () => {
      isMountedRef.current = false;
    };
  }, []);

  // Reverse-geocode device GPS coordinates to fine-grained locality, city, district & state
  const reverseGeocodeCoordinates = useCallback(async (lat, lng) => {
    let localityName = null;
    let cityName = null;
    let districtName = null;
    let stateName = null;
    let fullDisplayName = null;

    // Helper to validate and clean locality name
    const sanitizeLocality = (str) => {
      if (!str || typeof str !== 'string') return null;
      const trimmed = str.trim();
      if (!trimmed) return null;
      // Filter out generic ward numbers or postal district labels
      if (/^ward\s*\d+/i.test(trimmed) || /^\d+$/i.test(trimmed)) return null;
      return trimmed;
    };

    // 1. Native / Expo reverse geocoding via expo-location (Production iOS & Android)
    if (Location && Location.reverseGeocodeAsync) {
      try {
        const geoResults = await Location.reverseGeocodeAsync({
          latitude: lat,
          longitude: lng,
        });
        if (Array.isArray(geoResults) && geoResults.length > 0) {
          const first = geoResults[0];
          if (first) {
            // Check for fine-grained locality / neighborhood
            // On iOS/Android first.subLocality or first.name holds neighborhood/suburb
            const rawLocality = first.subLocality || first.subregion || first.name || null;
            const rawCity = first.city || first.subregion || null;
            const validLocality = sanitizeLocality(rawLocality);
            const validCity = sanitizeLocality(rawCity);

            if (validLocality && validLocality.toLowerCase() !== validCity?.toLowerCase()) {
              localityName = validLocality;
            }
            cityName = validCity || validLocality;
            districtName = sanitizeLocality(first.district) || sanitizeLocality(first.subregion) || null;
            stateName = sanitizeLocality(first.region) || null;
          }
        }
      } catch (expoGeoErr) {
        // Fall through to public reverse geocode endpoints
      }
    }

    // 2. OpenStreetMap Nominatim reverse geocoding (High precision locality / suburb / neighborhood)
    // Always query or supplement if localityName is missing or needs neighborhood-level precision
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 2800);
      const nomRes = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}`,
        {
          signal: controller.signal,
          headers: {
            'User-Agent': 'MaybeWe-Travel-App/1.0 (travel@maybewe.internal)',
            Accept: 'application/json',
          },
        }
      );
      clearTimeout(timer);
      if (nomRes.ok) {
        const nomData = await nomRes.json();
        if (nomData && nomData.address) {
          const addr = nomData.address;
          if (nomData.display_name) fullDisplayName = nomData.display_name;

          // Priority for neighborhood / locality:
          // quarter > suburb > neighbourhood > residential > road
          const nLocality =
            sanitizeLocality(addr.quarter) ||
            sanitizeLocality(addr.suburb) ||
            sanitizeLocality(addr.neighbourhood) ||
            sanitizeLocality(addr.residential) ||
            null;

          const nCity =
            sanitizeLocality(addr.city) ||
            sanitizeLocality(addr.town) ||
            sanitizeLocality(addr.municipality) ||
            sanitizeLocality(addr.village) ||
            sanitizeLocality(addr.county) ||
            null;

          const nDistrict =
            sanitizeLocality(addr.state_district) ||
            sanitizeLocality(addr.county) ||
            sanitizeLocality(addr.city_district) ||
            sanitizeLocality(addr.district) ||
            null;

          const nState = sanitizeLocality(addr.state) || null;

          if (nLocality) localityName = nLocality;
          if (nCity && !cityName) cityName = nCity;
          if (nDistrict && !districtName) districtName = nDistrict;
          if (nState && !stateName) stateName = nState;
        }
      }
    } catch (nomErr) {}

    // 3. BigDataCloud client reverse geocoding fallback (client-friendly, no secret keys)
    if (!cityName || !stateName) {
      try {
        const controller2 = new AbortController();
        const timer2 = setTimeout(() => controller2.abort(), 2000);
        const bdcRes = await fetch(
          `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lng}&localityLanguage=en`,
          { signal: controller2.signal }
        );
        clearTimeout(timer2);
        if (bdcRes.ok) {
          const bdcData = await bdcRes.json();
          if (bdcData) {
            const bdcLoc = sanitizeLocality(bdcData.locality);
            const bdcCity = sanitizeLocality(bdcData.city);
            const bdcState = sanitizeLocality(bdcData.principalSubdivision);

            if (bdcLoc && !localityName) localityName = bdcLoc;
            if (bdcCity && !cityName) cityName = bdcCity;
            if (bdcState && !stateName) stateName = bdcState;
          }
        }
      } catch (bdcErr) {}
    }

    return { localityName, cityName, districtName, stateName, fullDisplayName };
  }, []);

  // Live Location Detection (Device GPS + Reverse Geocode + Graceful Error Handling)
  const detectDeviceLocation = useCallback(async (forceRefresh = false) => {
    if (!isMountedRef.current) return;
    if (forceRefresh) {
      setLocating(true);
      setLocationError(null);
    }

    try {
      let coords = null;
      let detectedLocalityName = null;
      let detectedCityName = null;
      let detectedDistrictName = null;
      let detectedStateName = null;
      let isTrueGps = false;
      let failureReason = null;
      let measuredAccuracy = null;

      // Platform: Web Geolocation API
      if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.geolocation) {
        coords = await new Promise((resolve) => {
          let resolved = false;
          let bestPosition = null;
          let watchId = null;

          const finish = (result, errorMsg = null) => {
            if (!resolved) {
              resolved = true;
              if (watchId !== null) {
                try { navigator.geolocation.clearWatch(watchId); } catch (e) {}
              }
              if (errorMsg) failureReason = errorMsg;
              resolve(result);
            }
          };

          // On forced calibration, allow up to 6s to settle on a high-accuracy reading
          const timer = setTimeout(() => {
            if (bestPosition?.coords) {
              finish(bestPosition.coords);
            } else {
              finish(null, 'Location request timed out. Please check your GPS signal.');
            }
          }, forceRefresh ? 6000 : 2500);

          try {
            // First attempt high accuracy single shot
            navigator.geolocation.getCurrentPosition(
              (pos) => {
                if (pos?.coords) {
                  isTrueGps = true;
                  bestPosition = pos;
                  measuredAccuracy = pos.coords.accuracy || null;
                  // If accuracy is already good (<= 100m) or not forced refresh, finish immediately
                  if (!forceRefresh || (typeof pos.coords.accuracy === 'number' && pos.coords.accuracy <= 100)) {
                    clearTimeout(timer);
                    finish(pos.coords);
                    return;
                  }
                }
              },
              (err) => {
                // If watch is not started, report error
                if (!bestPosition) {
                  clearTimeout(timer);
                  let msg = 'Unable to acquire location.';
                  if (err?.code === 1) {
                    msg = 'Location permission was denied. Please allow location access in your browser.';
                  } else if (err?.code === 2) {
                    msg = 'Position unavailable. Please ensure device location / GPS is turned on.';
                  } else if (err?.code === 3) {
                    msg = 'Location acquisition timed out. Please try again.';
                  }
                  finish(null, msg);
                }
              },
              {
                enableHighAccuracy: true,
                timeout: forceRefresh ? 4500 : 2000,
                maximumAge: 0,
              }
            );

            // In background on web if accuracy is coarse (> 100m) and forced, watch briefly for refined reading
            if (forceRefresh) {
              watchId = navigator.geolocation.watchPosition(
                (watchPos) => {
                  if (watchPos?.coords) {
                    isTrueGps = true;
                    if (!bestPosition || (typeof watchPos.coords.accuracy === 'number' && watchPos.coords.accuracy < (bestPosition.coords.accuracy || Infinity))) {
                      bestPosition = watchPos;
                      measuredAccuracy = watchPos.coords.accuracy || null;
                    }
                    if (typeof watchPos.coords.accuracy === 'number' && watchPos.coords.accuracy <= 50) {
                      clearTimeout(timer);
                      finish(watchPos.coords);
                    }
                  }
                },
                () => {},
                { enableHighAccuracy: true, maximumAge: 0 }
              );
            }
          } catch (e) {
            clearTimeout(timer);
            finish(null, 'Geolocation is not available.');
          }
        });
      } else if (Location && Location.requestForegroundPermissionsAsync) {
        // Platform: React Native / Expo Native on iOS & Android
        try {
          // Check if location services are enabled on device
          if (Location.hasServicesEnabledAsync) {
            try {
              const servicesEnabled = await Location.hasServicesEnabledAsync();
              if (!servicesEnabled) {
                failureReason = 'Device GPS / Location Services are disabled. Please turn on Location in device settings.';
              }
            } catch (e) {}
          }

          if (!failureReason) {
            const { status, canAskAgain } = await Location.requestForegroundPermissionsAsync();
            if (status === 'granted') {
              // Request highest accuracy GPS fix on device
              const loc = await Location.getCurrentPositionAsync({
                accuracy: forceRefresh ? Location.Accuracy.Highest : Location.Accuracy.High,
              });
              if (loc?.coords) {
                coords = loc.coords;
                isTrueGps = true;
                measuredAccuracy = loc.coords.accuracy || null;

                // If accuracy reading is poor (> 500m) on forced refresh, try one quick refinement
                if (forceRefresh && typeof loc.coords.accuracy === 'number' && loc.coords.accuracy > 500) {
                  try {
                    const refinedLoc = await Location.getCurrentPositionAsync({
                      accuracy: Location.Accuracy.Highest,
                    });
                    if (refinedLoc?.coords && (refinedLoc.coords.accuracy || Infinity) < loc.coords.accuracy) {
                      coords = refinedLoc.coords;
                      measuredAccuracy = refinedLoc.coords.accuracy || null;
                    }
                  } catch (refineErr) {}
                }
              }
            } else if (status === 'denied') {
              if (canAskAgain === false) {
                failureReason = 'Location permission permanently denied. Enable permissions in App Settings.';
              } else {
                failureReason = 'Location permission was denied. Please allow location access to auto-detect base.';
              }
            }
          }
        } catch (nativeErr) {
          failureReason = nativeErr?.message || 'Unable to detect location. Please check device GPS.';
        }
      }

      // If device GPS succeeded, reverse-geocode exact coordinates to identify locality, city & state
      if (coords && typeof coords.latitude === 'number' && typeof coords.longitude === 'number') {
        const geo = await reverseGeocodeCoordinates(coords.latitude, coords.longitude);
        detectedLocalityName = geo.localityName;
        detectedCityName = geo.cityName;
        detectedDistrictName = geo.districtName;
        detectedStateName = geo.stateName;

        // Check if accuracy is low (> 1500m)
        const isLowAccuracy = typeof measuredAccuracy === 'number' && measuredAccuracy > 1500;

        // Formulate honest display:
        // Priority for primary title:
        // 1. Locality (e.g. Brookefield) if high accuracy and available
        // 2. City (e.g. Bengaluru)
        // 3. District / State
        // DO NOT snap coordinates or name to predefined cities!
        let finalTitle = detectedLocalityName || detectedCityName || detectedDistrictName || 'Current Location';
        if (isLowAccuracy && !detectedLocalityName && detectedCityName) {
          // If accuracy is too poor to identify neighborhood, display City honestly
          finalTitle = detectedCityName;
        }

        const finalCity = detectedCityName || detectedLocalityName || null;
        const finalDistrict = detectedDistrictName || null;
        const finalState = detectedStateName
          ? normalizeStateName(detectedStateName, resolveStateForCity(finalCity || finalTitle, 'Karnataka'))
          : resolveStateForCity(finalCity || finalTitle, 'Karnataka');

        const detected = {
          status: 'granted',
          city: finalTitle, // Primary label shown in header (e.g. Brookefield)
          locality: detectedLocalityName || null,
          parentCity: finalCity,
          district: finalDistrict,
          state: finalState,
          country: 'India',
          lat: coords.latitude, // Retain exact device GPS coordinates (never snapped)
          lng: coords.longitude,
          accuracy: measuredAccuracy,
          isLowAccuracy,
          isGPS: true,
          isManual: false,
        };

        if (isMountedRef.current) {
          setUserLocation(detected);
          cachedLocationRef.current = detected;
          if (finalState) setSelectedState(finalState);
          setLocationError(null);
          setShowLocationPicker(false);
          AsyncStorage.setItem(USER_LOCATION_STORAGE_KEY, JSON.stringify(detected)).catch(() => {});
        }
        return;
      }

      // If user manually tapped "Auto-Detect Current Location" and GPS failed, handle error honestly
      if (forceRefresh) {
        const errorText = failureReason || 'Could not acquire device GPS coordinates. Please select your base manually.';
        if (isMountedRef.current) {
          setLocationError(errorText);
        }
        if (Platform.OS !== 'web') {
          Alert.alert(
            'Location Detection',
            errorText,
            failureReason && failureReason.includes('Settings') && Linking?.openSettings
              ? [
                  { text: 'Cancel', style: 'cancel' },
                  { text: 'Open Settings', onPress: () => Linking.openSettings() },
                ]
              : [{ text: 'OK' }]
          );
        }
        return;
      }

      // Background startup fallback (non-forced): preserve saved location or profile location
      let savedLoc = null;
      try {
        const savedRaw = await AsyncStorage.getItem(USER_LOCATION_STORAGE_KEY);
        if (savedRaw) savedLoc = JSON.parse(savedRaw);
      } catch {}

      if (savedLoc?.city) {
        if (isMountedRef.current) {
          setUserLocation(savedLoc);
          cachedLocationRef.current = savedLoc;
          if (savedLoc.state) setSelectedState(savedLoc.state);
        }
      } else if (profile?.city) {
        const profState = profile.state || resolveStateForCity(profile.city) || 'Karnataka';
        const profLoc = {
          status: 'prompt',
          city: profile.city,
          district: null,
          state: profState,
          country: 'India',
          lat: null,
          lng: null,
          isGPS: false,
          isManual: false,
          source: 'PROFILE',
        };
        if (isMountedRef.current) {
          setUserLocation(profLoc);
          cachedLocationRef.current = profLoc;
          if (profState) setSelectedState(profState);
        }
      }
    } catch (err) {
      console.warn('Location detection note:', err);
      if (forceRefresh && isMountedRef.current) {
        setLocationError('Unable to detect location. Please select your travel base manually.');
      }
    } finally {
      if (isMountedRef.current) {
        setLocating(false);
      }
    }
  }, [reverseGeocodeCoordinates, profile?.city, profile?.state]);

  useEffect(() => {
    if (!hasRequestedLocationRef.current) {
      hasRequestedLocationRef.current = true;
      detectDeviceLocation(false);
    }
  }, [detectDeviceLocation]);

  // Supabase Dashboard Data Handler (Fast hydration + background refresh)
  const loadDashboardData = useCallback(async (isSilentRefresh = true) => {
    if (!isSilentRefresh) {
      setLoading(true);
    }
    setLoadError(null);

    const currentUserId = user?.id;

    if (!isSupabaseConfigured || !currentUserId) {
      if (isMountedRef.current) {
        setUpcomingTrips([]);
        setCommunityTrips([]);
        setSummaryStats({
          upcomingCount: 0,
          traveledCount: 0,
          connectionsCount: 0,
          trustScore: profile?.trust_score ? Number(profile.trust_score) : 5.0,
        });
        setLoading(false);
        setRefreshing(false);
      }
      return;
    }

    try {
      const queryPromise = Promise.allSettled([
        supabase
          .from('trips')
          .select('*')
          .eq('user_id', currentUserId)
          .eq('status', 'active')
          .order('date_from', { ascending: true })
          .limit(3),

        supabase
          .from('trips')
          .select('*', { count: 'exact', head: true })
          .eq('user_id', currentUserId)
          .eq('status', 'active'),

        supabase
          .from('trips')
          .select('*', { count: 'exact', head: true })
          .eq('user_id', currentUserId)
          .eq('status', 'completed'),

        supabase
          .from('travel_history')
          .select('*', { count: 'exact', head: true })
          .eq('user_id', currentUserId),

        supabase
          .from('matches')
          .select('*', { count: 'exact', head: true })
          .or(`user_a_id.eq.${currentUserId},user_b_id.eq.${currentUserId}`)
          .eq('status', 'accepted'),

        supabase
          .from('trips')
          .select('id, destination, date_from, date_to, travel_style, looking_for, user_id, users(id, name, avatar_url, verification_status)')
          .neq('user_id', currentUserId)
          .eq('status', 'active')
          .order('created_at', { ascending: false })
          .limit(3),
      ]);

      // 3.5s timeout race so slow network or dormant DB never hangs dashboard
      const timeoutPromise = new Promise((resolve) => setTimeout(() => resolve(null), 3500));
      const settled = await Promise.race([queryPromise, timeoutPromise]);

      if (!isMountedRef.current || !settled) return;

      const [
        userTripsRes,
        upcomingCountRes,
        completedCountRes,
        historyCountRes,
        matchesCountRes,
        communityTripsRes,
      ] = settled;

      const userTrips = userTripsRes.status === 'fulfilled' && !userTripsRes.value.error && userTripsRes.value.data
        ? userTripsRes.value.data
        : [];
      setUpcomingTrips(userTrips);

      const upcomingCount =
        upcomingCountRes.status === 'fulfilled' && upcomingCountRes.value.count !== null
          ? upcomingCountRes.value.count
          : 0;

      const completedCount =
        completedCountRes.status === 'fulfilled' && completedCountRes.value.count !== null
          ? completedCountRes.value.count
          : 0;

      const historyCount =
        historyCountRes.status === 'fulfilled' && historyCountRes.value.count !== null
          ? historyCountRes.value.count
          : 0;

      const connectionsCount =
        matchesCountRes.status === 'fulfilled' && matchesCountRes.value.count !== null
          ? matchesCountRes.value.count
          : 0;

      const newStats = {
        upcomingCount,
        traveledCount: completedCount + historyCount,
        connectionsCount,
        trustScore: profile?.trust_score ? Number(profile.trust_score) : 5.0,
      };
      setSummaryStats(newStats);

      const cTrips = communityTripsRes.status === 'fulfilled' && !communityTripsRes.value.error && communityTripsRes.value.data
        ? communityTripsRes.value.data
        : [];
      setCommunityTrips(cTrips);

      // Save to local cache for instant future loads
      AsyncStorage.setItem(
        '@maybewe_dashboard_cache',
        JSON.stringify({
          summaryStats: newStats,
          upcomingTrips: userTrips,
          communityTrips: cTrips,
        })
      ).catch(() => {});

      const notifCount = await getUnreadNotificationsCount(user?.id || 'user-demo-priya');
      if (isMountedRef.current) setUnreadNotifCount(notifCount);
    } catch (err) {
      console.warn('Dashboard data fetch error:', err);
      if (isMountedRef.current) {
        setLoadError('Unable to refresh dashboard data. Please pull down to retry.');
      }
    } finally {
      if (isMountedRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [user?.id, profile?.trust_score]);

  // Load real Cafés & Real Hangouts for the current location & base
  const loadCafesAndHangouts = useCallback(async () => {
    // 1. Fetch real cafes
    try {
      setCafesLoading(true);
      const allPlaces = await getPlaces({ limit: 40 });
      const userCity = userLocation?.city || 'Bengaluru';
      const userState = userLocation?.state || selectedState || 'Karnataka';

      // Filter genuine cafes / restaurants
      let cafes = allPlaces.filter(
        (p) =>
          p.category === 'Cafes' ||
          (Array.isArray(p.categoryIds) && p.categoryIds.includes('cafes'))
      );

      // Prioritize cafes matching user city or state
      const matchingCity = cafes.filter(
        (c) =>
          c.destination?.toLowerCase() === userCity.toLowerCase() ||
          c.address?.toLowerCase().includes(userCity.toLowerCase())
      );
      const matchingState = cafes.filter(
        (c) =>
          c.state?.toLowerCase() === userState.toLowerCase() &&
          !matchingCity.some((m) => m.id === c.id)
      );
      const otherCafes = cafes.filter(
        (c) =>
          !matchingCity.some((m) => m.id === c.id) &&
          !matchingState.some((m) => m.id === c.id)
      );

      const orderedCafes = [...matchingCity, ...matchingState, ...otherCafes];
      if (isMountedRef.current) {
        setFeaturedCafes(orderedCafes);
      }
    } catch (e) {
      console.warn('Error fetching cafes:', e);
    } finally {
      if (isMountedRef.current) setCafesLoading(false);
    }

    // 2. Fetch real hangouts
    try {
      setHangoutsLoading(true);
      const list = await fetchDiscoverHangouts({ currentUserId: user?.id });
      if (isMountedRef.current && Array.isArray(list)) {
        setNearbyHangouts(list);
      }
    } catch (e) {
      console.warn('Error fetching hangouts:', e);
    } finally {
      if (isMountedRef.current) setHangoutsLoading(false);
    }
  }, [userLocation?.city, userLocation?.state, selectedState, user?.id]);

  useEffect(() => {
    loadCafesAndHangouts();
  }, [loadCafesAndHangouts]);

  const handleToggleSaveCafe = (cafeId) => {
    setSavedCafeIds((prev) => {
      const next = new Set(prev);
      if (next.has(cafeId)) {
        next.delete(cafeId);
      } else {
        next.add(cafeId);
      }
      return next;
    });
  };

  const handleJoinHangout = async (hangout) => {
    if (!hangout?.id) return;
    if (joiningHangoutId) return;

    // Check if user already joined
    const userId = user?.id || 'user-demo-priya';
    const isAlreadyMember = hangout.members?.some((m) => m.id === userId || m.user_id === userId);

    if (isAlreadyMember) {
      // Open hangout detail modal
      setSelectedHangoutDetail(hangout);
      return;
    }

    try {
      setJoiningHangoutId(hangout.id);
      const res = await addHangoutMember(hangout.id, {
        id: userId,
        name: profile?.name || 'Explorer',
        avatar_url: profile?.avatar_url || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=500&auto=format&fit=crop&q=80',
        role: 'member',
        status: 'joined',
      });

      if (res?.success) {
        Alert.alert('Joined Hangout! 🎉', `You have joined "${hangout.title}".`);
        loadCafesAndHangouts();
      } else {
        Alert.alert('Notice', res?.error || 'Unable to join hangout right now.');
      }
    } catch (err) {
      Alert.alert('Error', err.message || 'Could not join hangout.');
    } finally {
      if (isMountedRef.current) setJoiningHangoutId(null);
    }
  };

  useFocusEffect(
    useCallback(() => {
      loadDashboardData(true);
      loadCafesAndHangouts();
    }, [loadDashboardData, loadCafesAndHangouts])
  );

  const handleRefresh = async () => {
    setRefreshing(true);
    setLocationRegionFilter('All');
    setLocationSearchQuery('');
    await Promise.all([
      loadDashboardData(true),
      detectDeviceLocation(true),
      loadCafesAndHangouts(),
    ]);
    setRefreshing(false);
  };

  const handleSearchSubmit = () => {
    const trimmed = searchQuery.trim();
    if (trimmed) {
      router.push({
        pathname: '/(tabs)/discovery',
        params: { destination: trimmed, openZoom: 'true', t: Date.now().toString() },
      });
    } else {
      router.push('/(tabs)/discovery');
    }
  };

  const handleSelectPreference = (pref) => {
    setSelectedPreference(pref);
    if (pref !== 'All') {
      router.push({
        pathname: '/(tabs)/discovery',
        params: { style: pref },
      });
    }
  };

  const handleExplorePlace = (placeName) => {
    if (!placeName) return;
    const clean = placeName.trim();
    router.push({
      pathname: '/(tabs)/discovery',
      params: { destination: clean, openZoom: 'true', t: Date.now().toString() },
    });
  };

  const stateDestinations = useMemo(() => {
    const direct = getDestinationsByState(selectedState);
    if (direct.length > 0) return direct;
    return getNearbyDestinations(selectedState, userLocation?.city);
  }, [selectedState, userLocation?.city]);

  const filteredFamousPlaces = useMemo(() => {
    const statePlaces = getFamousPlacesByState(selectedState);
    let list = FAMOUS_PLACES;
    if (statePlaces.length > 0) {
      const others = FAMOUS_PLACES.filter((p) => !statePlaces.some((sp) => sp.id === p.id));
      list = [...statePlaces, ...others];
    }

    if (famousCategory === 'All') return list;
    if (famousCategory === 'Heritage & Forts') {
      return list.filter((p) =>
        ['World Wonder', 'Colonial Landmark', 'Mughal Citadel', 'Hill Fortress', 'Royal Palace', 'Historical Monument', 'UNESCO Ruins', 'Rock-Cut Caves'].includes(p.category)
      );
    }
    if (famousCategory === 'Temples & Spiritual') {
      return list.filter((p) =>
        ['Spiritual Sanctum', 'Dravidian Temple', 'Ancient Architecture', 'Spiritual Riverfront'].includes(p.category)
      );
    }
    if (famousCategory === 'Wonders & Nature') {
      return list.filter((p) =>
        ['National Monument', 'Scenic Lake', 'Urban Beach', 'Wildlife Sanctuary'].includes(p.category)
      );
    }
    return list;
  }, [selectedState, famousCategory]);

  // Popular Indian States sorted according to travel popularity order
  const popularStatesList = useMemo(() => {
    return [...INDIA_STATES_DATA].sort((a, b) => {
      const idxA = POPULAR_STATES_ORDER.indexOf(a.name);
      const idxB = POPULAR_STATES_ORDER.indexOf(b.name);
      if (idxA !== -1 && idxB !== -1) return idxA - idxB;
      if (idxA !== -1) return -1;
      if (idxB !== -1) return 1;
      return a.name.localeCompare(b.name);
    });
  }, []);

  // Filtered Cities strictly scoped to the selected state (or search query)
  const filteredLocationResults = useMemo(() => {
    const q = locationSearchQuery.trim().toLowerCase();

    // When searching: search across all supported states, cities, districts, attractions
    if (q) {
      const cityMatches = MAJOR_INDIAN_CITIES.filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          (c.district && c.district.toLowerCase().includes(q)) ||
          (Array.isArray(c.districts) && c.districts.some((d) => d.toLowerCase().includes(q))) ||
          (c.state && c.state.toLowerCase().includes(q)) ||
          (Array.isArray(c.tags) && c.tags.some((t) => t.toLowerCase().includes(q))) ||
          (Array.isArray(c.famousAttractions) && c.famousAttractions.some((a) => a.toLowerCase().includes(q)))
      );

      // Prioritize active base in search if it matches
      if (userLocation?.city) {
        const activeIdx = cityMatches.findIndex((c) => c.name.toLowerCase() === userLocation.city.toLowerCase());
        if (activeIdx > 0) {
          const activeItem = cityMatches[activeIdx];
          cityMatches.splice(activeIdx, 1);
          cityMatches.unshift(activeItem);
        }
      }

      return cityMatches.slice(0, 40);
    }

    // When NOT searching: dynamically show popular cities strictly belonging to the selected state
    const stateCities = MAJOR_INDIAN_CITIES.filter((c) => {
      return c.state.toLowerCase() === selectedState.toLowerCase();
    });

    // If active base is within this selected state, place it at the top
    if (userLocation?.city) {
      const activeIdx = stateCities.findIndex((c) => c.name.toLowerCase() === userLocation.city.toLowerCase());
      if (activeIdx > 0) {
        const activeItem = stateCities[activeIdx];
        stateCities.splice(activeIdx, 1);
        stateCities.unshift(activeItem);
      }
    }

    return stateCities;
  }, [locationSearchQuery, selectedState, userLocation?.city]);

  const handleSelectLocation = useCallback((item) => {
    const cityName = item.name;
    const stateName = item.state || resolveStateForCity(item.name) || normalizeStateName(item.name);
    const updated = {
      status: 'granted',
      city: cityName,
      district: item.district || null,
      state: stateName,
      country: 'India',
      lat: item.lat || null,
      lng: item.lng || null,
      isManual: true,
      isGPS: false,
    };
    setUserLocation(updated);
    cachedLocationRef.current = updated;
    setSelectedState(stateName);
    setShowLocationPicker(false);
    setLocationSearchQuery('');
    AsyncStorage.setItem(USER_LOCATION_STORAGE_KEY, JSON.stringify(updated)).catch(() => {});
  }, []);

  const firstName = profile?.name?.trim() ? profile.name.trim().split(' ')[0] : 'Explorer';
  const isVerified = profile?.verification_status === 'verified';
  const trustScorePercentage = Math.round((summaryStats.trustScore || 5.0) * 20);

  return (
    <View style={styles.root}>
      <View style={styles.container}>
        <ScrollView
          contentContainerStyle={[
            styles.scrollBody,
            { paddingBottom: Math.max(insets.bottom, 24) + 100 },
          ]}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={handleRefresh}
              tintColor="#0A84FF"
              colors={['#0A84FF']}
            />
          }
        >
          {/* ============================================================ */}
          {/* 1. HEADER (MaybeWe Logo & Inbox Notification Button)         */}
          {/* ============================================================ */}
          <View style={[styles.headerRow, { paddingTop: Math.max(insets.top, 16) + 4 }]}>
            <TouchableOpacity
              onPress={() => router.push('/(tabs)/index')}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel="MaybeWe Home"
              style={styles.headerLogoWrapper}
            >
              <MaybeWeBrandLogo width={128} height={38} />
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => setNotifModalVisible(true)}
              activeOpacity={0.82}
              style={styles.inboxButton}
              accessibilityRole="button"
              accessibilityLabel="Notifications and Messages"
            >
              <Ionicons name="mail-outline" size={22} color="#0B1B30" />
              {unreadNotifCount > 0 && <View style={styles.inboxBlueDot} />}
            </TouchableOpacity>
          </View>

          {/* ============================================================ */}
          {/* 2. HERO SECTION (Tagline, Explore Together, Airplane & Hills) */}
          {/* ============================================================ */}
          <View style={styles.heroSection}>
            {/* Soft blue mountain hills blending into the background */}
            <Svg
              width={250}
              height={150}
              viewBox="0 0 250 150"
              style={styles.heroMountainSvg}
              pointerEvents="none"
            >
              <Defs>
                <SvgGradient id="heroHillBack" x1="0" y1="0" x2="0" y2="1">
                  <Stop offset="0" stopColor="#CFE5FF" stopOpacity="0.65" />
                  <Stop offset="1" stopColor="#F4F8FC" stopOpacity="0" />
                </SvgGradient>
                <SvgGradient id="heroHillFront" x1="0" y1="0" x2="0" y2="1">
                  <Stop offset="0" stopColor="#B8D9FF" stopOpacity="0.55" />
                  <Stop offset="1" stopColor="#F4F8FC" stopOpacity="0" />
                </SvgGradient>
              </Defs>
              <Path
                d="M10 150 C65 110, 125 65, 195 55 C225 51, 240 58, 250 65 L250 150 Z"
                fill="url(#heroHillBack)"
              />
              <Path
                d="M65 150 C115 118, 165 88, 250 92 L250 150 Z"
                fill="url(#heroHillFront)"
              />
            </Svg>

            {/* Looped dotted flight path + small blue airplane on the right */}
            <Svg
              width={140}
              height={115}
              viewBox="0 0 140 115"
              style={styles.heroPlaneSvg}
              pointerEvents="none"
            >
              <Path
                d="M12 104 C42 98, 65 82, 54 64 C44 48, 24 58, 32 74 C40 90, 76 78, 108 38"
                stroke="#7B8BA0"
                strokeWidth="1.4"
                strokeDasharray="3.5 3.5"
                fill="none"
              />
              <Path
                d="M127 14 L111 22 L117 25 L115 33 L121 27 L128 31 L127 14 Z"
                fill="#0A84FF"
              />
            </Svg>

            <View style={styles.heroContent}>
              <Text style={styles.heroTagline}>TRAVEL • MEET • EXPLORE</Text>
              <Text style={styles.heroHeadline}>Explore</Text>
              <View style={styles.togetherWrap}>
                <View style={styles.togetherRow}>
                  <Text style={styles.heroHeadlineTogether}>Together</Text>
                  <Svg
                    width={22}
                    height={22}
                    viewBox="0 0 24 24"
                    style={styles.togetherBurst}
                    pointerEvents="none"
                  >
                    <Path d="M4 10 L10 5" stroke="#0A84FF" strokeWidth="2.2" strokeLinecap="round" />
                    <Path d="M6 15 L15 12" stroke="#0A84FF" strokeWidth="2.2" strokeLinecap="round" />
                    <Path d="M6 20 L13 20" stroke="#0A84FF" strokeWidth="2.2" strokeLinecap="round" />
                  </Svg>
                </View>
                <Svg width={152} height={10} viewBox="0 0 152 10" style={styles.togetherUnderline}>
                  <Path
                    d="M3 7 Q76 1.5 148 5.5"
                    stroke="#0A84FF"
                    strokeWidth="3.2"
                    strokeLinecap="round"
                    fill="none"
                  />
                </Svg>
              </View>
              <Text style={styles.heroSubtitle}>
                Join hangouts, plan trips and{'\n'}connect with fellow travelers.
              </Text>
            </View>
          </View>

          {/* ============================================================ */}
          {/* 3. MAIN FEATURE CARDS (Compact Gradient Style)               */}
          {/* ============================================================ */}
          {/* CARD 1: Join Hangouts */}
          <TouchableOpacity
            onPress={() => router.push('/hangouts')}
            activeOpacity={0.9}
            style={styles.featureCard}
            accessibilityRole="button"
            accessibilityLabel="Join Hangouts"
          >
            <LinearGradient
              colors={['#FFFFFF', '#F7FBFF', '#E4F1FF']}
              locations={[0, 0.58, 1]}
              start={{ x: 0, y: 0.2 }}
              end={{ x: 1, y: 1 }}
              style={styles.featureCardGradient}
            >
              {/* Soft blue wave accent in bottom-right corner */}
              <Svg
                width={140}
                height={70}
                viewBox="0 0 140 70"
                style={styles.featureCornerWave}
                pointerEvents="none"
              >
                <Path
                  d="M20 70 C65 62, 105 40, 140 12 L140 70 Z"
                  fill="rgba(10, 132, 255, 0.14)"
                />
              </Svg>

              <View style={styles.featureCardRow}>
                <View style={styles.featureIconBadge}>
                  <Svg width={24} height={24} viewBox="0 0 24 24" fill="none">
                    <Circle cx="12" cy="8.5" r="3" stroke="#0A84FF" strokeWidth="1.9" />
                    <Path
                      d="M6.8 18.5C6.8 15.6 9.1 13.5 12 13.5C14.9 13.5 17.2 15.6 17.2 18.5"
                      stroke="#0A84FF"
                      strokeWidth="1.9"
                      strokeLinecap="round"
                    />
                    <Circle cx="5.5" cy="10" r="2.1" stroke="#0A84FF" strokeWidth="1.7" />
                    <Path
                      d="M2.5 17.5C2.5 15.6 3.8 14.3 5.7 14.3"
                      stroke="#0A84FF"
                      strokeWidth="1.7"
                      strokeLinecap="round"
                    />
                    <Circle cx="18.5" cy="10" r="2.1" stroke="#0A84FF" strokeWidth="1.7" />
                    <Path
                      d="M21.5 17.5C21.5 15.6 20.2 14.3 18.3 14.3"
                      stroke="#0A84FF"
                      strokeWidth="1.7"
                      strokeLinecap="round"
                    />
                  </Svg>
                </View>

                <View style={styles.featureDivider} />

                <View style={styles.featureTextCol}>
                  <Text style={styles.featureTitle}>Join Hangouts</Text>
                  <Text style={styles.featureDescription}>
                    Meet new people and be part of exciting hangouts nearby.
                  </Text>
                </View>

                <View style={styles.featureArrowCircle}>
                  <Ionicons name="arrow-forward" size={18} color="#0A84FF" />
                </View>
              </View>
            </LinearGradient>
          </TouchableOpacity>

          {/* CARD 2: Join a Trip */}
          <TouchableOpacity
            onPress={() => router.push('/(tabs)/trips')}
            activeOpacity={0.9}
            style={styles.featureCard}
            accessibilityRole="button"
            accessibilityLabel="Join a Trip"
          >
            <LinearGradient
              colors={['#FFFFFF', '#F7FBFF', '#E4F1FF']}
              locations={[0, 0.58, 1]}
              start={{ x: 0, y: 0.2 }}
              end={{ x: 1, y: 1 }}
              style={styles.featureCardGradient}
            >
              {/* Soft blue wave accent in bottom-right corner */}
              <Svg
                width={140}
                height={70}
                viewBox="0 0 140 70"
                style={styles.featureCornerWave}
                pointerEvents="none"
              >
                <Path
                  d="M20 70 C65 62, 105 40, 140 12 L140 70 Z"
                  fill="rgba(10, 132, 255, 0.14)"
                />
              </Svg>

              <View style={styles.featureCardRow}>
                <View style={styles.featureIconBadge}>
                  <Svg width={24} height={24} viewBox="0 0 24 24" fill="none">
                    <Path
                      d="M3 17.5L8.2 9.2C8.7 8.4 9.9 8.4 10.4 9.2L13.5 14.2M12.2 12.2L15.1 7.6C15.6 6.8 16.8 6.8 17.3 7.6L21 17.5H3Z"
                      stroke="#0A84FF"
                      strokeWidth="1.9"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </Svg>
                </View>

                <View style={styles.featureDivider} />

                <View style={styles.featureTextCol}>
                  <Text style={styles.featureTitle}>Join a Trip</Text>
                  <Text style={styles.featureDescription}>
                    Discover upcoming trips and travel with like-minded explorers.
                  </Text>
                </View>

                <View style={styles.featureArrowCircle}>
                  <Ionicons name="arrow-forward" size={18} color="#0A84FF" />
                </View>
              </View>
            </LinearGradient>
          </TouchableOpacity>

          {/* ============================================================ */}
          {/* 4. TRENDING DESTINATIONS (Coorg, Goa, Manali)                 */}
          {/* ============================================================ */}
          <View style={styles.destinationsSection}>
            <View style={styles.destinationsHeaderRow}>
              <Text style={styles.destinationsSectionTitle}>Trending Destinations</Text>
              <TouchableOpacity
                onPress={() => router.push('/destinations')}
                activeOpacity={0.75}
                style={styles.seeAllBtn}
                accessibilityRole="button"
                accessibilityLabel="See all trending destinations"
              >
                <Text style={styles.seeAllText}>See All</Text>
                <Ionicons name="arrow-forward" size={13} color="#0A84FF" style={{ marginLeft: 4 }} />
              </TouchableOpacity>
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.destinationsScrollContent}
            >
              {HOMEPAGE_TRENDING_DESTINATIONS.map((dest) => (
                <TouchableOpacity
                  key={dest.id}
                  onPress={() => router.push(`/destinations/${dest.id}`)}
                  activeOpacity={0.9}
                  style={styles.destCard}
                  accessibilityRole="button"
                  accessibilityLabel={`${dest.name}, ${dest.state}`}
                >
                  <Image
                    source={dest.image}
                    style={styles.destCardImage}
                    resizeMode="cover"
                  />
                  <LinearGradient
                    colors={['transparent', 'rgba(5, 16, 32, 0.86)']}
                    locations={[0.42, 1]}
                    style={StyleSheet.absoluteFillObject}
                  />
                  <View style={styles.destCardBottom}>
                    <Text style={styles.destCardName} numberOfLines={1}>{dest.name}</Text>
                    <View style={styles.destCardLocRow}>
                      <Ionicons name="location-outline" size={11} color="rgba(255, 255, 255, 0.9)" />
                      <Text style={styles.destCardLocText} numberOfLines={1}>{dest.state}</Text>
                    </View>
                  </View>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        </ScrollView>
        {/* ============================================================ */}
        {/* TRAVEL BASE CALIBRATION / LOCATION PICKER MODAL              */}
        {/* ============================================================ */}
        <Modal
          visible={showLocationPicker}
          transparent={true}
          animationType="fade"
          onRequestClose={() => setShowLocationPicker(false)}
        >
          <Pressable
            style={styles.modalOverlay}
            onPress={() => setShowLocationPicker(false)}
          >
            <Pressable
              style={styles.modalContent}
              onPress={(e) => {
                if (e && e.stopPropagation) e.stopPropagation();
              }}
            >
              {/* Header */}
              <View style={styles.modalHeaderRow}>
                <View style={styles.modalHeaderLeft}>
                  <Text style={styles.modalTitle}>Choose your travel base</Text>
                  <Text style={styles.modalSubtitle} numberOfLines={2}>
                    {userLocation?.city
                      ? `Current base: ${userLocation.locality ? `${userLocation.locality}, ` : ''}${userLocation.parentCity || userLocation.city}${userLocation.state ? `, ${userLocation.state}` : ''}${userLocation.isLowAccuracy ? ' (Approximate)' : ''}`
                      : 'Select your Indian travel hub or home city'}
                  </Text>
                </View>
                <TouchableOpacity
                  style={styles.modalCloseBtn}
                  onPress={() => setShowLocationPicker(false)}
                  {...(Platform.OS === 'web' ? { onClick: () => setShowLocationPicker(false) } : {})}
                  activeOpacity={0.7}
                  accessibilityLabel="Close location picker"
                >
                  <Ionicons name="close" size={18} color="#171817" />
                </TouchableOpacity>
              </View>

              {/* Primary Action: Auto-Detect Location (GPS) */}
              <TouchableOpacity
                style={[
                  styles.modalAutoDetectBtn,
                  locating && styles.modalAutoDetectBtnLoading,
                ]}
                onPress={() => detectDeviceLocation(true)}
                {...(Platform.OS === 'web' ? { onClick: () => detectDeviceLocation(true) } : {})}
                disabled={locating}
                activeOpacity={0.85}
              >
                <View style={styles.modalAutoDetectIconBox}>
                  {locating ? (
                    <ActivityIndicator size="small" color="#171817" />
                  ) : (
                    <Ionicons name="navigate" size={17} color="#171817" />
                  )}
                </View>
                <View style={styles.modalAutoDetectTextBox}>
                  <Text style={styles.modalAutoDetectTitle}>
                    {locating ? 'Acquiring Device GPS...' : 'Auto-Detect Current Location'}
                  </Text>
                  <Text style={styles.modalAutoDetectSub}>
                    {locating ? 'Resolving neighborhood & city coordinates' : 'Calibrate base using device sensor'}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={16} color="#77766F" />
              </TouchableOpacity>

              {/* Location Error / Notice Banner */}
              {locationError ? (
                <View style={styles.modalErrorBanner}>
                  <Ionicons name="information-circle-outline" size={16} color="#9C4444" />
                  <Text style={styles.modalErrorBannerText}>{locationError}</Text>
                  <TouchableOpacity
                    onPress={() => setLocationError(null)}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <Ionicons name="close" size={14} color="#9C4444" />
                  </TouchableOpacity>
                </View>
              ) : null}

              {/* Modern Search Bar */}
              <View style={styles.modalSearchWrap}>
                <Ionicons name="search" size={17} color="#77766F" />
                <TextInput
                  style={styles.modalSearchInput}
                  placeholder="Search Indian cities, districts, states..."
                  placeholderTextColor="#8C8A82"
                  value={locationSearchQuery}
                  onChangeText={(t) => {
                    setLocationSearchQuery(t);
                    if (locationError) setLocationError(null);
                  }}
                  autoCorrect={false}
                  autoCapitalize="none"
                />
                {locationSearchQuery.length > 0 && (
                  <TouchableOpacity
                    onPress={() => setLocationSearchQuery('')}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <Ionicons name="close-circle" size={16} color="#77766F" />
                  </TouchableOpacity>
                )}
              </View>

              {/* Popular States Horizontal Scroll Selector */}
              <View style={styles.modalSectionHeader}>
                <Text style={styles.modalSectionTitle}>Popular States</Text>
                <Text style={styles.modalSectionSubTitle}>
                  {selectedState}
                </Text>
              </View>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={styles.modalStatesScroll}
                contentContainerStyle={styles.modalStatesScrollContent}
              >
                {popularStatesList.map((stateObj) => {
                  const isSelected = selectedState.toLowerCase() === stateObj.name.toLowerCase();
                  return (
                    <TouchableOpacity
                      key={`state-chip-${stateObj.id || stateObj.name}`}
                      style={[
                        styles.modalStateChip,
                        isSelected && styles.modalStateChipActive,
                      ]}
                      onPress={() => {
                        setSelectedState(stateObj.name);
                        if (locationSearchQuery) setLocationSearchQuery('');
                      }}
                      {...(Platform.OS === 'web' ? { onClick: () => {
                        setSelectedState(stateObj.name);
                        if (locationSearchQuery) setLocationSearchQuery('');
                      } } : {})}
                      activeOpacity={0.72}
                    >
                      {isSelected && <View style={styles.modalStateDotActive} />}
                      <Text
                        style={[
                          styles.modalStateChipText,
                          isSelected && styles.modalStateChipTextActive,
                        ]}
                      >
                        {stateObj.name}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>

              {/* State → Popular Cities / Destinations List */}
              <View style={styles.modalSectionHeader}>
                <Text style={styles.modalSectionTitle}>
                  {locationSearchQuery
                    ? `Search Results (${filteredLocationResults.length})`
                    : `Destinations in ${selectedState} (${filteredLocationResults.length})`}
                </Text>
              </View>
              <ScrollView
                style={styles.modalResultsList}
                contentContainerStyle={{ paddingBottom: 6 }}
                showsVerticalScrollIndicator={true}
                nestedScrollEnabled={true}
              >
                {filteredLocationResults.length === 0 ? (
                  <View style={styles.modalEmptyWrap}>
                    <Ionicons name="location-outline" size={32} color="#A9A49A" />
                    <Text style={styles.modalEmptyText}>No destinations found</Text>
                    <Text style={styles.modalEmptySub}>
                      {locationSearchQuery
                        ? 'Try searching for another city, district or state'
                        : `No registered travel bases for ${selectedState} yet`}
                    </Text>
                  </View>
                ) : (
                  filteredLocationResults.map((item) => {
                    const isCurrent = userLocation.city?.toLowerCase() === item.name.toLowerCase();
                    return (
                      <TouchableOpacity
                        key={`city-item-${item.id || item.name}-${item.state}`}
                        style={[
                          styles.modalCityItem,
                          isCurrent && styles.modalCityItemActive,
                        ]}
                        onPress={() => handleSelectLocation(item)}
                        {...(Platform.OS === 'web' ? { onClick: () => handleSelectLocation(item) } : {})}
                        activeOpacity={0.75}
                      >
                        <View style={styles.modalCityItemLeft}>
                          <View style={[styles.modalCityPin, isCurrent && styles.modalCityPinActive]}>
                            <Ionicons
                              name={isCurrent ? 'checkmark' : 'location-outline'}
                              size={15}
                              color={isCurrent ? '#171817' : '#57564F'}
                            />
                          </View>
                          <View style={{ flex: 1, marginRight: 8 }}>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                              <Text
                                style={[
                                  styles.modalCityName,
                                  isCurrent && styles.modalCityNameActive,
                                ]}
                              >
                                {item.name}
                              </Text>
                              {isCurrent && (
                                <View style={styles.modalPresentTag}>
                                  <Text style={styles.modalPresentTagText}>Active Base</Text>
                                </View>
                              )}
                            </View>
                            <Text style={styles.modalCityState} numberOfLines={1}>
                              {item.district ? `${item.district} • ${item.state}` : item.state}
                            </Text>
                          </View>
                        </View>
                        <View style={styles.modalCityBadge}>
                          <Text style={styles.modalCityBadgeText}>
                            {item.state || 'India'}
                          </Text>
                        </View>
                      </TouchableOpacity>
                    );
                  })
                )}
              </ScrollView>
            </Pressable>
          </Pressable>
        </Modal>

        {/* Concierge Notification Center */}
        <NotificationCenterModal
          visible={notifModalVisible}
          onClose={() => {
            setNotifModalVisible(false);
            loadDashboardData(false);
          }}
          userId={user?.id || 'user-demo-priya'}
          onOpenPlace={(placeId) => {
            router.push({
              pathname: '/(tabs)/discovery',
              params: { mode: 'places', placeId },
            });
          }}
        />

        {/* Destination Detail Experience */}
        <DestinationDetailModal
          visible={destinationDetailModalVisible}
          onClose={() => setDestinationDetailModalVisible(false)}
          destination={selectedDestinationForDetail}
          onOpenPlace={(placeId) => {
            router.push({
              pathname: '/(tabs)/discovery',
              params: { mode: 'places', placeId },
            });
          }}
          onOpenHangout={(hangoutId) => {
            if (isSupabaseConfigured && isValidUUID(hangoutId)) {
              getOrCreateHangoutChat(hangoutId, user?.id)
                .then((res) => {
                  if (res?.success && res?.id && isValidUUID(res.id)) {
                    router.push({
                      pathname: `/chat/${res.id}`,
                      params: { isGroup: 'true', partnerName: 'Hangout Circle' },
                    });
                  } else {
                    router.push('/(tabs)/matches');
                  }
                })
                .catch(() => router.push('/(tabs)/matches'));
            } else if (!isSupabaseConfigured) {
              router.push({
                pathname: `/chat/group-hangout-${hangoutId}`,
                params: { isGroup: 'true', partnerName: 'Hangout Circle' },
              });
            } else {
              router.push('/(tabs)/matches');
            }
          }}
          onOpenTraveler={(_traveler) => {
            router.push('/(tabs)/discovery');
          }}
        />
        {/* Create Hangout Modal */}
        <CreateHangoutModal
          visible={createHangoutVisible}
          onClose={() => setCreateHangoutVisible(false)}
          onCreated={() => {
            setCreateHangoutVisible(false);
            loadCafesAndHangouts();
          }}
          initialDestination={userLocation?.city || 'Bengaluru'}
          currentUser={user}
        />

        {/* Place Detail Modal */}
        <PlaceDetailModal
          visible={!!selectedPlaceDetail}
          place={selectedPlaceDetail}
          onClose={() => setSelectedPlaceDetail(null)}
          onPlanHangoutHere={() => {
            setSelectedPlaceDetail(null)
            setCreateHangoutVisible(true);
          }}
        />

        {/* Hangout Detail Modal */}
        <HangoutDetailModal
          visible={!!selectedHangoutDetail}
          hangout={selectedHangoutDetail}
          onClose={() => setSelectedHangoutDetail(null)}
          currentUser={user}
          onHangoutUpdated={() => loadCafesAndHangouts()}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    width: '100%',
    maxWidth: '100%',
    backgroundColor: '#F4F8FC', // Soft light-blue background matching Chats and Trips
  },
  container: {
    flex: 1,
    width: '100%',
    maxWidth: '100%',
    backgroundColor: '#F4F8FC',
  },
  scrollBody: {
    width: '100%',
    maxWidth: '100%',
  },

  // 1. Header (Logo & Inbox Button)
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 4,
    backgroundColor: '#F4F8FC',
  },
  headerLogoWrapper: {
    alignItems: 'flex-start',
    justifyContent: 'center',
  },
  inboxButton: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(10, 132, 255, 0.08)',
    position: 'relative',
    ...Platform.select({
      web: {
        boxShadow: '0 4px 14px rgba(10, 132, 255, 0.08)',
      },
      ios: {
        shadowColor: '#0A84FF',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.1,
        shadowRadius: 8,
      },
      android: {
        elevation: 3,
      },
    }),
  },
  inboxBlueDot: {
    position: 'absolute',
    top: 9,
    right: 9,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#0A84FF',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
  },

  // 2. Hero Section
  heroSection: {
    position: 'relative',
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 20,
    minHeight: 196,
    justifyContent: 'center',
    overflow: 'hidden',
  },
  heroMountainSvg: {
    position: 'absolute',
    bottom: -4,
    right: -8,
  },
  heroPlaneSvg: {
    position: 'absolute',
    top: 26,
    right: 16,
  },
  heroContent: {
    zIndex: 2,
    maxWidth: 265,
  },
  heroTagline: {
    fontFamily: FONTS.bold,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 2.1,
    color: '#60738A',
    textTransform: 'uppercase',
    marginBottom: 10,
  },
  heroHeadline: {
    fontFamily: FONTS.extraBold,
    fontSize: 38,
    lineHeight: 42,
    fontWeight: '800',
    color: '#0B1B30',
    letterSpacing: -0.6,
  },
  togetherWrap: {
    marginTop: -2,
    marginBottom: 12,
    alignSelf: 'flex-start',
  },
  togetherRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  heroHeadlineTogether: {
    fontFamily: FONTS.extraBold,
    fontSize: 38,
    lineHeight: 44,
    fontWeight: '800',
    fontStyle: 'italic',
    color: '#0A84FF',
    letterSpacing: -0.6,
  },
  togetherBurst: {
    marginLeft: 3,
    marginTop: 2,
  },
  togetherUnderline: {
    marginTop: -2,
  },
  heroSubtitle: {
    fontFamily: FONTS.medium,
    fontSize: 14,
    lineHeight: 20,
    color: '#60738A',
    fontWeight: '500',
  },

  // 3. Main Feature Cards (Compact Gradient Style)
  featureCard: {
    marginHorizontal: 20,
    marginBottom: 14,
    borderRadius: 22,
    overflow: 'hidden',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E8F1FA',
    ...Platform.select({
      web: {
        boxShadow: '0 6px 20px rgba(11, 27, 48, 0.06)',
      },
      ios: {
        shadowColor: '#0B1B30',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.06,
        shadowRadius: 12,
      },
      android: {
        elevation: 3,
      },
    }),
  },
  featureCardGradient: {
    paddingVertical: 18,
    paddingHorizontal: 16,
    minHeight: 116,
    justifyContent: 'center',
    position: 'relative',
  },
  featureCornerWave: {
    position: 'absolute',
    right: 0,
    bottom: 0,
  },
  featureCardRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  featureIconBadge: {
    width: 50,
    height: 50,
    borderRadius: 15,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#EDF3FA',
    ...Platform.select({
      web: {
        boxShadow: '0 3px 10px rgba(10, 132, 255, 0.1)',
      },
      ios: {
        shadowColor: '#0A84FF',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.1,
        shadowRadius: 6,
      },
      android: {
        elevation: 2,
      },
    }),
  },
  featureDivider: {
    width: 1,
    height: 52,
    backgroundColor: '#D6E3F0',
    marginHorizontal: 14,
  },
  featureTextCol: {
    flex: 1,
    paddingRight: 10,
  },
  featureTitle: {
    fontFamily: FONTS.extraBold,
    fontSize: 18.5,
    fontWeight: '800',
    color: '#0B1B30',
    letterSpacing: -0.3,
    marginBottom: 4,
  },
  featureDescription: {
    fontFamily: FONTS.medium,
    fontSize: 13,
    lineHeight: 18,
    color: '#5B6E84',
    fontWeight: '500',
  },
  featureArrowCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#E8F1FA',
    ...Platform.select({
      web: {
        boxShadow: '0 2px 8px rgba(11, 27, 48, 0.08)',
      },
      ios: {
        shadowColor: '#0B1B30',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.08,
        shadowRadius: 6,
      },
      android: {
        elevation: 2,
      },
    }),
  },

  // 4. Trending Destinations
  destinationsSection: {
    marginTop: 6,
    marginBottom: 20,
  },
  destinationsHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    marginBottom: 14,
  },
  destinationsSectionTitle: {
    fontFamily: FONTS.extraBold,
    fontSize: 19,
    fontWeight: '800',
    color: '#0B1B30',
    letterSpacing: -0.3,
  },
  seeAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 4,
    paddingLeft: 8,
  },
  seeAllText: {
    fontFamily: FONTS.semiBold,
    fontSize: 13.5,
    fontWeight: '600',
    color: '#0A84FF',
  },
  destinationsScrollContent: {
    paddingHorizontal: 20,
    gap: 12,
  },
  destCard: {
    width: 224,
    height: 132,
    borderRadius: 18,
    overflow: 'hidden',
    position: 'relative',
    backgroundColor: '#0B1B30',
    ...Platform.select({
      web: {
        boxShadow: '0 4px 14px rgba(11, 27, 48, 0.08)',
      },
      ios: {
        shadowColor: '#0B1B30',
        shadowOffset: { width: 0, height: 3 },
        shadowOpacity: 0.1,
        shadowRadius: 8,
      },
      android: {
        elevation: 3,
      },
    }),
  },
  destCardImage: {
    width: '100%',
    height: '100%',
  },
  destCardBottom: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    paddingHorizontal: 13,
    paddingBottom: 11,
  },
  destCardName: {
    fontFamily: FONTS.bold,
    fontSize: 16,
    fontWeight: '700',
    color: '#FFFFFF',
    marginBottom: 2,
    letterSpacing: -0.1,
  },
  destCardLocRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  destCardLocText: {
    fontFamily: FONTS.medium,
    fontSize: 11,
    fontWeight: '500',
    color: 'rgba(255, 255, 255, 0.92)',
    marginLeft: 3,
  },

  // 3. Compact Search Bar
  searchBarWrapper: {
    marginBottom: 16,
    paddingHorizontal: 20,
  },
  searchBarContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    height: 44,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: 'rgba(10, 132, 255, 0.10)',
    ...Platform.select({
      web: { boxShadow: '0 2px 8px rgba(10, 132, 255, 0.05)' },
      ios: { shadowColor: '#0A84FF', shadowOffset: { width: 0, height: 1.5 }, shadowOpacity: 0.06, shadowRadius: 5 },
      android: { elevation: 2 },
    }),
  },
  searchIcon: {
    marginRight: 9,
  },
  searchInput: {
    flex: 1,
    fontFamily: FONTS.medium,
    fontSize: 13.5,
    color: '#0F172A',
    padding: 0,
    height: '100%',
  },
  searchFilterBtn: {
    width: 30,
    height: 30,
    borderRadius: 8,
    backgroundColor: 'rgba(10, 132, 255, 0.08)',
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 6,
  },

  // 4. Quick Actions Grid (Add Friends, Cafés, Hangouts, Trips)
  quickActionsGrid: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    marginBottom: 18,
  },
  quickActionItem: {
    alignItems: 'center',
    flex: 1,
    paddingHorizontal: 2,
  },
  quickActionIconBox: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(10, 132, 255, 0.08)',
    marginBottom: 6,
    ...Platform.select({
      web: {
        boxShadow: '0 2px 8px rgba(10, 132, 255, 0.05)',
      },
      ios: {
        shadowColor: '#0A84FF',
        shadowOffset: { width: 0, height: 1.5 },
        shadowOpacity: 0.06,
        shadowRadius: 4,
      },
      android: { elevation: 1.5 },
    }),
  },
  quickActionLabel: {
    fontFamily: FONTS.semiBold,
    fontSize: 11.5,
    fontWeight: '600',
    color: '#334155',
    letterSpacing: -0.1,
    textAlign: 'center',
  },

  // 5. Spontaneous Hangout Banner
  spontaneousBannerWrapper: {
    marginHorizontal: 20,
    marginBottom: 20,
    borderRadius: 14,
    backgroundColor: '#0A84FF',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 11,
    paddingHorizontal: 14,
    ...Platform.select({
      web: { boxShadow: '0 2px 10px rgba(10, 132, 255, 0.16)' },
      ios: { shadowColor: '#0A84FF', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.15, shadowRadius: 6 },
      android: { elevation: 2 },
    }),
  },
  spontaneousBannerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 10,
  },
  spontaneousIconBubble: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  spontaneousTextBox: {
    flex: 1,
  },
  spontaneousTitle: {
    fontFamily: FONTS.bold,
    fontSize: 13.5,
    fontWeight: '700',
    color: '#FFFFFF',
    marginBottom: 1,
  },
  spontaneousSub: {
    fontFamily: FONTS.regular,
    fontSize: 11,
    color: 'rgba(255, 255, 255, 0.90)',
  },
  spontaneousCreateBtn: {
    backgroundColor: '#FFFFFF',
    borderRadius: RADII.full,
    paddingVertical: 6,
    paddingHorizontal: 13,
  },
  spontaneousCreateText: {
    fontFamily: FONTS.bold,
    fontSize: 11.5,
    fontWeight: '700',
    color: '#0A84FF',
  },

  // 6. Section Headers
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    marginBottom: 10,
  },
  sectionHeadingTitle: {
    fontFamily: FONTS.bold,
    fontSize: 17,
    fontWeight: '700',
    color: '#0F172A',
    letterSpacing: -0.2,
  },
  sectionSeeAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 4,
    paddingHorizontal: 2,
  },
  sectionSeeAllText: {
    fontFamily: FONTS.semiBold,
    fontSize: 12.5,
    color: '#0A84FF',
  },

  // Featured Cafés Carousel
  carouselLoadingWrap: {
    paddingVertical: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  carouselEmptyWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginHorizontal: 20,
    paddingVertical: 14,
    paddingHorizontal: 16,
    backgroundColor: 'rgba(10, 132, 255, 0.05)',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(10, 132, 255, 0.10)',
    gap: 8,
  },
  carouselEmptyText: {
    fontFamily: FONTS.medium,
    fontSize: 12.5,
    color: '#475569',
  },
  cafesCarouselScroll: {
    paddingLeft: 20,
    paddingRight: 20,
    gap: 14,
  },
  cafeCard: {
    width: 250,
    height: 165,
    borderRadius: 20,
    overflow: 'hidden',
    position: 'relative',
    justifyContent: 'flex-end',
    ...Platform.select({
      web: { boxShadow: '0 6px 20px rgba(0, 0, 0, 0.12)' },
      ios: { shadowColor: '#000000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.16, shadowRadius: 8 },
      android: { elevation: 4 },
    }),
  },
  cafeCardImage: {
    ...StyleSheet.absoluteFillObject,
    width: '100%',
    height: '100%',
  },
  cafeHeartBtn: {
    position: 'absolute',
    top: 12,
    right: 12,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(0, 0, 0, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
  },
  cafeCardBottom: {
    padding: 14,
    zIndex: 2,
  },
  cafeNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 3,
  },
  cafeNameText: {
    fontFamily: FONTS.bold,
    fontSize: 15.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  cafeDetailsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  cafeLocationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 8,
  },
  cafeLocationText: {
    fontFamily: FONTS.regular,
    fontSize: 12,
    color: '#D1E4FA',
    marginLeft: 4,
  },
  cafeRatingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    paddingVertical: 4,
    paddingHorizontal: 9,
    borderRadius: RADII.full,
  },
  cafeRatingText: {
    fontFamily: FONTS.bold,
    fontSize: 11,
    color: '#FFFFFF',
    marginLeft: 3,
  },
  carouselPaginationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 14,
    gap: 6,
  },
  carouselDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(10, 132, 255, 0.25)',
  },
  carouselDotActive: {
    width: 20,
    backgroundColor: '#0A84FF',
  },

  // 7. Happening Near You List
  hangoutsLoadingWrap: {
    paddingVertical: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hangoutsEmptyWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: 20,
    marginBottom: 20,
    paddingVertical: 11,
    paddingHorizontal: 14,
    backgroundColor: 'rgba(10, 132, 255, 0.05)',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(10, 132, 255, 0.10)',
  },
  hangoutsEmptyLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 10,
    gap: 8,
  },
  hangoutsEmptyText: {
    fontFamily: FONTS.medium,
    fontSize: 12.5,
    color: '#475569',
  },
  hangoutsEmptyHostBtn: {
    backgroundColor: '#0A84FF',
    paddingVertical: 5,
    paddingHorizontal: 11,
    borderRadius: RADII.full,
  },
  hangoutsEmptyHostText: {
    fontFamily: FONTS.semiBold,
    fontSize: 11.5,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  hangoutsVerticalList: {
    paddingHorizontal: 20,
    gap: 12,
    marginBottom: 24,
  },
  hangoutCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 10,
    borderWidth: 1,
    borderColor: 'rgba(10, 132, 255, 0.08)',
    ...Platform.select({
      web: { boxShadow: '0 2px 10px rgba(10, 132, 255, 0.05)' },
      ios: { shadowColor: '#0A84FF', shadowOffset: { width: 0, height: 1.5 }, shadowOpacity: 0.06, shadowRadius: 6 },
      android: { elevation: 2 },
    }),
  },
  hangoutCardThumb: {
    width: 66,
    height: 66,
    borderRadius: 12,
  },
  hangoutCardContent: {
    flex: 1,
    marginLeft: 12,
    marginRight: 10,
  },
  hangoutCardTitle: {
    fontFamily: FONTS.bold,
    fontSize: 14.5,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 5,
  },
  hangoutMetaRow: {
    gap: 4,
  },
  hangoutMetaItem: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  hangoutMetaText: {
    fontFamily: FONTS.medium,
    fontSize: 11.5,
    color: '#64748B',
    marginLeft: 4,
  },
  hangoutJoinBtn: {
    backgroundColor: '#0A84FF',
    borderRadius: RADII.full,
    paddingVertical: 6,
    paddingHorizontal: 14,
    ...Platform.select({
      web: { boxShadow: '0 2px 6px rgba(10, 132, 255, 0.2)' },
      ios: { shadowColor: '#0A84FF', shadowOffset: { width: 0, height: 1.5 }, shadowOpacity: 0.2, shadowRadius: 3 },
      android: { elevation: 2 },
    }),
  },
  hangoutJoinedBtn: {
    backgroundColor: 'rgba(10, 132, 255, 0.10)',
    borderWidth: 1,
    borderColor: '#0A84FF',
  },
  hangoutJoinBtnText: {
    fontFamily: FONTS.bold,
    fontSize: 12,
    color: '#FFFFFF',
  },
  hangoutJoinedBtnText: {
    color: '#0A84FF',
  },
  hangoutJoinedBtnText: {
    color: '#0A84FF',
  },
  // Modal Styles
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(23, 24, 23, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
    ...Platform.select({
      web: {
        backdropFilter: 'blur(12px)',
      },
      default: {},
    }),
  },
  modalContent: {
    width: '100%',
    maxWidth: 440,
    backgroundColor: '#FBFAF7',
    borderRadius: RADII['2xl'],
    borderWidth: 1,
    borderColor: 'rgba(215, 210, 200, 0.85)',
    paddingTop: 18,
    paddingHorizontal: 18,
    paddingBottom: 16,
    maxHeight: '85%',
    ...Platform.select({
      web: {
        boxShadow: '0 24px 48px -12px rgba(23, 24, 23, 0.22), inset 0 1px 0 rgba(255, 255, 255, 0.95)',
      },
      default: {},
    }),
  },
  modalHeaderRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  modalHeaderLeft: {
    flex: 1,
    paddingRight: 12,
  },
  modalTitle: {
    fontFamily: FONTS.bold,
    fontSize: 17,
    letterSpacing: -0.2,
    color: '#171817',
  },
  modalSubtitle: {
    fontFamily: FONTS.regular,
    fontSize: 12,
    color: '#77766F',
    marginTop: 2,
  },
  modalCloseBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#F1EEE6',
    borderWidth: 1,
    borderColor: '#D7D2C8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalAutoDetectBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F1EEE6',
    borderWidth: 1,
    borderColor: '#D7D2C8',
    borderRadius: RADII.xl,
    paddingVertical: 10,
    paddingHorizontal: 12,
    marginBottom: 12,
  },
  modalAutoDetectBtnLoading: {
    opacity: 0.8,
  },
  modalAutoDetectIconBox: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#EBE7DE',
    borderWidth: 1,
    borderColor: '#D7D2C8',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  modalAutoDetectTextBox: {
    flex: 1,
  },
  modalAutoDetectTitle: {
    fontFamily: FONTS.semiBold,
    fontSize: 13,
    color: '#171817',
  },
  modalAutoDetectSub: {
    fontFamily: FONTS.regular,
    fontSize: 11,
    color: '#77766F',
    marginTop: 1,
  },
  modalSearchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F1EEE6',
    borderWidth: 1,
    borderColor: '#D7D2C8',
    borderRadius: RADII.lg,
    paddingHorizontal: 12,
    height: 40,
    marginBottom: 14,
  },
  modalSearchInput: {
    flex: 1,
    fontFamily: FONTS.regular,
    fontSize: 13,
    color: '#171817',
    height: '100%',
    marginLeft: 8,
    ...Platform.select({
      web: { outlineStyle: 'none' },
      default: {},
    }),
  },
  modalSectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  modalSectionTitle: {
    fontFamily: FONTS.bold,
    fontSize: 11,
    color: '#45453F',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  modalSectionSubTitle: {
    fontFamily: FONTS.semiBold,
    fontSize: 11,
    color: '#B99A5E',
  },
  modalErrorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FBF0F0',
    borderWidth: 1,
    borderColor: '#E8C5C5',
    borderRadius: RADII.md,
    paddingHorizontal: 10,
    paddingVertical: 7,
    marginBottom: 10,
    gap: 8,
  },
  modalErrorBannerText: {
    flex: 1,
    fontFamily: FONTS.medium,
    fontSize: 11,
    color: '#9C4444',
  },
  modalStatesScroll: {
    marginBottom: 14,
    maxHeight: 38,
  },
  modalStatesScrollContent: {
    paddingRight: 6,
    gap: 8,
    alignItems: 'center',
  },
  modalStateChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADII.full,
    borderWidth: 1,
    borderColor: '#D7D2C8',
    backgroundColor: '#F1EEE6',
  },
  modalStateChipActive: {
    backgroundColor: '#171817',
    borderColor: '#171817',
  },
  modalStateDotActive: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: '#B99A5E',
    marginRight: 6,
  },
  modalStateChipText: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: '#45453F',
  },
  modalStateChipTextActive: {
    fontFamily: FONTS.bold,
    color: '#FBFAF7',
  },
  // Legacy quick hub styles preserved for backwards compatibility
  modalQuickHubsScroll: {
    marginBottom: 14,
    maxHeight: 34,
  },
  modalQuickHubChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADII.full,
    borderWidth: 1,
    borderColor: '#D7D2C8',
    backgroundColor: '#F1EEE6',
  },
  modalQuickHubChipActive: {
    backgroundColor: '#171817',
    borderColor: '#171817',
  },
  modalHubDotActive: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: '#B99A5E',
    marginRight: 6,
  },
  modalQuickHubChipText: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: '#45453F',
  },
  modalQuickHubChipTextActive: {
    fontFamily: FONTS.bold,
    color: '#FBFAF7',
  },
  modalResultsList: {
    maxHeight: 230,
  },
  modalEmptyWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 28,
  },
  modalEmptyText: {
    fontFamily: FONTS.semiBold,
    fontSize: 13,
    color: '#45453F',
    marginTop: 6,
  },
  modalEmptySub: {
    fontFamily: FONTS.regular,
    fontSize: 11,
    color: '#77766F',
    marginTop: 2,
    textAlign: 'center',
    paddingHorizontal: 16,
  },
  modalCityItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 9,
    paddingHorizontal: 10,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: '#E8E4DA',
    backgroundColor: '#FAF8F4',
    marginBottom: 6,
  },
  modalCityItemActive: {
    backgroundColor: 'rgba(230, 213, 175, 0.28)',
    borderColor: '#B99A5E',
  },
  modalCityItemLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  modalCityPin: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#F1EEE6',
    borderWidth: 1,
    borderColor: '#D7D2C8',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  modalCityPinActive: {
    backgroundColor: '#B99A5E',
    borderColor: '#B99A5E',
  },
  modalCityName: {
    fontFamily: FONTS.bold,
    fontSize: 13,
    color: '#171817',
  },
  modalCityNameActive: {
    color: '#171817',
  },
  modalPresentTag: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: RADII.full,
    backgroundColor: '#33463C',
  },
  modalPresentTagText: {
    fontFamily: FONTS.bold,
    fontSize: 9,
    color: '#FBFAF7',
  },
  modalCityState: {
    fontFamily: FONTS.regular,
    fontSize: 11,
    color: '#77766F',
    marginTop: 1,
  },
  modalCityBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: RADII.full,
    borderWidth: 1,
    borderColor: '#D7D2C8',
    backgroundColor: '#F1EEE6',
  },
  modalCityBadgeText: {
    fontFamily: FONTS.medium,
    fontSize: 10,
    color: '#57564F',
  },
});
