// Balanced RMS estimates layered over the canonical lossless DC training solver.
// No AC load flow, physical transformer model, IED or external command interface.
const DEMO_PF=.98, TAP_MIN=-8,TAP_MAX=8;
function initRegulators(m){m.regulators=Object.fromEntries(m.edges.filter(e=>e.id.startsWith("TR")).map(e=>[e.id,{tap:0,mode:"MANUAL",since:null,lastStep:-Infinity}]))}
function busVoltage(m,snap,node,t=0){
 if(snap.states[node]!=="live")return 0;
 const n=m.nodes[node],st=m.stations[node.split("/")[0]],base=n.kv*(1+.006*Math.sin(t/23+n.x/260));
 const tr=st.kv===150&&m.edges.find(e=>e.id.startsWith("TR")&&(e.a===st.id||e.b===st.id));
 if(tr){const p=m.ports[tr.id][st.id],other=m.ports[tr.id][p.remote];if(snap.states[p.node]==="live"&&snap.states[other.node]==="live"&&m.devices[p.ds].closed&&m.devices[other.ds].closed&&m.devices[st.groups.find(g=>g.id===p.group).selector.cb].closed)return base*(1+(m.regulators?.[tr.id]?.tap||0)*.0125)}
 return base;
}
function measurement(m,snap,p,t=0){const e=m.edges.find(e=>e.id===p.edge),f=snap.flows[e.id],u=busVoltage(m,snap,p.node,t),other=m.ports[e.id][p.remote],valid=u>0&&snap.states[other.node]==="live"&&f.state!=="grounded",P=valid?f.mw*(e.a===p.station?1:-1):0;return rmsMeasurement(u,P,t)}
function rmsMeasurement(u,P,t=0){const S=P===null?null:Math.abs(P)/DEMO_PF,Q=P===null?null:P*Math.tan(Math.acos(DEMO_PF)),I=S===null?null:u>0?S*1000/(Math.sqrt(3)*u):0;return {phv:Array(3).fill(u/Math.sqrt(3)),ppv:Array(3).fill(u),a:Array(3).fill(I),p:P,q:Q,s:S,hz:u>0?50+.012*Math.sin(t/19):null,pf:S>1e-8?DEMO_PF:null,quality:"SIM / EST"}}
function regulatorReady(m,snap,id){const e=m.edges.find(e=>e.id===id);if(!e||!m.regulators?.[id])return false;const roots=topology(m).roots;return [e.a,e.b].every(st=>{const p=m.ports[id][st],s=m.stations[st];return snap.states[p.node]==="live"&&m.devices[p.ds].closed&&!m.devices[p.es].closed&&(roots[p.node]===roots[s.A]||roots[p.node]===roots[s.B])})&&snap.flows[id].state==="live"}
function tapStep(m,snap,id,dir,t,auto=false){const a=m.regulators[id];if(!a||!regulatorReady(m,snap,id)||a.mode!==(auto?"AUTO":"MANUAL")||t-a.lastStep<3)return false;const next=a.tap+dir;if(![-1,1].includes(dir)||next<TAP_MIN||next>TAP_MAX)return false;a.tap=next;a.lastStep=t;a.since=null;return true}
function advanceRegulators(m,snap,t,onStep){for(const [id,a] of Object.entries(m.regulators)){if(a.mode!=="AUTO"||!regulatorReady(m,snap,id)){a.since=null;continue}const e=m.edges.find(e=>e.id===id),lv=m.ports[id][m.stations[e.a].kv===150?e.a:e.b],u=busVoltage(m,snap,lv.node,t),dir=u<149?1:u>151?-1:0;if(!dir){a.since=null;continue}if(a.since===null)a.since=t;if(t-a.since>=5&&tapStep(m,snap,id,dir,t,true))onStep(id,a.tap)}}
