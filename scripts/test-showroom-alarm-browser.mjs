import {createRequire} from 'node:module';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve,extname} from 'node:path';
import assert from 'node:assert/strict';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.SHOWROOM_PLAYWRIGHT||'playwright');
const mime={'.html':'text/html','.js':'text/javascript','.json':'application/json','.svg':'image/svg+xml','.woff2':'font/woff2'};
const server=createServer(async(req,res)=>{
 const path=new URL(req.url,'http://localhost').pathname;
 const file=path==='/kiosk/'?'deployment/raspberry-pi/kiosk.html':path==='/showroom/'?'public/showroom/index.html':path.startsWith('/showroom/')?'public'+path:'';
 if(!file){res.writeHead(404);res.end();return}
 try{const data=await readFile(resolve(file));res.writeHead(200,{'Content-Type':mime[extname(file)]||'application/octet-stream'});res.end(data)}catch{res.writeHead(404);res.end()}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
let browser;
try {
 browser=await chromium.launch({headless:true,...(process.env.SHOWROOM_CHROMIUM?{executablePath:process.env.SHOWROOM_CHROMIUM}:{})});
 const page=await browser.newPage();
 await page.goto('http://127.0.0.1:'+server.address().port+'/kiosk/');
 const hmi=page.frameLocator('#hmi');
 await hmi.locator('#alarmTable').waitFor();
 const frame=page.frames().find(f=>f.url().endsWith('/showroom/'));
 await frame.evaluate(()=>document.fonts.ready);
 await frame.evaluate(()=>openRegion('west',true));
 await hmi.locator('#sessionButton').click();
 assert.equal(await hmi.locator('#commandUser').inputValue(),'demo');
 assert.equal(await hmi.locator('#commandPassword').inputValue(),'demo');
 await hmi.locator('#commandPassword').fill('wrong');
 await hmi.locator('#submitAuth').click();
 assert.match(await hmi.locator('#commandAuthError').innerText(),/Incorrect/);
 await hmi.locator('#cancelAuth').click();
 await hmi.locator('#sessionButton').click();
 assert.equal(await hmi.locator('#commandPassword').inputValue(),'demo');
 await hmi.locator('#submitAuth').click();
 assert.match(await hmi.locator('#sessionButton').innerText(),/Logout/);
 await hmi.locator('#sessionButton').click();
 console.log('PASS editable, prefilled demo login and click-only submission');
 await page.setViewportSize({width:1920,height:1080});
 await hmi.locator('#navHome').click();
 assert.equal(await hmi.locator('[data-generator]').count(),15);
 assert(await hmi.locator('#mapHud [data-grid-summary="gen"]').textContent());
 const hud=await hmi.locator("#mapHud").boundingBox();assert(hud.y+hud.height<=(await hmi.locator("#canvas").boundingBox()).y+1,"map HUD occupies a dedicated strip");
 // Real user wheel bursts: cursor anchored on open sea, no dropped notches; reversing during motion returns to original scale.
 const box=await hmi.locator('#canvas').boundingBox(),px=box.x+box.width*.5,py=box.y+box.height*.20;
 await page.mouse.move(px,py);
 const anchor=await frame.evaluate(()=>{const r=canvas.getBoundingClientRect();return pointerAt({clientX:r.left+r.width*.5,clientY:r.top+r.height*.20},view)});
 for(let i=0;i<3;i++){await page.mouse.wheel(0,-65);await page.waitForTimeout(30)}
 await frame.waitForFunction(()=>!zoomTarget);
 assert.deepEqual(await hmi.locator("#mapHud").boundingBox(),hud,"map legend fixed during zoom");
 const inScale=await frame.evaluate(()=>view[2]);assert(inScale<1250&&inScale>1100,"three rapid notches accumulated");
 const anchored=await frame.evaluate(()=>{const r=canvas.getBoundingClientRect();return pointerAt({clientX:r.left+r.width*.5,clientY:r.top+r.height*.20},view)});
 assert(Math.hypot(anchor[0]-anchored[0],anchor[1]-anchored[1])<2,"cursor world anchor stable");
 for(let i=0;i<3;i++){await page.mouse.wheel(0,65);await page.waitForTimeout(30)}
 await frame.waitForFunction(()=>!zoomTarget);assert(await frame.evaluate(()=>page==="java"&&Math.abs(view[2]-1920)<1),"reversible zoom");
 // Highlight derives from geometry, not event target (node overlay versus surrounding land).
 const hover=await frame.evaluate(()=>{const n=canvas.querySelector('[data-station="J"]'),r=n.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;
 const point=pointerAt({clientX:x,clientY:y},view),expected=regionForPoint(...point);n.dispatchEvent(new PointerEvent("pointermove",{bubbles:true,clientX:x,clientY:y}));const first=hoverRegion;
 canvas.dispatchEvent(new PointerEvent("pointermove",{bubbles:true,clientX:x,clientY:y}));return {expected,first,second:hoverRegion}});
 assert(hover.expected&&hover.expected===hover.first&&hover.first===hover.second,"region stays highlighted over grid node");
 await frame.evaluate(()=>openRegion('east',true));
 const offNode=await frame.evaluate(()=>{const n=canvas.querySelector('[data-station="T"]'),r=n.getBoundingClientRect();for(const dx of [24,36,-24,-36]){const x=r.x+r.width/2+dx,y=r.y+r.height/2;if(!document.elementFromPoint(x,y)?.closest("[data-station]"))return {x,y}}throw Error("no off-node sample")});
 await frame.evaluate(({x,y})=>canvas.dispatchEvent(new WheelEvent("wheel",{bubbles:true,cancelable:true,clientX:x,clientY:y,deltaY:-180})),offNode);
 await frame.waitForFunction(()=>!zoomTarget);assert(await frame.evaluate(()=>page==="region"&&view[2]<1450),"off-node zoom stays on map");
 await frame.evaluate(()=>openRegion('east',true));await frame.waitForFunction(()=>!zoomTarget);
 const targetNode=hmi.locator('#canvas [data-station="T"]');const r=await targetNode.boundingBox();assert(r);
 await frame.evaluate(()=>{window.approachSamples=[];const tick=()=>{if(page!=="region")return;const n=canvas.querySelector('[data-station="T"]'),r=n.getBoundingClientRect();window.approachSamples.push([r.x+r.width/2,r.y+r.height/2]);requestAnimationFrame(tick)};requestAnimationFrame(tick)});
 await page.mouse.move(r.x+r.width/2,r.y+r.height/2);assert(await targetNode.evaluate(e=>e.matches(":hover")&&getComputedStyle(e).cursor==="zoom-in"),"visible station hover");await page.mouse.wheel(0,-180);
 await frame.waitForFunction(()=>page==="station"&&station==="T",null,{timeout:5000}).catch(async e=>{throw Error("Station approach "+JSON.stringify(await frame.evaluate(()=>({page,station,view,zoomTarget,cameraGoal})))+" "+e.message)});
 assert(await frame.evaluate(()=>approachSamples.length>1&&approachSamples.every(p=>Math.hypot(p[0]-approachSamples[0][0],p[1]-approachSamples[0][1])<3)),"station remains under cursor through approach");
 await page.waitForTimeout(250);await page.mouse.wheel(0,180);await frame.waitForFunction(()=>page==="region"&&!zoomTarget);
 const returned=await targetNode.boundingBox();assert(Math.hypot(returned.x+returned.width/2-r.x-r.width/2,returned.y+returned.height/2-r.y-r.height/2)<3,"return keeps node at original screen position");
 // Map-to-map rebase is mathematically continuous at the current pose, independent of aspect.
 assert(await frame.evaluate(()=>{const v=[300,250,800,800*850/1920],r=localView(v,'region','east'),w=worldView(r,'region','east');return w.every((x,i)=>Math.abs(x-v[i])<1e-8)}));
 await hmi.locator('#navHome').click();await page.waitForTimeout(240);
 console.log('PASS continuous wheel burst, cursor anchor, inverse zoom, node proximity and region hover');

 await hmi.locator('[data-generator="pai"]').click();
 await frame.waitForFunction(()=>page==="plant");
 assert.equal(await hmi.locator('[data-gen-unit]').count(),8);
 await hmi.locator('[data-gen-unit="3"]').click();
 await frame.waitForFunction(()=>page==="unit");
 assert.match(await hmi.locator('#title').innerText(),/Paiton.*Unit 3/);
 assert.equal(await hmi.locator('#canvas .unit-hit[stroke]').count(),0);
 assert.equal(await hmi.locator('#canvas [data-meter-phase]').count(),3);
 const gcb=hmi.locator('#canvas rect[data-gen-gcb]'),open=hmi.locator('#details [data-select="open"]'),close=hmi.locator('#details [data-select="close"]'),operate=hmi.locator('#confirm');
 await gcb.click();assert(await hmi.locator('#details').isVisible());
 await open.click();await hmi.locator('#submitAuth').click();
 await open.click();
 assert(await operate.evaluate(e=>e.classList.contains("cmd-open")));
 await operate.click();
 assert(await frame.evaluate(()=>{const g=m.generators.find(g=>g.id==="pai");return unitMW(g,g.units.find(u=>u.id==="3"),snap)===0&&snap.generation.pai>0&&snap.residual<1e-6}));
 assert(await hmi.locator('#unitAlarms .unack').count());
 await hmi.locator('#unitAck').click();
 await gcb.click();await close.click();assert(await operate.evaluate(e=>e.classList.contains("cmd-close")));await operate.click();
 await hmi.locator('#unitAck').click();await hmi.locator('#unitReset').click();
 assert.equal(await hmi.locator('#unitAlarms .active').count(),0);
 await hmi.locator('#navUp').click();await frame.waitForFunction(()=>page==="plant");
 await hmi.locator('#navHome').click();await page.waitForTimeout(260);
 await hmi.locator('#sessionButton').click();
 console.log("PASS Paiton unit SLD, independent switching, redispatch, alarm ACK RESET and command direction color");
 await frame.evaluate(()=>inspectGenerator("gre"));await frame.waitForFunction(()=>page==="plant");
 assert.equal(await hmi.locator("[data-gen-unit]").count(),12);
 assert.equal(await hmi.locator("[data-measurement='plant-gre']").count(),1);
 await hmi.locator(".plant-link").click();await frame.waitForFunction(()=>page==="station"&&station==="xgre");
 await hmi.locator("#navHome").click();await page.waitForTimeout(250);
 console.log("PASS Gresik 3 blocks, 12 machines, plant export metering and linked 500 kV station");
 const tourPage=await browser.newPage({reducedMotion:"reduce"});
 await tourPage.goto("http://127.0.0.1:"+server.address().port+"/showroom/?tour=1");
 await tourPage.waitForFunction(()=>typeof showTourStep==="function");
 for(const [step,expected] of [["jakarta","region"],["ciputat","station"],["ibt","bay"],["parung","station"],["distribution","bay"],["parent","station"],["map","region"],["java","java"],["east","region"],["gresik","plant"],["gt","unit"],["gresikPlant","plant"],["gresikGrid","station"]]){
  assert(await tourPage.evaluate(step=>showTourStep(step),step));
  await tourPage.waitForFunction(expected=>page===expected,expected);
 }
 assert(await tourPage.evaluate(()=>tourMode&&m.generators.every(g=>g.units.every(u=>u.online))));
 await tourPage.close();
 console.log("PASS isolated guided tour route with 500 kV, IBT, 150/20 kV and Gresik units");
 // Real kiosk idle state machine: no tour under operator activity or an open command dialog.
 const idlePage=await browser.newPage({reducedMotion:"reduce"});
 await idlePage.route("**/kiosk/slides/playlist.json",r=>r.fulfill({json:{idleSeconds:120,slideSeconds:3,slidesPerTour:1,tourSeconds:3,slides:["test/slide.svg"]}}));
 await idlePage.route("**/kiosk/slides/test/slide.svg",r=>r.fulfill({contentType:"image/svg+xml",body:'<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"/>'}));
 await idlePage.goto("http://127.0.0.1:"+server.address().port+"/kiosk/");
 await idlePage.frameLocator("#hmi").locator("#alarmTable").waitFor();
 const operating=idlePage.frames().find(f=>f.url().endsWith("/showroom/"));
 await operating.evaluate(()=>openRegion("east",true));
 assert(await idlePage.evaluate(()=>!active&&phase==="interactive"));
 await operating.evaluate(()=>document.getElementById("commandDialog").showModal());
 await idlePage.evaluate(()=>{last=performance.now()-121000;});
 await idlePage.waitForTimeout(700);
 assert(await idlePage.evaluate(()=>!active&&hmiBusy()),"open operator dialog suppresses idle tour");
 await operating.evaluate(()=>document.getElementById("commandDialog").close());
 await operating.evaluate(()=>document.dispatchEvent(new PointerEvent("pointermove",{bubbles:true})));
 await idlePage.waitForTimeout(700);
 assert(await idlePage.evaluate(()=>!active&&performance.now()-last<2000),"operator activity resets idle countdown");
 await idlePage.evaluate(()=>{last=performance.now()-121000;});
 await idlePage.waitForFunction(()=>active&&phase==="tour"&&overlay.dataset.tour==="java");
 const tf=idlePage.frames().find(f=>f.url().includes("tour=1"));
 assert(await tf.evaluate(()=>showroomTourDwell("java",12)===24&&showroomTourDwell("east",12)===18&&showroomTourDwell("ibt",12)===6));
 assert(await operating.evaluate(()=>showroomPaused&&page==="region"&&regionId==="east"));
 await idlePage.evaluate(()=>{tourIndex=steps.length-1;runStep()});
 await idlePage.waitForFunction(()=>phase==="slide");
 await idlePage.waitForFunction(()=>phase==="tour"&&overlay.dataset.tour==="java");
 await idlePage.mouse.move(100,100);
 await idlePage.waitForFunction(()=>!active&&phase==="interactive");
 assert(await operating.evaluate(()=>!showroomPaused&&page==="region"&&regionId==="east"),"wake returns to original operational screen");
 await idlePage.evaluate(()=>{last=performance.now()-121000;});
 await idlePage.waitForFunction(()=>active&&phase==="tour");
 await idlePage.mouse.down();await idlePage.mouse.up();
 await idlePage.waitForFunction(()=>!active&&phase==="interactive");
 assert(await operating.evaluate(()=>!showroomPaused&&page==="region"&&regionId==="east"),"wake gesture consumed without navigation");
 await idlePage.close();
 console.log("PASS idle-only kiosk, busy command protection, weighted tour dwell, alternating slides, mouse/pointer wake and preserved HMI");



 const g=hmi.locator('[data-generator="sur"]');await g.click();await frame.waitForFunction(()=>page==="plant");await hmi.locator('[data-gen-unit="1"]').click();
 assert.match(await hmi.locator('#title').innerText(),/Suralaya/);
 await gcb.click();
 assert.match(await hmi.locator('#generatorSld').textContent(),/GSU/);
 await open.click();
 await hmi.locator('#submitAuth').click();
 await open.click();
 await operate.click();
 assert(await frame.evaluate(()=>{const g=m.generators.find(g=>g.id==="sur");return snap.generation.sur>0&&unitMW(g,g.units[0],snap)===0}));
 assert.match(await hmi.locator('#generatorSld').textContent(),/OPEN/);
 assert.equal(await hmi.locator('#generatorSld .flow-warning').count(),1);
 await gcb.click();await close.click();await operate.click();
 assert(await frame.evaluate(()=>snap.generation.sur>0));
 assert.match(await hmi.locator('#generatorSld').textContent(),/CLOSED/);
 assert.equal(await hmi.locator('#canvas [data-meter-scalar]').count(),5);
 assert.match(await hmi.locator('#canvas .meter-value').first().evaluate(e=>getComputedStyle(e).fontFamily),/Doto/);
 assert(!/DC live/i.test(await hmi.locator('#canvas').textContent()));
 const target=await frame.evaluate(()=>Math.round(snap.generation.sur*.5));
 await hmi.locator('#governorInput').fill(String(target));await hmi.locator('#governorApply').click();
 assert(Math.abs(await frame.evaluate(()=>snap.generation.sur)-target)<.001);
 await hmi.locator('#governorAuto').click();assert.equal(await frame.evaluate(()=>m.generators.find(g=>g.id==="sur").governorMW),undefined);
 const before=await hmi.locator('#canvas').boundingBox(),main=await hmi.locator('main').boundingBox();
 assert(Math.abs(before.width-main.width)<3&&Math.abs(before.height-main.height)<3,"individual generator is full canvas");
 const closeIds=["acClose","exportClose","alarmTestClose","reportClose","closeDetail","closeCommandDialog","closeModelInfo","soeClose"];
 assert(await frame.evaluate(ids=>ids.every(id=>document.getElementById(id).classList.contains("icon-close")&&document.getElementById(id).innerHTML===document.getElementById("closeDetail").innerHTML),closeIds));

 await hmi.locator('#generatorStation').click();
 await frame.waitForFunction(()=>page==="bay");
 assert(await hmi.locator('[data-local-circuit="GEN-sur"]').count());
 await hmi.locator('#brandHome img').click();
 await frame.waitForFunction(()=>page==="java");
 await frame.evaluate(()=>openStation("j150"));
 assert(await hmi.locator('[data-local-circuit^="LOAD-j150"]').count()>=2);
 await frame.evaluate(()=>{const p=m.ports["LOAD-j150"].j150;navigate("bay",bayContext(m.stations.j150.groups.find(g=>g.id===p.group),"j150",p.edge))});
 assert(await hmi.locator('[data-device$="/CB-F1"]').count());
 assert(await hmi.locator('[data-measurement="LOAD-j150/LV"]').count());
 const beforeLV=await frame.evaluate(()=>snap.local["LOAD-j150"].served);
 await frame.evaluate(()=>{const c=m.local["LOAD-j150"];if(!command(m,c.feeders[0].cb,false))throw Error("LV CB rejected");render()});
 assert(await frame.evaluate(before=>snap.local["LOAD-j150"].served<before&&snap.local["LOAD-j150"].feeds[0].mw===0,beforeLV));
 await frame.evaluate(()=>{command(m,m.local["LOAD-j150"].feeders[0].cb,true);render()});
 await hmi.locator('#brandHome span').click();await frame.waitForFunction(()=>page==="java");
 await hmi.locator('#acStudy').click();
 assert.match(await hmi.locator('#acStatus').innerText(),/Converged/);
 assert.match(await hmi.locator('#acMetrics').innerText(),/Series losses/);
 await hmi.locator('#acStation').selectOption('md01');
 assert(await hmi.locator('#acBus .ac-table tbody tr').count());
 await hmi.locator('#acClose').click();
 await hmi.locator('#sessionButton').click();
 await hmi.locator('[data-station="md01"]').first().click();
 await frame.waitForFunction(()=>page==="station"&&station==="md01");
 await hmi.locator('#navUp').click();await frame.waitForFunction(()=>page==="region"&&regionId==="madura");
 assert(await hmi.locator('[data-station="md04"]').count());
 await hmi.locator('#navUp').click();await frame.waitForFunction(()=>page==="java"&&!zoomTarget);
 await frame.evaluate(()=>openRegion('jakarta',true));
 await hmi.locator('[data-station="J"]').first().click();
 await frame.waitForFunction(()=>page==="station");
 await hmi.locator('rect[data-device]').first().click();
 await frame.waitForFunction(()=>page==="bay");
 assert.equal(await frame.evaluate(()=>detail),false);
 await hmi.locator('rect[data-device]').first().click();
 await frame.waitForFunction(()=>detail);
 await hmi.locator('#closeDetail').click();
 const wheel=async()=>{const b=await hmi.locator('#canvas').boundingBox();await page.mouse.move(b.x+b.width/2,b.y+b.height/2);await page.mouse.wheel(0,200);await page.waitForTimeout(680)};
 await wheel();await frame.waitForFunction(()=>page==="station");
 await wheel();await frame.waitForFunction(()=>page==="region");
 await wheel();await frame.waitForFunction(()=>page==="java"&&!zoomTarget);
 // Open one feeder at both associated breakers: active transfer becomes 0, even if the remote side remains energized.
 await frame.evaluate(()=>{const p=m.ports.L01.J;for(const id of m.devices[p.ds].requires)m.devices[id].closed=false;render();openRegion('jakarta',true)});
 assert(await hmi.locator('[data-flow-warning="L01"]').count());
 assert(await hmi.locator('[data-flow-warning="L01"]').isVisible());
 assert.equal(await hmi.locator('[data-flow-edge="L01"]').textContent(),'L01 · 0.00 MW');
 const warning=await hmi.locator('[data-flow-warning="L01"]').boundingBox(),mwLabel=await hmi.locator('[data-flow-edge="L01"]').boundingBox();
 assert(warning.x+warning.width<mwLabel.x,'warning left, no overlap');
 await hmi.locator('[data-warning-edge="L01"]').first().click();
 await frame.waitForFunction(()=>page==="bay"&&station==="J"&&detail&&deviceKey===snap.flows.L01.issue.device);
 await hmi.locator('#closeDetail').click();
 await frame.evaluate(()=>{const key=alarmKey(station,G().id,"PDIS1");alarm(key,true,{station,group:G().id,source:"TEST TRIP"});render()});
 await hmi.locator('[data-ack]').click();await hmi.locator('[data-reset-alarms]').click();
 assert(await frame.evaluate(()=>alarmRecords.get(alarmKey(station,G().id,"PDIS1")).active));
 await frame.evaluate(()=>{alarm(alarmKey(station,G().id,"PDIS1"),false);render()});
 await hmi.locator('[data-reset-alarms]').click();
 assert(await frame.evaluate(()=>!alarmRecords.has(alarmKey(station,G().id,"PDIS1"))));
 await frame.evaluate(()=>{m=model();initRegulators(m);alarmRecords.clear();render()});
 await hmi.locator('#brandHome').click();assert.equal(await hmi.locator('#title').innerText(),'Java–Madura–Bali Grid SAS Simulation Demo');
 console.log('PASS generation inspect, equipment drilldown, wheel hierarchy and interrupted MW marker');

 for(const [width,height] of [[1280,720],[1920,1080],[3840,2160]]){
  await page.setViewportSize({width,height});
  for(const count of [0,1,80]){
   await frame.evaluate(count=>{
    alarmRecords.clear();
    for(let i=0;i<count;i++)alarmRecords.set('Layout fixture '+i,{active:i%2===0,ack:false,ts:new Date(1700000000000+i*1000).toISOString(),source:'Layout fixture '+i,station:'J',group:'B01',level:i%2?'warn':'trip'});
    paintLog(true);document.querySelector('#alarmTable').scrollTop=0;
   },count);
   const check=await frame.evaluate(()=>{
    const $r=s=>document.querySelector(s).getBoundingClientRect(),footer=$r('footer'),main=$r('main'),bar=$r('.soe-dock-title'),table=$r('#alarmTable'),head=$r('.alarm-header'),row=$r('#log > *'),el=document.querySelector('#alarmTable');
    const inside=(a,b)=>a.top>=b.top-1&&a.bottom<=b.bottom+1;
    const hit=(s,r)=>document.elementFromPoint(r.left+Math.min(10,r.width/2),r.top+r.height/2)?.closest(s)!=null;
    return {fit:Math.abs(footer.bottom-innerHeight)<2&&main.bottom<=footer.top+1&&inside(bar,footer)&&inside(table,footer)&&inside(head,table)&&table.top>=bar.bottom-1&&row.top>=head.bottom-1&&row.bottom<=table.bottom+1&&hit('.soe-dock-title',bar)&&hit('.alarm-header',head),scroll:el.scrollHeight>el.clientHeight+1,rows:document.querySelectorAll('#log .alarm-row').length};
   });
   assert(check.fit,JSON.stringify({width,height,count,check}));
   assert.equal(check.rows,count);
   assert.equal(check.scroll,count===80);
   if(count===80){
    const bottom=await frame.evaluate(()=>{
     const el=document.querySelector('#alarmTable');el.scrollTop=el.scrollHeight;
     const t=el.getBoundingClientRect(),h=document.querySelector('.alarm-header').getBoundingClientRect(),last=document.querySelector('#log .alarm-row:last-child').getBoundingClientRect();
     return el.scrollTop>0&&Math.abs(h.top-t.top)<2&&last.bottom<=t.bottom+1&&last.top>=h.bottom;
    });
    assert(bottom,'Sticky header / final row at '+width+'x'+height);
   }
  }
  console.log('PASS kiosk '+width+'x'+height+' (0 / 1 / 80 alarms, sticky header and scroll bounds)');
 }
}finally{await browser?.close();await new Promise(r=>server.close(r))}
