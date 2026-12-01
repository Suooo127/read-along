const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createCollections, sourceResolver } = require('../lib/reading-collections');

function fixture() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'reading-bags-'));
  const annotations = [{ id:'a1', quote:'一句触发灵感的原文', seq:12, chapter:1 }];
  const traces = [{ id:'c1', chapter:1, messages:[{ id:'m1', role:'assistant', text:'故事没有结束。以后再见。', highlights:['故事没有结束。'] }] }];
  const resolveSource = sourceResolver({ readManifest: id => id === 'book' ? { title:'测试书' } : null, readAnnotations: () => annotations, getConversations: () => traces });
  const file = path.join(dir, 'bags.json');
  return { dir, file, annotations, traces, bags:createCollections({file, resolveSource}) };
}
const source = {kind:'annotation',bookId:'book',annotationId:'a1'};
const chat = {kind:'chat',bookId:'book',conversationId:'c1',messageId:'m1',quote:'故事没有结束。'};

test('no preset bags; independent remarks; duplicate writes update instead of copying', () => {
  const f = fixture();
  try {
    assert.deepEqual(f.bags.list(), []);
    const a=f.bags.create('创作灵感'), b=f.bags.create('以后想查');
    const first=f.bags.add(a.id,{source,remark:'想写一篇雨中的故事\n第二个念头'});
    f.bags.add(b.id,{source,remark:'查这句的出处'});
    f.bags.add(a.id,{source,remark:'更新我的想法'});
    assert.equal(f.bags.detail(a.id).items.length,1);
    assert.equal(f.bags.detail(a.id).items[0].id,first.id);
    assert.equal(f.bags.detail(b.id).items[0].remark,'查这句的出处');
    f.bags.rename(a.id,'随我改名');
    f.bags.edit(a.id,first.id,'新备注');
    assert.equal(f.bags.detail(a.id).items[0].remark,'新备注');
    f.bags.removeItem(a.id, first.id);
    assert.equal(f.annotations.length,1);
    assert.equal(f.bags.detail(b.id).items.length,1);
    f.bags.remove(b.id);
    assert.equal(f.annotations[0].quote,'一句触发灵感的原文');
    assert.equal(JSON.parse(fs.readFileSync(f.file))[0].items.length,0);
  } finally { fs.rmSync(f.dir,{recursive:true,force:true}); }
});

test('only existing highlights can be collected; chat identity survives index changes', () => {
  const f=fixture();
  try {
    const b=f.bags.create('我的袋子');
    assert.throws(()=>f.bags.add(b.id,{source:{...source,bookId:'../book'}}));
    assert.throws(()=>f.bags.add(b.id,{source:{...chat,quote:'以后再见。'}}));
    f.bags.add(b.id,{source:chat,remark:'未来再读'});
    f.traces[0].messages.unshift({id:'another',role:'user',text:'前面的消息'});
    assert.equal(f.bags.detail(b.id).items[0].messageIndex,1);
    f.traces[0].id='merged-trace';
    assert.equal(f.bags.detail(b.id).items[0].source.conversationId,'merged-trace');
    f.bags.add(b.id,{source:{...chat,conversationId:'merged-trace'},remark:'合并后仍是同一句'});
    assert.equal(f.bags.detail(b.id).items.length,1);
    f.traces[0].messages[1].highlights=[];
    f.bags.prune();
    assert.equal(f.bags.detail(b.id).items.length,0);
    f.traces[0].messages[1].highlights=[chat.quote];
    assert.equal(f.bags.detail(b.id).items.length,0,'removing then adding a highlight must not resurrect a membership');
  } finally { fs.rmSync(f.dir,{recursive:true,force:true}); }
});

test('deleting original annotations and traces invalidates references; notes never rewrite originals', () => {
  const f=fixture();
  try {
    const b=f.bags.create('我的袋子');
    const before=JSON.stringify([f.annotations,f.traces]);
    f.bags.add(b.id,{source,remark:'<script>只是文字</script>'});
    f.bags.add(b.id,{source:chat,remark:'我的理解'});
    assert.equal(JSON.stringify([f.annotations,f.traces]),before);
    f.annotations.length=0; f.traces.length=0;
    assert.equal(f.bags.detail(b.id).items.length,0);
    assert.equal(f.bags.list()[0].count,0);
    f.bags.prune(); assert.equal(JSON.parse(fs.readFileSync(f.file))[0].items.length,0);
    assert.throws(()=>f.bags.create(' '));
  } finally { fs.rmSync(f.dir,{recursive:true,force:true}); }
});

test('persisted chat highlights keep stable ids and explicit removals through stale autosaves', () => {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'reading-highlight-'));
  const prior=process.env.FLO_CONVERSATION_DIR, modulePath=require.resolve('../lib/flo-conversation-history');
  process.env.FLO_CONVERSATION_DIR=dir; delete require.cache[modulePath];
  try {
    const h=require(modulePath);
    const snapshot={id:'trace',book:'book',createdAt:1,messages:[{role:'assistant',text:'这句话很好。还有一句。',time:10}]};
    h.upsertConversation(snapshot);
    const highlighted=h.updateConversationHighlights('book','trace',0,['这句话很好。']);
    const id=highlighted.messages[0].id;
    h.upsertConversation(snapshot);
    assert.deepEqual(h.getConversations('book')[0].messages[0].highlights,['这句话很好。']);
    h.updateConversationHighlights('book','trace',0,[]);
    h.upsertConversation(highlighted);
    assert.equal(h.getConversations('book')[0].messages[0].id,id);
    assert.deepEqual(h.getConversations('book')[0].messages[0].highlights,[]);
    assert.throws(()=>h.updateConversationHighlights('book','trace',0,['不存在的文字']));
    h.deleteConversation('book','trace');
    assert.throws(()=>h.updateConversationHighlights('book','trace',0,['这句话很好。']));
  } finally {
    if(prior===undefined)delete process.env.FLO_CONVERSATION_DIR; else process.env.FLO_CONVERSATION_DIR=prior;
    delete require.cache[modulePath]; fs.rmSync(dir,{recursive:true,force:true});
  }
});
