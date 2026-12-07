import React from 'react';
import { Pressable, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootRoutes } from '../navigation/types';
import { useStore } from '../state/Store';
import { Button, Copy, Empty, Heading, Page } from '../ui/components';
import { usePalette } from '../ui/theme';
import { notificationTarget } from '../navigation/notificationTarget';
export function InboxScreen() {
  const { state, run, refresh } = useStore();
  const c = usePalette();
  const nav = useNavigation<NativeStackNavigationProp<RootRoutes>>();
  const notes = state.notifications ?? [];
  return (
    <Page>
      <Heading
        title="Your inbox"
        subtitle="Order updates, messages, and food from sellers you follow."
      />
      <Button title="Refresh inbox" kind="outline" onPress={refresh} />
      <Button
        title="Hostel announcements"
        kind="soft"
        onPress={() => nav.navigate('Announcements')}
      />
      {notes.length > 0 && (
        <Button
          title="Mark all as read"
          kind="soft"
          onPress={() => run({ type: 'readNotifications' })}
        />
      )}
      {!notes.length && (
        <Empty
          icon="bell"
          title="All caught up"
          text="Your marketplace updates will appear here."
        />
      )}
      {notes.map((n) => (
        <Pressable
          key={n.id}
          accessibilityRole="button"
          accessibilityLabel={`${n.read ? '' : 'Unread: '}${n.title}. ${n.body}`}
          onPress={() => {
            const target = notificationTarget(n.data, state);
            if (target.screen === 'Order') nav.navigate('Order', target.params);
            else if (target.screen === 'Product') nav.navigate('Product', target.params);
          }}
          style={{
            padding: 16,
            borderRadius: 16,
            backgroundColor: n.read ? c.surface : c.soft,
            gap: 6,
          }}
        >
          <Copy bold>{n.title}</Copy>
          <Copy>{n.body}</Copy>
          <Copy size={12} muted>
            {new Date(n.createdAt).toLocaleString('en-IN')}
          </Copy>
        </Pressable>
      ))}
    </Page>
  );
}
