import AsyncStorage from './safeStorage.js';
import { supabase, isSupabaseConfigured, isValidUUID } from './supabaseClient.js';
import { getPlaceById } from './places.js';
import { logNotificationEvent } from './notifications.js';
import { uploadMedia, isLocalMediaUri, CANONICAL_BUCKETS } from './storage.js';

export const POSTS_STORAGE_KEY = '@maybewe_travel_posts_v1';
export const POST_LIKES_STORAGE_KEY = '@maybewe_post_likes_v1';
export const POST_SAVES_STORAGE_KEY = '@maybewe_post_saves_v1';
export const POST_LOCATIONS_STORAGE_KEY = '@maybewe_post_locations_v1';
export const POST_COMMENTS_STORAGE_KEY = '@maybewe_post_comments_v1';

export const HAMPI_FALLBACK_URL =
  'https://images.unsplash.com/photo-1590050752117-238cb0fb12b1?w=1000&auto=format&fit=crop&q=80';
export const JAIPUR_FALLBACK_URL =
  'https://images.unsplash.com/photo-1477587458883-47145ed94245?w=1000&auto=format&fit=crop&q=80';

export function sanitizePostMediaUrl(url) {
  if (!url || typeof url !== 'string') return HAMPI_FALLBACK_URL;
  if (url.includes('1600100397608')) return HAMPI_FALLBACK_URL;
  if (url.includes('1603262110263')) return JAIPUR_FALLBACK_URL;
  return url;
}

/**
 * Robust media URL and type extractor supporting all Supabase / local post formats:
 * - post.media = [{ media_url: '...' }]
 * - post.media = ['https://...']
 * - post.media_urls = ['https://...']
 * - post.media_url = 'https://...'
 * - post.image_url / post.photo_url / post.url
 */
export function getPostMediaList(post) {
  if (!post) return [];

  const rawItems = [];
  if (Array.isArray(post.media) && post.media.length > 0) {
    rawItems.push(...post.media);
  } else if (Array.isArray(post.media_urls) && post.media_urls.length > 0) {
    rawItems.push(...post.media_urls);
  } else if (Array.isArray(post.mediaUrls) && post.mediaUrls.length > 0) {
    rawItems.push(...post.mediaUrls);
  }

  if (rawItems.length === 0) {
    if (post.media_url) rawItems.push(post.media_url);
    else if (post.image_url) rawItems.push(post.image_url);
    else if (post.photo_url) rawItems.push(post.photo_url);
    else if (post.url) rawItems.push(post.url);
  }

  return rawItems
    .map((item, idx) => {
      let url = null;
      let type = 'image';
      let caption = '';

      if (typeof item === 'string') {
        url = item.trim();
      } else if (typeof item === 'object' && item !== null) {
        url = (item.media_url || item.url || item.uri || item.image_url || '')?.trim() || null;
        caption = item.caption || '';
        type = item.media_type || item.type || (url && url.toLowerCase().match(/\.(mp4|mov|webm)(\?.*)?$/i) ? 'video' : 'image');
      }

      if (!url) return null;

      const isVideo = type === 'video' || Boolean(url.toLowerCase().match(/\.(mp4|mov|webm)(\?.*)?$/i));

      return {
        id: item?.id || `media-${idx}`,
        url,
        type: isVideo ? 'video' : 'image',
        caption,
      };
    })
    .filter(Boolean);
}

export function healPost(post) {
  if (!post) return post;
  const mediaList = Array.isArray(post.media) && post.media.length > 0 ? post.media : null;

  if (!mediaList) {
    return {
      ...post,
      media: [
        {
          id: `media-${post.id}-0`,
          media_url: HAMPI_FALLBACK_URL,
          caption: post.destination || 'Travel moment',
          display_order: 0,
        },
      ],
    };
  }

  const healedMedia = mediaList.map((m) => {
    const cleanUrl = sanitizePostMediaUrl(m.media_url);
    if (cleanUrl !== m.media_url) {
      return { ...m, media_url: cleanUrl };
    }
    return m;
  });

  return {
    ...post,
    media: healedMedia,
  };
}

