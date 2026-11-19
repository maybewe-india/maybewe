// ============================================================================
// MAYBEWE RESILIENT CLOUD STORAGE & MEDIA UPLOADER (frontend/lib/storage.js)
// Production Storage Service for Supabase Storage Buckets & Policies
// Zero TypeScript, Pure JavaScript/JSX
// ============================================================================

import { supabase, isSupabaseConfigured, isValidUUID } from './supabaseClient.js';

/**
 * 7 Canonical Supabase Storage Buckets defined across supabase/migrations
 */
export const CANONICAL_BUCKETS = {
  TRAVEL_PHOTOS: 'travel-photos',
  POST_MEDIA: 'post-media',
  STORY_MEDIA: 'story-media',
  CHAT_MEDIA: 'chat-media',
  HANGOUT_MEDIA: 'hangout-media',
  VERIFICATION_SELFIES: 'verification-selfies',
  VERIFICATION_DOCUMENTS: 'verification-documents',
};

/**
 * Bucket Configuration & Strict Security Rules:
 * - maxSizeBytes: 10MB limit enforced in Postgres schema & client preflight
 * - public: boolean (public buckets support getPublicUrl; private buckets require signed URLs)
 * - allowedMimeTypes & allowedExtensions: enforced pre-flight before any network transfer
 */
export const BUCKET_CONFIG = {
  [CANONICAL_BUCKETS.TRAVEL_PHOTOS]: {
    public: true,
    maxSizeBytes: 10 * 1024 * 1024, // 10MB
    allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp', 'image/gif'],
    allowedExtensions: ['jpg', 'jpeg', 'png', 'webp', 'gif'],
    description: 'Public profile avatars, gallery photos, and trip imagery',
  },
  [CANONICAL_BUCKETS.POST_MEDIA]: {
    public: true,
    maxSizeBytes: 10 * 1024 * 1024, // 10MB
    allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4'],
    allowedExtensions: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'mp4'],
    description: 'Public travel feed post media',
  },
  [CANONICAL_BUCKETS.STORY_MEDIA]: {
    public: true,
    maxSizeBytes: 10 * 1024 * 1024, // 10MB
    allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp', 'video/mp4'],
    allowedExtensions: ['jpg', 'jpeg', 'png', 'webp', 'mp4'],
    description: 'Public ephemeral story photos and videos',
  },
  [CANONICAL_BUCKETS.CHAT_MEDIA]: {
    public: true,
    maxSizeBytes: 10 * 1024 * 1024, // 10MB
    allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic'],
    allowedExtensions: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'heic'],
    description: 'Public chat media attachments',
  },
  [CANONICAL_BUCKETS.HANGOUT_MEDIA]: {
    public: true,
    maxSizeBytes: 10 * 1024 * 1024, // 10MB
    allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
    allowedExtensions: ['jpg', 'jpeg', 'png', 'webp'],
    description: 'Public hangout meetup covers and photos',
  },
  [CANONICAL_BUCKETS.VERIFICATION_SELFIES]: {
    public: false, // STRICTLY PRIVATE: No public URL resolution
    maxSizeBytes: 10 * 1024 * 1024, // 10MB
    allowedMimeTypes: ['image/jpeg', 'image/png'],
    allowedExtensions: ['jpg', 'jpeg', 'png'],
    description: 'Confidential liveness verification selfies',
  },
  [CANONICAL_BUCKETS.VERIFICATION_DOCUMENTS]: {
    public: false, // STRICTLY PRIVATE: No public URL resolution
    maxSizeBytes: 10 * 1024 * 1024, // 10MB
    allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'],
    allowedExtensions: ['jpg', 'jpeg', 'png', 'webp', 'pdf'],
    description: 'Confidential government identity documents',
  },
};

/**
 * Checks if a given URI is a local device path that must be uploaded
 * rather than an existing remote HTTP/HTTPS resource.
 */
