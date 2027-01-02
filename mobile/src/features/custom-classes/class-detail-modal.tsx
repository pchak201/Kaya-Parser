import * as Haptics from 'expo-haptics';
import { BlurTargetView, BlurView } from 'expo-blur';
import { memo, useCallback, useEffect, useRef, useState, type ComponentRef, type RefObject } from 'react';
import {
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  ReduceMotion,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { AppColors, useAppTheme } from '@/context/theme-context';
import { hasNativeBlurSupport } from '@/features/settings/blur-support';
import { useAndroidBackHandler } from '@/hooks/use-android-back-handler';
import { useReducedMotionPreference } from '@/hooks/use-reduced-motion';
import { strings } from '@/i18n/strings';

export type SupportStaff = {
  role: string;
  name: string;
  code: string;
  mobile: string;
  group: string;
};

export type ClassEntry = {
  course: string;
  course_name: string;
  section?: string;
  faculty: string;
  faculty_code?: string;
  faculty_mobile?: string;
  day: string;
  time: string;
  room: string;
  type: string;
  support_staff?: SupportStaff[];
  custom_id?: string;
  is_custom?: boolean;
};

type Props = {
  item: ClassEntry | null;
  visible: boolean;
  onClose: () => void;
  colors: AppColors;
  isDark?: boolean;
  formatTime12: (time: string) => { start12: string; end12: string };
  blurTarget?: RefObject<ComponentRef<typeof View> | null>;
  onEdit?: (item: ClassEntry) => void;
  onDelete?: (item: ClassEntry) => void;
};

function formatSection(section: string) {
  return section.replace(/^S\d+-/i, '');
}

function formatCampusRoom(room: string) {
  const parts = room.split('-');
  if (parts.length === 2 && parts[0].startsWith('C')) {
    return strings.classDetail.campusRoom(room, parts[0].slice(1));
  }
  return room;
}

/** Frosted-glass action button with native blur, pressed-state tint, and subtle border. */
function GlassActionButton({
  children,
  colors,
  isDark,
  onPress,
  accessibilityLabel,
  accessibilityRole,
  textColor,
}: {
  children: React.ReactNode;
  colors: AppColors;
  isDark: boolean;
  onPress: () => void;
  accessibilityLabel: string;
  accessibilityRole: 'button' | 'link';
  textColor: string;
}) {
  const glassTarget = useRef<ComponentRef<typeof View>>(null);
  const { reduceTransparency } = useAppTheme();
  const glassEnabled = hasNativeBlurSupport() && !reduceTransparency;

  const glassBorder = glassEnabled
    ? isDark
      ? 'rgba(255, 255, 255, 0.14)'
      : 'rgba(91, 105, 136, 0.24)'
    : colors.border;

  const glassBg = glassEnabled
    ? isDark
      ? 'rgba(255, 255, 255, 0.05)'
      : 'rgba(255, 255, 255, 0.08)'
    : 'transparent';

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => [
        styles.actionButton,
        {
          borderColor: glassBorder,
          borderWidth: 1,
          backgroundColor: pressed ? colors.surfaceMuted : glassBg,
          opacity: pressed ? 0.85 : 1,
        },
      ]}>
      {glassEnabled && (
        <>
          <BlurTargetView ref={glassTarget} style={StyleSheet.absoluteFill} pointerEvents="none">
            <View style={[StyleSheet.absoluteFill, { backgroundColor: glassBg }]} />
          </BlurTargetView>
          <BlurView
            intensity={24}
            blurMethod="dimezisBlurViewSdk31Plus"
            blurTarget={glassTarget}
            tint={isDark ? 'dark' : 'light'}
            style={StyleSheet.absoluteFill}
            pointerEvents="none"
          />
        </>
      )}
      {children}
    </Pressable>
  );
}

function callNumber(mobile: string) {
  if (!mobile) return;
  if (Platform.OS !== 'web') {
    Haptics.selectionAsync().catch(() => {});
  }
  Linking.openURL(`tel:${mobile}`).catch(() => {});
}