// Seed editorial travel stories with authentic Indian photography
const DEMO_POSTS = [
  {
    id: 'post-hampi-sunset',
    user_id: 'user-demo-priya',
    user_name: 'Priya Sharma',
    user_avatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=500&auto=format&fit=crop&q=80',
    user_location: 'Bengaluru, India',
    content: 'Sunset over the Matanga Hill boulders. The temple bells echoed down the Tungabhadra river just as the dusk light turned pure ochre.',
    destination: 'Hampi',
    place_id: null,
    trip_id: null,
    like_count: 42,
    save_count: 14,
    created_at: new Date(Date.now() - 86400000 * 3).toISOString(),
    media: [
      {
        id: 'media-hampi-1',
        media_url: 'https://images.unsplash.com/photo-1590050752117-238cb0fb12b1?w=1000&auto=format&fit=crop&q=80',
        caption: 'Golden hour at the monolithic boulders',
        display_order: 0,
      },
    ],
  },
  {
    id: 'post-goa-thalassa',
    user_id: 'user-demo-arjun',
    user_name: 'Arjun Mehta',
    user_avatar: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=500&auto=format&fit=crop&q=80',
    user_location: 'Mumbai, India',
    content: 'Assagao and Siolim evenings have a cadence you can never replicate in the city. Grilled kingfish, local poee, and cold drinks overlooking the cliff edge.',
    destination: 'Goa',
    place_id: 'goa-thalassa',
    trip_id: null,
    like_count: 88,
    save_count: 29,
    created_at: new Date(Date.now() - 86400000 * 5).toISOString(),
    media: [
      {
        id: 'media-thalassa-1',
        media_url: 'https://images.unsplash.com/photo-1512343879784-a960bf40e7f2?w=1000&auto=format&fit=crop&q=80',
        caption: 'Cliffside sunset at Siolim',
        display_order: 0,
      },
      {
        id: 'media-thalassa-2',
        media_url: 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?w=1000&auto=format&fit=crop&q=80',
        caption: 'Waves crashing against Vagator shore',
        display_order: 1,
      },
    ],
  },
  {
    id: 'post-jaipur-hawa-mahal',
    user_id: 'user-demo-priya',
    user_name: 'Priya Sharma',
    user_avatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=500&auto=format&fit=crop&q=80',
    user_location: 'Bengaluru, India',
    content: 'Woke up at 6 AM to see the honeycombed pink sandstone of Hawa Mahal before the bazaar wakes up. The quietest 30 minutes in the Pink City.',
    destination: 'Jaipur',
    place_id: 'jaipur-hawa-mahal',
    trip_id: null,
    like_count: 65,
    save_count: 22,
    created_at: new Date(Date.now() - 86400000 * 7).toISOString(),
    media: [
      {
        id: 'media-hawa-1',
        media_url: 'https://images.unsplash.com/photo-1477587458883-47145ed94245?w=1000&auto=format&fit=crop&q=80',
        caption: 'Sunrise light on the 953 jharokhas',
        display_order: 0,
      },
    ],
  },
  {
    id: 'post-udaipur-lake',
    user_id: 'user-demo-rohan',
    user_name: 'Rohan Verma',
    user_avatar: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=500&auto=format&fit=crop&q=80',
    user_location: 'Delhi, India',
    content: 'Lake Pichola at twilight. The white marble palaces appear to float on liquid obsidian. Drinking ginger chai at Ambrai Ghat.',
    destination: 'Udaipur',
    place_id: 'udaipur-lake-palace',
    trip_id: null,
    like_count: 112,
    save_count: 45,
    created_at: new Date(Date.now() - 86400000 * 10).toISOString(),
    media: [
      {
        id: 'media-udaipur-1',
        media_url: 'https://images.unsplash.com/photo-1599661046289-e31897846e41?w=1000&auto=format&fit=crop&q=80',
        caption: 'The reflection of Lake Palace',
        display_order: 0,
      },
    ],
  },
  {
    id: 'post-kerala-backwaters',
    user_id: 'user-demo-priya',
    user_name: 'Priya Sharma',
    user_avatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=500&auto=format&fit=crop&q=80',
    user_location: 'Bengaluru, India',
    content: 'Drifting down the palm-lined canals of Alleppey. The only sounds are kingfishers diving into the lagoons and coconut palms swaying in the sea breeze.',
    destination: 'Kerala',
    place_id: 'kerala-backwaters-houseboat',
    trip_id: null,
    like_count: 94,
    save_count: 38,
    created_at: new Date(Date.now() - 86400000 * 12).toISOString(),
    media: [
      {
        id: 'media-kerala-1',
        media_url: 'https://images.unsplash.com/photo-1602216056096-3b40cc0c9944?w=1000&auto=format&fit=crop&q=80',
        caption: 'Morning mist on the Alleppey canals',
        display_order: 0,
      },
    ],
  },
];

/**
 * Fetch all travel posts
 * Supports filtering by destination, placeId, or userId
 */
