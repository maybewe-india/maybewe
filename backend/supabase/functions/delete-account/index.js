// Supabase Edge Function: delete-account
// Secure, server-side account and storage deletion process.
//
// Security guarantees:
// 1. Requires verified JWT in Authorization header.
// 2. Extracts authenticated user_id from verified JWT (never trusts client input).
// 3. Purges user files from all storage buckets using service-role credentials:
//    - travel-photos
//    - verification-selfies
//    - verification-documents
//    - post-media
//    - story-media
//    - hangout-media
//    - chat-media
// 4. Handles full pagination (>100 files) and recursive nested subdirectories.
// 5. Calls public.delete_user_account_by_admin(userId) to atomically remove
//    all user database records and the auth.users record.
// 6. Does not rely on unsafe JavaScript storage methods within PostgreSQL.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const USER_STORAGE_BUCKETS = [
  'travel-photos',
  'verification-selfies',
  'verification-documents',
  'post-media',
  'story-media',
  'hangout-media',
  'chat-media',
];

async function listAllFilesRecursive(adminStorage, bucketId, prefix) {
  const allFiles = [];
  let offset = 0;
  const limit = 100;

  while (true) {
    const { data: items, error: listError } = await adminStorage
      .from(bucketId)
      .list(prefix, {
        limit,
        offset,
        sortBy: { column: 'name', order: 'asc' },
      });

    if (listError) {
      return { files: allFiles, error: listError };
    }

    if (!items || items.length === 0) {
      break;
    }

    for (const item of items) {
      const itemPath = prefix ? `${prefix}/${item.name}` : item.name;
      // In Supabase Storage, folders have id === null or metadata === null
      if (item.id === null) {
        const sub = await listAllFilesRecursive(adminStorage, bucketId, itemPath);
        if (sub.files.length > 0) {
          allFiles.push(...sub.files);
        }
      } else {
        allFiles.push(itemPath);
      }
    }

    if (items.length < limit) {
      break;
    }
    offset += limit;
  }

  return { files: allFiles, error: null };
}

async function purgeUserBucketObjects(adminStorage, bucketId, userId) {
  try {
    // 1. Recursively find all files under userId directory (with full pagination)
    const { files, error: listError } = await listAllFilesRecursive(adminStorage, bucketId, userId);

    if (listError) {
      console.warn(`[DeleteAccount] Could not list objects in ${bucketId} for user ${userId}:`, listError.message);
      return { success: false, error: listError.message };
    }

    if (!files || files.length === 0) {
      return { success: true, count: 0 };
    }

    // 2. Remove files in batches of 100 (Supabase Storage API batch limit)
    let removedCount = 0;
    const batchSize = 100;
    for (let i = 0; i < files.length; i += batchSize) {
      const batch = files.slice(i, i + batchSize);
      const { error: removeError } = await adminStorage
        .from(bucketId)
        .remove(batch);

      if (removeError) {
        console.warn(`[DeleteAccount] Could not remove files from ${bucketId}:`, removeError.message);
        return { success: false, error: removeError.message, removedSoFar: removedCount };
      }
      removedCount += batch.length;
    }

    return { success: true, count: removedCount };
  } catch (err) {
    console.warn(`[DeleteAccount] Exception purging ${bucketId}:`, err.message);
    return { success: false, error: err.message };
  }
}

/**
 * Purges chat-media objects for a user across all channels.
 *
 * Path structure in chat-media:
 *   ${channelId}/${userId}/${filename}
 *
 * Requirements:
 * 1. Must discover user objects across multiple channels.
 * 2. Must NEVER delete another user's media: only deletes files where
 *    the path has `${userId}/` as the user segment (e.g. `channelId/userId/*`).
 * 3. Handles pagination for both channels and files within channels.
 * 4. Batches file deletion into chunks of 100 per Supabase Storage API limits.
 * 5. Supports discovering channels from both storage bucket inspection AND database channel references.
 */
