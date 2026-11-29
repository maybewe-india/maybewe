// ============================================================================
// MaybeWe — India Places & Experiences Master Dataset
// Phase A: Authentic Places spanning genuine destination categories
// Fully localized for Indian destinations with accurate INR pricing
// Note: Commercial cafes and restaurants are excluded from local hardcoded datasets.
// Only manually approved, authenticated partner businesses from database appear in app.
// ============================================================================

export const PLACE_CATEGORIES = [
  {
    "id": "cafes",
    "name": "Cafes",
    "icon": "cafe-outline",
    "description": "Artisan roasteries, beach shacks & heritage tea rooms"
  },
  {
    "id": "restaurants",
    "name": "Restaurants",
    "icon": "restaurant-outline",
    "description": "Coastal thalis, royal culinary dining & street food trail"
  },
  {
    "id": "stays",
    "name": "Stays",
    "icon": "bed-outline",
    "description": "Boutique havelis, luxury eco-resorts & scenic homestays"
  },
  {
    "id": "activities",
    "name": "Activities",
    "icon": "bicycle-outline",
    "description": "Guided sunrise walks, water sports & boat rides"
  },
  {
    "id": "attractions",
    "name": "Attractions",
    "icon": "landmark-outline",
    "description": "UNESCO world heritage sites, forts & palaces"
  },
  {
    "id": "experiences",
    "name": "Experiences",
    "icon": "sparkles-outline",
    "description": "Ganga aarti rituals, houseboat cruises & tea tastings"
  },
  {
    "id": "adventure",
    "name": "Adventure",
    "icon": "compass-outline",
    "description": "High-altitude treks, paragliding & desert safaris"
  },
  {
    "id": "culture",
    "name": "Culture",
    "icon": "color-palette-outline",
    "description": "Classical dance recitals, craft clusters & tribal arts"
  },
  {
    "id": "luxury",
    "name": "Luxury",
    "icon": "diamond-outline",
    "description": "Heritage palace dining, private yacht charters & wellness spas"
  },
  {
    "id": "photography",
    "name": "Photography",
    "icon": "camera-outline",
    "description": "Golden hour viewpoints, architectural geometry & vistas"
  },
  {
    "id": "nature",
    "name": "Nature",
    "icon": "leaf-outline",
    "description": "Spice plantations, emerald backwaters & wildlife sanctuaries"
  },
  {
    "id": "nightlife",
    "name": "Nightlife",
    "icon": "moon-outline",
    "description": "Sunset beach lounges, jazz bistros & night markets"
  },
  {
    "id": "shopping",
    "name": "Shopping",
    "icon": "bag-handle-outline",
    "description": "Silk bazaars, gemstone jewelers & artisanal handicrafts"
  }
];

