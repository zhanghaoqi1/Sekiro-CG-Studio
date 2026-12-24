"""Standalone parameter build. Never bake HKX, transfer sound, or write a binder."""
from pathlib import Path
import json,subprocess,tempfile
from assets import protect_output
from native_gparam import export_gparam
from native_dof import export_dof
from gparam_transfer import canonicalize_gparam,materialize_fresh_look

def check_links(project,rows,actual):
    if actual['durations']!=[c['duration'] for c in project['cuts']]:
        return '分镜数量或时长不同'
    mapping={}
    for x in actual['links']:
        key=(x['index'],x['selector'],x['actor'])
        mapping.setdefault(key,[]).append(x)
    expected={}
    for r in rows:
        key=(r['index'],r.get('selector','Dof'),r.get('actor',''))
        expected.setdefault(key,[]).append(r)
    for key,group in expected.items():
        links=mapping.get(key,[])
        index,sel,actor=key
        problem='第 '+str(index+1)+' 镜 '+(actor or sel)+' 的编号或时段不一致'
        if any(x['animated'] or x['kind']!='begin' for x in links):return problem
        if any('start' in r for r in group):
            wanted={(r['start'],r['duration'] if 'duration' in r else r['end']-r['start']+1,r['id'],r.get('bank',0)) for r in group}
            got={(x['start'],x['duration'],x['id'],x['bank']) for x in links}
            if wanted!=got:return problem
        else:
            if not any(x['start']==0 for x in links) or any(x['id']!=group[0]['id'] or x['bank']!=group[0].get('bank',0) for x in links):return problem
    profiles={'Dof':{p['id'] for p in (project.get('nativeDof') or {}).get('profiles',[])}}
    for g in (project.get('nativeGparam') or {}).get('groups',[]):
        profiles[g['selector']]={p['id'] for p in g['profiles']}
    for (idx,sel,owner),links in mapping.items():
        if (idx,sel,owner) in expected:continue
        if sel in profiles and any(x['bank']==0 and x['id'] not in profiles[sel] for x in links):
            return '第 '+str(idx+1)+' 镜仍引用旧的 '+(owner or sel)+' 配置'
        if owner and sel=='Light':
            cut=project['cuts'][idx]
            actors={a['id']:a['resourceName'] for a in project['actors']}
            if any(actors.get(x['actorId'])==owner for x in cut.get('nativeActorLights',[])) and not any(actors.get(x['actorId'])==owner for x in cut.get('actorLights',[])):
                return '已有封包仍包含已删除的角色灯光'
    return ''

def export_only(q,c):
    from export_native import native_name,playback_window
    project=materialize_fresh_look(canonicalize_gparam(playback_window(q['project']),c),c)
    name=native_name(project['cgId'])
    if not (project.get('nativeGparam') or project.get('nativeDof')):raise ValueError('请先在环境与布光或景深设置中读取 GPARAM')
    out=protect_output(q['output'],[],c['gameDirectory']);out.mkdir(parents=True,exist_ok=False)
    lens=export_dof(project,out,c,standalone=True)
    environment=export_gparam(project,out,c,standalone=True)
    rows=[x for r in [lens,environment] if r for x in r['assigned']]
    file=Path('param/drawparam')/(name+'.gparam.dcx')
    if not (out/file).is_file() or any(r and not r['passed'] for r in [lens,environment]):raise ValueError('GPARAM 写入校验失败')
    game=Path(c['gameDirectory']);base=Path(q.get('base') or out.parent)
    filename=name+'.cutscenebnd.dcx'
    targets=[base/'cutscene'/filename,base/filename,game/'EFmods/cutscene'/filename,game/'mods/cutscene'/filename,game/'cutscene'/filename]
    target=next((p for p in targets if p.is_file()),None)
    problem='未找到同名 CG 封包'
    if target:
        try:
            with tempfile.TemporaryDirectory() as td:
                result=Path(td)/'links.json'
                subprocess.run([c['powershell'],'-NoProfile','-File',str(Path(__file__).with_name('gparam_links.ps1')),str(game),c['soulsDll'],str(target),str(result)],check=True,capture_output=True,timeout=60,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
                problem=check_links(project,rows,json.loads(result.read_text('utf-8-sig')))
        except (OSError,subprocess.SubprocessError,ValueError,KeyError,TypeError,IndexError):
            problem='无法核对现有封包的引用'
    return dict(passed=True,file=str(file),bundle=str(target or ''),warning=problem,assigned=len(rows),actorLights=sum(bool(x.get('actor')) for x in rows))

