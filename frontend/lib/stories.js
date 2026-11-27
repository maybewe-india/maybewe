import AsyncStorage from './safeStorage.js';
import { supabase, isSupabaseConfigured, isValidUUID } from './supabaseClient.js';
import { uploadMedia, isLocalMediaUri, CANONICAL_BUCKETS } from './storage.js';
import { fetchPosts, healPost, getPostMediaList } from './posts.js';

const STORIES_STORAGE_KEY = '@maybewe_stories_v1';
export const DEFAULT_STORY_CONTENT = 'Shared a travel story';

/**
 * Check if a post or item record represents a Story rather than a Post.
 */
export function isStoryRecord(item) {
  if (!item) return false;
  if (item.is_story === true || item.post_type === 'story' || item.type === 'story') {
    return true;
  }
  const rawContent = (item.content || item.caption || '').trim();
  if (rawContent === DEFAULT_STORY_CONTENT) {
    return true;
  }
  return false;
}

/**
 * Normalizes a story item into consistent shape for UI and story viewer
 */
export function normalizeStory(item) {
  if (!item) return null;

  const mediaList = getPostMediaList(item);
  const mediaUrl =
    item.media_url ||
    item.image_url ||
    (mediaList.length > 0 ? mediaList[0].url : null);

  const formattedMedia = mediaList.length > 0
    ? mediaList
    : (mediaUrl ? [{ id: `media-${item.id || Date.now()}-0`, url: mediaUrl, type: 'image', caption: item.caption || '' }] : []);

  return {
    ...item,
    id: item.id || `story-${Date.now()}`,
    is_story: true,
    post_type: 'story',
    media_url: mediaUrl,
    image_url: mediaUrl,
    media: formattedMedia,
    content: item.caption || item.content || DEFAULT_STORY_CONTENT,
    caption: item.caption || item.content || '',
    destination: item.destination || 'India',
    views_count: item.views_count || 0,
    created_at: item.created_at || new Date().toISOString(),
  };
}

/**
 * Fetch all valid stories for a given user.
 * Queries:
 * 1. Supabase `stories` table (if available)
 * 2. Cached stories in safeStorage (@maybewe_stories_v1)
 * 3. Any posts table records flagged as stories (for seamless backward compatibility)
 */
export async function fetchUserStories(userId) {
  if (!userId) return [];

  const storyMap = new Map();

  // 1. Check Supabase stories table
  if (isSupabaseConfigured) {
    try {
      const { data, error } = await supabase
        .from('stories')
        .select(`
          id,
          user_id,
          media_url,
          caption,
          destination,
          place_id,
          visibility,
          views_count,
          created_at,
          expires_at,
          user:users(id, name, avatar_url)
        `)
        .eq('user_id', userId)
        .order('created_at', { ascending: false });

      if (!error && Array.isArray(data)) {
        for (const item of data) {
          const norm = normalizeStory({
            ...item,
            user_name: item.user?.name || 'Explorer',
            user_avatar: item.user?.avatar_url,
          });
          if (norm?.id) storyMap.set(norm.id, norm);
        }
      }
    } catch (err) {
      console.warn('Supabase fetchUserStories failed:', err);
    }
  }

  // 2. Check local safeStorage for cached stories
  try {
    const raw = await AsyncStorage.getItem(STORIES_STORAGE_KEY);
    if (raw) {
      const cached = JSON.parse(raw);
      if (Array.isArray(cached)) {
        for (const item of cached) {
          if (item.user_id === userId) {
            const norm = normalizeStory(item);
            if (norm?.id && !storyMap.has(norm.id)) {
              storyMap.set(norm.id, norm);
            }
          }
        }
      }
    }
  } catch (e) {
    console.warn('safeStorage stories read error:', e);
  }

  // 3. Fallback / backward compatibility: check posts table for story-flagged records
  try {
    const allPosts = await fetchPosts({ userId });
    for (const post of allPosts) {
      if (post.user_id === userId && isStoryRecord(post)) {
        const norm = normalizeStory(post);
        if (norm?.id && !storyMap.has(norm.id)) {
          storyMap.set(norm.id, norm);
        }
      }
    }
  } catch (e) {
    console.warn('fetchUserStories fallback check error:', e);
  }

  const result = Array.from(storyMap.values()).sort(
    (a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0)
  );

  return result;
}

/**
 * Publish a new ephemeral story
 */
