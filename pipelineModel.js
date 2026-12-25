/**
 * 修复流水线的纯逻辑（零依赖 ESM）：结构化规格/计划校验、偏差与禁止文件、
 * 总体验证结论、发布门与 PR 正文。
 *
 * 设计约束：
 * - 不 import 任何模块（Host 与离线测试共用）；
 * - 所有校验返回 `{ ok, value?, errors[] }`，错误为可读中文；
 * - 不读全局配置/网络/文件：需要配置的值由调用方作为参数传入。
 */

/** 验收标准允许的稳定标识格式（AC-1 … AC-999）。 */
const AC_ID_PATTERN = /^AC-[1-9]\d{0,2}$/
/** 总体结论的合法枚举。 */
const VERDICTS = ['verified', 'partial', 'failed']
/** 逐条验收结论的合法枚举。 */
const CRITERION_STATUSES = ['pass', 'fail', 'unverified']

/** 是否是普通对象。 */
function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

/** 取 trim 后的字符串；非字符串返回空串。 */
function text(value) {
  return typeof value === 'string' ? value.trim() : ''
}

/** 归一化仓库相对路径：反斜杠转正斜杠、去前导 `./`。 */
function normalizeRepoPath(value) {
  let result = text(value).replace(/\\/g, '/')
  while (result.startsWith('./')) result = result.slice(2)
  return result
}

/** 校验一个必填有上限的字符串字段。通过时返回规范化后的值。 */
function requireText(raw, name, maxLength, errors) {
  if (typeof raw !== 'string') {
    errors.push(`${name} 必须是字符串`)
    return ''
  }
  const value = raw.trim()
  if (value.length === 0) {
    errors.push(`${name} 不能为空`)
    return ''
  }
  if (value.length > maxLength) {
    errors.push(`${name} 不能超过 ${maxLength} 字符`)
  }
  return value
}

/** 校验一个可选文字字段；空串按「未提供」处理。 */
function optionalText(raw, name, maxLength, errors) {
  if (raw === undefined || raw === null) return undefined
  if (typeof raw !== 'string') {
    errors.push(`${name} 必须是字符串`)
    return undefined
  }
  const value = raw.trim()
  if (value.length === 0) return undefined
  if (value.length > maxLength) {
    errors.push(`${name} 不能超过 ${maxLength} 字符`)
  }
  return value
}

/** 校验字符串数组字段，缺省视为空数组。 */
function stringList(raw, name, maxItems, maxLength, errors) {
  if (raw === undefined || raw === null) return []
  if (!Array.isArray(raw)) {
    errors.push(`${name} 必须是字符串数组`)
    return []
  }
  if (raw.length > maxItems) {
    errors.push(`${name} 最多 ${maxItems} 项`)
  }
  const result = []
  raw.forEach((item, index) => {
    if (typeof item !== 'string') {
      errors.push(`${name}[${index}] 必须是字符串`)
      return
    }
    const value = item.trim()
    if (value.length === 0) {
      errors.push(`${name}[${index}] 不能为空`)
      return
    }
    if (value.length > maxLength) {
      errors.push(`${name}[${index}] 不能超过 ${maxLength} 字符`)
      return
    }
    result.push(value)
  })
  return result
}

/** 取 spec 中验收标准的 id 集合。 */
function criterionIds(spec) {
  if (!isObject(spec) || !Array.isArray(spec.acceptanceCriteria)) return []
  return spec.acceptanceCriteria
    .map((item) => (isObject(item) ? text(item.id) : ''))
    .filter(Boolean)
}

/** feature 路径允许的形态：specs/<3 位及以上数字>-<slug>。 */
const FEATURE_PATH_PATTERN = /^specs\/[0-9]{3,}-[a-z0-9]+(?:-[a-z0-9]+)*$/
/** feature 路径总长度上限。 */
const FEATURE_PATH_MAX_LENGTH = 120
/** feature slug 长度上限（去掉 `specs/<数字>-` 前缀之后）。 */
const FEATURE_SLUG_MAX_LENGTH = 60
/** SDD 启用时单次分析最多允许的 feature 路径数。 */
const FEATURE_PATHS_MAX = 8
/** 未决候选路径最多数量。 */
const CANDIDATE_PATHS_MAX = 5
/** 新分析简述 brief.summary 的 Unicode code point 上限。 */
const BRIEF_SUMMARY_MAX_CODE_POINTS = 300
/** 旧 002 简述字段 analysis / direction 各自的 UTF-16 码元上限（只读兼容）。 */
const BRIEF_LEGACY_TEXT_MAX_LENGTH = 1000
/** 每个 feature 必需的 SDD 文档（相对 feature 目录）。 */
const REQUIRED_SDD_DOCS = ['spec.md', 'plan.md', 'tasks.md']

/** 是否包含 checklist 目录段或以 checklist 开头的文件名（大小写不敏感）。 */
function isChecklistRelativePath(relativePath) {
  const segments = relativePath.split('/')
  if (segments.slice(0, -1).some((segment) => segment.toLowerCase() === 'checklists')) return true
  const base = (segments[segments.length - 1] ?? '').toLowerCase()
  return base.startsWith('checklist')
}

/**
 * 校验一条 feature 路径的纯语法（不访问 git/文件系统）。
 * @param {unknown} rawPath 候选路径。
 * @returns {{ ok: boolean, value?: string, errors: string[] }}
 */
export function validateFeaturePath(rawPath) {
  const errors = []
  if (typeof rawPath !== 'string') {
    return { ok: false, errors: ['path 必须是字符串'] }
  }
  const value = rawPath.trim()
  if (value.length === 0) return { ok: false, errors: ['path 不能为空'] }
  if (value.length > FEATURE_PATH_MAX_LENGTH) {
    errors.push(`path 不能超过 ${FEATURE_PATH_MAX_LENGTH} 字符`)
  }
  if (value.includes('\\')) errors.push('path 不能包含反斜杠')
  if (value.startsWith('/')) errors.push('path 不能是绝对路径')
  if (/^[A-Za-z]:/.test(value)) errors.push('path 不能带盘符')
  if (value.endsWith('/')) errors.push('path 不能以 / 结尾')
  const segments = value.split('/')
  if (segments.some((segment) => segment === '' || segment === '.' || segment === '..')) {
    errors.push('path 不能包含空段、. 或 ..')
  }
  if (/[\s\u0000-\u001f\u007f]/.test(value)) errors.push('path 不能包含空白或控制字符')
  if (value.includes(':')) errors.push('path 不能包含冒号')
  if (!FEATURE_PATH_PATTERN.test(value)) {
    errors.push('path 必须匹配 specs/<3 位及以上数字>-<slug>（小写字母/数字/连字符）')
  } else {
    const slug = value.slice(value.indexOf('-') + 1)
    if (slug.length > FEATURE_SLUG_MAX_LENGTH) {
      errors.push(`path 的 slug 不能超过 ${FEATURE_SLUG_MAX_LENGTH} 字符`)
    }
  }
  if (errors.length > 0) return { ok: false, errors }
  return { ok: true, value, errors: [] }
}

