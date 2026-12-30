import React from 'react';
import { MembershipScreen } from './src/screens/Membership';
import { SupportScreen, SupportCaseScreen } from './src/screens/Support';
import { ActivityIndicator, View, useColorScheme, useWindowDimensions } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  NavigationContainer,
  DefaultTheme,
  DarkTheme,
  useNavigationContainerRef,
} from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { useFonts } from 'expo-font';
import { NunitoSans_400Regular } from '@expo-google-fonts/nunito-sans/400Regular';
import { NunitoSans_700Bold } from '@expo-google-fonts/nunito-sans/700Bold';
import { NunitoSans_800ExtraBold } from '@expo-google-fonts/nunito-sans/800ExtraBold';
import { StoreProvider, useStore } from './src/state/Store';
import { CartProvider } from './src/state/Cart';
import { usePalette, fonts } from './src/ui/theme';
import { Button, Copy, Icon, type IconName } from './src/ui/components';
import { CartScreen, ExploreScreen, ProductScreen } from './src/screens/Explore';
import { OrderScreen, OrdersScreen } from './src/screens/Orders';
import { EditListingScreen, SellScreen } from './src/screens/Sell';
import { AdminScreen, ProfileScreen, WelcomeScreen } from './src/screens/Profile';
import type { RootRoutes } from './src/navigation/types';
import { AuthScreen } from './src/screens/Auth';
import { AccountScreen } from './src/screens/Account';
import { AdminAnalyticsScreen } from './src/screens/AdminAnalytics';
import {
  ModerationCaseScreen,
  ModerationQueueScreen,
  ModerationRolesScreen,
} from './src/screens/Moderation';
import { InboxScreen } from './src/screens/Inbox';
import {
  AdminAnnouncementsScreen,
  AnnouncementScreen,
  AnnouncementsScreen,
} from './src/screens/Announcements';
import { NotificationBridge } from './src/navigation/NotificationBridge';
import { RecoveryBoundary } from './src/ui/RecoveryBoundary';
import { ReportsScreen, SavedScreen, SellerScreen } from './src/screens/Trust';
const Stack = createNativeStackNavigator<RootRoutes>();
const Tabs = createBottomTabNavigator();
const icons: Record<string, IconName> = {
  Explore: 'compass',
  Orders: 'clipboard',
  Sell: 'plus-square',
  Profile: 'user',
};

