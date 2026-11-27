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
 * Supports both string URIs and ImagePicker asset objects ({ uri, url }).
 */
export function isLocalMediaUri(uri) {
  if (!uri) return false;
  const rawUri = typeof uri === 'object' && uri !== null ? (uri.uri || uri.url || '') : uri;
  if (!rawUri || typeof rawUri !== 'string') return false;
  const trimmed = rawUri.trim();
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
 * Sniffs actual image/media magic bytes to safely determine canonical MIME type
 * and file extension, immune to incorrect or missing mobile picker metadata.
 *
 * @param {ArrayBuffer|Uint8Array|Buffer} data - Binary file buffer
 * @returns {{ ext: string, mime: string } | null} Detected extension and MIME type or null
 */
export function sniffImageMimeType(data) {
  if (!data) return null;
  let bytes = null;
  if (data instanceof Uint8Array) {
    bytes = data;
  } else if (data instanceof ArrayBuffer) {
    bytes = new Uint8Array(data);
  } else if (typeof ArrayBuffer !== 'undefined' && ArrayBuffer.isView && ArrayBuffer.isView(data)) {
    bytes = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  } else {
    return null;
  }

  if (bytes.length < 4) return null;

  // JPEG: FF D8 FF
  if (bytes[0] === 0xFF && bytes[1] === 0xD8 && bytes[2] === 0xFF) {
    return { ext: 'jpg', mime: 'image/jpeg' };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4E &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0D &&
    bytes[5] === 0x0A &&
    bytes[6] === 0x1A &&
    bytes[7] === 0x0A
  ) {
    return { ext: 'png', mime: 'image/png' };
  }

  // GIF: 47 49 46 38 ('GIF87a' or 'GIF89a')
  if (
    bytes.length >= 6 &&
    bytes[0] === 0x47 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x38
  ) {
    return { ext: 'gif', mime: 'image/gif' };
  }

  // WEBP: RIFF....WEBP (0x52 0x49 0x46 0x46 .... 0x57 0x45 0x42 0x50)
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return { ext: 'webp', mime: 'image/webp' };
  }

  // MP4 / HEIC: bytes 4-7 are 'ftyp' (0x66 0x74 0x79 0x70)
  if (
    bytes.length >= 12 &&
    bytes[4] === 0x66 &&
    bytes[5] === 0x74 &&
    bytes[6] === 0x79 &&
    bytes[7] === 0x70
  ) {
    const brand = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]).toLowerCase();
    if (['heic', 'heix', 'heim', 'heis', 'mif1', 'msf1'].includes(brand)) {
      return { ext: 'heic', mime: 'image/heic' };
    }
    return { ext: 'mp4', mime: 'video/mp4' };
  }

  return null;
}

/**
 * Detect extension and canonical MIME type from URI, filename, or hint.
 * Safely ignores false-flag hints like 'text/plain' or 'application/octet-stream'
 * commonly returned by Android ContentProvider or React Native fetch.
 */
