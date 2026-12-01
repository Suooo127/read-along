const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('fs'),os=require('os'),path=require('path');
const {buildReport,updateStatus,readStatus}=require('../lib/reading-records');
const books=[{bookId:'one',title:'一本书'},{bookId:'two',title:'另一本书'}];
const event=(time,duration,book='one')=>({book,createdAt:time,sessionDuration:duration});
test('cumulative heartbeats do not count twice; unobserved gaps are bounded',()=>{
  const report=buildReport({books,events:[event('2026-09-25T12:00:00Z',0),event('2026-09-25T12:00:10Z',10),event('2026-09-25T12:00:10Z',10),event('2026-09-25T12:00:20Z',20),event('2026-09-25T12:40:00Z',2400)]});
  assert.equal(report.days[0].seconds,20);assert.equal(report.books[0].readingStatus,'reading');assert.equal(report.books[1].readingStatus,'unopened');
});
test('a midnight interval is split between Shanghai calendar dates',()=>{
  const report=buildReport({books,events:[event('2026-09-25T15:59:50Z',0),event('2026-09-25T16:00:10Z',20)]});
  assert.deepEqual(report.days.map(d=>[d.date,d.seconds]),[['2026-09-25',10],['2026-09-26',10]]);
});
test('a reset starts another visit without duplicating the older cumulative time',()=>{
  const report=buildReport({books,events:[event('2026-09-25T12:00:00Z',0),event('2026-09-25T12:02:00Z',120),event('2026-09-25T12:03:00Z',10),event('2026-09-25T12:03:10Z',20)]});
  assert.equal(report.days[0].seconds,140);assert.equal(report.starts.length,2);
});
test('annotation authors and original comments are counted once; no text is exposed',()=>{
  const at='2026-09-25T12:00:00Z';const report=buildReport({books,events:[],annotations:[{bookId:'one',createdAt:at,createdBy:'human',quote:'private',comments:[{author:'human',createdAt:at,text:'private'},{author:'ai',createdAt:'2026-09-25T12:01:00Z',text:'secret'}]}],notes:[{bookId:'one',createdAt:at,forFlo:true,text:'secret'}]});
  assert.deepEqual(report.days[0].counts,{mine:1,flo:1,notes:1,offered:1,traces:0,bookmarks:0});assert(!JSON.stringify(report).includes('secret'));assert(!JSON.stringify(report).includes('private'));
});
test('manual finish is idempotent; reopen retains history and undo restores it',()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'rr-status-')),file=path.join(dir,'status.json');
  try{updateStatus(file,'one','finish','2026-09-25T12:00:00Z');updateStatus(file,'one','finish');assert.equal(readStatus(file).events.length,1);updateStatus(file,'one','reopen','2026-09-26T12:00:00Z');
    let report=buildReport({books:[{...books[0],lastOpenedAt:'2026-09-25'}],events:[],status:readStatus(file)});assert.equal(report.books[0].readingStatus,'reading');assert.equal(report.books[0].completionHistory.length,1);
    updateStatus(file,'one','undo');report=buildReport({books,events:[],status:readStatus(file)});assert.equal(report.books[0].readingStatus,'finished');assert.throws(()=>updateStatus(file,'one','hack'));
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
