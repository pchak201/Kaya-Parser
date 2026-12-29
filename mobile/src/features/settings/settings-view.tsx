import * as Haptics from 'expo-haptics';
import { BlurTargetView, BlurView } from 'expo-blur';
import React, { useEffect, useState } from 'react';
import { Alert, Platform, Pressable, ScrollView, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRef, type ComponentRef } from 'react';
import Animated, {
  Extrapolation,
  Easing,
  interpolate,
  runOnJS,
  SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { AppColors, ThemeMode, useAppTheme } from '@/context/theme-context';
import { useTimetable } from '@/features/timetable/timetable-context';

export type StudentProfile = {
  student_name?: string;
  email?: string;
  roll_number?: string;
  section?: string;
  semester?: string;
  academic_session?: string;
  year?: string;
  term?: string;
  timetable_published?: string;
  last_updated?: string;
};

const MODES: { value: ThemeMode; label: string }[] = [
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
  { value: 'system', label: 'System' },
];

const DROPDOWN_ROW_HEIGHT = 54;
const DROPDOWN_PADDING_V = 6;
const DROPDOWN_TOTAL_HEIGHT = DROPDOWN_ROW_HEIGHT * MODES.length + DROPDOWN_PADDING_V * 2;
const EXPAND_SPRING = { damping: 22, stiffness: 250, mass: 0.78 };

function formatSemester(value?: string) {
  const number = Number(value);
  if (!value || !Number.isInteger(number)) return value;
  const suffix = number % 100 >= 11 && number % 100 <= 13
    ? 'th'
    : ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[number % 10] ?? 'th';
  return `${number}${suffix}`;
}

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

/** Staggered animated dropdown option row */
type OptionRowProps = {
  item: { value: ThemeMode; label: string };
  index: number;
  isSelected: boolean;
  expandProgress: SharedValue<number>;
  colors: AppColors;
  onSelect: (mode: ThemeMode) => void;
};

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
        {isSelected && <CheckBadge bg={colors.selectedPill} checkColor="#FFFFFF" />}
      </Pressable>
    </Animated.View>
  );
}

