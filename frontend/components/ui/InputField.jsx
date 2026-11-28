import React, { useRef, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  TouchableOpacity,
  Animated,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { RADII, FONTS } from '../../lib/theme';
import { useTheme } from '../../lib/themeContext';

// On web, suppress native browser password reveal and clear controls (e.g. Edge ::-ms-reveal)
// to prevent duplicate eye icons beside our custom visibility toggle.
if (Platform.OS === 'web' && typeof document !== 'undefined') {
  const styleId = 'maybewe-suppress-native-password-reveal';
  if (!document.getElementById(styleId)) {
    const style = document.createElement('style');
    style.id = styleId;
    style.textContent = `
      input::-ms-reveal,
      input::-ms-clear {
        display: none !important;
        width: 0 !important;
        height: 0 !important;
      }
    `;
    document.head.appendChild(style);
  }
}

export default function InputField({
  label,
  placeholder,
  placeholderTextColor,
  helperText,
  value,
  onChangeText,
  secureTextEntry,
  keyboardType,
  autoCapitalize = 'sentences',
  autoCorrect,
  autoComplete,
  textContentType,
  accessibilityLabel,
  icon,
  error,
  style,
  inputStyle,
  multiline,
  numberOfLines,
  maxLength,
  rightAction,
  rightActionIcon,
  editable = true,
  onFocus,
  onBlur,
  returnKeyType,
  onSubmitEditing,
  accentColor,
  containerBg,
  containerBorderColor,
  textColor,
  labelColor,
  iconColor,
}) {
  const { colors } = useTheme();
  const [isFocused, setIsFocused] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const borderAnim = useRef(new Animated.Value(0)).current;

  const activePrimary = accentColor || colors.primary;
  const resolvedBg = containerBg || colors.inputBg;
  const resolvedBorder = containerBorderColor || colors.inputBorder;
  const resolvedText = textColor || colors.textPrimary;
  const resolvedLabel = labelColor || colors.textSecondary;
  const resolvedIcon = iconColor || colors.textMuted;

  const handleFocus = () => {
    setIsFocused(true);
    Animated.timing(borderAnim, {
      toValue: 1,
      duration: 200,
      useNativeDriver: false,
    }).start();
    onFocus?.();
  };

  const handleBlur = () => {
    setIsFocused(false);
    Animated.timing(borderAnim, {
      toValue: 0,
      duration: 200,
      useNativeDriver: false,
    }).start();
    onBlur?.();
  };

  const borderColor = borderAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [resolvedBorder, activePrimary],
  });

  const borderWidth = borderAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.5],
  });

  return (
    <View style={[styles.wrapper, style]}>
      {label && <Text style={[styles.label, { color: resolvedLabel }]}>{label}</Text>}
      <Animated.View
        style={[
          styles.inputContainer,
          {
            backgroundColor: resolvedBg,
            borderColor,
            borderWidth,
          },
          error && { borderColor: '#DC2626' },
          !editable && styles.inputDisabled,
        ]}
      >
        {icon && (
          <Ionicons
            name={icon}
            size={18}
            color={isFocused ? activePrimary : resolvedIcon}
            style={styles.leftIcon}
          />
        )}
        <TextInput
          style={[
            styles.input,
            { color: resolvedText },
            icon && styles.inputWithIcon,
            multiline && styles.multilineInput,
            inputStyle,
          ]}
          placeholder={placeholder}
          placeholderTextColor={placeholderTextColor || colors.textMuted || '#94A3B8'}
          value={value}
          onChangeText={onChangeText}
          secureTextEntry={secureTextEntry && !showPassword}
          keyboardType={keyboardType || 'default'}
          autoCapitalize={autoCapitalize}
          autoCorrect={autoCorrect}
          autoComplete={autoComplete}
          textContentType={textContentType}
          accessibilityLabel={accessibilityLabel || label}
          onFocus={handleFocus}
          onBlur={handleBlur}
          multiline={multiline}
          numberOfLines={numberOfLines}
          maxLength={maxLength}
          editable={editable}
          returnKeyType={returnKeyType}
          onSubmitEditing={onSubmitEditing}
          selectionColor={activePrimary}
        />
        {secureTextEntry && (
          <TouchableOpacity
            onPress={() => setShowPassword(!showPassword)}
            style={styles.rightIcon}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            accessibilityRole="button"
            accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
          >
            <Ionicons
              name={showPassword ? 'eye-outline' : 'eye-off-outline'}
              size={19}
              color={showPassword ? activePrimary : resolvedIcon}
            />
          </TouchableOpacity>
        )}
        {rightActionIcon && rightAction && !secureTextEntry && (
          <TouchableOpacity onPress={rightAction} style={styles.rightIcon}>
            <Ionicons name={rightActionIcon} size={18} color={activePrimary} />
          </TouchableOpacity>
        )}
      </Animated.View>
      {error ? (
        <Text style={[styles.errorText, { color: '#DC2626' }]}>{error}</Text>
      ) : helperText ? (
        <Text style={[styles.helperText, { color: resolvedIcon }]}>{helperText}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    marginBottom: 14,
  },
  label: {
    fontFamily: FONTS.semiBold,
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 7,
    letterSpacing: 0.2,
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: RADII.lg,
    borderWidth: 1,
    minHeight: 52,
    paddingHorizontal: 14,
  },
  leftIcon: {
    marginRight: 10,
  },
  rightIcon: {
    marginLeft: 10,
    padding: 2,
  },
  input: {
    fontFamily: FONTS.regular,
    flex: 1,
    fontSize: 15,
    paddingVertical: 14,
    fontWeight: '400',
    ...Platform.select({
      android: {
        includeFontPadding: false,
      },
      web: {
        outlineStyle: 'none',
      },
    }),
  },
  inputWithIcon: {
    paddingLeft: 0,
  },
  multilineInput: {
    paddingTop: 14,
    paddingBottom: 14,
    minHeight: 90,
    textAlignVertical: 'top',
  },
  inputDisabled: {
    opacity: 0.5,
  },
  helperText: {
    fontFamily: FONTS.regular,
    fontSize: 12,
    marginTop: 5,
    marginLeft: 4,
    lineHeight: 16,
  },
  errorText: {
    fontFamily: FONTS.medium,
    fontSize: 12,
    marginTop: 5,
    marginLeft: 4,
    fontWeight: '500',
  },
});
