import {createRequire} from 'node:module';
import {mkdir} from 'node:fs/promises';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.SHOWROOM_PLAYWRIGHT);
async function meterCheck(page){
 const issues=await page.evaluate(()=>{
  const issues=[],cards=[...document.querySelectorAll('[data-measurement]')];if(!cards.length)issues.push('no meter');
  const lum=rgb=>{const v=rgb.match(/[\d.]+/g).slice(0,3).map(x=>{x=Number(x)/255;return x<=.04045?x/12.92:((x+.055)/1.055)**2.4});return v[0]*.2126+v[1]*.7152+v[2]*.0722};
  const contrast=(a,b)=>(Math.max(a,b)+.05)/(Math.min(a,b)+.05);
  const canvasBg=lum(getComputedStyle(document.querySelector('main')).backgroundColor);
  for(const card of cards){
   const glass=card.querySelector('.meter-glass'),bg=lum(getComputedStyle(glass).fill),surface=contrast(bg,canvasBg);
   if(surface<1.05||surface>1.35||bg<=canvasBg)issues.push('meter surface too dominant or too dark');
   const sc=[...card.querySelectorAll('[data-meter-scalar]')];
   if(sc.map(e=>e.dataset.meterScalar).join(',')!=='P,Q,S,f,PF')issues.push('aggregate order');
   const coords=Object.fromEntries(sc.map(g=>{const n=g.querySelector('.measure-muted');return [g.dataset.meterScalar,{x:+n.getAttribute('x'),y:+n.getAttribute('y')}]}));
   if(sc.length===5){const {P,Q,S,f,PF}=coords,cur=card.querySelector('[data-meter-phase="Current"] .meter-value'),gap=P.y-Number(cur.getAttribute('y'));
    if(P.x!==Q.x||Q.x!==S.x||f.x!==PF.x||f.x-P.x!==268||P.y!==f.y||Q.y!==PF.y||Q.y-P.y!==35||S.y-Q.y!==35||gap<44)issues.push('scalar hierarchy / spacing');
    const divider=card.querySelector('.meter-section-rule');if(!divider||divider.getBBox().y<=Number(cur.getAttribute('y'))||divider.getBBox().y>=P.y)issues.push('section divider');
    for(const group of sc){const label=group.querySelector('.measure-muted'),value=group.querySelector('.meter-value');if(label.getBBox().x+label.getBBox().width>value.getBBox().x)issues.push('scalar label/value overlap')}
   }
   const phase=[...card.querySelectorAll('[data-meter-phase]')];if(phase.length!==3||phase[1].querySelector('.meter-value').getAttribute('y')-phase[0].querySelector('.meter-value').getAttribute('y')!==51||phase[0].querySelectorAll('.meter-value')[1].getAttribute('x')-phase[0].querySelectorAll('.meter-value')[0].getAttribute('x')!==141)issues.push('phase spacing');const columns=new Map();
   for(const r of card.querySelectorAll('[data-reading]')){
    const v=r.querySelector('.meter-value'),u=r.querySelector('.meter-unit'),str=v.textContent;
    if(!/^(?:-?\d+\.\d{2}|—)$/.test(str))issues.push('precision '+str);
    if(!u.textContent.trim()||u.getAttribute('text-anchor')!=='start'||v.getAttribute('text-anchor')!=='end'||Number(u.getAttribute('x'))-Number(v.getAttribute('x'))!==9)issues.push('anchor');
    if(!getComputedStyle(v).fontFamily.includes('Doto')||!getComputedStyle(u).fontFamily.includes('Inter'))issues.push('font');
    if((getComputedStyle(v).filter==='none')!==(card.dataset.meterLive==='false')||contrast(lum(getComputedStyle(v).fill),bg)<12||contrast(lum(getComputedStyle(u).fill),bg)<7||getComputedStyle(v).fontSize!=='21px')issues.push('meter readability/state glow');
    const vb=v.getBBox(),ub=u.getBBox();if(vb.x+vb.width>ub.x+.5)issues.push('unit overlap');
    if(str.includes('.')){const dot=v.getStartPositionOfChar(str.indexOf('.')).x,key=v.getAttribute('x');if(columns.has(key)&&Math.abs(columns.get(key)-dot)>.7)issues.push('decimal alignment');columns.set(key,dot)}
   }
   for(const n of card.querySelectorAll('.measure-muted,.measure-phase'))if(contrast(lum(getComputedStyle(n).fill),bg)<4.5)issues.push('label contrast');
  }
  for(const t of document.querySelectorAll('#canvas text'))if(!t.closest('[data-measurement]')&&getComputedStyle(t).fontFamily.includes('Doto'))issues.push('Doto outside meter');
  return issues
 });if(issues.length)throw Error(issues.join('; '))
}
const browser=await chromium.launch({headless:true,...(process.env.SHOWROOM_CHROMIUM?{executablePath:process.env.SHOWROOM_CHROMIUM}: {})});
try{
 const page=await browser.newPage({viewport:{width:1920,height:1080}});
 const errors=[];page.on("pageerror",e=>errors.push(String(e)));
 await page.goto("http://127.0.0.1:8765/showroom/");await mkdir('showroom-evidence',{recursive:true});await page.evaluate(()=>document.fonts.ready);await page.screenshot({path:'showroom-evidence/java-grid.png'});await page.evaluate(()=>{window.mapProvince=canvas.querySelector('[data-province="ID-BT"]');markRegion('jakarta')});await page.waitForTimeout(1250);if(!await page.evaluate(()=>window.mapProvince===canvas.querySelector('[data-province="ID-BT"]')&&window.mapProvince.classList.contains('region-hover')))throw Error('Map hover remount/flicker');await page.evaluate(()=>markRegion(''));
 if(!await page.locator('header img[alt="SIEMENS"]').evaluate(el=>el.complete&&el.naturalWidth>0))throw Error('Local wordmark unavailable');if(await page.locator('path[data-region]').count()!==7||await page.locator('rect[data-region]').count())throw Error('Geographic polygon selectors missing');await page.locator('[data-station="J"]').click();await page.waitForFunction(()=>zoomTarget==="region");await page.waitForFunction(()=>document.querySelector('#title').textContent==="Jakarta regional grid");await page.evaluate(async()=>{await document.fonts.ready;await Promise.all(document.querySelector('#canvas').getAnimations().filter(a=>a.playState==='running').map(a=>a.finished.catch(()=>{})))});await page.screenshot({path:'showroom-evidence/jakarta-grid.png'});if(await page.locator('[data-station^="jr"]').count()!==9)throw Error('Regional feeder nodes missing');await page.locator('[data-station="J"]').click();await page.locator('#bayTabs [data-bay="B01"]').waitFor();
 // V5.14: screen history retains station, bay, region and camera; only route changes push.
 await page.locator('#navBack').click();if(!await page.evaluate(()=>page==='region'&&regionId==='jakarta'))throw Error('Back to region');
 await page.locator('#navBack').click();if(!await page.evaluate(()=>page==='java')||!await page.locator('#navBack').isDisabled())throw Error('Back to home');
 await page.locator('#navForward').click();if(!await page.evaluate(()=>page==='region'&&regionId==='jakarta'))throw Error('Forward to region');
 await page.locator('#navForward').click();if(!await page.evaluate(()=>page==='station'&&station==='J'))throw Error('Forward to station');
 await page.locator('#bayTabs [data-bay="B01"]').click();await page.evaluate(()=>setView([40,20,1600,708.333333]));
 await page.locator('#bayTabs [data-bay="B02"]').click();await page.locator('#navBack').click();if(!await page.evaluate(()=>page==='bay'&&bayId==='B01'&&view[0]===40&&view[2]===1600))throw Error('Bay and camera restore');
 await page.locator('#navForward').click();if(!await page.evaluate(()=>bayId==='B02'))throw Error('Forward to exact bay');
 await page.locator('#navBack').click();await page.locator('#navHome').click();if(!await page.locator('#navForward').isDisabled()||!await page.evaluate(()=>page==='java'&&view[0]===0))throw Error('Home and forward branch');
 const navLen=await page.evaluate(()=>navHistory.length);await page.locator('#navHome').click();if(await page.evaluate(()=>navHistory.length)!==navLen)throw Error('Duplicate home route');
 await page.locator('#navBack').click();if(!await page.evaluate(()=>page==='bay'&&station==='J'&&bayId==='B01'))throw Error('Back from home');
 await page.locator('#stationNav').click();
 // Exercise visual semantics on actual render primitives (not inferred from screenshots).
 const visual=await page.evaluate(()=>{const g=document.createElementNS('http://www.w3.org/2000/svg','g');g.innerHTML=[500,150,70,'off','grounded'].map((key,i)=>line(0,i*10,10,i*10,palette[key])).join('');canvas.append(g);const result=[...g.children].map(n=>({stroke:n.getAttribute('stroke'),filter:getComputedStyle(n).filter}));g.remove();return result});
 if(visual.slice(0,3).some(v=>v.filter==='none')||visual[3].stroke!=='#ffffff'||visual.slice(3).some(v=>v.filter!=='none'))throw Error('Energy visual semantics: '+JSON.stringify(visual));
 await mkdir('showroom-evidence',{recursive:true});await page.screenshot({path:'showroom-evidence/station-J.png'});
 for(const [id,station,leaf] of [['west','WN','wr01'],['central','C','cr01'],['east','E3','er01']]){
  await page.locator('[data-nav="java"]').click();await page.locator('[data-station="'+station+'"]').click();await page.waitForFunction(id=>page==="region"&&regionId===id,id);await page.evaluate(async()=>{await document.fonts.ready;await Promise.all(canvas.getAnimations().map(a=>a.finished.catch(()=>{})))});await page.locator('[data-station="'+leaf+'"]').waitFor();await page.screenshot({path:'showroom-evidence/'+id+'-grid.png'});await page.locator('[data-station="'+leaf+'"]').click();await page.waitForFunction(leaf=>page==="station"&&station===leaf,leaf);await page.locator('#bayTabs [data-bay="B01"]').click();if(!await page.locator('[data-measurement]').count())throw Error('Regional station not operational '+leaf);
 }
 for(const [province,id] of [['ID-BT','jakarta'],['ID-JK','jakarta'],['ID-JB','west'],['ID-JT','central'],['ID-YO','central'],['ID-JI','east'],['ID-BA','bali']]){await page.locator('[data-nav="java"]').click();const point=await page.evaluate(province=>{const p=canvas.querySelector('path[data-province="'+province+'"]'),b=p.getBBox(),q=canvas.createSVGPoint();for(let y=b.y+3;y<b.y+b.height;y+=4)for(let x=b.x+3;x<b.x+b.width;x+=4){q.x=x;q.y=y;if(!p.isPointInFill(q))continue;const v=q.matrixTransform(p.getScreenCTM());if(document.elementFromPoint(v.x,v.y)===p)return {x:v.x,y:v.y}}return null},province);if(!point)throw Error('No polygon hit point '+province);await page.mouse.click(point.x,point.y);await page.waitForFunction(id=>regionId===id&&window.document.querySelector('#regionPicker').value===id,id);if(id==='bali'){if(await page.locator('[data-station^="bl"]').count()!==3)throw Error('Bali simulated grid missing');await page.screenshot({path:'showroom-evidence/bali-grid.png'});await page.locator('[data-station="bl03"]').click();await page.locator('#bayTabs [data-bay="B01"]').click();await page.evaluate(()=>document.fonts.ready);await meterCheck(page);await page.screenshot({path:'showroom-evidence/bali-bay.png'});}}
 await page.locator('[data-nav="java"]').click();await page.locator('#regionPicker').selectOption('central');await page.waitForFunction(()=>page==="region"&&regionId==="central");await page.evaluate(()=>canvas.dispatchEvent(new WheelEvent('wheel',{deltaY:120,clientX:900,clientY:450,cancelable:true})));await page.waitForFunction(()=>page==="java");await page.evaluate(()=>openStation('J'));
 if(!await page.locator('[data-ibt="TR01"]').count())throw Error('IBT missing from J overall');
 if(!await page.locator('#title').textContent().then(t=>t.includes('CIPUTAT')))throw Error('station identity');
 for(const tr of await page.evaluate(()=>m.edges.filter(isIBT).map(e=>({id:e.id,station:B(e.a).kv===500?e.a:e.b})))){
  await page.evaluate(tr=>openStation(tr.station,tr.id),tr);
  if(await page.locator('[data-ibt="'+tr.id+'"]').count()!==1)throw Error(tr.id+' missing or duplicate IBT');
  await page.locator('#bayTabs [data-bay="'+await page.evaluate(()=>G().id)+'"]').click();
  if(!await page.locator('[data-ibt="'+tr.id+'"]').count())throw Error(tr.id+' missing from diameter');if(!await page.locator('[data-regulator="'+tr.id+'"]').count())throw Error('Missing regulator '+tr.id);
  if(tr.id==='TR01'){await page.screenshot({path:'showroom-evidence/bay-IBT.png'});await page.locator('[data-tap="TR01"][data-dir="1"]').click();if(await page.evaluate(()=>m.regulators.TR01.tap)!==1)throw Error('Tap raise');await page.locator('[data-avr="TR01"][data-mode="AUTO"]').click();if(await page.evaluate(()=>m.regulators.TR01.mode)!=='AUTO')throw Error('AVR mode');await page.screenshot({path:'showroom-evidence/bay-IBT-avr.png'});await page.locator('[data-trend="TR01"][data-terminal="j150"]').click();if(await page.evaluate(()=>trendTerminal)!=='j150')throw Error('Wrong secondary trend terminal');await page.locator('#closeDrawer').click()}
 }
 await page.evaluate(()=>openStation('J'));await page.locator('#bayTabs [data-bay="B01"]').click();
 await page.locator('#bayTabs [data-bay="B01"]').click();await page.locator('#details').waitFor({state:'hidden'});if(!await page.locator('#stationContext').textContent().then(t=>t.includes('Overhead Line')))throw Error('Bay name');if(await page.locator('#canvas text').filter({hasText:/^Control$/}).count())throw Error('Permanent CB card');await page.evaluate(()=>document.fonts.ready);if(!await page.evaluate(()=>document.fonts.check('900 21px Doto')&&document.fonts.check('400 14px Inter')))throw Error('Local font missing');if(!await page.locator('[data-reading]').allTextContents().then(v=>v.length&&v.every(x=>/(kV|A|MW|Mvar|MVA|Hz|p\.u\.)$/.test(x))))throw Error('Missing measurement unit');await meterCheck(page);await page.screenshot({path:'showroom-evidence/bay-J-B01.png'});await page.locator('[data-measurement]').first().screenshot({path:'showroom-evidence/meter-lcd.png'});
 // V5.12: stable SBO geometry and DOM identity through selection, modal authorization and result.
 await page.locator('[data-alarm-test]').click();await page.locator('#alarmPoint').selectOption('PDIS1');await page.locator('#alarmRaise').click();if(!await page.evaluate(()=>alarmRecords.get(station+'/'+G().id+' / PDIS1')?.active&&m.devices['J/B01/CB-01'].closed&&journal.rows.some(r=>r.source==='DISTANCE PROT. MAIN 1 TRIP'&&r.value==='RAISED')))throw Error('Protection test alarm semantics');await page.screenshot({path:'showroom-evidence/alarms-protection.png'});await page.locator('[data-alarm-test]').click();await page.locator('#alarmPoint').selectOption('PDIS1');await page.locator('#alarmClear').click();await page.locator('[data-ack]').click();
 const ds=page.locator('rect[data-device="J/B01/DS-01A"]').last(),cb=page.locator('rect[data-device="J/B01/CB-01"]').last(),panel=page.locator('#details');
 await ds.click();await page.locator('[data-select="open"]').click();await page.locator('#commandDialog').waitFor({state:'visible'});
 if(!await page.locator('#commandDialogMessage').textContent().then(t=>t.includes('Associated CB'))||!await page.evaluate(()=>m.devices['J/B01/DS-01A'].closed&&pending===null))throw Error('Interlock dialog / unchanged DS');
 await page.screenshot({path:'showroom-evidence/sbo-interlock.png'});await page.locator('#ackCommand').click();await page.locator('#closeDetail').click();
 await cb.click();if(!await page.locator('[data-select="open"]').isVisible()||!await page.locator('[data-select="close"]').isVisible())throw Error('Both command directions required');
 if(await page.locator('#details .sbo-status').textContent())throw Error('Stale command status');
 if(await page.locator('#closeDetail svg.ui-icon path').count()!==2)throw Error('Lucide close missing');
 const initial=await panel.boundingBox(),anchor=await cb.boundingBox();if(initial.width!==280||initial.height!==210||Math.min(Math.abs(initial.x-(anchor.x+anchor.width)),Math.abs(initial.x+initial.width-anchor.x))>40)throw Error('Faceplate not initially anchored');
 await page.screenshot({path:'showroom-evidence/sbo-idle.png'});await panel.screenshot({path:'showroom-evidence/sbo-faceplate.png'});if(!await page.evaluate(()=>{const p=document.querySelector('#details').getBoundingClientRect(),a=[...canvas.querySelectorAll('rect[data-device]')].find(n=>n.dataset.device===deviceKey).getBoundingClientRect();return p.left>=a.right+4}))throw Error('Command panel not on right');
 const bar=await page.locator('#sboDrag').boundingBox();await page.mouse.move(bar.x+80,bar.y+18);await page.mouse.down();await page.mouse.move(bar.x+140,bar.y+60,{steps:5});await page.mouse.up();
 const stable=await panel.boundingBox();if(Math.abs(stable.x-initial.x)<30||Math.abs(stable.y-initial.y)<20)throw Error('Command panel not movable');
 await page.evaluate(()=>{window.faceplateIdentity=document.querySelector('#sboDrag')});
 const assertStable=async()=>{const current=await panel.boundingBox();if(['x','y','width','height'].some(k=>Math.abs(current[k]-stable[k])>.5)||!await page.evaluate(()=>window.faceplateIdentity===document.querySelector('#sboDrag'))||await panel.evaluate(el=>el.getAnimations().length>0))throw Error('Panel geometry or DOM remounted')};
 await page.locator('[data-select="close"]').click();await page.locator('#commandDialog').waitFor({state:'visible'});if(!await page.locator('#commandDialogMessage').textContent().then(t=>t.includes('Already')))throw Error('Duplicate command not rejected');await page.locator('#ackCommand').click();await assertStable();
 await page.locator('[data-select="open"]').click();await page.locator('#cancel').click();if(await page.evaluate(()=>pending!==null||!m.devices['J/B01/CB-01'].closed))throw Error('Cancel mutated device');await assertStable();
 await page.locator('[data-select="open"]').click();await page.locator('#confirm').click();await page.locator('#commandDialog').waitFor({state:'visible'});await page.evaluate(()=>{pending.expires=Date.now()-1;render()});
 if(!await page.locator('#commandDialogTitle').textContent().then(t=>t.includes('expired'))||await page.evaluate(()=>pending!==null||!m.devices['J/B01/CB-01'].closed))throw Error('Auth timeout mutated device');await page.locator('#ackCommand').click();await assertStable();
 await page.locator('[data-select="open"]').click();await page.locator('#confirm').waitFor();await assertStable();await page.waitForTimeout(1100);await assertStable();await page.screenshot({path:'showroom-evidence/sbo-selected.png'});
 if(!await page.evaluate(()=>m.devices['J/B01/CB-01'].closed))throw Error('SELECT mutated device');
 await page.locator('#confirm').click();await page.locator('#commandPassword').fill('wrong');await page.locator('#submitAuth').click();
 if(!await page.locator('#commandAuthError').textContent().then(t=>t.includes('Incorrect'))||!await page.evaluate(()=>m.devices['J/B01/CB-01'].closed&&pending!==null))throw Error('Password rejection failed');
 await page.locator('#cancelAuth').click();await assertStable();await page.locator('#confirm').click();await page.locator('#commandPassword').fill('demo');await page.screenshot({path:'showroom-evidence/sbo-password.png'});await page.locator('#submitAuth').click();await page.locator('.sbo-status').filter({hasText:'Executed'}).waitFor();await assertStable();
 await page.screenshot({path:'showroom-evidence/sbo.png'});await page.locator('#closeDetail').click();
 await page.locator('#log').click();await page.locator('#soeWindow').waitFor({state:'visible'});await page.locator('#soePrint').click();if(!await page.locator('#reportPreview').isVisible()||!await page.locator('#reportBody tbody tr').count())throw Error('Print preview empty');await page.screenshot({path:'showroom-evidence/soe-print-preview.png'});await page.locator('#reportClose').click();const csvWait=page.waitForEvent('download');await page.locator('#soeExport').click();const csv=await csvWait;await csv.saveAs('showroom-evidence/soe-export.csv');const pdfWait=page.waitForEvent('download');await page.locator('#soePDF').click();const pdf=await pdfWait;await pdf.saveAs('showroom-evidence/soe-export.pdf');const {readFile}=await import('node:fs/promises');const pdfBytes=await readFile('showroom-evidence/soe-export.pdf','utf8');if(!pdfBytes.startsWith('%PDF-1.4')||!pdfBytes.includes('startxref'))throw Error('PDF invalid');const csvText=await readFile('showroom-evidence/soe-export.csv','utf8');if(!csvText.includes('Message group')||!csvText.includes('Position feedback'))throw Error('CSV invalid');
 if(!await page.locator('#soeRows').textContent().then(t=>t.includes('CommandTermination')&&t.includes('InformationReport')&&t.includes('GOOD · TEST')))throw Error('SOE command/report missing');
 await page.locator('#soeCause').selectOption('dchg');if(!await page.locator('#soeRows').textContent().then(t=>t.includes('OFF / OPEN')))throw Error('feedback filter');
 await page.locator('#soeRows tr').first().click();if(!await page.locator('#soeDetail').textContent().then(t=>t.includes('"stVal": 1')))throw Error('telegram decode');
 await page.locator('#soeCause').selectOption('');const box=await page.locator('#soeTitle').boundingBox();await page.mouse.move(box.x+100,box.y+10);await page.mouse.down();await page.mouse.move(box.x+145,box.y+40,{steps:5});await page.mouse.up();const moved=await page.locator('#soeTitle').boundingBox();if(moved.x<box.x+20)throw Error('SOE not movable');
 await page.screenshot({path:'showroom-evidence/soe-full.png'});await page.locator('#soeClose').click();await page.screenshot({path:'showroom-evidence/soe-dock.png'});
 if(await page.evaluate(()=>m.devices['J/B01/CB-01'].closed))throw Error('EXECUTE did not mutate canonical state');
 await page.locator('[data-nav="java"]').click();await page.locator('[data-station="J"]').click();await page.waitForFunction(()=>document.querySelector('#title').textContent==="Jakarta regional grid");await page.locator('[data-station="J"]').click();await page.locator('#bayTabs [data-bay="B01"]').click();if(await page.evaluate(()=>m.devices['J/B01/CB-01'].closed))throw Error('Navigation lost switching state');await page.locator('#navHome').click();await page.locator('#navBack').click();if(!await page.evaluate(()=>page==='bay'&&bayId==='B01'&&!m.devices['J/B01/CB-01'].closed))throw Error('History lost switching state');
 for(const id of await page.evaluate(()=>m.buses.map(b=>b.id))){
  await page.evaluate(id=>openStation(id),id);
  for(const bay of await page.evaluate(()=>S().groups.map(g=>g.id))){
   await page.locator('#bayTabs [data-bay="'+bay+'"]').click();
   if(!await page.locator('#canvas [data-device]').count())throw Error(id+'/'+bay+' missing devices');if(!await page.locator('[data-measurement]').count())throw Error(id+'/'+bay+' missing measurements');
  }
 }
 if(errors.length)throw Error(errors.join('\n'));
 await page.evaluate(()=>openStation("j150"));await page.screenshot({path:'showroom-evidence/station-150.png'});await page.locator('#bayTabs [data-bay="C01"]').click();await meterCheck(page);await page.screenshot({path:'showroom-evidence/bay-coupler.png'});
 await page.setViewportSize({width:1280,height:720});await page.evaluate(()=>openStation('J'));await page.screenshot({path:'showroom-evidence/station-720p.png'});await page.locator('#bayTabs [data-bay="B03"]').click();await meterCheck(page);if(!await page.locator('nav').evaluate(el=>el.scrollWidth<=el.clientWidth+1))throw Error('Toolbar exceeds 720p viewport');await page.screenshot({path:'showroom-evidence/bay-IBT-720p.png'});await page.locator('rect[data-device="J/B03/CB-01"]').last().click();await page.evaluate(async()=>{await Promise.all(document.querySelector('#details').getAnimations().map(a=>a.finished.catch(()=>{}))) });await page.screenshot({path:'showroom-evidence/sbo-720p.png'});await page.keyboard.press('Escape');await page.locator('#details').waitFor({state:'hidden'});
 await page.locator('#modelInfoButton').click();if(!await page.locator('#modelInfo').isVisible())throw Error('Simulation disclosure unavailable');await page.locator('#closeModelInfo').click();if(errors.length)throw Error(errors.join('\n'));console.log('All station/bay routes, SBO selection/execute persistence and screenshots passed');
}finally{await browser.close()}
