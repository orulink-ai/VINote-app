import { useEffect, useSyncExternalStore } from 'react'
import Storage from '@react-native-async-storage/async-storage'
import { Appearance, Platform, StyleSheet } from 'react-native'

export const fontFamily = Platform.OS === 'ios' ? 'NotoSansSC-Regular' : 'VINoteSans'

// Unified VINote Calm Editorial palette (warm paper canvas + espresso ink + subtle hairlines).
export const colors = {
  ink: '#1C1917', muted: '#78716C', subtle: '#A8A29E', line: '#EAE7E1',
  canvas: '#FCFBF9', card: '#FFFFFF', surfaceHover: '#F5F3EE',
  primary: '#1C1917', onPrimary: '#FCFBF9', primarySoft: '#F5F3EE',
  danger: '#E11D48', dangerSoft: '#FFF1F2', success: '#10B981', successSoft: '#ECFDF5',
  navigationAccent: '#1C1917',
  glassSurface: 'rgba(252, 251, 249, 0.92)',
  glassBorder: 'rgba(234, 231, 225, 0.95)',
}

const makeStyles = () => StyleSheet.create({
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.canvas },
  screen: { flex: 1, backgroundColor: colors.canvas },
  content: { paddingHorizontal: 18, paddingTop: 14, paddingBottom: 104, gap: 14 },
  loginContent: { flexGrow: 1, paddingTop: 42, paddingBottom: 36 },
  eyebrow: { color: colors.muted, fontFamily, fontSize: 11, fontWeight: '500', letterSpacing: 0.2 },
  title: { color: colors.ink, fontFamily, fontSize: 23, lineHeight: 31, fontWeight: '600', letterSpacing: -0.4 },
  subtitle: { color: colors.muted, fontFamily, fontSize: 13, lineHeight: 20 },
  label: { color: colors.ink, fontFamily, fontSize: 13, fontWeight: '500', marginBottom: 8 },
  input: { minHeight: 48, backgroundColor: colors.card, borderColor: colors.line, borderWidth: 1, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 10, color: colors.ink, fontFamily, fontSize: 14 },
  inputFocused: { borderColor: colors.primary, borderWidth: 1, backgroundColor: colors.primarySoft },
  button: { minHeight: 48, backgroundColor: colors.primary, borderRadius: 16, paddingHorizontal: 16, paddingVertical: 12, alignItems: 'center', justifyContent: 'center', shadowColor: '#2563EB', shadowOpacity: 0.16, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 2 },
  buttonText: { color: colors.onPrimary, fontFamily, fontSize: 14, lineHeight: 21, fontWeight: '600' },
  secondaryButton: { minHeight: 48, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 12, alignItems: 'center', justifyContent: 'center', shadowColor: '#171614', shadowOpacity: 0.03, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 1 },
  secondaryButtonText: { color: colors.ink, fontFamily, fontSize: 14, lineHeight: 22, fontWeight: '500', textAlign: 'center' },
  textButton: { minHeight: 44, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center' },
  textButtonText: { color: colors.ink, fontFamily, fontSize: 14, lineHeight: 22, fontWeight: '500' },
  card: { backgroundColor: colors.card, shadowColor: '#171614', shadowOpacity: 0.045, shadowRadius: 12, shadowOffset: { width: 0, height: 3 }, elevation: 2, borderRadius: 20, padding: 16, borderWidth: 1, borderColor: colors.line, gap: 12 },
  listRow: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 15, gap: 10 },
  emptyState: { paddingVertical: 36, gap: 10 },
  pageTitle: { color: colors.ink, fontFamily, fontSize: 23, lineHeight: 31, fontWeight: '600' },
  noteTitle: { color: colors.ink, fontFamily, fontSize: 14, lineHeight: 21, fontWeight: '600' },
  noteBody: { color: colors.ink, fontFamily, fontSize: 14, lineHeight: 24 },
  link: { color: colors.ink, fontFamily, fontSize: 14, lineHeight: 22, fontWeight: '500' },
  sectionTitle: { color: colors.ink, fontFamily, fontSize: 19, fontWeight: '600', letterSpacing: -0.3 },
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
  Object.assign(colors, dark ? { ink: '#F5F5F4', muted: '#9A9895', subtle: '#666563', line: '#262932', canvas: '#16181D', card: '#1D2027', surfaceHover: '#252932', primary: '#F5F5F4', onPrimary: '#111216', primarySoft: '#252932', danger: '#FB7185', dangerSoft: '#3B1820', success: '#34D399', successSoft: '#133022', navigationAccent: '#F5F5F4', glassSurface: 'rgba(22, 24, 29, 0.92)', glassBorder: 'rgba(44, 48, 58, 0.92)' } : light)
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
