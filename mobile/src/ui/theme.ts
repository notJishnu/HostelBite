import { useColorScheme } from 'react-native';
export const light = {
  background: '#F4F4F6',
  surface: '#FFFFFF',
  ink: '#20252B',
  muted: '#626770',
  primary: '#07554C',
  onPrimary: '#FFFFFF',
  soft: '#E0F1E5',
  line: '#D9DBE0',
  green: '#23634B',
  greenSoft: '#E5F1E9',
  danger: '#B3261E',
  yellow: '#FFF0BC',
  input: '#EDEEF1',
};
export const dark: typeof light = {
  background: '#15171B',
  surface: '#24272D',
  ink: '#F1F2F5',
  muted: '#B8BBC4',
  primary: '#B7EF70',
  onPrimary: '#12352D',
  soft: '#303A35',
  line: '#464A52',
  green: '#A4D8B8',
  greenSoft: '#30363A',
  danger: '#FFB4AB',
  yellow: '#493F23',
  input: '#30333A',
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
