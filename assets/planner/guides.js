import {nutritionText as _mgText, nutritionMessage as _mgFormat} from './nutrition/locale.js';
import {e,p,button} from './ui.js';
import {guideText,guideProgress,latestGuideProgress,guidePlacement} from './guide-model.js';
import {GUIDE_TOPICS,INTRO_STEPS,findGuideTopic,searchGuideTopics} from './guide-topics.js';
import {createGuidePractice} from './guide-practice.js';
import {createGuideWorkspace} from './guide-workspace.js';
import {guideInstruction,guideTopicTitle} from './guide-locale.js';
import {GUIDE_TIMING,readingDuration,headingMotion} from './guide-motion.js';

export function createAppGuides({root,getData,api,navigate,getView=()=>'',beforeStart=async()=>{}}){
 let workspace=null,practice=null,steps=[],index=0,topic=null,layer=null,card=null,text=null,hint=null,outline=null,observer=null,frame=0,scrollPending=false,changing=false,paused=false,token=0,area=null,welcome=null,finishDialog=null,shade=.32,saveQueue=Promise.resolve(),unsubscribe=null,returnFocus=null,fullHeight=0;
 const ownedDialogs=new Set();let baselineDialogs=new Set(),realId=null,oldHidden=false,oldInert=false,lastTarget=null;
 let dimmer=null,settling=false,helpEnabled=false,consumeClick=false,mealSettled=false,missing=false,missingTimer=null,resizeObserver=null,observedTarget=null,focusKey=null,placementKey=null,headerAnimations=[],finished=false,cueActive=false,secondaryOutlines=[],swipeCue=null,outlineBox=null,outlineMotion=null;
 const stepTimers=new Set();
 function clearCues(){for(const timer of stepTimers)clearTimeout(timer);stepTimers.clear();cueActive=false;}
 function cueAfter(delay,callback){const generation=token,timer=setTimeout(()=>{stepTimers.delete(timer);if(workspace&&!paused&&generation===token)callback();},delay);stepTimers.add(timer);}
 function startCues(){const step=steps[index];if(step?.cue)cueAfter(readingDuration(guideInstruction(language(),step.cueAfter||step.text)),()=>{cueActive=true;schedule();});}
 const reduced=()=>window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
 const entrance=node=>{if(!reduced())node.animate?.([{opacity:0,transform:'translateY(7px)'},{opacity:1,transform:'translateY(0)'}],{duration:280,easing:'ease-out'});};
 const language=()=>getData()?.profile.preferences.language||'en',t=key=>guideText(language(),key);
 const cacheKey=()=>getData()?.profile.clientId?'mg-app-guide:'+getData().profile.clientId:null;
 const read=()=>{let cached;try{cached=JSON.parse(localStorage.getItem(cacheKey())||'null');}catch{}return latestGuideProgress(getData()?.profile.preferences.appGuide,cached);};
 function persist(value){
  const clientId=getData()?.profile.clientId;if(!clientId)return;
  value=guideProgress({...value,updatedAt:Date.now()});try{localStorage.setItem(cacheKey(),JSON.stringify(value));}catch{}
  getData().profile.preferences.appGuide=value;
  saveQueue=saveQueue.catch(()=>{}).then(async()=>{
   if(getData()?.profile.clientId!==clientId)return;
   for(let attempt=0;attempt<2;attempt++)try{
    const profile=getData().profile,result=await api('profile',{...profile,preferences:{...profile.preferences,appGuide:value}});
    if(getData()?.profile.clientId===clientId){const newer=getData().profile.preferences.appGuide;getData().profile=result;getData().profile.preferences.appGuide=latestGuideProgress(result.preferences.appGuide,newer);}return;
   }catch(error){if(attempt||error.code!=='planner_conflict')return;try{const next=await api('bootstrap');if(getData()?.profile.clientId!==clientId)return;getData().profile=next.profile;}catch{return;}}
  });return saveQueue;
 }
 function dialog(className){const node=e('dialog',{class:'planner '+className});document.body.append(node);return node;}
 function showWelcome(){
  if(!getData()?.profile.clientId||getData().departure||read().status!=='new'||welcome?.open||workspace)return;
  returnFocus=document.activeElement;welcome=dialog('app-guide-welcome');welcome.setAttribute('aria-labelledby','guide-welcome-title');
  const content=e('div',{class:'guide-welcome-copy'},e('h1',{id:'guide-welcome-title'},t('welcome').replace('{name}',String(getData().profile.name||'').trim().split(/\s+/)[0]||'there')),p(t('trust')),e('button',{type:'button',class:'app-guide-begin',onclick:async event=>{event.currentTarget.disabled=true;await explainWelcome(content);}},t('begin')));
  welcome.append(e('span',{class:'guide-brand','aria-hidden':'true'}),content,e('a',{class:'guide-feedback',href:'https://wa.me/4915204380224',target:'_blank',rel:'noopener noreferrer'},t('feedback')));
  welcome.addEventListener('cancel',event=>{event.preventDefault();if(welcome.classList.contains('is-explaining')){persist({status:'skipped'});closeWelcome();}});
  welcome.showModal();content.querySelector('.app-guide-begin').focus({preventScroll:true});
 }
 async function explainWelcome(content){
  const node=welcome;
  if(!reduced()&&content.animate)await content.animate([{opacity:1},{opacity:0}],{duration:230,fill:'forwards'}).finished;
  if(welcome!==node)return;content.getAnimations?.().forEach(animation=>animation.cancel());node.classList.add('is-explaining');node.querySelector('.guide-feedback').hidden=true;
  const skip=()=>{persist({status:'skipped'});closeWelcome();};node.append(e('button',{type:'button',class:'guide-welcome-skip',onclick:skip},t('skip')));
  const row=(title,copy)=>e('div',{class:'guide-explain-row'},e('strong',{},t(title)),e('span',{},t(copy)));
  content.replaceChildren(e('span',{class:'guide-explain-eyebrow'},t('howEyebrow')),e('h1',{id:'guide-welcome-title'},t('howTitle')),e('div',{class:'guide-explain-rows'},row('howTapTitle','howTap'),row('howTryTitle','howTry'),row('howExploreTitle','howExplore')),p(t('howNote'),'guide-explain-note'),e('button',{type:'button',class:'guide-explain-start',onclick:begin},t('howStart')));
  node.onclick=event=>{if(!event.target.closest('.guide-welcome-skip,.guide-explain-start,[data-guide-review]'))void begin();};entrance(content);content.querySelector('.guide-explain-start').focus({preventScroll:true});
  async function begin(){if(welcome!==node)return;closeWelcome();try{await start('intro');}catch(error){stop();showFailure(error);}}
 }
 function closeWelcome(){if(welcome){welcome.close();welcome.remove();welcome=null;}}
 function showFailure(error){if(workspace)stop();const node=dialog('app-guide-finish');node.append(e('h1',{},t('guide')),p(error.message||t('unavailable')),e('button',{type:'button',class:'app-guide-begin',onclick:()=>{node.close();node.remove();}},t('back')));node.showModal();}
 async function open(areaFilter=null){area=areaFilter;if(workspace)stop();await navigate('guides');}
 function directory(content){
  content.classList.add('app-guide-directory');const search=e('input',{type:'search',class:'guide-search',placeholder:t('search'),'aria-label':t('search')}),list=e('div'),progress=read();
  content.append(e('h1',{},t('guide')),p(t('choose'),'guide-intro-note'),e('button',{type:'button',class:'guide-intro-button',onclick:()=>start('intro',{resume:progress.status==='started'}).catch(showFailure)},e('strong',{},t('intro'))),search);
  if(area)content.append(button(({de:'Alle Anleitungen',fr:'Tous les guides',sr:'Svi vodiči'})[language()]||_mgText("All guides"),()=>{area=null;draw();},'quiet'));
  content.append(list,e('a',{class:'guide-support',href:'https://wa.me/4915204380224',target:'_blank',rel:'noopener noreferrer'},e('strong',{},t('supportTitle')),e('span',{},t('supportLink'))));
  function draw(){list.replaceChildren();const terms=search.value.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean),english=new Set(searchGuideTopics(search.value,search.value?null:area));const results=GUIDE_TOPICS.filter(topic=>english.has(topic)||(!area||search.value||topic.area===area)&&terms.length&&terms.every(term=>guideTopicTitle(language(),topic).toLocaleLowerCase().includes(term)));for(const section of ['home','training','nutrition','checkins','account']){
   const entries=results.filter(topic=>topic.area===section);if(!entries.length)continue;
   const group=e('section',{class:'guide-topic-group'},e('h2',{},t(section)));
   for(const topic of entries)group.append(e('button',{type:'button',class:'guide-topic','data-guide-topic':topic.id,onclick:()=>start(topic.id).catch(showFailure)},e('span',{},guideTopicTitle(language(),topic)),e('span',{class:'guide-topic-chevron','aria-hidden':'true'},'›')));list.append(group);
  }if(!results.length)list.append(p(t('noResults'),'muted'));}
  search.addEventListener('input',draw);draw();
 }
 async function start(id,{resume=false,settle=true}={}){
  await beforeStart();if(!getData())return;closeWelcome();if(workspace)stop();finished=false;mealSettled=false;
  topic=id==='intro'?null:findGuideTopic(id);if(id!=='intro'&&!topic)throw new Error(_mgText("Guide not found."));
  const preferences=getData().profile.preferences;
  practice=createGuidePractice({feedbackReady:id==='checkin-feedback',language:language(),weightUnit:preferences.weightUnit,name:String(getData().profile.name||'Alex').split(/\s+/)[0]});
  const seed={...structuredClone(practice.data.current.nutrition.plan),title:_mgText("Example personal plan"),defaultTemplateId:'practice-day',dayTemplates:[{id:'practice-day',name:'Day',meals:structuredClone(practice.data.current.nutrition.plan.meals)}]};practice.data.personalPlans.push({id:'practice-own',source:'own',baseVersionId:'practice-nutrition',plan:seed,revision:1});
  steps=topic?topic.steps:INTRO_STEPS;index=0;if(!topic&&resume){const activity=read().activity;index=Math.max(0,steps.findIndex(row=>row.activity===activity));}
  returnFocus=document.activeElement;baselineDialogs=new Set(document.querySelectorAll('dialog'));oldHidden=root.hidden;oldInert=root.inert;realId=root.id;root.id='guide-underlying-portal';root.hidden=true;root.inert=true;
  workspace=createGuideWorkspace({practice,onView:onView,onGuide:section=>void open(section),onClose:()=>stop()});document.body.append(workspace.root);fullHeight=window.visualViewport?.height||window.innerHeight;
  unsubscribe=practice.subscribe(event=>{const step=steps[index];if(!changing&&!paused&&step?.event?.(event))setTimeout(()=>{if(workspace&&steps[index]===step)void advance();},0);schedule();});
  observer=new MutationObserver(records=>{if(records.some(row=>!layer?.contains(row.target)))schedule();});observer.observe(document.body,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['open','hidden','class','aria-expanded','aria-checked']});
  document.addEventListener('pointerdown',onPointerDown,true);document.addEventListener('nut:quantity-commit',onQuantityCommit,true);document.addEventListener('input',onTaskInput,true);
  const Resize=globalThis.ResizeObserver||window.ResizeObserver;if(Resize)resizeObserver=new Resize(schedule);
  document.addEventListener('click',onClick,true);document.addEventListener('change',schedule,true);document.addEventListener('input',schedule,true);document.addEventListener('scroll',schedule,true);document.addEventListener('focusin',schedule,true);window.addEventListener('resize',schedule);window.visualViewport?.addEventListener('resize',schedule);window.visualViewport?.addEventListener('scroll',schedule);document.addEventListener('keydown',onKey,true);
  const resumeViews={orientation:'home',weight:'home',nutrition:'home',training:'nutrition',checkins:'training',help:'checkins'};
  changing=true;await workspace.go(topic?.area==='account'?'home':topic?.area||steps[index].area||resumeViews[steps[index].activity]||'home');await activate({settle:!topic&&settle});
 }
 function scopes(){return [...document.querySelectorAll('.home-context-menu,.nut-menu')].reverse().concat([...document.querySelectorAll('dialog[open]')].filter(node=>!baselineDialogs.has(node)).reverse(),workspace?.root||[]);}
 function targetFor(selector){if(!selector)return null;for(const scope of scopes()){
  const nodes=selector.startsWith('text:')?[...scope.querySelectorAll('button,[role=menuitem],summary')].filter(node=>node.textContent.trim()===selector.slice(5)):[...(scope.matches(selector)?[scope]:[]),...scope.querySelectorAll(selector)];
  const modal=[...document.querySelectorAll('dialog[open]')].filter(node=>!baselineDialogs.has(node)).at(-1);
  for(const node of nodes)if((!modal||modal.contains(node))&&!node.closest('[hidden]')&&node.getBoundingClientRect().width)return node;
 }return null;}
 function mealChanged(){return practice?.getDay().meals.some(meal=>meal.ingredients.some(item=>item.id==='practice-oats'&&Number(item.quantity)===80&&item.unit==='g'));}
 function setLogged(){return practice?.state.sessions.some(session=>session.id!=='practice-previous'&&session.exercises?.some(exercise=>exercise.setRows?.some(set=>set.completed)));}
 function taskComplete(task){return task==='meal'?mealSettled&&mealChanged():task==='workout'?setLogged()&&workspace.view==='training'&&!document.querySelector('.training-workout-sheet[open]'):task==='checkin'?!!workspace.root.querySelector('.checkin-app form'):false;}
 function currentFocus({placement=false}={}){
  const step=steps[index];if(!step||paused||settling)return null;
  if(step.task){
   if(!helpEnabled&&!placement)return null;
   if(step.task==='checkin')return {selector:'.checkin-start',key:'checkin-open',copy:t('helpCheckinOpen')};
   if(step.task==='meal'){
    if(mealChanged())return {key:'meal-wait',copy:t('helpMealWait')};
    const selector='[data-guide-quantity="practice-oats"] input';return targetFor(selector)?{selector,key:'meal-quantity',copy:t('helpMealQuantity')}:{selector:'.nut-meal-name',key:'meal-open',copy:t('helpMealOpen')};
   }
   if(document.querySelector('.training-workout-sheet[open]')){
    if(setLogged()||document.querySelector('.training-set-complete'))return {selector:'.training-sheet-handle',key:'workout-minimise',copy:t('helpWorkoutMinimise')};
    const weight=targetFor('.training-session-table tbody tr:first-child input[data-value=weightKg]'),reps=targetFor('.training-session-table tbody tr:first-child input[data-value=reps]');
    if(weight&&!weight.value.trim())return {selector:'.training-session-table tbody tr:first-child input[data-value=weightKg]',key:'workout-weight',copy:t('helpWorkoutWeight')};
    if(reps&&!reps.value.trim())return {selector:'.training-session-table tbody tr:first-child input[data-value=reps]',key:'workout-reps',copy:t('helpWorkoutReps')};
    return {selector:'.training-session-table tbody tr:first-child .training-check-target',key:'workout-tick',copy:t('helpWorkoutTick')};
   }
   if(targetFor('[data-guide=workout-start]'))return {selector:'[data-guide=workout-start]',key:'workout-start',copy:t('helpWorkoutStart')};
   if(targetFor('.training-minimized'))return {selector:'.training-minimized',key:'workout-resume',copy:t('helpWorkoutResume')};
   return {selector:'.training-template-name',key:'workout-open',copy:t('helpWorkoutOpen')};
  }
  if(step.kind==='menu'&&cueActive)return {selector:'[data-menu-item=guide]',key:'menu-guide',padding:4};
  if(!step.selector)return null;
  if(topic&&step.selector==='dialog[open] input[type=number]'){const input=targetFor(step.selector);if(input?.value&&input.checkValidity()&&targetFor('text:Save'))return {selector:'text:Save',key:index+':save'};}
  return {selector:step.selector,key:index+':'+step.selector};
 }
 function dimAmount(){const step=steps[index];return paused?0:settling?shade:!topic&&!['menu','navigation'].includes(step?.kind)&&!helpEnabled?0:shade;}
 function isReview(target){return target?.closest?.('[data-guide-review]');}
 function inFocus(target){const node=targetFor(currentFocus()?.selector);return node&&(node===target||node.contains(target));}
 function onTaskInput(event){if(steps[index]?.task==='meal'&&event.target.closest('[data-guide-quantity]'))mealSettled=false;}
 function onQuantityCommit(event){if(steps[index]?.task==='meal'&&event.target.closest('[data-guide-quantity="practice-oats"]')){mealSettled=true;schedule();}}
 function onPointerDown(event){
  consumeClick=false;if(!workspace||paused||changing||!dimAmount()||card?.contains(event.target)||isReview(event.target)||inFocus(event.target))return;
  // A navigation swipe may start anywhere on the dimmed page. Its click is
  // still intercepted below, so a plain tap pauses without activating anything.
  if(steps[index]?.kind==='navigation')return;
  consumeClick=true;event.preventDefault();event.stopImmediatePropagation();pause();
 }
 function onClick(event){
  if(consumeClick){consumeClick=false;event.preventDefault();event.stopImmediatePropagation();return;}
  if(!workspace||changing||paused||card?.contains(event.target)||isReview(event.target))return;
  if(dimAmount()&&!inFocus(event.target)){event.preventDefault();event.stopImmediatePropagation();pause();return;}
  const step=steps[index],target=targetFor(currentFocus()?.selector);
  if(step?.click&&target?.contains(event.target))queueMicrotask(()=>{if(workspace&&steps[index]===step)void advance();});
  else if(step?.kind==='overview'&&event.target.closest('button,a,input,select,summary,[role=button]')&&!event.target.closest('.portal-nav'))queueMicrotask(pause);
  else if(topic&&step?.tap&&target?.contains(event.target)&&event.target.closest('button,a,input,select,summary,[role=button]'))queueMicrotask(()=>void advance());
 }
 function pause({changed=false}={}){if(!workspace||paused)return;paused=true;missing=changed;settling=false;changing=false;token++;clearCues();stopHeaderAnimations();drawCard();schedule();}
 function onKey(event){if(event.key==='Escape'&&workspace&&!document.querySelector('dialog[open],.nut-menu,.home-context-menu')){event.preventDefault();pause();}}
 function onView(view){if(!workspace||changing||paused||settling)return;const step=steps[index];if(step?.swipeTo===view){void advance();return;}const expected=step?.area||(topic?.area==='account'?'settings':topic?.area);if(expected&&expected!==view)pause();}
 function stopHeaderAnimations(){for(const animation of headerAnimations)animation.cancel();headerAnimations=[];}
 async function headerAttention(){
  if(reduced())return;const generation=token,selectors=['.home-today h2','.home-weight h2','.home-cardio h2','.home-upcoming h2'];
  while(workspace&&!paused&&generation===token){
   for(const selector of selectors){
    if(!workspace||paused||generation!==token)return;const heading=workspace.root.querySelector(selector);if(!heading?.animate)continue;
    let word=heading.querySelector('.guide-heading-word');if(!word){word=e('span',{class:'guide-heading-word'},...heading.childNodes);heading.append(word);}
    const section=heading.closest('.home-section'),sectionRect=section.getBoundingClientRect(),next=heading.parentElement.classList.contains('home-section-heading')?heading.parentElement.nextElementSibling:heading.nextElementSibling,button=heading.parentElement.classList.contains('home-section-heading')?heading.parentElement.querySelector('button'):null,r=word.getBoundingClientRect();
    const bounds={top:section.classList.contains('home-today')?workspace.root.querySelector('.home-date')?.getBoundingClientRect().bottom??sectionRect.top:sectionRect.top,bottom:Math.min(sectionRect.bottom,next?.getBoundingClientRect().top??sectionRect.bottom),right:sectionRect.right},motion=headingMotion({text:r,bounds,right:button?button.getBoundingClientRect().left-5:bounds.right});
    const normal=getComputedStyle(word).color,animation=word.animate([{color:normal,transform:'translateY(0) scale(1)',offset:0},{color:'#ff9e4b',transform:'translateY(0) scale(1)',offset:.42},{color:'#ff9e4b',transform:`translateY(-${motion.lift}px) scale(${motion.scale})`,offset:.66},{color:'#ff9e4b',transform:`translateY(-${motion.lift}px) scale(${motion.scale})`,offset:.77},{color:normal,transform:'translateY(0) scale(1)',offset:1}],{duration:GUIDE_TIMING.heading,easing:'ease-in-out'});headerAnimations.push(animation);
    try{await animation.finished;}catch{return;}headerAnimations=headerAnimations.filter(item=>item!==animation);
   }
   await new Promise(resolve=>setTimeout(resolve,GUIDE_TIMING.headingGap));
  }
 }
 async function activate({settle=false}={}){
  if(!workspace)return;const generation=++token;changing=true;paused=missing=settling=false;helpEnabled=!!topic;focusKey=placementKey=null;scrollPending=true;clearCues();outlineMotion=outlineBox=null;clearTimeout(missingTimer);missingTimer=null;stopHeaderAnimations();
  const step=steps[index];if(!step){changing=false;return finish();}if(!topic)persist({status:'started',activity:step.activity});
  const desired=step.area||(topic?.area==='account'?'home':topic?.area);
  try{
   if(steps[index-1]?.kind==='menu'&&step.kind!=='menu')workspace.closeMenu();
   if(desired&&workspace.view!==desired)await workspace.go(desired);if(step.before)await step.before(workspace);if(!workspace||generation!==token)return;
   settling=settle;drawCard();changing=false;layout();
   if(settle){await new Promise(resolve=>setTimeout(resolve,GUIDE_TIMING.settle));if(!workspace||generation!==token)return;settling=false;drawCard();}
   if(step.headers)void headerAttention();startCues();
  }finally{changing=false;schedule();}
 }
 function svgNode(name,attrs={}){const node=document.createElementNS('http://www.w3.org/2000/svg',name);for(const [key,value]of Object.entries(attrs))node.setAttribute(key,value);return node;}
 function makeOutline({filled=false,kind='primary'}={}){
  const node=e('div',{class:'app-guide-outline'+(filled?' is-filled':''),'aria-hidden':'true','data-guide-highlight':kind}),svg=svgNode('svg',{class:'guide-highlight-svg'});
  if(filled)svg.append(svgNode('rect',{class:'guide-highlight-fill',x:2,y:2,rx:11}));
  for(const name of ['guide-highlight-halo','guide-highlight-stroke'])svg.append(svgNode('rect',{class:name,x:2,y:2,rx:11,fill:'none',pathLength:100}));node.append(svg);return node;
 }
 function createLayer(){
  layer=e('div',{class:'planner app-guide-layer','aria-label':t('guide'),'data-no-tab-swipe':''});if(typeof layer.showPopover==='function')layer.setAttribute('popover','manual');
  dimmer=svgNode('svg',{class:'app-guide-dimmer','aria-hidden':'true'});dimmer.append(svgNode('path',{'fill-rule':'evenodd'}));outline=makeOutline();
  swipeCue=e('div',{class:'guide-swipe-cue','aria-hidden':'true'});const swipe=svgNode('svg',{viewBox:'0 0 180 100'}),trail=svgNode('path',{class:'guide-swipe-trail',d:'M24 28H156'}),hand=svgNode('g',{class:'guide-swipe-hand'});hand.append(svgNode('path',{d:'M77 62V26c0-9 13-9 13 0v23-7c0-8 12-8 12 0v8-4c0-8 12-8 12 0v9-3c0-7 11-7 11 0v20c0 12-9 20-20 20H91c-7 0-12-5-17-10L60 65c-6-7 3-15 9-9l8 6Z'}));swipe.append(trail,hand);swipeCue.append(swipe);
  card=e('section',{class:'app-guide-card','aria-label':t('guide')});layer.append(dimmer,outline,swipeCue,card);resizeObserver?.observe(card);resizeObserver?.observe(workspace.root);mountLayer();
 }
 function mountLayer(){
  if(!layer||!workspace)return;const host=scopes().find(node=>node.matches('dialog[open]'))||workspace.root;
  if(layer.parentElement!==host){try{layer.hidePopover?.();}catch{}host.append(layer);try{layer.showPopover?.();}catch{}}
  try{const top=[...document.querySelectorAll(':popover-open')].at(-1);if(top&&top!==layer){layer.hidePopover?.();layer.showPopover?.();}}catch{}
  for(const node of document.querySelectorAll('dialog'))if(!baselineDialogs.has(node)){ownedDialogs.add(node);node.classList.add('app-guide-practice-dialog');}
 }
 function drawCard(){
  if(!layer)createLayer();mountLayer();card.replaceChildren();card.hidden=settling;card.classList.toggle('is-paused',paused);layer.dataset.state=paused?'paused':settling?'settling':helpEnabled?'help':'active';
  const step=steps[index],controls=e('div',{class:'app-guide-controls'}),header=e('div',{class:'app-guide-card-head'},e('h3',{class:'app-guide-card-title'},t(paused?'paused':step?.title||'guide')),controls);
  controls.append(e('button',{type:'button',disabled:index===0,onclick:()=>void back(),'aria-label':t('back')},t('back')),e('button',{type:'button',onclick:()=>void skip()},t('skip')),e('button',{type:'button',onclick:()=>stop(),'aria-label':t('exit')},'×'));
  text=e('div',{class:'app-guide-card-text','aria-live':'polite'},paused?t(missing?'changed':'pausedNote'):guideInstruction(language(),step?.text||t('completedNote')));hint=p('','app-guide-card-hint');card.append(header,text);
  if(paused||step?.tap){text.setAttribute('role','button');text.tabIndex=0;text.onkeydown=event=>{if(['Enter',' '].includes(event.key)){event.preventDefault();paused?void resume():void advance();}};}
  if(paused||step?.kind==='explore')hint.textContent=t('continue');
  if(!paused&&step?.task)card.append(p('','app-guide-help-copy'),e('button',{type:'button',class:'app-guide-help',onclick:()=>{helpEnabled=!helpEnabled;focusKey=null;scrollPending=true;drawCard();schedule();}},t(helpEnabled?'hideHelp':'help')));
  card.append(hint);card.onclick=event=>{if(event.target.closest('button,a,input,select'))return;if(paused)void resume();else if(step?.tap)void advance();};if(!settling)entrance(card);schedule();
 }
 function schedule(){if(!workspace||frame)return;frame=requestAnimationFrame(()=>{frame=0;layout();});}
 function roundedHole(x,y,w,h){const r=Math.min(12,w/2,h/2);return `M${x+r},${y}H${x+w-r}Q${x+w},${y} ${x+w},${y+r}V${y+h-r}Q${x+w},${y+h} ${x+w-r},${y+h}H${x+r}Q${x},${y+h} ${x},${y+h-r}V${y+r}Q${x},${y} ${x+r},${y}Z`;}
 function layout(){
  if(!workspace||changing||!card)return;mountLayer();const step=steps[index];if(!step)return;
  if(!paused&&!settling&&(step.until?.()||step.task&&taskComplete(step.task))){void advance();return;}
  const tracking=currentFocus({placement:true}),focus=step.task&&!helpEnabled?null:tracking,target=targetFor(focus?.selector),placementTarget=targetFor(tracking?.selector),helpCopy=card.querySelector('.app-guide-help-copy');
  if(helpCopy){helpCopy.hidden=!helpEnabled;helpCopy.textContent=helpEnabled?focus?.copy||'':'';}
  if(focus?.selector&&!target&&!paused&&!settling){if(!missingTimer)missingTimer=setTimeout(()=>{missingTimer=null;if(workspace&&currentFocus()?.selector&&!targetFor(currentFocus().selector))pause({changed:true});},1500);}else{clearTimeout(missingTimer);missingTimer=null;}
  if(observedTarget!==placementTarget){if(observedTarget)resizeObserver?.unobserve(observedTarget);observedTarget=placementTarget;if(observedTarget)resizeObserver?.observe(observedTarget);}
  const viewport=window.visualViewport,width=viewport?.width||window.innerWidth,height=viewport?.height||window.innerHeight,top=viewport?.offsetTop||0;
  const keyboard=document.documentElement.classList.contains('app-keyboard-open')||window.innerHeight-height>100||fullHeight-height>100&&['INPUT','TEXTAREA'].includes(document.activeElement?.tagName);fullHeight=Math.max(fullHeight,height);
  const navTop=workspace.root.querySelector('.portal-nav')?.getBoundingClientRect().top??top+height,bounds=workspace.root.getBoundingClientRect(),rect=placementTarget?.getBoundingClientRect(),cardHeight=card.getBoundingClientRect().height||140;
  const position=guidePlacement({width:Math.min(width,bounds.width),height,top,navTop,cardHeight,keyboard,target:rect});position.left+=Math.max(0,bounds.left);Object.assign(card.style,{left:position.left+'px',top:position.top+'px',width:position.width+'px'});
  if(step.kind==='menu'&&cueActive)scrollPending=false;
  if(tracking?.key!==placementKey&&placementTarget){placementKey=tracking.key;scrollPending=true;}
  if(placementTarget&&scrollPending&&!(step.kind==='menu'&&cueActive)){scrollPending=false;const safeBottom=Math.min(top+height-12,navTop-8,position.top>top+height/2?position.top-8:top+height-12),safeTop=position.top<top+height/2?position.top+cardHeight+8:top+8;if(rect.top<safeTop||rect.bottom>safeBottom){placementTarget.scrollIntoView({block:'center',inline:'nearest',behavior:reduced()?'instant':'smooth'});schedule();}}
  let hole='';outline.hidden=!target||paused||settling;
  const boxFor=(node,padding=7)=>{const r=node.getBoundingClientRect(),x=Math.max(2,r.left-padding),y=Math.max(top+2,r.top-padding);return {x,y,w:Math.max(4,Math.min(width-2,r.right+padding)-x),h:Math.max(4,Math.min(top+height-2,r.bottom+padding)-y)};};
  function placeOutline(node,box,key){
   Object.assign(node.style,{left:box.x+'px',top:box.y+'px',width:box.w+'px',height:box.h+'px'});for(const rect of node.querySelectorAll('rect')){rect.setAttribute('width',Math.max(1,box.w-4));rect.setAttribute('height',Math.max(1,box.h-4));}
   if(node.dataset.focusKey!==key){node.dataset.focusKey=key;for(const rect of node.querySelectorAll('.guide-highlight-stroke,.guide-highlight-halo')){rect.getAnimations?.().filter(animation=>animation.id==='guide-draw').forEach(animation=>animation.cancel());if(!reduced()&&rect.animate){const animation=rect.animate([{strokeDashoffset:100},{strokeDashoffset:0}],{duration:780,easing:'cubic-bezier(.4,0,.2,1)',fill:'both'});animation.id='guide-draw';}}}
  }
  if(target&&!paused&&!settling){
   let box=boxFor(target,focus.padding??7);
   if(focus.key!==focusKey){if(focus.key==='menu-guide'&&outlineBox&&!reduced())outlineMotion={from:outlineBox,started:performance.now()};focusKey=focus.key;}
   if(outlineMotion){const fraction=Math.min(1,(performance.now()-outlineMotion.started)/480),ease=fraction*fraction*(3-2*fraction);box=Object.fromEntries(Object.keys(box).map(key=>[key,outlineMotion.from[key]+(box[key]-outlineMotion.from[key])*ease]));if(fraction>=1)outlineMotion=null;else schedule();}
   outlineBox=box;placeOutline(outline,box,focus.key);hole=roundedHole(box.x,box.y,box.w,box.h);
  }
  const extras=[];
  if(!paused&&!settling&&step.kind==='navigation'){const tab=targetFor('[data-guide-tab="'+step.swipeTo+'"]');if(tab)extras.push({node:tab,kind:'destination-tab',filled:true,key:'tab-'+step.swipeTo});}
  if(!paused&&!settling&&cueActive&&step.cue==='templates')for(const area of workspace.root.querySelectorAll('[data-guide-templates]')){const header=area.querySelector('.training-area-heading')?.getBoundingClientRect();if(header&&header.top>=top&&header.bottom<=Math.min(top+height,navTop))extras.push({node:area,kind:'template-area',key:'templates-'+area.dataset.guideTemplates});}
  while(secondaryOutlines.length>extras.length)secondaryOutlines.pop().remove();
  for(const [i,extra]of extras.entries()){let node=secondaryOutlines[i];if(!node){node=makeOutline(extra);secondaryOutlines.push(node);layer.insertBefore(node,swipeCue);}node.dataset.guideHighlight=extra.kind;node.classList.toggle('is-filled',!!extra.filled);const box=boxFor(extra.node,extra.filled?3:6);placeOutline(node,box,extra.key);}
  swipeCue.hidden=paused||settling||step.kind!=='navigation';if(!swipeCue.hidden){const centreY=top+Math.min(height/2,Math.max(150,position.top-86)),centreX=Math.max(0,bounds.left)+Math.min(width,bounds.width)/2;Object.assign(swipeCue.style,{left:centreX+'px',top:centreY+'px'});}
  const left=Math.max(0,bounds.left),right=Math.min(width,bounds.right),bottom=top+height,amount=dimAmount();dimmer.setAttribute('viewBox',`0 ${top} ${width} ${height}`);Object.assign(dimmer.style,{top:top+'px',height:height+'px'});dimmer.querySelector('path').setAttribute('d',`M${left},${top}H${right}V${bottom}H${left}Z`+hole);dimmer.querySelector('path').setAttribute('fill',`rgba(0,0,0,${amount})`);dimmer.toggleAttribute('hidden',!amount);
 }
 async function advance(){if(changing||!workspace||settling)return;index++;await activate();}
 async function tidyPage(view){workspace.closeMenu();workspace.root.querySelector('.training-sheet-handle')?.click();for(const node of ownedDialogs)if(node.open){node.querySelector('.planner-dialog-head button')?.click();if(node.open)node.close();}document.querySelectorAll('.nut-menu').forEach(node=>node.remove());if(view==='nutrition')await workspace.nutrition.openDay(undefined,{root:true});if(view&&workspace.view!==view)await workspace.go(view);}
 async function back(){
  if(changing||!workspace||index===0)return;
  if(!topic){changing=true;index--;if(steps[index]?.task&&taskComplete(steps[index].task))index--;await tidyPage(steps[index].area);changing=false;await activate();return;}
  changing=true;index--;const step=steps[index],generation=token;
  for(let attempt=0;attempt<5&&workspace&&generation===token&&!targetFor(step.selector);attempt++){
   const modal=scopes().find(node=>node.matches('dialog[open]'));if(modal){const close=modal.querySelector('.training-sheet-handle,.planner-dialog-head button');if(close)close.click();else modal.close();}
   else{const previous=steps[index-1],anchor=previous?.click&&targetFor(previous.selector);if(anchor)anchor.click();else{const back=workspace.root.querySelector('.nut-close,.nut-back,[aria-label=Back]');if(!back)break;back.click();}}await new Promise(resolve=>setTimeout(resolve,0));
  }changing=false;if(workspace)await activate();
 }
 async function skip(){if(changing||!workspace)return;if(topic)return stop();changing=true;await tidyPage(steps[index].area);index++;changing=false;await activate();}
 async function resume(){if(!workspace)return;const step=steps[index],desired=step.area||(topic?.area==='account'?'settings':topic?.area);changing=true;token++;if(!step.task)await tidyPage(desired||workspace.view);else if(desired&&workspace.view!==desired)await workspace.go(desired);paused=missing=settling=false;changing=false;focusKey=placementKey=null;scrollPending=true;if(step.kind==='menu')await workspace.homeMenu({focus:false,slow:true})?.ready;drawCard();if(step.headers)void headerAttention();startCues();schedule();}
 function finish(){
  if(finished)return;finished=true;const introduction=!topic;if(introduction)persist({status:'completed'});stop();
  const node=finishDialog=dialog('app-guide-finish'+(introduction?' has-finish-sequence':'')),start=e('button',{type:'button',class:'app-guide-begin',onclick:()=>{node.getAnimations?.({subtree:true}).forEach(animation=>animation.cancel());node.close();node.remove();if(finishDialog===node)finishDialog=null;if(introduction)void navigate('home');}},t(introduction?'finish':'back'));
  const content=e('div',{class:'guide-finish-copy'},e('h1',{},t(introduction?'done':'completed')),p(t(introduction?'doneNote':'completedNote')),start);
  if(introduction){const mark=e('div',{class:'guide-finish-mark','aria-hidden':'true'}),svg=svgNode('svg',{viewBox:'0 0 80 80'}),circle=svgNode('circle',{class:'guide-finish-circle',cx:40,cy:40,r:34,pathLength:100}),check=svgNode('path',{class:'guide-finish-check',d:'M24 41 35 52 57 29',pathLength:100});svg.append(circle,check);mark.append(svg);const stage=e('div',{class:'guide-finish-stage'},mark,content);node.append(stage);node.showModal();void finishSequence(node,stage,mark,content,circle,check,start);}
  else{node.append(content);node.showModal();entrance(content);}
  node.addEventListener('cancel',event=>{event.preventDefault();if(!start.disabled)start.click();});
 }
 async function finishSequence(node,stage,mark,content,circle,check,start){
  if(reduced()||!node.animate){start.focus({preventScroll:true});return;}
  start.disabled=true;content.style.visibility='hidden';content.style.opacity='0';mark.style.opacity='0';circle.style.strokeDashoffset='100';check.style.strokeDashoffset='100';const distance=Math.max(0,stage.getBoundingClientRect().height/2-40);mark.style.transform=`translateY(${distance}px)`;
  const play=async(element,frames,options)=>{const animation=element.animate(frames,{fill:'forwards',easing:'ease-in-out',...options});await animation.finished;if(finishDialog!==node||!node.open)throw new Error(_mgText("Finished screen closed"));};
  try{
   await play(node,[{opacity:0},{opacity:1}],{duration:700});mark.style.opacity='1';
   await play(circle,[{strokeDashoffset:100,opacity:0},{strokeDashoffset:0,opacity:1}],{duration:700});
   await play(check,[{strokeDashoffset:100},{strokeDashoffset:0}],{duration:650});
   await play(mark,[{transform:`translateY(${distance}px)`},{transform:'translateY(0)'}],{duration:800,delay:300,easing:'cubic-bezier(.3,0,.2,1)'});
   content.style.visibility='visible';await play(content,[{opacity:0,transform:'translateY(9px)'},{opacity:1,transform:'translateY(0)'}],{duration:700});start.disabled=false;start.focus({preventScroll:true});
  }catch{/* Closing or restarting cancels the decorative sequence. */}
 }
 function stop(){
  token++;clearCues();observer?.disconnect();observer=null;resizeObserver?.disconnect();resizeObserver=null;observedTarget=null;unsubscribe?.();unsubscribe=null;cancelAnimationFrame(frame);frame=0;clearTimeout(missingTimer);missingTimer=null;stopHeaderAnimations();layer?.remove();layer=card=text=hint=outline=dimmer=swipeCue=null;secondaryOutlines=[];outlineBox=outlineMotion=null;focusKey=placementKey=null;
  document.removeEventListener('pointerdown',onPointerDown,true);document.removeEventListener('nut:quantity-commit',onQuantityCommit,true);document.removeEventListener('input',onTaskInput,true);for(const type of ['change','input','scroll','focusin'])document.removeEventListener(type,schedule,true);document.removeEventListener('click',onClick,true);document.removeEventListener('keydown',onKey,true);window.removeEventListener('resize',schedule);window.visualViewport?.removeEventListener('resize',schedule);window.visualViewport?.removeEventListener('scroll',schedule);
  workspace?.dispose();workspace=null;practice=null;for(const node of ownedDialogs){if(node.open)node.close();node.remove();}ownedDialogs.clear();paused=settling=changing=consumeClick=false;
  if(realId!==null){root.id=realId;root.hidden=oldHidden;root.inert=oldInert;realId=null;}returnFocus?.isConnected&&returnFocus.focus?.({preventScroll:true});
 }
 return {open,directory,showWelcome,start,stop,progress:read,get active(){return !!workspace;},setShade(value){shade=Math.max(0,Math.min(.6,Number(value)||0));schedule();},async restartWelcome(){closeWelcome();finishDialog?.close();finishDialog?.remove();finishDialog=null;stop();await saveQueue;getData().profile.preferences.appGuide=guideProgress(null);try{localStorage.removeItem(cacheKey());}catch{}await navigate('home');showWelcome();},dispose(){closeWelcome();finishDialog?.close();finishDialog?.remove();finishDialog=null;stop();},get saved(){return saveQueue;}};
}
