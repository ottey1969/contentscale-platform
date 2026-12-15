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
    return {el,report};
  }
  return {valid,create};
})();
if(typeof module!=='undefined')module.exports=croCloser;
