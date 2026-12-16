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
