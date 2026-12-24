import sys, tempfile, unittest
from pathlib import Path
from unittest.mock import patch
import numpy as np
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'backend'))
from game_map import transform_vertices, radius_faces, import_game_map, resolve_map_roots, normal_faces, cluster_mesh, map_coordinate_metadata, map_local_vertices


class GameMapTests(unittest.TestCase):
    def test_missing_map_offset_is_identity_for_m11_01(self):
        metadata=map_coordinate_metadata({})
        np.testing.assert_array_equal(map_local_vertices([[-180,-68.37,69.4]],metadata),[[-180,-68.37,69.4]])
        self.assertFalse(metadata['mapOffset']['present'])

    def test_m11_02_offset_embedding_returns_unplaced_map_piece_vertices(self):
        # Independently observed MSBS m000000_0000 carries exactly this event
        # transform. Undoing it must recover FLVER coordinates, including yaw.
        part=dict(position=[-8.5,-45,-62.5],rotation=[0,27,0],scale=[1,1,1])
        metadata=map_coordinate_metadata(dict(mapOffset=dict(position=[-8.5,-45,-62.5],rotationY=27)))
        raw=np.array([[0,0,0],[100,2,0],[0,-5,100],[-4,8,12]])
        np.testing.assert_allclose(map_local_vertices(transform_vertices(raw,part),metadata),raw,atol=1e-12)
        # Literal unit-axis landmark in MSB space uses sin/cos(27 degrees).
        np.testing.assert_allclose(map_local_vertices([[-7.6089934758,-45,-62.9539904997]],metadata),[[1,0,0]],atol=1e-9)
        np.testing.assert_allclose(np.array(metadata['localToWorld'])@np.array(metadata['worldToLocal']),np.eye(4),atol=1e-12)

    def test_invalid_offset_rejects_before_partial_geometry_can_hide_the_error(self):
        for offset in [dict(position=[1,2],rotationY=27),dict(position=[1,2,3],rotationY=float('nan'))]:
            with self.assertRaises(ValueError):map_coordinate_metadata(dict(mapOffset=offset))

    def test_map_offset_is_removed_before_radius_crop_without_moving_part_data(self):
        # A +90 degree world offset maps local (2,3,4) to (14,23,28).
        # Cropping in world space would discard this triangle entirely.
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)/'m11_02_00_00.msb';p.write_bytes(b'msb')
            part=dict(name='piece',model='m000000',position=[10,20,30],rotation=[0,90,0],scale=[1,1,1])
            manifest=dict(mapOffset=dict(position=[10,20,30],rotationY=90,eventName='offset'),parts=[part],models=[dict(model='m000000',path='fixture',source='fixture')])
            vertices=np.array([[2,3,4],[3,3,4],[2,3,5]])
            with patch('game_map.run_map_native',return_value=manifest),patch('game_map.read_model',return_value=[(vertices,np.array([[0,1,2]]))]):
                result=import_game_map(p,Path(d)/'cache',{},center=[2,3,4],radius=2,preview_cell=0)
            np.testing.assert_allclose(np.fromfile(result['dataPath'],dtype='<f4',count=9).reshape(-1,3),vertices,atol=1e-6)
            self.assertEqual(result['coordinateSpace'],'map-local')
            self.assertEqual(result['mapOffset']['rotationY'],90)
            self.assertEqual(part['position'],[10,20,30])

    def test_explicit_msb_world_mode_retains_msb_placements(self):
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)/'m11_02_00_00.msb';p.touch()
            manifest=dict(mapOffset=dict(position=[10,20,30],rotationY=90),parts=[dict(name='p',model='m',position=[10,20,30],rotation=[0,90,0],scale=[1,1,1])],models=[dict(model='m',source='fixture',path='fixture')])
            with patch('game_map.run_map_native',return_value=manifest),patch('game_map.read_model',return_value=[(np.array([[2,3,4],[3,3,4],[2,3,5]]),np.array([[0,1,2]]))]):
                result=import_game_map(p,Path(d)/'cache',{},radius=None,preview_cell=0,coordinate_space='msb-world')
            np.testing.assert_allclose(np.fromfile(result['dataPath'],dtype='<f4',count=9).reshape(-1,3),[[14,23,28],[14,23,27],[15,23,28]])

    def test_transform_scale_then_intrinsic_yzx_rotation_then_translation(self):
        p = dict(scale=[2,3,4], rotation=[0,90,0], position=[10,20,30])
        np.testing.assert_allclose(transform_vertices([[1,0,0]], p), [[10,20,28]], atol=1e-6)
        p.update(rotation=[90,90,90])
        np.testing.assert_allclose(transform_vertices([[1,2,3]], p), [[16,22,18]], atol=1e-6)

    def test_radius_keeps_crossing_triangle_even_when_no_vertex_inside(self):
        v = np.array([[-100,0,-100],[100,0,-100],[0,0,100],[200,0,200],[201,0,200],[200,0,201]])
        f = np.array([[0,1,2],[3,4,5]])
        self.assertEqual(radius_faces(v,f,[0,0,0],1).tolist(), [[0,1,2]])
        self.assertEqual(len(radius_faces(v,f,[0,0,0],None)),2)

    def test_radius_rejects_triangle_bbox_false_positive(self):
        v=np.array([[2,0,-1],[2,0,2],[-1,0,2]])
        self.assertEqual(len(radius_faces(v,np.array([[0,1,2]]),[0,0,0],.1)),0)

    def test_roots_are_relative_to_selected_mod_not_global_active_mod(self):
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)/'otherMod/map/mapstudio/m11_03_00_00.msb.dcx';p.parent.mkdir(parents=True);p.touch()
            roots=resolve_map_roots(p, dict(gameDirectory=d))
            self.assertEqual(roots[0],Path(d)/'otherMod')
            self.assertEqual(roots[1],Path(d))

    def test_normal_lod_only(self):
        class Face:
            def __init__(self,flag):self.flags=flag
            def triangulate(self,**kw):return np.array([[0,1,2]])
        class Mesh:face_sets=[Face(0),Face(1),Face(2),Face(128)]
        self.assertEqual(normal_faces(Mesh()).tolist(),[[0,1,2]])

    def test_partial_missing_and_binary_layout_preserve_every_face(self):
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)/'map/mapstudio/m11_03_00_00.msb.dcx';p.parent.mkdir(parents=True);p.write_bytes(b'msb')
            model=Path(d)/'test.flver';model.write_bytes(b'flver')
            manifest=dict(parts=[dict(name='piece',model='m000001',position=[10,0,0],rotation=[0,0,0],scale=[1,1,1])],models=[dict(model='m000001',path=str(model),source='mod.mapbnd.dcx')],missing=[dict(model='m000002',reason='not found')])
            faces=np.tile([[0,1,2]],(250001,1))
            with patch('game_map.run_map_native',return_value=manifest),patch('game_map.read_model',return_value=[(np.array([[0,0,0],[1,0,0],[0,0,1]]),faces)]):
                result=import_game_map(p,Path(d)/'cache',{},center=[10,0,0],radius=None,preview_cell=0)
            self.assertEqual(result['indices'],750003)
            self.assertTrue(result['diagnostics']['partial'])
            self.assertEqual(result['offset'],[0,0,0])
            self.assertEqual(Path(result['dataPath']).stat().st_size,3*12+750003*4)
            np.testing.assert_allclose(np.fromfile(result['dataPath'],dtype='<f4',count=9).reshape(-1,3),[[10,0,0],[11,0,0],[10,0,1]])

    def test_invalid_inputs_fail_before_native(self):
        with tempfile.TemporaryDirectory() as d:
            p=Path(d)/'m11_03_00_00.msb';p.touch()
            for center,radius in [([0,0,0],-1),([0,float('nan'),0],2),([1,2],2),([0,0,0],float('inf'))]:
                with self.assertRaises(ValueError):import_game_map(p,d,{},center=center,radius=radius)

    def test_cluster_preserves_plane_boundary_and_opposite_winding(self):
        v=np.array([[0,0,0],[1,0,0],[1,0,1],[0,0,1],[.01,0,.01]])
        f=np.array([[0,1,2],[0,2,3],[4,1,2],[2,1,0]])
        vertices,faces=cluster_mesh(v,f,.2)
        self.assertEqual(len(vertices),4)
        self.assertEqual(len(faces),3)
        np.testing.assert_allclose(vertices.min(0),[0,0,0])
        np.testing.assert_allclose(vertices.max(0),[1,0,1])
        self.assertTrue(np.all(vertices[:,1]==0))

    def test_cluster_zero_preserves_every_face(self):
        v=np.array([[0,0,0],[1,0,0],[0,0,1]])
        f=np.tile([[0,1,2]],(5,1))
        out,faces=cluster_mesh(v,f,0)
        np.testing.assert_array_equal(out,v)
        np.testing.assert_array_equal(faces,f)

if __name__=='__main__':unittest.main()
