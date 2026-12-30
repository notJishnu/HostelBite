import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Pressable, View } from 'react-native';
import { money, type Listing, type Person } from '../domain/marketplace';
import { Copy, FoodPhoto } from './components';
import { usePalette } from './theme';
import { useCart } from '../state/Cart';

export function FoodCard({
  item,
  seller,
  onPress,
  reason,
}: {
  item: Listing;
  seller: Person;
  onPress: () => void;
  reason?: string;
}) {
  const c = usePalette();
  const cart = useCart();
  const [error, setError] = useState('');
  const [added, setAdded] = useState(false);
  const quantity = cart.items.find((entry) => entry.listingId === item.id)?.quantity ?? 0;
  const scale = useRef(new Animated.Value(1)).current;
  const reduced = useRef(true);
  useEffect(() => {
    let mounted = true;
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((value) => {
        if (mounted) reduced.current = value;
      })
      .catch(() => {});
    const listener = AccessibilityInfo.addEventListener('reduceMotionChanged', (value) => {
      reduced.current = value;
    });
    return () => {
      mounted = false;
      listener.remove();
      scale.stopAnimation();
    };
  }, [scale]);
  const animatePress = (toValue: number) => {
    if (!reduced.current)
      Animated.timing(scale, { toValue, duration: 120, useNativeDriver: true }).start();
  };
  return (
    <Animated.View
      style={{
        backgroundColor: c.surface,
        borderRadius: 16,
        padding: 8,
        gap: 4,
        transform: [{ scale }],
      }}
    >
      <Pressable
        onPressIn={() => animatePress(0.97)}
        onPressOut={() => animatePress(1)}
        accessibilityRole="button"
        accessibilityLabel={`${item.name}, ${money(item.price)}, ${item.stock} available, ${seller.name}, room ${seller.room}${reason ? `, ${reason}` : ''}`}
        onPress={onPress}
        style={({ pressed }) => ({
          gap: 8,
          opacity: pressed ? 0.75 : 1,
        })}
      >
        <FoodPhoto item={item} height={132} />
        <View style={{ gap: 4, padding: 2 }}>
          <Copy bold size={15} numberOfLines={2}>
            {item.name}
          </Copy>
          <Copy size={12} muted numberOfLines={1}>
            {seller.name} · Room {seller.room}
          </Copy>
          <Copy size={20} bold>
            {money(item.price)}
          </Copy>
          <Copy size={13} style={{ color: c.green }}>
            {item.stock} available
          </Copy>
          {reason ? (
            <Copy size={13} style={{ color: c.primary }}>
              {reason}
            </Copy>
          ) : null}
        </View>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Add ${item.name} to bag`}
        onPress={() => {
          const problem = cart.change(item.id, 1);
          setError(problem ?? '');
          setAdded(!problem);
        }}
        style={({ pressed }) => ({
          minHeight: 48,
          borderRadius: 16,
          backgroundColor: c.greenSoft,
          alignItems: 'center',
          justifyContent: 'center',
          opacity: pressed ? 0.7 : 1,
        })}
      >
        <Copy bold size={20} style={{ color: c.primary }}>
          {quantity ? `+ · ${quantity} in bag` : '+'}
        </Copy>
      </Pressable>
      {added && !error ? (
        <Copy size={12} muted accessibilityLiveRegion="polite">
          Added to bag
        </Copy>
      ) : null}
      {error ? (
        <Copy size={13} style={{ color: c.danger }} accessibilityRole="alert">
          {error}
        </Copy>
      ) : null}
    </Animated.View>
  );
}
