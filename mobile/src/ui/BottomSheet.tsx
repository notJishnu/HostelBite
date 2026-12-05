import React, { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  findNodeHandle,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Copy, Icon } from './components';
import { design, fonts, usePalette } from './theme';

/** Native modal owns Android Back and accessibility focus; web uses RNW's focus trap. */
export function BottomSheet({
  visible,
  title,
  onClose,
  returnFocusRef,
  children,
}: React.PropsWithChildren<{
  visible: boolean;
  title: string;
  onClose: () => void;
  returnFocusRef?: React.RefObject<React.ComponentRef<typeof View> | null>;
}>) {
  const c = usePalette();
  const inset = useSafeAreaInsets();
  const [reduced, setReduced] = useState(true);
  const progress = useRef(new Animated.Value(1)).current;
  const closeRef = useRef<React.ComponentRef<typeof View>>(null);
  const wasVisible = useRef(false);
  useEffect(() => {
    const restore = wasVisible.current && !visible && Platform.OS !== 'web';
    wasVisible.current = visible;
    if (!restore) return;
    const timer = setTimeout(() => {
      const target = returnFocusRef?.current;
      if (!target) return;
      target.focus();
      const handle = findNodeHandle(target);
      if (handle) AccessibilityInfo.setAccessibilityFocus(handle);
    }, 100);
    return () => clearTimeout(timer);
  }, [visible, returnFocusRef]);
  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((value) => {
        if (active) setReduced(value);
      })
      .catch(() => {
        /* Keep motion disabled if the preference cannot be read. */
      });
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);
  useEffect(() => {
    if (!visible || reduced) {
      progress.setValue(1);
      return;
    }
    progress.setValue(0);
    const animation = Animated.timing(progress, {
      toValue: 1,
      duration: 200,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [visible, reduced, progress]);
  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      onRequestClose={onClose}
      onShow={() => {
        if (Platform.OS === 'web') return;
        const handle = findNodeHandle(closeRef.current);
        if (handle) AccessibilityInfo.setAccessibilityFocus(handle);
      }}
      statusBarTranslucent
    >
      <KeyboardAvoidingView
        style={{ flex: 1, justifyContent: 'flex-end' }}
        behavior={Platform.OS === 'web' ? undefined : 'padding'}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Close ${title}`}
          onPress={onClose}
          style={{
            position: 'absolute',
            top: 0,
            right: 0,
            bottom: 0,
            left: 0,
            backgroundColor: 'rgba(0,0,0,0.48)',
          }}
        />
        <Animated.View
          accessibilityViewIsModal
          onAccessibilityEscape={onClose}
          style={{
            width: '100%',
            maxWidth: design.readingWidth,
            alignSelf: 'center',
            maxHeight: '88%',
            backgroundColor: c.surface,
            borderTopLeftRadius: design.radius.sheet,
            borderTopRightRadius: design.radius.sheet,
            transform: [
              { translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }) },
            ],
          }}
        >
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: 20,
              gap: 12,
            }}
          >
            <Copy
              size={22}
              bold
              accessibilityRole="header"
              style={{ flex: 1, fontFamily: fonts.heavy }}
            >
              {title}
            </Copy>
            <Pressable
              ref={closeRef}
              accessibilityRole="button"
              accessibilityLabel={`Close ${title}`}
              onPress={onClose}
              style={{
                minHeight: 48,
                minWidth: 48,
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: 24,
                backgroundColor: c.input,
              }}
            >
              <Icon name="x" />
            </Pressable>
          </View>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{
              paddingHorizontal: 20,
              paddingBottom: 24 + inset.bottom,
              gap: 20,
            }}
          >
            {children}
          </ScrollView>
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
