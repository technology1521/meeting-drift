(function (root, factory) {
  'use strict'
  if (typeof module === 'object' && module.exports) module.exports = factory(require('../engine.js'))
  else root.DriftState = factory(root.DriftEngine)
})(globalThis,function (engine) {
  'use strict'
  const base = {
    date:'2027-03-08', time:'09:00', zones:['America/New_York','Europe/London','Asia/Shanghai'],
    weeks:5, duration:45, fold:'earlier', open:480, close:1200
  }
  const demos = {
    spring:{},
    gap:{date:'2027-03-07',time:'02:30',weeks:3},
    fold:{date:'2027-10-31',time:'01:30',weeks:3},
    island:{date:'2027-03-29',time:'09:00',weeks:3,zones:['Asia/Tokyo','Australia/Lord_Howe','Australia/Sydney']},
    midnight:{date:'2027-12-27',time:'00:15',weeks:3,zones:['Pacific/Kiritimati','Pacific/Honolulu','Asia/Kathmandu']}
  }
  function example(which) {
    if (!Object.hasOwn(demos,which)) throw Error('Unknown sample')
    const config = {...base,...demos[which]}
    return {...config,zones:config.zones.slice()}
  }
  function validate(config) {
    engine.plan(config)
    const {open,close} = config
    if (![open,close].every(n=>Number.isInteger(n) && n%30===0) || open<0 || close>1440 || open>=close)
      throw RangeError('Invalid hours')
    return config
  }
  function parse(fragment) {
    if (!fragment || fragment==='#') return example('spring')
    if (fragment.length>1400) throw RangeError('Invalid link')
    const params = new URLSearchParams(fragment.replace(/^#/,''))
    const fields = ['date','time','zones','weeks','duration','fold','open','close']
    if (Array.from(params).length!==fields.length || !fields.every(k=>params.has(k)))
      throw Error('Incomplete schedule')
    const value = Object.fromEntries(params)
    value.zones = value.zones.split(',')
    for (const key of ['weeks','duration','open','close']) {
      if (!/^\d{1,4}$/.test(value[key])) throw Error('Invalid value')
      value[key] = Number(value[key])
    }
    return validate(value)
  }
  function link(config,lang) {
    const {date,time,zones,weeks,duration,fold,open,close} = validate(config)
    const params = new URLSearchParams({date,time,zones:zones.join(','),weeks,duration,fold,open,close})
    return 'https://technology1521.github.io/meeting-drift/?lang='+(lang==='zh'?'zh':'en')+'#'+params
  }
  function delta(date,ref) {return Math.round((Date.parse(date)-Date.parse(ref))/86400000)}
  function startMinute(local,host) {
    return delta(local.date,host)*1440+60*Number(local.time.slice(0,2))+Number(local.time.slice(3))
  }
  function changes(rows) {
    let previous
    return rows.map(row=>{
      if (row.kind==='gap') return []
      const now = row.locals.map(item=>startMinute(item,row.date))
      const diff = now.map((n,i)=>previous?n-previous[i]:0)
      previous = now
      return diff
    })
  }
  return Object.freeze({example,parse,link,delta,changes})
})
