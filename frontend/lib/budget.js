// ============================================================================
// MaybeWe — Budget & Expense Splitting Intelligence Engine
// Calculates:
//   - Budget Overview: planned, estimated, actual, remaining, daily allowance, % usage
//   - Categorization: accommodation, food, transport, activities, shopping_misc
//   - Splitting: equal split between selected participants, balances & settlements
// ============================================================================

import { PLACES_DATA } from '../data/placesData.js';

export const EXPENSE_CATEGORIES = [
  { id: 'accommodation', label: 'Accommodation', icon: 'bed-outline', color: '#3B82F6' },
  { id: 'food', label: 'Food & Dining', icon: 'restaurant-outline', color: '#10B981' },
  { id: 'transport', label: 'Local Transport', icon: 'car-outline', color: '#F59E0B' },
  { id: 'activities', label: 'Activities & Sightseeing', icon: 'ticket-outline', color: '#8B5CF6' },
  { id: 'shopping_misc', label: 'Shopping & Misc', icon: 'bag-handle-outline', color: '#EC4899' },
];

/**
 * Format currency in Indian Rupee format with ₹ symbol
 */
export function formatINR(amount) {
  if (amount === null || amount === undefined || isNaN(amount)) {
    return '₹ —';
  }
  const num = Math.round(Number(amount));
  return '₹' + num.toLocaleString('en-IN');
}

/**
 * Calculate comprehensive budget manager figures:
 * Separates planned budget, estimated itinerary activities, and actual recorded expenses.
 */
export function calculateBudgetSummary({
  totalPlannedBudget = 0,
  travelDays = 1,
  travelersCount = 1,
  activities = [],
  expenses = [],
} = {}) {
  const safeDays = Math.max(1, Number(travelDays) || 1);
  const safeTravelers = Math.max(1, Number(travelersCount) || 1);
  const plannedBudget = Math.max(0, Number(totalPlannedBudget) || 0);

  // 1. Calculate Estimated Itinerary Spend
  let totalEstimatedSpend = 0;
  (activities || []).forEach((act) => {
    const cost = Number(act.estimated_cost) || 0;
    totalEstimatedSpend += cost;
  });

  // 2. Calculate Actual Approved Spend from Expenses
  let totalActualSpend = 0;
  const actualBreakdown = {
    accommodation: 0,
    food: 0,
    transport: 0,
    activities: 0,
    shopping_misc: 0,
  };

  const approvedExpenses = (expenses || []).filter((e) => e.status === 'approved');

  approvedExpenses.forEach((exp) => {
    const amt = Number(exp.amount) || 0;
    totalActualSpend += amt;

    const cat = exp.category || 'shopping_misc';
    if (actualBreakdown[cat] !== undefined) {
      actualBreakdown[cat] += amt;
    } else {
      actualBreakdown.shopping_misc += amt;
    }
  });

  // 3. Compute Metrics
  // Remaining against planned budget:
  const remainingBudget = plannedBudget > 0 ? plannedBudget - totalActualSpend : 0;
  const usagePercentage = plannedBudget > 0 ? Math.min(100, Math.round((totalActualSpend / plannedBudget) * 100)) : 0;
  const dailyPlannedAllowance = plannedBudget > 0 ? Math.round(plannedBudget / safeDays) : 0;
  const dailyActualSpend = Math.round(totalActualSpend / safeDays);
  const perPersonActualSpend = Math.round(totalActualSpend / safeTravelers);

  // Status & Warnings
  let status = 'healthy';
  const alerts = [];

  if (plannedBudget > 0) {
    if (totalActualSpend > plannedBudget) {
      status = 'over_budget';
      alerts.push({
        id: 'alert-over-budget',
        type: 'danger',
        title: 'Budget Exceeded',
        message: `Actual expenses exceed planned budget by ${formatINR(totalActualSpend - plannedBudget)}.`,
      });
    } else if (usagePercentage >= 85) {
      status = 'caution';
      alerts.push({
        id: 'alert-near-limit',
        type: 'warning',
        title: 'Approaching Budget Limit',
        message: `${usagePercentage}% of total budget spent. Only ${formatINR(remainingBudget)} remaining.`,
      });
    }
  }

  return {
    plannedBudget,
    totalEstimatedSpend,
    totalActualSpend,
    remainingBudget,
    usagePercentage,
    dailyPlannedAllowance,
    dailyActualSpend,
    perPersonActualSpend,
    status,
    alerts,
    actualBreakdown,
  };
}

