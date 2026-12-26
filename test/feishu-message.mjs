import assert from 'node:assert/strict'
import { Readable } from 'node:stream'
import test from 'node:test'
import { parseFeishuMessage, downloadFeishuImage } from '../feishuMessage.js'

const mention = { key: '@_user_1', id: { open_id: 'ou_bot' } }
const event = (overrides = {}) => ({
  event_id: 'delivery', sender: { sender_type: 'user', sender_id: { open_id: 'ou_user' } },
  message: { message_id: 'om_msg', chat_type: 'group', chat_id: 'oc_chat', mentions: [mention],
    message_type: 'text', content: JSON.stringify({ text: '@_user_1 登录失败 @_user_10' }), ...overrides },
})
const parse = input => parseFeishuMessage(input, 'ou_bot')
const attachment = { messageId: 'om_msg', imageKey: 'img_1' }

test('008 群提及按本机器人 open_id 校验，只去除对应占位，按 message_id 去重', () => {
  const result = parse(event())
  assert.equal(result.text, '登录失败 @_user_10')
  assert.equal(result.eventId, 'om_msg')
  assert.equal(result.target, 'oc_chat')
  assert.equal(result.conversation, 'group:oc_chat')
  assert.equal(result.sender, 'ou_user')
  assert.equal(result.raw, undefined)
  for (const mentions of [undefined, [], [null], [{ ...mention, name: 'ou_bot', id: { open_id: 'other' } }]]) {
    assert.equal(parse(event({ mentions })), undefined)
  }
  assert.equal(parseFeishuMessage(event(), ''), undefined)
})

test('008 忽略异常事件、机器人、非支持类型、缺标识、空文本及无效路径', () => {
  for (const invalid of [null, {}, { ...event(), sender: { sender_type: 'bot', sender_id: { open_id: 'ou_bot' } } },
    { ...event(), sender: { sender_type: 'user', sender_id: {} } }, ...[
      { chat_type: 'other' }, { chat_id: '' }, { message_id: '../m' }, { message_id: '' }, { content: '{' },
      { content: 'null' }, { content: '{"text":"@_user_1 "}' }, { message_type: 'file' },
      { message_type: 'image', content: '{"image_key":"https://invalid"}' },
    ].map(event)]) assert.equal(parse(invalid), undefined)
})

test('008 私聊无需提及，纯图片只交付消息 ID 和图片键', () => {
  const data = parse(event({ chat_type: 'p2p', mentions: [], message_type: 'image',
    content: JSON.stringify({ image_key: 'img_1', url: 'https://invalid' }) }))
  assert.equal(data.conversation, 'c2c:oc_chat')
  assert.equal(data.text, '')
  assert.deepEqual(data.attachments, [attachment])
  assert.equal(data.attachmentsTruncated, false)
})

test('008 富文本保留标题、行、超链接文字，提取前五张本消息图片', () => {
  const post = { title: '错误报告', content: [
    [{ tag: 'at', user_id: mention.key }, { tag: 'text', text: '打开' }, { tag: 'a', text: '首页', href: 'https://invalid' }],
    [{ tag: 'text', text: '报错' }], Array(6).fill({ tag: 'img', image_key: 'img_1' }),
  ] }
  for (const content of [post, { zh_cn: post }]) {
    const data = parse(event({ message_type: 'post', content: JSON.stringify(content) }))
    assert.equal(data.text, '错误报告\n打开首页\n报错')
    assert.deepEqual(data.attachments, Array(5).fill(attachment))
    assert.equal(data.attachmentsTruncated, true)
  }
})

const client = get => ({ im: { v1: { messageResource: { get } } } })
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64')
const response = stream => ({ getReadableStream: () => stream })

test('008 用 SDK 获取消息资源；按文件头而非外部声明决定格式，允许恰好 10 MiB', async () => {
  const bytes = Buffer.alloc(10 * 1024 * 1024)
  png.copy(bytes)
  let request
  const sdk = client(async options => {
    request = options
    return response(Readable.from([bytes.subarray(0, 3), bytes.subarray(3)]))
  })
  const image = await downloadFeishuImage(sdk, attachment)
  assert.deepEqual(request, { path: { message_id: 'om_msg', file_key: 'img_1' }, params: { type: 'image' } })
  assert.equal(image.contentType, 'image/png')
  assert.ok(bytes.equals(image.bytes))
})

test('008 图片拒绝非法标识、非图片、超限流与权限错误，不回显外部异常', async () => {
  let calls = 0
  const sdk = client(async () => { calls++; throw new Error('private') })
  for (const invalid of ['..', '/path', 'foo%2fbar', '?query', 'https://invalid']) {
    await assert.rejects(downloadFeishuImage(sdk, { ...attachment, imageKey: invalid }))
    await assert.rejects(downloadFeishuImage(sdk, { ...attachment, messageId: invalid }))
  }
  assert.equal(calls, 0)
  await assert.rejects(downloadFeishuImage(sdk, attachment), e => !String(e).includes('private') && !e.cause)
  for (const chunks of [[Buffer.from('<svg></svg>')], [png, Buffer.alloc(10 * 1024 * 1024)]]) {
    const stream = Readable.from(chunks)
    await assert.rejects(downloadFeishuImage(client(async () => response(stream)), attachment))
    assert.ok(stream.destroyed)
  }
})

test('008 SDK 迟到或挂起流在下载超时后销毁', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  for (const late of [false, true]) {
    const stream = new Readable({ read() {} })
    let resolve
    const waiting = new Promise(done => { resolve = done })
    const result = downloadFeishuImage(client(() => late ? waiting : response(stream)), attachment)
    await Promise.resolve()
    t.mock.timers.tick(15001)
    await assert.rejects(result, /超时/)
    resolve(response(stream))
    await Promise.resolve()
    assert.ok(stream.destroyed)
  }
})
