import { BlurView } from 'expo-blur';
import { useEffect, useState, type ComponentRef, type RefObject } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  interpolate,
  ReduceMotion,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { type AppColors, useAppTheme } from '@/context/theme-context';
import { hasNativeBlurSupport } from '@/features/settings/blur-support';
import { useAndroidBackHandler } from '@/hooks/use-android-back-handler';
import { useReducedMotionPreference } from '@/hooks/use-reduced-motion';
import { strings } from '@/i18n/strings';

type BlurTarget = RefObject<ComponentRef<typeof View> | null>;

const DIALOG_SPRING = { damping: 20, stiffness: 240, mass: 0.85 };

/**
 * Mounts the dialog while visible (to keep the exit animation running) and drives a
 * 0..1 shared value. The enter animation starts only after the dialog has mounted, so
 * it reliably plays instead of snapping straight to its final state.
 */
function useDialogTransition(visible: boolean) {
  const reducedMotion = useReducedMotionPreference();
  const reduceMotionMode = reducedMotion ? ReduceMotion.Always : ReduceMotion.System;
  const [mounted, setMounted] = useState(visible);
  const progress = useSharedValue(visible ? 1 : 0);

  useEffect(() => {
    // Keep the dialog mounted while its exit animation runs.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (visible) setMounted(true);
  }, [visible]);

  useEffect(() => {
    if (!mounted) return;
    if (visible) {
      progress.value = withSpring(1, { ...DIALOG_SPRING, reduceMotion: reduceMotionMode });
    } else {
      progress.value = withTiming(
        0,
        { duration: 220, easing: Easing.in(Easing.cubic), reduceMotion: reduceMotionMode },
        (finished) => {
          if (finished) runOnJS(setMounted)(false);
        }
      );
    }
  }, [visible, mounted, progress, reduceMotionMode]);

  return { mounted, progress };
}

