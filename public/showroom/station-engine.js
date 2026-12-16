// V5.3: canonical synthetic station node-breaker graph, reduced DC model.
function model(){
 const m={buses:geoData.buses.map(b=>({...b})),edges:geoData.edges.map(e=>({...e})),generators:geoData.generators.map(g=>({...g})),nodes:{},devices:{},stations:{},ports:{}};
 const node=(s,id,p=0,source=false)=>{const n=s.id+"/"+id;m.nodes[n]={id:n,kv:s.kv,x:s.x,p,source};return n};
 const dev=(s,g,name,type,a,b,closed=true)=>{const id=s.id+"/"+g.id+"/"+name;m.devices[id]={id,name,type,a,b,closed,station:s.id,group:g.id,requires:[]};g.devices.push(id);return id};
 const req=(id,cb)=>m.devices[id].requires=cb;
 function chain(s,g,name,a,b){const n1=node(s,g.id+"/"+name+"/1"),n2=node(s,g.id+"/"+name+"/2");const d1=dev(s,g,"DS-"+name+"A","DS",a,n1),cb=dev(s,g,"CB-"+name,"CB",n1,n2),d2=dev(s,g,"DS-"+name+"B","DS",n2,b);req(d1,[cb]);req(d2,[cb]);return {a,b,n1,n2,d1,cb,d2}}
 function port(s,g,e,tap,slot,requires){if(!e)return null;const n=node(s,g.id+"/terminal"+slot),ds=dev(s,g,"DS-L"+slot,"DS",tap,n),es=dev(s,g,"ES-L"+slot,"ES",n,null,false);req(ds,requires);req(es,[ds]);const p={edge:e.id,station:s.id,group:g.id,slot,node:n,tap,ds,es,remote:e.a===s.id?e.b:e.a};(m.ports[e.id]??={})[s.id]=p;return p}
 for(const s of m.buses){const A=node(s,"BUS-A",s.p,false),B=node(s,"BUS-B"),st=m.stations[s.id]={id:s.id,kv:s.kv,A,B,groups:[]};const edges=m.edges.filter(e=>e.a===s.id||e.b===s.id).sort((a,b)=>Number(a.extension||0)-Number(b.extension||0)||Number(a.id.startsWith("TR"))-Number(b.id.startsWith("TR"))||a.id.localeCompare(b.id));
  if(s.kv===500){const base=edges.filter(e=>!e.extension),extra=edges.filter(e=>e.extension===true),added=edges.filter(e=>e.extension===2),pairs=[];for(const list of [base,extra,added])for(let i=0;i<list.length;i+=2)pairs.push(list.slice(i,i+2));for(let i=0;i<pairs.length;i++){const pair=pairs[i],g={id:"B"+String(i+1).padStart(2,"0"),type:"diameter",devices:[],ports:[]};st.groups.push(g);const t1=node(s,g.id+"/T1"),t2=node(s,g.id+"/T2");g.chain=[chain(s,g,"01",A,t1),chain(s,g,"02",t1,t2),chain(s,g,"03",t2,B)];const spareTop=!pair[1]&&pair[0].id.startsWith("TR");g.ports=[port(s,g,spareTop?null:pair[0],t1,1,[g.chain[0].cb,g.chain[1].cb]),port(s,g,spareTop?pair[0]:pair[1],t2,2,[g.chain[1].cb,g.chain[2].cb])];}}
  else{for(let i=0;i<edges.length;i++){const g={id:"B"+String(i+1).padStart(2,"0"),type:"feeder",devices:[],ports:[]};st.groups.push(g);const j=node(s,g.id+"/selector"),t=node(s,g.id+"/tap"),da=dev(s,g,"DS-A","DS",A,j),db=dev(s,g,"DS-B","DS",B,j,false),cb=dev(s,g,"CB-01","CB",j,t);req(da,[cb]);req(db,[cb]);g.selector={da,db,cb,j,t};g.ports=[port(s,g,edges[i],t,1,[cb])];}
   const g={id:"C01",type:"coupler",devices:[],ports:[]};st.groups.push(g);g.chain=[chain(s,g,"01",A,B)];}
 }
 return m;
}
function topology(m){
 const parent=Object.fromEntries(Object.keys(m.nodes).map(id=>[id,id]));
 const root=id=>{while(parent[id]!==id){parent[id]=parent[parent[id]];id=parent[id]}return id};
 for(const d of Object.values(m.devices))if(d.type!=="ES"&&d.closed){const a=root(d.a),b=root(d.b);if(a!==b)parent[b]=a}
 const roots=Object.fromEntries(Object.keys(parent).map(id=>[id,root(id)])),buses=new Map();
 for(const n of Object.values(m.nodes)){const id=roots[n.id];let b=buses.get(id);if(!b){b={id,kv:n.kv,x:n.x,p:0,source:false};buses.set(id,b)}b.p+=n.p;b.source||=n.source;}
 const edges=m.edges.map(e=>({...e,a:roots[m.ports[e.id][e.a].node],b:roots[m.ports[e.id][e.b].node],aClosed:true,bClosed:true,aDS:true,bDS:true,ground:false}));
 const generators=m.generators.map(g=>({...g,bus:roots[m.stations[g.bus].A]}));
 return {roots,buses:[...buses.values()],edges,generators};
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
 for(const id of q){const v=bus.get(id);const d=Math.max(0,-v.p)*(1+.025*Math.sin(t/18+v.x/300));demandByBus[id]=d;demand+=d;live[id]=energized;theta[id]=0;inj[id]=0;}
 const supply=Math.min(capacity,demand),served=demand>0?supply/demand:0;
 for(const id of q){servedByBus[id]=demandByBus[id]*served;inj[id]=-servedByBus[id]}
 if(energized){
 // Bounded proportional dispatch among online equivalent plants. Reference is not an unlimited generator.
 for(const g of units){generation[g.id]=supply*g.maxMW/capacity;inj[g.bus]+=generation[g.id]}
 inj[slack]-=q.reduce((a,id)=>a+inj[id],0);
 const ids=q.filter(id=>id!==slack), idx=new Map(ids.map((id,i)=>[id,i])),n=ids.length;
 const a=ids.map((id,i)=>Array.from({length:n+1},(_,j)=>j===n?inj[id]/1000:0));
 for(const e of active){if(!q.includes(e.a)||!q.includes(e.b))continue;const i=idx.get(e.a),j=idx.get(e.b),y=1/e.x;if(i!==undefined){a[i][i]+=y;if(j!==undefined)a[i][j]-=y}if(j!==undefined){a[j][j]+=y;if(i!==undefined)a[j][i]-=y}}
 for(let i=0;i<n;i++){let k=i;for(let j=i+1;j<n;j++)if(Math.abs(a[j][i])>Math.abs(a[k][i]))k=j;[a[i],a[k]]=[a[k],a[i]];const p=a[i][i];if(Math.abs(p)<1e-10)throw Error("Singular island");for(let j=i;j<=n;j++)a[i][j]/=p;for(let r=0;r<n;r++)if(r!==i){const f=a[r][i];for(let j=i;j<=n;j++)a[r][j]-=f*a[i][j]}}
 ids.forEach((id,i)=>theta[id]=a[i][n]);}
 islands.push({ids:q,energized,slack,demand,generation:supply,unserved:demand-supply,reserve:capacity-supply});
 }
 for(const e of m.edges){const a=bus.get(e.a),b=bus.get(e.b),mw=e.aClosed&&e.bClosed&&e.aDS&&e.bDS&&!e.ground&&live[e.a]&&live[e.b]?(theta[e.a]-theta[e.b])/e.x*1000:0;const energized=(e.aClosed&&e.aDS&&live[e.a])||(e.bClosed&&e.bDS&&live[e.b]);const state=e.ground?"grounded":energized?"live":"off";const amps=kv=>Math.abs(mw)*1000/(Math.sqrt(3)*kv*.98);flows[e.id]={mw,state,ia:amps(a.kv),ib:amps(b.kv)};}
 const residual=Math.max(...m.buses.map(b=>Math.abs(inj[b.id]-m.edges.reduce((s,e)=>s+(e.a===b.id?flows[e.id].mw:e.b===b.id?-flows[e.id].mw:0),0))));
 return {live,flows,inj,islands,residual,generation,demandByBus,servedByBus,totalGeneration:islands.reduce((a,i)=>a+i.generation,0),totalDemand:islands.reduce((a,i)=>a+i.demand,0),unserved:islands.reduce((a,i)=>a+i.unserved,0),reserve:islands.reduce((a,i)=>a+i.reserve,0)};
}

