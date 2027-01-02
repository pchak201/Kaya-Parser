import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

/**
 * Tracks the system "Reduce Motion" accessibility setting and updates live when
 * the user changes it. Reanimated animations already fall back to their end
 * values when this is enabled; use this hook to also strip decorative
 * transforms, parallax, and stretch effects.
 */
export function useReducedMotionPreference() {
  const initial = useReducedMotion();
  const [reducedMotion, setReducedMotion] = useState(initial);

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (mounted) setReducedMotion(enabled);
      })
      .catch(() => {});
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', (enabled) => {
      setReducedMotion(enabled);
    });
    return () => {
      mounted = false;
      subscription.remove();
    };
  }, []);

  return reducedMotion;
}