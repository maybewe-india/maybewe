// ============================================================================
// TARGETED REGRESSION TEST: STORY VIEWER MEDIA EXTRACTION & RESOLUTION
// File: test/story_viewer.test.js
// Tests media extraction across all Supabase/local post shapes, video detection,
// and prevention of blank screens in PostDetailModal.
// ============================================================================

import assert from 'node:assert/strict';
import { getPostMediaList } from '../frontend/lib/posts.js';

console.log('🧪 RUNNING TARGETED REGRESSION TEST: STORY VIEWER MEDIA RESOLUTION...\n');

// Test 1: Supabase joined post_media objects
{
  const supabasePost = {
    id: 'post-123',
    user_id: 'user-likith',
    destination: 'Coorg, Karnataka',
    media: [
      { id: 'm-1', media_url: 'https://demo.supabase.co/storage/v1/object/public/post-media/user-1/post_1.jpg', caption: 'Sunset' },
      { id: 'm-2', media_url: 'https://demo.supabase.co/storage/v1/object/public/post-media/user-1/post_2.jpg', caption: 'Trek' },
    ],
  };

  const list = getPostMediaList(supabasePost);
  assert.equal(list.length, 2, 'Must extract exactly 2 media items');
  assert.equal(list[0].url, 'https://demo.supabase.co/storage/v1/object/public/post-media/user-1/post_1.jpg');
  assert.equal(list[0].type, 'image');
  assert.equal(list[1].url, 'https://demo.supabase.co/storage/v1/object/public/post-media/user-1/post_2.jpg');

  console.log('✅ Test 1 passed: Supabase post_media objects correctly resolved to valid image URLs.');
}

// Test 2: Raw string URLs in post.media array
{
  const rawStringPost = {
    id: 'post-456',
    media: [
      'https://images.unsplash.com/photo-1590050752117?w=1000',
      'https://images.unsplash.com/photo-151234387978?w=1000',
    ],
  };

  const list = getPostMediaList(rawStringPost);
  assert.equal(list.length, 2);
  assert.equal(list[0].url, 'https://images.unsplash.com/photo-1590050752117?w=1000');
  assert.equal(list[1].url, 'https://images.unsplash.com/photo-151234387978?w=1000');

  console.log('✅ Test 2 passed: Raw string URLs in post.media safely normalized.');
}

// Test 3: Legacy or fallback media_urls / media_url / image_url single fields
{
  const singleMediaUrlPost = {
    id: 'post-single',
    media_url: 'https://demo.supabase.co/storage/v1/object/public/post-media/single.jpg',
  };
  const list1 = getPostMediaList(singleMediaUrlPost);
  assert.equal(list1.length, 1);
  assert.equal(list1[0].url, 'https://demo.supabase.co/storage/v1/object/public/post-media/single.jpg');

  const imageUrlPost = {
    id: 'post-image-url',
    image_url: 'https://demo.supabase.co/storage/v1/object/public/post-media/photo.png',
  };
  const list2 = getPostMediaList(imageUrlPost);
  assert.equal(list2.length, 1);
  assert.equal(list2[0].url, 'https://demo.supabase.co/storage/v1/object/public/post-media/photo.png');

  const mediaUrlsArrayPost = {
    id: 'post-media-urls',
    media_urls: ['https://demo.supabase.co/storage/v1/object/public/post-media/array.jpg'],
  };
  const list3 = getPostMediaList(mediaUrlsArrayPost);
  assert.equal(list3.length, 1);
  assert.equal(list3[0].url, 'https://demo.supabase.co/storage/v1/object/public/post-media/array.jpg');

  console.log('✅ Test 3 passed: Fallback single URL fields (media_url, image_url, media_urls) resolved.');
}

// Test 4: Video detection
{
  const videoPost = {
    id: 'post-video',
    media: [
      { id: 'v-1', media_url: 'https://demo.supabase.co/storage/v1/object/public/post-media/waterfall.mp4' },
      { id: 'v-2', media_url: 'https://demo.supabase.co/storage/v1/object/public/post-media/landscape.jpg' },
    ],
  };

  const list = getPostMediaList(videoPost);
  assert.equal(list.length, 2);
  assert.equal(list[0].type, 'video', 'MP4 must be tagged with type video');
  assert.equal(list[1].type, 'image', 'JPG must be tagged with type image');

  console.log('✅ Test 4 passed: Video format (.mp4) accurately differentiated from still photos.');
}

// Test 5: Empty / malformed post handling
{
  assert.deepEqual(getPostMediaList(null), []);
  assert.deepEqual(getPostMediaList({}), []);
  assert.deepEqual(getPostMediaList({ media: [] }), []);
  assert.deepEqual(getPostMediaList({ media: [{}] }), []);
  assert.deepEqual(getPostMediaList({ media: ['   '] }), []);

  console.log('✅ Test 5 passed: Empty and malformed media payloads safely resolve to empty list without throwing.');
}

console.log('\n🎉 ALL TARGETED STORY VIEWER TESTS PASSED!\n');
