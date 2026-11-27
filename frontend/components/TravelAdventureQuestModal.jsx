// ============================================================================
// MaybeWe — Spontaneous Solo Traveler Quests & Icebreakers Modal
// Inspired by public-apis Gamified Travel & Activity challenges
// ============================================================================

import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  ScrollView,
  TouchableOpacity,
  Share,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, RADII, SHADOWS, FONTS } from '../lib/theme';
import { useTheme } from '../lib/themeContext';
import {
  ADVENTURE_QUEST_CATEGORIES,
  getAdventureQuests,
  generateDestinationIcebreaker,
} from '../lib/adventureQuests';

export default function TravelAdventureQuestModal({
  visible,
  destinationName = 'Destination',
  onClose,
  onShareToChat,
}) {
  const { colors, isDark } = useTheme();
  const [selectedCategory, setSelectedCategory] = useState('all');

  const quests = getAdventureQuests(selectedCategory);
  const destinationIcebreaker = generateDestinationIcebreaker(destinationName);

  const handleShareQuest = async (quest) => {
    try {
      const message = `🎒 MaybeWe Solo Travel Quest: ${quest.title} (+${quest.points} XP)\n\n${quest.description}\n\n💡 Icebreaker: ${quest.icebreaker}\n\nAre you up for this challenge in ${destinationName}? Let's do it together!`;
      if (onShareToChat) {
        onShareToChat(message);
        onClose();
      } else {
        await Share.share({ message });
      }
    } catch {}
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <View style={[styles.sheet, { backgroundColor: isDark ? '#1E293B' : '#FFFFFF' }]}>
          {/* Header */}
          <View style={styles.header}>
            <View style={styles.headerTitleRow}>
              <View style={[styles.headerIcon, { backgroundColor: 'rgba(239, 68, 68, 0.15)' }]}>
                <Ionicons name="flame" size={20} color="#EF4444" />
              </View>
              <View>
                <Text style={[styles.title, { color: colors.text }]}>Spontaneous Travel Quests</Text>
                <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
                  Mini-adventures & icebreakers for {destinationName}
                </Text>
              </View>
            </View>

            <TouchableOpacity onPress={onClose} style={styles.closeBtn} accessibilityLabel="Close Quests">
              <Ionicons name="close" size={22} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          {/* Icebreaker Callout */}
          <View style={[styles.icebreakerCard, { backgroundColor: isDark ? 'rgba(239, 68, 68, 0.1)' : '#FEF2F2' }]}>
            <Ionicons name="chatbubbles-outline" size={18} color="#EF4444" style={{ marginTop: 2 }} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.icebreakerTitle, { color: isDark ? '#FCA5A5' : '#991B1B' }]}>
                Today's Icebreaker for {destinationName}
              </Text>
              <Text style={[styles.icebreakerText, { color: isDark ? '#FECACA' : '#7F1D1D' }]}>
                {destinationIcebreaker}
              </Text>
            </View>
          </View>

          {/* Category Filter Chips */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.categoryScroll}
          >
            {ADVENTURE_QUEST_CATEGORIES.map((cat) => {
              const active = selectedCategory === cat.id;
              return (
                <TouchableOpacity
                  key={cat.id}
                  onPress={() => setSelectedCategory(cat.id)}
                  style={[
                    styles.catChip,
                    {
                      backgroundColor: active
                        ? colors.primary
                        : isDark
                        ? 'rgba(255,255,255,0.06)'
                        : '#F1F5F9',
                    },
                  ]}
                >
                  <Ionicons
                    name={cat.icon}
                    size={15}
                    color={active ? '#FFFFFF' : colors.textSecondary}
                  />
                  <Text
                    style={[
                      styles.catChipText,
                      { color: active ? '#FFFFFF' : colors.text },
                    ]}
                  >
                    {cat.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {/* Quests List */}
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.questList}>
            {quests.map((quest) => (
              <View
                key={quest.id}
                style={[
                  styles.questCard,
                  {
                    backgroundColor: isDark ? 'rgba(255,255,255,0.03)' : '#F8FAFC',
                    borderColor: isDark ? 'rgba(255,255,255,0.08)' : '#E2E8F0',
                  },
                ]}
              >
                <View style={styles.questTopRow}>
                  <View style={styles.questBadge}>
                    <Text style={styles.questBadgeText}>{quest.badge}</Text>
                  </View>
                  <View style={styles.pointsPill}>
                    <Ionicons name="trophy-outline" size={12} color="#D97706" />
                    <Text style={styles.pointsText}>+{quest.points} XP</Text>
                  </View>
                </View>

                <Text style={[styles.questTitle, { color: colors.text }]}>{quest.title}</Text>
                <Text style={[styles.questDesc, { color: colors.textSecondary }]}>
                  {quest.description}
                </Text>

                <View style={styles.questBottomRow}>
                  <View style={styles.difficultyTag}>
                    <Text style={styles.difficultyText}>Difficulty: {quest.difficulty}</Text>
                  </View>

                  <TouchableOpacity
                    style={styles.shareQuestBtn}
                    onPress={() => handleShareQuest(quest)}
                  >
                    <Ionicons name="share-social-outline" size={14} color="#FFFFFF" />
                    <Text style={styles.shareQuestText}>Share Challenge</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ))}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  sheet: {
    borderTopLeftRadius: RADII.xl,
    borderTopRightRadius: RADII.xl,
    paddingTop: 16,
    paddingHorizontal: 20,
    paddingBottom: Platform.OS === 'ios' ? 36 : 24,
    maxHeight: '90%',
    ...SHADOWS.lg,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingBottom: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(150,150,150,0.2)',
  },
  headerTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  headerIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 16,
    fontFamily: FONTS.bold,
  },
  subtitle: {
    fontSize: 11.5,
    fontFamily: FONTS.regular,
    marginTop: 1,
  },
  closeBtn: {
    padding: 6,
  },
  icebreakerCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    padding: 12,
    borderRadius: RADII.md,
    marginTop: 14,
  },
  icebreakerTitle: {
    fontSize: 12,
    fontFamily: FONTS.bold,
    marginBottom: 2,
  },
  icebreakerText: {
    fontSize: 12.5,
    fontFamily: FONTS.medium,
    lineHeight: 18,
  },
  categoryScroll: {
    paddingVertical: 14,
    gap: 8,
  },
  catChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: RADII.full,
  },
  catChipText: {
    fontSize: 12,
    fontFamily: FONTS.medium,
  },
  questList: {
    gap: 12,
    paddingBottom: 10,
  },
  questCard: {
    padding: 14,
    borderRadius: RADII.lg,
    borderWidth: 1,
  },
  questTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  questBadge: {
    backgroundColor: 'rgba(239, 68, 68, 0.1)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADII.sm,
  },
  questBadgeText: {
    fontSize: 11,
    fontFamily: FONTS.bold,
    color: '#EF4444',
  },
  pointsPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADII.sm,
  },
  pointsText: {
    fontSize: 11,
    fontFamily: FONTS.bold,
    color: '#B45309',
  },
  questTitle: {
    fontSize: 14.5,
    fontFamily: FONTS.bold,
    marginBottom: 4,
  },
  questDesc: {
    fontSize: 12.5,
    fontFamily: FONTS.regular,
    lineHeight: 18,
    marginBottom: 12,
  },
  questBottomRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(150,150,150,0.15)',
  },
  difficultyTag: {
    backgroundColor: 'rgba(0,0,0,0.04)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADII.sm,
  },
  difficultyText: {
    fontSize: 11,
    fontFamily: FONTS.medium,
    color: '#6B7280',
  },
  shareQuestBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#3B82F6',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADII.md,
  },
  shareQuestText: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontFamily: FONTS.bold,
  },
});
