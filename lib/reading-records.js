const fs = require('fs');
const path = require('path');

const formatter = new Intl.DateTimeFormat('en-CA', {timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'});
function dateKey(value) {
  const date = new Date(value);
  if (!Number.isFinite(date.valueOf())) return '';
  const parts = Object.fromEntries(formatter.formatToParts(date).map(part => [part.type,part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}
function timestamp(value) {
  if (value == null || value === '') return NaN;
  return new Date(value).valueOf();
}
function emptyCounts() { return {mine:0,flo:0,notes:0,offered:0,traces:0,bookmarks:0}; }

// Pure projection: the report never repairs or rewrites source reading data.
function buildReport({books,events,annotations=[],notes=[],traces=[],bookmarks=[],status={events:[]}}) {
  const known = new Map(books.map(book => [book.bookId,book]));
  const days = new Map(), prior = new Map(), first = new Map(), last = new Map(), starts = [];
  const getDay = key => {
    if (!days.has(key)) days.set(key,{date:key,seconds:0,counts:emptyCounts(),books:new Map()});
    return days.get(key);
  };
  const getBook = (day,id) => {
    if (!day.books.has(id)) day.books.set(id,{bookId:id,title:known.get(id).title,seconds:0,counts:emptyCounts()});
    return day.books.get(id);
  };
  const sorted = events.filter(event => known.has(String(event.book)) && Number.isFinite(timestamp(event.createdAt)))
    .slice().sort((a,b) => timestamp(a.createdAt)-timestamp(b.createdAt));
  for (const event of sorted) {
    const id = String(event.book), stamp = timestamp(event.createdAt), duration = Number(event.sessionDuration);
    if (!Number.isFinite(duration) || duration < 0) continue;
    const previous = prior.get(id), gap = previous ? (stamp-previous.stamp)/1000 : Infinity;
    const delta = previous ? duration-previous.duration : 0;
    const same = previous && gap >= 0 && gap <= 600 && delta >= 0 && delta <= gap+5;
    // Historical heartbeats are cumulative. Bound gaps; never add a whole
    // cumulative duration on refresh, or count unobserved hours as reading.
    const seconds = same ? Math.min(300,delta,gap) : duration <= 60 ? Math.min(duration,Number.isFinite(gap) ? gap : duration) : 0;
    const start = same ? null : stamp-Math.min(duration,300)*1000;
    if (start != null && duration <= 300) starts.push({bookId:id,at:new Date(start).toISOString()});
    if (!first.has(id)) first.set(id,new Date(start ?? stamp).toISOString());
    last.set(id,event.createdAt);
    getBook(getDay(dateKey(stamp)),id);
    // Split observed intervals at Shanghai midnight for date selection.
    let cursor = stamp-seconds*1000;
    while (cursor < stamp) {
      const key = dateKey(cursor);
      const nextMidnight = timestamp(`${key}T00:00:00+08:00`)+86400000;
      const end = Math.min(stamp,nextMidnight), amount = (end-cursor)/1000;
      const day = getDay(key); day.seconds += amount; getBook(day,id).seconds += amount;
      cursor = end;
    }
    prior.set(id,{stamp,duration});
  }
  const count = (item,kind,at=item.createdAt) => {
    const id = String(item.bookId || item.book || ''), key = dateKey(timestamp(at));
    if (!known.has(id) || !key) return;
    const day = getDay(key), book = getBook(day,id);
    day.counts[kind]++; book.counts[kind]++;
  };
  for (const item of annotations) {
    count(item,item.createdBy === 'ai' ? 'flo' : 'mine');
    // Comments on another person's highlight still belong to their author.
    for (const comment of item.comments || []) {
      if (comment.createdAt === item.createdAt && (comment.author === 'ai') === (item.createdBy === 'ai')) continue;
      count({...comment,bookId:item.bookId},comment.author === 'ai' ? 'flo' : 'mine');
    }
  }
  for (const item of notes) { count(item,'notes'); if (item.forFlo) count(item,'offered'); }
  for (const item of traces) if ((item.messages || []).some(message => message.role === 'user' && String(message.text || '').trim())) count(item,'traces');
  for (const item of bookmarks) count(item,'bookmarks');
  const history = books.map(book => {
    const actions = (status.events || []).filter(event => event.bookId === book.bookId);
    const current = actions.at(-1);
    const wasOpened = first.has(book.bookId) || Boolean(book.lastOpenedAt || book.lastPos || book.totalReadMs);
    return {...book,firstReadAt:first.get(book.bookId) || null,lastReadAt:last.get(book.bookId) || book.lastOpenedAt || null,
      readingStatus:current?.type === 'finish' ? 'finished' : current?.type === 'reopen' || wasOpened ? 'reading' : 'unopened',
      completedAt:current?.type === 'finish' ? current.at : null,
      completionHistory:actions.filter(event => event.type === 'finish').map(event => event.at),
      statusEvents:actions,firstReadApproximate:true};
  });
  return {days:[...days.values()].sort((a,b)=>a.date.localeCompare(b.date)).map(day=>({...day,minutes:Math.round(day.seconds/60),
    books:[...day.books.values()].map(book=>({...book,minutes:Math.round(book.seconds/60)}))})),
    books:history,starts,approximate:true,timeZone:'Asia/Shanghai',timeBasis:'observed-reading-heartbeats-including-reader-interaction'};
}

function readStatus(file) {
  try { const value=JSON.parse(fs.readFileSync(file,'utf8')); return Array.isArray(value.events) ? value : {events:[]}; }
  catch(error) { if (error.code === 'ENOENT') return {version:1,events:[]}; throw error; }
}
function updateStatus(file,bookId,action,now=new Date().toISOString()) {
  if (!['finish','reopen','undo'].includes(action)) throw new Error('请选择标记读完、重新阅读或撤销');
  const status=readStatus(file), latest=status.events.filter(event=>event.bookId===bookId).at(-1);
  if (action==='undo') {
    if (latest) status.events=status.events.filter(event=>event!==latest);
  } else if (action!=='finish' || latest?.type!=='finish') {
    status.events.push({id:require('crypto').randomUUID(),bookId,type:action,at:now});
  }
  fs.mkdirSync(path.dirname(file),{recursive:true});
  const temp=`${file}.tmp-${process.pid}`;
  fs.writeFileSync(temp,JSON.stringify(status,null,2),{mode:0o600}); fs.renameSync(temp,file);
  return status;
}
module.exports={buildReport,dateKey,readStatus,updateStatus};
