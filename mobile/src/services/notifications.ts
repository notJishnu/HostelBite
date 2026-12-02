import { Platform } from 'react-native';
import * as Device from 'expo-device';
import Constants from 'expo-constants';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { backend } from './backend';
import * as Crypto from 'expo-crypto';
const KEY = 'hostelbite.push-token';
export async function registerNotifications() {
  if (Platform.OS === 'web')
    throw new Error(
      'Push notifications are available in the Android app. Your inbox still works here.',
    );
  if (!Device.isDevice) throw new Error('Use a physical device to enable push notifications.');
  const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  if (!projectId)
    throw new Error('This build needs its Expo project configured before push can be enabled.');
  const Notifications = await import('expo-notifications');
  if (Platform.OS === 'android')
    await Notifications.setNotificationChannelAsync('marketplace', {
      name: 'Orders and messages',
      importance: Notifications.AndroidImportance.HIGH,
    });
  let permission = await Notifications.getPermissionsAsync();
  if (permission.status !== 'granted') permission = await Notifications.requestPermissionsAsync();
  if (permission.status !== 'granted')
    throw new Error('Notifications are off. You can enable them later in your device settings.');
  const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
  const { data, error } = await backend!.rpc('hb_command', {
    command: { type: 'device', token },
    request_id: Crypto.randomUUID(),
  });
  if (error || !data?.ok) throw new Error('Could not register this device. Please try again.');
  await AsyncStorage.setItem(KEY, token);
}
export async function unregisterNotifications() {
  const token = await AsyncStorage.getItem(KEY);
  if (!token || !backend) return;
  const { data, error } = await backend.rpc('hb_command', {
    command: { type: 'device', token, remove: true },
    request_id: Crypto.randomUUID(),
  });
  if (error || !data?.ok)
    throw new Error('Connect to the internet to stop device notifications before signing out.');
  await AsyncStorage.removeItem(KEY);
}
