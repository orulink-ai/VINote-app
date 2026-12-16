import React, { useCallback } from 'react'
import { ScrollView, View } from 'react-native'
import { ScreenHeader } from '../components/ScreenHeader'
import { CloudModelPicker } from '../components/CloudModelPicker'
import { Text } from '../components/AppText'
import { colors, styles } from '../design-system/theme'

export function ModelSettingsScreen({ onBack }: { onBack: () => void }) {
  const ready = useCallback(() => {}, [])
  return (
    <View style={[styles.screen, { backgroundColor: colors.canvasSoft }]}>
      <ScreenHeader title="默认模型" onBack={onBack} backLabel="返回我的" />
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }}>
        <View style={{ backgroundColor: colors.card, borderRadius: 16, padding: 16 }}>
          <CloudModelPicker disabled={false} onReady={ready} defaultExpanded />
        </View>
        <Text style={{ fontSize: 12, lineHeight: 18, color: colors.subtle, paddingHorizontal: 6 }}>
          绿点表示云端服务当前可用，红点表示服务异常已自动禁止选择；生成纪要或失败重试时也可随时切换。
        </Text>
      </ScrollView>
    </View>
  )
}
