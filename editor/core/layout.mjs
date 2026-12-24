export const DEFAULT_LAYOUT=Object.freeze({leftWidth:240,rightWidth:304,timelineHeight:230,curveHeight:240});
const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
function clean(state){
 const result={...DEFAULT_LAYOUT};
 for(const key of Object.keys(result))if(typeof state?.[key]==='number'&&Number.isFinite(state[key])&&state[key]>0)result[key]=state[key];
 return result;
}
export function clampLayout(state,env={}){
 const result=clean(state),width=Math.max(0,env.width??1200),height=Math.max(0,env.height??700);
 // Below the supported window size, shrink gracefully rather than produce negative tracks.
 const sideBudget=Math.max(0,width-314),scale=Math.min(1,sideBudget/384),leftMin=164*scale,rightMin=220*scale;
 result.leftWidth=clamp(result.leftWidth,leftMin,Math.max(leftMin,sideBudget-rightMin));
 result.rightWidth=clamp(result.rightWidth,rightMin,Math.max(rightMin,sideBudget-result.leftWidth));
 const timelineMin=Math.max(80,(env.transportHeight??46)+80),curveMin=env.curveVisible?Math.max(120,env.curveMin??200):0;
 const mainMin=Math.min(180,Math.max(80,height-timelineMin-curveMin));
 const budget=Math.max(0,height-mainMin);
 const actualTimelineMin=Math.min(timelineMin,budget),actualCurveMin=Math.min(curveMin,Math.max(0,budget-actualTimelineMin));
 result.timelineHeight=clamp(result.timelineHeight,actualTimelineMin,Math.max(actualTimelineMin,budget-actualCurveMin));
 if(env.curveVisible)result.curveHeight=clamp(result.curveHeight,actualCurveMin,Math.max(actualCurveMin,budget-result.timelineHeight));
 return result;
}
export function restoreLayout(raw){try{return clean(JSON.parse(raw))}catch{return {...DEFAULT_LAYOUT}}}
export function serializeLayout(state){return JSON.stringify(clean(state))}
