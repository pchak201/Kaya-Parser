import { BlurTargetView, BlurView } from 'expo-blur';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, StyleSheet, useWindowDimensions } from 'react-native';
import Animated, {
  Easing,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { ThemePressable as Pressable, ThemeText as Text, ThemeView as View } from '@/components/theme-transition';
import { type AppColors, useAppTheme } from '@/context/theme-context';
import { hasNativeBlurSupport } from '@/features/settings/blur-support';
import type { StudentProfile } from '@/features/settings/settings-view';
import { formatGreeting, formatLastSynced, formatTodayHeader } from '@/features/timetable/time-utils';
import { useReducedMotionPreference } from '@/hooks/use-reduced-motion';
import { strings } from '@/i18n/strings';

/** Soft frosted-glass layer for the small sync button. */
function SyncButtonGlass({ isDark }: { isDark: boolean }) {
  const target = useRef<ComponentRef<typeof View>>(null);
  const { reduceTransparency } = useAppTheme();
  const supported = hasNativeBlurSupport() && !reduceTransparency;

  if (!supported) return null;

  const palette = isDark
    ? {
        base: '#1B2033',
        highlight: '#3A4770',
        accent: '#203754',
        overlay: 'rgba(15, 17, 26, 0.18)',
      }
    : {
        base: '#D5E0F7',
        highlight: '#FFFFFF',
        accent: '#9EB5EC',
        overlay: 'rgba(255, 255, 255, 0.2)',
      };

  return (
    <>
      <BlurTargetView ref={target} style={StyleSheet.absoluteFill} pointerEvents="none">
        <View style={[StyleSheet.absoluteFill, { backgroundColor: palette.base }]} />
        <View
          style={[
            styles.syncGlassBlob,
            styles.syncGlassHighlight,
            { backgroundColor: palette.highlight },
          ]}
        />
        <View
          style={[
            styles.syncGlassBlob,
            styles.syncGlassAccent,
            { backgroundColor: palette.accent },
          ]}
        />
      </BlurTargetView>
      <BlurView
        intensity={70}
        blurMethod="dimezisBlurViewSdk31Plus"
        blurTarget={target}
        tint="default"
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      />
      <View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, { backgroundColor: palette.overlay }]}
      />
    </>
  );
}

/** Smoothly expands/fades in the sync notice and collapses it again without a layout jump. */
function SyncNotice({ message, color }: { message: string | null; color: string }) {
  const reducedMotion = useReducedMotionPreference();
  const { fontScale } = useWindowDimensions();
  const clampedFontScale = Math.max(1, Math.min(fontScale, 1.3));
  const [displayed, setDisplayed] = useState<string | null>(message);
  const progress = useSharedValue(message ? 1 : 0);

  useEffect(() => {
    if (message) {
      // Keep the previous notice text around while the exit animation runs.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setDisplayed(message);
      progress.value = reducedMotion
        ? 1
        : withTiming(1, { duration: 300, easing: Easing.out(Easing.cubic) });
      return;
    }

    if (reducedMotion) {
      progress.value = 0;
      setDisplayed(null);
      return;
    }

    progress.value = withTiming(
      0,
      { duration: 200, easing: Easing.in(Easing.cubic) },
      (finished) => {
        if (finished) runOnJS(setDisplayed)(null);
      }
    );
  }, [message, progress, reducedMotion]);

  const expandedHeight = 14 * clampedFontScale + 5;
  const animatedStyle = useAnimatedStyle(() => ({
    height: interpolate(progress.value, [0, 1], [0, expandedHeight]),
    opacity: progress.value,
    transform: reducedMotion ? [] : [{ translateY: interpolate(progress.value, [0, 1], [-4, 0]) }],
  }));

  return (
    <Animated.View style={[styles.syncNoticeSlot, animatedStyle]} pointerEvents="none">
      {displayed && (
        <Text
          accessibilityLiveRegion="polite"
          maxFontSizeMultiplier={1.3}
          style={[styles.syncSuccess, { color }]}>
          {displayed}
        </Text>
      )}
    </Animated.View>
  );
}

type HomeHeaderProps = {
  colors: AppColors;
  isDark: boolean;
  now: Date;
  profile: StudentProfile;
  syncing: boolean;
  syncStatus: 'idle' | 'syncing' | 'offline' | 'error';
  syncNotice: string | null;
  error: string | null;
  hasCredentials: boolean;
  needsLogin: boolean;
  onRefresh: () => void;
  onLogin: () => void;
};