/** 按 Unicode code point 计数（emoji 计 1，不用 UTF-16 的 String.length）。 */
function countCodePoints(value) {
  return Array.from(value).length
}

/**
 * 校验 featurePaths / candidates 与 SDD 开闭约束（validateBrief 与 validateStoredBrief 共用，
 * 避免新旧两个入口的路径规则漂移）。
 */
function validateFeatureSelection(raw, options, errors) {
  const featurePaths = []
  const featurePathKeys = new Set()
  if (!Array.isArray(raw.featurePaths)) {
    errors.push('featurePaths 必须是数组')
  } else {
    if (raw.featurePaths.length > FEATURE_PATHS_MAX) errors.push(`featurePaths 最多 ${FEATURE_PATHS_MAX} 项`)
    raw.featurePaths.forEach((item, index) => {
      const label = `featurePaths[${index}]`
      if (!isObject(item)) {
        errors.push(`${label} 必须是对象`)
        return
      }
      const pathResult = validateFeaturePath(item.path)
      if (!pathResult.ok) {
        for (const error of pathResult.errors) errors.push(`${label}.${error}`)
      } else {
        const key = pathResult.value.toLowerCase()
        if (featurePathKeys.has(key)) errors.push(`featurePaths 的 path 重复：${pathResult.value}`)
        featurePathKeys.add(key)
      }
      const action = text(item.action)
      if (action !== 'modify' && action !== 'create') {
        errors.push(`${label}.action 只能是 modify 或 create`)
      }
      if (pathResult.ok && (action === 'modify' || action === 'create')) {
        featurePaths.push({ path: pathResult.value, action })
      }
    })
  }

  const candidates = []
  if (raw.candidates !== undefined && raw.candidates !== null) {
    if (!Array.isArray(raw.candidates)) {
      errors.push('candidates 必须是字符串数组')
    } else {
      if (raw.candidates.length > CANDIDATE_PATHS_MAX) errors.push(`candidates 最多 ${CANDIDATE_PATHS_MAX} 条`)
      const candidateKeys = new Set()
      raw.candidates.forEach((item, index) => {
        const pathResult = validateFeaturePath(item)
        if (!pathResult.ok) {
          for (const error of pathResult.errors) errors.push(`candidates[${index}].${error}`)
          return
        }
        const key = pathResult.value.toLowerCase()
        if (candidateKeys.has(key)) errors.push(`candidates 的 path 重复：${pathResult.value}`)
        if (featurePathKeys.has(key)) errors.push(`candidates 不能与 featurePaths 重复：${pathResult.value}`)
        candidateKeys.add(key)
        candidates.push(pathResult.value)
      })
    }
  }

  const sddEnabled = options.sddEnabled === true
  if (sddEnabled) {
    if (Array.isArray(raw.featurePaths) && raw.featurePaths.length === 0) {
      errors.push('已启用 SDD 但未给出 feature 路径')
    }
  } else if ((Array.isArray(raw.featurePaths) && raw.featurePaths.length > 0) || candidates.length > 0) {
    errors.push('未启用 SDD 时不应给出 feature 路径')
  }

  return { featurePaths, candidates }
}

/** 校验新格式的 brief.summary（trim 后 1–300 个 Unicode code point，不截断）。 */
function validateBriefSummary(raw, errors) {
  if (typeof raw.summary !== 'string') {
    errors.push('brief.summary 必须是字符串（1–300 字）')
    return ''
  }
  const value = raw.summary.trim()
  if (value.length === 0) {
    errors.push('brief.summary 不能为空（1–300 字）')
    return ''
  }
  const count = countCodePoints(value)
  if (count > BRIEF_SUMMARY_MAX_CODE_POINTS) {
    errors.push(`简述最多 300 字（brief.summary 当前 ${count} 字）`)
  }
  return value
}

/** 是否存在旧 002 形状的 analysis/direction 文本（只用于给出更可读的拒绝提示）。 */
function hasLegacyBriefText(raw) {
  return ['analysis', 'direction'].some((key) => typeof raw[key] === 'string' && raw[key].trim().length > 0)
}

/**
 * 校验分析会话提交的新格式结构化简述（纯逻辑，无 git/文件系统访问）。
 * 只接受 `{ summary, featurePaths, candidates? }`；旧 002 的 analysis/direction 不再接受。
 * 插件字段（schemaVersion/analysisId/recordedAt）会被忽略，由 Host 填写。
 * @param {unknown} raw 模型提交的 brief。
 * @param {{ sddEnabled?: boolean }} [options] 本次分析的 SDD 启用状态。
 * @returns {{ ok: boolean, value?: object, errors: string[] }}
 */
export function validateBrief(raw, options = {}) {
  const errors = []
  if (!isObject(raw)) return { ok: false, errors: ['brief 必须是对象'] }

  const summary = validateBriefSummary(raw, errors)
  if (hasLegacyBriefText(raw) && (typeof raw.summary !== 'string' || raw.summary.trim().length === 0)) {
    errors.push('旧格式 analysis/direction 已不再接受；请改用 brief.summary（1–300 个 Unicode code point）')
  }
  const { featurePaths, candidates } = validateFeatureSelection(raw, options, errors)

  if (errors.length > 0) return { ok: false, errors }
  return { ok: true, value: { summary, featurePaths, candidates }, errors: [] }
}

/**
 * 校验已存 brief（读取/修复门）：接受新 v2 summary 形状或旧 002 v1 analysis+direction 形状。
 * 有非空 summary 时按新形状校验、不回退旧字段；否则按旧规则（各异 ≤1000 UTF-16 码元）兼容。
 * 不修改入参、不写回、不依赖 schemaVersion/analysisId/recordedAt 判定，不读环境或 git。
 * @param {unknown} raw 已存的 pipeline.brief。
 * @param {{ sddEnabled?: boolean }} [options] 本次修复使用的 SDD 启用状态。
 * @returns {{ ok: boolean, value?: object, errors: string[] }}
 */
export function validateStoredBrief(raw, options = {}) {
  const errors = []
  if (!isObject(raw)) return { ok: false, errors: ['brief 必须是对象'] }

  const summaryText = typeof raw.summary === 'string' ? raw.summary.trim() : ''
  const hasSummaryText = summaryText.length > 0
  let legacy = false
  let summary = ''
  let analysis = ''
  let direction = ''
  if (hasSummaryText) {
    summary = validateBriefSummary(raw, errors)
  } else {
    legacy = true
    // 仅旧 002 形状：analysis 与 direction 都必须非空且各 ≤1000 UTF-16 码元（原规则）。
    analysis = requireText(raw.analysis, 'analysis', BRIEF_LEGACY_TEXT_MAX_LENGTH, errors)
    direction = requireText(raw.direction, 'direction', BRIEF_LEGACY_TEXT_MAX_LENGTH, errors)
    if (typeof raw.analysis !== 'string' && typeof raw.direction !== 'string') {
      errors.push('缺少 brief.summary（1–300 字）或旧格式 analysis/direction')
    }
  }
  const { featurePaths, candidates } = validateFeatureSelection(raw, options, errors)

  if (errors.length > 0) return { ok: false, errors }
  const value = legacy
    ? { legacy: true, analysis, direction, featurePaths, candidates }
    : { legacy: false, summary, featurePaths, candidates }
  return { ok: true, value, errors: [] }
}

