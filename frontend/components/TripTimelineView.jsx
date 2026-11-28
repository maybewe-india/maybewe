// ============================================================================
// MaybeWe — Trip Planner Plus Workspace
// Complete redesign matching MaybeWe clean blue-and-white aesthetic
// Primary Tabs: Timeline, Budget, Packing • Secondary Section: Trip Essentials
// Real Place Data • Host vs Traveller Permissions • Group Splits • Personal Packing
// ============================================================================

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Share,
  Alert,
  ActivityIndicator,
  Modal,
  Platform,
  Linking,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../lib/authContext';
import { COLORS, RADII, SHADOWS, FONTS } from '../lib/theme';
import { useTheme } from '../lib/themeContext';
import {
  getTripAccessRole,
  fetchTripItinerary,
  syncTripItinerary,
  deleteTripActivity,
  fetchTripSuggestions,
  submitTripSuggestion,
  respondToSuggestion,
  fetchTripBudgetSettings,
  saveTripBudgetSettings,
  fetchTripExpenses,
  createTripExpense,
  updateExpenseStatus,
  deleteTripExpense,
  fetchTripPackingItems,
  saveTripPackingItems,
  deleteTripPackingItem,
  fetchTripPackingCompletions,
  togglePackingCompletion,
  fetchTripEssentials,
  saveTripEssential,
  deleteTripEssential,
  fetchPrivateTripNotes,
  savePrivateTripNotes,
} from '../lib/tripPlannerService';
import {
  analyzeDaySchedule,
  suggestEmptyDayPlaces,
  detectFreeTimeBlocks,
  getDefaultPackingList,
  calculateTripDaysCount,
  calculateCoordinatesDistanceKm,
  estimateTravelTimeMinutes,
  TIME_SLOTS,
} from '../lib/tripPlanner';
import {
  calculateBudgetSummary,
  calculateGroupSettlement,
  formatINR,
  EXPENSE_CATEGORIES,
} from '../lib/budget';
import { PLACES_DATA } from '../data/placesData';
import LiveWeatherBadge from './LiveWeatherBadge';
import CurrencyConverterModal from './CurrencyConverterModal';

