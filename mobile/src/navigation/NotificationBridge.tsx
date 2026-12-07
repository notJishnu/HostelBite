import { useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import type { NavigationContainerRefWithCurrent } from '@react-navigation/native';
import type { NotificationResponse } from 'expo-notifications';
import type { RootRoutes } from './types';
import { notificationTarget, notificationVisible } from './notificationTarget';
import { useStore } from '../state/Store';

// Mounted only inside an authenticated, onboarded navigation tree.
export function NotificationBridge({
  navigation,
}: {
  navigation: NavigationContainerRefWithCurrent<RootRoutes>;
}) {
  const store = useStore();
  const latest = useRef(store);
  latest.current = store;
  const [pending, setPending] = useState<{ data: unknown; userId: string } | null>(null);
  const [navigationReady, setNavigationReady] = useState(navigation.isReady());
  useEffect(() => {
    const unsubscribe = navigation.addListener('ready', () => setNavigationReady(true));
    setNavigationReady(navigation.isReady());
    return unsubscribe;
  }, [navigation]);
  useEffect(() => {
    if (Platform.OS === 'web' || store.mode !== 'live') return;
    let disposed = false;
    let responseSequence = 0;
    let cleanup = () => {};
    const seen = new Set<string>();
    void import('expo-notifications')
      .then(async (notifications) => {
        if (disposed) return;
        notifications.setNotificationHandler({
          handleNotification: async (notification) => {
            const visible = notificationVisible(
              notification.request.content.data,
              latest.current.state,
            );
            return {
              shouldShowBanner: visible,
              shouldShowList: visible,
              shouldPlaySound: visible,
              shouldSetBadge: false,
            };
          },
        });
        const receive = async (response: NotificationResponse) => {
          if (disposed || response.actionIdentifier !== notifications.DEFAULT_ACTION_IDENTIFIER)
            return;
          const id = response.notification.request.identifier;
          if (seen.has(id)) return;
          seen.add(id);
          const sequence = ++responseSequence;
          if (seen.size > 100) seen.delete(seen.values().next().value!);
          const userId = latest.current.state.currentUserId;
          await latest.current.refresh().catch(() => {});
          const data = response.notification.request.content.data ?? {};
          if (typeof data.orderId === 'string')
            await latest.current.loadDetail?.('orders', data.orderId).catch(() => {});
          else if (typeof data.listingId === 'string')
            await latest.current.loadDetail?.('listings', data.listingId).catch(() => {});
          if (
            disposed ||
            sequence !== responseSequence ||
            latest.current.state.currentUserId !== userId
          )
            return;
          setPending({ data: response.notification.request.content.data, userId });
          await notifications.clearLastNotificationResponseAsync().catch(() => {});
        };
        const responses = notifications.addNotificationResponseReceivedListener(
          (response) => void receive(response),
        );
        const arrivals = notifications.addNotificationReceivedListener(() => {
          void latest.current.refresh().catch(() => {});
        });
        cleanup = () => {
          responses.remove();
          arrivals.remove();
          notifications.setNotificationHandler(null);
          void notifications.clearLastNotificationResponseAsync().catch(() => {});
        };
        const last = await notifications.getLastNotificationResponseAsync().catch(() => null);
        if (last) void receive(last);
      })
      .catch(() => {
        // Builds without native notification support still have the in-app inbox.
      });
    return () => {
      disposed = true;
      cleanup();
    };
  }, [store.mode]);
  useEffect(() => {
    if (!pending || !navigationReady || !navigation.isReady()) return;
    if (pending.userId === store.state.currentUserId) {
      const target = notificationTarget(pending.data, store.state);
      if (target.screen === 'Order') navigation.navigate('Order', target.params);
      else if (target.screen === 'Product') navigation.navigate('Product', target.params);
      else if (target.screen === 'Announcement') navigation.navigate('Announcement', target.params);
      else navigation.navigate('Inbox');
    }
    setPending(null);
  }, [pending, store.state, navigationReady, navigation]);
  return null;
}
