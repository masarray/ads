// Public inventories (see V5.34.md). Ratings are nameplate; dispatch is scaled
// to the capacity represented by this reduced teaching network.
const PAITON_UNITS=[[1,400],[2,400],[3,815],[5,610],[6,610],[7,615],[8,615],[9,660]];
const GRESIK_UNITS=[1,2,3].flatMap(b=>[[b+"1",112,"GT "+b+"1","Block "+b],[b+"2",112,"GT "+b+"2","Block "+b],[b+"3",112,"GT "+b+"3","Block "+b],[b+"0",189,"ST "+b+"0","Block "+b]]);
const PLANT_INVENTORY={
 pai:PAITON_UNITS,bat:[[1,1000],[2,1000]],cir:Array.from({length:8},(_,i)=>[i+1,126]),
 sur:[[1,400],[2,400],[3,400],[4,400],[5,600],[6,600],[7,600]],
 gre:GRESIK_UNITS,sag:Array.from({length:4},(_,i)=>[i+1,175]),
 jawa1:[[1,880,"Block 1"],[2,880,"Block 2"]],
 cire:[[1,660],[2,1000]],tjb:[[1,660],[2,660],[3,660],[4,660],[5,1000],[6,1000]],
 cil:[[1,300],[2,300],[3,660],[4,1000]],
 mtaw:[[1,1,"Block 1"],[2,1,"Block 2"],[3,1,"Block 3"],[4,1,"Block 4"],[5,1,"Block 5"]],
 mkar:[[1,1,"Block 1"],[2,1,"Block 2"],[3,1,"Block 3"]],
 bcel:[[1,142],[2,142],[3,142]]
};
const BLOCK_EQUIVALENTS=new Set(["mtaw","mkar","jawa1"]);
function plantUnits(g){const list=PLANT_INVENTORY[g.id]||[[1,g.maxMW,"Equivalent unit"]],sum=list.reduce((a,u)=>a+u[1],0),unknown=["mtaw","mkar"].includes(g.id),cap=unknown?g.maxMW:Math.min(g.maxMW,sum);return list.map(([id,rating,label,block])=>({id:String(id),label:label||"UNIT "+id,block,rating:unknown?null:rating,capacity:cap*rating/sum,online:true,equivalent:!PLANT_INVENTORY[g.id]||BLOCK_EQUIVALENTS.has(g.id)}))}
function wibHour(ms=Date.now()){return ((ms/3600000+7)%24+24)%24}
// Normalized evening peak, daytime commercial shoulder and overnight valley.
// Interpolation is continuous; the profile is a teaching approximation, not measured telemetry.
const DAILY_LOAD=[.72,.68,.65,.64,.65,.69,.75,.81,.87,.91,.94,.95,.94,.92,.92,.94,.97,.99,1,1,.98,.92,.85,.78,.72];
function loadProfile(hour,kind){if(!Number.isFinite(hour))return 1;const h=(hour%24+24)%24,i=Math.floor(h),f=h-i,base=DAILY_LOAD[i]*(1-f)+DAILY_LOAD[i+1]*f;
 const business=Math.exp(-(((h-11)/4)**2)),evening=Math.exp(-(((h-19)/3)**2));
 return Math.min(1,base+(kind==="Commercial"?.05*business-.05*evening:kind==="Industrial"?.06*(1-base):kind==="Residential"?-.04*business+.025*evening:0))}
function unitOnline(g,u){return g.online&&u.online}
function effectiveUnitCapacity(g,u){if(!unitOnline(g,u))return 0;if(g.id==="gre"&&u.label.startsWith("ST ")){const gt=g.units.filter(v=>v.block===u.block&&v.label.startsWith("GT "));return u.capacity*gt.filter(v=>unitOnline(g,v)).length/gt.length}return u.capacity}
function availableMW(g){return g.units?g.units.reduce((a,u)=>a+effectiveUnitCapacity(g,u),0):g.online?g.maxMW:0}
function unitMW(g,u,snapshot){const cap=availableMW(g);return cap&&unitOnline(g,u)?(snapshot.generation[g.id]||0)*effectiveUnitCapacity(g,u)/cap:0}
function unitSwitch(m,id,uid,on){const g=m.generators.find(x=>x.id===id),u=g?.units.find(x=>x.id===uid);if(!u||typeof on!=="boolean"||unitOnline(g,u)===on)return false;if(g.units.length===1)return generatorSwitch(m,id,on);
 const prior=g.units.map(x=>x.online),master=g.online;u.online=on;if(on&&!master){g.online=true;for(const other of g.units)if(other!==u)other.online=false}
 if(on&&solve(m).conflict){g.units.forEach((x,i)=>x.online=prior[i]);g.online=master;return false}return true}
