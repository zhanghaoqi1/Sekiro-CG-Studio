// CSS dimensions are deliberately fractional: both cameras and the displayed
// frame have the same exact aspect even in a narrow, resized dock.
export function fitViewportFrame(width,height,top=0){
 top=Math.min(height,Math.max(0,top));const available=Math.max(0,height-top),w=Math.max(0,Math.min(width,available*16/9)),h=w*9/16;
 return {x:(width-w)/2,y:top+(available-h)/2,width:w,height:h};
}
