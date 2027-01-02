import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import { Platform, StyleSheet } from 'react-native';
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';

import { ThemeFadeView, ThemePressable as Pressable, ThemeText as Text, ThemeView as View } from '@/components/theme-transition';
import { type AppColors, type ThemeMode, useAppTheme } from '@/context/theme-context';
import { FrostedBackdrop } from '@/features/settings/frosted-backdrop';
import { useAndroidBackHandler } from '@/hooks/use-android-back-handler';
import { strings } from '@/i18n/strings';

const MODES: { value: ThemeMode; label: string }[] = [
  { value: 'light', label: strings.settings.appearance.modes.light },
  { value: 'dark', label: strings.settings.appearance.modes.dark },
  { value: 'system', label: strings.settings.appearance.modes.system },
];

const DROPDOWN_ROW_HEIGHT = 54;
const DROPDOWN_PADDING_V = 6;
const DROPDOWN_TOTAL_HEIGHT = DROPDOWN_ROW_HEIGHT * MODES.length + DROPDOWN_PADDING_V * 2;
const EXPAND_SPRING = { damping: 22, stiffness: 250, mass: 0.78 };

/** Mini UI preview swatch showing light / dark / split surface + accent dot */
function ThemePreviewSwatch({ mode, borderColor }: { mode: ThemeMode; borderColor: string }) {
  if (mode === 'light') {
    return (
      <View style={[swatchStyles.frame, { backgroundColor: '#F4F5FA', borderColor }]}>
        <View style={[swatchStyles.bar, { backgroundColor: '#FFFFFF' }]}>
          <View style={[swatchStyles.dot, { backgroundColor: '#4F46E5' }]} />
        </View>
      </View>
    );
  }
  if (mode === 'dark') {
    return (
      <View style={[swatchStyles.frame, { backgroundColor: '#0D0E14', borderColor }]}>
        <View style={[swatchStyles.bar, { backgroundColor: '#1B1D29' }]}>
          <View style={[swatchStyles.dot, { backgroundColor: '#818CF8' }]} />
        </View>
      </View>
    );
  }
  return (
    <View style={[swatchStyles.frame, swatchStyles.split, { borderColor }]}>
      <View style={swatchStyles.halfLight}>
        <View style={[swatchStyles.dotSplit, { backgroundColor: '#4F46E5' }]} />
      </View>
      <View style={swatchStyles.halfDark}>
        <View style={[swatchStyles.dotSplit, { backgroundColor: '#818CF8' }]} />
      </View>
    </View>
  );
}

/** Crisp geometric chevron */
function ChevronDown({ color }: { color: string }) {
  return (
    <View
      style={{
        width: 7.5,
        height: 7.5,
        borderRightWidth: 1.8,
        borderBottomWidth: 1.8,
        borderColor: color,
        transform: [{ rotate: '45deg' }, { translateY: -1.5 }, { translateX: -0.5 }],
      }}
    />
  );
}

/** Crisp geometric checkmark inside circular accent badge */
function CheckBadge({ bg, checkColor }: { bg: string; checkColor: string }) {
  return (
    <View style={[swatchStyles.checkBadge, { backgroundColor: bg }]}>
      <View
        style={{
          width: 9,
          height: 5,
          borderLeftWidth: 1.8,
          borderBottomWidth: 1.8,
          borderColor: checkColor,
          transform: [{ rotate: '-45deg' }, { translateY: -1 }],
        }}
      />
    </View>
  );
}

