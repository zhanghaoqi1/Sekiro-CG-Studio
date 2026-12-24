import {test} from 'node:test';import assert from 'node:assert/strict';import {transitionSegments,transitionOpacity,validateTransition} from '../editor/core/transitions.mjs';
test('cut mode removes all fades and inherited native frames remain absolute',()=>{assert.deepEqual(transitionSegments({mode:'cut'},150),[]);assert.deepEqual(transitionSegments({mode:'inherit',native:[{kind:'in',start:0,duration:30}]},300),[{kind:'in',start:0,duration:30}])});
test('custom fades and black holds compile without changing cut duration',()=>{const t={mode:'custom',blackIn:10,fadeIn:20,fadeOut:15,blackOut:5};assert.deepEqual(transitionSegments(t,100),[{kind:'hold',start:0,duration:10},{kind:'in',start:10,duration:20},{kind:'out',start:80,duration:15},{kind:'hold',start:95,duration:5}]);assert.equal(transitionOpacity(t,0,100),1);assert.equal(transitionOpacity(t,20,100),.5);assert.equal(transitionOpacity(t,50,100),0);assert.equal(transitionOpacity(t,95,100),1)});
test('invalid, fractional, negative and overlapping transitions reject',()=>{for(const t of [{mode:'other'},{mode:'custom',fadeIn:-1},{mode:'custom',fadeIn:1.5},{mode:'custom',fadeIn:70,fadeOut:40}])assert.throws(()=>validateTransition(t,100))});

test('60 frame custom and imported type 17 hold black without fade at the cut boundary',()=>{
 const t={mode:'custom',blackIn:60},native=transitionSegments(t,60);
 assert.deepEqual(native,[{kind:'hold',start:0,duration:60}]);
 for(let f=0;f<60;f++){
  assert.equal(transitionOpacity(t,f,60),1);
  assert.equal(transitionOpacity({mode:'inherit',native},f,60),1);
 }
 assert.equal(transitionOpacity(t,60,60),1);
});
