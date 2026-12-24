// Runs in the tested renderer through executeJavaScript. Use the same rounded
// pixel ray and visibility filtering as TransformControls, without altering it.
module.exports=async function nativeGizmoXTarget(v){
 const {Vector2,Raycaster}=await import('three');
 v.scene.updateMatrixWorld(true);const picker=v.gizmo._gizmo.picker.translate;picker.updateMatrixWorld(true);
 const canvas=v.renderer.domElement,r=canvas.getBoundingClientRect(),ray=new Raycaster();
 const project=q=>{q=q.clone().project(v.freeCamera);return {x:Math.round(r.x+(q.x+1)*r.width/2),y:Math.round(r.y+(1-q.y)*r.height/2)}};
 for(const axis of picker.children.filter(o=>o.name==='X'&&o.visible)){
  axis.geometry.computeBoundingBox();const box=axis.geometry.boundingBox;
  // The center of the X picker overlaps the XY/XZ/YZ plane pickers in some
  // views. Aim near the outer shaft, beyond their quarter-unit extent.
  for(const fraction of [.85,.95,.75,.65]){
   const local=box.getCenter(v.proxy.position.clone());local.x=box.min.x+(box.max.x-box.min.x)*fraction;
   const q=local.applyMatrix4(axis.matrixWorld),start=project(q),end=project(q.clone().add({x:.7,y:0,z:0}));
   if(document.elementFromPoint(start.x,start.y)!==canvas||document.elementFromPoint(end.x,end.y)!==canvas)continue;
   ray.setFromCamera(new Vector2((start.x-r.x)/r.width*2-1,-(start.y-r.y)/r.height*2+1),v.freeCamera);
   const first=ray.intersectObject(picker,true).find(hit=>hit.object.visible);
   if(first?.object.name==='X')return {start,end,axis:first.object.name,uncovered:true};
  }
 }
 throw Error('No unobstructed native X shaft pixel found');
};
