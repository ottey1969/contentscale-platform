window.addEventListener('DOMContentLoaded',()=>{
  const $=id=>document.getElementById(id);
  const nav=document.querySelector('.csNav'),mode=nav.dataset.mode;
  const selector=$('csSite'),params=new URLSearchParams(location.search);
  const configured=new Set(Array.from(selector.options).slice(1).map(o=>o.value));
  const read=(key,def)=>{try{return JSON.parse(localStorage.getItem(key))??def}catch{return def}};
  const save=(key,value)=>{try{localStorage.setItem(key,JSON.stringify(value));return true}catch{return false}};
  const valid=host=>typeof host==='string' && host.length<=253 && /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(host);
  const saved=read('cro-domains',[]);
  const domains=Array.isArray(saved)?saved.filter(valid):[];
  for(const host of domains)if(!configured.has(host))selector.add(new Option(host+' · lokaal',host));
  const preferred=params.get('site')||read('cro-selected','contentscale.site');
  const site=mode==='practice'?'practice':mode==='audit'&&!params.get('site')?'contentscale.site':configured.has(preferred)||domains.includes(preferred)||preferred==='practice'?preferred:'contentscale.site';
  selector.value=site;
  const demo=site==='practice', local=!demo&&!configured.has(site);
  const home=host=>'/owner/cro/dashboard?site='+encodeURIComponent(host);

  const drill=i=>'/owner/cro/practice#step-'+i;
  const link=i=>demo?drill(i):i===0?'/owner/cro?site='+site:local?home(site)+'#step-'+i:'/owner/metrics?site='+site+'#step-'+i;
  selector.onchange=()=>{save('cro-selected',selector.value);location.assign(home(selector.value))};
  const dialog=$('csDialog'), form=dialog.querySelector('form');
  document.querySelectorAll('.csNew').forEach(b=>b.onclick=()=>dialog.showModal());
  form.querySelector('button').onclick=()=>dialog.close();
  form.onsubmit=e=>{
    e.preventDefault();
    const err=form.querySelector('[role=alert]');
    try{
      const value=form.querySelector('input').value.trim();
      const url=new URL(/^https?:\/\//i.test(value)?value:'https://'+value);
      if(!valid(url.hostname)||url.username||url.password||url.port||url.search||url.hash||url.protocol!=='https:')throw Error();
      const host=url.hostname;
      if(!configured.has(host)&&!save('cro-domains',[...new Set([...domains,host])])){
        err.textContent='Browseropslag is niet beschikbaar.';return;
      }
      save('cro-selected',host);
      location.assign(home(host));
    }catch{err.textContent='Gebruik een openbaar HTTPS-domein zonder parameters.'}
  };
  const menu=nav.querySelector('.csMenu');
  if(menu)menu.onclick=()=>menu.setAttribute('aria-expanded',String(nav.classList.toggle('expanded')));
  document.querySelectorAll('.csHome').forEach(a=>a.href=home(site));
  const reports=nav.querySelector('.csReports');
  if(reports)reports.href=demo?drill(0):link(0)+'#saved';
  const progress=read('cro-exercise-v1',{});
  const links=document.querySelectorAll('[data-step]');
  for(const a of links){
    const i=Number(a.dataset.step);
    a.href=link(i);
    if(demo&&progress[i]){a.classList.add('done');a.title='Oefening afgerond'}
  }
  if(mode==='dashboard'&&local){
    document.querySelector('.dashSub').textContent='Lokaal auditproject · gebruik de zeven stappen als werkblad. Meetgegevens vereisen een koppeling.';
  }
  function select(i){
    for(const a of links){
      a.classList.toggle('current',Number(a.dataset.step)===i);
      if(Number(a.dataset.step)===i&&$('csCrumb'))$('csCrumb').textContent=' / '+a.lastChild.textContent.trim();
    }
    nav.classList.remove('expanded');
    menu?.setAttribute('aria-expanded','false');
  }
  if(mode==='audit'){
    select(0);
    if(params.has('site')&&!demo&&!$('url').value)$('url').value='https://'+site+'/';
    const limit=$('limit'),run=$('run'),discover=$('discover');
    function choose(map){
      $('fastMode').setAttribute('aria-pressed',String(!map));
      $('mapMode').setAttribute('aria-pressed',String(map));
      run.hidden=limit.hidden=map;
      discover.hidden=!map;
    }
    $('fastMode').onclick=()=>choose(false);
    $('mapMode').onclick=()=>choose(true);
    choose(false);
    $('scan').addEventListener('submit',e=>{
      if(!run.hidden)return;
      e.preventDefault();e.stopImmediatePropagation();discover.click();
    },true);
    $('printTop').onclick=()=>$('pdf').click();
    $('allRoutes').onclick=()=>document.querySelectorAll('#report .sheet')[2]?.scrollIntoView();
    const refresh=()=>{
      const visible=!document.querySelector('main').hidden;
      $('printTop').disabled=!visible;
      if(!visible)return;
      $('shortAdvice').textContent=document.querySelector('#report .focus')?.textContent||'';
      const rows=document.querySelectorAll('#report .sheet')[2]?.querySelectorAll('tbody tr')||[];
      const preview=$('routeRows');
      preview.replaceChildren();
      for(const row of Array.from(rows).slice(0,3)){
        const tr=preview.insertRow();
        for(const td of Array.from(row.cells).slice(1)){
          const cell=tr.insertCell();
          cell.textContent=td.querySelector('span')?.textContent||td.textContent;
        }
      }
      $('previewDate').textContent=$('date').textContent;
      $('previewSite').textContent=$('title').textContent;
    };
    new MutationObserver(refresh).observe($('report'),{childList:true});
    new MutationObserver(refresh).observe(document.querySelector('main'),{attributes:true,attributeFilter:['hidden']});
    refresh();
    if(location.hash==='#saved')$('saved').open=true;
    window.addEventListener('hashchange',()=>{if(location.hash==='#saved')$('saved').open=true});
    return;
  }
  const lessons=[
    ['Quick Audit','Een potentiële klant stuurt alleen een websiteadres. Wat kun je nu al controleren?','De omzet per verkeersbron','Zichtbare actielinks en stappen naar contact','Het exacte aantal afhakers',1,'Een openbare audit laat mogelijke routes zien. Voor uitval heb je betrouwbare metingen nodig.'],
    ['Bedrijfsprofiel','Een installateur wil meer serieuze offerteaanvragen. Wat kies je als primaire conversie?','Een paginaweergave','Een klik op de offerteknop','Een ontvangen aanvraag die aan de afgesproken criteria voldoet',2,'Spreek vooraf met de klant af wat een gekwalificeerde aanvraag is.'],
    ['Meetkwaliteit','Je doet één testaanvraag. Het CRM toont één aanvraag en Analytics twee conversies. Wat doe je eerst?','Controleer dubbele tags en triggers met een herhaalbare test','Wijzig het formulier','Rapporteer twee leads',0,'Valideer het volledige traject van formulier tot bevestiging en CRM.'],
    ['Verkeer & intentie','Een gids trekt veel lezers en levert weinig offertes. Wat controleer je eerst?','Verwijder de gids','Vergelijk zoekvragen, kanalen en de vervolgstap naar de dienst','Verhoog het advertentiebudget',1,'Een informatieve zoekvraag kan een eerdere fase van de klantreis vertegenwoordigen.'],
    ['Conversiefunnel','Van 1.000 sessies met een productweergave bereiken er 200 de winkelwagen. Daarvan kopen er 60. Hoe groot is de uitval bij de eerste overgang?','20%','70%','80%',2,'800 van de 1.000 gaan niet verder. De volgende overgang verliest 140 van de 200, dus 70%.'],
    ['Bezoekersgedrag','Clarity toont herhaalde klikken op een afbeelding. Wat kun je hieruit afleiden?','Een mogelijke verwachting van interactie die je moet controleren','Alle bezoekers zijn gefrustreerd','De prijs is te hoog',0,'Controleer opnames, apparaten en de werking van de pagina voordat je een oorzaak noemt.'],
    ['Aanbevelingen','Op mobiel staat de offerteknop ver onder de tekst. Welke hypothese kun je toetsen?','Een nieuw design werkt altijd','Een eerder zichtbare knop verhoogt het aantal bevestigde aanvragen per mobiele sessie','Mobiele bezoekers willen nooit kopen',1,'Verander één element en spreek vooraf af hoe je succes en leadkwaliteit meet.'],
    ['Testen & bewijs','De conversieratio stijgt van 1,8% naar 2,5% tijdens een nieuwe campagne. Wat rapporteer je?','De wijziging verklaart de volledige stijging','Een gegarandeerde winst van 39%','Een stijging van 0,7 procentpunt met een nog onzekere oorzaak',2,'Controleer de verkeersmix en vergelijk zo mogelijk gelijktijdige testgroepen.']
  ];
  function display(){
    const i=Number(location.hash.match(/^#step-([0-7])$/)?.[1]||0);
    if(mode==='metrics'){
      if(!i)return;
      select(i);
      const el=$('step-'+i);
      if(i===2&&el)el.open=true;
      if(i===1&&$('intake'))$('intake').open=true;
      el?.scrollIntoView();
      return;
    }
    if(mode==='dashboard'){
      if(!local||!i)return;
      const section=document.createElement('section');
      section.id='localCase';
      section.innerHTML='<h2></h2><p></p><label>Je bevindingen<textarea rows="5"></textarea></label><p>Alleen opgeslagen in deze browser. Vermijd persoonsgegevens.</p><button>Bewaar notitie</button> <span role="status"></span>';
      section.querySelector('h2').textContent=site+' · '+lessons[i][0];
      section.querySelector('p').textContent=['','Wie wil je bereiken en welke actie telt?','Hoe controleer je de meting en dubbele gebeurtenissen?','Welke zoekvraag en landingspagina horen bij elkaar?','Welke stappen liggen tussen bezoek en bevestiging?','Welke klikpatronen wil je onderzoeken?','Welke hypothese test je eerst en waarom?','Hoe bepaal je of de aanpassing hielp?'][i];
      const key='cro-local-'+site+'-'+i;
      section.querySelector('textarea').value=read(key,'');
      section.querySelector('button').onclick=()=>{section.querySelector('[role=status]').textContent=save(key,section.querySelector('textarea').value)?'Opgeslagen':'Opslaan mislukt'};
      $('localCase')?.remove();document.body.append(section);section.scrollIntoView();return;
    }
    select(i);
    const [title,question,...choices]=lessons[i];
    const panel=$('practice');
    panel.innerHTML='<p>OEFENPROJECT · FICTIEVE VOORBEELDEN</p><h1></h1><section><h2></h2><form><div></div><p><button>Controleer antwoord</button></p></form><p role="status"></p><a hidden>Volgende stap →</a></section>';
    const count=document.createElement('p');
    count.className='lessonCount';
    const bar=document.createElement('progress');
    bar.max=lessons.length;
    bar.setAttribute('aria-label','Afgeronde oefeningen');
    panel.querySelector('section').before(count,bar);
    function updateProgress(){
      bar.value=lessons.filter((_,index)=>progress[index]).length;
      count.textContent=bar.value+' van '+bar.max+' oefeningen afgerond';
    }
    updateProgress();
    panel.querySelector('h1').textContent=title;
    panel.querySelector('h2').textContent=question;
    const form=panel.querySelector('form');
    choices.slice(0,3).forEach((answer,j)=>{
      const label=document.createElement('label');
      label.innerHTML='<input type="radio" name="answer" required value="'+j+'"> ';
      label.append(answer);form.querySelector('div').append(label);
    });
    form.onsubmit=e=>{
      e.preventDefault();
      const ok=Number(form.elements.answer.value)===choices[3];
      panel.querySelector('[role=status]').textContent=ok?'✓ Goed. '+choices[4]:'Probeer opnieuw. '+choices[4];
      const next=panel.querySelector('a');next.hidden=!ok;
      if(ok){
        progress[i]=true;save('cro-exercise-v1',progress);
        updateProgress();
        nav.querySelector('[data-step="'+i+'"]').classList.add('done');
        next.href=i<7?drill(i+1):home('practice');
        if(i===7)next.textContent='Terug naar dashboard →';
      }
    };
    window.scrollTo(0,0);
  }
  window.addEventListener('hashchange',display);
  display();
});
