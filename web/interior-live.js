/* Connect the interior preview's objects and paper views to the real reader. */
(() => {
  const $ = id => document.getElementById(id);
  const surface = $('reader');
  const paper = $('r-viewport');
  const syncPaperEdge = () => {
    if (!surface.classList.contains('open')) return;
    const page = paper.getBoundingClientRect();
    const frame = surface.getBoundingClientRect();
    if (page.height > 0) surface.style.setProperty('--reader-paper-top', `${Math.round(page.top - frame.top)}px`);
  };
  const queuePaperEdge = () => requestAnimationFrame(syncPaperEdge);
  new ResizeObserver(queuePaperEdge).observe(paper);
  new ResizeObserver(queuePaperEdge).observe(surface.querySelector('.reader-top'));
  new MutationObserver(queuePaperEdge).observe(surface, {attributes:true,attributeFilter:['class']});
  paper.addEventListener('animationend', queuePaperEdge);
  addEventListener('resize', queuePaperEdge, {passive:true});
  const archive = $('interior-archive');
  const archiveList = $('interior-archive-list');
  const archivePreview = $('interior-archive-preview');
  const toolsView = $('interior-tools-view');
  const state = { kind:'overview', items:[], selected:0, load:0, returnKind:null, composeReturn:null, currentPageNote:null, archiveResume:false, archiveBookId:null, mobileDetail:false, order:{annotations:'desc',traces:'desc',notes:'desc',bookmarks:'desc'}, annotationFilter:'all', reportMonth:null, reportDay:null, reportRecords:[], position:{}, selectedId:{} };
  const archiveCache = new Map();
  const cached = (key, load, ttl = 12000) => {
    const fullKey = `${R.book?.bookId || ''}:${key}`;
    const prior = archiveCache.get(fullKey);
    if (prior && Date.now() - prior.at < ttl) return prior.value;
    const value = Promise.resolve().then(load).catch(error => { archiveCache.delete(fullKey); throw error; });
    archiveCache.set(fullKey, {at:Date.now(),value});
    return value;
  };
  const clearArchiveCache = () => archiveCache.clear();
  window.invalidateInteriorArchiveCache = clearArchiveCache;

  const chapterForSeq = seq => R.manifest?.chapters?.find(ch => ch.baseSeq <= Number(seq) && Number(seq) < ch.baseSeq + ch.paraCount);
  const chapterName = (index, fallback = '') => {
    const chapter = R.manifest?.chapters?.[index];
    return chapter ? displayChapterTitle(chapter, index) : fallback || '阅读现场';
  };
  const dateLabel = value => {
    if (!value) return '';
    const date = new Date(value);
    return Number.isNaN(date.valueOf()) ? '' : date.toLocaleString('zh-CN', {month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'});
  };
  const text = value => esc(String(value ?? ''));
  const normalized = value => String(value || '').replace(/\s+/g,'').trim();
  const anchoredSeq = (chapterIndex, exact) => {
    const chapter = R.chapters[chapterIndex];
    if (!chapter || !exact) return null;
    const lines = String(exact).split(/\n+/).map(normalized).filter(line => line.length >= 7 && line !== normalized(chapter.title));
    for (const line of lines) {
      const index = chapter.paragraphs.findIndex(paragraph => normalized(paragraph).includes(line.slice(0,Math.min(36,line.length))));
      if (index >= 0) return chapter.baseSeq + index;
    }
    return null;
  };
  const pageForSeq = (chapterIndex, seq) => {
    const chapter = R.chapters[chapterIndex];
    const para = Number(seq) - Number(chapter?.baseSeq);
    return Number.isInteger(para) && para >= 0 && para < chapter?.paragraphs.length ? R.paraPages[para]?.start : null;
  };
  const noteSeq = (note, chapterIndex) => {
    const saved = note.seqStart == null ? null : Number(note.seqStart);
    const chapter = R.chapters[chapterIndex];
    const validSaved = Number.isInteger(saved) && saved >= chapter?.baseSeq && saved < chapter.baseSeq + chapter.paragraphs.length;
    const matched = anchoredSeq(chapterIndex,note.anchorExact);
    return matched ?? (validSaved ? saved : null);
  };
  const traceSeq = (session, chapterIndex) => {
    const annotation = session.anchor?.annotationId && R.annos?.find(item => item.id === session.anchor.annotationId);
    if (annotation && chapterForSeq(annotation.seq)?.idx === chapterIndex) return Number(annotation.seq);
    const chapter = R.chapters[chapterIndex];
    const saved = session.anchor?.seq == null ? null : Number(session.anchor.seq);
    const validSaved = Number.isInteger(saved) && saved >= chapter?.baseSeq && saved < chapter.baseSeq + chapter.paragraphs.length;
    const matched = anchoredSeq(chapterIndex,session.anchor?.exact);
    return matched ?? (validSaved ? saved : null);
  };

  async function annotationItems() {
    if (R.book) {
      try {
        const result = await cached('annotations', () => apiGet('/annotations/' + encodeURIComponent(R.book.bookId)));
        R.annos = Array.isArray(result.annotations) ? result.annotations : (R.annos || []);
      } catch (error) { console.warn('批注档案刷新失败，继续使用当前记录。', error); }
    }
    return (Array.isArray(R.annos) ? R.annos : []).slice().sort((a,b) => Number(a.seq)-Number(b.seq)).map(annotation => {
      const chapter = chapterForSeq(annotation.seq);
      const comments = (Array.isArray(annotation.comments) ? annotation.comments : []).map(comment => comment.text).filter(Boolean).join('；');
      return { type:'annotations', raw:annotation, chapter:chapter?.idx ?? 0, seq:annotation.seq, title:`${annotation.createdBy === 'ai' ? identityLabel('ai') : identityLabel('human')} · ${chapterName(chapter?.idx ?? 0)}`, quote:annotation.quote || '', response:comments, time:annotation.createdAt, ai:annotation.createdBy === 'ai' };
    });
  }
  const traceQuote = session => String(session?.anchor?.exact || session?.anchor?.quote || session?.anchor?.text || session?.quote || '').trim();
  async function traceItems() {
    const result = await cached('traces', () => apiGet('/flo/conversation/history?bookId=' + encodeURIComponent(R.book.bookId)));
    const sessions = result.conversations || [];
    await Promise.all([...new Set(sessions.map(session => Number(session.chapter ?? session.anchor?.chapter)).filter(Number.isInteger))].map(index => loadChapter(index).catch(() => null)));
    return sessions.slice().sort((a,b) => Number(b.createdAt || 0)-Number(a.createdAt || 0)).map(session => {
      const messages = (session.messages || []).map((message,index)=>({...message,messageIndex:index})).filter(message => String(message.text || '').trim());
      const first = messages[0];
      const rawPage = session.anchor?.page ?? session.page;
      const chapter = Number(session.chapter ?? session.anchor?.chapter) || 0;
      const seq = traceSeq(session,chapter);
      const precise = seq != null;
      return {type:'traces',raw:session,chapter,page:precise ? pageForSeq(chapter,seq) : rawPage == null ? null : Number(rawPage),seq,precise,title:`${chapterName(chapter, session.chapterTitle)} · 共读留痕`,quote:(precise ? traceQuote(session) : first?.text) || first?.text || '这段对话没有正文摘要',response:messages,time:session.createdAt,initiator:first?.role === 'assistant' ? 'ai' : 'human'};
    });
  }
  async function noteItems() {
    const result = await cached('notes', () => apiGet('/flo/notes/' + encodeURIComponent(R.book.bookId)));
    return (Array.isArray(result.notes) ? result.notes : []).slice().sort((a,b) => new Date(b.createdAt)-new Date(a.createdAt)).map(note => ({type:'notes',raw:note,chapter:note.chapter == null ? null : Number(note.chapter),page:note.page == null ? null : Number(note.page),seq:note.seqStart,title:`${note.author === 'ai' ? identityLabel('ai') : identityLabel('human')} · ${chapterName(Number(note.chapter) || 0)}`,quote:note.text || note.reflection || '',response:note.forFlo ? '藏给 共读伙伴 的页边私语' : '留在这页的私语',time:note.createdAt,ai:note.author === 'ai'}));
  }
  let pageWhisperVersion = 0;
  async function renderPageWhisper() {
    const noteObject = $('interior-note');
    if (!noteObject || !R.book || !surface.classList.contains('open')) return;
    const version = ++pageWhisperVersion;
    try {
      const notes = await noteItems();
      if (version !== pageWhisperVersion || !surface.classList.contains('open')) return;
      const current = notes.find(note => {
        if (note.chapter == null || note.chapter !== Number(R.ch)) return false;
        const seq = noteSeq(note.raw,R.ch);
        const page = seq == null ? note.page : pageForSeq(R.ch,seq);
        return page != null && Math.floor(page / (R.spreadSize || 1)) === Math.floor(R.page / (R.spreadSize || 1));
      });
      if (!current) {
        state.currentPageNote = null;
        noteObject.classList.remove('has-page-whisper','note-square','note-round','curled');
        noteObject.classList.add('note-empty');
        noteObject.innerHTML = '<span class="note-empty-label">＋ 私语</span>';
        return;
      }
      const body = String(current.quote || '').trim();
      state.currentPageNote = current.raw.id;
      const excerpt = body.length > 28 ? `${body.slice(0,28)}…` : body;
      noteObject.classList.add('has-page-whisper');
      noteObject.classList.remove('note-empty');
      noteObject.classList.toggle('note-round',body.length <= 14);
      noteObject.classList.toggle('note-square',body.length > 14);
      noteObject.innerHTML = `<i class="interior-clip"></i>${text(excerpt).replace(/\n/g,'<br>')}<small>${text(identityLabel(current.raw.author || 'human'))} · 页边私语</small><span class="interior-note-corner" title="收起纸条" aria-hidden="true">↶</span>`;
      requestAnimationFrame(positionMarginAnnotation);
    } catch (error) { console.warn('页边私语没有显示在当前页。', error); }
  }
  let pageTraceVersion = 0;
  async function renderPageTrace() {
    const host = $('interior-page-traces');
    if (!host || !R.book || !surface.classList.contains('open')) return;
    const version = ++pageTraceVersion;
    try {
      const entries = await traceItems();
      if (version !== pageTraceVersion || !surface.classList.contains('open')) return;
      const current = entries.filter(entry => {
        if (!entry.precise || entry.chapter !== Number(R.ch)) return false;
        const seq = traceSeq(entry.raw,R.ch);
        const page = seq == null ? null : pageForSeq(R.ch,seq);
        return page != null && Math.floor(page / (R.spreadSize || 1)) === Math.floor(R.page / (R.spreadSize || 1));
      });
      host.replaceChildren(...current.map((entry, index) => {
        const slip = document.createElement('button');
        slip.type = 'button';
        slip.className = `interior-object interior-page-trace ${entry.initiator === 'ai' ? 'by-ai' : ''} ${(pageForSeq(R.ch,traceSeq(entry.raw,R.ch)) - R.page) % 2 === 1 ? 'on-right' : ''}`;
        slip.dataset.interiorAction = 'archive-traces';
        slip.dataset.traceId = entry.raw.id;
        slip.dataset.traceSlot = String(index);
        slip.style.bottom = `calc(18% + ${index * 86}px)`;
        slip.setAttribute('aria-label','翻看这条留痕');
        const first = entry.response.find(message => String(message.text || '').trim());
        const body = String(first?.text || entry.quote || '').trim();
        slip.innerHTML = `<small>共读留痕</small><span class="interior-page-trace-text">${text(body.length > 24 ? `${body.slice(0,24)}…` : body)}</span><i class="interior-page-trace-corner" aria-hidden="true"></i>`;
        return slip;
      }));
      requestAnimationFrame(positionMarginAnnotation);
    } catch (error) { host.replaceChildren(); }
  }
  async function bookmarkItems() {
    const marks = (R.marks || []).slice().sort((a,b) => Number(a.seq)-Number(b.seq));
    const chapters = [...new Set(marks.map(mark => Number(mark.chapter) || 0))];
    await Promise.all(chapters.map(index => loadChapter(index).catch(() => null)));
    return marks.map(mark => {
      const index = Number(mark.chapter) || 0;
      const chapter = R.chapters[index];
      const source = (chapter?.paragraphs || []).filter(paragraph => paragraph && paragraph !== chapter?.title).join('\n');
      const excerpt = String(mark.excerpt || '').trim();
      const start = Math.max(0, source.indexOf(excerpt));
      const nearby = source.slice(Math.max(0, start - 72), start + Math.max(260, excerpt.length + 170)).trim();
      const summary = nearby || source.slice(0, 360) || '这一页还没有可显示的章节内容。';
      return {type:'bookmarks',raw:mark,chapter:index,seq:Number(mark.seq),title:mark.chapterTitle || chapterName(index),quote:excerpt || '夹在书页里的书签',response:summary,time:mark.createdAt};
    });
  }
  const kinds = {overview:'共读收据 / 阅读档案',annotations:'批注档案',traces:'共读留痕',notes:'页边私语',bookmarks:'书签与回跳'};
  const recordDay = value => {
    const date = new Date(value || '');
    return Number.isNaN(date.valueOf()) ? '' : `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
  };
  async function overviewItems() {
    const [annotationResult,traceResult,noteResult] = await Promise.allSettled([
      annotationItems(),
      cached('traces', () => apiGet('/flo/conversation/history?bookId=' + encodeURIComponent(R.book.bookId))),
      cached('notes', () => apiGet('/flo/notes/' + encodeURIComponent(R.book.bookId)))
    ]);
    const annotations = annotationResult.status === 'fulfilled' ? annotationResult.value : [];
    const traces = traceResult.status === 'fulfilled' ? traceResult.value.conversations || [] : [];
    const notes = noteResult.status === 'fulfilled' ? noteResult.value.notes || [] : [];
    const marks = Array.isArray(R.marks) ? R.marks : [];
    const chosen = state.annotationFilter;
    const include = by => chosen === 'all' || chosen === by;
    const visibleAnnotations = annotations.filter(item => include(item.ai ? 'ai' : 'human'));
    const visibleTraces = traces.filter(item => include(item.messages?.find(message => String(message.text || '').trim())?.role === 'assistant' ? 'ai' : 'human'));
    const visibleNotes = notes.filter(item => include(item.author === 'ai' ? 'ai' : 'human'));
    const visibleMarks = marks.filter(() => include('human'));
    state.reportRecords = [
      ...visibleAnnotations.map(item => ({kind:'annotation',by:item.ai ? 'ai' : 'human',day:recordDay(item.time)})),
      ...visibleTraces.map(item => ({kind:'trace',day:recordDay(item.createdAt)})),
      ...visibleNotes.map(item => ({kind:'note',day:recordDay(item.createdAt),forFlo:item.forFlo === true})),
      ...visibleMarks.map(item => ({kind:'bookmark',day:recordDay(item.createdAt)}))
    ].filter(item => item.day);
    const latest = state.reportRecords.map(item => item.day).sort().at(-1);
    if (!state.reportMonth) state.reportMonth = (latest || recordDay(new Date())).slice(0,7);
    if (!state.reportDay || !state.reportRecords.some(item => item.day === state.reportDay)) state.reportDay = latest || '';
    const entries = [{type:'report',title:'这本书的共读日历',quote:`${state.reportRecords.length} 处留在书页里的记录 · ${new Set(state.reportRecords.map(item => item.day)).size} 个共读日`}];
    if (visibleAnnotations.length) entries.push({type:'overview',kind:'annotations',title:`标注 · ${visibleAnnotations.length} 条`,quote:'原文划线、批注与页边手写。'});
    if (visibleTraces.length) entries.push({type:'overview',kind:'traces',title:`留痕 · ${visibleTraces.length} 次对话`,quote:'停留过的时刻、继续对话与回到原文。'});
    if (visibleNotes.length) entries.push({type:'overview',kind:'notes',title:`私语 · ${visibleNotes.length} 张纸条`,quote:'夹在书页边上的私人留言。'});
    if (visibleMarks.length) entries.push({type:'overview',kind:'bookmarks',title:`书签 · ${visibleMarks.length} 枚`,quote:'从书口露出的页码与过去的阅读位置。'});
    return entries;
  }
  function reportHtml() {
    const [year,month] = String(state.reportMonth || recordDay(new Date()).slice(0,7)).split('-').map(Number);
    const count = new Date(year, month, 0).getDate();
    const offset = (new Date(year,month-1,1).getDay()+6)%7;
    const all = state.reportRecords;
    const totals = day => {
      const records = all.filter(item => item.day === day);
      const countKind = (kind,by) => records.filter(item => item.kind === kind && (!by || item.by === by)).length;
      return {size:records.length,parts:[
        countKind('annotation','human') && `你留下 ${countKind('annotation','human')} 条批注`,
        countKind('annotation','ai') && `共读伙伴 留下 ${countKind('annotation','ai')} 条批注`,
        countKind('trace') && `${countKind('trace')} 次共读对话`,
        countKind('note') && `${countKind('note')} 张私语${records.some(item => item.kind === 'note' && item.forFlo) ? '，其中一张藏进页边' : ''}`,
        countKind('bookmark') && `${countKind('bookmark')} 枚书签`
      ].filter(Boolean)};
    };
    const days = Array.from({length:offset},()=>'<span></span>');
    for(let day=1;day<=count;day++) {
      const key = `${year}-${String(month).padStart(2,'0')}-${String(day).padStart(2,'0')}`;
      const total = totals(key);
      days.push(`<button type="button" class="report-day depth-${Math.min(4,total.size)} ${state.reportDay === key ? 'on' : ''}" data-interior-report-day="${key}" aria-label="${key}，${total.size} 条记录">${day}</button>`);
    }
    const selected = state.reportDay?.startsWith(state.reportMonth) ? state.reportDay : '';
    const detail = selected ? totals(selected) : {size:0,parts:[]};
    const yearDays = new Set(all.filter(item => item.day.startsWith(String(year))).map(item => item.day)).size;
    return `<div class="interior-report"><div class="report-year">${year} <span>READING YEAR · ${yearDays} 个共读日</span></div><div class="report-month"><button type="button" data-interior-report-month="-1" aria-label="上个月">‹</button><strong>${year} / ${String(month).padStart(2,'0')}</strong><button type="button" data-interior-report-month="1" aria-label="下个月">›</button></div><div class="report-week">${['一','二','三','四','五','六','日'].map(day=>`<span>${day}</span>`).join('')}</div><div class="report-grid">${days.join('')}</div><div class="report-detail"><b>${selected ? text(selected.replaceAll('-','.')) : '选择一天'}</b>${detail.parts.length ? `<p>${detail.parts.map(text).join('，')}。</p>` : '<p>这一天没有留下记录。</p>'}</div></div>`;
  }
  function tracePreview(messages) {
    const first = Array.isArray(messages) ? messages[0] : null;
    if (!first) return '';
    return `<p class="trace-snippet ${first.role === 'assistant' ? 'ai' : 'human'}"><span>${text(first.role === 'assistant' ? identityLabel('ai') : identityLabel('human'))}</span>${text(first.text).slice(0,100)}</p>`;
  }
  function listHtml(item, index) {
    const detail = item.type === 'traces' ? tracePreview(item.response) : item.type === 'bookmarks' ? '' : item.response ? `<p class="response">${text(item.response).slice(0,110)}</p>` : '';
    const traceHead = item.type === 'traces' ? `<strong class="trace-chapter">第 ${Number(item.chapter || 0) + 1} 章</strong>` : '';
    const traceClass = item.type === 'traces' ? `initiator-${item.initiator || 'human'}` : '';
    return `<button type="button" class="interior-archive-item ${item.ai ? 'ai' : ''} ${item.type === 'traces' ? 'trace-record' : ''} ${traceClass} ${index === state.selected ? 'on' : ''}" data-interior-item="${index}">${traceHead}<small>${text(item.title)}${item.time ? ' · ' + text(dateLabel(item.time)) : ''}</small><p class="quote">${text(item.quote).slice(0,150)}</p>${detail}</button>`;
  }
  function showArchivePreview() {
    const mobileBack = '<button type="button" class="interior-mobile-back" data-interior-archive-action="back-list">← 返回列表</button>';
    const item = state.items[state.selected];
    archive.classList.toggle('mobile-detail', state.mobileDetail);
    if (!item) { archivePreview.innerHTML = `${mobileBack}<b>${text(kinds[state.kind])}</b><p>这本书里还没有${text(kinds[state.kind])}。</p>${state.kind === 'notes' ? '<button type="button" data-interior-archive-action="compose">写一张私语</button>' : ''}`; return; }
    if (item.type === 'report') { archivePreview.innerHTML = mobileBack + reportHtml(); archiveList.querySelectorAll('.interior-archive-item').forEach((button,index) => button.classList.toggle('on', index === state.selected)); return; }
    let actions = '';
    if (item.type === 'overview') actions = '<button type="button" data-interior-archive-action="open-kind">翻开这一栏</button>';
    if (item.type === 'annotations') actions = '<button type="button" data-interior-archive-action="collect">收纳这句</button><button type="button" data-interior-archive-action="jump">查看原文</button><button type="button" data-interior-archive-action="edit">编辑批注</button><button type="button" data-interior-archive-action="ask">问 共读伙伴</button><button type="button" data-interior-archive-action="delete-annotation">删除批注</button>';
    if (item.type === 'traces') actions = `<button type="button" data-interior-archive-action="resume">继续对话</button><button type="button" data-interior-archive-action="jump">${item.precise ? '定位原文' : '查看章节'}</button><button type="button" data-interior-archive-action="delete-trace">删除留痕</button>`;
    if (item.type === 'notes') actions = `<button type="button" data-interior-archive-action="jump">回到原文</button><button type="button" data-interior-archive-action="edit-note">修改私语</button><button type="button" data-interior-archive-action="delete-note">删除私语</button><button type="button" data-interior-archive-action="share-note">${item.raw.forFlo ? '已藏进页边' : '藏进页边'}</button>`;
    if (item.type === 'bookmarks') actions = '<button type="button" data-interior-archive-action="jump">回到原文</button><button type="button" data-interior-archive-action="remove-mark">抽回书签</button>';
    const normalizedQuote = String(item.quote || '').replace(/\s+/g,'').trim();
    const traceMessages = (item.type === 'traces' ? item.response : []).filter((message,index) => {
      const body = String(message.text || '').replace(/\s+/g,'').trim();
      return !(index === 0 && normalizedQuote.length > 8 && body === normalizedQuote);
    });
    const traceDetail = item.type === 'traces' ? `<div class="interior-trace-thread"><blockquote>「${text(item.quote)}」</blockquote>${traceMessages.map((message,index)=>`<div class="trace-message ${message.role === 'assistant' ? 'ai' : 'human'} trace-slip-${index % 3}"><small>${text(message.role === 'assistant' ? identityLabel('ai') : identityLabel('human'))}</small><p class="trace-message-copy" data-chat-raw="${text(message.text || '')}">${renderFloChatText(message.text,message.highlights)}</p>${window.ReadingCollections?.chatActions(message,{bookId:R.book.bookId,conversationId:item.raw.id,index:message.messageIndex,messageId:message.id}) || ''}${message.role === 'assistant' ? '' : `<button type="button" data-interior-edit-trace="${text(item.raw.id)}" data-interior-message-index="${message.messageIndex}">编辑显示</button>`}</div>`).join('')}</div>` : '';
    const summary = item.type === 'bookmarks' ? `<p class="bookmark-summary">${text(item.response || '回到这页，继续阅读。')}</p>` : item.type === 'traces' ? traceDetail : item.response ? `<p>${text(item.response)}</p>` : '';
    const lead = item.type === 'traces' ? '' : `<p>${text(item.quote)}</p>`;
    archivePreview.innerHTML = `${mobileBack}<b>${text(item.title)}${item.time ? ' · ' + text(dateLabel(item.time)) : ''}</b>${lead}${summary}${actions}`;
    archiveList.querySelectorAll('.interior-archive-item').forEach((button,index) => button.classList.toggle('on', index === state.selected));
    if (item.raw?.id) state.selectedId[state.kind] = item.raw.id;
  }
  async function openArchive(kind = 'annotations', {resume = false, resetScroll = false} = {}) {
    if (!R.book) return;
    if (state.archiveBookId !== R.book.bookId) {
      state.archiveBookId = R.book.bookId;
      state.archiveResume = false;
      state.position = {};
      state.selectedId = {};
      state.kind = 'overview';
      state.reportMonth = null;
      state.reportDay = null;
      state.annotationFilter = 'all';
      clearArchiveCache();
      if (resume) kind = 'overview';
      resume = false;
    }
    if (archive.classList.contains('open')) state.position[state.kind] = archiveList.scrollTop;
    if (resetScroll) state.position[kind] = 0;
    const load = ++state.load;
    state.kind = kinds[kind] ? kind : 'annotations'; state.selected = 0; state.items = []; state.mobileDetail = false;
    archive.classList.remove('mobile-detail');
    state.archiveResume = true;
    toolsView.classList.remove('open');
    archive.classList.add('open');
    $('interior-archive-title').textContent = kinds[state.kind];
    $('interior-archive-tabs').querySelectorAll('button').forEach(button => button.classList.toggle('on', button.dataset.interiorTab === state.kind));
    const sorting = $('interior-archive-sort');
    sorting.hidden = state.kind === 'overview';
    sorting.querySelectorAll('button').forEach(button => button.classList.toggle('on', button.dataset.interiorSort === state.order[state.kind]));
    const filtering = $('interior-archive-filter');
    filtering.hidden = !['annotations','overview'].includes(state.kind);
    archive.classList.toggle('filtering', state.kind === 'annotations');
    archive.classList.toggle('overview-filter', state.kind === 'overview');
    filtering.querySelectorAll('button').forEach(button => button.classList.toggle('on', button.dataset.interiorFilter === state.annotationFilter));
    archiveList.innerHTML = '<p class="interior-loading">正在整理书页里的记录…</p>';
    archivePreview.innerHTML = '';
    try {
      let items = state.kind === 'overview' ? await overviewItems() : state.kind === 'annotations' ? await annotationItems() : state.kind === 'traces' ? await traceItems() : state.kind === 'notes' ? await noteItems() : await bookmarkItems();
      if (load !== state.load) return;
      if (state.kind === 'annotations' && state.annotationFilter !== 'all') items = items.filter(item => state.annotationFilter === 'ai' ? item.ai : !item.ai);
      if (state.kind !== 'overview') items.sort((a,b) => {
        const value = String(a.time || '').localeCompare(String(b.time || '')) || Number(a.seq || 0) - Number(b.seq || 0) || String(a.raw?.id || '').localeCompare(String(b.raw?.id || ''));
        return state.order[state.kind] === 'asc' ? value : -value;
      });
      state.items = items;
      const savedIndex = items.findIndex(item => item.raw?.id && item.raw.id === state.selectedId[state.kind]);
      if (resume && savedIndex >= 0) state.selected = savedIndex;
      archiveList.innerHTML = items.length ? items.map(listHtml).join('') : `<p class="interior-loading">${state.kind === 'annotations' && state.annotationFilter !== 'all' ? '这一类还没有批注。' : `这本书里还没有${text(kinds[state.kind])}。`}</p>`;
      showArchivePreview();
      if (resume) archiveList.scrollTop = state.position[state.kind] || 0;
    } catch (error) {
      if (load !== state.load) return;
      archiveList.innerHTML = '<p class="interior-loading">记录暂时没有载入。</p>';
      console.warn('阅读档案加载失败', error);
    }
  }
  window.openInteriorArchive = openArchive;
  async function openPageNote() {
    const noteId = state.currentPageNote;
    if (!noteId) { openWhisperCompose(); return; }
    await openArchive('notes');
    const index = state.items.findIndex(item => item.raw.id === noteId);
    if (index >= 0) { state.selected = index; showArchivePreview(); }
  }
  function closeArchive({reset = false} = {}) {
    if (archive.classList.contains('open')) state.position[state.kind] = archiveList.scrollTop;
    ++state.load; archive.classList.remove('open','mobile-detail'); state.mobileDetail = false;
    if (reset) { state.archiveResume = false; state.kind = 'overview'; state.selected = 0; state.position = {}; state.selectedId = {}; }
  }
  function closeTools() { toolsView.classList.remove('open'); }
  window.closeInteriorViews = () => { closeArchive(); closeTools(); surface.classList.remove('interior-trace-mode','commenting'); };
  async function jumpTo(item) {
    if (!item || !R.book) return;
    closeArchive();
    const chapter = Number(item.chapter) || 0;
    await loadChapter(chapter);
    const savedSeq = item.seq != null && Number.isInteger(Number(item.seq)) ? Number(item.seq) : null;
    const seq = item.type === 'traces' ? traceSeq(item.raw,chapter) : item.type === 'notes' ? noteSeq(item.raw,chapter) : savedSeq;
    await showChapter(chapter,seq);
    if (seq == null && item.page != null && item.type !== 'traces') gotoPage(item.page,{silentIfSame:false});
    if (item.type === 'traces' && seq == null) toast('这段旧留痕缺少可靠的原文位置，已打开所在章节。');
  }
  async function archiveAction(action) {
    const item = state.items[state.selected];
    if (action === 'compose') { state.composeReturn = state.kind; closeArchive(); openWhisperCompose(); return; }
    if (!item) return;
    if (action === 'open-kind' && item.type === 'overview') { await openArchive(item.kind); return; }
    if (action === 'jump') { await jumpTo(item); return; }
    if (action === 'edit' && item.type === 'annotations') { state.returnKind = 'annotations'; closeArchive(); openSheet('detail', item.raw, {jump:true}); return; }
    if (action === 'collect' && item.type === 'annotations') { void window.ReadingCollections.collect({kind:'annotation',bookId:R.book.bookId,annotationId:item.raw.id},item.raw.quote); return; }
    if (action === 'ask' && item.type === 'annotations') { closeArchive(); openSheet('detail', item.raw, {jump:true}); $('sheet-ask-flo').click(); return; }
    if (action === 'delete-annotation' && item.type === 'annotations') {
      if (!window.confirm('确定删除这条批注吗？')) return;
      try { await apiDelete('/annotations/' + encodeURIComponent(R.book.bookId) + '/' + encodeURIComponent(item.raw.id)); clearArchiveCache(); R.annos = (R.annos || []).filter(annotation => annotation.id !== item.raw.id); closeMarginAnnotation?.(item.raw.id); await openArchive('annotations'); refreshPage(); toast('批注已删除'); }
      catch (error) { toast('批注删除失败：' + error.message); }
      return;
    }
    if (action === 'resume' && item.type === 'traces') { closeArchive(); resumeFloSession(item.raw); return; }
    if (action === 'delete-trace' && item.type === 'traces') {
      if (!window.confirm('确定删除这条留痕吗？')) return;
      try { await apiDelete('/flo/conversation/' + encodeURIComponent(R.book.bookId) + '/' + encodeURIComponent(item.raw.id)); clearArchiveCache(); await openArchive('traces'); refreshPage(); toast('留痕已删除'); }
      catch (error) { toast('留痕删除失败：' + error.message); }
      return;
    }
    if (action === 'share-note' && item.type === 'notes') { const next = !item.raw.forFlo; await apiPut('/flo/notes/' + encodeURIComponent(R.book.bookId) + '/' + encodeURIComponent(item.raw.id), {forFlo:next}); clearArchiveCache(); await openArchive('notes'); toast(next ? '已悄悄藏进页边' : '已从页边取回'); return; }
    if (action === 'edit-note' && item.type === 'notes') {
      archivePreview.innerHTML = `<b>修改这张私语</b><textarea class="interior-note-editor" id="interior-note-editor" maxlength="1200">${text(item.raw.text || item.raw.reflection || '')}</textarea><button type="button" data-interior-archive-action="save-note">保存修改</button><button type="button" data-interior-archive-action="cancel-note">取消</button>`;
      $('interior-note-editor')?.focus(); return;
    }
    if (action === 'cancel-note') { showArchivePreview(); return; }
    if (action === 'save-note' && item.type === 'notes') {
      const value = String($('interior-note-editor')?.value || '').trim();
      if (!value) { toast('私语内容不能为空'); return; }
      try { await apiPut('/flo/notes/' + encodeURIComponent(R.book.bookId) + '/' + encodeURIComponent(item.raw.id), {text:value,reflection:value}); clearArchiveCache(); await openArchive('notes'); refreshPage(); toast('私语已更新'); }
      catch(error) { toast('私语更新失败：'+error.message); }
      return;
    }
    if (action === 'delete-note' && item.type === 'notes') {
      if (!window.confirm('确定删除这张私语吗？')) return;
      try { await apiDelete('/flo/notes/' + encodeURIComponent(R.book.bookId) + '/' + encodeURIComponent(item.raw.id)); clearArchiveCache(); await openArchive('notes'); refreshPage(); toast('私语已删除'); }
      catch(error) { toast('私语删除失败：'+error.message); }
      return;
    }
    if (action === 'remove-mark' && item.type === 'bookmarks') {
      try { await apiDelete(`/bookmarks/${R.book.bookId}/${item.raw.id}`); clearArchiveCache(); R.marks = R.marks.filter(mark => mark.id !== item.raw.id); updateMarkBtn(); refreshPage(); await openArchive('bookmarks'); }
      catch (error) { toast('书签未能抽回：' + error.message); }
    }
  }
  function refreshPage() {
    if (!surface.classList.contains('open') || !R.book) return;
    const chapter = R.chapters[R.ch];
    $('interior-receipt-chapter').textContent = 'chapter / ' + String((R.ch ?? 0) + 1).padStart(2,'0');
    $('interior-receipt-page').textContent = 'page / ' + String((R.page ?? 0) + 1).padStart(3,'0');
    $('interior-receipt-time').textContent = 'rain / ' + Math.max(0, Math.round((R.book.totalReadMs || 0)/60000)) + ' min';
    $('interior-bookmark-page').textContent = `${String((R.ch ?? 0)+1).padStart(2,'0')} / ${String((R.page ?? 0)+1).padStart(3,'0')}`;
    const marked = Boolean(pageMark());
    $('interior-bookmark-ribbon').classList.toggle('active', marked);
    $('interior-bookmark-ribbon').setAttribute('aria-label', marked ? '抽回本页书签' : '在本页添加书签');
    $('interior-font-value').textContent = $('fs-val').textContent || '17';
    $('interior-line-value').textContent = $('lh-val').textContent || '1.9';
    $('interior-weather').textContent = document.documentElement.dataset.theme === 'dark' ? 'WEATHER / 切换 MIST' : 'WEATHER / 切换 NIGHT';
    if (chapter) $('interior-receipt-chapter').title = displayChapterTitle(chapter, R.ch);
    void renderPageWhisper();
    void renderPageTrace();
  }
  window.refreshInteriorPage = refreshPage;
  function openTools() { closeArchive(); refreshPage(); $('interior-settings').classList.remove('open'); toolsView.classList.add('open'); }
  async function toolAction(name) {
    if (name === 'settings') { $('interior-settings').classList.toggle('open'); return; }
    closeTools();
    if (name === 'toc') { state.returnKind = 'tools'; openTocSheet(); }
    if (name === 'bookmarks') openArchive('bookmarks');
    if (name === 'previous' && R.ch > 0) await showChapter(R.ch - 1, null);
    if (name === 'next' && R.ch < R.manifest.chapterCount - 1) await showChapter(R.ch + 1, null);
  }
  function settingAction(name) {
    const targets = {
      'fs-dec':'#fs-dec','fs-inc':'#fs-inc','lh-dec':'#lh-dec','lh-inc':'#lh-inc',
      'theme-system':'#theme-seg [data-t="system"]','theme-light':'#theme-seg [data-t="light"]','theme-dark':'#theme-seg [data-t="dark"]',
      'bg-sand':'#bg-seg [data-bg="sand"]','bg-mist':'#bg-seg [data-bg="mist"]','bg-lavender':'#bg-seg [data-bg="lavender"]','bg-blue':'#bg-seg [data-bg="blue"]','bg-green':'#bg-seg [data-bg="green"]',
      'dwell':'#dwell-row','flo-interest':'#flo-interest-row','flo-unit-interest':'#flo-unit-interest-row'
    };
    if (name.startsWith('theme-')) { settings.theme = name.slice(6); saveSettings(); applyTheme(); }
    else if (name.startsWith('bg-')) { settings.background = name.slice(3); saveSettings(); applyTheme(); }
    else document.querySelector(targets[name])?.click();
    refreshPage();
  }
  async function objectAction(name, source = null) {
    if (name === 'archive') { await openArchive(state.archiveResume ? state.kind : 'overview', {resume:state.archiveResume}); return; }
    if (name.startsWith('archive-')) {
      const kind = name.slice(8);
      await openArchive(kind);
      const id = source?.dataset.traceId;
      if (kind === 'traces' && id) {
        const index = state.items.findIndex(item => String(item.raw?.id) === id);
    if (index >= 0) { state.selected = index; state.mobileDetail = true; showArchivePreview(); }
      }
      return;
    }
    if (name === 'pencil') { if(surface.classList.contains('annotating')){exitAnnotateMode();toast('已退出划线模式');return;} surface.classList.remove('interior-trace-mode','commenting'); enterAnnotateMode(); return; }
    if (name === 'pen') { exitAnnotateMode(); surface.classList.remove('interior-trace-mode'); surface.classList.toggle('commenting'); toast(surface.classList.contains('commenting') ? '批注模式：点一条已有划线，写下批注或问 共读伙伴' : '已退出批注模式'); return; }
    if (name === 'mode-exit') { exitAnnotateMode(); surface.classList.remove('interior-trace-mode','commenting'); toast('已退出'); return; }
    if (name === 'note') { state.composeReturn = null; await openPageNote(); return; }
    if (name === 'letter') { await openFloChat(); return; }
    if (name === 'search') { openReaderSearchSheet(); return; }
  }
  window.addEventListener('reading-chat-highlight-updated',event => {
    const change = event.detail;
    if (R.book?.bookId !== change.bookId) return;
    let changed = false;
    for (const item of state.items) {
      if (item.type !== 'traces' || item.raw.id !== change.conversationId) continue;
      const message = item.response?.find(entry => entry.messageIndex === change.index);
      if (message) { Object.assign(message,change.message); changed = true; }
      if (item.raw.messages?.[change.index]) Object.assign(item.raw.messages[change.index],change.message);
    }
    clearArchiveCache();
    if (changed) showArchivePreview();
  });
  surface.addEventListener('click', event => {
    const target = event.target;
    if (target.closest('.interior-note-corner')) { event.preventDefault(); event.stopImmediatePropagation(); $('interior-note')?.classList.toggle('curled'); return; }
    if (target.closest('.interior-page-trace-corner')) { event.preventDefault(); event.stopImmediatePropagation(); target.closest('.interior-page-trace')?.classList.toggle('curled'); return; }
    if (target.closest('.interior-note.curled,.interior-page-trace.curled')) { event.preventDefault(); event.stopImmediatePropagation(); target.closest('.curled')?.classList.remove('curled'); return; }
    const action = target.closest('[data-interior-action]')?.dataset.interiorAction;
    const tab = target.closest('[data-interior-tab]')?.dataset.interiorTab;
    const sort = target.closest('[data-interior-sort]')?.dataset.interiorSort;
    const item = target.closest('[data-interior-item]')?.dataset.interiorItem;
    const filter = target.closest('[data-interior-filter]')?.dataset.interiorFilter;
    const reportDay = target.closest('[data-interior-report-day]')?.dataset.interiorReportDay;
    const reportMonth = target.closest('[data-interior-report-month]')?.dataset.interiorReportMonth;
    const archiveCommand = target.closest('[data-interior-archive-action]')?.dataset.interiorArchiveAction;
    const close = target.closest('[data-interior-close]')?.dataset.interiorClose;
    const tool = target.closest('[data-interior-tool]')?.dataset.interiorTool;
    const setting = target.closest('[data-interior-setting]')?.dataset.interiorSetting;
    const traceEdit = target.closest('[data-interior-edit-trace]');
    const special = target.closest('#interior-bookmark-ribbon,#interior-tool-toggle,#interior-weather,#r-more,#rb-toc,#rb-annotate,#rb-search,#rb-chat');
    if (action || tab || sort || filter || reportDay || reportMonth || item !== undefined || archiveCommand || close || tool || setting || traceEdit || special || target.closest('#interior-archive,#interior-tools-view')) {
      if (!target.closest('.trace-message-copy')) event.preventDefault();
      event.stopImmediatePropagation();
      if (action) { void objectAction(action, target.closest('[data-interior-action]')); return; }
      if (tab) { void openArchive(tab); return; }
      if (sort) { state.order[state.kind] = sort; void openArchive(state.kind, {resume:true,resetScroll:true}); return; }
      if (filter) { state.annotationFilter = filter; state.reportMonth = null; state.reportDay = null; void openArchive(state.kind, {resetScroll:true}); return; }
      if (reportDay) { state.reportDay = reportDay; showArchivePreview(); return; }
      if (reportMonth) { const [year,month] = state.reportMonth.split('-').map(Number); const date = new Date(year,month-1+Number(reportMonth),1); state.reportMonth = `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}`; state.reportDay = ''; showArchivePreview(); return; }
      if (item !== undefined) { state.selected = Number(item); state.mobileDetail = true; showArchivePreview(); archivePreview.scrollTop = 0; return; }
      if (archiveCommand === 'back-list') { state.mobileDetail = false; archive.classList.remove('mobile-detail'); return; }
      if (archiveCommand) { void archiveAction(archiveCommand); return; }
      if (close === 'archive' || target === archive) { closeArchive({reset:close === 'archive'}); return; }
      if (close === 'tools' || target === toolsView) { closeTools(); return; }
      if (tool) { void toolAction(tool); return; }
      if (setting) { settingAction(setting); return; }
      if (traceEdit) { const current=state.items[state.selected]; const index=Number(traceEdit.dataset.interiorMessageIndex); const message=current?.response?.find(entry=>Number(entry.messageIndex)===index); const next=window.prompt('修改这一条的显示文字。不会重新发送给 共读伙伴。', String(message?.text || '')); if(next && next.trim() && current?.raw?.id){ void apiPut('/flo/conversation/'+encodeURIComponent(R.book.bookId)+'/'+encodeURIComponent(current.raw.id)+'/message/'+index,{text:next.trim()}).then(()=>{clearArchiveCache();return openArchive('traces')}).then(()=>toast('显示文字已更新')).catch(error=>toast('编辑失败：'+error.message)); } return; }
      if (special?.id === 'interior-bookmark-ribbon') { void toggleBookmark().then(refreshPage); return; }
      if (special?.id === 'interior-tool-toggle') {
        const mode = (Number(surface.dataset.clearMode || 0) + 1) % 3;
        surface.dataset.clearMode = String(mode);
        surface.classList.toggle('interior-ui-folded', mode > 0);
        surface.classList.toggle('interior-shared-quiet', mode === 2);
        if (mode === 0) { special.textContent = '✦'; special.setAttribute('aria-label','收起阅读工具'); toast('阅读工具已回来'); }
        if (mode === 1) { special.textContent = '☷'; special.setAttribute('aria-label','已收起阅读工具'); toast('已收起界面，只留下书页和标注'); }
        if (mode === 2) { special.textContent = '◌'; special.setAttribute('aria-label','已隐去共读痕迹'); toast('已隐去页面上的共读痕迹'); }
        return;
      }
      if (special?.id === 'interior-weather') { document.querySelector(`#theme-seg [data-t="${document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'}"]`)?.click(); refreshPage(); return; }
      if (special?.id === 'r-more') { openTools(); return; }
      if (special?.id === 'rb-toc') { closeBar(); openTocSheet(); return; }
      if (special?.id === 'rb-annotate') { closeBar(); void openArchive('annotations'); return; }
      if (special?.id === 'rb-search') { closeBar(); openReaderSearchSheet(); return; }
      if (special?.id === 'rb-chat') { closeBar(); void openFloChat(); return; }
    }
  }, true);
  $('interior-sheet-close')?.addEventListener('click', () => { closeSheet(); if(state.returnKind){const kind=state.returnKind;state.returnKind=null;setTimeout(()=>kind === 'tools' ? openTools() : openArchive(kind),20);} });
  $('interior-whisper-close')?.addEventListener('click', () => { $('whisper-compose-cancel').click(); if(state.composeReturn){const kind=state.composeReturn;state.composeReturn=null;setTimeout(()=>openArchive(kind),20);} });
  $('identity-sheet-close')?.addEventListener('click', closeSheet);
  $('sheet-mask')?.addEventListener('click', event => { if (!state.returnKind || !document.querySelector('#sheet-toc.open')) return; event.stopImmediatePropagation(); closeSheet(); const kind=state.returnKind;state.returnKind=null;setTimeout(()=>openTools(),20); }, true);
  document.addEventListener('keydown', event => { if (event.key !== 'Escape') return; if (archive.classList.contains('open')) closeArchive(); else if (toolsView.classList.contains('open')) closeTools(); });
})();
