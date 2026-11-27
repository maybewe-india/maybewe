// ============================================================================
// MaybeWe — Spontaneous Solo Traveler Adventure & Icebreaker Quests
// Inspired by public-apis Gamified Travel & Activity concepts
// Designed to encourage real-world interaction, cultural curiosity & memorable trips
// ============================================================================

export const ADVENTURE_QUEST_CATEGORIES = [
  { id: 'all', label: 'All Quests', icon: 'compass-outline' },
  { id: 'culture', label: 'Local Culture', icon: 'library-outline' },
  { id: 'food', label: 'Street Flavors', icon: 'restaurant-outline' },
  { id: 'photo', label: 'Visual Quests', icon: 'camera-outline' },
  { id: 'social', label: 'Traveler Meetup', icon: 'people-outline' },
];

export const CURATED_TRAVEL_QUESTS = [
  {
    id: 'quest_chai_story',
    category: 'culture',
    title: 'The Local Chai Chronicle',
    description: 'Find a traditional street chai stall (tapri). Learn the chai wallah’s favorite destination secret or hometown story while sipping a hot cutting chai.',
    difficulty: 'Easy',
    points: 50,
    icon: 'cafe-outline',
    badge: 'Chai Connoisseur',
    icebreaker: 'Ask: "What is the secret spice blend you use in your monsoon chai?"',
  },
  {
    id: 'quest_sunset_silhouette',
    category: 'photo',
    title: 'Golden Hour Silhouette',
    description: 'Capture a dramatic silhouette photograph of an architectural ruin, ancient tree, or fellow traveler against the setting sun.',
    difficulty: 'Easy',
    points: 75,
    icon: 'camera-outline',
    badge: 'Golden Eye',
    icebreaker: 'Offer to take a great portrait for another solo traveler watching the sunset.',
  },
  {
    id: 'quest_mystery_street_food',
    category: 'food',
    title: 'The Mystery Street Snack',
    description: 'Taste an authentic regional snack or street dish you have never tried before, recommended by a local resident.',
    difficulty: 'Medium',
    points: 100,
    icon: 'restaurant-outline',
    badge: 'Brave Palate',
    icebreaker: 'Ask: "What is the one dish only people who grew up here know about?"',
  },
  {
    id: 'quest_heritage_boulder',
    category: 'culture',
    title: 'Unmarked Monument Hunt',
    description: 'Locate a historical carving, ancient temple pillar, or colonial facade that is not marked on mainstream digital map apps.',
    difficulty: 'Medium',
    points: 120,
    icon: 'map-outline',
    badge: 'Ancient Explorer',
    icebreaker: 'Ask an elder for the folklore surrounding the oldest structure nearby.',
  },
  {
    id: 'quest_solo_duo_swap',
    category: 'social',
    title: 'Traveler Route Exchange',
    description: 'Strike up a conversation with another solo traveler in a cafe or hostel. Swap your single favorite hidden gem from your journey so far.',
    difficulty: 'Easy',
    points: 80,
    icon: 'chatbubbles-outline',
    badge: 'Route Swapper',
    icebreaker: '"Where did you travel from, and what has been your favorite spontaneous moment so far?"',
  },
  {
    id: 'quest_dawn_awakening',
    category: 'photo',
    title: 'The Awakening Town',
    description: 'Wake up before sunrise. Walk through the town or ghats as vendors open their stalls, bells ring, and the first light touches the rooftops.',
    difficulty: 'Hard',
    points: 150,
    icon: 'sunny-outline',
    badge: 'Dawn Wanderer',
    icebreaker: 'Invite your MaybeWe match to join for an early morning tea stroll.',
  },
];

/**
 * Get random or filtered adventure quests for a destination
 */
export function getAdventureQuests(category = 'all') {
  if (category === 'all') {
    return CURATED_TRAVEL_QUESTS;
  }
  return CURATED_TRAVEL_QUESTS.filter(q => q.category === category);
}

/**
 * Generate a destination-customized icebreaker prompt
 */
export function generateDestinationIcebreaker(destinationName) {
  const dest = destinationName || 'this destination';
  const icebreakers = [
    `"What brought you to ${dest}, and what's on your bucket list here today?"`,
    `"Have you found any amazing local food spots in ${dest} yet?"`,
    `"I'm planning to catch the sunset in ${dest} — want to grab a chai and head over?"`,
    `"First time exploring ${dest}? What's been the most surprising thing so far?"`,
  ];
  const idx = Math.floor(Math.random() * icebreakers.length);
  return icebreakers[idx];
}