export function inferMimeAndExt(uri, contentTypeHint = null, fileName = null) {
  let ext = '';
  let mime = '';

  let rawUri = uri;
  let rawHint = contentTypeHint;
  let rawName = fileName;
  if (typeof uri === 'object' && uri !== null) {
    rawUri = uri.uri || uri.url || '';
    if (!rawHint) rawHint = uri.mimeType || uri.contentType || uri.type;
    if (!rawName) rawName = uri.fileName || uri.name;
  }

  // 1. Check content-type hint if provided (strictly ignoring generic text/plain or octet-stream false flags)
  if (rawHint && typeof rawHint === 'string') {
    const cleanHint = rawHint.toLowerCase().trim();
    if (
      cleanHint !== 'text/plain' &&
      cleanHint !== 'application/octet-stream' &&
      cleanHint !== '*/*' &&
      cleanHint !== 'binary/octet-stream'
    ) {
      if (cleanHint.includes('png')) { ext = 'png'; mime = 'image/png'; }
      else if (cleanHint.includes('webp')) { ext = 'webp'; mime = 'image/webp'; }
      else if (cleanHint.includes('gif')) { ext = 'gif'; mime = 'image/gif'; }
      else if (cleanHint.includes('heic')) { ext = 'heic'; mime = 'image/heic'; }
      else if (cleanHint.includes('heif')) { ext = 'heic'; mime = 'image/heic'; }
      else if (cleanHint.includes('mp4')) { ext = 'mp4'; mime = 'video/mp4'; }
      else if (cleanHint.includes('pdf')) { ext = 'pdf'; mime = 'application/pdf'; }
      else if (cleanHint.includes('jpeg') || cleanHint.includes('jpg')) { ext = 'jpg'; mime = 'image/jpeg'; }
      if (ext && mime) return { ext, mime };
    }
  }

  // 2. Check fileName if provided
  if (rawName && typeof rawName === 'string') {
    const cleanName = rawName.toLowerCase().trim();
    const lastDot = cleanName.lastIndexOf('.');
    if (lastDot !== -1 && lastDot < cleanName.length - 1) {
      const nameExt = cleanName.substring(lastDot + 1);
      if (nameExt === 'jpg' || nameExt === 'jpeg') { return { ext: 'jpg', mime: 'image/jpeg' }; }
      if (nameExt === 'png') { return { ext: 'png', mime: 'image/png' }; }
      if (nameExt === 'webp') { return { ext: 'webp', mime: 'image/webp' }; }
      if (nameExt === 'gif') { return { ext: 'gif', mime: 'image/gif' }; }
      if (nameExt === 'heic' || nameExt === 'heif') { return { ext: 'heic', mime: 'image/heic' }; }
      if (nameExt === 'mp4') { return { ext: 'mp4', mime: 'video/mp4' }; }
      if (nameExt === 'pdf') { return { ext: 'pdf', mime: 'application/pdf' }; }
    }
  }

  // 3. Check data URI prefix
  if (rawUri && typeof rawUri === 'string') {
    const cleanUri = rawUri.split('?')[0].split('#')[0].toLowerCase().trim();
    if (cleanUri.startsWith('data:image/png')) { return { ext: 'png', mime: 'image/png' }; }
    if (cleanUri.startsWith('data:image/webp')) { return { ext: 'webp', mime: 'image/webp' }; }
    if (cleanUri.startsWith('data:image/gif')) { return { ext: 'gif', mime: 'image/gif' }; }
    if (cleanUri.startsWith('data:image/heic')) { return { ext: 'heic', mime: 'image/heic' }; }
    if (cleanUri.startsWith('data:image/jpeg') || cleanUri.startsWith('data:image/jpg')) { return { ext: 'jpg', mime: 'image/jpeg' }; }
    if (cleanUri.startsWith('data:application/pdf')) { return { ext: 'pdf', mime: 'application/pdf' }; }

    // 4. Extract literal extension from URI or path
    const lastDot = cleanUri.lastIndexOf('.');
    if (lastDot !== -1 && lastDot < cleanUri.length - 1) {
      const rawExt = cleanUri.substring(lastDot + 1);
      if (!rawExt.includes('/') && !rawExt.includes('\\')) {
        ext = rawExt;
      }
    }
  }

  // 5. Map known extensions to canonical MIME types
  if (ext === 'jpg' || ext === 'jpeg') {
    ext = 'jpg';
    mime = 'image/jpeg';
  } else if (ext === 'png') {
    mime = 'image/png';
  } else if (ext === 'webp') {
    mime = 'image/webp';
  } else if (ext === 'gif') {
    mime = 'image/gif';
  } else if (ext === 'heic' || ext === 'heif') {
    ext = 'heic';
    mime = 'image/heic';
  } else if (ext === 'mp4') {
    mime = 'video/mp4';
  } else if (ext === 'pdf') {
    mime = 'application/pdf';
  } else if (ext) {
    mime = 'application/octet-stream';
  } else {
    // No extension found (e.g. Android content:// or camera capture without extension):
    // Default to jpg / image/jpeg (the universal mobile camera capture format)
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
export function validateUploadPreflight({
  bucket,
  userId,
  uri,
  fileSize = null,
  contentTypeHint = null,
  fileName = null,
}) {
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

  const rawUri = typeof uri === 'object' && uri !== null ? (uri.uri || uri.url) : uri;
  if (!rawUri || typeof rawUri !== 'string' || !rawUri.trim()) {
    return {
      valid: false,
      error: 'Upload rejected: A valid media URI must be provided.',
    };
  }

  // Preflight file size check if known
  const actualSize = fileSize != null ? fileSize : (typeof uri === 'object' && uri?.fileSize != null ? uri.fileSize : null);
  if (actualSize != null && typeof actualSize === 'number') {
    if (actualSize > cfg.maxSizeBytes) {
      const mbSize = (actualSize / (1024 * 1024)).toFixed(1);
      const mbLimit = (cfg.maxSizeBytes / (1024 * 1024)).toFixed(0);
      return {
        valid: false,
        error: `File size (${mbSize}MB) exceeds the maximum allowed limit of ${mbLimit}MB.`,
      };
    }
  }

  // Preflight MIME and extension check
  const actualHint = contentTypeHint || (typeof uri === 'object' ? (uri?.mimeType || uri?.contentType || uri?.type) : null);
  const actualName = fileName || (typeof uri === 'object' ? (uri?.fileName || uri?.name) : null);
  const { ext, mime } = inferMimeAndExt(rawUri, actualHint, actualName);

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
    rawUri,
  };
}

/**
 * Converts a URI (file://, content://, blob:, data:) into a raw binary ArrayBuffer.
 * Works seamlessly across React Native (Android/iOS), Web browsers, and Node.js test runners.
 */
export async function readMediaUriToBinary(uri) {
  if (!uri) {
    throw new Error('No media URI provided to readMediaUriToBinary.');
  }

  const rawUri = typeof uri === 'object' && uri !== null ? (uri.uri || uri.url) : uri;
  if (!rawUri || typeof rawUri !== 'string') {
    throw new Error('Invalid media URI provided.');
  }

  // 1. In-memory Data URL (Base64)
  if (rawUri.startsWith('data:')) {
    const base64Index = rawUri.indexOf(';base64,');
    if (base64Index !== -1) {
      const base64Str = rawUri.substring(base64Index + 8);
      if (typeof atob === 'function') {
        const binaryStr = atob(base64Str);
        const len = binaryStr.length;
        const bytes = new Uint8Array(len);
        for (let i = 0; i < len; i++) {
          bytes[i] = binaryStr.charCodeAt(i);
        }
        return bytes.buffer;
      }
      if (typeof Buffer !== 'undefined') {
        const buf = Buffer.from(base64Str, 'base64');
        return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
      }
    }
  }

  // 2. Node.js environment file:// reader (for automated test suite)
  if (
    rawUri.startsWith('file://') &&
    typeof process !== 'undefined' &&
    process.versions?.node &&
    typeof window === 'undefined' &&
    typeof navigator === 'undefined'
  ) {
    try {
      const fs = await import('node:fs/promises');
      const { fileURLToPath } = await import('node:url');
      const filePath = fileURLToPath(rawUri);
      const buffer = await fs.readFile(filePath);
      return buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength);
    } catch {
      // If node:fs fails (e.g. mock test path), fall through to fetch
    }
  }

  // 3. React Native and Browser fetch / arrayBuffer / blob reader
  if (typeof fetch === 'function') {
    try {
      const res = await fetch(rawUri);
      if (!res.ok) {
        throw new Error(`Fetch failed with HTTP status ${res.status}`);
      }

      // Try res.arrayBuffer() directly
      if (typeof res.arrayBuffer === 'function') {
        try {
          const ab = await res.arrayBuffer();
          if (ab && typeof ab.byteLength === 'number') {
            return ab;
          }
        } catch {
          // Fall through to blob conversion
        }
      }

      // Fallback: Read as Blob and convert to ArrayBuffer
      if (typeof res.blob === 'function') {
        const blob = await res.blob();
        if (blob) {
          if (typeof blob.arrayBuffer === 'function') {
            return await blob.arrayBuffer();
          }
          if (typeof FileReader !== 'undefined') {
            return await new Promise((resolve, reject) => {
              const reader = new FileReader();
              reader.onload = () => resolve(reader.result);
              reader.onerror = () => reject(reader.error || new Error('FileReader failed to read blob'));
              reader.readAsArrayBuffer(blob);
            });
          }
        }
      }
    } catch (fetchErr) {
      throw new Error(`Unable to read media file from local URI: ${fetchErr.message || fetchErr}`);
    }
  }

  throw new Error('Runtime environment does not support binary media reading.');
}

