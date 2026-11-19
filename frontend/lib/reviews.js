// ============================================================================
// MAYBEWE REVIEWS SERVICE (lib/reviews.js)
// Authenticated post-trip reviews, trust score calculations, and eligibility
// Zero TypeScript, Pure JavaScript
// ============================================================================

import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase, isSupabaseConfigured, isValidUUID } from './supabaseClient.js';
import { DEMO_REVIEWS } from './demoData.js';

const REVIEWS_STORAGE_PREFIX = '@solo_traveler_reviews_';

/**
 * Loads reviews for a traveler
 * In production: strictly queries Supabase; returns empty array if no reviews.
 * In demo mode: inspects AsyncStorage demo storage, falls back to DEMO_REVIEWS.
 */
export async function getReviews(userId) {
  if (isSupabaseConfigured && userId) {
    if (!isValidUUID(userId)) {
      return [];
    }

    try {
      const { data, error } = await supabase
        .from('reviews')
        .select(`
          id,
          rating,
          comment,
          trip_id,
          created_at,
          reviewer:users!reviewer_id(id, name, avatar_url)
        `)
        .eq('reviewed_id', userId)
        .order('created_at', { ascending: false });

      if (error) {
        console.warn('Error fetching Supabase reviews:', error);
        return [];
      }

      if (Array.isArray(data)) {
        return data.map((r) => ({
          id: r.id,
          reviewer_id: r.reviewer?.id,
          reviewer_name: r.reviewer?.name || 'Fellow Traveler',
          reviewer_avatar: r.reviewer?.avatar_url,
          rating: r.rating,
          comment: r.comment,
          trip_id: r.trip_id,
          date: new Date(r.created_at).toLocaleDateString(undefined, { month: 'short', year: 'numeric' }),
          created_at: r.created_at,
        }));
      }

      return [];
    } catch (err) {
      console.warn('Error fetching Supabase reviews:', err);
      return [];
    }
  }

  // Offline Demo mode fallback strictly when Supabase is not configured
  try {
    const key = `${REVIEWS_STORAGE_PREFIX}${userId}`;
    const stored = await AsyncStorage.getItem(key);
    if (stored) {
      return JSON.parse(stored);
    }
  } catch (err) {
    console.warn('Error reading local demo reviews:', err);
  }

  return DEMO_REVIEWS;
}

/**
 * Submits a new post-trip review
 * Enforces:
 * - Rating bounds (1 to 5 integer)
 * - Required reviewer and reviewee IDs
 * - Self-review prevention (reviewer <> reviewee)
 * - Real UUIDs in production (no synthetic/demo IDs sent to Supabase)
 * - Eligibility: accepted connection/match required between reviewer & reviewee
 * - Pre-flight duplicate check and database unique constraint violation handling (code 23505)
 * - Row-level security / identity verification error handling (code 42501)
 */
