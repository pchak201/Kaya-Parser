import { createContext, useContext, useMemo, useState } from 'react';
import { useColorScheme } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect } from 'react';

export type ThemeMode = 'light' | 'dark' | 'system';

export const lightPalette = {
  background: '#F5F6FA',
  card: '#FFFFFF',
  surfaceMuted: '#ECEEF5',
  border: '#E4E7F0',
  text: '#141625',
  secondaryText: '#666B82',
  mutedText: '#8E93A8',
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
};

const ThemeContext = createContext<ThemeContextValue | null>(null);
const THEME_KEY = 'kaya.theme.mode';

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const systemScheme = useColorScheme();
  const [mode, setModeState] = useState<ThemeMode>('system');
  const setMode = (nextMode: ThemeMode) => {
    setModeState(nextMode);
    AsyncStorage.setItem(THEME_KEY, nextMode).catch(() => {});
  };
  useEffect(() => {
    AsyncStorage.getItem(THEME_KEY).then((saved) => {
      if (saved === 'light' || saved === 'dark' || saved === 'system') setModeState(saved);
    }).catch(() => {});
  }, []);
  const isDark = mode === 'dark' || (mode === 'system' && systemScheme === 'dark');
  const colors = isDark ? darkPalette : lightPalette;

  const value = useMemo(() => ({ mode, setMode, isDark, colors }), [mode, isDark, colors]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useAppTheme() {
  const context = useContext(ThemeContext);

  if (!context) {
    throw new Error('useAppTheme must be used inside ThemeProvider');
  }

  return context;
}
