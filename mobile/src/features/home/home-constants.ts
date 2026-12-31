import { Easing } from 'react-native-reanimated';

export const HORIZONTAL_PADDING = 18;
export const PILL_GAP = 6;
export const TAB_SPRING = { damping: 24, stiffness: 300, mass: 0.75 };
export const DOCK_PADDING = 5;
export const DOCK_TAB_WIDTH = 108;
export const DOCK_TAB_HEIGHT = 52;
export const DOCK_HEIGHT = DOCK_TAB_HEIGHT + DOCK_PADDING * 2;

// Silky exponential ease-out curve (industry standard iOS-like glide)
export const SNAP_EASING = Easing.bezier(0.22, 1, 0.36, 1);
