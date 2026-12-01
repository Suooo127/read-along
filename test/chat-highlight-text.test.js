const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { model, visible, sourceRange, render } = require('../web/chat-highlight-text');
const mark = text => '<mark class="flo-chat-highlight">' + text + '</mark>';

test('model hides only complete, single-line simple bold markers', () => {
  assert.deepEqual(model('甲**乙丙**丁'), {
    text: '甲乙丙丁', indices: [0, 3, 4, 7], bold: [false, true, true, false]
  });
  assert.equal(visible('**空\n跨行**'), '**空\n跨行**');
  assert.equal(visible('**缺星 / *普通*'), '**缺星 / *普通*');
  assert.equal(visible('**一**和**二**'), '一和二');
  assert.equal(visible('****'), '****');
  assert.deepEqual(model(null), { text: '', indices: [], bold: [] });
});

test('sourceRange maps partial and cross-bold selections to the original text', () => {
  const source = '他说：**先照顾自己**，再写下想法。\n下一段';
  const display = visible(source), start = display.indexOf('照顾'), end = display.indexOf('。');
  assert.equal(sourceRange(source, start, end), '照顾自己**，再写下想法');
  assert.equal(sourceRange(source, display.indexOf('先'), display.indexOf('己') + 1), '先照顾自己');
  assert.equal(sourceRange(source, display.indexOf('想法'), display.length), '想法。\n下一段');
  for (const range of [[-1, 2], [1, 1], [0, 999], [0.5, 1], [0, NaN]]) assert.equal(sourceRange(source, ...range), '');
});

test('UTF-16 offsets remain compatible with DOM Range for emoji', () => {
  const source = '**好🙂呀**！', view = model(source);
  assert.equal(view.text, '好🙂呀！');
  assert.deepEqual(view.indices, [2, 3, 4, 5, 8]);
  assert.equal(sourceRange(source, 1, 3), '🙂');
  assert.equal(render(source, ['🙂']), '<strong>好</strong>' + mark('<strong>🙂</strong>') + '<strong>呀</strong>！');
});

test('render combines bold and partial highlights without leaking markdown markers', () => {
  const source = '甲**乙丙丁**戊';
  assert.equal(render(source, ['丙']), '甲<strong>乙</strong>' + mark('<strong>丙</strong>') + '<strong>丁</strong>戊');
  const cross = sourceRange(source, 2, 5);
  assert.equal(cross, '丙丁**戊');
  assert.equal(render(source, [cross]), '甲<strong>乙</strong>' + mark('<strong>丙丁</strong>') + mark('戊'));
});

test('all repeated and overlapping exact occurrences are marked', () => {
  assert.equal(render('雨。雨。', ['雨', '雨']), mark('雨') + '。' + mark('雨') + '。');
  assert.equal(render('aaaa!', ['aaa']), mark('aaaa') + '!');
  assert.equal(render('甲乙丙丁', ['甲乙丙', '乙丙丁']), mark('甲乙丙丁'));
  assert.equal(render('甲乙', ['不存在', '', null]), '甲乙');
});

test('line breaks survive highlights and untrusted markup is fully escaped', () => {
  const source = '**<img src="x">**\n&\'原句';
  assert.equal(render(source, ['<img src="x">**\n&']), mark('<strong>&lt;img src=&quot;x&quot;&gt;</strong>') + mark('\n&amp;') + '&#39;原句');
  assert.equal(render('<script>alert(1)</script>', []), '&lt;script&gt;alert(1)&lt;/script&gt;');
  assert.equal(render(undefined), '');
});

test('browser UMD exports the same API without CommonJS', () => {
  const context = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../web/chat-highlight-text.js'), 'utf8'), context);
  assert.equal(context.window.ChatHighlightText.visible('**原句**'), '原句');
  assert.equal(context.window.ChatHighlightText.render('原句', ['原']), mark('原') + '句');
});
