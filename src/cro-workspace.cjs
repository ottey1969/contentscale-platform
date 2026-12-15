'use strict';
const fs=require('node:fs');
const {projects}=require('./site-conversions.cjs');
const steps=[
 ['Quick Audit','Start audit'],
 ['Bedrijfsprofiel','Wat wil je bereiken?'],
 ['Meetkwaliteit','Kloppen de metingen?'],
 ['Verkeer & intentie','Wie komt er op de website?'],
 ['Conversiefunnel','Waar haken bezoekers af?'],
 ['Bezoekersgedrag','Wat doen bezoekers?'],
 ['Aanbevelingen','Wat verbeteren we eerst?'],
 ['Testen & bewijs','Heeft de wijziging geholpen?']
];
const style=fs.readFileSync(__dirname+'/cro-workspace.css','utf8');
const script=fs.readFileSync(__dirname+'/cro-workspace.js','utf8');
const brand='<a class="csLogo" href="/owner"><i></i>ContentScale</a>';
const avatar='<span class="csAvatar">OF</span>';
const link=(i)=>'<a data-step="'+i+'" href="/owner/cro'+(i?'/dashboard#step-'+i:'')+'"><b>'+(i?'0'+i:'⌕')+'</b>'+steps[i][0]+'</a>';
function shell(mode,nonce=''){
 const dashboard=mode==='dashboard';
 const options=[...projects().keys()].map(host=>'<option>'+host+'</option>').join('');
 return '<style>'+style+'</style><div class="csNav" data-mode="'+mode+'">'+
 (dashboard?'':'<aside class="csSide">'+brand+'<small>CRO &amp; CONVERSIE</small><a class="csHome" href="/owner/cro/dashboard">⌂　Dashboard</a>'+link(0)+'<small>KLANTDOSSIER</small>'+steps.slice(1).map((_,i)=>link(i+1)).join('')+'<hr><a class="csReports" href="/owner/cro#saved">▤　Rapporten</a><div class="csUser">'+avatar+'<span>Ottmar Francisca<br><small>Superbeheerder</small></span></div></aside>')+
 '<div class="csBar">'+(dashboard?brand+'<span class="csBrandTitle">CRO &amp; Conversion Intelligence</span>':'<button class="csMenu" aria-label="Menu" aria-expanded="false">☰</button><a class="csHome" href="/owner/cro/dashboard">CRO</a><span id="csCrumb"> / Quick Audit</span>')+
 '<select id="csSite" aria-label="Website"><option value="practice">Oefenproject</option>'+options+'</select>'+
 (dashboard?avatar:'<button class="csNew">+ Nieuw project</button>')+'</div></div>'+
 '<dialog id="csDialog"><form><h2>Nieuw project</h2><p>Start een lokaal auditproject. Je websiteadres blijft in deze browser. Voor live meetgegevens is een aparte serverkoppeling nodig.</p><label>Website<input required placeholder="voorbeeld.nl" maxlength="253"></label><p role="alert"></p><button type="button">Annuleren</button> <button>Project openen</button></form></dialog>'+
 '<script'+(nonce?' nonce="'+nonce+'"':'')+'>'+script+'</script>';
}
function dashboard(){
 return '<div class="dashIntro"><h1>CRO-dashboard</h1><button class="csNew">+ Nieuw project</button></div>'+
 '<p class="dashSub">Van eerste audit tot aantoonbaar resultaat</p><div class="tiles">'+steps.map(([title,sub],i)=>
 '<a class="tile" data-step="'+i+'" href="/owner/cro"><span aria-hidden="true" class="art" style="background-position:'+([17,407,800,1193][i%4]/1210*100)+'% '+((i<4?211:597)/735*100)+'%"></span><strong>'+title+'</strong><span class="tileSub">'+sub+'</span><span class="tileArrow">→</span></a>').join('')+
 '</div><p class="csFoot"><a href="/owner/cro/practice">Oefen met een voorbeeld</a> · <a href="/owner/metrics">App-overzicht</a> · <a href="/owner">Owner overview</a></p>';
}
function register(app,guard){
 app.get('/owner/cro/art.webp',guard,(_,res)=>res.sendFile(__dirname+'/cro-illustrations.webp',{cacheControl:false}));
 for(const mode of ['dashboard','practice']){
   app.get('/owner/cro/'+mode,guard,(_,res)=>res.send('<!doctype html><html lang="nl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>CRO · ContentScale</title><body class="csPage">'+shell(mode)+(mode==='dashboard'?dashboard():'<div id="practice"></div>')+'</body></html>'));
 }
 const audit=fs.readFileSync(__dirname+'/cro-audit.html','utf8');
 app.get('/owner/cro',guard,(_,res)=>res.send(audit.replace('<div class="tools">',()=>shell('audit')+'<div class="tools">')));
}
module.exports={register,shell};
