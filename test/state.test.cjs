'use strict'
const {test} = require('node:test')
const assert = require('node:assert/strict')
const {plan} = require('../engine.js')
const {example,changes,link,parse} = require('../web/state.js')

test('Shared schedules restore all five cases without exporting the title or other fields',()=>{
  for (const key of ['spring','fold','gap','island','midnight']) {
    const cfg = example(key)
    const url = new URL(link({...cfg,title:'private title',name:'private name'},'zh'))
    assert.equal(url.origin,'https://technology1521.github.io')
    assert.equal(url.pathname,'/meeting-drift/')
    assert.equal(url.search,'?lang=zh')
    assert(!url.href.includes('private'))
    assert.deepEqual(parse(url.hash),cfg)
  }
})

test('Broken or ambiguous links fail as a whole',()=>{
  const params = new URLSearchParams(new URL(link(example('spring'),'en')).hash.slice(1))
  for (const [key,value] of [['zones','UTC,UTC'],['zones','Bad/Zone'],['date','2027-02-29'],
    ['open','481'],['close','480'],['duration','5.5'],['fold','both'],['weeks','13'],['weeks','1e1']]) {
    const next = new URLSearchParams(params)
    next.set(key,value)
    assert.throws(()=>parse('#'+next))
  }
  for (const value of ['#date=2027-03-12','#'+params+'&weeks=5','#'+params+'&title=x','#'+'x'.repeat(1401)])
    assert.throws(()=>parse(value))
})

test('Compare against the previous valid week, including half-hour changes',()=>{
  assert.deepEqual(changes(plan(example('spring'))),[
    [0,0,0],[0,-60,-60],[0,0,0],[0,60,0],[0,0,0]
  ])
  assert.deepEqual(changes(plan(example('gap'))),[[0,0,0],[],[0,-60,-60]])
  assert.deepEqual(changes(plan(example('island')))[1],[0,-30,-60])
})

test('A shift across midnight is measured relative to the host date',()=>{
  const cfg = {...example('spring'),time:'19:30',weeks:2}
  const rows = plan(cfg)
  assert.equal(rows[0].locals[1].time,'00:30')
  assert.equal(rows[1].locals[1].time,'23:30')
  assert.equal(changes(rows)[1][1],-60)
})
