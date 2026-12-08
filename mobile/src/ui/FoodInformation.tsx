import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { backend } from '../services/backend';
import { Button, Chip, Copy, Field, Notice } from './components';
type Food = {
  quantity: number | null;
  unit: string | null;
  bestBefore: string | null;
  membershipVerified: boolean;
};
export function FoodInformation({ id, editable = false }: { id: string; editable?: boolean }) {
  const [food, setFood] = useState<Food>();
  const [quantity, setQuantity] = useState('');
  const [unit, setUnit] = useState('g');
  const [date, setDate] = useState('');
  const [message, setMessage] = useState('');
  useEffect(() => {
    if (!backend) return;
    const controller = new AbortController();
    backend
      .rpc('hb_food_info_v1', { action: 'read', payload: { id } })
      .abortSignal(controller.signal)
      .then(({ data, error }) => {
        if (controller.signal.aborted) return;
        if (error) {
          setMessage('Food information could not be loaded.');
          return;
        }
        const f = data as Food;
        setFood(f);
        setQuantity(f.quantity == null ? '' : String(f.quantity));
        setUnit(f.unit ?? 'g');
        setDate(f.bestBefore ?? '');
      });
    return () => controller.abort();
  }, [id]);
  if (!backend) return null;
  return (
    <View style={{ gap: 10 }}>
      <Copy bold>Pack and best-before information</Copy>
      {food && (
        <Copy>
          {food.membershipVerified
            ? 'Seller hostel membership verified by the team.'
            : 'Seller hostel membership has not been verified.'}
        </Copy>
      )}
      <Copy>
        {food?.quantity != null
          ? `${food.quantity} ${food.unit} · Best before ${food.bestBefore}`
          : 'Not provided by the seller.'}
      </Copy>
      {message ? <Notice text={message} /> : null}
      {editable ? (
        <>
          <Field
            label="Quantity per pack"
            value={quantity}
            onChangeText={setQuantity}
            keyboardType="decimal-pad"
          />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {['g', 'ml', 'units'].map((u) => (
              <Chip key={u} title={u} selected={unit === u} onPress={() => setUnit(u)} />
            ))}
          </View>
          <Field
            label="Best before (YYYY-MM-DD)"
            value={date}
            onChangeText={setDate}
            maxLength={10}
            placeholder="2027-01-31"
          />
          <Button
            title="Save food information"
            disabled={
              !/^\d+(\.\d{1,2})?$/.test(quantity) ||
              Number(quantity) <= 0 ||
              !/^\d{4}-\d{2}-\d{2}$/.test(date)
            }
            onPress={async () => {
              if (!backend) throw new Error('Connect to the live service to save.');
              const { data, error } = await backend.rpc('hb_food_info_v1', {
                action: 'save',
                payload: { id, quantity: Number(quantity), unit, bestBefore: date },
              });
              if (error) throw new Error(error.message);
              setFood(data as Food);
              setMessage('Food information saved.');
            }}
          />
        </>
      ) : null}
    </View>
  );
}
