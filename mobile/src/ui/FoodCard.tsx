import React from 'react';
import { Pressable, View } from 'react-native';
import { money, type Listing, type Person } from '../domain/marketplace';
import { Copy, FoodPhoto } from './components';
import { design, usePalette } from './theme';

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
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${item.name}, ${money(item.price)}, ${item.stock} available, ${seller.name}, room ${seller.room}${reason ? `, ${reason}` : ''}`}
      onPress={onPress}
      style={({ pressed }) => ({
        backgroundColor: c.surface,
        borderRadius: design.radius.card,
        padding: 10,
        gap: 8,
        opacity: pressed ? 0.75 : 1,
      })}
    >
      <FoodPhoto item={item} height={144} />
      <View style={{ gap: 4, padding: 2 }}>
        <Copy bold>{item.name}</Copy>
        <Copy size={13} muted>
          {seller.name} · Room {seller.room}
        </Copy>
        <Copy size={22} bold>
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
  );
}