export async function fetchPosts({ destination, placeId, userId, currentUserId } = {}) {
  let posts = [];

  try {
    if (isSupabaseConfigured) {
      let query = supabase
        .from('posts')
        .select(`
          id,
          user_id,
          content,
          destination,
          place_id,
          trip_id,
          like_count,
          save_count,
          visibility,
          created_at,
          user:users(id, name, avatar_url),
          media:post_media(id, media_url, caption, display_order)
        `)
        .order('created_at', { ascending: false });

      if (destination) query = query.ilike('destination', `%${destination}%`);
      if (placeId) query = query.eq('place_id', placeId);
      if (userId) query = query.eq('user_id', userId);

      const { data, error } = await query;
      if (!error && Array.isArray(data)) {
        posts = data.map((p) => ({
          ...p,
          user_name: p.user?.name || 'Traveler',
          user_avatar: p.user?.avatar_url || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=500&auto=format&fit=crop&q=80',
          user_location: p.user?.city || p.destination || 'India',
        }));

        // Reconcile exact like counts and status from post_likes table
        try {
          const postIds = posts.map((p) => p.id).filter(Boolean);
          if (postIds.length > 0) {
            const { data: dbLikes, error: likesErr } = await supabase
              .from('post_likes')
              .select('post_id, user_id')
              .in('post_id', postIds);

            if (!likesErr && Array.isArray(dbLikes)) {
              const effectiveUid = currentUserId || userId;
              const countsMap = {};
              const userLikesMap = {};

              dbLikes.forEach((l) => {
                countsMap[l.post_id] = (countsMap[l.post_id] || 0) + 1;
                if (effectiveUid && l.user_id === effectiveUid) {
                  userLikesMap[l.post_id] = true;
                }
              });

              // Heal post like counts so stale or corrupted counts are accurately fixed
              posts = posts.map((p) => ({
                ...p,
                like_count: countsMap[p.id] !== undefined ? countsMap[p.id] : 0,
                is_liked: effectiveUid ? Boolean(userLikesMap[p.id]) : Boolean(p.is_liked),
              }));

              // Sync to AsyncStorage
              if (effectiveUid) {
                try {
                  const rawLikes = await AsyncStorage.getItem(POST_LIKES_STORAGE_KEY);
                  const likesStorage = rawLikes ? JSON.parse(rawLikes) : {};
                  postIds.forEach((pid) => {
                    const key = `${pid}_${effectiveUid}`;
                    if (userLikesMap[pid]) {
                      likesStorage[key] = true;
                    } else {
                      delete likesStorage[key];
                    }
                  });
                  await AsyncStorage.setItem(POST_LIKES_STORAGE_KEY, JSON.stringify(likesStorage));
                } catch {}
              }
            }
          }
        } catch (reconcileErr) {
          console.warn('Like reconciliation error in fetchPosts:', reconcileErr);
        }
      }
    }
  } catch (err) {
    console.warn('Supabase fetchPosts failed, falling back to local storage:', err);
  }

  if (posts.length === 0) {
    try {
      const raw = await AsyncStorage.getItem(POSTS_STORAGE_KEY);
      if (raw) {
        posts = JSON.parse(raw);
        let cacheUpdated = false;
        posts = posts.map((p) => {
          const healed = healPost(p);
          if (JSON.stringify(healed.media) !== JSON.stringify(p.media)) {
            cacheUpdated = true;
          }
          return healed;
        });
        if (cacheUpdated) {
          AsyncStorage.setItem(POSTS_STORAGE_KEY, JSON.stringify(posts)).catch(() => {});
        }
      } else {
        posts = DEMO_POSTS.map(healPost);
        await AsyncStorage.setItem(POSTS_STORAGE_KEY, JSON.stringify(posts));
      }
    } catch {
      posts = DEMO_POSTS.map(healPost);
    }
  } else {
    posts = posts.map(healPost);
  }

  // Client-side filtering
  if (destination) {
    const destNorm = destination.toLowerCase().trim();
    posts = posts.filter((p) => (p.destination || '').toLowerCase().includes(destNorm));
  }
  if (placeId) {
    posts = posts.filter((p) => p.place_id === placeId);
  }
  if (userId) {
    posts = posts.filter((p) => p.user_id === userId);
  }

  // Enrich posts with structured location metadata and comments count
  try {
    const rawLocs = await AsyncStorage.getItem(POST_LOCATIONS_STORAGE_KEY);
    const locsMap = rawLocs ? JSON.parse(rawLocs) : {};
    posts = posts.map((p) => {
      const loc = locsMap[p.id] || p.location_data;
      if (loc) {
        return {
          ...p,
          latitude: p.latitude || loc.latitude,
          longitude: p.longitude || loc.longitude,
          address: p.address || loc.address,
          location_data: loc,
        };
      }
      return p;
    });
  } catch {}

  // Enrich posts with like and save status for current user
  try {
    const rawLikes = await AsyncStorage.getItem(POST_LIKES_STORAGE_KEY);
    const likesMap = rawLikes ? JSON.parse(rawLikes) : {};
    const rawSaves = await AsyncStorage.getItem(POST_SAVES_STORAGE_KEY);
    const savesMap = rawSaves ? JSON.parse(rawSaves) : {};

    const effectiveUid = currentUserId || userId;
    posts = posts.map((p) => {
      const isLiked = effectiveUid ? Boolean(likesMap[`${p.id}_${effectiveUid}`]) : Boolean(p.is_liked);
      const isSaved = effectiveUid ? Boolean(savesMap[`${p.id}_${effectiveUid}`]) : Boolean(p.is_saved);
      return {
        ...p,
        is_liked: isLiked,
        is_saved: isSaved,
        like_count: typeof p.like_count === 'number' ? p.like_count : 0,
        save_count: typeof p.save_count === 'number' ? p.save_count : 0,
      };
    });
  } catch {}

  // Enrich posts with genuine comment count
  try {
    const rawComments = await AsyncStorage.getItem(POST_COMMENTS_STORAGE_KEY);
    const commentsMap = rawComments ? JSON.parse(rawComments) : {};
    posts = posts.map((p) => {
      const localComments = commentsMap[p.id] || [];
      const count = typeof p.comment_count === 'number' && p.comment_count > 0
        ? p.comment_count
        : localComments.length;
      return {
        ...p,
        comment_count: count,
      };
    });
  } catch {}

  return posts;
}

/**
 * Fetch strictly genuine travel posts for a user profile (excludes stories)
 */
export async function fetchUserPosts(userId, currentUserId = null) {
  if (!userId) return [];
  const effectiveCurrentUserId = currentUserId || userId;
  const posts = await fetchPosts({ userId, currentUserId: effectiveCurrentUserId });
  return (posts || []).filter((p) => {
    if (!p) return false;
    if (p.user_id !== userId) return false;
    if (p.is_story === true || p.post_type === 'story' || p.type === 'story') {
      return false;
    }
    const txt = (p.content || p.caption || '').trim();
    if (txt === 'Shared a travel story') {
      return false;
    }
    return true;
  });
}

/**
 * Fetch posts tagged with a specific place
 * Used in Place Discovery for "Travel moments from this place"
 */
export async function fetchPlaceTravelMoments(placeId) {
  if (!placeId) return [];
  const allPosts = await fetchPosts();
  return allPosts.filter((p) => p.place_id === placeId);
}

/**
 * Create a new travel post
 */
