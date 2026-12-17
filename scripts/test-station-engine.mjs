import fs from 'node:fs';
const src=fs.readFileSync(new URL('../public/showroom/index.html',import.meta.url),'utf8');
const geo=src.match(/const geoData=(.*?);\n/s)[1];
const engine=fs.readFileSync(new URL('../public/showroom/station-engine.js',import.meta.url),'utf8');
console.log(JSON.stringify(new Function('const geoData='+geo+';\n'+engine+"const m=model(),checks=[];function ck(n,x){if(!x)throw Error(n);checks.push(n)}for(const g of m.generators)if(g.bus.startsWith(\"bl\"))g.online=false;const normal=solve(m),old=solveReduced(topology(m));\nck(\"all mapped stations\",Object.keys(m.stations).length===m.buses.length);ck(\"every circuit has two physical ends\",m.edges.every(e=>m.ports[e.id]?.[e.a]&&m.ports[e.id]?.[e.b]));\nck(\"unique equipment IDs\",Object.keys(m.devices).every(k=>m.devices[k].id===k));ck(\"all 500 kV groups have 3 independent CBs\",Object.values(m.stations).filter(s=>s.kv===500).every(s=>s.groups.every(g=>g.chain.length===3&&new Set(g.chain.map(c=>c.cb)).size===3)));\nck(\"initial electrical equivalence\",m.edges.every(e=>Math.abs(normal.flows[e.id].mw-old.flows[e.id].mw)<1e-6));ck(\"normal balance\",normal.residual<1e-6&&!normal.conflict);\nconst e=m.edges.find(e=>e.id===\"TR03\"),p=m.ports[e.id][e.a],cb=m.devices[p.ds].requires,remote=m.ports[e.id][e.b];\nck(\"unselected execute rejected\",!!operateCommand(m,null,0));ck(\"DS cannot open with associated CBs closed\",!!selectCommand(m,p.ds,false,0).error);\nlet sel=selectCommand(m,cb[0],false,0);ck(\"select has no mutation\",m.devices[cb[0]].closed&&!sel.error);ck(\"expired select rejected\",!!operateCommand(m,sel,15000));ck(\"one CB opens\",!operateCommand(m,sel,1));ck(\"alternate diameter supply maintained\",Math.abs(solve(m).flows[e.id].mw-normal.flows[e.id].mw)<1e-6);\nck(\"second associated CB opens\",command(m,cb[1],false));ck(\"isolated transformer loses transfer\",solve(m).flows[e.id].interrupted&&Math.abs(solve(m).flows[e.id].mw)<1e-6);ck(\"local DS opens\",command(m,p.ds,false));ck(\"backfeed earth rejected\",!command(m,p.es,true));const rcb=m.devices[remote.ds].requires;rcb.forEach(id=>ck(\"remote breaker opens\",command(m,id,false)));ck(\"remote DS opens\",command(m,remote.ds,false));ck(\"earth switch isolated\",command(m,p.es,true)&&solve(m).states[p.node]===\"grounded\");ck(\"closing DS onto grounded terminal rejected\",!command(m,p.ds,true));ck(\"remote terminal not grounded across transformer\",solve(m).states[remote.node]!==\"grounded\");ck(\"earth removed\",command(m,p.es,false));ck(\"local DS closes\",command(m,p.ds,true));ck(\"remote DS closes\",command(m,remote.ds,true));rcb.forEach(id=>ck(\"remote breaker restores\",command(m,id,true)));ck(\"restoration\",cb.every(id=>command(m,id,true))&&solve(m).live.t150);\nfor(const g of m.generators)g.online=true;let min=Infinity,max=0,residual=0;for(let t=0;t<360;t++){const s=solve(m,t);residual=Math.max(residual,s.residual);for(const e of m.edges){const f=s.flows[e.id];if(e.regionalOnly){if(!Number.isFinite(f.ia)||!Number.isFinite(f.ib)||f.ia<0||f.ib<0||f.ia>1600||f.ib>1600)throw Error(\"regional feeder current\");continue}min=Math.min(min,f.ia,f.ib);max=Math.max(max,f.ia,f.ib)}}ck(\"360-sample current and balance\",min>=0&&max<=2000&&residual<1e-6);\nreturn {checks,min,max,residual,stations:Object.keys(m.stations).length,diameters:Object.values(m.stations).flatMap(s=>s.groups).filter(g=>g.type===\"diameter\").length,bays:Object.values(m.stations).flatMap(s=>s.groups).length,devices:Object.keys(m.devices).length,nodes:Object.keys(m.nodes).length};")(),null,2));