const ClassDetailModal = memo(function ClassDetailModal({
  item,
  visible,
  onClose,
  colors,
  isDark = true,
  formatTime12,
  blurTarget,
  onEdit,
  onDelete,
}: Props) {
  const { height: screenHeight } = useWindowDimensions();
  const { reduceTransparency } = useAppTheme();
  const blurEnabled = hasNativeBlurSupport() && !reduceTransparency;
  const reducedMotion = useReducedMotionPreference();
  const reduceMotionMode = reducedMotion ? ReduceMotion.Always : ReduceMotion.System;
  const [renderedItem, setRenderedItem] = useState<ClassEntry | null>(item);
  const [mounted, setMounted] = useState(visible);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const progress = useSharedValue(0);
  const dragY = useSharedValue(0);
  const isClosing = useSharedValue(false);

  const finishDismiss = useCallback(() => {
    setMounted(false);
    setRenderedItem(null);
    isClosing.value = false;
    onClose();
  }, [onClose, isClosing]);

  useEffect(() => {
    if (visible && item) {
      // Keep the previous item and mount the sheet while its animations run.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setRenderedItem(item);
      setMounted(true);
      isClosing.value = false;
      dragY.value = 0;
      progress.value = 0;
      requestAnimationFrame(() => {
        progress.value = withTiming(1, {
          duration: 320,
          easing: Easing.bezier(0.22, 1, 0.36, 1),
          reduceMotion: reduceMotionMode,
        });
      });
    } else if (!visible && mounted && !isClosing.value) {
      isClosing.value = true;
      progress.value = withTiming(
        0,
        { duration: 200, easing: Easing.in(Easing.cubic), reduceMotion: reduceMotionMode },
        (finished) => {
          if (finished) runOnJS(finishDismiss)();
        }
      );
    }
  }, [visible, item, mounted, progress, dragY, isClosing, finishDismiss, reduceMotionMode]);

  const handleRequestClose = useCallback(() => {
    if (isClosing.value) return;
    isClosing.value = true;
    progress.value = withTiming(
      0,
      { duration: 210, easing: Easing.in(Easing.cubic), reduceMotion: reduceMotionMode },
      (finished) => {
        if (finished) runOnJS(finishDismiss)();
      }
    );
  }, [isClosing, progress, finishDismiss, reduceMotionMode]);

  useAndroidBackHandler(mounted, () => {
    if (confirmDelete) {
      setConfirmDelete(false);
      return true;
    }
    handleRequestClose();
    return true;
  });

  const dismissGesture = Gesture.Pan()
    // Activate only after a clear downward drag so taps on the action buttons
    // and normal scrolling inside the sheet still reach their children.
    .activeOffsetY(8)
    .failOffsetX([-20, 20])
    .onUpdate((event) => {
      if (isClosing.value) return;
      dragY.value = Math.max(0, event.translationY);
    })
    .onEnd((event) => {
      if (isClosing.value) return;
      if (event.translationY > 90 || event.velocityY > 650) {
        isClosing.value = true;
        progress.value = withTiming(
          0,
          { duration: 200, easing: Easing.out(Easing.cubic), reduceMotion: reduceMotionMode },
          (finished) => {
            if (finished) runOnJS(finishDismiss)();
          }
        );
      } else {
        dragY.value = withTiming(0, {
          duration: 180,
          easing: Easing.out(Easing.cubic),
          reduceMotion: reduceMotionMode,
        });
      }
    });

  const backdropStyle = useAnimatedStyle(() => {
    const dragFade = interpolate(dragY.value, [0, 260], [1, 0.25], Extrapolation.CLAMP);
    return {
      opacity: progress.value * dragFade,
    };
  });

  const sheetStyle = useAnimatedStyle(() => {
    const baseY = interpolate(
      progress.value,
      [0, 1],
      [Math.min(screenHeight * 0.65, 520), 0],
      Extrapolation.CLAMP
    );
    return {
      transform: [{ translateY: baseY + dragY.value }],
    };
  });

  if (!mounted || !renderedItem) return null;

  const typeKey = renderedItem.type.toUpperCase() as keyof AppColors['types'];
  const typeStyle = colors.types[typeKey] ?? colors.types.DEFAULT;
  const { start12, end12 } = formatTime12(renderedItem.time);
  const staffList = renderedItem.support_staff ?? [];

  return (
    <GestureHandlerRootView style={styles.overlay}>
        {blurEnabled && (
          <Animated.View style={[StyleSheet.absoluteFill, backdropStyle]}>
            <BlurView intensity={15} blurMethod="dimezisBlurViewSdk31Plus" blurTarget={blurTarget} tint={isDark ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
          </Animated.View>
        )}
        <Animated.View style={[styles.backdrop, !blurEnabled && styles.backdropSolid, backdropStyle]}>
          <Pressable
            style={styles.backdropPress}
            onPress={handleRequestClose}
            accessibilityRole="button"
            accessibilityLabel={strings.classDetail.closeA11y}
          />
        </Animated.View>

        <GestureDetector gesture={dismissGesture}>
        <Animated.View
          accessibilityViewIsModal
          style={[
            styles.sheet,
            {
              backgroundColor: colors.card,
              borderColor: colors.border,
            },
            sheetStyle,
          ]}>
          {/* Draggable handle area */}
          <View
            style={styles.handleArea}
            accessible
            accessibilityLabel={strings.classDetail.swipeCloseA11y}>
            <View style={[styles.handle, { backgroundColor: colors.border }]} />
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            bounces
            overScrollMode="always"
            contentContainerStyle={styles.content}>
            <View style={styles.headerRow}>
              <View style={styles.headerMeta}>
                <Text style={[styles.courseCode, { color: typeStyle.text }]}>
                  {renderedItem.course}
                </Text>
                {!!renderedItem.section && (
                  <View style={[styles.sectionPill, { backgroundColor: colors.surfaceMuted }]}>
                    <Text style={[styles.sectionPillText, { color: colors.secondaryText }]}>
                      {formatSection(renderedItem.section)}
                    </Text>
                  </View>
                )}
              </View>

              <View style={[styles.typeBadge, { backgroundColor: typeStyle.bg }]}>
                <Text style={[styles.typeBadgeText, { color: typeStyle.text }]}>
	                  {renderedItem.is_custom ? strings.classDetail.personalBadge : renderedItem.type}
                </Text>
              </View>
            </View>

            <Text accessibilityRole="header" style={[styles.courseName, { color: colors.text }]}>
              {renderedItem.course_name}
            </Text>

            <View
              style={[
                styles.infoBox,
                { backgroundColor: colors.background, borderColor: colors.border },
              ]}>
              <View style={[styles.infoRow, styles.rowBorder, { borderBottomColor: colors.border }]}>
                <Text style={[styles.infoLabel, { color: colors.secondaryText }]}>{strings.classDetail.timeLabel}</Text>
                <Text style={[styles.infoValue, { color: colors.text }]}>
                  {strings.classDetail.timeRange(start12, end12)}
                </Text>
              </View>

              <View style={[styles.infoRow, styles.rowBorder, { borderBottomColor: colors.border }]}>
                <Text style={[styles.infoLabel, { color: colors.secondaryText }]}>{strings.classDetail.dayLabel}</Text>
                <Text style={[styles.infoValue, { color: colors.text }]}>{renderedItem.day}</Text>
              </View>

              <View style={styles.infoRow}>
                <Text style={[styles.infoLabel, { color: colors.secondaryText }]}>{strings.classDetail.roomLabel}</Text>
                <Text style={[styles.infoValue, { color: colors.text }]}>
                  {formatCampusRoom(renderedItem.room)}
                </Text>
              </View>
            </View>

            <Text style={[styles.groupLabel, { color: colors.secondaryText }]}>{strings.classDetail.facultySection}</Text>
            <View
              style={[
                styles.personCard,
                { backgroundColor: colors.background, borderColor: colors.border },
              ]}>
              <View style={styles.personCopy}>
                <Text style={[styles.personName, { color: colors.text }]}>
                  {renderedItem.faculty}
                </Text>
                {!!renderedItem.faculty_mobile && (
                  <Text style={[styles.personMeta, { color: colors.secondaryText }]}>
                    {renderedItem.faculty_mobile}
                  </Text>
                )}
              </View>

              {!!renderedItem.faculty_mobile && (
                <Pressable
                  onPress={() => callNumber(renderedItem.faculty_mobile!)}
                  hitSlop={6}
                  accessibilityRole="button"
                  accessibilityLabel={strings.classDetail.callA11y(renderedItem.faculty)}
                  style={({ pressed }) => [
                    styles.callButton,
                    {
                      backgroundColor: typeStyle.bg,
                      opacity: pressed ? 0.72 : 1,
                    },
                  ]}>
                  <Text style={[styles.callButtonText, { color: typeStyle.text }]}>{strings.common.call}</Text>
                </Pressable>
              )}
            </View>

            {staffList.length > 0 && (
              <>
                <Text style={[styles.groupLabel, { color: colors.secondaryText }]}>
                  {strings.classDetail.assistantFacultySection}
                </Text>
                {staffList.map((staff, idx) => (
                  <View
                    key={`${staff.code}-${idx}`}
                    style={[
                      styles.personCard,
                      styles.staffSpacer,
                      { backgroundColor: colors.background, borderColor: colors.border },
                    ]}>
                    <View style={styles.personCopy}>
                      <View style={styles.staffTitleRow}>
                        <Text style={[styles.personName, { color: colors.text }]}>
                          {staff.name}
                        </Text>
                        {!!staff.group && (
                          <View
                            style={[styles.groupChip, { backgroundColor: colors.surfaceMuted }]}>
                            <Text style={[styles.groupChipText, { color: colors.secondaryText }]}>
                              {staff.group}
                            </Text>
                          </View>
                        )}
                      </View>
                      <View style={styles.personMetaRow}>
                        {!!staff.role && (
                          <Text style={[styles.personMeta, { color: colors.mutedText }]}>
                            {staff.role}
                          </Text>
                        )}
                        {!!staff.mobile && (
                          <Text style={[styles.personMeta, { color: colors.secondaryText }]}>
                            {staff.mobile}
                          </Text>
                        )}
                      </View>
                    </View>

                    {!!staff.mobile && (
                      <Pressable
                        onPress={() => callNumber(staff.mobile)}
                        hitSlop={6}
                        accessibilityRole="button"
                        accessibilityLabel={strings.classDetail.callA11y(staff.name)}
                        style={({ pressed }) => [
                          styles.callButton,
                          {
                            backgroundColor: colors.surfaceMuted,
                            opacity: pressed ? 0.72 : 1,
                          },
                        ]}>
                        <Text style={[styles.callButtonText, { color: colors.text }]}>{strings.common.call}</Text>
                      </Pressable>
                    )}
                  </View>
                ))}
              </>
            )}

            <View style={styles.actionRow}>
              {(renderedItem.is_custom || renderedItem.type === 'CUSTOM') && onEdit && (
                <GlassActionButton
                  onPress={() => onEdit(renderedItem)}
                  accessibilityLabel={strings.classDetail.editA11y}
                  accessibilityRole="button"
                  colors={colors}
                  isDark={isDark}
                  textColor={colors.accentText}>
                  <Text style={[styles.actionButtonText, { color: colors.accentText }]}>{strings.classDetail.edit}</Text>
                </GlassActionButton>
              )}
              {(renderedItem.is_custom || renderedItem.type === 'CUSTOM') && onDelete && (
                <GlassActionButton
                  onPress={() => setConfirmDelete(true)}
                  accessibilityLabel={strings.classDetail.deleteA11y}
                  accessibilityRole="button"
                  colors={colors}
                  isDark={isDark}
                  textColor='#C53B3B'>
                  <Text style={[styles.actionButtonText, { color: '#C53B3B' }]}>{strings.classDetail.delete}</Text>
                </GlassActionButton>
              )}
            </View>
          </ScrollView>
        </Animated.View>
        </GestureDetector>
        {confirmDelete && (
          <View style={styles.confirmOverlay}>
            <Pressable
              style={styles.confirmBackdrop}
              onPress={() => setConfirmDelete(false)}
              accessibilityRole="button"
              accessibilityLabel={strings.classDetail.cancelDeleteA11y}
            />
            <View
              accessibilityViewIsModal
              role="alertdialog"
              style={[styles.confirmCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <Text accessibilityRole="header" style={[styles.confirmTitle, { color: colors.text }]}>{strings.classDetail.confirmTitle}</Text>
              <Text style={[styles.confirmMessage, { color: colors.secondaryText }]}>{strings.classDetail.confirmMessage}</Text>
              <View style={styles.confirmActions}>
                <Pressable
                  onPress={() => setConfirmDelete(false)}
                  accessibilityRole="button"
                  accessibilityLabel={strings.common.cancel}
                  style={[styles.confirmButton, { backgroundColor: colors.surfaceMuted }]}>
                  <Text style={[styles.closeButtonText, { color: colors.text }]}>{strings.common.cancel}</Text>
                </Pressable>
                <Pressable
                  onPress={() => { setConfirmDelete(false); onDelete?.(renderedItem); }}
                  accessibilityRole="button"
                  accessibilityLabel={strings.classDetail.confirmDeleteA11y}
                  style={[styles.confirmButton, { backgroundColor: '#C53B3B' }]}>
                  <Text style={[styles.closeButtonText, { color: '#FFFFFF' }]}>{strings.classDetail.delete}</Text>
                </Pressable>
              </View>
            </View>
          </View>
        )}
    </GestureHandlerRootView>
  );
});

export { ClassDetailModal };

const styles = StyleSheet.create({
  overlay: {
    bottom: 0,
    left: 0,
    position: 'absolute',
    right: 0,
    top: 0,
    justifyContent: 'flex-end',
    zIndex: 30,
  },
  backdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.52)',
  },
  backdropSolid: {
    backgroundColor: 'rgba(0, 0, 0, 0.68)',
  },
  backdropPress: {
    flex: 1,
  },
  sheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: 1,
    borderBottomWidth: 0,
    maxHeight: '85%',
    paddingBottom: Platform.OS === 'ios' ? 28 : 18,
  },
  handleArea: {
    alignItems: 'center',
    paddingTop: 12,
    paddingBottom: 10,
  },
  handle: {
    width: 38,
    height: 4,
    borderRadius: 2,
  },
  content: {
    paddingHorizontal: 20,
    paddingTop: 4,
    paddingBottom: 12,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  headerMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  courseCode: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.7,
  },
  sectionPill: {
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: 6,
  },
  sectionPillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  typeBadge: {
    paddingHorizontal: 9,
    paddingVertical: 3.5,
    borderRadius: 7,
  },
  typeBadgeText: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  courseName: {
    fontSize: 21,
    fontWeight: '800',
    lineHeight: 26,
    letterSpacing: -0.4,
    marginBottom: 16,
  },
  infoBox: {
    borderRadius: 14,
    borderWidth: 1,
    overflow: 'hidden',
    marginBottom: 18,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 12,
  },
  rowBorder: {
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  infoLabel: {
    fontSize: 13,
    fontWeight: '600',
  },
  infoValue: {
    fontSize: 13.5,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
    textAlign: 'right',
  },
  groupLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.1,
    marginBottom: 8,
    marginLeft: 2,
  },
  personCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 12,
    marginBottom: 16,
  },
  staffSpacer: {
    marginBottom: 8,
  },
  personCopy: {
    flex: 1,
    minWidth: 0,
  },
  staffTitleRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 7,
  },
  personName: {
    fontSize: 14.5,
    fontWeight: '700',
    flexShrink: 1,
  },
  groupChip: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 5,
  },
  groupChipText: {
    fontSize: 10,
    fontWeight: '700',
  },
  personMetaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 10,
    marginTop: 4,
  },
  personMeta: {
    fontSize: 12,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
    marginTop: 3,
  },
  callButton: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
  },
  callButtonText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  closeButton: {
    height: 46,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 10,
  },
  actionRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 16,
    paddingHorizontal: 4,
  },
  actionButton: {
    alignItems: 'center',
    borderRadius: 12,
    borderWidth: 1,
    flex: 1,
    minHeight: 48,
    justifyContent: 'center',
    overflow: 'hidden',
    paddingHorizontal: 12,
  },
  actionButtonText: {
    fontSize: 14,
    fontWeight: '800',
    textAlign: 'center',
  },
  confirmOverlay: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center', padding: 24 },
  confirmBackdrop: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(0,0,0,0.62)' },
  confirmCard: { borderRadius: 22, borderWidth: 1, maxWidth: 340, padding: 22, shadowColor: '#000000', shadowOpacity: 0.28, shadowRadius: 20, elevation: 12, width: '100%' },
  confirmIcon: { alignItems: 'center', borderRadius: 20, height: 40, justifyContent: 'center', marginBottom: 14, width: 40 },
  confirmIconText: { fontSize: 25, fontWeight: '300', lineHeight: 28 },
  confirmTitle: { fontSize: 20, fontWeight: '800' },
  confirmMessage: { fontSize: 14, lineHeight: 20, marginTop: 7 },
  confirmActions: { flexDirection: 'row', gap: 9, marginTop: 20 },
  confirmButton: { alignItems: 'center', borderRadius: 12, flex: 1, minHeight: 44, justifyContent: 'center' },
  closeButtonText: {
    fontSize: 15,
    fontWeight: '700',
  },
});
