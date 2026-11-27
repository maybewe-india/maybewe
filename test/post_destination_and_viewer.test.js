import assert from 'node:assert';
import {
  fetchPosts,
  fetchUserPosts,
  createPost,
  deletePost,
  togglePostLike,
  fetchPostComments,
  createPostComment,
  deletePostComment,
  POST_LOCATIONS_STORAGE_KEY,
  POST_COMMENTS_STORAGE_KEY,
} from '../frontend/lib/posts.js';
import { fetchUserStories, isStoryRecord } from '../frontend/lib/stories.js';
import { searchNominatimPlaces } from '../frontend/lib/locationService.js';
import AsyncStorage from '../frontend/lib/safeStorage.js';

console.log('🧪 RUNNING COMPREHENSIVE TESTS: POST & DESTINATION LOCATION FLOW...');

const TEST_USER = {
  id: 'user-dest-tester-101',
  name: 'Aarav Patel',
  username: '@aaravpatel',
  avatar_url: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=500',
  city: 'Bengaluru',
};

// 1. Destination Search test
console.log('\n--- 1. Real Destination Search & Fallback ---');
const searchResults = await searchNominatimPlaces('Bengaluru');
assert.strictEqual(Array.isArray(searchResults), true, 'Search results must be an array');
assert.strictEqual(searchResults.length > 0, true, 'Search should return matching places');
const firstResult = searchResults[0];
assert.strictEqual(typeof firstResult.name, 'string', 'Place must have a name');
assert.strictEqual(typeof firstResult.latitude, 'number', 'Place must have numeric latitude');
assert.strictEqual(typeof firstResult.longitude, 'number', 'Place must have numeric longitude');
console.log(`✅ Test 1 passed: Destination search returned "${firstResult.name}" at [${firstResult.latitude}, ${firstResult.longitude}]`);

// 2. Create post with structured location
console.log('\n--- 2. Create Post With Structured Location ---');
const postWithLocData = {
  userId: TEST_USER.id,
  userName: TEST_USER.name,
  userAvatar: TEST_USER.avatar_url,
  content: 'Watching the morning mist roll over Cubbon Park bamboo groves! 🌿',
  destination: firstResult.name,
  latitude: firstResult.latitude,
  longitude: firstResult.longitude,
  address: firstResult.address || firstResult.display_name,
  location_data: firstResult,
  mediaUrls: ['https://images.unsplash.com/photo-1590050752117-238cb0fb12b1?w=1000'],
};

const createdPostWithLoc = await createPost(postWithLocData);
assert.strictEqual(createdPostWithLoc.success, true);
assert.strictEqual(createdPostWithLoc.destination, firstResult.name);
assert.strictEqual(createdPostWithLoc.latitude, firstResult.latitude);
assert.strictEqual(createdPostWithLoc.longitude, firstResult.longitude);
assert.strictEqual(Boolean(createdPostWithLoc.location_data), true);
console.log(`✅ Test 2 passed: Post created with destination "${createdPostWithLoc.destination}" and coordinates [${createdPostWithLoc.latitude}, ${createdPostWithLoc.longitude}]`);

// 3. Create post without location (location is optional)
console.log('\n--- 3. Create Post Without Location (Optional Location) ---');
const postWithoutLocData = {
  userId: TEST_USER.id,
  userName: TEST_USER.name,
  userAvatar: TEST_USER.avatar_url,
  content: 'Cozy evening with travel books and hot ginger chai.',
  destination: null,
  latitude: null,
  longitude: null,
  location_data: null,
  mediaUrls: ['https://images.unsplash.com/photo-1477587458883-47145ed94245?w=1000'],
};

const createdPostNoLoc = await createPost(postWithoutLocData);
assert.strictEqual(createdPostNoLoc.success, true);
assert.strictEqual(createdPostNoLoc.latitude, null);
assert.strictEqual(createdPostNoLoc.longitude, null);
console.log('✅ Test 3 passed: Post successfully created without location data.');

// 4. Persistence & Reopening: Verify location data survives reloading
console.log('\n--- 4. Location Data Persistence Across Reopening ---');
const reloadedPosts = await fetchPosts();
const reloadedTargetPost = reloadedPosts.find((p) => p.id === createdPostWithLoc.id);
assert.strictEqual(Boolean(reloadedTargetPost), true, 'Post must be found after re-fetching');
assert.strictEqual(reloadedTargetPost.destination, firstResult.name);
assert.strictEqual(reloadedTargetPost.latitude, firstResult.latitude);
assert.strictEqual(reloadedTargetPost.longitude, firstResult.longitude);
console.log('✅ Test 4 passed: Post location and coordinates completely survived storage reload.');

