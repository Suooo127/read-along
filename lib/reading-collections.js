const fs = require('fs');
const path = require('path');
const { randomUUID } = require('crypto');

// Memberships hold source references and the reader's own note. They never
// become model context, or change the underlying annotation/conversation.
function createCollections({ file, resolveSource }) {
  function read() {
    if (!fs.existsSync(file)) return [];
    const value = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!Array.isArray(value)) throw new Error('收纳袋记录格式有误');
    return value;
  }
  function write(value) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const temp = `${file}.tmp-${process.pid}`;
    fs.writeFileSync(temp, JSON.stringify(value, null, 2));
    fs.renameSync(temp, file);
  }
  function name(value) {
    const result = String(value || '').trim();
    if (!result || result.length > 60) throw new Error('袋子名称需要 1–60 个字');
    return result;
  }
  function note(value) {
    const result = String(value ?? '');
    if (result.length > 2000) throw new Error('备注最多 2000 个字');
    return result;
  }
  function find(all, id) {
    const bag = all.find(item => item.id === id);
    if (!bag) throw new Error('这个收纳袋已不存在');
    return bag;
  }
  function resolvedItems(bag) {
    return bag.items.flatMap(item => {
      const source = resolveSource(item.source);
      return source ? [{ ...item, ...source, source: source.canonicalSource }] : [];
    });
  }
  function sourceKey(source) {
    return JSON.stringify(source.kind === 'annotation'
      ? [source.kind, source.bookId, source.annotationId]
      : [source.kind, source.bookId, source.messageId, source.quote]);
  }
  function detail(id) {
    const bag = find(read(), id);
    return { ...bag, items: resolvedItems(bag) };
  }
  return {
    list() { return read().map(bag => ({ id: bag.id, name: bag.name, createdAt: bag.createdAt, count: resolvedItems(bag).length })); },
    detail,
    create(value) {
      const all = read();
      const bag = { id: randomUUID(), name: name(value), createdAt: new Date().toISOString(), items: [] };
      all.push(bag); write(all); return bag;
    },
    rename(id, value) { const all = read(); const bag = find(all, id); bag.name = name(value); write(all); return bag; },
    remove(id) { const all = read(); find(all, id); write(all.filter(bag => bag.id !== id)); },
    add(id, input) {
      const resolved = resolveSource(input.source);
      if (!resolved) throw new Error('这句划线已不存在，请返回原文检查');
      const source = resolved.canonicalSource;
      const all = read(), bag = find(all, id);
      let item = bag.items.find(item => sourceKey(item.source) === sourceKey(source));
      const remark = note(input.remark);
      if (item) item.remark = remark;
      else { item = { id: randomUUID(), source, remark, collectedAt: new Date().toISOString() }; bag.items.push(item); }
      write(all); return { ...item, ...resolved, source };
    },
    edit(id, itemId, value) {
      const all = read(), bag = find(all, id), item = bag.items.find(item => item.id === itemId);
      if (!item || !resolveSource(item.source)) throw new Error('这句划线已不存在');
      item.remark = note(value); write(all); return item;
    },
    removeItem(id, itemId) {
      const all = read(), bag = find(all, id);
      bag.items = bag.items.filter(item => item.id !== itemId); write(all);
    },
    prune() {
      const all = read(); let changed = false;
      for (const bag of all) {
        const next = bag.items.filter(item => resolveSource(item.source));
        if (next.length !== bag.items.length) { bag.items = next; changed = true; }
      }
      if (changed) write(all);
    }
  };
}

function sourceResolver({ readManifest, readAnnotations, getConversations }) {
  return source => {
    if (!source || !/^[\w-]+$/.test(source.bookId || '')) return null;
    const manifest = readManifest(source.bookId);
    if (!manifest) return null;
    const base = { bookTitle: manifest.title || '未命名书籍', bookId: source.bookId };
    if (source.kind === 'annotation') {
      const annotation = readAnnotations(source.bookId).find(item => item.id === source.annotationId);
      if (!annotation || !String(annotation.quote || '').trim()) return null;
      return { ...base, quote: annotation.quote, chapter: annotation.chapter, seq: annotation.seq,
        canonicalSource: { kind: 'annotation', bookId: source.bookId, annotationId: annotation.id } };
    }
    if (source.kind !== 'chat' || !source.messageId || !String(source.quote || '').trim()) return null;
    const sessions = getConversations(source.bookId);
    // Legacy split traces may consolidate under a different session id. The
    // selected message's stable id follows the actual source through that move.
    const session = sessions.find(item => item.id === source.conversationId && item.messages?.some(m => m.id === source.messageId))
      || sessions.find(item => item.messages?.some(m => m.id === source.messageId));
    const index = session?.messages?.findIndex(message => message.id === source.messageId);
    const message = index >= 0 ? session.messages[index] : null;
    if (!message || !String(message.text || '').includes(source.quote) || !message.highlights?.includes(source.quote)) return null;
    return { ...base, quote: source.quote, chapter: session.chapter, messageIndex: index, speaker: message.role,
      canonicalSource: { kind: 'chat', bookId: source.bookId, conversationId: session.id, messageId: message.id, quote: source.quote } };
  };
}

module.exports = { createCollections, sourceResolver };
