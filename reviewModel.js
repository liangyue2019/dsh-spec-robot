const string = { type: 'string' }
const list = { type: 'array', items: string }
const object = (properties, required = Object.keys(properties)) => ({ type: 'object', additionalProperties: false, properties, required })
const option = object({ label: string, impact: string }, ['label'])
const decision = object({ id: string, question: string, options: { type: 'array', items: option }, recommendedIndex: { type: 'integer' }, required: { type: 'boolean' } })
export const reviewSchema = object({ need: string, effects: list, steps: list, assumptions: list, criteria: list, risks: list, decisions: { type: 'array', items: decision } })
export const reviewPrompt = '分析 report 同时提交 review 供业务审阅：need 简述用户需求，effects 列出可见效果，steps 按顺序概括实施步骤和分工，assumptions 列默认假设，criteria 列可验收结果，risks 列影响和风险。除 need 外均为短句数组，每组最多20项，每项≤500字，无假设或风险用[]。不写代码、命令、路径或凭据。decisions 与本轮待决问题逐字逐序对应，无问题填[]；每项 {id:"Q1",question:"原题",options:[{label:"具体选择",impact:"影响"}],recommendedIndex:0,required:true}，建议2–4个不同的简短选项，推荐索引从0开始，影响选填。不能替用户作答。'

function check(ok, message = '方案审阅结构不合法') {
  if (!ok) throw new Error(message)
}
function shape(value, schema) {
  check(value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).every(k => Object.hasOwn(schema.properties, k)))
}
function text(value, limit, safe) {
  check(typeof value === 'string' && value.trim() && value.length <= limit && !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(value), '审阅文本为空、超长或包含非法字符')
  return safe(value.trim())
}
export function validateReview(value, questions, safe = x => x) {
  if (value === undefined) return
  shape(value, reviewSchema)
  const result = { need: text(value.need, 1000, safe) }
  for (const key of ['effects', 'steps', 'assumptions', 'criteria', 'risks']) {
    const items = value[key]
    check(Array.isArray(items) && items.length <= 20 && (items.length || ['assumptions', 'risks'].includes(key)), `请检查 review.${key}`)
    result[key] = Array.from(items, item => text(item, 500, safe))
  }
  const ids = new Set()
  check(Array.isArray(value.decisions) && value.decisions.length === questions.length && questions.length <= 20, '决策数量须与待决问题一致')
  result.decisions = Array.from(value.decisions, (d, i) => {
    shape(d, decision)
    const id = text(d.id, 64, safe)
    const question = text(d.question, 500, safe)
    check(!ids.has(id) && d.required === true && question === safe(questions[i].trim()), `第 ${i + 1} 题须与待决问题一致、必答且编号唯一`)
    ids.add(id)
    check(Array.isArray(d.options) && d.options.length >= 1 && d.options.length <= 6)
    const options = Array.from(d.options, o => {
      shape(o, option)
      return { label: text(o.label, 120, safe), ...(o.impact !== undefined && { impact: text(o.impact, 300, safe) }) }
    })
    check(new Set(options.map(o => o.label)).size === options.length && Number.isInteger(d.recommendedIndex) && !!options[d.recommendedIndex], '选项重复或推荐索引无效')
    return { id, question, options, recommendedIndex: d.recommendedIndex, required: true }
  })
  return result
}

// 仅从服务器保存的选项还原答案；不接受客户端提交的题目、推荐项或执行指令。
export function resolveAnswers(record, { reviewVersion, decisions = [], clarification = '' }, safe = x => x, confirm = true) {
  check(typeof clarification === 'string' && clarification.length <= 1000, '补充信息最多 1000 字')
  const items = record?.review?.decisions ?? []
  check(reviewVersion === record?.reviewVersion && (!record?.review || !!reviewVersion), '方案版本已变化，请刷新后重新审阅')
  check(Array.isArray(decisions) && decisions.length <= items.length, '决策数量不合法')
  const byId = new Map()
  for (const a of decisions) {
    check(a && items.some(d => d.id === a.id) && !byId.has(a.id) && Object.keys(a).length === 2 &&
      (Object.hasOwn(a,'choiceIndex') !== Object.hasOwn(a,'customText')), '决策重复、字段错误或不属于本轮')
    byId.set(a.id, a)
  }
  const lines = [], reviewAnswers = [], reviewContext = []
  items.forEach((d, i) => {
    const a = byId.get(d.id)
    if (!a) return check(!confirm, `请先回答第 ${i + 1} 题`)
    const custom = Object.hasOwn(a, 'customText')
    check(custom || (Number.isInteger(a.choiceIndex) && !!d.options[a.choiceIndex]), `第 ${i + 1} 题的选择无效`)
    const value = text(custom ? a.customText : d.options[a.choiceIndex].label, 1000, safe)
    reviewAnswers.push({ id: d.id, ...(custom ? { customText: value } : { choiceIndex: a.choiceIndex }) })
    lines.push(`${i + 1}. ${value}`)
    reviewContext.push({ number: i + 1, question: safe(d.question), answer: value })
  })
  if (clarification.trim()) lines.push(text(clarification, 1000, safe))
  const answer = lines.join('\n')
  check(answer.length <= 1000, '逐项答复和补充信息合计不能超过 1000 字')
  return { answer, reviewAnswers, ...(reviewContext.length && { reviewContext }) }
}
