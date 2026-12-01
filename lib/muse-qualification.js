function qualifyMuseSession(session = {}) {
  const messages = Array.isArray(session.messages) ? session.messages.filter(m => String(m?.text || m?.content || '').trim()) : [];
  if (!session.book) return { ok: false, reason: 'book_required' };
  if (!Number.isInteger(Number(session.chapter))) return { ok: false, reason: 'chapter_required' };
  const anchor = session.anchor && typeof session.anchor === 'object' ? session.anchor : null;
  if (!anchor || !Number.isInteger(Number(anchor.page)) || String(anchor.exact || '').trim().length < 20) {
    return { ok: false, reason: 'page_anchor_required' };
  }
  const roles = new Set(messages.map(m => m.role === 'assistant' ? 'assistant' : m.role === 'user' ? 'user' : 'other'));
  if (!roles.has('user') || !roles.has('assistant')) return { ok: false, reason: '双方消息不足' };
  const substantive = {
    user: messages.filter(m => m.role === 'user').map(m => String(m.text || m.content || '').trim()).filter(text => text.length >= 12),
    assistant: messages.filter(m => m.role === 'assistant').map(m => String(m.text || m.content || '').trim()).filter(text => text.length >= 12)
  };
  if (!substantive.user.length || !substantive.assistant.length) return { ok: false, reason: '双方实质内容不足' };
  const text = messages.map(m => String(m.text || m.content || '')).join('\n').trim();
  if (text.length < 60) return { ok: false, reason: '内容过短' };
  return { ok: true, messageCount: messages.length, textLength: text.length, anchor: { page: Number(anchor.page), exactLength: String(anchor.exact).trim().length } };
}

module.exports = { qualifyMuseSession };
