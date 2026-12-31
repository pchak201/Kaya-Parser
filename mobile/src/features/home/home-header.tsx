import { BlurTargetView, BlurView } from 'expo-blur';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import type { AppColors } from '@/context/theme-context';
import type { StudentProfile } from '@/features/settings/settings-view';
import { formatGreeting, formatLastSynced, formatTodayHeader } from '@/features/timetable/time-utils';

/** Soft frosted-glass layer for the small sync button. */
function SyncButtonGlass({ isDark }: { isDark: boolean }) {
  const target = useRef<ComponentRef<typeof View>>(null);
  const supported = Platform.OS !== 'android' || Number(Platform.Version) >= 31;

  if (!supported) return null;

  const palette = isDark
    ? {
        base: '#1B2033',
        highlight: '#3A4770',
        accent: '#203754',
        overlay: 'rgba(15, 17, 26, 0.18)',
      }
    : {
        base: '#DDE6F8',
        highlight: '#FFFFFF',
        accent: '#AFC2F3',
        overlay: 'rgba(255, 255, 255, 0.26)',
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
        tint={isDark ? 'dark' : 'light'}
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
  const [displayed, setDisplayed] = useState<string | null>(message);
  const progress = useSharedValue(message ? 1 : 0);

  useEffect(() => {
    if (message) {
      setDisplayed(message);
      progress.value = withTiming(1, { duration: 300, easing: Easing.out(Easing.cubic) });
      return;
    }

    progress.value = withTiming(
      0,
      { duration: 200, easing: Easing.in(Easing.cubic) },
      (finished) => {
        if (finished) runOnJS(setDisplayed)(null);
      }
    );
  }, [message, progress]);

  const animatedStyle = useAnimatedStyle(() => ({
    height: interpolate(progress.value, [0, 1], [0, 19]),
    opacity: progress.value,
    transform: [{ translateY: interpolate(progress.value, [0, 1], [-4, 0]) }],
  }));

  return (
    <Animated.View style={[styles.syncNoticeSlot, animatedStyle]} pointerEvents="none">
      {displayed && <Text style={[styles.syncSuccess, { color }]}>{displayed}</Text>}
    </Animated.View>
  );
}

type HomeHeaderProps = {
  colors: AppColors;
  isDark: boolean;
  profile: StudentProfile;
  syncing: boolean;
  syncStatus: 'idle' | 'syncing' | 'offline' | 'error';
  syncNotice: string | null;
  error: string | null;
  hasCredentials: boolean;
  onRefresh: () => void;
};

export function HomeHeader({
  colors,
  isDark,
  profile,
  syncing,
  syncStatus,
  syncNotice,
  error,
  hasCredentials,
  onRefresh,
}: HomeHeaderProps) {
  const glassSupported = Platform.OS !== 'android' || Number(Platform.Version) >= 31;
  const glassBorder = glassSupported
    ? isDark
      ? 'rgba(255, 255, 255, 0.2)'
      : 'rgba(255, 255, 255, 0.92)'
    : colors.border;

  return (
    <View style={styles.header}>
      <View style={styles.headerTopRow}>
        <Text style={[styles.kicker, { color: colors.secondaryText }]}>
          {formatTodayHeader().toUpperCase()}
        </Text>
        {hasCredentials && (
          <Pressable
            onPress={onRefresh}
            disabled={syncing}
            accessibilityRole="button"
            accessibilityLabel="Sync timetable"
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
              {syncing ? <ActivityIndicator size="small" color={colors.accentText} /> : <Text style={[styles.syncButtonText, { color: colors.accentText }]}>Sync</Text>}
            </View>
          </Pressable>
        )}
      </View>
      <Text
        style={[styles.title, { color: colors.text }]}
        numberOfLines={1}
        adjustsFontSizeToFit>
        {formatGreeting(profile.student_name)}
      </Text>
      <View style={styles.syncRow}>
        <Text style={[styles.syncLabel, { color: syncStatus === 'offline' ? '#C98222' : colors.mutedText }]}>
          {syncStatus === 'offline' ? 'Offline · showing saved timetable' : formatLastSynced(profile.last_updated)}
        </Text>
      </View>
      <SyncNotice message={syncNotice} color={colors.accentText} />
      {!!error && syncStatus !== 'offline' && <Text style={[styles.syncError, { color: '#C98222' }]} numberOfLines={2}>{error}</Text>}
      {syncStatus === 'offline' && hasCredentials && (
        <Pressable onPress={onRefresh} disabled={syncing} style={[styles.retryButton, { borderColor: colors.border }]} accessibilityLabel="Retry timetable sync">
          <Text style={[styles.retryButtonText, { color: colors.accentText }]}>Retry sync</Text>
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
  retryButton: { alignSelf: 'flex-start', borderRadius: 9, borderWidth: 1, marginTop: 7, paddingHorizontal: 10, paddingVertical: 6 },
  retryButtonText: { fontSize: 11, fontWeight: '800' },
});
