// ============================================================================
// MAYBEWE EXPLORE GENUINE PHOTOGRAPHY MAP (lib/exploreImages.js)
// Uses ONLY genuine local destination photography bundled in assets/images
// and verified real editorial photographs from Unsplash (zero AI-generated images).
// ============================================================================

const IMG_ANDAMAN = require('../assets/images/dest_andaman.jpg');
const IMG_AGRA = require('../assets/images/dest_agra.jpg');
const IMG_AMRITSAR = require('../assets/images/dest_amritsar.jpg');
const IMG_BENGALURU = require('../assets/images/dest_bengaluru.jpg');
const IMG_CHENNAI = require('../assets/images/dest_chennai.jpg');
const IMG_DELHI = require('../assets/images/dest_delhi.jpg');
const IMG_GOA = require('../assets/images/dest_goa.jpg');
const IMG_HYDERABAD = require('../assets/images/dest_hyderabad.jpg');
const IMG_JAIPUR = require('../assets/images/dest_jaipur.jpg');
const IMG_KASHMIR = require('../assets/images/dest_kashmir.jpg');
const IMG_KERALA = require('../assets/images/dest_kerala.jpg');
const IMG_KOLKATA = require('../assets/images/dest_kolkata.jpg');
const IMG_KONARK = require('../assets/images/dest_konark.jpg');
const IMG_LADAKH = require('../assets/images/dest_ladakh.jpg');
const IMG_MADURAI = require('../assets/images/dest_madurai.jpg');
const IMG_MANALI = require('../assets/images/dest_manali.jpg');
const IMG_MUMBAI = require('../assets/images/dest_mumbai.jpg');
const IMG_PONDICHERRY = require('../assets/images/destinations/pondicherry.jpg');
const IMG_VARANASI = require('../assets/images/dest_varanasi.jpg');
const IMG_VISAKHAPATNAM = require('../assets/images/dest_visakhapatnam.jpg');

// Genuine editorial Unsplash photographs (not representing specific partnered businesses)
export const EXPLORE_CATEGORY_HERO_IMAGES = {
  cafe: {
    uri: 'https://images.unsplash.com/photo-1554118811-1e0d58224f24?w=1200&auto=format&fit=crop&q=85',
  },
  restaurant: {
    uri: 'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?w=1200&auto=format&fit=crop&q=85',
  },
};

// Genuine Unsplash landscape/landmark photos for states without a dedicated local asset
const UNSPLASH_MOUNTAIN_VALLEY = {
  uri: 'https://images.unsplash.com/photo-1506744038136-46273834b3fb?w=800&auto=format&fit=crop&q=80',
};
const UNSPLASH_COASTAL_ISLAND = {
  uri: 'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?w=800&auto=format&fit=crop&q=80',
};
const UNSPLASH_HERITAGE_TEMPLE = {
  uri: 'https://images.unsplash.com/photo-1599661046289-e31897846e41?w=800&auto=format&fit=crop&q=80',
};
const UNSPLASH_TEA_HILLS = {
  uri: 'https://images.unsplash.com/photo-1588668214407-6ea9a6d8c272?w=800&auto=format&fit=crop&q=80',
};

const STATE_LANDMARK_MAP = {
  'Andhra Pradesh': IMG_VISAKHAPATNAM,
  'Arunachal Pradesh': UNSPLASH_MOUNTAIN_VALLEY,
  'Assam': UNSPLASH_TEA_HILLS,
  'Bihar': IMG_VARANASI,
  'Chhattisgarh': UNSPLASH_MOUNTAIN_VALLEY,
  'Goa': IMG_GOA,
  'Gujarat': UNSPLASH_HERITAGE_TEMPLE,
  'Haryana': IMG_DELHI,
  'Himachal Pradesh': IMG_MANALI,
  'Jharkhand': UNSPLASH_TEA_HILLS,
  'Karnataka': IMG_BENGALURU,
  'Kerala': IMG_KERALA,
  'Madhya Pradesh': UNSPLASH_HERITAGE_TEMPLE,
  'Maharashtra': IMG_MUMBAI,
  'Manipur': UNSPLASH_MOUNTAIN_VALLEY,
  'Meghalaya': UNSPLASH_TEA_HILLS,
  'Mizoram': UNSPLASH_MOUNTAIN_VALLEY,
  'Nagaland': UNSPLASH_MOUNTAIN_VALLEY,
  'Odisha': IMG_KONARK,
  'Punjab': IMG_AMRITSAR,
  'Rajasthan': IMG_JAIPUR,
  'Sikkim': UNSPLASH_MOUNTAIN_VALLEY,
  'Tamil Nadu': IMG_MADURAI,
  'Telangana': IMG_HYDERABAD,
  'Tripura': UNSPLASH_HERITAGE_TEMPLE,
  'Uttar Pradesh': IMG_AGRA,
  'Uttarakhand': IMG_MANALI,
  'West Bengal': IMG_KOLKATA,
  'Andaman and Nicobar Islands': IMG_ANDAMAN,
  'Chandigarh': IMG_AMRITSAR,
  'Dadra and Nagar Haveli and Daman and Diu': UNSPLASH_COASTAL_ISLAND,
  'Delhi': IMG_DELHI,
  'Jammu and Kashmir': IMG_KASHMIR,
  'Ladakh': IMG_LADAKH,
  'Lakshadweep': UNSPLASH_COASTAL_ISLAND,
  'Puducherry': IMG_PONDICHERRY,
};

export function getStateLandmarkImage(stateName) {
  if (!stateName) return IMG_BENGALURU;
  return STATE_LANDMARK_MAP[stateName] || IMG_CHENNAI;
}
