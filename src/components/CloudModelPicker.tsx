import { recordedAudioUsage } from '../lib/recordedAudioPolicy'
import { modelEligible, modelEligibility } from '../lib/modelEligibility'
import { modelDisplay } from '../lib/modelDisplay'
import { isMeetingFileModel } from '../lib/meetingFilePolicy'
import { Text } from './AppText'
import React, { useCallback, useEffect, useState } from 'react'
import { Pressable, View } from 'react-native'
import { CloudModel, loadModels, loadSelection, saveSelection } from '../lib/models'
import { styles, colors } from '../design-system/theme'
import { PrimaryButton } from './PrimaryButton'

export function CloudModelPicker({ disabled, onReady }: { disabled: boolean; onReady: (ready: boolean) => void }) {
  const [models, setModels] = useState<CloudModel[]>([])
  const [asr, setAsr] = useState('')
  const [llm, setLlm] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [editing, setEditing] = useState(true)
  const modelName = (id: string, kind: 'asr' | 'llm', ordinal?: number) => modelDisplay(models.find(value => value.id === id && value.modelType === kind), kind, ordinal)
  const load = useCallback(async (forceRefresh = false) => {
    setBusy(true); setError(''); onReady(false)
    try {
      const [list, selected] = await Promise.all([loadModels(forceRefresh), loadSelection()])
      setModels(list); setAsr(selected.asr_model); setLlm(selected.llm_model)
      const valid = (['asr', 'llm'] as const).every(kind => list.some(m => m.id === (kind === 'asr' ? selected.asr_model : selected.llm_model) && m.modelType === kind && modelEligible(m) && (kind !== 'asr' || isMeetingFileModel(m))))
      onReady(valid); setEditing(!valid)
    } catch (e) { setError(e instanceof Error ? e.message : '无法加载模型') }
    finally { setBusy(false) }
  }, [onReady])
  useEffect(() => { void load() }, [load])
  const save = async () => {
    setBusy(true); setError('')
    try { await saveSelection({ asr_model: asr, llm_model: llm }); onReady(true); setEditing(false) }
    catch (e) { onReady(false); setError(e instanceof Error ? e.message : '保存失败') }
    finally { setBusy(false) }
  }
  if (!editing) return <View style={{ gap: 10 }}>
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
      <Text style={styles.noteTitle}>处理模型</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="更换模型" disabled={disabled || busy} onPress={() => setEditing(true)} style={{ minHeight: 34, paddingHorizontal: 12, borderRadius: 8, backgroundColor: colors.canvas, justifyContent: 'center', opacity: disabled || busy ? 0.5 : 1 }}>
        <Text style={{ fontSize: 13, fontWeight: '500', color: colors.primary }}>更换</Text>
      </Pressable>
    </View>
    <View style={{ borderRadius: 12, backgroundColor: colors.canvas, paddingHorizontal: 12, paddingVertical: 10, gap: 8 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
        <Text style={styles.subtitle}>语音转写</Text>
        <Text numberOfLines={1} style={[styles.noteBody, { flex: 1, textAlign: 'right', fontWeight: '500' }]}>{modelName(asr, 'asr')}</Text>
      </View>
      <View style={{ height: 1, backgroundColor: colors.line }} />
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
        <Text style={styles.subtitle}>会议纪要</Text>
        <Text numberOfLines={1} style={[styles.noteBody, { flex: 1, textAlign: 'right', fontWeight: '500' }]}>{modelName(llm, 'llm')}</Text>
      </View>
    </View>
    {models.some(m => m.id === (m.modelType === 'asr' ? asr : llm) && modelEligibility(m) === 'retryable') && <Text style={styles.subtitle}>服务上次检查暂不可用，可尝试当前选择；尚未确认服务恢复。</Text>}
  </View>
  return <View style={{ gap: 14 }}>
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
      <Text style={styles.noteTitle}>选择处理模型</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="刷新模型列表" disabled={disabled || busy} onPress={() => void load(true)} style={{ minHeight: 34, paddingHorizontal: 10, borderRadius: 8, backgroundColor: colors.canvas, justifyContent: 'center', opacity: disabled || busy ? 0.5 : 1 }}>
        <Text style={{ fontSize: 12, fontWeight: '500', color: colors.muted }}>{busy ? '读取中…' : '刷新列表'}</Text>
      </Pressable>
    </View>
    {(['asr', 'llm'] as const).map(kind => <View key={kind} style={{ gap: 8 }}>
      <Text style={[styles.label, { color: colors.muted, fontSize: 12, marginBottom: 0 }]}>{kind === 'asr' ? '语音转写模型' : '内容总结模型'}</Text>
      {(kind === 'asr' ? asr : llm) && !models.some(m => m.modelType === kind && m.id === (kind === 'asr' ? asr : llm) && (kind !== 'asr' || isMeetingFileModel(m))) && <Text style={styles.subtitle}>原选择：{modelName(kind === 'asr' ? asr : llm, kind)} · 请重新选择录音文件模型</Text>}
      <View style={{ gap: 8 }}>
        {models.filter(m => m.modelType === kind && (kind !== 'asr' || isMeetingFileModel(m))).map((m, index) => {
          const selected = (kind === 'asr' ? asr : llm) === m.id
          const unavailable = !modelEligible(m)
          return <Pressable key={m.id} accessibilityRole="radio" accessibilityState={{ checked: selected, disabled: unavailable || disabled || busy }}
            disabled={disabled || busy || unavailable} onPress={() => { kind === 'asr' ? setAsr(m.id) : setLlm(m.id); onReady(false) }}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 46, paddingVertical: 10, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, borderColor: selected ? colors.primary : colors.line, backgroundColor: selected ? colors.primarySoft : colors.card, opacity: unavailable ? 0.45 : 1 }}>
            <View style={{ width: 18, height: 18, borderRadius: 9, borderWidth: selected ? 5 : 1.5, borderColor: selected ? colors.primary : colors.line, backgroundColor: colors.card }} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={[styles.noteBody, { fontWeight: selected ? '600' : '500', color: selected ? colors.primary : colors.ink }]}>{modelName(m.id, kind, index + 1)}</Text>
              {kind === 'asr' && <Text style={[styles.subtitle, { fontSize: 12 }]}>{recordedAudioUsage(m)}</Text>}
              {unavailable && <Text style={[styles.subtitle, { fontSize: 12 }]}>{selected ? '当前不可用，原选择保留' : '当前不可用'}</Text>}
              {modelEligibility(m) === 'retryable' && <Text style={[styles.subtitle, { fontSize: 12 }]}>服务上次检查暂不可用，可尝试选择</Text>}
            </View>
          </Pressable>
        })}
      </View>
      {!busy && !error && !models.some(m => m.modelType === kind && (kind !== 'asr' || isMeetingFileModel(m))) && <Text style={styles.subtitle}>{kind === 'asr' ? '暂无可用的录音文件识别模型，请联系管理员。' : '暂无部署模型'}</Text>}
    </View>)}
    {!!error && <Text accessibilityRole="alert" style={{ color: colors.danger }}>{error}</Text>}
    <PrimaryButton title="确认模型" disabled={disabled || busy || !asr || !llm || !models.some(m => m.id === asr && m.modelType === 'asr' && isMeetingFileModel(m) && modelEligible(m))} loading={busy} onPress={save} />
  </View>
}
