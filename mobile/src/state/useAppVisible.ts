import { useEffect, useState } from 'react';
import { AppState, Platform } from 'react-native';

// Navigation focus survives Android backgrounding and does not mean a message
// is visible. A hidden web tab must not acknowledge messages either.
export function useAppVisible() {
  const visible = () =>
    AppState.currentState === 'active' &&
    (Platform.OS !== 'web' || typeof document === 'undefined' || !document.hidden);
  const [active, setActive] = useState(visible);
  useEffect(() => {
    const update = () => setActive(visible());
    const subscription = AppState.addEventListener('change', update);
    if (Platform.OS === 'web' && typeof document !== 'undefined')
      document.addEventListener('visibilitychange', update);
    update();
    return () => {
      subscription.remove();
      if (Platform.OS === 'web' && typeof document !== 'undefined')
        document.removeEventListener('visibilitychange', update);
    };
  }, []);
  return active;
}
