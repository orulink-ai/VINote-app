import { modelEligible, modelEligibility } from '../lib/modelEligibility'
import { modelDisplay } from '../lib/modelDisplay'
import { isMeetingFileModel } from '../lib/meetingFilePolicy'
import { Text } from './AppText'
import React, { useCallback, useEffect, useState } from 'react'
import { LayoutAnimation, Platform, Pressable, UIManager, View } from 'react-native'
import { CloudModel, loadModels, loadSelection, saveSelection } from '../lib/models'
import { styles, colors } from '../design-system/theme'

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true)
}

export function CloudModelPicker({
  disabled,
  onReady,
  llmOnly = false,
  defaultExpanded = false,
}: {
  disabled: boolean
  onReady: (ready: boolean) => void
  llmOnly?: boolean
  defaultExpanded?: boolean
}) {
  const [models, setModels] = useState<CloudModel[]>([])
  const [asr, setAsr] = useState('')
  const [llm, setLlm] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [expanded, setExpanded] = useState(defaultExpanded)

  const modelName = (id: string, kind: 'asr' | 'llm', ordinal?: number) =>
    modelDisplay(models.find(value => value.id === id && value.modelType === kind), kind, ordinal)

  const isSelectionValid = useCallback((list: CloudModel[], nextAsr: string, nextLlm: string) => {
    const llmOk = list.some(m => m.id === nextLlm && m.modelType === 'llm' && modelEligible(m))
    if (llmOnly) return llmOk
    const asrOk = list.some(m => m.id === nextAsr && m.modelType === 'asr' && modelEligible(m) && isMeetingFileModel(m))
    return asrOk && llmOk
  }, [llmOnly])

  const load = useCallback(async (forceRefresh = false) => {
    setBusy(true)
    setError('')
    onReady(false)
    try {
      const [list, selected] = await Promise.all([loadModels(forceRefresh), loadSelection()])
      setModels(list)
      setAsr(selected.asr_model)
      setLlm(selected.llm_model)
      const valid = isSelectionValid(list, selected.asr_model, selected.llm_model)
      onReady(valid)
      if (!valid || defaultExpanded) setExpanded(true)
    } catch (e) {
      setError(e instanceof Error ? e.message : '无法加载模型列表')
    } finally {
      setBusy(false)
    }
  }, [defaultExpanded, isSelectionValid, onReady])

  useEffect(() => { void load() }, [load])

  const selectModel = async (kind: 'asr' | 'llm', id: string) => {
    const nextAsr = kind === 'asr' ? id : asr
    const nextLlm = kind === 'llm' ? id : llm
    setAsr(nextAsr)
    setLlm(nextLlm)
    setError('')
    try {
      await saveSelection({ asr_model: nextAsr, llm_model: nextLlm })
      onReady(isSelectionValid(models, nextAsr, nextLlm))
    } catch (e) {
      onReady(false)
      setError(e instanceof Error ? e.message : '保存模型失败')
    }
  }

  const toggleExpand = () => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut)
    setExpanded(prev => !prev)
  }

  const currentLlmModel = models.find(m => m.id === llm && m.modelType === 'llm')
  const currentLlmUnavailable = !!llm && (!currentLlmModel || !modelEligible(currentLlmModel))
  const currentAsrModel = models.find(m => m.id === asr && m.modelType === 'asr')
  const currentAsrUnavailable = !llmOnly && !!asr && (!currentAsrModel || !modelEligible(currentAsrModel) || !isMeetingFileModel(currentAsrModel))
  const kinds: ('asr' | 'llm')[] = llmOnly ? ['llm'] : ['llm', 'asr']

  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text style={{ fontSize: 13, fontWeight: '600', color: colors.muted }}>
          {llmOnly ? '总结模型' : '处理模型'}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          {expanded && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="刷新模型列表"
              disabled={disabled || busy}
              onPress={() => void load(true)}
              style={{ paddingVertical: 4, paddingHorizontal: 6, opacity: disabled || busy ? 0.5 : 1 }}
            >
              <Text style={{ fontSize: 13, fontWeight: '500', color: colors.muted }}>{busy ? '刷新中…' : '刷新'}</Text>
            </Pressable>
          )}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={expanded ? '收起模型列表' : '更换模型'}
            disabled={disabled || busy}
            onPress={toggleExpand}
            style={{ paddingVertical: 4, paddingHorizontal: 6, opacity: disabled || busy ? 0.5 : 1 }}
          >
            <Text style={{ fontSize: 13, fontWeight: '600', color: colors.accent }}>
              {expanded ? '收起' : '切换'}
            </Text>
          </Pressable>
        </View>
      </View>

      {!expanded ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="展开选择模型"
          disabled={disabled || busy}
          onPress={toggleExpand}
          style={({ pressed }) => ({
            borderRadius: 12,
            backgroundColor: pressed ? colors.surfaceHover : colors.canvasSoft,
            paddingHorizontal: 14,
            paddingVertical: 12,
            gap: 10,
          })}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
            <Text style={{ fontSize: 13.5, color: colors.muted }}>会议纪要</Text>
            <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 6 }}>
              <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: currentLlmUnavailable ? colors.danger : colors.success }} />
              <Text numberOfLines={1} style={{ fontSize: 13.5, fontWeight: '600', color: currentLlmUnavailable ? colors.danger : colors.ink }}>
                {llm ? modelName(llm, 'llm') : '未选择'}
              </Text>
            </View>
          </View>
          {!llmOnly && (
            <>
              <View style={{ height: 0.5, backgroundColor: colors.line }} />
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                <Text style={{ fontSize: 13.5, color: colors.muted }}>语音转写</Text>
                <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 6 }}>
                  <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: currentAsrUnavailable ? colors.danger : colors.success }} />
                  <Text numberOfLines={1} style={{ fontSize: 13.5, fontWeight: '500', color: currentAsrUnavailable ? colors.danger : colors.ink }}>
                    {asr ? modelName(asr, 'asr') : '未选择'}
                  </Text>
                </View>
              </View>
            </>
          )}
        </Pressable>
      ) : (
        <View style={{ gap: 12 }}>
          {kinds.map(kind => {
            const list = models.filter(m => m.modelType === kind && (kind !== 'asr' || isMeetingFileModel(m)))
            const currentId = kind === 'asr' ? asr : llm
            return (
              <View key={kind} style={{ gap: 6 }}>
                {!llmOnly && (
                  <Text style={{ fontSize: 12, fontWeight: '500', color: colors.subtle, paddingLeft: 4 }}>
                    {kind === 'llm' ? '会议纪要模型' : '语音转写模型'}
                  </Text>
                )}
                <View style={{ borderRadius: 12, backgroundColor: colors.canvasSoft, overflow: 'hidden' }}>
                  {list.map((m, index) => {
                    const selected = currentId === m.id
                    const unavailable = !modelEligible(m)
                    const retryable = modelEligibility(m) === 'retryable'
                    return (
                      <View key={m.id}>
                        {index > 0 && <View style={{ height: 0.5, backgroundColor: colors.line, marginLeft: 14 }} />}
                        <Pressable
                          accessibilityRole="radio"
                          accessibilityState={{ checked: selected, disabled: unavailable || disabled || busy }}
                          disabled={disabled || busy || unavailable}
                          onPress={() => void selectModel(kind, m.id)}
                          style={({ pressed }) => ({
                            flexDirection: 'row',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            paddingHorizontal: 14,
                            paddingVertical: 12,
                            gap: 10,
                            backgroundColor: pressed ? colors.surfaceHover : 'transparent',
                            opacity: unavailable ? 0.5 : 1,
                          })}
                        >
                          <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                            <View
                              style={{
                                width: 8,
                                height: 8,
                                borderRadius: 4,
                                backgroundColor: unavailable ? colors.danger : retryable ? '#FF9500' : colors.success,
                              }}
                            />
                            <View style={{ flex: 1, gap: 2 }}>
                              <Text
                                numberOfLines={1}
                                style={{
                                  fontSize: 14,
                                  fontWeight: selected ? '600' : '500',
                                  color: unavailable ? colors.muted : colors.ink,
                                }}
                              >
                                {modelName(m.id, kind, index + 1)}
                              </Text>
                              {unavailable && (
                                <Text style={{ fontSize: 11.5, color: colors.danger }}>当前不可用</Text>
                              )}
                              {!unavailable && retryable && (
                                <Text style={{ fontSize: 11.5, color: '#FF9500' }}>服务波动，可尝试使用</Text>
                              )}
                            </View>
                          </View>
                          {selected && !unavailable ? (
                            <Text style={{ fontSize: 16, fontWeight: '700', color: colors.accent }}>✓</Text>
                          ) : null}
                        </Pressable>
                      </View>
                    )
                  })}
                  {!busy && !error && list.length === 0 && (
                    <Text style={[styles.subtitle, { padding: 14 }]}>暂无可用模型，请点击刷新重试。</Text>
                  )}
                </View>
              </View>
            )
          })}
        </View>
      )}
      {!!error && <Text accessibilityRole="alert" style={{ fontSize: 12.5, color: colors.danger }}>{error}</Text>}
    </View>
  )
}