/**
 * Group Expense Splitting Calculator
 * Computes who paid what, who owes what, and net settlements
 *
 * @param {Array} approvedExpenses - Array of approved trip_expenses
 * @param {Array} roster - Array of travelers [{ user_id, name, ... }]
 */
export function calculateGroupSettlement(approvedExpenses = [], roster = []) {
  if (!Array.isArray(approvedExpenses) || approvedExpenses.length === 0 || !Array.isArray(roster) || roster.length === 0) {
    return {
      totalSharedSpent: 0,
      memberSummaries: [],
      settlements: [],
    };
  }

  // Map user names and initialize balances
  const userMap = {};
  const balances = {}; // positive = should receive, negative = owes
  const totalPaidByUser = {};
  const totalOwedByUser = {};

  roster.forEach((m) => {
    const uid = m.user_id || m.id;
    if (uid) {
      userMap[uid] = m.name || m.user_name || 'Traveler';
      balances[uid] = 0;
      totalPaidByUser[uid] = 0;
      totalOwedByUser[uid] = 0;
    }
  });

  let totalSharedSpent = 0;

  approvedExpenses.forEach((exp) => {
    const amount = Number(exp.amount) || 0;
    if (amount <= 0) return;
    totalSharedSpent += amount;

    const payerId = exp.paid_by;
    if (balances[payerId] === undefined) {
      balances[payerId] = 0;
      totalPaidByUser[payerId] = 0;
      totalOwedByUser[payerId] = 0;
      userMap[payerId] = exp.payer?.name || 'Traveler';
    }

    totalPaidByUser[payerId] += amount;
    balances[payerId] += amount;

    // Determine participants in this split
    let participants = Array.isArray(exp.split_participants) && exp.split_participants.length > 0
      ? exp.split_participants
      : Object.keys(userMap);

    // If split_type is 'none', only payer is responsible (no split)
    if (exp.split_type === 'none') {
      participants = [payerId];
    }

    const sharePerPerson = amount / Math.max(1, participants.length);

    participants.forEach((pId) => {
      if (balances[pId] === undefined) {
        balances[pId] = 0;
        totalPaidByUser[pId] = 0;
        totalOwedByUser[pId] = 0;
        userMap[pId] = 'Traveler';
      }
      totalOwedByUser[pId] += sharePerPerson;
      balances[pId] -= sharePerPerson;
    });
  });

  // Build member summary list
  const memberSummaries = Object.keys(balances).map((uid) => ({
    userId: uid,
    name: userMap[uid] || 'Traveler',
    totalPaid: totalPaidByUser[uid] || 0,
    totalOwed: totalOwedByUser[uid] || 0,
    netBalance: Math.round(balances[uid] * 100) / 100, // +ve = gets back, -ve = owes
  }));

  // Calculate settlement transactions (Greedy debt simplification)
  const debtors = [];
  const creditors = [];

  Object.entries(balances).forEach(([uid, balance]) => {
    const rounded = Math.round(balance * 100) / 100;
    if (rounded < -0.5) {
      debtors.push({ userId: uid, name: userMap[uid] || 'Traveler', amount: -rounded });
    } else if (rounded > 0.5) {
      creditors.push({ userId: uid, name: userMap[uid] || 'Traveler', amount: rounded });
    }
  });

  debtors.sort((a, b) => b.amount - a.amount);
  creditors.sort((a, b) => b.amount - a.amount);

  const settlements = [];
  let dIdx = 0;
  let cIdx = 0;

  while (dIdx < debtors.length && cIdx < creditors.length) {
    const debtor = debtors[dIdx];
    const creditor = creditors[cIdx];
    const settledAmount = Math.min(debtor.amount, creditor.amount);

    if (settledAmount > 0.5) {
      settlements.push({
        fromUserId: debtor.userId,
        fromName: debtor.name,
        toUserId: creditor.userId,
        toName: creditor.name,
        amount: Math.round(settledAmount),
      });
    }

    debtor.amount -= settledAmount;
    creditor.amount -= settledAmount;

    if (debtor.amount <= 0.5) dIdx++;
    if (creditor.amount <= 0.5) cIdx++;
  }

  return {
    totalSharedSpent,
    memberSummaries,
    settlements,
  };
}

