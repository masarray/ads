import {createRequire} from 'node:module';
import {mkdir} from 'node:fs/promises';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.SHOWROOM_PLAYWRIGHT);
const browser=await chromium.launch({headless:true});
try{
 const page=await browser.newPage({viewport:{width:1920,height:1080}});
 const errors=[];page.on("pageerror",e=>errors.push(String(e)));
 await page.goto("http://127.0.0.1:8765/showroom/");
 await page.locator('[data-station="J"]').click();await page.locator('#bayTabs [data-bay="B01"]').waitFor();
 await mkdir('showroom-evidence',{recursive:true});await page.screenshot({path:'showroom-evidence/station-J.png'});
 await page.locator('#bayTabs [data-bay="B01"]').click();await page.screenshot({path:'showroom-evidence/bay-J-B01.png'});
 await page.locator('rect[data-device="J/B01/CB-01"]').last().click();
 await page.locator('[data-select="open"]').click();if(!await page.evaluate(()=>m.devices['J/B01/CB-01'].closed))throw Error('SELECT mutated device');await page.locator('#confirm').click();await page.locator('.sbo-status').filter({hasText:'SUCCESS'}).waitFor();
 await page.screenshot({path:'showroom-evidence/sbo.png'});await page.locator('#closeDetail').click();
 if(await page.evaluate(()=>m.devices['J/B01/CB-01'].closed))throw Error('EXECUTE did not mutate canonical state');
 await page.locator('[data-nav="java"]').click();await page.locator('[data-station="J"]').click();await page.locator('#bayTabs [data-bay="B01"]').click();if(await page.evaluate(()=>m.devices['J/B01/CB-01'].closed))throw Error('Navigation lost switching state');
 for(const id of await page.evaluate(()=>m.buses.map(b=>b.id))){
  await page.evaluate(id=>openStation(id),id);
  for(const bay of await page.evaluate(()=>S().groups.map(g=>g.id))){
   await page.locator('#bayTabs [data-bay="'+bay+'"]').click();
   if(!await page.locator('#canvas [data-device]').count())throw Error(id+'/'+bay+' missing devices');
  }
 }
 if(errors.length)throw Error(errors.join('\n'));
 await page.evaluate(()=>openStation("j150"));await page.screenshot({path:'showroom-evidence/station-150.png'});
 await page.setViewportSize({width:1280,height:720});await page.evaluate(()=>openStation('J'));await page.screenshot({path:'showroom-evidence/station-720p.png'});
 if(errors.length)throw Error(errors.join('\n'));console.log('All station/bay routes, SBO selection/execute persistence and screenshots passed');
}finally{await browser.close()}
