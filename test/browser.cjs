'use strict'
const assert = require('node:assert/strict')
const path = require('node:path')
const {pathToFileURL} = require('node:url')
const {readFileSync} = require('node:fs')
const {chromium} = require('playwright')
const {parse,example} = require('../web/state.js')
const {plan} = require('../engine.js')
const {csv,text} = require('../export.js')
const channel = process.env.BROWSER_CHANNEL
const file = pathToFileURL(path.resolve(__dirname,'../docs/index.html')).href

async function test() {
  const browser = await chromium.launch({channel})
  const failures = []
  let downloads = 0
  try {
    const context = await browser.newContext({locale:'en-US',timezoneId:'Asia/Tokyo',offline:true,hasTouch:true})
    const page = await context.newPage()
    page.setDefaultTimeout(5200)
    page.on('pageerror',e=>failures.push(e.message))
    page.on('console',e=>{if (e.type()==='error') failures.push(e.text())})
    page.on('request',req=>{if (!req.url().startsWith('file:')) failures.push('Unexpected request')})
    await page.addInitScript(()=>{
      Object.defineProperty(navigator,'clipboard',{value:undefined,configurable:true})
    })
    const by = id=>page.locator('#'+id)
    const value = id=>by(id).inputValue()
    const click = id=>by(id).click()
    const select = (id,v)=>by(id).selectOption(v)
    const cell = (row,col)=>page.locator('tbody tr').nth(row).locator('td').nth(col)
    const label = (row,col)=>cell(row,col).locator('strong').innerText()
    const manual = async id=>{
      await click(id)
      const saved = await value('selection')
      await click('done')
      return saved
    }
    const save = async ext=>{
      const [d] = await Promise.all([page.waitForEvent('download',{timeout:15000}),click(ext)]).catch(error=>{
        console.error('Expected download',ext,'after',downloads,'completed exports')
        throw error
      })
      assert.equal(d.suggestedFilename(),'meeting-drift.'+ext)
      const data = readFileSync(await d.path())
      await d.delete()
      downloads++
      return data
    }
    const checkWidth = async width=>{
      await page.setViewportSize({width,height:835})
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),'overflow at '+width)
    }
    for (const lang of ['en','zh']) {
      await page.goto(file+'?lang='+lang)
      assert.equal(await page.locator('html').getAttribute('lang'),lang==='zh'?'zh-CN':'en')
      for (const width of [320,375,390,768,1024,1440]) {
        await checkWidth(width)
        assert(await page.locator('.scroll').evaluate(n=>n.clientWidth>=n.scrollWidth),'default table at '+width)
      }
      assert.deepEqual(await page.locator('.change strong').allTextContents(),['13:00','21:00','14:00'])
      await click('detail')
      assert.equal(await cell(0,0).locator('.offset').innerText(),'UTC−05:00')
      assert.equal(await cell(1,0).locator('.offset').innerText(),'UTC−04:00')
      await click('detail')
      for (const key of ['spring','gap','fold','island','midnight']) {
        await select('demo',key)
        const cfg = example(key)
        const rows = plan(cfg)
        assert.equal(await page.locator('tbody tr').count(),cfg.weeks)
        if (!await by('title').isVisible()) await page.locator('summary').click()
        await by('title').fill('PRIVATE 周会, sync 🌐')
        const link = new URL(await manual('share'))
        assert(!link.href.includes('PRIVATE'))
        assert.deepEqual(parse(link.hash),cfg)
        assert.equal(await manual('copy'),text(rows,cfg.zones,lang))
        assert.equal((await save('csv')).toString(),csv(rows,cfg.zones))
        const png = await save('png')
        assert.equal(png.toString('hex',0,8),'89504e470d0a1a0a')
        assert(png.readUInt32BE(16)>700)
        if (key==='gap') {
          assert(await by('ics').isDisabled())
          assert(await page.locator('tr.gap').isVisible())
          assert.match(await by('alert').innerText(),/2027-03-14/)
          continue
        }
        const ics = (await save('ics')).toString()
        assert.equal(ics.split('BEGIN:VEVENT').length-1,cfg.weeks)
        assert(ics.includes('SUMMARY:PRIVATE 周会\\, sync 🌐\r\n'))
        if (key==='spring') assert(ics.includes('DTSTART:20270315T130000Z'))
        if (key==='fold') {
          assert(ics.includes('DTSTART:20271107T053000Z'))
          assert(await by('fold').isVisible())
          await select('fold','later')
          const late = (await save('ics')).toString()
          assert(late.includes('DTSTART:20271107T063000Z'))
          assert(!late.includes('DTSTART:20271107T053000Z'))
        }
        if (key==='island') assert.match(await cell(1,1).innerText(),/−30/)
        if (key==='midnight') {
          assert.match(await label(0,1),/−1/)
          assert.match(await page.locator('tbody').innerText(),/2028/)
        }
      }
    }
    await click('reset')
    await click('find')
    assert.match(await by('verdict').innerText(),/ 0 /)
    await select('open','420')
    await select('close','1260')
    await click('find')
    assert.equal(await page.locator('#slots button').count(),1)
    assert.match(await by('slots').innerText(),/07:00/)
    await page.locator('#slots button').click()
    assert.equal(await value('time'),'07:00')
    const shared = new URL(await manual('share'))
    await page.goto(file+shared.search+shared.hash)
    assert.equal(await value('time'),'07:00')
    assert.equal(await value('open'),'420')
    assert.equal(await value('close'),'1260')
    assert.equal(await value('title'),'')
    await select('open','1380')
    assert(await by('find').isDisabled())
    assert(await by('share').isDisabled())
    await click('reset')
    await by('duration').fill('0')
    assert(await by('alert').isVisible())
    assert.equal(await page.locator('tbody tr').count(),0)
    for (const id of ['ics','csv','copy','png','share','find']) assert(await by(id).isDisabled())
    await by('duration').fill('45')
    await click('lang')
    assert.equal(await page.locator('html').getAttribute('lang'),'en')
    await by('mine').tap()
    assert.equal(await label(0,3),'23:00')
    await click('mine')
    assert(await by('zoneNote').isVisible())
    await by('add').tap()
    await by('search').fill('旧金山')
    await by('search').press('Enter')
    assert.equal(await label(0,4),'06:00')
    await select('host','Europe/London')
    assert.equal(await label(0,0),'09:00')
    assert.equal(await label(0,1),'04:00')
    await page.locator('.swap').first().click()
    assert.equal(await value('host'),'America/New_York')
    await page.locator('.cityName').first().click()
    await by('search').fill('Dubai')
    await by('search').press('Enter')
    assert.equal(await label(0,1),'18:00')
    for (const name of ['Sydney','Berlin','Honolulu']) {
      await click('add')
      await by('search').fill(name)
      await by('search').press('Enter')
    }
    assert(await by('add').isDisabled())
    await by('weeks').fill('12')
    await checkWidth(375)
    assert.equal(await page.locator('tbody td').count(),96)
    await page.locator('.remove').first().tap()
    assert(!await by('add').isDisabled())
    await click('add')
    await page.keyboard.press('Escape')
    assert(!await by('picker').isVisible())
    await click('back')
    await click('jump')
    assert(await by('host').evaluate(n=>n===document.activeElement))
    await page.goto(file+'?lang=en#date=invalid')
    assert(await by('badLink').isVisible())
    assert.equal(await label(0,1),'14:00')
    await click('reset')
    assert(!await by('badLink').isVisible())
    await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:{
      writeText:async s=>{window.copied=s}
    }}))
    await click('share')
    assert.deepEqual(parse(new URL(await page.evaluate(()=>window.copied)).hash),example('spring'))
    assert.deepEqual(failures,[])
    console.log(channel||'chromium',downloads,'offline downloads, two languages, five schedules and six widths')
  } finally {
    await browser.close()
  }
}
test().catch(e=>{ console.error(e); process.exitCode=1 })
