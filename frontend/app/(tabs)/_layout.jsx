import React, { useState } from 'react';
import { Tabs, useRouter } from 'expo-router';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RADII } from '../../lib/theme';
import { useTheme } from '../../lib/themeContext';
import CreateHangoutModal from '../../components/CreateHangoutModal';
import { useAuth } from '../../lib/authContext';

// Navigation structure matching reference design:
// [Home] [Explore]   (+)   [Chat] [You]
// Routes:
// - Home -> index
// - Explore -> explore
// - Create (+) -> Opens CreateHangoutModal or quick creator flow
// - Chat -> matches
// - You -> profile

export function CustomTabBar({ state, descriptors, navigation, onCreatePress }) {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();

  const tabItems = [
    {
      name: 'index',
      label: 'Home',
      iconFocused: 'home',
      iconBlur: 'home-outline',
    },
    {
      name: 'explore',
      label: 'Explore',
      iconFocused: 'compass',
      iconBlur: 'compass-outline',
    },
    {
      name: 'create',
      isAction: true,
      label: 'Create',
    },
    {
      name: 'matches',
      label: 'Chat',
      iconFocused: 'chatbubble-ellipses',
      iconBlur: 'chatbubble-ellipses-outline',
    },
    {
      name: 'profile',
      label: 'You',
      iconFocused: 'person',
      iconBlur: 'person-outline',
    },
  ];

  return (
    <View
      style={[
        styles.floatingWrapper,
        { bottom: Math.max(insets.bottom, 12) + 4 },
      ]}
      pointerEvents="box-none"
    >
      <View style={styles.tabBarContainer}>
        {tabItems.map((item, index) => {
          if (item.isAction) {
            // Elevated Central Floating "+" Create Button
            return (
              <View key="central-create-action" style={styles.centralButtonWrapper} pointerEvents="box-none">
                <TouchableOpacity
                  onPress={onCreatePress}
                  activeOpacity={0.85}
                  style={styles.centralCircleBtn}
                  accessibilityRole="button"
                  accessibilityLabel="Create Hangout or Trip"
                >
                  <LinearGradient
                    colors={['#2A92FF', '#0A84FF', '#0066DD']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={styles.centralGradient}
                  >
                    <Ionicons name="add" size={28} color="#FFFFFF" />
                  </LinearGradient>
                </TouchableOpacity>
              </View>
            );
          }

          const route = state.routes.find((r) => r.name === item.name);
          const isFocused = route ? state.routes[state.index]?.name === item.name : false;

          const onPress = () => {
            if (!route) return;
            const event = navigation.emit({
              type: 'tabPress',
              target: route.key,
              canPreventDefault: true,
            });
            if (!isFocused && !event.defaultPrevented) {
              navigation.navigate(route.name);
            }
          };

          return (
            <TouchableOpacity
              key={item.name}
              onPress={onPress}
              activeOpacity={0.75}
              style={styles.tabItem}
              accessibilityRole="tab"
              accessibilityState={{ selected: isFocused }}
              accessibilityLabel={item.label}
            >
              <View style={[styles.tabIconWrap, isFocused && styles.tabIconWrapFocused]}>
                <Ionicons
                  name={isFocused ? item.iconFocused : item.iconBlur}
                  size={22}
                  color={isFocused ? '#0A84FF' : '#8C9CAE'}
                />
              </View>
              <Text style={[styles.tabLabel, isFocused && styles.tabLabelFocused]}>
                {item.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

export default function TabsLayout() {
  const [createHangoutVisible, setCreateHangoutVisible] = useState(false);
  const router = useRouter();
  const { user } = useAuth();

  return (
    <>
      <Tabs
        tabBar={(props) => (
          <CustomTabBar
            {...props}
            onCreatePress={() => setCreateHangoutVisible(true)}
          />
        )}
        screenOptions={{
          headerShown: false,
          lazy: true,
        }}
      >
        <Tabs.Screen name="index" options={{ title: 'Home' }} />
        <Tabs.Screen name="explore" options={{ title: 'Explore' }} />
        <Tabs.Screen name="discovery" options={{ href: null, title: 'Discovery' }} />
        <Tabs.Screen name="matches" options={{ title: 'Chats' }} />
        <Tabs.Screen name="trips" options={{ title: 'Trips' }} />
        <Tabs.Screen name="profile" options={{ title: 'You' }} />
      </Tabs>

      {/* Central + Action Hangout Modal */}
      <CreateHangoutModal
        visible={createHangoutVisible}
        onClose={() => setCreateHangoutVisible(false)}
        onCreated={() => {
          setCreateHangoutVisible(false);
          router.push('/hangouts');
        }}
        currentUser={user}
      />
    </>
  );
}

const styles = StyleSheet.create({
  floatingWrapper: {
    position: 'absolute',
    left: 20,
    right: 20,
    alignItems: 'center',
    zIndex: 100,
  },
  tabBarContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    backgroundColor: '#FFFFFF',
    borderRadius: RADII.full,
    paddingVertical: 8,
    paddingHorizontal: 8,
    width: '100%',
    maxWidth: 420,
    borderWidth: 1,
    borderColor: 'rgba(10, 132, 255, 0.12)',
    ...Platform.select({
      web: {
        boxShadow: '0 8px 30px rgba(10, 132, 255, 0.12)',
      },
      ios: {
        shadowColor: '#0A84FF',
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.14,
        shadowRadius: 16,
      },
      android: {
        elevation: 8,
      },
    }),
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 2,
  },
  tabIconWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  tabIconWrapFocused: {
    transform: [{ scale: 1.05 }],
  },
  tabLabel: {
    fontFamily: 'Manrope_600SemiBold',
    fontSize: 10,
    color: '#8C9CAE',
    fontWeight: '600',
    letterSpacing: 0.1,
  },
  tabLabelFocused: {
    color: '#0A84FF',
    fontWeight: '700',
  },
  centralButtonWrapper: {
    alignItems: 'center',
    justifyContent: 'center',
    width: 60,
    marginTop: -22,
  },
  centralCircleBtn: {
    width: 54,
    height: 54,
    borderRadius: 27,
    overflow: 'hidden',
    ...Platform.select({
      web: {
        boxShadow: '0 6px 20px rgba(10, 132, 255, 0.45)',
      },
      ios: {
        shadowColor: '#0A84FF',
        shadowOffset: { width: 0, height: 5 },
        shadowOpacity: 0.45,
        shadowRadius: 10,
      },
      android: {
        elevation: 8,
      },
    }),
  },
  centralGradient: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
