import React, { useState } from 'react'
import { Button, Input, Modal, theme } from 'antd'
import {
  BugOutlined, HomeOutlined, AppstoreOutlined, StarOutlined, HeartOutlined, BulbOutlined, BellOutlined, FlagOutlined,
  RocketOutlined, SearchOutlined, SettingOutlined, TagOutlined, RobotOutlined, CodeOutlined, GithubOutlined, BranchesOutlined,
  ApiOutlined, DatabaseOutlined, CloudServerOutlined, ToolOutlined, BuildOutlined, ExperimentOutlined, DeploymentUnitOutlined, ConsoleSqlOutlined,
  ProjectOutlined, IssuesCloseOutlined, AuditOutlined, SolutionOutlined, ScheduleOutlined, CalendarOutlined, ClockCircleOutlined, HistoryOutlined,
  CheckCircleOutlined, WarningOutlined, ExclamationCircleOutlined, SyncOutlined, FolderOutlined, FolderOpenOutlined, FileOutlined, FileTextOutlined,
  BookOutlined, ReadOutlined, SnippetsOutlined, ProfileOutlined, FilePdfOutlined, FileExcelOutlined, FileZipOutlined, SaveOutlined,
  BarChartOutlined, LineChartOutlined, PieChartOutlined, AreaChartOutlined, DashboardOutlined, FundOutlined, DotChartOutlined, TableOutlined,
  RiseOutlined, FallOutlined, MonitorOutlined, HeatMapOutlined, ShoppingCartOutlined, ShopOutlined, ShoppingOutlined, GiftOutlined,
  WalletOutlined, CreditCardOutlined, AccountBookOutlined, BankOutlined, CarOutlined, EnvironmentOutlined, GlobalOutlined, CustomerServiceOutlined,
  TeamOutlined, UserOutlined, UsergroupAddOutlined, ContactsOutlined, MessageOutlined, CommentOutlined, MailOutlined, SendOutlined,
  NotificationOutlined, ShareAltOutlined, WechatOutlined, QqOutlined, MobileOutlined, TabletOutlined, DesktopOutlined, LaptopOutlined,
  CameraOutlined, PictureOutlined, VideoCameraOutlined, AudioOutlined, WifiOutlined, ThunderboltOutlined, ControlOutlined, SafetyCertificateOutlined,
  CloseOutlined,
} from '@ant-design/icons'
import { iconGroups, iconLabels, panelInitial, searchIcons, type IconName } from './panelModel'

// 静态导入使打包器只保留精选图标，类型约束确保与搜索目录一致。
const glyphs = {
  BugOutlined, HomeOutlined, AppstoreOutlined, StarOutlined, HeartOutlined, BulbOutlined, BellOutlined, FlagOutlined,
  RocketOutlined, SearchOutlined, SettingOutlined, TagOutlined, RobotOutlined, CodeOutlined, GithubOutlined, BranchesOutlined,
  ApiOutlined, DatabaseOutlined, CloudServerOutlined, ToolOutlined, BuildOutlined, ExperimentOutlined, DeploymentUnitOutlined, ConsoleSqlOutlined,
  ProjectOutlined, IssuesCloseOutlined, AuditOutlined, SolutionOutlined, ScheduleOutlined, CalendarOutlined, ClockCircleOutlined, HistoryOutlined,
  CheckCircleOutlined, WarningOutlined, ExclamationCircleOutlined, SyncOutlined, FolderOutlined, FolderOpenOutlined, FileOutlined, FileTextOutlined,
  BookOutlined, ReadOutlined, SnippetsOutlined, ProfileOutlined, FilePdfOutlined, FileExcelOutlined, FileZipOutlined, SaveOutlined,
  BarChartOutlined, LineChartOutlined, PieChartOutlined, AreaChartOutlined, DashboardOutlined, FundOutlined, DotChartOutlined, TableOutlined,
  RiseOutlined, FallOutlined, MonitorOutlined, HeatMapOutlined, ShoppingCartOutlined, ShopOutlined, ShoppingOutlined, GiftOutlined,
  WalletOutlined, CreditCardOutlined, AccountBookOutlined, BankOutlined, CarOutlined, EnvironmentOutlined, GlobalOutlined, CustomerServiceOutlined,
  TeamOutlined, UserOutlined, UsergroupAddOutlined, ContactsOutlined, MessageOutlined, CommentOutlined, MailOutlined, SendOutlined,
  NotificationOutlined, ShareAltOutlined, WechatOutlined, QqOutlined, MobileOutlined, TabletOutlined, DesktopOutlined, LaptopOutlined,
  CameraOutlined, PictureOutlined, VideoCameraOutlined, AudioOutlined, WifiOutlined, ThunderboltOutlined, ControlOutlined, SafetyCertificateOutlined,
} satisfies Record<IconName, typeof BugOutlined>

export function PanelGlyph({ value, title = '' }: { value: string; title?: string }) {
  if (!value) return <span className="spec-robot-panel-initial">{panelInitial(title)}</span>
  const Icon = glyphs[value as IconName]
  return Icon ? <Icon /> : <>{value}</>
}

export function IconPicker({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const { token } = theme.useToken()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [group, setGroup] = useState('全部')
  const results = searchIcons(query, group)
  function choose(key: string) {
    onChange(key)
    setOpen(false)
  }
  return <div style={{ display: 'flex', gap: 4 }}>
    <Button style={{ flex: 1 }} aria-label={`选择面板图标，当前${iconLabels.get(value) ?? (value || '未选择')}`} onClick={() => { setQuery(''); setGroup('全部'); setOpen(true) }}>
      {value && <PanelGlyph value={value} />}{value ? iconLabels.get(value) ?? '原图标' : '选择图标'}
    </Button>
    {value && <Button icon={<CloseOutlined />} aria-label="清除图标" title="清除图标" onClick={() => choose('')} />}
    <Modal title="选择面板图标" open={open} centered width={460} destroyOnHidden onCancel={() => setOpen(false)}
      footer={<><Button onClick={() => choose('')}>不使用图标</Button><Button onClick={() => setOpen(false)}>取消</Button></>}>
      <Input autoFocus allowClear aria-label="搜索图标" prefix={<SearchOutlined />} placeholder="搜索中文或英文，如 机器人、Robot"
        value={query} onChange={e => setQuery(e.target.value)} />
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBlock: 12 }}>
        {['全部', ...Object.keys(iconGroups)].map(name => <Button key={name} size="small" aria-pressed={group === name}
          type={group === name ? 'primary' : 'text'} onClick={() => setGroup(name)}>{name}</Button>)}
      </div>
      <div key={`${group}:${query}`} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(44px,1fr))',
        gap: 6, maxHeight: '40vh', overflowY: 'auto', padding: 3 }}>
        {results.map(key => {
          const label = `${iconLabels.get(key)} · ${key}`
          return <Button key={key} title={label} aria-label={label} aria-pressed={value === key} type={value === key ? 'primary' : 'default'}
            style={{ height: 42, padding: 0, fontSize: 19 }} onClick={() => choose(key)}><PanelGlyph value={key} /></Button>
        })}
        {!results.length && <span role="status" style={{ gridColumn: '1 / -1', color: token.colorTextSecondary }}>未找到图标，请切换分类或更换关键词。</span>}
      </div>
    </Modal>
  </div>
}
