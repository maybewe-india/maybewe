// ============================================================================
// MaybeWe — Live Currency Converter & Traveler Expense Splitter Modal
// Uses Frankfurter API (European Central Bank) • Real-time rates & Bill Splitter
// ============================================================================

import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TextInput,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, RADII, SHADOWS, FONTS } from '../lib/theme';
import { useTheme } from '../lib/themeContext';
import {
  SUPPORTED_CURRENCIES,
  getExchangeRates,
  convertCurrency,
  formatCurrencyValue,
  calculateSplitBill,
} from '../lib/currencyService';

export default function CurrencyConverterModal({
  visible,
  onClose,
  initialAmountINR = 1000,
}) {
  const { colors, isDark } = useTheme();

  const [ratesData, setRatesData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [ratesError, setRatesError] = useState(false);
  const [amountInput, setAmountInput] = useState(String(initialAmountINR || 1000));
  const [sourceCurrency, setSourceCurrency] = useState('INR');
  const [targetCurrency, setTargetCurrency] = useState('USD');
  const [splitTravelers, setSplitTravelers] = useState(2);

  const fetchRates = async (isMounted = true) => {
    setLoading(true);
    setRatesError(false);
    try {
      const data = await getExchangeRates();
      if (isMounted) {
        setRatesData(data);
        if (data?.isFallback) {
          setRatesError(true);
        }
      }
    } catch {
      if (isMounted) {
        setRatesError(true);
      }
    } finally {
      if (isMounted) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    let isMounted = true;

    if (visible) {
      fetchRates(isMounted);
      if (initialAmountINR) {
        setAmountInput(String(initialAmountINR));
      }
    }

    return () => {
      isMounted = false;
    };
  }, [visible, initialAmountINR]);

  if (!visible) return null;

  const numAmount = parseFloat(amountInput) || 0;
  const convertedAmount = convertCurrency(numAmount, sourceCurrency, targetCurrency, ratesData);

  // Split calculation
  const amountInINR = sourceCurrency === 'INR' ? numAmount : convertCurrency(numAmount, sourceCurrency, 'INR', ratesData);
  const splitInfo = calculateSplitBill(amountInINR, splitTravelers, targetCurrency, ratesData);

  const swapCurrencies = () => {
    const temp = sourceCurrency;
    setSourceCurrency(targetCurrency);
    setTargetCurrency(temp);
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
              <View style={[styles.headerIcon, { backgroundColor: 'rgba(16, 185, 129, 0.15)' }]}>
                <Ionicons name="calculator-outline" size={20} color="#10B981" />
              </View>
              <View>
                <Text style={[styles.title, { color: colors.text }]}>Travel Currency & Splitter</Text>
                <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
                  {ratesData?.isLive
                    ? `ECB Live Rates • ${ratesData.date}`
                    : ratesError || ratesData?.isFallback
                    ? 'Offline Baseline (ECB Reference)'
                    : 'Fetching European Central Bank rates...'}
                </Text>
              </View>
            </View>

            <TouchableOpacity onPress={onClose} style={styles.closeBtn} accessibilityLabel="Close Converter">
              <Ionicons name="close" size={22} color={colors.textSecondary} />
            </TouchableOpacity>
          </View>

          {/* Status Indicator Banner */}
          {loading ? (
            <View style={[styles.statusBanner, styles.statusBannerLoading]}>
              <ActivityIndicator size="small" color="#10B981" />
              <Text style={styles.statusBannerLoadingText}>Updating live ECB rates...</Text>
            </View>
          ) : ratesError || ratesData?.isFallback ? (
            <View style={[styles.statusBanner, styles.statusBannerOffline]}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
                <Ionicons name="cloud-offline-outline" size={14} color="#D97706" />
                <Text style={styles.statusBannerOfflineText}>
                  Live rates unavailable • Using offline baseline
                </Text>
              </View>
              <TouchableOpacity onPress={() => fetchRates(true)} style={styles.retryBtn} activeOpacity={0.7}>
                <Ionicons name="refresh" size={12} color="#D97706" />
                <Text style={styles.retryBtnText}>Retry</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={[styles.statusBanner, styles.statusBannerLive]}>
              <Ionicons name="checkmark-circle" size={14} color="#059669" />
              <Text style={styles.statusBannerLiveText}>
                Live official European Central Bank exchange rates active ({ratesData?.date})
              </Text>
            </View>
          )}

          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
            {/* Amount Input */}
            <View style={styles.inputCard}>
              <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>Enter Amount</Text>
              <View style={styles.amountRow}>
                <TextInput
                  style={[styles.amountInput, { color: colors.text, borderColor: colors.border }]}
                  keyboardType="numeric"
                  value={amountInput}
                  onChangeText={setAmountInput}
                  placeholder="0"
                  placeholderTextColor={colors.textSecondary}
                />
                <View style={styles.currencyPill}>
                  <Text style={styles.currencyPillText}>{sourceCurrency}</Text>
                </View>
              </View>
            </View>

            {/* Currency Swap Controls */}
            <View style={styles.conversionBar}>
              {/* Source Currency Selector */}
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipScroll}>
                {SUPPORTED_CURRENCIES.map((c) => (
                  <TouchableOpacity
                    key={c.code}
                    onPress={() => setSourceCurrency(c.code)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: sourceCurrency === c.code ? colors.primary : isDark ? 'rgba(255,255,255,0.06)' : '#F1F5F9',
                      },
                    ]}
                  >
                    <Text style={styles.chipFlag}>{c.flag}</Text>
                    <Text
                      style={[
                        styles.chipCode,
                        { color: sourceCurrency === c.code ? '#FFFFFF' : colors.text },
                      ]}
                    >
                      {c.code}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>

              <TouchableOpacity style={styles.swapBtn} onPress={swapCurrencies} accessibilityLabel="Swap Currencies">
                <Ionicons name="swap-vertical" size={20} color={colors.primary} />
              </TouchableOpacity>

              {/* Target Currency Selector */}
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipScroll}>
                {SUPPORTED_CURRENCIES.map((c) => (
                  <TouchableOpacity
                    key={c.code}
                    onPress={() => setTargetCurrency(c.code)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: targetCurrency === c.code ? '#10B981' : isDark ? 'rgba(255,255,255,0.06)' : '#F1F5F9',
                      },
                    ]}
                  >
                    <Text style={styles.chipFlag}>{c.flag}</Text>
                    <Text
                      style={[
                        styles.chipCode,
                        { color: targetCurrency === c.code ? '#FFFFFF' : colors.text },
                      ]}
                    >
                      {c.code}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>

            {/* Converted Output Display */}
            <View style={[styles.resultCard, { backgroundColor: isDark ? 'rgba(16, 185, 129, 0.12)' : '#ECFDF5' }]}>
              <Text style={[styles.resultSub, { color: isDark ? '#A7F3D0' : '#065F46' }]}>
                {formatCurrencyValue(numAmount, sourceCurrency)} equals
              </Text>
              <Text style={[styles.resultMain, { color: isDark ? '#34D399' : '#047857' }]}>
                {formatCurrencyValue(convertedAmount, targetCurrency)}
              </Text>
              <Text style={[styles.resultRate, { color: isDark ? '#6EE7B7' : '#059669' }]}>
                1 {sourceCurrency} = {convertCurrency(1, sourceCurrency, targetCurrency, ratesData)} {targetCurrency}
              </Text>
            </View>

            {/* Travel Buddy Expense Splitter */}
            <View style={[styles.splitterSection, { borderColor: isDark ? 'rgba(255,255,255,0.08)' : '#E2E8F0' }]}>
              <View style={styles.splitterHeader}>
                <Ionicons name="people-outline" size={18} color={colors.primary} />
                <Text style={[styles.splitterTitle, { color: colors.text }]}>Hangout & Stay Bill Splitter</Text>
              </View>

              <View style={styles.travelerSelector}>
                <Text style={[styles.travelerLabel, { color: colors.textSecondary }]}>Number of Travelers:</Text>
                <View style={styles.counterRow}>
                  <TouchableOpacity
                    onPress={() => setSplitTravelers(Math.max(1, splitTravelers - 1))}
                    style={[styles.counterBtn, { backgroundColor: isDark ? '#334155' : '#E2E8F0' }]}
                  >
                    <Text style={[styles.counterBtnText, { color: colors.text }]}>-</Text>
                  </TouchableOpacity>
                  <Text style={[styles.counterValue, { color: colors.text }]}>{splitTravelers}</Text>
                  <TouchableOpacity
                    onPress={() => setSplitTravelers(splitTravelers + 1)}
                    style={[styles.counterBtn, { backgroundColor: isDark ? '#334155' : '#E2E8F0' }]}
                  >
                    <Text style={[styles.counterBtnText, { color: colors.text }]}>+</Text>
                  </TouchableOpacity>
                </View>
              </View>

              <View style={[styles.splitResultBox, { backgroundColor: isDark ? 'rgba(255,255,255,0.04)' : '#F8FAFC' }]}>
                <View style={styles.splitResultItem}>
                  <Text style={[styles.splitItemLabel, { color: colors.textSecondary }]}>Each Traveler Pays (INR)</Text>
                  <Text style={[styles.splitItemValue, { color: colors.primary }]}>
                    {splitInfo.formattedPerPersonINR}
                  </Text>
                </View>
                {targetCurrency !== 'INR' && (
                  <View style={styles.splitResultItem}>
                    <Text style={[styles.splitItemLabel, { color: colors.textSecondary }]}>Equivalent ({targetCurrency})</Text>
                    <Text style={[styles.splitItemValue, { color: '#10B981' }]}>
                      {splitInfo.formattedPerPersonForeign}
                    </Text>
                  </View>
                )}
              </View>
            </View>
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
    maxHeight: '88%',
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
  statusBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: RADII.md,
    marginTop: 10,
    marginBottom: 4,
  },
  statusBannerLoading: {
    backgroundColor: 'rgba(16, 185, 129, 0.08)',
    justifyContent: 'center',
    gap: 8,
  },
  statusBannerLoadingText: {
    fontSize: 12,
    fontFamily: FONTS.medium,
    color: '#059669',
  },
  statusBannerOffline: {
    backgroundColor: 'rgba(245, 158, 11, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.25)',
  },
  statusBannerOfflineText: {
    fontSize: 11.5,
    fontFamily: FONTS.medium,
    color: '#D97706',
  },
  statusBannerLive: {
    backgroundColor: 'rgba(16, 185, 129, 0.08)',
    gap: 6,
    justifyContent: 'flex-start',
  },
  statusBannerLiveText: {
    fontSize: 11.5,
    fontFamily: FONTS.medium,
    color: '#059669',
  },
  retryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADII.sm,
    backgroundColor: 'rgba(245, 158, 11, 0.18)',
  },
  retryBtnText: {
    fontSize: 11,
    fontFamily: FONTS.bold,
    color: '#D97706',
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
  content: {
    paddingVertical: 16,
  },
  inputCard: {
    marginBottom: 14,
  },
  fieldLabel: {
    fontSize: 12,
    fontFamily: FONTS.medium,
    marginBottom: 6,
  },
  amountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  amountInput: {
    flex: 1,
    height: 48,
    borderWidth: 1,
    borderRadius: RADII.md,
    paddingHorizontal: 14,
    fontSize: 20,
    fontFamily: FONTS.bold,
  },
  currencyPill: {
    backgroundColor: '#3B82F6',
    paddingHorizontal: 14,
    height: 48,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  currencyPillText: {
    color: '#FFFFFF',
    fontFamily: FONTS.bold,
    fontSize: 14,
  },
  conversionBar: {
    marginVertical: 10,
    gap: 10,
  },
  chipScroll: {
    flexDirection: 'row',
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: RADII.full,
    marginRight: 8,
  },
  chipFlag: {
    fontSize: 14,
  },
  chipCode: {
    fontSize: 12,
    fontFamily: FONTS.bold,
  },
  swapBtn: {
    alignSelf: 'center',
    padding: 6,
    backgroundColor: 'rgba(0,0,0,0.04)',
    borderRadius: RADII.full,
  },
  resultCard: {
    padding: 16,
    borderRadius: RADII.lg,
    marginVertical: 14,
    alignItems: 'center',
  },
  resultSub: {
    fontSize: 13,
    fontFamily: FONTS.medium,
  },
  resultMain: {
    fontSize: 28,
    fontFamily: FONTS.bold,
    marginVertical: 4,
  },
  resultRate: {
    fontSize: 12,
    fontFamily: FONTS.regular,
  },
  splitterSection: {
    borderTopWidth: 1,
    paddingTop: 16,
    marginTop: 8,
  },
  splitterHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
  },
  splitterTitle: {
    fontSize: 14,
    fontFamily: FONTS.bold,
  },
  travelerSelector: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  travelerLabel: {
    fontSize: 13,
    fontFamily: FONTS.medium,
  },
  counterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  counterBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  counterBtnText: {
    fontSize: 18,
    fontFamily: FONTS.bold,
  },
  counterValue: {
    fontSize: 16,
    fontFamily: FONTS.bold,
  },
  splitResultBox: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    padding: 12,
    borderRadius: RADII.md,
  },
  splitResultItem: {
    flex: 1,
  },
  splitItemLabel: {
    fontSize: 11,
    fontFamily: FONTS.regular,
    marginBottom: 4,
  },
  splitItemValue: {
    fontSize: 18,
    fontFamily: FONTS.bold,
  },
});
