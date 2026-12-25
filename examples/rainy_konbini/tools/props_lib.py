# Shared helpers for tools/build_props.py: signed-distance sculpting, meshing, UV baking, GLB writing.
#
# Shapes are described as distance fields. That gives soft, bevelled forms from few numbers, and the
# exact surface normal at any point, so the low-poly meshes shade as smoothly as the original field.

import io
import json
import math
import struct

import numpy as np
from numba import njit, prange

# ------------------------------------------------------------------ distance field

ELLIPSOID, CONE, BOX, TORUS, PLANE = 0, 1, 2, 3, 4
UNION, SUBTRACT, INTERSECT = 0, 1, 2
ROW = 28


@njit( fastmath=True, inline='always' )
def smin( a, b, k ):

	m = a if a < b else b
	if k <= 0.0:
		return m
	h = 1.0 - abs( a - b ) / k
	if h <= 0.0:
		return m
	return m - h * h * h * k * ( 1.0 / 6.0 )


@njit( fastmath=True, inline='always' )
def prim_dist( q, x, y, z ):

	dx = x - q[ 13 ]
	dy = y - q[ 14 ]
	dz = z - q[ 15 ]
	lx = q[ 4 ] * dx + q[ 5 ] * dy + q[ 6 ] * dz
	ly = q[ 7 ] * dx + q[ 8 ] * dy + q[ 9 ] * dz
	lz = q[ 10 ] * dx + q[ 11 ] * dy + q[ 12 ] * dz
	t = int( q[ 0 ] )
	if t == 0:
		a = lx / q[ 16 ]
		b = ly / q[ 17 ]
		c = lz / q[ 18 ]
		k0 = math.sqrt( a * a + b * b + c * c )
		a /= q[ 16 ]
		b /= q[ 17 ]
		c /= q[ 18 ]
		k1 = math.sqrt( a * a + b * b + c * c )
		if k1 < 1e-9:
			return - min( q[ 16 ], q[ 17 ], q[ 18 ] )
		return k0 * ( k0 - 1.0 ) / k1
	if t == 1:
		# round cone along +y, optionally flattened in z
		r1 = q[ 16 ]
		r2 = q[ 17 ]
		h = q[ 18 ]
		sz = q[ 19 ]
		lz /= sz
		b = ( r1 - r2 ) / h
		if b > 0.999:
			b = 0.999
		elif b < - 0.999:
			b = - 0.999
		a = math.sqrt( 1.0 - b * b )
		qx = math.sqrt( lx * lx + lz * lz )
		kk = - b * qx + a * ly
		if kk < 0.0:
			d = math.sqrt( qx * qx + ly * ly ) - r1
		elif kk > a * h:
			d = math.sqrt( qx * qx + ( ly - h ) * ( ly - h ) ) - r2
		else:
			d = qx * a + ly * b - r1
		if sz < 1.0:
			# undo the anisotropic scale with the local gradient, keeps thickness true
			g = math.sqrt( lx * lx + ( lz / sz ) * ( lz / sz ) + 1e-12 ) / ( qx + 1e-6 )
			return d / max( 1.0, g )
		return d
	if t == 2:
		r = q[ 19 ]
		ax = abs( lx ) - q[ 16 ] + r
		ay = abs( ly ) - q[ 17 ] + r
		az = abs( lz ) - q[ 18 ] + r
		m = max( ax, ay, az )
		ax = max( ax, 0.0 )
		ay = max( ay, 0.0 )
		az = max( az, 0.0 )
		return math.sqrt( ax * ax + ay * ay + az * az ) + min( m, 0.0 ) - r
	if t == 3:
		a = math.sqrt( lx * lx + lz * lz ) - q[ 16 ]
		return math.sqrt( a * a + ly * ly ) - q[ 17 ]
	return ly


@njit( fastmath=True, inline='always' )
def field_point( prims, layers, x, y, z ):

	total = 1e3
	cur = - 1
	d = 1e3
	for i in range( prims.shape[ 0 ] ):
		q = prims[ i ]
		L = int( q[ 3 ] )
		if L != cur:
			if cur >= 0:
				total = combine( total, d, layers[ cur, 0 ], layers[ cur, 1 ] )
			cur = L
			d = 1e3
		k = q[ 2 ]
		op = int( q[ 1 ] )
		bx = x - q[ 25 ]
		by = y - q[ 26 ]
		bz = z - q[ 27 ]
		low = math.sqrt( bx * bx + by * by + bz * bz ) - q[ 24 ]
		if op == 0:
			if low > d + k:
				continue
		elif op == 1:
			if low > k - d:
				continue
		d = combine( d, prim_dist( q, x, y, z ), op, k )
	if cur >= 0:
		total = combine( total, d, layers[ cur, 0 ], layers[ cur, 1 ] )
	return total


@njit( fastmath=True, inline='always' )
def combine( d, e, op, k ):

	if op == 0:
		return smin( d, e, k )
	if op == 1:
		return - smin( - d, e, k )
	return - smin( - d, - e, k )


