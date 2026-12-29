import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
  type TextProps,
  type ViewStyle,
} from 'react-native';
import Feather from '@expo/vector-icons/Feather';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { design, fonts, usePalette } from './theme';
import type { Listing } from '../domain/marketplace';
export type IconName = React.ComponentProps<typeof Feather>['name'];
type InputHandle = React.ComponentRef<typeof TextInput>;
const KeyboardFocus = createContext<(input: InputHandle) => void>(() => {});
export function Copy({
  children,
  size = 16,
  bold = false,
  muted = false,
  style,
  ...props
}: TextProps & { size?: number; bold?: boolean; muted?: boolean }) {
  const c = usePalette();
  return (
    <Text
      {...props}
      style={[
        {
          color: muted ? c.muted : c.ink,
          fontFamily: bold ? (size >= 22 ? fonts.heavy : fonts.bold) : fonts.regular,
          fontSize: size,
          lineHeight: size * 1.4,
        },
        style,
      ]}
    >
      {children}
    </Text>
  );
}
export function Icon({
  name,
  color,
  size = 22,
}: {
  name: IconName;
  color?: string;
  size?: number;
}) {
  const c = usePalette();
  return <Feather name={name} size={size} color={color ?? c.ink} accessible={false} />;
}
export function Button({
  title,
  onPress,
  kind = 'primary',
  disabled = false,
  icon,
  style,
  focusRef,
}: {
  title: string;
  onPress: () => unknown | Promise<unknown>;
  kind?: 'primary' | 'soft' | 'outline' | 'danger';
  disabled?: boolean;
  icon?: IconName;
  style?: ViewStyle;
  focusRef?: React.Ref<React.ComponentRef<typeof View>>;
}) {
  const c = usePalette();
  const lock = useRef(false);
  const [working, setWorking] = useState(false);
  const [actionError, setActionError] = useState('');
  async function press() {
    if (lock.current || disabled) return;
    lock.current = true;
    setWorking(true);
    setActionError('');
    try {
      await onPress();
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : 'Could not complete this action. Try again.',
      );
    } finally {
      lock.current = false;
      setWorking(false);
    }
  }
  const fill = kind === 'primary' ? '#B7EF70' : kind === 'soft' ? c.soft : 'transparent';
  const color = kind === 'primary' ? '#123530' : kind === 'danger' ? c.danger : c.primary;
  return (
    <View style={{ gap: 6 }}>
      <Pressable
        ref={focusRef}
        accessibilityRole="button"
        accessibilityLabel={title}
        accessibilityState={{ disabled: disabled || working, busy: working }}
        disabled={disabled || working}
        onPress={press}
        style={({ pressed }) => [
          {
            minHeight: design.target,
            paddingHorizontal: 16,
            paddingVertical: 12,
            borderRadius: design.radius.control,
            backgroundColor: fill,
            borderColor: kind === 'outline' ? c.line : 'transparent',
            borderWidth: 1,
            flexDirection: 'row',
            justifyContent: 'center',
            alignItems: 'center',
            gap: 8,
            opacity: disabled ? 0.4 : pressed ? 0.72 : 1,
          },
          style,
        ]}
      >
        {icon ? <Icon name={icon} color={color} size={19} /> : null}
        <Copy bold style={{ color, textAlign: 'center' }}>
          {working ? 'Please wait…' : title}
        </Copy>
      </Pressable>
      {actionError ? (
        <Copy size={13} accessibilityRole="alert" style={{ color: c.danger }}>
          {actionError}
        </Copy>
      ) : null}
    </View>
  );
}
export function Chip({
  title,
  selected,
  onPress,
}: {
  title: string;
  selected: boolean;
  onPress: () => void;
}) {
  const c = usePalette();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      style={({ pressed }) => ({
        minHeight: 48,
        paddingHorizontal: 17,
        borderRadius: 24,
        justifyContent: 'center',
        backgroundColor: selected ? c.ink : c.surface,
        borderWidth: 1,
        borderColor: selected ? c.ink : c.line,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <Copy size={14} bold style={{ color: selected ? c.background : c.ink }}>
        {title}
      </Copy>
    </Pressable>
  );
}
export function Field({
  label,
  error,
  labelColor,
  ...props
}: TextInputProps & { label: string; error?: string; labelColor?: string }) {
  const c = usePalette();
  const [focused, setFocused] = useState(false);
  const inputRef = useRef<InputHandle>(null);
  const revealInput = useContext(KeyboardFocus);
  return (
    <View style={{ gap: 6 }}>
      <Copy size={design.type.label} bold style={labelColor ? { color: labelColor } : undefined}>
        {label}
      </Copy>
      <TextInput
        ref={inputRef}
        accessibilityLabel={label}
        placeholderTextColor={c.muted}
        {...props}
        onFocus={(event) => {
          setFocused(true);
          if (inputRef.current) revealInput(inputRef.current);
          props.onFocus?.(event);
        }}
        onBlur={(event) => {
          setFocused(false);
          props.onBlur?.(event);
        }}
        selectionColor={c.primary}
        style={[
          {
            fontFamily: fonts.regular,
            fontSize: 16,
            color: c.ink,
            minHeight: 52,
            borderWidth: 1,
            borderColor: error ? c.danger : focused ? c.primary : c.line,
            borderRadius: 12,
            padding: 14,
            backgroundColor: c.surface,
            textAlignVertical: props.multiline ? 'top' : 'center',
          },
          props.style,
        ]}
      />
      {Boolean(error) && (
        <Copy size={13} style={{ color: c.danger }}>
          {error}
        </Copy>
      )}
    </View>
  );
}
export function Notice({ text, error = false }: { text: string; error?: boolean }) {
  const c = usePalette();
  return (
    <View
      accessibilityRole={error ? 'alert' : 'text'}
      accessibilityLiveRegion="polite"
      style={{ backgroundColor: error ? c.soft : c.greenSoft, padding: 14, borderRadius: 12 }}
    >
      <Copy size={14} style={{ color: error ? c.danger : c.green }}>
        {text}
      </Copy>
    </View>
  );
}
export function Page({ children, scroll = true }: React.PropsWithChildren<{ scroll?: boolean }>) {
  const c = usePalette();
  const inset = useSafeAreaInsets();
  const rootRef = useRef<React.ComponentRef<typeof View>>(null);
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const activeInput = useRef<InputHandle | null>(null);
  const scrollY = useRef(0);
  const frame = useRef<number | null>(null);
  const [pageTop, setPageTop] = useState(0);
  const reveal = useCallback(() => {
    if (Platform.OS === 'web') return;
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      frame.current = null;
      const input = activeInput.current;
      const keyboard = Keyboard.metrics();
      if (!input?.isFocused() || !keyboard) return;
      input.measureInWindow((_x, y, _w, height) => {
        scrollRef.current?.getNativeScrollRef()?.measureInWindow((_sx, sy, _sw, sh) => {
          if (!input.isFocused()) return;
          const overlap = y + height + 16 - Math.min(keyboard.screenY, sy + sh);
          if (overlap > 0)
            scrollRef.current?.scrollTo({ y: scrollY.current + overlap, animated: false });
        });
      });
    });
  }, []);
  useEffect(() => {
    const subscription = Keyboard.addListener('keyboardDidShow', reveal);
    return () => {
      subscription.remove();
      if (frame.current !== null) cancelAnimationFrame(frame.current);
    };
  }, [reveal]);
  const focusInput = useCallback(
    (input: InputHandle) => {
      activeInput.current = input;
      reveal();
    },
    [reveal],
  );
  const content = (
    <View
      style={{
        width: '100%',
        maxWidth: design.readingWidth,
        alignSelf: 'center',
        padding: 20,
        paddingBottom: 24 + inset.bottom,
        gap: 20,
      }}
    >
      <KeyboardFocus.Provider value={focusInput}>{children}</KeyboardFocus.Provider>
    </View>
  );
  return (
    <View
      ref={rootRef}
      style={{ flex: 1 }}
      onLayout={() => rootRef.current?.measureInWindow((_x, y) => setPageTop(y))}
    >
      <KeyboardAvoidingView
        style={{ flex: 1, backgroundColor: c.background }}
        behavior={Platform.OS === 'web' ? undefined : 'padding'}
        keyboardVerticalOffset={pageTop}
      >
        {scroll ? (
          <ScrollView
            ref={scrollRef}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ flexGrow: 1 }}
            onLayout={reveal}
            scrollEventThrottle={16}
            onScroll={(event) => {
              scrollY.current = event.nativeEvent.contentOffset.y;
            }}
          >
            {content}
          </ScrollView>
        ) : (
          content
        )}
      </KeyboardAvoidingView>
    </View>
  );
}
export function Heading({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <View style={{ gap: 4 }}>
      <Copy
        size={design.type.title}
        bold
        accessibilityRole="header"
        style={{ fontFamily: fonts.heavy, lineHeight: 34 }}
      >
        {title}
      </Copy>
      {subtitle ? <Copy muted>{subtitle}</Copy> : null}
    </View>
  );
}
export function Empty({
  icon = 'shopping-bag',
  title,
  text,
}: {
  icon?: IconName;
  title: string;
  text: string;
}) {
  const c = usePalette();
  return (
    <View style={{ alignItems: 'center', paddingVertical: 40, gap: 12 }}>
      <View style={{ padding: 20, borderRadius: 40, backgroundColor: c.soft }}>
        <Icon name={icon} size={32} color={c.primary} />
      </View>
      <Copy size={20} bold>
        {title}
      </Copy>
      <Copy muted style={{ textAlign: 'center', maxWidth: 300 }}>
        {text}
      </Copy>
    </View>
  );
}
const demoProductPhotos: Record<string, number> = {
  'demo:chips': require('../../assets/demo-products/chips.jpg'),
  'demo:noodles': require('../../assets/demo-products/noodles.jpg'),
  'demo:juice': require('../../assets/demo-products/juice.jpg'),
  'demo:cookies': require('../../assets/demo-products/cookies.jpg'),
};