export async function createPost(postData, authorId = null) {
  const {
    userId,
    userName = 'Traveler',
    userAvatar = null,
    userLocation = 'India',
    content,
    caption,
    destination,
    placeId = null,
    place_id = null,
    tripId = null,
    trip_id = null,
    mediaUrls = [],
    media_urls = [],
    visibility = 'public',
  } = (postData || {});

  const finalContent = content || caption || postData?.content || postData?.caption;
  if (!finalContent || !finalContent.trim()) {
    throw new Error('Please write a caption or story for your post.');
  }

  const finalMedia = (mediaUrls?.length > 0 ? mediaUrls : media_urls) || [];
  if (!finalMedia || finalMedia.length === 0) {
    throw new Error('Please add at least one travel photo.');
  }

  const finalUserId = (userId && isValidUUID(userId) ? userId : null) ||
    (postData?.user_id && isValidUUID(postData.user_id) ? postData.user_id : null) ||
    (authorId && isValidUUID(authorId) ? authorId : null) ||
    userId ||
    postData?.user_id ||
    authorId ||
    null;
  const finalPlaceId = placeId || place_id || postData?.place_id || null;
  const finalTripId = tripId || trip_id || postData?.trip_id || null;
  const finalDest = destination || postData?.destination || 'India';
  const postLat = postData?.latitude || postData?.location_data?.latitude || null;
  const postLng = postData?.longitude || postData?.location_data?.longitude || null;
  const postAddress = postData?.address || postData?.location_data?.address || null;
  const locationData = postData?.location_data || (postLat && postLng ? {
    name: finalDest,
    address: postAddress,
    latitude: Number(postLat),
    longitude: Number(postLng),
    place_id: finalPlaceId,
  } : null);

  const postId = `post-${Date.now()}`;
  const now = new Date().toISOString();

  const formattedMedia = finalMedia.map((url, idx) => ({
    id: `media-${Date.now()}-${idx}`,
    media_url: typeof url === 'object' && url !== null ? (url.uri || url.url) : url,
    caption: '',
    display_order: idx,
  }));

  const newPost = {
    id: postId,
    user_id: finalUserId,
    user_name: userName,
    user_avatar: userAvatar || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=500&auto=format&fit=crop&q=80',
    user_location: userLocation,
    content: finalContent.trim(),
    caption: finalContent.trim(),
    destination: finalDest,
    place_id: finalPlaceId,
    trip_id: finalTripId,
    like_count: 0,
    save_count: 0,
    comments_count: 0,
    visibility,
    created_at: now,
    media: formattedMedia,
    is_story: false,
    post_type: 'post',
    latitude: postLat ? Number(postLat) : null,
    longitude: postLng ? Number(postLng) : null,
    address: postAddress || null,
    location_data: locationData,
  };

  // If Supabase is connected, write to server first
  if (isSupabaseConfigured && isValidUUID(finalUserId)) {
    try {
      // 1. Upload local media to 'post-media' bucket pre-flight to prevent broken post references
      const resolvedMediaUrls = [];
      for (let i = 0; i < finalMedia.length; i++) {
        const item = finalMedia[i];
        if (isLocalMediaUri(item)) {
          const rawUri = typeof item === 'object' && item !== null ? (item.uri || item.url) : item;
          const itemMime = typeof item === 'object' && item !== null ? (item.mimeType || item.contentType || item.type) : null;
          const itemSize = typeof item === 'object' && item !== null ? (item.fileSize || item.size) : null;
          const itemName = typeof item === 'object' && item !== null ? (item.fileName || item.name) : null;

          const uploadRes = await uploadMedia({
            uri: rawUri,
            bucket: CANONICAL_BUCKETS.POST_MEDIA,
            userId: finalUserId,
            prefix: 'post',
            contentType: itemMime,
            fileSize: itemSize,
            fileName: itemName,
          });
          if (!uploadRes.success) {
            throw new Error(`Failed to upload post photo: ${uploadRes.error}`);
          }
          resolvedMediaUrls.push(uploadRes.url);
        } else {
          const rawUrl = typeof item === 'object' && item !== null ? (item.uri || item.url) : item;
          resolvedMediaUrls.push(rawUrl);
        }
      }

      const { data: dbPost, error } = await supabase
        .from('posts')
        .insert([
          {
            user_id: finalUserId,
            content: finalContent.trim(),
            destination: finalDest || null,
            place_id: finalPlaceId,
            trip_id: finalTripId,
            visibility,
          },
        ])
        .select()
        .single();

      if (error) {
        console.warn('Supabase createPost error:', error);
        const isRls = error.code === '42501' ||
          error.message?.toLowerCase().includes('row-level security') ||
          error.message?.toLowerCase().includes('policy');
        const errObj = new Error(
          isRls
            ? 'Identity verification is required to publish travel stories.'
            : (error.message || 'Failed to create post.')
        );
        errObj.isVerificationRequired = isRls;
        errObj.code = error.code;
        errObj.success = false;
        throw errObj;
      }

      if (dbPost) {
        newPost.id = dbPost.id;
        newPost.media = resolvedMediaUrls.map((url, idx) => ({
          id: `media-${Date.now()}-${idx}`,
          media_url: url,
          caption: '',
          display_order: idx,
        }));
        for (let i = 0; i < resolvedMediaUrls.length; i++) {
          try {
            await supabase.from('post_media').insert([
              {
                post_id: dbPost.id,
                media_url: resolvedMediaUrls[i],
                display_order: i,
              },
            ]);
          } catch (mErr) {
            console.warn('Error inserting post media:', mErr);
          }
        }

        // Cache location metadata locally so coordinates survive reopening
        if (locationData || (postLat && postLng)) {
          try {
            const rawLocs = await AsyncStorage.getItem(POST_LOCATIONS_STORAGE_KEY);
            const locsMap = rawLocs ? JSON.parse(rawLocs) : {};
            locsMap[newPost.id] = {
              name: finalDest,
              address: postAddress,
              latitude: Number(postLat),
              longitude: Number(postLng),
              place_id: finalPlaceId,
            };
            await AsyncStorage.setItem(POST_LOCATIONS_STORAGE_KEY, JSON.stringify(locsMap));
          } catch {}
        }

        // Cache locally only after Supabase confirms write
        try {
          const currentPosts = await fetchPosts();
          const updated = [newPost, ...currentPosts];
          await AsyncStorage.setItem(POSTS_STORAGE_KEY, JSON.stringify(updated));
        } catch {}

        return { ...newPost, success: true };
      }
    } catch (e) {
      if (e.isVerificationRequired || e.code === '42501' || e.success === false) {
        throw e;
      }
      console.warn('Error creating post in Supabase:', e);
      throw e;
    }
  }

  // Fallback cache location metadata
  if (locationData || (postLat && postLng)) {
    try {
      const rawLocs = await AsyncStorage.getItem(POST_LOCATIONS_STORAGE_KEY);
      const locsMap = rawLocs ? JSON.parse(rawLocs) : {};
      locsMap[newPost.id] = {
        name: finalDest,
        address: postAddress,
        latitude: Number(postLat),
        longitude: Number(postLng),
        place_id: finalPlaceId,
      };
      await AsyncStorage.setItem(POST_LOCATIONS_STORAGE_KEY, JSON.stringify(locsMap));
    } catch {}
  }

  // Demo fallback — strictly when Supabase is NOT configured
  const currentPosts = await fetchPosts();
  const updated = [newPost, ...currentPosts];
  await AsyncStorage.setItem(POSTS_STORAGE_KEY, JSON.stringify(updated));

  return { ...newPost, success: true, isDemo: true };
}