// V5.3: canonical synthetic station node-breaker graph, reduced DC model.
function model(){
 const m={buses:geoData.buses.map(b=>({...b})),edges:geoData.edges.map(e=>({...e})),generators:geoData.generators.map(g=>({...g,units:plantUnits(g)})),nodes:{},devices:{},stations:{},ports:{},local:{},loads:{}};
 // Shift the equivalent load centres westward without inventing additional live substations.
 const loadScale={jakarta:1.80,west:.78,central:.94,east:.93,bali:1,madura:1};
 for(const b of m.buses)if(b.p<0)b.p*=loadScale[b.mapRegion]??1;
 const node=(s,id,p=0,source=false)=>{const n=s.id+"/"+id;m.nodes[n]={id:n,kv:s.kv,x:s.x,p,source};return n};
 const dev=(s,g,name,type,a,b,closed=true)=>{const id=s.id+"/"+g.id+"/"+name;m.devices[id]={id,name,type,a,b,closed,station:s.id,group:g.id,requires:[]};g.devices.push(id);return id};
 const req=(id,cb)=>m.devices[id].requires=cb;
 function chain(s,g,name,a,b){const n1=node(s,g.id+"/"+name+"/1"),n2=node(s,g.id+"/"+name+"/2");const d1=dev(s,g,"DS-"+name+"A","DS",a,n1),cb=dev(s,g,"CB-"+name,"CB",n1,n2),d2=dev(s,g,"DS-"+name+"B","DS",n2,b);req(d1,[cb]);req(d2,[cb]);return {a,b,n1,n2,d1,cb,d2}}
 function port(s,g,e,tap,slot,requires){if(!e)return null;const n=node(s,g.id+"/terminal"+slot),ds=dev(s,g,"DS-L"+slot,"DS",tap,n),es=dev(s,g,"ES-L"+slot,"ES",n,null,false);req(ds,requires);req(es,[ds]);const p={edge:e.id,station:s.id,group:g.id,slot,node:n,tap,ds,es,remote:e.a===s.id?e.b:e.a};(m.ports[e.id]??={})[s.id]=p;return p}
 for(const s of m.buses){const A=node(s,"BUS-A",0,false),B=node(s,"BUS-B"),st=m.stations[s.id]={id:s.id,kv:s.kv,A,B,groups:[]};const edges=m.edges.filter(e=>e.a===s.id||e.b===s.id).sort((a,b)=>Number(a.extension||0)-Number(b.extension||0)||Number(a.id.startsWith("TR"))-Number(b.id.startsWith("TR"))||a.id.localeCompare(b.id));
  if(s.kv===500){const base=edges.filter(e=>!e.extension),extra=edges.filter(e=>e.extension===true),added=edges.filter(e=>e.extension===2),regional=edges.filter(e=>e.extension===3),pairs=[];for(const list of [base,extra,added,regional])for(let i=0;i<list.length;i+=2)pairs.push(list.slice(i,i+2));for(let i=0;i<pairs.length;i++){const pair=pairs[i],g={id:"B"+String(i+1).padStart(2,"0"),type:"diameter",devices:[],ports:[]};st.groups.push(g);const t1=node(s,g.id+"/T1"),t2=node(s,g.id+"/T2");g.chain=[chain(s,g,"01",A,t1),chain(s,g,"02",t1,t2),chain(s,g,"03",t2,B)];const spareTop=!pair[1]&&pair[0].id.startsWith("TR");g.ports=[port(s,g,spareTop?null:pair[0],t1,1,[g.chain[0].cb,g.chain[1].cb]),port(s,g,spareTop?pair[0]:pair[1],t2,2,[g.chain[1].cb,g.chain[2].cb])];}}
  else{for(let i=0;i<edges.length;i++){const g={id:"B"+String(i+1).padStart(2,"0"),type:"feeder",devices:[],ports:[]};st.groups.push(g);const j=node(s,g.id+"/selector"),t=node(s,g.id+"/tap"),da=dev(s,g,"DS-A","DS",A,j),db=dev(s,g,"DS-B","DS",B,j,false),cb=dev(s,g,"CB-01","CB",j,t);req(da,[cb]);req(db,[cb]);g.selector={da,db,cb,j,t};g.ports=[port(s,g,edges[i],t,1,[cb])];}
   const g={id:"C01",type:"coupler",devices:[],ports:[]};st.groups.push(g);g.chain=[chain(s,g,"01",A,B)];}
  // Append dedicated local circuits without renumbering existing equipment.
  const local=m.generators.filter(g=>g.bus===s.id).map(g=>({id:"GEN-"+g.id,a:s.id,b:s.id,kind:"generator",generator:g.id,name:g.kind+" "+g.name}));
  if(s.p<0){
   const count=Math.max(2,Math.ceil(-s.p/43)); // 60 MVA, PF ~0.95, operational headroom
   for(let i=0;i<count;i++){const demand=-s.p/count;local.push({id:"LOAD-"+s.id+(i?("-"+(i+1)):""),a:s.id,b:s.id,kind:"load",name:"TR "+(i+1)+" · 150/20 kV",demand,ratingMVA:60,zPU:.125,rPU:.22/60,noLoadMW:.038,fullLoadMW:.22,feeders:[.32,.28,.23,.17].map((weight,j)=>({id:j+1,weight,pf:[.95,.96,.92,.97][j],kind:["Residential","Commercial","Industrial","Mixed"][j],rOhm:[.16,.13,.10,.20][j],xOhm:[.18,.16,.12,.20][j]}))})}
  }
  const attach=(c,p)=>{if(!c)return;m.local[c.id]=c;p.local=c.kind;if(c.kind==="generator"){const g=m.generators.find(g=>g.id===c.generator);g.portId=c.id;g.terminal=p.node}else{const group=m.stations[s.id].groups.find(g=>g.id===p.group);
   const lv=node({...s,kv:20},group.id+"/LV"),lvBus=node({...s,kv:20},group.id+"/LV-BUS");
   m.nodes[lv].localLV=true;m.nodes[lvBus].localLV=true;
   const lvCB=dev(s,group,"CB-LV","CB",lv,lvBus);m.devices[lvCB].localLV=true;
   for(const f of c.feeders){const fn=node({...s,kv:20},group.id+"/F"+f.id);m.nodes[fn].localLV=true;f.node=fn;f.cb=dev(s,group,"CB-F"+f.id,"CB",lvBus,fn);m.devices[f.cb].localLV=true}
   c.lv=lv;c.lvBus=lvBus;c.lvCB=lvCB;
   m.loads[c.id]={id:c.id,node:p.node,station:s.id,demand:c.demand};}};
  if(s.kv===500)for(let i=0;i<local.length;i+=2){const pair=local.slice(i,i+2);if(pair.length===1&&pair[0].kind==="load")pair.unshift(null);const g={id:"G"+String(i/2+1).padStart(2,"0"),type:"diameter",devices:[],ports:[]};st.groups.push(g);
   const t1=node(s,g.id+"/T1"),t2=node(s,g.id+"/T2");g.chain=[chain(s,g,"01",A,t1),chain(s,g,"02",t1,t2),chain(s,g,"03",t2,B)];
   g.ports=[port(s,g,pair[0],t1,1,[g.chain[0].cb,g.chain[1].cb]),port(s,g,pair[1],t2,2,[g.chain[1].cb,g.chain[2].cb])];pair.forEach((c,j)=>attach(c,g.ports[j]));
  }else for(let i=0;i<local.length;i++){const c=local[i],g={id:"G"+String(i+1).padStart(2,"0"),type:"feeder",devices:[],ports:[]};st.groups.push(g);
   const j=node(s,g.id+"/selector"),t=node(s,g.id+"/tap"),da=dev(s,g,"DS-A","DS",A,j),db=dev(s,g,"DS-B","DS",B,j,false),cb=dev(s,g,"CB-01","CB",j,t);req(da,[cb]);req(db,[cb]);g.selector={da,db,cb,j,t};g.ports=[port(s,g,c,t,1,[cb])];attach(c,g.ports[0]);
  }
 }
 m.busById=Object.fromEntries(m.buses.map(b=>[b.id,b]));m.edgeById=Object.fromEntries(m.edges.map(e=>[e.id,e]));
 return m;
}
function topology(m,t=0){
 const parent=Object.fromEntries(Object.keys(m.nodes).map(id=>[id,id]));
 const root=id=>{while(parent[id]!==id){parent[id]=parent[parent[id]];id=parent[id]}return id};
 for(const d of Object.values(m.devices))if(!d.localLV&&d.type!=="ES"&&d.closed){const a=root(d.a),b=root(d.b);if(a!==b)parent[b]=a}
 const roots=Object.fromEntries(Object.keys(parent).map(id=>[id,root(id)])),buses=new Map();
 for(const n of Object.values(m.nodes)){if(n.localLV)continue;const id=roots[n.id];let b=buses.get(id);if(!b){b={id,kv:n.kv,x:n.x,p:0,source:false};buses.set(id,b)}b.p+=n.p;b.source||=n.source;}
 const edges=m.edges.map(e=>({...e,a:roots[m.ports[e.id][e.a].node],b:roots[m.ports[e.id][e.b].node],aClosed:true,bClosed:true,aDS:true,bDS:true,ground:false}));
 const generators=m.generators.map(g=>({...g,online:availableMW(g)>0,maxMW:availableMW(g),bus:roots[g.terminal]}));
 const loads={};
 for(const l of Object.values(m.loads)){
  const c=m.local[l.id],root=roots[l.node],n=m.nodes[l.node];
  const profile=1;
  const feeds=c.feeders.map(f=>({...f,demand:l.demand*f.weight*profile*loadProfile(m.loadHour,f.kind),closed:m.devices[c.lvCB].closed&&m.devices[f.cb].closed}));
  const endDemand=feeds.reduce((sum,f)=>sum+f.demand,0),P=feeds.reduce((sum,f)=>sum+(f.closed?f.demand:0),0),Q=feeds.reduce((sum,f)=>sum+(f.closed?f.demand*Math.tan(Math.acos(f.pf)):0),0);
  const feederLoss=feeds.reduce((sum,f)=>sum+(f.closed?((f.demand/f.pf)**2/400)*f.rOhm:0),0);
  const loadMVA=Math.hypot(P+feederLoss,Q),cu=c.fullLoadMW*(loadMVA/c.ratingMVA)**2,core=c.noLoadMW;
  // Exact radial reduction for active input balance; downstream voltage/loss estimates are bounded.
  const loss=core+cu+feederLoss;const input=P+loss;
  loads[c.id]={root,feeds,endDemand,P,Q,loadMVA,loss,input,feederLoss,transformerLoss:core+cu};
  const b=buses.get(root);b.fixedDemand=(b.fixedDemand||0)+input;// Lumped local reactive compensation (target 0.99 PF at 150 kV); actual LV feeder Q retained.
  b.qDemand=(b.qDemand||0)+Math.min(Q,P*Math.tan(Math.acos(.99)));
 }
 return {roots,buses:[...buses.values()],edges,generators,loads};
}
// Governor setpoints are steady-state active-power references, not a dynamic turbine model.
// Unassigned units balance remaining demand; all injections stay within unit capacity.
function governorDispatch(units,supply){
 const out={},manual=units.filter(g=>Number.isFinite(g.governorMW)),auto=units.filter(g=>!Number.isFinite(g.governorMW));
 let assigned=0;for(const g of manual){out[g.id]=Math.max(0,Math.min(g.maxMW,g.governorMW));assigned+=out[g.id]}
 const autoCap=auto.reduce((a,g)=>a+g.maxMW,0),autoSupply=Math.min(autoCap,Math.max(0,supply-assigned));
 let remaining=autoSupply, eligible=auto.slice();for(const g of auto)out[g.id]=0;
 while(eligible.length&&remaining>1e-9){const w=eligible.reduce((a,g)=>a+g.maxMW*(g.dispatchWeight||1),0),over=eligible.filter(g=>remaining*g.maxMW*(g.dispatchWeight||1)/w>=g.maxMW);
  if(!over.length){for(const g of eligible)out[g.id]=remaining*g.maxMW*(g.dispatchWeight||1)/w;break}
  for(const g of over){out[g.id]=g.maxMW;remaining-=g.maxMW}eligible=eligible.filter(g=>!over.includes(g))
 }
 const delta=supply-Object.values(out).reduce((a,v)=>a+v,0);
 if(Math.abs(delta)>1e-9){const room=units.reduce((a,g)=>a+(delta>0?g.maxMW-out[g.id]:out[g.id]),0);if(room>0)for(const g of units){const share=delta>0?g.maxMW-out[g.id]:out[g.id];out[g.id]=Math.max(0,Math.min(g.maxMW,out[g.id]+delta*share/room))}}
 return out;
}
function setGovernor(m,id,mw){
 const g=m.generators.find(g=>g.id===id);
 if(!g||!availableMW(g)||!Number.isFinite(mw)||mw<0||mw>availableMW(g))return false;
 g.governorMW=mw;return true;
}
function solveReduced(m,t=0){
 const bus=new Map(m.buses.map(b=>[b.id,b])), adj=new Map(m.buses.map(b=>[b.id,[]]));const active=m.edges.filter(e=>e.aClosed&&e.bClosed&&e.aDS&&e.bDS&&!e.ground);
 for(const e of active){adj.get(e.a).push(e.b);adj.get(e.b).push(e.a)}
 const seen=new Set(),theta={},live={},inj={},flows={},islands=[],generation={},demandByBus={},servedByBus={};
 const generators=m.generators||[];
 for(const g of generators)generation[g.id]=0;
 for(const b of m.buses){if(seen.has(b.id))continue;let q=[b.id];seen.add(b.id);for(let i=0;i<q.length;i++)for(const n of adj.get(q[i]))if(!seen.has(n)){seen.add(n);q.push(n)}
 const members=new Set(q),units=generators.filter(g=>g.online&&g.maxMW>0&&members.has(g.bus)),capacity=units.reduce((a,g)=>a+g.maxMW,0),slack=units[0]?.bus,energized=capacity>0;
 let demand=0;
 for(const id of q){const v=bus.get(id);const d=Math.max(0,-v.p)+(v.fixedDemand||0);demandByBus[id]=d;demand+=d;live[id]=energized;theta[id]=0;inj[id]=0;}
 const supply=Math.min(capacity,demand),served=demand>0?supply/demand:0;
 for(const id of q){servedByBus[id]=demandByBus[id]*served;inj[id]=-servedByBus[id]}
 if(energized){
 // Bounded proportional dispatch among online equivalent plants. Reference is not an unlimited generator.
 const dispatch=governorDispatch(units,supply);for(const g of units){generation[g.id]=dispatch[g.id];inj[g.bus]+=generation[g.id]}
 inj[slack]-=q.reduce((a,id)=>a+inj[id],0);
 const ids=q.filter(id=>id!==slack), idx=new Map(ids.map((id,i)=>[id,i])),n=ids.length;
 const a=ids.map((id,i)=>Array.from({length:n+1},(_,j)=>j===n?inj[id]/1000:0));
 for(const e of active){if(!members.has(e.a)||!members.has(e.b))continue;const i=idx.get(e.a),j=idx.get(e.b),y=1/e.x;if(i!==undefined){a[i][i]+=y;if(j!==undefined)a[i][j]-=y}if(j!==undefined){a[j][j]+=y;if(i!==undefined)a[j][i]-=y}}
 for(let i=0;i<n;i++){let k=i;for(let j=i+1;j<n;j++)if(Math.abs(a[j][i])>Math.abs(a[k][i]))k=j;[a[i],a[k]]=[a[k],a[i]];const p=a[i][i];if(Math.abs(p)<1e-10)throw Error("Singular island");for(let r=i+1;r<n;r++){const f=a[r][i]/p;if(!f)continue;a[r][i]=0;for(let j=i+1;j<=n;j++)a[r][j]-=f*a[i][j]}}
 for(let i=n-1;i>=0;i--){let v=a[i][n];for(let j=i+1;j<n;j++)v-=a[i][j]*theta[ids[j]];theta[ids[i]]=v/a[i][i]}}
 islands.push({ids:q,energized,slack,demand,generation:supply,unserved:demand-supply,reserve:capacity-supply});
 }
 for(const e of m.edges){const a=bus.get(e.a),b=bus.get(e.b),mw=e.aClosed&&e.bClosed&&e.aDS&&e.bDS&&!e.ground&&live[e.a]&&live[e.b]?(theta[e.a]-theta[e.b])/e.x*1000:0;const energized=(e.aClosed&&e.aDS&&live[e.a])||(e.bClosed&&e.bDS&&live[e.b]);const state=e.ground?"grounded":energized?"live":"off";const amps=kv=>Math.abs(mw)*1000/(Math.sqrt(3)*kv*.98);flows[e.id]={mw,state,ia:amps(a.kv),ib:amps(b.kv)};}
 const net={...inj};for(const e of m.edges){net[e.a]-=flows[e.id].mw;net[e.b]+=flows[e.id].mw}const residual=Math.max(0,...Object.values(net).map(Math.abs));
 return {live,flows,inj,islands,residual,generation,demandByBus,servedByBus,totalGeneration:islands.reduce((a,i)=>a+i.generation,0),totalDemand:islands.reduce((a,i)=>a+i.demand,0),unserved:islands.reduce((a,i)=>a+i.unserved,0),reserve:islands.reduce((a,i)=>a+i.reserve,0)};
}

