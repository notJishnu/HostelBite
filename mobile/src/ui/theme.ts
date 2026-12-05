import { useColorScheme } from 'react-native';
export const light = {
  background: '#FFF9F2',
  surface: '#FFFFFF',
  ink: '#30271F',
  muted: '#746458',
  primary: '#B63D16',
  onPrimary: '#FFFFFF',
  soft: '#FFE9DC',
  line: '#D9CABE',
  green: '#23634B',
  greenSoft: '#E5F1E9',
  danger: '#B3261E',
  yellow: '#FFF0BC',
  input: '#F4EDE5',
};
export const dark: typeof light = {
  background: '#1D1916',
  surface: '#2A2420',
  ink: '#FFF4E9',
  muted: '#C9B8A9',
  primary: '#FFB493',
  onPrimary: '#43200F',
  soft: '#512C1E',
  line: '#6F5E51',
  green: '#A4D8B8',
  greenSoft: '#233C2E',
  danger: '#FFB4AB',
  yellow: '#493F23',
  input: '#372F29',
};
export function usePalette() {
  return useColorScheme() === 'dark' ? dark : light;
}
export const fonts = {
  regular: 'NunitoSans_400Regular',
  bold: 'NunitoSans_700Bold',
  heavy: 'NunitoSans_800ExtraBold',
};
// Shared native dimensions; text remains scalable with the system font setting.
export const design = {
  space: { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, section: 32 },
  radius: { control: 12, card: 16, sheet: 24 },
  type: { caption: 13, label: 14, body: 16, section: 22, title: 28, display: 32 },
  target: 48,
  readingWidth: 680,
} as const;