export function isLocalMediaUri(uri) {
  if (!uri || typeof uri !== 'string') return false;
  const trimmed = uri.trim();
  if (
    trimmed.startsWith('file://') ||
    trimmed.startsWith('content://') ||
    trimmed.startsWith('ph://') ||
    trimmed.startsWith('blob:') ||
    trimmed.startsWith('data:') ||
    trimmed.startsWith('/data/user/') ||
    trimmed.startsWith('/storage/emulated/') ||
    trimmed.startsWith('/var/mobile/')
  ) {
    return true;
  }
  if (!trimmed.startsWith('http://') && !trimmed.startsWith('https://')) {
    return true;
  }
  return false;
}

/**
 * Detect extension and canonical MIME type from URI, filename, or hint
 */
export function inferMimeAndExt(uri, contentTypeHint = null) {
  let ext = '';
  let mime = '';

  // 1. Check content-type hint if provided
  if (contentTypeHint && typeof contentTypeHint === 'string') {
    const cleanHint = contentTypeHint.toLowerCase().trim();
    if (cleanHint.includes('png')) { ext = 'png'; mime = 'image/png'; }
    else if (cleanHint.includes('webp')) { ext = 'webp'; mime = 'image/webp'; }
    else if (cleanHint.includes('gif')) { ext = 'gif'; mime = 'image/gif'; }
    else if (cleanHint.includes('heic')) { ext = 'heic'; mime = 'image/heic'; }
    else if (cleanHint.includes('mp4')) { ext = 'mp4'; mime = 'video/mp4'; }
    else if (cleanHint.includes('pdf')) { ext = 'pdf'; mime = 'application/pdf'; }
    else if (cleanHint.includes('jpeg') || cleanHint.includes('jpg')) { ext = 'jpg'; mime = 'image/jpeg'; }
    if (ext && mime) return { ext, mime };
  }

  // 2. Check data URI prefix
  if (uri && typeof uri === 'string') {
    const cleanUri = uri.split('?')[0].split('#')[0].toLowerCase().trim();
    if (cleanUri.startsWith('data:image/png')) { return { ext: 'png', mime: 'image/png' }; }
    if (cleanUri.startsWith('data:image/webp')) { return { ext: 'webp', mime: 'image/webp' }; }
    if (cleanUri.startsWith('data:image/gif')) { return { ext: 'gif', mime: 'image/gif' }; }
    if (cleanUri.startsWith('data:image/heic')) { return { ext: 'heic', mime: 'image/heic' }; }
    if (cleanUri.startsWith('data:image/jpeg') || cleanUri.startsWith('data:image/jpg')) { return { ext: 'jpg', mime: 'image/jpeg' }; }
    if (cleanUri.startsWith('data:application/pdf')) { return { ext: 'pdf', mime: 'application/pdf' }; }

    // 3. Extract literal extension from URI or path
    const lastDot = cleanUri.lastIndexOf('.');
    if (lastDot !== -1 && lastDot < cleanUri.length - 1) {
      const rawExt = cleanUri.substring(lastDot + 1);
      // Ensure extension doesn't contain path slashes
      if (!rawExt.includes('/') && !rawExt.includes('\\')) {
        ext = rawExt;
      }
    }
  }

  // 4. Map known extensions to canonical MIME types
  if (ext === 'jpg' || ext === 'jpeg') {
    ext = 'jpg';
    mime = 'image/jpeg';
  } else if (ext === 'png') {
    mime = 'image/png';
  } else if (ext === 'webp') {
    mime = 'image/webp';
  } else if (ext === 'gif') {
    mime = 'image/gif';
  } else if (ext === 'heic') {
    mime = 'image/heic';
  } else if (ext === 'mp4') {
    mime = 'video/mp4';
  } else if (ext === 'pdf') {
    mime = 'application/pdf';
  } else if (ext) {
    // Unrecognized extension: mark as octet-stream so preflight strictly blocks it
    mime = 'application/octet-stream';
  } else {
    // No extension found: default to jpeg for camera captures without filename
    ext = 'jpg';
    mime = 'image/jpeg';
  }

  return { ext, mime };
}

/**
 * Resolves a safe storage path ensuring RLS compliance:
 * - Single-folder format: `${userId}/${prefix}_${Date.now()}_${randomHex}.${ext}`
 * - Channel-folder format (for chat-media): `${channelId}/${userId}/${prefix}_${Date.now()}_${randomHex}.${ext}`
 * Strictly enforces that path starts with `${userId}/` or `${channelId}/${userId}/` and contains no traversal ('..')
 */
