import assert from 'node:assert/strict'
import { createCipheriv, randomBytes } from 'node:crypto'
import test from 'node:test'
import { downloadWecomImage } from '../wecomMedia.js'

const host = 'ww-aibot-img-1258476243.cos.ap-guangzhou.myqcloud.com'
const url = `https://${host}/fixture?sign=offline-only`
const key = randomBytes(32)
const aeskey = key.toString('base64')
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64')
const limit = 10 * 1024 * 1024

// 离线生成企微协议格式的测试图，不依赖外部下载链接或真实凭据。
function fixture(bytes) {
  const cipher = createCipheriv('aes-256-cbc', key, key.subarray(0, 16))
  cipher.setAutoPadding(false)
  const pad = 32 - bytes.length % 32
  return Buffer.concat([cipher.update(bytes), cipher.update(Buffer.alloc(pad, pad)), cipher.final()])
}

test('007 企微图片只按解密后格式返回图片内容，不带临时字段', async t => {
  const request = t.mock.method(globalThis, 'fetch', async () => new Response(fixture(png)))
  assert.deepEqual(await downloadWecomImage({ url, aeskey }), { bytes: png, contentType: 'image/png' })
  const [target, init] = request.mock.calls[0].arguments
  assert.equal(String(target), url)
  assert.equal(init.redirect, 'error')
  assert.ok(init.signal instanceof AbortSignal)
  assert.ok(!JSON.stringify(init).includes(aeskey))
})

test('007 企微图片仅允许已确认的 HTTPS 存储地址和有效密钥', async t => {
  const request = t.mock.method(globalThis, 'fetch', async () => { throw new Error('unexpected request') })
  for (const bad of ['bad url', `http://${host}`, `https://user@${host}`, `https://${host}:8080`,
    `https://${host}.invalid`, 'https://other.cos.ap-guangzhou.myqcloud.com', 'https://127.0.0.1']) {
    await assert.rejects(downloadWecomImage({ url: bad, aeskey }))
  }
  for (const invalid of ['', 'bad', undefined]) await assert.rejects(downloadWecomImage({ url, aeskey: invalid }))
  assert.equal(request.mock.callCount(), 0)
})

test('007 企微图片拒绝错误状态、损坏文件、非位图，外部错误不回显', async t => {
  const responses = [new Response(null, { status: 302 }), new Response('bad'),
    new Response(fixture(Buffer.from('<svg></svg>')), { headers: { 'Content-Type': 'image/png' } })]
  t.mock.method(globalThis, 'fetch', async () => {
    if (responses.length) return responses.shift()
    throw new Error(`${url} ${aeskey}`)
  })
  for (let i = 0; i < 4; i++) {
    await assert.rejects(downloadWecomImage({ url, aeskey }), error => {
      assert.ok(!String(error).includes('offline-only') && !String(error).includes(aeskey))
      assert.equal(error.cause, undefined)
      return true
    })
  }
})

test('007 企微图片允许 10 MiB 明文，拒绝明文超限，对无长度超限流提前取消', async t => {
  const payload = Buffer.alloc(limit + 1)
  png.copy(payload)
  let cancelled = false
  const bodies = [fixture(payload.subarray(0, limit)), fixture(payload), new ReadableStream({
    pull(controller) { controller.enqueue(new Uint8Array(1024 * 1024)) },
    cancel() { cancelled = true },
  })]
  t.mock.method(globalThis, 'fetch', async () => new Response(bodies.shift()))
  const image = { url, aeskey: aeskey.replace(/=$/, '') }
  assert.equal((await downloadWecomImage(image)).bytes.length, limit)
  await assert.rejects(downloadWecomImage(image))
  await assert.rejects(downloadWecomImage(image))
  assert.ok(cancelled)
})
