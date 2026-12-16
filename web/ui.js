'use strict'
;(() => {
  const $ = id=>document.getElementById(id)
  const el = (tag,cls='',text='')=>{
    const n = document.createElement(tag)
    if (cls) n.className = cls
    n.textContent = text
    return n
  }
  const pad = n=>String(n).padStart(2,'0')
  const hhmm = n=>pad(Math.floor(n/60))+':'+pad(n%60)
  const utc = n=>'UTC'+(n>=0?'+':'−')+hhmm(Math.abs(n))
  const canonical = zone=>new Intl.DateTimeFormat('en',{timeZone:zone}).resolvedOptions().timeZone
  const query = new URLSearchParams(location.search)
  const locale = query.get('lang') || navigator.language
  const presets = ['UTC','America/New_York','Europe/London','Asia/Shanghai','Asia/Tokyo',
    'America/Los_Angeles','Australia/Sydney','Asia/Singapore','Asia/Kolkata','Europe/Paris',
    'Asia/Kathmandu','Australia/Lord_Howe','Pacific/Kiritimati','Pacific/Honolulu']
  const known = Array.from(new Set(presets.map(canonical).concat(Intl.supportedValuesOf('timeZone'))))
  const params = ['date','time','weeks','duration','fold','open','close']
  let lang = /^zh\b/i.test(locale)?'zh':'en'
  let words, zones, rows, details = false, bad = false, editing = -1, toastId
  const cityKey = z=>z.split('/').at(-1)
  const city = z=>(lang==='zh' && DriftCities[cityKey(z)]) || cityKey(z).replaceAll('_',' ')
  const indicator = (target,msg)=>{
    $(target).textContent = msg
    $(target).hidden = !msg
  }
  const flash = msg=>{
    clearTimeout(toastId)
    indicator('snack',msg)
    toastId = setTimeout(()=>indicator('snack',''),3000)
  }
  function config() {
    return {date:$('date').value,time:$('time').value,weeks:$('weeks').valueAsNumber,
      duration:$('duration').valueAsNumber,fold:$('fold').value,zones:zones.slice(),
      open:Number($('open').value),close:Number($('close').value)}
  }
  function translate() {
    words = DriftText[lang]
    document.documentElement.lang = lang==='zh'?'zh-CN':'en'
    document.title = words.page
    $('lang').textContent = lang==='zh'?'English':'中文'
    $('lang').lang = lang==='zh'?'en':'zh'
    for (const node of document.querySelectorAll('[data-t]')) node.textContent = words[node.dataset.t]
    $('title').placeholder = lang==='zh'?'每周例会':'Weekly meeting'
    $('share').title = words.share
    $('share').setAttribute('aria-label',words.share)
    indicator('badLink',bad?words.bad:'')
  }
  function action(label,title,cls,handler) {
    const button = el('button',cls,label)
    button.title = title
    button.setAttribute('aria-label',title)
    button.onclick = handler
    return button
  }
  function exchange(index) {
    const previous = zones[0]
    zones[0] = zones[index]
    zones[index] = previous
    editZones()
    $('host').focus()
  }
  function drawZones() {
    const all = Array.from(new Set([...zones,...known]))
    $('host').replaceChildren(...all.map(z=>new Option((lang==='zh'?city(z)+' · ':'')+z,z)))
    $('host').value = zones[0]
    $('zoneCount').textContent = zones.length+' / 8'
    $('guests').replaceChildren()
    zones.forEach((zone,index)=>{
      if (!index) return
      const li = el('li')
      const label = action(city(zone),words.change+' · '+zone,'cityName',()=>pick(index))
      label.append(el('small','',zone))
      li.append(label,action('↑',words.promote+' · '+city(zone),'swap',()=>exchange(index)),
        action('×',words.remove+' · '+city(zone),'remove',()=>{
          zones.splice(index,1)
          editZones()
          const remaining = document.querySelectorAll('.remove')
          const next = remaining[index-1] || remaining[index-2] || $('add')
          next.focus()
        }))
      $('guests').append(li)
    })
    $('add').disabled = $('mine').disabled = zones.length>=8
    indicator('zoneNote','')
  }
  function editZones() {
    drawZones()
    $('plan').parentElement.scrollLeft = 0
    edited()
  }
  function showChoices() {
    const list = $('choices')
    const norm = s=>s.toLowerCase().replace(/[\s_/-]+/g,'')
    const search = norm($('search').value)
    const buttons = []
    const used = zones.map(canonical)
    for (const z of known) {
      const key = cityKey(z)
      const terms = [z,DriftCities[key],DriftAliases[key]].filter(Boolean)
      if (search && !terms.some(s=>norm(s).includes(search))) continue
      const option = action(city(z),city(z)+' · '+z,'',()=>{
        if (editing<0) zones.push(z)
        else zones[editing] = z
        $('picker').close()
        editZones()
        if (editing>=0) document.querySelectorAll('.cityName')[editing-1]?.focus()
        else if ($('add').disabled) document.querySelectorAll('.cityName')[zones.length-2]?.focus()
      })
      option.append(el('small','',z))
      option.disabled = used.includes(z)
      buttons.push(option)
    }
    list.replaceChildren(...(buttons.length?buttons:[el('p','',words.noCity)]))
    list.scrollTop = 0
  }
  function pick(index) {
    editing = index
    $('pickerTitle').textContent = index<0?words.picker:words.edit
    $('search').value = ''
    showChoices()
    $('picker').showModal()
    $('search').focus()
  }
  $('search').oninput = showChoices
  $('search').onkeydown = event=>{
    if (event.key==='Enter' && !event.isComposing) {
      event.preventDefault()
      $('choices').querySelector('button:enabled')?.click()
    }
  }
  $('cancel').onclick = ()=>$('picker').close()
  $('done').onclick = ()=>$('manual').close()
  $('add').onclick = ()=>pick(-1)
  $('host').onchange = ()=>{
    const zone = $('host').value
    const existing = zones.map(canonical).indexOf(canonical(zone))
    if (existing>=0) return exchange(existing)
    zones[0] = zone
    editZones()
  }
  $('mine').onclick = ()=>{
    try {
      const zone = new Intl.DateTimeFormat().resolvedOptions().timeZone
      DriftEngine.local(Date.now(),zone)
      if (zones.map(canonical).includes(canonical(zone))) return indicator('zoneNote',words.present)
      zones.push(zone)
      editZones()
    } catch {
      indicator('zoneNote',words.unknown)
    }
  }
  function dial(time) {
    const svg = (tag,props)=>{
      const n = document.createElementNS('http://www.w3.org/2000/svg',tag)
      for (const [k,v] of Object.entries(props)) n.setAttribute(k,v)
      return n
    }
    const [h,m] = time.split(':').map(Number)
    const face = svg('svg',{class:'clock',viewBox:'0 0 40 40','aria-hidden':'true',stroke:'currentColor','stroke-width':2})
    face.append(svg('circle',{cx:20,cy:20,r:18,fill:'#fffefa'}))
    for (const [angle,end] of [[h*30+m/2,11],[m*6,6]]) {
      face.append(svg('path',{d:'M20 20V'+end,transform:'rotate('+angle+' 20 20)','stroke-linecap':'round','stroke-width':2.8}))
    }
    face.append(svg('circle',{cx:20,cy:20,r:3.2,fill:'#fc693d','stroke-width':1.3}))
    return face
  }
  function dayTag(date,host) {
    const n = DriftState.delta(date,host)
    if (!n) return ''
    return (n>0?'+':'−')+Math.abs(n)+(lang==='zh'?'天':'d')
  }
  function dates(date) {
    const stamp = Date.parse(date+'T12:00Z')
    const fmt = options=>new Intl.DateTimeFormat(lang==='zh'?'zh-CN':'en-US',{timeZone:'UTC',...options}).format(stamp)
    return [fmt({month:'short',day:'numeric'}),fmt({weekday:'short'})]
  }
  function displayCell(local,index,host,change) {
    const td = el('td',[index===0?'host':'',change?'change':''].join(' ').trim())
    const strong = el('strong','',local.time)
    const day = dayTag(local.date,host)
    if (day) strong.append(el('sup','',day))
    td.append(strong)
    if (change) {
      const shift = (change<0?'−':'+')+Math.abs(change)+(lang==='zh'?' 分':'m')
      td.append(el('span','step',shift))
    }
    const end = el('small','','→ '+local.endTime)
    const until = dayTag(local.endDate,host)
    if (until) end.append(' '+until)
    td.append(end)
    const crosses = local.offset!==local.endOffset
    if (details || crosses) {
      td.append(el('span','offset',utc(local.offset)))
      if (crosses) td.append(el('span','offset','→ '+utc(local.endOffset)))
    }
    td.title = local.zone+' · '+local.date+' '+local.time+' '+utc(local.offset)+
      ' → '+local.endDate+' '+local.endTime+' '+utc(local.endOffset)
    return td
  }
  function displayTable(cfg) {
    const zh = lang==='zh'
    const first = rows.find(x=>x.locals.length)
    const changes = DriftState.changes(rows)
    const [,weekday] = dates(cfg.date)
    const head = el('thead')
    const labels = el('tr')
    const year = cfg.date.slice(0,4)
    $('resultTitle').textContent = city(zones[0])+' · '+weekday+' '+cfg.time+' · '+cfg.duration+(zh?' 分钟':' min')
    const corner = el('th','',words.label)
    corner.scope = 'col'
    corner.append(el('small','',year))
    labels.append(corner)
    zones.forEach((z,i)=>{
      const th = el('th',i===0?'host':'')
      th.scope = 'col'
      th.title = z
      const box = el('div','city')
      if (first) box.append(dial(first.locals[i].time))
      box.append(el('span','',city(z)))
      th.append(box)
      labels.append(th)
    })
    head.append(labels)
    const body = el('tbody')
    rows.forEach((row,i)=>{
      const tr = el('tr',row.kind)
      const [label,weekday] = dates(row.date)
      const th = el('th','',label)
      th.scope = 'row'
      th.title = row.date
      const caption = row.kind==='fold'?(cfg.fold==='earlier'?words.earlier:words.later):weekday
      th.append(el('small','',(row.date.slice(0,4)!==year?row.date.slice(0,4)+' · ':'')+caption))
      tr.append(th)
      if (row.kind==='gap') {
        const td = el('td','miss',words.gap)
        td.colSpan = zones.length
        tr.append(td)
      } else row.locals.forEach((local,j)=>tr.append(displayCell(local,j,row.date,changes[i][j])))
      body.append(tr)
    })
    $('plan').setAttribute('aria-label',$('resultTitle').textContent)
    $('plan').replaceChildren(head,body)
    const changed = changes.flatMap((diff,i)=>diff.some(Boolean)?[dates(rows[i].date)[0]]:[])
    const count = rows.filter(row=>row.kind!=='gap').length
    let recap = zh?'共 '+count+' 场':'Meetings scheduled · '+count
    if (changed.length) recap += (zh?'。当地开始时间变化于 ':' · Local start changes on ')+changed.join(zh?'、':', ')
    else if (count>1) recap += zh?'，各地开始时间与首周一致。':' · Local starts stay the same each week.'
    $('recap').textContent = recap
    const missing = rows.filter(row=>row.kind==='gap').map(r=>r.date)
    const doubles = rows.filter(row=>row.kind==='fold').map(r=>r.date)
    const inside = rows.some(r=>r.locals.some(s=>s.offset!==s.endOffset))
    $('foldField').hidden = !doubles.length
    $('ics').disabled = Boolean(missing.length)
    const warnings = []
    if (missing.length) warnings.push(words.gapFix+' '+missing.join(', ')+(zh?'。':'.'))
    if (doubles.length) warnings.push(words.folded+' '+doubles.join(', ')+' · '+
      (cfg.fold==='earlier'?words.earlier:words.later)+(zh?'。':'.'))
    if (inside) warnings.push(words.inside)
    indicator('alert',warnings.join(' '))
  }
  function draw() {
    $('matches').hidden = true
    $('detail').setAttribute('aria-pressed',String(details))
    $('detail').textContent = details?words.hide:words.detail
    const cfg = config()
    const hoursOK = cfg.open<cfg.close
    try { rows = DriftEngine.plan(cfg) } catch { rows = null }
    for (const id of ['detail','ics','copy','csv','png','share','find']) $(id).disabled = !rows
    if (!rows) {
      $('resultTitle').textContent = words.settings
      $('plan').replaceChildren()
      $('recap').textContent = ''
      $('foldField').hidden = true
      indicator('alert',words.invalid)
      return
    }
    displayTable(cfg)
    $('share').disabled = !hoursOK
    if (!hoursOK) {
      $('matches').hidden = false
      $('verdict').textContent = words.invalidHours
      $('slots').replaceChildren()
      $('basis').hidden = true
      $('find').disabled = true
    }
  }
  function edited() {
    bad = false
    indicator('badLink','')
    $('demo').value = 'custom'
    draw()
  }
  function apply(cfg,name) {
    zones = cfg.zones.slice()
    for (const k of params) $(k).value = cfg[k]
    $('demo').value = name
    $('title').value = ''
    indicator('badLink',bad?words.bad:'')
    drawZones()
    draw()
    $('plan').parentElement.scrollLeft = 0
  }
  function restore() {
    let cfg
    bad = false
    try { cfg = DriftState.parse(location.hash) } catch {
      bad = true
      cfg = DriftState.example('spring')
    }
    apply(cfg,bad || !location.hash?'spring':'custom')
  }
  function compare() {
    const cfg = config()
    const candidates = DriftFinder.find(cfg)
    const count = candidates.filter(n=>n.matches).length
    const zh = lang==='zh'
    const host = city(zones[0])
    $('matches').hidden = false
    $('basis').hidden = false
    const main = zh
      ? '按'+host+'时间，有 '+count+' 个开始时间符合所有要求。'
      : (count===1?'One start fits':'Starts that fit · '+count)+' ('+host+').'
    $('verdict').textContent = candidates.length?main+(count?'':' '+words.suggest):words.noSlots
    const picks = count?candidates.slice(0,Math.min(3,count)):candidates.slice(0,3)
    $('slots').replaceChildren(...picks.map(p=>{
      const button = el('button')
      const note = p.matches?words.allFit:zh
        ? '单次最多超出 '+p.worst+' 分钟，累计 '+p.total+' 分钟'
        : 'Up to '+p.worst+' min outside the window · '+p.total+' min total'
      const same = cfg.time===p.time
      button.append(el('strong','',p.time+' · '+(same?words.selected:words.set)),el('span','',note))
      button.disabled = same
      button.onclick = ()=>{
        $('time').value = p.time
        edited()
        $('plan').parentElement.focus()
        $('resultTitle').scrollIntoView({block:'center'})
      }
      return button
    }))
  }
  async function copy(value,message) {
    try {
      await navigator.clipboard.writeText(value)
      flash(message)
    } catch {
      $('selection').value = value
      $('manual').showModal()
      $('selection').focus()
      $('selection').select()
    }
  }
  function save(blob,ext) {
    const a = el('a')
    a.download = 'meeting-drift.'+ext
    a.href = URL.createObjectURL(blob)
    document.body.append(a)
    a.click()
    a.remove()
    setTimeout(()=>URL.revokeObjectURL(a.href),15000)
  }
  $('png').onclick = ()=>{
    try {
      DriftPoster.draw(rows,zones,lang).toBlob(blob=>{
        if (blob) save(blob,'png')
        else flash(words.pngError)
      },'image/png')
    } catch { flash(words.pngError) }
  }
  $('csv').onclick = ()=>save(new Blob([DriftExport.csv(rows,zones)],{type:'text/csv;charset=utf-8'}),'csv')
  $('ics').onclick = ()=>{
    const title = $('title').value.trim() || $('title').placeholder
    try {
      save(new Blob([DriftExport.ics(rows,{title})],{type:'text/calendar;charset=utf-8'}),'ics')
    } catch { flash(words.calendarError) }
  }
  $('copy').onclick = ()=>copy(DriftExport.text(rows,zones,lang),words.textOK)
  $('share').onclick = ()=>copy(DriftState.link(config(),lang),words.linkOK)
  $('detail').onclick = ()=>{
    details = !details
    $('detail').setAttribute('aria-pressed',String(details))
    $('detail').textContent = details?words.hide:words.detail
    displayTable(config())
  }
  $('find').onclick = compare
  $('jump').onclick = ()=>{
    $('host').focus()
    $('settingsTitle').scrollIntoView({block:'start'})
  }
  $('back').onclick = ()=>{
    $('plan').parentElement.focus()
    $('resultTitle').scrollIntoView({block:'start'})
  }
  $('demo').onchange = ()=>{
    bad = false
    apply(DriftState.example($('demo').value),$('demo').value)
  }
  $('reset').onclick = ()=>{
    bad = details = false
    $('calendarOptions').open = false
    apply(DriftState.example('spring'),'spring')
  }
  $('lang').onclick = ()=>{
    lang = lang==='en'?'zh':'en'
    const refresh = !$('matches').hidden && !$('find').disabled
    translate()
    drawZones()
    draw()
    if (refresh) compare()
    indicator('snack','')
  }
  for (let n=0;n<=1440;n+=30) {
    if (n<1440) $('open').add(new Option(hhmm(n),n))
    if (n>0) $('close').add(new Option(hhmm(n),n))
  }
  for (const id of params) $(id).oninput = edited
  window.addEventListener('hashchange',restore)
  translate()
  restore()
})()