export function FoodPhoto({ item, height = 135 }: { item: Listing; height?: number }) {
  const c = usePalette();
  const [failed, setFailed] = React.useState(false);
  React.useEffect(() => setFailed(false), [item.photo]);
  if (demoProductPhotos[item.photo])
    return (
      <Image
        source={demoProductPhotos[item.photo]}
        accessibilityLabel={item.name}
        resizeMode="contain"
        style={{ width: '100%', height, borderRadius: 12, backgroundColor: '#FFFFFF' }}
      />
    );
  if (item.photo && !item.photo.startsWith('demo:') && !failed)
    return (
      <Image
        source={{ uri: item.photo }}
        accessibilityLabel={item.name}
        style={{ width: '100%', height, borderRadius: 12 }}
        resizeMode="cover"
        onError={() => setFailed(true)}
      />
    );
  const symbols: Record<string, IconName> = {
    Snacks: 'package',
    Drinks: 'coffee',
    'Instant food': 'box',
    'Sweet treats': 'gift',
  };
  return (
    <View
      style={{
        height,
        backgroundColor:
          item.category === 'Drinks'
            ? c.greenSoft
            : item.category === 'Sweet treats'
              ? c.soft
              : c.yellow,
        borderRadius: 12,
        alignItems: 'center',
        justifyContent: 'center',
        gap: 10,
      }}
    >
      <Icon name={symbols[item.category]} size={44} color={c.ink} />
      <Copy size={12} muted>
        {item.photo.startsWith('demo:') ? 'Demo product' : 'Photo unavailable'}
      </Copy>
    </View>
  );
}
export const common = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  section: { gap: 12 },
});