/**
 * 校验并规范化一次分析产出的小型规格（模型 raw）。
 * 插件字段（analysisId/repo/baseRef/baseSha/createdAt）不由这里信任或填写。
 * @param {unknown} raw 模型提交的 spec 对象。
 * @returns {{ ok: boolean, value?: object, errors: string[] }}
 */
export function validateSpec(raw) {
  const errors = []
  if (!isObject(raw)) return { ok: false, errors: ['spec 必须是对象'] }

  const desiredBehavior = requireText(raw.desiredBehavior, 'desiredBehavior', 4000, errors)
  const acceptanceCriteria = []
  if (!Array.isArray(raw.acceptanceCriteria)) {
    errors.push('acceptanceCriteria 必须是数组')
  } else {
    if (raw.acceptanceCriteria.length < 1) errors.push('acceptanceCriteria 至少需要 1 条')
    if (raw.acceptanceCriteria.length > 30) errors.push('acceptanceCriteria 最多 30 条')
    const seen = new Set()
    raw.acceptanceCriteria.forEach((item, index) => {
      const label = `acceptanceCriteria[${index}]`
      if (!isObject(item)) {
        errors.push(`${label} 必须是对象`)
        return
      }
      const id = text(item.id)
      if (!AC_ID_PATTERN.test(id)) {
        errors.push(`${label}.id 必须匹配 AC-<正整数>（如 AC-1）`)
      } else if (seen.has(id)) {
        errors.push(`acceptanceCriteria 的 id 重复：${id}`)
      }
      if (id) seen.add(id)
      const criterionText = requireText(item.text, `${id || label}.text`, 1000, errors)
      const verifyBy = text(item.verifyBy)
      if (verifyBy !== 'automated' && verifyBy !== 'manual') {
        errors.push(`${id || label} 的 verifyBy 只能是 automated 或 manual`)
      }
      acceptanceCriteria.push({ id, text: criterionText, verifyBy })
    })
  }
  const nonGoals = stringList(raw.nonGoals, 'nonGoals', 20, 500, errors)
  const assumptions = stringList(raw.assumptions, 'assumptions', 20, 500, errors)
  const openQuestions = stringList(raw.openQuestions, 'openQuestions', 20, 500, errors)

  if (errors.length > 0) return { ok: false, errors }
  return {
    ok: true,
    value: {
      schemaVersion: 1,
      desiredBehavior,
      acceptanceCriteria,
      nonGoals,
      assumptions,
      openQuestions,
    },
    errors: [],
  }
}

/**
 * 校验分析计划。`spec` 可以是 validateSpec 的 value 或完整 AnalysisSpec。
 * @param {unknown} raw 模型提交的 plan 对象。
 * @param {object | undefined} spec 已校验的规格。
 * @returns {{ ok: boolean, value?: object, errors: string[] }}
 */
export function validatePlan(raw, spec) {
  const errors = []
  if (!isObject(raw)) return { ok: false, errors: ['plan 必须是对象'] }
  const ids = criterionIds(spec)
  if (ids.length === 0) return { ok: false, errors: ['plan 校验缺少有效的 spec.acceptanceCriteria'] }

  const rootCause = requireText(raw.rootCause, 'rootCause', 4000, errors)

  const codeEvidence = []
  if (!Array.isArray(raw.codeEvidence)) {
    errors.push('codeEvidence 必须是数组')
  } else {
    if (raw.codeEvidence.length < 1) errors.push('codeEvidence 至少需要 1 条')
    if (raw.codeEvidence.length > 30) errors.push('codeEvidence 最多 30 条')
    raw.codeEvidence.forEach((item, index) => {
      const label = `codeEvidence[${index}]`
      if (!isObject(item)) {
        errors.push(`${label} 必须是对象`)
        return
      }
      const file = requireText(item.file, `${label}.file`, 500, errors)
      let line
      if (item.line !== undefined && item.line !== null) {
        if (!Number.isInteger(item.line) || item.line < 1 || item.line > 1_000_000_000) {
          errors.push(`${label}.line 必须是正整数且不超过 1e9`)
        } else {
          line = item.line
        }
      }
      const note = optionalText(item.note, `${label}.note`, 500, errors)
      codeEvidence.push({ file, ...(line !== undefined ? { line } : {}), ...(note !== undefined ? { note } : {}) })
    })
  }

  const changeScope = []
  if (!Array.isArray(raw.changeScope)) {
    errors.push('changeScope 必须是数组')
  } else {
    if (raw.changeScope.length < 1) errors.push('changeScope 至少需要 1 项')
    if (raw.changeScope.length > 50) errors.push('changeScope 最多 50 项')
    raw.changeScope.forEach((item, index) => {
      const label = `changeScope[${index}]`
      if (typeof item !== 'string') {
        errors.push(`${label} 必须是字符串`)
        return
      }
      const value = normalizeRepoPath(item)
      if (value.length === 0) {
        errors.push(`${label} 不能为空`)
        return
      }
      if (value.length > 300) {
        errors.push(`${label} 不能超过 300 字符`)
        return
      }
      if (value.startsWith('/') || /^[A-Za-z]:\//.test(value)) {
        errors.push(`${label} 不能是绝对路径：${value}`)
        return
      }
      if (value.split('/').some((segment) => segment === '..')) {
        errors.push(`${label} 不能包含 .. 路径段：${value}`)
        return
      }
      changeScope.push(value)
    })
  }

  const verificationPlan = []
  if (!Array.isArray(raw.verificationPlan)) {
    errors.push('verificationPlan 必须是数组')
  } else {
    if (raw.verificationPlan.length < 1) errors.push('verificationPlan 至少需要 1 条')
    if (raw.verificationPlan.length > 60) errors.push('verificationPlan 最多 60 条')
    const known = new Set(ids)
    const covered = new Set()
    raw.verificationPlan.forEach((item, index) => {
      const label = `verificationPlan[${index}]`
      if (!isObject(item)) {
        errors.push(`${label} 必须是对象`)
        return
      }
      const acId = text(item.acId)
      if (!known.has(acId)) errors.push(`${label} 引用了未知的 acId：${acId || '(空)'}`)
      else covered.add(acId)
      const how = requireText(item.how, `${label}.how`, 1000, errors)
      verificationPlan.push({ acId, how })
    })
    for (const id of ids) {
      if (!covered.has(id)) errors.push(`verificationPlan 缺少 ${id} 的验证计划`)
    }
  }

  const risks = stringList(raw.risks, 'risks', 20, 500, errors)

  if (errors.length > 0) return { ok: false, errors }
  return {
    ok: true,
    value: {
      schemaVersion: 1,
      rootCause,
      codeEvidence,
      changeScope,
      verificationPlan,
      risks,
    },
    errors: [],
  }
}

/**
 * 校验修复会话提交的逐条实现说明（草稿）。必须恰好覆盖每条 AC 一次。
 * @param {unknown} raw spec_robot_issue_pipeline 的 fixReport 参数。
 * @param {object | undefined} spec 当前规格。
 * @returns {{ ok: boolean, value?: object, errors: string[] }}
 */
