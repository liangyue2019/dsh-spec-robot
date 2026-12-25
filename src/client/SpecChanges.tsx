/**
 * 「Spec 改动」只读视图：分析详情末尾与卡片按钮打开的抽屉共用同一份
 * `SpecChangesDisplay` 与同一个 `SpecChangesBlock`。
 *
 * 纯展示：不发送请求、不修改 pipeline/issue，也不授权任何写入。
 */
import React from 'react'
import { Button, Drawer, Tag } from 'antd'
import type { BriefFeatureDisplay, SddChangeDisplay, SpecChangesDisplay } from './pipelineView'

const INK = '#1f2329'
const INK_SECONDARY = '#8c8c8c'
const INK_TERTIARY = '#a6a6a6'
const BORDER = '#f0f0f0'

function actionColor(action: 'modify' | 'create'): string {
  return action === 'create' ? 'green' : 'blue'
}

function PlannedChanges({ planned }: { planned: BriefFeatureDisplay[] }) {
  return (
    <div style={{ marginTop: 6 }}>
      <div style={{ fontSize: 12, fontWeight: 600, color: INK }}>计划改动</div>
      {planned.map((feature, index) => (
        <div key={`${feature.action}-${feature.path}-${index}`} style={{ fontSize: 12, lineHeight: 1.55, marginTop: 3 }}>
          <Tag color={actionColor(feature.action)} style={{ marginInlineEnd: 4 }}>{feature.label}</Tag>
          <code style={{ wordBreak: 'break-all' }}>{feature.path}</code>
        </div>
      ))}
      <div style={{ fontSize: 11, color: INK_SECONDARY, marginTop: 3 }}>
        计划改动，点击修复后才会写入
      </div>
    </div>
  )
}

function ActualChanges({ actual }: { actual: SddChangeDisplay[] }) {
  return (
    <div style={{ marginTop: 6 }}>
      <div style={{ fontSize: 12, fontWeight: 600, color: INK }}>实际改动</div>
      {actual.map((feature, index) => (
        <div key={`${feature.action}-${feature.path}-${index}`} style={{ fontSize: 12, lineHeight: 1.55, marginTop: 3 }}>
          <Tag color={actionColor(feature.action)} style={{ marginInlineEnd: 4 }}>{feature.label}</Tag>
          <code style={{ wordBreak: 'break-all' }}>{feature.path}</code>
          <div style={{ fontSize: 11, color: INK_SECONDARY, wordBreak: 'break-all' }}>
            {feature.files.length > 0 ? feature.files.join('、') : '（无文档文件）'}
          </div>
        </div>
      ))}
    </div>
  )
}

function CandidateChanges({ candidates }: { candidates: string[] }) {
  return (
    <div style={{ marginTop: 6 }}>
      <div style={{ fontSize: 12, fontWeight: 600, color: INK }}>候选（未确定，非授权目标）</div>
      {candidates.map((path, index) => (
        <div key={`${path}-${index}`} style={{ fontSize: 12, lineHeight: 1.55, marginTop: 3 }}>
          <code style={{ wordBreak: 'break-all' }}>{path}</code>
        </div>
      ))}
      <div style={{ fontSize: 11, color: INK_TERTIARY, marginTop: 3 }}>
        仅展示，不计入改动数量，也不会成为写入目标
      </div>
    </div>
  )
}

/** 详情内与抽屉内共用的只读 Spec 文档改动区块。 */
export function SpecChangesBlock({ changes }: { changes: SpecChangesDisplay }) {
  const planned = Array.isArray(changes?.planned) ? changes.planned : []
  const actual = Array.isArray(changes?.actual) ? changes.actual : []
  const candidates = Array.isArray(changes?.candidates) ? changes.candidates : []
  if (planned.length === 0 && actual.length === 0 && candidates.length === 0) return null
  return (
    <div style={{ marginTop: 8, borderTop: `1px dashed ${BORDER}`, paddingTop: 6 }}>
      <div style={{ fontSize: 12, fontWeight: 600, color: INK }}>Spec 文档改动</div>
      {planned.length > 0 ? <PlannedChanges planned={planned} /> : null}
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
}: {
  open: boolean
  onClose: () => void
  changes: SpecChangesDisplay
}) {
  return (
    <Drawer
      placement="right"
      width={460}
      open={open}
      onClose={onClose}
      closable={false}
      destroyOnHidden
      title={(
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ flex: 1, fontSize: 14, fontWeight: 600 }}>Spec 改动</span>
          <Button
            type="text"
            size="small"
            title="关闭"
            aria-label="关闭"
            onClick={onClose}
          >
            ×
          </Button>
        </div>
      )}
      footer={(
        <div style={{ textAlign: 'right' }}>
          <Button size="small" onClick={onClose}>关闭</Button>
        </div>
      )}
      styles={{ body: { padding: '4px 18px 0' } }}
    >
      <SpecChangesBlock changes={changes} />
    </Drawer>
  )
}
