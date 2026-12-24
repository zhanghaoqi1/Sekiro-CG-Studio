import {test} from 'node:test';import assert from 'node:assert/strict';
import {audioPreviewRequest,audioPreviewKey,cachedAudioPreview} from '../editor/core/audio-preview.mjs';
test('audio request carries actor instance and map without changing source cue',()=>{
 const p={actors:[{id:'boss',resourceName:'c9904_0000'}]},c={id:'cut',actors:{}},e={owner:'boss',soundType:5,resourceId:654000,previewVariant:2,soundBank:'c9904'};p.map='m11_03';const before=structuredClone(e);
 assert.deepEqual(audioPreviewRequest(p,c,e),{command:'previewAudio',soundType:5,id:654000,character:'c9904',map:'m11_03',bankHint:'c9904',variant:1});assert.deepEqual(e,before);
 const a=audioPreviewRequest(p,c,e),b={...a,character:'c1480'};assert.notEqual(audioPreviewKey(a),audioPreviewKey(b));assert.notEqual(audioPreviewKey(a),audioPreviewKey({...a,variant:0}));
});
test('failed audio preview is evicted so the same cue can retry after configuration changes',async()=>{
 const cache=new Map();let calls=0;const load=async()=>{if(++calls===1)throw Error('missing');return 'wav'};
 await assert.rejects(cachedAudioPreview(cache,'sound',load),/missing/);assert.equal(cache.has('sound'),false);assert.equal(await cachedAudioPreview(cache,'sound',load),'wav');assert.equal(await cachedAudioPreview(cache,'sound',load),'wav');assert.equal(calls,2);
});
test('concurrent identical preview requests share a pending decode',async()=>{const cache=new Map();let calls=0;const loader=async()=>{calls++;return 'pcm'};assert.deepEqual(await Promise.all([cachedAudioPreview(cache,'k',loader),cachedAudioPreview(cache,'k',loader)]),['pcm','pcm']);assert.equal(calls,1)});

test('portable audio snapshots follow preview requests without altering source event',()=>{const dependency={version:1,event:'p100001',fev:{dataPath:'X:/portable/source.fev',dataHash:'hash'},banks:[]},e={soundType:4,resourceId:100001,audioDependency:dependency};const request=audioPreviewRequest({actors:[],map:'m10_00'},{},e);assert.deepEqual(request.audioDependency,dependency);assert.equal(e.resourceId,100001)});
