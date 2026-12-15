import { Platform } from 'react-native'
import { API_BASE_URL } from '../config/env'
import { ApiError } from './errors'
import { authRequest, accessToken, type AuthContext } from './supabase'
import { clearToken, readSession, saveSession, Session } from './storage'
import type { User } from '../types/api'
import { isRejectedUserAccessCode } from './supabaseAuthCode'

export type DeviceSessionItem = {
  sessionId: string
  deviceName: string
  createdAt: string
  revokedAt?: string | null
  current?: boolean
}

export async function exchangeDeviceSession(supabaseAccessToken: string): Promise<{ token: string; sessionId: string } | null> {
  if (!supabaseAccessToken || !API_BASE_URL) return null
  try {
    const deviceName = Platform.OS === 'ios' ? 'VINote iPhone' : 'VINote Android'
    const resp = await fetch(`${API_BASE_URL}/v1/auth/device-sessions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${supabaseAccessToken}`,
        'X-VINote-Client': 'mobile',
        'X-VINote-Platform': Platform.OS,
      },
      body: JSON.stringify({ deviceName }),
    })
    if (!resp.ok) return null
    const data = await resp.json() as { token?: string; sessionId?: string }
    if (typeof data.token === 'string' && data.token.startsWith('vds_')) {
      return { token: data.token, sessionId: data.sessionId || '' }
    }
  } catch { /* Graceful fallback to Supabase JWT if offline */ }
  return null
}

async function acceptSession(result: Session) {
  if (!result.access_token || !result.refresh_token || !result.user?.id) throw new Error('请先完成邮箱验证')
  const exchanged = await exchangeDeviceSession(result.access_token)
  const enriched: Session = exchanged
    ? { ...result, device_session_token: exchanged.token, device_session_id: exchanged.sessionId }
    : result
  await saveSession(enriched)
  return { ...enriched.user, access_token: enriched.device_session_token || enriched.access_token, token_type: 'bearer' }
}
export async function signIn(email: string, password: string) {
  return acceptSession(await authRequest<Session>('/token?grant_type=password', { email: email.trim(), password }))
}
export async function signUp(email: string, password: string) {
  return acceptSession(await authRequest<Session>('/signup', { email: email.trim(), password }))
}
export async function fetchMe(context?: AuthContext) {
  try { return await authRequest<User>('/user', undefined, await accessToken(false, context?.expectedOwner, context), undefined, context) }
  catch (error) {
    if (!(error instanceof ApiError) || !(error.status === 401 || error.status === 403 && isRejectedUserAccessCode(error.details?.code))) throw error
    context?.guard()
    return authRequest<User>('/user', undefined, await accessToken(true, context?.expectedOwner, context), undefined, context)
  }
}
export async function requestRegistration(email: string, password: string) {
  await authRequest('/signup', { email: email.trim(), password })
  return { message: '验证码已发送，请查看邮箱' }
}
export async function verifyRegistration(email: string, code: string) {
  return acceptSession(await authRequest<Session>('/verify', { email: email.trim(), token: code.trim(), type: 'signup' }))
}
export async function getAuthConfig() { return { email_code: true } }
export async function requestPasswordReset(email: string) {
  await authRequest('/recover', { email: email.trim() })
  return { message: '重置验证码已发送，请查看邮箱' }
}
export async function resetPassword(email: string, code: string, password: string) {
  const session = await authRequest<Session>('/verify', { email: email.trim(), token: code.trim(), type: 'recovery' })
  await authRequest('/user', { password }, session.access_token, 'PUT')
  return { message: '密码已更新，请使用新密码登录' }
}
export async function listDeviceSessions(): Promise<DeviceSessionItem[]> {
  const session = await readSession()
  const token = session?.device_session_token
  if (!token || !token.startsWith('vds_')) return []
  try {
    const resp = await fetch(`${API_BASE_URL}/v1/auth/device-sessions`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    if (!resp.ok) return []
    const data = await resp.json() as { sessions?: DeviceSessionItem[] }
    return Array.isArray(data.sessions) ? data.sessions : []
  } catch { return [] }
}

export async function revokeDeviceSession(sessionId: string): Promise<boolean> {
  const session = await readSession()
  const token = session?.device_session_token
  if (!token || !token.startsWith('vds_')) return false
  try {
    const resp = await fetch(`${API_BASE_URL}/v1/auth/device-sessions/${encodeURIComponent(sessionId)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    })
    return resp.ok
  } catch { return false }
}

// 只移除当前手机凭证并作废本机设备门禁卡，不撤销桌面端的登录会话。
export async function signOut() {
  try {
    const session = await readSession()
    if (session?.device_session_token?.startsWith('vds_')) {
      await fetch(`${API_BASE_URL}/v1/auth/device-session`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${session.device_session_token}` },
      }).catch(() => {})
    }
  } catch { /* ignore */ }
  await clearToken()
}
