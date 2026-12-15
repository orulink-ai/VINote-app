import { Text } from './AppText'
import React, { createContext, useContext, useEffect, useRef } from 'react'
import { Animated, Easing, Pressable, View } from 'react-native'
import { colors, styles } from '../design-system/theme'
import { useReducedMotion } from '../design-system/motion'
import { WorkspaceIcon } from './WorkspaceIcon'

// Root supplies this only to top-level content pages; subpages retain Back.
export const MainAccountActionContext = createContext<(() => void) | undefined>(undefined)

export function ScreenHeader({ title, onBack, backLabel = '返回', right, titleLines = 1, disabled = false }: { title: string; onBack?: () => void; backLabel?: string; right?: React.ReactNode; titleLines?: number; disabled?: boolean }) {
  const onAccount = useContext(MainAccountActionContext)
  const reduced = useReducedMotion(), reveal = useRef(new Animated.Value(1)).current
  useEffect(() => {
    if (reduced) { reveal.setValue(1); return }
    reveal.setValue(0)
    const animation = Animated.timing(reveal, { toValue: 1, duration: 180, easing: Easing.bezier(0.16, 1, 0.3, 1), useNativeDriver: true })
    animation.start(); return () => animation.stop()
  }, [title, reduced, reveal])
  return <View style={{ minHeight: onBack ? 56 : 70, paddingHorizontal: onBack ? 12 : 18, paddingVertical: 6, flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.canvas }}>
    {onBack && <Pressable disabled={disabled} accessibilityRole="button" accessibilityLabel={backLabel} onPress={onBack} style={({ pressed }) => ({ minHeight: 40, minWidth: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? colors.surfaceHover : colors.card, borderWidth: 1, borderColor: colors.line })}><View style={{ width: 9, height: 9, borderLeftWidth: 2, borderBottomWidth: 2, borderColor: colors.ink, transform: [{ rotate: '45deg' }, { translateX: 1.5 }] }} /></Pressable>}
    <Animated.View style={{ flex: 1, gap: 3, opacity: reveal, transform: [{ translateY: reduced ? 0 : reveal.interpolate({ inputRange: [0, 1], outputRange: [4, 0] }) }] }}>
      <Text numberOfLines={titleLines} style={[styles.noteTitle, { fontSize: onBack ? 17 : 28, lineHeight: onBack ? 24 : 36, fontWeight: onBack ? '600' : '700', letterSpacing: onBack ? -0.2 : -0.7 }]}>{title}</Text>
    </Animated.View>{right}
    {!onBack && onAccount && <Pressable accessibilityRole="button" accessibilityLabel="账号与设置" onPress={onAccount} style={({ pressed }) => ({ height: 40, borderRadius: 20, paddingHorizontal: 13, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? colors.surfaceHover : colors.card, borderWidth: 1, borderColor: colors.line, shadowColor: '#171614', shadowOpacity: 0.04, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 1 })}><WorkspaceIcon name="account" color={colors.ink} /><Text style={[styles.subtitle, { color: colors.ink, fontWeight: '500' }]}>我的</Text></Pressable>}
  </View>
}