export function validateFixReportDraft(raw, spec) {
  const errors = []
  const ids = criterionIds(spec)
  if (!isObject(raw)) return { ok: false, errors: ['fixReport 必须是对象'] }
  if (ids.length === 0) return { ok: false, errors: ['fixReport 校验缺少有效的 spec.acceptanceCriteria'] }
  const known = new Set(ids)
  const implementations = []
  const seen = new Set()
  if (!Array.isArray(raw.implementations)) {
    errors.push('implementations 必须是数组')
  } else {
    if (raw.implementations.length < 1) errors.push('implementations 至少需要 1 条')
    if (raw.implementations.length > 30) errors.push('implementations 最多 30 条')
    raw.implementations.forEach((item, index) => {
      const label = `implementations[${index}]`
      if (!isObject(item)) {
        errors.push(`${label} 必须是对象`)
        return
      }
      const acId = text(item.acId)
      if (!known.has(acId)) {
        errors.push(`${label} 引用了未知的 acId：${acId || '(空)'}`)
      } else if (seen.has(acId)) {
        errors.push(`implementations 的 acId 重复：${acId}`)
      }
      if (acId) seen.add(acId)
      const implementation = requireText(item.implementation, `${acId || label}.implementation`, 4000, errors)
      const evidence = optionalText(item.evidence, `${acId || label}.evidence`, 2000, errors)
      implementations.push({ acId, implementation, ...(evidence !== undefined ? { evidence } : {}) })
    })
    for (const id of ids) {
      if (!seen.has(id)) errors.push(`implementations 缺少 ${id} 的实现说明`)
    }
  }
  if (errors.length > 0) return { ok: false, errors }
  return { ok: true, value: { implementations }, errors: [] }
}

/**
 * 校验验证会话提交的逐条验收结论（草稿）。
 *
 * 人工检查项只能报 `unverified` 或 `fail`：自动验证会话不得把 `manual` 的 AC 判为通过。
 * 任何 verdict/overall 之类总体字段一律忽略。
 * @param {unknown} raw spec_robot_issue_pipeline 的 verification 参数。
 * @param {object | undefined} spec 当前规格。
 * @returns {{ ok: boolean, value?: object, errors: string[] }}
 */
export function validateVerificationReport(raw, spec) {
  const errors = []
  const ids = criterionIds(spec)
  if (!isObject(raw)) return { ok: false, errors: ['verification 必须是对象'] }
  if (ids.length === 0) return { ok: false, errors: ['verification 校验缺少有效的 spec.acceptanceCriteria'] }
  const known = new Map()
  for (const item of spec.acceptanceCriteria) {
    if (isObject(item)) known.set(text(item.id), text(item.verifyBy))
  }
  const criteria = []
  const seen = new Set()
  if (!Array.isArray(raw.criteria)) {
    errors.push('criteria 必须是数组')
  } else {
    if (raw.criteria.length > 30) errors.push('criteria 最多 30 条')
    raw.criteria.forEach((item, index) => {
      const label = `criteria[${index}]`
      if (!isObject(item)) {
        errors.push(`${label} 必须是对象`)
        return
      }
      const id = text(item.id)
      if (!known.has(id)) {
        errors.push(`${label} 引用了未知的验收标准 id：${id || '(空)'}`)
      } else if (seen.has(id)) {
        errors.push(`criteria 的 id 重复：${id}`)
      }
      if (id) seen.add(id)
      const status = text(item.status)
      if (!CRITERION_STATUSES.includes(status)) {
        errors.push(`${id || label} 的 status 只能是 pass / fail / unverified`)
      }
      if (status === 'pass' && known.get(id) === 'manual') {
        errors.push(`人工检查项 ${id} 不能由自动验证会话判为 pass，只能是 unverified 或 fail`)
      }
      const evidence = requireText(item.evidence, `${id || label}.evidence`, 2000, errors)
      criteria.push({ id, status, evidence })
    })
    for (const id of ids) {
      if (!seen.has(id)) errors.push(`criteria 缺少 ${id}`)
    }
  }
  const notes = optionalText(raw.notes, 'notes', 4000, errors)
  if (errors.length > 0) return { ok: false, errors }
  return { ok: true, value: { criteria, ...(notes !== undefined ? { notes } : {}) }, errors: [] }
}

/** 把 glob（仅 `*` / `**`）编译成正则；`*` 不跨路径段，`**` 可跨段。 */
function globToRegExp(pattern) {
  let source = '^'
  for (let index = 0; index < pattern.length; index += 1) {
    const char = pattern[index]
    if (char === '*') {
      if (pattern[index + 1] === '*') {
        index += 1
        if (pattern[index + 1] === '/') {
          index += 1
          source += '(?:.*/)?'
        } else {
          source += '.*'
        }
      } else {
        source += '[^/]*'
      }
      continue
    }
    source += char.replace(/[|\\{}()[\]^$+?.]/g, '\\$&')
  }
  source += '$'
  return new RegExp(source)
}

/** 一条 changeScope 是否覆盖某个归一化后的文件路径。 */
function scopeCoversFile(scope, file) {
  const value = normalizeRepoPath(scope)
  if (value.length === 0) return false
  if (value.includes('*')) return globToRegExp(value).test(file)
  const directory = value.endsWith('/') ? value.replace(/\/+$/, '') : value
  if (directory.length === 0) return false
  return file === directory || file.startsWith(`${directory}/`)
}

/**
 * 计算实际改动文件中超出计划改动范围的偏差（排序、去重）。
 * @param {string[]} files 实际改动文件（git 输出）。
 * @param {string[]} changeScope 计划改动范围（文件 / 目录 / glob）。
 * @returns {string[]}
 */
export function diffDeviations(files, changeScope) {
  const scopes = Array.isArray(changeScope) ? changeScope : []
  const normalizedFiles = [...new Set(
    (Array.isArray(files) ? files : [])
      .map((file) => normalizeRepoPath(file))
      .filter(Boolean),
  )]
  return normalizedFiles
    .filter((file) => !scopes.some((scope) => scopeCoversFile(scope, file)))
    .sort()
}

/**
 * 返回命中禁止清单的改动文件：CI 配置、依赖锁文件、密钥类文件。
 * @param {string[]} files 实际改动文件。
 * @returns {string[]}
 */
export function forbiddenFixPaths(files) {
  const list = Array.isArray(files) ? files : []
  const result = []
  for (const rawFile of list) {
    const file = normalizeRepoPath(rawFile)
    if (!file) continue
    const lower = file.toLowerCase()
    const base = lower.split('/').pop() ?? ''
    const forbidden = lower.startsWith('.github/workflows/')
      || lower.startsWith('.github/actions/')
      || base === '.gitlab-ci.yml'
      || lower.startsWith('.circleci/')
      || base === 'azure-pipelines.yml'
      || base === 'jenkinsfile'
      || ['pnpm-lock.yaml', 'package-lock.json', 'yarn.lock', 'bun.lock', 'bun.lockb', 'cargo.lock', 'poetry.lock'].includes(base)
      || base === '.env'
      || base.startsWith('.env.')
      || /\.(pem|key|p12)$/.test(base)
    if (forbidden) result.push(file)
  }
  return [...new Set(result)].sort()
}

