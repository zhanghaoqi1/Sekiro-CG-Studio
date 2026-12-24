"""Read-only MSBS geometry import, normalized to native cutscene map-local space."""
from pathlib import Path
import hashlib
import json
import re
import subprocess
import uuid
import numpy as np


def resolve_map_roots(path, c):
    path = Path(path).resolve()
    roots = []
    # map/mapstudio is relative to the selected mod, irrespective of the active mod.
    for parent in path.parents:
        if parent.name.lower() == 'map':
            roots.append(parent.parent)
            break
    if c.get('gameDirectory'):
        game = Path(c['gameDirectory']).resolve()
        if game not in roots:
            roots.append(game)
    return roots


def run_map_native(c, **args):
    cache = Path(args['cache']); cache.mkdir(parents=True, exist_ok=True)
    request = cache / (str(uuid.uuid4()) + '.request.json')
    result = request.with_suffix('.result.json')
    request.write_text(json.dumps(dict(c, result=str(result), **args), ensure_ascii=False), encoding='utf-8')
    p = subprocess.run([c['powershell'], '-NoProfile', '-File', str(Path(__file__).with_name('map_native.ps1')), '-Request', str(request)], capture_output=True, text=True, encoding='utf-8', errors='replace', creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
    if p.returncode:
        raise ValueError('MSB map read failed: ' + (p.stderr or p.stdout)[-6000:])
    return json.loads(result.read_text('utf-8-sig'))


def transform_vertices(vertices, part):
    rx, ry, rz = np.deg2rad(part['rotation'])
    cx, sx, cy, sy, cz, sz = np.cos(rx), np.sin(rx), np.cos(ry), np.sin(ry), np.cos(rz), np.sin(rz)
    x = np.array([[1,0,0],[0,cx,-sx],[0,sx,cx]])
    y = np.array([[cy,0,sy],[0,1,0],[-sy,0,cy]])
    z = np.array([[cz,-sz,0],[sz,cz,0],[0,0,1]])
    # Intrinsic YZX: RY @ RZ @ RX (MSB angles are degrees).
    return (np.asarray(vertices, dtype=float) * part['scale']) @ (y @ z @ x).T + part['position']


def map_coordinate_metadata(manifest, coordinate_space='map-local'):
    """MSB already contains the offset; native CG resources use its inverse.

    Matrices are row-major arrays acting on homogeneous column vectors.
    No map IDs or game-specific offset constants are embedded here.
    """
    if coordinate_space not in ('map-local', 'msb-world'):
        raise ValueError('Map coordinate space must be map-local or msb-world')
    offset = dict(manifest.get('mapOffset') or {})
    position = np.asarray(offset.get('position', [0,0,0]), dtype=float)
    degree = float(offset.get('rotationY', 0))
    if position.shape != (3,) or not np.isfinite(position).all() or not np.isfinite(degree):
        raise ValueError('MSB MapOffset must contain finite position and rotation')
    c, s = np.cos(np.deg2rad(degree)), np.sin(np.deg2rad(degree))
    rotation = np.array([[c,0,s],[0,1,0],[-s,0,c]])
    forward = np.eye(4);forward[:3,:3] = rotation;forward[:3,3] = position
    inverse = np.eye(4);inverse[:3,:3] = rotation.T;inverse[:3,3] = -rotation.T @ position
    offset.update(position=position.tolist(), rotationY=degree,
                  source='MSBS.Events.MapOffsets', present=bool(manifest.get('mapOffset')))
    return dict(coordinateSpace=coordinate_space, coordinateVersion=1, mapOffset=offset,
                localToWorld=forward.tolist(), worldToLocal=inverse.tolist())


def map_local_vertices(vertices, metadata):
    if metadata['coordinateSpace'] == 'msb-world':
        return np.asarray(vertices, dtype=float)
    matrix = np.asarray(metadata['worldToLocal'])
    return np.asarray(vertices, dtype=float) @ matrix[:3,:3].T + matrix[:3,3]


def radius_faces(vertices, faces, center, radius):
    if radius is None or len(faces) == 0:
        return faces
    # XZ disk/triangle intersection: vertices, segments, or disk center inside.
    # The bounding box is only an early rejection, never the final inclusion test.
    tv = vertices[faces][:,:,[0,2]]
    delta = np.maximum(np.maximum(tv.min(axis=1) - np.asarray(center)[[0,2]], np.asarray(center)[[0,2]] - tv.max(axis=1)), 0)
    candidates=np.einsum('ij,ij->i',delta,delta) <= radius * radius
    faces=faces[candidates];tv=tv[candidates]-np.asarray(center)[[0,2]]
    if not len(faces):return faces
    inside=np.zeros(len(faces),dtype=bool);crosses=[]
    for i in range(3):
        a=tv[:,i];b=tv[:,(i+1)%3];edge=b-a
        length=np.einsum('ij,ij->i',edge,edge)
        u=np.divide(-np.einsum('ij,ij->i',a,edge),length,out=np.zeros(len(length),dtype=float),where=length>0)
        closest=a+np.clip(u,0,1)[:,None]*edge
        inside |= np.einsum('ij,ij->i',closest,closest)<=radius*radius
        crosses.append(a[:,0]*b[:,1]-a[:,1]*b[:,0])
    crosses=np.stack(crosses,axis=1)
    area=crosses.sum(axis=1)
    center_inside=((crosses>=0).all(1)|(crosses<=0).all(1)) & (np.abs(area)>1e-12)
    return faces[inside|center_inside]


def normal_faces(mesh, vertex_count=65535):
    face_sets = [f for f in mesh.face_sets if int(f.flags) & (1|2|128) == 0]
    triangles = [np.asarray(f.triangulate(uses_0xffff_separators=vertex_count < 65536)).reshape(-1,3) for f in face_sets]
    if not triangles:
        return np.empty((0,3),dtype=np.int64)
    faces = np.concatenate(triangles).astype(np.int64)
    return faces[(faces[:,0]!=faces[:,1]) & (faces[:,1]!=faces[:,2]) & (faces[:,0]!=faces[:,2])]


def read_model(path):
    from soulstruct.flver import FLVER
    flver = FLVER.from_path(path)
    rows = []
    for mesh in flver.meshes:
        pos = next((a.array['position'] for a in mesh.vertex_arrays if 'position' in a.array.dtype.names),None)
        if pos is None:
            continue
        faces = normal_faces(mesh, len(pos))
        if not len(faces):
            continue
        pos = np.asarray(pos[:,:3],dtype='<f4')
        if not np.isfinite(pos).all() or np.any(faces < 0) or np.any(faces >= len(pos)):
            raise ValueError('FLVER has invalid positions or face indices')
        rows.append((pos, faces))
    return rows


def cluster_mesh(vertices, faces, cell):
    """Deterministic world-grid preview, preserving opposite face winding."""
    if not cell:return vertices,faces
    grid=np.rint(np.asarray(vertices,dtype=float)/cell).astype(np.int64)
    keys,inverse=np.unique(grid,axis=0,return_inverse=True)
    faces=inverse[faces]
    faces=faces[(faces[:,0]!=faces[:,1]) & (faces[:,1]!=faces[:,2]) & (faces[:,0]!=faces[:,2])]
    if not len(faces):return np.empty((0,3),dtype='<f4'),np.empty((0,3),dtype='<u4')
    # A,B,C and B,C,A are the same oriented face; C,B,A is retained separately.
    order=(np.arange(3)[None,:]+np.argmin(faces,axis=1)[:,None])%3
    faces=np.unique(np.take_along_axis(faces,order,axis=1),axis=0)
    used,remap=np.unique(faces,return_inverse=True)
    return (keys[used]*cell).astype('<f4'),remap.reshape(-1,3).astype('<u4')


def import_game_map(path, cache, c, center=None, radius=60, preview_cell=.2, coordinate_space='map-local'):
    path = Path(path).resolve(); cache = Path(cache).resolve()
    if not path.is_file() or not re.fullmatch(r'm\d{2}_\d{2}_\d{2}_\d{2}\.msb(?:\.dcx)?', path.name, re.I):
        raise ValueError('Select an existing mXX_XX_XX_XX.msb[.dcx] map file')
    center = np.asarray([0,0,0] if center is None else center, dtype=float)
    if center.shape != (3,) or not np.isfinite(center).all():
        raise ValueError('Map center must contain three finite coordinates')
    if radius is not None and (not np.isfinite(radius) or radius <= 0):
        raise ValueError('Map radius must be positive and finite, or null for the whole map')
    if not np.isfinite(preview_cell) or preview_cell<0:
        raise ValueError('Map preview cell must be finite and nonnegative; zero preserves original geometry')
    if coordinate_space not in ('map-local', 'msb-world'):
        raise ValueError('Map coordinate space must be map-local or msb-world')
    # Everything written by the native reader and importer is confined to cache.
    if cache == path or cache in path.parents:
        raise ValueError('Map cache must be separate from the source directory')
    cache.mkdir(parents=True,exist_ok=True)
    manifest = run_map_native(c, source=str(path), cache=str(cache/'map-models'), roots=[str(p) for p in resolve_map_roots(path,c)])
    coordinates = map_coordinate_metadata(manifest, coordinate_space)
    parts = manifest.get('parts',[]); missing = list(manifest.get('missing',[]))
    grouped = {}
    for part in parts:
        grouped.setdefault(part['model'],[]).append(part)
    vv=[]; ff=[]; count=0; original_vertices=0;original_triangles=0;used_parts=set(); source_models=[]; failed=[]
    for model in manifest.get('models',[]):
        checkpoint=(len(vv),count,original_vertices,original_triangles,set(used_parts))
        try:
            rows=read_model(model['path'])
            if not rows:
                raise ValueError('No normal LOD visible faces')
            for part in grouped.get(model['model'],[]):
                for vertices, faces in rows:
                    world=map_local_vertices(transform_vertices(vertices,part),coordinates)
                    if not np.isfinite(world).all():
                        raise ValueError('MSB transform produced non-finite vertices')
                    # Cheap model bound rejection avoids allocating triangle arrays for remote models.
                    if radius is not None:
                        lo=world[:,[0,2]].min(0);hi=world[:,[0,2]].max(0)
                        delta=np.maximum(np.maximum(lo-center[[0,2]],center[[0,2]]-hi),0)
                        if delta @ delta > radius*radius:continue
                    keep=radius_faces(world,faces,center,radius)
                    if not len(keep):continue
                    used, remap=np.unique(keep,return_inverse=True)
                    original_vertices+=len(used);original_triangles+=len(keep)
                    prepared,triangles=cluster_mesh(world[used],remap.reshape(-1,3),preview_cell)
                    if not len(triangles):continue
                    vv.append(prepared.astype('<f4'));ff.append(triangles.astype('<u4')+count);count+=len(prepared)
                    used_parts.add(part['name'])
            source_models.append(dict(model=model['model'],source=model['source'],sourceHash=model.get('sourceHash')))
        except Exception as exc:
            n,count,original_vertices,original_triangles,used_parts=checkpoint
            del vv[n:];del ff[n:]
            failed.append(dict(model=model['model'],source=model.get('source'),reason=str(exc)))
    missing.extend(failed)
    diagnostics=dict(map=path.name.split('.')[0],center=center.tolist(),radius=radius,previewCell=preview_cell,maxVertexDisplacement=float(np.sqrt(3)*preview_cell/2),originalVertices=original_vertices,originalTriangles=original_triangles,filter='XZ disk intersects triangle',totalParts=len(parts),loadedModels=len(source_models),includedParts=len(used_parts),missing=missing,partial=bool(missing),sources=source_models,modRoots=[str(p) for p in resolve_map_roots(path,c)])
    diagnostics.update(coordinates)
    if not vv:
        raise ValueError('No visible map triangles in the requested area. ' + json.dumps(diagnostics, ensure_ascii=False))
    v=np.concatenate(vv); f=np.concatenate(ff)
    if len(v)>np.iinfo(np.uint32).max:raise ValueError('Map exceeds uint32 vertex capacity; use a smaller radius')
    target=cache/(str(uuid.uuid4())+'.ground.bin')
    with target.open('wb') as stream:v.tofile(stream);f.tofile(stream)
    diagnostics.update(vertices=len(v),triangles=len(f),bounds=dict(min=v.min(0).tolist(),max=v.max(0).tolist()),sourceHash=hashlib.sha256(path.read_bytes()).hexdigest())
    diagnostics['suggestedViewBounds']=dict(min=np.percentile(v,1,axis=0).tolist(),max=np.percentile(v,99,axis=0).tolist())
    warnings = [f"{len(missing)} map models are missing or unreadable; geometry coverage is partial"] if missing else []
    if preview_cell:warnings.append(f'Approximate visible map preview using {preview_cell:g} m vertex grid; small features may collapse. This is not collision geometry. Use cell=0 for original faces.')
    if len(f)>2000000:warnings.append(f'Large map mesh: {len(f):,} triangles; rendering may be slow. Reduce the radius if necessary.')
    return dict(format='mesh',dataPath=str(target),vertices=len(v),indices=int(f.size),source=str(path),offset=[0,0,0],bounds=diagnostics['bounds'],suggestedViewBounds=diagnostics['suggestedViewBounds'],warnings=warnings,missing=missing,diagnostics=diagnostics,**coordinates)
