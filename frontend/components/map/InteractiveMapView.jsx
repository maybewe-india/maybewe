// ============================================================================
// MAYBEWE INTERACTIVE MAP VIEW (components/map/InteractiveMapView.jsx)
// Zero TypeScript, Pure JavaScript/JSX
// Smooth Slippy-Map Tile Grid + PanResponder + Custom Mobile Markers
// Matches approved reference design (Panel 1)
// ============================================================================

import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Dimensions,
  Image,
  TouchableOpacity,
  PanResponder,
  Animated,
  Easing,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SHADOWS } from '../../lib/theme.js';

const { width: SCREEN_W, height: SCREEN_H } = Dimensions.get('window');

// Slippy map coordinate math
function lon2tile(lon, zoom) {
  return ((lon + 180) / 360) * Math.pow(2, zoom);
}

function lat2tile(lat, zoom) {
  const rad = (lat * Math.PI) / 180;
  return ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * Math.pow(2, zoom);
}

function tile2lon(x, zoom) {
  return (x / Math.pow(2, zoom)) * 360 - 180;
}

function tile2lat(y, zoom) {
  const n = Math.PI - (2 * Math.PI * y) / Math.pow(2, zoom);
  return (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
}

// Available genuinely free OpenStreetMap-compatible map tile layer styles
// Zero API keys required • Never displays "API REQUIRED" watermark • Respects OSM Tile Usage Policy
const MAP_LAYERS = [
  {
    id: 'osm-hot',
    name: 'Humanitarian',
    description: 'OpenStreetMap Humanitarian with clear pastel roads and parks',
    attribution: '© OpenStreetMap contributors, Tiles style by Humanitarian OpenStreetMap Team hosted by OpenStreetMap France',
    url: (x, y, z) => {
      const subdomains = ['a', 'b', 'c'];
      const s = subdomains[(x + y) % subdomains.length];
      return `https://${s}.tile.openstreetmap.fr/hot/${z}/${x}/${y}.png`;
    },
    fallbackUrl: (x, y, z) => {
      const subdomains = ['a', 'b', 'c'];
      const s = subdomains[(x + y) % subdomains.length];
      return `https://${s}.tile.openstreetmap.org/${z}/${x}/${y}.png`;
    },
  },
  {
    id: 'osm-standard',
    name: 'Standard OSM',
    description: 'Official OpenStreetMap Standard global CDN',
    attribution: '© OpenStreetMap contributors',
    url: (x, y, z) => {
      const subdomains = ['a', 'b', 'c'];
      const s = subdomains[(x + y) % subdomains.length];
      return `https://${s}.tile.openstreetmap.org/${z}/${x}/${y}.png`;
    },
    fallbackUrl: (x, y, z) => {
      const subdomains = ['a', 'b', 'c'];
      const s = subdomains[(x + y) % subdomains.length];
      return `https://${s}.tile.openstreetmap.fr/hot/${z}/${x}/${y}.png`;
    },
  },
  {
    id: 'osm-fr',
    name: 'OSM France',
    description: 'OpenStreetMap France high-speed regional server',
    attribution: '© OpenStreetMap contributors, OpenStreetMap France',
    url: (x, y, z) => {
      const subdomains = ['a', 'b', 'c'];
      const s = subdomains[(x + y) % subdomains.length];
      return `https://${s}.tile.openstreetmap.fr/osmfr/${z}/${x}/${y}.png`;
    },
    fallbackUrl: (x, y, z) => {
      const subdomains = ['a', 'b', 'c'];
      const s = subdomains[(x + y) % subdomains.length];
      return `https://${s}.tile.openstreetmap.org/${z}/${x}/${y}.png`;
    },
  },
  {
    id: 'opentopomap',
    name: 'Terrain (Topo)',
    description: 'OpenTopoMap topographic elevation contours',
    attribution: '© OpenTopoMap (CC-BY-SA), © OpenStreetMap contributors',
    url: (x, y, z) => {
      const subdomains = ['a', 'b', 'c'];
      const s = subdomains[(x + y) % subdomains.length];
      return `https://${s}.tile.opentopomap.org/${z}/${x}/${y}.png`;
    },
    fallbackUrl: (x, y, z) => {
      const subdomains = ['a', 'b', 'c'];
      const s = subdomains[(x + y) % subdomains.length];
      return `https://${s}.tile.openstreetmap.fr/hot/${z}/${x}/${y}.png`;
    },
  },
];

export default function InteractiveMapView({
  centerCoords = { latitude: 12.9716, longitude: 77.5946 }, // Default Bengaluru
  userLocation = { latitude: 12.9716, longitude: 77.5946, city: 'Bengaluru' },
  people = [],
  hangouts = [],
  showPeople = true,
  showHangouts = true,
  selectedDestination = null,
  onSelectPerson,
  onSelectHangout,
  onCenterChange,
  style,
}) {
  const [center, setCenter] = useState(centerCoords);
  const [zoom, setZoom] = useState(13);
  const [layerIndex, setLayerIndex] = useState(0); // 0: Humanitarian, 1: Standard, 2: France, 3: Terrain
  const [viewportSize, setViewportSize] = useState({ width: SCREEN_W, height: SCREEN_H });
  const [panOffset, setPanOffset] = useState({ x: 0, y: 0 });
  const [layerMenuVisible, setLayerMenuVisible] = useState(false);
  const [failedTiles, setFailedTiles] = useState({});

  // Radar ping pulse animation for user location
  const pulseAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 1,
          duration: 2400,
          easing: Easing.out(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: 0,
          duration: 0,
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [pulseAnim]);

  // Keep internal center synced if parent explicitly passes new centerCoords (e.g. from Place Search)
  useEffect(() => {
    if (centerCoords?.latitude && centerCoords?.longitude) {
      setCenter(centerCoords);
      setPanOffset({ x: 0, y: 0 });
    }
  }, [centerCoords?.latitude, centerCoords?.longitude]);

  // Touch drag PanResponder
  const panStartRef = useRef({ x: 0, y: 0 });
  const currentCenterRef = useRef(center);
  currentCenterRef.current = center;
  const currentZoomRef = useRef(zoom);
  currentZoomRef.current = zoom;

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: (evt, gestureState) => {
          return Math.abs(gestureState.dx) > 4 || Math.abs(gestureState.dy) > 4;
        },
        onPanResponderGrant: () => {
          panStartRef.current = { x: 0, y: 0 };
        },
        onPanResponderMove: (evt, gestureState) => {
          setPanOffset({ x: gestureState.dx, y: gestureState.dy });
        },
        onPanResponderRelease: (evt, gestureState) => {
          const dx = gestureState.dx;
          const dy = gestureState.dy;
          const currentZ = currentZoomRef.current;
          const prevC = currentCenterRef.current;

          // Convert screen pixels moved to geographic coordinates delta
          const centerTileX = lon2tile(prevC.longitude, currentZ);
          const centerTileY = lat2tile(prevC.latitude, currentZ);

          const newTileX = centerTileX - dx / 256;
          const newTileY = centerTileY - dy / 256;

          const newLon = tile2lon(newTileX, currentZ);
          const newLat = tile2lat(newTileY, currentZ);

          const newCenter = { latitude: newLat, longitude: newLon };
          setCenter(newCenter);
          setPanOffset({ x: 0, y: 0 });

          if (onCenterChange) {
            onCenterChange(newCenter);
          }
        },
      }),
    [onCenterChange]
  );

  // Compute visible slippy map tiles
  const visibleTiles = useMemo(() => {
    const w = viewportSize.width;
    const h = viewportSize.height;

    const centerTileX = lon2tile(center.longitude, zoom);
    const centerTileY = lat2tile(center.latitude, zoom);

    const tilesAcross = Math.ceil(w / 256) + 2;
    const tilesDown = Math.ceil(h / 256) + 2;

    const minX = Math.floor(centerTileX - tilesAcross / 2);
    const maxX = Math.ceil(centerTileX + tilesAcross / 2);
    const minY = Math.floor(centerTileY - tilesDown / 2);
    const maxY = Math.ceil(centerTileY + tilesDown / 2);

    const maxTile = Math.pow(2, zoom);
    const tiles = [];
    const layer = MAP_LAYERS[layerIndex] || MAP_LAYERS[0];

    for (let x = minX; x <= maxX; x++) {
      for (let y = minY; y <= maxY; y++) {
        const wrappedX = ((x % maxTile) + maxTile) % maxTile;
        if (y >= 0 && y < maxTile) {
          const pixelX = (x - centerTileX) * 256 + w / 2 + panOffset.x;
          const pixelY = (y - centerTileY) * 256 + h / 2 + panOffset.y;

          tiles.push({
            key: `${zoom}-${wrappedX}-${y}`,
            url: layer.url(wrappedX, y, zoom),
            fallbackUrl: layer.fallbackUrl ? layer.fallbackUrl(wrappedX, y, zoom) : null,
            x: pixelX,
            y: pixelY,
          });
        }
      }
    }
    return tiles;
  }, [center.latitude, center.longitude, zoom, layerIndex, viewportSize.width, viewportSize.height, panOffset.x, panOffset.y]);

  // Recenter to user's GPS / active location
  const handleRecenter = () => {
    if (userLocation?.latitude && userLocation?.longitude) {
      setCenter({
        latitude: userLocation.latitude,
        longitude: userLocation.longitude,
      });
      setPanOffset({ x: 0, y: 0 });
      if (onCenterChange) {
        onCenterChange({
          latitude: userLocation.latitude,
          longitude: userLocation.longitude,
        });
      }
    }
  };

  const handleZoomIn = () => {
    if (zoom < 18) setZoom((z) => z + 1);
  };

  const handleZoomOut = () => {
    if (zoom > 5) setZoom((z) => z - 1);
  };

  const handleCycleLayer = () => {
    setLayerIndex((prev) => (prev + 1) % MAP_LAYERS.length);
  };

  // Pulse interpolation for radar rings
  const pulseScale1 = pulseAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 2.5],
  });
  const pulseOpacity1 = pulseAnim.interpolate({
    inputRange: [0, 0.4, 1],
    outputRange: [0.5, 0.25, 0],
  });

  const pulseScale2 = pulseAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 3.8],
  });
  const pulseOpacity2 = pulseAnim.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: [0.35, 0.15, 0],
  });

  // Calculate pixel position for any geographic coordinate pair
  const getPixelPosition = (lat, lng) => {
    const currentZ = zoom;
    const centerTileX = lon2tile(center.longitude, currentZ);
    const centerTileY = lat2tile(center.latitude, currentZ);
    const pointTileX = lon2tile(lng, currentZ);
    const pointTileY = lat2tile(lat, currentZ);

    const x = (pointTileX - centerTileX) * 256 + viewportSize.width / 2 + panOffset.x;
    const y = (pointTileY - centerTileY) * 256 + viewportSize.height / 2 + panOffset.y;
    return { x, y };
  };

  // User location marker position
  const userPixelPos = userLocation?.latitude && userLocation?.longitude
    ? getPixelPosition(userLocation.latitude, userLocation.longitude)
    : null;

  return (
    <View
      style={[styles.container, style]}
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        setViewportSize({ width, height });
      }}
      {...panResponder.panHandlers}
    >
      {/* Background vector canvas (guarantees aesthetic map background even before/without tiles) */}
      <View style={styles.topoBackground}>
        {/* Soft grid lines */}
        <View style={[styles.gridLineHorizontal, { top: '25%' }]} />
        <View style={[styles.gridLineHorizontal, { top: '50%' }]} />
        <View style={[styles.gridLineHorizontal, { top: '75%' }]} />
        <View style={[styles.gridLineVertical, { left: '30%' }]} />
        <View style={[styles.gridLineVertical, { left: '60%' }]} />
      </View>

      {/* Slippy Map Tiles Grid */}
      <View style={StyleSheet.absoluteFillObject} pointerEvents="none">
        {visibleTiles.map((tile) => {
          const tileUri = failedTiles[tile.key] && tile.fallbackUrl ? tile.fallbackUrl : tile.url;
          return (
            <Image
              key={tile.key}
              source={{
                uri: tileUri,
                headers: Platform.OS !== 'web' ? {
                  'User-Agent': 'MaybeWe-Mobile/1.0 (https://maybewe.app; info@maybewe.app)',
                } : undefined,
              }}
              style={[
                styles.tileImage,
                {
                  left: tile.x,
                  top: tile.y,
                },
              ]}
              fadeDuration={0}
              onError={() => {
                if (!failedTiles[tile.key] && tile.fallbackUrl) {
                  setFailedTiles((prev) => ({ ...prev, [tile.key]: true }));
                }
              }}
            />
          );
        })}
      </View>

      {/* Current User Location Marker (Concentric Pulsing Rings + Center Blue Dot + City Name) */}
      {userPixelPos && (
        <View
          style={[
            styles.userLocationContainer,
            {
              left: userPixelPos.x,
              top: userPixelPos.y,
            },
          ]}
          pointerEvents="none"
        >
          {/* Radial faint dashed rays */}
          <View style={styles.radialRays} />

          {/* Outer Pulsing Radar Ring 2 */}
          <Animated.View
            style={[
              styles.pulseRing,
              styles.pulseRingOuter,
              {
                transform: [{ scale: pulseScale2 }],
                opacity: pulseOpacity2,
              },
            ]}
          />

          {/* Inner Pulsing Radar Ring 1 */}
          <Animated.View
            style={[
              styles.pulseRing,
              styles.pulseRingInner,
              {
                transform: [{ scale: pulseScale1 }],
                opacity: pulseOpacity1,
              },
            ]}
          />

          {/* Static Concentric Circle Ring */}
          <View style={styles.staticRing} />

          {/* Solid Blue Core */}
          <View style={styles.userDotCenter}>
            <View style={styles.userDotCore} />
          </View>

          {/* City Label */}
          {userLocation.city ? (
            <View style={styles.userCityLabelWrap}>
              <Text style={styles.userCityLabelText}>{userLocation.city}</Text>
            </View>
          ) : null}
        </View>
      )}

      {/* Selected Destination Marker Pin & Callout */}
      {selectedDestination && selectedDestination.latitude && selectedDestination.longitude && (() => {
        const destPos = getPixelPosition(selectedDestination.latitude, selectedDestination.longitude);
        if (
          destPos.x < -120 ||
          destPos.x > viewportSize.width + 120 ||
          destPos.y < -120 ||
          destPos.y > viewportSize.height + 120
        ) {
          return null;
        }

        return (
          <View
            style={[
              styles.destinationMarkerWrapper,
              { left: destPos.x, top: destPos.y },
            ]}
            pointerEvents="box-none"
          >
            {/* Destination Name Callout Bubble */}
            <View style={styles.destinationCallout}>
              <Ionicons name="location" size={12} color="#0A84FF" style={{ marginRight: 4 }} />
              <Text style={styles.destinationCalloutText} numberOfLines={1}>
                {selectedDestination.name || selectedDestination.city || 'Selected Place'}
              </Text>
            </View>

            {/* Glowing Destination Pin */}
            <View style={styles.destinationPinGlow} />
            <View style={styles.destinationPinCore}>
              <Ionicons name="navigate" size={15} color="#FFFFFF" />
            </View>
            <View style={styles.destinationPinTip} />
          </View>
        );
      })()}

      {/* Nearby People Markers (Profile photo in circle with white border and bottom blue dot) */}
      {showPeople &&
        people.map((person) => {
          const pos = getPixelPosition(person.latitude, person.longitude);
          // Check if within visible bounds
          if (
            pos.x < -60 ||
            pos.x > viewportSize.width + 60 ||
            pos.y < -60 ||
            pos.y > viewportSize.height + 60
          ) {
            return null;
          }

          return (
            <TouchableOpacity
              key={`person-${person.id}`}
              style={[
                styles.personMarkerWrapper,
                {
                  left: pos.x,
                  top: pos.y,
                },
              ]}
              onPress={() => onSelectPerson && onSelectPerson(person)}
              activeOpacity={0.85}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <View style={[styles.personAvatarCircle, SHADOWS.cardElevated]}>
                {person.avatar_url ? (
                  <Image source={{ uri: person.avatar_url }} style={styles.personAvatarImg} />
                ) : (
                  <View style={styles.personFallbackAvatar}>
                    <Text style={styles.personFallbackInitial}>
                      {(person.name || 'T').charAt(0).toUpperCase()}
                    </Text>
                  </View>
                )}
                {/* Online Indicator Badge */}
                {person.is_online && <View style={styles.personOnlineDot} />}
              </View>

              {/* Blue pointer dot beneath avatar */}
              <View style={styles.personPinPointer} />
            </TouchableOpacity>
          );
        })}

      {/* Active Hangout Markers (Distinct vibrant purple circle with 3-person silhouette) */}
      {showHangouts &&
        hangouts.map((hangout) => {
          const pos = getPixelPosition(hangout.latitude, hangout.longitude);
          if (
            pos.x < -60 ||
            pos.x > viewportSize.width + 60 ||
            pos.y < -60 ||
            pos.y > viewportSize.height + 60
          ) {
            return null;
          }

          return (
            <TouchableOpacity
              key={`hangout-${hangout.id}`}
              style={[
                styles.hangoutMarkerWrapper,
                {
                  left: pos.x,
                  top: pos.y,
                },
              ]}
              onPress={() => onSelectHangout && onSelectHangout(hangout)}
              activeOpacity={0.85}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <View style={[styles.hangoutBadgeCircle, SHADOWS.cardElevated]}>
                <Ionicons name="people" size={20} color="#FFFFFF" />
              </View>

              {/* Purple pointer dot beneath badge */}
              <View style={styles.hangoutPinPointer} />
            </TouchableOpacity>
          );
        })}

      {/* Floating Vertical Controls on the Right Side of the Map */}
      <View style={styles.floatingControlsColumn}>
        {/* Filter button */}
        <TouchableOpacity
          style={[styles.floatingBtn, SHADOWS.card]}
          onPress={() => setLayerMenuVisible(!layerMenuVisible)}
          activeOpacity={0.8}
          accessibilityLabel="Map filters and options"
        >
          <Ionicons name="funnel-outline" size={18} color="#1E293B" />
        </TouchableOpacity>

        {/* Map Layers button */}
        <TouchableOpacity
          style={[styles.floatingBtn, SHADOWS.card]}
          onPress={handleCycleLayer}
          activeOpacity={0.8}
          accessibilityLabel={`Cycle map layer (currently ${MAP_LAYERS[layerIndex]?.name})`}
        >
          <Ionicons name="layers-outline" size={18} color="#1E293B" />
        </TouchableOpacity>

        {/* Recenter / Target current location button */}
        <TouchableOpacity
          style={[styles.floatingBtn, styles.recenterBtn, SHADOWS.card]}
          onPress={handleRecenter}
          activeOpacity={0.8}
          accessibilityLabel="Center on current location"
        >
          <Ionicons name="locate" size={20} color="#0A84FF" />
        </TouchableOpacity>

        {/* Direction / Compass Reset button */}
        <TouchableOpacity
          style={[styles.floatingBtn, SHADOWS.card]}
          onPress={() => {
            setZoom(13);
            handleRecenter();
          }}
          activeOpacity={0.8}
          accessibilityLabel="Reset map orientation and zoom"
        >
          <Ionicons name="navigate-outline" size={18} color="#1E293B" />
        </TouchableOpacity>

        {/* Zoom In (+) */}
        <TouchableOpacity
          style={[styles.floatingBtn, styles.smallZoomBtn, SHADOWS.card]}
          onPress={handleZoomIn}
          activeOpacity={0.8}
          accessibilityLabel="Zoom In"
        >
          <Ionicons name="add" size={18} color="#1E293B" />
        </TouchableOpacity>

        {/* Zoom Out (-) */}
        <TouchableOpacity
          style={[styles.floatingBtn, styles.smallZoomBtn, SHADOWS.card]}
          onPress={handleZoomOut}
          activeOpacity={0.8}
          accessibilityLabel="Zoom Out"
        >
          <Ionicons name="remove" size={18} color="#1E293B" />
        </TouchableOpacity>
      </View>

      {/* Layer Selection Pill Tooltip */}
      {layerMenuVisible && (
        <View style={[styles.layerMenuCard, SHADOWS.cardElevated]}>
          <Text style={styles.layerMenuTitle}>Map Layer</Text>
          {MAP_LAYERS.map((layer, idx) => (
            <TouchableOpacity
              key={layer.id}
              style={[
                styles.layerMenuItem,
                layerIndex === idx && styles.layerMenuItemActive,
              ]}
              onPress={() => {
                setLayerIndex(idx);
                setLayerMenuVisible(false);
              }}
            >
              <Text
                style={[
                  styles.layerMenuText,
                  layerIndex === idx && styles.layerMenuTextActive,
                ]}
              >
                {layer.name}
              </Text>
              {layerIndex === idx && (
                <Ionicons name="checkmark-circle" size={16} color="#0A84FF" />
              )}
            </TouchableOpacity>
          ))}
        </View>
      )}

      {/* OpenStreetMap Attribution Pill */}
      <View style={styles.attributionPill} pointerEvents="none">
        <Text style={styles.attributionText} numberOfLines={1}>
          {MAP_LAYERS[layerIndex]?.attribution || '© OpenStreetMap contributors'}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    overflow: 'hidden',
    backgroundColor: '#E8F1F5',
  },
  topoBackground: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#E6EFF4',
  },
  gridLineHorizontal: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 1,
    backgroundColor: 'rgba(180, 205, 220, 0.35)',
  },
  gridLineVertical: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 1,
    backgroundColor: 'rgba(180, 205, 220, 0.35)',
  },
  tileImage: {
    position: 'absolute',
    width: 256,
    height: 256,
  },
  // User Location Radar Pulse Marker
  userLocationContainer: {
    position: 'absolute',
    width: 160,
    height: 160,
    marginLeft: -80,
    marginTop: -80,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radialRays: {
    position: 'absolute',
    width: 140,
    height: 140,
    borderRadius: 70,
    borderWidth: 1,
    borderColor: 'rgba(10, 132, 255, 0.18)',
    borderStyle: 'dashed',
  },
  pulseRing: {
    position: 'absolute',
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: 'rgba(10, 132, 255, 0.65)',
    backgroundColor: 'rgba(10, 132, 255, 0.08)',
  },
  pulseRingInner: {
    width: 60,
    height: 60,
  },
  pulseRingOuter: {
    width: 90,
    height: 90,
  },
  staticRing: {
    position: 'absolute',
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 2,
    borderColor: 'rgba(10, 132, 255, 0.45)',
    backgroundColor: 'rgba(10, 132, 255, 0.12)',
  },
  userDotCenter: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#0A84FF',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.4,
    shadowRadius: 4,
    elevation: 4,
  },
  userDotCore: {
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: '#0A84FF',
  },
  userCityLabelWrap: {
    position: 'absolute',
    top: 96,
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(10, 132, 255, 0.2)',
  },
  userCityLabelText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0A84FF',
  },
  // Person Marker
  personMarkerWrapper: {
    position: 'absolute',
    width: 48,
    height: 56,
    marginLeft: -24,
    marginTop: -48,
    alignItems: 'center',
  },
  personAvatarCircle: {
    width: 46,
    height: 46,
    borderRadius: 23,
    borderWidth: 3,
    borderColor: '#FFFFFF',
    backgroundColor: '#E2E8F0',
    overflow: 'hidden',
  },
  personAvatarImg: {
    width: '100%',
    height: '100%',
  },
  personFallbackAvatar: {
    width: '100%',
    height: '100%',
    backgroundColor: '#3B82F6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  personFallbackInitial: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 18,
  },
  personOnlineDot: {
    position: 'absolute',
    bottom: 1,
    right: 1,
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#10B981',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  personPinPointer: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#0A84FF',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
    marginTop: -3,
  },
  // Hangout Marker (Distinct purple with 3-person silhouette)
  hangoutMarkerWrapper: {
    position: 'absolute',
    width: 48,
    height: 56,
    marginLeft: -24,
    marginTop: -48,
    alignItems: 'center',
  },
  hangoutBadgeCircle: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: '#7C3AED',
    borderWidth: 3,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  hangoutPinPointer: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#7C3AED',
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
    marginTop: -3,
  },
  // Floating Controls Column (Right side)
  floatingControlsColumn: {
    position: 'absolute',
    right: 16,
    top: 140,
    alignItems: 'center',
    gap: 10,
    zIndex: 40,
  },
  floatingBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  recenterBtn: {
    backgroundColor: '#FFFFFF',
    borderColor: '#BFDBFE',
  },
  smallZoomBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
  },
  layerMenuCard: {
    position: 'absolute',
    right: 68,
    top: 180,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 12,
    width: 140,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    zIndex: 60,
  },
  layerMenuTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: '#64748B',
    marginBottom: 8,
    textTransform: 'uppercase',
  },
  layerMenuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
    paddingHorizontal: 8,
    borderRadius: 8,
  },
  layerMenuItemActive: {
    backgroundColor: '#EFF6FF',
  },
  layerMenuText: {
    fontSize: 13,
    color: '#1E293B',
    fontWeight: '500',
  },
  layerMenuTextActive: {
    color: '#0A84FF',
    fontWeight: '700',
  },
  attributionPill: {
    position: 'absolute',
    bottom: 8,
    left: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.88)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    borderWidth: 0.5,
    borderColor: 'rgba(148, 163, 184, 0.3)',
    zIndex: 10,
    maxWidth: 280,
  },
  attributionText: {
    fontSize: 9,
    color: '#475569',
    fontWeight: '500',
  },
  /* Selected Destination Marker */
  destinationMarkerWrapper: {
    position: 'absolute',
    alignItems: 'center',
    transform: [{ translateX: -60 }, { translateY: -64 }],
    width: 120,
    zIndex: 45,
  },
  destinationCallout: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: '#0A84FF',
    marginBottom: 6,
    maxWidth: 140,
    ...Platform.select({
      web: { boxShadow: '0 4px 12px rgba(10, 132, 255, 0.25)' },
      ios: { shadowColor: '#0A84FF', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.25, shadowRadius: 5 },
      android: { elevation: 5 },
    }),
  },
  destinationCalloutText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0A84FF',
  },
  destinationPinGlow: {
    position: 'absolute',
    bottom: 4,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(10, 132, 255, 0.25)',
  },
  destinationPinCore: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#0A84FF',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2.5,
    borderColor: '#FFFFFF',
    ...Platform.select({
      web: { boxShadow: '0 2px 8px rgba(0, 0, 0, 0.2)' },
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.2, shadowRadius: 3 },
      android: { elevation: 4 },
    }),
  },
  destinationPinTip: {
    width: 0,
    height: 0,
    backgroundColor: 'transparent',
    borderStyle: 'solid',
    borderLeftWidth: 5,
    borderRightWidth: 5,
    borderTopWidth: 6,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderTopColor: '#0A84FF',
    marginTop: -1,
  },
});
