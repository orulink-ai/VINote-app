import React, { useState } from 'react'
import { Alert, ScrollView, View } from 'react-native'
import { Text } from '../components/AppText'
import { ScreenHeader } from '../components/ScreenHeader'
import { InlineAccordionRow } from '../components/CraftPrimitives'
import { colors, styles, getAppearanceMode, setAppearanceMode, type AppearanceMode } from '../design-system/theme'

export function AppearanceScreen({ onBack }: { onBack: () => void }) {
  const [mode, setMode] = useState(getAppearanceMode())
  const [busy, setBusy] = useState(false)

  const handleModeChange = async (value: AppearanceMode) => {
    setBusy(true)
    try {
      await setAppearanceMode(value)
      setMode(value)
    } catch (cause) {
      Alert.alert('设置未保存', (cause as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <View style={styles.screen}>
      <ScreenHeader title="外观" onBack={onBack} backLabel="返回" />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={[styles.card, { padding: 8, gap: 2 }]}>
          <View style={{ paddingHorizontal: 10, paddingTop: 8, paddingBottom: 6 }}>
            <Text style={[styles.noteTitle, { fontSize: 16 }]}>外观设置</Text>
            <Text style={[styles.subtitle, { marginTop: 2 }]}>点击即可就地展开切换，即时生效。</Text>
          </View>
          <View style={{ height: 1, backgroundColor: colors.line, marginHorizontal: 6 }} />
          <InlineAccordionRow
            iconLabel="A"
            label="显示主题"
            value={mode}
            defaultOpen
            disabled={busy}
            options={[
              { value: 'system', label: '跟随系统', description: '自动匹配设备浅色或深色外观' },
              { value: 'light', label: '暖白纸感', description: '温润纸感画布与克制留白' },
              { value: 'dark', label: '暗夜旗舰', description: '低眩光深空炭灰深色模式' },
            ]}
            onChange={next => void handleModeChange(next)}
          />
        </View>
        <Text style={[styles.subtitle, { paddingHorizontal: 6 }]}>
          主题仅作用于当前设备；字体大小与减少动效自动跟随系统设置。
        </Text>
      </ScrollView>
    </View>
  )
}
