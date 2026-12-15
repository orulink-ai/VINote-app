import { createHash, createHmac } from 'node:crypto'
import { readFileSync, statSync } from 'node:fs'
import { basename, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'

const DEFAULT_REGION = 'cn-guangzhou'
const DEFAULT_PREFIX = 'vinote'

function sha256Hex(data) {
  return createHash('sha256').update(data).digest('hex')
}

function hmac(key, message) {
  return createHmac('sha256', key).update(message).digest()
}

function normalizePrefix(prefix = DEFAULT_PREFIX) {
  const cleaned = String(prefix || DEFAULT_PREFIX).replace(/^\/+|\/+$/g, '')
  if (!cleaned || !/^[a-z0-9][a-z0-9/_-]*$/i.test(cleaned) || cleaned.includes('..')) {
    throw new Error(`Invalid TOS prefix: ${prefix}`)
  }
  return cleaned
}

function scopedKey(prefix, relativePath) {
  const root = normalizePrefix(prefix)
  const rel = String(relativePath || '').replace(/^\/+/, '')
  if (!rel || rel.includes('..') || rel.includes('\\')) throw new Error(`Invalid TOS relative path: ${relativePath}`)
  return `${root}/${rel}`
}

function signPut({ host, region, key, body, contentType, accessKeyId, accessKeySecret, now = new Date() }) {
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '')
  const dateStamp = amzDate.slice(0, 8)
  const payloadHash = sha256Hex(body)
  const headersToSign = {
    'content-type': contentType,
    host,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate,
  }
  const sortedKeys = Object.keys(headersToSign).sort()
  const canonicalHeaders = sortedKeys.map(k => `${k}:${headersToSign[k]}\n`).join('')
  const signedHeaders = sortedKeys.join(';')
  const canonicalPath = '/' + key.split('/').map(segment => encodeURIComponent(segment)).join('/')
  const canonicalRequest = ['PUT', canonicalPath, '', canonicalHeaders, signedHeaders, payloadHash].join('\n')
  const credentialScope = `${dateStamp}/${region}/s3/aws4_request`
  const stringToSign = ['AWS4-HMAC-SHA256', amzDate, credentialScope, sha256Hex(canonicalRequest)].join('\n')
  const kDate = hmac(`AWS4${accessKeySecret}`, dateStamp)
  const kRegion = hmac(kDate, region)
  const kService = hmac(kRegion, 's3')
  const kSigning = hmac(kService, 'aws4_request')
  const signature = createHmac('sha256', kSigning).update(stringToSign).digest('hex')
  return {
    url: `https://${host}${canonicalPath}`,
    headers: {
      'Content-Type': contentType,
      'x-amz-date': amzDate,
      'x-amz-content-sha256': payloadHash,
      Authorization: `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
    },
  }
}

async function putObject(config, relativePath, body, contentType, cacheControl) {
  const key = scopedKey(config.prefix, relativePath)
  const signed = signPut({
    host: config.s3Host,
    region: config.region,
    key,
    body,
    contentType,
    accessKeyId: config.accessKeyId,
    accessKeySecret: config.accessKeySecret,
  })
  const response = await fetch(signed.url, {
    method: 'PUT',
    headers: { ...signed.headers, 'Cache-Control': cacheControl },
    body,
  })
  if (!response.ok) {
    throw new Error(`TOS upload failed (${response.status}) for ${key}: ${(await response.text()).slice(0, 300)}`)
  }
  const encodedKey = key.split('/').map(segment => encodeURIComponent(segment)).join('/')
  return { key, url: `${config.publicBaseUrl}/${encodedKey}` }
}

async function main() {
  const { values } = parseArgs({
    options: {
      version: { type: 'string' },
      apk: { type: 'string' },
      notes: { type: 'string' },
    },
  })
  if (!values.version || !values.apk) {
    throw new Error('Usage: node scripts/publish-android-tos.mjs --version <x.y.z> --apk <path/to/app.apk> [--notes <path>]')
  }
  const accessKeyId = process.env.ORULINK_OTA_TOS_ACCESS_KEY_ID?.trim() || ''
  const accessKeySecret = process.env.ORULINK_OTA_TOS_ACCESS_KEY_SECRET?.trim() || ''
  const bucket = process.env.ORULINK_OTA_TOS_BUCKET?.trim() || 'orulink'
  const region = process.env.ORULINK_OTA_TOS_REGION?.trim() || DEFAULT_REGION
  const prefix = normalizePrefix(process.env.ORULINK_OTA_TOS_PREFIX || DEFAULT_PREFIX)
  if (!accessKeyId || !accessKeySecret) {
    throw new Error('Set ORULINK_OTA_TOS_ACCESS_KEY_ID and ORULINK_OTA_TOS_ACCESS_KEY_SECRET in environment')
  }
  const config = {
    accessKeyId,
    accessKeySecret,
    region,
    prefix,
    s3Host: process.env.ORULINK_OTA_TOS_S3_HOST?.trim() || `${bucket}.tos-s3-${region}.volces.com`,
    publicBaseUrl: (process.env.ORULINK_OTA_TOS_PUBLIC_BASE_URL?.trim() || `https://${bucket}.tos-${region}.volces.com`).replace(/\/+$/, ''),
  }
  const apkPath = resolve(values.apk)
  const apkBytes = readFileSync(apkPath)
  const apkSize = statSync(apkPath).size
  const apkSha = sha256Hex(apkBytes)
  const apkName = basename(apkPath)
  const tag = values.version.startsWith('v') ? values.version : `v${values.version}`
  const notes = values.notes ? readFileSync(resolve(values.notes), 'utf8') : ''

  const apkResult = await putObject(
    config,
    `android/${tag}/${apkName}`,
    apkBytes,
    'application/vnd.android.package-archive',
    'public, max-age=31536000, immutable',
  )
  const manifest = {
    tag_name: tag,
    draft: false,
    prerelease: false,
    body: notes,
    html_url: apkResult.url,
    source: 'tos',
    assets: [
      {
        name: apkName,
        size: apkSize,
        digest: `sha256:${apkSha}`,
        browser_download_url: apkResult.url,
      },
    ],
  }
  const latestResult = await putObject(
    config,
    'android/latest.json',
    Buffer.from(JSON.stringify(manifest, null, 2) + '\n', 'utf8'),
    'application/json; charset=utf-8',
    'no-cache, max-age=60',
  )
  console.log(JSON.stringify({ apk: apkResult, latest: latestResult, sha256: apkSha, size: apkSize }, null, 2))
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch(error => {
    console.error(error.message)
    process.exitCode = 1
  })
}
