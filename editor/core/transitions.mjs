const fields=['blackIn','fadeIn','fadeOut','blackOut'];
export function validateTransition(t,duration){if(!t)return true;if(!['inherit','cut','custom'].includes(t.mode))throw Error('画面过渡模式无效');if(t.mode==='custom'){let total=0;for(const k of fields){const n=t[k]??0;if(!Number.isSafeInteger(n)||n<0)throw Error('过渡时长必须是非负整数帧');total+=n}if(total>duration)throw Error('黑屏和淡入淡出时长之和不能超过分镜时长')}return true}
export function transitionSegments(t,duration){validateTransition(t,duration);if(!t||t.mode==='inherit')return structuredClone(t?.native||[]);if(t.mode==='cut')return [];const {blackIn=0,fadeIn=0,fadeOut=0,blackOut=0}=t,out=[];if(blackIn)out.push({kind:'hold',start:0,duration:blackIn});
 if(fadeIn)out.push({kind:'in',start:blackIn,duration:fadeIn});
 if(fadeOut)out.push({kind:'out',start:duration-blackOut-fadeOut,duration:fadeOut});
 if(blackOut)out.push({kind:'hold',start:duration-blackOut,duration:blackOut});
 return out}
export function transitionOpacity(t,frame,duration){if(t?.mode==='custom'){const {blackIn=0,fadeIn=0,fadeOut=0,blackOut=0}=t;if(frame<blackIn||blackIn===duration)return 1;if(fadeIn&&frame<blackIn+fadeIn)return 1-(frame-blackIn)/fadeIn;const start=duration-blackOut-fadeOut;if((fadeOut||blackOut)&&frame>=start)return fadeOut?Math.min(1,(frame-start)/fadeOut):1;return 0}let alpha=0;for(const s of transitionSegments(t,duration).sort((a,b)=>a.start-b.start)){if(frame<s.start)continue;const progress=Math.min(1,(frame-s.start)/Math.max(1,s.duration));if(s.kind==='hold')alpha=frame<s.start+s.duration?1:0;
 else if(s.kind==='color')alpha=frame<s.start+s.duration?((s.begin>>>24)*(1-progress)+(s.end>>>24)*progress)/255:0;
 else alpha=s.kind==='in'?1-progress:progress}return Math.max(0,Math.min(1,alpha))}
