import fs from 'node:fs';
import assert from 'node:assert/strict';
const src=fs.readFileSync(new URL('../public/showroom/soe-journal.js',import.meta.url),'utf8');
const J=new Function(src+';return SoeJournal')();
const j=new J(8,()=>1765800000123),d={station:"J",group:"B01",name:"CB-01",type:"CB",closed:true};
const gi=j.report(d,"GI");assert.equal(gi.payload.data.stVal,2);assert.equal(gi.reason,"GI");assert.equal(gi.quality.test,true);assert.equal(gi.payload.data.t,gi.ts);
j.control(d,"select",false,1);j.control(d,"select",false,1,true);j.control(d,"operate",false,1);j.control(d,"operate",false,1,true);
d.closed=false;const feedback=j.report(d);j.control(d,"termination",false,1,true);
assert.equal(feedback.payload.data.stVal,1);assert.equal(feedback.reason,"dchg");assert.equal(j.rows[0].cause,"command execution end");assert.equal(j.query({cause:"report"}).length,2);assert.equal(j.query({cause:"command"}).length,5);assert.equal(j.query({station:"X"}).length,0);assert.equal(j.query({search:"XCBR"}).length,7);assert.equal(gi.payload.sqNum,0);assert.equal(feedback.payload.sqNum,1);assert.equal(j.rows[0].quality,null);
j.control(d,"select",true,2,false,"interlock");assert.equal(j.rows[0].additional,"interlock");j.local("SYSTEM","reset");assert.equal(j.rows.length,8);assert.equal(j.dropped,1);assert.equal(j.rows[0].seq,9);assert.equal(j.rows.at(-1).seq,2);console.log('SOE journal: data semantics, cause, correlation, filters and bounded retention PASS');

let now=1765800000123;const k=new J(10,()=>now);d.closed=true;const first=k.report(d,"GI");now+=5000;const second=k.report(d,"GI");assert.equal(second.payload.data.t,first.payload.data.t);assert.notEqual(second.ts,first.ts);d.closed=false;const changed=k.report(d);assert.equal(changed.payload.data.t,changed.ts);assert.equal(first.payload.dataRef,"SIM_J_B01/XCBR01.Pos");assert.equal(k.ref({station:"J",group:"B01",name:"DS-01A",type:"DS"}),"SIM_J_B01/DS01AXSWI1.Pos");console.log("GI preserves source-change time; receive timestamp and synthetic LN reference PASS");
