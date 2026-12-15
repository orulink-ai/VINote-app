import { Text } from '../components/AppText'
import React, { useEffect, useState } from 'react'
import { Alert, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native'
import { Field } from '../components/Field'
import { PrimaryButton } from '../components/PrimaryButton'
import { SlidingPillTabs } from '../components/CraftPrimitives'
import { getAuthConfig, requestRegistration, signIn, signUp, verifyRegistration } from '../lib/auth'
import { colors, fontFamily, styles } from '../design-system/theme'
import { PasswordResetScreen } from './PasswordResetScreen'
import { BrandMark } from '../components/BrandMark'

export function LoginScreen({ onAuthenticated }: { onAuthenticated: () => void }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [code, setCode] = useState('')
  const [register, setRegister] = useState(false)
  const [reset, setReset] = useState(false)
  const [sent, setSent] = useState(false)
  const [loading, setLoading] = useState(false)
  const [cooldown, setCooldown] = useState(0)

  useEffect(() => {
    if (!cooldown) return
    const timer = setTimeout(() => setCooldown(cooldown - 1), 1000)
    return () => clearTimeout(timer)
  }, [cooldown])

  const submit = async (resend = false) => {
    const address = email.trim().toLowerCase()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address) || password.length < 6) {
      return Alert.alert('信息不完整', '请输入有效邮箱和至少 6 位密码。')
    }
    if (register && password !== confirmation) return Alert.alert('密码不一致', '请检查两次输入的密码。')
    if (sent && !resend && !/^[0-9]{6,10}$/.test(code)) return Alert.alert('验证码不完整', '请输入邮件中的验证码。')
    setLoading(true)
    try {
      if (!register) await signIn(address, password)
      else if (sent && !resend) await verifyRegistration(address, code)
      else {
        const config = await getAuthConfig()
        if (config.email_code) {
          const result = await requestRegistration(address, password)
          setEmail(address)
          setSent(true)
          setCooldown(60)
          Alert.alert('验证邮箱', result.message)
          return
        }
        await signUp(address, password)
      }
      onAuthenticated()
    } catch (error) {
      Alert.alert(register ? '注册未完成' : '登录失败', error instanceof Error ? error.message : '请稍后重试')
    } finally {
      setLoading(false)
    }
  }

  const switchMode = (nextRegister: boolean) => {
    if (nextRegister === register) return
    setRegister(nextRegister)
    setEmail('')
    setPassword('')
    setConfirmation('')
    setCode('')
    setSent(false)
  }

  if (reset) return <PasswordResetScreen onBack={() => setReset(false)} />

  const digits = code.replace(/\D/g, '').slice(0, 6)

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={local.scrollContent}>
        <View style={local.brandHeader}>
          <BrandMark size={48} />
          <View style={{ gap: 2 }}>
            <Text style={local.brandName}>VINote</Text>
            <Text style={styles.subtitle}>AI 会议纪要与智能笔记</Text>
          </View>
        </View>

        <View style={[styles.card, local.authCard]}>
          <SlidingPillTabs
            value={register ? 'register' : 'login'}
            onChange={next => switchMode(next === 'register')}
            options={[
              { value: 'login', label: '登录' },
              { value: 'register', label: '注册账号' },
            ]}
          />

          <View style={{ gap: 4 }}>
            <Text style={[styles.title, { fontSize: 21, lineHeight: 28 }]}>
              {register ? (sent ? '输入邮箱验证码' : '创建新账号') : '欢迎回来'}
            </Text>
            <Text style={styles.subtitle}>
              {sent
                ? `验证码已发送至 ${email}`
                : register
                  ? '验证邮箱后即可在手机端与桌面端同步。'
                  : '登录以继续查看你的会议纪要与笔记。'}
            </Text>
          </View>

          <View style={local.fields}>
            <Field
              label="邮箱"
              value={email}
              onChangeText={setEmail}
              editable={!sent && !loading}
              keyboardType="email-address"
              autoComplete="email"
              autoCorrect={false}
              placeholder="you@example.com"
            />
            <Field
              label="密码"
              value={password}
              onChangeText={setPassword}
              editable={!sent && !loading}
              secureTextEntry
              autoComplete={register ? 'new-password' : 'current-password'}
              placeholder="至少 6 位"
            />
            {register && (
              <Field
                label="确认密码"
                value={confirmation}
                onChangeText={setConfirmation}
                editable={!sent && !loading}
                secureTextEntry
                autoComplete="new-password"
                placeholder="再次输入密码"
              />
            )}
            {sent && (
              <View style={{ gap: 10 }}>
                <Field
                  label="邮箱验证码"
                  value={code}
                  onChangeText={setCode}
                  editable={!loading}
                  keyboardType="number-pad"
                  maxLength={10}
                  placeholder="输入 6 位数字验证码"
                />
                <View style={local.otpRow}>
                  {[0, 1, 2].map(idx => (
                    <View
                      key={idx}
                      style={[
                        local.otpBox,
                        digits[idx] ? { borderColor: colors.primary, backgroundColor: colors.primarySoft } : null,
                      ]}
                    >
                      <Text style={local.otpDigit}>{digits[idx] || '·'}</Text>
                    </View>
                  ))}
                  <Text style={{ color: colors.subtle, fontWeight: '600' }}>–</Text>
                  {[3, 4, 5].map(idx => (
                    <View
                      key={idx}
                      style={[
                        local.otpBox,
                        digits[idx] ? { borderColor: colors.primary, backgroundColor: colors.primarySoft } : null,
                      ]}
                    >
                      <Text style={local.otpDigit}>{digits[idx] || '·'}</Text>
                    </View>
                  ))}
                </View>
              </View>
            )}
          </View>

          {!register && (
            <PrimaryButton
              tertiary
              title="忘记密码？"
              disabled={loading}
              style={local.forgot}
              onPress={() => {
                setPassword('')
                setReset(true)
              }}
            />
          )}

          <PrimaryButton
            title={register ? (sent ? '验证并登录' : '注册账号') : '登录'}
            loading={loading}
            disabled={loading}
            onPress={() => submit()}
          />

          {sent && (
            <PrimaryButton
              tertiary
              title={cooldown ? `${cooldown} 秒后可重新发送` : '重新发送验证码'}
              disabled={loading || cooldown > 0}
              onPress={() => submit(true)}
            />
          )}
        </View>

        <View style={local.footer}>
          <PrimaryButton
            tertiary
            title={register ? '已有账号？返回登录' : '还没有账号？立即注册'}
            disabled={loading}
            onPress={() => switchMode(!register)}
          />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  )
}

const local = StyleSheet.create({
  scrollContent: { flexGrow: 1, paddingHorizontal: 20, paddingTop: 44, paddingBottom: 32, gap: 22, justifyContent: 'center' },
  brandHeader: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 4 },
  brandName: { color: colors.ink, fontFamily, fontSize: 22, fontWeight: '700', letterSpacing: -0.5 },
  authCard: { borderRadius: 24, padding: 20, gap: 16 },
  fields: { gap: 14 },
  forgot: { alignSelf: 'flex-end', marginTop: -8, marginBottom: -4 },
  otpRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  otpBox: {
    flex: 1,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.canvas,
    alignItems: 'center',
    justifyContent: 'center',
  },
  otpDigit: { color: colors.ink, fontFamily, fontSize: 16, fontWeight: '700', fontVariant: ['tabular-nums'] },
  footer: { alignItems: 'center', paddingTop: 4 },
})