@njit( parallel=True, fastmath=True, cache=True )
def field_eval( prims, layers, P ):

	out = np.empty( P.shape[ 0 ] )
	for i in prange( P.shape[ 0 ] ):
		out[ i ] = field_point( prims, layers, P[ i, 0 ], P[ i, 1 ], P[ i, 2 ] )
	return out


@njit( parallel=True, fastmath=True, cache=True )
def field_grid( prims, layers, org, vox, n, block ):

	# coarse blocks far away from the surface are filled with one sample
	out = np.empty( ( n[ 0 ], n[ 1 ], n[ 2 ] ), dtype=np.float32 )
	bx = ( n[ 0 ] + block - 1 ) // block
	by = ( n[ 1 ] + block - 1 ) // block
	bz = ( n[ 2 ] + block - 1 ) // block
	reach = block * vox * 0.5 * 1.7320508 * 1.35 + vox * 2.0
	for bi in prange( bx * by * bz ):
		i0 = ( bi // ( by * bz ) ) * block
		j0 = ( ( bi // bz ) % by ) * block
		k0 = ( bi % bz ) * block
		i1 = min( i0 + block, n[ 0 ] )
		j1 = min( j0 + block, n[ 1 ] )
		k1 = min( k0 + block, n[ 2 ] )
		c = field_point( prims, layers, org[ 0 ] + vox * ( i0 + block * 0.5 ), org[ 1 ] + vox * ( j0 + block * 0.5 ), org[ 2 ] + vox * ( k0 + block * 0.5 ) )
		if abs( c ) > reach:
			for i in range( i0, i1 ):
				for j in range( j0, j1 ):
					for k in range( k0, k1 ):
						out[ i, j, k ] = c
		else:
			for i in range( i0, i1 ):
				for j in range( j0, j1 ):
					for k in range( k0, k1 ):
						out[ i, j, k ] = field_point( prims, layers, org[ 0 ] + vox * i, org[ 1 ] + vox * j, org[ 2 ] + vox * k )
	return out


@njit( parallel=True, fastmath=True, cache=True )
def prim_table( prims, P ):

	out = np.empty( ( P.shape[ 0 ], prims.shape[ 0 ] ) )
	for i in prange( P.shape[ 0 ] ):
		for j in range( prims.shape[ 0 ] ):
			out[ i, j ] = prim_dist( prims[ j ], P[ i, 0 ], P[ i, 1 ], P[ i, 2 ] )
	return out


def rot( axis, deg ):

	a = np.asarray( axis, float )
	a = a / np.linalg.norm( a )
	t = math.radians( deg )
	K = np.array( [ [ 0, - a[ 2 ], a[ 1 ] ], [ a[ 2 ], 0, - a[ 0 ] ], [ - a[ 1 ], a[ 0 ], 0 ] ] )
	return np.eye( 3 ) + math.sin( t ) * K + ( 1 - math.cos( t ) ) * K @ K


def euler( rx=0, ry=0, rz=0 ):

	return rot( ( 0, 1, 0 ), ry ) @ rot( ( 1, 0, 0 ), rx ) @ rot( ( 0, 0, 1 ), rz )


def frame_y( a, b, side=None ):

	# rotation whose +y runs from a to b; z stays close to `side`
	y = np.asarray( b, float ) - np.asarray( a, float )
	y = y / np.linalg.norm( y )
	s = np.array( [ 0.0, 0.0, 1.0 ] ) if side is None else np.asarray( side, float )
	x = np.cross( y, s )
	if np.linalg.norm( x ) < 1e-6:
		x = np.cross( y, [ 1.0, 0.0, 0.0 ] )
	x /= np.linalg.norm( x )
	z = np.cross( x, y )
	return np.stack( [ x, y, z ], axis=1 )


class Field:

	"""Ordered list of primitives. Layers are blended inside first, then folded into the total."""

	def __init__( self ):

		self.rows = []
		self.bones = []
		self.layers = []
		self.stack = []
		self.xf = ( np.eye( 3 ), np.zeros( 3 ) )
		self.bone = None

	def layer( self, k=0.0, op=UNION ):

		self.layers.append( ( op, k ) )
		return self

	def set_xf( self, R=None, t=None ):

		self.xf = ( np.eye( 3 ) if R is None else np.asarray( R, float ), np.zeros( 3 ) if t is None else np.asarray( t, float ) )
		return self

	def add( self, kind, R, c, params, bound, k=0.0, op=UNION, bone=None, bc=None ):

		if not self.layers:
			self.layer()
		R0, t0 = self.xf
		R = R0 @ np.asarray( R, float )
		c = R0 @ np.asarray( c, float ) + t0
		row = np.zeros( ROW )
		row[ 0 ] = kind
		row[ 1 ] = op
		row[ 2 ] = k
		row[ 3 ] = len( self.layers ) - 1
		row[ 4:13 ] = R.T.reshape( - 1 )
		row[ 13:16 ] = c
		row[ 16:16 + len( params ) ] = params
		row[ 24 ] = bound
		row[ 25:28 ] = c if bc is None else R0 @ np.asarray( bc, float ) + t0
		self.rows.append( row )
		self.bones.append( bone or self.bone )
		return self

	def ell( self, c, r, k=0.0, R=None, op=UNION, bone=None ):

		r = ( r, r, r ) if np.isscalar( r ) else r
		return self.add( ELLIPSOID, np.eye( 3 ) if R is None else R, c, r, max( r ), k, op, bone )

	def cone( self, a, b, r1, r2, k=0.0, flat=1.0, side=None, op=UNION, bone=None ):

		a = np.asarray( a, float )
		b = np.asarray( b, float )
		h = float( np.linalg.norm( b - a ) )
		return self.add( CONE, frame_y( a, b, side ), a, ( r1, r2, h, flat ), h * 0.5 + max( r1, r2 ), k, op, bone, bc=( a + b ) * 0.5 )

	def box( self, c, b, r=0.0, k=0.0, R=None, op=UNION, bone=None ):

		return self.add( BOX, np.eye( 3 ) if R is None else R, c, ( b[ 0 ], b[ 1 ], b[ 2 ], r ), float( np.linalg.norm( b ) ), k, op, bone )

	def torus( self, c, R0, r, k=0.0, R=None, op=UNION, bone=None ):

		return self.add( TORUS, np.eye( 3 ) if R is None else R, c, ( R0, r ), R0 + r, k, op, bone )

	def compile( self ):

		return np.array( self.rows ), np.array( self.layers, float )

	def eval( self, P ):

		a, b = self.compile()
		return field_eval( a, b, np.ascontiguousarray( np.asarray( P, float ) ) )

	def grad( self, P, e=4e-4 ):

		a, b = self.compile()
		return field_normal( lambda q: field_eval( a, b, q ), P, e )

	def table( self, P ):

		return prim_table( self.compile()[ 0 ], np.ascontiguousarray( np.asarray( P, float ) ) )

	def mesh( self, lo, hi, vox, block=8 ):

		a, b = self.compile()
		lo = np.asarray( lo, float )
		n = np.ceil( ( np.asarray( hi, float ) - lo ) / vox ).astype( np.int64 ) + 1
		g = field_grid( a, b, lo, vox, n, block )
		return iso_mesh( g, lo, vox )


def field_normal( f, P, e=4e-4 ):

	# tetrahedral differences
	K = np.array( [ [ 1, - 1, - 1 ], [ - 1, - 1, 1 ], [ - 1, 1, - 1 ], [ 1, 1, 1 ] ], float )
	g = np.zeros_like( np.asarray( P, float ) )
	for k in K:
		g += k * f( np.ascontiguousarray( P + k * e ) )[ :, None ]
	n = np.linalg.norm( g, axis=1, keepdims=True )
	return g / np.maximum( n, 1e-12 )


def iso_mesh( g, lo, vox ):

	from skimage.measure import marching_cubes
	v, f, _, _ = marching_cubes( g, 0.0, spacing=( vox, vox, vox ), allow_degenerate=False )
	return v.astype( float ) + lo, f.astype( np.int64 )


# ------------------------------------------------------------------ mesh utilities


def face_normals( V, F ):

	n = np.cross( V[ F[ :, 1 ] ] - V[ F[ :, 0 ] ], V[ F[ :, 2 ] ] - V[ F[ :, 0 ] ] )
	return n


def vertex_normals( V, F ):

	fn = face_normals( V, F )
	n = np.zeros_like( V )
	for k in range( 3 ):
		np.add.at( n, F[ :, k ], fn )
	return n / np.maximum( np.linalg.norm( n, axis=1, keepdims=True ), 1e-12 )


def largest_part( V, F, keep=1 ):

	from scipy.sparse import coo_matrix
	from scipy.sparse.csgraph import connected_components
	n = len( V )
	e = np.concatenate( [ F[ :, [ 0, 1 ] ], F[ :, [ 1, 2 ] ] ] )
	_, lab = connected_components( coo_matrix( ( np.ones( len( e ) ), ( e[ :, 0 ], e[ :, 1 ] ) ), shape=( n, n ) ), directed=False )
	cnt = np.bincount( lab[ F[ :, 0 ] ] )
	good = np.argsort( - cnt )[ :keep ]
	F = F[ np.isin( lab[ F[ :, 0 ] ], good ) ]
	return compact( V, F )


def compact( V, F, *extra ):

	used = np.unique( F )
	m = np.full( len( V ), - 1, np.int64 )
	m[ used ] = np.arange( len( used ) )
	out = ( V[ used ], m[ F ] )
	return out + tuple( e[ used ] for e in extra ) if extra else out


def to_bpy( name, V, F ):

	import bpy
	me = bpy.data.meshes.new( name )
	me.vertices.add( len( V ) )
	me.vertices.foreach_set( 'co', np.asarray( V, np.float32 ).ravel() )
	F = np.asarray( F )
	me.loops.add( F.size )
	me.loops.foreach_set( 'vertex_index', F.astype( np.int32 ).ravel() )
	me.polygons.add( len( F ) )
	me.polygons.foreach_set( 'loop_start', np.arange( 0, F.size, F.shape[ 1 ], dtype=np.int32 ) )
	me.update( calc_edges=True )
	ob = bpy.data.objects.new( name, me )
	bpy.context.scene.collection.objects.link( ob )
	return ob


def from_bpy( ob, mats=False ):

	# evaluated, triangulated copy
	import bpy
	dg = bpy.context.evaluated_depsgraph_get()
	ev = ob.evaluated_get( dg )
	me = ev.to_mesh()
	me.calc_loop_triangles()
	V = np.empty( len( me.vertices ) * 3, np.float32 )
	me.vertices.foreach_get( 'co', V )
	F = np.empty( len( me.loop_triangles ) * 3, np.int32 )
	me.loop_triangles.foreach_get( 'vertices', F )
	out = [ V.reshape( - 1, 3 ).astype( float ), F.reshape( - 1, 3 ).astype( np.int64 ) ]
	if mats:
		m = np.empty( len( me.loop_triangles ), np.int32 )
		me.loop_triangles.foreach_get( 'material_index', m )
		out.append( m )
	ev.to_mesh_clear()
	return tuple( out )


def drop( ob ):

	import bpy
	me = ob.data
	bpy.data.objects.remove( ob, do_unlink=True )
	if me and me.users == 0:
		bpy.data.meshes.remove( me )


def decimate( V, F, target, weight=None, factor=0.003 ):

	"""Quadric edge collapse. weight 0..1 per vertex: 1 keeps more detail (0 or 1 exactly would lock edges)."""
	ob = to_bpy( 'dec', V, F )
	m = ob.modifiers.new( 'd', 'DECIMATE' )
	m.ratio = min( 1.0, target / len( F ) )
	m.use_collapse_triangulate = True
	if weight is not None:
		vg = ob.vertex_groups.new( name='w' )
		q = np.round( np.clip( weight, 0.05, 0.95 ) * 20 ).astype( int )
		for s in range( 21 ):
			ids = np.nonzero( q == s )[ 0 ]
			if len( ids ):
				vg.add( ids.tolist(), s / 20, 'REPLACE' )
		m.vertex_group = 'w'
		m.invert_vertex_group = True
		m.vertex_group_factor = factor
	out = from_bpy( ob )
	drop( ob )
	return out


def neighbours( n, F ):

	from scipy.sparse import coo_matrix
	e = np.concatenate( [ F[ :, [ 0, 1 ] ], F[ :, [ 1, 2 ] ], F[ :, [ 2, 0 ] ] ] )
	e = np.concatenate( [ e, e[ :, ::- 1 ] ] )
	A = coo_matrix( ( np.ones( len( e ) ), ( e[ :, 0 ], e[ :, 1 ] ) ), shape=( n, n ) ).tocsr()
	A.data[ : ] = 1
	d = np.asarray( A.sum( axis=1 ) ).ravel()
	return A, np.maximum( d, 1 )


# ------------------------------------------------------------------ UV + texture baking


def clean_labels( F, lab, small=14 ):

	"""Merges stray islands of a face labelling into the neighbour they touch most."""
	from scipy.sparse import coo_matrix
	from scipy.sparse.csgraph import connected_components
	lab = lab.copy()
	pairs = face_pairs( F )
	for _ in range( 6 ):
		same = lab[ pairs[ :, 0 ] ] == lab[ pairs[ :, 1 ] ]
		p = pairs[ same ]
		_, comp = connected_components( coo_matrix( ( np.ones( len( p ) ), ( p[ :, 0 ], p[ :, 1 ] ) ), shape=( len( F ), len( F ) ) ), directed=False )
		cnt = np.bincount( comp )
		moved = False
		for c in np.nonzero( cnt < small )[ 0 ]:
			q = pairs[ ~ same ]
			nb = np.concatenate( [ lab[ q[ comp[ q[ :, 0 ] ] == c, 1 ] ], lab[ q[ comp[ q[ :, 1 ] ] == c, 0 ] ] ] )
			if len( nb ):
				lab[ comp == c ] = np.bincount( nb ).argmax()
				moved = True
		if not moved:
			break
	return lab


def face_pairs( F ):

	"""Index pairs of faces sharing an edge."""
	e = np.sort( np.concatenate( [ F[ :, [ 0, 1 ] ], F[ :, [ 1, 2 ] ], F[ :, [ 2, 0 ] ] ] ), 1 )
	fid = np.tile( np.arange( len( F ) ), 3 )
	o = np.lexsort( ( e[ :, 1 ], e[ :, 0 ] ) )
	e, fid = e[ o ], fid[ o ]
	m = np.all( e[ 1: ] == e[ :- 1 ], 1 )
	return np.stack( [ fid[ :- 1 ][ m ], fid[ 1: ][ m ] ], 1 )


def unwrap_charts( V, F, lab, cut, density, size=512, padding=4 ):

	"""One chart per face label. cut( face centres, labels ) returns a side per face and, for a tube,
	whether a point lies on the half where it may be opened: sides meeting there become a seam.
	density scales the texels a face receives. Returns corner uvs (len(F),3,2) in 0..1, v up."""
	import bpy
	import xatlas
	ob = to_bpy( 'uv', V, F )
	me = ob.data
	ev = np.empty( len( me.edges ) * 2, np.int32 )
	me.edges.foreach_get( 'vertices', ev )
	ev = np.sort( ev.reshape( - 1, 2 ), 1 )
	key = { ( a, b ): i for i, ( a, b ) in enumerate( ev.tolist() ) }
	seam = np.zeros( len( ev ), bool )
	owner = np.full( ( len( ev ), 2 ), - 1 )
	for f, t in enumerate( F.tolist() ):
		for a, b in ( ( t[ 0 ], t[ 1 ] ), ( t[ 1 ], t[ 2 ] ), ( t[ 2 ], t[ 0 ] ) ):
			i = key[ ( a, b ) if a < b else ( b, a ) ]
			owner[ i, 0 if owner[ i, 0 ] < 0 else 1 ] = f
	la, lb = lab[ owner[ :, 0 ] ], lab[ owner[ :, 1 ] ]
	seam |= la != lb
	C = V[ F ].mean( 1 )
	side, _ = cut( C, lab )
	_, may = cut( V[ ev ].mean( 1 ), la )
	seam |= ( la == lb ) & may & ( side[ owner[ :, 0 ] ] != side[ owner[ :, 1 ] ] )
	me.edges.foreach_set( 'use_seam', seam )
	bpy.context.view_layer.objects.active = ob
	ob.select_set( True )
	bpy.ops.object.mode_set( mode='EDIT' )
	bpy.ops.mesh.select_all( action='SELECT' )
	bpy.ops.uv.unwrap( method='ANGLE_BASED', fill_holes=True, margin=0.0 )
	bpy.ops.object.mode_set( mode='OBJECT' )
	uv = np.empty( len( me.loops ) * 2, np.float32 )
	me.uv_layers.active.data.foreach_get( 'uv', uv )
	drop( ob )
	uv = uv.reshape( - 1, 3, 2 ).astype( float )
	# equal texel density, then a tight pack
	NF, _, uvv = split_corners( F, uv )
	A3 = np.linalg.norm( face_normals( V, F ), axis=1 )
	d1, d2 = uv[ :, 1 ] - uv[ :, 0 ], uv[ :, 2 ] - uv[ :, 0 ]
	A2 = np.abs( d1[ :, 0 ] * d2[ :, 1 ] - d1[ :, 1 ] * d2[ :, 0 ] )
	for l in np.unique( lab ):
		m = lab == l
		k = math.sqrt( ( A3[ m ] ).sum() / max( A2[ m ].sum(), 1e-12 ) ) * density[ l ]
		vs = np.unique( NF[ m ] )
		uvv[ vs ] = ( uvv[ vs ] - uvv[ vs ].mean( 0 ) ) * k * 1000 + 5000 * ( l + 1 )
	at = xatlas.Atlas()
	at.add_uv_mesh( uvv.astype( np.float32 ), NF.astype( np.uint32 ) )
	po = xatlas.PackOptions()
	po.resolution, po.padding, po.bilinear, po.bruteForce = size, padding, True, True
	at.generate( xatlas.ChartOptions(), po )
	vm, ix, out = at[ 0 ]
	k = max( at.width, at.height )
	return ( out[ ix ] * np.array( [ at.width, at.height ] ) / k ).astype( float ), at.chart_count


def split_corners( F, *corner ):

	"""Weld identical corners. corner arrays are (faces,3,c). Returns new faces, source vertex index, per-vertex data."""
	flat = [ F.reshape( - 1, 1 ).astype( float ) ] + [ np.round( c.reshape( - 1, c.shape[ - 1 ] ), 6 ) for c in corner ]
	key = np.concatenate( flat, axis=1 )
	_, first, inv = np.unique( key, axis=0, return_index=True, return_inverse=True )
	order = np.argsort( first )
	rank = np.empty_like( order )
	rank[ order ] = np.arange( len( order ) )
	first = first[ order ]
	NF = rank[ inv.reshape( - 1 ) ].reshape( - 1, 3 )
	return ( NF, F.reshape( - 1 )[ first ] ) + tuple( c.reshape( - 1, c.shape[ - 1 ] )[ first ] for c in corner )


def raster_uv( uv, size ):

	"""Per texel: triangle index and barycentrics (-1 where empty). uv = (T,3,2), v up."""
	W, H = size
	tri = np.full( ( H, W ), - 1, np.int64 )
	bary = np.zeros( ( H, W, 3 ) )
	p = uv * np.array( [ W, H ] ) - 0.5
	for t in range( len( uv ) ):
		a, b, c = p[ t ]
		x0 = max( 0, int( math.floor( min( a[ 0 ], b[ 0 ], c[ 0 ] ) ) ) )
		x1 = min( W - 1, int( math.ceil( max( a[ 0 ], b[ 0 ], c[ 0 ] ) ) ) )
		y0 = max( 0, int( math.floor( min( a[ 1 ], b[ 1 ], c[ 1 ] ) ) ) )
		y1 = min( H - 1, int( math.ceil( max( a[ 1 ], b[ 1 ], c[ 1 ] ) ) ) )
		det = ( b[ 0 ] - a[ 0 ] ) * ( c[ 1 ] - a[ 1 ] ) - ( c[ 0 ] - a[ 0 ] ) * ( b[ 1 ] - a[ 1 ] )
		if abs( det ) < 1e-9 or x1 < x0 or y1 < y0:
			continue
		gx, gy = np.meshgrid( np.arange( x0, x1 + 1 ), np.arange( y0, y1 + 1 ) )
		w1 = ( ( gx - a[ 0 ] ) * ( c[ 1 ] - a[ 1 ] ) - ( c[ 0 ] - a[ 0 ] ) * ( gy - a[ 1 ] ) ) / det
		w2 = ( ( b[ 0 ] - a[ 0 ] ) * ( gy - a[ 1 ] ) - ( gx - a[ 0 ] ) * ( b[ 1 ] - a[ 1 ] ) ) / det
		w0 = 1 - w1 - w2
		e = 0.75 / max( 1.0, math.sqrt( abs( det ) ) )  # half-texel conservative
		ok = ( w0 >= - e ) & ( w1 >= - e ) & ( w2 >= - e )
		sub = tri[ y0:y1 + 1, x0:x1 + 1 ]
		inside = ( w0 >= 0 ) & ( w1 >= 0 ) & ( w2 >= 0 )
		put = ok & ( ( sub < 0 ) | inside )
		sub[ put ] = t
		bary[ y0:y1 + 1, x0:x1 + 1 ][ put ] = np.stack( [ w0, w1, w2 ], - 1 )[ put ]
	return tri, bary


def dilate( img, mask, steps ):

	img = img.copy()
	mask = mask.copy()
	for _ in range( steps ):
		acc = np.zeros_like( img )
		cnt = np.zeros( mask.shape )
		for dy, dx in ( ( 0, 1 ), ( 0, - 1 ), ( 1, 0 ), ( - 1, 0 ), ( 1, 1 ), ( - 1, - 1 ), ( 1, - 1 ), ( - 1, 1 ) ):
			m = np.roll( mask, ( dy, dx ), ( 0, 1 ) )
			acc += np.roll( img, ( dy, dx ), ( 0, 1 ) ) * m[ ..., None ]
			cnt += m
		new = ( ~ mask ) & ( cnt > 0 )
		img[ new ] = acc[ new ] / cnt[ new ][ :, None ]
		mask |= new
	return img, mask


def value_noise( P, seed=0 ):

	"""Smooth 3D value noise in [0,1], deterministic."""
	P = np.asarray( P, float )
	i = np.floor( P ).astype( np.int64 )
	f = P - i
	f = f * f * f * ( f * ( f * 6 - 15 ) + 10 )
	out = np.zeros( len( P ) )
	for dx in ( 0, 1 ):
		for dy in ( 0, 1 ):
			for dz in ( 0, 1 ):
				h = ( ( i[ :, 0 ] + dx ) * 374761393 + ( i[ :, 1 ] + dy ) * 668265263 + ( i[ :, 2 ] + dz ) * 2147483647 + seed * 974634777 ) & 0xffffffff
				h = ( ( h ^ ( h >> 13 ) ) * 1274126177 ) & 0xffffffff
				h = ( h ^ ( h >> 16 ) ) & 0xffff
				w = ( f[ :, 0 ] if dx else 1 - f[ :, 0 ] ) * ( f[ :, 1 ] if dy else 1 - f[ :, 1 ] ) * ( f[ :, 2 ] if dz else 1 - f[ :, 2 ] )
				out += w * h / 65535.0
	return out


def smoothstep( a, b, x ):

	t = np.clip( ( x - a ) / ( b - a ), 0, 1 )
	return t * t * ( 3 - 2 * t )


def srgb( h ):

	h = h.lstrip( '#' )
	return np.array( [ int( h[ i:i + 2 ], 16 ) / 255 for i in ( 0, 2, 4 ) ] )


def to_linear( c ):

	c = np.asarray( c, float )
	return np.where( c <= 0.04045, c / 12.92, ( ( c + 0.055 ) / 1.055 ) ** 2.4 )


def encode_image( rgb, fmt='WEBP', quality=86, alpha=None ):

	"""rgb float 0..1 (H,W,3) with v up → bytes with v down, as glTF expects."""
	from PIL import Image
	a = np.clip( np.round( rgb[ ::- 1 ] * 255 ), 0, 255 ).astype( np.uint8 )
	if alpha is not None:
		a = np.concatenate( [ a, np.clip( np.round( alpha[ ::- 1 ] * 255 ), 0, 255 ).astype( np.uint8 )[ ..., None ] ], - 1 )
	b = io.BytesIO()
	if fmt == 'WEBP':
		Image.fromarray( a ).save( b, 'WEBP', quality=quality, method=6 )
	else:
		Image.fromarray( a ).save( b, 'PNG', optimize=True )
	return b.getvalue()


# ------------------------------------------------------------------ GLB writer

CT = { np.dtype( 'int8' ): 5120, np.dtype( 'uint8' ): 5121, np.dtype( 'int16' ): 5122, np.dtype( 'uint16' ): 5123, np.dtype( 'uint32' ): 5125, np.dtype( 'float32' ): 5126 }
KIND = { 1: 'SCALAR', 2: 'VEC2', 3: 'VEC3', 4: 'VEC4', 16: 'MAT4' }


class GLB:

	"""Small glTF 2.0 writer with KHR_mesh_quantization, skins, morph targets and embedded images."""

	def __init__( self ):

		self.bin = bytearray()
		self.j = { 'asset': { 'version': '2.0', 'generator': 'rainy_konbini/build_props.py' }, 'scene': 0, 'scenes': [ { 'nodes': [] } ], 'nodes': [], 'meshes': [], 'materials': [], 'accessors': [], 'bufferViews': [] }
		self.ext = set()
		self.cache = {}
		self.tris = 0

	def view( self, data, target=None, stride=None ):

		while len( self.bin ) % 4:
			self.bin.append( 0 )
		v = { 'buffer': 0, 'byteOffset': len( self.bin ), 'byteLength': len( data ) }
		if target:
			v[ 'target' ] = target
		if stride:
			v[ 'byteStride' ] = stride
		self.bin += data
		self.j[ 'bufferViews' ].append( v )
		return len( self.j[ 'bufferViews' ] ) - 1

	def accessor( self, a, normalized=False, target=34962, minmax=False ):

		a = np.asarray( a )
		if a.ndim == 1:
			a = a[ :, None ]
		n, c = a.shape
		key = ( a.dtype.str, a.shape, normalized, target, a.tobytes() )
		if key in self.cache:
			return self.cache[ key ]
		size = a.dtype.itemsize * c
		stride = None
		data = a
		if target == 34962 and size % 4:
			pad = ( 4 - size % 4 ) // a.dtype.itemsize
			data = np.concatenate( [ a, np.zeros( ( n, pad ), a.dtype ) ], 1 )
			stride = size + pad * a.dtype.itemsize
		acc = { 'bufferView': self.view( data.tobytes(), target, stride ), 'componentType': CT[ a.dtype ], 'count': n, 'type': KIND[ c ] }
		if normalized:
			acc[ 'normalized' ] = True
		if minmax:
			acc[ 'min' ] = [ float( x ) for x in a.min( 0 ) ]
			acc[ 'max' ] = [ float( x ) for x in a.max( 0 ) ]
		self.j[ 'accessors' ].append( acc )
		self.cache[ key ] = len( self.j[ 'accessors' ] ) - 1
		return self.cache[ key ]

	def sparse( self, a, rows, normalized=False ):

		"""Accessor that is zero except in the given rows (morph targets)."""
		a = np.asarray( a )
		v = a[ rows ]
		acc = { 'componentType': CT[ a.dtype ], 'count': len( a ), 'type': KIND[ a.shape[ 1 ] ], 'min': [ float( x ) for x in a.min( 0 ) ], 'max': [ float( x ) for x in a.max( 0 ) ] }
		if normalized:
			acc[ 'normalized' ] = True
		key = ( 'rows', rows.tobytes() )
		if key not in self.cache:
			self.cache[ key ] = self.view( rows.astype( np.uint16 ).tobytes() )
		acc[ 'sparse' ] = { 'count': len( rows ), 'indices': { 'bufferView': self.cache[ key ], 'componentType': 5123 }, 'values': { 'bufferView': self.view( v.tobytes() ) } }
		self.j[ 'accessors' ].append( acc )
		return len( self.j[ 'accessors' ] ) - 1

	def image( self, data, mime='image/webp' ):

		self.j.setdefault( 'images', [] ).append( { 'bufferView': self.view( data ), 'mimeType': mime } )
		self.j.setdefault( 'samplers', [ { 'magFilter': 9729, 'minFilter': 9987, 'wrapS': 33071, 'wrapT': 33071 } ] )
		src = len( self.j[ 'images' ] ) - 1
		t = { 'sampler': 0 }
		if mime == 'image/webp':
			self.ext.add( 'EXT_texture_webp' )
			t[ 'extensions' ] = { 'EXT_texture_webp': { 'source': src } }
		else:
			t[ 'source' ] = src
		self.j.setdefault( 'textures', [] ).append( t )
		return len( self.j[ 'textures' ] ) - 1

	def material( self, name, color=( 1, 1, 1 ), metal=0.0, rough=0.5, emissive=None, strength=None, tex=None, emissive_tex=None, alpha=None, double=False, extras=None ):

		p = { 'baseColorFactor': [ round( float( x ), 5 ) for x in color ] + [ 1.0 if alpha is None else alpha ], 'metallicFactor': metal, 'roughnessFactor': rough }
		if tex is not None:
			p[ 'baseColorTexture' ] = { 'index': tex }
		m = { 'name': name, 'pbrMetallicRoughness': p }
		if emissive is not None:
			m[ 'emissiveFactor' ] = [ round( float( x ), 5 ) for x in emissive ]
		if emissive_tex is not None:
			m[ 'emissiveTexture' ] = { 'index': emissive_tex }
		if strength is not None:
			self.ext.add( 'KHR_materials_emissive_strength' )
			m[ 'extensions' ] = { 'KHR_materials_emissive_strength': { 'emissiveStrength': strength } }
		if alpha is not None and alpha < 1:
			m[ 'alphaMode' ] = 'BLEND'
		if double:
			m[ 'doubleSided' ] = True
		if extras:
			m[ 'extras' ] = extras
		self.j[ 'materials' ].append( m )
		return len( self.j[ 'materials' ] ) - 1

	def node( self, name, parent=None, t=None, q=None, s=None, mesh=None, skin=None, extras=None ):

		n = { 'name': name }
		if t is not None and np.any( np.abs( t ) > 1e-9 ):
			n[ 'translation' ] = [ round( float( x ), 6 ) for x in t ]
		if q is not None and abs( q[ 3 ] ) < 1 - 1e-9:
			n[ 'rotation' ] = [ round( float( x ), 7 ) for x in q ]
		if s is not None:
			n[ 'scale' ] = [ float( x ) for x in ( ( s, s, s ) if np.isscalar( s ) else s ) ]
		if mesh is not None:
			n[ 'mesh' ] = mesh
		if skin is not None:
			n[ 'skin' ] = skin
		if extras:
			n[ 'extras' ] = extras
		self.j[ 'nodes' ].append( n )
		i = len( self.j[ 'nodes' ] ) - 1
		if parent is None:
			self.j[ 'scenes' ][ 0 ][ 'nodes' ].append( i )
		else:
			self.j[ 'nodes' ][ parent ].setdefault( 'children', [] ).append( i )
		return i

	def mesh( self, name, prims, morph_names=None, weights=None ):

		m = { 'name': name, 'primitives': prims }
		if morph_names:
			m[ 'extras' ] = { 'targetNames': morph_names }
			m[ 'weights' ] = weights or [ 0.0 ] * len( morph_names )
		self.j[ 'meshes' ].append( m )
		return len( self.j[ 'meshes' ] ) - 1

	def indices( self, F, nverts ):

		self.tris += len( F )
		F = np.asarray( F ).reshape( - 1 )
		return self.accessor( F.astype( np.uint16 if nverts < 65535 else np.uint32 ), target=34963 )

	def write( self, path ):

		j = dict( self.j )
		if self.ext:
			j[ 'extensionsUsed' ] = sorted( self.ext )
			req = sorted( e for e in self.ext if e in ( 'KHR_mesh_quantization', 'EXT_texture_webp' ) )
			if req:
				j[ 'extensionsRequired' ] = req
		while len( self.bin ) % 4:
			self.bin.append( 0 )
		j[ 'buffers' ] = [ { 'byteLength': len( self.bin ) } ]
		s = json.dumps( j, separators=( ',', ':' ), ensure_ascii=False ).encode()
		s += b' ' * ( - len( s ) % 4 )
		total = 12 + 8 + len( s ) + 8 + len( self.bin )
		with open( path, 'wb' ) as fh:
			fh.write( struct.pack( '<III', 0x46546C67, 2, total ) + struct.pack( '<II', len( s ), 0x4E4F534A ) + s + struct.pack( '<II', len( self.bin ), 0x004E4942 ) + bytes( self.bin ) )
		return total


def quat_from_matrix( R ):

	"""Returns x, y, z, w."""
	m = np.asarray( R, float )
	t = np.trace( m )
	if t > 0:
		s = math.sqrt( t + 1 ) * 2
		q = [ ( m[ 2, 1 ] - m[ 1, 2 ] ) / s, ( m[ 0, 2 ] - m[ 2, 0 ] ) / s, ( m[ 1, 0 ] - m[ 0, 1 ] ) / s, s / 4 ]
	else:
		i = int( np.argmax( np.diag( m ) ) )
		j, k = ( i + 1 ) % 3, ( i + 2 ) % 3
		s = math.sqrt( max( 1e-12, 1 + m[ i, i ] - m[ j, j ] - m[ k, k ] ) ) * 2
		q = [ 0, 0, 0, ( m[ k, j ] - m[ j, k ] ) / s ]
		q[ i ] = s / 4
		q[ j ] = ( m[ j, i ] + m[ i, j ] ) / s
		q[ k ] = ( m[ k, i ] + m[ i, k ] ) / s
	q = np.array( q )
	q /= np.linalg.norm( q )
	return q if q[ 3 ] >= 0 else - q