function MainTabs() {
  const c = usePalette();
  const { width, fontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  return (
    <Tabs.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarPosition: width >= 800 ? 'left' : 'bottom',
        tabBarActiveTintColor: '#07554C',
        tabBarActiveBackgroundColor: '#E0F1E5',
        tabBarInactiveTintColor: c.muted,
        tabBarHideOnKeyboard: true,
        tabBarStyle: {
          backgroundColor: c.surface,
          borderTopColor: c.line,
          ...(width < 800
            ? {
                height: Math.max(72, 52 + 18 * fontScale) + insets.bottom,
                paddingTop: 8,
                borderTopWidth: 0,
                borderRadius: 24,
                marginHorizontal: 12,
                marginBottom: 4,
                elevation: 4,
              }
            : { width: 200 }),
        },
        tabBarLabelStyle: { fontFamily: fonts.bold, fontSize: 12 },
        tabBarIcon: ({ color, size, focused }) => (
          <View
            style={{
              borderRadius: 20,
              paddingHorizontal: 12,
              paddingVertical: 3,
              backgroundColor: focused ? '#B7EF70' : 'transparent',
            }}
          >
            <Icon name={icons[route.name]} color={color} size={size} />
          </View>
        ),
      })}
    >
      <Tabs.Screen name="Explore" component={ExploreScreen} />
      <Tabs.Screen name="Orders" component={OrdersScreen} />
      <Tabs.Screen name="Sell" component={SellScreen} />
      <Tabs.Screen name="Profile" component={ProfileScreen} />
    </Tabs.Navigator>
  );
}
function Application() {
  const navigation = useNavigationContainerRef<RootRoutes>();
  const { state, ready, storageError, retrySave, mode, signedIn, signOut } = useStore();
  const c = usePalette();
  const dark = useColorScheme() === 'dark';
  const [loaded, fontError] = useFonts({
    NunitoSans_400Regular,
    NunitoSans_700Bold,
    NunitoSans_800ExtraBold,
  });
  if (!ready || (!loaded && !fontError))
    return (
      <SafeAreaView
        style={{
          flex: 1,
          backgroundColor: c.background,
          justifyContent: 'center',
          alignItems: 'center',
        }}
      >
        <ActivityIndicator color={c.primary} accessibilityLabel="Loading HostelBite" />
      </SafeAreaView>
    );
  return (
    <SafeAreaView
      edges={['top', 'left', 'right']}
      style={{ flex: 1, backgroundColor: c.background }}
    >
      <StatusBar style={dark ? 'light' : 'dark'} />
      {mode === 'demo' && (
        <View style={{ backgroundColor: c.soft, paddingHorizontal: 16, paddingVertical: 6 }}>
          <Copy size={12} bold style={{ color: c.primary, textAlign: 'center' }}>
            HostelBite · LOCAL DEMO · No real transactions
          </Copy>
        </View>
      )}
      {storageError ? (
        <View style={{ padding: 12 }}>
          <Copy accessibilityRole="alert" style={{ color: c.danger }}>
            {storageError}
          </Copy>
          <Button
            title={mode === 'demo' ? 'Retry saving' : 'Retry connection'}
            kind="outline"
            onPress={retrySave}
          />
        </View>
      ) : null}
      {mode === 'live' && !signedIn ? (
        <AuthScreen />
      ) : mode === 'live' && !state.people.length ? (
        <View style={{ padding: 24, gap: 16 }}>
          <Copy>
            We couldn’t load your account. Retry the connection above, or sign out and try again.
          </Copy>
          <Button title="Sign out" kind="outline" onPress={signOut} />
        </View>
      ) : !state.onboarded ? (
        <WelcomeScreen />
      ) : (
        <CartProvider>
          <NavigationContainer
            ref={navigation}
            key={state.currentUserId}
            theme={{
              ...(dark ? DarkTheme : DefaultTheme),
              colors: {
                ...(dark ? DarkTheme.colors : DefaultTheme.colors),
                primary: c.primary,
                background: c.background,
                card: c.surface,
                text: c.ink,
                border: c.line,
              },
            }}
          >
            <NotificationBridge key={state.currentUserId} navigation={navigation} />
            <Stack.Navigator
              screenOptions={{
                headerStyle: { backgroundColor: c.background },
                headerTintColor: c.ink,
                headerTitleStyle: { fontFamily: fonts.bold },
                headerShadowVisible: false,
                contentStyle: { backgroundColor: c.background },
                animation: 'none',
              }}
            >
              <Stack.Screen name="Main" component={MainTabs} options={{ headerShown: false }} />
              <Stack.Screen
                name="Seller"
                component={SellerScreen}
                options={{ title: 'Seller profile' }}
              />
              <Stack.Screen name="Saved" component={SavedScreen} options={{ title: 'Saved' }} />
              <Stack.Screen
                name="Reports"
                component={ReportsScreen}
                options={{ title: 'Reports' }}
              />
              <Stack.Screen
                name="ModerationQueue"
                component={ModerationQueueScreen}
                options={{ title: 'Moderation queue' }}
              />
              <Stack.Screen
                name="ModerationCase"
                component={ModerationCaseScreen}
                options={{ title: 'Report details' }}
              />
              <Stack.Screen
                name="ModerationRoles"
                component={ModerationRolesScreen}
                options={{ title: 'Moderator access' }}
              />
              <Stack.Screen
                name="Account"
                component={AccountScreen}
                options={{ title: 'Account settings' }}
              />
              <Stack.Screen
                name="Inbox"
                component={InboxScreen}
                options={{ title: 'Notifications' }}
              />
              <Stack.Screen
                name="Announcements"
                component={AnnouncementsScreen}
                options={{ title: 'Hostel announcements' }}
              />
              <Stack.Screen
                name="Announcement"
                component={AnnouncementScreen}
                options={{ title: 'Announcement' }}
              />
              <Stack.Screen
                name="AdminAnnouncements"
                component={AdminAnnouncementsScreen}
                options={{ title: 'Manage announcements' }}
              />
              <Stack.Screen
                name="AdminAnalytics"
                component={AdminAnalyticsScreen}
                options={{ title: 'Marketplace analytics' }}
              />
              <Stack.Screen
                name="Product"
                component={ProductScreen}
                options={{ title: 'A little something good' }}
              />
              <Stack.Screen
                name="Support"
                component={SupportScreen}
                options={{ title: 'Order support' }}
              />
              <Stack.Screen
                name="Membership"
                component={MembershipScreen}
                options={{ title: 'Hostel membership' }}
              />
              <Stack.Screen
                name="SupportCase"
                component={SupportCaseScreen}
                options={{ title: 'Support ticket' }}
              />
              <Stack.Screen name="Cart" component={CartScreen} options={{ title: 'Your bag' }} />
              <Stack.Screen
                name="Order"
                component={OrderScreen}
                options={{ title: 'Order details' }}
              />
              <Stack.Screen
                name="EditListing"
                component={EditListingScreen}
                options={{ title: 'Your listing' }}
              />
              <Stack.Screen
                name="Admin"
                component={AdminScreen}
                options={{ title: 'Team admin' }}
              />
            </Stack.Navigator>
          </NavigationContainer>
        </CartProvider>
      )}
    </SafeAreaView>
  );
}
export default function App() {
  return (
    <SafeAreaProvider>
      <StoreProvider>
        <RecoveryBoundary>
          <Application />
        </RecoveryBoundary>
      </StoreProvider>
    </SafeAreaProvider>
  );
}
