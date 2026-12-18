'use strict';
const fs=require('node:fs');
const {projects}=require('./site-conversions.cjs');
const steps=[
 ['Quick Audit','Start audit'],
 ['Business Profile','What is your goal?'],
 ['Tracking Health','Can you trust the data?'],
 ['Traffic &amp; Intent','Who visits your site and why?'],
 ['Conversion Funnel','Where do visitors drop off?'],
 ['Visitor Behaviour','What do visitors do?'],
 ['Recommendations','What should you improve first?'],
 ['Testing &amp; Proof','Did the change work?']
];
const style=fs.readFileSync(__dirname+'/cro-workspace.css','utf8');
const scenarios=fs.readFileSync(__dirname+'/cro-scenarios.js','utf8');
const script=fs.readFileSync(__dirname+'/cro-share.js','utf8')+fs.readFileSync(__dirname+'/cro-calculator.js','utf8')+fs.readFileSync(__dirname+'/cro-workspace.js','utf8');
const brand='<a class="csLogo" href="/owner"><i></i>ContentScale</a>';
const avatar='<span class="csAvatar">CS</span>';
const link=(i)=>'<a data-step="'+i+'" href="/owner/cro'+(i?'/dashboard#step-'+i:'')+'"><b>'+(i?'0'+i:'⌕')+'</b>'+steps[i][0]+'</a>';
function shell(mode,nonce=''){
 const dashboard=mode==='dashboard';
 const options=[...projects().keys()].map(host=>'<option>'+host+'</option>').join('');
 return '<style>'+style+'</style><div class="csNav" data-mode="'+mode+'">'+
 (dashboard?'':'<aside class="csSide">'+brand+'<small>CRO &amp; CONVERSION</small><a class="csHome" href="/owner/cro/dashboard">⌂　Dashboard</a>'+link(0)+'<small>CLIENT PROJECT</small>'+steps.slice(1).map((_,i)=>link(i+1)).join('')+'<hr><a class="csReports" href="/owner/cro#saved">▤　Reports</a><div class="csUser">'+avatar+'<span>ContentScale<br><small>Super Admin</small></span></div></aside>')+
 '<div class="csBar">'+(dashboard?brand+'<span class="csBrandTitle">CRO &amp; Conversion Intelligence</span>':'<button class="csMenu" aria-label="Menu" aria-expanded="false">☰</button><a class="csHome" href="/owner/cro/dashboard">CRO</a><span id="csCrumb"> / Quick Audit</span>')+
 '<select id="csSite" aria-label="Website"><option value="practice">Practice project</option>'+options+'</select>'+
 (dashboard?avatar:'<button class="csNew">+ New project</button>')+'</div></div>'+
 '<dialog id="csDialog"><form><h2>New project</h2><p>Create an audit project in this browser. Live analytics require a separate connection.</p><label>Website<input required placeholder="example.com" maxlength="253"></label><p role="alert"></p><button type="button">Cancel</button> <button>Open project</button></form></dialog>'+
 '<script'+(nonce?' nonce="'+nonce+'"':'')+'>'+(mode==='practice'?scenarios:'')+script+'</script>';
}
function dashboard(){
 return '<div class="dashIntro"><h1>CRO Dashboard</h1><button class="csNew">+ New project</button></div>'+
 '<p class="dashSub">From initial audit to measurable results</p><div class="tiles">'+steps.map(([title,sub],i)=>
 '<a class="tile" data-step="'+i+'" href="/owner/cro"><span aria-hidden="true" class="art" style="background-position:'+([17,407,800,1193][i%4]/1210*100)+'% '+((i<4?211:597)/735*100)+'%"></span><strong>'+title+'</strong><span class="tileSub">'+sub+'</span><span class="tileArrow">→</span></a>').join('')+
 '</div><p class="csFoot"><a href="/owner/cro/practice">Start guided practice</a> · <a href="/owner/cro/practice?cases=1#step-4">Practice scenarios</a> · <a href="/owner/metrics">App overview</a> · <a href="/owner">Owner overview</a></p>';
}
function register(app,guard){
 app.get('/owner/cro/art.webp',guard,(_,res)=>res.sendFile(__dirname+'/cro-illustrations.webp',{cacheControl:false}));
 for(const mode of ['dashboard','practice']){
   app.get('/owner/cro/'+mode,guard,(_,res)=>res.send('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>CRO · ContentScale</title><body class="csPage">'+shell(mode)+(mode==='dashboard'?dashboard():'<div id="practice"></div>')+'</body></html>'));
 }
 const audit=fs.readFileSync(__dirname+'/cro-audit.html','utf8');
 app.get('/owner/cro',guard,(_,res)=>res.send(audit.replace('<div class="tools">',()=>shell('audit')+'<div class="tools">')));
}
module.exports={register,shell};