export function buildSafeStoragePath(userId, prefix = 'media', ext = 'jpg', channelId = null) {
  if (!userId || typeof userId !== 'string') {
    throw new Error('A valid authenticated user ID is required to generate a safe storage path.');
  }

  if (userId.includes('..') || userId.includes('/') || userId.includes('\\')) {
    throw new Error('User ID contains invalid path characters.');
  }

  if (channelId && typeof channelId === 'string') {
    if (channelId.includes('..') || channelId.includes('/') || channelId.includes('\\')) {
      throw new Error('Channel ID contains invalid path characters.');
    }
  }

  const cleanUserId = userId.trim();
  const cleanPrefix = (prefix || 'media').replace(/[^a-zA-Z0-9_-]/g, '_');
  const cleanExt = (ext || 'jpg').replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
  const randomSuffix = Math.random().toString(36).substring(2, 8);
  const timestamp = Date.now();

  let safePath;
  if (channelId && typeof channelId === 'string' && channelId.trim()) {
    const cleanChannelId = channelId.trim().replace(/[^a-zA-Z0-9_-]/g, '_');
    safePath = `${cleanChannelId}/${cleanUserId}/${cleanPrefix}_${timestamp}_${randomSuffix}.${cleanExt}`;
    if (!safePath.startsWith(`${cleanChannelId}/${cleanUserId}/`) || safePath.includes('..')) {
      throw new Error('Generated storage path violated directory boundary constraints.');
    }
  } else {
    safePath = `${cleanUserId}/${cleanPrefix}_${timestamp}_${randomSuffix}.${cleanExt}`;
    if (!safePath.startsWith(`${cleanUserId}/`) || safePath.includes('..')) {
      throw new Error('Generated storage path violated directory boundary constraints.');
    }
  }

  return safePath;
}

/**
 * Pre-flight validation for upload requests
 */
export function validateUploadPreflight({ bucket, userId, uri, fileSize = null, contentTypeHint = null }) {
  if (!bucket || !BUCKET_CONFIG[bucket]) {
    const validNames = Object.keys(BUCKET_CONFIG).join(', ');
    return {
      valid: false,
      error: `Invalid storage bucket "${bucket}". Must be one of: ${validNames}`,
    };
  }

  const cfg = BUCKET_CONFIG[bucket];

  if (!userId || typeof userId !== 'string' || !userId.trim()) {
    return {
      valid: false,
      error: 'Upload rejected: Authenticated user ID is required.',
    };
  }

  if (isSupabaseConfigured && !isValidUUID(userId.trim())) {
    return {
      valid: false,
      error: 'Upload rejected: Synthetic or demo user identities cannot upload files to production storage.',
    };
  }

  if (!uri || typeof uri !== 'string' || !uri.trim()) {
    return {
      valid: false,
      error: 'Upload rejected: A valid media URI must be provided.',
    };
  }

  // Preflight file size check if known
  if (fileSize != null && typeof fileSize === 'number') {
    if (fileSize > cfg.maxSizeBytes) {
      const mbSize = (fileSize / (1024 * 1024)).toFixed(1);
      const mbLimit = (cfg.maxSizeBytes / (1024 * 1024)).toFixed(0);
      return {
        valid: false,
        error: `File size (${mbSize}MB) exceeds the maximum allowed limit of ${mbLimit}MB.`,
      };
    }
  }

  // Preflight MIME and extension check
  const { ext, mime } = inferMimeAndExt(uri, contentTypeHint);
  if (!cfg.allowedExtensions.includes(ext) || !cfg.allowedMimeTypes.includes(mime)) {
    return {
      valid: false,
      error: `File type ".${ext}" (${mime}) is not allowed for bucket "${bucket}". Allowed types: ${cfg.allowedExtensions.join(', ')}.`,
    };
  }

  return {
    valid: true,
    cfg,
    ext,
    mime,
  };
}

/**
 * Converts a URI (file://, blob:, data:) into a binary Blob or ArrayBuffer
 */