function solve(m,t=0){
 const topo=topology(m,t),res=solveReduced(topo,t),states={},groundRoots=new Set();
 const adj=new Map(topo.buses.map(b=>[b.id,[]]));
 for(let i=0;i<topo.edges.length;i++){const e=topo.edges[i],orig=m.edges[i],a=m.nodes[m.ports[e.id][orig.a].node],b=m.nodes[m.ports[e.id][orig.b].node];if(a.kv===b.kv){adj.get(e.a).push(e.b);adj.get(e.b).push(e.a)}}
 const q=[];for(const d of Object.values(m.devices))if(d.type==="ES"&&d.closed){const r=topo.roots[d.a];if(!groundRoots.has(r)){groundRoots.add(r);q.push(r)}}
 for(let i=0;i<q.length;i++)for(const r of adj.get(q[i]))if(!groundRoots.has(r)){groundRoots.add(r);q.push(r)}
 for(const [id,r] of Object.entries(topo.roots))states[id]=groundRoots.has(r)?"grounded":res.live[r]?"live":"off";
 const live={},flows={};for(const st of Object.values(m.stations))live[st.id]=states[st.A]==="live"||states[st.B]==="live";
 // A disconnected busbar does not necessarily interrupt a diameter: two line terminals
 // can still be tied through its middle CB. Count actual station ports on each root.
 const portCount=new Map();for(const entries of Object.values(m.ports))for(const p of Object.values(entries)){const root=topo.roots[p.node],k=p.station+"/"+root;portCount.set(k,(portCount.get(k)||0)+1)}
 function terminal(p){const st=m.stations[p.station],root=topo.roots[p.node],state=states[p.node],bus=root===topo.roots[st.A]||root===topo.roots[st.B],connected=bus||(portCount.get(p.station+"/"+root)||0)>1;
  const opens=[p.ds,...m.devices[p.ds].requires].filter(id=>!m.devices[id].closed);
  const device=state==="grounded"&&m.devices[p.es].closed?p.es:!connected?(opens[0]||null):null;
  return {station:p.station,group:p.group,connected,bus,state,device,opens}
 }
 function terminalIssue(t){if(t.state==="grounded")return {...t,kind:"grounded",reason:"GROUNDED TERMINAL"};if(!t.connected)return {...t,kind:"open",reason:t.device?"OPEN / ISOLATED TERMINAL":"ISOLATED TERMINAL"};if(t.state!=="live")return {...t,kind:"off",reason:"TERMINAL DE-ENERGIZED"};return null}
 for(const e of m.edges){const a=terminal(m.ports[e.id][e.a]),b=terminal(m.ports[e.id][e.b]),rf=res.flows[e.id],rating=e.ratingMVA??(e.id.startsWith("TR")?500:Math.min(m.stations[e.a].kv,m.stations[e.b].kv)===150?400:1800),overload=Math.abs(rf.mw)/.98>rating;
  const issues=[terminalIssue(a),terminalIssue(b)].filter(Boolean),interrupted=issues.length>0;
  const issue=issues.find(i=>i.device)||issues[0]||(overload?{...a,kind:"overload",reason:"MODELED THERMAL RATING EXCEEDED",device:null}:null);
  flows[e.id]={...rf,rating,overload,interrupted,issue,issues,terminals:[a,b],state:a.state==="grounded"||b.state==="grounded"?"grounded":a.state==="live"||b.state==="live"?"live":"off",aState:a.state,bState:b.state}
 }
 const regions={};for(const b of m.buses)regions[b.mapRegion]??={generation:0,demand:0,served:0,available:0,unserved:0,netImport:0,loss:0};
 const local={};let endDemand=0,endServed=0,distributionLoss=0;
 for(const c of Object.values(m.local)){const p=m.ports[c.id][c.a],t=terminal(p),root=topo.roots[p.node],connected=t.connected,state=t.state,gen=c.kind==="generator"?m.generators.find(g=>g.id===c.generator):null;
  if(gen){const mw=-(res.generation[gen.id]||0),issue=!availableMW(gen)?{...t,kind:"generator",reason:"GENERATOR GCB OPEN",generator:gen.id,device:null}:terminalIssue(t);local[c.id]={mw,demand:0,connected,state,issue,interrupted:!!issue,aState:state,bState:state};continue}
  const r=topo.loads[c.id],ratio=state==="live"&&res.demandByBus[root]>0?Math.min(1,res.servedByBus[root]/res.demandByBus[root]):0;
  const served=r.P*ratio,loss=r.loss*ratio,mw=r.input*ratio,q=r.Q*ratio,apparent=Math.hypot(mw,q),loading=apparent/c.ratingMVA;
  const lvLive=state==="live"&&m.devices[c.lvCB].closed;
  const voltage=state==="live"?20*Math.max(.8,1-c.rPU*(served/c.ratingMVA)-Math.sqrt(c.zPU**2-c.rPU**2)*(q/c.ratingMVA)):0;
  states[c.lv]=state;states[c.lvBus]=lvLive?"live":state==="grounded"?"off":"off";
  const feeds=r.feeds.map(f=>{states[f.node]=lvLive&&f.closed?"live":"off";return {...f,mw:lvLive&&f.closed?f.demand*ratio:0,state:states[f.node]}});
  const issue=terminalIssue(t)||(!m.devices[c.lvCB].closed?{...t,kind:"lv",reason:"20 KV INCOMER OPEN",device:c.lvCB}:null)||(()=>{const f=feeds.find(f=>!f.closed);return f?{...t,kind:"feeder",reason:"20 KV FEEDER OPEN",device:f.cb}:null})()||(r.endDemand-served>1e-6?{...t,kind:"unserved",reason:"UNSERVED DEMAND",device:null}:null)||(loading>1?{...t,kind:"overload",reason:"TRANSFORMER OVERLOAD",device:null}:null);
  local[c.id]={issue,mw,served,loss,transformerLoss:r.transformerLoss*ratio,feederLoss:r.feederLoss*ratio,q,apparent,loading,voltage,feeds,demand:r.endDemand,connected,state,interrupted:!!issue&&issue.kind!=="overload",overload:loading>1,aState:state,bState:state};
  const region=regions[m.busById[c.a].mapRegion];region.demand+=r.endDemand;region.served+=served;region.loss+=loss;
  endDemand+=r.endDemand;endServed+=served;distributionLoss+=loss;
 }
 for(const g of m.generators){const b=m.busById[g.bus],r=regions[b.mapRegion];r.generation+=res.generation[g.id]||0;r.available+=availableMW(g);}
 for(const r of Object.values(regions)){r.unserved=r.demand-r.served;r.netImport=r.served+r.loss-r.generation;}
 return {...res,roots:topo.roots,regions,live,flows:{...flows,...local},local,states,endDemand,endServed,distributionLoss,endUnserved:endDemand-endServed,conflict:[...groundRoots].some(r=>res.live[r]),reducedNodes:topo.buses.length};
}
function checkCommand(m,id,on){
 const d=m.devices[id];if(!d||typeof on!=="boolean")return "Unknown equipment";
 if(d.closed===on)return "Already in requested position";
 if(d.type==="DS"&&d.requires.some(k=>m.devices[k].closed))return "Associated breaker(s) must be OPEN (training interlock)";
 if(on&&d.type!=="ES"){const s=solve(m).states;if(s[d.a]==="grounded"||s[d.b]==="grounded")return "Grounded terminal";}
 if(d.type==="ES"&&on){if(d.requires.some(k=>m.devices[k].closed))return "Local disconnector must be OPEN";if(solve(m).states[d.a]==="live")return "Terminal remains energized";}
 if(on){d.closed=true;try{if(solve(m).conflict)return "Grounded section would be energized"}finally{d.closed=false}}
 return "";
}
function command(m,id,on){if(checkCommand(m,id,on))return false;m.devices[id].closed=on;return true}
function selectCommand(m,id,on,now){const error=checkCommand(m,id,on);return error?{error}:{id,on,expires:now+15000}}
function operateCommand(m,selection,now){if(!selection)return "No selection";if(now>=selection.expires)return "Selection timeout";const error=checkCommand(m,selection.id,selection.on);return error||(!command(m,selection.id,selection.on)?"Operation rejected":"")}


