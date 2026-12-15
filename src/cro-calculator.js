function funnelCalculator(practice){
  const box=document.createElement('div');
  box.id='fcBox';
  const stages=['Product → Cart','Cart → Purchase','Overall'];
  const metrics=['Drop-offs','Conversion %','Drop-off %'];
  box.innerHTML='<h2>Funnel calculator</h2><p>Use one group of visitors over the same period. Count each person once per stage, in order. Manual entries stay on this page.</p>'+
    '<div class="fcRow">'+['Product page','Add to cart','Purchase'].map((name,i)=>
      '<label>'+name+'<input autocomplete="off" inputmode="numeric" maxlength="20" id="fc'+['Start','Cart','Buy'][i]+'" value="'+(practice?[25000,10000,2000][i]:'')+'"></label>').join('')+'</div>'+
    (practice?'<p>Enter any answers you know. Use numbers or formulas like 30:50x100 or 50-30. Round percentages to two decimals if needed.</p>':'')+
    '<div id="fcGrid">'+stages.map((stage,r)=>'<div><strong>'+stage+'</strong><div class="fcRow">'+metrics.map((metric,c)=>
      '<label>'+metric+(practice?'<input maxlength="48" id="fcCell'+(3*r+c)+'" autocomplete="off" aria-label="'+stage+' '+metric+'">':'')+'<output></output></label>').join('')+'</div></div>').join('')+'</div>'+
    (practice?'<button type="button" id="fcCheck">Check filled answers</button> ':'')+
    '<button type="button" id="fcShow">'+(practice?'Show all calculations':'Calculate')+'</button> <button type="button" id="fcReset">Clear</button>'+
    '<p id="fcMessage" role="status"></p><div id="fcWork"></div>';
  const get=id=>box.querySelector('#fc'+id);
  const counts=[get('Start'),get('Cart'),get('Buy')];
  const results=[...get('Grid').querySelectorAll('output')];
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
    get('Message').textContent='';
    get('Work').replaceChildren();
  }
  box.oninput=clear;
  get('Reset').onclick=()=>{
    for(const input of box.querySelectorAll('input'))input.value=practice?input.defaultValue:'';
    clear();
  };
  function run(check){
    clear();
    const msg=get('Message');
    const [start,cart,buy]=counts.map(el=>integer(el.value.trim()));
    if(![start,cart,buy].every(Number.isFinite)){
      msg.textContent='Enter three whole visitor counts of zero or more.';return;
    }
    if(cart>start||buy>cart){
      msg.textContent='Each stage cannot exceed the previous stage. Check your visitor counts.';return;
    }
    let filled=0,right=0;
    [[start,cart],[cart,buy],[start,buy]].forEach(([a,b],r)=>{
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
    msg.textContent=check?(filled?right+' of '+filled+' filled answers correct.':'Enter at least one answer.'):'Calculations for all three rows';
  }
  if(practice)get('Check').onclick=()=>run(true);
  get('Show').onclick=()=>run(false);
  return box;
}