// V5.30: offline cartographic regression, no geometry work in runtime.
const data=JSON.parse(geo);
const polys=path=>[...path.matchAll(/M([^Z]+)Z/g)].map(m=>[...m[1].matchAll(/(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/g)].map(x=>[+x[1],+x[2]]));
function inside(x,y,p){let hit=false;for(let i=0,j=p.length-1;i<p.length;j=i++){const [a,b]=p[i],[c,d]=p[j];if((b>y)!==(d>y)&&x<(c-a)*(y-b)/(d-b)+a)hit=!hit}return hit}
function regionLand(o,region){return data.provinces.filter(p=>p.region===region||region==="jakarta"&&p.region==="west").flatMap(p=>polys(p.path)).some(p=>inside(o.x,o.y,p))}
for(const b of data.buses)if(!regionLand(b,b.mapRegion))throw Error("Offshore station "+b.id);
for(const g of data.generators)if(!regionLand(g,data.buses.find(b=>b.id===g.bus).mapRegion))throw Error("Offshore generator "+g.id);
const baliCable=data.edges.filter(e=>e.kind==="cable"&&[e.a,e.b].some(id=>id.startsWith("bl")));
if(baliCable.length!==1||baliCable[0].a!=="bwh"||baliCable[0].b!=="bl01"||baliCable[0].circuits!==4)throw Error("Bali landing equivalence");
console.log("Geography: all "+(data.buses.length+data.generators.length)+" map symbols on appropriate land; Banyuwangi–Gilimanuk cable equivalent PASS");

// V5.19: power-flow rendering is a projection of the canonical solved snapshot.
const mapHelpers=src.slice(src.indexOf('function alertMark('),src.indexOf('function geography('));
const updateCanvas=src.slice(src.indexOf('function renderCanvas('),src.indexOf('function alertMark('));
const flowResult=new Function('const geoData='+geo+';\n'+engine+'\n'+mapHelpers+'\n'+updateCanvas+`
 const m=model();let snap=solve(m),checks=0;
 function ck(x,name){if(!x)throw Error(name);checks++}
 const fmtMeas=n=>n.toFixed(2);
 const E=id=>m.edges.find(e=>e.id===id), B=id=>m.buses.find(b=>b.id===id);
 const f=snap.flows;
 ck(m.edges.every(e=>!flowWarning(f[e.id])),"normal grid has no false warnings");
 const z=Object.values(f).filter(v=>Math.abs(v.mw)<.005);ck(z.length>0&&z.every(v=>!flowWarning(v)),"healthy zero tie lines");
 ck(transferDirection({...f.L01,mw:500})===1,"forward MW");
 ck(transferDirection({...f.L02,mw:-500})===-1,"reverse MW");
 ck(mapFlowLabel({...f.L01,mw:500}).startsWith("+"),"explicit positive sign");
 ck(mapFlowLabel({...f.L02,mw:-500}).startsWith("-"),"explicit negative sign");
 for(const mw of [NaN,Infinity,0,.49,-.49])ck(transferDirection({...f.L01,mw})===0,"invalid or near-zero flow");
 for(const state of ["off","grounded"])ck(transferDirection({...f.L01,state})===0,"non-live state");
 ck(transferDirection({...f.L01,bState:"off"})===0,"open remote terminal");
 ck(transferDirection({...f.L01,aState:"grounded"})===0,"grounded terminal");
 const line=E("L02"),a=B(line.a),b=B(line.b);snap.flows.L02.mw=-500;
 let marker=flowOverlay(line,a.x,a.y,b.x,b.y,500);
 ck(marker.includes('data-direction="-1"')&&marker.includes('class="power-flow-motion"'),"negative SVG arrow");
 ck(flowOverlay(line,-200,400,100,400,500).includes("translate(56.00 400.00)"),"partly visible line");
 ck(flowOverlay(line,-200,10,-100,10,500)==="","offscreen line");
 ck(flowOverlay(line,20,100,44,100,500).includes('data-short="true"'),"short line remains static");
 // Existing SVG is retained as flow reverses or crosses the deadband.
 let page="java",regionId="jakarta",profile="500",sldRenderKey="",hoverRegion="",mapRenderKey=[page,regionId,profile,...m.edges.map(e=>{const f=snap.flows[e.id];return f.state+":"+f.aState+":"+f.bState+":"+flowWarning(f)+":"+(f.issue?.device||f.issue?.kind||"")}),...m.buses.map(b=>snap.live[b.id]?1:0),...m.generators.map(g=>g.online+":"+snap.local[g.portId].interrupted)].join("|");
 const node={dataset:{powerFlow:"L02",direction:"-1",speed:flowSpeed(f.L02)}}, label={dataset:{flowEdge:"L02"},textContent:mapFlowLabel(f.L02)};
 const $=id=>({querySelectorAll:()=>[]});
 const canvas={querySelectorAll:q=>q==="[data-power-flow]"?[node]:q==="[data-flow-edge]"?[label]:[],set innerHTML(v){throw Error("map rebuilt on MW update")}};
 snap.flows.L02.mw=700;renderCanvas();ck(node.dataset.direction==="1"&&node.dataset.speed==="fast"&&label.textContent==="+700.00 MW","in-place flow reversal");
 snap.flows.L02.mw=0;ck(transferDirection(snap.flows.L02)===0&&mapFlowLabel(snap.flows.L02)==="0.00 MW"&&!flowWarning(snap.flows.L02),"healthy zero is not an alarm");
 // Distributed balancing: every source participates, each island is balanced.
 const normal=solve(m,50),topo=topology(m);
 const gen=topo.generators;
 const fractions=gen.map(g=>normal.generation[g.id]/g.maxMW);
 ck(Math.max(...fractions)-Math.min(...fractions)>.01&&fractions.every(x=>x>=0&&x<=1),"distributed participation");
 ck(normal.residual<1e-6,"balance");
 ck(m.buses.filter(b=>b.mapRegion==="madura").length===4&&m.buses.filter(b=>b.mapRegion==="bali").length===9,"explicit islands");
 ck(m.edges.filter(e=>e.kind==="cable").every(e=>B(e.a).kv===150&&B(e.b).kv===150),"island cable voltage");
 ck(normal.regions.madura.netImport>0&&normal.regions.madura.generation===0,"Madura imported power balance");
 ck(normal.regions.bali.generation>0&&Math.abs(Object.values(normal.regions).reduce((a,r)=>a+r.netImport,0))<1e-6,"regional generation and interchange");
 ck(!m.edges.some(e=>B(e.a).mapRegion!==B(e.b).mapRegion&&[B(e.a),B(e.b)].some(b=>b.mapRegion==="bali"&&b.kv===500)),"no uncommissioned Bali 500kV line");
 ck(m.buses.every(b=>b.p<=0&&!b.source)&&m.generators.length===15,"no fictional station generation");
 ck(Math.abs(normal.totalGeneration+normal.unserved-normal.totalDemand)<1e-6&&normal.unserved===0,"normal served balance");
 ck(m.generators.every(g=>normal.generation[g.id]>=0&&normal.generation[g.id]<=g.maxMW+1e-8),"bounded dispatch");
 const trip=m.generators[0];trip.online=false;const outage=solve(m,50);ck(outage.generation[trip.id]===0&&outage.residual<1e-6&&outage.totalGeneration===normal.totalGeneration,"generator trip redispatch");trip.online=true;
 for(const g of m.generators)g.online=false;const black=solve(m);ck(black.totalGeneration===0&&black.unserved===black.totalDemand&&Object.values(black.flows).every(f=>f.mw===0),"no generator no transfer");
 for(const g of m.generators)g.online=false;m.generators[0].online=true;const short=solve(m);ck(short.unserved>0&&short.totalGeneration<=m.generators[0].maxMW+1e-6&&short.residual<1e-6,"capacity shortage explicitly unserved");
 for(const g of m.generators)g.online=true;
 const e=E("TR03"),p=m.ports[e.id][e.a];
 for(const g of m.generators)if(g.bus.startsWith("bl"))g.online=false;
 for(const cb of m.devices[p.ds].requires)ck(command(m,cb,false),"open transformer breaker");
 ck(transferDirection(solve(m).flows[e.id])===0,"isolated transformer arrow stops");
 const remote=m.ports[e.id][e.b];for(const cb of m.devices[remote.ds].requires)ck(command(m,cb,false),"remote breaker open");ck(command(m,remote.ds,false)&&command(m,p.ds,false)&&command(m,p.es,true),"earth isolated circuit");
 ck(transferDirection(solve(m).flows[e.id])===0,"grounded arrow stops");
 return {checks,branches:m.edges.length,stations:m.buses.length};
`)();
console.log("Power Flow Lite:",flowResult);

const ac=new Function('const geoData='+geo+';\n'+engine+`
 const assert=(x,n)=>{if(!x)throw Error(n)};
 const m=model(),topo=topology(m),dc=solveReduced(topo),s=acSnapshot(topo,dc);
 assert(s.ok,s.reason);assert(s.lossMW>0,"positive series losses");
 assert(Math.abs(s.generationMW-s.demandMW-s.lossMW)<1e-5,"AC system balance");
 for(const [id,b] of Object.entries(s.bus)){
  let p=0,q=0;for(const e of topo.edges){const f=s.branches[e.id];if(!f)continue;if(e.a===id){p+=f.pa;q+=f.qa}if(e.b===id){p+=f.pb;q+=f.qb}}
  assert(Math.abs(p-b.p)<1e-6&&Math.abs(q-b.q)<1e-6,"AC P/Q nodal balance");
 }
 // Independent analytical 2-bus, series reactance, constant PQ load.
 const net={buses:[{id:"a",p:0,kv:500,x:0},{id:"b",p:-100,kv:500,x:0}],generators:[{id:"g",bus:"a",online:true,maxMW:200}],edges:[{id:"e",a:"a",b:"b",x:.2,r:0,aClosed:true,bClosed:true,aDS:true,bDS:true}]};
 const ref=acSnapshot(net),P=.1,Q=P*Math.tan(Math.acos(.98)),X=.2,c=2*Q*X-1,expected=Math.sqrt((-c+Math.sqrt(c*c-4*X*X*(P*P+Q*Q)))/2);
 assert(ref.ok&&Math.abs(ref.voltage.b-expected)<1e-8,"analytical AC voltage");
 assert(Math.abs(ref.branches.e.pb+100)<1e-6&&Math.abs(ref.branches.e.qb+Q*1000)<1e-6,"analytical PQ receiving end");
 assert(generatorSwitch(m,m.generators[0].id,false),"GCB open");const out=acSnapshot(topology(m));assert(out.ok&&!(m.generators[0].id in out.generation),"generator trip AC snapshot");
 for(const g of m.generators)g.online=false;const black=acSnapshot(topology(m));assert(black.ok&&black.generationMW===0&&black.demandMW===0,"blackout has no AC transfer");const g=m.generators[0];m.devices.testEarth={type:"ES",closed:true,a:m.stations[g.bus].A};assert(!generatorSwitch(m,g.id,true)&&!g.online,"grounded generator connection rejected");delete m.devices.testEarth;assert(generatorSwitch(m,g.id,true),"GCB close after earth removed");
 return {lossMW:s.lossMW,generationMW:s.generationMW,demandMW:s.demandMW,residualMW:s.maxMismatch,iterations:s.iterations,analyticalVoltage:ref.voltage.b};
`)();
console.log("AC snapshot + analytical two-bus + nodal P/Q:",ac);

const governor=new Function('const geoData='+geo+';\n'+engine+`
 const m=model(),initial=solve(m),g=m.generators[0],target=Math.round(initial.generation[g.id]*.5);
 const ck=(x,n)=>{if(!x)throw Error(n)};
 ck(setGovernor(m,g.id,target),"valid setpoint");
 let next=solve(m);ck(Math.abs(next.generation[g.id]-target)<1e-7,"reference applied to dispatch");
 ck(Math.abs(next.totalGeneration-initial.totalGeneration)<1e-7&&next.residual<1e-6,"setpoint conserves power");
 ck(m.generators.every(g=>next.generation[g.id]>=0&&next.generation[g.id]<=g.maxMW+1e-6),"bounded generation");
 ck(!setGovernor(m,g.id,-1)&&!setGovernor(m,g.id,g.maxMW+1)&&!setGovernor(m,g.id,NaN),"invalid setpoints rejected");
 ck(generatorSwitch(m,g.id,false),"generator opens");next=solve(m);ck(next.generation[g.id]===0&&!setGovernor(m,g.id,target),"offline setpoint unavailable");
 const two=[{id:"x",maxMW:100,governorMW:100},{id:"y",maxMW:100,governorMW:100}];let d=governorDispatch(two,50);ck(d.x+d.y===50,"overspecified reference balances");
 d=governorDispatch([{id:"x",maxMW:100,governorMW:0},{id:"y",maxMW:100}],180);ck(d.x===80&&d.y===100,"capacity-limited balancing");
 return {target,actual:solve(m).generation[g.id],balanced:next.residual};
`)();
console.log("Governor dispatch, capacity limits and offline validation PASS",governor);

// V5.27: local circuit connectivity is solved, not painted onto a bus.
const localCheck=new Function('const geoData='+geo+';\n'+engine+`
 const m=model(),ck=(x,n)=>{if(!x)throw Error(n)},normal=solve(m);
 ck(Object.values(m.stations).every(s=>m.nodes[s.A].p===0&&m.nodes[s.B].p===0),"no hidden demand on busbars");
 ck(m.generators.every(g=>g.terminal===m.ports[g.portId][g.bus].node&&m.nodes[g.terminal].p===0),"generator tied to actual incomer terminal");
 ck(Object.keys(m.loads).length>=2*m.buses.filter(b=>b.kv===150).length&&Object.values(m.loads).every(l=>m.nodes[l.node].kv===150&&m.nodes[l.node].p===0),"all demand attached to load bay terminals");
 const g=m.generators.find(g=>m.stations[g.bus].kv===500),p=m.ports[g.portId][g.bus],cbs=m.devices[p.ds].requires;
 ck(cbs.length===2&&command(m,cbs[0],false),"incomer breaker opens");
 ck(Math.abs(solve(m).generation[g.id]-normal.generation[g.id])<1e-6,"alternate diameter supply");
 ck(command(m,cbs[1],false),"second breaker opens");let s=solve(m);
 ck(s.generation[g.id]===0&&s.local[g.portId].interrupted&&s.residual<1e-6,"incomer isolated and generation removed");
 cbs.forEach(id=>ck(command(m,id,true),"restore incomer"));
 const l=Object.values(m.loads).find(l=>m.nodes[l.node].kv===150),lp=m.ports[l.id][m.devices[Object.values(m.ports[l.id])[0].ds].station],cb=m.devices[lp.ds].requires[0];
 ck(command(m,cb,false),"load breaker opens");s=solve(m);
 ck(s.local[l.id].mw===0&&s.local[l.id].interrupted&&s.unserved>0&&s.totalGeneration<normal.totalGeneration&&s.residual<1e-6,"load shedding changes solved dispatch");
 ck(command(m,cb,true),"restore load");
 const tr=m.local[l.id],f=tr.feeders[0],base=solve(m);
 ck(command(m,f.cb,false),"20 kV feeder opens");s=solve(m);
 ck(s.local[l.id].feeds[0].mw===0&&s.local[l.id].feeds.slice(1).every(f=>f.mw>0)&&s.endUnserved>0&&s.totalGeneration<base.totalGeneration&&s.residual<1e-6,"individual feeder shedding conserves power");
 ck(command(m,f.cb,true),"restore 20 kV feeder");
 ck(command(m,tr.lvCB,false),"20 kV incomer opens");s=solve(m);
 ck(s.local[l.id].feeds.every(f=>f.mw===0)&&s.local[l.id].mw>0&&Math.abs(s.local[l.id].mw-tr.noLoadMW)<1e-6,"energized transformer retains only core loss");
 ck(command(m,tr.lvCB,true),"restore 20 kV incomer");
 ck(Math.abs(base.totalGeneration-base.endServed-base.distributionLoss)<1e-6&&base.distributionLoss>0,"end-use and distribution loss balance");
 ck(Object.values(base.local).filter(f=>f.loading).every(f=>f.loading<1),"transformer loading bounded in normal case");
 ck(m.buses.filter(b=>b.kv===150).every(b=>Object.values(m.loads).filter(l=>l.station===b.id).length>=2),"at least two transformer units per 150 kV station");
 ck(m.buses.filter(b=>b.kv===500).every(b=>b.p===0),"no demand directly on 500 kV buses");
 ck(generatorSwitch(m,g.id,false)&&solve(m).local[g.portId].interrupted,"GCB opens and warning active");
 ck(generatorSwitch(m,g.id,true),"restore GCB");
 for(const l of Object.values(m.loads))Object.values(m.ports[l.id]).forEach(p=>m.devices[p.ds].closed=false);
 s=solve(m);ck(s.totalGeneration===0&&Math.abs(s.unserved-s.totalDemand)<1e-6&&Object.values(s.flows).every(f=>Math.abs(f.mw)<1e-8),"no connected transformer means no input or transfer");
 return {generatorIncomers:m.generators.length,transformerLoadBanks:Object.keys(m.loads).length,localCircuits:Object.keys(m.local).length,loadShedMW:l.demand};
`)();
console.log("Local circuit electrical connectivity PASS",localCheck);

const plantTest=new Function('const geoData='+geo+';\n'+engine+`
 const m=model(),g=m.generators.find(g=>g.id==="pai"),u=g.units.find(u=>u.id==="3");const check=(x,msg)=>{if(!x)throw Error(msg)};
 check(g.units.map(u=>u.id).join(",")==="1,2,3,5,6,7,8,9","actual Paiton unit enumeration");
 const sum=s=>g.units.reduce((a,u)=>a+unitMW(g,u,s),0);
 const normal=solve(m);check(Math.abs(sum(normal)-normal.generation.pai)<1e-7,"unit outputs sum to plant injection");
 check(unitSwitch(m,g.id,u.id,false),"independent opening");const next=solve(m);
 check(unitMW(g,u,next)===0&&next.generation.pai>0&&next.residual<1e-6&&Math.abs(sum(next)-next.generation.pai)<1e-7,"balanced unit trip");
 check(g.units.every(u=>unitMW(g,u,next)<=u.capacity+1e-7),"capacity limit");
 for(const u of g.units)if(u.online)check(unitSwitch(m,g.id,u.id,false),"remaining trip");
 check(solve(m).generation.pai===0&&solve(m).local[g.portId].interrupted,"all units off");
 check(unitSwitch(m,g.id,"3",true)&&solve(m).generation.pai>0,"single unit restored");
 return {units:g.units.length,initialMW:normal.generation.pai,afterTripMW:next.generation.pai,residual:next.residual};
`)();
console.log("Plant unit dispatch PASS",plantTest);

// V5.34: representative inventory and WIB load profile, including CCGT heat dependency.
const v534=new Function('const geoData='+geo+';\n'+engine+`
 const m=model(),g=m.generators.find(g=>g.id==="gre"),ck=(x,n)=>{if(!x)throw Error(n)};
 ck(g.units.length===12&&g.units.filter(u=>u.label.startsWith("GT")).length===9&&g.units.filter(u=>u.label.startsWith("ST")).length===3,"Gresik GT/ST inventory");
 const results=[];for(const h of [3,12,19]){m.loadHour=h;const s=solve(m);ck(s.residual<1e-6&&s.endUnserved<1e-6,"balanced daily demand");ck(s.regions.jakarta.demand>s.regions.central.demand&&s.regions.jakarta.demand>s.regions.east.demand,"western load concentration");results.push({h,demand:s.endDemand,westShare:(s.regions.jakarta.demand+s.regions.west.demand)/s.endDemand,residual:s.residual})}
 ck(results[2].demand>results[1].demand&&results[1].demand>results[0].demand,"evening peak and morning valley");
 for(const u of g.units.filter(u=>u.block==="Block 1"&&u.label.startsWith("GT")))ck(unitSwitch(m,g.id,u.id,false),"GT switch");
 const st=g.units.find(u=>u.id==="10"),out=solve(m);ck(unitMW(g,st,out)===0&&out.generation.gre>0,"no steam power without GT heat source; other blocks operating");
 ck(Math.abs(g.units.reduce((a,u)=>a+unitMW(g,u,out),0)-out.generation.gre)<1e-7,"unit sum balanced");
 return results;
`)();
console.log("V5.34 daily profile and Gresik inventory PASS",v534);
