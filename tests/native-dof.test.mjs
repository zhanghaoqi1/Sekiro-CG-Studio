import test from 'node:test';import assert from 'node:assert/strict';
import {validateNativeDof,setNativeDofValue,inheritNativeDof,nativeDofPreview,dofPreviewSettings} from '../editor/core/native-dof.mjs';
const values={Enable:true,UseCameraFocus:true,'Lens F':8,'Av (絞り値)':1,'FilmSize(mm)':.024,NearEnd:0,NearStart:10,FarStart:100,FarEnd:200,FocusDist:100,LinearCoCFactorNear:1,LinearCoCFactorFar:1};
test('per-shot native settings are independent and restore inheritance without losing the imported profile',()=>{const a={mode:'inherit',profileId:10,values:structuredClone(values)},b=structuredClone(a);const changed=setNativeDofValue(a,'Lens F',2.8);assert.equal(changed.mode,'override');assert.equal(changed.values['Lens F'],2.8);assert.equal(a.values['Lens F'],8);assert.deepEqual(a,b);const reset=inheritNativeDof(changed);assert.equal(reset.mode,'inherit');assert.deepEqual(reset.values,values)});
test('reject invalid native profiles rather than saving broken export values',()=>{assert.equal(validateNativeDof({mode:'override',profileId:10,values}),true);for(const patch of [{'Lens F':0},{NearStart:-1},{FarStart:300},{Enable:1},{FocusDist:NaN},{'Lens F':1e100},{'Lens F':1e-100},{ApertureShape:2**40}])assert.throws(()=>validateNativeDof({mode:'override',profileId:10,values:{...values,...patch}}));assert.throws(()=>validateNativeDof({mode:'override',values:{}}))});
test('stronger aperture approximates stronger preview and enable off disables native preview',()=>{const a=nativeDofPreview({mode:'override',values});const b=nativeDofPreview({mode:'override',values:{...values,'Lens F':2.8}});assert(b.aperture>a.aperture);assert.equal(nativeDofPreview({mode:'override',values:{...values,Enable:false}}).enabled,false);assert.equal(nativeDofPreview(null),null)});

test('manual preview strength remains editable even when native DOF is off',()=>{const c={previewDofMode:'manual',blur:0,nativeDof:{mode:'override',values:{...values,Enable:false}}};assert.equal(dofPreviewSettings(c).aperture,0);c.blur=80;assert.ok(dofPreviewSettings(c).aperture>0);delete c.previewDofMode;assert.equal(dofPreviewSettings(c).aperture,0)});

import {applyCutLens} from '../editor/core/native-dof.mjs';
import {prioritizePreview,evaluateCamera} from '../editor/core/evaluate.mjs';
test('legacy transplanted lens cannot shadow the shot or pin preview to a manual blur key',()=>{
 const root={nativeDof:{mode:'override',values:{...values,UseCameraFocus:true}},keys:{blur:[{frame:0,value:0}]},previewDofMode:'manual'};
 const overlay={keys:{},nativeDof:{mode:'override',references:[],values:{...values,UseCameraFocus:false}}};
 root.clips=[{start:0,end:60,camera:overlay}];
 const view=()=>evaluateCamera({camera:root,duration:60},30);
 assert.equal(view().nativeDof.values.UseCameraFocus,true);
 overlay.nativeDof.transplantedFrom={name:'donor'};assert.equal(view().nativeDof.values.UseCameraFocus,false);
 applyCutLens(root);prioritizePreview(root,root,'native');
 assert.ok(dofPreviewSettings(view()).aperture>0);
 root.nativeDof.values.UseCameraFocus=false;root.nativeDof.values.FocusDist=2;
 assert.equal(dofPreviewSettings(view()).fixed,2);assert.equal(root.keys.blur.length,1);
});
