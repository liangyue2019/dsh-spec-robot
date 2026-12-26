import { decryptFile } from '@wecom/aibot-node-sdk'

const IMAGE_HOST = 'ww-aibot-img-1258476243.cos.ap-guangzhou.myqcloud.com'
const MAX_IMAGE = 10 * 1024 * 1024
const MAX_ENCRYPTED = MAX_IMAGE + 32 // 企微按 32 字节对齐，整块明文也会有填充。

function imageType(bytes) {
  const head = bytes.subarray(0, 12).toString('hex')
  if (head.startsWith('89504e470d0a1a0a')) return 'image/png'
  if (head.startsWith('ffd8ff')) return 'image/jpeg'
  if (head.startsWith('474946383761') || head.startsWith('474946383961')) return 'image/gif'
  if (head.startsWith('52494646') && head.endsWith('57454250') && head.length === 24) return 'image/webp'
}

async function download(url) {
  const target = new URL(url)
  if (target.protocol !== 'https:' || target.host !== IMAGE_HOST || target.username || target.password || target.hash) {
    throw new Error('不支持的企微图片地址')
  }
  const response = await fetch(target, {
    redirect: 'error', credentials: 'omit', signal: AbortSignal.timeout(15_000),
  })
  if (response.status !== 200 || !response.body || Number(response.headers.get('content-length')) > MAX_ENCRYPTED) {
    await response.body?.cancel()
    throw new Error('企微图片响应不可用')
  }
  const chunks = []
  let total = 0
  for await (const chunk of response.body) {
    total += chunk.byteLength
    if (total > MAX_ENCRYPTED) throw new Error('企微图片超限')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks, total)
}

/** 签名链接和解密材料仅在处理本条消息时使用，不保留 SDK 或网络异常原文。 */
export async function downloadWecomImage({ url, aeskey }) {
  if (typeof url !== 'string' || typeof aeskey !== 'string' || !/^[A-Za-z0-9+/]{43}=?$/.test(aeskey)) {
    throw new Error('企微图片参数无效')
  }
  let bytes
  try {
    bytes = decryptFile(await download(url), aeskey)
  } catch {
    throw new Error('企微图片下载或解密失败')
  }
  const contentType = imageType(bytes)
  if (!contentType || bytes.length > MAX_IMAGE) throw new Error('企微图片格式不支持或超过 10 MiB')
  return { bytes, contentType }
}
