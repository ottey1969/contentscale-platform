'use strict';
const croCloser=(()=>{
  const criteria=[
    ['Credibility','Geloofwaardigheid','Credibilidad','Can visitors verify who is behind the offer and what qualifies them?','Kan iemand nagaan wie het aanbod doet en welke ervaring diegene heeft?'],
    ['Lure','Aantrekkingskracht','Atractivo','What useful benefit is promised before someone commits?','Wat levert de eerste stap op voordat iemand zich vastlegt?'],
    ['Objection Handling','Bezwaren wegnemen','Gestión de objeciones','Are fees, registration, data use and follow-up clear before the action?','Zijn kosten, registratie, gegevensgebruik en opvolging vooraf duidelijk?'],
    ['Social Proof','Sociale bewijskracht','Prueba social','Do relevant, verifiable customer experiences support this specific offer?','Onderbouwen controleerbare klantervaringen dit specifieke aanbod?'],
    ['Ease','Gebruiksgemak','Facilidad','Can a mobile visitor complete the next step and recover from errors?','Kan een mobiele bezoeker de stap uitvoeren en fouten herstellen?'],
    ['Result','Resultaat','Resultado','After the action, is the promised outcome delivered with a clear next step?','Krijgt de bezoeker het beloofde resultaat en is de vervolgstap duidelijk?']
  ];
  const valid=rows=>Array.isArray(rows)&&rows.length===6&&rows.every(r=>r&&
    Object.keys(r).every(k=>['score','evidence','action'].includes(k))&&
    (r.score===null||(Number.isInteger(r.score)&&r.score>=0&&r.score<=10))&&
    [r.evidence,r.action].every(v=>typeof v==='string'&&v.length<=1000&&!v.includes('\0')));
  function node(tag,text=''){
    const el=document.createElement(tag);
    el.textContent=text;
    return el;
  }
  function copyReview(page,index,tr){
    const box=node('div'),start=node('button',tr('Prepare AI review','AI-analyse voorbereiden','Preparar análisis de IA'));
    start.type='button';
    box.style.cssText='margin-top:16px;border-top:2px solid #00685f;padding:16px 0;overflow-wrap:anywhere';
    const status=node('p'),editor=node('div'),output=node('div');
    status.setAttribute('role','status');
    box.append(node('h3',tr('Landing page copy','Landingspaginatekst','Texto de la página')),start,status,editor,output);
    async function post(route,payload){
      const r=await fetch('/api/owner/'+route,{method:'POST',headers:{'Content-Type':'application/json','X-CS-Profile':'1'},body:JSON.stringify(payload)});
      if(!r.ok)throw Error(String(r.status));
      return r.json();
    }
    start.onclick=async()=>{
      start.disabled=true;
      status.textContent=tr('Loading…','Laden…','Cargando…');
      const [preview,profile]=await Promise.all([
        post('cro-copy',{url:page.url}).catch(()=>null),
        post('cro-profile',{site:new URL(page.url).hostname}).catch(()=>null)
      ]);
      start.hidden=true;
      const fields={};
      const run=node('button',tr('Review with Gemini','Analyseer met Gemini','Analizar con Gemini'));
      run.type='button';
      editor.append(node('p',tr('Review this excerpt and the profile. Only these fields and the report language go to Gemini. Remove names and private data first. Drafts are temporary.',
        'Controleer het fragment en profiel. Alleen deze velden en de rapporttaal gaan naar Gemini. Verwijder namen en privégegevens. Concepten zijn tijdelijk.',
        'Revisa el fragmento y el perfil. Solo estos campos y el idioma del informe se envían a Gemini. Quita nombres y datos privados. Los borradores son temporales.')));
      for(const [key,label] of [['model',tr('Offer','Aanbod','Oferta')],['audience',tr('Audience','Doelgroep','Público')],['primary',tr('Goal','Conversiedoel','Objetivo')],['copy',tr('Page excerpt','Paginafragment','Fragmento')]]){
        const el=fields[key]=node(key==='copy'?'textarea':'input'),wrap=node('label',label);
        el.style.cssText='display:block;box-sizing:border-box;width:100%;margin:4px 0 12px;'+(key==='copy'?'height:12rem':'');
        el.maxLength=key==='copy'?6000:200;
        el.autocomplete='off';
        el.value=key==='copy'?preview?.copy||'':profile?.[key]||'';
        el.oninput=()=>{output.replaceChildren();status.textContent=''};
        wrap.append(el);
        editor.append(wrap);
      }
      status.textContent=preview?.copy && profile?.primary?'':tr('Fill in any missing fields.','Vul ontbrekende velden aan.','Completa los campos que faltan.');
      editor.append(run);
      editor.after(status);
      run.onclick=async()=>{
        const input=Object.fromEntries(Object.entries(fields).map(([k,el])=>[k,el.value.trim()]));
        if(Object.values(input).some(v=>!v)||input.copy.replace(/\s+/g,' ').length<20){
          status.textContent=tr('Complete all fields and provide at least 20 characters of copy.','Vul alles in en gebruik minstens 20 tekens paginatekst.','Completa los campos y usa al menos 20 caracteres de texto.');
          return;
        }
        run.disabled=true;
        for(const el of Object.values(fields))el.readOnly=true;
        output.replaceChildren();
        status.textContent=tr('Reviewing…','Analyseren…','Analizando…');
        try{
          const {suggestions}=await post('cro-copy',{...input,review:true,lang:['EN','NL','ES'][index]});
          status.textContent=suggestions.length?tr('Drafts for testing. Verify all claims.','Testvoorstellen. Controleer alle claims.','Propuestas para probar. Comprueba cada afirmación.'):
            tr('No supported suggestions.','Geen onderbouwde voorstellen.','Sin propuestas fundamentadas.');
          const names={headline:tr('Headline','Kop','Título'),offer:tr('Value proposition','Waardepropositie','Propuesta de valor'),cta:tr('Button','Knoptekst','Botón'),objection:tr('Objection','Bezwaar','Objeción')};
          for(const s of suggestions){
            const card=node('article');
            card.style.cssText='background:#eff7f6;color:#163c40;padding:14px;border-radius:10px;margin:12px 0';
            card.append(node('h4',names[s.kind]),node('blockquote',s.source),node('p',s.why),node('strong',s.draft),node('p',s.verify));
            output.append(card);
          }
        }catch(e){
          status.textContent=e.message==='503'?tr('Gemini is not configured.','Gemini is niet ingesteld.','Gemini no está configurado.'):
            tr('Review unavailable. Try again.','Analyse niet beschikbaar. Probeer opnieuw.','Análisis no disponible. Inténtalo de nuevo.');
        }finally{
          run.disabled=false;
          for(const el of Object.values(fields))el.readOnly=false;
        }
      };
    };
    return box;
  }
  function landing(pages,index){
    const panel=node('section');
    panel.className='tools landingChecks';
    panel.lang=['en','nl','es'][index];
    const tr=(...values)=>values[index];
    const label=node('label',tr('Landing page','Landingspagina','Página de destino'));
    const select=node('select'),body=node('div');
    select.style.cssText='display:block;width:100%;max-width:100%;margin:8px 0';
    for(const [i,p] of pages.entries())select.add(new Option(p.url,String(i)));
    label.append(select);
    panel.append(node('h2',tr('CLOSER · Page signals','CLOSER · Signalen per pagina','CLOSER · Señales por página')),label,
      node('p',tr('Text clues in HTML order. Check the actual mobile page. Scores remain manual.',
        'Tekstsignalen in HTML-volgorde. Controleer de mobiele pagina zelf. Je beoordeelt de scores handmatig.',
        'Indicios en orden HTML. Comprueba la página móvil. La puntuación sigue siendo manual.')),body);
    function draw(){
      const p=pages[select.selectedIndex],s=p.landing;
      body.replaceChildren();
      if(!s){body.append(node('p',tr('Run a new audit.','Start een nieuwe audit.','Repite la auditoría.')));return}
      const fields=Math.max(0,...p.forms);
      const checks=[
        [s.authority,tr('Credential wording','Vermelding van kwalificaties','Mención de acreditación'),
          tr('Verify the credential and name the provider near the offer.','Controleer de kwalificatie en vermeld bij het aanbod wie de dienst levert.','Verifica la acreditación e identifica al proveedor junto a la oferta.')],
        [s.benefit,tr('Benefit verb in the opening before the CTA','Voordeel in de opening vóór de CTA','Beneficio inicial antes de la acción'),
          tr('Test a headline naming the audience and the result they receive.','Test een kop die de doelgroep en het concrete resultaat noemt.','Prueba un título con el público y el resultado concreto.')],
        [s.terms,tr('Cost or commitment wording before the action','Kosten of voorwaarden vóór de actie','Precio o condiciones antes de la acción'),
          tr('State the actual cost and commitment next to the button.','Zet de echte kosten en verplichtingen direct bij de knop.','Indica el coste y el compromiso reales junto al botón.')],
        [s.proof,tr('Review or case reference','Verwijzing naar reviews of cases','Referencia a reseñas o casos'),
          tr('Check the source and show a relevant, approved customer example beside the claim.','Controleer de bron en plaats een goedgekeurd klantvoorbeeld naast de belofte.','Verifica la fuente y muestra un caso autorizado junto a la promesa.')],
        [s.actions>0,tr('Action controls','Actieknoppen en links','Acciones')+' · '+s.actions+' / '+tr('Most required fields in one form','Meeste verplichte velden in één formulier','Máximo de campos obligatorios')+' · '+fields,
          !s.actions?tr('Test one button that names the next step under the offer.','Test onder het aanbod één knop die de volgende stap benoemt.','Prueba un botón bajo la oferta que describa el siguiente paso.'):
          fields?tr('Test the form on mobile and defer an unnecessary field.','Test het formulier mobiel en stel een overbodige vraag uit.','Prueba el formulario móvil y aplaza un campo innecesario.'):
          tr('Follow the main button on mobile and verify its destination.','Volg de belangrijkste knop op mobiel en controleer de bestemming.','Prueba el botón principal en el móvil y comprueba el destino.')],
        [s.outcome,tr('Confirmation or next-step wording','Uitleg over bevestiging of vervolg','Confirmación o siguiente paso'),
          tr('Explain what happens after the click. Verify delivery with a test.','Leg uit wat er na de klik gebeurt. Controleer met een test of de belofte uitkomt.','Explica qué sucede tras el clic y verifica la entrega con una prueba.')]
      ];
      const focus=[4,1,2,5,0,3].find(i=>!checks[i][0]);
      const title=p.partial?tr('Partial HTML. Verify the full page first.','Onvolledige HTML. Controleer eerst de hele pagina.','HTML parcial. Comprueba primero la página completa.'):
        focus===undefined?tr('Verify the full journey on mobile.','Controleer de hele route op mobiel.','Verifica el recorrido móvil completo.'):
        tr('First test','Eerste test','Primera prueba')+' · '+checks[focus][2];
      body.append(node('strong',title),node('p',tr('Compare completed goals per eligible visit and check lead quality.',
        'Vergelijk voltooide doelen per relevant bezoek en controleer de kwaliteit van aanvragen.',
        'Compara objetivos por visita apta y revisa la calidad de los contactos.')));
      checks.forEach(([found,what,advice],i)=>{
        const detail=node('details'),state=found?tr('Signal','Signaal','Indicio'):tr('Check','Controleren','Revisar');
        detail.open=!p.partial && focus===i;
        detail.style.cssText='border-top:1px solid #ccdae2;padding:10px 0';
        const summary=node('summary',criteria[i][index]+' · '+state);
        summary.style.cursor='pointer';
        detail.append(summary,node('p',what+' · '+(found?tr('Detected','Gevonden','Detectado'):tr('Not detected in sample','Niet herkend in fragment','No detectado en la muestra'))),node('p',advice));
        body.append(detail);
      });
      body.append(copyReview(p,index,tr));
    }
    select.onchange=draw;
    draw();
    return panel;
  }
  function create(owner,onEdit,lang='EN'){
    const index=Math.max(0,['EN','NL','ES'].indexOf(lang));
    const rows=valid(owner.closer)?owner.closer:Array.from({length:6},()=>({score:null,evidence:'',action:''}));
    const el=node('section');
    el.className='closer tools';
    el.lang='en';
    el.innerHTML='<style>'+
      '.closer table,.clPrint table{width:100%;min-width:0;table-layout:fixed;border-collapse:collapse;font-size:14px}'+
      '.closer td,.closer th,.clPrint td,.clPrint th{padding:8px;text-align:left;vertical-align:top;border-bottom:1px solid #ccdae2;overflow-wrap:anywhere;white-space:pre-wrap}'+
      '.closer textarea,.closer select{box-sizing:border-box;width:100%;min-height:0;padding:7px;font:inherit}.closer textarea{height:112px;resize:vertical}'+
      '.closer tr>:nth-child(2),.clPrint tr>:nth-child(2){width:13%}.closer input.clShare{display:inline;width:auto}.closer details{margin:6px 0}.closer summary{cursor:pointer;color:#00685f}'+
      '.clTotal{display:block;padding:12px;background:#e5f5ef;color:#103347;margin:12px 0}.clPrint[hidden]{display:none!important}'+
      '@media screen and (max-width:800px){.closer thead{display:none}.closer table,.closer tbody,.closer tr,.closer tr>*:nth-child(n){display:block;width:100%;box-sizing:border-box}.closer td:before{content:attr(data-label);font-weight:600;display:block}}'+
      '@media print{.closer{display:none!important}.clPrint tr{break-inside:avoid}.clPrint table{font-size:9pt}}'+
      '</style><h2>CLOSER · Commercial review</h2><p>Manual review based on Exposure Ninja’s CLOSER framework. ContentScale uses its own scoring scale. This is not a conversion forecast.</p>'+
      '<p>0 = absent after checking · 5 = partly effective · 10 = clear and verified. Leave untested items blank. Cite the page, device and observation. Exclude personal data.</p>'+
      '<table><thead><tr><th>Assessment</th><th>Score / 10</th><th>Evidence</th><th>Recommendation</th></tr></thead><tbody></tbody></table>'+
      '<strong class="clTotal" role="status"></strong><label><input type="checkbox" class="clShare" disabled> Include all six scores, evidence and recommendations in the client report</label>';
    const share=el.querySelector('.clShare'),total=el.querySelector('.clTotal');
    const report=node('div');
    report.className='clPrint';
    function update(changed){
      if(changed){
        owner.closer=rows;
        share.checked=false;
        onEdit();
      }
      const completed=rows.filter(r=>r.score!==null&&r.evidence.trim());
      const sum=completed.reduce((n,r)=>n+r.score,0);
      share.disabled=completed.length!==6;
      total.textContent=share.disabled?completed.length+' of 6 supported · Total pending. Each score needs evidence.':'Total · '+sum+' / 60';
      report.replaceChildren();
      report.hidden=share.disabled||!share.checked;
      if(report.hidden)return;
      const table=node('table'),head=table.createTHead().insertRow();
      const labels=[['Assessment','Score','Evidence','Recommendation'],['Beoordeling','Score','Bewijs','Advies'],['Evaluación','Puntos','Evidencia','Recomendación']][index];
      for(const label of labels)head.append(node('th',label));
      const body=table.createTBody();
      rows.forEach((r,i)=>{
        const tr=body.insertRow();
        for(const v of [criteria[i][index],r.score+' / 10',r.evidence,r.action||'—'])tr.insertCell().textContent=v;
      });
      report.append(node('h2','CLOSER · '+sum+' / 60'),node('p',[
        'Manual assessment, not a measured conversion rate.','Handmatige beoordeling, geen gemeten conversiepercentage.','Evaluación manual, no es una tasa de conversión medida.'
      ][index]),table);
    }
    criteria.forEach(([name,,,english,dutch],i)=>{
      const row=rows[i],tr=el.querySelector('tbody').insertRow(),heading=node('th',name);
      const help=node('details');
      help.append(node('summary','NL'),node('span',dutch));
      help.lang='nl';
      heading.append(node('p',english),help);tr.append(heading);
      const score=node('select');
      score.add(new Option('—',''));
      for(let j=0;j<=10;j++)score.add(new Option(String(j),String(j)));
      score.value=row.score??'';
      score.setAttribute('aria-label',name+' score');
      score.onchange=()=>{row.score=score.value===''?null:Number(score.value);update(true)};
      const cell=tr.insertCell();cell.dataset.label='Score / 10';cell.append(score);
      for(const [key,label] of [['evidence','Evidence'],['action','Recommendation']]){
        const input=node('textarea');
        input.maxLength=1000;input.value=row[key];
        input.setAttribute('aria-label',name+' '+label);
        input.oninput=()=>{row[key]=input.value;update(true)};
        const td=tr.insertCell();td.dataset.label=label;td.append(input);
      }
    });
    share.onchange=()=>{update(false);onEdit(false)};
    update(false);
    if(owner.pages?.length){
      const wrapper=node('div');
      wrapper.className='tools';
      wrapper.append(landing(owner.pages,index),el);
      return {el:wrapper,report};
    }
    return {el,report};
  }
  return {valid,create};
})();
if(typeof module!=='undefined')module.exports=croCloser;