export async function createStory(storyData) {
  const {
    userId,
    userName = 'Explorer',
    userAvatar = null,
    userLocation = 'India',
    caption = '',
    content = '',
    destination = '',
    mediaUrls = [],
    media_urls = [],
    visibility = 'public',
  } = (storyData || {});

  const finalMedia = (mediaUrls?.length > 0 ? mediaUrls : media_urls) || [];
  if (!finalMedia || finalMedia.length === 0) {
    throw new Error('Please select a photo or video for your story.');
  }

  const finalUserId = (userId && isValidUUID(userId) ? userId : null) ||
    (storyData?.user_id && isValidUUID(storyData.user_id) ? storyData.user_id : null) ||
    userId ||
    null;
  const finalCaption = (caption || content || '').trim();
  const finalDest = (destination || userLocation || 'India').trim();
  const storyId = `story-${Date.now()}`;
  const now = new Date().toISOString();

  // 1. Upload local media asset to 'story-media' bucket
  let resolvedMediaUrl = null;
  const rawItem = finalMedia[0];

  if (isLocalMediaUri(rawItem)) {
    const rawUri = typeof rawItem === 'object' && rawItem !== null ? (rawItem.uri || rawItem.url) : rawItem;
    const itemMime = typeof rawItem === 'object' && rawItem !== null ? (rawItem.mimeType || rawItem.contentType || rawItem.type) : null;
    const itemSize = typeof rawItem === 'object' && rawItem !== null ? (rawItem.fileSize || rawItem.size) : null;
    const itemName = typeof rawItem === 'object' && rawItem !== null ? (rawItem.fileName || rawItem.name) : null;

    const uploadRes = await uploadMedia({
      uri: rawUri,
      bucket: CANONICAL_BUCKETS.STORY_MEDIA,
      userId: finalUserId,
      prefix: 'story',
      contentType: itemMime,
      fileSize: itemSize,
      fileName: itemName,
    });

    if (!uploadRes.success) {
      throw new Error(`Failed to upload story photo: ${uploadRes.error}`);
    }
    resolvedMediaUrl = uploadRes.url;
  } else {
    resolvedMediaUrl = typeof rawItem === 'object' && rawItem !== null ? (rawItem.uri || rawItem.url) : rawItem;
  }

  const newStory = normalizeStory({
    id: storyId,
    user_id: finalUserId,
    user_name: userName,
    user_avatar: userAvatar,
    user_location: finalDest,
    media_url: resolvedMediaUrl,
    caption: finalCaption,
    content: finalCaption || DEFAULT_STORY_CONTENT,
    destination: finalDest,
    visibility,
    views_count: 0,
    created_at: now,
    expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
    is_story: true,
    post_type: 'story',
  });

  // 2. Persist to Supabase stories table if available
  if (isSupabaseConfigured && isValidUUID(finalUserId)) {
    try {
      const { data: dbStory, error } = await supabase
        .from('stories')
        .insert([
          {
            user_id: finalUserId,
            media_url: resolvedMediaUrl,
            caption: finalCaption || null,
            destination: finalDest || null,
            visibility,
          },
        ])
        .select()
        .single();

      if (!error && dbStory) {
        newStory.id = dbStory.id;
      } else if (error) {
        console.warn('Supabase stories insert note:', error.message);
      }
    } catch (e) {
      console.warn('Supabase stories insert exception:', e);
    }
  }

  // 3. Cache in local storage for instant offline & fast reload
  try {
    const raw = await AsyncStorage.getItem(STORIES_STORAGE_KEY);
    const existing = raw ? JSON.parse(raw) : [];
    const updated = [newStory, ...(Array.isArray(existing) ? existing : [])];
    await AsyncStorage.setItem(STORIES_STORAGE_KEY, JSON.stringify(updated));
  } catch (e) {
    console.warn('safeStorage stories cache write error:', e);
  }

  return { success: true, data: newStory };
}

/**
 * Delete a story
 */
export async function deleteStory(storyId, userId) {
  if (!storyId) return { success: false };

  if (isSupabaseConfigured && userId) {
    try {
      await supabase
        .from('stories')
        .delete()
        .eq('id', storyId)
        .eq('user_id', userId);
    } catch (e) {
      console.warn('Supabase deleteStory note:', e);
    }
  }

  try {
    const raw = await AsyncStorage.getItem(STORIES_STORAGE_KEY);
    if (raw) {
      const existing = JSON.parse(raw);
      if (Array.isArray(existing)) {
        const updated = existing.filter((s) => s.id !== storyId);
        await AsyncStorage.setItem(STORIES_STORAGE_KEY, JSON.stringify(updated));
      }
    }
  } catch (e) {}

  return { success: true, deleted_id: storyId };
}
