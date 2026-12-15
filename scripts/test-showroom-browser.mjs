import {createRequire} from 'node:module';
import {mkdir} from 'node:fs/promises';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.SHOWROOM_PLAYWRIGHT);
const browser=await chromium.launch({headless:true});
try{
 const page=await browser.newPage({viewport:{width:1920,height:1080}});
 const errors=[];page.on("pageerror",e=>errors.push(String(e)));
 await page.goto("http://127.0.0.1:8765/showroom/");await mkdir('showroom-evidence',{recursive:true});await page.evaluate(()=>document.fonts.ready);await page.screenshot({path:'showroom-evidence/java-grid.png'});
 await page.locator('[data-station="J"]').click();await page.waitForFunction(()=>zoomTarget==="region");await page.waitForFunction(()=>document.querySelector('#title').textContent==="Jakarta regional grid");await page.evaluate(async()=>{await document.fonts.ready;await Promise.all(document.querySelector('#canvas').getAnimations().filter(a=>a.playState==='running').map(a=>a.finished.catch(()=>{})))});await page.screenshot({path:'showroom-evidence/jakarta-grid.png'});if(await page.locator('[data-station^="jr"]').count()!==9)throw Error('Regional feeder nodes missing');await page.locator('[data-station="J"]').click();await page.locator('#bayTabs [data-bay="B01"]').waitFor();
 await mkdir('showroom-evidence',{recursive:true});await page.screenshot({path:'showroom-evidence/station-J.png'});
 if(!await page.locator('[data-ibt="TR01"]').count())throw Error('IBT missing from J overall');
 if(!await page.locator('#stationContext').textContent().then(t=>t.includes('CIPUTAT')))throw Error('station identity');
 for(const tr of await page.evaluate(()=>m.edges.filter(isIBT).map(e=>({id:e.id,station:B(e.a).kv===500?e.a:e.b})))){
  await page.evaluate(tr=>openStation(tr.station,tr.id),tr);
  if(await page.locator('[data-ibt="'+tr.id+'"]').count()!==1)throw Error(tr.id+' missing or duplicate IBT');
  await page.locator('#bayTabs [data-bay="'+await page.evaluate(()=>G().id)+'"]').click();
  if(!await page.locator('[data-ibt="'+tr.id+'"]').count())throw Error(tr.id+' missing from diameter');if(!await page.locator('[data-regulator="'+tr.id+'"]').count())throw Error('Missing regulator '+tr.id);
  if(tr.id==='TR01'){await page.screenshot({path:'showroom-evidence/bay-IBT.png'});await page.locator('[data-tap="TR01"][data-dir="1"]').click();if(await page.evaluate(()=>m.regulators.TR01.tap)!==1)throw Error('Tap raise');await page.locator('[data-avr="TR01"][data-mode="AUTO"]').click();if(await page.evaluate(()=>m.regulators.TR01.mode)!=='AUTO')throw Error('AVR mode');await page.screenshot({path:'showroom-evidence/bay-IBT-avr.png'});await page.locator('[data-trend="TR01"][data-terminal="j150"]').click();if(await page.evaluate(()=>trendTerminal)!=='j150')throw Error('Wrong secondary trend terminal');await page.locator('#closeDrawer').click()}
 }
 await page.evaluate(()=>openStation('J'));await page.locator('#bayTabs [data-bay="B01"]').click();
 await page.locator('#bayTabs [data-bay="B01"]').click();await page.locator('#details').waitFor({state:'hidden'});if(!await page.locator('#title').textContent().then(t=>t.includes('Overhead Line')))throw Error('Bay name');if(await page.locator('#canvas text').filter({hasText:/^Control$/}).count())throw Error('Permanent CB card');await page.evaluate(()=>document.fonts.ready);if(!await page.evaluate(()=>document.fonts.check('900 19px Doto')&&document.fonts.check('400 14px Inter')))throw Error('Local font missing');if(!await page.locator('[data-reading]').allTextContents().then(v=>v.length&&v.every(x=>/(kV|A|MW|Mvar|MVA|Hz|p\.u\.)$/.test(x))))throw Error('Missing measurement unit');await page.screenshot({path:'showroom-evidence/bay-J-B01.png'});
 await page.locator('rect[data-device="J/B01/DS-01A"]').last().click();if(!await page.locator('#details .sbo-head').textContent().then(t=>t.includes('DS-01 / CONTROL')))throw Error('DS display name mismatch');await page.locator('#closeDetail').click();await page.locator('rect[data-device="J/B01/CB-01"]').last().click();
 await page.locator('[data-select="open"]').click();await page.locator('#confirm').filter({hasText:'OPERATE OPEN'}).waitFor();await page.screenshot({path:'showroom-evidence/sbo-selected.png'});const bounds=await page.locator('#details').boundingBox();const anchor=await page.locator('rect[data-device="J/B01/CB-01"]').last().boundingBox();if(bounds.width>320||Math.min(Math.abs(bounds.x-(anchor.x+anchor.width)),Math.abs(bounds.x+bounds.width-anchor.x))>40||bounds.y>anchor.y+anchor.height||bounds.y+bounds.height<anchor.y)throw Error('Faceplate not anchored');if(!await page.evaluate(()=>m.devices['J/B01/CB-01'].closed))throw Error('SELECT mutated device');await page.locator('#confirm').click();await page.locator('.sbo-status').filter({hasText:'SUCCESS'}).waitFor();
 await page.screenshot({path:'showroom-evidence/sbo.png'});await page.locator('#closeDetail').click();
 await page.locator('#log').click();await page.locator('#soeWindow').waitFor({state:'visible'});
 if(!await page.locator('#soeRows').textContent().then(t=>t.includes('CommandTermination')&&t.includes('InformationReport')&&t.includes('GOOD · TEST')))throw Error('SOE command/report missing');
 await page.locator('#soeCause').selectOption('dchg');if(!await page.locator('#soeRows').textContent().then(t=>t.includes('OFF / OPEN')))throw Error('feedback filter');
 await page.locator('#soeRows tr').first().click();if(!await page.locator('#soeDetail').textContent().then(t=>t.includes('"stVal": 1')))throw Error('telegram decode');
 await page.locator('#soeCause').selectOption('');const box=await page.locator('#soeTitle').boundingBox();await page.mouse.move(box.x+100,box.y+10);await page.mouse.down();await page.mouse.move(box.x+145,box.y+40,{steps:5});await page.mouse.up();const moved=await page.locator('#soeTitle').boundingBox();if(moved.x<box.x+20)throw Error('SOE not movable');
 await page.screenshot({path:'showroom-evidence/soe-full.png'});await page.locator('#soeClose').click();await page.screenshot({path:'showroom-evidence/soe-dock.png'});
 if(await page.evaluate(()=>m.devices['J/B01/CB-01'].closed))throw Error('EXECUTE did not mutate canonical state');
 await page.locator('[data-nav="java"]').click();await page.locator('[data-station="J"]').click();await page.waitForFunction(()=>document.querySelector('#title').textContent==="Jakarta regional grid");await page.locator('[data-station="J"]').click();await page.locator('#bayTabs [data-bay="B01"]').click();if(await page.evaluate(()=>m.devices['J/B01/CB-01'].closed))throw Error('Navigation lost switching state');
 for(const id of await page.evaluate(()=>m.buses.map(b=>b.id))){
  await page.evaluate(id=>openStation(id),id);
  for(const bay of await page.evaluate(()=>S().groups.map(g=>g.id))){
   await page.locator('#bayTabs [data-bay="'+bay+'"]').click();
   if(!await page.locator('#canvas [data-device]').count())throw Error(id+'/'+bay+' missing devices');if(!await page.locator('[data-measurement]').count())throw Error(id+'/'+bay+' missing measurements');
  }
 }
 if(errors.length)throw Error(errors.join('\n'));
 await page.evaluate(()=>openStation("j150"));await page.screenshot({path:'showroom-evidence/station-150.png'});await page.locator('#bayTabs [data-bay="C01"]').click();await page.screenshot({path:'showroom-evidence/bay-coupler.png'});
 await page.setViewportSize({width:1280,height:720});await page.evaluate(()=>openStation('J'));await page.screenshot({path:'showroom-evidence/station-720p.png'});await page.locator('#bayTabs [data-bay="B03"]').click();await page.screenshot({path:'showroom-evidence/bay-IBT-720p.png'});await page.locator('rect[data-device="J/B03/CB-01"]').last().click();await page.evaluate(async()=>{await Promise.all(document.querySelector('#details').getAnimations().map(a=>a.finished.catch(()=>{}))) });await page.screenshot({path:'showroom-evidence/sbo-720p.png'});await page.keyboard.press('Escape');await page.locator('#details').waitFor({state:'hidden'});
 if(errors.length)throw Error(errors.join('\n'));console.log('All station/bay routes, SBO selection/execute persistence and screenshots passed');
}finally{await browser.close()}