export default function TripTimelineView({
  trip,
  onClose,
  onEditTrip,
}) {
  const insets = useSafeAreaInsets();
  const { colors, isDark } = useTheme();
  const { user } = useAuth();
  const currentUserId = user?.id;

  // Active Main Tab: 'timeline' | 'budget' | 'packing' | 'essentials'
  const [activeTab, setActiveTab] = useState('timeline');
  const [loading, setLoading] = useState(true);
  const [syncStatus, setSyncStatus] = useState('synced'); // 'synced' | 'saving' | 'offline'

  // Access Roles: Host vs Accepted Traveller vs None
  const [userRole, setUserRole] = useState({ role: 'none', isHost: false, isMember: false });

  // 1. TIMELINE & ITINERARY STATE
  const [itineraryDays, setItineraryDays] = useState([]);
  const [selectedDayNumber, setSelectedDayNumber] = useState(1);
  const [suggestions, setSuggestions] = useState([]);
  const [showAddActivityModal, setShowAddActivityModal] = useState(false);
  const [showSuggestModal, setShowSuggestModal] = useState(false);
  const [dismissedConflictIds, setDismissedConflictIds] = useState(new Set());

  // Activity Form Fields
  const [actTitle, setActTitle] = useState('');
  const [actDescription, setActDescription] = useState('');
  const [actSlot, setActSlot] = useState('morning');
  const [actStartTime, setActStartTime] = useState('10:00');
  const [actEndTime, setActEndTime] = useState('12:00');
  const [actCost, setActCost] = useState('0');
  const [actPlaceId, setActPlaceId] = useState(null);

  // Suggestion Form Fields
  const [sugTitle, setSugTitle] = useState('');
  const [sugDescription, setSugDescription] = useState('');
  const [sugSlot, setSugSlot] = useState('morning');
  const [sugCost, setSugCost] = useState('0');

  // 2. BUDGET & EXPENSES STATE
  const [budgetSettings, setBudgetSettings] = useState({ total_budget: trip?.estimated_budget || 0, currency: 'INR' });
  const [expenses, setExpenses] = useState([]);
  const [showAddExpenseModal, setShowAddExpenseModal] = useState(false);
  const [showBudgetConfigModal, setShowBudgetConfigModal] = useState(false);
  const [showCurrencyModal, setShowCurrencyModal] = useState(false);
  const [budgetTabSub, setBudgetTabSub] = useState('overview'); // 'overview' | 'expenses' | 'settlement'

  // Expense Form Fields
  const [expDesc, setExpDesc] = useState('');
  const [expAmount, setExpAmount] = useState('');
  const [expCategory, setExpCategory] = useState('food');
  const [expPaidBy, setExpPaidBy] = useState(currentUserId);
  const [expSplitType, setExpSplitType] = useState('equal');

  // 3. PACKING & COMPLETIONS STATE
  const [packingItems, setPackingItems] = useState([]);
  const [completions, setCompletions] = useState([]);
  const [newPackingText, setNewPackingText] = useState('');
  const [newPackingCategory, setNewPackingCategory] = useState('clothing');
  const [selectedPackingCategory, setSelectedPackingCategory] = useState('all');

  // 4. ESSENTIALS & PRIVATE NOTES STATE
  const [essentials, setEssentials] = useState([]);
  const [showAddEssentialModal, setShowAddEssentialModal] = useState(false);
  const [essType, setEssType] = useState('accommodation');
  const [essTitle, setEssTitle] = useState('');
  const [essDetails, setEssDetails] = useState('');
  const [essPhone, setEssPhone] = useState('');
  const [essRef, setEssRef] = useState('');
  const [privateNotes, setPrivateNotes] = useState('');
  const [isSavingNotes, setIsSavingNotes] = useState(false);

  // Load all trip workspace data
  const loadWorkspace = useCallback(async () => {
    if (!trip?.id) return;
    setLoading(true);

    try {
      // 1. Determine Access Role
      const roleInfo = await getTripAccessRole(trip.id, currentUserId);
      setUserRole(roleInfo);

      // If user has no access, stop here
      if (!roleInfo.isMember && !roleInfo.isHost) {
        setLoading(false);
        return;
      }

      // 2. Load Days & Itinerary
      const days = await fetchTripItinerary(trip.id, trip);
      if (days && days.length > 0) {
        setItineraryDays(days);
      } else {
        // Initialize days based on travel dates
        const daysCount = calculateTripDaysCount(trip.date_from || trip.start_date, trip.date_to || trip.end_date);
        const initDays = [];
        for (let i = 1; i <= daysCount; i++) {
          initDays.push({
            day_number: i,
            title: i === 1 ? 'Arrival & Welcome' : i === daysCount ? 'Departure & Memories' : `Exploring ${trip.destination}`,
            notes: '',
            activities: [],
          });
        }
        setItineraryDays(initDays);
        if (roleInfo.isHost) {
          syncTripItinerary(trip.id, initDays);
        }
      }

      // 3. Load Suggestions
      const sugs = await fetchTripSuggestions(trip.id);
      setSuggestions(sugs);

      // 4. Load Budget Settings & Expenses
      const bSettings = await fetchTripBudgetSettings(trip.id);
      if (bSettings) {
        setBudgetSettings(bSettings);
      } else if (trip.estimated_budget) {
        setBudgetSettings({ total_budget: trip.estimated_budget, currency: 'INR' });
      }

      const exps = await fetchTripExpenses(trip.id);
      setExpenses(exps);

      // 5. Load Packing Items & Per-User Completion
      const pack = await fetchTripPackingItems(trip.id);
      if (pack && pack.length > 0) {
        setPackingItems(pack);
      } else {
        // Seed default recommendations if empty
        const defaultPack = getDefaultPackingList(trip.destination, trip.travel_style);
        setPackingItems(defaultPack);
        if (roleInfo.isHost) {
          saveTripPackingItems(trip.id, defaultPack);
        }
      }

      const userCompletions = await fetchTripPackingCompletions(trip.id);
      setCompletions(userCompletions);

      // 6. Load Essentials & Private Notes
      const ess = await fetchTripEssentials(trip.id);
      setEssentials(ess);

      if (currentUserId) {
        const notes = await fetchPrivateTripNotes(trip.id, currentUserId);
        setPrivateNotes(notes);
      }

      setSyncStatus('synced');
    } catch (err) {
      console.warn('loadWorkspace error:', err);
      setSyncStatus('offline');
    } finally {
      setLoading(false);
    }
  }, [trip?.id, currentUserId]);

  useEffect(() => {
    loadWorkspace();
  }, [loadWorkspace]);

  // Derived state for current day
  const currentDay = useMemo(() => {
    return itineraryDays.find((d) => d.day_number === selectedDayNumber) || itineraryDays[0] || { activities: [] };
  }, [itineraryDays, selectedDayNumber]);

  const allActivities = useMemo(() => {
    return itineraryDays.flatMap((d) => d.activities || []);
  }, [itineraryDays]);

  // Itinerary Completion Progress (Real calculation from days that have stops)
  const itineraryProgress = useMemo(() => {
    if (itineraryDays.length === 0) return 0;
    const filledDays = itineraryDays.filter((d) => (d.activities || []).length > 0).length;
    return Math.round((filledDays / itineraryDays.length) * 100);
  }, [itineraryDays]);

  // Schedule Conflicts on Current Day
  const scheduleAnalysis = useMemo(() => {
    return analyzeDaySchedule(currentDay?.activities || []);
  }, [currentDay]);

  const activeIssues = useMemo(() => {
    return scheduleAnalysis.issues.filter((iss) => !dismissedConflictIds.has(iss.id));
  }, [scheduleAnalysis, dismissedConflictIds]);

  // Free-time suggestions
  const existingPlaceIds = useMemo(() => {
    return allActivities.map((a) => a.place_id).filter(Boolean);
  }, [allActivities]);

  const emptyDaySuggestions = useMemo(() => {
    return suggestEmptyDayPlaces(trip?.destination, existingPlaceIds);
  }, [trip?.destination, existingPlaceIds]);

  // Budget Summary Calculation
  const budgetSummary = useMemo(() => {
    return calculateBudgetSummary({
      totalPlannedBudget: budgetSettings?.total_budget,
      travelDays: itineraryDays.length,
      travelersCount: 1,
      activities: allActivities,
      expenses: expenses,
    });
  }, [budgetSettings, itineraryDays.length, allActivities, expenses]);

  // Group Settlement Calculation
  const settlementSummary = useMemo(() => {
    const roster = [
      { user_id: currentUserId, name: 'You' },
      ...(trip?.members || []),
    ];
    return calculateGroupSettlement(expenses.filter((e) => e.status === 'approved'), roster);
  }, [expenses, currentUserId, trip?.members]);

  // Personal Packing Progress
  const myPackedCount = useMemo(() => {
    const myCompletions = completions.filter((c) => c.user_id === currentUserId && c.is_packed);
    return myCompletions.length;
  }, [completions, currentUserId]);

  const packingPercent = useMemo(() => {
    if (packingItems.length === 0) return 0;
    return Math.round((myPackedCount / packingItems.length) * 100);
  }, [myPackedCount, packingItems.length]);

  // --------------------------------------------------------------------------
  // HANDLERS: ITINERARY & SUGGESTIONS
  // --------------------------------------------------------------------------

  const handleAddActivity = async () => {
    if (!actTitle.trim()) {
      Alert.alert('Required', 'Please enter a title for the activity.');
      return;
    }

    const newActivity = {
      id: `act_${Date.now()}`,
      title: actTitle.trim(),
      description: actDescription.trim(),
      time_slot: actSlot,
      start_time: actStartTime.trim(),
      end_time: actEndTime.trim(),
      estimated_cost: Number(actCost) || 0,
      currency: 'INR',
      place_id: actPlaceId,
      order_index: (currentDay?.activities || []).length,
    };

    const updatedDays = itineraryDays.map((d) => {
      if (d.day_number === selectedDayNumber) {
        return { ...d, activities: [...(d.activities || []), newActivity] };
      }
      return d;
    });

    setItineraryDays(updatedDays);
    setShowAddActivityModal(false);
    setActTitle('');
    setActDescription('');
    setActCost('0');
    setActPlaceId(null);

    setSyncStatus('saving');
    await syncTripItinerary(trip.id, updatedDays);
    setSyncStatus('synced');
  };

  const handleDeleteActivity = async (activityId) => {
    if (!userRole.isHost) return;

    const updatedDays = itineraryDays.map((d) => {
      if (d.day_number === selectedDayNumber) {
        return { ...d, activities: (d.activities || []).filter((a) => a.id !== activityId) };
      }
      return d;
    });

    setItineraryDays(updatedDays);
    await deleteTripActivity(activityId);
    await syncTripItinerary(trip.id, updatedDays);
  };

  const handleMoveActivity = async (index, direction) => {
    if (!userRole.isHost || !currentDay?.activities) return;
    const list = [...currentDay.activities];
    const targetIdx = direction === 'up' ? index - 1 : index + 1;
    if (targetIdx < 0 || targetIdx >= list.length) return;

    const temp = list[index];
    list[index] = list[targetIdx];
    list[targetIdx] = temp;

    const updatedDays = itineraryDays.map((d) => {
      if (d.day_number === selectedDayNumber) {
        return { ...d, activities: list };
      }
      return d;
    });

    setItineraryDays(updatedDays);
    await syncTripItinerary(trip.id, updatedDays);
  };

  const handleSubmitSuggestion = async () => {
    if (!sugTitle.trim()) {
      Alert.alert('Required', 'Please enter a place or activity name.');
      return;
    }

    const res = await submitTripSuggestion(trip.id, currentUserId, {
      day_number: selectedDayNumber,
      title: sugTitle.trim(),
      description: sugDescription.trim(),
      time_slot: sugSlot,
      estimated_cost: Number(sugCost) || 0,
    });

    if (res.success) {
      Alert.alert('Suggestion Sent', 'Your suggestion has been submitted to the host for approval.');
      setShowSuggestModal(false);
      setSugTitle('');
      setSugDescription('');
      setSugCost('0');
      const sugs = await fetchTripSuggestions(trip.id);
      setSuggestions(sugs);
    } else {
      Alert.alert('Error', res.error || 'Could not submit suggestion.');
    }
  };

  const handleHostSuggestionResponse = async (suggestion, decision) => {
    if (!userRole.isHost) return;

    const res = await respondToSuggestion(suggestion.id, trip.id, decision);
    if (!res.success) {
      Alert.alert('Error', res.error || 'Failed to update suggestion status.');
      return;
    }

    if (decision === 'approved') {
      // Add approved suggestion to official day itinerary!
      const newAct = {
        id: `act_${Date.now()}`,
        title: suggestion.title,
        description: suggestion.description || '',
        time_slot: suggestion.time_slot || 'morning',
        start_time: '11:00',
        end_time: '13:00',
        estimated_cost: Number(suggestion.estimated_cost) || 0,
        currency: 'INR',
        place_id: suggestion.place_id,
        order_index: (currentDay?.activities || []).length,
      };

      const updatedDays = itineraryDays.map((d) => {
        if (d.day_number === (suggestion.day_number || selectedDayNumber)) {
          return { ...d, activities: [...(d.activities || []), newAct] };
        }
        return d;
      });

      setItineraryDays(updatedDays);
      await syncTripItinerary(trip.id, updatedDays);
    }

    const sugs = await fetchTripSuggestions(trip.id);
    setSuggestions(sugs);
  };

  // --------------------------------------------------------------------------
  // HANDLERS: BUDGET & EXPENSES
  // --------------------------------------------------------------------------

  const handleAddExpense = async () => {
    if (!expDesc.trim() || !expAmount.trim() || isNaN(Number(expAmount))) {
      Alert.alert('Required', 'Please enter a valid expense description and amount.');
      return;
    }

    const res = await createTripExpense(
      trip.id,
      currentUserId,
      {
        description: expDesc.trim(),
        amount: Number(expAmount),
        category: expCategory,
        paid_by: expPaidBy || currentUserId,
        split_type: expSplitType,
      },
      userRole.isHost
    );

    if (res.success) {
      setShowAddExpenseModal(false);
      setExpDesc('');
      setExpAmount('');
      const exps = await fetchTripExpenses(trip.id);
      setExpenses(exps);
      Alert.alert(
        userRole.isHost ? 'Expense Added' : 'Submitted for Approval',
        userRole.isHost
          ? 'Official expense entry recorded.'
          : 'Your expense has been submitted to the host for verification.'
      );
    } else {
      Alert.alert('Error', res.error || 'Failed to save expense.');
    }
  };

  const handleExpenseApproval = async (expenseId, status) => {
    if (!userRole.isHost) return;
    const res = await updateExpenseStatus(expenseId, trip.id, status);
    if (res.success) {
      const exps = await fetchTripExpenses(trip.id);
      setExpenses(exps);
    }
  };

  const handleDeleteExpense = async (expenseId) => {
    const res = await deleteTripExpense(expenseId, trip.id);
    if (res.success) {
      setExpenses((prev) => prev.filter((e) => e.id !== expenseId));
    }
  };

  // --------------------------------------------------------------------------
  // HANDLERS: PACKING & COMPLETIONS
  // --------------------------------------------------------------------------

  const handleTogglePacking = async (itemId) => {
    const isCurrentlyPacked = completions.some(
      (c) => c.item_id === itemId && c.user_id === currentUserId && c.is_packed
    );
    const newStatus = !isCurrentlyPacked;

    // Optimistic UI update
    setCompletions((prev) => {
      const filtered = prev.filter((c) => !(c.item_id === itemId && c.user_id === currentUserId));
      return newStatus ? [...filtered, { item_id: itemId, user_id: currentUserId, is_packed: true }] : filtered;
    });

    await togglePackingCompletion(trip.id, itemId, currentUserId, newStatus);
  };

  const handleAddPackingItem = async () => {
    if (!userRole.isHost) {
      Alert.alert('Host Only', 'Only the trip host can modify the official recommended packing list.');
      return;
    }
    if (!newPackingText.trim()) return;

    const newItem = {
      id: `pack_${Date.now()}`,
      category: newPackingCategory,
      item_name: newPackingText.trim(),
      is_essential: false,
    };

    const updated = [...packingItems, newItem];
    setPackingItems(updated);
    setNewPackingText('');
    await saveTripPackingItems(trip.id, updated);
  };

  const handleDeletePackingItem = async (itemId) => {
    if (!userRole.isHost) return;
    setPackingItems((prev) => prev.filter((i) => i.id !== itemId));
    await deleteTripPackingItem(itemId, trip.id);
  };

  // --------------------------------------------------------------------------
  // HANDLERS: ESSENTIALS & PRIVATE NOTES
  // --------------------------------------------------------------------------

  const handleAddEssential = async () => {
    if (!userRole.isHost) return;
    if (!essTitle.trim()) {
      Alert.alert('Required', 'Please enter a title.');
      return;
    }

    const payload = {
      type: essType,
      title: essTitle.trim(),
      details: essDetails.trim(),
      contact_phone: essPhone.trim() || null,
      booking_reference: essRef.trim() || null,
      is_important: true,
    };

    const res = await saveTripEssential(trip.id, payload);
    if (res.success) {
      setShowAddEssentialModal(false);
      setEssTitle('');
      setEssDetails('');
      setEssPhone('');
      setEssRef('');
      const updated = await fetchTripEssentials(trip.id);
      setEssentials(updated);
    }
  };

  const handleDeleteEssential = async (essentialId) => {
    if (!userRole.isHost) return;
    setEssentials((prev) => prev.filter((e) => e.id !== essentialId));
    await deleteTripEssential(essentialId, trip.id);
  };

  const handleSavePrivateNotes = async () => {
    setIsSavingNotes(true);
    await savePrivateTripNotes(trip.id, currentUserId, privateNotes);
    setIsSavingNotes(false);
    Alert.alert('Saved', 'Your private trip notes have been safely saved.');
  };

  // --------------------------------------------------------------------------
  // UNAUTHORIZED / ACCESS RESTRICTION VIEW
  // --------------------------------------------------------------------------
  if (!loading && !userRole.isHost && !userRole.isMember) {
    return (
      <View style={[styles.container, { paddingTop: Math.max(insets.top, 20) }]}>
        <View style={styles.header}>
          <TouchableOpacity onPress={onClose} style={styles.backButton}>
            <Ionicons name="arrow-back" size={24} color="#0F172A" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Trip Planner Plus</Text>
          <View style={{ width: 40 }} />
        </View>

        <View style={styles.unauthorizedBox}>
          <View style={styles.lockBadge}>
            <Ionicons name="lock-closed" size={36} color="#0A84FF" />
          </View>
          <Text style={styles.unauthTitle}>Members-Only Workspace</Text>
          <Text style={styles.unauthDesc}>
            Trip Planner Plus is a shared private workspace. It is accessible exclusively to the trip host and accepted
            travellers.
          </Text>
          <TouchableOpacity style={styles.closePrimaryBtn} onPress={onClose}>
            <Text style={styles.closePrimaryText}>Back to Trip Overview</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.container, { paddingTop: Math.max(insets.top, 16) }]}>
      {/* Top Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={onClose} style={styles.backButton} accessibilityLabel="Back">
          <Ionicons name="arrow-back" size={22} color="#0F172A" />
        </TouchableOpacity>

        <View style={styles.headerCenter}>
          <Text style={styles.headerTitle} numberOfLines={1}>
            {trip?.title || trip?.destination || 'Trip Planner Plus'}
          </Text>
          <View style={styles.roleBadgeRow}>
            <View style={[styles.rolePill, { backgroundColor: userRole.isHost ? '#EFF6FF' : '#F1F5F9' }]}>
              <Ionicons
                name={userRole.isHost ? 'shield-checkmark' : 'person-circle-outline'}
                size={13}
                color={userRole.isHost ? '#0A84FF' : '#64748B'}
              />
              <Text style={[styles.rolePillText, { color: userRole.isHost ? '#0A84FF' : '#475569' }]}>
                {userRole.isHost ? 'Trip Host (Full Access)' : 'Accepted Traveller'}
              </Text>
            </View>

            {syncStatus === 'saving' && (
              <View style={styles.syncPill}>
                <ActivityIndicator size="small" color="#0A84FF" style={{ transform: [{ scale: 0.6 }] }} />
                <Text style={styles.syncText}>Syncing...</Text>
              </View>
            )}
          </View>
        </View>

        <TouchableOpacity
          onPress={() => setShowCurrencyModal(true)}
          style={styles.currencyIconBtn}
          accessibilityLabel="Currency Converter"
        >
          <Ionicons name="calculator-outline" size={20} color="#0A84FF" />
        </TouchableOpacity>
      </View>

      {/* Navigation Tabs (MaybeWe Clean 3 Tabs + Essentials) */}
      <View style={styles.tabBar}>
        <TouchableOpacity
          style={[styles.tabItem, activeTab === 'timeline' && styles.tabItemActive]}
          onPress={() => setActiveTab('timeline')}
        >
          <Ionicons
            name={activeTab === 'timeline' ? 'map' : 'map-outline'}
            size={18}
            color={activeTab === 'timeline' ? '#0A84FF' : '#64748B'}
          />
          <Text style={[styles.tabLabel, activeTab === 'timeline' && styles.tabLabelActive]}>Timeline</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.tabItem, activeTab === 'budget' && styles.tabItemActive]}
          onPress={() => setActiveTab('budget')}
        >
          <Ionicons
            name={activeTab === 'budget' ? 'wallet' : 'wallet-outline'}
            size={18}
            color={activeTab === 'budget' ? '#0A84FF' : '#64748B'}
          />
          <Text style={[styles.tabLabel, activeTab === 'budget' && styles.tabLabelActive]}>Budget</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.tabItem, activeTab === 'packing' && styles.tabItemActive]}
          onPress={() => setActiveTab('packing')}
        >
          <Ionicons
            name={activeTab === 'packing' ? 'checkmark-circle' : 'checkmark-circle-outline'}
            size={18}
            color={activeTab === 'packing' ? '#0A84FF' : '#64748B'}
          />
          <Text style={[styles.tabLabel, activeTab === 'packing' && styles.tabLabelActive]}>Packing</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.tabItem, activeTab === 'essentials' && styles.tabItemActive]}
          onPress={() => setActiveTab('essentials')}
        >
          <Ionicons
            name={activeTab === 'essentials' ? 'information-circle' : 'information-circle-outline'}
            size={18}
            color={activeTab === 'essentials' ? '#0A84FF' : '#64748B'}
          />
          <Text style={[styles.tabLabel, activeTab === 'essentials' && styles.tabLabelActive]}>Essentials</Text>
        </TouchableOpacity>
      </View>

      {/* Main Content Area */}
      {loading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#0A84FF" />
          <Text style={styles.loadingText}>Loading shared workspace...</Text>
        </View>
      ) : (
        <ScrollView
          style={styles.scrollArea}
          contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 24) + 60 }}
          showsVerticalScrollIndicator={false}
        >
          {/* ================================================================ */}
          {/* 1. TIMELINE & SMART ITINERARY TAB */}
          {/* ================================================================ */}
          {activeTab === 'timeline' && (
            <View style={styles.tabContent}>
              {/* Destination Weather Intel */}
              <LiveWeatherBadge placeName={trip?.destination} compact={false} />

              {/* Itinerary Completeness Card */}
              <View style={styles.card}>
                <View style={styles.cardHeaderRow}>
                  <View>
                    <Text style={styles.cardTitle}>Itinerary Schedule</Text>
                    <Text style={styles.cardSub}>
                      {itineraryDays.length} Days Planned • {itineraryProgress}% Days Scheduled
                    </Text>
                  </View>
                  <View style={styles.progressCircle}>
                    <Text style={styles.progressText}>{itineraryProgress}%</Text>
                  </View>
                </View>

                {/* Day Selector Ribbon */}
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.dayRibbon}>
                  {itineraryDays.map((d) => (
                    <TouchableOpacity
                      key={d.day_number}
                      style={[
                        styles.dayChip,
                        selectedDayNumber === d.day_number && styles.dayChipActive,
                      ]}
                      onPress={() => setSelectedDayNumber(d.day_number)}
                    >
                      <Text
                        style={[
                          styles.dayChipNum,
                          selectedDayNumber === d.day_number && styles.dayChipNumActive,
                        ]}
                      >
                        Day {d.day_number}
                      </Text>
                      <Text
                        style={[
                          styles.dayChipCount,
                          selectedDayNumber === d.day_number && styles.dayChipCountActive,
                        ]}
                      >
                        {(d.activities || []).length} stops
                      </Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              </View>

              {/* Schedule Conflict Warnings */}
              {activeIssues.length > 0 && (
                <View style={styles.warningBox}>
                  <View style={styles.warningHeader}>
                    <Ionicons name="alert-circle" size={18} color="#D97706" />
                    <Text style={styles.warningTitle}>Schedule Notice for Day {selectedDayNumber}</Text>
                  </View>
                  {activeIssues.map((issue) => (
                    <View key={issue.id} style={styles.issueItem}>
                      <Text style={styles.issueText}>• {issue.message}</Text>
                      <TouchableOpacity
                        onPress={() => setDismissedConflictIds((prev) => new Set([...prev, issue.id]))}
                      >
                        <Text style={styles.dismissBtn}>Dismiss</Text>
                      </TouchableOpacity>
                    </View>
                  ))}
                </View>
              )}

              {/* Day Stops & Activities */}
              <View style={styles.sectionHeaderRow}>
                <Text style={styles.sectionHeading}>
                  Day {selectedDayNumber}: {currentDay?.title}
                </Text>

                {userRole.isHost ? (
                  <TouchableOpacity
                    style={styles.actionBtnPrimary}
                    onPress={() => setShowAddActivityModal(true)}
                  >
                    <Ionicons name="add" size={16} color="#FFFFFF" />
                    <Text style={styles.actionBtnText}>Add Stop</Text>
                  </TouchableOpacity>
                ) : (
                  <TouchableOpacity
                    style={styles.actionBtnOutline}
                    onPress={() => setShowSuggestModal(true)}
                  >
                    <Ionicons name="bulb-outline" size={16} color="#0A84FF" />
                    <Text style={styles.actionBtnOutlineText}>Suggest Place</Text>
                  </TouchableOpacity>
                )}
              </View>

              {/* Activities List */}
              {(!currentDay?.activities || currentDay.activities.length === 0) ? (
                <View style={styles.emptyDayBox}>
                  <Ionicons name="calendar-outline" size={32} color="#94A3B8" />
                  <Text style={styles.emptyTitle}>No scheduled stops yet</Text>
                  <Text style={styles.emptySub}>
                    {userRole.isHost
                      ? 'Add your first planned stop or choose from popular places below.'
                      : 'You can suggest places for the host to include in this day.'}
                  </Text>
                </View>
              ) : (
                currentDay.activities.map((act, index) => {
                  const nextAct = currentDay.activities[index + 1];
                  const place = PLACES_DATA.find((p) => p.id === act.place_id);
                  const nextPlace = nextAct ? PLACES_DATA.find((p) => p.id === nextAct.place_id) : null;

                  let distanceKm = null;
                  let travelMins = null;
                  if (place?.latitude && place?.longitude && nextPlace?.latitude && nextPlace?.longitude) {
                    distanceKm = calculateCoordinatesDistanceKm(
                      place.latitude,
                      place.longitude,
                      nextPlace.latitude,
                      nextPlace.longitude
                    );
                    travelMins = estimateTravelTimeMinutes(distanceKm);
                  }

                  return (
                    <View key={act.id || index}>
                      <View style={styles.activityCard}>
                        <View style={styles.actLeftCol}>
                          <View style={styles.actTimeBadge}>
                            <Ionicons name="time-outline" size={13} color="#0A84FF" />
                            <Text style={styles.actTimeText}>{act.start_time || 'Flexible'}</Text>
                          </View>
                          {act.end_time && (
                            <Text style={styles.actDurationText}>to {act.end_time}</Text>
                          )}
                        </View>

                        <View style={styles.actCenterCol}>
                          <Text style={styles.actTitle}>{act.title}</Text>
                          {act.description ? (
                            <Text style={styles.actDesc} numberOfLines={2}>
                              {act.description}
                            </Text>
                          ) : null}

                          <View style={styles.actMetaRow}>
                            {act.estimated_cost > 0 && (
                              <View style={styles.costBadge}>
                                <Text style={styles.costText}>{formatINR(act.estimated_cost)}</Text>
                              </View>
                            )}

                            {place?.rating && (
                              <View style={styles.ratingBadge}>
                                <Ionicons name="star" size={12} color="#F59E0B" />
                                <Text style={styles.ratingText}>{place.rating}</Text>
                              </View>
                            )}

                            {place?.latitude && place?.longitude && (
                              <TouchableOpacity
                                style={styles.mapLinkBtn}
                                onPress={() => {
                                  const url = `https://www.google.com/maps/search/?api=1&query=${place.latitude},${place.longitude}`;
                                  Linking.openURL(url);
                                }}
                              >
                                <Ionicons name="navigate-outline" size={12} color="#0A84FF" />
                                <Text style={styles.mapLinkText}>Directions</Text>
                              </TouchableOpacity>
                            )}
                          </View>
                        </View>

                        {userRole.isHost && (
                          <View style={styles.actActionsCol}>
                            {index > 0 && (
                              <TouchableOpacity onPress={() => handleMoveActivity(index, 'up')}>
                                <Ionicons name="chevron-up" size={16} color="#64748B" />
                              </TouchableOpacity>
                            )}
                            {index < currentDay.activities.length - 1 && (
                              <TouchableOpacity onPress={() => handleMoveActivity(index, 'down')}>
                                <Ionicons name="chevron-down" size={16} color="#64748B" />
                              </TouchableOpacity>
                            )}
                            <TouchableOpacity
                              onPress={() => handleDeleteActivity(act.id)}
                              style={{ marginTop: 4 }}
                            >
                              <Ionicons name="trash-outline" size={16} color="#EF4444" />
                            </TouchableOpacity>
                          </View>
                        )}
                      </View>

                      {/* Travel distance to next stop */}
                      {nextAct && (
                        <View style={styles.transitRow}>
                          <View style={styles.transitLine} />
                          <View style={styles.transitBadge}>
                            <Ionicons name="car-outline" size={12} color="#64748B" />
                            <Text style={styles.transitText}>
                              {distanceKm != null ? `${distanceKm} km • ~${travelMins} mins` : 'Next stop'}
                            </Text>
                          </View>
                          <View style={styles.transitLine} />
                        </View>
                      )}
                    </View>
                  );
                })
              )}

              {/* Free-Time Suggestions & Recommendations */}
              {emptyDaySuggestions.length > 0 && (
                <View style={styles.sugSection}>
                  <Text style={styles.subSectionHeading}>Explore in {trip?.destination}</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.sugScroll}>
                    {emptyDaySuggestions.map((place) => (
                      <View key={place.id} style={styles.sugCard}>
                        <Text style={styles.sugCardTitle} numberOfLines={1}>
                          {place.name}
                        </Text>
                        <Text style={styles.sugCardCategory}>{place.category || 'Sightseeing'}</Text>
                        <View style={styles.sugCardBottom}>
                          <Text style={styles.sugCardPrice}>{formatINR(place.min_price || 0)}</Text>
                          {userRole.isHost && (
                            <TouchableOpacity
                              style={styles.quickAddBtn}
                              onPress={() => {
                                setActTitle(place.name);
                                setActDescription(place.description || '');
                                setActCost(String(place.min_price || 0));
                                setActPlaceId(place.id);
                                setShowAddActivityModal(true);
                              }}
                            >
                              <Ionicons name="add" size={14} color="#0A84FF" />
                              <Text style={styles.quickAddText}>Add</Text>
                            </TouchableOpacity>
                          )}
                        </View>
                      </View>
                    ))}
                  </ScrollView>
                </View>
              )}

              {/* Traveller Suggestions Queue */}
              {suggestions.length > 0 && (
                <View style={styles.sugSection}>
                  <Text style={styles.subSectionHeading}>
                    Traveller Suggestions ({suggestions.filter((s) => s.status === 'pending').length} Pending)
                  </Text>
                  {suggestions.map((sug) => (
                    <View key={sug.id} style={styles.suggestionRow}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.sugRowTitle}>{sug.title}</Text>
                        <Text style={styles.sugRowMeta}>
                          Suggested by {sug.suggester?.name || 'Traveller'} for Day {sug.day_number || 1}
                        </Text>
                        {sug.description ? <Text style={styles.sugRowDesc}>{sug.description}</Text> : null}
                      </View>

                      {sug.status === 'pending' ? (
                        userRole.isHost ? (
                          <View style={styles.sugActionBtns}>
                            <TouchableOpacity
                              style={styles.sugApproveBtn}
                              onPress={() => handleHostSuggestionResponse(sug, 'approved')}
                            >
                              <Ionicons name="checkmark" size={14} color="#FFFFFF" />
                              <Text style={styles.sugApproveText}>Approve</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                              style={styles.sugRejectBtn}
                              onPress={() => handleHostSuggestionResponse(sug, 'rejected')}
                            >
                              <Ionicons name="close" size={14} color="#EF4444" />
                            </TouchableOpacity>
                          </View>
                        ) : (
                          <View style={styles.pendingPill}>
                            <Text style={styles.pendingText}>Pending Approval</Text>
                          </View>
                        )
                      ) : (
                        <View
                          style={[
                            styles.statusPill,
                            { backgroundColor: sug.status === 'approved' ? '#ECFDF5' : '#FEF2F2' },
                          ]}
                        >
                          <Text
                            style={{
                              color: sug.status === 'approved' ? '#059669' : '#DC2626',
                              fontSize: 12,
                              fontWeight: '600',
                            }}
                          >
                            {sug.status === 'approved' ? 'Approved' : 'Rejected'}
                          </Text>
                        </View>
                      )}
                    </View>
                  ))}
                </View>
              )}
            </View>
          )}

          {/* ================================================================ */}
          {/* 2. BUDGET & EXPENSE SPLITTING TAB */}
          {/* ================================================================ */}
          {activeTab === 'budget' && (
            <View style={styles.tabContent}>
              {/* Sub-tab selection */}
              <View style={styles.subTabBar}>
                <TouchableOpacity
                  style={[styles.subTabBtn, budgetTabSub === 'overview' && styles.subTabBtnActive]}
                  onPress={() => setBudgetTabSub('overview')}
                >
                  <Text style={[styles.subTabLabel, budgetTabSub === 'overview' && styles.subTabLabelActive]}>
                    Overview
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.subTabBtn, budgetTabSub === 'expenses' && styles.subTabBtnActive]}
                  onPress={() => setBudgetTabSub('expenses')}
                >
                  <Text style={[styles.subTabLabel, budgetTabSub === 'expenses' && styles.subTabLabelActive]}>
                    Expenses ({expenses.length})
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.subTabBtn, budgetTabSub === 'settlement' && styles.subTabBtnActive]}
                  onPress={() => setBudgetTabSub('settlement')}
                >
                  <Text style={[styles.subTabLabel, budgetTabSub === 'settlement' && styles.subTabLabelActive]}>
                    Split & Settle
                  </Text>
                </TouchableOpacity>
              </View>

              {/* OVERVIEW SUB-TAB */}
              {budgetTabSub === 'overview' && (
                <View>
                  {/* Planned vs Actual Master Card */}
                  <View style={styles.card}>
                    <View style={styles.cardHeaderRow}>
                      <View>
                        <Text style={styles.cardTitle}>Budget Health</Text>
                        <Text style={styles.cardSub}>
                          {budgetSummary.usagePercentage}% of total budget spent
                        </Text>
                      </View>
                      {userRole.isHost && (
                        <TouchableOpacity
                          style={styles.editBudgetBtn}
                          onPress={() => setShowBudgetConfigModal(true)}
                        >
                          <Ionicons name="pencil" size={14} color="#0A84FF" />
                          <Text style={styles.editBudgetText}>Edit Target</Text>
                        </TouchableOpacity>
                      )}
                    </View>

                    <View style={styles.budgetMetricsGrid}>
                      <View style={styles.metricItem}>
                        <Text style={styles.metricLabel}>Total Planned</Text>
                        <Text style={styles.metricVal}>{formatINR(budgetSummary.plannedBudget)}</Text>
                      </View>
                      <View style={styles.metricItem}>
                        <Text style={styles.metricLabel}>Actual Spent</Text>
                        <Text style={[styles.metricVal, { color: '#0A84FF' }]}>
                          {formatINR(budgetSummary.totalActualSpend)}
                        </Text>
                      </View>
                      <View style={styles.metricItem}>
                        <Text style={styles.metricLabel}>Remaining</Text>
                        <Text
                          style={[
                            styles.metricVal,
                            { color: budgetSummary.remainingBudget >= 0 ? '#10B981' : '#EF4444' },
                          ]}
                        >
                          {formatINR(budgetSummary.remainingBudget)}
                        </Text>
                      </View>
                      <View style={styles.metricItem}>
                        <Text style={styles.metricLabel}>Daily Target</Text>
                        <Text style={styles.metricVal}>{formatINR(budgetSummary.dailyPlannedAllowance)}</Text>
                      </View>
                    </View>

                    {/* Progress Bar */}
                    <View style={styles.progressBarBg}>
                      <View
                        style={[
                          styles.progressBarFill,
                          {
                            width: `${Math.min(100, budgetSummary.usagePercentage)}%`,
                            backgroundColor:
                              budgetSummary.usagePercentage > 95
                                ? '#EF4444'
                                : budgetSummary.usagePercentage > 75
                                ? '#F59E0B'
                                : '#10B981',
                          },
                        ]}
                      />
                    </View>
                  </View>

                  {/* Spending by Category */}
                  <View style={styles.card}>
                    <Text style={styles.cardTitle}>Spending by Category</Text>
                    {EXPENSE_CATEGORIES.map((cat) => {
                      const amount = budgetSummary.actualBreakdown[cat.id] || 0;
                      const percent =
                        budgetSummary.totalActualSpend > 0
                          ? Math.round((amount / budgetSummary.totalActualSpend) * 100)
                          : 0;
                      return (
                        <View key={cat.id} style={styles.categoryRow}>
                          <View style={[styles.catIconWrap, { backgroundColor: `${cat.color}15` }]}>
                            <Ionicons name={cat.icon} size={16} color={cat.color} />
                          </View>
                          <View style={{ flex: 1, marginLeft: 12 }}>
                            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                              <Text style={styles.catLabel}>{cat.label}</Text>
                              <Text style={styles.catVal}>{formatINR(amount)}</Text>
                            </View>
                            <View style={styles.catBarBg}>
                              <View style={[styles.catBarFill, { width: `${percent}%`, backgroundColor: cat.color }]} />
                            </View>
                          </View>
                        </View>
                      );
                    })}
                  </View>
                </View>
              )}

              {/* EXPENSES SUB-TAB */}
              {budgetTabSub === 'expenses' && (
                <View>
                  <View style={styles.sectionHeaderRow}>
                    <Text style={styles.sectionHeading}>Trip Expenses</Text>
                    <TouchableOpacity
                      style={styles.actionBtnPrimary}
                      onPress={() => setShowAddExpenseModal(true)}
                    >
                      <Ionicons name="add" size={16} color="#FFFFFF" />
                      <Text style={styles.actionBtnText}>
                        {userRole.isHost ? 'Add Expense' : 'Submit Expense'}
                      </Text>
                    </TouchableOpacity>
                  </View>

                  {expenses.length === 0 ? (
                    <View style={styles.emptyDayBox}>
                      <Ionicons name="receipt-outline" size={32} color="#94A3B8" />
                      <Text style={styles.emptyTitle}>No expenses recorded yet</Text>
                      <Text style={styles.emptySub}>
                        Record payments for meals, stays, taxis or tickets to track shared spending.
                      </Text>
                    </View>
                  ) : (
                    expenses.map((exp) => (
                      <View key={exp.id} style={styles.expenseCard}>
                        <View style={styles.expHeader}>
                          <View style={{ flex: 1 }}>
                            <Text style={styles.expTitle}>{exp.description}</Text>
                            <Text style={styles.expMeta}>
                              Paid by {exp.payer?.name || 'Traveller'} • {exp.expense_date}
                            </Text>
                          </View>
                          <Text style={styles.expAmount}>{formatINR(exp.amount)}</Text>
                        </View>

                        <View style={styles.expFooter}>
                          <View
                            style={[
                              styles.statusPill,
                              {
                                backgroundColor:
                                  exp.status === 'approved'
                                    ? '#ECFDF5'
                                    : exp.status === 'pending'
                                    ? '#FFFBEB'
                                    : '#FEF2F2',
                              },
                            ]}
                          >
                            <Text
                              style={{
                                color:
                                  exp.status === 'approved'
                                    ? '#059669'
                                    : exp.status === 'pending'
                                    ? '#D97706'
                                    : '#DC2626',
                                fontSize: 11,
                                fontWeight: '600',
                              }}
                            >
                              {exp.status.toUpperCase()}
                            </Text>
                          </View>

                          {userRole.isHost && exp.status === 'pending' && (
                            <View style={{ flexDirection: 'row', gap: 6 }}>
                              <TouchableOpacity
                                style={styles.sugApproveBtn}
                                onPress={() => handleExpenseApproval(exp.id, 'approved')}
                              >
                                <Ionicons name="checkmark" size={12} color="#FFFFFF" />
                                <Text style={styles.sugApproveText}>Approve</Text>
                              </TouchableOpacity>
                              <TouchableOpacity
                                style={styles.sugRejectBtn}
                                onPress={() => handleExpenseApproval(exp.id, 'rejected')}
                              >
                                <Ionicons name="close" size={12} color="#EF4444" />
                              </TouchableOpacity>
                            </View>
                          )}

                          {(userRole.isHost || exp.created_by === currentUserId) && (
                            <TouchableOpacity onPress={() => handleDeleteExpense(exp.id)}>
                              <Ionicons name="trash-outline" size={16} color="#94A3B8" />
                            </TouchableOpacity>
                          )}
                        </View>
                      </View>
                    ))
                  )}
                </View>
              )}

              {/* SETTLEMENT SUB-TAB */}
              {budgetTabSub === 'settlement' && (
                <View>
                  <View style={styles.card}>
                    <Text style={styles.cardTitle}>Individual Balances</Text>
                    <Text style={styles.cardSub}>Equal split among travellers based on approved spending</Text>

                    {settlementSummary.memberSummaries.map((m) => (
                      <View key={m.userId} style={styles.settleRow}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.settleName}>{m.name}</Text>
                          <Text style={styles.settleDetail}>
                            Paid: {formatINR(m.totalPaid)} • Share: {formatINR(m.totalOwed)}
                          </Text>
                        </View>
                        <Text
                          style={[
                            styles.settleNet,
                            { color: m.netBalance >= 0 ? '#10B981' : '#EF4444' },
                          ]}
                        >
                          {m.netBalance >= 0 ? `+${formatINR(m.netBalance)}` : `-${formatINR(Math.abs(m.netBalance))}`}
                        </Text>
                      </View>
                    ))}
                  </View>

                  {/* Settlements Suggested Transfers */}
                  <View style={styles.card}>
                    <Text style={styles.cardTitle}>Settlement Plan</Text>
                    {settlementSummary.settlements.length === 0 ? (
                      <Text style={styles.emptySub}>All group balances are settled or no shared expenses yet.</Text>
                    ) : (
                      settlementSummary.settlements.map((s, idx) => (
                        <View key={idx} style={styles.transferRow}>
                          <Ionicons name="arrow-forward-circle" size={18} color="#0A84FF" />
                          <Text style={styles.transferText}>
                            <Text style={{ fontWeight: '700' }}>{s.fromName}</Text> pays{' '}
                            <Text style={{ fontWeight: '700' }}>{s.toName}</Text>{' '}
                            <Text style={{ fontWeight: '700', color: '#0A84FF' }}>{formatINR(s.amount)}</Text>
                          </Text>
                        </View>
                      ))
                    )}
                  </View>
                </View>
              )}
            </View>
          )}

          {/* ================================================================ */}
          {/* 3. PACKING & PERSONAL CHECKLIST TAB */}
          {/* ================================================================ */}
          {activeTab === 'packing' && (
            <View style={styles.tabContent}>
              {/* Personal Readiness Summary */}
              <View style={styles.card}>
                <View style={styles.cardHeaderRow}>
                  <View>
                    <Text style={styles.cardTitle}>My Packing Readiness</Text>
                    <Text style={styles.cardSub}>
                      {myPackedCount} of {packingItems.length} items packed • Stored privately for you
                    </Text>
                  </View>
                  <View style={styles.progressCircle}>
                    <Text style={styles.progressText}>{packingPercent}%</Text>
                  </View>
                </View>

                {/* Filter categories */}
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.categoryFilterRow}>
                  {['all', 'clothing', 'documents', 'electronics', 'medicines_safety', 'personal_care'].map((cat) => (
                    <TouchableOpacity
                      key={cat}
                      style={[
                        styles.catFilterPill,
                        selectedPackingCategory === cat && styles.catFilterPillActive,
                      ]}
                      onPress={() => setSelectedPackingCategory(cat)}
                    >
                      <Text
                        style={[
                          styles.catFilterText,
                          selectedPackingCategory === cat && styles.catFilterTextActive,
                        ]}
                      >
                        {cat === 'all' ? 'All Items' : cat.replace('_', ' ')}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              </View>

              {/* Host Quick Add Item */}
              {userRole.isHost && (
                <View style={styles.addPackRow}>
                  <TextInput
                    style={styles.packInput}
                    placeholder="Add shared packing item..."
                    placeholderTextColor="#94A3B8"
                    value={newPackingText}
                    onChangeText={setNewPackingText}
                  />
                  <TouchableOpacity style={styles.packAddBtn} onPress={handleAddPackingItem}>
                    <Ionicons name="add" size={20} color="#FFFFFF" />
                  </TouchableOpacity>
                </View>
              )}

              {/* Items Checklist */}
              {packingItems
                .filter((it) => selectedPackingCategory === 'all' || it.category === selectedPackingCategory)
                .map((item) => {
                  const isChecked = completions.some(
                    (c) => c.item_id === item.id && c.user_id === currentUserId && c.is_packed
                  );

                  return (
                    <View key={item.id} style={styles.packItemRow}>
                      <TouchableOpacity
                        style={styles.checkboxTouchable}
                        onPress={() => handleTogglePacking(item.id)}
                      >
                        <Ionicons
                          name={isChecked ? 'checkbox' : 'square-outline'}
                          size={22}
                          color={isChecked ? '#0A84FF' : '#94A3B8'}
                        />
                        <View style={{ flex: 1, marginLeft: 12 }}>
                          <Text style={[styles.packItemName, isChecked && styles.packItemChecked]}>
                            {item.item_name || item.text}
                          </Text>
                          {item.is_essential && (
                            <Text style={styles.essentialBadge}>Essential</Text>
                          )}
                        </View>
                      </TouchableOpacity>

                      {userRole.isHost && (
                        <TouchableOpacity onPress={() => handleDeletePackingItem(item.id)}>
                          <Ionicons name="close" size={18} color="#94A3B8" />
                        </TouchableOpacity>
                      )}
                    </View>
                  );
                })}
            </View>
          )}

          {/* ================================================================ */}
          {/* 4. ESSENTIALS & PRIVATE NOTES TAB */}
          {/* ================================================================ */}
          {activeTab === 'essentials' && (
            <View style={styles.tabContent}>
              <View style={styles.sectionHeaderRow}>
                <Text style={styles.sectionHeading}>Shared Trip Essentials</Text>
                {userRole.isHost && (
                  <TouchableOpacity
                    style={styles.actionBtnPrimary}
                    onPress={() => setShowAddEssentialModal(true)}
                  >
                    <Ionicons name="add" size={16} color="#FFFFFF" />
                    <Text style={styles.actionBtnText}>Add Essential</Text>
                  </TouchableOpacity>
                )}
              </View>

              {essentials.length === 0 ? (
                <View style={styles.emptyDayBox}>
                  <Ionicons name="information-circle-outline" size={32} color="#94A3B8" />
                  <Text style={styles.emptyTitle}>No essentials configured</Text>
                  <Text style={styles.emptySub}>
                    Accommodation, transport details and emergency contacts will appear here.
                  </Text>
                </View>
              ) : (
                essentials.map((ess) => (
                  <View key={ess.id} style={styles.essentialCard}>
                    <View style={styles.essHeaderRow}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.essTitle}>{ess.title}</Text>
                        <Text style={styles.essTypeBadge}>{ess.type.toUpperCase()}</Text>
                      </View>
                      {userRole.isHost && (
                        <TouchableOpacity onPress={() => handleDeleteEssential(ess.id)}>
                          <Ionicons name="trash-outline" size={16} color="#EF4444" />
                        </TouchableOpacity>
                      )}
                    </View>

                    {ess.details ? <Text style={styles.essDetails}>{ess.details}</Text> : null}
                    {ess.booking_reference && (
                      <Text style={styles.essBookingRef}>Booking Ref: {ess.booking_reference}</Text>
                    )}
                    {ess.contact_phone && (
                      <TouchableOpacity
                        onPress={() => Linking.openURL(`tel:${ess.contact_phone}`)}
                        style={styles.essPhoneRow}
                      >
                        <Ionicons name="call-outline" size={14} color="#0A84FF" />
                        <Text style={styles.essPhoneText}>{ess.contact_phone}</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                ))
              )}

              {/* Private Personal Notes (Strictly for this user) */}
              <View style={[styles.card, { marginTop: 24 }]}>
                <View style={styles.cardHeaderRow}>
                  <View>
                    <Text style={styles.cardTitle}>My Private Notes</Text>
                    <Text style={styles.cardSub}>Only you can view and edit these notes</Text>
                  </View>
                  <TouchableOpacity
                    style={styles.saveNotesBtn}
                    onPress={handleSavePrivateNotes}
                    disabled={isSavingNotes}
                  >
                    {isSavingNotes ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <Text style={styles.saveNotesText}>Save</Text>
                    )}
                  </TouchableOpacity>
                </View>

                <TextInput
                  style={styles.privateNotesInput}
                  placeholder="Record your personal reminders, medicine timings, locker codes or private thoughts..."
                  placeholderTextColor="#94A3B8"
                  multiline
                  value={privateNotes}
                  onChangeText={setPrivateNotes}
                />
              </View>
            </View>
          )}
        </ScrollView>
      )}

      {/* ================================================================== */}
      {/* MODALS */}
      {/* ================================================================== */}

      {/* Add Activity Modal (Host Only) */}
      <Modal visible={showAddActivityModal} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Add Stop to Day {selectedDayNumber}</Text>
              <TouchableOpacity onPress={() => setShowAddActivityModal(false)}>
                <Ionicons name="close" size={22} color="#64748B" />
              </TouchableOpacity>
            </View>

            <TextInput
              style={styles.modalInput}
              placeholder="Activity / Place Name"
              placeholderTextColor="#94A3B8"
              value={actTitle}
              onChangeText={setActTitle}
            />

            <TextInput
              style={[styles.modalInput, { height: 70 }]}
              placeholder="Description or notes (optional)"
              placeholderTextColor="#94A3B8"
              multiline
              value={actDescription}
              onChangeText={setActDescription}
            />

            <View style={styles.modalRow}>
              <View style={{ flex: 1, marginRight: 8 }}>
                <Text style={styles.inputLabel}>Start Time</Text>
                <TextInput
                  style={styles.modalInput}
                  placeholder="10:00"
                  placeholderTextColor="#94A3B8"
                  value={actStartTime}
                  onChangeText={setActStartTime}
                />
              </View>
              <View style={{ flex: 1, marginLeft: 8 }}>
                <Text style={styles.inputLabel}>End Time</Text>
                <TextInput
                  style={styles.modalInput}
                  placeholder="12:00"
                  placeholderTextColor="#94A3B8"
                  value={actEndTime}
                  onChangeText={setActEndTime}
                />
              </View>
            </View>

            <Text style={styles.inputLabel}>Estimated Cost (INR)</Text>
            <TextInput
              style={styles.modalInput}
              placeholder="0"
              placeholderTextColor="#94A3B8"
              keyboardType="numeric"
              value={actCost}
              onChangeText={setActCost}
            />

            <TouchableOpacity style={styles.modalSubmitBtn} onPress={handleAddActivity}>
              <Text style={styles.modalSubmitText}>Save to Itinerary</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Suggest Place Modal (Traveller Only) */}
      <Modal visible={showSuggestModal} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Suggest Stop for Day {selectedDayNumber}</Text>
              <TouchableOpacity onPress={() => setShowSuggestModal(false)}>
                <Ionicons name="close" size={22} color="#64748B" />
              </TouchableOpacity>
            </View>

            <TextInput
              style={styles.modalInput}
              placeholder="Suggested Place / Experience"
              placeholderTextColor="#94A3B8"
              value={sugTitle}
              onChangeText={setSugTitle}
            />

            <TextInput
              style={[styles.modalInput, { height: 70 }]}
              placeholder="Why do you recommend this stop?"
              placeholderTextColor="#94A3B8"
              multiline
              value={sugDescription}
              onChangeText={setSugDescription}
            />

            <TouchableOpacity style={styles.modalSubmitBtn} onPress={handleSubmitSuggestion}>
              <Text style={styles.modalSubmitText}>Submit to Host</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Add Expense Modal */}
      <Modal visible={showAddExpenseModal} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                {userRole.isHost ? 'Record Official Expense' : 'Submit Expense'}
              </Text>
              <TouchableOpacity onPress={() => setShowAddExpenseModal(false)}>
                <Ionicons name="close" size={22} color="#64748B" />
              </TouchableOpacity>
            </View>

            <TextInput
              style={styles.modalInput}
              placeholder="What was this for? (e.g. Dinner at Fort Kochi)"
              placeholderTextColor="#94A3B8"
              value={expDesc}
              onChangeText={setExpDesc}
            />

            <TextInput
              style={styles.modalInput}
              placeholder="Amount (₹)"
              placeholderTextColor="#94A3B8"
              keyboardType="numeric"
              value={expAmount}
              onChangeText={setExpAmount}
            />

            <Text style={styles.inputLabel}>Category</Text>
            <View style={styles.categoryPickerRow}>
              {EXPENSE_CATEGORIES.map((c) => (
                <TouchableOpacity
                  key={c.id}
                  style={[styles.catPickChip, expCategory === c.id && styles.catPickChipActive]}
                  onPress={() => setExpCategory(c.id)}
                >
                  <Text style={[styles.catPickText, expCategory === c.id && styles.catPickTextActive]}>
                    {c.label.split(' ')[0]}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <TouchableOpacity style={styles.modalSubmitBtn} onPress={handleAddExpense}>
              <Text style={styles.modalSubmitText}>
                {userRole.isHost ? 'Save Expense' : 'Submit for Host Approval'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Currency Converter Modal (Secondary Utility) */}
      <CurrencyConverterModal
        visible={showCurrencyModal}
        onClose={() => setShowCurrencyModal(false)}
        initialAmountINR={1000}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  backButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerCenter: {
    flex: 1,
    marginHorizontal: 12,
  },
  headerTitle: {
    fontFamily: FONTS.bold,
    fontSize: 17,
    color: '#0F172A',
  },
  roleBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 3,
    gap: 8,
  },
  rolePill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
    gap: 4,
  },
  rolePillText: {
    fontFamily: FONTS.medium,
    fontSize: 11,
  },
  syncPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  syncText: {
    fontFamily: FONTS.regular,
    fontSize: 10,
    color: '#0A84FF',
  },
  currencyIconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  tabItem: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    gap: 6,
  },
  tabItemActive: {
    borderBottomWidth: 2,
    borderBottomColor: '#0A84FF',
  },
  tabLabel: {
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: '#64748B',
  },
  tabLabelActive: {
    fontFamily: FONTS.bold,
    color: '#0A84FF',
  },
  scrollArea: {
    flex: 1,
  },
  tabContent: {
    padding: 16,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  cardTitle: {
    fontFamily: FONTS.bold,
    fontSize: 16,
    color: '#0F172A',
  },
  cardSub: {
    fontFamily: FONTS.regular,
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  progressCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#0A84FF',
  },
  progressText: {
    fontFamily: FONTS.bold,
    fontSize: 12,
    color: '#0A84FF',
  },
  dayRibbon: {
    marginTop: 14,
    flexDirection: 'row',
  },
  dayChip: {
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 8,
    marginRight: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
  },
  dayChipActive: {
    backgroundColor: '#EFF6FF',
    borderColor: '#0A84FF',
  },
  dayChipNum: {
    fontFamily: FONTS.bold,
    fontSize: 13,
    color: '#475569',
  },
  dayChipNumActive: {
    color: '#0A84FF',
  },
  dayChipCount: {
    fontFamily: FONTS.regular,
    fontSize: 10,
    color: '#94A3B8',
    marginTop: 2,
  },
  dayChipCountActive: {
    color: '#0A84FF',
  },
  warningBox: {
    backgroundColor: '#FFFBEB',
    borderRadius: 12,
    padding: 12,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  warningHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
  },
  warningTitle: {
    fontFamily: FONTS.bold,
    fontSize: 13,
    color: '#D97706',
  },
  issueItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 4,
  },
  issueText: {
    fontFamily: FONTS.regular,
    fontSize: 12,
    color: '#92400E',
    flex: 1,
  },
  dismissBtn: {
    fontFamily: FONTS.semiBold,
    fontSize: 11,
    color: '#D97706',
    marginLeft: 8,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginVertical: 12,
  },
  sectionHeading: {
    fontFamily: FONTS.bold,
    fontSize: 16,
    color: '#0F172A',
  },
  actionBtnPrimary: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#0A84FF',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    gap: 4,
  },
  actionBtnText: {
    fontFamily: FONTS.semiBold,
    fontSize: 13,
    color: '#FFFFFF',
  },
  actionBtnOutline: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    gap: 4,
  },
  actionBtnOutlineText: {
    fontFamily: FONTS.semiBold,
    fontSize: 13,
    color: '#0A84FF',
  },
  emptyDayBox: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginVertical: 8,
  },
  emptyTitle: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: '#0F172A',
    marginTop: 10,
  },
  emptySub: {
    fontFamily: FONTS.regular,
    fontSize: 12,
    color: '#64748B',
    textAlign: 'center',
    marginTop: 4,
    lineHeight: 18,
  },
  activityCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  actLeftCol: {
    marginRight: 12,
    alignItems: 'center',
  },
  actTimeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 6,
    gap: 4,
  },
  actTimeText: {
    fontFamily: FONTS.semiBold,
    fontSize: 11,
    color: '#0A84FF',
  },
  actDurationText: {
    fontFamily: FONTS.regular,
    fontSize: 10,
    color: '#94A3B8',
    marginTop: 2,
  },
  actCenterCol: {
    flex: 1,
  },
  actTitle: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: '#0F172A',
  },
  actDesc: {
    fontFamily: FONTS.regular,
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  actMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 6,
    gap: 8,
  },
  costBadge: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  costText: {
    fontFamily: FONTS.semiBold,
    fontSize: 11,
    color: '#334155',
  },
  ratingBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  ratingText: {
    fontFamily: FONTS.semiBold,
    fontSize: 11,
    color: '#334155',
  },
  mapLinkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  mapLinkText: {
    fontFamily: FONTS.medium,
    fontSize: 11,
    color: '#0A84FF',
  },
  actActionsCol: {
    marginLeft: 8,
    alignItems: 'center',
    gap: 6,
  },
  transitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 4,
  },
  transitLine: {
    flex: 1,
    height: 1,
    backgroundColor: '#E2E8F0',
  },
  transitBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
    marginHorizontal: 8,
    gap: 4,
  },
  transitText: {
    fontFamily: FONTS.regular,
    fontSize: 10,
    color: '#64748B',
  },
  sugSection: {
    marginTop: 20,
  },
  subSectionHeading: {
    fontFamily: FONTS.bold,
    fontSize: 14,
    color: '#334155',
    marginBottom: 10,
  },
  sugScroll: {
    flexDirection: 'row',
  },
  sugCard: {
    width: 140,
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 10,
    marginRight: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  sugCardTitle: {
    fontFamily: FONTS.bold,
    fontSize: 13,
    color: '#0F172A',
  },
  sugCardCategory: {
    fontFamily: FONTS.regular,
    fontSize: 11,
    color: '#64748B',
    marginTop: 2,
  },
  sugCardBottom: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 8,
  },
  sugCardPrice: {
    fontFamily: FONTS.semiBold,
    fontSize: 12,
    color: '#0A84FF',
  },
  quickAddBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  quickAddText: {
    fontFamily: FONTS.semiBold,
    fontSize: 11,
    color: '#0A84FF',
  },
  suggestionRow: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    flexDirection: 'row',
    alignItems: 'center',
  },
  sugRowTitle: {
    fontFamily: FONTS.bold,
    fontSize: 14,
    color: '#0F172A',
  },
  sugRowMeta: {
    fontFamily: FONTS.regular,
    fontSize: 11,
    color: '#64748B',
    marginTop: 2,
  },
  sugRowDesc: {
    fontFamily: FONTS.regular,
    fontSize: 12,
    color: '#475569',
    marginTop: 4,
  },
  sugActionBtns: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  sugApproveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#10B981',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    gap: 2,
  },
  sugApproveText: {
    fontFamily: FONTS.semiBold,
    fontSize: 11,
    color: '#FFFFFF',
  },
  sugRejectBtn: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: '#FEE2E2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pendingPill: {
    backgroundColor: '#FFFBEB',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  pendingText: {
    fontFamily: FONTS.semiBold,
    fontSize: 11,
    color: '#D97706',
  },
  statusPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  subTabBar: {
    flexDirection: 'row',
    backgroundColor: '#E2E8F0',
    borderRadius: 10,
    padding: 3,
    marginBottom: 16,
  },
  subTabBtn: {
    flex: 1,
    paddingVertical: 7,
    alignItems: 'center',
    borderRadius: 8,
  },
  subTabBtnActive: {
    backgroundColor: '#FFFFFF',
  },
  subTabLabel: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    color: '#64748B',
  },
  subTabLabelActive: {
    fontFamily: FONTS.bold,
    color: '#0A84FF',
  },
  budgetMetricsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginTop: 14,
  },
  metricItem: {
    width: '50%',
    marginBottom: 12,
  },
  metricLabel: {
    fontFamily: FONTS.regular,
    fontSize: 11,
    color: '#64748B',
  },
  metricVal: {
    fontFamily: FONTS.bold,
    fontSize: 16,
    color: '#0F172A',
    marginTop: 2,
  },
  editBudgetBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  editBudgetText: {
    fontFamily: FONTS.semiBold,
    fontSize: 12,
    color: '#0A84FF',
  },
  progressBarBg: {
    height: 6,
    backgroundColor: '#F1F5F9',
    borderRadius: 3,
    overflow: 'hidden',
    marginTop: 4,
  },
  progressBarFill: {
    height: '100%',
    borderRadius: 3,
  },
  categoryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 12,
  },
  catIconWrap: {
    width: 32,
    height: 32,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  catLabel: {
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: '#334155',
  },
  catVal: {
    fontFamily: FONTS.semiBold,
    fontSize: 13,
    color: '#0F172A',
  },
  catBarBg: {
    height: 4,
    backgroundColor: '#F1F5F9',
    borderRadius: 2,
    overflow: 'hidden',
    marginTop: 4,
  },
  catBarFill: {
    height: '100%',
    borderRadius: 2,
  },
  expenseCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  expHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  expTitle: {
    fontFamily: FONTS.bold,
    fontSize: 14,
    color: '#0F172A',
  },
  expMeta: {
    fontFamily: FONTS.regular,
    fontSize: 11,
    color: '#64748B',
    marginTop: 2,
  },
  expAmount: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: '#0A84FF',
  },
  expFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 10,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  settleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  settleName: {
    fontFamily: FONTS.bold,
    fontSize: 14,
    color: '#0F172A',
  },
  settleDetail: {
    fontFamily: FONTS.regular,
    fontSize: 11,
    color: '#64748B',
    marginTop: 2,
  },
  settleNet: {
    fontFamily: FONTS.bold,
    fontSize: 14,
  },
  transferRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
  },
  transferText: {
    fontFamily: FONTS.regular,
    fontSize: 13,
    color: '#334155',
  },
  categoryFilterRow: {
    flexDirection: 'row',
    marginTop: 12,
  },
  catFilterPill: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 14,
    marginRight: 6,
  },
  catFilterPillActive: {
    backgroundColor: '#0A84FF',
  },
  catFilterText: {
    fontFamily: FONTS.medium,
    fontSize: 11,
    color: '#64748B',
  },
  catFilterTextActive: {
    color: '#FFFFFF',
    fontFamily: FONTS.bold,
  },
  addPackRow: {
    flexDirection: 'row',
    marginBottom: 12,
  },
  packInput: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 10,
    paddingHorizontal: 12,
    fontSize: 13,
    color: '#0F172A',
  },
  packAddBtn: {
    width: 42,
    height: 42,
    backgroundColor: '#0A84FF',
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 8,
  },
  packItemRow: {
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    padding: 12,
    marginBottom: 6,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  checkboxTouchable: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  packItemName: {
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: '#1E293B',
  },
  packItemChecked: {
    color: '#94A3B8',
    textDecorationLine: 'line-through',
  },
  essentialBadge: {
    fontFamily: FONTS.semiBold,
    fontSize: 10,
    color: '#EF4444',
    marginTop: 2,
  },
  essentialCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  essHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  essTitle: {
    fontFamily: FONTS.bold,
    fontSize: 15,
    color: '#0F172A',
  },
  essTypeBadge: {
    fontFamily: FONTS.bold,
    fontSize: 10,
    color: '#0A84FF',
    marginTop: 2,
  },
  essDetails: {
    fontFamily: FONTS.regular,
    fontSize: 13,
    color: '#475569',
    marginTop: 6,
    lineHeight: 18,
  },
  essBookingRef: {
    fontFamily: FONTS.semiBold,
    fontSize: 12,
    color: '#334155',
    marginTop: 6,
  },
  essPhoneRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 6,
  },
  essPhoneText: {
    fontFamily: FONTS.semiBold,
    fontSize: 12,
    color: '#0A84FF',
  },
  saveNotesBtn: {
    backgroundColor: '#0A84FF',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 6,
  },
  saveNotesText: {
    fontFamily: FONTS.semiBold,
    fontSize: 12,
    color: '#FFFFFF',
  },
  privateNotesInput: {
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    padding: 12,
    marginTop: 12,
    height: 120,
    textAlignVertical: 'top',
    fontSize: 13,
    color: '#0F172A',
    fontFamily: FONTS.regular,
  },
  unauthorizedBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
  },
  lockBadge: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  unauthTitle: {
    fontFamily: FONTS.bold,
    fontSize: 18,
    color: '#0F172A',
    textAlign: 'center',
  },
  unauthDesc: {
    fontFamily: FONTS.regular,
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
    marginTop: 8,
    lineHeight: 20,
  },
  closePrimaryBtn: {
    backgroundColor: '#0A84FF',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 10,
    marginTop: 24,
  },
  closePrimaryText: {
    fontFamily: FONTS.bold,
    fontSize: 14,
    color: '#FFFFFF',
  },
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingText: {
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: '#64748B',
    marginTop: 10,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  modalTitle: {
    fontFamily: FONTS.bold,
    fontSize: 16,
    color: '#0F172A',
  },
  modalInput: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    color: '#0F172A',
    marginBottom: 10,
  },
  modalRow: {
    flexDirection: 'row',
  },
  inputLabel: {
    fontFamily: FONTS.semiBold,
    fontSize: 11,
    color: '#475569',
    marginBottom: 4,
  },
  categoryPickerRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 16,
  },
  catPickChip: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
  },
  catPickChipActive: {
    backgroundColor: '#0A84FF',
  },
  catPickText: {
    fontFamily: FONTS.medium,
    fontSize: 11,
    color: '#475569',
  },
  catPickTextActive: {
    color: '#FFFFFF',
    fontFamily: FONTS.bold,
  },
  modalSubmitBtn: {
    backgroundColor: '#0A84FF',
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
    marginTop: 8,
  },
  modalSubmitText: {
    fontFamily: FONTS.bold,
    fontSize: 14,
    color: '#FFFFFF',
  },
});
