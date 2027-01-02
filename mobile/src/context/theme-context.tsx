import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useColorScheme } from 'react-native';

import { useReducedMotionPreference } from '@/hooks/use-reduced-motion';

export type ThemeMode = 'light' | 'dark' | 'system';

export const lightPalette = {
  background: '#F1F3F9',
  card: '#FFFFFF',
  surfaceMuted: '#E6EAF3',
  border: '#CCD4E4',
  text: '#141625',
  secondaryText: '#585E76',
  mutedText: '#7E849B',
  pill: '#EAECEF',
  pillText: '#555A70',
  selectedPill: '#4F46E5',
  accentSoft: '#EEF2FF',
  accentText: '#4338CA',
  emptyText: '#7D8298',
  picker: '#ECECF3',
  shadow: '#141625',
  types: {
    CORE: { bar: '#4F46E5', bg: '#EEF2FF', text: '#4338CA' },
    LAB: { bar: '#0D9488', bg: '#F0FDFA', text: '#0F766E' },
    PE: { bar: '#D97706', bg: '#FFFBEB', text: '#B45309' },
    DEFAULT: { bar: '#64748B', bg: '#F1F5F9', text: '#475569' },
  },
};

export const darkPalette = {
  background: '#0D0E14',
  card: '#171923',
  surfaceMuted: '#212432',
  border: '#252838',
  text: '#F3F4F8',
  secondaryText: '#9DA3B8',
  mutedText: '#72788E',
  pill: '#1E212E',
  pillText: '#A8AEC2',
  selectedPill: '#6366F1',
  accentSoft: 'rgba(99, 102, 241, 0.16)',
  accentText: '#A5B4FC',
  emptyText: '#8D93A8',
  picker: '#1E212E',
  shadow: '#000000',
  types: {
    CORE: { bar: '#818CF8', bg: 'rgba(99, 102, 241, 0.16)', text: '#A5B4FC' },
    LAB: { bar: '#2DD4BF', bg: 'rgba(20, 184, 166, 0.15)', text: '#5EEAD4' },
    PE: { bar: '#FBBF24', bg: 'rgba(245, 158, 11, 0.15)', text: '#FCD34D' },
    DEFAULT: { bar: '#94A3B8', bg: 'rgba(148, 163, 184, 0.15)', text: '#CBD5E1' },
  },
};

export type AppColors = typeof lightPalette;

type ThemeContextValue = {
  mode: ThemeMode;
  setMode: (mode: ThemeMode) => void;
  isDark: boolean;
  colors: AppColors;
  reducedMotion: boolean;
  reduceTransparencyPreference: boolean;
  setReduceTransparencyPreference: (enabled: boolean) => void;
  /** Effective flag: user preference or system Reduce Motion. */
  reduceTransparency: boolean;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);
const THEME_KEY = 'kaya.theme.mode';
const REDUCE_TRANSPARENCY_KEY = 'kaya.theme.reduceTransparency';

function resolveIsDark(themeMode: ThemeMode, scheme: string | null | undefined) {
  return themeMode === 'dark' || (themeMode === 'system' && scheme === 'dark');
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const systemScheme = useColorScheme();
  const reducedMotion = useReducedMotionPreference();
  const [mode, setModeState] = useState<ThemeMode>('system');
  const modeRef = useRef<ThemeMode>('system');
  const [reduceTransparencyPreference, setReduceTransparencyState] = useState(false);
  const reduceTransparencyRef = useRef(false);
  const [isLoaded, setIsLoaded] = useState(false);

  // Read the saved theme before mounting children so the app never flashes the
  // default 'system' theme before snapping to the user's saved preference.
  // The native splash screen covers this async read on cold launch.
  useEffect(() => {
    AsyncStorage.multiGet([THEME_KEY, REDUCE_TRANSPARENCY_KEY]).then((entries) => {
      const savedMode = entries[0]?.[1];
      if (savedMode === 'light' || savedMode === 'dark' || savedMode === 'system') {
        modeRef.current = savedMode;
        setModeState(savedMode);
      }
      const savedTransparency = entries[1]?.[1];
      if (savedTransparency === 'true') {
        reduceTransparencyRef.current = true;
        setReduceTransparencyState(true);
      }
      setIsLoaded(true);
    }).catch(() => {
      setIsLoaded(true);
    });
  }, []);

  const setMode = (nextMode: ThemeMode) => {
    AsyncStorage.setItem(THEME_KEY, nextMode).catch(() => {});
    if (nextMode === modeRef.current) return;
    modeRef.current = nextMode;
    setModeState(nextMode);
  };

  const setReduceTransparencyPreference = (enabled: boolean) => {
    AsyncStorage.setItem(REDUCE_TRANSPARENCY_KEY, String(enabled)).catch(() => {});
    if (enabled === reduceTransparencyRef.current) return;
    reduceTransparencyRef.current = enabled;
    setReduceTransparencyState(enabled);
  };

  const isDark = resolveIsDark(mode, systemScheme);
  const colors = isDark ? darkPalette : lightPalette;
  const reduceTransparency = reduceTransparencyPreference || reducedMotion;

  const value = useMemo(
    () => ({
      mode,
      setMode,
      isDark,
      colors,
      reducedMotion,
      reduceTransparencyPreference,
      setReduceTransparencyPreference,
      reduceTransparency,
    }),
    [
      mode,
      isDark,
      colors,
      reducedMotion,
      reduceTransparencyPreference,
      reduceTransparency,
    ]
  );

  // Don't render children until the saved theme is read from storage.
  // This prevents a flash of the default 'system' theme on cold launch.
  if (!isLoaded) return null;

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useAppTheme() {
  const context = useContext(ThemeContext);

  if (!context) {
    throw new Error('useAppTheme must be used inside ThemeProvider');
  }

  return context;
}
