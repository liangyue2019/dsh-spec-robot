const MAX_IMAGES = 5
const MAX_BYTES = 10 * 1024 * 1024
const string = value => typeof value === 'string' ? value : ''
// SDK 会把两个标识替换到 API 路径中；不允许 URL、分隔符和转义序列。
const validId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,512}$/.test(value)

/** SDK EventDispatcher 已将 header 与 event 摊平。只从平台 mentions 判断提及，绝不靠名称猜测。 */
export function parseFeishuMessage(event, botOpenId, report = () => {}) {
  const filtered = reason => { report('filtered', reason) }
  const failed = reason => { report('parseFailed', reason) }
  const sender = event?.sender?.sender_id?.open_id
  const message = event?.message
  const target = message?.chat_id
  const eventId = message?.message_id
  if (!event?.sender || !message) return failed('invalid_event')
  if (event.sender.sender_type !== 'user' || sender === botOpenId) return filtered('sender')
  if (!validId(sender) || !validId(target) || !validId(eventId)) return failed('invalid_id')
  if (typeof message.content !== 'string') return failed('invalid_content')
  const kind = message.chat_type === 'group' ? 'group' : message.chat_type === 'p2p' ? 'c2c' : null
  if (!kind) return filtered('unsupported')
  const mentions = Array.isArray(message.mentions) ? message.mentions : []
  const self = mentions.filter(item => validId(botOpenId) && item?.id?.open_id === botOpenId)
  if (kind === 'group' && !self.length) return filtered('not_mentioned')
  const keys = new Set(self.map(item => item.key))
  const removeSelf = value => string(value).replace(/@_user_\d+/g, key => keys.has(key) ? '' : key)

  let content
  try { content = JSON.parse(message.content) } catch { return failed('invalid_content') }
  if (!content || typeof content !== 'object') return failed('invalid_content')
  const attachments = []
  let attachmentsTruncated = false
  function image(imageKey) {
    if (!validId(imageKey)) return
    if (attachments.length >= MAX_IMAGES) attachmentsTruncated = true
    else attachments.push({ messageId: eventId, imageKey })
  }

  let text = ''
  if (message.message_type === 'text') {
    if (typeof content.text !== 'string') return failed('invalid_content')
    text = removeSelf(content.text).trim()
  } else if (message.message_type === 'image') {
    if (!validId(content.image_key)) return failed('invalid_id')
    image(content.image_key)
  } else if (message.message_type === 'post') {
    const post = content.zh_cn ?? content.en_us ?? content
    if (!Array.isArray(post.content)) return failed('invalid_content')
    const lines = [removeSelf(post.title).trim()]
    for (const row of post.content) {
      if (!Array.isArray(row)) continue
      let line = ''
      for (const node of row) {
        switch (node?.tag) {
          case 'img': image(node.image_key); break
          case 'at':
            if (!keys.has(node.user_id) && node.user_id !== botOpenId) {
              line += string(node.user_name) ? `@${node.user_name}` : string(node.user_id)
            }
            break
          case 'text': case 'a': case 'md': case 'code_block':
            line += removeSelf(node.text)
        }
      }
      lines.push(line.trim())
    }
    text = lines.filter(Boolean).join('\n')
  } else return filtered('unsupported')
  if (!text && !attachments.length) return filtered('empty')
  return { kind, target, conversation: `${kind}:${target}`, eventId, sender, text, attachments, attachmentsTruncated }
}

function imageType(bytes) {
  const head = bytes.subarray(0, 12).toString('hex')
  if (head.startsWith('89504e470d0a1a0a')) return 'image/png'
  if (head.startsWith('ffd8ff')) return 'image/jpeg'
  if (head.startsWith('474946383761') || head.startsWith('474946383961')) return 'image/gif'
  if (/^52494646.{8}57454250$/.test(head)) return 'image/webp'
}

/** SDK 1.78 的消息资源方法不透传 signal；超时销毁当前流，迟到响应也必须关闭。 */
export async function downloadFeishuImage(client, attachment) {
  const { messageId, imageKey } = attachment ?? {}
  if (!validId(messageId) || !validId(imageKey)) throw new Error('飞书图片标识无效')
  let stream, timer, expired = false
  async function download() {
    const response = await client.im.v1.messageResource.get({
      path: { message_id: messageId, file_key: imageKey }, params: { type: 'image' },
    })
    stream = response.getReadableStream()
    if (expired) return stream.destroy()
    const chunks = []
    let total = 0
    for await (const chunk of stream) {
      total += chunk.byteLength
      if (total > MAX_BYTES) throw new Error('超限')
      chunks.push(chunk)
    }
    const bytes = Buffer.concat(chunks, total)
    const contentType = imageType(bytes)
    if (!contentType) throw new Error('格式不支持')
    return { bytes, contentType }
  }
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => { expired = true; reject(new Error('超时')) }, 15_000)
  })
  try {
    return await Promise.race([download(), timeout])
  } catch {
    stream?.destroy()
    throw new Error(expired ? '飞书图片下载超时' : '飞书图片下载失败、格式不支持或超过 10 MiB')
  } finally {
    clearTimeout(timer)
  }
}
