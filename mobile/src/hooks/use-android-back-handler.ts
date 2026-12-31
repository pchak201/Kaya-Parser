import { useEffect, useRef } from 'react';
import { BackHandler, Platform } from 'react-native';

/**
 * Handles Android hardware back button / system back gesture presses while
 * `enabled` is true. Handlers are called in reverse registration order, so
 * overlays mounted later take priority over earlier screens.
 *
 * Return `true` from the handler to consume the press. Return `false` to let
 * it fall through (ultimately exiting the app when nothing handles it).
 */
export function useAndroidBackHandler(enabled: boolean, handler: () => boolean) {
  const handlerRef = useRef(handler);

  useEffect(() => {
    handlerRef.current = handler;
  });

  useEffect(() => {
    if (!enabled || Platform.OS !== 'android') return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () =>
      handlerRef.current()
    );
    return () => subscription.remove();
  }, [enabled]);
}
