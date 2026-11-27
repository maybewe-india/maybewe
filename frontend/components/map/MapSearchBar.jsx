// ============================================================================
// MAYBEWE MAP SEARCH BAR (components/map/MapSearchBar.jsx)
// Floating search bar with real geographic autocomplete
// Matches approved design reference
// ============================================================================

import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  FlatList,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SHADOWS, RADII } from '../../lib/theme.js';
import { searchRealPlaces } from '../../lib/mapService.js';

export default function MapSearchBar({
  onSelectPlace,
  onCurrentLocationPress,
  placeholder = 'Search places or locations...',
  style,
}) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [dropdownVisible, setDropdownVisible] = useState(false);
  const debounceTimerRef = useRef(null);

  useEffect(() => {
    if (!query || query.trim().length < 2) {
      setResults([]);
      setDropdownVisible(false);
      setLoading(false);
      return;
    }

    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }

    setLoading(true);
    debounceTimerRef.current = setTimeout(async () => {
      try {
        const places = await searchRealPlaces(query);
        setResults(places);
        setDropdownVisible(places.length > 0);
      } catch (err) {
        setResults([]);
        setDropdownVisible(false);
      } finally {
        setLoading(false);
      }
    }, 300);

    return () => {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    };
  }, [query]);

  const handleSelectResult = (item) => {
    setQuery(item.name);
    setDropdownVisible(false);
    if (onSelectPlace) {
      onSelectPlace(item);
    }
  };

  const handleClear = () => {
    setQuery('');
    setResults([]);
    setDropdownVisible(false);
  };

  return (
    <View style={[styles.wrapper, style]}>
      {/* Search Input Container */}
      <View style={[styles.searchBar, SHADOWS.card]}>
        <Ionicons name="search-outline" size={20} color="#64748B" style={styles.searchIcon} />
        <TextInput
          style={styles.input}
          placeholder={placeholder}
          placeholderTextColor="#94A3B8"
          value={query}
          onChangeText={setQuery}
          onFocus={() => {
            if (results.length > 0) setDropdownVisible(true);
          }}
          returnKeyType="search"
          autoCorrect={false}
          autoCapitalize="words"
        />
        {loading ? (
          <ActivityIndicator size="small" color="#0A84FF" style={styles.rightAction} />
        ) : query ? (
          <TouchableOpacity onPress={handleClear} style={styles.rightAction} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <Ionicons name="close-circle" size={18} color="#94A3B8" />
          </TouchableOpacity>
        ) : null}

        <TouchableOpacity
          onPress={onCurrentLocationPress}
          activeOpacity={0.7}
          style={styles.pinButton}
          accessibilityLabel="Center on current location"
        >
          <Ionicons name="location-outline" size={20} color="#0A84FF" />
        </TouchableOpacity>
      </View>

      {/* Autocomplete Dropdown */}
      {dropdownVisible && results.length > 0 && (
        <View style={[styles.dropdownContainer, SHADOWS.cardElevated]}>
          <FlatList
            data={results}
            keyExtractor={(item) => String(item.id)}
            keyboardShouldPersistTaps="handled"
            renderItem={({ item }) => (
              <TouchableOpacity
                style={styles.resultItem}
                onPress={() => handleSelectResult(item)}
                activeOpacity={0.7}
              >
                <View style={styles.resultIconWrap}>
                  <Ionicons
                    name={item.type === 'city' ? 'business-outline' : 'navigate-outline'}
                    size={16}
                    color="#0A84FF"
                  />
                </View>
                <View style={styles.resultTextCol}>
                  <Text style={styles.resultName} numberOfLines={1}>
                    {item.name}
                  </Text>
                  {item.subtitle ? (
                    <Text style={styles.resultSubtitle} numberOfLines={1}>
                      {item.subtitle}
                    </Text>
                  ) : null}
                </View>
                <Ionicons name="arrow-forward" size={14} color="#CBD5E1" />
              </TouchableOpacity>
            )}
            ItemSeparatorComponent={() => <View style={styles.resultDivider} />}
          />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    zIndex: 50,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    height: 48,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  searchIcon: {
    marginRight: 10,
  },
  input: {
    flex: 1,
    fontSize: 15,
    fontFamily: Platform.OS === 'ios' ? 'System' : 'normal',
    color: '#0F172A',
    paddingVertical: 0,
  },
  rightAction: {
    paddingHorizontal: 6,
  },
  pinButton: {
    marginLeft: 6,
    padding: 6,
    borderRadius: 16,
    backgroundColor: '#F0F7FF',
  },
  dropdownContainer: {
    position: 'absolute',
    top: 54,
    left: 0,
    right: 0,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    maxHeight: 220,
    overflow: 'hidden',
    zIndex: 100,
  },
  resultItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  resultIconWrap: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#F0F7FF',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  resultTextCol: {
    flex: 1,
  },
  resultName: {
    fontSize: 14,
    fontWeight: '600',
    color: '#0F172A',
  },
  resultSubtitle: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  resultDivider: {
    height: 1,
    backgroundColor: '#F1F5F9',
    marginLeft: 56,
  },
});
