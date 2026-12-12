import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

const cases = [
  ['Improves',0,1,'Improved'],
  ['Regresses',1,0,'Regression'],
  ['Stable',1,1,'Unchanged'],
  ['Unscored',1,null,'Missing score'],
  ['Left only',1,null,'One-sided'],
  ['Right only',null,0,'One-sided']
]

// Ingestion is asynchronous. Check the actual read path through the POC,
// not just the SDK's acknowledgement of a queued write.
export async function verifyDetails({experimentUrl,headers,report,check}) {
  const get = async url => {
    const response = await fetch(url,{headers,redirect:'error',signal:AbortSignal.timeout(20000)})
    assert.equal(response.status,200)
    return response.json()
  }
  const start = Date.now()
  let last
  do {
    try {
      const list = await get(experimentUrl)
      report.probes.experiments = list.data.length
      assert.equal(list.data.length,2)
      assert.equal(list.meta.dataset_count,1)
      const details = await Promise.all(['A','B'].map(variant => {
        const run = list.data.find(item => item.metadata.variant === variant)
        assert.equal(run.dataset_name,'Synthetic comparison')
        assert.equal(run.name,'Review '+variant+' + sample')
        return get([experimentUrl,encodeURIComponent(run.dataset_name),encodeURIComponent(run.name)].join('/'))
      }))
      const items = details.flatMap(detail => detail.items)
      report.probes.counts = {
        sides:details.map(detail => detail.items.length),
        distinctItems:new Set(items.map(item => item.dataset_item_id)).size,
        outputs:items.filter(item => item.actual_output != null).length,
        scores:items.reduce((count,item) => count + item.scores.length,0),
        traces:new Set(items.filter(item => item.trace_id && item.trace_url).map(item => item.trace_id)).size
      }
      assert.deepEqual(report.probes.counts,{sides:[5,5],distinctItems:6,outputs:10,scores:9,traces:10})
      for (const [name,a,b] of cases) {
        const pair = details.map(detail => detail.items.find(item => item.metadata.scenario === name))
        if (name.endsWith('only')) assert.equal(pair.filter(Boolean).length,1)
        else assert.equal(pair[0].dataset_item_id,pair[1].dataset_item_id)
        for (const [index,item] of pair.entries()) {
          const variant = index ? 'B' : 'A'
          const score = index ? b : a
          if (!item) { assert.equal(score,null); continue }
          assert.equal(item.actual_output,variant+' answer for '+name)
          assert.equal(item.scores.length,score === null ? 0 : 1)
          if (score !== null) {
            assert.equal(item.scores[0].name,'outcome_correct')
            assert.equal(item.scores[0].value,score)
            assert.equal(item.scores[0].comment,variant+' judgement on '+name)
          }
        }
      }
      check('AgentOS returned both details, 10 outputs, 9 scores and 10 trace links')
      return
    } catch (error) { last = error }
    console.log('Waiting for ingestion',report.probes.experiments,report.probes.counts)
    await delay(3000)
  } while (Date.now()-start < 75000)
  throw last
}

