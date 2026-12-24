import test from 'node:test'
import assert from 'node:assert/strict'
import {Vector3,Quaternion,Euler} from 'three'
import {lightAngles,lightVector} from '../editor/core/light-direction.mjs'
test('directional handles preserve roll-relative orientation and turn count',()=>{
 for(const camera of [null,new Quaternion().setFromEuler(new Euler(-.31,1.7,.6))]){
  for(const X of [-1.57,-.71,.8,2.4])for(const Y of [-9,-3.14,0,4,16]){
   const start={X,Y},v=lightVector(start,camera)
   const result=lightAngles(v.multiplyScalar(3.23),start,camera)
   assert.ok(Math.abs(result.X-X)<1e-6&&Math.abs(result.Y-Y)<1e-6)
  }
 }
})
test('no singular direction jump for zero distance, pole, or wrapped yaw',()=>{
 const old={X:0,Y:Math.PI-.01}
 assert.deepEqual(lightAngles(new Vector3(),old),old)
 assert.equal(lightAngles(new Vector3(0,1,0),old).Y,old.Y)
 assert.ok(lightAngles(new Vector3(-.01,0,1),old).Y>Math.PI)
})
