const assert = require('node:assert/strict');
const test = require('node:test');
const { qualifyMuseSession } = require('../lib/muse-qualification');

test('muse requires both readers and a concrete book anchor', () => {
  assert.equal(qualifyMuseSession({ book:'b', chapter:1, messages:[{role:'user', text:'你好'}] }).ok, false);
  assert.equal(qualifyMuseSession({ chapter:1, messages:[{role:'user', text:'你好'},{role:'assistant', text:'你好呀'}] }).reason, 'book_required');
  assert.equal(qualifyMuseSession({ book:'b', chapter:1, messages:[{role:'user', text:'我在想这一段关于选择的意味。'},{role:'assistant', text:'我也停在这里，觉得它把责任写得很近。'}] }).reason, 'page_anchor_required');
});

test('substantive two-sided session becomes muse candidate', () => {
  const result = qualifyMuseSession({
    book:'b', chapter:1,
    anchor: { page: 2, exact: '这是一段可回看的原文锚点，它让双方围绕同一页展开讨论。' },
    messages:[
      {role:'user', text:'我在想这一段关于选择的意味，它让我觉得责任不只是外在要求。'},
      {role:'assistant', text:'我也停在这里，觉得它把责任写得很近，像是一个人不能把选择推给别人。'}
    ]
  });
  assert.equal(result.ok, true);
});

test('a short acknowledgement is not enough to become a Self Core candidate', () => {
  const result = qualifyMuseSession({
    book:'b', chapter:1,
    anchor: { page: 2, exact: '这是一段可回看的原文锚点，它让双方围绕同一页展开讨论。' },
    messages:[{role:'user', text:'嗯。'},{role:'assistant', text:'我也觉得。'}]
  });
  assert.equal(result.ok, false);
  assert.equal(result.reason, '双方实质内容不足');
});
