"""Static native bank dependency hints; resolving a preview does not load a bank in-game."""
from pathlib import Path
import re
from audio_resolver import resolve_event

def runtime_audio_warnings(q,result):
 region=re.match(r'm\d{2}',str(q.get('map','')).lower());bank=Path(result['fev']).stem.lower();warnings=[]
 if region and re.fullmatch(r'm\d{2}',bank) and bank!=region[0]:
  warnings.append('该事件属于 '+bank+' 地图库，但当前场景在 '+region[0]+'；试听可以查到波形，游戏中未加载该地图库时不会发声。请移植到本地图或在场角色可用的声库，并使用对应类型和ID。')
 return warnings

def inspect_audio(q,c,cache):
 result=resolve_event(q,c,cache);result['runtimeWarnings']=runtime_audio_warnings(q,result);result['runtimeVerified']=False
 return {k:str(v) if isinstance(v,Path) else v for k,v in result.items()}

def project_audio_warnings(project,c,cache):
 warnings=[];seen=set()
 for cut in project['cuts']:
  for event in cut['events']:
   if event['kind']!='sound':continue
   query=dict(id=event['resourceId'],soundType=event.get('soundType',1),bankHint=event.get('soundBank',''),map=project['map'],character=next((a['resourceName'] for a in project['actors'] if a['id']==event.get('owner')),''))
   key=(query['soundType'],query['id'],query['bankHint'])
   if key in seen:continue
   seen.add(key)
   try:messages=inspect_audio(query,c,cache)['runtimeWarnings']
   except (ValueError,OSError) as e:messages=['声音依赖未能确认：'+str(e)]
   warnings.extend(cut['name']+' / '+str(query['id'])+'：'+message for message in messages)
 return warnings
