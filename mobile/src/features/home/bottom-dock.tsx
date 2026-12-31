import { BlurView } from 'expo-blur';
import type { ComponentRef, RefObject } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { Extrapolation, interpolate, useAnimatedStyle, type SharedValue } from 'react-native-reanimated';

import type { AppColors } from '@/context/theme-context';
import { AddClassButton } from '@/features/home/add-class-button';
import { DOCK_PADDING, DOCK_TAB_HEIGHT, DOCK_TAB_WIDTH } from '@/features/home/home-constants';

type BottomDockProps = {
  colors: AppColors;
  isDark: boolean;
  isHomeActive: boolean;
  bottomInset: number;
  tabProgress: SharedValue<number>;
  blurTarget: RefObject<ComponentRef<typeof View> | null>;
  onSwitchTab: (tab: 'home' | 'settings') => void;
  onAddClass: () => void;
};

/** Crisp minimalist home icon */
function HomeIcon({ color }: { color: string }) {
  return (
    <View style={navIconStyles.wrap}>
      <View
        style={[
          navIconStyles.roof,
          { borderLeftColor: color, borderTopColor: color },
        ]}
      />
      <View style={[navIconStyles.base, { borderColor: color }]} />
    </View>
  );
}

/** Crisp minimalist sliders icon for Settings */
function SlidersIcon({ color, bg }: { color: string; bg: string }) {
  return (
    <View style={navIconStyles.slidersWrap}>
      <View style={[navIconStyles.line, { backgroundColor: color }]}>
        <View style={[navIconStyles.knob, { backgroundColor: bg, borderColor: color, left: 2 }]} />
      </View>
      <View style={[navIconStyles.line, { backgroundColor: color }]}>
        <View style={[navIconStyles.knob, { backgroundColor: bg, borderColor: color, right: 2 }]} />
      </View>
    </View>
  );
}

export function BottomDock({
  colors,
  isDark,
  isHomeActive,
  bottomInset,
  tabProgress,
  blurTarget,
  onSwitchTab,
  onAddClass,
}: BottomDockProps) {
  const blurSupported = Platform.OS !== 'android' || Number(Platform.Version) >= 31;
  const glassBorder = blurSupported
    ? isDark
      ? 'rgba(255, 255, 255, 0.22)'
      : 'rgba(255, 255, 255, 0.92)'
    : colors.border;

  const dockIndicatorStyle = useAnimatedStyle(() => {
    const midDistance = Math.abs((tabProgress.value % 1) - 0.5) * 2;
    const stretch = interpolate(midDistance, [0, 1], [1.1, 1], Extrapolation.CLAMP);
    return {
      transform: [{ translateX: tabProgress.value * DOCK_TAB_WIDTH }, { scaleX: stretch }],
    };
  });

  return (
    <View style={[styles.dockWrapper, { bottom: bottomInset + 20 }]} pointerEvents="box-none">
      <View style={styles.dockShell}>
        <View
          style={[
            styles.dock,
            {
              backgroundColor: blurSupported ? 'transparent' : colors.card,
              borderColor: glassBorder,
            },
          ]}>
          {blurSupported && (
            <>
              <BlurView
                intensity={54}
                blurMethod="dimezisBlurViewSdk31Plus"
                blurTarget={blurTarget}
                tint={isDark ? 'dark' : 'light'}
                style={[StyleSheet.absoluteFill, styles.dockGlass]}
                pointerEvents="none"
              />
              <View
                pointerEvents="none"
                style={[
                  StyleSheet.absoluteFill,
                  styles.dockGlassTint,
                  {
                    backgroundColor: isDark
                      ? 'rgba(34, 38, 54, 0.48)'
                      : 'rgba(255, 255, 255, 0.62)',
                  },
                ]}
              />
            </>
          )}
          <Animated.View
            style={[
              styles.dockIndicator,
              { backgroundColor: colors.selectedPill },
              dockIndicatorStyle,
            ]}
          />

          <Pressable
            onPress={() => onSwitchTab('home')}
            accessibilityRole="tab"
            accessibilityState={{ selected: isHomeActive }}
            style={styles.dockTab}>
            <HomeIcon color={isHomeActive ? '#FFFFFF' : colors.secondaryText} />
            <Text style={[styles.dockLabel, { color: isHomeActive ? '#FFFFFF' : colors.secondaryText }]}>
              Home
            </Text>
          </Pressable>

          <Pressable
            onPress={() => onSwitchTab('settings')}
            accessibilityRole="tab"
            accessibilityState={{ selected: !isHomeActive }}
            style={styles.dockTab}>
            <SlidersIcon
              color={!isHomeActive ? '#FFFFFF' : colors.secondaryText}
              bg={!isHomeActive ? colors.selectedPill : colors.card}
            />
            <Text style={[styles.dockLabel, { color: !isHomeActive ? '#FFFFFF' : colors.secondaryText }]}>
              Settings
            </Text>
          </Pressable>
        </View>
      </View>

      {isHomeActive && (
        <AddClassButton
          onPress={onAddClass}
          colors={colors}
          isDark={isDark}
          blurTarget={blurTarget}
        />
      )}
    </View>
  );
}

const navIconStyles = StyleSheet.create({
  wrap: {
    width: 16,
    height: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  roof: {
    width: 9,
    height: 9,
    borderLeftWidth: 1.8,
    borderTopWidth: 1.8,
    transform: [{ rotate: '45deg' }, { translateY: 2.5 }, { translateX: 2.5 }],
  },
  base: {
    width: 10.5,
    height: 7.5,
    borderWidth: 1.6,
    borderTopWidth: 0,
    borderBottomLeftRadius: 2,
    borderBottomRightRadius: 2,
    marginTop: -2,
  },
  slidersWrap: {
    width: 15,
    height: 12,
    justifyContent: 'space-between',
    paddingVertical: 1,
  },
  line: {
    height: 1.6,
    borderRadius: 1,
    justifyContent: 'center',
  },
  knob: {
    position: 'absolute',
    width: 5.5,
    height: 5.5,
    borderRadius: 3,
    borderWidth: 1.4,
  },
});

const styles = StyleSheet.create({
  dockWrapper: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  dockShell: {
    position: 'relative',
  },
  dock: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 999,
    borderWidth: 1,
    padding: DOCK_PADDING,
    zIndex: 1,
  },
  dockGlass: {
    borderRadius: 999,
    overflow: 'hidden',
  },
  dockGlassTint: {
    borderRadius: 999,
  },
  dockIndicator: {
    position: 'absolute',
    top: DOCK_PADDING,
    bottom: DOCK_PADDING,
    left: DOCK_PADDING,
    width: DOCK_TAB_WIDTH,
    borderRadius: 999,
  },
  dockTab: {
    width: DOCK_TAB_WIDTH,
    height: DOCK_TAB_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    zIndex: 1,
  },
  dockLabel: {
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: -0.1,
  },
});
