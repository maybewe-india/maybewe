import React, { useState, useMemo, useRef, useCallback } from 'react';
import {
  View,
  Image,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  Dimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { getDestinationByIdOrName } from '../lib/destinationDiscovery';
import { getDestinationImage } from '../lib/destinationImageResolver';

const { width: WINDOW_WIDTH } = Dimensions.get('window');

/**
 * Extract deduplicated, real image sources for a trip.
 * Never duplicates a single image to create a fake gallery.
 */
export function resolveTripGalleryImages(trip) {
  if (!trip) return [];

  const seen = new Set();
  const result = [];

  const addUriOrAsset = (src) => {
    if (!src) return;
    if (typeof src === 'string') {
      const clean = src.trim();
      if (!clean || seen.has(clean)) return;
      seen.add(clean);
      result.push({ uri: clean });
      return;
    }
    if (typeof src === 'object' && typeof src.uri === 'string') {
      const clean = src.uri.trim();
      if (!clean || seen.has(clean)) return;
      seen.add(clean);
      result.push({ uri: clean });
      return;
    }
    if (typeof src === 'number') {
      const key = `asset:${src}`;
      if (seen.has(key)) return;
      seen.add(key);
      result.push(src);
    }
  };

  if (Array.isArray(trip.images)) {
    trip.images.forEach(addUriOrAsset);
  }
  if (Array.isArray(trip.photos)) {
    trip.photos.forEach(addUriOrAsset);
  }
  if (Array.isArray(trip.media)) {
    trip.media.forEach((m) => addUriOrAsset(m?.url || m?.uri || m));
  }

  if (result.length === 0) {
    addUriOrAsset(trip.cover_url || trip.cover_image);
  }

  // Fallback to curated destination photograph only if trip has no cover image
  if (result.length === 0) {
    const curated = getDestinationByIdOrName(trip.destination);
    if (curated?.image) {
      addUriOrAsset(curated.image);
    } else {
      addUriOrAsset(getDestinationImage(trip.destination || 'coorg'));
    }
  }

  return result;
}

/**
 * TripImageGallery
 * - Single image: full-width, properly proportioned image with NO pagination dots.
 * - Multiple images: genuine horizontal swipeable gallery with live pagination dots.
 * - Purely stabilized state: no onLoadStart/onLoadEnd state churn that can trigger render loops.
 */
export default function TripImageGallery({ trip, height = 280 }) {
  const imagesKey = `${trip?.id || ''}|${trip?.cover_url || ''}|${trip?.cover_image || ''}|${trip?.destination || ''}|${JSON.stringify(trip?.images || [])}|${JSON.stringify(trip?.photos || [])}`;
  const images = useMemo(() => resolveTripGalleryImages(trip), [imagesKey]);

  const [containerWidth, setContainerWidth] = useState(WINDOW_WIDTH);
  const [activeIndex, setActiveIndex] = useState(0);
  const [failedIndices, setFailedIndices] = useState({});
  const scrollRef = useRef(null);

  const fallbackSource = useMemo(() => {
    const curated = getDestinationByIdOrName(trip?.destination);
    return curated?.image || getDestinationImage(trip?.destination || 'coorg');
  }, [trip?.destination]);

  const handleLayout = useCallback((e) => {
    const w = e?.nativeEvent?.layout?.width;
    if (w && w > 0) {
      setContainerWidth((prev) => (Math.abs(w - prev) > 2 ? w : prev));
    }
  }, []);

  const handleScroll = useCallback(
    (e) => {
      const offsetX = e?.nativeEvent?.contentOffset?.x || 0;
      if (containerWidth > 0 && images.length > 1) {
        const idx = Math.round(offsetX / containerWidth);
        if (idx >= 0 && idx < images.length) {
          setActiveIndex((prev) => (prev !== idx ? idx : prev));
        }
      }
    },
    [containerWidth, images.length]
  );

  const goToIndex = useCallback(
    (idx) => {
      if (idx < 0 || idx >= images.length) return;
      setActiveIndex(idx);
      if (scrollRef.current && typeof scrollRef.current.scrollTo === 'function') {
        scrollRef.current.scrollTo({ x: idx * containerWidth, animated: true });
      }
    },
    [containerWidth, images.length]
  );

  const handleImageError = useCallback((idx) => {
    setFailedIndices((prev) => (prev[idx] ? prev : { ...prev, [idx]: true }));
  }, []);

  const renderImageItem = (src, idx) => {
    const effectiveSource = failedIndices[idx] ? fallbackSource : src;
    return (
      <View
        key={`trip-img-${idx}`}
        style={{ width: containerWidth, height, backgroundColor: '#E5EEF7', position: 'relative' }}
      >
        <Image
          source={effectiveSource}
          style={{ width: '100%', height: '100%' }}
          resizeMode="cover"
          onError={() => handleImageError(idx)}
        />
      </View>
    );
  };

  return (
    <View style={[styles.root, { height }]} onLayout={handleLayout}>
      {images.length <= 1 ? (
        renderImageItem(images[0] || fallbackSource, 0)
      ) : (
        <>
          <ScrollView
            ref={scrollRef}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            bounces={false}
            scrollEventThrottle={16}
            onScroll={handleScroll}
            onMomentumScrollEnd={handleScroll}
            style={{ width: containerWidth, height }}
          >
            {images.map((src, idx) => renderImageItem(src, idx))}
          </ScrollView>

          {activeIndex > 0 && (
            <TouchableOpacity
              style={[styles.navArrow, styles.navArrowLeft]}
              onPress={() => goToIndex(activeIndex - 1)}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel="Previous photo"
            >
              <Ionicons name="chevron-back" size={18} color="#0F172A" />
            </TouchableOpacity>
          )}
          {activeIndex < images.length - 1 && (
            <TouchableOpacity
              style={[styles.navArrow, styles.navArrowRight]}
              onPress={() => goToIndex(activeIndex + 1)}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel="Next photo"
            >
              <Ionicons name="chevron-forward" size={18} color="#0F172A" />
            </TouchableOpacity>
          )}

          {/* Real Pagination Dots (only shown when > 1 unique image) */}
          <View style={styles.dotsContainer} testID="trip-gallery-dots">
            {images.map((_, idx) => (
              <TouchableOpacity
                key={`dot-${idx}`}
                onPress={() => goToIndex(idx)}
                hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
                accessibilityRole="button"
                accessibilityLabel={`Photo ${idx + 1} of ${images.length}`}
              >
                <View style={[styles.dot, idx === activeIndex && styles.dotActive]} />
              </TouchableOpacity>
            ))}
          </View>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    width: '100%',
    position: 'relative',
    overflow: 'hidden',
    backgroundColor: '#E5EEF7',
  },
  dotsContainer: {
    position: 'absolute',
    bottom: 14,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.5)',
  },
  dotActive: {
    width: 20,
    backgroundColor: '#FFFFFF',
  },
  navArrow: {
    position: 'absolute',
    top: '50%',
    marginTop: -17,
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(255, 255, 255, 0.88)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  navArrowLeft: {
    left: 12,
  },
  navArrowRight: {
    right: 12,
  },
});
