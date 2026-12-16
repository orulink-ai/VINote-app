import { useEffect, useSyncExternalStore } from 'react'
import Storage from '@react-native-async-storage/async-storage'
import { Appearance, Platform, StyleSheet } from 'react-native'

export const fontFamily = Platform.OS === 'ios' ? 'NotoSansSC-Regular' : 'VINoteSans'

// Apple Voice Memos × Feishu Minutes palette: crisp pure white canvas + Feishu Blue + Apple Red record ring.
export const colors = {
  ink: '#1F2329',
  muted: '#646A73',
  subtle: '#8F959E',
  line: 'rgba(31, 35, 41, 0.08)',
  canvas: '#FFFFFF',
  canvasSoft: '#F5F6F8',
  card: '#FFFFFF',
  surfaceHover: '#F0F2F5',
  primary: '#3370FF',
  onPrimary: '#FFFFFF',
  primarySoft: '#EEF3FF',
  accent: '#3370FF',
  accentSoft: '#EEF3FF',
  danger: '#FF3B30',
  dangerSoft: '#FFF1F0',
  success: '#00B42A',
  successSoft: '#E8FFEA',
  navigationAccent: '#3370FF',
  glassSurface: 'rgba(255, 255, 255, 0.96)',
  glassBorder: 'rgba(31, 35, 41, 0.08)',
  isDark: false,
}

const makeStyles = () => StyleSheet.create({
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.canvas },
  screen: { flex: 1, backgroundColor: colors.canvas },
  content: { paddingHorizontal: 18, paddingTop: 10, paddingBottom: 32, gap: 14 },
  loginContent: { flexGrow: 1, paddingTop: 42, paddingBottom: 36 },
  eyebrow: { color: colors.subtle, fontFamily, fontSize: 12, fontWeight: '600', letterSpacing: 0.1 },
  title: { color: colors.ink, fontFamily, fontSize: 24, lineHeight: 31, fontWeight: '700', letterSpacing: -0.5 },
  subtitle: { color: colors.muted, fontFamily, fontSize: 13, lineHeight: 19 },
  label: { color: colors.ink, fontFamily, fontSize: 13, fontWeight: '500', marginBottom: 6 },
  input: { minHeight: 44, backgroundColor: colors.canvasSoft, borderColor: 'transparent', borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, color: colors.ink, fontFamily, fontSize: 14 },
  inputFocused: { borderColor: colors.primary, borderWidth: 1, backgroundColor: colors.card },
  button: { minHeight: 48, backgroundColor: colors.primary, borderRadius: 12, paddingHorizontal: 18, paddingVertical: 12, alignItems: 'center', justifyContent: 'center' },
  buttonText: { color: colors.onPrimary, fontFamily, fontSize: 15, lineHeight: 21, fontWeight: '600' },
  secondaryButton: { minHeight: 44, backgroundColor: colors.canvasSoft, borderWidth: 0, borderColor: colors.line, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10, alignItems: 'center', justifyContent: 'center' },
  secondaryButtonText: { color: colors.ink, fontFamily, fontSize: 14, lineHeight: 20, fontWeight: '500', textAlign: 'center' },
  textButton: { minHeight: 40, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center' },
  textButtonText: { color: colors.primary, fontFamily, fontSize: 14, lineHeight: 20, fontWeight: '500' },
  card: { backgroundColor: colors.card, borderRadius: 16, padding: 16, borderWidth: 1, borderColor: colors.line, gap: 12 },
  listRow: { backgroundColor: colors.card, borderWidth: 0, borderColor: colors.line, borderRadius: 14, paddingHorizontal: 16, paddingVertical: 14, gap: 8 },
  emptyState: { paddingVertical: 36, gap: 10 },
  pageTitle: { color: colors.ink, fontFamily, fontSize: 28, lineHeight: 34, fontWeight: '700', letterSpacing: -0.6 },
  noteTitle: { color: colors.ink, fontFamily, fontSize: 15.5, lineHeight: 21.5, fontWeight: '600' },
  noteBody: { color: colors.ink, fontFamily, fontSize: 14.5, lineHeight: 23 },
  link: { color: colors.primary, fontFamily, fontSize: 14, lineHeight: 20, fontWeight: '500' },
  sectionTitle: { color: colors.ink, fontFamily, fontSize: 18, fontWeight: '600', letterSpacing: -0.3 },
  timer: { color: colors.ink, fontFamily, fontSize: 54, lineHeight: 66, fontWeight: '500', fontVariant: ['tabular-nums'], letterSpacing: -2 },
})

export let styles = makeStyles()
export type AppearanceMode = 'system' | 'light' | 'dark'
const light = { ...colors }
let mode: AppearanceMode = 'system'
let revision = 0
const listeners = new Set<() => void>()
function applyAppearance() {
  const dark = mode === 'dark' || (mode === 'system' && Appearance.getColorScheme() === 'dark')
  Object.assign(colors, dark ? {
    ink: '#F5F6F8',
    muted: '#A6ABB3',
    subtle: '#6E747F',
    line: 'rgba(255, 255, 255, 0.09)',
    canvas: '#000000',
    canvasSoft: '#15161B',
    card: '#1C1D22',
    surfaceHover: '#24262E',
    primary: '#4D82FF',
    onPrimary: '#FFFFFF',
    primarySoft: 'rgba(77, 130, 255, 0.16)',
    accent: '#4D82FF',
    accentSoft: 'rgba(77, 130, 255, 0.16)',
    danger: '#FF453A',
    dangerSoft: 'rgba(255, 69, 58, 0.16)',
    success: '#30D158',
    successSoft: 'rgba(48, 209, 88, 0.16)',
    navigationAccent: '#4D82FF',
    glassSurface: 'rgba(20, 21, 26, 0.96)',
    glassBorder: 'rgba(255, 255, 255, 0.09)',
    isDark: true,
  } : light)
  styles = makeStyles(); revision++; listeners.forEach(listener => listener())
}
export function getAppearanceMode() { return mode }
export async function setAppearanceMode(next: AppearanceMode) {
  await Storage.setItem('vinote:appearance', next)
  mode = next; applyAppearance()
}
export function useAppAppearance() {
  useSyncExternalStore(listener => { listeners.add(listener); return () => { listeners.delete(listener) } }, () => revision)
  useEffect(() => {
    let active = true
    void Storage.getItem('vinote:appearance').then(value => { if (!active) return; if (value === 'light' || value === 'dark' || value === 'system') mode = value; applyAppearance() }).catch(() => {})
    const subscription = Appearance.addChangeListener(() => { if (mode === 'system') applyAppearance() })
    return () => { active = false; subscription.remove() }
  }, [])
  return mode === 'dark' || (mode === 'system' && Appearance.getColorScheme() === 'dark')
}
