import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Image,
  TouchableOpacity,
  Platform,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { CURATED_DESTINATIONS } from '../../lib/destinationDiscovery';
import { FONTS } from '../../lib/theme';

export default function AllDestinationsScreen() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const isWide = width >= 700;

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)'))}
          style={styles.backBtn}
          activeOpacity={0.75}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Ionicons name="chevron-back" size={22} color="#0B1B30" />
        </TouchableOpacity>
        <View style={styles.headerTextWrap}>
          <Text style={styles.headerTitle}>Trending Destinations</Text>
          <Text style={styles.headerSubtitle}>Explore real traveler trips across India</Text>
        </View>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.grid, isWide && styles.gridWide]}>
          {CURATED_DESTINATIONS.map((dest) => (
            <TouchableOpacity
              key={dest.id}
              activeOpacity={0.92}
              onPress={() => router.push(`/destinations/${dest.id}`)}
              style={[styles.card, isWide && styles.cardWide]}
              accessibilityRole="button"
              accessibilityLabel={`${dest.name}, ${dest.state}`}
            >
              <View style={styles.imageContainer}>
                <Image
                  source={dest.image}
                  style={styles.cardImage}
                  resizeMode="cover"
                />
                <LinearGradient
                  colors={['transparent', 'rgba(8, 22, 44, 0.25)', 'rgba(8, 22, 44, 0.88)']}
                  locations={[0.25, 0.58, 1]}
                  style={StyleSheet.absoluteFillObject}
                />
                <View style={styles.cardOverlay}>
                  <View style={styles.cardTextCol}>
                    <Text style={styles.destName} numberOfLines={1}>
                      {dest.name}
                    </Text>
                    <View style={styles.locRow}>
                      <Ionicons name="location-outline" size={13} color="rgba(255,255,255,0.9)" />
                      <Text style={styles.destState} numberOfLines={1}>
                        {dest.region}
                      </Text>
                    </View>
                  </View>
                  <View style={styles.arrowCircle}>
                    <Ionicons name="arrow-forward" size={16} color="#0A84FF" />
                  </View>
                </View>
              </View>
            </TouchableOpacity>
          ))}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F4F8FC',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 14,
    backgroundColor: '#F4F8FC',
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#E3ECF5',
    ...Platform.select({
      web: { boxShadow: '0 2px 8px rgba(11, 27, 48, 0.06)' },
      ios: { shadowColor: '#0B1B30', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.06, shadowRadius: 6 },
      android: { elevation: 2 },
    }),
  },
  headerTextWrap: {
    flex: 1,
    marginLeft: 12,
  },
  headerTitle: {
    fontFamily: FONTS.extraBold,
    fontSize: 20,
    fontWeight: '800',
    color: '#0B1B30',
    letterSpacing: -0.3,
  },
  headerSubtitle: {
    fontFamily: FONTS.medium,
    fontSize: 12.5,
    color: '#5B6E84',
    marginTop: 2,
  },
  headerSpacer: {
    width: 40,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 4,
    paddingBottom: 36,
  },
  grid: {
    gap: 16,
  },
  gridWide: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
  },
  card: {
    width: '100%',
    borderRadius: 20,
    overflow: 'hidden',
    backgroundColor: '#0B1B30',
    ...Platform.select({
      web: { boxShadow: '0 8px 20px rgba(11, 27, 48, 0.1)' },
      ios: { shadowColor: '#0B1B30', shadowOffset: { width: 0, height: 5 }, shadowOpacity: 0.12, shadowRadius: 12 },
      android: { elevation: 4 },
    }),
  },
  cardWide: {
    width: '48.5%',
  },
  imageContainer: {
    width: '100%',
    aspectRatio: 16 / 9,
    position: 'relative',
  },
  cardImage: {
    width: '100%',
    height: '100%',
  },
  cardOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 16,
    paddingBottom: 14,
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
  },
  cardTextCol: {
    flex: 1,
    paddingRight: 12,
  },
  destName: {
    fontFamily: FONTS.extraBold,
    fontSize: 21,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: -0.3,
  },
  locRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 3,
    gap: 4,
  },
  destState: {
    fontFamily: FONTS.medium,
    fontSize: 13,
    color: 'rgba(255, 255, 255, 0.9)',
  },
  arrowCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(255, 255, 255, 0.94)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
