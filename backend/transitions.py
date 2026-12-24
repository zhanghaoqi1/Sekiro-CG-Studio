"""Recognized native fade resources; project transition configuration."""
def transition_rows(t,duration):
 if not t or t.get('mode')=='inherit':return None
 if t.get('mode')=='cut':return []
 if t.get('mode')!='custom':raise ValueError('画面过渡模式无效')
 values=[t.get(k,0) for k in ('blackIn','fadeIn','fadeOut','blackOut')]
 if any(type(v) is not int or v<0 for v in values) or sum(values)>duration:raise ValueError('过渡时长必须为非负整数且总和不超过分镜时长')
 black_in,fade_in,fade_out,black_out=values;rows=[]
 if black_in:rows.append(dict(kind='hold',start=0,duration=black_in))
 if fade_in:rows.append(dict(kind='in',start=black_in,duration=fade_in))
 if fade_out:rows.append(dict(kind='out',start=duration-black_out-fade_out,duration=fade_out))
 if black_out:rows.append(dict(kind='hold',start=duration-black_out,duration=black_out))
 return rows

def read_transitions(mqb,cut_index):
 rows=[]
 for tl in mqb['Cuts'][cut_index]['Timelines']:
  for d in tl['Dispositions']:
   kind=mqb['Resources'][d['ResourceIndex']]['Unk48']
   if kind not in (15,16,17):continue
   fields={f['Name']:f['Value'] for f in d['CustomData']}
   common=dict(start=d['StartFrame'],duration=d['Duration'])
   if kind==17 and {'beginFadeCol','endFadeCol'}<=fields.keys():
    begin=int(fields['beginFadeCol'])&0xffffffff;end=int(fields['endFadeCol'])&0xffffffff
    if begin==end==0xff000000:rows.append(dict(kind='hold',**common))
    else:rows.append(dict(kind='color',begin=begin,end=end,**common))
   elif kind in (15,16) and 'fadeCol' in fields:
    rows.append(dict(kind='in' if kind==15 else 'out',color=fields['fadeCol'],**common))
 return dict(mode='inherit',native=rows)