/**
 * Primary Upload Method:
 * Uploads media to the target Supabase storage bucket adhering to RLS policies.
 * Sends raw binary ArrayBuffer data with strict content-type headers, avoiding
 * React Native multipart FormData and Android text/plain false-flag MIME rejections.
 *
 * @param {Object} options
 * @param {string|Object} options.uri - Local file URI, asset object, or data URL
 * @param {string} options.bucket - One of CANONICAL_BUCKETS
 * @param {string} options.userId - Authenticated user UUID
 * @param {string} [options.prefix='media'] - Filename prefix (e.g. 'avatar', 'post', 'chat')
 * @param {string} [options.contentType] - Optional explicit content-type
 * @param {number} [options.fileSize] - Optional pre-flight file size
 * @param {string} [options.fileName] - Optional original file name
 * @returns {Promise<{ success: boolean, url?: string, path?: string, isPrivate?: boolean, error?: string }>}
 */
export async function uploadMedia({
  uri,
  bucket,
  userId,
  prefix = 'media',
  contentType = null,
  fileSize = null,
  fileName = null,
  channelId = null,
}) {
  const rawUri = typeof uri === 'object' && uri !== null ? (uri.uri || uri.url) : uri;
  const rawHint = contentType || (typeof uri === 'object' ? (uri?.mimeType || uri?.contentType || uri?.type) : null);
  const rawSize = fileSize != null ? fileSize : (typeof uri === 'object' ? (uri?.fileSize || uri?.size) : null);
  const rawName = fileName || (typeof uri === 'object' ? (uri?.fileName || uri?.name) : null);

  // If URI is already a remote URL (http/https), return it directly without re-uploading
  if (!isLocalMediaUri(rawUri)) {
    return {
      success: true,
      url: rawUri,
      path: null,
      isRemote: true,
      isPrivate: false,
    };
  }

  // Pre-flight validation
  const preflight = validateUploadPreflight({
    bucket,
    userId,
    uri: rawUri,
    fileSize: rawSize,
    contentTypeHint: rawHint,
    fileName: rawName,
  });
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
      url: rawUri,
      path: demoPath,
      isDemo: true,
      isPrivate: !preflight.cfg.public,
    };
  }

  let binaryData;
  try {
    binaryData = await readMediaUriToBinary(rawUri);
  } catch (readErr) {
    console.warn('[Storage] Error reading file data:', readErr.message);
    return {
      success: false,
      error: `Failed to process image file: ${readErr.message || 'File unreadable'}. Please try re-selecting.`,
    };
  }

  // Enforce empty file check and size check on actual binary data
  const actualSize = binaryData?.byteLength ?? 0;
  if (actualSize === 0) {
    return {
      success: false,
      error: 'The selected photo appears to be empty (0 bytes). Please choose a valid image file.',
    };
  }

  if (actualSize > preflight.cfg.maxSizeBytes) {
    const mbSize = (actualSize / (1024 * 1024)).toFixed(1);
    const mbLimit = (preflight.cfg.maxSizeBytes / (1024 * 1024)).toFixed(0);
    return {
      success: false,
      error: `File size (${mbSize}MB) exceeds the maximum allowed limit of ${mbLimit}MB.`,
    };
  }

  // Sniff magic bytes from actual binary data to determine true MIME type
  let finalMime = preflight.mime;
  let finalExt = preflight.ext;
  const sniffed = sniffImageMimeType(binaryData);
  if (sniffed && preflight.cfg.allowedMimeTypes.includes(sniffed.mime)) {
    finalMime = sniffed.mime;
    finalExt = sniffed.ext;
  }

  // Never allow text/plain or octet-stream for image buckets
  if (finalMime === 'text/plain' || finalMime === 'application/octet-stream') {
    finalMime = 'image/jpeg';
    finalExt = 'jpg';
  }

  const safePath = buildSafeStoragePath(userId, prefix, finalExt, channelId);

  // Upload raw binary ArrayBuffer to Supabase Storage
  try {
    const { error: uploadError } = await supabase.storage
      .from(bucket)
      .upload(safePath, binaryData, {
        contentType: finalMime,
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
  sniffImageMimeType,
  inferMimeAndExt,
  readMediaUriToBinary,
  buildSafeStoragePath,
  validateUploadPreflight,
  uploadMedia,
  getSignedMediaUrl,
  deleteMedia,
};
