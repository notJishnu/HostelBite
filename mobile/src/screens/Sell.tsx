import React, { useState } from 'react';
import { Switch, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { useNavigation, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootRoutes } from '../navigation/types';
import { categories, money, type Category } from '../domain/marketplace';
import { uid, useMe, useStore } from '../state/Store';
import {
  Button,
  Chip,
  Copy,
  Empty,
  Field,
  FoodPhoto,
  Heading,
  Notice,
  Page,
  common,
} from '../ui/components';
import { usePalette } from '../ui/theme';

export function SellScreen() {
  const { state, run } = useStore();
  const me = useMe();
  const nav = useNavigation<NativeStackNavigationProp<RootRoutes>>();
  const c = usePalette();
  const [error, setError] = useState('');
  const products = state.listings.filter(
    (l) => l.sellerId === me.id && l.hostelId === me.hostelId && l.published,
  );
  return (
    <Page>
      <Heading title="Your little snack shop" subtitle={`Room ${me.room} · ${me.payment}`} />
      <View style={{ backgroundColor: c.surface, borderRadius: 16, padding: 18, gap: 8 }}>
        <View style={common.between}>
          <Copy size={20} bold>
            {me.open && !me.suspended ? 'You’re open for orders' : 'Your shop is closed'}
          </Copy>
          <Switch
            accessibilityLabel="Accept new orders"
            value={me.open && !me.suspended}
            disabled={me.suspended}
            trackColor={{ true: c.primary }}
            onValueChange={async (open) => {
              const result = await run({ type: 'availability', open });
              setError(result.ok ? '' : result.error);
            }}
          />
        </View>
        <Copy size={14} muted>
          Close your shop manually when you’re away. Existing orders still need your attention.
        </Copy>
      </View>
      {me.suspended && (
        <Notice
          error
          text="Selling is suspended. You can still buy food. Contact your team admin to discuss the restriction."
        />
      )}
      {error ? <Notice error text={error} /> : null}
      <Button
        title="List a food item"
        icon="plus"
        disabled={me.suspended}
        onPress={() => nav.navigate('EditListing', {})}
      />
      <Copy size={22} bold>
        Your inventory
      </Copy>
      {!products.length && (
        <Empty
          icon="package"
          title="Your shelf starts here"
          text="Add an unopened packaged item, set the price and stock, then open your shop."
        />
      )}
      {products.map((item) => (
        <View
          key={item.id}
          style={{ backgroundColor: c.surface, borderRadius: 16, padding: 16, gap: 12 }}
        >
          <View style={common.between}>
            <Copy size={18} bold style={{ flex: 1 }}>
              {item.name}
            </Copy>
            <Copy bold>{money(item.price)}</Copy>
          </View>
          <Copy muted>
            {item.stock > 0 ? `${item.stock} available to request` : 'Sold out'} · reserved stock
            excluded
          </Copy>
          <View style={common.wrap}>
            <Button
              title="Edit"
              kind="outline"
              onPress={() => nav.navigate('EditListing', { listingId: item.id })}
            />
            <Button
              title="Sold one offline"
              kind="soft"
              disabled={item.stock === 0}
              onPress={async () => {
                const result = await run({
                  type: 'stock',
                  listingId: item.id,
                  stock: item.stock - 1,
                });
                setError(result.ok ? '' : result.error);
              }}
            />
            <Button
              title="Mark sold out"
              kind="outline"
              disabled={item.stock === 0}
              onPress={async () => {
                const result = await run({ type: 'stock', listingId: item.id, stock: 0 });
                setError(result.ok ? '' : result.error);
              }}
            />
          </View>
        </View>
      ))}
    </Page>
  );
}

export function EditListingScreen({ route }: { route: RouteProp<RootRoutes, 'EditListing'> }) {
  const { state, run } = useStore();
  const me = useMe();
  const nav = useNavigation<NativeStackNavigationProp<RootRoutes>>();
  const existing = state.listings.find(
    (l) => l.id === route.params.listingId && l.sellerId === me.id,
  );
  const [listingId] = useState(() => existing?.id ?? uid());
  const [name, setName] = useState(existing?.name ?? '');
  const [description, setDescription] = useState(existing?.description ?? '');
  const [price, setPrice] = useState(existing ? String(existing.price / 100) : '');
  const [stock, setStock] = useState(existing ? String(existing.stock) : '');
  const [photo, setPhoto] = useState(existing?.photo ?? '');
  const [category, setCategory] = useState<Category>(existing?.category ?? 'Snacks');
  const [sealed, setSealed] = useState(Boolean(existing));
  const [error, setError] = useState('');
  const [picking, setPicking] = useState(false);
  async function choosePhoto() {
    setPicking(true);
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [4, 3],
        quality: 0.7,
        base64: true,
      });
      if (!result.canceled) {
        const asset = result.assets[0];
        if (!asset.base64) throw new Error('Photo could not be read. Try another image.');
        if (asset.base64.length > 1_500_000)
          throw new Error('Use a smaller photo (under about 1 MB).');
        setPhoto(`data:${asset.mimeType ?? 'image/jpeg'};base64,${asset.base64}`);
        setError('');
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not open your photos.');
    } finally {
      setPicking(false);
    }
  }
  async function submit() {
    if (!sealed) {
      setError('Confirm that this is an unopened packaged food or non-alcoholic drink.');
      return;
    }
    if (!/^\d+(\.\d{1,2})?$/.test(price) || !/^\d+$/.test(stock)) {
      setError('Enter a valid rupee price (up to two decimals) and a whole-number stock count.');
      return;
    }
    const result = await run({
      type: 'listing',
      listing: {
        id: listingId,
        sellerId: me.id,
        hostelId: me.hostelId,
        name,
        description: description.trim(),
        category,
        price: Math.round(Number(price) * 100),
        stock: Number(stock),
        photo,
        photoPath: existing?.photoPath,
        published: true,
      },
    });
    if (result.ok) nav.goBack();
    else setError(result.error);
  }
  return (
    <Page>
      <Heading
        title={existing ? 'Edit your listing' : 'Something good to share?'}
        subtitle="Sealed food. Fair prices. Just a room away."
      />
      {photo && (
        <FoodPhoto
          item={{
            id: '',
            sellerId: me.id,
            hostelId: me.hostelId,
            name,
            description,
            category,
            price: 0,
            stock: 0,
            photo,
            published: false,
          }}
          height={180}
        />
      )}
      <Button
        title={picking ? 'Opening photos…' : photo ? 'Change product photo' : 'Add product photo'}
        icon="camera"
        kind="outline"
        onPress={choosePhoto}
        disabled={picking}
      />
      <Field
        label="Product name"
        placeholder="e.g. Salted chips, 50 g"
        value={name}
        onChangeText={setName}
        maxLength={80}
      />
      <Field
        label="Description (optional)"
        placeholder="Pack size and anything the buyer should know"
        value={description}
        onChangeText={setDescription}
        multiline
        maxLength={300}
      />
      <Copy bold>Category</Copy>
      <View style={common.wrap}>
        {categories.map((cat) => (
          <Chip
            key={cat}
            title={cat}
            selected={cat === category}
            onPress={() => setCategory(cat)}
          />
        ))}
      </View>
      <Field
        label="Price per pack (₹)"
        value={price}
        onChangeText={setPrice}
        keyboardType="decimal-pad"
        maxLength={7}
      />
      <Field
        label="Available stock (excluding reserved items)"
        value={stock}
        onChangeText={setStock}
        keyboardType="number-pad"
        maxLength={3}
      />
      <View style={common.between}>
        <Copy style={{ flex: 1 }}>
          This is unopened, commercially packaged food or a non-alcoholic drink.
        </Copy>
        <Switch
          accessibilityLabel="Confirm sealed packaged food"
          value={sealed}
          onValueChange={setSealed}
        />
      </View>
      {error ? <Notice error text={error} /> : null}
      <Button title={existing ? 'Save listing' : 'Publish listing'} onPress={submit} />
    </Page>
  );
}
