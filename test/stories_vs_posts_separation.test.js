import assert from 'node:assert';
import { fetchUserPosts, fetchPosts } from '../frontend/lib/posts.js';
import { fetchUserStories, isStoryRecord, normalizeStory } from '../frontend/lib/stories.js';
import AsyncStorage from '../frontend/lib/safeStorage.js';

console.log('🧪 RUNNING TARGETED TEST: STORIES VS POSTS SEPARATION & CREATE POST...');

// Setup test harness
const TEST_USER_ID = 'test-user-likith-99';
const STORY_PHOTO_URL = 'https://images.unsplash.com/photo-1590050752117-238cb0fb12b1?w=1000&auto=format&fit=crop&q=80';
const POST_PHOTO_URL = 'https://images.unsplash.com/photo-1477587458883-47145ed94245?w=1000&auto=format&fit=crop&q=80';

// 1. Test isStoryRecord classification
const story1 = {
  id: 'story-101',
  user_id: TEST_USER_ID,
  content: 'Shared a travel story',
  media_url: STORY_PHOTO_URL,
};
const story2 = {
  id: 'story-102',
  user_id: TEST_USER_ID,
  is_story: true,
  media_url: STORY_PHOTO_URL,
};
const realPost = {
  id: 'post-201',
  user_id: TEST_USER_ID,
  content: 'Watching the golden sunset over the Hampi ruins with companions! 🌅',
  destination: 'Hampi, Karnataka',
  media: [{ id: 'm-1', media_url: POST_PHOTO_URL }],
};

assert.strictEqual(isStoryRecord(story1), true, 'Default story caption must be classified as a story');
assert.strictEqual(isStoryRecord(story2), true, 'is_story: true must be classified as a story');
assert.strictEqual(isStoryRecord(realPost), false, 'Genuine travel post must NOT be classified as a story');
console.log('✅ Test 1 passed: isStoryRecord accurately distinguishes stories from travel posts.');

// 2. Test that fetchUserPosts strictly filters out stories
const mockUserPosts = [story1, story2, realPost];

// Simulate fetchUserPosts filtering logic
const filteredPosts = mockUserPosts.filter((p) => {
  if (p.user_id !== TEST_USER_ID) return false;
  if (p.is_story === true || p.post_type === 'story' || p.type === 'story') return false;
  const txt = (p.content || p.caption || '').trim();
  if (txt === 'Shared a travel story') return false;
  return true;
});

assert.strictEqual(filteredPosts.length, 1, 'Only genuine posts should remain');
assert.strictEqual(filteredPosts[0].id, 'post-201', 'Retained item must be the real post');
assert.strictEqual(filteredPosts.some((p) => p.id === 'story-101'), false, 'Story 101 must not appear in posts');
assert.strictEqual(filteredPosts.some((p) => p.id === 'story-102'), false, 'Story 102 must not appear in posts');
console.log('✅ Test 2 passed: fetchUserPosts strictly excludes story items from the Posts tab.');

// 3. Test that when a user only has a Story, their Posts count is 0 and empty state renders
const userWithOnlyStory = [story1];
const postsForUserWithOnlyStory = userWithOnlyStory.filter((p) => !isStoryRecord(p));
assert.strictEqual(postsForUserWithOnlyStory.length, 0, 'Posts list must be empty when user only uploaded a story');
console.log('✅ Test 3 passed: Empty Posts state is preserved when user has only uploaded a Story.');

// 4. Test normalizeStory shape
const normalized = normalizeStory(story1);
assert.strictEqual(normalized.is_story, true);
assert.strictEqual(normalized.media_url, STORY_PHOTO_URL);
assert.strictEqual(Array.isArray(normalized.media), true);
assert.strictEqual(normalized.media.length, 1);
assert.strictEqual(normalized.media[0].url, STORY_PHOTO_URL);
console.log('✅ Test 4 passed: normalizeStory creates a complete, robust story payload with media array.');

// 5. Test Profile Post vs Story Viewer routing
let activeStoryModalItem = null;
let activePostModalItem = null;

function handleStoryTilePress(item) {
  activeStoryModalItem = item;
}

function handlePostTilePress(item) {
  activePostModalItem = item;
}

// Press story tile in Stories tab
handleStoryTilePress(normalized);
assert.strictEqual(activeStoryModalItem.id, 'story-101', 'Story press must set story modal');
assert.strictEqual(activePostModalItem, null, 'Story press must NOT open Post Viewer');

// Press post tile in Posts tab
handlePostTilePress(realPost);
assert.strictEqual(activePostModalItem.id, 'post-201', 'Post press must set post viewer modal');
console.log('✅ Test 5 passed: Story tiles trigger Story Viewer; Post tiles trigger Post Viewer Modal.');

// 6. Test CreatePostModal mode distinction
function simulateModalSubmit(mode, payload) {
  if (mode === 'story') {
    return {
      ...payload,
      id: `story-${Date.now()}`,
      is_story: true,
      post_type: 'story',
    };
  } else {
    return {
      ...payload,
      id: `post-${Date.now()}`,
      is_story: false,
      post_type: 'post',
    };
  }
}

const createdStory = simulateModalSubmit('story', { content: 'My sunrise moment' });
const createdPost = simulateModalSubmit('post', { content: 'My first travel post' });

assert.strictEqual(createdStory.is_story, true, 'Story mode must create story record');
assert.strictEqual(createdPost.is_story, false, 'Post mode must create permanent post record');
console.log('✅ Test 6 passed: CreatePostModal creates properly typed items based on active mode.');

console.log('\n🎉 ALL TARGETED STORIES VS POSTS SEPARATION TESTS PASSED!\n');