async function readMediaUriToBlob(uri) {
  // 1. Data URL (Base64)
  if (typeof uri === 'string' && uri.startsWith('data:')) {
    const parts = uri.split(',');
    const match = parts[0].match(/:(.*?);/);
    const mime = match ? match[1] : 'image/jpeg';
    const binaryStr = atob(parts[1]);
    const len = binaryStr.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = binaryStr.charCodeAt(i);
    }
    if (typeof Blob !== 'undefined') {
      return new Blob([bytes], { type: mime });
    }
    return bytes;
  }

  // 2. Standard Fetch / Blob
  if (typeof fetch === 'function') {
    try {
      const res = await fetch(uri);
      if (!res.ok) {
        throw new Error(`Fetch failed with HTTP status ${res.status}`);
      }
      return await res.blob();
    } catch (fetchErr) {
      throw new Error(`Unable to read media file from local URI: ${fetchErr.message || fetchErr}`);
    }
  }

  throw new Error('Runtime environment does not support binary media reading.');
}

/**
 * Primary Upload Method:
 * Uploads media to the target Supabase storage bucket adhering to RLS policies.
 *
 * @param {Object} options
 * @param {string} options.uri - Local file URI or data URL
 * @param {string} options.bucket - One of CANONICAL_BUCKETS
 * @param {string} options.userId - Authenticated user UUID
 * @param {string} [options.prefix='media'] - Filename prefix (e.g. 'avatar', 'post', 'chat')
 * @param {string} [options.contentType] - Optional explicit content-type
 * @param {number} [options.fileSize] - Optional pre-flight file size
 * @returns {Promise<{ success: boolean, url?: string, path?: string, isPrivate?: boolean, error?: string }>}
 */
export async function uploadMedia({
  uri,
  bucket,
  userId,
  prefix = 'media',
  contentType = null,
  fileSize = null,
  channelId = null,
}) {
  // If URI is already a remote URL (http/https), return it directly without re-uploading
  if (!isLocalMediaUri(uri)) {
    return {
      success: true,
      url: uri,
      path: null,
      isRemote: true,
      isPrivate: false,
    };
  }

  // Pre-flight validation
  const preflight = validateUploadPreflight({ bucket, userId, uri, fileSize, contentTypeHint: contentType });
  if (!preflight.valid) {
    return {
      success: false,
      error: preflight.error,
    };
  }

  // Offline / Demo mode handling
  if (!isSupabaseConfigured) {
    const demoPath = channelId
      ? `demo/${channelId}/${userId}/${prefix}_${Date.now()}.${preflight.ext}`
      : `demo/${userId}/${prefix}_${Date.now()}.${preflight.ext}`;
    return {
      success: true,
      url: uri,
      path: demoPath,
      isDemo: true,
      isPrivate: !preflight.cfg.public,
    };
  }

  const safePath = buildSafeStoragePath(userId, prefix, preflight.ext, channelId);

  let fileBlob;
  try {
    fileBlob = await readMediaUriToBlob(uri);
  } catch (readErr) {
    console.warn('[Storage] Error reading file data:', readErr.message);
    return {
      success: false,
      error: `Failed to process image file: ${readErr.message || 'File unreadable'}. Please try re-selecting.`,
    };
  }

  // Enforce size check on actual blob
  if (fileBlob && fileBlob.size != null && fileBlob.size > preflight.cfg.maxSizeBytes) {
    const mbSize = (fileBlob.size / (1024 * 1024)).toFixed(1);
    const mbLimit = (preflight.cfg.maxSizeBytes / (1024 * 1024)).toFixed(0);
    return {
      success: false,
      error: `File size (${mbSize}MB) exceeds the maximum allowed limit of ${mbLimit}MB.`,
    };
  }

  // Upload to Supabase Storage
  try {
    const { error: uploadError } = await supabase.storage
      .from(bucket)
      .upload(safePath, fileBlob, {
        contentType: preflight.mime,
        upsert: true,
      });

    if (uploadError) {
      console.warn('[Storage] Supabase upload failed:', uploadError.message);
      const isRls =
        uploadError.statusCode === '42501' ||
        uploadError.message?.toLowerCase().includes('row-level security') ||
        uploadError.message?.toLowerCase().includes('policy');
      return {
        success: false,
        error: isRls
          ? 'Permission denied: You can only upload files into your own authorized storage folder.'
          : (uploadError.message || 'Storage upload failed.'),
        code: uploadError.statusCode,
      };
    }

    // URL resolution
    if (preflight.cfg.public) {
      const { data: urlData } = supabase.storage.from(bucket).getPublicUrl(safePath);
      return {
        success: true,
        url: urlData?.publicUrl || null,
        path: safePath,
        bucket,
        isPrivate: false,
      };
    }

    // Private bucket (verification-selfies, verification-documents): NEVER generate public URL
    return {
      success: true,
      url: null, // Strictly private
      path: safePath,
      bucket,
      isPrivate: true,
    };
  } catch (err) {
    console.warn('[Storage] Upload network exception:', err.message);
    return {
      success: false,
      error: err.message || 'Network error during media upload. Please check your connection and retry.',
    };
  }
}

