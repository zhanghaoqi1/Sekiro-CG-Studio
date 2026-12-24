"""Export authored captions only. Untouched native dialogue is passthrough."""
import hashlib,re
from pathlib import Path
from assets import run_native

def export_captions(project,output,c,name):
 rows=[];total=0
 for ci,cut in enumerate(project['cuts']):
  ids=set(cut.get('subtitleManagedIds') or [])
  items=[];end=0
  for j,s in enumerate(sorted(cut.get('subtitles') or [],key=lambda x:x['start'])):
   a,n=s['start'],s['duration'];label=str(s.get('text') or '').strip()
   if type(a)!=int or type(n)!=int or a<end or n<1 or a+n>cut['duration']:
    raise ValueError(f'第 {ci+1} 镜字幕重叠或超出分镜，请调整时间后重试')
   if not label or '\0' in label:raise ValueError(f'第 {ci+1} 镜字幕内容无效')
   end=a+n;old=s.get('talkParamId')
   if old is not None:
    if type(old)!=int or not 0<old<2000000000:raise ValueError('字幕 ID 无效')
    ids.add(old)
   key=str(project['cgId'])+'/'+cut['id']+'/'+str(s.get('id') or old or j)
   tag=hashlib.sha256(key.encode()).hexdigest()[:16]
   items.append(dict(start=a,duration=n,text=label,preferred=old or (1600000000+int(tag,16)%300000000),
                     original=s.get('originalText') or '',tag=tag))
  if items or ids:rows.append(dict(index=ci,managed=sorted(ids),entries=items))
  total+=len(items)
 if not rows:return
 game=Path(c['gameDirectory']).resolve()
 # Prefer the project profile; otherwise follow the configured game override.
 profile=project.get('soundProfile')
 if profile!='EF':
  ini=game/'modengine.ini';profile=''
  if ini.is_file():
   line=re.search(r'(?im)^\s*modOverrideDirectory\s*=\s*"?([^"\r\n;]+)',ini.read_text('utf8',errors='ignore'))
   if line:profile=line[1].strip().strip('\\/').replace('\\','/')
 root=(game/profile).resolve()
 if not root.is_relative_to(game):raise ValueError('配置的 Mod 目录超出游戏目录')
 def source(rel):
  for base in [root,game]:
   file=base/rel
   if file.is_file():return str(file)
  raise ValueError('无法读取字幕基础文件 '+rel)
 return run_native(c,'captionWrite',output=str(output),name=name,captionRows=rows,count=total,
                   param=source('param/gameparam/gameparam.parambnd.dcx'),msg=source('msg/zhocn/menu.msgbnd.dcx'))
