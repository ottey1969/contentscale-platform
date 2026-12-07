'use strict';
// Publishing an approved core answer in WordPress (owner 2026-12-07: "b" — after the baseline the server notifies,
// and publishes only when the owner presses Publish). Only the one answer paragraph changes: the stored content is read
// with an application password, backed up, the paragraph whose text is the current answer is found exactly once, its text
// is replaced (a leading label such as <strong>Kort antwoord:</strong> keeps its markup) and the content is saved.
// Credentials come from Railway (GROWTH_TESTS_WP_CREDENTIALS, JSON keyed by site origin); never from the browser.
const DL=require('./drafts.cjs');
const norm=t=>String(t||'').replace(/\s+/g,' ').trim();
const ENT={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' ',rsquo:'’',lsquo:'‘',rdquo:'”',ldquo:'“',ndash:'–',mdash:'—',hellip:'…'};
const decode=t=>String(t).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi,(m,e)=>e[0]==='#'?String.fromCodePoint(e[1]==='x'||e[1]==='X'?parseInt(e.slice(2),16):parseInt(e.slice(1),10)):(ENT[e.toLowerCase()]??m));
// Visible text compared the way WordPress may render it: typographic quotes and dashes are the same character.
const typo=t=>norm(decode(String(t).replace(/<[^>]*>/g,' '))).toLowerCase().replace(/[’‘‚′`]/g,"'").replace(/[“”„″]/g,'"').replace(/[–—]/g,'-').replace(/\s+([,.:;!?)])/g,'$1').replace(/\(\s+/g,'(');
const esc=t=>String(t).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');

function credentials(origin,env=process.env){
 try{const all=JSON.parse(env.GROWTH_TESTS_WP_CREDENTIALS||'{}');const c=all[origin]||all[origin+'/'];
  return c&&c.user&&c.app_password?{user:String(c.user),password:String(c.app_password)}:null}catch{return null}
}
// The new content: the one <p> whose visible text is the current answer, with its text replaced. Throws when the answer
// is not found exactly once (then nothing is written).
function replaceAnswer(raw,before,after){
 const re=/<p\b[^>]*>([\s\S]*?)<\/p>/gi;const hits=[];let m;
 while((m=re.exec(raw)))if(typo(m[1])===typo(before))hits.push({start:m.index+m[0].indexOf('>')+1,inner:m[1]});
 if(hits.length!==1)throw Object.assign(Error(hits.length?'ANSWER_FOUND_TWICE':'ANSWER_NOT_FOUND'),{count:hits.length});
 const h=hits[0],label=DL.labelOf(before);let keep='',rest=norm(after);
 if(label&&DL.labelOf(after)===label){
  // Keep the markup up to and including the label ("<strong>Kort antwoord:</strong> "): the label's characters with any
  // tags or spaces between them, then the closing tags right after it.
  const gap='(?:\\s|&nbsp;|<[^>]+>)*';
  const pat=new RegExp('^'+gap+label.split('').map(c=>/\s/.test(c)?'(?:\\s|&nbsp;)+':c.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('(?:<[^>]+>)*')+'(?:\\s*</[^>]+>)*','i');
  const mm=pat.exec(h.inner);if(!mm)throw Error('LABEL_NOT_FOUND');keep=mm[0];
  rest=norm(after.slice(label.length));keep=keep.replace(/\s*$/,'')+' ';
 }
 const inner=keep+esc(rest);
 return raw.slice(0,h.start)+inner+raw.slice(h.start+h.inner.length);
}
// WordPress REST: find the page or post of a URL with its stored (raw) content, and save new content.
function client({origin,user,password,fetchImpl=global.fetch}){
 const auth='Basic '+Buffer.from(user+':'+password).toString('base64');
 const call=async(path,opt={})=>{const r=await fetchImpl(origin+path,{...opt,redirect:'error',signal:AbortSignal.timeout(30000),
   headers:{Authorization:auth,Accept:'application/json','Content-Type':'application/json',...(opt.headers||{})}});
  if(!r.ok){let why='';try{const j=await r.json();why=j&&j.message?': '+String(j.message).replace(/<[^>]*>/g,'').slice(0,160):''}catch{}
   throw Object.assign(Error('WordPress HTTP '+r.status+why),{status:r.status})}
  return r.json()};
 const key=u=>{try{const x=new URL(u);return x.origin+x.pathname.replace(/\/+$/,'')}catch{return ''}};
 return {
  async find(url){const slug=new URL(url).pathname.split('/').filter(Boolean).pop()||'';
   for(const type of ['pages','posts']){const list=await call('/wp-json/wp/v2/'+type+'?context=edit&slug='+encodeURIComponent(slug)+'&_fields=id,link,content,modified,status');
    const hit=(list||[]).find(x=>key(x.link)===key(url));if(hit)return {type,id:hit.id,raw:hit.content&&hit.content.raw,modified:hit.modified,status:hit.status}}
   return null},
  async save(type,id,raw){const r=await call('/wp-json/wp/v2/'+type+'/'+id,{method:'POST',body:JSON.stringify({content:raw})});return {modified:r.modified}}
 };
}
module.exports={credentials,replaceAnswer,client,typo};
