/* Preserve original chat offsets while showing simple bold and exact highlights. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ChatHighlightText = api;
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  const textOf = value => String(value ?? '');
  const escapeHtml = value => value.replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char]);

  function model(raw) {
    const source = textOf(raw);
    const hidden = new Uint8Array(source.length);
    const emphasized = new Uint8Array(source.length);
    const pattern = /\*\*([^*\n]+)\*\*/g;
    let match;
    while ((match = pattern.exec(source))) {
      const first = match.index, last = first + match[0].length;
      hidden[first] = hidden[first + 1] = hidden[last - 2] = hidden[last - 1] = 1;
      emphasized.fill(1, first + 2, last - 2);
    }
    let text = '';
    const indices = [], bold = [];
    // DOM Range offsets use UTF-16 code units, so retain one entry per unit.
    for (let index = 0; index < source.length; index++) {
      if (hidden[index]) continue;
      text += source[index];
      indices.push(index);
      bold.push(Boolean(emphasized[index]));
    }
    return { text, indices, bold };
  }

  function visible(raw) { return model(raw).text; }

  function sourceRange(raw, start, end) {
    const source = textOf(raw), view = model(source);
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end <= start || end > view.indices.length) return '';
    return source.slice(view.indices[start], view.indices[end - 1] + 1);
  }

  function render(raw, highlights) {
    const source = textOf(raw), view = model(source);
    const coverage = new Int32Array(source.length + 1);
    const terms = new Set(Array.isArray(highlights) ? highlights.map(textOf).filter(Boolean) : []);
    for (const term of terms) {
      let at = source.indexOf(term);
      while (at !== -1) {
        coverage[at]++;
        coverage[at + term.length]--;
        at = source.indexOf(term, at + 1);
      }
    }
    const marked = new Uint8Array(source.length);
    for (let index = 0, count = 0; index < source.length; index++) {
      count += coverage[index];
      marked[index] = count > 0 ? 1 : 0;
    }
    let html = '', first = 0;
    while (first < view.text.length) {
      const isBold = view.bold[first], isMarked = marked[view.indices[first]] === 1;
      let end = first + 1;
      while (end < view.text.length && view.bold[end] === isBold && (marked[view.indices[end]] === 1) === isMarked) end++;
      let fragment = escapeHtml(view.text.slice(first, end));
      if (isBold) fragment = '<strong>' + fragment + '</strong>';
      if (isMarked) fragment = '<mark class="flo-chat-highlight">' + fragment + '</mark>';
      html += fragment;
      first = end;
    }
    return html;
  }

  return { model, visible, sourceRange, render };
});
