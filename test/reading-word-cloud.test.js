const {test}=require('node:test');const assert=require('node:assert/strict');
const {buildReadingWordCloud,authoredText}=require('../lib/reading-word-cloud');
const at='2026-09-25T16:01:00Z';
const get=(report,role,word,date='2026-09-26')=>new Map(report.days.find(d=>d.date===date)?.[role]||[]).get(word)||0;
test('authored Chinese words are separated by speaker and Shanghai day; input is immutable',()=>{
 const args={bookIds:['one'],annotations:[{id:'a',bookId:'one',quote:'这是书中原文潜水艇的段落',createdAt:at,comments:[{id:'c',author:'human',text:'小说 小说 但是就是这个',createdAt:at},{id:'d',author:'ai',text:'诗歌 诗歌',createdAt:at}]}],notes:[{id:'n',bookId:'one',author:'human',text:'梦想 梦想',createdAt:at}],traces:[{id:'t',book:'one',createdAt:at,messages:[{role:'user',text:'故事',time:at},{role:'assistant',text:'小说',time:'2026-09-25T15:59:00Z'}]}]};
 const snapshot=JSON.stringify(args),out=buildReadingWordCloud(args);assert.equal(get(out,'mine','小说'),2);assert.equal(get(out,'flo','诗歌'),2);assert.equal(get(out,'mine','梦想'),2);assert.equal(get(out,'flo','小说','2026-09-25'),1);assert.equal(get(out,'mine','这个'),0);assert.equal(get(out,'mine','潜水艇'),0);assert.equal(JSON.stringify(args),snapshot);
});
test('explicit original text, book quotes, URLs and metadata do not become authored terms',()=>{
 assert.equal(authoredText('原文：潜水艇 原文摘录\n我的批注：小说 小说').trim(),'小说 小说');
 const args={bookIds:['one'],traces:[{id:'t',book:'one',createdAt:at,messages:[{role:'user',text:'原文：潜水艇 潜水艇\n批注：故事 故事',time:at},{role:'system',text:'秘密秘密',time:at}]}],notes:[{id:'x',bookId:'missing',author:'human',text:'秘密秘密',createdAt:at}]};const out=buildReadingWordCloud(args);assert.equal(get(out,'mine','故事'),2);assert.equal(get(out,'mine','潜水艇'),0);assert(!JSON.stringify(out).includes('秘密'));
});
test('duplicate saved identities count once and missing or invalid dates add no fabricated history',()=>{
 const note={id:'n',bookId:'one',author:'human',text:'梦想',createdAt:at};const out=buildReadingWordCloud({bookIds:['one'],notes:[note,note,{...note,id:'bad',createdAt:'invalid'},{...note,id:'empty',text:''}]});assert.equal(get(out,'mine','梦想'),1);assert.equal(out.days.length,1);
});

test('complete names of varying lengths survive segmentation without suffix fragments',()=>{
 const text='博尔赫斯 博尔赫斯 辛波斯卡 陀思妥耶夫斯基 阿尔贝加缪 阿尔贝加缪';
 const out=buildReadingWordCloud({bookIds:['one'],books:[{author:'阿尔贝加缪'}],notes:[{id:'n',bookId:'one',author:'human',text,createdAt:at}]});
 for(const [word,count] of [['博尔赫斯',2],['辛波斯卡',1],['陀思妥耶夫斯基',1],['阿尔贝加缪',2]])assert.equal(get(out,'mine',word),count);
 for(const fragment of ['赫斯','波斯','加缪'])assert.equal(get(out,'mine',fragment),0);
 assert.equal(get(out,'mine','莎士比亚'),0);
});