/**
 * Edit an existing post (Only owner may edit)
 */
export async function updatePost(postId, arg2, arg3) {
  let userId;
  let updates;
  if (typeof arg2 === 'string') {
    userId = arg2;
    updates = arg3 || {};
  } else {
    updates = arg2 || {};
    userId = arg3;
  }

  const currentPosts = await fetchPosts();
  const post = currentPosts.find((p) => p.id === postId);

  if (!post) throw new Error('Post not found.');
  if (post.user_id !== userId) {
    throw new Error('Unauthorized: You can only edit your own posts.');
  }

  const newContent = updates.content !== undefined ? updates.content : updates.caption;
  if (newContent !== undefined) {
    post.content = newContent.trim();
    post.caption = newContent.trim();
  }
  if (updates.destination !== undefined) post.destination = updates.destination;
  if (updates.place_id !== undefined || updates.placeId !== undefined) {
    post.place_id = updates.place_id || updates.placeId;
  }
  post.updated_at = new Date().toISOString();

  if (isSupabaseConfigured && userId && isValidUUID(userId)) {
    try {
      const { data, error } = await supabase
        .from('posts')
        .update({
          content: post.content,
          destination: post.destination,
          place_id: post.place_id,
        })
        .eq('id', postId)
        .eq('user_id', userId)
        .select()
        .single();

      if (error) {
        console.warn('Supabase updatePost error:', error);
        const isRls = error.code === '42501' ||
          error.message?.toLowerCase().includes('row-level security') ||
          error.message?.toLowerCase().includes('policy');
        const errObj = new Error(
          isRls
            ? 'Identity verification is required to edit posts.'
            : (error.message || 'Failed to update post.')
        );
        errObj.isVerificationRequired = isRls;
        errObj.code = error.code;
        errObj.success = false;
        throw errObj;
      }
    } catch (e) {
      if (e.isVerificationRequired || e.code === '42501' || e.success === false) {
        throw e;
      }
      console.warn('Error updating post in Supabase:', e);
      throw e;
    }
  }

  await AsyncStorage.setItem(POSTS_STORAGE_KEY, JSON.stringify(currentPosts));
  return { ...post, success: true };
}

/**
 * Delete a post (Only owner may delete)
 */
export async function deletePost(postId, userId) {
  const currentPosts = await fetchPosts();
  const post = currentPosts.find((p) => p.id === postId);

  if (!post) throw new Error('Post not found.');
  if (post.user_id !== userId) {
    throw new Error('Unauthorized: You can only delete your own posts.');
  }

  if (isSupabaseConfigured && userId && isValidUUID(userId)) {
    try {
      const { error } = await supabase
        .from('posts')
        .delete()
        .eq('id', postId)
        .eq('user_id', userId);

      if (error) {
        console.warn('Supabase deletePost error:', error);
        throw new Error(error.message || 'Failed to delete post.');
      }
    } catch (e) {
      console.warn('Error deleting post in Supabase:', e);
      throw e;
    }
  }

  const updated = currentPosts.filter((p) => p.id !== postId);
  await AsyncStorage.setItem(POSTS_STORAGE_KEY, JSON.stringify(updated));

  return { success: true, deleted_id: postId };
}

/**
 * Like or unlike a post (prevents duplicate likes and syncs to backend)
 */
