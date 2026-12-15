import React from 'react'
import { Pressable, ScrollView, View } from 'react-native'
import { ScreenHeader } from '../components/ScreenHeader'
import { Text } from '../components/AppText'
import { colors, styles } from '../design-system/theme'

export function SettingsScreen({
  onBack,
  onAppearance,
  onModels,
  onData,
  onConnections,
}: {
  onBack: () => void
  onAppearance: () => void
  onModels: () => void
  onData: () => void
  onConnections: () => void
}) {
  const rows = [
    { title: '转写与总结', detail: '模型与识别引擎', action: onModels },
    { title: '飞书', detail: '文档发布与通知', action: onConnections },
    { title: '外观', detail: '暖白纸感、暗夜旗舰或跟随系统', action: onAppearance },
    { title: '存储', detail: '本机空间与回收站', action: onData },
  ]

  return (
    <View style={styles.screen}>
      <ScreenHeader title="设置" onBack={onBack} backLabel="返回账号" />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={[styles.card, { padding: 8, gap: 2 }]}>
          {rows.map((row, index) => (
            <React.Fragment key={row.title}>
              {index > 0 && <View style={{ height: 1, backgroundColor: colors.line, marginHorizontal: 12 }} />}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={row.title}
                onPress={row.action}
                style={({ pressed }) => ({
                  minHeight: 56,
                  paddingHorizontal: 12,
                  paddingVertical: 10,
                  borderRadius: 12,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 12,
                  backgroundColor: pressed ? colors.surfaceHover : 'transparent',
                })}
              >
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.noteTitle}>{row.title}</Text>
                  <Text style={[styles.subtitle, { fontSize: 12 }]}>{row.detail}</Text>
                </View>
                <Text style={{ fontSize: 16, color: colors.subtle }}>›</Text>
              </Pressable>
            </React.Fragment>
          ))}
        </View>

        <Text style={[styles.subtitle, { textAlign: 'center', fontSize: 12, paddingHorizontal: 12 }]}>
          录音默认存于本机，仅在手动生成纪要时上传转写
        </Text>
      </ScrollView>
    </View>
  )
}