/**
 * 文件是否是某个授权 feature 目录下允许修改的 SDD Markdown 文档。
 * 只按路径分类，不校验改动状态或历史内容。
 * @param {string} targetPath 授权 feature 路径（specs/<NNN>-<slug>）。
 * @param {string} file 仓库相对文件路径。
 * @returns {boolean}
 */
export function isAllowedSddDoc(targetPath, file) {
  if (typeof targetPath !== 'string' || typeof file !== 'string') return false
  const target = normalizeRepoPath(targetPath)
  const path = normalizeRepoPath(file)
  if (target.length === 0 || !path.startsWith(`${target}/`)) return false
  const relativePath = path.slice(target.length + 1)
  if (!relativePath.toLowerCase().endsWith('.md')) return false
  return !isChecklistRelativePath(relativePath)
}

/**
 * 对 `git diff --name-status --no-renames base..HEAD` 的改动做 SDD 路径分类。
 *
 * - 只处理 `.specify/**` 与 `specs/**`；其它文件不归本函数（继续走 001 的 forbidden/deviation）。
 * - `enabled=false` 时任何 SDD 路径改动都是违规（`sdd-disabled-write`）。
 * - `enabled=true` 时仅授权 feature 目录下的非 checklist Markdown（A/M/T）允许。
 * @param {{ enabled?: boolean, targets?: object[], changes?: { file: string, status: string }[] }} [input]
 * @returns {{ violations: { file?: string, rule: string, reason: string }[], sddFiles: string[], allowed: { file: string, status: string }[] }}
 */
export function classifySddChangeSet(input = {}) {
  const enabled = input.enabled === true
  const targets = (Array.isArray(input.targets) ? input.targets : [])
    .filter((item) => isObject(item) && typeof item.path === 'string')
    .map((item) => ({ path: normalizeRepoPath(item.path), action: text(item.action) }))
  const changes = Array.isArray(input.changes) ? input.changes : []
  const violations = []
  const allowed = []
  for (const change of changes) {
    if (!isObject(change)) continue
    const file = normalizeRepoPath(change.file)
    if (file.length === 0) continue
    const status = String(change.status ?? '').trim().toUpperCase().slice(0, 1)
    const isSpecify = file === '.specify' || file.startsWith('.specify/')
    const isSpecs = file === 'specs' || file.startsWith('specs/')
    // 任何位置的 checklists/ 目录内容或 checklist* 文件都受保护（不只目标 feature 目录内）；
    // 这对 SDD 关闭的修复同样生效，必须先于按路径分类判断。
    if (isChecklistRelativePath(file)) {
      violations.push({ file, rule: 'checklist', reason: `不得改动任何 checklists 目录或 checklist* 文件：${file}` })
      continue
    }
    if (!isSpecify && !isSpecs) continue
    if (!enabled) {
      violations.push({ file, rule: 'sdd-disabled-write', reason: `未启用 SDD 时不得改动 ${file}` })
      continue
    }
    if (isSpecify) {
      violations.push({ file, rule: 'protected-path', reason: `.specify 属于受保护路径，不得修改：${file}` })
      continue
    }
    const target = targets.find((item) => file.startsWith(`${item.path}/`))
    if (!target) {
      violations.push({ file, rule: 'outside-feature', reason: `不在本次授权的 feature 路径内：${file}` })
      continue
    }
    const relativePath = file.slice(target.path.length + 1)
    if (isChecklistRelativePath(relativePath)) {
      violations.push({ file, rule: 'checklist', reason: `不得改动任何 checklist 目录或 checklist* 文件：${file}` })
      continue
    }
    if (status === 'D' || status === 'R' || status === 'C') {
      violations.push({ file, rule: 'deleted-doc', reason: `不得删除或重命名既有 SDD 文档：${file}` })
      continue
    }
    if (status !== 'A' && status !== 'M' && status !== 'T') {
      violations.push({ file, rule: 'deleted-doc', reason: `不允许的 SDD 改动状态 ${status || '(空)'}：${file}` })
      continue
    }
    if (!file.toLowerCase().endsWith('.md')) {
      violations.push({ file, rule: 'outside-feature', reason: `SDD 文档仅限 Markdown 文件：${file}` })
      continue
    }
    allowed.push({ file, status })
  }
  allowed.sort((left, right) => (left.file < right.file ? -1 : left.file > right.file ? 1 : 0))
  return {
    violations,
    sddFiles: [...new Set(allowed.map((entry) => entry.file))].sort(),
    allowed,
  }
}

/**
 * 校验每个授权 feature 的 spec.md / plan.md / tasks.md 是否在 HEAD 存在且在本次修复中实际改动。
 * 纯函数：`existing`/`changed`/`created` 由 Host 从 git 实况整理后传入。
 * @param {{ targets?: object[], existing?: string[], changed?: string[], created?: string[] }} [input]
 * @returns {{ file: string, rule: string, reason: string }[]}
 */
export function missingRequiredSddDocs(input = {}) {
  const targets = (Array.isArray(input.targets) ? input.targets : []).filter((item) => isObject(item) && typeof item.path === 'string')
  const toSet = (value) => new Set((Array.isArray(value) ? value : []).map((item) => normalizeRepoPath(item)).filter(Boolean))
  const existing = toSet(input.existing)
  const changed = toSet(input.changed)
  const created = input.created === undefined || input.created === null ? null : toSet(input.created)
  const violations = []
  for (const target of targets) {
    const path = normalizeRepoPath(target.path)
    for (const doc of REQUIRED_SDD_DOCS) {
      const file = `${path}/${doc}`
      if (!existing.has(file)) {
        violations.push({ file, rule: 'missing-required', reason: `缺少必需 SDD 文档：${file}` })
        continue
      }
      if (!changed.has(file)) {
        violations.push({ file, rule: 'missing-required', reason: `必需 SDD 文档未在本次修复中实际改动：${file}` })
        continue
      }
      if (text(target.action) === 'create' && created && !created.has(file)) {
        violations.push({ file, rule: 'missing-required', reason: `新建 feature 的必需文档必须本轮新建：${file}` })
      }
    }
  }
  return violations
}

/** 归一化换行并去掉行尾空白。 */
function normalizeForHistory(value) {
  return String(value ?? '').replace(/\r\n/g, '\n').replace(/\r/g, '\n')
}

/**
 * tasks.md 是否只能在末尾追加：CRLF 归一化后，新内容等于旧内容或以旧内容为前缀并追加新行。
 * @param {string} oldText 基准版本内容。
 * @param {string} newText 新版本内容。
 * @returns {boolean}
 */
export function isAppendOnlyTasks(oldText, newText) {
  const oldValue = normalizeForHistory(oldText).replace(/\s+$/, '')
  const newValue = normalizeForHistory(newText).replace(/\s+$/, '')
  if (newValue === oldValue) return true
  if (oldValue.length === 0) return true
  return newValue.startsWith(`${oldValue}\n`)
}

