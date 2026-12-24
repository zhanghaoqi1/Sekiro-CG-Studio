export function actorModels(project,actor){return actor.meshes??project.assets[actor.assetId]?.meshes??[]}
export function assignActorModels(project,id,meshes){const actor=project.actors.find(a=>a.id===id&&!a.helper);if(!actor)throw Error('请选择要导入模型的角色实例');if(!Array.isArray(meshes)||!meshes.length)throw Error('文件中没有可显示的角色网格，已有模型保持原样');actor.meshes=meshes}
export function modelTarget(project,selected){if(selected?.kind==='actor'&&project.actors.some(a=>a.id===selected.id&&!a.helper))return selected.id;const actors=project.actors.filter(a=>!a.helper);return actors.length===1?actors[0].id:null}
