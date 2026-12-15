function attachScenarios(calculator){
  const cases={
    'E-commerce':[
      {
        prompt:'Of 5,000 cart visitors, 100 are recorded as buyers. That is a 98% drop-off. What should you check first?',
        options:[
          ['Offer free shipping','Delivery costs could matter, but the figures do not show which fees people saw.'],
          ['Verify purchase tracking against confirmed orders','Incomplete purchase tracking can inflate measured abandonment.'],
          ['Redesign the checkout','A redesign would change several things before you know whether the counts are reliable.']
        ],correct:1,
        check:'Compare distinct buyers in the same period and eligible group. Check consent coverage and trace a test order by transaction ID to detect missing or duplicate events.',
        nl:'Controleer eerst of je dezelfde kopers telt. Eén koper kan meerdere bestellingen plaatsen. Ontbrekende metingen kunnen de uitval hoger laten lijken.'
      },{
        prompt:'The 98% drop-off is confirmed. Which investigation would help locate the problem?',
        options:[
          ['Compare traffic volume with last month','Traffic volume alone cannot locate the checkout step where people leave.'],
          ['Remove account creation','Registration is one possible barrier. Check whether visitors actually encounter it.'],
          ['Trace checkout on mobile and desktop','Following each step can reveal device issues, surprise fees and unavailable payment options.']
        ],correct:2,
        check:'Compare checkout starts, delivery choices, payment attempts and confirmations by device. Reproduce the largest loss in a test checkout.',
        nl:'Doorloop zelf de bestelling op mobiel en desktop. Noteer bij welke stap de uitval het grootst is en probeer het probleem te herhalen.'
      },{
        prompt:'Mobile visitors struggle to find the checkout button. Which test isolates that issue?',
        options:[
          ['Test a sticky checkout button on mobile','Keeping the same button visible targets the observed problem.'],
          ['Change the button and offer a discount','You could not separate the effect of visibility from the price change.'],
          ['Move the desktop button','That targets a different group from the visitors who struggled.']
        ],correct:0,
        check:'Randomly assign eligible mobile visitors to the original or sticky button. Compare purchases per visitor and check for accidental taps or obscured fields.',
        nl:'Verander alleen de zichtbaarheid van de knop. Meet aankopen per mobiele bezoeker en controleer of de knop geen velden bedekt.'
      },{
        prompt:'The original converted 100 of 5,000 visitors. The variant converted 150 of 5,000. What is the observed relative lift?',
        options:[
          ['1%','The difference is one percentage point. Relative lift also accounts for the starting rate.'],
          ['50%','The original rate was 2% and the new rate was 3%. The increase is half the original rate.'],
          ['33.33%','Dividing by the new rate uses the wrong baseline.']
        ],correct:1,
        check:'Absolute change = 3% − 2% = +1 percentage point. Relative change = (3 − 2) ÷ 2 × 100 = +50%. Assess uncertainty before recommending rollout.',
        nl:'Deel het verschil door het oude percentage. Eén procentpunt gedeeld door twee procent geeft een relatieve stijging van 50%.'
      }
    ],
    ContentScale:[
      {
        prompt:'A Quick Scan pilot shows 800 starts and 400 completions. How would you distinguish failed scans from missing measurements?',
        options:[
          ['Match scan IDs with server completion records','One ID per attempt helps identify completed jobs with no recorded completion event.'],
          ['Assume 400 people left the site','Attempts can include retries. A missing event alone cannot prove a departure.'],
          ['Rewrite the contact button','Visitors usually see that button later. It does not explain the gap in scan records.']
        ],correct:0,
        check:'Compare completed, failed and pending jobs after the same observation window. For a visitor funnel, deduplicate by eligible visitor before calculating rates.',
        nl:'Controleer per scan of deze is afgerond, mislukt of nog loopt. Eén persoon kan meerdere scans starten. Houd scans en bezoekers uit elkaar.'
      },{
        prompt:'Most scans finish, but few mobile visitors see the results. What would you investigate next?',
        options:[
          ['Buy more mobile traffic','Extra traffic leaves the existing gap unexplained.'],
          ['Ask for an email before the scan','An extra step could change who reaches the results and obscure the original issue.'],
          ['Test the transition from loading to results on mobile','A completed job can still leave a visitor looking at a loading screen.']
        ],correct:2,
        check:'Run a scan on a slow connection. Compare the completion time, the moment results appear and the result-view event. Check recovery after switching tabs.',
        nl:'Een afgeronde scan betekent nog niet dat de bezoeker het resultaat zag. Vergelijk de tijdstippen van afronding, weergave en meting.'
      },{
        prompt:'Visitors see the report but ask what to do next. Which experiment measures business value?',
        options:[
          ['Count clicks on a larger contact button only','Clicks show interest but cannot establish whether qualified enquiries increased.'],
          ['Test a clear next step and measure qualified leads per report viewer','This connects the reported confusion to a meaningful outcome.'],
          ['Optimise for more scans per person','Repeat scans may reflect confusion and do not establish lead quality.']
        ],correct:1,
        check:'Agree on qualification criteria. Compare the original report with one that offers a review of the top issue. Use the same follow-up window for both groups.',
        nl:'Spreek vooraf af wat een goede aanvraag is. Vergelijk per groep hoeveel resultaatlezers binnen dezelfde termijn een gekwalificeerde aanvraag doen.'
      }
    ],
    'Lead generation':[
      {
        prompt:'Form submissions rise, but the sales team receives fewer qualified enquiries. What should you check first?',
        options:[
          ['Shorten the form immediately','Fewer questions could also remove useful qualification information.'],
          ['Reconcile submissions with CRM outcomes by source','This can uncover duplicate events, lost submissions and changes in lead quality.'],
          ['Report success based on submissions','The sales goal concerns qualified enquiries, so volume alone is insufficient.']
        ],correct:1,
        check:'Trace a test enquiry into the CRM. Compare unique received and qualified enquiries by channel with a consistent qualification window.',
        nl:'Volg een testaanvraag tot in het CRM. Controleer of aanvragen aankomen, dubbel worden geteld en aan de afgesproken voorwaarden voldoen.'
      },{
        prompt:'The CRM is reliable. Most unqualified leads come from searches for free templates. The business sells consulting. What would you test?',
        options:[
          ['Clarify the paid service and who it suits before the form','This addresses the mismatch between search intent and the offer.'],
          ['Make the form button brighter','Visibility does not clarify what the service costs or includes.'],
          ['Remove the whole landing page','The page may still bring valuable leads from other searches.']
        ],correct:0,
        check:'Compare qualified enquiries per eligible landing-page visitor and monitor total qualified leads. Keep the traffic mix comparable.',
        nl:'Onderzoek of de verwachting bij de zoekopdracht aansluit op het aanbod. Kijk naar gekwalificeerde aanvragen per bezoeker én het totale aantal.'
      }
    ],
    SaaS:[
      {
        prompt:'Many users create an account but few complete their first project. Where would you look first after validating tracking?',
        options:[
          ['Change subscription prices','No evidence yet links the loss to pricing.'],
          ['Increase sign-up traffic','More sign-ups will not identify where new users get stuck.'],
          ['Break onboarding into steps and inspect the largest loss','A step-by-step view can point to verification issues or confusing setup tasks.']
        ],correct:2,
        check:'Compare email verification, setup and first-project completion within seven days of sign-up. Only include cohorts that have had seven full days.',
        nl:'Geef iedere groep evenveel tijd om een eerste project af te ronden. Controleer waar nieuwe gebruikers vastlopen.'
      },{
        prompt:'After an onboarding change, seven-day activation falls from 8% to 6%. Which signed relative change should you report?',
        options:[
          ['−25%','The two-point loss is one quarter of the original rate.'],
          ['−2%','The absolute loss is two percentage points. Relative change uses the original rate.'],
          ['+25%','The magnitude is right but the minus sign is missing.']
        ],correct:0,
        check:'(6 − 8) ÷ 8 × 100 = −25%. Compare acquisition mix and concurrent groups before attributing the decline to onboarding.',
        nl:'Nieuw min oud geeft −2 procentpunten. Deel door de oorspronkelijke 8 en vermenigvuldig met 100. De relatieve verandering is −25%.'
      }
    ]
  };
  const panel=document.createElement('section');
  panel.id='caseStudy';
  panel.innerHTML='<h2>Guided investigation</h2><p>Fictional practice data · Separate from your calculator entries</p>'+
    '<label>Practice case <select id="caseTopic"></select></label><p id="caseCount"></p>'+
    '<h3 tabindex="-1" id="casePrompt"></h3><div id="caseOptions"></div>'+
    '<div id="caseFeedback" role="status"></div><button id="caseNext" type="button" hidden>Next question →</button>';
  calculator.after(panel);
  const get=id=>panel.querySelector('#case'+id);
  const topic=get('Topic'),next=get('Next'),feedback=get('Feedback');
  for(const name of Object.keys(cases))topic.add(new Option(name,name));
  let index=0;
  function show(){
    const list=cases[topic.value],item=list[index];
    get('Count').textContent='Question '+(index+1)+' of '+list.length;
    get('Prompt').textContent=item.prompt;
    get('Options').replaceChildren();
    feedback.replaceChildren();
    next.hidden=true;
    next.textContent=index===list.length-1?'Restart case':'Next question →';
    item.options.forEach(([label],i)=>{
      const button=document.createElement('button');
      button.type='button';
      button.dataset.choice=i;
      button.textContent='ABC'[i]+'. '+label;
      button.onclick=()=>{
        const correct=i===item.correct;
        feedback.innerHTML='<strong></strong><ol type="A"></ol><h4>What to check</h4><p></p><details lang="nl"><summary>Nederlandse uitleg</summary><p></p></details>';
        feedback.querySelector('strong').textContent=correct?'Correct.':'Review the reasoning and try again.';
        item.options.forEach(([,why],j)=>{
          const li=document.createElement('li');
          li.textContent=(i===j?'Your choice · ':'')+(j===item.correct?'Best answer · ':'')+why;
          feedback.querySelector('ol').append(li);
        });
        feedback.querySelector('p').textContent=item.check;
        feedback.querySelector('details p').textContent=item.nl;
        next.hidden=!correct;
        feedback.scrollIntoView({block:'nearest'});
      };
      get('Options').append(button);
    });
  }
  next.onclick=()=>{
    index=(index+1)%cases[topic.value].length;
    show();
    get('Prompt').focus();
  };
  topic.onchange=()=>{index=0;show()};
  const template=calculator.querySelector('#fcTemplate');
  function sync(){
    topic.value=Object.hasOwn(cases,template.value)?template.value:'E-commerce';
    topic.onchange();
  }
  template.addEventListener('change',sync);
  sync();
  return panel;
}
