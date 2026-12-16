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
  function rankTests({checks,rows,drafts,overrides,manual,gap,partial}){
    if(partial)return [];
    const mapping={headline:1,offer:1,cta:4,objection:2};
    const ranked=[];
    checks.forEach(([found,signal,advice],id)=>{
      const row=rows[id],linked=gap===id;
      const observed=manual && row.score!==null && row.evidence.trim().length>0;
      const variants=drafts.filter(d=>mapping[d.kind]===id);
      if(observed && row.score>=8 && !linked)return;
      if(!observed && found && !linked && !variants.length)return;
      const impact=overrides[id]?.impact??(linked || (observed && row.score<=3)?3:found && !observed?1:2);
      const effort=overrides[id]?.effort??([0,3,5].includes(id)?2:1);
      const confidence=1+Number(!!observed)+Number(linked);
      ranked.push({id,impact,effort,confidence,linked,observed,variants,signal,found,
        advice:observed && row.action.trim() || advice,priority:impact*confidence/effort});
    });
    return ranked.sort((a,b)=>b.priority-a.priority||b.confidence-a.confidence||a.id-b.id);
  }
  function comparePeriods(data){
    const dates=['from','to','start','end'].map(k=>data[k]||'');
    const counts=['before','baseGoals','after','testGoals'].map(k=>data[k]??'');
    const invalid={state:'invalid'};
    for(const date of dates){
      if(date && (!/^\d{4}-\d\d-\d\d$/.test(date)||!Number.isFinite(Date.parse(date))||
        new Date(date).toISOString().slice(0,10)!==date))return invalid;
    }
    const [from,to,start,end]=dates;
    if((from&&to&&from>to)||(start&&end&&start>end)||(to&&start&&to>=start))return invalid;
    if(counts.some((n,i)=>n!=='' && (!/^\d{1,12}$/.test(n)||(i%2===0 && Number(n)===0))))return invalid;
    for(const i of [0,2])if(counts[i]!==''&&Number(counts[i+1])>Number(counts[i]))return invalid;
    if([...dates,...counts].includes(''))return {state:'pending'};
    const [a,b,c,d]=counts.map(Number);
    const before=100*b/a,after=100*d/c;
    return {state:'ready',before,after,points:after-before,lift:before?100*(after-before)/before:null,
      unequal:Date.parse(to)-Date.parse(from)!==Date.parse(end)-Date.parse(start)};
  }

  function experiments(page,index,tr){
    const box=node('section'),list=node('div'),note=node('p'),editor=node('div');
    box.className='croExperiments';
    box.style.cssText='margin-top:16px;overflow-wrap:anywhere;min-width:0';
    note.setAttribute('role','status');
    const title=tr('Experiments','Experimenten','Experimentos');
    box.append(node('h3',title),node('small',page.url),
      node('p',tr('Manual or GA4 counts. Saved automatically in this browser for this page only. Exclude personal data.',
        'Handmatige of GA4-tellingen. Automatisch opgeslagen in deze browser voor deze pagina. Vul geen persoonsgegevens in.',
        'Recuentos manuales o de GA4. Se guardan en este navegador para esta página. Evita datos personales.')),note,list,editor);
    const key='cs.cro.experiments.v1:'+page.url;
    const stages=tr(['Planned','Running','Evaluated'],['Gepland','Lopend','Geëvalueerd'],['Planificado','En curso','Evaluado']);
    const decisions=tr(['Undecided','Keep','Retest','Roll back'],['Nog open','Behouden','Opnieuw testen','Terugdraaien'],['Sin decidir','Mantener','Repetir','Revertir']);
    const format=n=>n.toLocaleString(['en','nl','es'][index],{maximumFractionDigits:2});
    const button=(label,fn)=>{
      const b=node('button',label);
      b.type='button';
      b.style.cssText='white-space:normal;overflow-wrap:anywhere;max-width:100%;margin:4px 0';
      b.onclick=fn;
      return b;
    };
    let items=[],snapshot,blocked=false;
    const failure=tr('Not saved. Check browser storage or reload after copying your notes.',
      'Niet opgeslagen. Controleer browseropslag of kopieer je notities en herlaad.',
      'No se guardó. Revisa el almacenamiento o copia las notas y recarga.');
    try{
      snapshot=localStorage.getItem(key);
      const records=JSON.parse(snapshot||'[]');
      if(!Array.isArray(records)||!records.every(x=>x && typeof x.change==='string' && Number.isInteger(x.criterion) && criteria[x.criterion]))throw Error();
      items=records;
    }catch{blocked=true;note.textContent=failure}
    const sync=node('div'),message=node('p');
    sync.className='croSync';
    message.setAttribute('role','status');
    const serverKey=key+'.server';
    let version=0;
    try{version=Number(localStorage.getItem(serverKey)||0)}catch{}
    async function api(payload){
      const res=await fetch('/api/owner/cro-experiments',{method:'POST',headers:{'Content-Type':'application/json','X-CS-Profile':'1'},
        body:JSON.stringify({...payload,page:page.url})});
      if(!res.ok)throw Error(String(res.status));
      return res.json();
    }
    async function transfer(op){
      const initial=JSON.stringify(items);
      save.disabled=load.disabled=true;
      message.textContent=tr('Connecting…','Verbinden…','Conectando…');
      try{
        if(blocked||localStorage.getItem(key)!==snapshot)throw Error('local');
        const result=await api(op==='save'?{op,items,version}:{op});
        if(!sync.isConnected)return;
        if(localStorage.getItem(key)!==snapshot||JSON.stringify(items)!==initial)throw Error('local');
        if(op==='load'){
          if(!result.version){message.textContent=tr('No central copy yet.','Nog geen centrale kopie.','Sin copia central.');return}
          if(items.length&&initial!==JSON.stringify(result.items)){
            if(!window.confirm(tr('Keep a local backup and replace this list with the central copy?',
              'Een lokale reservekopie maken en deze lijst vervangen door de centrale versie?',
              '¿Guardar una copia local y reemplazar esta lista con la versión central?'))){
              message.textContent='';return;
            }
            localStorage.setItem(key+'.backup',initial);
          }
          items=result.items;
          editor.replaceChildren();
          persist();
          if(snapshot!==JSON.stringify(items))throw Error('local');
        }
        version=result.version;
        localStorage.setItem(serverKey,String(version));
        message.textContent=tr('Central version','Centrale versie','Versión central')+' '+version+' ✓';
      }catch(e){
        message.textContent=e.message==='409'?tr('Another version exists. Open it before saving.','Er is een andere versie. Open die eerst.','Hay otra versión. Ábrela antes de guardar.'):
          e.message==='local'?tr('Local changes detected. Check and reload.','Controleer lokale wijzigingen en herlaad.','Revisa cambios locales y recarga.'):
          tr('Sync unavailable. Check the registered website and experiment fields.','Synchronisatie mislukt. Controleer de geregistreerde website en de experimentvelden.','Revisa el sitio registrado y los campos.');
      }finally{save.disabled=load.disabled=false;showBackup()}
    }
    const save=button(tr('Save centrally','Centraal opslaan','Guardar en servidor'),()=>transfer('save'));
    const load=button(tr('Open central copy','Centrale versie openen','Abrir copia central'),()=>transfer('load'));
    const restore=button(tr('Swap with local backup','Wisselen met lokale reservekopie','Intercambiar con copia local'),()=>{
      try{
        if(blocked||localStorage.getItem(key)!==snapshot)throw Error();
        const previous=JSON.parse(localStorage.getItem(key+'.backup'));
        if(!Array.isArray(previous))throw Error();
        localStorage.setItem(key+'.backup',JSON.stringify(items));
        items=previous;
        editor.replaceChildren();
        persist();
      }catch{message.textContent=failure}
    });
    function showBackup(){
      try{restore.hidden=!localStorage.getItem(key+'.backup')}catch{restore.hidden=true}
    }
    showBackup();
    sync.append(node('small',tr('Central storage includes all experiments on this page. Save again after changes.',
      'Centraal opslaan geldt voor alle experimenten op deze pagina. Sla na wijzigingen opnieuw op.',
      'El guardado central incluye todos los experimentos de esta página. Guarda de nuevo tras los cambios.')),node('br'),save,load,restore,message);
    function persist(){
      message.textContent='';
      try{
        if(blocked||localStorage.getItem(key)!==snapshot)throw Error();
        const next=JSON.stringify(items);
        localStorage.setItem(key,next);
        snapshot=next;
        note.textContent=tr('Saved locally','Lokaal opgeslagen','Guardado localmente');
      }catch{note.textContent=failure}
      overview();
    }
    function overview(){
      box.dispatchEvent(new Event('experimentschanged'));
      list.replaceChildren();
      if(!items.length)list.append(node('p',tr('Choose a test in the matrix.','Kies een test in de matrix.','Elige una prueba en la matriz.')));
      items.forEach(x=>{
        const result=comparePeriods(x);
        const caption=[stages[x.stage],criteria[x.criterion][index],x.change.slice(0,65),x.start,
          result.state==='ready'?format(result.points)+' pp':'',decisions[x.decision]].filter(Boolean).join(' · ');
        const b=button(caption,()=>edit(x));
        b.style.display='block';
        list.append(b);
      });
    }
    function edit(x){
      editor.replaceChildren();
      const outcome=node('p'),warning=node('p');
      outcome.setAttribute('role','status');
      const controls={};
      function update(){
        const r=comparePeriods(x);
        if(r.state==='ready'){
          outcome.textContent=format(r.before)+'% → '+format(r.after)+'% · '+format(r.points)+
            tr(' percentage points',' procentpunt',' puntos porcentuales')+' · '+tr('relative','relatief','relativo')+' '+
            (r.lift===null?tr('undefined at a zero baseline','niet berekenbaar bij nulmeting van 0%','sin definir con base cero'):format(r.lift)+'%');
          warning.textContent=(r.unequal?tr('Unequal periods. ','Ongelijke periodes. ','Periodos desiguales. '):'')+
            tr('Check traffic mix, seasonality and lead quality. A change alone does not establish causality.',
              'Controleer verkeersmix, seizoen en leadkwaliteit. Een verschil bewijst geen oorzakelijk verband.',
              'Revisa tráfico, temporada y calidad. El cambio no demuestra causalidad.');
        }else{
          outcome.textContent=r.state==='pending'?tr('Complete both periods for a comparison.','Vul beide periodes in voor een vergelijking.','Completa ambos periodos para comparar.'):
            tr('Check dates, overlap and counts. Conversions cannot exceed eligible visits.',
            'Controleer datums, overlap en aantallen. Conversies mogen niet hoger zijn dan bezoeken.',
            'Comprueba fechas, solapamiento y recuentos. Las conversiones no pueden superar las visitas.');
          warning.textContent='';
        }
        const complete=r.state==='ready'&&x.hypothesis?.trim()&&x.metric?.trim()&&x.change.trim();
        controls.stage.options[2].disabled=!complete;
        if(!complete && x.stage==='2')controls.stage.value=x.stage='1';
      }
      function field(k,label,type='text',options){
        const wrap=node('label',label);
        const el=controls[k]=node(options?'select':type==='textarea'?'textarea':'input');
        if(options)options.forEach((v,i)=>el.add(new Option(v,String(i))));
        else if(type!=='textarea'){
          el.type=type;
          if(type==='number'){el.min='0';el.step='1'}
        }
        el.dataset.field=k;
        el.autocomplete='off';
        el.maxLength=1200;
        el.style.cssText='display:block;box-sizing:border-box;width:100%;min-width:0;margin:4px 0 10px;'+(type==='textarea'?'height:5rem':'');
        el.value=x[k]??'';
        el.oninput=()=>{
          x[k]=el.value;
          if(['from','to','start','end','before','baseGoals','after','testGoals'].includes(k)&&x.metric==='GA4 · landingPage · sessions × sessionKeyEventRate'){
            controls.metric.value=x.metric=tr('Manually edited after GA4 import','Handmatig aangepast na GA4-import','Editado tras importar GA4');
            controls.decision.value=x.decision='0';
            controls.stage.value=x.stage='1';
          }
          update();persist();
        };
        wrap.append(el);
        editor.append(wrap);
      }
      editor.append(node('h4',criteria[x.criterion][index]+' · '+tr('Initial priority','Beginprioriteit','Prioridad inicial')+' '+format(x.priority)));
      field('stage',tr('Status','Status','Estado'),null,stages);
      editor.append(node('small',tr('To mark as evaluated, complete the change, hypothesis, goal and both periods.',
        'Vul de wijziging, hypothese, het doel en beide meetperiodes in om de test als geëvalueerd te markeren.',
        'Para marcar la prueba como evaluada, completa el cambio, la hipótesis, el objetivo y ambos periodos.')));
      field('change',tr('Change to test','Te testen wijziging','Cambio a probar'),'textarea');
      field('hypothesis',tr('Hypothesis and success threshold','Hypothese en succescriterium','Hipótesis y criterio de éxito'),'textarea');
      field('metric',tr('Goal and measurement source','Doel en meetbron','Objetivo y fuente'));
      for(const [label,a,b,c,d] of [[tr('Before','Voormeting','Antes'),'from','to','before','baseGoals'],[tr('After','Nameting','Después'),'start','end','after','testGoals']]){
        editor.append(node('h4',label));
        field(a,tr('From','Van','Desde'),'date');
        field(b,tr('Through','Tot en met','Hasta'),'date');
        field(c,tr('Eligible visits','Relevante bezoeken','Visitas aptas'),'number');
        field(d,tr('Visits with conversion','Bezoeken met conversie','Visitas con conversión'),'number');
      }
      const gaStatus=node('p');
      gaStatus.setAttribute('role','status');
      const ga=button(tr('Import both periods from GA4','Beide periodes uit GA4 ophalen','Importar ambos periodos de GA4'),async()=>{
        const baseline=JSON.stringify(x);
        ga.disabled=true;
        gaStatus.textContent=tr('Loading…','Laden…','Cargando…');
        try{
          const {from,to,start,end}=x;
          const result=await api({op:'measure',from,to,start,end});
          if(!ga.isConnected||JSON.stringify(x)!==baseline)throw Error('changed');
          const summary=result.baseGoals+' / '+result.before+' → '+result.testGoals+' / '+result.after;
          if(!window.confirm(summary+'\n'+tr('Apply these counts and replace the metric?','Deze tellingen toepassen en de meetbron vervangen?','¿Aplicar estos datos y sustituir la métrica?'))){
            gaStatus.textContent='';return;
          }
          for(const k of ['before','baseGoals','after','testGoals'])controls[k].value=x[k]=result[k];
          controls.metric.value=x.metric='GA4 · landingPage · sessions × sessionKeyEventRate';
          x.stage=controls.stage.value='1';
          x.decision=controls.decision.value='0';
          update();
          persist();
          gaStatus.textContent=tr('Imported. Review the decision again.','Geïmporteerd. Beoordeel het besluit opnieuw.','Importado. Revisa la decisión.');
        }catch(e){
          gaStatus.textContent=e.message==='422'?tr('Choose two completed, non-overlapping periods.','Kies twee afgelopen periodes zonder overlap.','Elige dos periodos completos sin solapamiento.'):
            tr('No import. Check GA4 access, page data and dates.','Geen import. Controleer GA4-toegang, paginadata en datums.','Sin importar. Revisa acceso, página y fechas.');
        }finally{ga.disabled=false}
      });
      ga.className='gaImport';
      editor.append(node('small',tr('Sessions starting on this exact path with any GA4 key event. Counts derived from the session key event rate.',
        'Sessies die op dit exacte pad starten, met minstens één belangrijk GA4-evenement. Aantal afgeleid uit het sessiepercentage.',
        'Sesiones iniciadas en esta ruta con algún evento clave. Recuento derivado de la tasa por sesión.')),node('br'),ga,gaStatus);
      editor.append(outcome,warning);
      outcome.style.cssText='padding:12px;background:#e5f5ef;color:#103347;font-weight:650';
      field('decision',tr('Decision','Besluit','Decisión'),null,decisions);
      field('notes',tr('Reason and next step','Reden en vervolgstap','Motivo y siguiente paso'),'textarea');
      editor.append(button(tr('Remove experiment','Experiment verwijderen','Eliminar experimento'),()=>{
        if(!window.confirm(tr('Remove this experiment?','Dit experiment verwijderen?','¿Eliminar este experimento?')))return;
        items=items.filter(record=>record!==x);
        editor.replaceChildren();
        persist();
      }));
      update();
      controls.change.focus();
    }
    overview();
    return {box,sync,decisions,results:()=>items.filter(x=>x.stage==='2' && comparePeriods(x).state==='ready' && x.metric?.trim() && x.change.trim()),plan:(r,change)=>{
      const x={criterion:r.id,priority:r.priority,stage:'0',decision:'0',change};
      items.unshift(x);
      persist();
      edit(x);
    }};
  }
  function clientBuilder(page,index,tr,log,getPriorities){
    const box=node('section'),controls=node('div');
    box.className='clientBuilder';
    const prepare=node('button',tr('Prepare client report','Klantrapport voorbereiden','Preparar informe'));
    prepare.className='prepareReport';
    prepare.type='button';
    const style=node('style',`
      .clientBuilder label{display:block;margin:10px 0;overflow-wrap:anywhere}
      .clientBuilder input[type=checkbox]{width:auto;margin-right:8px}
      .clientBuilder button{max-width:100%;white-space:normal}
      body>.croClientPrint{display:none}
      .clientBrief{background:white;color:#15354a;line-height:1.45;font-size:15px;overflow-wrap:anywhere;padding:18px;border:1px solid #d6e4e7;margin:18px 0}
      .clientBrief h2{font-size:1.6em;margin:6px 0;line-height:1.15}
      .clientBrief h3{margin:1.2em 0 .5em;color:#00665b;break-after:avoid}
      .clientBrief p{margin:5px 0}
      .clientBrief .clientBand{border-top:5px solid #007363;padding:14px 0;break-inside:avoid}
      .clientBrief .clientRow{border-top:1px solid #bed6d5;padding:10px 0;break-inside:avoid}
      .clientBrief .clientPlan{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;break-inside:avoid}
      .clientBrief .clientPhase{border-left:3px solid #007363;padding-left:10px}
      .clientBrief small{color:#405d6f;font-size:.88em}
      @media screen and (max-width:680px){.clientBrief .clientPlan{grid-template-columns:1fr}.clientBrief{padding:10px}}
      @media print{
        body.croPrinting> *:not(.croClientPrint){display:none!important}
        body.croPrinting>.croClientPrint{display:block!important;border:none;padding:0;margin:0;font-size:10pt}
        .clientBrief h2,.clientBrief h3{break-after:avoid}
      }`);
    box.append(style,node('h3',tr('Client report','Klantrapport','Informe para el cliente')),prepare,controls);
    const format=n=>n.toLocaleString(['en','nl','es'][index],{maximumFractionDigits:2});
    const invalidate=()=>controls.replaceChildren();
    log.box.addEventListener('experimentschanged',invalidate);
    prepare.onclick=()=>{
      invalidate();
      const priorities=getPriorities(),results=log.results();
      const preview=node('div'),print=node('button',tr('Print or save as PDF','Afdrukken of opslaan als PDF','Imprimir o guardar en PDF'));
      print.type='button';
      print.className='printReport';
      preview.className='clientPreview clientBrief';
      const goal=node('input');
      goal.maxLength=180;
      goal.style.cssText='display:block;width:100%;box-sizing:border-box';
      const label=node('label',tr('Client goal or KPI','Klantdoel of KPI','Objetivo o KPI'));
      label.append(goal);
      controls.append(label,node('p',tr('Check the preview before printing. Choose up to three priorities. Only checked results appear.',
        'Controleer het voorbeeld voor je afdrukt. Kies maximaal drie prioriteiten. Alleen aangevinkte resultaten verschijnen.',
        'Revisa la vista previa. Selecciona hasta tres prioridades. Solo aparecen los resultados marcados.')));
      function choice(text,cls,checked){
        const wrap=node('label'),input=node('input');
        input.type='checkbox';
        input.className=cls;
        input.checked=checked;
        input.onchange=draw;
        wrap.append(input,text);
        controls.append(wrap);
        return input;
      }
      const selected=priorities.map((r,i)=>choice(criteria[r.id][index]+' · '+r.advice,'includePriority',i<3&&!r.observed));
      if(results.length)controls.append(node('h4',tr('Evaluated experiments','Geëvalueerde experimenten','Experimentos evaluados')));
      const included=results.map(x=>choice(x.change+' · '+x.end,'includeResult',false));
      controls.append(preview,print);
      goal.oninput=draw;
      function draw(){
        const experiments=results.filter((_,i)=>included[i].checked).sort((a,b)=>b.end.localeCompare(a.end));
        const completed=priorities.map(r=>experiments.some(x=>x.criterion===r.id && x.change.trim()===r.advice.trim() && ['1','3'].includes(x.decision)));
        selected.forEach((el,i)=>{if(completed[i])el.checked=false});
        const top=priorities.filter((_,i)=>selected[i].checked);
        selected.forEach((el,i)=>el.disabled=completed[i]||(!el.checked&&top.length>=3));
        const first=top[0];
        preview.replaceChildren();
        const head=node('div');
        head.className='clientBand';
        head.append(node('small','ContentScale  /  CRO     ·     '+new Date().toISOString().slice(0,10)),
          node('h2',tr('Conversion action plan','Conversieplan','Plan de conversión')),node('p',page.url));
        if(goal.value.trim())head.append(node('strong',goal.value.trim()));
        preview.append(head,node('h3',tr('Executive summary','Managementsamenvatting','Resumen ejecutivo')));
        const focus=page.partial?tr('The page sample was incomplete. Check the full page before prioritizing.',
          'Het paginafragment was onvolledig. Controleer eerst de hele pagina.',
          'La muestra era parcial. Revisa primero la página completa.'):
          first?tr('First test','Eerste test','Primera prueba')+' · '+first.advice:
          tr('Verify the conversion path before choosing a change.','Controleer de conversieroute voordat je een wijziging kiest.','Verifica el recorrido antes de elegir un cambio.');
        if(experiments.length){
          const last=experiments[0],r=comparePeriods(last);
          preview.append(node('p',tr('Latest comparison','Laatste vergelijking','Última comparación')+' · '+last.metric+
            ' · '+format(r.before)+'% → '+format(r.after)+'% · '+log.decisions[last.decision]));
        }
        preview.append(node('p',focus));
        if(top.length){
          preview.append(node('h3',tr('Priorities and proposed changes','Prioriteiten en verbeteracties','Prioridades y mejoras')));
          top.forEach((r,i)=>{
            const row=node('div');
            row.className='clientRow';
            const reason=r.linked?tr('Check the step with the largest form event gap.','Controleer de stap met het grootste verschil in formuliergebeurtenissen.','Verifica la mayor diferencia de eventos del formulario.'):
              r.observed?tr('Flagged in the manual review.','Aandachtspunt uit de handmatige beoordeling.','Señal de la revisión manual.'):
              !r.found?tr('Not detected in the HTML sample','Niet herkend in de HTML','No detectado en la muestra')+' · '+r.signal:
              tr('Test an alternative.','Onderzoek een alternatief.','Prueba una alternativa.');
            row.append(node('strong',String(i+1).padStart(2,'0')+'   '+criteria[r.id][index]),
              node('p',reason),node('p',r.advice),node('small',tr('Impact / evidence / effort','Impact / bewijskracht / inspanning','Impacto / evidencia / esfuerzo')+
                ' · '+[r.impact,r.confidence,r.effort].join(' / ')+tr(' on a scale of 1–3',' op een schaal van 1–3',' en una escala de 1–3')));
            preview.append(row);
          });
          preview.append(node('small',tr('The order reflects estimates, not a forecast of additional sales.',
            'De volgorde is gebaseerd op inschattingen. De extra verkoop is nog onbekend.',
            'El orden refleja estimaciones. Las ventas adicionales se desconocen.')));
        }
        preview.append(node('h3',tr('Experiment results','Experimentresultaten','Resultados de experimentos')));
        if(!experiments.length)preview.append(node('p',tr('No evaluated results included.','Geen geëvalueerde resultaten opgenomen.','No se incluyen resultados evaluados.')));
        for(const x of experiments){
          const r=comparePeriods(x),row=node('div');
          row.className='clientResult clientRow';
          const compare=format(r.before)+'% → '+format(r.after)+'%  ·  '+format(r.points)+tr(' percentage points',' procentpunt',' puntos porcentuales');
          row.append(node('strong',x.change),node('p',x.metric),node('p',compare),
            node('small',x.from+' – '+x.to+'  ·  '+x.baseGoals+' / '+x.before+'   →   '+x.start+' – '+x.end+'  ·  '+x.testGoals+' / '+x.after),
            node('p',tr('Decision','Besluit','Decisión')+' · '+log.decisions[x.decision]));
          if(r.unequal)row.append(node('small',tr('Periods differ in length.','Meetperiodes verschillen in lengte.','Periodos de distinta duración.')));
          preview.append(row);
        }
        if(experiments.length)preview.append(node('small',tr('Before and after rates alone cannot establish the cause. Check traffic mix and lead quality.',
          'Een verschil tussen voor- en nameting bewijst geen oorzaak. Controleer verkeersmix en leadkwaliteit.',
          'La diferencia no demuestra causalidad. Revisa la composición del tráfico y la calidad de los contactos.')));
        const plan=node('div');
        plan.className='clientPlan';
        const metrics=tr(
          ['qualified enquiries per visit','visits reaching the main action','completed requests per start','qualified leads per visit','attempts per form start','confirmations per attempt'],
          ['gekwalificeerde aanvragen per bezoek','bezoeken die de hoofdactie bereiken','voltooide aanvragen per start','gekwalificeerde leads per bezoek','verzendpogingen per formulierstart','bevestigingen per verzendpoging'],
          ['consultas cualificadas por visita','visitas que alcanzan la acción principal','solicitudes completadas por inicio','contactos cualificados por visita','intentos por inicio','confirmaciones por intento']);
        const metric=goal.value.trim()||(first?metrics[first.id]:tr('completed goals per visit','voltooide doelen per bezoek','objetivos por visita'));
        const phases=[
          [30,tr('Baseline','Nulmeting','Referencia'),tr('Check tracking and record the baseline for','Controleer de meting en bepaal de uitgangswaarde voor','Verifica la medición y registra la referencia de')+' '+metric+'.'],
          [60,tr('Test','Test','Prueba'),first?tr('Compare the current version with one change to','Vergelijk de huidige versie met één wijziging voor','Compara la versión actual con un cambio en')+' '+criteria[first.id][index]+'.':
          tr('Choose one change after verifying the page.','Kies één wijziging na de paginacontrole.','Elige un cambio tras verificar la página.')],
          [90,tr('Decision','Besluit','Decisión'),tr('Compare equivalent periods. Keep or revise the change after checking lead quality.',
            'Vergelijk gelijkwaardige periodes. Controleer leadkwaliteit en behoud of herzie de wijziging.',
            'Compara periodos equivalentes. Verifica la calidad y mantén o revisa el cambio.')]];
        for(const [day,name,task] of phases){
          const phase=node('div');
          phase.className='clientPhase';
          phase.append(node('strong',tr('Day','Dag','Día')+' '+day+' · '+name),node('p',task));
          plan.append(phase);
        }
        const timeline=node('div');
        timeline.style.breakInside='avoid';
        timeline.append(node('h3',tr('Next 90 days','De komende 90 dagen','Próximos 90 días')),plan);
        preview.append(timeline);
      }
      print.onclick=()=>{
        if(document.body.classList.contains('croPrinting'))return;
        const copy=preview.cloneNode(true);
        copy.className='clientBrief croClientPrint';
        copy.lang=['en','nl','es'][index];
        document.body.append(copy);
        document.body.classList.add('croPrinting');
        function cleanup(){
          document.body.classList.remove('croPrinting');
          copy.remove();
          window.removeEventListener('afterprint',cleanup);
        }
        window.addEventListener('afterprint',cleanup);
        try{window.print()}catch{cleanup()}
      };
      draw();
    };
    return {box,invalidate};
  }
  function matrix(p,index,tr,checks,rows){
    const log=experiments(p,index,tr);
    let current=[];
    const builder=clientBuilder(p,index,tr,log,()=>current);
    const box=node('section'),list=node('div'),summary=node('p'),period=node('select');
    box.className='croMatrix';
    box.style.cssText='min-width:0;overflow-wrap:anywhere;padding:12px;background:#f0f7f6;color:#133747';
    summary.setAttribute('role','status');
    const manual=node('input'),use=node('input'),evidence=node('p'),scope=node('label');
    manual.type=use.type='checkbox';
    for(const el of [manual,use])el.style.cssText='width:auto;display:inline;margin-right:6px';
    const consent=node('label');
    consent.append(manual,tr('Apply the manual review to this page. Scores of 8+ defer tests unless flagged by the funnel.','Gebruik de handmatige review voor deze pagina. Bij 8 of hoger vervalt de test, behalve bij een funnelsignaal.','Aplicar la evaluación manual. Con 8 o más se omite la prueba salvo señal del embudo.'));
    scope.append(use,tr('This site funnel applies to this page','Deze websitefunnel geldt voor deze pagina','Este embudo corresponde a esta página'));
    scope.hidden=true;
    period.add(new Option(tr('Add form data','Formulierdata toevoegen','Añadir datos del formulario'),''));
    for(const n of [7,30,90])period.add(new Option(n+tr(' days',' dagen',' días')+' · UTC',String(n)));
    period.setAttribute('aria-label',period.options[0].text);
    const levels=tr(['Low','Medium','High'],['Laag','Middel','Hoog'],['Bajo','Medio','Alto']);
    const impactLabel=tr('Impact','Impact','Impacto');
    const effortLabel=tr('Effort','Inspanning','Esfuerzo');
    const proof=tr('Evidence','Bewijskracht','Evidencia');
    box.append(node('h3',tr('Test priorities','Testprioriteiten','Prioridades de prueba')),
      node('p',tr('Impact × evidence ÷ effort. Each scale runs from 1 to 3. Manual evidence and a matching funnel step each add one evidence point. AI only suggests variants. Estimates reset on page or language change.',
      'Impact × bewijskracht ÷ inspanning. Elke schaal loopt van 1 tot 3. Een onderbouwde review en een passende funnelstap geven elk één extra bewijspunt. AI levert alleen varianten. Schattingen vervallen bij wisselen van pagina of taal.',
      'Impacto × evidencia ÷ esfuerzo. Escalas de 1 a 3. La evaluación documentada y el paso relevante suman un punto de evidencia cada uno. La IA solo propone variantes. Los ajustes se reinician al cambiar página o idioma.')),
      consent,node('p'),period,evidence,scope,summary,list);
    let gap=null,drafts=[],version=0;
    const overrides={};
    function render(){
      const ranked=rankTests({checks,rows,drafts,overrides,manual:manual.checked,gap:use.checked?gap:null,partial:p.partial});
      current=ranked;
      builder.invalidate();
      for(const item of ranked){
        if(!item.linked || (item.observed && rows[item.id].action.trim()))continue;
        item.advice=item.id===4?
          tr('Check mobile validation and compare attempts per form start after simplifying one field.',
            'Controleer validatiefouten op mobiel. Vereenvoudig één veld en vergelijk verzendpogingen per formulierstart.',
            'Revisa la validación móvil. Simplifica un campo y compara intentos por inicio.'):
          tr('Send a test enquiry and check delivery and tracking before changing the confirmation text.',
            'Verstuur een proefaanvraag en controleer de aflevering en meting voordat je de bevestigingstekst wijzigt.',
            'Envía una consulta de prueba y comprueba la entrega y la medición antes de cambiar la confirmación.');
      }
      list.replaceChildren();
      summary.textContent=p.partial?tr('Verify the full page first.','Controleer eerst de volledige pagina.','Revisa primero la página completa.'):
        ranked.length?tr('Test first','Test eerst','Probar primero')+' · '+ranked[0].advice:
        tr('No open test candidates.','Geen open testvoorstellen.','No hay pruebas pendientes.');
      ranked.forEach((r,i)=>{
        const card=node('div'),name=criteria[r.id][index];
        card.style.cssText='background:white;padding:12px;margin:8px 0;border-left:4px solid '+(i?'#b6ccca':'#007563');
        card.append(node('strong',(i+1)+'. '+name+' · '+Number(r.priority.toFixed(2))),node('p',r.advice));
        const sources=[proof+' '+r.confidence+'/3'];
        if(r.observed)sources.push('CLOSER '+rows[r.id].score+'/10 · '+rows[r.id].evidence);
        if(r.linked)sources.push('Contact Form 7');
        if(!r.found)sources.push(tr('Check','Controleer','Revisar')+' · '+r.signal);
        card.append(node('p',sources.join(' · ')));
        for(const variant of r.variants)card.append(node('p','AI · '+variant.draft+' — '+variant.verify));
        for(const [k,label] of [['impact',impactLabel],['effort',effortLabel]]){
          const wrap=node('label',label+' '),control=node('select');
          control.setAttribute('aria-label',name+' '+label);
          control.style.cssText='width:auto;max-width:100%;margin:4px 8px 4px 0';
          levels.forEach((v,j)=>control.add(new Option((j+1)+' · '+v,j+1)));
          control.value=String(r[k]);
          control.dataset.choice=k+r.id;
          control.onchange=()=>{
            (overrides[r.id]??={})[k]=Number(control.value);
            render();
            list.querySelector('[data-choice="'+k+r.id+'"]').focus();
          };
          wrap.append(control);
          card.append(wrap);
        }
        const plan=(title,change)=>{
          const b=node('button',title);
          b.type='button';
          b.className='planExperiment';
          b.style.cssText='display:block;max-width:100%;white-space:normal;margin:8px 0';
          b.onclick=()=>log.plan(r,change);
          card.append(b);
        };
        plan(tr('Plan experiment','Experiment plannen','Planificar experimento'),r.advice);
        r.variants.forEach((v,j)=>plan(tr('Test AI variant','AI-variant testen','Probar variante IA')+' '+(j+1),v.draft));
        list.append(card);
      });
    }
    period.onchange=async()=>{
      const current=++version;
      gap=null;use.checked=false;scope.hidden=true;evidence.textContent='';
      render();
      if(!period.value)return;
      evidence.textContent=tr('Loading…','Laden…','Cargando…');
      try{
        const response=await fetch('/api/owner/cro-priority',{method:'POST',headers:{'Content-Type':'application/json','X-CS-Profile':'1'},
          body:JSON.stringify({site:new URL(p.url).hostname,days:Number(period.value)})});
        if(!response.ok)throw Error();
        const data=await response.json();
        if(current!==version)return;
        if(data.state!=='ok'){
          evidence.textContent=data.state==='invalid'?tr('Verify tracking first.','Controleer eerst de meting.','Verifica la medición.'):tr('No usable data.','Geen bruikbare gegevens.','Sin datos utilizables.');
          return;
        }
        const [a,b,c]=data.counts;
        evidence.textContent=tr('Site events · starts → attempts → confirmations','Website-events · starts → pogingen → bevestigingen','Eventos del sitio · inicios → intentos → confirmaciones')+' · '+data.counts.join(' → ');
        if(a>c){
          gap=a-b>b-c?4:5;
          scope.hidden=false;
          evidence.textContent+=' · '+criteria[gap][index]+' · '+tr('Check tracking before attributing a cause.','Controleer de meting voordat je een oorzaak aanwijst.','Verifica la medición antes de atribuir causas.');
        }
      }catch{if(current===version)evidence.textContent=tr('Data unavailable.','Gegevens niet beschikbaar.','Datos no disponibles.')}
    };
    manual.onchange=use.onchange=render;
    render();
    return {box,log:log.box,sync:log.sync,builder:builder.box,refresh:()=>{if(manual.checked)render()},setDrafts:items=>{drafts=items;render()}};
  }
  function copyReview(page,index,tr,setDrafts){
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
        el.oninput=()=>{output.replaceChildren();setDrafts([]);status.textContent=''};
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
        output.replaceChildren();setDrafts([]);
        status.textContent=tr('Reviewing…','Analyseren…','Analizando…');
        try{
          const {suggestions}=await post('cro-copy',{...input,review:true,lang:['EN','NL','ES'][index]});
          setDrafts(suggestions);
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
  function landing(pages,index,rows){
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
      panel.refresh=null;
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
      const priorities=matrix(p,index,tr,checks,rows);
      panel.refresh=priorities.refresh;
      body.append(node('p',tr('Compare completed goals per eligible visit and check lead quality.',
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
      body.append(copyReview(p,index,tr,priorities.setDrafts),priorities.box,priorities.log,priorities.sync,priorities.builder);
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
    let panel;
    function update(changed){
      if(changed){
        owner.closer=rows;
        panel?.refresh?.();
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
      panel=landing(owner.pages,index,rows);
      wrapper.append(panel,el);
      return {el:wrapper,report};
    }
    return {el,report};
  }
  return {valid,create,rankTests,comparePeriods};
})();
if(typeof module!=='undefined')module.exports=croCloser;