export const PLACES_DATA = [
  {
    "id": "place-goa-002",
    "name": "Cabo de Rama Fort & Cliff Overlook",
    "slug": "cabo-de-rama-cliff-goa",
    "destination": "Goa",
    "state": "Goa",
    "category": "Attractions",
    "categoryIds": [
      "attractions",
      "photography",
      "nature"
    ],
    "description": "Ancient cliffside fortress in South Goa offering panoramic vistas of the azure Arabian Sea meeting white rock promontories.",
    "min_price": 0,
    "max_price": 0,
    "currency": "INR",
    "rating": 4.9,
    "review_count": 840,
    "highlights": [
      "Cliff Sunset",
      "Sea Breeze",
      "Free Entry",
      "Ancient Ramparts"
    ],
    "best_time_to_visit": "Sunset 4:30 PM – 6:30 PM",
    "opening_hours": "09:00 AM – 06:00 PM",
    "address": "Canaguinim, South Goa 403703",
    "latitude": 15.0886,
    "longitude": 73.9214,
    "image_url": "https://images.unsplash.com/photo-1512343879784-a960bf40e7f2?w=1200&auto=format&fit=crop&q=85",
    "images": [
      "https://images.unsplash.com/photo-1512343879784-a960bf40e7f2?w=1200&auto=format&fit=crop&q=85",
      "https://images.unsplash.com/photo-1507525428034-b723cf961d3e?w=1200&auto=format&fit=crop&q=85"
    ],
    "is_verified": true,
    "is_trending": false,
    "is_popular": true,
    "is_hidden_gem": true
  },
  {
    "id": "place-goa-004",
    "name": "Kayaking in Sal Backwaters at Dawn",
    "slug": "kayaking-sal-backwaters-goa",
    "destination": "Goa",
    "state": "Goa",
    "category": "Adventure",
    "categoryIds": [
      "adventure",
      "nature",
      "experiences"
    ],
    "description": "Paddle through serene mangrove estuaries at dawn, spotting kingfishers, egrets, and smooth otters in mirror-calm river waters.",
    "min_price": 1200,
    "max_price": 1800,
    "currency": "INR",
    "rating": 4.9,
    "review_count": 310,
    "highlights": [
      "Morning Tranquility",
      "Mangrove Forest",
      "Bird Watching",
      "Certified Guide"
    ],
    "best_time_to_visit": "Dawn 06:15 AM",
    "opening_hours": "06:00 AM – 09:30 AM",
    "address": "Betul Jetty, South Goa 403723",
    "latitude": 15.1481,
    "longitude": 73.9554,
    "image_url": "https://images.unsplash.com/photo-1544551763-46a013bb70d5?w=1200&auto=format&fit=crop&q=85",
    "images": [
      "https://images.unsplash.com/photo-1544551763-46a013bb70d5?w=1200&auto=format&fit=crop&q=85"
    ],
    "is_verified": true,
    "is_trending": true,
    "is_popular": false,
    "is_hidden_gem": true
  },
  {
    "id": "place-goa-005",
    "name": "Ahilya by the Sea Heritage Villa",
    "slug": "ahilya-by-the-sea-goa",
    "destination": "Goa",
    "state": "Goa",
    "category": "Stays",
    "categoryIds": [
      "stays",
      "luxury"
    ],
    "description": "An intimate family-owned boutique sanctuary tucked away in Dolphin Bay, Nerul. Handcrafted antique decor, plunge pools, and private ocean access.",
    "min_price": 18000,
    "max_price": 32000,
    "currency": "INR",
    "rating": 4.9,
    "review_count": 190,
    "highlights": [
      "Seafront Estate",
      "Infinity Pool",
      "Private Chef",
      "Heritage Portuguese Arch"
    ],
    "best_time_to_visit": "All year",
    "opening_hours": "24 Hours",
    "address": "Coco Beach, Nerul, Bardez, Goa 403109",
    "latitude": 15.5031,
    "longitude": 73.7844,
    "image_url": "https://images.unsplash.com/photo-1566073771259-6a8506099945?w=1200&auto=format&fit=crop&q=85",
    "images": [
      "https://images.unsplash.com/photo-1566073771259-6a8506099945?w=1200&auto=format&fit=crop&q=85"
    ],
    "is_verified": true,
    "is_trending": false,
    "is_popular": true,
    "is_hidden_gem": true
  },
  {
    "id": "place-jpr-001",
    "name": "Hawa Mahal Palace of Winds",
    "slug": "hawa-mahal-jaipur",
    "destination": "Jaipur",
    "state": "Rajasthan",
    "category": "Attractions",
    "categoryIds": [
      "attractions",
      "culture",
      "photography"
    ],
    "description": "Five-storey honeycomb pink sandstone facade built in 1799 with 953 intricately carved jharokhas that allowed royal women to observe street festivals.",
    "min_price": 50,
    "max_price": 200,
    "currency": "INR",
    "rating": 4.8,
    "review_count": 1420,
    "highlights": [
      "Pink City Landmark",
      "953 Jharokhas",
      "Sunrise Photography",
      "Architectural Marvel"
    ],
    "best_time_to_visit": "Morning 7:30 AM for golden sunrise light",
    "opening_hours": "09:00 AM – 05:00 PM",
    "address": "Hawa Mahal Rd, Badi Choupad, J.D.A. Market, Pink City, Jaipur 302002",
    "latitude": 26.9239,
    "longitude": 75.8267,
    "image_url": "https://images.unsplash.com/photo-1599661046289-e31897846e41?w=1200&auto=format&fit=crop&q=85",
    "images": [
      "https://images.unsplash.com/photo-1599661046289-e31897846e41?w=1200&auto=format&fit=crop&q=85"
    ],
    "is_verified": true,
    "is_trending": true,
    "is_popular": true,
    "is_hidden_gem": false
  },
  {
    "id": "place-jpr-003",
    "name": "Anokhi Museum of Hand Printing",
    "slug": "anokhi-museum-jaipur",
    "destination": "Jaipur",
    "state": "Rajasthan",
    "category": "Culture",
    "categoryIds": [
      "culture",
      "experiences",
      "shopping"
    ],
    "description": "Housed in a restored 400-year-old haveli near Amber Fort, celebrating the traditional Rajasthani craft of hand block printing with master artisans.",
    "min_price": 80,
    "max_price": 150,
    "currency": "INR",
    "rating": 4.8,
    "review_count": 290,
    "highlights": [
      "Live Block Printing Demo",
      "Restored Haveli",
      "Artisan Shop",
      "Quiet Ambience"
    ],
    "best_time_to_visit": "Afternoon 1:30 PM – 4:00 PM",
    "opening_hours": "10:30 AM – 05:00 PM (Closed Mondays)",
    "address": "Anokhi Haveli, Kheri Gate, Amer, Jaipur 302028",
    "latitude": 26.9897,
    "longitude": 75.8569,
    "image_url": "https://images.unsplash.com/photo-1600585154340-be6161a56a0c?w=1200&auto=format&fit=crop&q=85",
    "images": [
      "https://images.unsplash.com/photo-1600585154340-be6161a56a0c?w=1200&auto=format&fit=crop&q=85"
    ],
    "is_verified": true,
    "is_trending": false,
    "is_popular": false,
    "is_hidden_gem": true
  },
  {
    "id": "place-mnl-001",
    "name": "Jogini Waterfall Trek",
    "slug": "jogini-waterfall-manali",
    "destination": "Manali",
    "state": "Himachal Pradesh",
    "category": "Adventure",
    "categoryIds": [
      "adventure",
      "nature",
      "photography"
    ],
    "description": "Scenic 4 km alpine walking trail beginning at Vashisht village, winding through pine apple orchards and wooden sacred shrines to a 150-ft cascading waterfall.",
    "min_price": 0,
    "max_price": 0,
    "currency": "INR",
    "rating": 4.9,
    "review_count": 980,
    "highlights": [
      "Alpine Pine Trail",
      "Gushing Cascade",
      "Valley Panorama",
      "Free Trek"
    ],
    "best_time_to_visit": "Morning 8:00 AM – 12:00 PM",
    "opening_hours": "Daylight hours",
    "address": "Vashisht, Manali, Himachal Pradesh 175103",
    "latitude": 32.2612,
    "longitude": 77.1951,
    "image_url": "https://images.unsplash.com/photo-1506744038136-46273834b3fb?w=1200&auto=format&fit=crop&q=85",
    "images": [
      "https://images.unsplash.com/photo-1506744038136-46273834b3fb?w=1200&auto=format&fit=crop&q=85"
    ],
    "is_verified": true,
    "is_trending": true,
    "is_popular": true,
    "is_hidden_gem": false
  },
  {
    "id": "place-mnl-003",
    "name": "Naggar Castle & Roerich Art Estate",
    "slug": "naggar-castle-manali",
    "destination": "Manali",
    "state": "Himachal Pradesh",
    "category": "Culture",
    "categoryIds": [
      "culture",
      "attractions",
      "photography"
    ],
    "description": "Medieval 15th-century wood and stone palace built with earthquake-resistant Kathkuni technique, overlooking the entire Kullu Valley and Beas river.",
    "min_price": 50,
    "max_price": 150,
    "currency": "INR",
    "rating": 4.8,
    "review_count": 490,
    "highlights": [
      "Kathkuni Architecture",
      "Valley Viewpoint",
      "Nicholas Roerich Gallery",
      "Heritage Courtyard"
    ],
    "best_time_to_visit": "Midday 11:00 AM – 3:00 PM",
    "opening_hours": "09:00 AM – 06:00 PM",
    "address": "Naggar, Kullu Valley, Himachal Pradesh 175130",
    "latitude": 32.1388,
    "longitude": 77.1645,
    "image_url": "https://images.unsplash.com/photo-1588668214407-6ea9a6d8c272?w=1200&auto=format&fit=crop&q=85",
    "images": [
      "https://images.unsplash.com/photo-1588668214407-6ea9a6d8c272?w=1200&auto=format&fit=crop&q=85"
    ],
    "is_verified": true,
    "is_trending": false,
    "is_popular": true,
    "is_hidden_gem": true
  },
  {
    "id": "place-ksm-001",
    "name": "Dawn Shikara Voyage on Dal Lake",
    "slug": "dal-lake-shikara-srinagar",
    "destination": "Kashmir",
    "state": "Jammu & Kashmir",
    "category": "Experiences",
    "categoryIds": [
      "experiences",
      "photography",
      "nature"
    ],
    "description": "Glide across the glassy morning surface of Dal Lake through floating vegetable gardens, lotus leaves, and misty reflections of the Zabarwan range.",
    "min_price": 700,
    "max_price": 1400,
    "currency": "INR",
    "rating": 4.9,
    "review_count": 1120,
    "highlights": [
      "Floating Market",
      "Sunrise Mist",
      "Kashmiri Kahwa onboard",
      "Traditional Wooden Boat"
    ],
    "best_time_to_visit": "Dawn 05:45 AM – 07:30 AM",
    "opening_hours": "05:30 AM – 08:30 PM",
    "address": "Boulevard Road, Dal Gate, Srinagar 190001",
    "latitude": 34.0837,
    "longitude": 74.8322,
    "image_url": "https://images.unsplash.com/photo-1595815771614-ade9d652a65d?w=1200&auto=format&fit=crop&q=85",
    "images": [
      "https://images.unsplash.com/photo-1595815771614-ade9d652a65d?w=1200&auto=format&fit=crop&q=85"
    ],
    "is_verified": true,
    "is_trending": true,
    "is_popular": true,
    "is_hidden_gem": false
  },
  {
    "id": "place-vns-001",
    "name": "Dashashwamedh Ghat Evening Ganga Aarti",
    "slug": "dashashwamedh-ghat-aarti-varanasi",
    "destination": "Varanasi",
    "state": "Uttar Pradesh",
    "category": "Experiences",
    "categoryIds": [
      "experiences",
      "culture",
      "photography"
    ],
    "description": "The world-famous synchronized brass lamp prayer ceremony performed by young priests at sunset on the sacred steps of the River Ganga.",
    "min_price": 0,
    "max_price": 400,
    "currency": "INR",
    "rating": 5,
    "review_count": 2300,
    "highlights": [
      "Brass Lamp Ritual",
      "Chanting & Bells",
      "Boat View Available",
      "Spiritual Core"
    ],
    "best_time_to_visit": "Sunset 6:30 PM (Arrive by 5:45 PM for seats)",
    "opening_hours": "Daily at Sunset",
    "address": "Dashashwamedh Ghat, Godowlia, Varanasi, Uttar Pradesh 221001",
    "latitude": 25.3076,
    "longitude": 83.0104,
    "image_url": "https://images.unsplash.com/photo-1561361513-2d000a50f0dc?w=1200&auto=format&fit=crop&q=85",
    "images": [
      "https://images.unsplash.com/photo-1561361513-2d000a50f0dc?w=1200&auto=format&fit=crop&q=85"
    ],
    "is_verified": true,
    "is_trending": true,
    "is_popular": true,
    "is_hidden_gem": false
  },
  {
    "id": "place-udp-001",
    "name": "City Palace Complex & Zenana Mahal",
    "slug": "city-palace-udaipur",
    "destination": "Udaipur",
    "state": "Rajasthan",
    "category": "Attractions",
    "categoryIds": [
      "attractions",
      "culture",
      "photography",
      "luxury"
    ],
    "description": "Largest palace complex in Rajasthan, built over 400 years on the eastern bank of Lake Pichola. Mirror work, peacock mosaics, and royal vintage cars.",
    "min_price": 330,
    "max_price": 800,
    "currency": "INR",
    "rating": 4.9,
    "review_count": 1890,
    "highlights": [
      "Lake Pichola Vistas",
      "Peacock Courtyard",
      "Royal Museum",
      "Mewar Heritage"
    ],
    "best_time_to_visit": "Morning 9:30 AM – 1:00 PM",
    "opening_hours": "09:00 AM – 05:30 PM",
    "address": "Old City, Udaipur, Rajasthan 313001",
    "latitude": 24.5764,
    "longitude": 73.6835,
    "image_url": "https://images.unsplash.com/photo-1615836245337-f5b9b2303f10?w=1200&auto=format&fit=crop&q=85",
    "images": [
      "https://images.unsplash.com/photo-1615836245337-f5b9b2303f10?w=1200&auto=format&fit=crop&q=85"
    ],
    "is_verified": true,
    "is_trending": true,
    "is_popular": true,
    "is_hidden_gem": false
  },
  {
    "id": "place-ker-001",
    "name": "Kolukkumalai Sunrise Organic Tea Trail",
    "slug": "kolukkumalai-tea-estate-kerala",
    "destination": "Kerala",
    "state": "Kerala",
    "category": "Adventure",
    "categoryIds": [
      "adventure",
      "nature",
      "photography",
      "experiences"
    ],
    "description": "Perched at 7,900 ft above sea level, Kolukkumalai is the highest organic tea plantation on planet Earth. 4x4 rugged Jeep climb above cloud inversions.",
    "min_price": 1500,
    "max_price": 2500,
    "currency": "INR",
    "rating": 5,
    "review_count": 870,
    "highlights": [
      "Highest Tea Estate on Earth",
      "Cloud Inversion Sunrise",
      "4x4 Jeep Safari",
      "Orthodox Tea Factory"
    ],
    "best_time_to_visit": "Pre-dawn 04:30 AM Jeep pickup",
    "opening_hours": "05:00 AM – 06:00 PM",
    "address": "Kottakudi, Near Munnar, Kerala 685615",
    "latitude": 10.0828,
    "longitude": 77.2514,
    "image_url": "https://images.unsplash.com/photo-1590050752117-238cb0fb12b1?w=1200&auto=format&fit=crop&q=85",
    "images": [
      "https://images.unsplash.com/photo-1590050752117-238cb0fb12b1?w=1200&auto=format&fit=crop&q=85"
    ],
    "is_verified": true,
    "is_trending": true,
    "is_popular": true,
    "is_hidden_gem": true
  },
  {
    "id": "place-ldk-001",
    "name": "Thiksey Monastery Sunrise Puja",
    "slug": "thiksey-monastery-ladakh",
    "destination": "Ladakh",
    "state": "Ladakh",
    "category": "Culture",
    "categoryIds": [
      "culture",
      "attractions",
      "photography",
      "experiences"
    ],
    "description": "Twelve-storey whitewashed complex resembling Tibet’s Potala Palace. Features a two-storey gold statue of Maitreya Buddha and resonant morning horn chanting.",
    "min_price": 50,
    "max_price": 100,
    "currency": "INR",
    "rating": 4.9,
    "review_count": 670,
    "highlights": [
      "Maitreya Buddha Statue",
      "Morning Horn Chanting",
      "Potala Architecture",
      "Indus Valley View"
    ],
    "best_time_to_visit": "Dawn Puja 06:00 AM",
    "opening_hours": "06:00 AM – 06:00 PM",
    "address": "Leh Manali Hwy, Thiksey, Ladakh 194201",
    "latitude": 34.0583,
    "longitude": 77.6667,
    "image_url": "https://images.unsplash.com/photo-1588668214407-6ea9a6d8c272?w=1200&auto=format&fit=crop&q=85",
    "images": [
      "https://images.unsplash.com/photo-1588668214407-6ea9a6d8c272?w=1200&auto=format&fit=crop&q=85"
    ],
    "is_verified": true,
    "is_trending": true,
    "is_popular": true,
    "is_hidden_gem": false
  },
  {
    "id": "place-ldk-002",
    "name": "Pangong Tso Crystal Shoreline",
    "slug": "pangong-tso-ladakh",
    "destination": "Ladakh",
    "state": "Ladakh",
    "category": "Nature",
    "categoryIds": [
      "nature",
      "photography",
      "adventure"
    ],
    "description": "High-altitude endorheic lake extending from India to Tibet at 14,270 ft. The saline waters famously shift color from turquoise green to royal cobalt.",
    "min_price": 400,
    "max_price": 800,
    "currency": "INR",
    "rating": 5,
    "review_count": 1420,
    "highlights": [
      "Cobalt Blue Waters",
      "14,270 ft Altitude",
      "Stargazing Dark Sky",
      "Marmot Colony"
    ],
    "best_time_to_visit": "Afternoon 2:00 PM – 5:00 PM for peak colors",
    "opening_hours": "Daylight access",
    "address": "Pangong Lake Road, Spangmik, Ladakh 194101",
    "latitude": 33.7595,
    "longitude": 78.6674,
    "image_url": "https://images.unsplash.com/photo-1506744038136-46273834b3fb?w=1200&auto=format&fit=crop&q=85",
    "images": [
      "https://images.unsplash.com/photo-1506744038136-46273834b3fb?w=1200&auto=format&fit=crop&q=85"
    ],
    "is_verified": true,
    "is_trending": true,
    "is_popular": true,
    "is_hidden_gem": false
  },
  {
    "id": "place-and-001",
    "name": "Radhanagar Beach No. 7",
    "slug": "radhanagar-beach-andaman",
    "destination": "Andaman",
    "state": "Andaman & Nicobar Islands",
    "category": "Nature",
    "categoryIds": [
      "nature",
      "photography"
    ],
    "description": "Voted Asia’s best beach by TIME Magazine. Miles of powdered white sand flanked by lush tropical mahua rainforest and calm azure waves.",
    "min_price": 0,
    "max_price": 0,
    "currency": "INR",
    "rating": 4.9,
    "review_count": 1780,
    "highlights": [
      "Powder White Sand",
      "Sunsets",
      "Warm Swimming Waters",
      "Rainforest Canopy"
    ],
    "best_time_to_visit": "Late afternoon 4:00 PM – 6:15 PM",
    "opening_hours": "06:00 AM – 06:30 PM",
    "address": "Havelock Island (Swaraj Dweep), Andaman 744211",
    "latitude": 11.9844,
    "longitude": 92.9525,
    "image_url": "https://images.unsplash.com/photo-1507525428034-b723cf961d3e?w=1200&auto=format&fit=crop&q=85",
    "images": [
      "https://images.unsplash.com/photo-1507525428034-b723cf961d3e?w=1200&auto=format&fit=crop&q=85"
    ],
    "is_verified": true,
    "is_trending": true,
    "is_popular": true,
    "is_hidden_gem": false
  },
  {
    "id": "place-and-002",
    "name": "Elephant Beach Reef Snorkel Safari",
    "slug": "elephant-beach-snorkeling-andaman",
    "destination": "Andaman",
    "state": "Andaman & Nicobar Islands",
    "category": "Adventure",
    "categoryIds": [
      "adventure",
      "experiences",
      "nature"
    ],
    "description": "Snorkel directly into vibrant coral reefs home to clownfish, sea turtles, and parrotfish in shallow, crystalline turquoise water.",
    "min_price": 1000,
    "max_price": 2500,
    "currency": "INR",
    "rating": 4.8,
    "review_count": 620,
    "highlights": [
      "Live Coral Reef",
      "Sea Turtles",
      "Snorkeling Gear Included",
      "Boat Transfer"
    ],
    "best_time_to_visit": "Morning 9:00 AM – 1:00 PM",
    "opening_hours": "08:30 AM – 03:30 PM",
    "address": "Elephant Beach, Swaraj Dweep, Andaman 744211",
    "latitude": 12.0125,
    "longitude": 92.9511,
    "image_url": "https://images.unsplash.com/photo-1544551763-46a013bb70d5?w=1200&auto=format&fit=crop&q=85",
    "images": [
      "https://images.unsplash.com/photo-1544551763-46a013bb70d5?w=1200&auto=format&fit=crop&q=85"
    ],
    "is_verified": true,
    "is_trending": true,
    "is_popular": true,
    "is_hidden_gem": false
  },
  {
    "id": "place-blr-004",
    "name": "Nandi Hills Sunrise Viewpoint",
    "slug": "nandi-hills-sunrise-viewpoint-karnataka",
    "destination": "Bengaluru",
    "state": "Karnataka",
    "category": "Attractions",
    "categoryIds": [
      "attractions",
      "adventure",
      "photography"
    ],
    "description": "Historic hilltop citadel at 4,850 ft with ancient stone ramparts, mist-covered valleys, and breathtaking dawn cloud-inversion views.",
    "min_price": 20,
    "max_price": 100,
    "currency": "INR",
    "rating": 4.8,
    "review_count": 3100,
    "highlights": [
      "Cloud Inversion Sunrise",
      "Tippus Drop",
      "Biking Destination",
      "Panoramic Vistas"
    ],
    "best_time_to_visit": "Dawn 5:00 AM – 7:30 AM",
    "opening_hours": "06:00 AM – 06:00 PM",
    "address": "Nandi Hills, Chikkaballapur District, Karnataka 562103",
    "latitude": 13.3702,
    "longitude": 77.6835,
    "image_url": "https://images.unsplash.com/photo-1506744038136-46273834b3fb?w=1200&auto=format&fit=crop&q=85",
    "images": [
      "https://images.unsplash.com/photo-1506744038136-46273834b3fb?w=1200&auto=format&fit=crop&q=85"
    ],
    "is_verified": true,
    "is_trending": true,
    "is_popular": true,
    "is_hidden_gem": false
  }
];
