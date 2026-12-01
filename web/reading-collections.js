/* Personal collections: reference a highlight, remember why it mattered. */
(() => {
  'use strict';
  const e = value => esc(String(value ?? ''));
  const root = document.createElement('div');
  root.id = 'reading-collections';
  root.innerHTML = `<section class="collection-paper" role="dialog" aria-modal="true" aria-labelledby="collection-heading" tabindex="-1"><header><div><small>READING ALONG / 我的收纳袋</small><h2 id="collection-heading">把一瞬间的想法，留在这里</h2></div><button type="button" data-bag="close" aria-label="关闭收纳袋">×</button></header><div class="collection-body"></div><p class="collection-error" role="status"></p></section>`;
  document.body.append(root);
  const body = root.querySelector('.collection-body'), error = root.querySelector('.collection-error');
  let mode = 'browse', bags = [], current = '', source = null, quote = '', selected = new Map(), lastFocus = null, version = 0;
  let selectedPassage = null;
  let scrollTimer = null, scrollMarker = null;
  const path = id => '/collections/' + encodeURIComponent(id);
  const fail = err => { error.textContent = err.message || '暂时没能保存，请再试一次'; };
  async function getBags() { bags = (await apiGet('/collections')).collections || []; }
  function show() {
    if (!root.classList.contains('open')) lastFocus = document.activeElement;
    error.textContent = ''; root.classList.add('open');
    root.querySelector('section').focus();
  }
  function close() { clearTimeout(scrollTimer); scrollMarker?.remove(); scrollMarker = null; version++; root.classList.remove('open'); lastFocus?.focus?.(); }
  const createForm = () => `<details class="collection-new-bag" ${bags.length ? '' : 'open'}><summary>＋ 新建一个袋子</summary><form class="collection-new"><label for="collection-name">给这一袋想法起个名字</label><div><input id="collection-name" name="name" maxlength="60" placeholder="名字由你决定" required autocomplete="off"><button type="submit">新建</button></div></form></details>`;
  async function open() {
    mode = 'browse'; source = null; current = ''; show(); body.textContent = '正在打开收纳袋…';
    const token = ++version;
    try { await getBags(); if (token === version) await browse(); } catch (err) { fail(err); }
  }
  async function browse(id = current) {
    current = bags.some(bag => bag.id === id) ? id : bags[0]?.id || '';
    const token = ++version;
    const bag = current ? (await apiGet(path(current))).collection : null;
    if (token !== version) return;
    body.innerHTML = `<div class="collection-layout"><aside class="collection-folders"><div class="collection-bookplate"><small>PRIVATE NOTES</small><p>我的收纳袋</p><span>原句与一瞬间的想法，一起留好。</span></div><nav aria-label="选择收纳袋">${bags.map(b => `<button type="button" data-bag="choose" data-id="${e(b.id)}" class="${b.id === current ? 'chosen' : ''}">${e(b.name)}<small>${b.count} 句</small></button>`).join('')}</nav>${createForm()}</aside><div class="collection-content">${bag ? `<div class="collection-title"><h3>${e(bag.name)}</h3><span class="collection-count">${bag.items.length} 句珍藏</span><button type="button" data-bag="rename">改名字</button><button type="button" data-bag="delete">删除袋子</button></div><div class="collection-rename" hidden><form><label for="collection-rename">新的名字</label><input id="collection-rename" name="name" value="${e(bag.name)}" maxlength="60" required><button type="submit">保存名字</button></form></div><label class="collection-search collection-toolbar">找一句话或当时的想法<input type="search" placeholder="搜索原句、备注、书名" aria-label="搜索收纳的句子"></label><div class="collection-items">${bag.items.length ? bag.items.slice().reverse().map(itemHtml).join('') : '<p class="collection-empty">这个袋子还空着。<br>从书页划线或聊天高光旁的“收纳”，放进第一句话。</p>'}</div><p class="collection-no-results" hidden>还没找到这句话，换个关键词试试。</p>` : '<p class="collection-empty">先建一个袋子吧。<br>你喜欢的原句和当时的想法，会一起留在这里。</p>'}</div></div>`;
    body.querySelectorAll('[data-bag="source"]').forEach(button => {
      button._item = bag.items.find(item => item.id === button.dataset.id);
    });
  }
  const quoteLabel = (q, kind = 'chat') => kind === 'chat' ? String(q || '').replace(/\*\*/g, '') : String(q || '');
  function itemHtml(item, index) {
    return `<article class="collection-item" data-item="${e(item.id)}"><div class="collection-item-head"><span class="collection-item-index">${String(index + 1).padStart(2,'0')}</span><small>${e(item.bookTitle)} · ${item.source.kind === 'chat' ? '聊天高光' : '书页划线'}</small></div><blockquote>${e(quoteLabel(item.quote,item.source.kind))}</blockquote><div class="collection-note-label">小记 / 当时的想法</div><p class="collection-remark ${item.remark ? '' : 'empty'}">${e(item.remark || '还没留小记，想起什么时再补上。')}</p><div class="collection-item-actions"><button type="button" data-bag="source" data-id="${e(item.id)}">${item.source.kind === 'chat' ? '查看对话出处 ↗' : '回到书页原文 ↗'}</button><button type="button" data-bag="edit-note">${item.remark ? '修改小记' : '留一句小记'}</button><button type="button" data-bag="remove">移出袋子</button></div><form class="collection-note-form" hidden><label>当时想到什么<textarea name="remark" maxlength="2000" placeholder="当时想到什么？以后想查什么？">${e(item.remark)}</textarea></label><button type="submit">保存小记</button><button type="button" data-bag="cancel-note">取消</button></form></article>`;
  }
  async function collect(ref, text) {
    mode = 'collect'; source = ref; quote = text; selected = new Map(); show(); body.textContent = '正在打开收纳袋…';
    const token = ++version;
    try {
      await getBags();
      const details = await Promise.all(bags.map(b => apiGet(path(b.id))));
      if (token !== version) return;
      for (const result of details) {
        const item = result.collection.items.find(item => sameSource(item.source, source));
        if (item) selected.set(result.collection.id, item.remark);
      }
      picker();
    } catch (err) { fail(err); }
  }
  function sameSource(a, b) {
    return a.kind === b.kind && a.bookId === b.bookId && (a.kind === 'annotation'
      ? a.annotationId === b.annotationId
      : a.messageId === b.messageId && a.quote === b.quote);
  }
  function capturePicker() {
    body.querySelectorAll('.collection-pick').forEach(row => {
      if (row.querySelector('input').checked) selected.set(row.dataset.id, row.querySelector('textarea').value);
      else selected.delete(row.dataset.id);
    });
  }
  function picker() {
    body.innerHTML = `<div class="collection-picker"><blockquote>${e(quote)}</blockquote><p class="collection-hint">放进一个或多个袋子。每个袋子都可以留一句不同的备注。</p><div>${bags.map(b => `<div class="collection-pick" data-id="${e(b.id)}"><label><input type="checkbox" ${selected.has(b.id) ? 'checked' : ''}>${e(b.name)}</label><textarea maxlength="2000" aria-label="${e(b.name)}的收纳备注" placeholder="这句话让我想到…… / 我以后想查……" ${selected.has(b.id) ? '' : 'hidden'}>${e(selected.get(b.id) || '')}</textarea></div>`).join('')}</div>${createForm()}<button type="button" class="collection-save" data-bag="save">收进选中的袋子</button></div>`;
  }
  body.addEventListener('scroll', () => {
    scrollMarker?.remove(); clearTimeout(scrollTimer);
    if (body.scrollHeight <= body.clientHeight + 1) return;
    const rect = body.getBoundingClientRect(), span = body.clientHeight - 8;
    const length = Math.max(24, span * body.clientHeight / body.scrollHeight);
    const position = (span - length) * body.scrollTop / (body.scrollHeight - body.clientHeight);
    scrollMarker = document.createElement('i'); scrollMarker.className = 'collection-scroll-marker';
    scrollMarker.setAttribute('aria-hidden', 'true');
    Object.assign(scrollMarker.style, {left:(rect.right - 5) + 'px',top:(rect.top + 4 + position) + 'px',height:length + 'px'});
    root.append(scrollMarker);
    const marker = scrollMarker;
    scrollTimer = setTimeout(() => { marker.style.opacity = '0'; scrollTimer = setTimeout(() => marker.remove(), 300); }, 900);
  }, {passive:true});
  root.addEventListener('change', event => {
    const row = event.target.closest('.collection-pick');
    if (row) row.querySelector('textarea').hidden = !row.querySelector('input').checked;
  });
  root.addEventListener('input', event => {
    if (!event.target.matches('.collection-search input')) return;
    const query = event.target.value.trim().toLocaleLowerCase(); let found = 0;
    body.querySelectorAll('.collection-item').forEach(item => {
      const content = [item.querySelector('small')?.textContent, item.querySelector('blockquote')?.textContent, item.querySelector('.collection-remark')?.textContent].join(' ').toLocaleLowerCase();
      item.hidden = !content.includes(query); if (!item.hidden) found++;
    });
    body.querySelector('.collection-no-results').hidden = !!found || !query;
  });
  root.addEventListener('submit', async event => {
    event.preventDefault(); const form = event.target, button = form.querySelector('[type="submit"]');
    if (button.disabled) return; button.disabled = true; error.textContent = '';
    const token = version, operationMode = mode, bagId = current;
    try {
      if (form.matches('.collection-new')) {
        if (operationMode === 'collect') capturePicker();
        const result = await apiPost('/collections', { name: form.elements.name.value });
        if (token !== version) return;
        await getBags();
        if (token !== version) return;
        if (operationMode === 'collect') { selected.set(result.collection.id, ''); picker(); }
        else await browse(result.collection.id);
      } else if (form.matches('.collection-note-form')) {
        await apiPut(path(bagId) + '/items/' + form.closest('[data-item]').dataset.item, { remark: form.elements.remark.value });
        if (token !== version) return;
        await browse(); toast('备注已保存');
      } else {
        await apiPut(path(bagId), { name: form.elements.name.value }); if (token !== version) return; await getBags(); if (token === version) await browse();
      }
    } catch (err) { fail(err); } finally { button.disabled = false; }
  });
  root.addEventListener('click', async event => {
    if (event.target === root) { close(); return; }
    const button = event.target.closest('[data-bag]'); if (!button || button.disabled) return;
    const action = button.dataset.bag, article = button.closest('[data-item]'); error.textContent = '';
    try {
      if (action === 'close') close();
      if (action === 'choose') await browse(button.dataset.id);
      if (action === 'rename') { body.querySelector('.collection-rename').hidden = false; body.querySelector('#collection-rename').focus(); }
      if (action === 'edit-note') { article.querySelector('form').hidden = false; article.querySelector('textarea').focus(); }
      if (action === 'cancel-note') article.querySelector('form').hidden = true;
      if (action === 'delete' && confirm('删除这个袋子和其中的收纳备注？原来的划线仍会保留。')) {
        await apiDelete(path(current)); await getBags(); await browse();
      }
      if (action === 'remove' && confirm('将这句话和这份备注移出当前袋子？原划线和其他袋子不受影响。')) {
        await apiDelete(path(current) + '/items/' + article.dataset.item); await getBags(); await browse();
      }
      if (action === 'save') {
        capturePicker(); if (!selected.size) { error.textContent = '先选一个袋子，或新建一个'; return; }
        button.disabled = true;
        const token = version, ref = {...source}, entries = [...selected];
        // Selected bags are independent writes; a retry updates rather than duplicates.
        for (const [id, remark] of entries) await apiPost(path(id) + '/items', { source:ref, remark });
        if (token === version) { close(); toast('原句和备注已收好'); }
      }
      if (action === 'source') { button.disabled = true; await locate(button._item); close(); }
    } catch (err) { fail(err); } finally { button.disabled = false; }
  });
  root.addEventListener('keydown', event => {
    if (event.key === 'Escape') { event.stopPropagation(); close(); }
    if (event.key === 'Tab') {
      const elements = [...root.querySelectorAll('button,input,textarea,[tabindex="0"]')].filter(el => !el.disabled && el.getClientRects().length);
      if (event.shiftKey && (document.activeElement === elements[0] || document.activeElement === root.querySelector('section'))) { event.preventDefault(); elements.at(-1)?.focus(); }
      else if (!event.shiftKey && document.activeElement === elements.at(-1)) { event.preventDefault(); elements[0]?.focus(); }
    }
  });
  async function locate(item) {
    if (!item) throw new Error('请重新打开收纳袋');
    // Revalidate before opening: another tab may have deleted the source.
    const fresh = (await apiGet(path(current))).collection.items.find(entry => entry.id === item.id);
    if (!fresh) throw new Error('原划线已删除，无法再打开');
    if (R.book?.bookId !== item.bookId) {
      if (reader.classList.contains('open')) { await exitReader(); await new Promise(resolve => setTimeout(resolve, 450)); }
      if (!R.books?.some(book => book.bookId === item.bookId)) await loadShelf();
      await openBookPanel(item.bookId);
    }
    window.closeInteriorViews?.(); closeSheet();
    document.getElementById('flo-chat-overlay')?.classList.remove('show');
    if (window.floSession.active) showFloChatBubble();
    if (fresh.source.kind === 'annotation') {
      const result = await apiGet('/annotations/' + item.bookId);
      const anno = result.annotations.find(a => a.id === fresh.source.annotationId);
      let chapter = 0;
      for (const ch of R.manifest.chapters) if (ch.baseSeq <= anno.seq) chapter = ch.idx;
      await enterReader(chapter, anno.seq); openSheet('detail', anno, { jump: true });
    } else {
      const result = await apiGet('/flo/conversation/history?bookId=' + item.bookId);
      const session = result.conversations.find(s => s.id === fresh.source.conversationId);
      if (!session) throw new Error('原对话已不存在');
      // View the historical trace without resuming or feeding it into a new chat.
      await openFloTraceSheet();
      const card = [...document.querySelectorAll('.flo-trace-card')].find(el => el.dataset.traceId === session.id);
      card?.classList.add('expanded');
      const message = card?.querySelector(`.flo-trace-message[data-source-index="${fresh.messageIndex}"]`);
      (message || card)?.scrollIntoView({ block: 'center' });
    }
  }
  const selectionTray = document.createElement('div');
  selectionTray.id = 'chat-selection-tray'; selectionTray.hidden = true;
  selectionTray.innerHTML = '<button type="button">划线这几句</button>';
  document.body.append(selectionTray);
  const selectionSheet = document.createElement('div');
  selectionSheet.id = 'chat-selection-sheet'; selectionSheet.hidden = true;
  selectionSheet.innerHTML = `<section role="dialog" aria-modal="true" aria-labelledby="chat-selection-title" tabindex="-1"><header><div><small>KEEP A SENTENCE / 留下几句</small><h3 id="chat-selection-title">选出你想留住的话</h3></div><button type="button" data-selection="close" aria-label="关闭选句">×</button></header><p class="chat-selection-help">电脑上拖动选中文字；手机上长按文字，再拖动选区两端。可以跨句、跨段选择。</p><div class="chat-selection-copy"></div><footer><p class="chat-selection-status" role="status">先选中几句话，就能划线。</p><button type="button" data-selection="save" disabled>划线选中的句子</button></footer></section>`;
  document.body.append(selectionSheet);
  let editingMeta = null, editingRaw = '', selectionFocus = null, editingVersion = 0, editorSaving = false;
  const highlightWrites = new Map();
  const selectionKey = meta => meta.active ? `active:${meta.bookId}:${meta.index}` : `${meta.bookId}:${meta.conversationId}:${meta.messageId || meta.index}`;
  const textBody = container => container?.querySelector('.flo-msg-body,.flo-trace-message-text,.trace-message-copy');
  function chatActions(message, meta) {
    const ref = e(JSON.stringify(meta));
    return `<div class="collection-chat-actions"><button type="button" data-collection-action="highlight" data-chat-ref="${ref}">选句划线</button>${(message.highlights || []).map(q => `<span class="collection-highlight-entry"><span class="collection-highlight-preview" title="${e(quoteLabel(q))}">${e(quoteLabel(q).length > 24 ? quoteLabel(q).slice(0,24) + '…' : quoteLabel(q))}</span><button type="button" data-collection-action="collect" data-chat-ref="${ref}" data-quote="${e(q)}">收纳</button><button type="button" data-collection-action="remove-highlight" data-chat-ref="${ref}" data-quote="${e(q)}" aria-label="取消这句划线">取消划线</button></span>`).join('')}</div>`;
  }
  function clearSelection() { selectedPassage = null; selectionTray.hidden = true; if (!selectionSheet.hidden) { selectionSheet.querySelector('[data-selection="save"]').disabled = true; selectionSheet.querySelector('.chat-selection-status').textContent = '先选中几句话，就能划线。'; } }
  function captureSelection() {
    const sel = window.getSelection();
    if (!sel?.rangeCount || sel.isCollapsed) { selectionTray.hidden = true; return; }
    const range = sel.getRangeAt(0);
    const node = range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement;
    const copy = node?.closest('.flo-msg-body,.flo-trace-message-text,.trace-message-copy,.chat-selection-copy');
    if (!copy || !copy.contains(range.endContainer)) { clearSelection(); return; }
    const container = copy.closest('.flo-msg,.flo-trace-message,.trace-message');
    const refButton = container?.querySelector('[data-chat-ref]');
    const meta = copy.classList.contains('chat-selection-copy') ? editingMeta : refButton ? JSON.parse(refButton.dataset.chatRef) : null;
    if (!meta) { clearSelection(); return; }
    const raw = copy.classList.contains('chat-selection-copy') ? editingRaw : copy.dataset.chatRaw;
    // Synthetic legacy interest messages may display a transformed body. Use
    // the selection sheet with the original reply rather than guess offsets.
    if (raw == null || ChatHighlightText.visible(raw) !== copy.textContent) { clearSelection(); return; }
    const prefix = document.createRange(); prefix.selectNodeContents(copy); prefix.setEnd(range.startContainer, range.startOffset);
    const selected = range.toString(), trim = selected.trim();
    if (!trim) { clearSelection(); return; }
    const start = prefix.toString().length + selected.indexOf(trim), end = start + trim.length;
    const q = ChatHighlightText.sourceRange(raw,start,end);
    selectedPassage = {key:selectionKey(meta),meta:{...meta},raw,q,label:trim};
    if (!selectionSheet.hidden) {
      selectionTray.hidden = true;
      selectionSheet.querySelector('[data-selection="save"]').disabled = editorSaving || !q || q.length > 600;
      selectionSheet.querySelector('.chat-selection-status').textContent = q.length > 600 ? '这一段有点长，请选 600 字以内。' : `已选 ${trim.length} 字：${trim.slice(0,70)}${trim.length > 70 ? '…' : ''}`;
    } else {
      selectionTray.hidden = !q || q.length > 600;
      const rect = range.getBoundingClientRect();
      const viewport = window.visualViewport;
      const leftEdge = viewport?.offsetLeft || 0, topEdge = viewport?.offsetTop || 0;
      const width = viewport?.width || innerWidth, height = viewport?.height || innerHeight;
      selectionTray.style.left = Math.max(leftEdge + 12,Math.min(rect.left,leftEdge + width - 156)) + 'px';
      selectionTray.style.top = Math.max(topEdge + 12,Math.min(rect.bottom + 10,topEdge + height - 64)) + 'px';
    }
  }
  document.addEventListener('selectionchange',captureSelection);
  document.addEventListener('pointerdown',event => {
    if (event.target.closest('[data-collection-action],#chat-selection-tray,[data-selection="save"]')) {
      captureSelection();
      // Keep the native range while the action receives its click. The cached
      // passage remains bound to this message if iOS clears the native range.
      event.preventDefault();
    } else clearSelection();
  },true);
  async function resolveMessage(meta) {
    if (meta.active) {
      const local = window.floSession.messages[meta.index];
      if (!local || window.floSession.book !== meta.bookId || (meta.conversationId && window.floSession.id !== meta.conversationId) || (meta.messageId && local.id !== meta.messageId) || (meta.messageTime != null && local.time !== meta.messageTime)) throw new Error('这条对话已切换，请重新选择');
      const snapshot = await persistActiveFloSession(), session = snapshot?.conversation;
      if (!session) throw new Error('先完成一轮对话，就能保存聊天划线');
      if (window.floSession.messages[meta.index] !== local || window.floSession.book !== meta.bookId) throw new Error('这条对话已切换，请重新选择');
      const index = session.messages.findIndex(m => local.id ? m.id === local.id : m.text === local.text && m.time === local.time && m.role === local.role);
      if (index < 0) throw new Error('这条消息还没存好，请稍后再试');
      return {session,index,message:session.messages[index],local};
    }
    const result = await apiGet('/flo/conversation/history?bookId=' + encodeURIComponent(meta.bookId));
    let session = result.conversations.find(s => s.id === meta.conversationId);
    if (meta.messageId && !session?.messages?.some(m => m.id === meta.messageId)) session = result.conversations.find(s => s.messages?.some(m => m.id === meta.messageId));
    const index = meta.messageId ? session?.messages?.findIndex(m => m.id === meta.messageId) : meta.index;
    const message = session?.messages?.[index];
    if (!message) throw new Error('原对话已不存在');
    return {session,index,message};
  }
  function publishUpdated(meta, resolved, updated) {
    const session = resolved.session;
    if (window.floSession.id === session.id) {
      const active = (window.floSession.messages.includes(resolved.local) ? resolved.local : null) || window.floSession.messages.find(m => m.id === updated.id) || window.floSession.messages.find(m => m.text === updated.text && m.time === updated.time && m.role === updated.role);
      if (active) {
        Object.assign(active,updated);
        const index = window.floSession.messages.indexOf(active);
        const bubble = document.querySelector(`#flo-chat-messages .flo-msg[data-message-index="${index}"]`);
        if (bubble) bubble.outerHTML = renderFloChatMessage(active,index);
      }
    }
    document.querySelectorAll('.flo-trace-message').forEach(block => {
      const button = block.querySelector('[data-chat-ref]');
      if (!button) return;
      const original = JSON.parse(button.dataset.chatRef);
      if (selectionKey(original) !== selectionKey(meta)) return;
      const copy = textBody(block); copy.dataset.chatRaw = updated.text; copy.innerHTML = renderFloChatText(updated.text,updated.highlights);
      block.querySelector('.collection-chat-actions').outerHTML = chatActions(updated,{...original,messageId:updated.id});
    });
    window.dispatchEvent(new CustomEvent('reading-chat-highlight-updated',{detail:{bookId:meta.bookId,conversationId:session.id,index:resolved.index,message:updated}}));
  }
  async function performHighlightWrite(meta, passage, remove) {
    const resolved = await resolveMessage(meta), {session,index,message} = resolved;
    const q = passage.q;
    if (!q || q.length > 600 || !message.text.includes(q) || (passage.raw != null && passage.raw !== message.text)) throw new Error('原句发生变化，请重新选中要划线的句子');
    const terms = message.highlights || [];
    const next = remove ? terms.filter(t => t !== q) : [...new Set([...terms,q])];
    const saved = await apiPut('/flo/conversation/' + encodeURIComponent(meta.bookId) + '/' + encodeURIComponent(session.id) + '/message/' + index + '/highlights',{highlights:next});
    const updated = saved.conversation.messages[index];
    publishUpdated(meta,resolved,updated);
    if (selectedPassage?.key === selectionKey(meta) && selectedPassage.q === q) clearSelection();
    toast(remove ? '这句划线已取消' : '选中的句子已划线');
    return updated;
  }
  function saveHighlight(meta, passage, remove = false) {
    const key = selectionKey(meta), previous = highlightWrites.get(key) || Promise.resolve();
    const write = previous.catch(() => {}).then(() => performHighlightWrite(meta,passage,remove));
    highlightWrites.set(key,write);
    void write.finally(() => { if (highlightWrites.get(key) === write) highlightWrites.delete(key); }).catch(() => {});
    return write;
  }
  function closeSelectionSheet() {
    editingVersion++; editorSaving = false; selectionSheet.hidden = true; editingMeta = null; clearSelection(); window.getSelection()?.removeAllRanges();
    if (selectionFocus?.isConnected) selectionFocus.focus();
  }
  function openSelectionSheet(meta,message) {
    clearSelection(); window.getSelection()?.removeAllRanges(); editingVersion++; editorSaving = false; editingMeta = {...meta}; editingRaw = String(message.text || ''); selectionFocus = document.activeElement;
    selectionSheet.querySelector('.chat-selection-copy').innerHTML = renderFloChatText(editingRaw,message.highlights);
    selectionSheet.querySelector('[data-selection="save"]').disabled = true;
    selectionSheet.querySelector('.chat-selection-status').textContent = '先选中几句话，就能划线。';
    selectionSheet.hidden = false; selectionSheet.querySelector('section').focus();
  }
  function chatControlVisible(button) {
    if (!button.isConnected || !button.getClientRects().length) return false;
    const archive = button.closest('#interior-archive');
    const trace = button.closest('#flo-trace-sheet');
    const live = button.closest('#flo-chat-overlay');
    return (!archive || archive.classList.contains('open')) && (!trace || trace.classList.contains('show')) && (!live || live.classList.contains('show'));
  }
  async function chatAction(button) {
    const meta = JSON.parse(button.dataset.chatRef), action = button.dataset.collectionAction;
    const passage = selectedPassage?.key === selectionKey(meta) ? {...selectedPassage} : null;
    button.disabled = true;
    try {
      const resolved = await resolveMessage(meta), {session,index,message} = resolved;
      if (action === 'highlight') {
        if (!chatControlVisible(button)) return null;
        if (!passage) { openSelectionSheet(meta,message); return null; }
        return await saveHighlight(meta,passage);
      }
      if (action === 'remove-highlight') return await saveHighlight(meta,{q:button.dataset.quote},true);
      if (action === 'collect') {
        if (!chatControlVisible(button)) return null;
        // Legacy replies acquire a stable ID without changing the transcript.
        let updated = message;
        if (!updated.id) {
          const saved = await apiPut('/flo/conversation/' + encodeURIComponent(meta.bookId) + '/' + encodeURIComponent(session.id) + '/message/' + index + '/highlights',{highlights:message.highlights || []});
          updated = saved.conversation.messages[index]; publishUpdated(meta,resolved,updated);
        }
        await collect({kind:'chat',bookId:meta.bookId,conversationId:session.id,messageId:updated.id,quote:button.dataset.quote},quoteLabel(button.dataset.quote));
      }
      return null;
    } finally { button.disabled = false; }
  }
  selectionTray.addEventListener('click',async event => {
    event.stopPropagation();
    const passage = selectedPassage && {...selectedPassage}; if (!passage) return;
    const button = selectionTray.querySelector('button'); if (button.disabled) return; button.disabled = true;
    try { await saveHighlight(passage.meta,passage); } catch(err) { toast(err.message); } finally { button.disabled = false; }
  });
  selectionSheet.addEventListener('click',async event => {
    if (event.target === selectionSheet || event.target.closest('[data-selection="close"]')) { closeSelectionSheet(); return; }
    const button = event.target.closest('[data-selection="save"]'); if (!button || button.disabled || editorSaving) return;
    const passage = selectedPassage && {...selectedPassage}, token = editingVersion; if (!passage) return;
    button.disabled = true; editorSaving = true;
    const meta = {...editingMeta};
    try { await saveHighlight(meta,passage); if (editingVersion === token) closeSelectionSheet(); }
    catch(err) { if (editingVersion === token) selectionSheet.querySelector('.chat-selection-status').textContent = err.message; }
    finally { if (editingVersion === token) { editorSaving = false; button.disabled = !selectedPassage || selectedPassage.q.length > 600; } }
  });
  selectionSheet.addEventListener('keydown',event => {
    event.stopPropagation();
    if (event.key === 'Escape') { event.preventDefault(); closeSelectionSheet(); }
    if (event.key === 'Tab') {
      const buttons = [...selectionSheet.querySelectorAll('button')].filter(b => !b.disabled);
      if (event.shiftKey && (document.activeElement === buttons[0] || document.activeElement === selectionSheet.querySelector('section'))) { event.preventDefault(); buttons.at(-1)?.focus(); }
      else if (!event.shiftKey && document.activeElement === buttons.at(-1)) { event.preventDefault(); buttons[0]?.focus(); }
    }
  });
  document.addEventListener('click',async event => {
    const button = event.target.closest('[data-collection-action]'); if (!button || button.disabled) return;
    event.stopImmediatePropagation(); event.preventDefault();
    try { await chatAction(button); } catch(err) { toast(err.message); }
  },true);
  window.addEventListener('message', event => {
    if (event.origin === location.origin && event.source === document.getElementById('live-shelf-frame')?.contentWindow && event.data?.type === 'rain-index-action' && event.data.action === 'collections') void open();
  });
  document.getElementById('collections-open')?.addEventListener('click', open);
  document.getElementById('sheet-collect')?.addEventListener('click', () => {
    if (R.detailAnno && R.book) void collect({ kind:'annotation', bookId:R.book.bookId, annotationId:R.detailAnno.id }, R.detailAnno.quote);
  });
  window.ReadingCollections = { open, collect, chatActions, chatAction };
})();
