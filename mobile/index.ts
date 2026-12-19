import { registerRootComponent } from 'expo';
import Constants from 'expo-constants';
import './src/services/crashReporting';

const Root =
  Constants.expoConfig?.extra?.nativeCrashTest === true
    ? require('./src/screens/NativeCrashTest').default
    : require('./App').default;

// registerRootComponent calls AppRegistry.registerComponent('main', () => App);
// It also ensures that whether you load the app in Expo Go or in a native build,
// the environment is set up appropriately
registerRootComponent(Root);
