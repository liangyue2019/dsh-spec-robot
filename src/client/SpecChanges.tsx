/**
 * 「Spec 改动」只读视图：分析详情末尾与卡片按钮打开的抽屉共用同一份
 * `SpecChangesDisplay` 与同一个 `SpecChangesBlock`。
 *
 * 纯展示：不发送请求、不修改 pipeline/issue，也不授权任何写入。
 */
import React from 'react'
import { Button, Drawer, Tag, theme } from 'antd'
import { drawerInset } from './configModel'
import type { BriefFeatureDisplay, SddChangeDisplay, SpecChangesDisplay } from './pipelineView'
import type { IssuePipeline } from './types'

function actionColor(action: 'modify' | 'create'): string {
  return action === 'create' ? 'green' : 'blue'
}

function PlannedChanges({ planned, pipeline, hasActual }: {
  planned: BriefFeatureDisplay[]
  pipeline: IssuePipeline
  hasActual: boolean
}) {
  const { token } = theme.useToken()
  const evidence = pipeline.plan?.codeEvidence
  return (
    <div>
      <strong>计划改动</strong>
      {planned.map((feature) => {
        // 仅将本目录下明确引用的文件说明关联到目标，不把整体分析当作每项的理由。
        const match = Array.isArray(evidence) && evidence.find(item =>
          typeof item?.file === 'string' && item.file.startsWith(`${feature.path}/`)
          && !item.file.split('/').includes('..') && typeof item.note === 'string' && item.note.trim())
        return (
          <div key={feature.path} style={{ marginBlock: 4 }}>
            <Tag color={actionColor(feature.action)}>{feature.label}</Tag>
            <code>{feature.path}</code>
            {match && <div style={{ color: token.colorTextSecondary }}>
              依据：{match.note}（{match.file}{match.line ? `:${match.line}` : ''}）
            </div>}
          </div>
        )
      })}
      <div>计划文档：<code>spec.md</code>、<code>plan.md</code>、<code>tasks.md</code></div>
      {!hasActual && <div style={{ color: token.colorTextSecondary }}>计划改动，点击修复后才会写入</div>}
    </div>
  )
}

function ActualChanges({ actual }: { actual: SddChangeDisplay[] }) {
  const { token } = theme.useToken()
  return (
    <div>
      <strong>实际改动</strong>
      {actual.map((feature, index) => (
        <div key={`${feature.action}-${feature.path}-${index}`} style={{ marginTop: 4 }}>
          <Tag color={actionColor(feature.action)}>{feature.label}</Tag>
          <code>{feature.path}</code>
          <div style={{ color: token.colorTextSecondary }}>
            {feature.files.length > 0 ? feature.files.join('、') : '（无文档文件）'}
          </div>
        </div>
      ))}
    </div>
  )
}

function CandidateChanges({ candidates }: { candidates: string[] }) {
  const { token } = theme.useToken()
  return (
    <div>
      <strong>候选（未确定，非授权目标）</strong>
      {candidates.map((path, index) => (
        <div key={`${path}-${index}`}><code>{path}</code></div>
      ))}
      <div style={{ color: token.colorTextSecondary }}>
        仅展示，不计入改动数量，也不会成为写入目标
      </div>
    </div>
  )
}

/** 详情内与抽屉内共用的只读 Spec 文档改动区块。 */
export function SpecChangesBlock({ changes, pipeline, inDrawer = false }: {
  changes: SpecChangesDisplay
  pipeline: IssuePipeline
  inDrawer?: boolean
}) {
  const { token } = theme.useToken()
  const planned = Array.isArray(changes?.planned) ? changes.planned : []
  const actual = Array.isArray(changes?.actual) ? changes.actual : []
  const candidates = Array.isArray(changes?.candidates) ? changes.candidates : []
  if (!changes?.hasChanges) return null
  const goal = pipeline.spec?.desiredBehavior
  return (
    <div style={{
      display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 10, overflowWrap: 'anywhere',
      fontSize: token.fontSizeSM, lineHeight: 1.6, color: token.colorText,
      ...(!inDrawer && { marginTop: 8, borderTop: `1px dashed ${token.colorBorderSecondary}`, paddingTop: 8 }),
    }}>
      {!inDrawer && <strong>Spec 文档改动</strong>}
      {typeof goal === 'string' && goal.trim() && <div><strong>本次目标：</strong>{goal}</div>}
      {planned.length > 0 ? <PlannedChanges planned={planned} pipeline={pipeline} hasActual={actual.length > 0} /> : null}
      {actual.length > 0 ? <ActualChanges actual={actual} /> : null}
      {candidates.length > 0 ? <CandidateChanges candidates={candidates} /> : null}
    </div>
  )
}

/** 只读的「Spec 改动」右侧抽屉（关闭按钮自绘，Esc/遮罩沿用 antd Drawer 默认行为）。 */
export function SpecChangesDrawer({
  open,
  onClose,
  changes,
  pipeline,
}: {
  open: boolean
  onClose: () => void
  changes: SpecChangesDisplay
  pipeline: IssuePipeline
}) {
  return (
    <Drawer
      rootStyle={drawerInset}
      placement="right"
      width={460}
      open={open}
      onClose={onClose}
      closable={false}
      destroyOnHidden
      title={(
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Button
            type="text"
            style={{ flexShrink: 0, fontSize: 20 }}
            title="关闭"
            aria-label="关闭"
            onClick={onClose}
          >
            ×
          </Button>
          <span>Spec 改动</span>
        </div>
      )}
      footer={(
        <div style={{ textAlign: 'right' }}>
          <Button size="small" onClick={onClose}>关闭</Button>
        </div>
      )}
      styles={{ wrapper: { maxWidth: '100vw' }, header: { padding: '12px 14px' }, body: { padding: 18 } }}
    >
      <SpecChangesBlock changes={changes} pipeline={pipeline} inDrawer />
    </Drawer>
  )
}
