import { tr } from '../../i18n'
import { boxModel, type BoxConfig } from '../box/kit'

const ICON = {
  server: 'M4 4h16v6H4z M4 14h16v6H4z M7 7h.01 M7 17h.01',
  database: 'M5 6c0-3 14-3 14 0v12c0 3-14 3-14 0z M5 6c0 3 14 3 14 0 M5 12c0 3 14 3 14 0',
  cloud: 'M7 18a4 4 0 01-.5-8 6 6 0 0111.5 1.5A3.5 3.5 0 0117.5 18z',
  pc: 'M3 5h18v11H3z M9 20h6 M12 16v4',
  mobile: 'M7 3h10v18H7z M11 18h2',
  router: 'M3 13h18v6H3z M7 16h.01 M11 16h.01 M12 13V8 M8 6a6 6 0 018 0',
  firewall: 'M3 5h18v14H3z M3 10h18 M3 15h18 M9 5v5 M15 10v5 M9 15v4',
  balancer: 'M12 4v5 M12 9L5 19 M12 9l7 10 M12 9v10 M9 4h6',
  storage: 'M4 5h16v5H4z M4 14h16v5H4z M8 7.5h4 M8 16.5h4',
  user: 'M12 4a4 4 0 100 8 4 4 0 000-8z M4 21a8 8 0 0116 0',
  zone: 'M3 5h18v14H3z',
}

export const networkConfig: BoxConfig = {
  type: 'network',
  group: 'system',
  label: tr('システム構成図'),
  description: tr('サーバー・クラウド・ネットワークの全体像'),
  icon: ICON.server,
  size: { width: 110, height: 80 },
  nodeWord: tr('機器'),
  linkWord: tr('接続'),
  ends: true,
  hint: tr('空いている所をダブルクリックすると、機器やネットワークの枠を追加するアイコンが出ます'),
  next: (n) => (n.kind === 'zone' ? 'server' : n.kind),
  kinds: [
    { key: 'server', label: tr('サーバー'), icon: ICON.server, shape: 'icon', placeholder: tr('例: Webサーバー'), body: { label: tr('補足(OS・スペックなど)') }, puml: 'node' },
    { key: 'database', label: tr('データベース'), icon: ICON.database, shape: 'icon', placeholder: tr('例: 注文DB'), body: { label: tr('補足(OS・スペックなど)') }, puml: 'database' },
    { key: 'storage', label: tr('ストレージ'), icon: ICON.storage, shape: 'icon', placeholder: tr('例: S3'), puml: 'storage' },
    { key: 'balancer', label: tr('ロードバランサー'), icon: ICON.balancer, shape: 'icon', placeholder: tr('例: ALB'), puml: 'node' },
    { key: 'router', label: tr('ルーター'), icon: ICON.router, shape: 'icon', puml: 'node' },
    { key: 'firewall', label: tr('ファイアウォール'), icon: ICON.firewall, shape: 'icon', puml: 'node' },
    { key: 'cloud', label: tr('クラウド・インターネット'), icon: ICON.cloud, shape: 'icon', placeholder: tr('例: インターネット'), puml: 'cloud' },
    { key: 'pc', label: tr('PC'), icon: ICON.pc, shape: 'icon', puml: 'node' },
    { key: 'mobile', label: tr('スマートフォン'), icon: ICON.mobile, shape: 'icon', puml: 'node' },
    { key: 'user', label: tr('利用者'), icon: ICON.user, shape: 'icon', placeholder: tr('例: 顧客'), puml: 'actor' },
    { key: 'zone', label: tr('ネットワークの枠'), icon: ICON.zone, shape: 'zone', holds: true, placeholder: tr('例: VPC / DMZ'), puml: 'rectangle' },
  ],
  links: [
    { key: 'wired', label: tr('接続'), head: 'none' },
    { key: 'flow', label: tr('通信(向きあり)'), head: 'open' },
    { key: 'vpn', label: tr('VPN・無線'), dashed: true, head: 'none' },
  ],
}

export const networkModel = boxModel(networkConfig)
