function funnelCalculator(practice,site=''){
  const box=document.createElement('div');
  box.id='fcBox';
  const templates={
    Quick:['Product page','Add to cart','Purchase'],
    'E-commerce':['Product page','Add to cart','Checkout started','Payment started','Purchase'],
    'Lead generation':['Landing page','Contact page','Form started','Enquiry received','Qualified lead'],
    SaaS:['Landing page','Sign-up started','Account created','Activation','Trial started','Paid subscription'],
    ContentScale:['Website visitors','Quick Scan opened','Scan started','Scan completed','Results viewed','Contact initiated','Qualified lead','Paying customer'],
    Custom:['Start','Goal']
  };
  const metrics=['Drop-offs','Conversion %','Drop-off %'];
  box.innerHTML='<h2>Funnel calculator</h2><p>Manual counts only. Follow the same group through the steps in order. Count each person once per stage. Enter zero only for a measured zero. Remove unmeasured stages. Entries stay on this page until you leave.</p>'+
    '<label>Funnel template <select id="fcTemplate"></select></label>'+
    '<label class="fcToggle"><input type="checkbox" id="fcCompare"> Compare conversion rates with a previous period</label>'+
    '<p id="fcHelp" hidden>Use comparable periods with identical step definitions. Absolute change is measured in percentage points (pp). Relative change divides that difference by the previous rate.</p>'+
    '<div id="fcSteps"></div><button type="button" id="fcAdd">+ Add step</button>'+
    (practice?'<p>Enter any answers you know. Use numbers or formulas like 30:50x100 or 50-30. Round percentages to two decimals if needed.</p>':'')+
    '<div id="fcGrid"></div>'+
    (practice?'<button type="button" id="fcCheck">Check filled answers</button> ':'')+
    '<button type="button" id="fcShow">'+(practice?'Show all calculations':'Calculate')+'</button> <button type="button" id="fcReset">Clear counts</button>'+
    '<p id="fcMessage" role="status"></p><div id="fcAdvice"></div><div id="fcWork"></div>';
  const get=id=>box.querySelector('#fc'+id);
  const template=get('Template'),compare=get('Compare'),steps=get('Steps'),grid=get('Grid');
  for(const [key,names] of Object.entries(templates))template.add(new Option(key+' · '+names.length+' steps',key));
  template.value=!practice&&/(^|\.)contentscale\.site$/.test(site)?'ContentScale':'Quick';
  const drafts=new Map(),comparisons=new Set();
  let rows,results,stages,pairs;
  function newRow(name,count=''){
    const row=document.createElement('div');
    row.className='fcStage';
    row.innerHTML='<label><span></span><input class="fcName" maxlength="70" autocomplete="off"></label>'+
      '<label>Visitors<input class="fcCount" inputmode="numeric" maxlength="20" autocomplete="off"></label>'+
      '<label>Previous<input class="fcPrevious" inputmode="numeric" maxlength="20" autocomplete="off"></label>'+
      '<button type="button">Remove</button>';
    row.querySelector('.fcName').value=name;
    row.querySelector('.fcCount').value=count;
    row.querySelector('button').onclick=()=>{
      rows.splice(rows.indexOf(row),1);
      render();
    };
    return row;
  }
  function labelRows(){
    const names=rows.map((row,i)=>row.querySelector('.fcName').value.trim()||'Step '+(i+1));
    stages=pairs.map(([a,b],i)=>i===rows.length-1?'Overall':names[a]+' → '+names[b]);
    stages.forEach((title,i)=>{
      grid.children[i].querySelector('strong').textContent=title;
      if(practice)metrics.forEach((metric,c)=>get('Cell'+(3*i+c)).setAttribute('aria-label',title+' '+metric));
    });
  }
  function render(){
    steps.replaceChildren(...rows);
    rows.forEach((row,i)=>{
      row.querySelector('span').textContent='Step '+(i+1);
      row.querySelector('.fcCount').id='fc'+(['Start','Cart','Buy'][i]||'Visitor'+i);
      row.querySelector('button').disabled=rows.length===2;
      row.querySelector('button').setAttribute('aria-label','Remove step '+(i+1));
    });
    pairs=rows.slice(1).map((_,i)=>[i,i+1]);
    pairs.push([0,rows.length-1]);
    grid.innerHTML=pairs.map((_,r)=>'<div><strong></strong><div class="fcRow">'+metrics.map((metric,c)=>
      '<label>'+metric+(practice?'<input maxlength="48" id="fcCell'+(3*r+c)+'" autocomplete="off">':'')+'<output></output></label>').join('')+'</div><small></small></div>').join('');
    results=[...grid.querySelectorAll('output')];
    labelRows();
    toggle();
  }
  function toggle(){
    get('Help').hidden=!compare.checked;
    steps.classList.toggle('withPrevious',compare.checked);
    for(const row of rows)row.querySelector('.fcPrevious').parentElement.hidden=!compare.checked;
    clear();
  }
  template.onchange=()=>{
    if(!drafts.has(template.value))drafts.set(template.value,templates[template.value].map((name,i)=>
      newRow(name,practice&&template.value==='Quick'?[25000,10000,2000][i]:'')));
    rows=drafts.get(template.value);
    compare.checked=comparisons.has(template.value);
    render();
  };
  compare.onchange=()=>{
    if(compare.checked)comparisons.add(template.value);
    else comparisons.delete(template.value);
    toggle();
  };
  get('Add').onclick=()=>{
    rows.push(newRow('Step '+(rows.length+1)));
    render();
    rows.at(-1).querySelector('input').select();
  };
  const fmt=n=>n.toLocaleString('en-US',{maximumFractionDigits:2});
  function integer(s){
    if(!/^(?:\d+|\d{1,3}([.,])\d{3}(?:\1\d{3})*)$/.test(s))return NaN;
    const n=Number(s.replace(/[.,]/g,''));
    return Number.isSafeInteger(n)?n:NaN;
  }
  function answer(s,rate){
    const t=s.replace(/\s/g,'');
    const ratio=t.match(/^([\d.,]+)[:/÷]([\d.,]+)[xX*×]100%?$/);
    if(rate&&ratio)return integer(ratio[1])/integer(ratio[2])*100;
    const difference=t.match(/^([\d.,]+)[−-]([\d.,]+)$/);
    if(!rate&&difference)return integer(difference[1])-integer(difference[2]);
    if(!rate)return integer(t);
    return /^\d+([.,]\d+)?%?$/.test(t)?Number(t.replace(',','.').replace('%','')):NaN;
  }
  function clear(){
    for(const out of results){out.textContent='';out.className=''}
    for(const small of grid.querySelectorAll('small'))small.textContent='';
    get('Message').textContent='';
    get('Advice').replaceChildren();
    get('Work').replaceChildren();
  }
  box.oninput=e=>{
    if(e.target.classList.contains('fcName'))labelRows();
    clear();
  };
  get('Reset').onclick=()=>{
    for(const input of box.querySelectorAll('input:not(.fcName):not([type=checkbox])'))input.value='';
    clear();
  };
  function signed(n){
    return (fmt(Math.abs(n))==='0'?'':n>0?'+':'−')+fmt(Math.abs(n));
  }
  function change(r,old,current){
    const target=grid.children[r].querySelector('small');
    if(old===null||current===null){
      target.textContent='Change unavailable. A period has no starting visitors.';return;
    }
    const delta=current-old;
    target.textContent='Previous conversion '+fmt(old)+'% · Absolute change '+signed(delta)+' pp · Relative change '+
      (old===0?'N/A (zero baseline)':signed(delta/old*100)+'%');
  }
  function investigate(counts){
    let worst=0;
    for(let i=1;i<counts.length-1;i++){
      if(counts[i]&&counts[i+1]/counts[i]<counts[worst+1]/counts[worst])worst=i;
    }
    if(counts[worst]===counts[worst+1])return;
    const stage=stages[worst];
    const checks=[
      [/scan completed|results viewed/i,'Check scan errors, processing times and whether the results screen loads on mobile.'],
      [/scan/i,'Check URL validation, the scan button and whether visitors know what the scan provides.'],
      [/cart.*checkout|payment|purchase|paying|paid subscription/i,'Test checkout on mobile and desktop. Check unexpected costs, required registration and payment failures.'],
      [/cart/i,'Check product availability, delivery information and the visibility of the add-to-cart button.'],
      [/qualified|enquiry|contact|form/i,'Test the contact form and compare submitted enquiries with CRM records and qualification rules.'],
      [/trial|sign-up|activation|account/i,'Check sign-up errors, verification emails and onboarding requirements.']
    ];
    const hint=checks.find(([pattern])=>pattern.test(stage))?.[1]||'Walk through the next action on mobile and desktop. Look for missing instructions or errors.';
    const title=document.createElement('h3'),body=document.createElement('p');
    title.textContent='Highest observed drop-off rate · '+stage;
    body.textContent='First verify tracking against source records. '+hint+' These are hypotheses. Check sample size and business impact before prioritising changes.';
    get('Advice').append(title,body);
  }
  function run(check){
    clear();
    const msg=get('Message');
    const read=cls=>rows.map(row=>integer(row.querySelector(cls).value.trim()));
    const counts=read('.fcCount'),previous=compare.checked?read('.fcPrevious'):null;
    if(rows.some(row=>!row.querySelector('.fcName').value.trim())){
      msg.textContent='Name every stage.';return;
    }
    for(const list of [counts,previous].filter(Boolean)){
      const period=list===counts?'Current':'Previous';
      if(!list.every(Number.isFinite)){
        msg.textContent=period+' period needs a whole visitor count of zero or more for every step.';return;
      }
      if(list.some((n,i)=>i&&n>list[i-1])){
        msg.textContent=period+' period — each stage cannot exceed the previous stage. Check your visitor counts.';return;
      }
    }
    if(!check)investigate(counts);
    let filled=0,right=0;
    pairs.forEach(([from,to],r)=>{
      const a=counts[from],b=counts[to];
      if(!check&&previous)change(r,previous[from]?previous[to]/previous[from]*100:null,a?b/a*100:null);
      const lost=a-b;
      const values=[lost,a?b/a*100:null,a?lost/a*100:null];
      const formulas=[fmt(a)+' − '+fmt(b),fmt(b)+' ÷ '+fmt(a)+' × 100',fmt(lost)+' ÷ '+fmt(a)+' × 100'];
      values.forEach((value,c)=>{
        const i=r*3+c,out=results[i];
        const raw=practice?get('Cell'+i).value.trim():'';
        if(check&&!raw)return;
        const shown=value===null?'N/A':fmt(value)+(c?'%':'');
        const detail=document.createElement('p');
        const prefix=stages[r]+' · '+metrics[c]+' — ';
        if(check){
          filled++;
          const n=answer(raw,c>0);
          const ok=value===null?/^n\/?a$/i.test(raw):c?Number.isFinite(n)&&fmt(n)===fmt(value):n===value;
          out.textContent=ok?'Correct':'Try again';
          out.className=ok?'fcGood':'fcBad';
          if(ok)right++;
        }else out.textContent=shown;
        detail.textContent=prefix+(value===null?'No visitors started this step, so the rate is undefined.':formulas[c]+' = '+shown);
        get('Work').append(detail);
      });
    });
    msg.textContent=check?(filled?right+' of '+filled+' filled answers correct.':'Enter at least one answer.'):'Step-by-step calculations';
  }
  if(practice)get('Check').onclick=()=>run(true);
  get('Show').onclick=()=>run(false);
  template.onchange();
  return box;
}
