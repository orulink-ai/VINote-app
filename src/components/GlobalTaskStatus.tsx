import React from 'react'
import { Pressable } from 'react-native'
import { Text } from './AppText'
import { useRecordingProgress } from '../features/recording/useRecordingProgress'
import { colors, styles } from '../design-system/theme'
export function GlobalTaskStatus({ onPress }: { onPress: () => void }) {
  const progress = useRecordingProgress()
  if (!progress?.text) return null
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`处理状态：${progress.text}`}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: 40,
        paddingHorizontal: 16,
        paddingVertical: 8,
        borderBottomWidth: 1,
        borderColor: colors.line,
        justifyContent: 'center',
        backgroundColor: pressed ? colors.primarySoft : colors.primarySoft,
        opacity: pressed ? 0.8 : 1,
      })}
    >
      <Text numberOfLines={1} accessibilityLiveRegion="polite" style={[styles.subtitle, { color: colors.primary, fontWeight: '600' }]}>
        处理中 · {progress.text} ›
      </Text>
    </Pressable>
  )
}