const swatchStyles = StyleSheet.create({
  frame: {
    width: 28,
    height: 20,
    borderRadius: 6,
    borderWidth: 1,
    padding: 2.5,
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
  bar: {
    height: 7,
    borderRadius: 3,
    justifyContent: 'center',
    paddingHorizontal: 2,
  },
  dot: {
    width: 4,
    height: 4,
    borderRadius: 2,
  },
  split: {
    padding: 0,
    flexDirection: 'row',
  },
  halfLight: {
    flex: 1,
    backgroundColor: '#F4F5FA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  halfDark: {
    flex: 1,
    backgroundColor: '#0D0E14',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dotSplit: {
    width: 4,
    height: 4,
    borderRadius: 2,
  },
  checkBadge: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

type OptionRowProps = {
  item: { value: ThemeMode; label: string };
  index: number;
  isSelected: boolean;
  expandProgress: ReturnType<typeof useSharedValue<number>>;
  colors: AppColors;
  onSelect: (mode: ThemeMode) => void;
};

/** Staggered animated dropdown option row */
function DropdownOptionRow({
  item,
  index,
  isSelected,
  expandProgress,
  colors,
  onSelect,
}: OptionRowProps) {
  const start = index * 0.14;
  const end = Math.min(1, start + 0.58);

  const rowAnimStyle = useAnimatedStyle(() => {
    const t = interpolate(expandProgress.value, [start, end], [0, 1], Extrapolation.CLAMP);
    return {
      opacity: t,
      transform: [
        { translateY: interpolate(t, [0, 1], [-8, 0], Extrapolation.CLAMP) },
        { scale: interpolate(t, [0, 1], [0.96, 1], Extrapolation.CLAMP) },
      ],
    };
  });

  return (
    <Animated.View style={rowAnimStyle}>
      <Pressable
        onPress={() => onSelect(item.value)}
        accessibilityRole="radio"
        accessibilityLabel={item.label}
        accessibilityState={{ checked: isSelected }}
        style={({ pressed }) => [
          styles.dropdownOption,
          {
            backgroundColor: isSelected
              ? colors.accentSoft
              : pressed
                ? colors.surfaceMuted
                : 'transparent',
          },
        ]}>
        <View style={styles.optionLeft}>
          <ThemePreviewSwatch mode={item.value} borderColor={colors.border} />
          <Text
            maxFontSizeMultiplier={1.3}
            style={[
              styles.optionTitle,
              {
                color: isSelected ? colors.accentText : colors.text,
                fontWeight: isSelected ? '700' : '600',
              },
            ]}>
            {item.label}
          </Text>
        </View>
        <ThemeFadeView
          pointerEvents="none"
          style={[styles.checkSlot, { opacity: isSelected ? 1 : 0 }]}>
          <CheckBadge bg={colors.selectedPill} checkColor="#FFFFFF" />
        </ThemeFadeView>
      </Pressable>
    </Animated.View>
  );
}

export function ThemeDropdown({ active = true }: { active?: boolean }) {
  const { mode, setMode, colors, isDark } = useAppTheme();
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const expandProgress = useSharedValue(0);
  const currentModeLabel = MODES.find((item) => item.value === mode)?.label ?? strings.settings.appearance.modes.system;

  const closeDropdown = (haptic: boolean) => {
    if (!dropdownOpen) return;
    if (haptic && Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    setDropdownOpen(false);
    expandProgress.value = withSpring(0, { damping: 24, stiffness: 280, mass: 0.75 });
  };

  const toggleDropdown = () => {
    const next = !dropdownOpen;
    if (Platform.OS !== 'web') {
      Haptics.selectionAsync().catch(() => {});
    }
    setDropdownOpen(next);
    expandProgress.value = withSpring(next ? 1 : 0, EXPAND_SPRING);
  };

  const handleSelectMode = (nextMode: ThemeMode) => {
    if (mode !== nextMode && Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    // Keep the menu open after picking a theme; it closes when the user
    // dismisses it or leaves Settings for Home.
    setMode(nextMode);
  };

  useEffect(() => {
    if (active || !dropdownOpen) return;
    const frame = requestAnimationFrame(() => {
      setDropdownOpen(false);
      expandProgress.value = withSpring(0, { damping: 24, stiffness: 280, mass: 0.75 });
    });
    return () => cancelAnimationFrame(frame);
  }, [active, dropdownOpen, expandProgress]);

  useAndroidBackHandler(active && dropdownOpen, () => {
    closeDropdown(false);
    return true;
  });

  const chevronStyle = useAnimatedStyle(() => ({
    transform: [
      {
        rotate: `${interpolate(expandProgress.value, [0, 1], [0, 180], Extrapolation.CLAMP)}deg`,
      },
    ],
  }));

  const dropdownStyle = useAnimatedStyle(() => ({
    height: Math.max(0, expandProgress.value * DROPDOWN_TOTAL_HEIGHT),
    opacity: interpolate(expandProgress.value, [0, 0.2, 1], [0, 0.7, 1], Extrapolation.CLAMP),
  }));

  return (
    <View
      style={[
        styles.section,
        {
          backgroundColor: colors.card,
          borderColor: dropdownOpen ? colors.selectedPill : colors.border,
          shadowColor: dropdownOpen ? colors.selectedPill : colors.shadow,
          shadowOpacity: dropdownOpen ? (isDark ? 0.25 : 0.14) : isDark ? 0.24 : 0.04,
          shadowRadius: dropdownOpen ? 16 : 10,
        },
      ]}>
      <FrostedBackdrop isDark={isDark} intensity={20} />
      {/* Trigger row */}
      <Pressable
        onPress={toggleDropdown}
        accessibilityRole="button"
        accessibilityLabel={strings.settings.appearance.themeA11y(currentModeLabel)}
        accessibilityHint={strings.settings.appearance.themeHint}
        accessibilityState={{ expanded: dropdownOpen }}
        style={({ pressed }) => [
          styles.dropdownTrigger,
          pressed && { backgroundColor: colors.surfaceMuted },
        ]}>
        <View style={styles.triggerLeft}>
          <ThemePreviewSwatch mode={mode} borderColor={colors.border} />
          <Text maxFontSizeMultiplier={1.3} style={[styles.triggerLabel, { color: colors.text }]}>{strings.settings.appearance.themeLabel}</Text>
        </View>

        <View style={styles.triggerRight}>
          <View
            style={[
              styles.currentPill,
              {
                backgroundColor: dropdownOpen ? colors.accentSoft : colors.surfaceMuted,
              },
            ]}>
            <Text
              maxFontSizeMultiplier={1.3}
              style={[
                styles.triggerValue,
                { color: dropdownOpen ? colors.accentText : colors.secondaryText },
              ]}>
              {currentModeLabel}
            </Text>
          </View>
          <View
            style={[
              styles.chevronPill,
              { backgroundColor: dropdownOpen ? colors.accentSoft : colors.surfaceMuted },
            ]}>
            <Animated.View style={chevronStyle}>
              <ChevronDown color={dropdownOpen ? colors.accentText : colors.secondaryText} />
            </Animated.View>
          </View>
        </View>
      </Pressable>

      {/* Subtle divider when expanded */}
      {dropdownOpen && (
        <View style={[styles.menuDivider, { backgroundColor: colors.border }]} />
      )}

      {/* Staggered spring-animated dropdown menu */}
      <Animated.View
        style={[styles.dropdownMenu, dropdownStyle]}
        pointerEvents={dropdownOpen ? 'auto' : 'none'}>
        <View style={styles.menuInner}>
          {MODES.map((item, index) => (
            <DropdownOptionRow
              key={item.value}
              item={item}
              index={index}
              isSelected={mode === item.value}
              expandProgress={expandProgress}
              colors={colors}
              onSelect={handleSelectMode}
            />
          ))}
        </View>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    borderRadius: 18,
    borderWidth: 1,
    overflow: 'hidden',
    shadowOffset: { width: 0, height: 6 },
    elevation: 2,
  },
  dropdownTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    height: 60,
    paddingHorizontal: 16,
  },
  triggerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  triggerLabel: {
    fontSize: 15.5,
    fontWeight: '700',
    letterSpacing: -0.1,
  },
  triggerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  currentPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 9,
  },
  triggerValue: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  chevronPill: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuDivider: {
    height: StyleSheet.hairlineWidth,
    marginHorizontal: 14,
  },
  dropdownMenu: {
    overflow: 'hidden',
  },
  menuInner: {
    paddingHorizontal: 8,
    paddingVertical: DROPDOWN_PADDING_V,
  },
  dropdownOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    height: DROPDOWN_ROW_HEIGHT,
    paddingHorizontal: 12,
    borderRadius: 12,
  },
  optionLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  optionTitle: {
    fontSize: 14.5,
    letterSpacing: -0.1,
  },
  checkSlot: {
    position: 'absolute',
    top: 0,
    right: 12,
    bottom: 0,
    width: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