async function purgeChatMediaObjects(adminClient, userId) {
  const adminStorage = adminClient.storage;
  const bucketId = 'chat-media';

  try {
    const candidateChannels = new Set();

    // 1. Query database for known channels where the user participated or sent messages
    try {
      const [pRes, mRes, gRes] = await Promise.all([
        adminClient.from('conversation_participants').select('conversation_id').eq('user_id', userId),
        adminClient.from('messages').select('conversation_id').eq('sender_id', userId),
        adminClient.from('chat_group_members').select('group_id').eq('user_id', userId),
      ]);

      if (pRes.data) pRes.data.forEach((p) => p.conversation_id && candidateChannels.add(String(p.conversation_id).trim()));
      if (mRes.data) mRes.data.forEach((m) => m.conversation_id && candidateChannels.add(String(m.conversation_id).trim()));
      if (gRes.data) gRes.data.forEach((g) => g.group_id && candidateChannels.add(String(g.group_id).trim()));
    } catch (dbErr) {
      console.warn('[DeleteAccount] Note: Could not query DB for chat channels:', dbErr.message);
    }

    // 2. Also list top-level directories in 'chat-media' with full pagination
    let offset = 0;
    const limit = 100;
    while (true) {
      const { data: rootItems, error: listError } = await adminStorage
        .from(bucketId)
        .list('', {
          limit,
          offset,
          sortBy: { column: 'name', order: 'asc' },
        });

      if (listError) {
        console.warn('[DeleteAccount] Error listing chat-media root folders:', listError.message);
        break;
      }

      if (!rootItems || rootItems.length === 0) {
        break;
      }

      for (const item of rootItems) {
        // Top-level folders in Supabase Storage represent channelId
        if (item.name && item.name !== userId) {
          candidateChannels.add(item.name.trim());
        }
      }

      if (rootItems.length < limit) {
        break;
      }
      offset += limit;
    }

    // 3. Collect all user files across all discovered channels
    const allUserFiles = [];

    // Also check single-folder root prefix (e.g. legacy/direct userId/...)
    const rootUserFiles = await listAllFilesRecursive(adminStorage, bucketId, userId);
    if (!rootUserFiles.error && rootUserFiles.files && rootUserFiles.files.length > 0) {
      allUserFiles.push(...rootUserFiles.files);
    }

    // Iterate through each candidate channel folder
    for (const channelId of candidateChannels) {
      const channelUserPrefix = `${channelId}/${userId}`;
      const { files: channelFiles, error: channelListError } = await listAllFilesRecursive(
        adminStorage,
        bucketId,
        channelUserPrefix
      );

      if (channelListError) {
        console.warn(`[DeleteAccount] Could not list ${channelUserPrefix} in chat-media:`, channelListError.message);
        continue;
      }

      if (channelFiles && channelFiles.length > 0) {
        allUserFiles.push(...channelFiles);
      }
    }

    // 4. Strict Safety Guard: Filter files to ensure NO OTHER USER'S files can ever be deleted
    // Path must either be `${userId}/*` or `${channelId}/${userId}/*`
    const validatedFilesToDelete = allUserFiles.filter((filePath) => {
      const segments = filePath.split('/');
      // Single-folder: segments[0] === userId (e.g. userId/file.jpg)
      // Two-tier channel: segments[1] === userId (e.g. channelId/userId/file.jpg)
      return (segments.length >= 2 && segments[0] === userId) ||
             (segments.length >= 3 && segments[1] === userId);
    });

    if (validatedFilesToDelete.length === 0) {
      return { success: true, count: 0, channelsScanned: candidateChannels.size };
    }

    // Deduplicate file paths
    const uniqueFiles = Array.from(new Set(validatedFilesToDelete));

    // 5. Remove files in batches of 100 (Supabase Storage API batch limit)
    let removedCount = 0;
    const batchSize = 100;
    for (let i = 0; i < uniqueFiles.length; i += batchSize) {
      const batch = uniqueFiles.slice(i, i + batchSize);
      const { error: removeError } = await adminStorage
        .from(bucketId)
        .remove(batch);

      if (removeError) {
        console.warn(`[DeleteAccount] Could not remove chat-media files:`, removeError.message);
        return {
          success: false,
          error: removeError.message,
          removedSoFar: removedCount,
          totalFiles: uniqueFiles.length,
          channelsScanned: candidateChannels.size,
        };
      }
      removedCount += batch.length;
    }

    return {
      success: true,
      count: removedCount,
      channelsScanned: candidateChannels.size,
    };
  } catch (err) {
    console.warn(`[DeleteAccount] Exception purging chat-media:`, err.message);
    return { success: false, error: err.message };
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return new Response(
      JSON.stringify({ success: false, error: 'Method not allowed. Use POST.' }),
      { status: 405, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return new Response(
        JSON.stringify({ success: false, error: 'Unauthorized: Missing or invalid Authorization token' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL') || Deno.env.get('SUPABASE_PROJECT_URL');
    const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY');
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

    if (!supabaseUrl || !serviceRoleKey) {
      console.error('[DeleteAccount] Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY');
      return new Response(
        JSON.stringify({ success: false, error: 'Server configuration error' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // 1. Verify caller identity using their JWT
    const userClient = createClient(supabaseUrl, supabaseAnonKey || serviceRoleKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const { data: { user }, error: authError } = await userClient.auth.getUser();
    if (authError || !user) {
      return new Response(
        JSON.stringify({ success: false, error: 'Unauthorized: Invalid authentication session' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    const userId = user.id;
    const serviceRoleClient = createClient(supabaseUrl, serviceRoleKey);

    // 2. Server-side storage cleanup across all user buckets
    const storageCleanupResults = {};
    for (const bucket of USER_STORAGE_BUCKETS) {
      if (bucket === 'chat-media') {
        storageCleanupResults[bucket] = await purgeChatMediaObjects(serviceRoleClient, userId);
      } else {
        storageCleanupResults[bucket] = await purgeUserBucketObjects(serviceRoleClient.storage, bucket, userId);
      }
    }

    const partialStorageFailure = Object.values(storageCleanupResults).some(
      (res) => res && res.success === false
    );

    // 3. Atomically delete database and auth records via admin RPC
    // Supports Migration 27 parameter name (p_target_user_id) with fallback to Migration 09/24 (target_user_id)
    let { data: rpcResult, error: rpcError } = await serviceRoleClient.rpc('delete_user_account_by_admin', {
      p_target_user_id: userId,
    });

    if (rpcError && rpcError.message && (rpcError.message.includes('p_target_user_id') || rpcError.message.includes('not found') || rpcError.code === '42883')) {
      console.log('[DeleteAccount] Retrying RPC with legacy parameter target_user_id...');
      const fallbackRpc = await serviceRoleClient.rpc('delete_user_account_by_admin', {
        target_user_id: userId,
      });
      rpcResult = fallbackRpc.data;
      rpcError = fallbackRpc.error;
    }

    if (rpcError || (rpcResult && !rpcResult.success)) {
      const errMsg = rpcError?.message || rpcResult?.error || 'Failed to execute database deletion';
      console.error('[DeleteAccount] DB deletion error:', errMsg);
      return new Response(
        JSON.stringify({
          success: false,
          error: errMsg,
          storageCleanup: storageCleanupResults,
          partialStorageFailure,
          storageCleaned: !partialStorageFailure,
        }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    return new Response(
      JSON.stringify({
        success: true,
        partialStorageFailure,
        storageCleaned: !partialStorageFailure,
        message: partialStorageFailure
          ? 'Account and database records deleted, but some storage files could not be removed.'
          : 'Account, data, and storage objects deleted successfully.',
        user_id: userId,
        storageCleanup: storageCleanupResults,
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (error) {
    console.error('[DeleteAccount] Unexpected error:', error);
    return new Response(
      JSON.stringify({ success: false, error: error.message || 'Internal server error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  }
});