// MW sign is relative to edge a -> b, never a geographic compass direction.
// Both terminals must be energized; one-ended charging/open or grounded lines
// carry no simulated active transfer. A 0.5 MW display deadband prevents jitter.
function flowWarning(flow){return !!flow&&(!!flow.issue||!!flow.interrupted||!!flow.overload||flow.state==="off"||flow.state==="grounded")}
function transferDirection(flow){
 return flow?.state==="live"&&flow.aState==="live"&&flow.bState==="live"&&Number.isFinite(flow.mw)&&Math.abs(flow.mw)>=0.5?Math.sign(flow.mw):0;
}

// V5.25: bounded, on-demand AC snapshot. Independent from the live DC scenario,
// so a divergent or infeasible AC case never contaminates switching indications.
function acSnapshot(m,dc=solveReduced(m)){
 const result={ok:true,reason:"",lossMW:0,voltage:{},angle:{},branches:{},generation:{},bus:{},maxMismatch:0,iterations:0};
 const fail=reason=>({ok:false,reason});
 const bus=new Map(m.buses.map(b=>[b.id,b])), active=m.edges.filter(e=>e.aClosed&&e.bClosed&&e.aDS&&e.bDS&&!e.ground);
 const pf=.98, tq=Math.tan(Math.acos(pf)),base=1000;
 for(const island of dc.islands){
  if(!island.energized){for(const id of island.ids)result.voltage[id]=0;continue}
  if(island.unserved>1e-6)return fail("Insufficient generation for the AC case");
  const ids=island.ids,n=ids.length,idx=new Map(ids.map((id,i)=>[id,i])),sl=idx.get(island.slack);
  const gens=(m.generators||[]).filter(g=>g.online&&g.maxMW>0&&idx.has(g.bus));
  const pv=new Set(gens.map(g=>idx.get(g.bus))), ang=ids.map((_,i)=>i).filter(i=>i!==sl),pq=ang.filter(i=>!pv.has(i)),k=ang.length+pq.length;
  if(n>150)return fail("AC snapshot size limit");
  const G=Array.from({length:n},()=>new Float64Array(n)), B=G.map(()=>new Float64Array(n));
  const edges=active.filter(e=>idx.has(e.a)&&idx.has(e.b)).map(e=>{const i=idx.get(e.a),j=idx.get(e.b),r=e.r??.08*e.x,x=e.x,z=r*r+x*x;return {e,i,j,g:r/z,b:-x/z}});
  for(const {i,j,g,b} of edges){G[i][i]+=g;G[j][j]+=g;G[i][j]-=g;G[j][i]-=g;B[i][i]+=b;B[j][j]+=b;B[i][j]-=b;B[j][i]-=b}
  const V=new Float64Array(n).fill(1), d=new Float64Array(n), P=new Float64Array(n),Q=new Float64Array(n);
  const p=ids.map(id=>dc.inj[id]/base),q=ids.map(id=>-(bus.get(id).qDemand??((dc.servedByBus[id]||0)*tq))/base);
  const calc=()=>{for(let i=0;i<n;i++){let a=0,b=0;for(let j=0;j<n;j++){const h=d[i]-d[j],c=Math.cos(h),s=Math.sin(h);a+=V[i]*V[j]*(G[i][j]*c+B[i][j]*s);b+=V[i]*V[j]*(G[i][j]*s-B[i][j]*c)}P[i]=a;Q[i]=b}};
  let converged=false;
  for(let iter=0;iter<=20;iter++){
   calc();const mismatch=[...ang.map(i=>p[i]-P[i]),...pq.map(i=>q[i]-Q[i])],err=Math.max(0,...mismatch.map(Math.abs));
   if(err<1e-9){result.maxMismatch=Math.max(result.maxMismatch,err*base);result.iterations=Math.max(result.iterations,iter);converged=true;break}
   if(iter===20||!Number.isFinite(err))break;
   const J=Array.from({length:k},()=>new Float64Array(k+1));
   for(let a=0;a<k;a++){
    const real=a<ang.length,i=real?ang[a]:pq[a-ang.length];J[a][k]=mismatch[a];
    for(let b=0;b<k;b++){
     const phase=b<ang.length,j=phase?ang[b]:pq[b-ang.length],h=d[i]-d[j],c=Math.cos(h),s=Math.sin(h);
     J[a][b]=phase?(real?(i===j?-Q[i]-B[i][i]*V[i]**2:V[i]*V[j]*(G[i][j]*s-B[i][j]*c)):(i===j?P[i]-G[i][i]*V[i]**2:-V[i]*V[j]*(G[i][j]*c+B[i][j]*s))):(real?(i===j?P[i]/V[i]+G[i][i]*V[i]:V[i]*(G[i][j]*c+B[i][j]*s)):(i===j?Q[i]/V[i]-B[i][i]*V[i]:V[i]*(G[i][j]*s-B[i][j]*c)));
    }
   }
   for(let i=0;i<k;i++){let h=i;for(let j=i+1;j<k;j++)if(Math.abs(J[j][i])>Math.abs(J[h][i]))h=j;[J[i],J[h]]=[J[h],J[i]];if(Math.abs(J[i][i])<1e-11)return fail("Singular AC Jacobian");for(let j=i+1;j<k;j++){const f=J[j][i]/J[i][i];for(let l=i+1;l<=k;l++)J[j][l]-=f*J[i][l];J[j][i]=0}}
   const dx=new Float64Array(k);for(let i=k-1;i>=0;i--){let v=J[i][k];for(let j=i+1;j<k;j++)v-=J[i][j]*dx[j];dx[i]=v/J[i][i]}
   const step=Math.min(1,.15/Math.max(.15,...dx.map(Math.abs)));ang.forEach((i,j)=>d[i]+=step*dx[j]);pq.forEach((i,j)=>V[i]+=step*dx[ang.length+j]);if(V.some(v=>!Number.isFinite(v)||v<.4||v>1.6))return fail("Voltage solution outside AC domain");
  }
  if(!converged)return fail("AC solution did not converge");
  const slackG=gens.filter(g=>idx.get(g.bus)===sl),slackPower=P[sl]*base+(dc.servedByBus[ids[sl]]||0),slackCap=slackG.reduce((s,g)=>s+g.maxMW,0);
  if(slackPower< -1e-6||slackPower>slackCap+1e-6)return fail("Reference generation exceeds modeled capacity");
  for(const g of gens)result.generation[g.id]=idx.get(g.bus)===sl?slackPower*g.maxMW/slackCap:dc.generation[g.id];
  ids.forEach((id,i)=>{result.voltage[id]=V[i];result.angle[id]=d[i];result.bus[id]={p:P[i]*base,q:Q[i]*base,demand:dc.servedByBus[id]||0}});
  for(const {e,i,j,g,b} of edges){const h=d[i]-d[j],c=Math.cos(h),s=Math.sin(h),v=V[i]*V[j];const pa=(g*V[i]**2-v*(g*c+b*s))*base,pb=(g*V[j]**2-v*(g*c-b*s))*base,qa=(-b*V[i]**2-v*(g*s-b*c))*base,qb=(-b*V[j]**2-v*(-g*s-b*c))*base;result.branches[e.id]={pa,pb,qa,qb,loss:pa+pb};result.lossMW+=pa+pb}
 }
 result.generationMW=Object.values(result.generation).reduce((a,b)=>a+b,0);result.demandMW=dc.totalDemand-dc.unserved;return result;
}

// Equivalent GCB operation uses the same energized/ground conflict guard as SBO.
function generatorSwitch(m,id,on){
 const g=m.generators.find(x=>x.id===id);
 if(!g||typeof on!=="boolean"||g.online===on)return false;
 const prior=g.online;g.online=on;
 if(on){try{if(solve(m).conflict){g.online=prior;return false}}catch(e){g.online=prior;throw e}}
 return true;
}
