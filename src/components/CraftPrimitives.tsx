import React, { useEffect, useRef, useState } from 'react'
import { Animated, LayoutAnimation, Platform, Pressable, UIManager, View } from 'react-native'
import { Text } from './AppText'
import { colors, fontFamily } from '../design-system/theme'
import { useReducedMotion } from '../design-system/motion'

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  try {
    UIManager.setLayoutAnimationEnabledExperimental(true)
  } catch {
    // Fabric / New Architecture handles LayoutAnimation natively.
  }
}

export interface InlineAccordionOption<T extends string> {
  value: T
  label: string
  description?: string
}

/**
 * @dev_ya-inspired inline accordion row for React Native:
 * - Warm-beige press/active row highlight
 * - Smooth inline expansion inside the card
 * - Pale-blue active selection pill + blue checkmark
 */
export function InlineAccordionRow<T extends string>({
  iconLabel,
  label,
  valueLabel,
  value,
  options,
  onChange,
  defaultOpen = false,
  disabled = false,
}: {
  iconLabel?: string
  label: string
  valueLabel?: string
  value: T
  options: InlineAccordionOption<T>[]
  onChange: (next: T) => void
  defaultOpen?: boolean
  disabled?: boolean
}) {
  const [open, setOpen] = useState(defaultOpen)
  const reduced = useReducedMotion()
  const chevron = useRef(new Animated.Value(defaultOpen ? 1 : 0)).current

  useEffect(() => {
    if (reduced) {
      chevron.setValue(open ? 1 : 0)
      return
    }
    const anim = Animated.spring(chevron, {
      toValue: open ? 1 : 0,
      stiffness: 360,
      damping: 28,
      useNativeDriver: true,
    })
    anim.start()
    return () => anim.stop()
  }, [open, reduced, chevron])

  const activeOption = options.find(o => o.value === value)
  const toggle = () => {
    if (disabled) return
    if (!reduced) {
      LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut)
    }
    setOpen(prev => !prev)
  }

  return (
    <View style={{ paddingVertical: 2 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open, disabled }}
        disabled={disabled}
        onPress={toggle}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
          paddingHorizontal: 10,
          paddingVertical: 11,
          borderRadius: 14,
          backgroundColor: open || pressed ? colors.surfaceHover : 'transparent',
          opacity: disabled ? 0.55 : 1,
        })}
      >
        {iconLabel ? (
          <View
            style={{
              width: 32,
              height: 32,
              borderRadius: 10,
              backgroundColor: colors.surfaceHover,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Text style={{ fontSize: 13, fontFamily, fontWeight: '600', color: colors.ink }}>{iconLabel}</Text>
          </View>
        ) : null}
        <Text style={{ flex: 1, fontSize: 15, fontFamily, fontWeight: '500', color: colors.ink }}>{label}</Text>
        <Text style={{ fontSize: 13, fontFamily, color: colors.muted }}>{valueLabel ?? activeOption?.label ?? value}</Text>
        <Animated.Text
          style={{
            fontSize: 14,
            color: colors.subtle,
            transform: [
              {
                rotate: chevron.interpolate({
                  inputRange: [0, 1],
                  outputRange: ['0deg', '90deg'],
                }),
              },
            ],
          }}
        >
          ›
        </Animated.Text>
      </Pressable>

      {open ? (
        <View style={{ paddingLeft: iconLabel ? 46 : 12, paddingRight: 8, paddingTop: 4, paddingBottom: 4, gap: 4 }}>
          {options.map(option => {
            const selected = option.value === value
            return (
              <Pressable
                key={option.value}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                onPress={() => {
                  onChange(option.value)
                  if (!reduced) {
                    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut)
                  }
                  setOpen(false)
                }}
                style={({ pressed }) => ({
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  paddingHorizontal: 12,
                  paddingVertical: 10,
                  borderRadius: 12,
                  backgroundColor: selected
                    ? colors.primarySoft
                    : pressed
                      ? colors.surfaceHover
                      : 'transparent',
                })}
              >
                <View style={{ flex: 1, gap: 2 }}>
                  <Text
                    style={{
                      fontSize: 14,
                      fontFamily,
                      fontWeight: selected ? '600' : '400',
                      color: colors.ink,
                    }}
                  >
                    {option.label}
                  </Text>
                  {option.description ? (
                    <Text style={{ fontSize: 12, fontFamily, color: colors.muted }}>{option.description}</Text>
                  ) : null}
                </View>
                {selected ? (
                  <Text style={{ fontSize: 15, fontWeight: '700', color: colors.primary }}>✓</Text>
                ) : null}
              </Pressable>
            )
          })}
        </View>
      ) : null}
    </View>
  )
}

export interface SlidingPillOption<T extends string> {
  value: T
  label: string
}

/**
 * Spring-gliding segmented pill control for React Native.
 */
