import { Text } from './AppText'
import React, { createContext, useContext, useEffect, useRef } from 'react'
import { Animated, Easing, Pressable, View } from 'react-native'
import { colors, styles } from '../design-system/theme'
import { useReducedMotion } from '../design-system/motion'
import { WorkspaceIcon } from './WorkspaceIcon'

// Root supplies this only to top-level content pages; subpages retain Back.
export const MainAccountActionContext = createContext<(() => void) | undefined>(undefined)

export function ScreenHeader({
  title,
  onBack,
  backLabel = '返回',
  right,
  titleLines = 1,
  disabled = false,
}: {
  title: string
  onBack?: () => void
  backLabel?: string
  right?: React.ReactNode
  titleLines?: number
  disabled?: boolean
}) {
  const onAccount = useContext(MainAccountActionContext)
  const reduced = useReducedMotion()
  const reveal = useRef(new Animated.Value(1)).current
  useEffect(() => {
    if (reduced) { reveal.setValue(1); return }
    reveal.setValue(0)
    const animation = Animated.timing(reveal, {
      toValue: 1,
      duration: 180,
      easing: Easing.bezier(0.16, 1, 0.3, 1),
      useNativeDriver: true,
    })
    animation.start()
    return () => animation.stop()
  }, [title, reduced, reveal])

  return (
    <View
      style={{
        minHeight: onBack ? 50 : 56,
        paddingHorizontal: onBack ? 14 : 20,
        paddingTop: onBack ? 4 : 8,
        paddingBottom: 6,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        backgroundColor: colors.canvas,
        borderBottomWidth: onBack ? 0.5 : 0,
        borderBottomColor: colors.line,
      }}
    >
      {onBack && (
        <Pressable
          disabled={disabled}
          accessibilityRole="button"
          accessibilityLabel={backLabel}
          onPress={onBack}
          style={({ pressed }) => ({
            height: 34,
            width: 34,
            borderRadius: 17,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: pressed ? colors.surfaceHover : colors.canvasSoft,
            opacity: disabled ? 0.45 : 1,
          })}
        >
          <View
            style={{
              width: 9,
              height: 9,
              borderLeftWidth: 2,
              borderBottomWidth: 2,
              borderColor: colors.primary,
              transform: [{ rotate: '45deg' }, { translateX: 1.5 }],
            }}
          />
        </Pressable>
      )}
      <Animated.View
        style={{
          flex: 1,
          opacity: reveal,
          transform: [{ translateY: reduced ? 0 : reveal.interpolate({ inputRange: [0, 1], outputRange: [3, 0] }) }],
        }}
      >
        <Text
          numberOfLines={titleLines}
          style={[
            styles.noteTitle,
            {
              fontSize: onBack ? 16.5 : 28,
              lineHeight: onBack ? 22 : 34,
              fontWeight: onBack ? '600' : '700',
              letterSpacing: onBack ? -0.2 : -0.6,
            },
          ]}
        >
          {title}
        </Text>
      </Animated.View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        {right}
        {!onBack && onAccount && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="账号与设置"
            onPress={onAccount}
            style={({ pressed }) => ({
              width: 34,
              height: 34,
              borderRadius: 17,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: pressed ? colors.surfaceHover : colors.canvasSoft,
              transform: [{ scale: pressed ? 0.92 : 1 }],
            })}
          >
            <WorkspaceIcon name="account" color={colors.ink} />
          </Pressable>
        )}
      </View>
    </View>
  )
}