export function SettingsView({ profile }: { profile: StudentProfile }) {
  const { mode, setMode, colors, isDark } = useAppTheme();
  const { hasCredentials, error, syncStatus, needsLogin, remindersEnabled, reminderMinutes, setRemindersEnabled, setReminderMinutes, logout, showLogin, classes, clearCustomClasses, exportCustomClasses, importCustomClasses } = useTimetable();
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [reminderMessage, setReminderMessage] = useState('');
  const [importVisible, setImportVisible] = useState(false);
  const [importText, setImportText] = useState('');
  const [logoutConfirmVisible, setLogoutConfirmVisible] = useState(false);
  const [logoutConfirmMounted, setLogoutConfirmMounted] = useState(false);
  const [privacyVisible, setPrivacyVisible] = useState(false);
  const [privacyMounted, setPrivacyMounted] = useState(false);
  const logoutConfirmProgress = useSharedValue(0);
  const privacyProgress = useSharedValue(0);
  const settingsBlurTarget = useRef<ComponentRef<typeof View>>(null);
  const expandProgress = useSharedValue(0);

  useEffect(() => {
    if (hasCredentials) setReminderMessage('');
  }, [hasCredentials]);

  useEffect(() => {
    if (logoutConfirmVisible) {
      setLogoutConfirmMounted(true);
      logoutConfirmProgress.value = 0;
      requestAnimationFrame(() => {
        logoutConfirmProgress.value = withTiming(1, { duration: 260, easing: Easing.out(Easing.cubic) });
      });
    } else if (logoutConfirmMounted) {
      logoutConfirmProgress.value = withTiming(0, { duration: 220, easing: Easing.in(Easing.cubic) }, (finished) => {
        if (finished) runOnJS(setLogoutConfirmMounted)(false);
      });
    }
  }, [logoutConfirmVisible, logoutConfirmMounted, logoutConfirmProgress]);

  useEffect(() => {
    if (privacyVisible) {
      setPrivacyMounted(true);
      privacyProgress.value = 0;
      requestAnimationFrame(() => {
        privacyProgress.value = withTiming(1, { duration: 240, easing: Easing.out(Easing.cubic) });
      });
    } else if (privacyMounted) {
      privacyProgress.value = withTiming(0, { duration: 180, easing: Easing.in(Easing.cubic) }, (finished) => {
        if (finished) runOnJS(setPrivacyMounted)(false);
      });
    }
  }, [privacyVisible, privacyMounted, privacyProgress]);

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
    setMode(nextMode);
    setDropdownOpen(false);
    expandProgress.value = withSpring(0, { damping: 24, stiffness: 280, mass: 0.75 });
  };

  const handleReminderToggle = () => {
    if (!hasCredentials) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      setReminderMessage('Log in to Kaya before enabling class reminders.');
      return;
    }
    setReminderMessage('');
    setRemindersEnabled(!remindersEnabled).catch((reminderError) => {
      setReminderMessage(reminderError instanceof Error ? reminderError.message : 'Could not enable reminders.');
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
    });
  };

  const handleConfirmLogout = () => {
    setLogoutConfirmVisible(false);
    setTimeout(() => {
      logout();
    }, 260);
  };

  const handleResetCustomClasses = () => {
    Alert.alert(
      'Reset personal classes?',
      'This removes every class you added manually. Kaya timetable classes will not be affected.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Remove all', style: 'destructive', onPress: () => clearCustomClasses() },
      ],
    );
  };

  const handleExportClasses = async () => {
    await Share.share({
      title: 'Konnect personal classes',
      message: exportCustomClasses(),
    });
  };

  const handleImportClasses = async () => {
    try {
      await importCustomClasses(importText);
      setImportText('');
      setImportVisible(false);
      setReminderMessage('');
    } catch (importError) {
      setReminderMessage(importError instanceof Error ? importError.message : 'Could not import personal classes.');
    }
  };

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

  const logoutOverlayStyle = useAnimatedStyle(() => ({ opacity: logoutConfirmProgress.value }));
  const logoutCardStyle = useAnimatedStyle(() => ({
    opacity: logoutConfirmProgress.value,
    transform: [
      { translateY: (1 - logoutConfirmProgress.value) * 24 },
      { scale: 0.96 + logoutConfirmProgress.value * 0.04 },
    ],
  }));
  const privacyOverlayStyle = useAnimatedStyle(() => ({ opacity: privacyProgress.value }));
  const privacyCardStyle = useAnimatedStyle(() => ({
    opacity: privacyProgress.value,
    transform: [
      { translateY: (1 - privacyProgress.value) * 18 },
      { scale: 0.97 + privacyProgress.value * 0.03 },
    ],
  }));

  const currentModeLabel = MODES.find((m) => m.value === mode)?.label ?? 'System';

  const profileRows = [
    { label: 'Name', value: profile.student_name || '—' },
    { label: 'Roll No', value: profile.roll_number || '—' },
    { label: 'Email', value: profile.email || '—' },
    { label: 'Section', value: profile.section || '—' },
    { label: 'Year', value: profile.year || '—' },
    { label: 'Term', value: profile.term || '—' },
    { label: 'Semester', value: formatSemester(profile.semester) || '—' },
    { label: 'Last synced', value: profile.last_updated || 'Not synced yet' },
  ];

  return (
    <View style={styles.settingsRoot}>
    <BlurTargetView ref={settingsBlurTarget} style={styles.settingsTarget}>
    <ScrollView
      contentContainerStyle={styles.container}
      showsVerticalScrollIndicator={false}
      bounces
      alwaysBounceVertical
      overScrollMode="always">
      <View style={styles.header}>
        <Text style={[styles.title, { color: colors.text }]}>Settings</Text>
      </View>

      {!!error && (
        <Text style={[styles.errorText, { color: syncStatus === 'offline' ? '#C98222' : '#d14343' }]}>
          {needsLogin ? 'Your Kaya session needs attention. Please log in again.' : error}
        </Text>
      )}

      {profileRows.length > 0 && (
        <>
          <Text style={[styles.sectionLabel, { color: colors.secondaryText }]}>PROFILE</Text>
          <View
            style={[
              styles.section,
              styles.profileSection,
              {
                backgroundColor: colors.card,
                borderColor: colors.border,
                shadowColor: colors.shadow,
                shadowOpacity: isDark ? 0.24 : 0.04,
              },
            ]}>
            {profileRows.map((row, index) => (
              <View
                key={row.label}
                style={[
                  styles.profileRow,
                  index !== profileRows.length - 1 && [
                    styles.rowBorder,
                    { borderBottomColor: colors.border },
                  ],
                ]}>
                <Text style={[styles.profileLabel, { color: colors.secondaryText }]}>
                  {row.label}
                </Text>
                <Text
                  style={[styles.profileValue, { color: colors.text }]}
                  numberOfLines={1}>
                  {row.value}
                </Text>
              </View>
            ))}
          </View>
        </>
      )}

      <Pressable
        onPress={handleReminderToggle}
        accessibilityRole="switch"
        accessibilityLabel="Class reminders"
        accessibilityState={{ checked: remindersEnabled }}
        style={[styles.reminderRow, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <View style={styles.optionCopy}>
          <Text style={[styles.optionTitle, { color: colors.text }]}>Class reminders</Text>
          <Text style={[styles.optionDescription, { color: colors.secondaryText }]}>Notify me {reminderMinutes} minutes before class</Text>
        </View>
        <View style={[styles.toggle, { backgroundColor: remindersEnabled ? colors.selectedPill : colors.surfaceMuted }]}>
          <View style={[styles.toggleKnob, remindersEnabled && styles.toggleKnobOn]} />
        </View>
      </Pressable>
      {!!reminderMessage && <Text style={[styles.reminderMessage, { color: '#d14343' }]}>{reminderMessage}</Text>}
      {hasCredentials && (
        <View style={[styles.reminderTiming, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[styles.optionDescription, { color: colors.secondaryText }]}>Reminder timing</Text>
          <View style={styles.reminderTimingOptions}>
            {([5, 10, 15] as const).map((minutes) => (
              <Pressable
                key={minutes}
                onPress={() => setReminderMinutes(minutes)}
                accessibilityRole="radio"
                accessibilityState={{ checked: reminderMinutes === minutes }}
                style={[styles.reminderTimingOption, { backgroundColor: reminderMinutes === minutes ? colors.selectedPill : colors.surfaceMuted }]}>
                <Text style={[styles.reminderTimingText, { color: reminderMinutes === minutes ? '#FFFFFF' : colors.secondaryText }]}>{minutes} min</Text>
              </Pressable>
            ))}
          </View>
        </View>
      )}

      <Text style={[styles.sectionLabel, { color: colors.secondaryText, marginTop: 24 }]}>APPEARANCE</Text>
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
        {/* Trigger row */}
        <Pressable
          onPress={toggleDropdown}
          accessibilityRole="button"
          accessibilityState={{ expanded: dropdownOpen }}
          style={({ pressed }) => [
            styles.dropdownTrigger,
            pressed && { backgroundColor: colors.surfaceMuted },
          ]}>
          <View style={styles.triggerLeft}>
            <ThemePreviewSwatch mode={mode} borderColor={colors.border} />
            <Text style={[styles.triggerLabel, { color: colors.text }]}>Theme</Text>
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

      {hasCredentials && !needsLogin ? (
        <Pressable onPress={() => setLogoutConfirmVisible(true)} accessibilityRole="button" accessibilityLabel="Log out" style={styles.logoutButton}>
          <Text style={[styles.logoutText, { color: '#d14343' }]}>Log out</Text>
        </Pressable>
      ) : (
        <Pressable onPress={showLogin} accessibilityRole="button" accessibilityLabel={needsLogin ? 'Sign in again' : 'Log in to Kaya'} style={[styles.loginButton, { backgroundColor: colors.selectedPill }]}>
          <Text style={styles.loginButtonText}>{needsLogin ? 'Sign in again' : 'Log in to Kaya'}</Text>
        </Pressable>
      )}

      {classes.some((item) => item.is_custom) && (
        <>
          <Pressable onPress={handleExportClasses} style={[styles.resetButton, { borderColor: colors.border, backgroundColor: colors.card }]} accessibilityLabel="Export personal classes">
            <Text style={[styles.resetButtonText, { color: colors.secondaryText }]}>Export personal classes</Text>
          </Pressable>
          <Pressable onPress={() => setImportVisible(true)} style={[styles.resetButton, { borderColor: colors.border, backgroundColor: colors.card }]} accessibilityLabel="Import personal classes">
            <Text style={[styles.resetButtonText, { color: colors.secondaryText }]}>Import personal classes</Text>
          </Pressable>
          <Pressable onPress={handleResetCustomClasses} style={[styles.resetButton, { borderColor: colors.border, backgroundColor: colors.card }]} accessibilityLabel="Reset personal classes">
            <Text style={[styles.resetButtonText, { color: '#C53B3B' }]}>Reset personal classes</Text>
          </Pressable>
        </>
      )}

      <Text style={[styles.sectionLabel, { color: colors.secondaryText, marginTop: 28 }]}>ABOUT</Text>
      <View style={[styles.aboutCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <Text style={[styles.aboutTitle, { color: colors.text }]}>Konnect</Text>
        <Text style={[styles.aboutText, { color: colors.secondaryText }]}>Version 0.1.0 · A simple timetable companion for Kaya.</Text>
        <Pressable onPress={() => setPrivacyVisible(true)} accessibilityRole="button" accessibilityLabel="Privacy information">
          <Text style={[styles.privacyLink, { color: colors.accentText }]}>Privacy information</Text>
        </Pressable>
      </View>

      {!!profile.timetable_published && (
        <Text style={[styles.metaText, { color: colors.mutedText }]}>
          Timetable published {profile.timetable_published}
        </Text>
      )}
    </ScrollView>
    </BlurTargetView>
    {importVisible && (
      <View style={[styles.importOverlay, { backgroundColor: colors.background }]}>
        <Text style={[styles.importTitle, { color: colors.text }]}>Import personal classes</Text>
        <Text style={[styles.importDescription, { color: colors.secondaryText }]}>Paste a Konnect personal-classes JSON export below.</Text>
        <TextInput
          value={importText}
          onChangeText={setImportText}
          multiline
          autoCapitalize="none"
          autoCorrect={false}
          placeholder="Paste JSON here"
          placeholderTextColor={colors.mutedText}
          style={[styles.importInput, { color: colors.text, backgroundColor: colors.card, borderColor: colors.border }]}
        />
        <View style={styles.importActions}>
          <Pressable onPress={() => { setImportVisible(false); setImportText(''); }} style={[styles.logoutAction, { backgroundColor: colors.surfaceMuted }]}>
            <Text style={[styles.logoutActionText, { color: colors.text }]}>Cancel</Text>
          </Pressable>
          <Pressable onPress={handleImportClasses} style={[styles.logoutAction, { backgroundColor: colors.selectedPill }]}>
            <Text style={[styles.logoutActionText, { color: '#FFFFFF' }]}>Import</Text>
          </Pressable>
        </View>
      </View>
    )}
    {privacyMounted && (
      <Animated.View style={[styles.privacyOverlay, privacyOverlayStyle]}>
        <BlurView intensity={35} blurMethod="dimezisBlurViewSdk31Plus" blurTarget={settingsBlurTarget} tint={isDark ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
        <View style={[styles.logoutTint, { backgroundColor: isDark ? 'rgba(0, 0, 0, 0.42)' : 'rgba(255, 255, 255, 0.32)' }]} />
        <Pressable style={styles.logoutDismiss} onPress={() => setPrivacyVisible(false)} accessibilityLabel="Close privacy information" />
        <View style={styles.logoutCenter} pointerEvents="box-none">
          <Animated.View style={[styles.privacyCard, { backgroundColor: colors.card, borderColor: colors.border }, privacyCardStyle]}>
            <Text style={[styles.privacyEyebrow, { color: colors.accentText }]}>KONNECT · PRIVACY</Text>
            <Text style={[styles.logoutTitle, { color: colors.text }]}>Your data stays with you.</Text>
            <Text style={[styles.privacyBody, { color: colors.secondaryText }]}>
              Your Kaya username and password are stored in the device’s secure storage. Timetable data and personal classes are cached locally so Konnect can work offline.
            </Text>
            <Text style={[styles.privacyBody, { color: colors.secondaryText }]}>
              Konnect sends your credentials directly to Kaya when you sync. It does not use a separate backend, sell your data, or share it with third parties.
            </Text>
            <Pressable onPress={() => setPrivacyVisible(false)} style={[styles.privacyCloseButton, { backgroundColor: colors.selectedPill }]} accessibilityRole="button">
              <Text style={styles.loginButtonText}>Done</Text>
            </Pressable>
          </Animated.View>
        </View>
      </Animated.View>
    )}
    {logoutConfirmMounted && (
      <Animated.View style={[styles.logoutOverlay, logoutOverlayStyle]}>
        <BlurView intensity={40} blurMethod="dimezisBlurViewSdk31Plus" blurTarget={settingsBlurTarget} tint={isDark ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
        <View style={[styles.logoutTint, { backgroundColor: isDark ? 'rgba(0, 0, 0, 0.34)' : 'rgba(255, 255, 255, 0.28)' }]} />
        <Pressable style={styles.logoutDismiss} onPress={() => setLogoutConfirmVisible(false)} accessibilityLabel="Cancel logout" />
        <View style={styles.logoutCenter} pointerEvents="box-none">
          <Animated.View style={[styles.logoutCard, { backgroundColor: colors.background, borderColor: colors.border }, logoutCardStyle]}>
            <Text style={[styles.logoutTitle, { color: colors.text }]}>Log out?</Text>
            <Text style={[styles.logoutMessage, { color: colors.secondaryText }]}>You can sign in again whenever you want to view your timetable.</Text>
            <View style={styles.logoutActions}>
              <Pressable onPress={() => setLogoutConfirmVisible(false)} style={[styles.logoutAction, { backgroundColor: colors.surfaceMuted }]}>
                <Text style={[styles.logoutActionText, { color: colors.text }]}>Cancel</Text>
              </Pressable>
              <Pressable onPress={handleConfirmLogout} style={[styles.logoutAction, { backgroundColor: '#C53B3B' }]}>
                <Text style={[styles.logoutActionText, { color: '#FFFFFF' }]}>Log out</Text>
              </Pressable>
            </View>
          </Animated.View>
        </View>
      </Animated.View>
    )}
    </View>
  );
}

const styles = StyleSheet.create({
  settingsRoot: { flex: 1 },
  settingsTarget: { flex: 1 },
  container: {
    paddingHorizontal: 18,
    paddingTop: 18,
    paddingBottom: 124,
  },
  header: {
    marginBottom: 26,
  },
  kicker: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.2,
    marginBottom: 5,
  },
  title: {
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: -0.7,
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.1,
    marginBottom: 9,
    marginLeft: 4,
  },
  section: {
    borderRadius: 18,
    borderWidth: 1,
    overflow: 'hidden',
    shadowOffset: { width: 0, height: 6 },
    shadowRadius: 10,
    elevation: 2,
  },
  profileSection: {
    marginBottom: 22,
  },
  profileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 13,
    gap: 14,
  },
  profileLabel: {
    fontSize: 13.5,
    fontWeight: '600',
  },
  profileValue: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: '700',
    textAlign: 'right',
    fontVariant: ['tabular-nums'],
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
  rowBorder: {
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  metaText: {
    fontSize: 12,
    fontWeight: '500',
    textAlign: 'center',
    marginTop: 22,
    letterSpacing: 0.2,
  },
  syncButton: { alignItems: 'center', borderRadius: 13, marginBottom: 10, minHeight: 48, justifyContent: 'center' },
  syncButtonText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  errorText: { fontSize: 12, marginBottom: 14, textAlign: 'center' },
  optionCopy: { flex: 1, paddingRight: 12 },
  optionDescription: { fontSize: 12.5, marginTop: 2 },
  reminderRow: { alignItems: 'center', borderRadius: 16, borderWidth: 1, flexDirection: 'row', marginTop: 18, paddingHorizontal: 16, paddingVertical: 14 },
  toggle: { borderRadius: 15, height: 30, justifyContent: 'center', paddingHorizontal: 3, width: 52 },
  toggleKnob: { backgroundColor: '#FFFFFF', borderRadius: 12, height: 24, width: 24 },
  toggleKnobOn: { alignSelf: 'flex-end' },
  logoutButton: { alignItems: 'center', paddingVertical: 22 },
  logoutText: { fontSize: 14, fontWeight: '700' },
  logoutOverlay: { bottom: 0, left: 0, position: 'absolute', right: 0, top: 0, zIndex: 20 },
  logoutTint: { bottom: 0, left: 0, position: 'absolute', right: 0, top: 0 },
  logoutDismiss: { bottom: 0, left: 0, position: 'absolute', right: 0, top: 0 },
  logoutCenter: { flex: 1, justifyContent: 'center', padding: 20 },
  logoutCard: { borderRadius: 26, borderWidth: 1, padding: 22, shadowColor: '#000000', shadowOpacity: 0.2, shadowRadius: 20, elevation: 10 },
  logoutTitle: { fontSize: 22, fontWeight: '800', letterSpacing: -0.4 },
  logoutMessage: { fontSize: 14, lineHeight: 20, marginTop: 8 },
  logoutActions: { flexDirection: 'row', gap: 9, marginTop: 22 },
  logoutAction: { alignItems: 'center', borderRadius: 12, flex: 1, minHeight: 46, justifyContent: 'center' },
  logoutActionText: { fontSize: 14, fontWeight: '800' },
  loginButton: { alignItems: 'center', borderRadius: 13, marginTop: 10, minHeight: 48, justifyContent: 'center' },
  loginButtonText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  resetButton: { alignItems: 'center', borderRadius: 13, borderWidth: 1, marginTop: 12, minHeight: 44, justifyContent: 'center' },
  resetButtonText: { fontSize: 13, fontWeight: '700' },
  reminderMessage: { fontSize: 12, lineHeight: 17, marginTop: 8, textAlign: 'center' },
  reminderTiming: { borderRadius: 14, borderWidth: 1, marginTop: 10, padding: 12 },
  reminderTimingOptions: { flexDirection: 'row', gap: 8, marginTop: 9 },
  reminderTimingOption: { borderRadius: 9, flex: 1, paddingVertical: 9 },
  reminderTimingText: { fontSize: 11, fontWeight: '800', textAlign: 'center' },
  aboutCard: { borderRadius: 16, borderWidth: 1, padding: 16 },
  aboutTitle: { fontSize: 16, fontWeight: '800' },
  aboutText: { fontSize: 12, lineHeight: 18, marginTop: 5 },
  privacyLink: { fontSize: 12, fontWeight: '800', marginTop: 12 },
  importOverlay: { bottom: 0, left: 0, padding: 20, position: 'absolute', right: 0, top: 0, zIndex: 30 },
  importTitle: { fontSize: 24, fontWeight: '800', marginTop: 30 },
  importDescription: { fontSize: 13, lineHeight: 19, marginTop: 7 },
  importInput: { borderRadius: 13, borderWidth: 1, flex: 1, fontSize: 13, marginTop: 18, padding: 13, textAlignVertical: 'top' },
  importActions: { flexDirection: 'row', gap: 9, marginBottom: 20, marginTop: 14 },
  privacyOverlay: { bottom: 0, left: 0, position: 'absolute', right: 0, top: 0, zIndex: 25 },
  privacyCard: { borderRadius: 26, borderWidth: 1, padding: 22, shadowColor: '#000000', shadowOpacity: 0.22, shadowRadius: 24, elevation: 12 },
  privacyEyebrow: { fontSize: 11, fontWeight: '900', letterSpacing: 1.5 },
  privacyBody: { fontSize: 14, lineHeight: 21, marginTop: 13 },
  privacyCloseButton: { alignItems: 'center', borderRadius: 12, marginTop: 22, minHeight: 48, justifyContent: 'center' },
});