export function SlidingPillTabs<T extends string>({
  options,
  value,
  onChange,
}: {
  options: SlidingPillOption<T>[]
  value: T
  onChange: (next: T) => void
}) {
  const reduced = useReducedMotion()
  const [containerWidth, setContainerWidth] = useState(0)
  const activeIndex = Math.max(0, options.findIndex(o => o.value === value))
  const translateX = useRef(new Animated.Value(0)).current
  const itemWidth = containerWidth > 8 ? (containerWidth - 8) / Math.max(1, options.length) : 0

  useEffect(() => {
    if (!itemWidth) return
    const target = activeIndex * itemWidth
    if (reduced) {
      translateX.setValue(target)
      return
    }
    const anim = Animated.spring(translateX, {
      toValue: target,
      stiffness: 420,
      damping: 32,
      useNativeDriver: true,
    })
    anim.start()
    return () => anim.stop()
  }, [activeIndex, itemWidth, reduced, translateX])

  return (
    <View
      accessibilityRole="tablist"
      onLayout={e => setContainerWidth(e.nativeEvent.layout.width)}
      style={{
        flexDirection: 'row',
        backgroundColor: colors.surfaceHover,
        borderRadius: 14,
        padding: 4,
        borderWidth: 1,
        borderColor: colors.line,
        position: 'relative',
      }}
    >
      {itemWidth > 0 ? (
        <Animated.View
          pointerEvents="none"
          style={{
            position: 'absolute',
            top: 4,
            bottom: 4,
            left: 4,
            width: itemWidth,
            borderRadius: 11,
            backgroundColor: colors.card,
            shadowColor: '#171614',
            shadowOpacity: 0.08,
            shadowRadius: 6,
            shadowOffset: { width: 0, height: 2 },
            elevation: 2,
            transform: [{ translateX }],
          }}
        />
      ) : null}
      {options.map(option => {
        const active = option.value === value
        return (
          <Pressable
            key={option.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(option.value)}
            style={{
              flex: 1,
              minHeight: 34,
              alignItems: 'center',
              justifyContent: 'center',
              zIndex: 1,
            }}
          >
            <Text
              style={{
                fontSize: 13,
                fontFamily,
                fontWeight: active ? '600' : '400',
                color: active ? colors.ink : colors.muted,
              }}
            >
              {option.label}
            </Text>
          </Pressable>
        )
      })}
    </View>
  )
}

/**
 * Connected 4-node progress track for React Native meeting processing.
 */
export function StepProgressTrack({
  steps,
  activeIndex,
  failed = false,
}: {
  steps: string[]
  activeIndex: number
  failed?: boolean
}) {
  const clamped = Math.max(0, Math.min(steps.length - 1, activeIndex))
  const ratio = steps.length > 1 ? clamped / (steps.length - 1) : 1
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 10 }}>
        <View style={{ position: 'absolute', left: 20, right: 20, height: 2, backgroundColor: colors.line, borderRadius: 1 }} />
        <View
          style={{
            position: 'absolute',
            left: 20,
            width: `${Math.round(ratio * 88)}%`,
            height: 2,
            backgroundColor: failed ? colors.danger : colors.primary,
            borderRadius: 1,
          }}
        />
        {steps.map((step, idx) => {
          const done = idx < clamped
          const active = idx === clamped
          return (
            <View
              key={step}
              style={{
                width: 22,
                height: 22,
                borderRadius: 11,
                alignItems: 'center',
                justifyContent: 'center',
                borderWidth: 1.5,
                borderColor: done || active ? (failed && active ? colors.danger : colors.primary) : colors.line,
                backgroundColor: done
                  ? colors.primary
                  : active && failed
                    ? colors.danger
                    : colors.card,
              }}
            >
              <Text
                style={{
                  fontSize: 10,
                  fontWeight: '700',
                  color: done || (active && failed) ? colors.onPrimary : active ? colors.primary : colors.subtle,
                }}
              >
                {done ? '✓' : String(idx + 1)}
              </Text>
            </View>
          )
        })}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        {steps.map((step, idx) => (
          <Text
            key={step}
            numberOfLines={1}
            style={{
              flex: 1,
              textAlign: 'center',
              fontSize: 11,
              fontFamily,
              fontWeight: idx === clamped ? '600' : '400',
              color: idx === clamped ? (failed ? colors.danger : colors.ink) : colors.muted,
            }}
          >
            {step}
          </Text>
        ))}
      </View>
    </View>
  )
}

/**
 * Auto-collapsing completed task group for React Native.
 */
export function CollapsibleDoneGroup({
  title = '已完成',
  count,
  defaultOpen = false,
  children,
}: {
  title?: string
  count: number
  defaultOpen?: boolean
  children: React.ReactNode
}) {
  const [open, setOpen] = useState(defaultOpen)
  const reduced = useReducedMotion()
  if (count <= 0) return null
  return (
    <View
      style={{
        backgroundColor: colors.card,
        borderRadius: 18,
        borderWidth: 1,
        borderColor: colors.line,
        overflow: 'hidden',
      }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => {
          if (!reduced) LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut)
          setOpen(v => !v)
        }}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingHorizontal: 16,
          paddingVertical: 13,
          backgroundColor: pressed ? colors.surfaceHover : 'transparent',
        })}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Text style={{ fontSize: 13, fontFamily, fontWeight: '600', color: colors.muted }}>{title}</Text>
          <View style={{ backgroundColor: colors.surfaceHover, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 2 }}>
            <Text style={{ fontSize: 11, fontFamily, fontWeight: '600', color: colors.ink, fontVariant: ['tabular-nums'] }}>
              {count}
            </Text>
          </View>
        </View>
        <Text style={{ fontSize: 13, color: colors.subtle }}>{open ? '收起' : '展开'}</Text>
      </Pressable>
      {open ? (
        <View style={{ borderTopWidth: 1, borderColor: colors.line, padding: 12, gap: 10 }}>
          {children}
        </View>
      ) : null}
    </View>
  )
}