/**
 * SDD 文档历史保留的纯规则检查。
 *
 * - tasks.md：只能是旧内容（去尾空白）的相同内容或末尾追加。
 * - 其它既有文档：不得清空，且基准版本的每个 Markdown 标题行必须仍出现在新内容中。
 * @param {{ file: string, oldText: string, newText: string }} doc 单个文档。
 * @returns {{ file?: string, rule: string, reason: string }[]}
 */
export function sddHistoryViolations(doc) {
  if (!isObject(doc)) return []
  const file = normalizeRepoPath(doc.file)
  if (!file) return []
  const oldText = typeof doc.oldText === 'string' ? doc.oldText : ''
  const newText = typeof doc.newText === 'string' ? doc.newText : ''
  const base = (file.split('/').pop() ?? '').toLowerCase()
  if (base === 'tasks.md') {
    if (!isAppendOnlyTasks(oldText, newText)) {
      return [{ file, rule: 'tasks-not-append', reason: `tasks.md 只能追加，不能重写或删除既有内容：${file}` }]
    }
    return []
  }
  if (newText.trim().length === 0) {
    return [{ file, rule: 'history-removed', reason: `既有 SDD 文档被清空：${file}` }]
  }
  const oldLines = normalizeForHistory(oldText).split('\n')
  const newLines = new Set(normalizeForHistory(newText).split('\n'))
  const violations = []
  for (const line of oldLines) {
    if (/^#{1,6}\s/.test(line) && !newLines.has(line)) {
      violations.push({
        file,
        rule: 'history-removed',
        reason: `删除既有章节标题（允许改正文/追加，不得删章节）：${file} — ${line.trim()}`,
      })
    }
  }
  return violations
}

/** 是否有人工检查类的验收标准（任何一条都不允许自动判为已验证）。 */
function hasManualCriterion(input) {
  const criteria = Array.isArray(input.criteria) ? input.criteria : []
  if (criteria.some((item) => isObject(item) && item.verifyBy === 'manual')) return true
  const spec = input.spec
  if (isObject(spec) && Array.isArray(spec.acceptanceCriteria)) {
    return spec.acceptanceCriteria.some((item) => isObject(item) && text(item.verifyBy) === 'manual')
  }
  return false
}

/**
 * 由插件计算总体结论（不采信会话提交的任何总体字段）。
 *
 * 顺序：任一 fail → failed；已配置测试命令未 passed → failed；
 * 有 unverified → partial；未配置测试命令 → partial；存在人工检查项 → partial；
 * 全部 pass 且测试通过 → verified；其余 → failed。
 *
 * `spec` 可选：传入时用于识别人工检查项（存在即最高 partial）。
 * @param {{ criteria?: object[], testRun?: object, spec?: object }} input 输入。
 * @returns {'verified'|'partial'|'failed'}
 */
export function computeVerdict(input = {}) {
  const criteria = Array.isArray(input.criteria) ? input.criteria : []
  const testRun = isObject(input.testRun) ? input.testRun : {}
  if (criteria.length === 0) return 'failed'
  const statuses = criteria.map((item) => (isObject(item) ? item.status : undefined))
  if (statuses.some((status) => !['pass', 'fail', 'unverified'].includes(status))) return 'failed'
  if (statuses.includes('fail')) return 'failed'
  if (testRun.configured === true && testRun.status !== 'passed') return 'failed'
  if (statuses.includes('unverified')) return 'partial'
  if (testRun.configured !== true) return 'partial'
  if (testRun.status !== 'passed') return 'failed'
  if (hasManualCriterion(input)) return 'partial'
  if (statuses.every((status) => status === 'pass')) return 'verified'
  return 'failed'
}

/**
 * 当前 pipeline 是否处于可开始（或重新开始）分析的状态。
 * 已发布（PR/compare 链接/publishedAt）或进行中的记录不允许。
 * @param {object | undefined | null} pipeline 流水线对象。
 * @returns {boolean}
 */
export function canStartAnalysis(pipeline) {
  if (!pipeline || typeof pipeline !== 'object') return true
  const status = pipeline.status
  if (['preparing', 'analyzing', 'fixing', 'verifying'].includes(status)) return false
  if (pipeline.prNumber || pipeline.prUrl || pipeline.publishedAt || status === 'pr_ready') return false
  return true
}

/**
 * 验证结果是否对应当前 analysisId 与 fixCommit。
 * @param {object | undefined | null} pipeline 流水线对象。
 * @returns {boolean}
 */
export function verificationIsCurrent(pipeline) {
  if (!pipeline || typeof pipeline !== 'object') return false
  const verification = pipeline.verification
  if (!verification || typeof verification !== 'object') return false
  if (!pipeline.analysisId || !pipeline.fixCommit) return false
  return verification.analysisId === pipeline.analysisId
    && verification.fixCommit === pipeline.fixCommit
    && VERDICTS.includes(verification.verdict)
}

/**
 * 是否可以开始（或重试）修复：必须有当前代次的合法结构化规格与计划。
 * 旧 `fixed` 只有在存在有效 spec/plan 且没有当前验证结果时才允许补救。
 * @param {object | undefined | null} pipeline 流水线对象。
 * @returns {boolean}
 */
export function canStartFix(pipeline) {
  if (!pipeline || typeof pipeline !== 'object') return false
  const hasValidAnalysis = Boolean(
    pipeline.analysisId
    && pipeline.spec
    && pipeline.plan
    && pipeline.spec.analysisId === pipeline.analysisId
    && pipeline.plan.analysisId === pipeline.analysisId
    && Array.isArray(pipeline.spec.acceptanceCriteria)
    && pipeline.spec.acceptanceCriteria.length > 0,
  )
  if (['analyzed', 'fix_failed', 'verify_failed'].includes(pipeline.status)) return hasValidAnalysis
  if (pipeline.status === 'fixed') return hasValidAnalysis && !verificationIsCurrent(pipeline)
  return false
}

/**
 * 发布门：验证 + 人工确认规则。幂等早退先于验证检查，以保护旧记录的既有链接。
 * @param {object | undefined | null} pipeline 流水线对象。
 * @param {{ confirmPartial?: boolean, prMode?: string }} [options] 选项。
 * @returns {{ ok: boolean, needsConfirm?: boolean, message?: string, existing?: boolean, prUrl?: string, branch?: string, number?: number, prNumber?: number, verdict?: string }}
 */