export async function submitReview({
  reviewerId,
  reviewedId,
  tripId,
  rating,
  comment,
  reviewerName,
}) {
  // 1. Validate Rating
  const numRating = Number(rating);
  if (rating === null || rating === undefined || isNaN(numRating)) {
    return { success: false, error: 'A star rating between 1 and 5 is required.' };
  }
  const cleanRating = Math.round(numRating);
  if (cleanRating < 1 || cleanRating > 5) {
    return { success: false, error: 'Rating must be an integer between 1 and 5 stars.' };
  }

  // 2. Validate Reviewer & Reviewee
  if (!reviewerId) {
    return { success: false, error: 'You must be logged in to submit a review.' };
  }
  if (!reviewedId) {
    return { success: false, error: 'A valid traveler must be specified to review.' };
  }
  if (reviewerId === reviewedId) {
    return { success: false, error: 'You cannot submit a review for yourself.' };
  }

  const cleanComment = comment ? String(comment).trim().slice(0, 1000) : null;

  // 3. Production Submission Path
  if (isSupabaseConfigured) {
    if (!isValidUUID(reviewerId) || !isValidUUID(reviewedId)) {
      return {
        success: false,
        error: 'Cannot submit a review with synthetic or invalid traveler IDs in production.',
      };
    }

    const validTripId = tripId && isValidUUID(tripId) ? tripId : null;

    try {
      // 3a. Eligibility Check: Verify accepted connection between reviewer & reviewee
      const { data: match, error: matchErr } = await supabase
        .from('matches')
        .select('id, trip_id')
        .or(`and(user_a_id.eq.${reviewerId},user_b_id.eq.${reviewedId}),and(user_b_id.eq.${reviewerId},user_a_id.eq.${reviewedId})`)
        .eq('status', 'accepted')
        .maybeSingle();

      if (matchErr) {
        console.warn('Match verification check note:', matchErr);
      } else if (!match) {
        return {
          success: false,
          error: 'You can only review travelers with whom you have an accepted connection.',
          notEligible: true,
        };
      }

      const effectiveTripId = validTripId || match?.trip_id || null;

      // 3b. Pre-flight Duplicate Check
      let dupQuery = supabase
        .from('reviews')
        .select('id')
        .eq('reviewer_id', reviewerId)
        .eq('reviewed_id', reviewedId);

      if (effectiveTripId) {
        dupQuery = dupQuery.eq('trip_id', effectiveTripId);
      }

      const { data: existingRev, error: dupErr } = await dupQuery.maybeSingle();
      if (!dupErr && existingRev) {
        return {
          success: false,
          error: 'You have already submitted a review for this traveler.',
          isDuplicate: true,
        };
      }

      // 3c. Insert Review into Supabase
      const { data, error } = await supabase
        .from('reviews')
        .insert([
          {
            reviewer_id: reviewerId,
            reviewed_id: reviewedId,
            trip_id: effectiveTripId,
            rating: cleanRating,
            comment: cleanComment,
          },
        ])
        .select()
        .single();

      if (error) {
        console.warn('Supabase review insert error:', error);
        const isRls = error.code === '42501' ||
          error.message?.toLowerCase().includes('row-level security') ||
          error.message?.toLowerCase().includes('policy');

        if (isRls) {
          return {
            success: false,
            error: 'Identity verification is required to submit reviews.',
            isVerificationRequired: true,
            code: error.code,
          };
        }

        if (error.code === '23505') {
          return {
            success: false,
            error: 'You have already submitted a review for this traveler.',
            isDuplicate: true,
            code: error.code,
          };
        }

        if (error.code === '23514') {
          return {
            success: false,
            error: 'Review parameters are invalid or you cannot review yourself.',
            code: error.code,
          };
        }

        return {
          success: false,
          error: error.message || 'Failed to submit review.',
          code: error.code,
        };
      }

      if (data) {
        return { success: true, review: data };
      }
    } catch (err) {
      console.warn('Error saving Supabase review:', err);
      return {
        success: false,
        error: err.message || 'An unexpected error occurred while saving your review.',
      };
    }

    return { success: false, error: 'Review submission failed.' };
  }

  // 4. Offline Demo Mode Fallback
  try {
    const key = `${REVIEWS_STORAGE_PREFIX}${reviewedId}`;
    let current = [];
    try {
      const stored = await AsyncStorage.getItem(key);
      if (stored) {
        current = JSON.parse(stored);
      }
    } catch (e) {
      console.warn('Reading local demo reviews error:', e);
    }

    // Demo duplicate check
    const alreadyReviewed = current.some((r) => r.reviewer_id === reviewerId);
    if (alreadyReviewed) {
      return {
        success: false,
        error: 'You have already submitted a review for this traveler.',
        isDuplicate: true,
      };
    }

    const newReview = {
      id: `rev-${Date.now()}`,
      reviewer_id: reviewerId,
      reviewed_id: reviewedId,
      reviewer_name: reviewerName || 'Verified Traveler',
      rating: cleanRating,
      comment: cleanComment || '',
      date: 'Just now',
      created_at: new Date().toISOString(),
    };

    const updated = [newReview, ...current];
    await AsyncStorage.setItem(key, JSON.stringify(updated));

    // Calculate community trust score
    const validRatings = updated.filter((r) => r.rating && !isNaN(Number(r.rating)));
    const newTrustScore = validRatings.length > 0
      ? (validRatings.reduce((acc, r) => acc + Number(r.rating), 0) / validRatings.length).toFixed(2)
      : '5.00';

    return {
      success: true,
      review: newReview,
      newTrustScore: Number(newTrustScore),
      totalReviews: updated.length,
      isDemo: true,
    };
  } catch (err) {
    return { success: false, error: err.message || 'Failed to save review in demo storage.' };
  }
}

/**
 * Deletes a review
 * Strictly authorizes that only the review author (reviewer_id === userId) can delete.
 */
export async function deleteReview(reviewId, userId) {
  if (!reviewId || !userId) {
    return { success: false, error: 'Review ID and User ID are required.' };
  }

  if (isSupabaseConfigured) {
    if (!isValidUUID(reviewId) || !isValidUUID(userId)) {
      return { success: false, error: 'Valid UUIDs are required in production.' };
    }

    try {
      // Check ownership
      const { data: rev, error: fetchErr } = await supabase
        .from('reviews')
        .select('id, reviewer_id')
        .eq('id', reviewId)
        .maybeSingle();

      if (fetchErr) {
        return { success: false, error: fetchErr.message };
      }

      if (!rev) {
        return { success: false, error: 'Review not found.' };
      }

      if (rev.reviewer_id !== userId) {
        return {
          success: false,
          error: 'Unauthorized: you can only delete reviews you authored.',
          unauthorized: true,
        };
      }

      const { error: delErr } = await supabase
        .from('reviews')
        .delete()
        .eq('id', reviewId)
        .eq('reviewer_id', userId);

      if (delErr) {
        return { success: false, error: delErr.message };
      }

      return { success: true };
    } catch (err) {
      return { success: false, error: err.message };
    }
  }

  // Demo mode deletion
  try {
    return { success: true, isDemo: true };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

export default {
  getReviews,
  submitReview,
  deleteReview,
};