export function HomeHeader({
  colors,
  isDark,
  now,
  profile,
  syncing,
  syncStatus,
  syncNotice,
  error,
  hasCredentials,
  needsLogin,
  onRefresh,
  onLogin,
}: HomeHeaderProps) {
  const { reduceTransparency } = useAppTheme();
  const glassSupported = hasNativeBlurSupport() && !reduceTransparency;
  const glassBorder = glassSupported
    ? isDark
      ? 'rgba(255, 255, 255, 0.2)'
      : 'rgba(91, 105, 136, 0.32)'
    : colors.border;
  const offline = syncStatus === 'offline';
  const authError = needsLogin && hasCredentials;
  const warningColor = isDark ? '#FCD34D' : '#9A5B0B';
  const dangerColor = isDark ? '#FCA5A5' : '#B42323';
  const lastSynced = formatLastSynced(profile.last_updated);
  const syncLabelText = offline
    ? strings.home.header.offline(
        profile.last_updated ? lastSynced : strings.home.header.showingSavedTimetable
      )
    : lastSynced;

  return (
    <View style={styles.header}>
      <View style={styles.headerTopRow}>
        <Text style={[styles.kicker, { color: colors.secondaryText }]}>
          {formatTodayHeader(now).toUpperCase()}
        </Text>
        {hasCredentials && (
          <Pressable
            onPress={onRefresh}
            disabled={syncing}
            accessibilityRole="button"
            accessibilityLabel={strings.home.header.syncButtonA11y}
            accessibilityState={{ busy: syncing, disabled: syncing }}
            style={[
              styles.syncButton,
              {
                backgroundColor: glassSupported ? 'transparent' : colors.surfaceMuted,
                borderColor: glassBorder,
                opacity: syncing ? 0.65 : 1,
              },
            ]}>
            <SyncButtonGlass isDark={isDark} />
            <View style={styles.syncButtonContent}>
              {syncing ? <ActivityIndicator size="small" color={colors.accentText} /> : <Text maxFontSizeMultiplier={1.4} style={[styles.syncButtonText, { color: colors.accentText }]}>{strings.home.header.syncButton}</Text>}
            </View>
          </Pressable>
        )}
      </View>
      <Text
        accessibilityRole="header"
        style={[styles.title, { color: colors.text }]}
        numberOfLines={1}
        adjustsFontSizeToFit>
        {formatGreeting(profile.student_name, now.getHours())}
      </Text>
      <View style={styles.syncRow}>
        <Text style={[styles.syncLabel, { color: offline ? warningColor : colors.mutedText }]}>
          {syncLabelText}
        </Text>
      </View>
      <SyncNotice message={syncNotice} color={colors.accentText} />
      {!!error && !offline && !authError && (
        <Text accessibilityLiveRegion="polite" style={[styles.syncError, { color: dangerColor }]}>
          {error}
        </Text>
      )}
      {authError && (
        <View style={styles.authErrorRow}>
          <Text accessibilityLiveRegion="polite" style={[styles.syncError, styles.authErrorText, { color: dangerColor }]}>
            {strings.home.header.sessionExpired}
          </Text>
          <Pressable
            onPress={onLogin}
            containerStyle={styles.retryButtonSlot}
            style={[styles.retryButton, { borderColor: colors.border }]}
            accessibilityRole="button"
            accessibilityLabel={strings.home.header.signInAgain}>
            <Text style={[styles.retryButtonText, { color: colors.accentText }]}>{strings.home.header.signInAgain}</Text>
          </Pressable>
        </View>
      )}
      {offline && hasCredentials && (
        <Pressable onPress={onRefresh} disabled={syncing} containerStyle={styles.retryButtonSlot} style={[styles.retryButton, { borderColor: colors.border }]} accessibilityRole="button" accessibilityLabel={strings.home.header.retrySyncA11y} accessibilityState={{ busy: syncing, disabled: syncing }}>
          <Text style={[styles.retryButtonText, { color: colors.accentText }]}>{syncing ? strings.common.syncing : strings.home.header.retrySync}</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    paddingHorizontal: 18,
    paddingTop: 18,
    paddingBottom: 20,
  },
  headerTopRow: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  kicker: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.2,
    marginBottom: 5,
  },
  title: {
    fontSize: 25,
    fontWeight: '800',
    letterSpacing: -0.6,
  },
  syncLabel: { fontSize: 12, fontWeight: '500', marginTop: 6 },
  syncRow: { alignItems: 'center', flexDirection: 'row', gap: 10, marginTop: 2 },
  syncButton: {
    borderRadius: 9,
    borderWidth: 1,
    minWidth: 48,
    overflow: 'hidden',
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  syncButtonContent: { alignItems: 'center', justifyContent: 'center', zIndex: 1 },
  syncButtonText: { fontSize: 11, fontWeight: '800', textAlign: 'center' },
  syncGlassBlob: { position: 'absolute' },
  syncGlassHighlight: {
    width: 36,
    height: 36,
    borderRadius: 18,
    top: -14,
    left: -8,
  },
  syncGlassAccent: {
    width: 34,
    height: 34,
    borderRadius: 17,
    bottom: -16,
    right: -10,
  },
  syncNoticeSlot: { overflow: 'hidden' },
  syncSuccess: { fontSize: 11, fontWeight: '700', lineHeight: 14, marginTop: 5 },
  syncError: { fontSize: 11, lineHeight: 15, marginTop: 6, maxWidth: '92%' },
  authErrorRow: { alignItems: 'flex-start', gap: 0 },
  authErrorText: { marginTop: 6 },
  retryButtonSlot: { alignSelf: 'flex-start' },
  retryButton: { borderRadius: 9, borderWidth: 1, marginTop: 7, paddingHorizontal: 10, paddingVertical: 6 },
  retryButtonText: { fontSize: 11, fontWeight: '800' },
});