/**
 * Backward compatibility: keep calculateTripBudget for existing callers
 */
export function calculateTripBudget(params) {
  const summary = calculateBudgetSummary({
    totalPlannedBudget: params?.tripBudget,
    travelDays: params?.travelDays,
    travelersCount: params?.travelersCount,
    activities: params?.activities,
    expenses: params?.expenses,
  });

  const hasExpenses = Array.isArray(params?.expenses) && params.expenses.length > 0;
  const remaining = hasExpenses
    ? summary.remainingBudget
    : summary.plannedBudget - summary.totalEstimatedSpend;
  const burn = hasExpenses
    ? summary.usagePercentage
    : (summary.plannedBudget > 0 ? Math.min(100, Math.round((summary.totalEstimatedSpend / summary.plannedBudget) * 100)) : 0);

  let status = 'healthy';
  const warnings = [...(summary.alerts || [])];
  if (summary.plannedBudget > 0) {
    const spendToCheck = hasExpenses ? summary.totalActualSpend : summary.totalEstimatedSpend;
    if (spendToCheck > summary.plannedBudget) {
      status = 'over_budget';
      if (!warnings.some((w) => w.id === 'warn-exceeded')) {
        warnings.push({
          id: 'warn-exceeded',
          type: 'danger',
          title: 'Budget Exceeded',
          message: `Your planned activities exceed your budget by ${formatINR(spendToCheck - summary.plannedBudget)}.`,
        });
      }
    } else if (burn >= 85) {
      status = 'caution';
    }
  }

  return {
    totalBudget: summary.plannedBudget,
    totalEstimatedSpend: summary.totalEstimatedSpend,
    dailyBudget: summary.dailyPlannedAllowance,
    dailyAverageSpend: summary.dailyActualSpend,
    perPersonBudget: summary.perPersonActualSpend,
    remainingBudget: remaining,
    burnPercentage: burn,
    status,
    warnings,
    breakdown: summary.actualBreakdown,
  };
}

/**
 * Suggest lower-cost or free alternative places in the same destination and category
 */
export function findBudgetAlternatives(place, customPlacesPool = null) {
  if (!place) return [];
  const pool = customPlacesPool || PLACES_DATA;
  const currentCost = Number(place.min_price || place.estimated_cost || 0);
  const destNorm = (place.destination || '').toLowerCase();
  const catNorm = (place.category || '').toLowerCase();

  return pool
    .filter((p) => {
      if (p.id === place.id) return false;
      const pDest = (p.destination || '').toLowerCase();
      const pCat = (p.category || '').toLowerCase();
      const pCost = Number(p.min_price || 0);

      const sameDest = pDest.includes(destNorm) || destNorm.includes(pDest);
      const sameCat = pCat === catNorm || (p.categoryIds || []).includes(catNorm);
      const lowerCost = pCost < currentCost;
      return sameDest && sameCat && lowerCost;
    })
    .sort((a, b) => (a.min_price || 0) - (b.min_price || 0))
    .slice(0, 3);
}

/**
 * Filter places by min and max budget thresholds
 */
export function filterPlacesByBudget(places, minBudget = 0, maxBudget = Infinity) {
  if (!Array.isArray(places)) return [];
  return places.filter((p) => {
    const min = p.min_price !== undefined ? p.min_price : 0;
    const max = p.max_price !== undefined ? p.max_price : min;
    return max >= minBudget && min <= maxBudget;
  });
}