/**
 * Creates a signed URL for private bucket objects (verification-selfies, verification-documents)
 * Strictly ensures the user can only request signed URLs for their own files.
 */
export async function getSignedMediaUrl({ bucket, path, userId, expiresIn = 3600 }) {
  if (!bucket || !BUCKET_CONFIG[bucket]) {
    return { success: false, error: 'Invalid storage bucket.' };
  }

  if (!path || typeof path !== 'string') {
    return { success: false, error: 'Missing object path.' };
  }

  if (!userId || typeof userId !== 'string') {
    return { success: false, error: 'Missing authenticated user ID.' };
  }

  // Security check: User can only sign their own files
  if (!path.startsWith(`${userId.trim()}/`)) {
    return {
      success: false,
      error: 'Unauthorized: You can only generate signed URLs for your own confidential documents.',
    };
  }

  if (!isSupabaseConfigured) {
    return { success: true, signedUrl: `demo-signed-url://${path}` };
  }

  try {
    const { data, error } = await supabase.storage
      .from(bucket)
      .createSignedUrl(path, expiresIn);

    if (error || !data?.signedUrl) {
      return {
        success: false,
        error: error?.message || 'Failed to create signed URL.',
      };
    }

    return {
      success: true,
      signedUrl: data.signedUrl,
    };
  } catch (err) {
    return {
      success: false,
      error: err.message || 'Network error generating signed URL.',
    };
  }
}

/**
 * Deletes an uploaded file from Supabase Storage.
 * Strictly verifies ownership: `path` must start with `${userId}/`.
 */
export async function deleteMedia({ bucket, path, userId }) {
  if (!bucket || !BUCKET_CONFIG[bucket]) {
    return { success: false, error: 'Invalid storage bucket.' };
  }

  if (!path || typeof path !== 'string') {
    return { success: false, error: 'Missing object path.' };
  }

  if (!userId || typeof userId !== 'string') {
    return { success: false, error: 'Missing authenticated user ID.' };
  }

  // Security check: User can ONLY delete files from their own directory or conversation folder
  const cleanUserId = userId.trim();
  const isOwner =
    path.startsWith(`${cleanUserId}/`) ||
    path.includes(`/${cleanUserId}/`);

  if (!isOwner) {
    return {
      success: false,
      error: 'Unauthorized: You do not have permission to delete files belonging to another traveler.',
    };
  }

  if (!isSupabaseConfigured) {
    return { success: true, isDemo: true };
  }

  try {
    const { error } = await supabase.storage
      .from(bucket)
      .remove([path]);

    if (error) {
      return {
        success: false,
        error: error.message || 'Failed to delete file from storage.',
      };
    }

    return { success: true };
  } catch (err) {
    return {
      success: false,
      error: err.message || 'Network error during media deletion.',
    };
  }
}

export default {
  CANONICAL_BUCKETS,
  BUCKET_CONFIG,
  isLocalMediaUri,
  inferMimeAndExt,
  buildSafeStoragePath,
  validateUploadPreflight,
  uploadMedia,
  getSignedMediaUrl,
  deleteMedia,
};
