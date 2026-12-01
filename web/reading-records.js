/* The report is loaded on demand. Printing uses a finite animation and a
   static raster shared by preview/export; no audio or idle animation. */
(() => {
  'use strict';
  const panel=document.getElementById('shelf-report-panel'), host=document.getElementById('shelf-report-content');
  const paper=panel.querySelector('.shelf-report-paper');
  const state={tab:'stats',report:null,year:new Date().getFullYear(),selected:new Set(),day:'',filter:'all',order:'desc',preset:'week',from:'',to:'',feed:0,frame:0,printing:false,images:[],canvasToken:0,loadToken:0,includeMarks:true,byDay:false,signature:'这一段日子，留在纸上。',readerName:'读者',aiName:'共读伙伴',busy:false,words:null,wordError:false,wordRole:'mine',hour:null,hours:[]};
  const escape=value=>String(value ?? '').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const pad=n=>String(n).padStart(2,'0');
  const dayKey=value=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(value);
  const today=()=>dayKey(new Date());
  const shift=(key,offset)=>dayKey(new Date(Date.parse(`${key}T12:00:00+08:00`)+offset*86400000));
  const validDate=key=>/^\d{4}-\d{2}-\d{2}$/.test(key) && Number.isFinite(Date.parse(`${key}T12:00:00+08:00`)) && dayKey(new Date(`${key}T12:00:00+08:00`))===key;
  const dateText=value=>{ if (!value) return ''; const d=new Date(value); return Number.isFinite(d.valueOf()) ? dayKey(d).replaceAll('-','.') : ''; };
  const duration=seconds=>{const mins=Math.round(Math.max(0,seconds)/60);return seconds>0&&mins===0?'不足1分':mins>=60?`${Math.floor(mins/60)}小时${mins%60?`${mins%60}分`:''}`:`${mins}分`;};
  const compactDuration=seconds=>{const m=Math.round(seconds/60);return seconds>0&&m===0?'<1m':m>=60?`${Math.floor(m/60)}h ${m%60}m`:`${m}m`;};
  const countsEmpty=()=>({mine:0,flo:0,notes:0,offered:0,traces:0,bookmarks:0});
  const chosen=()=>state.report.days.filter(day=>state.selected.has(day.date));
  function aggregate(days=chosen()) {
    const books=new Map(),counts=countsEmpty();let seconds=0;
    for(const day of days){seconds+=day.seconds ?? day.minutes*60;for(const key of Object.keys(counts))counts[key]+=day.counts?.[key]||0;
      for(const book of day.books){const old=books.get(book.bookId)||{bookId:book.bookId,title:book.title,seconds:0};old.seconds+=book.seconds ?? book.minutes*60;books.set(book.bookId,old);}}
    return {seconds,counts,days:days.filter(day=>day.seconds>0).length,books:[...books.values()].sort((a,b)=>b.seconds-a.seconds)};
  }
  function pickRange(from,to,preset='custom') {
    if(!validDate(from)||!validDate(to)||from>to) throw new Error('请选择有效的起止日期');
    const span=(Date.parse(to)-Date.parse(from))/86400000;
    if(span>3660) throw new Error('一次请选择十年以内的日期');
    state.from=from;state.to=to;state.preset=preset;state.hour=null;state.selected.clear();
    for(let date=from;date<=to;date=shift(date,1))state.selected.add(date);
    state.year=Number(to.slice(0,4));resetPrint();
  }
  function preset(name) {
    const end=today();let from=end;
    if(name==='week')from=shift(end,-6);
    if(name==='month')from=end.slice(0,7)+'-01';
    if(name==='all')from=state.report.days[0]?.date||end;
    pickRange(from,end,name);
  }
  function rangeHtml(){return `<div class="rr-range">${[['today','今天'],['week','近七天'],['month','本月'],['all','全部']].map(([key,label])=>`<button type="button" class="${state.preset===key?'on':''}" data-rr-preset="${key}">${label}</button>`).join('')}<label>从 <input type="date" id="rr-from" aria-label="开始日期" value="${state.from}"></label><label>至 <input type="date" id="rr-to" aria-label="结束日期" value="${state.to}"></label><button type="button" data-rr="range">选取</button></div>`;}
  const summaryHtml=data=>`<div class="rr-summary"><div><b>${escape(compactDuration(data.seconds))}</b><span>约共读时长</span></div><div><b>${data.books.length}</b><span>翻开过的书</span></div><div><b>${data.days}</b><span>阅读日</span></div></div>`;
  function dailyChart(days) {
    let dates=[...state.selected].sort();
    const values=new Map(days.map(day=>[day.date,day.seconds]));
    // Long spans use weekly/monthly buckets so an annual report stays legible.
    const size=dates.length>93?30:dates.length>31?7:1, groups=[];
    for(let i=0;i<dates.length;i+=size){const slice=dates.slice(i,i+size);groups.push({date:slice[0],end:slice.at(-1),seconds:slice.reduce((sum,key)=>sum+(values.get(key)||0),0)});}
    const max=Math.max(60,...groups.map(item=>item.seconds)),longest=days.filter(day=>day.seconds>0).slice().sort((a,b)=>b.seconds-a.seconds)[0];
    return `<p class="rr-subtitle">${size===1?'每日阅读时间':size===7?'每七个所选日期合计':'每三十个所选日期合计'} · 越高，陪伴越久</p><div class="rr-daily" role="img" aria-label="所选日期阅读时长柱状图">${groups.map(item=>`<div class="rr-column" title="${item.date}${item.end!==item.date?' — '+item.end:''}：${duration(item.seconds)}"><small>${item.seconds?Math.round(item.seconds/60)+'m':'—'}</small><i class="rr-stick" style="height:${Math.max(1,item.seconds/max*150)}px"></i><small>${item.date.slice(5).replace('-','/')}</small></div>`).join('')}</div>${longest?`<p class="rr-chart-remark">${longest.date.slice(5).replace('-','月')}日，读得最久 · ${duration(longest.seconds)}</p>`:''}`;
  }
  function readingHours(){
    const hours=Array(24).fill(0);
    for(const start of state.report.starts||[]){const at=new Date(start.at);if(!Number.isFinite(at.valueOf())||!state.selected.has(dayKey(at)))continue;const h=Number(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Shanghai',hour:'2-digit',hourCycle:'h23'}).format(at));hours[h]++;}
    state.hours=hours;return hours;
  }
  function cloudWords(role=state.wordRole){const counts=new Map();
    for(const day of state.words?.days||[])if(state.selected.has(day.date))for(const [word,count] of day[role]||[]){if(typeof word==='string'&&Number.isFinite(count)&&count>0)counts.set(word,(counts.get(word)||0)+count);}
    return [...counts].map(([word,count])=>({word,count})).sort((a,b)=>b.count-a.count||a.word.localeCompare(b.word)).slice(0,28);
  }
  const svgFont='Songti SC, STSong, SimSun, serif';
  function clockSvg(hours){const samples=hours.reduce((a,b)=>a+b,0),max=Math.max(1,...hours),peak=hours.indexOf(max),selected=state.hour??peak;
    const point=(r,degrees)=>{const a=(degrees-90)*Math.PI/180;return [220+Math.cos(a)*r,220+Math.sin(a)*r].map(n=>n.toFixed(2)).join(' ');};
    const petals=hours.map((n,h)=>{if(!n)return '';const r=54+n/max*112,a=h*15+.8,b=(h+1)*15-.8;
      return `<path class="rr-hour-petal ${h===selected?'on':''}" data-rr-hour="${h}" tabindex="0" role="button" aria-label="${pad(h)}点至${pad((h+1)%24)}点，${n}次开始阅读" d="M ${point(54,a)} L ${point(r,a)} A ${r} ${r} 0 0 1 ${point(r,b)} L ${point(54,b)} A 54 54 0 0 0 ${point(54,a)} Z" fill="${h===selected?'#304d62':'#6c8797'}" stroke="#f7f4ea" stroke-width="1"><title>${pad(h)}:00—${pad(h)}:59 · ${n} 次开始阅读</title></path>`;
    }).join('');
    return `<svg class="rr-clock" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 440 440" style="font-family:${svgFont}" role="group" aria-label="一天的阅读开始时间放射图，${samples}次开始阅读，东八区"><g fill="none" stroke="#b0b3a780" stroke-width=".65"><circle cx="220" cy="220" r="100" stroke-dasharray="2 6"/><circle cx="220" cy="220" r="166" stroke-dasharray="2 6"/>${Array.from({length:24},(_,h)=>`<path d="M ${point(175,h*15)} L ${point(h%6===0?187:181,h*15)}"/>`).join('')}</g>${petals}<circle cx="220" cy="220" r="48" fill="#f7f4ea" stroke="#afb3a760" stroke-width=".7"/><text class="rr-clock-value" x="220" y="218" font-size="23" text-anchor="middle" fill="#242521">${pad(selected)}:00</text><text class="rr-clock-label" x="220" y="238" font-size="11" text-anchor="middle" fill="#42483f">${state.hour===null?'最常翻开':'所选时段'}</text><g fill="#343a31" font-size="15" text-anchor="middle"><text x="220" y="23">00</text><text x="420" y="225">06</text><text x="220" y="426">12</text><text x="20" y="225">18</text></g></svg>`;
  }
  function cloudSvg(words){
    if(!words.length)return `<svg class="rr-cloud" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 440 360" style="font-family:${svgFont}" role="img" aria-label="暂无常用词"><text x="220" y="180" text-anchor="middle" fill="#55584f" font-size="15">${state.wordError?'常用词暂时没有载入，请重新打开记录。':'这段日子还没有留下自己的词语。'}</text></svg>`;
    const measure=document.createElement('canvas').getContext('2d'),boxes=[],placed=[],max=words[0].count;
    for(const [index,item] of words.entries()){
      let found=null,font=Math.round(13+29*Math.sqrt(item.count/max));
      for(let attempt=0;attempt<4&&!found;attempt++,font-=3){if(font<13)break;const weight=index<3?600:400;measure.font=`${weight} ${font}px "Songti SC","STSong","SimSun",serif`;const w=measure.measureText(item.word).width+12,h=font*1.2+5;
        for(let step=0;step<2200;step++){const a=step*2.399963+index*.43,r=4.3*Math.sqrt(step),x=220+Math.cos(a)*r*1.22,y=174+Math.sin(a)*r*.9;
          const box={left:x-w/2,top:y-h/2,right:x+w/2,bottom:y+h/2};
          if(box.left<14||box.right>426||box.top<23||box.bottom>336||boxes.some(old=>box.left<old.right&&box.right>old.left&&box.top<old.bottom&&box.bottom>old.top))continue;
          found={...box,x,y:y+font*.31,font,weight};break;
        }
      }
      if(found){boxes.push(found);placed.push(`<text x="${found.x.toFixed(2)}" y="${found.y.toFixed(2)}" font-size="${found.font}" font-weight="${found.weight}" text-anchor="middle" fill="${index<3?'#242521':'#464a42'}" aria-label="${escape(item.word)}，${item.count}次"><title>${escape(item.word)} · ${item.count} 次</title>${escape(item.word)}</text>`);}
    }
    return `<svg class="rr-cloud" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 440 360" style="font-family:${svgFont}" role="img" aria-label="${state.wordRole==='mine'?'我的':'共读伙伴 的'}共读常用词，字号随出现次数增加">${placed.join('')}</svg>`;
  }
  function patternHtml(hours){const samples=hours.reduce((a,b)=>a+b,0),hasClock=samples>=3,hasWords=state.wordError||cloudWords('mine').length||cloudWords('flo').length;if(!hasClock&&!hasWords)return '';
    const peak=hours.indexOf(Math.max(...hours)),h=state.hour??peak;
    return `<div class="rr-pattern-grid ${hasClock&&hasWords?'':'single'}">${hasClock?`<section><span class="rr-section-kicker">03 / A TIME TO READ</span><h3 class="rr-section-title">通常在几点翻开书</h3><p class="rr-subtitle">${samples} 次可辨认的阅读开始 · 东八区</p>${clockSvg(hours)}<p class="rr-hour-readout" aria-live="polite">${pad(h)}:00—${pad(h)}:59 · ${hours[h]} 次开始阅读</p><p class="rr-note">花瓣越长，开始次数越多。点击花瓣查看时段。</p></section>`:''}${hasWords?`<section><span class="rr-section-kicker">04 / WORDS BETWEEN US</span><h3 class="rr-section-title">留在共读里的词</h3><div class="rr-word-roles" aria-label="常用词作者">${[['mine','我的'],['flo','共读伙伴 的']].map(([role,label])=>`<button type="button" data-rr-word-role="${role}" aria-pressed="${state.wordRole===role}" class="${state.wordRole===role?'on':''}">${label}</button>`).join('')}</div><div class="rr-word-cloud">${cloudSvg(cloudWords())}</div><p class="rr-note">字越大，出现越多 · 不计明确引用的原文和常见虚词</p></section>`:''}</div>`;
  }
  function statsHtml(){const days=chosen(),data=aggregate(days),max=Math.max(1,...data.books.map(book=>book.seconds)),hours=readingHours();
    return rangeHtml()+summaryHtml(data)+`<div class="rr-chart-grid"><section><span class="rr-section-kicker">01 / TIME BETWEEN THE PAGES</span><h3 class="rr-section-title">书页间的时间</h3>${dailyChart(days)}</section><section><span class="rr-section-kicker">02 / BOOKS WE OPENED</span><h3 class="rr-section-title">这些日子读了什么</h3><p class="rr-subtitle">同一本书的时间合并计算</p>${data.books.length?data.books.map(book=>`<div class="rr-book-bar"><header><span>${escape(book.title)}</span><b>${duration(book.seconds)}</b></header><div class="rr-bar-track"><i style="width:${book.seconds/max*100}%"></i></div></div>`).join(''):'<div class="rr-empty">这段日子没有留下阅读记录。</div>'}</section></div>${patternHtml(hours)}<footer class="rr-footer"><span class="rr-note">时长来自阅读心跳估算，包含阅读器内互动；无可靠数据的时间不补算。</span><button class="rr-action" type="button" data-rr="share-stats">保存统计卡</button></footer>`;
  }
  function historyHtml(){const books=state.report.books.filter(book=>state.filter==='all'||book.readingStatus===state.filter).slice().sort((a,b)=>{
    const av=state.filter==='finished'?a.completedAt:a.firstReadAt||a.lastReadAt, bv=state.filter==='finished'?b.completedAt:b.firstReadAt||b.lastReadAt;
    return ((Date.parse(bv)||0)-(Date.parse(av)||0))*(state.order==='desc'?1:-1);
  });let prior='';
    return `<div class="rr-filters">${[['all','全部'],['reading','在读'],['finished','读完']].map(([key,label])=>`<button type="button" class="${state.filter===key?'on':''}" data-rr-filter="${key}">${label} · ${state.report.books.filter(b=>key==='all'||b.readingStatus===key).length}</button>`).join('')}<button type="button" data-rr="order" style="margin-left:auto">${state.order==='desc'?'最新 → 最早':'最早 → 最新'}</button></div><div class="rr-history">${books.map(book=>{
      const date=state.filter==='finished'?book.completedAt:book.firstReadAt||book.lastReadAt,year=date?dateText(date).slice(0,4):'尚未阅读',heading=year!==prior?`<h3 class="rr-history-year">${year}</h3>`:'';prior=year;
      return heading+`<article class="rr-history-card">${book.hasCover?`<img src="${escape(API+'/cover/'+book.bookId)}" alt="${escape(book.title)}封面" loading="lazy">`:'<span class="rr-cover-placeholder">书</span>'}<div class="rr-history-info"><strong>${book.readingStatus==='finished'?'已读完':book.readingStatus==='unopened'?'尚未翻开':`读到 ${Number(book.progressPct||0).toFixed(1)}%`}</strong><h3>${escape(book.title)}</h3>${book.firstReadAt?`<p>${dateText(book.firstReadAt)} 起留下阅读记录</p>`:book.lastReadAt?`<p>上次翻开 ${dateText(book.lastReadAt)}</p>`:''}${book.completedAt?`<p>${dateText(book.completedAt)} 手动标记读完</p>`:''}${book.completionHistory?.length>1?`<p>已记录 ${book.completionHistory.length} 次读完</p>`:''}<div class="rr-book-actions">${book.readingStatus==='finished'?`<button type="button" data-rr-status="reopen" data-book="${book.bookId}">重新阅读</button>`:`<button type="button" data-rr-status="finish" data-book="${book.bookId}">标记读完</button>`}${book.statusEvents?.length?`<button type="button" data-rr-status="undo" data-book="${book.bookId}">撤销上次标记</button>`:''}</div></div></article>`;
    }).join('')||'<div class="rr-empty">这里暂时没有书籍。</div>'}</div><p class="rr-note">读完由你亲手标记。重新阅读会保留往次读完日期、累计时间和阅读进度。</p>`;
  }
  function calendarHeadHtml(multi=false){return `<div class="rr-calendar-head"><span class="rr-note">${multi?'点击日期勾选 / 取消，可跨月选择':'颜色随阅读时间加深，点击日期回看'}</span><div class="rr-year"><button type="button" data-rr-year="-1" aria-label="上一年">‹</button>${state.year}<button type="button" data-rr-year="1" aria-label="下一年">›</button></div></div>`;}
  function calendarHtml(multi=false,includeHeader=true){const byDay=new Map(state.report.days.map(day=>[day.date,day]));
    return `${includeHeader?calendarHeadHtml(multi):''}<div class="rr-calendar">${Array.from({length:12},(_,index)=>{
      const prefix=`${state.year}-${pad(index+1)}`,first=(new Date(state.year,index,1).getDay()+6)%7,length=new Date(state.year,index+1,0).getDate();
      return `<section class="rr-month" data-rr-month="${prefix}"><h3>${pad(index+1)} / ${['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'][index]}</h3><div class="rr-week">${['一','二','三','四','五','六','日'].map(v=>`<span>${v}</span>`).join('')}</div><div class="rr-days">${'<span></span>'.repeat(first)}${Array.from({length},(_,i)=>{
        const key=`${prefix}-${pad(i+1)}`,day=byDay.get(key),depth=day?Math.min(4,Math.max(1,Math.ceil((day.seconds||0)/1200))):0;
        return `<button type="button" data-rr-date="${key}" class="depth-${depth} ${multi&&state.selected.has(key)?'checked':!multi&&state.day===key?'selected':''}" ${multi?`aria-pressed="${state.selected.has(key)}"`:''} aria-label="${key}，${duration(day?.seconds||0)}">${i+1}</button>`;
      }).join('')}</div></section>`;
    }).join('')}</div>`;
  }
  function almanacHtml(){
    const entry=state.report.days.find(day=>day.date===state.day);
    const yearDays=state.report.days.filter(day=>day.date.startsWith(String(state.year)+'-'));
    const counts=entry?countSentence(entry.counts):'';
    return summaryHtml(aggregate(yearDays))+`<div class="rr-almanac-layout"><section class="rr-almanac-column">${calendarHeadHtml()}<div class="rr-almanac-calendar" aria-label="全年共读日历">${calendarHtml(false,false)}</div></section><aside class="rr-day-detail" aria-label="所选日期阅读手记"><div class="rr-detail-kicker">SELECTED DAY / 阅读手记</div><h3>${state.day.replaceAll('-',' / ')||'选一天，回望书页'}</h3>${entry?`<p class="rr-day-summary">约共读 ${duration(entry.seconds)}，翻开 ${entry.books.length} 本书。</p>${entry.books.map(book=>`<div class="rr-book-line"><span>${escape(book.title)}</span><b>${duration(book.seconds)}</b></div>`).join('')}${counts?`<p class="rr-detail-counts">${counts}</p>`:''}`:'<p class="rr-day-summary">这一天没有留下阅读记录。</p>'}</aside></div>`;
  }
  function countSentence(counts={}) {return [[counts.mine,'条我的标注'],[counts.flo,'条 共读伙伴 标注'],[counts.notes,'张私语'],[counts.traces,'处对话留痕'],[counts.bookmarks,'枚书签']].filter(([n])=>n).map(([n,label])=>`${n}${label}`).join(' · ');}
  function printHtml(){const data=aggregate();return rangeHtml()+`<div class="rr-print-layout"><section><span class="rr-section-kicker">CHOOSE A FEW DAYS / 留存</span><h3 class="rr-section-title">挑一些日子，留在纸上</h3><p class="rr-selection">已选 ${state.selected.size} 天，其中 ${data.days} 天有阅读时间 · 约 ${duration(data.seconds)}</p><div class="rr-selected-chips">${[...state.selected].sort().filter(key=>state.report.days.some(day=>day.date===key)).map(key=>`<button type="button" data-rr-remove="${key}" aria-label="取消选择 ${key}">${key.slice(5)} ×</button>`).join('')}</div><div class="rr-print-dates">${calendarHtml(true)}</div><div class="rr-controls"><label><input type="checkbox" id="rr-marks" ${state.includeMarks?'checked':''}>印上标注、私语与书签数量（不包含正文）</label><label><input type="checkbox" id="rr-byday" ${state.byDay?'checked':''}>按日期展开每本书的时间</label><label>读者名字<input class="rr-signature" id="rr-reader-name" maxlength="24" value="${escape(state.readerName)}"></label><label>共读伙伴<input class="rr-signature" id="rr-ai-name" maxlength="24" value="${escape(state.aiName)}"></label><label>票尾留一句<input class="rr-signature" id="rr-signature" maxlength="80" value="${escape(state.signature)}" placeholder="写给这些共读的日子"></label><div><button type="button" data-rr="clear-dates">清空所选日期</button></div></div><p class="rr-note">日期与时长以东八区计算，旧时长按阅读过程估算。相同日期可以再次打印。</p></section><section><div class="rr-print-actions"><button type="button" data-rr="print" ${data.books.length?'':'disabled'}>打印这段日子</button><button type="button" data-rr="save-receipt" class="secondary" ${state.feed>=1?'':'disabled'}>保存小票</button><button type="button" data-rr="reprint" class="secondary" ${state.feed>=1?'':'hidden'}>再印一张</button></div><div class="rr-printer-scene" id="rr-printer-scene"><div class="rr-printer"><div class="rr-roll"><b>Reading Along</b><small>PAPER MEMORIES · EST. 2026</small></div><p class="rr-machine-plate">RAIN CHAMBER · No. 026</p><div class="rr-roller"></div><button type="button" class="rr-crank" id="rr-crank" aria-label="顺时针转动摇柄送纸，也可点击送纸" title="顺时针转动或点击送纸"></button></div><div class="rr-paper-feed" id="rr-paper-feed" style="--feed:${state.feed}"></div></div><p class="rr-print-hint">点击打印，或顺时针转动右侧摇柄。<br>也可以用手指向下拨动摇柄送纸。</p><p class="rr-print-status" id="rr-print-status" aria-live="polite"></p></section></div>`;}
  function render(keepScroll=false){const top=paper.scrollTop,panelTop=panel.scrollTop;clearScrollIndicators();paper.classList.toggle('rr-almanac-paper',state.tab==='almanac');host.innerHTML=`<header class="rr-head"><div><h2>与你共读的日子</h2><p>The days we read together</p></div><div class="rr-head-note" aria-hidden="true"><b>Reading Along</b><span>PAPER MEMORIES · No. 026</span></div></header><nav class="rr-tabs" aria-label="共读记录">${[['stats','阅读统计'],['history','书籍阅历'],['almanac','共读年鉴'],['print','打印小票']].map(([key,label])=>`<button type="button" data-rr-tab="${key}" class="${state.tab===key?'on':''}" aria-current="${state.tab===key?'page':'false'}">${label}</button>`).join('')}</nav>${({stats:statsHtml,history:historyHtml,almanac:almanacHtml,print:printHtml}[state.tab])()}`;
    paper.scrollTop=keepScroll?top:0;
    panel.scrollTop=state.tab==='almanac'&&keepScroll?panelTop:0;
    if(state.tab==='print'){attachCrank();const dates=host.querySelector('.rr-print-dates'),month=dates.querySelector(`[data-rr-month="${state.to.slice(0,7)}"]`),first=dates.querySelector('.rr-month');if(month&&first)dates.scrollTop=month.getBoundingClientRect().top-first.getBoundingClientRect().top;void prepareReceipt();}
  }
  const scrollTimers=new Map(),scrollIndicators=new Map();
  function clearScrollIndicators(){for(const timer of scrollTimers.values())clearTimeout(timer);scrollTimers.clear();for(const nodes of scrollIndicators.values())nodes.forEach(node=>node.remove());scrollIndicators.clear();}
  function showScrollIndicator(el){
    const rect=el.getBoundingClientRect();let nodes=scrollIndicators.get(el);
    if(!nodes){nodes=[];scrollIndicators.set(el,nodes);}
    nodes.forEach(node=>node.remove());nodes.length=0;
    for(const axis of ['y','x']){
      const vertical=axis==='y',view=vertical?el.clientHeight:el.clientWidth,extent=vertical?el.scrollHeight:el.scrollWidth,offset=vertical?el.scrollTop:el.scrollLeft;
      if(extent<=view+1)continue;
      const span=Math.min(view,vertical?innerHeight-rect.top:innerWidth-rect.left)-8,length=Math.max(24,span*view/extent),pos=(span-length)*offset/(extent-view);
      const node=document.createElement('div');node.className='rr-scroll-indicator';node.setAttribute('aria-hidden','true');
      Object.assign(node.style,vertical?{left:(rect.right-7)+'px',top:(rect.top+4+pos)+'px',width:'3px',height:length+'px'}:{left:(rect.left+4+pos)+'px',top:(rect.bottom-7)+'px',width:length+'px',height:'3px'});
      panel.append(node);nodes.push(node);
    }
    clearTimeout(scrollTimers.get(el));scrollTimers.set(el,setTimeout(()=>{nodes.forEach(node=>node.style.opacity='0');scrollTimers.set(el,setTimeout(()=>{nodes.forEach(node=>node.remove());scrollIndicators.delete(el);scrollTimers.delete(el);},300));},900));
  }
  panel.addEventListener('scroll',event=>{const el=event.target;if(el instanceof HTMLElement&&panel.contains(el)&&!el.classList.contains('rr-scroll-indicator'))showScrollIndicator(el);},true);
  function selectHour(h){state.hour=h;const root=host.querySelector('.rr-clock');if(!root)return;root.querySelectorAll('[data-rr-hour]').forEach(el=>el.classList.toggle('on',Number(el.dataset.rrHour)===h));root.querySelector('.rr-clock-value').textContent=pad(h)+':00';root.querySelector('.rr-clock-label').textContent='所选时段';host.querySelector('.rr-hour-readout').textContent=`${pad(h)}:00—${pad(h)}:59 · ${state.hours[h]} 次开始阅读`;}
  function stopFeed(){cancelAnimationFrame(state.frame);state.frame=0;state.printing=false;panel.querySelector('.rr-printer-scene')?.classList.remove('feeding');}
  function resetPrint(){stopFeed();state.feed=0;state.images=[];state.canvasToken++;}
  function close(){stopFeed();clearScrollIndicators();state.loadToken++;state.canvasToken++;panel.classList.remove('open');syncShelfActivity();liveShelfFrame.focus();}
  async function open(){const token=++state.loadToken;panel.classList.add('open');liveShelfFrame.contentWindow?.postMessage({type:'rain-reading-activity',reading:true},location.origin);host.textContent='正在整理共读记录…';
    try {const [report,words]=await Promise.all([apiGet('/reading-report'),apiGet('/reading-words').catch(()=>null)]);if(token!==state.loadToken)return;state.report=report;state.words=words;state.wordError=!words;state.day=report.days.at(-1)?.date||today();if(!state.from)preset('week');state.year=Number(state.day.slice(0,4));render();panel.querySelector('.shelf-report-close').focus();}
    catch(error){if(token!==state.loadToken)return;host.innerHTML=`<p class="rr-empty">暂时无法打开共读记录：${escape(error.message)}</p><button type="button" class="rr-action" data-rr="retry">重试</button>`;}}
  function updateFeed(value){state.feed=Math.min(1,Math.max(0,value));const scene=document.getElementById('rr-printer-scene'),feed=document.getElementById('rr-paper-feed');if(!scene||!feed)return;
    feed.style.setProperty('--feed',state.feed);feed.style.setProperty('--feed-height',`${Math.min(480,state.images.reduce((sum,image)=>sum+image.height/image.width*feed.clientWidth,0)*state.feed)}px`);scene.style.setProperty('--crank-angle',`${state.feed*1080}deg`);scene.classList.toggle('finished',state.feed>=1);
    const save=panel.querySelector('[data-rr="save-receipt"]'),reprint=panel.querySelector('[data-rr="reprint"]');save.disabled=state.feed<1;reprint.hidden=state.feed<1;
    document.getElementById('rr-print-status').textContent=state.feed>=1?'已印好，愿这些日子有迹可循。':state.feed>0?`正在送纸 · ${Math.round(state.feed*100)}%`:'';
    if(state.feed>=1)stopFeed();}
  async function autoPrint(){const signature=document.getElementById('rr-signature');if(signature&&signature.value!==state.signature){state.signature=signature.value;resetPrint();}if(state.printing)return;if(!aggregate().books.length){toast('先选一些有记录的日子');return;}if(!state.images.length)await prepareReceipt();if(!state.images.length||state.tab!=='print'||!panel.classList.contains('open'))return;
    if(state.feed>=1)updateFeed(0);state.printing=true;const start=performance.now(),from=state.feed,total=matchMedia('(prefers-reduced-motion:reduce)').matches?0:Math.min(5500,2100+state.images.length*600);document.getElementById('rr-printer-scene').classList.add('feeding');
    const step=now=>{if(!state.printing)return;const progress=total?Math.min(1,(now-start)/total):1;updateFeed(from+(1-from)*(progress===1?1:Math.floor(progress*60)/60));if(state.feed<1)state.frame=requestAnimationFrame(step);};state.frame=requestAnimationFrame(step);
  }
  function attachCrank(){const crank=document.getElementById('rr-crank');let drag=null;
    crank.addEventListener('pointerdown',event=>{if(!state.images.length||!aggregate().books.length)return;stopFeed();const box=crank.getBoundingClientRect();drag={x:event.clientX,y:event.clientY,angle:Math.atan2(event.clientY-box.top-box.height/2,event.clientX-box.left-box.width/2),cx:box.left+box.width/2,cy:box.top+box.height/2,moved:0};crank.setPointerCapture(event.pointerId);event.preventDefault();});
    crank.addEventListener('pointermove',event=>{if(!drag)return;const angle=Math.atan2(event.clientY-drag.cy,event.clientX-drag.cx);let delta=angle-drag.angle;if(delta>Math.PI)delta-=2*Math.PI;if(delta<-Math.PI)delta+=2*Math.PI;const dy=event.clientY-drag.y,dx=event.clientX-drag.x;drag.moved+=Math.hypot(dx,dy);drag.angle=angle;drag.x=event.clientX;drag.y=event.clientY;updateFeed(state.feed+Math.max(0,delta/(Math.PI*6),dy/650));});
    crank.addEventListener('pointerup',()=>{if(drag&&drag.moved<6)updateFeed(state.feed+.18);drag=null;});crank.addEventListener('pointercancel',()=>{drag=null;});
    crank.addEventListener('keydown',event=>{if(['Enter',' ','ArrowRight','ArrowDown'].includes(event.key)){event.preventDefault();if(state.images.length)updateFeed(state.feed+.18);}});
  }
  function wrap(ctx,text,max){let line='',lines=[];for(const char of String(text)){if(ctx.measureText(line+char).width>max&&line){lines.push(line);line=char;}else line+=char;}if(line)lines.push(line);return lines;}
  let fonts;
  function loadFonts(){return fonts ||= Promise.all([document.fonts.load('24px "Songti SC","STSong","SimSun",serif'),document.fonts.load('40px ReceiptScript')]).catch(()=>[]);}
  // Rendering work happens once per requested receipt, not during paper feed.
  function receiptRows(){const data=aggregate(),dates=[...state.selected].sort(),rows=[];
    if(state.byDay){for(const day of chosen()){rows.push({kind:'date',text:day.date.replaceAll('-','.')});for(const book of day.books)rows.push({kind:'book',text:book.title,right:duration(book.seconds)});}}
    else for(const book of data.books)rows.push({kind:'book',text:book.title,right:duration(book.seconds)});
    if(state.includeMarks&&countSentence(data.counts))rows.push({kind:'counts',text:countSentence(data.counts)});
    return {data,dates,rows};
  }
  function drawReceipt(plan,rows,index,total){
    const width=480,scale=1.5,measure=document.createElement('canvas').getContext('2d');
    measure.font='21px "Songti SC","STSong","SimSun",serif';
    const laid=rows.map(row=>({...row,lines:wrap(measure,row.text,row.kind==='book'?300:385)}));
    const bodyHeight=laid.reduce((sum,row)=>sum+row.lines.length*30+(row.kind==='book'?44:32),0);
    const signatureLines=wrap(measure,state.signature,350),height=720+bodyHeight+signatureLines.length*30;
    const canvas=document.createElement('canvas');canvas.width=width*scale;canvas.height=height*scale;
    const ctx=canvas.getContext('2d');ctx.scale(scale,scale);
    const tail=height-96;
    // Keep a rectangular ticket, with a shallow tapered join and torn foot.
    ctx.beginPath();ctx.moveTo(8,0);ctx.lineTo(width-23,0);ctx.lineTo(width-3,20);
    ctx.lineTo(width-3,tail-16);ctx.lineTo(width-23,tail-4);ctx.lineTo(width-23,tail+4);ctx.lineTo(width-3,tail+16);
    ctx.lineTo(width-3,height-14);
    for(let x=width-3;x>=3;x-=16)ctx.lineTo(x,height-14+(Math.floor(x/16)%2?12:0));
    ctx.lineTo(3,height-14);ctx.lineTo(3,tail+16);ctx.lineTo(23,tail+4);ctx.lineTo(23,tail-4);ctx.lineTo(3,tail-16);
    ctx.lineTo(3,5);ctx.quadraticCurveTo(3,0,8,0);ctx.closePath();ctx.save();ctx.clip();
    const bg=ctx.createLinearGradient(0,0,width,0);
    bg.addColorStop(0,'#e4e0d5');bg.addColorStop(.08,'#fbf9f2');bg.addColorStop(.55,'#fbf9f2');bg.addColorStop(1,'#ece8dc');
    ctx.fillStyle=bg;ctx.fillRect(0,0,width,height);
    const glow=ctx.createRadialGradient(150,90,10,150,90,260);
    glow.addColorStop(0,'#fbf9f2');glow.addColorStop(.6,'#fffdf580');glow.addColorStop(1,'#fffdf500');
    ctx.fillStyle=glow;ctx.fillRect(0,0,width,380);
    let seed=20926;const rand=()=>{seed=(seed*16807)%2147483647;return seed/2147483647;};
    for(let i=0;i<height*10;i++){ctx.fillStyle=`rgba(75,78,82,${rand()*.035})`;ctx.fillRect(rand()*width,rand()*height,rand()*1.2+.2,.5);}
    // Static fold light and edge wrinkles: no filters or continuous animation.
    const crease=(x,y,length,angle)=>{ctx.save();ctx.translate(x,y);ctx.rotate(angle);
      const light=ctx.createLinearGradient(0,-4,0,5);light.addColorStop(0,'#30333800');light.addColorStop(.43,'#30333809');light.addColorStop(.5,'#fffdf5bb');light.addColorStop(1,'#fffdf500');
      ctx.fillStyle=light;ctx.fillRect(0,-4,length,9);ctx.restore();};
    crease(8,195,156,-.31);crease(width-112,height*.58,126,-.24);crease(6,height-177,192,.54);
    ctx.save();ctx.translate(width-25,0);ctx.fillStyle='#30333818';ctx.beginPath();ctx.moveTo(0,1);ctx.lineTo(1,26);ctx.lineTo(24,21);ctx.closePath();ctx.fill();
    const curl=ctx.createLinearGradient(0,0,22,22);curl.addColorStop(0,'#fbf9f2');curl.addColorStop(1,'#d8d3c4');ctx.fillStyle=curl;ctx.beginPath();ctx.moveTo(2,0);ctx.lineTo(22,20);ctx.lineTo(3,21);ctx.closePath();ctx.fill();ctx.restore();
    const ink=(text,x,y,font,align='left',color='#24231f')=>{ctx.font=font;ctx.textAlign=align;ctx.fillStyle=color;ctx.globalAlpha=1;ctx.fillText(text,x,y);ctx.globalAlpha=1;};
    const rule=(y,solid=false)=>{ctx.strokeStyle=solid?'#34342edd':'#817c6e78';ctx.lineWidth=solid?1.4:.7;ctx.setLineDash(solid?[]:[2,4]);ctx.beginPath();ctx.moveTo(40,y);ctx.lineTo(440,y);ctx.stroke();ctx.setLineDash([]);};
    ink('Reading Along',240,77,'57px ReceiptScript,cursive','center','#24231f');
    ink('Always by your side',240,118,'25px "Songti SC","STSong","SimSun",serif','center','#34342e');
    const pairName=`${state.readerName} & ${state.aiName}`;ctx.font='600 17px Songti SC';const pairSize=Math.min(17,17*400/Math.max(1,ctx.measureText(pairName).width));
    ink(pairName,240,157,`600 ${pairSize}px "Songti SC","STSong","SimSun",serif`,'center','#535349');
    rule(180,true);ink('共读小票',240,224,'600 29px "Songti SC","Noto Serif CJK SC",serif','center');
    const range=plan.dates.length===1?plan.dates[0]:`${plan.dates[0]} — ${plan.dates.at(-1)}`;
    ink(range.replaceAll('-','.'),240,256,'14px "Songti SC","STSong","SimSun",serif','center','#34372f');
    ink(`${plan.dates.length} 个所选日期 · ${plan.data.days} 个阅读日`,240,281,'14px "Songti SC","Noto Serif CJK SC",serif','center','#42443b');
    ink('约共读时长',42,341,'18px "Songti SC","Noto Serif CJK SC",serif');
    ink(duration(plan.data.seconds),438,341,'600 28px "Songti SC","STSong","SimSun",serif','right');
    ink('翻开过的书',42,377,'18px "Songti SC","Noto Serif CJK SC",serif');
    ink(`${plan.data.books.length} 本`,438,377,'600 23px "Songti SC","STSong","SimSun",serif','right');rule(402,true);
    let y=440,number=0;
    for(const row of laid){
      if(row.kind==='book'){
        number++;ctx.strokeStyle='#5b5e50';ctx.lineWidth=.8;ctx.beginPath();ctx.arc(51,y-7,11,0,Math.PI*2);ctx.stroke();
        ink(pad(number),51,y-3,'10px "Songti SC","STSong","SimSun",serif','center');
        row.lines.forEach((line,i)=>ink(line,74,y+i*30,'600 20px "Songti SC","STSong","SimSun",serif'));
        ink(row.right,437,y+row.lines.length*30,'600 18px "Songti SC","STSong","SimSun",serif','right','#363b31');y+=row.lines.length*30+44;
      }else{
        row.lines.forEach((line,i)=>ink(line,42,y+i*30,row.kind==='date'?'16px "Songti SC","STSong","SimSun",serif':'15px "Songti SC","Noto Serif CJK SC",serif','left','#42453b'));
        y+=row.lines.length*30+32;
      }
      rule(y-27);
    }
    // Dark printed text, a navy stamp border and a handwritten tail.
    y+=12;ctx.save();ctx.translate(109,y+51);ctx.rotate(-.12);ctx.strokeStyle='#3e5260';ctx.globalAlpha=.73;ctx.lineWidth=1.1;
    ctx.beginPath();ctx.arc(0,0,47,0,Math.PI*2);ctx.stroke();ctx.beginPath();ctx.arc(0,0,41,0,Math.PI*2);ctx.stroke();
    ink('READ TOGETHER',0,-13,'9px "Songti SC","STSong","SimSun",serif','center','#2e342e');
    ink((plan.dates.at(-1)||'').replaceAll('-','.'),0,6,'12px "Songti SC","STSong","SimSun",serif','center','#2e342e');
    ink('RAIN CHAMBER',0,23,'8px "Songti SC","STSong","SimSun",serif','center','#2e342e');ctx.restore();
    ctx.save();ctx.translate(340,y+45);ctx.rotate(-.1);ctx.strokeStyle='#354e61';ctx.lineWidth=2;
    ctx.strokeRect(-77,-28,154,61);ctx.strokeRect(-73,-24,146,53);
    ink('COLLECTED',0,-1,'19px "Songti SC","STSong","SimSun",serif','center','#354e61');
    ink('MOMENTS IN PRINT',0,19,'9px "Songti SC","STSong","SimSun",serif','center','#354e61');ctx.restore();
    y+=127;ctx.save();ctx.translate(46,y);ctx.rotate(-.025);
    signatureLines.forEach((line,i)=>ink(line,0,i*30,'23px "Songti SC","STSong","SimSun",serif','left','#34372f'));ctx.restore();
    rule(tail);
    ink(`No. ${plan.dates.at(-1)?.replaceAll('-','')||'00000000'} · ${pad(index+1)}/${pad(total)}`,240,height-63,'11px "Songti SC","STSong","SimSun",serif','center','#515447');
    ink('旧时长按阅读过程估算 · 东八区',240,height-41,'11px "Songti SC",serif','center','#515447');
    for(let i=0;i<height*1.3;i++){ctx.fillStyle=`rgba(249,246,237,${rand()*.3})`;ctx.fillRect(35+rand()*410,30+rand()*(height-75),rand()*1.6+.3,rand()*.7+.2);}
    ctx.restore();
    // Real transparent punch holes also survive PNG export.
    ctx.save();ctx.globalCompositeOperation='destination-out';ctx.fillStyle='#000';
    for(let x=40;x<=440;x+=20){ctx.beginPath();ctx.arc(x,303,3.8,0,Math.PI*2);ctx.fill();}
    for(const x of [3,width-3]){ctx.beginPath();ctx.arc(x,303,13,0,Math.PI*2);ctx.fill();}
    for(let x=162;x<=318;x+=26){ctx.beginPath();ctx.arc(x,12,3.7,0,Math.PI*2);ctx.fill();}
    ctx.restore();
    return {canvas,url:canvas.toDataURL('image/png'),width,height};
  }
  async function prepareReceipt(){const token=++state.canvasToken;await loadFonts();if(token!==state.canvasToken||state.tab!=='print')return;
    const plan=receiptRows(),measure=document.createElement('canvas').getContext('2d');measure.font='21px "Songti SC","STSong","SimSun",serif';const groups=[[]];let size=0;
    for(const row of plan.rows){const estimate=wrap(measure,row.text,300).length*30+45;if(size+estimate>1600&&groups.at(-1).length){groups.push([]);size=0;}groups.at(-1).push(row);size+=estimate;}
    const images=[];for(let i=0;i<groups.length;i++){if(token!==state.canvasToken)return;images.push(drawReceipt(plan,groups[i],i,groups.length));await new Promise(resolve=>requestAnimationFrame(resolve));}
    if(token!==state.canvasToken)return;state.images=images;const feed=document.getElementById('rr-paper-feed');if(feed){feed.innerHTML=images.map((image,i)=>`<img class="rr-receipt-image" src="${image.url}" width="${image.width}" height="${image.height}" alt="共读小票第 ${i+1} 张">`).join('');updateFeed(state.feed);}
  }
  function canvasBlob(canvas){return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(new Error('无法生成图片')),'image/png'));}
  async function shareImages(images,prefix){const files=await Promise.all(images.map(async(image,i)=>new File([await canvasBlob(image.canvas)],`${prefix}-${today()}${images.length>1?'-'+(i+1):''}.png`,{type:'image/png'})));
    if(matchMedia('(max-width:760px)').matches&&navigator.canShare?.({files})&&navigator.share){try {await navigator.share({files,title:prefix});return;}catch(error){if(error.name==='AbortError')return;}}
    const modal=document.createElement('div');modal.className='rr-export-card';modal.innerHTML=`<section class="rr-export-paper ${prefix==='共读小票'?'receipt-save':''}"><p>手机可以长按图片保存；电脑可以点击下载。${images.length>1?'记录较长，已分成多张小票。':''}</p>${images.map((image,i)=>`<img src="${image.url}" alt="${prefix} ${i+1}"><a class="rr-action" href="${image.url}" download="${escape(files[i].name)}">下载${images.length>1?'第 '+(i+1)+' 张':''}</a>`).join('')}<p><button type="button" class="rr-action" data-rr="close-export">返回记录</button></p></section>`;panel.append(modal);
  }
  async function statsImage(){
    await loadFonts();const data=aggregate(),days=chosen(),canvas=document.createElement('canvas');
    const hours=readingHours(), words=cloudWords(), hasPatterns=hours.reduce((a,b)=>a+b,0)>=3||words.length;
    canvas.width=1080;canvas.height=1260+data.books.length*90+(hasPatterns?560:0);const c=canvas.getContext('2d');
    const paperGradient=c.createLinearGradient(0,0,1080,0);paperGradient.addColorStop(0,'#fbf9f0');paperGradient.addColorStop(1,'#f0ede2');
    c.fillStyle=paperGradient;c.fillRect(0,0,canvas.width,canvas.height);
    // Static paper flecks are rendered once, without a live texture/filter.
    let seed=2609;const rand=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};
    c.fillStyle='#5d584a08';for(let n=0;n<12000;n++)c.fillRect(rand()*1080,rand()*canvas.height,rand()*1.4+.3,.7);
    const line=(x,y,width,ink='#99988b80')=>{c.strokeStyle=ink;c.lineWidth=1;c.beginPath();c.moveTo(x,y);c.lineTo(x+width,y+.3);c.stroke();};
    const mark=(x,y,width,height)=>{c.fillStyle='#304d62';c.beginPath();c.moveTo(x,y+height*.25);c.lineTo(x+width*.18,y);c.lineTo(x+width*.9,y+height*.08);c.lineTo(x+width,y+height*.35);c.lineTo(x+width*.97,y+height*.75);c.lineTo(x+width*.25,y+height);c.lineTo(x,y+height*.85);c.closePath();c.fill();};
    c.fillStyle='#242521';c.textAlign='left';c.font='20px "Songti SC","STSong","SimSun",serif';c.fillText('RAIN CHAMBER / READING JOURNAL',80,70);
    c.font='58px "Songti SC",serif';c.fillText('与你共读的日子',80,157);
    c.font='21px "Songti SC","STSong","SimSun",serif';c.fillText('THE DAYS WE READ TOGETHER',80,219);
    c.save();c.translate(793,194);c.rotate(-.07);c.font='42px ReceiptScript';c.fillText('Reading Along',0,0);c.restore();
    c.font='23px "Songti SC","STSong","SimSun",serif';c.fillText(`${state.from} — ${state.to}`,80,269);line(80,292,920);
    c.font='46px "Songti SC","STSong","SimSun",serif';c.fillText(compactDuration(data.seconds),80,357);
    c.font='22px "Songti SC",serif';c.fillText('约共读时长',80,405);mark(80,423,137,4);
    c.fillStyle='#242521';c.font='40px "Songti SC","STSong","SimSun",serif';c.fillText(String(data.books.length),548,357);c.fillText(String(data.days),800,357);
    c.font='22px "Songti SC",serif';c.fillText('翻开过的书',548,405);c.fillText('阅读日',800,405);
    c.font='15px "Songti SC","STSong","SimSun",serif';c.fillStyle='#55564e';c.fillText('01 / TIME BETWEEN THE PAGES',80,496);
    c.fillStyle='#242521';c.font='30px "Songti SC",serif';c.fillText('书页间的时间',80,540);
    const keys=[...state.selected].sort(),values=new Map(days.map(d=>[d.date,d.seconds])),size=keys.length>31?Math.ceil(keys.length/24):1,groups=[];
    for(let i=0;i<keys.length;i+=size){const slice=keys.slice(i,i+size);groups.push({date:slice[0],seconds:slice.reduce((sum,key)=>sum+(values.get(key)||0),0)});}
    const max=Math.max(60,...groups.map(g=>g.seconds)),unit=920/Math.max(1,groups.length);
    groups.forEach((group,i)=>{const height=Math.max(2,group.seconds/max*245),width=Math.min(24,unit*.38),x=80+(i+.5)*unit-width/2;
      c.save();c.globalAlpha=[1,.85,.95][i%3];c.fillStyle='#3e5e73';c.beginPath();c.moveTo(x+1,850-height+1);c.lineTo(x+width*.75,850-height);c.lineTo(x+width,850-height+2);c.lineTo(x+width,850);c.lineTo(x,850);c.closePath();c.fill();c.restore();
      if(groups.length<=12||i%Math.ceil(groups.length/12)===0){c.fillStyle='#42473d';c.font='16px "Songti SC","STSong","SimSun",serif';c.textAlign='center';c.fillText(group.date.slice(5).replace('-','/'),x+width/2,880);c.textAlign='left';}});
    line(80,899,920);const longest=days.filter(day=>day.seconds>0).slice().sort((a,b)=>b.seconds-a.seconds)[0];
    if(longest){c.fillStyle='#363c34';c.font='24px "Songti SC","STSong","SimSun",serif';c.fillText(`${longest.date.slice(5).replace('-','月')}日，读得最久 · ${duration(longest.seconds)}`,80,946);}
    c.fillStyle='#55564e';c.font='15px "Songti SC","STSong","SimSun",serif';c.fillText('02 / BOOKS WE OPENED',80,1040);
    c.fillStyle='#242521';c.font='30px "Songti SC",serif';c.fillText('这些日子读了什么',80,1084);
    let y=1143;const bookMax=Math.max(1,...data.books.map(book=>book.seconds));
    for(const book of data.books){c.font='23px "Songti SC",serif';const lines=wrap(c,book.title,710);c.fillStyle='#242521';c.fillText(lines[0]+(lines.length>1?'…':''),80,y);
      c.font='21px "Songti SC","STSong","SimSun",serif';c.textAlign='right';c.fillText(duration(book.seconds),1000,y);c.textAlign='left';line(80,y+20,920,'#b2b1a460');mark(80,y+17,book.seconds/bookMax*920,6);y+=90;}
    if(hasPatterns){
      line(80,y,920);y+=48;c.fillStyle='#242521';c.font='26px "Songti SC",serif';
      c.fillText('通常何时翻开书',80,y);c.fillText(state.wordRole==='mine'?'我的常用词':'共读伙伴 的常用词',560,y);
      const drawSvg=async(svg,x,top,w,h)=>{const img=new Image();await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=reject;img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);});c.drawImage(img,x,top,w,h);};
      await drawSvg(clockSvg(hours),80,y+16,440,440);await drawSvg(cloudSvg(words),560,y+46,440,360);
    }
    c.fillStyle='#383a32';c.font='32px ReceiptScript';c.fillText('Always by your side',80,canvas.height-94);
    c.fillStyle='#51574a';c.font='17px "Songti SC",serif';c.fillText('时长按阅读心跳估算，包含阅读器内互动 · 东八区',80,canvas.height-52);
    return {canvas,url:canvas.toDataURL('image/png')};
  }
  panel.addEventListener('click',async event=>{const target=event.target;const petal=target.closest('[data-rr-hour]');if(petal){selectHour(Number(petal.dataset.rrHour));return;}const wordRole=target.closest('[data-rr-word-role]')?.dataset.rrWordRole;if(wordRole){state.wordRole=wordRole;host.querySelectorAll('[data-rr-word-role]').forEach(el=>{const selected=el.dataset.rrWordRole===wordRole;el.classList.toggle('on',selected);el.setAttribute('aria-pressed',String(selected));});host.querySelector('.rr-word-cloud').innerHTML=cloudSvg(cloudWords());return;}if(target===panel||target.closest('.shelf-report-close')){close();return;}const tab=target.closest('[data-rr-tab]')?.dataset.rrTab;if(tab){stopFeed();state.canvasToken++;state.tab=tab;render();return;}
    const presetKey=target.closest('[data-rr-preset]')?.dataset.rrPreset;if(presetKey){preset(presetKey);render(true);return;}
    const year=target.closest('[data-rr-year]')?.dataset.rrYear;if(year){state.year+=Number(year);if(state.tab==='almanac'&&!state.day.startsWith(String(state.year)+'-'))state.day=state.report.days.filter(day=>day.date.startsWith(String(state.year)+'-')).at(-1)?.date||`${state.year}-01-01`;render(true);return;}
    const date=target.closest('[data-rr-date]')?.dataset.rrDate,remove=target.closest('[data-rr-remove]')?.dataset.rrRemove;
    if(date||remove){if(state.tab==='print'){const key=date||remove;state.selected.has(key)?state.selected.delete(key):state.selected.add(key);const dates=[...state.selected].sort();state.from=dates[0]||today();state.to=dates.at(-1)||today();state.preset='custom';resetPrint();const scroll=host.querySelector('.rr-print-dates')?.scrollTop||0;render(true);host.querySelector('.rr-print-dates').scrollTop=scroll;}
      else{state.day=date;render(true);host.querySelector(`[data-rr-date="${date}"]`)?.focus({preventScroll:true});host.querySelector('.rr-day-detail')?.scrollIntoView({block:'start',behavior:'smooth'});}return;}
    const filter=target.closest('[data-rr-filter]')?.dataset.rrFilter;if(filter){state.filter=filter;render();return;}
    const status=target.closest('[data-rr-status]');if(status){if(state.busy)return;state.busy=true;status.disabled=true;try{await apiPost(`/book/${status.dataset.book}/reading-status`,{action:status.dataset.rrStatus});state.report=await apiGet('/reading-report');render(true);}catch(error){toast('标记未保存：'+error.message);status.disabled=false;}finally{state.busy=false;}return;}
    const action=target.closest('[data-rr]')?.dataset.rr;
    try{if(action==='range'){pickRange(document.getElementById('rr-from').value,document.getElementById('rr-to').value);render(true);}if(action==='order'){state.order=state.order==='desc'?'asc':'desc';render(true);}if(action==='retry')void open();if(action==='clear-dates'){state.selected.clear();resetPrint();render(true);}if(action==='print')await autoPrint();if(action==='reprint'){resetPrint();render(true);await autoPrint();}if(action==='save-receipt'&&state.feed>=1)await shareImages(state.images,'共读小票');if(action==='share-stats')await shareImages([await statsImage()],'共读统计');if(action==='close-export')target.closest('.rr-export-card').remove();}
    catch(error){toast(error.message);}
  });
  panel.addEventListener('change',event=>{if(event.target.id==='rr-marks')state.includeMarks=event.target.checked;else if(event.target.id==='rr-byday')state.byDay=event.target.checked;else if(event.target.id==='rr-reader-name')state.readerName=event.target.value.trim()||'读者';else if(event.target.id==='rr-ai-name')state.aiName=event.target.value.trim()||'共读伙伴';else if(event.target.id==='rr-signature')state.signature=event.target.value;else return;resetPrint();void prepareReceipt();});
  panel.addEventListener('keydown',event=>{const petal=event.target.closest('[data-rr-hour]');if(petal&&['Enter',' '].includes(event.key)){event.preventDefault();selectHour(Number(petal.dataset.rrHour));return;}if(event.key==='Escape'){if(panel.querySelector('.rr-export-card'))panel.querySelector('.rr-export-card').remove();else close();}if(event.key==='Tab'&&panel.classList.contains('open')){const scope=panel.querySelector('.rr-export-card')||paper,all=[...scope.querySelectorAll('button:not(:disabled),input,a[href]')].filter(el=>el.getClientRects().length&&!el.hidden);if(!all.length)return;const first=all[0],last=all.at(-1);if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}}});
  document.addEventListener('visibilitychange',()=>{if(document.hidden){stopFeed();clearScrollIndicators();}});
  window.ReadingRecords={open,close};
})();