export function PrivacyDialog({
  visible,
  onClose,
  blurTarget,
  colors,
  isDark,
}: {
  visible: boolean;
  onClose: () => void;
  blurTarget?: BlurTarget;
  colors: AppColors;
  isDark: boolean;
}) {
  const { mounted, progress } = useDialogTransition(visible);
  const { reduceTransparency } = useAppTheme();
  const blurEnabled = hasNativeBlurSupport() && !reduceTransparency;

  const overlayStyle = useAnimatedStyle(() => ({ opacity: Math.max(0, Math.min(1, progress.value)) }));
  const cardStyle = useAnimatedStyle(() => ({
    opacity: Math.max(0, Math.min(1, progress.value)),
    transform: [
      { translateY: (1 - progress.value) * 18 },
      { scale: 0.97 + progress.value * 0.03 },
    ],
  }));

  useAndroidBackHandler(mounted, () => {
    if (visible) onClose();
    return true;
  });

  if (!mounted) return null;

  return (
    <Animated.View style={[styles.privacyOverlay, overlayStyle]}>
      {blurEnabled && (
        <BlurView intensity={35} blurMethod="dimezisBlurViewSdk31Plus" blurTarget={blurTarget} tint={isDark ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
      )}
      <View
        style={[
          styles.logoutTint,
          {
            backgroundColor: blurEnabled
              ? isDark
                ? 'rgba(0, 0, 0, 0.42)'
                : 'rgba(255, 255, 255, 0.32)'
              : isDark
                ? 'rgba(0, 0, 0, 0.72)'
                : 'rgba(233, 238, 247, 0.82)',
          },
        ]}
      />
      <Pressable
        style={styles.logoutDismiss}
        onPress={onClose}
        accessibilityRole="button"
        accessibilityLabel={strings.settings.about.closePrivacyA11y}
      />
      <View style={styles.logoutCenter} pointerEvents="box-none">
        <Animated.View
          accessibilityViewIsModal
          role="dialog"
          style={[styles.privacyCard, { backgroundColor: colors.card, borderColor: colors.border }, cardStyle]}>
          <ScrollView
            contentContainerStyle={styles.privacyContent}
            showsVerticalScrollIndicator={false}
            bounces={false}>
            <Text style={[styles.privacyEyebrow, { color: colors.accentText }]}>{strings.settings.about.eyebrow}</Text>
            <Text accessibilityRole="header" style={[styles.logoutTitle, { color: colors.text }]}>{strings.settings.about.privacyTitle}</Text>
            {strings.settings.about.privacyParagraphs.map((paragraph) => (
              <Text key={paragraph} style={[styles.privacyBody, { color: colors.secondaryText }]}>
                {paragraph}
              </Text>
            ))}
            <Pressable onPress={onClose} style={[styles.privacyCloseButton, { backgroundColor: colors.selectedPill }]} accessibilityRole="button" accessibilityLabel={strings.settings.about.privacyDoneA11y}>
              <Text style={styles.primaryButtonText}>{strings.common.done}</Text>
            </Pressable>
          </ScrollView>
        </Animated.View>
      </View>
    </Animated.View>
  );
}

export function LogoutConfirmDialog({
  visible,
  onCancel,
  onConfirm,
  blurTarget,
  colors,
  isDark,
}: {
  visible: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  blurTarget?: BlurTarget;
  colors: AppColors;
  isDark: boolean;
}) {
  const { mounted, progress } = useDialogTransition(visible);
  const { reduceTransparency } = useAppTheme();
  const blurEnabled = hasNativeBlurSupport() && !reduceTransparency;

  const overlayStyle = useAnimatedStyle(() => ({ opacity: Math.max(0, Math.min(1, progress.value)) }));
  const cardStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0, 0.45], [0, 1], 'clamp'),
    transform: [
      { translateY: interpolate(progress.value, [0, 1], [30, 0]) },
      { scale: interpolate(progress.value, [0, 1], [0.9, 1]) },
    ],
  }));

  useAndroidBackHandler(mounted, () => {
    if (visible) onCancel();
    return true;
  });

  if (!mounted) return null;

  const glassBorder = blurEnabled
    ? isDark
      ? 'rgba(255, 255, 255, 0.16)'
      : 'rgba(91, 105, 136, 0.28)'
    : colors.border;

  return (
    <Animated.View style={[styles.logoutOverlay, overlayStyle]}>
      {blurEnabled && (
        <BlurView intensity={40} blurMethod="dimezisBlurViewSdk31Plus" blurTarget={blurTarget} tint={isDark ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
      )}
      <View
        style={[
          styles.logoutTint,
          {
            backgroundColor: blurEnabled
              ? isDark
                ? 'rgba(0, 0, 0, 0.34)'
                : 'rgba(255, 255, 255, 0.28)'
              : isDark
                ? 'rgba(0, 0, 0, 0.72)'
                : 'rgba(233, 238, 247, 0.82)',
          },
        ]}
      />
      <Pressable
        style={styles.logoutDismiss}
        onPress={onCancel}
        accessibilityRole="button"
        accessibilityLabel={strings.settings.logout.cancelA11y}
      />
      <View style={styles.logoutCenter} pointerEvents="box-none">
        <Animated.View style={[styles.logoutCardShadow, cardStyle]}>
          <View
            accessibilityViewIsModal
            role="alertdialog"
            style={[styles.logoutCard, { backgroundColor: colors.card, borderColor: glassBorder }]}>
            {blurEnabled && (
              <>
                <BlurView
                  intensity={70}
                  blurMethod="dimezisBlurViewSdk31Plus"
                  blurTarget={blurTarget}
                  tint={isDark ? 'dark' : 'light'}
                  style={StyleSheet.absoluteFill}
                />
                <View
                  pointerEvents="none"
                  style={[
                    StyleSheet.absoluteFill,
                    {
                      backgroundColor: isDark
                        ? 'rgba(23, 25, 35, 0.5)'
                        : 'rgba(255, 255, 255, 0.52)',
                    },
                  ]}
                />
              </>
            )}
            <View style={styles.logoutCardContent}>
              <Text accessibilityRole="header" style={[styles.logoutTitle, { color: colors.text }]}>{strings.settings.logout.confirmTitle}</Text>
              <Text style={[styles.logoutMessage, { color: colors.secondaryText }]}>{strings.settings.logout.confirmMessage}</Text>
              <View style={styles.logoutActions}>
                <Pressable
                  onPress={onCancel}
                  accessibilityRole="button"
                  accessibilityLabel={strings.settings.logout.cancelA11y}
                  style={[
                    styles.logoutAction,
                    {
                      backgroundColor: blurEnabled
                        ? isDark
                          ? 'rgba(255, 255, 255, 0.1)'
                          : 'rgba(255, 255, 255, 0.5)'
                        : colors.surfaceMuted,
                      borderColor: glassBorder,
                      borderWidth: blurEnabled ? 1 : 0,
                    },
                  ]}>
                  <Text style={[styles.logoutActionText, { color: colors.text }]}>{strings.common.cancel}</Text>
                </Pressable>
                <Pressable onPress={onConfirm} accessibilityRole="button" accessibilityLabel={strings.settings.logout.confirmA11y} style={[styles.logoutAction, { backgroundColor: '#C53B3B' }]}>
                  <Text style={[styles.logoutActionText, { color: '#FFFFFF' }]}>{strings.settings.logout.confirm}</Text>
                </Pressable>
              </View>
            </View>
          </View>
        </Animated.View>
      </View>
    </Animated.View>
  );
}

