import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  Modal,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Platform,
  Dimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { FONTS, RADII, SHADOWS } from '../../lib/theme';
import { useTheme } from '../../lib/themeContext';

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const MONTH_SHORT = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

// Helper to format ISO YYYY-MM-DD
function toIsoString(year, month, day) {
  const m = String(month + 1).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${year}-${m}-${d}`;
}

// Helper to parse ISO string
function parseIsoDate(iso) {
  if (!iso || typeof iso !== 'string') return null;
  const parts = iso.split('-');
  if (parts.length < 3) return null;
  const y = parseInt(parts[0], 10);
  const m = parseInt(parts[1], 10) - 1;
  const d = parseInt(parts[2], 10);
  if (isNaN(y) || isNaN(m) || isNaN(d)) return null;
  return { year: y, month: m, day: d, date: new Date(y, m, d) };
}

// Pretty format date for display e.g. "30 Sep 2026"
function formatDisplayDate(iso) {
  const parsed = parseIsoDate(iso);
  if (!parsed) return '';
  return `${parsed.day} ${MONTH_SHORT[parsed.month]} ${parsed.year}`;
}

export default function CalendarPickerModal({
  visible,
  onClose,
  onSelectRange,
  onSelect,
  initialDateFrom = '',
  initialDepartureDate = '',
  initialDateTo = '',
  initialReturnDate = '',
  activeField = 'departure', // 'departure' | 'return'
  title = 'Select Trip Dates',
}) {
  const { colors, isDark } = useTheme();

  const startProp = initialDateFrom || initialDepartureDate || '';
  const endProp = initialDateTo || initialReturnDate || '';

  // Internal selection state
  const [selectedFrom, setSelectedFrom] = useState(startProp);
  const [selectedTo, setSelectedTo] = useState(endProp);

  // Year/Month view modes: 'calendar' | 'yearMonthPicker'
  const [pickerMode, setPickerMode] = useState('calendar');

  // Currently viewed month/year in calendar
  const today = useMemo(() => new Date(), []);
  const todayIso = useMemo(
    () => toIsoString(today.getFullYear(), today.getMonth(), today.getDate()),
    [today]
  );

  const [viewYear, setViewYear] = useState(() => {
    const parsed = parseIsoDate(startProp) || parseIsoDate(endProp);
    return parsed ? parsed.year : today.getFullYear();
  });

  const [viewMonth, setViewMonth] = useState(() => {
    const parsed = parseIsoDate(startProp) || parseIsoDate(endProp);
    return parsed ? parsed.month : today.getMonth();
  });

  // Available years for quick year-picker jump (current year to +5 years)
  const availableYears = useMemo(() => {
    const curY = today.getFullYear();
    const years = [];
    for (let y = curY; y <= curY + 6; y++) {
      years.push(y);
    }
    return years;
  }, [today]);

  // Sync state whenever modal opens
  useEffect(() => {
    if (visible) {
      setSelectedFrom(startProp);
      setSelectedTo(endProp);
      setPickerMode('calendar');

      const targetIso = activeField === 'return' && endProp ? endProp : startProp || endProp;

      const parsed = parseIsoDate(targetIso);
      if (parsed) {
        setViewYear(parsed.year);
        setViewMonth(parsed.month);
      } else {
        setViewYear(today.getFullYear());
        setViewMonth(today.getMonth());
      }
    }
  }, [visible, startProp, endProp, activeField, today]);

  // Calendar matrix computation
  const daysInMonth = useMemo(() => {
    return new Date(viewYear, viewMonth + 1, 0).getDate();
  }, [viewYear, viewMonth]);

  const firstDayIndex = useMemo(() => {
    return new Date(viewYear, viewMonth, 1).getDay();
  }, [viewYear, viewMonth]);

  // Navigation handlers
  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handleJumpYearMonth = (year, month) => {
    setViewYear(year);
    setViewMonth(month);
    setPickerMode('calendar');
  };

  // Date cell click handling for range selection
  const handleDayPress = (day) => {
    const clickedIso = toIsoString(viewYear, viewMonth, day);

    // If disabled past date, ignore
    if (clickedIso < todayIso) return;

    // Range selection state machine
    if (!selectedFrom || (selectedFrom && selectedTo)) {
      // Start a new selection
      setSelectedFrom(clickedIso);
      setSelectedTo('');
    } else if (selectedFrom && !selectedTo) {
      if (clickedIso < selectedFrom) {
        // Tapped earlier date: shift departure to this date
        setSelectedFrom(clickedIso);
      } else {
        // Tapped on or after departure date: complete range
        setSelectedTo(clickedIso);
      }
    }
  };

  const handleConfirm = () => {
    const callback = onSelectRange || onSelect;
    const finalFrom = selectedFrom || todayIso;
    const finalTo = selectedTo || finalFrom;

    if (callback) {
      callback({
        dateFrom: finalFrom,
        dateTo: finalTo,
      });
    }
    onClose?.();
  };

  const handleClear = () => {
    setSelectedFrom('');
    setSelectedTo('');
  };

  // Quick range helpers
  const handleQuickPreset = (daysAhead) => {
    const start = new Date(today);
    start.setDate(start.getDate() + 1);
    const end = new Date(start);
    end.setDate(end.getDate() + daysAhead);

    const fromIso = toIsoString(start.getFullYear(), start.getMonth(), start.getDate());
    const toIso = toIsoString(end.getFullYear(), end.getMonth(), end.getDate());

    setSelectedFrom(fromIso);
    setSelectedTo(toIso);
    setViewYear(start.getFullYear());
    setViewMonth(start.getMonth());
  };

  // Night calculation
  const nightsCount = useMemo(() => {
    if (!selectedFrom || !selectedTo) return 0;
    const p1 = parseIsoDate(selectedFrom);
    const p2 = parseIsoDate(selectedTo);
    if (!p1 || !p2) return 0;
    const diff = p2.date - p1.date;
    return Math.max(0, Math.round(diff / (1000 * 60 * 60 * 24)));
  }, [selectedFrom, selectedTo]);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.modalBackdrop}>
        <View style={styles.calendarCard}>
          {/* Top Header Row */}
          <View style={styles.headerRow}>
            <View style={styles.headerTitleWrap}>
              <Ionicons name="calendar-outline" size={20} color="#0084FF" style={{ marginRight: 8 }} />
              <Text style={styles.modalTitle}>{title}</Text>
            </View>
            <TouchableOpacity
              onPress={onClose}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              style={styles.closeBtn}
            >
              <Ionicons name="close" size={22} color="#64748B" />
            </TouchableOpacity>
          </View>

          {/* Travel Range Summary Banner */}
          <View style={styles.rangeSummaryBanner}>
            <View style={styles.rangePillBox}>
              <View style={styles.dateBlock}>
                <Text style={styles.dateBlockLabel}>DEPARTURE</Text>
                <Text style={styles.dateBlockValue}>
                  {selectedFrom ? formatDisplayDate(selectedFrom) : 'Select date'}
                </Text>
              </View>

              <View style={styles.rangeDividerLine}>
                <Ionicons name="arrow-forward" size={16} color="#0084FF" />
                {nightsCount > 0 && (
                  <Text style={styles.nightsBadge}>
                    {nightsCount} {nightsCount === 1 ? 'day' : 'days'}
                  </Text>
                )}
              </View>

              <View style={[styles.dateBlock, { alignItems: 'flex-end' }]}>
                <Text style={styles.dateBlockLabel}>RETURN</Text>
                <Text style={styles.dateBlockValue}>
                  {selectedTo ? formatDisplayDate(selectedTo) : 'Select date'}
                </Text>
              </View>
            </View>
          </View>

          {pickerMode === 'calendar' ? (
            <>
              {/* Month/Year Navigation Bar */}
              <View style={styles.monthNavBar}>
                <TouchableOpacity
                  onPress={handlePrevMonth}
                  style={styles.chevronBtn}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <Ionicons name="chevron-back" size={20} color="#0F172A" />
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={() => setPickerMode('yearMonthPicker')}
                  style={styles.monthYearSelectorBtn}
                  activeOpacity={0.7}
                >
                  <Text style={styles.monthYearText}>
                    {MONTH_NAMES[viewMonth]} {viewYear}
                  </Text>
                  <Ionicons name="caret-down" size={12} color="#0084FF" style={{ marginLeft: 6 }} />
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={handleNextMonth}
                  style={styles.chevronBtn}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                >
                  <Ionicons name="chevron-forward" size={20} color="#0F172A" />
                </TouchableOpacity>
              </View>

              {/* Weekdays Row */}
              <View style={styles.calendarBody}>
                <View style={styles.weekdaysRow}>
                  {WEEKDAYS.map((wd, i) => (
                    <Text
                      key={wd}
                      style={[
                        styles.weekdayText,
                        (i === 0 || i === 6) && { color: '#0084FF' },
                      ]}
                    >
                      {wd}
                    </Text>
                  ))}
                </View>

                {/* Days Grid */}
                <View style={styles.daysGrid}>
                  {Array.from({ length: firstDayIndex }).map((_, i) => (
                    <View key={`empty-${i}`} style={styles.dayCellPlaceholder} />
                  ))}

                  {Array.from({ length: daysInMonth }).map((_, i) => {
                    const day = i + 1;
                    const thisIso = toIsoString(viewYear, viewMonth, day);
                    const isPast = thisIso < todayIso;
                    const isToday = thisIso === todayIso;
                    const isStart = thisIso === selectedFrom;
                    const isEnd = thisIso === selectedTo;
                    const inRange =
                      selectedFrom &&
                      selectedTo &&
                      thisIso > selectedFrom &&
                      thisIso < selectedTo;

                    return (
                      <TouchableOpacity
                        key={`day-${day}`}
                        disabled={isPast}
                        onPress={() => handleDayPress(day)}
                        activeOpacity={0.7}
                        style={[
                          styles.dayCell,
                          isStart && styles.dayCellStart,
                          isEnd && styles.dayCellEnd,
                          inRange && styles.dayCellInRange,
                        ]}
                      >
                        <View
                          style={[
                            styles.dayInnerCircle,
                            isToday && !isStart && !isEnd && styles.todayInnerCircle,
                            (isStart || isEnd) && styles.selectedDayCircle,
                          ]}
                        >
                          <Text
                            style={[
                              styles.dayText,
                              isPast && styles.pastDayText,
                              isToday && !isStart && !isEnd && styles.todayText,
                              (isStart || isEnd) && styles.selectedDayText,
                              inRange && styles.inRangeDayText,
                            ]}
                          >
                            {day}
                          </Text>
                        </View>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                {/* Quick Presets */}
                <View style={styles.quickPresetsRow}>
                  <TouchableOpacity
                    onPress={() => handleQuickPreset(2)}
                    style={styles.presetBtn}
                  >
                    <Text style={styles.presetBtnText}>Weekend (2d)</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => handleQuickPreset(4)}
                    style={styles.presetBtn}
                  >
                    <Text style={styles.presetBtnText}>Short Trip (4d)</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => handleQuickPreset(7)}
                    style={styles.presetBtn}
                  >
                    <Text style={styles.presetBtnText}>Week (7d)</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </>
          ) : (
            /* Year / Month Quick Picker Mode */
            <View style={styles.yearMonthGridContainer}>
              <Text style={styles.pickerSectionHeading}>SELECT YEAR</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.yearScroll}
              >
                {availableYears.map((yr) => (
                  <TouchableOpacity
                    key={yr}
                    onPress={() => setViewYear(yr)}
                    style={[
                      styles.yearChip,
                      yr === viewYear && styles.activeYearChip,
                    ]}
                  >
                    <Text
                      style={[
                        styles.yearChipText,
                        yr === viewYear && styles.activeYearChipText,
                      ]}
                    >
                      {yr}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>

              <Text style={[styles.pickerSectionHeading, { marginTop: 14 }]}>
                SELECT MONTH
              </Text>
              <View style={styles.monthGrid}>
                {MONTH_SHORT.map((mName, mIdx) => {
                  const isActive = mIdx === viewMonth;
                  return (
                    <TouchableOpacity
                      key={mName}
                      onPress={() => handleJumpYearMonth(viewYear, mIdx)}
                      style={[
                        styles.monthGridCell,
                        isActive && styles.activeMonthCell,
                      ]}
                    >
                      <Text
                        style={[
                          styles.monthCellText,
                          isActive && styles.activeMonthCellText,
                        ]}
                      >
                        {mName}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          )}

          {/* Footer Action Buttons */}
          <View style={styles.footerRow}>
            <TouchableOpacity onPress={handleClear} style={styles.clearBtn}>
              <Text style={styles.clearBtnText}>Clear Dates</Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={handleConfirm}
              style={[styles.applyBtn, !selectedFrom && styles.applyBtnDisabled]}
              activeOpacity={0.85}
              disabled={!selectedFrom}
            >
              <LinearGradient
                colors={['#0084FF', '#0070E0']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles.applyBtnGradient}
              >
                <Ionicons name="checkmark-circle-outline" size={17} color="#FFFFFF" style={{ marginRight: 6 }} />
                <Text style={styles.applyBtnText}>Apply Dates</Text>
              </LinearGradient>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const { width: SCREEN_W } = Dimensions.get('window');
const CARD_WIDTH = Math.min(SCREEN_W - 32, 380);
const DAY_SIZE = Math.floor((CARD_WIDTH - 28) / 7);

const styles = StyleSheet.create({
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  calendarCard: {
    width: CARD_WIDTH,
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    overflow: 'hidden',
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.12,
        shadowRadius: 16,
      },
      android: {
        elevation: 8,
      },
    }),
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  headerTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: -0.2,
  },
  closeBtn: {
    padding: 4,
  },
  rangeSummaryBanner: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#F0F9FF',
    borderBottomWidth: 1,
    borderBottomColor: '#E0F2FE',
  },
  rangePillBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  dateBlock: {
    flex: 1,
  },
  dateBlockLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: '#0084FF',
    letterSpacing: 0.5,
    marginBottom: 2,
  },
  dateBlockValue: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
  },
  rangeDividerLine: {
    alignItems: 'center',
    paddingHorizontal: 8,
  },
  nightsBadge: {
    fontSize: 10,
    fontWeight: '600',
    color: '#64748B',
    marginTop: 2,
  },
  monthNavBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  chevronBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F8FAFC',
  },
  monthYearSelectorBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: '#F8FAFC',
  },
  monthYearText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
    letterSpacing: -0.2,
  },
  calendarBody: {
    paddingHorizontal: 14,
    paddingBottom: 8,
  },
  weekdaysRow: {
    flexDirection: 'row',
    marginBottom: 6,
  },
  weekdayText: {
    width: DAY_SIZE,
    textAlign: 'center',
    fontSize: 12,
    fontWeight: '700',
    color: '#64748B',
  },
  daysGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  dayCellPlaceholder: {
    width: DAY_SIZE,
    height: DAY_SIZE,
  },
  dayCell: {
    width: DAY_SIZE,
    height: DAY_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 2,
  },
  dayCellStart: {
    backgroundColor: '#0084FF',
    borderTopLeftRadius: DAY_SIZE / 2,
    borderBottomLeftRadius: DAY_SIZE / 2,
  },
  dayCellEnd: {
    backgroundColor: '#0084FF',
    borderTopRightRadius: DAY_SIZE / 2,
    borderBottomRightRadius: DAY_SIZE / 2,
  },
  dayCellInRange: {
    backgroundColor: '#E0F2FE',
  },
  dayInnerCircle: {
    width: DAY_SIZE - 4,
    height: DAY_SIZE - 4,
    borderRadius: (DAY_SIZE - 4) / 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  todayInnerCircle: {
    borderWidth: 1.5,
    borderColor: '#0084FF',
  },
  selectedDayCircle: {
    backgroundColor: '#0084FF',
  },
  dayText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#1E293B',
  },
  pastDayText: {
    color: '#CBD5E1',
    fontWeight: '400',
  },
  todayText: {
    color: '#0084FF',
    fontWeight: '800',
  },
  selectedDayText: {
    color: '#FFFFFF',
    fontWeight: '800',
  },
  inRangeDayText: {
    color: '#0369A1',
    fontWeight: '700',
  },
  quickPresetsRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 8,
    marginTop: 10,
    marginBottom: 4,
  },
  presetBtn: {
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 14,
    backgroundColor: '#F1F5F9',
  },
  presetBtnText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#475569',
  },
  yearMonthGridContainer: {
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  pickerSectionHeading: {
    fontSize: 11,
    fontWeight: '700',
    color: '#64748B',
    letterSpacing: 0.6,
    marginBottom: 8,
  },
  yearScroll: {
    gap: 8,
    paddingBottom: 4,
  },
  yearChip: {
    paddingVertical: 6,
    paddingHorizontal: 14,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
  },
  activeYearChip: {
    backgroundColor: '#0084FF',
    borderColor: '#0084FF',
  },
  yearChipText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#334155',
  },
  activeYearChipText: {
    color: '#FFFFFF',
  },
  monthGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  monthGridCell: {
    width: (CARD_WIDTH - 64) / 3,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
  },
  activeMonthCell: {
    backgroundColor: '#0084FF',
    borderColor: '#0084FF',
  },
  monthCellText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#334155',
  },
  activeMonthCellText: {
    color: '#FFFFFF',
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  clearBtn: {
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  clearBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#64748B',
  },
  applyBtn: {
    borderRadius: 20,
    overflow: 'hidden',
  },
  applyBtnDisabled: {
    opacity: 0.5,
  },
  applyBtnGradient: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 18,
  },
  applyBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: -0.2,
  },
});
