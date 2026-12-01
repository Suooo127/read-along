'use strict';
// Read-only, local segmentation of authored reading text. No model/network calls.
const segmenter = new Intl.Segmenter('zh-CN', {granularity:'word'});
const formatter = new Intl.DateTimeFormat('sv-SE', {timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'});
const stop = new Set(`我们 你们 他们 她们 自己 这个 那个 这些 那些 一个 一些 一下 一点 一种 一次 这样 那样 这里 那里 现在 然后 但是 因为 所以 如果 还是 就是 不是 可以 可能 已经 没有 还有 什么 怎么 为什么 时候 事情 觉得 感觉 知道 看到 看看 其实 真的 比较 非常 只是 一直 需要 应该 不能 不会 不是 不要 不用 不过 虽然 而且 或者 所有 其他 其中 通过 对于 关于 之后 之前 以后 以前 刚刚 今天 昨天 明天 目前 同样 确实 当然 这样子 那样子 大概 比如 好像 似乎 多少 如何 只要 只有 不管 不论 于是 能够 起来 下去 上面 下面 里面 外面 本来 一样 原文 引用 摘录 批注 私语 标注 段落 这段 这一段 这一句 一段 一句 这一页 这本书 这本 继续 聊天 对话 Flo flo AI ai user assistant human page text quote source the and you your yours our ours we are is was were be been being of to in on at for from with as this that these those it its i me my mine a an or but if not no yes so just have has had do does did can could would should will about very what how when where why it's don't i'm i've i'll you're we're that's there's`.split(/\s+/));
for(const word of '这种 我的 你的 他的 她的 不行 不行了 不对 不了 还真 很多 最后 当时 别人 出了 变得 简直 超级 一般 听见'.split(' '))stop.add(word);
const roleOf = value => ['ai','assistant','flo'].includes(String(value||'').toLowerCase()) ? 'flo' : ['human','user','mine','reader'].includes(String(value||'').toLowerCase()) ? 'mine' : null;
function dateOf(value) {const date=new Date(value||'');return Number.isFinite(date.valueOf())?formatter.format(date):'';}
function authoredText(value, quote='') {
  let text=String(value||'').normalize('NFKC');
  if(quote&&String(quote).trim().length>=8)text=text.split(String(quote).normalize('NFKC')).join(' ');
  // Explicit pasted reading context is not the speaker's own wording.
  text=text.replace(/(?:^|\n)\s*(?:原文|引用|摘录|我先停在这里)\s*[:：][\s\S]*?(?=(?:我的批注|批注|我的想法|我的私语|私语)\s*[:：]|$)/g,' ')
    .replace(/(?:^|\n)\s*>[^\n]*/g,' ').replace(/https?:\/\/\S+/g,' ')
    .replace(/<[^>]*>/g,' ').replace(/(?:我的批注|批注|我的想法|我的私语|私语)\s*[:：]/g,' ');
  return text;
}
function buildReadingWordCloud({bookIds,books=[],annotations=[],notes=[],traces=[]}) {
  // Preserve complete proper names before general-purpose Chinese segmentation.
  // Book metadata adds authors dynamically; this lexicon supplements literary names
  // mentioned while reading other books. Matches never add words absent from the text.
  const names=new Set('博尔赫斯 辛波斯卡 莎士比亚 陀思妥耶夫斯基 加西亚·马尔克斯 马尔克斯 村上春树 西尔维娅·普拉斯 弗吉尼亚·伍尔夫 伍尔夫 普拉斯 契诃夫 卡夫卡 托尔斯泰 海明威 川端康成 太宰治 三岛由纪夫 夏目漱石'.split(' '));
  for(const book of books){for(const author of String(book.author||'').normalize('NFKC').split(/[,，、/;；]|\s+(?:and|&)\s+/)){
    const name=author.replace(/\[[^\]]*\]|【[^】]*】|\([^)]*\)|（[^）]*）/g,'').replace(/(?:著|编著|作者|译者|译)$/,'').trim();
    if(name.length>=2&&name.length<=40)names.add(name);
  }}
  const orderedNames=[...names].sort((a,b)=>b.length-a.length);
  const termsOf=text=>{const terms=[];let remaining=text;
    for(const name of orderedNames){const pieces=remaining.split(name);if(pieces.length>1){for(let i=1;i<pieces.length;i++)terms.push(name);remaining=pieces.join(' ');}}
    for(const {segment,isWordLike} of segmenter.segment(remaining))if(isWordLike)terms.push(segment);
    return terms;
  };
  const known=new Set(bookIds.map(String)),days=new Map(),seen=new Set();
  const add=(bookId,role,value,at,key,quote)=>{
    if(!known.has(String(bookId))||!role||!dateOf(at)||!String(value||'').trim())return;
    // A stored record copied with the same identity contributes once.
    if(seen.has(key))return;seen.add(key);
    const text=authoredText(value,quote),date=dateOf(at);let words=0;
    const entry=days.get(date)||{date,mine:new Map(),flo:new Map()};
    for(const segment of termsOf(text)){
      const term=segment.trim(),word=/^[a-zA-Z][a-zA-Z'-]*$/.test(term)?term.toLowerCase():term;
      if(word.length<2||word.length>40||stop.has(word)||/^\p{N}+$/u.test(word))continue;
      if(!/[\p{L}]/u.test(word))continue;
      entry[role].set(word,(entry[role].get(word)||0)+1);words++;
    }
    if(words)days.set(date,entry);
  };
  for(const item of annotations){
    for(const [index,comment] of (item.comments||[]).entries())add(item.bookId||item.book,roleOf(comment.author),comment.text,comment.createdAt||item.createdAt,`comment:${item.bookId||item.book}:${comment.id||item.id+':'+index}`,item.quote);
  }
  for(const item of notes)add(item.bookId||item.book,roleOf(item.author),item.text,item.createdAt,`note:${item.bookId||item.book}:${item.id}`,item.quote);
  for(const session of traces){
    for(const [index,message] of (session.messages||[]).entries())add(session.bookId||session.book,roleOf(message.role),message.text,message.time||message.createdAt||session.createdAt,`message:${session.bookId||session.book}:${session.id}:${index}`,session.anchor?.exact);
  }
  return {scope:'reading',basis:'authored-words-with-explicit-quotes-and-stopwords-filtered',days:[...days.values()].sort((a,b)=>a.date.localeCompare(b.date)).map(day=>({date:day.date,mine:[...day.mine].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])),flo:[...day.flo].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]))}))};
}
module.exports={buildReadingWordCloud,authoredText};