export function publishGate(pipeline, options = {}) {
  const p = pipeline && typeof pipeline === 'object' ? pipeline : {}
  const confirmPartial = options.confirmPartial === true
  const prMode = options.prMode

  // 幂等早退：已有 PR，或已生成 compare 链接且当前不是 api 模式。
  if (p.prNumber && p.prUrl) {
    return {
      ok: true,
      existing: true,
      prUrl: p.prUrl,
      branch: p.fixBranch,
      prNumber: p.prNumber,
      number: p.prNumber,
    }
  }
  if (p.status === 'pr_ready' && p.prUrl && prMode !== 'api') {
    return { ok: true, existing: true, prUrl: p.prUrl, branch: p.fixBranch }
  }
  // 旧 `fixed` 即使带验证也不能直接发布（来源不明的历史状态）。
  if (p.status === 'fixed') {
    return {
      ok: false,
      message: '历史「已修复（待推送）」记录缺少本次独立验证，不能直接发布；请重新修复并完成验证',
    }
  }
  // 新发布只允许已经完成独立验证的两种状态；旧记录/恢复后的 verify_failed 不得借旧 verdict 通过。
  if (p.status !== 'verified' && p.status !== 'verify_partial') {
    return { ok: false, message: '当前流水线状态不允许发布：需要独立验证通过（verified 或 verify_partial）' }
  }
  if (!p.fixBranch || !p.fixCommit) {
    return { ok: false, message: '还没有可推送的修复提交' }
  }
  const verification = p.verification
  if (!verification || typeof verification !== 'object') {
    return { ok: false, message: '缺少与当前修复提交匹配的验证结果，请先完成验证（重新修复）' }
  }
  if (verification.analysisId !== p.analysisId || verification.fixCommit !== p.fixCommit) {
    return { ok: false, message: '缺少与当前修复提交匹配的验证结果，请先完成验证（重新修复）' }
  }
  if (!VERDICTS.includes(verification.verdict)) {
    return { ok: false, message: '验证结果无效，请重新验证' }
  }
  if (verification.verdict === 'failed') {
    return {
      ok: false,
      message: verification.reason ? `验证失败：${verification.reason}` : '验证失败，不能发布',
    }
  }
  // 配置了测试命令时，记录必须是针对当前 fixCommit 的执行结果。
  const testRun = verification.testRun
  if (testRun && typeof testRun === 'object' && testRun.configured === true
    && testRun.commit !== p.fixCommit) {
    return { ok: false, message: '验证结果中的测试命令提交与当前修复提交不一致，请重新验证' }
  }

  // 不信任持久化的 verdict：用存储的逐条 criteria 与 testRun 重算证据。
  const recomputed = computeVerdict({
    criteria: verification.criteria,
    testRun: verification.testRun,
    spec: p.spec,
  })
  if (recomputed !== verification.verdict) {
    return { ok: false, message: '验证结论与逐条证据不一致，请重新验证' }
  }
  if (recomputed === 'failed') {
    return { ok: false, message: '验证失败，不能发布' }
  }
  // SDD 启用时还必须存在与当前分析/修复提交匹配的文档变更记录，且覆盖每个目标的必需文档。
  if (p.sdd && p.sdd.enabled === true && !sddChangesAreCurrent(p)) {
    return { ok: false, message: '缺少当前修复提交的 SDD 文档变更记录，请重新修复' }
  }
  if (recomputed === 'partial') {
    const approval = p.publishApproval
    const hasApproval = Boolean(
      approval
      && typeof approval === 'object'
      && approval.analysisId === p.analysisId
      && approval.fixCommit === p.fixCommit,
    )
    if (confirmPartial !== true && !hasApproval) {
      return { ok: false, needsConfirm: true, message: '部分验证结果需要显式确认后才能发布' }
    }
    return { ok: true, verdict: 'partial' }
  }
  return { ok: true, verdict: 'verified' }
}

/** sddChanges 是否绑定当前 analysisId/fixCommit，并与 brief.featurePaths 一致且覆盖三份必需文档。 */
function sddChangesAreCurrent(pipeline) {
  const changes = pipeline.sddChanges
  if (!isObject(changes)) return false
  if (!pipeline.analysisId || !pipeline.fixCommit) return false
  if (changes.analysisId !== pipeline.analysisId || changes.fixCommit !== pipeline.fixCommit) return false
  if (!Array.isArray(changes.features) || changes.features.length === 0) return false
  const targets = Array.isArray(pipeline.brief?.featurePaths) ? pipeline.brief.featurePaths : []
  if (targets.length !== changes.features.length) return false
  const expected = new Set()
  for (const target of targets) {
    if (!isObject(target)) return false
    const path = text(target.path)
    const action = text(target.action)
    if (!path || (action !== 'modify' && action !== 'create')) return false
    expected.add(`${path.toLowerCase()}|${action}`)
  }
  if (expected.size !== targets.length) return false
  const seen = new Set()
  for (const feature of changes.features) {
    if (!isObject(feature)) return false
    const path = text(feature.path)
    const action = text(feature.action)
    const key = `${path.toLowerCase()}|${action}`
    if (!expected.has(key) || seen.has(key)) return false
    seen.add(key)
    if (!Array.isArray(feature.files)) return false
    const files = new Set(feature.files.map((file) => normalizeRepoPath(file)))
    for (const doc of REQUIRED_SDD_DOCS) {
      if (!files.has(`${path}/${doc}`)) return false
    }
  }
  return seen.size === expected.size
}

/** 按字符数截断（不追加省略号，保持内容可读）。 */
function limit(value, max) {
  const string = typeof value === 'string' ? value : value === undefined || value === null ? '' : String(value)
  return string.length > max ? string.slice(0, max) : string
}

const VERDICT_LABELS = { verified: '已验证', partial: '部分验证', failed: '验证失败' }
const CRITERION_LABELS = { pass: '通过', fail: '失败', unverified: '未验证' }
const VERIFY_BY_LABELS = { automated: '自动测试', manual: '人工检查' }

/** 深度脱敏对象里的所有字符串（供 PR 正文使用；不修改原对象）。 */
function redactTree(value, redact, depth = 0) {
  if (depth > 50) return value
  if (typeof value === 'string') {
    const replaced = redact(value)
    return typeof replaced === 'string' ? replaced : value
  }
  if (Array.isArray(value)) return value.map((item) => redactTree(item, redact, depth + 1))
  if (isObject(value)) {
    const result = {}
    for (const [key, child] of Object.entries(value)) result[key] = redactTree(child, redact, depth + 1)
    return result
  }
  return value
}

/** 测试命令结果的一行中文说明。 */
function testResultLabel(testRun) {
  if (!testRun || typeof testRun !== 'object' || testRun.configured !== true) {
    return '未配置测试命令（未运行测试命令）'
  }
  if (testRun.status === 'passed') return `退出码 ${testRun.exitCode ?? 0}，通过`
  if (testRun.timedOut === true || testRun.status === 'timed_out') return '超时'
  if (testRun.signal) return `被信号 ${testRun.signal} 终止`
  if (testRun.status === 'error') return `执行失败${testRun.note ? `：${limit(testRun.note, 200)}` : ''}`
  if (typeof testRun.exitCode === 'number') return `退出码 ${testRun.exitCode}，失败`
  if (testRun.status === 'not_run') return '未运行测试命令'
  return '未通过'
}

/**
 * 生成草稿 PR 正文。旧记录缺字段时不抛错、不出现 `undefined`。
 * @param {object | undefined} issue 问题记录。
 * @param {object | undefined} pipeline 流水线对象。
 * @param {{ redact?: (text: string) => string }} [options] 可选 redactor（生产路径传入已知 secret 擦除）。
 * @returns {string}
 */