function solve(m,t=0){
 const topo=topology(m),res=solveReduced(topo,t),states={},groundRoots=new Set();
 const adj=new Map(topo.buses.map(b=>[b.id,[]]));
 for(let i=0;i<topo.edges.length;i++){const e=topo.edges[i],orig=m.edges[i],a=m.nodes[m.ports[e.id][orig.a].node],b=m.nodes[m.ports[e.id][orig.b].node];if(a.kv===b.kv){adj.get(e.a).push(e.b);adj.get(e.b).push(e.a)}}
 const q=[];for(const d of Object.values(m.devices))if(d.type==="ES"&&d.closed){const r=topo.roots[d.a];if(!groundRoots.has(r)){groundRoots.add(r);q.push(r)}}
 for(let i=0;i<q.length;i++)for(const r of adj.get(q[i]))if(!groundRoots.has(r)){groundRoots.add(r);q.push(r)}
 for(const [id,r] of Object.entries(topo.roots))states[id]=groundRoots.has(r)?"grounded":res.live[r]?"live":"off";
 const live={},flows={};for(const st of Object.values(m.stations))live[st.id]=states[st.A]==="live"||states[st.B]==="live";
 for(const e of m.edges){const a=states[m.ports[e.id][e.a].node],b=states[m.ports[e.id][e.b].node];flows[e.id]={...res.flows[e.id],interrupted:[e.a,e.b].some(id=>{const st=m.stations[id],r=topo.roots[m.ports[e.id][id].node];return r!==topo.roots[st.A]&&r!==topo.roots[st.B]})||a!=="live"||b!=="live",state:a==="grounded"||b==="grounded"?"grounded":a==="live"||b==="live"?"live":"off",aState:a,bState:b}}
 const regions={};for(const b of m.buses){const r=regions[b.mapRegion]??={generation:0,demand:0,served:0,available:0,unserved:0,netImport:0};const root=topo.roots[m.stations[b.id].A];r.demand+=res.demandByBus[root]||0;r.served+=res.servedByBus[root]||0;}
 for(const g of m.generators){const b=m.buses.find(b=>b.id===g.bus),r=regions[b.mapRegion];r.generation+=res.generation[g.id]||0;if(g.online)r.available+=g.maxMW;}
 for(const r of Object.values(regions)){r.unserved=r.demand-r.served;r.netImport=r.served-r.generation;}
 return {...res,regions,live,flows,states,conflict:[...groundRoots].some(r=>res.live[r]),reducedNodes:topo.buses.length};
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
function transferDirection(flow){
 return flow?.state==="live"&&flow.aState==="live"&&flow.bState==="live"&&Number.isFinite(flow.mw)&&Math.abs(flow.mw)>=0.5?Math.sign(flow.mw):0;
}