export async function togglePostLike(postId, userId, likerName = 'A traveler') {
  if (!postId || !userId || userId === 'current-user' || userId === '[id]') {
    return { liked: false, likeCount: 0, success: false };
  }

  // Never send placeholder strings into UUID columns in Supabase mode
  if (isSupabaseConfigured && !isValidUUID(userId)) {
    console.warn('[Posts] togglePostLike rejected non-UUID userId in Supabase mode:', userId);
    return {
      liked: false,
      likeCount: 0,
      success: false,
      error: 'Authentication required to like posts.',
    };
  }

  let likesMap = {};
  try {
    const raw = await AsyncStorage.getItem(POST_LIKES_STORAGE_KEY);
    if (raw) likesMap = JSON.parse(raw);
  } catch {}

  const likeKey = `${postId}_${userId}`;
  const isAlreadyLiked = Boolean(likesMap[likeKey]);

  const currentPosts = await fetchPosts();
  const post = currentPosts.find((p) => p.id === postId);

  let newLikedState = false;
  let newCount = post?.like_count || 0;

  if (isAlreadyLiked) {
    delete likesMap[likeKey];
    newLikedState = false;
    newCount = Math.max(0, newCount - 1);
    if (post) {
      post.like_count = newCount;
      post.is_liked = false;
    }
  } else {
    likesMap[likeKey] = true;
    newLikedState = true;
    newCount = newCount + 1;
    if (post) {
      post.like_count = newCount;
      post.is_liked = true;
    }

    // Log notification event for post author
    if (post && post.user_id && post.user_id !== userId) {
      logNotificationEvent({
        userId: post.user_id,
        actorId: userId,
        type: 'like',
        entityId: postId,
        title: 'New Story Like',
        message: `${likerName} liked your travel story in ${post.destination || 'India'}.`,
      });
    }
  }

  await AsyncStorage.setItem(POST_LIKES_STORAGE_KEY, JSON.stringify(likesMap));
  await AsyncStorage.setItem(POSTS_STORAGE_KEY, JSON.stringify(currentPosts));

  // Sync to Supabase
  if (isSupabaseConfigured && userId && isValidUUID(userId)) {
    try {
      if (newLikedState) {
        const { error } = await supabase
          .from('post_likes')
          .insert([{ post_id: postId, user_id: userId }]);

        if (error) {
          if (error.code === '23505') {
            // Unique violation means already liked in DB; maintain liked state
            likesMap[likeKey] = true;
            await AsyncStorage.setItem(POST_LIKES_STORAGE_KEY, JSON.stringify(likesMap));
          } else {
            console.warn('Supabase togglePostLike error:', error);
            const isRls = error.code === '42501' ||
              error.message?.toLowerCase().includes('row-level security') ||
              error.message?.toLowerCase().includes('policy');
            // Revert local optimistic change on error
            delete likesMap[likeKey];
            if (post) {
              post.like_count = Math.max(0, (post.like_count || 1) - 1);
              post.is_liked = false;
            }
            await AsyncStorage.setItem(POST_LIKES_STORAGE_KEY, JSON.stringify(likesMap));
            await AsyncStorage.setItem(POSTS_STORAGE_KEY, JSON.stringify(currentPosts));
            return {
              liked: false,
              likeCount: post?.like_count || 0,
              success: false,
              isVerificationRequired: isRls,
              error: isRls ? 'Identity verification is required to like stories.' : error.message,
            };
          }
        }
      } else {
        await supabase
          .from('post_likes')
          .delete()
          .eq('post_id', postId)
          .eq('user_id', userId);
      }

      // Query exact verified like count directly from post_likes to eliminate count drift
      const { count: exactCount, error: countErr } = await supabase
        .from('post_likes')
        .select('id', { count: 'exact', head: true })
        .eq('post_id', postId);

      if (!countErr && typeof exactCount === 'number') {
        newCount = exactCount;
        if (post) {
          post.like_count = exactCount;
          post.is_liked = newLikedState;
        }
        await AsyncStorage.setItem(POSTS_STORAGE_KEY, JSON.stringify(currentPosts));
      }

      // Update post like_count in Supabase posts table
      try {
        await supabase
          .from('posts')
          .update({ like_count: newCount })
          .eq('id', postId);
      } catch {}
    } catch (e) {
      console.warn('Error toggling like in Supabase:', e);
    }
  }

  return { liked: newLikedState, likeCount: newCount, success: true };
}

/**
 * Check if user liked a post (returns boolean)
 */
export async function getPostLikeStatus(postId, userId) {
  if (!postId || !userId) return false;
  try {
    const raw = await AsyncStorage.getItem(POST_LIKES_STORAGE_KEY);
    if (raw) {
      const map = JSON.parse(raw);
      if (Boolean(map[`${postId}_${userId}`])) return true;
    }
  } catch {}

  if (isSupabaseConfigured && userId && isValidUUID(userId)) {
    try {
      const { data } = await supabase
        .from('post_likes')
        .select('id')
        .eq('post_id', postId)
        .eq('user_id', userId)
        .maybeSingle();

      if (data) {
        try {
          const raw = await AsyncStorage.getItem(POST_LIKES_STORAGE_KEY);
          const map = raw ? JSON.parse(raw) : {};
          map[`${postId}_${userId}`] = true;
          await AsyncStorage.setItem(POST_LIKES_STORAGE_KEY, JSON.stringify(map));
        } catch {}
        return true;
      }
    } catch {}
  }

  return false;
}

/**
 * Check like status and get verified count (returns { liked: boolean, likeCount: number })
 */
export async function getPostLikeDetails(postId, userId) {
  if (!postId) return { liked: false, likeCount: 0 };

  let isLiked = false;
  let count = 0;

  // 1. Check local cache
  try {
    const raw = await AsyncStorage.getItem(POST_LIKES_STORAGE_KEY);
    if (raw && userId) {
      const map = JSON.parse(raw);
      isLiked = Boolean(map[`${postId}_${userId}`]);
    }
  } catch {}

  // 2. Query Supabase if configured
  if (isSupabaseConfigured) {
    try {
      if (userId && isValidUUID(userId)) {
        const { data: likeRecord } = await supabase
          .from('post_likes')
          .select('id')
          .eq('post_id', postId)
          .eq('user_id', userId)
          .maybeSingle();

        if (likeRecord) {
          isLiked = true;
          try {
            const raw = await AsyncStorage.getItem(POST_LIKES_STORAGE_KEY);
            const map = raw ? JSON.parse(raw) : {};
            map[`${postId}_${userId}`] = true;
            await AsyncStorage.setItem(POST_LIKES_STORAGE_KEY, JSON.stringify(map));
          } catch {}
        }
      }

      const { count: dbCount, error: countErr } = await supabase
        .from('post_likes')
        .select('id', { count: 'exact', head: true })
        .eq('post_id', postId);

      if (!countErr && typeof dbCount === 'number') {
        count = dbCount;
      }
    } catch {}
  }

  if (count === 0) {
    try {
      const rawPosts = await AsyncStorage.getItem(POSTS_STORAGE_KEY);
      if (rawPosts) {
        const posts = JSON.parse(rawPosts);
        const p = posts.find((item) => item.id === postId);
        if (p && typeof p.like_count === 'number') {
          count = p.like_count;
        }
      }
    } catch {}
  }

  return { liked: isLiked, likeCount: count };
}