export function buildPullRequestBody(issue, pipeline, options = {}) {
  const redact = options && typeof options.redact === 'function' ? options.redact : null
  // 先对输入树做脱敏，避免 secret 被字段级截断后只留下半个前缀而无法被最终替换匹配。
  const rawIssue = isObject(issue) ? issue : {}
  const rawPipeline = isObject(pipeline) ? pipeline : {}
  const iss = redact ? redactTree(rawIssue, redact) : rawIssue
  const p = redact ? redactTree(rawPipeline, redact) : rawPipeline
  const lines = []
  lines.push(`由自动修复流水线生成（问题 #${iss.id ?? ''}）。`)
  lines.push('')
  lines.push('## 问题')
  lines.push(limit(iss.summary || iss.title || '', 1500) || '（无）')
  if (iss.sourceText) {
    lines.push('')
    lines.push(`原始消息：${limit(iss.sourceText, 600)}`)
  }
  lines.push('')
  lines.push('## 分析摘要')
  lines.push(limit(p.summary || '', 1500) || '（无）')

  const sddChanges = isObject(p.sddChanges) ? p.sddChanges : undefined
  if (sddChanges && p.analysisId && p.fixCommit
    && sddChanges.analysisId === p.analysisId && sddChanges.fixCommit === p.fixCommit
    && Array.isArray(sddChanges.features) && sddChanges.features.length > 0) {
    lines.push('')
    lines.push('## SDD 文档变更')
    lines.push('')
    for (const feature of sddChanges.features) {
      if (!isObject(feature)) continue
      const path = limit(text(feature.path), 200)
      if (!path) continue
      const label = feature.action === 'create' ? '新建' : '修改'
      const files = Array.isArray(feature.files)
        ? feature.files.filter((file) => typeof file === 'string' && file.trim().length > 0).map((file) => limit(file, 300))
        : []
      lines.push(`- ${label} \`${path}\`：${files.length > 0 ? files.join('、') : '（无文档文件）'}`)
    }
  }

  const spec = isObject(p.spec) ? p.spec : undefined
  const verification = isObject(p.verification) ? p.verification : undefined
  const fixReport = isObject(p.fixReport) ? p.fixReport : undefined
  const specCriteria = spec && Array.isArray(spec.acceptanceCriteria) ? spec.acceptanceCriteria : []
  const verifiedCriteria = verification && Array.isArray(verification.criteria) ? verification.criteria : []
  const statusById = new Map(
    verifiedCriteria
      .filter((item) => isObject(item))
      .map((item) => [text(item.id), item]),
  )
  const specById = new Map(
    specCriteria
      .filter((item) => isObject(item))
      .map((item) => [text(item.id), item]),
  )

  if (spec) {
    lines.push('')
    lines.push('## 规格')
    lines.push(`期望行为：${limit(spec.desiredBehavior || '', 2000) || '（未填写）'}`)
    if (specCriteria.length > 0) {
      lines.push('')
      lines.push('验收标准：')
      for (const ac of specCriteria) {
        const id = text(ac.id)
        const result = statusById.get(id)
        const status = result ? text(result.status) : 'unverified'
        const checked = status === 'pass' ? 'x' : ' '
        const verifyBy = VERIFY_BY_LABELS[text(ac.verifyBy)] ?? '自动测试'
        const statusLabel = CRITERION_LABELS[status] ?? '未验证'
        const evidence = result ? limit(result.evidence || '', 500) : '没有验证记录'
        lines.push(`- [${checked}] ${id} ${limit(ac.text || '', 1000)}（${verifyBy}）— ${statusLabel}：${evidence}`)
      }
    }
    if (Array.isArray(spec.nonGoals) && spec.nonGoals.length > 0) {
      lines.push('')
      lines.push(`非目标：${spec.nonGoals.map((item) => limit(item, 300)).join('；')}`)
    }
    if (Array.isArray(spec.assumptions) && spec.assumptions.length > 0) {
      lines.push(`假设：${spec.assumptions.map((item) => limit(item, 300)).join('；')}`)
    }
  }

  if (verification) {
    lines.push('')
    lines.push('## 验证结论')
    lines.push(`总体结论：${VERDICT_LABELS[text(verification.verdict)] ?? '未知'}`)
    const testRun = isObject(verification.testRun) ? verification.testRun : undefined
    lines.push('')
    lines.push('### 测试命令')
    if (!testRun || testRun.configured !== true) {
      lines.push('未配置测试命令（未运行测试命令）')
    } else {
      lines.push(`测试命令：\`${limit(testRun.command || '', 500)}\``)
      lines.push(`结果：${testResultLabel(testRun)}`)
      const output = text(testRun.outputSummary)
      lines.push(`输出摘要：${output ? limit(output, 4000) : '（无输出）'}`)
    }
    if (verification.reason) {
      lines.push('')
      lines.push(`失败原因：${limit(verification.reason, 1500)}`)
    }
    const unverified = verifiedCriteria.filter((item) => isObject(item) && item.status === 'unverified')
    if (unverified.length > 0) {
      lines.push('')
      lines.push('## 未验证项')
      for (const item of unverified) {
        const id = text(item.id)
        const ac = specById.get(id)
        const acText = ac ? limit(ac.text || '', 1000) : ''
        lines.push(`- ${id} ${acText ? `${acText} — ` : ''}${limit(item.evidence || '', 500)}`)
      }
    } else if (text(verification.verdict) === 'partial') {
      lines.push('')
      lines.push('## 未验证项')
      lines.push('- 未配置通过全部自动检查所需的测试命令，整体仅为部分验证')
    }
  } else {
    lines.push('')
    lines.push('验证：无验证记录（升级前遗留）')
  }

  lines.push('')
  lines.push('## 修复说明')
  lines.push(limit(p.fixSummary || '', 2000) || '（无）')
  if (fixReport && Array.isArray(fixReport.implementations) && fixReport.implementations.length > 0) {
    lines.push('')
    lines.push('逐条实现说明：')
    for (const item of fixReport.implementations) {
      if (!isObject(item)) continue
      const evidence = item.evidence ? `（${limit(item.evidence, 200)}）` : ''
      lines.push(`- ${text(item.acId)}：${limit(item.implementation || '', 300)}${evidence}`)
    }
  }

  lines.push('')
  const files = Array.isArray(p.fixFiles) && p.fixFiles.length > 0
    ? p.fixFiles
    : (fixReport && Array.isArray(fixReport.files) ? fixReport.files : [])
  lines.push(`改动文件：${files.length > 0 ? files.map((file) => limit(file, 300)).join('、') : '（见 diff）'}`)
  const deviations = fixReport && Array.isArray(fixReport.deviations) ? fixReport.deviations : []
  lines.push(`偏差文件：${deviations.length > 0 ? deviations.map((file) => limit(file, 300)).join('、') : '无'}`)
  lines.push(`提交：${limit(p.fixCommit || '', 200)}`)
  lines.push(`分支：${limit(p.fixBranch || '', 200)}`)
  if (p.baseSha || (spec && spec.baseSha)) {
    lines.push(`基准：${limit(p.baseSha || spec.baseSha, 200)}`)
  }

  const body = lines.join('\n')
  const safeBody = redact ? redact(body) : body
  return safeBody.length > 60_000 ? safeBody.slice(0, 60_000) : safeBody
}
