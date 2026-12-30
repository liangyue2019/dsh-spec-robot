import { createHash } from 'node:crypto'
import { closeSync, constants, fstatSync, lstatSync, openSync, readSync, realpathSync } from 'node:fs'
import { isAbsolute, join, relative } from 'node:path'

const maxBytes = 64 * 1024
const hints = [
  [/\bchrome\b/i, 'Chrome'], [/\bvite\b/i, 'Vite'], [/\bgo(?:lang)?\b/i, 'Go'], [/\bdocker\b/i, 'Docker'],
  [/本人.{0,48}(?:登录|密码|验证码)|验证码/, '需本人登录'],
  [/\bgo\s+(?:-C\s+\S+\s+)?test\b/i, 'Go 测试'],
  [/\b(?:npm|pnpm|yarn)\s+(?:run\s+)?test\b/i, '前端测试'],
]

// 只输出白名单标签及本机端口，不转发文档原文、链接路径或命令。提示不是运行或验证凭据。
function capabilities(text) {
  const items = hints.filter(([pattern]) => pattern.test(text)).map(([, label]) => label)
  const endpoints = new Set()
  for (const [, host, port] of text.matchAll(/(?<![\w.@-])(127\.0\.0\.1|localhost|\[::1\]):([1-9]\d{0,4})(?![\w.@:-])/gi)) {
    if (Number(port) <= 65535) endpoints.add(`${host.toLowerCase()}:${port}`)
    if (endpoints.size === 8) break
  }
  return [...items, ...endpoints]
}

/** 只接受宿主已核对项目归属的环境目录；文件缺失、替换或不可读都不能视为可用说明。 */
export function discoverEnvironment(directory) {
  const unavailable = { available: false, capabilities: [] }
  if (typeof directory !== 'string' || !isAbsolute(directory)) return unavailable
  try {
    const file = join(directory, 'README.md')
    if (!lstatSync(directory).isDirectory() || relative(file, realpathSync.native(file))) return unavailable
    const before = lstatSync(file)
    if (!before.isFile() || before.nlink !== 1 || !before.size || before.size > maxBytes) return unavailable
    const fd = openSync(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0))
    try {
      const stat = fstatSync(fd)
      if (!stat.isFile() || stat.nlink !== 1 || stat.dev !== before.dev || stat.ino !== before.ino || stat.size !== before.size) return unavailable
      const bytes = Buffer.alloc(stat.size + 1)
      if (readSync(fd, bytes, 0, bytes.length, 0) !== stat.size) return unavailable
      const body = bytes.subarray(0, stat.size)
      const text = new TextDecoder('utf-8', { fatal: true }).decode(body)
      if (!text.trim() || text.includes('\0')) return unavailable
      return { available: true, capabilities: capabilities(text), fingerprint: createHash('sha256').update(body).digest('hex') }
    } finally {
      closeSync(fd)
    }
  } catch {
    return unavailable
  }
}