// 5. Stories vs Posts Separation
console.log('\n--- 5. Stories vs Posts Separation ---');
const userPostsOnly = await fetchUserPosts(TEST_USER.id);
assert.strictEqual(userPostsOnly.every((p) => !isStoryRecord(p)), true, 'fetchUserPosts must strictly exclude story records');
assert.strictEqual(userPostsOnly.some((p) => p.id === createdPostWithLoc.id), true, 'Genuine post must appear in fetchUserPosts');
console.log('✅ Test 5 passed: Genuine posts retrieved; stories excluded from Posts tab.');

// 6. Like and Unlike Actions
console.log('\n--- 6. Like / Unlike Actions ---');
const likeRes1 = await togglePostLike(createdPostWithLoc.id, 'viewer-user-202', 'Companion');
assert.strictEqual(likeRes1.liked, true, 'First toggle must like the post');
assert.strictEqual(likeRes1.likeCount >= 1, true, 'Like count must increment');

const likeRes2 = await togglePostLike(createdPostWithLoc.id, 'viewer-user-202', 'Companion');
assert.strictEqual(likeRes2.liked, false, 'Second toggle must unlike the post');
console.log('✅ Test 6 passed: Like and Unlike toggle accurately updates like state and count.');

// 7. Working Comments (Create, Fetch, Delete)
console.log('\n--- 7. Working Comments System ---');
const comment1 = await createPostComment(
  createdPostWithLoc.id,
  'commenter-303',
  'The morning light in Cubbon Park is truly magical! Great shot!',
  { name: 'Diya Sen', username: '@diyasen', avatar_url: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=500' }
);
assert.strictEqual(Boolean(comment1.id), true, 'Comment must have an ID');
assert.strictEqual(comment1.content, 'The morning light in Cubbon Park is truly magical! Great shot!');
assert.strictEqual(comment1.user_name, 'Diya Sen');

const postComments = await fetchPostComments(createdPostWithLoc.id);
assert.strictEqual(postComments.length >= 1, true, 'Comments list must contain added comment');
const retrievedComment = postComments.find((c) => c.id === comment1.id);
assert.strictEqual(Boolean(retrievedComment), true, 'Added comment must be retrieved');
assert.strictEqual(retrievedComment.content, comment1.content);

// Delete comment
const delCommentRes = await deletePostComment(createdPostWithLoc.id, comment1.id, 'commenter-303');
assert.strictEqual(delCommentRes.success, true);
const postCommentsAfterDel = await fetchPostComments(createdPostWithLoc.id);
assert.strictEqual(postCommentsAfterDel.some((c) => c.id === comment1.id), false, 'Deleted comment must be removed');
console.log('✅ Test 7 passed: Real comments create, fetch, and delete verified end-to-end.');

// 8. Map Navigation Parameter Generation
console.log('\n--- 8. Map Navigation Destination Payload ---');
function buildMapNavParams(post) {
  const lat = post.latitude || post.location_data?.latitude;
  const lng = post.longitude || post.location_data?.longitude;
  return {
    pathname: '/(tabs)/discovery',
    params: {
      destination: post.destination,
      name: post.destination,
      lat: lat ? String(lat) : '',
      lng: lng ? String(lng) : '',
      address: post.address || post.location_data?.address || '',
    },
  };
}

const mapNav = buildMapNavParams(createdPostWithLoc);
assert.strictEqual(mapNav.pathname, '/(tabs)/discovery');
assert.strictEqual(mapNav.params.destination, firstResult.name);
assert.strictEqual(parseFloat(mapNav.params.lat), firstResult.latitude);
assert.strictEqual(parseFloat(mapNav.params.lng), firstResult.longitude);
console.log(`✅ Test 8 passed: Destination pill generates exact map route parameters for [${mapNav.params.lat}, ${mapNav.params.lng}].`);

// 9. Post Owner Deletion
console.log('\n--- 9. Post Owner Deletion ---');
const delRes = await deletePost(createdPostWithLoc.id, TEST_USER.id);
assert.strictEqual(delRes.success, true);
const postsAfterDel = await fetchPosts();
assert.strictEqual(postsAfterDel.some((p) => p.id === createdPostWithLoc.id), false, 'Deleted post must no longer exist');
console.log('✅ Test 9 passed: Post owner deletion confirmed.');

console.log('\n🎉 ALL 9/9 POST & DESTINATION LOCATION TESTS PASSED!\n');
