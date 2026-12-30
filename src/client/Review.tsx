import React, { useRef, useState } from 'react'
import { Alert, Button, Input, Modal, Radio, Space, Tag, theme } from 'antd'
import { decisionInput, feedbackForDisplay, platformLabel, reviewProjection, reviewInput } from './pipelineView'
import type { ReviewAction } from './pipelineView'
import type { Issue, IssuePipeline, JointRun, DecisionAnswer } from './types'

export function Feedback({ issue }: { issue: Issue }) {
  const { token } = theme.useToken()
  const [expanded, setExpanded] = useState(false)
  const { label, text, preview } = feedbackForDisplay(issue)
  if (!text) return null
  return (
    <div style={{ color: token.colorTextSecondary, fontSize: 13, whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>
      {label}：{expanded ? text : preview.replace(/\s+/g, ' ')}
      {preview !== text && <Button type="link" size="small" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
        {expanded ? '收起原文' : '查看全文'}
      </Button>}
    </div>
  )
}

export function SourceInfo({ issue }: { issue: Issue }) {
  const { token } = theme.useToken()
  const { reporter, conversation, pipeline } = issue
  if (!reporter && !conversation && !issue.botId && !issue.accountId && !pipeline?.sessionId && !issue.sourceText) return null
  return (
    <details style={{ fontSize: 12, color: token.colorTextSecondary, overflowWrap: 'anywhere' }}>
      <summary style={{ cursor: 'pointer' }}>{platformLabel(issue.platform)}{conversation?.startsWith('group:') ? ' 群聊' : ''} · 来源与会话</summary>
      {issue.botId && <div>机器人 ID：{issue.botId}</div>}
      {issue.accountId && <div>机器人账号：{issue.accountId}</div>}
      {reporter && <div>提交者：{reporter}</div>}
      {conversation && <div>来源：{conversation}</div>}
      {pipeline?.sessionId && <div>分析会话：{pipeline.sessionId}</div>}
      {issue.sourceText && issue.summary && issue.summary !== issue.sourceText && <div>问题摘要：{issue.summary}</div>}
    </details>
  )
}

// 折叠区同样会渲染到页面，不把地址凭据、命令参数或常见密钥写入 DOM。
export function safeReviewText(value?: string) {
  return (value ?? '')
    .replace(/-----BEGIN [^-]*PRIVATE KEY-----[\s\S]*?(?:-----END [^-]*PRIVATE KEY-----|$)/gi, '***')
    .replace(/(\w+:\/\/)[^\s/]+@/g, '$1***@')
    .replace(/(https?:\/\/[^\s?#]+)[?#][^\s]*/gi, '$1?***')
    .replace(/(?:gh[pousr]_|github_pat_|sk-)[\w-]{10,}/gi, '***')
    .replace(/(?:bearer\s+|(?:token|secret|password|passwd|authorization|api[_-]?key)["']?\s*(?:[:=]|\s)\s*)[^\r\n]+/gi, '***')
    .replace(/([a-z]:[\\/]Users[\\/]|\/(?:home|Users)\/)[^\\/\s]+/gi, '$1…')
}

export function StaleReview({ busy, onCancel }: { busy: boolean; onCancel: () => void }) {
  return <Modal open centered title="方案已失效" onCancel={onCancel} closable={!busy} maskClosable={false}
    footer={<Button disabled={busy} onClick={onCancel}>关闭</Button>}>
    流程、项目范围或权限已变化，请关闭后重新审阅。
  </Modal>
}

type Part = { projectId: string; name: string; assignment?: string; pipeline: IssuePipeline }
type Fields = ReturnType<typeof reviewInput>['fields']
type Props = { id: number; title: string; parts: Part[]; joint?: JointRun; busy: boolean; error: string; testWarning?: string
  decisionsOnly?: boolean; allowAnalyze: boolean; onCancel: () => void; submit: (fix: boolean, fields: Fields) => Promise<void> }

export function PlanReview({ id, title, parts, joint, busy, error, testWarning, decisionsOnly, allowAnalyze, onCancel, submit }: Props) {
  const { token } = theme.useToken()
  const record = joint ?? parts[0].pipeline
  const view = reviewProjection(record, parts.map(p => p.pipeline))
  const [draft, setDraft] = useState('')
  const [answers, setAnswers] = useState<DecisionAnswer[]>([])
  const [problem, setProblem] = useState('')
  const lock = useRef(false)
  const identity = JSON.stringify([id, joint?.runId, record.reviewVersion, parts.map(p => [p.projectId, p.name, p.pipeline.analysisId])])
  const initial = useRef(identity)
  if (initial.current !== identity) return <StaleReview busy={busy} onCancel={onCancel} />
  const disabled = busy
  const update = (answer: DecisionAnswer) => {
    setProblem('')
    setAnswers(values => [...values.filter(v => v.id !== answer.id),answer])
  }
  async function send(fix: boolean) {
    if (disabled || lock.current) return
    setProblem('')
    lock.current = true
    try {
      if (decisionsOnly && joint) await submit(false, decisionInput(joint, answers, draft).fields)
      else await submit(fix, reviewInput(record, answers, draft, fix).fields)
    } catch (e) { setProblem(e instanceof Error ? e.message : '提交失败，请重试。') }
    finally { lock.current = false }
  }
  const total = answers.reduce((n,a) => {
    const i = view.decisions.findIndex(d => d.id === a.id)
    return n + `${i+1}. ${'customText' in a ? a.customText.trim() : view.decisions[i]?.options[a.choiceIndex]?.label ?? ''}`.length + 1
  }, draft.trim().length) - (answers.length && !draft.trim() ? 1 : 0)
  const warning = problem || error
  const testHint = joint ? testWarning : !parts[0].pipeline.projectConfig?.testCommand?.trim() ? '缺少测试命令，最多部分验证。' : ''
  const remotes = parts.filter(p => p.pipeline.projectConfig?.repoUrl).map(p => p.name)
  return <Modal open centered width={decisionsOnly ? 620 : 780} title={<div style={{overflowWrap:'anywhere',paddingRight:28}}>#{id} · {decisionsOnly && '待选事项 · '}{safeReviewText(title)}</div>} onCancel={onCancel}
    closable={!busy} maskClosable={false} keyboard={!busy} styles={{body:{maxHeight:'min(65vh, calc(100dvh - 230px))',overflowY:'auto',paddingRight:8}}}
    footer={<div style={{display:'grid',gap:10}}>
      {warning && <Alert role="alert" type="error" message={safeReviewText(warning)} />}
      <Space wrap style={{justifyContent:'flex-end'}}>
        <Button disabled={busy} onClick={onCancel}>取消</Button>
        {allowAnalyze && <Button type={decisionsOnly ? 'primary' : 'default'} loading={decisionsOnly && busy} disabled={disabled} onClick={() => void send(false)}>{decisionsOnly ? '提交并重新分析' : '补充并重新分析'}</Button>}
        {!decisionsOnly && <Button type="primary" loading={busy} disabled={disabled} onClick={() => void send(true)}>{joint ? '确认并联合修复' : '确认方案并修复'}</Button>}
      </Space></div>}>
    <div style={{display:'grid',gridTemplateColumns:'minmax(0, 1fr)',gap:17,overflowWrap:'anywhere',lineHeight:1.7,whiteSpace:'pre-wrap'}}>
      <div style={{padding:12,borderRadius:token.borderRadiusLG,background:token.colorFillAlter}}>
        <b>{joint ? `本次涉及全部 ${parts.length} 个项目` : '本次修复项目'}：</b>{parts.map(p=>p.name).join('、')}
        {decisionsOnly ? <div>提交后将根据答复重新联合分析，替换当前方案。新方案仍需确认，不会启动修复或发布。</div> : <div>确认后启动{joint ? '协同修复和联合验证' : '修复和独立验证'}。{remotes.length
          ? `${joint ? '各项目及联合验收均完整通过' : '验证通过'}后，${remotes.join('、')} 将自动按仓库策略推送修复分支或创建草稿 PR，不会自动合并。`
          : '发布范围请核对下方执行环境。'}</div>}
        {!decisionsOnly && testHint && <div style={{color:token.colorWarningText}}>{testHint}</div>}
      </div>
      <PlanContent title={title} joint={joint} parts={parts} decisionsOnly={decisionsOnly} editor={{answers,update,disabled}} />
      <label>{decisionsOnly && !view.decisions.length ? '按题号填写答复（必填，请勿填写凭据）' : '其他补充要求（选填，请勿填写凭据）'}
        <Input.TextArea disabled={disabled} rows={3} value={draft} maxLength={1000} onChange={e=>{setDraft(e.target.value); setProblem('')}} />
      </label>
      <div style={{color:total>1000 ? token.colorError : token.colorTextSecondary,fontSize:13}}>答复合计 {total}/1000 字，将保存并发送给 Agent。{allowAnalyze && !decisionsOnly && '补充并重新分析将替换原方案、修复及验证记录，可能丢弃未推送的改动，不会启动修复。'}</div>
    </div>
  </Modal>
}

/** 卡片和确认弹窗使用相同的分区与快照；只有弹窗持有可编辑的答复。 */
export function PlanContent({title, joint, parts, editor, decisionsOnly}: Pick<Props, 'title' | 'joint' | 'parts' | 'decisionsOnly'> & {
  editor?: { answers: DecisionAnswer[]; update: (answer: DecisionAnswer) => void; disabled: boolean }
}) {
  const { token } = theme.useToken()
  const record = joint ?? parts[0].pipeline
  const view = reviewProjection(record, parts.map(p => p.pipeline))
  const need = joint && !joint.review?.need ? title : view.need || title
  const list = (items: string[], empty = '原方案未单列') => items.length
    ? <ul style={{ margin: 0, paddingInlineStart: 20 }}>{items.map((s,i) => <li key={i}>{safeReviewText(s)}</li>)}</ul>
    : <span style={{ color: token.colorTextSecondary }}>{empty}</span>
  const section = (name: string, content: React.ReactNode) => <section style={{ display:'grid',gap:6, minWidth: 0 }}>
    <strong style={{ color:token.colorTextHeading }}>{name}</strong>{content}</section>
  const questions = view.decisions.length ? view.decisions.map((d,i)=>{
        if (!editor) {
          const saved = record.reviewAnswers?.find(a => a.id === d.id)
          return <div key={d.id}>
            <b>{i+1}. {safeReviewText(d.question)}</b>
            {d.options.map((o,k) => <div key={k} style={{paddingInlineStart:16}}>
              {safeReviewText(o.label)} {k === d.recommendedIndex && <Tag color="blue">推荐</Tag>}
              {saved && 'choiceIndex' in saved && saved.choiceIndex === k && <Tag color="green">已选</Tag>}
              {o.impact && <span style={{color:token.colorTextSecondary}}> · {safeReviewText(o.impact)}</span>}
            </div>)}
            {saved && 'customText' in saved && <div>自定义答复：{safeReviewText(saved.customText)}</div>}
          </div>
        }
        const {answers, update, disabled} = editor
        const answer = answers.find(a=>a.id===d.id)
        const custom = answer && 'customText' in answer
        return <fieldset key={d.id} style={{minWidth:0,margin:0,padding:12,border:`1px solid ${token.colorBorderSecondary}`,borderRadius:8}}>
          <legend style={{fontWeight:600,fontSize:14,margin:0,color:token.colorText}}>{i+1}. {safeReviewText(d.question)} · 必答</legend>
          <Radio.Group style={{display:'grid',gap:8}} disabled={disabled} value={custom ? -1 : answer?.choiceIndex}
            onChange={e=>update(e.target.value===-1 ? {id:d.id,customText:''} : {id:d.id,choiceIndex:e.target.value})}>
            {d.options.map((o,k)=><Radio key={k} value={k}>{safeReviewText(o.label)} {k===d.recommendedIndex && <Tag color="blue">推荐</Tag>}
              {o.impact && <div style={{color:token.colorTextSecondary,fontSize:12}}>{safeReviewText(o.impact)}</div>}</Radio>)}
            <Radio value={-1}>自定义回答</Radio>
          </Radio.Group>
          {custom && <Input.TextArea aria-label={`第${i+1}题自定义回答`} disabled={disabled} value={answer.customText} maxLength={1000}
            onChange={e=>update({id:d.id,customText:e.target.value})} />}
        </fieldset>
      }) : view.questions.length ? <>{list(view.questions)}{editor && !decisionsOnly && <div>旧方案没有预设选项。可在下方按题号补充，留空确认表示按现有假设继续。</div>}</> : '无待决事项'
  if (decisionsOnly) return <>{questions}</>
  return <div style={{display:'grid',gridTemplateColumns:'minmax(0, 1fr)',gap:17,overflowWrap:'anywhere',lineHeight:1.7,whiteSpace:'pre-wrap'}}>
      {section('需求理解', safeReviewText(need))}
      {section('预期效果',list(view.effects.filter(effect => effect !== need)))}
      {section('实施方案',view.steps.length ? list(view.steps) : (record.summary !== need && safeReviewText(record.summary)) || '详见原方案与技术实现详情。')}
      {section('项目分工',parts.map(p=><div key={p.projectId}><Tag>{p.name}</Tag>{safeReviewText(p.assignment || p.pipeline.spec?.desiredBehavior || '本项目负责实施')}</div>))}
      {section('当前假设',list(view.assumptions,'未记录假设'))}
      {section('待决事项',questions)}
      {section('验收标准',list(view.criteria))}
      {section('影响范围及风险',list(view.risks,'未单列风险，请核对实施范围。'))}
      <details><summary style={{cursor:'pointer'}}>技术实现详情</summary>
        {joint?.summary && joint.review && <p>原始方案：{safeReviewText(joint.summary)}</p>}
        {joint?.contract && <p>跨项目约定：{safeReviewText(joint.contract)}</p>}
        {parts.map(({projectId,name,pipeline:p})=><div key={projectId} style={{display:'grid',gap:6,marginTop:12}}>
          <strong>{name}</strong>
          <div>{safeReviewText(p.plan?.rootCause || p.summary)}</div>
          {!!p.spec?.assumptions?.length && <><b>原分析假设</b>{list(p.spec.assumptions)}</>}
          {!!p.spec?.openQuestions?.length && <><b>原分析问题</b>{list(p.spec.openQuestions)}</>}
          {!!p.spec?.nonGoals?.length && <><b>不包含的改动</b>{list(p.spec.nonGoals)}</>}
          <b>改动范围</b>{list(p.plan?.changeScope ?? [])}
          <b>逐项验收方式</b>{list(p.spec?.acceptanceCriteria?.map(a=>`${a.id} · ${a.verifyBy==='manual'?'人工':'自动'}：${a.text}`) ?? [])}
          {!!p.plan?.risks?.length && <><b>项目风险</b>{list(p.plan.risks)}</>}
        </div>)}
      </details>
      <details><summary style={{cursor:'pointer'}}>执行环境</summary>{parts.map(({projectId,name,pipeline:p})=><div key={projectId} style={{marginTop:8}}>
        <b>{name}</b><div>仓库：{safeReviewText(p.projectConfig?.localPath || p.projectConfig?.repoUrl || p.spec?.repo || '未记录')}</div>
        <div>基线：{safeReviewText(p.baseBranch)} {safeReviewText(p.baseSha || p.ref || '未记录')}</div>
        <div>工作区：{safeReviewText(p.worktree || '未记录')}</div>
        {p.environment && <div>测试环境：{p.environment.available
          ? `已发现说明${p.environment.capabilities.length ? `（${p.environment.capabilities.join('、')}）` : ''}，不代表已运行`
          : '未发现可用说明'}</div>}
        <div>单仓测试：{p.projectConfig?.testCommand ? '已配置' : joint?.requiresIntegration ? '未配置，须由联调回执覆盖' : '未配置，最多部分验证'}</div>
        {joint?.requiresIntegration && p.projectConfig?.jointTestCommand && <div>联合测试：在本项目工作区执行</div>}
        <div>发布：{!p.projectConfig ? '未记录' : p.projectConfig.repoUrl
          ? `${safeReviewText(p.projectConfig.repoUrl)} · ${p.projectConfig.prMode === 'api' ? '草稿 PR' : '比对链接'}`
          : '仅本地，不推送'}</div></div>)}</details>
      {record.clarification && <div>分析时补充：{safeReviewText(record.clarification)}</div>}
      {record.answer && <div>{editor ? '上次答复' : '确认时答复'}：{safeReviewText(record.answer)}</div>}
    </div>
}

export function ReviewDialog({pipeline, projectName, projectId, assignment, onSubmit, ...props}: Omit<Props,'parts'|'submit'> & {
  projectName:string; projectId:string; assignment?:string; pipeline:IssuePipeline; onSubmit:(action:ReviewAction)=>Promise<void>
}) {
  return <PlanReview {...props} parts={[{projectId,name:projectName,assignment,pipeline}]} submit={async (fix,fields)=>{
    if (!pipeline.analysisId) throw new Error('缺少分析轮次。')
    await onSubmit(fix ? {kind:'fix',analysisId:pipeline.analysisId,confirmAssumptions:true,...fields}
      : {kind:'analyze',analysisId:pipeline.analysisId,...fields})
  }} />
}
