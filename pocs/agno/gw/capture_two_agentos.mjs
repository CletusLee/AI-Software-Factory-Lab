// Render only sanitized fixture output. Never include raw logs, headers or the registry.
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

process.chdir(fileURLToPath(new URL('.', import.meta.url)))
const require = createRequire(resolve('../../../agent-ui-delivery/package.json'))
const { chromium } = require('playwright-core')
const load = (name) => JSON.parse(readFileSync('.local/' + name + '.json', 'utf8'))
const registry = load('two-agentos-results')
const versioned = load('versioned-results')
const route = JSON.parse(
  readFileSync('.local/apisix.yaml', 'utf8').replace(/\s*#END\s*$/, '')
).routes.find((r) => r.id === 'gw-uat-knowledge')
const auth = route.plugins['forward-auth']
const escape = (v) =>
  String(v).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
const titles = {
  pending: '等待核准',
  approved: '雙方核准',
  unavailable: '訂閱資料表中斷',
  revoked: '撤銷授權',
  restored: '恢復授權',
  allow: '首次呼叫'
}
const matrix = (headers, rows) =>
  `<table><thead><tr>${headers.map((h) => '<th>' + escape(h) + '</th>').join('')}</tr></thead><tbody>${rows
    .map(
      (row) =>
        '<tr>' +
        row
          .map((v) => {
            const type = [200, 'COMPLETED', 'applied', '+1'].includes(v)
              ? 'ok'
              : [403, 503, 500, 'ERROR'].includes(v)
                ? 'bad'
                : ''
            return '<td class="' + type + '">' + escape(v) + '</td>'
          })
          .join('') +
        '</tr>'
    )
    .join('')}</tbody></table>`
mkdirSync('evidence', { recursive: true })
const browser = await chromium.launch({
  executablePath:
    process.env.GW_BROWSER_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true
})
try {
  const page = await browser.newPage({
    viewport: { width: 1120, height: 700 },
    deviceScaleFactor: 1.5
  })
  async function capture(name, label, title, description, table, footer) {
    await page.setContent(`<!doctype html><meta charset="utf-8"><style>
    *{box-sizing:border-box}body{margin:0;color:#182f46;font:20px "Microsoft JhengHei",sans-serif}
    main{border-top:7px solid #13857f;padding:36px 44px;background:#f5f8fb}
    header,footer{display:flex;justify-content:space-between;color:#476078;font:17px Consolas,"Microsoft JhengHei",sans-serif}
    strong{color:#076863;letter-spacing:1px}h1{font-size:34px;margin:23px 0 8px}p{margin:0 0 25px;color:#425971}
    table{width:100%;border-collapse:collapse;background:white;text-align:left}
    td,th{padding:15px 18px;border-bottom:1px solid #dce4ec}th{background:#18344d;color:white;font-size:18px}
    td:first-child,.ok,.bad{font-weight:bold}.ok{color:#007363}.bad{color:#b34225}
    footer{margin-top:22px;line-height:1.6}
    </style><main><header><strong>REMOTE AGENT　/　${escape(label)}</strong>AGNO-GW-LOCAL　·　UAT</header>
    <h1>${escape(title)}</h1><p>${escape(description)}</p>${table}<footer>${escape(footer)}</footer></main>`)
    await page.locator('main').screenshot({ path: 'evidence/' + name + '.png' })
  }
  await capture(
    'gateway-route',
    'APISIX',
    '入口、授權與轉送',
    '擷取自本機 APISIX 實際匯出的受管路由。',
    matrix(
      ['設定項', '匯出值'],
      [
        ['Route ID', route.id],
        ['Host', route.host],
        ['Methods / URIs', route.methods.join(', ') + '　' + route.uris.join('　')],
        ['forward-auth', auth.request_method + ' ' + auth.uri],
        [
          'allow_degradation / status_on_error',
          auth.allow_degradation + ' / ' + auth.status_on_error
        ],
        [
          'upstream / retries',
          Object.keys(route.upstream.nodes).join(', ') + ' / ' + route.upstream.retries
        ]
      ]
    ),
    '來源　.local/apisix.yaml　·　19081 與 19082 僅在閘道的網路命名空間內監聽。'
  )
  await capture(
    'registry-results',
    'REGISTRY',
    '撤權後，必要步驟失敗，Workflow 記錄 ERROR',
    'payment-review → impact-analysis　·　兩座 AgentOS 3.2.1',
    matrix(
      ['情境', 'Registry 版次', 'Workflow HTTP', 'Run 狀態', 'Provider 新增 Run'],
      registry.results.map((r) => [
        titles[r.case],
        r.revision,
        r.workflow.http,
        r.workflow.status,
        '+' + r.provider_new_runs
      ])
    ),
    registry.checkedAt.slice(0, 19) +
      ' UTC　·　來源 two_agentos_check.py　·　Provider 計數取自 SQLite'
  )
  await capture(
    'versioned-results',
    'VERSIONED',
    '一筆步驟訂閱，五種執行結果',
    'Registry 版次 ' +
      versioned.registryRevision +
      ' 全程固定　·　insurance 欄為另一租戶的 Metadata HTTP',
    matrix(
      ['情境', 'Gateway HTTP', 'Workflow HTTP', 'Provider 新增 Run', 'insurance'],
      versioned.results.map((r) => [
        titles[r.case],
        r.gateway,
        r.workflow_http,
        '+' + r.provider_new_runs,
        r.insurance_metadata
      ])
    ),
    versioned.checkedAt.slice(0, 19) +
      ' UTC　·　來源 versioned_check.py　·　已核對授權稽核與 Provider 實際執行筆數'
  )
  for (const [name, record] of [
    ['registry-results', registry],
    ['versioned-results', versioned]
  ]) {
    writeFileSync('evidence/' + name + '.json', JSON.stringify(record, null, 2) + '\n')
  }
} finally {
  await browser.close()
}
