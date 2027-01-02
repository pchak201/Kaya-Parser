import { Pressable, StyleSheet, Text as RNText, View as RNView, type PressableProps, type StyleProp, type TextProps, type TextStyle, type ViewProps, type ViewStyle } from 'react-native';
import Animated from 'react-native-reanimated';

import { useAppTheme } from '@/context/theme-context';

export const THEME_TRANSITION_MS = 210;

const transitionProps = {
  transitionProperty: [
    'backgroundColor',
    'borderColor',
    'borderBottomColor',
    'borderTopColor',
    'borderLeftColor',
    'borderRightColor',
    'color',
    'shadowColor',
  ],
  transitionDuration: `${THEME_TRANSITION_MS}ms`,
  transitionTimingFunction: 'ease-in-out',
} as const;

export const themeColorTransition = transitionProps as unknown as ViewStyle;
const viewTransition = themeColorTransition;
const textTransition = transitionProps as unknown as TextStyle;
const fadeTransition = {
  transitionProperty: ['opacity'],
  transitionDuration: `${THEME_TRANSITION_MS}ms`,
  transitionTimingFunction: 'ease-in-out',
} as unknown as ViewStyle;

const COLOR_PROPS = new Set([
  'backgroundColor',
  'borderColor',
  'borderBottomColor',
  'borderTopColor',
  'borderLeftColor',
  'borderRightColor',
  'borderStartColor',
  'borderEndColor',
  'color',
  'shadowColor',
  'textShadowColor',
  'tintColor',
]);

function hasAnimatedColor(style: StyleProp<ViewStyle | TextStyle>) {
  const flat = StyleSheet.flatten(style) as Record<string, unknown> | undefined;
  if (!flat) return false;
  return Object.keys(flat).some((key) => COLOR_PROPS.has(key) && flat[key] != null);
}

export function ThemeView({ style, ...rest }: ViewProps) {
  const { reducedMotion } = useAppTheme();
  if (reducedMotion || !hasAnimatedColor(style)) {
    return <RNView {...rest} style={style} />;
  }
  return <Animated.View {...rest} style={[style, viewTransition]} />;
}

export function ThemeText({ style, ...rest }: TextProps) {
  const { reducedMotion } = useAppTheme();
  if (reducedMotion || !hasAnimatedColor(style)) {
    return <RNText {...rest} style={style} />;
  }
  return <Animated.Text {...rest} style={[style, textTransition]} />;
}

export function ThemeFadeView({ style, ...rest }: ViewProps) {
  const { reducedMotion } = useAppTheme();
  return (
    <Animated.View
      {...rest}
      style={reducedMotion ? style : [style, fadeTransition]}
    />
  );
}

export function ThemePressable({
  style,
  containerStyle,
  children,
  ...rest
}: PressableProps & { containerStyle?: StyleProp<ViewStyle> }) {
  const { reducedMotion } = useAppTheme();
  return (
    <Pressable {...rest} style={containerStyle}>
      {(state) => {
        const resolvedStyle = typeof style === 'function' ? style(state) : style;
        return (
          <Animated.View
            style={reducedMotion ? resolvedStyle : [resolvedStyle, viewTransition]}>
            {typeof children === 'function' ? children(state) : children}
          </Animated.View>
        );
      }}
    </Pressable>
  );
}