export function ConfirmDialog({
  visible,
  onCancel,
  onConfirm,
  blurTarget,
  colors,
  isDark,
  title,
  message,
  cancelLabel,
  confirmLabel,
  confirmDestructive = false,
}: {
  visible: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  blurTarget?: BlurTarget;
  colors: AppColors;
  isDark: boolean;
  title: string;
  message: string;
  cancelLabel: string;
  confirmLabel: string;
  confirmDestructive?: boolean;
}) {
  const { mounted, progress } = useDialogTransition(visible);
  const { reduceTransparency } = useAppTheme();
  const blurEnabled = hasNativeBlurSupport() && !reduceTransparency;

  const overlayStyle = useAnimatedStyle(() => ({ opacity: Math.max(0, Math.min(1, progress.value)) }));
  const cardStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0, 0.45], [0, 1], 'clamp'),
    transform: [
      { translateY: interpolate(progress.value, [0, 1], [30, 0]) },
      { scale: interpolate(progress.value, [0, 1], [0.9, 1]) },
    ],
  }));

  useAndroidBackHandler(mounted, () => {
    if (visible) onCancel();
    return true;
  });

  if (!mounted) return null;

  const glassBorder = blurEnabled
    ? isDark
      ? 'rgba(255, 255, 255, 0.16)'
      : 'rgba(91, 105, 136, 0.28)'
    : colors.border;

  const confirmBg = confirmDestructive ? '#C53B3B' : colors.selectedPill;
  const confirmTextColor = confirmDestructive ? '#FFFFFF' : '#FFFFFF';

  return (
    <Animated.View style={[styles.logoutOverlay, overlayStyle]}>
      {blurEnabled && (
        <BlurView intensity={40} blurMethod="dimezisBlurViewSdk31Plus" blurTarget={blurTarget} tint={isDark ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
      )}
      <View
        style={[
          styles.logoutTint,
          {
            backgroundColor: blurEnabled
              ? isDark
                ? 'rgba(0, 0, 0, 0.34)'
                : 'rgba(255, 255, 255, 0.28)'
              : isDark
                ? 'rgba(0, 0, 0, 0.72)'
                : 'rgba(233, 238, 247, 0.82)',
          },
        ]}
      />
      <Pressable
        style={styles.logoutDismiss}
        onPress={onCancel}
        accessibilityRole="button"
        accessibilityLabel={strings.common.cancel}
      />
      <View style={styles.logoutCenter} pointerEvents="box-none">
        <Animated.View style={[styles.logoutCardShadow, cardStyle]}>
          <View
            accessibilityViewIsModal
            role="alertdialog"
            style={[styles.logoutCard, { backgroundColor: colors.card, borderColor: glassBorder }]}>
            {blurEnabled && (
              <>
                <BlurView
                  intensity={70}
                  blurMethod="dimezisBlurViewSdk31Plus"
                  blurTarget={blurTarget}
                  tint={isDark ? 'dark' : 'light'}
                  style={StyleSheet.absoluteFill}
                />
                <View
                  pointerEvents="none"
                  style={[
                    StyleSheet.absoluteFill,
                    {
                      backgroundColor: isDark
                        ? 'rgba(23, 25, 35, 0.5)'
                        : 'rgba(255, 255, 255, 0.52)',
                    },
                  ]}
                />
              </>
            )}
            <View style={styles.logoutCardContent}>
              <Text accessibilityRole="header" style={[styles.logoutTitle, { color: colors.text }]}>
                {title}
              </Text>
              <Text style={[styles.logoutMessage, { color: colors.secondaryText }]}>{message}</Text>
              <View style={styles.logoutActions}>
                <Pressable
                  onPress={onCancel}
                  accessibilityRole="button"
                  accessibilityLabel={strings.common.cancel}
                  style={[
                    styles.logoutAction,
                    {
                      backgroundColor: blurEnabled
                        ? isDark
                          ? 'rgba(255, 255, 255, 0.1)'
                          : 'rgba(255, 255, 255, 0.5)'
                        : colors.surfaceMuted,
                      borderColor: glassBorder,
                      borderWidth: blurEnabled ? 1 : 0,
                    },
                  ]}>
                  <Text style={[styles.logoutActionText, { color: colors.text }]}>{cancelLabel}</Text>
                </Pressable>
                <Pressable onPress={onConfirm} accessibilityRole="button" accessibilityLabel={confirmLabel} style={[styles.logoutAction, { backgroundColor: confirmBg }]}>
                  <Text style={[styles.logoutActionText, { color: confirmTextColor }]}>{confirmLabel}</Text>
                </Pressable>
              </View>
            </View>
          </View>
        </Animated.View>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  logoutOverlay: { bottom: 0, left: 0, position: 'absolute', right: 0, top: 0, zIndex: 20 },
  logoutTint: { bottom: 0, left: 0, position: 'absolute', right: 0, top: 0 },
  logoutDismiss: { bottom: 0, left: 0, position: 'absolute', right: 0, top: 0 },
  logoutCenter: { flex: 1, justifyContent: 'center', padding: 20 },
  logoutCardShadow: { borderRadius: 26, shadowColor: '#000000', shadowOpacity: 0.24, shadowRadius: 24, shadowOffset: { width: 0, height: 12 }, elevation: 12 },
  logoutCard: { borderRadius: 26, borderWidth: 1, overflow: 'hidden' },
  logoutCardContent: { padding: 22 },
  logoutTitle: { fontSize: 22, fontWeight: '800', letterSpacing: -0.4 },
  logoutMessage: { fontSize: 14, lineHeight: 20, marginTop: 8 },
  logoutActions: { flexDirection: 'row', gap: 9, marginTop: 22 },
  logoutAction: { alignItems: 'center', borderRadius: 12, flex: 1, minHeight: 46, justifyContent: 'center', paddingHorizontal: 8 },
  logoutActionText: { fontSize: 14, fontWeight: '800', textAlign: 'center' },
  privacyOverlay: { bottom: 0, left: 0, position: 'absolute', right: 0, top: 0, zIndex: 25 },
  privacyCard: { borderRadius: 26, borderWidth: 1, maxHeight: '86%', overflow: 'hidden', shadowColor: '#000000', shadowOpacity: 0.22, shadowRadius: 24, elevation: 12 },
  privacyContent: { padding: 22 },
  privacyEyebrow: { fontSize: 11, fontWeight: '900', letterSpacing: 1.5 },
  privacyBody: { fontSize: 14, lineHeight: 21, marginTop: 13 },
  privacyCloseButton: { alignItems: 'center', borderRadius: 12, marginTop: 22, minHeight: 48, justifyContent: 'center' },
  primaryButtonText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
});
