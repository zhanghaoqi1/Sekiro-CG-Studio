"""Character LightSetting (MQB resource 187), separate from the scene Light selector."""
import copy, uuid

def import_lights(project, data, m):
    group=next((g for g in data['groups'] if g['selector']=='Light'),None)
    if not group:return
    profiles={p['id']:p['values'] for p in group['profiles']}
    roles={a['resourceName']:a['id'] for a in project['actors']}
    for cut in project['cuts']:
        ci=cut.get('nativeCutIndex')
        if ci is None or ci>=len(m['Cuts']):continue
        lanes=m['Cuts'][ci]['Timelines']
        entries=[]; opaque=set()
        for lane in lanes:
            for d in lane['Dispositions']:
                if m['Resources'][d['ResourceIndex']]['Unk48']!=187:continue
                parent=d['Unk28']
                if not 0<=parent<len(lanes) or not lanes[parent]['Dispositions']:continue
                name=m['Resources'][lanes[parent]['Dispositions'][0]['ResourceIndex']]['Name']
                owner=roles.get(name)
                if owner not in cut['actors']:continue
                vals={x['Name']:x['Value'] for x in d['CustomData']}
                pid=vals.get('beginLightId')
                if (pid not in profiles or vals.get('beginLightBank')!=0 or vals.get('endLightId')!=-1
                    or vals.get('endLightBank')!=-1 or lane.get('Unk10')!=parent
                    or any(x.get('Sequences') for x in d['CustomData']) or len(d.get('Transforms',[]))>1 or len(vals)!=4
                    or any(any(value!=int(key=='Scale') for value in vec.values()) for t in d.get('Transforms',[]) for key,vec in t.items() if isinstance(vec,dict))):
                    opaque.add(owner);continue
                start=d['StartFrame'];length=d['Duration']
                if start+length==cut['duration']+1:length-=1
                if length<=0 or any(e['actorId']==owner and e['start']<start+length and start<e['start']+e['duration'] for e in entries):
                    opaque.add(owner);continue
                entries.append(dict(actorId=owner,id=str(uuid.uuid4()),profileId=pid,start=start,duration=length,values=copy.deepcopy(profiles[pid])))
        entries=[e for e in entries if e['actorId'] not in opaque]
        if entries:
            cut['actorLights']=entries
            cut['nativeActorLights']=copy.deepcopy(entries)
        if opaque:cut['protectedActorLights']=sorted(opaque)

def prepare(project, rows, validate):
    roles={a['id']:a['resourceName'] for a in project.get('actors',[])}
    group=next((g for g in (project.get('nativeGparam') or {}).get('groups',[]) if g.get('selector')=='Light'),None)
    edits=[]
    for i,cut in enumerate(project['cuts']):
        before=cut.get('nativeActorLights',[]);after=cut.get('actorLights',[])
        for owner in sorted({e['actorId'] for e in before+after}):
            previous=[e for e in before if e['actorId']==owner]
            current=[e for e in after if e['actorId']==owner]
            if previous==current:continue
            if owner not in roles or owner not in cut['actors']:
                if current:raise ValueError('角色灯光缺少本镜头角色，请重新绑定')
                continue
            name=roles[owner]
            if owner in cut.get('protectedActorLights',[]):raise ValueError(name+' 已有复杂原生灯光，保留原始轨道')
            edits.append(dict(index=i,actor=name,replace=bool(previous)))
            end=0
            for clip in sorted(current,key=lambda e:e['start']):
                if not group or not any(p['id']==clip['profileId'] for p in group['profiles']):raise ValueError('请先读取匹配的 LightSet 灯光配置')
                start=clip['start'];duration=clip['duration']
                if type(start)!=int or type(duration)!=int or start<end or duration<1:raise ValueError(f'第 {i+1} 镜 {name} 的灯光时段重叠或帧数不正确')
                end=start+duration
                if start>=cut['duration']:continue
                values=clip['values']
                if set(values)!={f['key'] for f in group['fields']}:raise ValueError('角色灯光参数不完整')
                for f in group['fields']:validate(f['type'],values[f['key']])
                rows.append(dict(index=i,group=group['key'],selector='Light',actor=name,start=start,
                    duration=min(end,cut['duration'])-start+int(end>=cut['duration']),profileId=clip['profileId'],values=values))
    return edits