/**
 * Save or unsave a post to collections (prevents duplicate saves)
 */
export async function togglePostSave(postId, userId, collectionName = 'Saved') {
  if (!postId || !userId) return { saved: false, saveCount: 0 };

  let savesMap = {};
  try {
    const raw = await AsyncStorage.getItem(POST_SAVES_STORAGE_KEY);
    if (raw) savesMap = JSON.parse(raw);
  } catch {}

  const saveKey = `${postId}_${userId}`;
  const isAlreadySaved = Boolean(savesMap[saveKey]);

  const currentPosts = await fetchPosts();
  const post = currentPosts.find((p) => p.id === postId);

  let newSavedState = false;
  let newCount = post?.save_count || 0;

  if (isAlreadySaved) {
    delete savesMap[saveKey];
    newSavedState = false;
    newCount = Math.max(0, newCount - 1);
    if (post) {
      post.save_count = newCount;
      post.is_saved = false;
    }
  } else {
    savesMap[saveKey] = collectionName;
    newSavedState = true;
    newCount = newCount + 1;
    if (post) {
      post.save_count = newCount;
      post.is_saved = true;
    }
  }

  await AsyncStorage.setItem(POST_SAVES_STORAGE_KEY, JSON.stringify(savesMap));
  await AsyncStorage.setItem(POSTS_STORAGE_KEY, JSON.stringify(currentPosts));

  // Sync to Supabase
  if (isSupabaseConfigured && userId && isValidUUID(userId)) {
    try {
      if (newSavedState) {
        await supabase
          .from('post_saves')
          .insert([{ post_id: postId, user_id: userId, collection_name: collectionName }]);
      } else {
        await supabase
          .from('post_saves')
          .delete()
          .eq('post_id', postId)
          .eq('user_id', userId);
      }
    } catch (e) {
      console.warn('Error toggling save in Supabase:', e);
    }
  }

  return { saved: newSavedState, saveCount: newCount };
}

/**
 * Check if user saved a post
 */
export async function getPostSaveStatus(postId, userId) {
  if (!postId || !userId) return false;
  try {
    const raw = await AsyncStorage.getItem(POST_SAVES_STORAGE_KEY);
    if (raw) {
      const map = JSON.parse(raw);
      if (Boolean(map[`${postId}_${userId}`])) return true;
    }
  } catch {}

  if (isSupabaseConfigured && userId && isValidUUID(userId)) {
    try {
      const { data } = await supabase
        .from('post_saves')
        .select('id')
        .eq('post_id', postId)
        .eq('user_id', userId)
        .maybeSingle();
      if (data) return true;
    } catch {}
  }

  return false;
}

/**
 * Fetch all posts saved by a user
 */
export async function fetchUserSavedPosts(userId) {
  if (!userId) return [];
  try {
    const raw = await AsyncStorage.getItem(POST_SAVES_STORAGE_KEY);
    if (!raw) return [];
    const map = JSON.parse(raw);

    const savedPostIds = Object.keys(map)
      .filter((k) => k.endsWith(`_${userId}`))
      .map((k) => k.split(`_${userId}`)[0]);

    const allPosts = await fetchPosts();
    return allPosts.filter((p) => savedPostIds.includes(p.id));
  } catch {
    return [];
  }
}

/**
 * Explicit like post (prevents duplicate likes)
 */
export async function likePost(postId, userId, likerName = 'A traveler') {
  const isLiked = await getPostLikeStatus(postId, userId);
  if (isLiked) {
    return { liked: true, alreadyLiked: true };
  }
  const res = await togglePostLike(postId, userId, likerName);
  return { liked: true, likeCount: res.likeCount };
}

/**
 * Explicit unlike post
 */
export async function unlikePost(postId, userId) {
  const isLiked = await getPostLikeStatus(postId, userId);
  if (!isLiked) {
    return { unliked: true, alreadyUnliked: true };
  }
  const res = await togglePostLike(postId, userId);
  return { unliked: true, likeCount: res.likeCount };
}

/**
 * Explicit save post (prevents duplicate saves)
 */
export async function savePost(postId, userId, collectionName = 'Saved') {
  const isSaved = await getPostSaveStatus(postId, userId);
  if (isSaved) {
    return { saved: true, alreadySaved: true };
  }
  const res = await togglePostSave(postId, userId, collectionName);
  return { saved: true };
}

/**
 * Explicit unsave post
 */
export async function unsavePost(postId, userId) {
  const isSaved = await getPostSaveStatus(postId, userId);
  if (!isSaved) {
    return { unsaved: true, alreadyUnsaved: true };
  }
  const res = await togglePostSave(postId, userId);
  return { unsaved: true };
}

// ============================================================================
// POST COMMENTS SYSTEM (Real Data Only • Supabase & Local Cache)
// ============================================================================

