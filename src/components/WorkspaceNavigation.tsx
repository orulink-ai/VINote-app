import { Text } from './AppText'
import React, { useEffect, useRef, useState } from 'react'
import { Animated, Pressable, View } from 'react-native'
import { colors, fontFamily } from '../design-system/theme'
import { WorkspaceIcon } from './WorkspaceIcon'
import { useReducedMotion } from '../design-system/motion'

const ITEMS = [
  { label: '会议', icon: 'record', destination: 'meetings' },
  { label: '笔记', icon: 'content', destination: 'notes' },
] as const

/**
 * High-contrast obsidian floating glass dock (@benjitaylor / @motiondotdev)
 * paired with the single elevated Record FAB (zero duplicate record CTAs on home).
 */
export function WorkspaceNavigation({
  selected,
  onNavigate,
  onRecord,
}: {
  selected: 'meetings' | 'notes'
  onNavigate: (destination: 'meetings' | 'notes') => void
  onRecord?: () => void
}) {
  const reduced = useReducedMotion()
  const [pillWidth, setPillWidth] = useState(0)
  const activeIndex = selected === 'notes' ? 1 : 0
  const blobX = useRef(new Animated.Value(0)).current
  const itemWidth = pillWidth > 12 ? (pillWidth - 12) / ITEMS.length : 0

  useEffect(() => {
    if (!itemWidth) return
    const target = activeIndex * itemWidth
    if (reduced) {
      blobX.setValue(target)
      return
    }
    const anim = Animated.spring(blobX, {
      toValue: target,
      stiffness: 440,
      damping: 32,
      useNativeDriver: true,
    })
    anim.start()
    return () => anim.stop()
  }, [activeIndex, itemWidth, reduced, blobX])

  return (
    <View
      pointerEvents="box-none"
      style={{
        position: 'absolute',
        left: 20,
        right: 20,
        bottom: 16,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 12,
      }}
    >
      <View
        accessibilityRole="tablist"
        onLayout={e => setPillWidth(e.nativeEvent.layout.width)}
        style={{
          flex: 1,
          maxWidth: 256,
          height: 58,
          borderRadius: 29,
          padding: 6,
          flexDirection: 'row',
          alignItems: 'center',
          backgroundColor: 'rgba(20, 22, 28, 0.93)',
          borderWidth: 1,
          borderColor: 'rgba(255, 255, 255, 0.12)',
          shadowColor: '#0A0D14',
          shadowOpacity: 0.24,
          shadowRadius: 18,
          shadowOffset: { width: 0, height: 8 },
          elevation: 8,
          position: 'relative',
        }}
      >
        {itemWidth > 0 ? (
          <Animated.View
            pointerEvents="none"
            style={{
              position: 'absolute',
              top: 6,
              bottom: 6,
              left: 6,
              width: itemWidth,
              borderRadius: 23,
              backgroundColor: 'rgba(255, 255, 255, 0.16)',
              transform: [{ translateX: blobX }],
            }}
          />
        ) : null}
        {ITEMS.map(item => {
          const active = selected === item.destination
          return (
            <Pressable
              key={item.label}
              accessibilityRole="tab"
              accessibilityLabel={item.label}
              accessibilityState={{ selected: active }}
              onPress={() => onNavigate(item.destination)}
              style={({ pressed }) => ({
                flex: 1,
                height: 46,
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
                borderRadius: 23,
                opacity: pressed ? 0.78 : 1,
                zIndex: 1,
              })}
            >
              <WorkspaceIcon name={item.icon} color={active ? '#FFFFFF' : 'rgba(255, 255, 255, 0.56)'} />
              <Text
                style={{
                  fontSize: 13,
                  fontFamily,
                  lineHeight: 18,
                  color: active ? '#FFFFFF' : 'rgba(255, 255, 255, 0.56)',
                  fontWeight: active ? '600' : '500',
                }}
              >
                {item.label}
              </Text>
            </Pressable>
          )
        })}
      </View>

      {onRecord ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="录制会议"
          onPress={onRecord}
          style={({ pressed }) => ({
            width: 58,
            height: 58,
            borderRadius: 29,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: colors.primary,
            borderWidth: 1,
            borderColor: 'rgba(255, 255, 255, 0.22)',
            shadowColor: colors.primary,
            shadowOpacity: 0.38,
            shadowRadius: 14,
            shadowOffset: { width: 0, height: 6 },
            elevation: 8,
            transform: [{ scale: pressed ? 0.93 : 1 }],
          })}
        >
          <WorkspaceIcon name="microphone" color={colors.onPrimary} />
        </Pressable>
      ) : null}
    </View>
  )
}