export async function compare({page,report,check,out}) {
  const text = (locator,value) => locator.getByText(value,{exact:true})
  const button = name => page.getByRole('button',{name,exact:true})
  const article = page.locator('article').filter({has:text(page,'A / Baseline')})
  const side = name => article.locator('section').filter({has:text(page,name)})
  const left = side('A / Baseline')
  const right = side('B / Candidate')
  const selectCase = async name => {
    await button(name).click()
    await article.getByRole('heading',{name,exact:true}).waitFor()
  }
  await text(page,'4 / 6').waitFor()
  await text(page,'A → B mean · 3 numeric pairs').waitFor()
  await text(page,'0.667 → 0.667').waitFor()
  for (const [name,a,b,change] of cases) {
    const row = page.getByRole('row').filter({has:button(name)})
    await text(row,change).waitFor()
    for (const [idx,value] of [a,b].entries())
      assert.equal(await row.locator('td').nth(idx+1).innerText(),String(value ?? '—'))
    await selectCase(name)
    await text(article,change).waitFor()
    const prompt = name.endsWith('only') ? 'Same input' : name
    await text(article,'Question '+prompt).waitFor()
    await text(article,'Expected '+prompt).waitFor()
    for (const [panel,variant,score] of [[left,'A',a],[right,'B',b]]) {
      if (score === null && name.endsWith('only')) {
        await text(panel,'This dataset item is missing from the selected '+variant+' run.').waitFor()
        assert.equal(await panel.getByText(/answer for/).count(),0)
        continue
      }
      await text(panel,variant+' answer for '+name).waitFor()
      await text(panel,'Langfuse trace').waitFor()
      if (score === null) await text(panel,'No score was returned for this item.').waitFor()
      else {
        await text(panel,'outcome_correct').waitFor()
        await text(panel,String(score)).waitFor()
        await text(panel,variant+' judgement on '+name).waitFor()
      }
    }
  }
  check('UI verifies 4 paired cases, 2 distinct one-sided IDs, 3 numeric pairs and 1 missing score')
  await selectCase('Improves')
  await article.screenshot({path:resolve(out,'factory-ab-desktop.png')})
  const filter = page.getByLabel('Show cases')
  await filter.selectOption('one-sided')
  await button('Improves').waitFor({state:'hidden'})
  assert.equal(await page.locator('tbody button[aria-pressed]').count(),2)
  await filter.selectOption('regression')
  await selectCase('Regresses')
  const currentID = await article.locator('h3 + p').innerText()
  await page.waitForURL(url => url.searchParams.get('experiment_filter') === 'regression' &&
    url.searchParams.get('experiment_case') === currentID && url.searchParams.get('eval_source') === 'experiments')
  const params = () => new URL(page.url()).searchParams
  const ids = () => ['experiment_a','experiment_b','experiment_case','experiment_filter'].map(key => params().get(key))
  const bookmark = ids()
  assert(bookmark.every(Boolean))
  await page.getByRole('tab',{name:'AgentOS Evaluations',exact:true}).click()
  await article.waitFor({state:'detached'})
  // nuqs renders the new tab before its batched history write is committed.
  await page.waitForURL(url => url.searchParams.get('eval_source') === 'native')
  await page.goBack()
  await page.waitForURL(url => url.searchParams.get('eval_source') === 'experiments')
  await text(left,'A answer for Regresses').waitFor()
  await text(right,'B answer for Regresses').waitFor()
  assert.deepEqual(ids(),bookmark)
  check('Browser Back restores the selected A/B pair, case and filter')
  await page.setViewportSize({width:375,height:844})
  await filter.selectOption('all')
  await selectCase('Unscored')
  await text(right,'No score was returned for this item.').waitFor()
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  for (const panel of [left,right]) {
    const box = await panel.boundingBox()
    assert(box.x >= 0 && box.x + box.width <= 375)
  }
  // Keep the sticky navigation clear of the article in the evidence crop.
  await page.setViewportSize({width:375,height:1040})
  await article.evaluate(element => element.scrollIntoView({block:'center',behavior:'instant'}))
  await article.screenshot({path:resolve(out,'factory-ab-unscored-375.png')})
  await selectCase('Right only')
  await text(left,'This dataset item is missing from the selected A run.').waitFor()
  await text(right,'B answer for Right only').waitFor()
  await article.evaluate(element => element.scrollIntoView({block:'center',behavior:'instant'}))
  await article.screenshot({path:resolve(out,'factory-ab-single-375.png')})
  await page.setViewportSize({width:375,height:844})
  check('375px displays missing scores and one-sided items without horizontal page overflow')
  const choice = page.getByLabel('B / Candidate run')
  await choice.selectOption('')
  await text(right,'No B run is available for this comparison scope.').waitFor()
  await text(page,'No comparable numeric scores').waitFor()
  await choice.selectOption(bookmark[1])
  await text(page,'4 / 6').waitFor()
  await selectCase('Stable')
  await text(right,'B answer for Stable').waitFor()
  check('Removing and restoring variant B clears stale output, then restores the pair')
  assert(Object.keys(report.requests['Synthetic A and B']).some(key => key === 'GET /factory/experiments/runs/{dataset}/{run} 200'))
}