/**
 * Fetch all genuine comments for a specific post
 */
export async function fetchPostComments(postId) {
  if (!postId) return [];

  let comments = [];

  // 1. If Supabase configured, query public.comments
  if (isSupabaseConfigured) {
    try {
      const { data, error } = await supabase
        .from('comments')
        .select(`
          id,
          post_id,
          user_id,
          content,
          created_at,
          user:users(id, name, avatar_url, username)
        `)
        .eq('post_id', postId)
        .order('created_at', { ascending: true });

      if (!error && Array.isArray(data)) {
        comments = data.map((c) => ({
          id: c.id,
          post_id: c.post_id,
          user_id: c.user_id,
          user_name: c.user?.name || 'Traveler',
          user_avatar: c.user?.avatar_url || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=500&auto=format&fit=crop&q=80',
          user_username: c.user?.username || `@${(c.user?.name || 'traveler').toLowerCase().replace(/\s+/g, '')}`,
          content: c.content,
          created_at: c.created_at,
        }));
      }
    } catch (e) {
      console.warn('Supabase fetchPostComments note:', e);
    }
  }

  // 2. Merge with locally cached comments
  try {
    const raw = await AsyncStorage.getItem(POST_COMMENTS_STORAGE_KEY);
    if (raw) {
      const allCommentsMap = JSON.parse(raw);
      const localList = allCommentsMap[postId] || [];
      const seenIds = new Set(comments.map((c) => c.id));
      for (const lc of localList) {
        if (!seenIds.has(lc.id)) {
          seenIds.add(lc.id);
          comments.push(lc);
        }
      }
    }
  } catch {}

  // Sort ascending by timestamp
  comments.sort((a, b) => new Date(a.created_at || 0) - new Date(b.created_at || 0));

  return comments;
}

/**
 * Add a genuine comment to a post
 */
export async function createPostComment(postId, userId, content, authorInfo = {}) {
  if (!postId) throw new Error('Post ID is required.');
  if (!content || !content.trim()) throw new Error('Please enter a comment.');

  const cleanContent = content.trim();
  const commentId = `comment-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
  const now = new Date().toISOString();

  const authorName = authorInfo.name || authorInfo.userName || 'Traveler';
  const authorAvatar = authorInfo.avatar_url || authorInfo.avatarUrl || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=500&auto=format&fit=crop&q=80';
  const authorUsername = authorInfo.username || `@${authorName.toLowerCase().replace(/\s+/g, '')}`;

  const newComment = {
    id: commentId,
    post_id: postId,
    user_id: (userId && isValidUUID(userId)) ? userId : (authorInfo.id && isValidUUID(authorInfo.id) ? authorInfo.id : null),
    user_name: authorName,
    user_avatar: authorAvatar,
    user_username: authorUsername,
    content: cleanContent,
    created_at: now,
  };

  // 1. Write to Supabase if configured with valid user UUID
  if (isSupabaseConfigured && userId && isValidUUID(userId)) {
    try {
      const { data, error } = await supabase
        .from('comments')
        .insert([
          {
            post_id: postId,
            user_id: userId,
            content: cleanContent,
          },
        ])
        .select(`
          id,
          post_id,
          user_id,
          content,
          created_at,
          user:users(id, name, avatar_url)
        `)
        .single();

      if (!error && data) {
        newComment.id = data.id;
        newComment.created_at = data.created_at;
      }
    } catch (e) {
      console.warn('Supabase createPostComment note:', e);
    }
  }

  // 2. Persist to local storage cache
  try {
    const raw = await AsyncStorage.getItem(POST_COMMENTS_STORAGE_KEY);
    const allCommentsMap = raw ? JSON.parse(raw) : {};
    const existing = allCommentsMap[postId] || [];
    allCommentsMap[postId] = [...existing, newComment];
    await AsyncStorage.setItem(POST_COMMENTS_STORAGE_KEY, JSON.stringify(allCommentsMap));

    // Update post comments_count in cached posts
    const currentPosts = await fetchPosts();
    const post = currentPosts.find((p) => p.id === postId);
    if (post) {
      post.comments_count = (post.comments_count || 0) + 1;
      await AsyncStorage.setItem(POSTS_STORAGE_KEY, JSON.stringify(currentPosts));
    }
  } catch (e) {
    console.warn('safeStorage createPostComment error:', e);
  }

  return newComment;
}

/**
 * Delete a comment
 */
export async function deletePostComment(postId, commentId, userId) {
  if (!postId || !commentId) return { success: false };

  if (isSupabaseConfigured && userId && isValidUUID(userId)) {
    try {
      await supabase
        .from('comments')
        .delete()
        .eq('id', commentId)
        .eq('user_id', userId);
    } catch (e) {
      console.warn('Supabase deletePostComment note:', e);
    }
  }

  try {
    const raw = await AsyncStorage.getItem(POST_COMMENTS_STORAGE_KEY);
    if (raw) {
      const allCommentsMap = JSON.parse(raw);
      if (allCommentsMap[postId]) {
        allCommentsMap[postId] = allCommentsMap[postId].filter((c) => c.id !== commentId);
        await AsyncStorage.setItem(POST_COMMENTS_STORAGE_KEY, JSON.stringify(allCommentsMap));
      }
    }

    const currentPosts = await fetchPosts();
    const post = currentPosts.find((p) => p.id === postId);
    if (post && post.comments_count > 0) {
      post.comments_count = Math.max(0, post.comments_count - 1);
      await AsyncStorage.setItem(POSTS_STORAGE_KEY, JSON.stringify(currentPosts));
    }
  } catch {}

  return { success: true, deleted_id: commentId };
}
