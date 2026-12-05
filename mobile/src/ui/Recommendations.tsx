import React, { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootRoutes } from '../navigation/types';
import { useStore, useMe } from '../state/Store';
import { recommendFood, type Recommendation } from '../domain/recommendations';
import { Button, Copy } from './components';
import { FoodCard } from './FoodCard';
import { useAppVisible } from '../state/useAppVisible';

export function Recommendations() {
  const { state, loadRecommendations } = useStore();
  const me = useMe();
  const nav = useNavigation<NativeStackNavigationProp<RootRoutes>>();
  const focused = useIsFocused();
  const appVisible = useAppVisible();
  const [rows, setRows] = useState<Recommendation[]>([]);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [loading, setLoading] = useState(false);
  const signals = JSON.stringify([state.follows, state.favorites]);
  useEffect(() => {
    if (!loadRecommendations || !focused || !appVisible) return;
    let active = true;
    setRows([]);
    setError('');
    setLoading(true);
    void loadRecommendations()
      .then((result) => {
        if (active) setRows(result);
      })
      .catch(() => {
        if (active) setError('Suggestions couldn’t load. All available food is above.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [
    loadRecommendations,
    me.id,
    me.hostelId,
    state.serverNow,
    signals,
    retry,
    focused,
    appVisible,
  ]);
  const picks = loadRecommendations ? rows : recommendFood(state);
  const visible = picks.flatMap((row) => {
    // Cold-start inventory is already in the feed; don't repeat it as personal advice.
    if (row.reason === 'Available in your hostel') return [];
    const item = state.listings.find((l) => l.id === row.id);
    const seller = state.people.find((p) => p.id === item?.sellerId);
    return item &&
      seller &&
      item.hostelId === me.hostelId &&
      item.sellerId !== me.id &&
      item.published &&
      item.stock > 0 &&
      seller.open &&
      !seller.suspended
      ? [{ row, item, seller }]
      : [];
  });
  if (!visible.length && !error && !loading) return null;
  return (
    <View style={{ gap: 12 }}>
      <Copy size={22} bold accessibilityRole="header">
        Worth a look
      </Copy>
      <Copy size={14} muted>
        Rediscover saved food, sellers you follow, and food you’ve picked up before.
      </Copy>
      {loading && (
        <Copy size={14} muted accessibilityLiveRegion="polite">
          Finding food for you…
        </Copy>
      )}
      {error ? (
        <>
          <Copy size={14} muted>
            {error}
          </Copy>
          <Button title="Retry suggestions" kind="outline" onPress={() => setRetry((n) => n + 1)} />
        </>
      ) : null}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 12 }}
      >
        {visible.map(({ row, item, seller }) => (
          <View key={row.id} style={{ width: 240 }}>
            <FoodCard
              item={item}
              seller={seller}
              reason={row.reason}
              onPress={() => nav.navigate('Product', { listingId: item.id })}
            />
          </View>
        ))}
      </ScrollView>
    </View>
  );
}
