import Storage from '@react-native-async-storage/async-storage'
import { readAccountId } from './storage'
import { identityEpoch } from './sessionIdentity'
import type { FeishuDestination } from './feishu'

export type FeishuLocalPreferences = { notify_self: boolean; groups: string[]; destination_config: FeishuDestination; permission_policy: 'private' | 'inherit' }
const defaults = (): FeishuLocalPreferences => ({ notify_self: true, groups: [], destination_config: { kind: 'personal' }, permission_policy: 'private' })
export function extractCloudFeishuPreferences(status: {
  connected?: boolean
  expired?: boolean
  connection_state?: string
  grant_state?: string
  notify_self?: boolean
  groups?: string[]
  destination_config?: FeishuDestination
  permission_policy?: 'private' | 'inherit'
} | null | undefined): FeishuLocalPreferences | null {
  if (!status || !status.connected || status.expired) return null
  if (status.connection_state === 'service_unavailable' || status.grant_state === 'unavailable') return null
  const dest = status.destination_config
  if (!dest || !['personal', 'folder', 'wiki'].includes(dest.kind)) return null
  const policy: 'private' | 'inherit' =
    status.permission_policy === 'private' || status.permission_policy === 'inherit'
      ? status.permission_policy
      : dest.kind === 'personal'
        ? 'private'
        : 'inherit'
  return {
    notify_self: typeof status.notify_self === 'boolean' ? status.notify_self : true,
    groups: Array.isArray(status.groups) ? status.groups.filter((g): g is string => typeof g === 'string') : [],
    destination_config: dest,
    permission_policy: policy,
  }
}
export function resolveFeishuPreferences(
  status: Parameters<typeof extractCloudFeishuPreferences>[0],
  local: { preferences: FeishuLocalPreferences; exists: boolean },
): { preferences: FeishuLocalPreferences; source: 'cloud' | 'local' | 'default' } {
  const cloud = extractCloudFeishuPreferences(status)
  if (cloud) return { preferences: cloud, source: 'cloud' }
  if (local.exists) return { preferences: local.preferences, source: 'local' }
  return { preferences: local.preferences, source: 'default' }
}
async function scope(owner: string, epoch: number) {
  if (!owner || identityEpoch() !== epoch || await readAccountId() !== owner || identityEpoch() !== epoch) throw new Error('账号已变化，请重新打开飞书设置')
}
export async function readFeishuLocalPreferencesState(owner: string): Promise<{ preferences: FeishuLocalPreferences; exists: boolean }> {
  const epoch = identityEpoch(); await scope(owner, epoch)
  const raw = await Storage.getItem(`vinote:${owner}:feishu-local-preferences`)
  await scope(owner, epoch)
  if (!raw) return { preferences: defaults(), exists: false }
  const value = JSON.parse(raw) as FeishuLocalPreferences
  if (typeof value.notify_self !== 'boolean' || !Array.isArray(value.groups) || value.groups.some(g => typeof g !== 'string') || !value.destination_config || !['personal', 'folder', 'wiki'].includes(value.destination_config.kind) || !['private', 'inherit'].includes(value.permission_policy)) throw new Error('本机飞书设置无法读取，请重新设置')
  return { preferences: value, exists: true }
}
export async function readFeishuLocalPreferences(owner: string): Promise<FeishuLocalPreferences> {
  return (await readFeishuLocalPreferencesState(owner)).preferences
}
export async function saveFeishuLocalPreferences(owner: string, value: FeishuLocalPreferences): Promise<void> {
  const epoch = identityEpoch(); await scope(owner, epoch)
  await Storage.setItem(`vinote:${owner}:feishu-local-preferences`, JSON.stringify(value))
  await scope(owner, epoch)
}
