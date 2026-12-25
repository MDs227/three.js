# Panel modelling for the cars.
#
# A body is a side profile swept across the car and rounded off against a half-width function. That makes
# an implicit surface, so every point of a flat drawing can be lifted onto it together with an exact normal.
# There are two drawings per body: the side view ( x, y ) and the strip ( t, z ) that runs from the front
# valance over bonnet, screen, roof and tail. Windows, shut lines, lamps and trims are plain polygons in
# them, which gives crisp outlines from few triangles and needs no booleans.

import math

import numpy as np
import shapely
from scipy.ndimage import gaussian_filter1d
from scipy.spatial import cKDTree
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import unary_union

from props_lib import face_normals, field_normal

EPS = 2e-5


# ------------------------------------------------------------------ curves


def fillet( pts ):

	"""Polyline from ( x, y, radius ) corners, radius 0 keeps the corner."""
	out = []
	n = len( pts )
	for i, ( x, y, r ) in enumerate( pts ):
		p = np.array( [ x, y ], float )
		if i in ( 0, n - 1 ) or r <= 0:
			out.append( p )
			continue
		a = np.array( pts[ i - 1 ][ :2 ], float ) - p
		b = np.array( pts[ i + 1 ][ :2 ], float ) - p
		la, lb = np.linalg.norm( a ), np.linalg.norm( b )
		a, b = a / la, b / lb
		half = 0.5 * math.acos( np.clip( a @ b, - 1, 1 ) )
		if half > math.pi / 2 - 1e-4:
			out.append( p )
			continue
		d = min( r / math.tan( half ), 0.49 * la, 0.49 * lb )
		r = d * math.tan( half )
		c = p + ( a + b ) / np.linalg.norm( a + b ) * r / math.sin( half )
		v0, v1 = p + a * d - c, p + b * d - c
		sweep = math.pi - 2 * half
		m = max( 2, int( sweep / 0.05 ) )
		s = np.sign( v0[ 0 ] * v1[ 1 ] - v0[ 1 ] * v1[ 0 ] )
		for k in range( m + 1 ):
			t = s * sweep * k / m
			out.append( c + np.array( [ v0[ 0 ] * math.cos( t ) - v0[ 1 ] * math.sin( t ), v0[ 0 ] * math.sin( t ) + v0[ 1 ] * math.cos( t ) ] ) )
	return np.array( out )


def resample( P, step ):

	d = np.linalg.norm( np.diff( P, axis=0 ), axis=1 )
	keep = np.concatenate( [ [ True ], d > 1e-9 ] )
	P = P[ keep ]
	s = np.concatenate( [ [ 0 ], np.cumsum( np.linalg.norm( np.diff( P, axis=0 ), axis=1 ) ) ] )
	u = np.linspace( 0, s[ - 1 ], int( round( s[ - 1 ] / step ) ) + 1 )
	return np.stack( [ np.interp( u, s, P[ :, k ] ) for k in range( P.shape[ 1 ] ) ], 1 )


class Profile:

	"""Side view outline, from the front valance over bonnet and roof to the rear valance."""

	STEP = 0.001

	def __init__( self, pts, soften=0.006 ):

		P = resample( fillet( [ p[ :3 ] for p in pts ] ), self.STEP )
		P = gaussian_filter1d( P, soften / self.STEP, axis=0, mode='nearest' ) if soften else P
		self.P = P = resample( P, self.STEP )
		T = np.gradient( P, axis=0 )
		self.T = T / np.linalg.norm( T, axis=1, keepdims=True )
		self.N = np.stack( [ self.T[ :, 1 ], - self.T[ :, 0 ] ], 1 )
		self.t = np.concatenate( [ [ 0 ], np.cumsum( np.linalg.norm( np.diff( P, axis=0 ), axis=1 ) ) ] )
		self.len = self.t[ - 1 ]
		self.tree = cKDTree( P )
		self.name = { p[ 3 ]: self.t[ self.tree.query( p[ :2 ] )[ 1 ] ] for p in pts if len( p ) > 3 }

	def near( self, x, y ):

		q = np.stack( [ x, y ], - 1 )
		i = np.clip( self.tree.query( q )[ 1 ], 1, len( self.P ) - 2 )
		d = q - self.P[ i ]
		a = np.clip( ( d * self.T[ i ] ).sum( - 1 ) / self.STEP, - 1, 1 )[ :, None ]
		n = self.N[ i ] + 0.5 * a * ( self.N[ i + 1 ] - self.N[ i - 1 ] )
		return ( ( d - a * self.STEP * self.T[ i ] ) * n ).sum( - 1 ), self.t[ i ]

	def at( self, t ):

		return tuple( np.stack( [ np.interp( t, self.t, A[ :, k ] ) for k in ( 0, 1 ) ], - 1 ) for A in ( self.P, self.N ) )

	def find( self, axis, value, a, b ):

		"""Arc length where x or y (axis 0/1) reaches value between the named corners a and b."""
		lo, hi = ( self.name[ s ] if isinstance( s, str ) else s for s in ( a, b ) )
		m = ( self.t >= lo - 1e-6 ) & ( self.t <= hi + 1e-6 )
		v, t = self.P[ m, axis ], self.t[ m ]
		return float( t[ np.argmin( np.abs( v - value ) ) ] )


class Shell:

	def __init__( self, profile, half, radius, warp, p=2.4 ):

		# half( x, y ): half width; radius( x, y ): edge rounding; warp( x, y, q ) → dx, dy: bow of the panels, q = ( z / 0.6 )²
		self.prof, self.half, self.radius, self.warp, self.p = profile, half, radius, warp, p

	def F( self, P ):

		x, y, z = P[ :, 0 ], P[ :, 1 ], np.abs( P[ :, 2 ] )
		dx, dy = self.warp( x, y, ( z / 0.6 ) ** 2 )
		a = self.prof.near( x + dx, y + dy )[ 0 ]
		b = z - self.half( x, y )
		r = self.radius( x, y )
		u, v = np.maximum( a + r, 0 ), np.maximum( b + r, 0 )
		return ( u ** self.p + v ** self.p ) ** ( 1 / self.p ) + np.minimum( np.maximum( a, b ), - r )

	def normal( self, P ):

		return field_normal( self.F, P, 6e-4 )

	def unwarp( self, X, Y, z ):

		x, y = X.copy(), Y.copy()
		q = ( z / 0.6 ) ** 2
		for _ in range( 12 ):
			dx, dy = self.warp( x, y, q )
			x, y = X - dx, Y - dy
		return x, y

	def bisect( self, make, lo, hi ):

		lo, hi = lo.copy(), hi.copy()
		for _ in range( 34 ):
			m = 0.5 * ( lo + hi )
			inside = self.F( make( m ) ) < 0
			lo, hi = np.where( inside, m, lo ), np.where( inside, hi, m )
		P = make( 0.5 * ( lo + hi ) )
		return P, self.normal( P )

	def side( self, uv ):

		x, y = uv[ :, 0 ], uv[ :, 1 ]
		return self.bisect( lambda z: np.stack( [ x, y, z ], 1 ), np.zeros( len( x ) ), np.full( len( x ), 1.2 ) )

	def strip( self, uv ):

		t, z = uv[ :, 0 ], uv[ :, 1 ]
		c, n = self.prof.at( t )
		x, y = self.unwarp( c[ :, 0 ], c[ :, 1 ], z )
		return self.bisect( lambda s: np.stack( [ x + s * n[ :, 0 ], y + s * n[ :, 1 ], z ], 1 ), np.full( len( t ), - 0.12 ), np.full( len( t ), 0.03 ) )

	def edge( self, t ):

		"""Points on the rounded edge where both drawings meet (its 45 degree line)."""
		c, n = self.prof.at( t )
		z = np.full( len( t ), 0.6 )
		k = 1 - 2 ** ( - 1 / self.p )
		x, y = c[ :, 0 ], c[ :, 1 ]
		for _ in range( 60 ):
			d = self.radius( x, y ) * k
			x, y = self.unwarp( c[ :, 0 ] - d * n[ :, 0 ], c[ :, 1 ] - d * n[ :, 1 ], z )
			z = 0.5 * z + 0.5 * ( self.half( x, y ) - d )
		return np.stack( [ x, y, z ], 1 )


# ------------------------------------------------------------------ drawings → triangles


def rounded( poly, r, segs=4 ):

	"""Round all corners of a polygon."""
	if not isinstance( poly, Polygon ):
		poly = Polygon( poly )
	return poly.buffer( - r, join_style='mitre' ).buffer( 2 * r, quad_segs=segs ).buffer( - r, quad_segs=segs )


def inset( poly, d, segs=4 ):

	return poly.buffer( - d, quad_segs=segs, join_style='mitre' if d > 0 else 'round' )


def band( pts, w, cap='flat' ):

	return LineString( pts ).buffer( w / 2, cap_style=cap, join_style='mitre' )


def rect( x0, y0, x1, y1 ):

	return Polygon( [ ( x0, y0 ), ( x1, y0 ), ( x1, y1 ), ( x0, y1 ) ] )


def boundary_lines( g ):

	if g.is_empty:
		return []
	b = g.boundary if g.geom_type in ( 'Polygon', 'MultiPolygon' ) else g
	return [ l for l in ( b.geoms if hasattr( b, 'geoms' ) else [ b ] ) if l.length > 1e-6 ]


class Seam:

	"""Corner points shared by the side and the strip drawing, so that the two meshes meet without a gap."""

	TOL = 0.0032

	def __init__( self, P, N ):

		self.P, self.N, self.depth = P, N, {}


class Drawing:

	"""Flat panel drawing. Later entries are painted over earlier ones."""

	def __init__( self, lift, outline, base='paint', grid=0.14, seg=0.16 ):

		self.lift, self.outline, self.base, self.grid, self.seg = lift, outline, base, grid, seg
		self.areas = []  # polygon, material, slope id
		self.levels = []  # geometry, depth
		self.guides = []
		self.slopes = 0
		self.seam = None  # ( corner points of this outline, Seam ) where it meets the other drawing

	def paint( self, poly, mat ):

		self.areas.append( ( poly, mat, 0 ) )
		return self

	def hole( self, poly ):

		return self.paint( poly, None )

	def step( self, poly, depth, slope=0.006, mat='paint', top=None ):

		"""Sunk (depth > 0) or raised (< 0) area with a sloped rim that catches the light. top=False cuts it out."""
		self.slopes += 1
		inner = inset( poly, slope )
		self.areas.append( ( poly, mat, self.slopes ) )
		self.areas.append( ( inner, None if top is False else top or mat, 0 ) )
		self.levels.append( ( inner, depth ) )
		return inner

	def groove( self, pts, w=0.008, depth=0.007, mat='gap' ):

		line = pts if hasattr( pts, 'geom_type' ) else LineString( pts )
		self.areas.append( ( line.buffer( w / 2, cap_style='flat', join_style='mitre' ), mat, 0 ) )
		if mat != 'gap':  # a black gap shows no depth
			self.levels.append( ( line, depth ) )
		return self

	def guide( self, g ):

		self.guides += boundary_lines( g if hasattr( g, 'geom_type' ) else LineString( g ) )
		return self

	def linework( self ):

		out = []
		for poly, _, _ in self.areas:
			out += boundary_lines( poly )
		for g, _ in self.levels:
			if g.geom_type.endswith( 'LineString' ):
				out += boundary_lines( g )
		return out + self.guides

	def net( self ):

		"""Noded line work → points, edges, depth per point."""
		own = boundary_lines( self.outline )
		if self.seam is None:
			own = [ shapely.segmentize( l, self.seg ) for l in own ]
		lines = own + [ shapely.segmentize( l, self.seg ) for l in self.linework() ]
		area = self.outline.buffer( 1e-5 )
		net = shapely.set_precision( unary_union( [ l.intersection( area ) for l in lines ] ), 1e-5 )
		net = unary_union( [ g for g in ( net.geoms if hasattr( net, 'geoms' ) else [ net ] ) if g.geom_type.endswith( 'LineString' ) ] )
		idx, pts, edges = {}, [], set()
		for l in ( net.geoms if hasattr( net, 'geoms' ) else [ net ] ):
			prev = None
			for p in l.coords:
				k = ( round( p[ 0 ] * 1e5 ), round( p[ 1 ] * 1e5 ) )
				if k not in idx:
					idx[ k ] = len( pts )
					pts.append( ( k[ 0 ] / 1e5, k[ 1 ] / 1e5 ) )
				i = idx[ k ]
				if prev is not None and prev != i:
					edges.add( ( min( prev, i ), max( prev, i ) ) )
				prev = i
		return net, np.array( pts ), edges, self.depth_at( pts )

	def depth_at( self, pts ):

		vp = shapely.points( np.asarray( pts, float ) )
		depth = np.zeros( len( vp ) )
		for g, d in self.levels:
			depth[ shapely.dwithin( vp, g, EPS ) ] = d
		return depth

	def on_seam( self, pts ):

		"""Index of the seam corner each point belongs to ( - 1: none ) and the fractional position of loose ones."""
		C, seam = self.seam
		a, d = C[ :- 1 ], np.diff( C, axis=0 )
		f = np.clip( ( ( pts[ :, None ] - a ) * d ).sum( 2 ) / ( d * d ).sum( 1 ), 0, 1 )
		dist = np.linalg.norm( pts[ :, None ] - a - f[ ..., None ] * d, axis=2 )
		i = dist.argmin( 1 )
		k = np.arange( len( pts ) )
		at = i + f[ k, i ]
		near = np.linalg.norm( pts[ :, None ] - C, axis=2 )
		c = near.argmin( 1 )
		on = dist[ k, i ] < 3e-5
		return np.where( on & ( near[ k, c ] < seam.TOL ), c, - 1 ), np.where( on & ( near[ k, c ] >= seam.TOL ), at, - 1.0 )

	def solve( self ):

		import bpy  # noqa: F401  (makes mathutils importable)
		from mathutils import Vector
		from mathutils.geometry import delaunay_2d_cdt
		net, pts, edges, level = self.net()
		if self.seam is not None:
			# crossings next to a shared corner move onto it
			own = self.on_seam( pts )[ 0 ]
			C = self.seam[ 0 ]
			first = {}
			remap = np.arange( len( pts ) )
			for i in np.argsort( np.where( own >= 0, np.linalg.norm( pts - C[ own ], axis=1 ), 9 ), kind='stable' ):
				if own[ i ] >= 0:
					j = first.setdefault( own[ i ], i )
					remap[ i ] = j
					pts[ i ] = C[ own[ i ] ]
					if abs( level[ i ] ) > abs( level[ j ] ):
						level[ j ] = level[ i ]
			live = np.unique( remap )
			new = np.full( len( pts ), - 1 )
			new[ live ] = np.arange( len( live ) )
			edges = { tuple( sorted( ( new[ remap[ a ] ], new[ remap[ b ] ] ) ) ) for a, b in edges }
			edges = { e for e in edges if e[ 0 ] != e[ 1 ] }
			pts, level = pts[ live ], level[ live ]
		# regular interior points keep the triangles well shaped
		x0, y0, x1, y1 = self.outline.bounds
		h = self.grid
		gx, gy = np.meshgrid( np.arange( x0, x1 + h, h ), np.arange( y0, y1 + h, h * 0.866 ) )
		gx = gx + ( np.arange( gx.shape[ 0 ] ) % 2 )[ :, None ] * h / 2
		G = np.stack( [ gx.ravel(), gy.ravel() ], 1 )
		g = shapely.points( G )
		dead = [ p for p, m, _ in self.areas if m is None ]
		ok = shapely.contains( self.outline, g ) & ( shapely.distance( g, net ) > 0.38 * h )
		for p in dead:
			ok &= ~ shapely.contains( p, g )
		level = { ( round( p[ 0 ] * 1e6 ), round( p[ 1 ] * 1e6 ) ): d for p, d in zip( pts, level ) }
		pts = [ tuple( float( c ) for c in p ) for p in pts ] + [ tuple( float( c ) for c in p ) for p in G[ ok ] ]
		vo, _, fo, _, _, _ = delaunay_2d_cdt( [ Vector( p ) for p in pts ], sorted( ( int( a ), int( b ) ) for a, b in edges ), [], 0, 1e-6, False )
		V = np.array( [ v[ : ] for v in vo ], float )
		F = np.array( [ f for f in fo ], np.int64 )
		C = V[ F ].mean( 1 )
		keep = shapely.contains_xy( self.outline, C[ :, 0 ], C[ :, 1 ] )
		a, b = V[ F[ :, 1 ] ] - V[ F[ :, 0 ] ], V[ F[ :, 2 ] ] - V[ F[ :, 0 ] ]
		keep &= np.abs( a[ :, 0 ] * b[ :, 1 ] - a[ :, 1 ] * b[ :, 0 ] ) > 1e-9
		F, C = F[ keep ], C[ keep ]
		mats = [ self.base ]
		lab = np.zeros( len( F ), int )
		slope = np.zeros( len( F ), int )
		for poly, mat, sid in self.areas:
			m = shapely.contains_xy( poly, C[ :, 0 ], C[ :, 1 ] )
			if mat not in mats:
				mats.append( mat )
			lab[ m ] = mats.index( mat )
			slope[ m ] = sid
		depth = self.depth_at( V )
		for i, v in enumerate( V ):
			d = level.get( ( round( v[ 0 ] * 1e6 ), round( v[ 1 ] * 1e6 ) ) )
			if d is not None:
				depth[ i ] = d
		live = lab != ( mats.index( None ) if None in mats else - 1 )
		return V, F[ live ], [ mats[ i ] for i in lab[ live ] ], slope[ live ], depth

	def build( self, model, node='body', mirror=True, flip=False, only=None, offset=0.0, color=None ):

		V, F, mats, slope, depth = self.solve()
		used = np.unique( F )
		P = np.zeros( ( len( V ), 3 ) )
		N = np.zeros( ( len( V ), 3 ) )
		P[ used ], N[ used ] = self.lift( V[ used ] )
		if self.seam is not None and not offset:
			C, seam = self.seam
			d = np.linalg.norm( V[ :, None ] - C, axis=2 )
			i = d.argmin( 1 )
			for v in np.nonzero( d[ np.arange( len( V ) ), i ] < 2e-6 )[ 0 ]:
				P[ v ], N[ v ] = seam.P[ i[ v ] ], seam.N[ i[ v ] ]
				depth[ v ] = seam.depth.setdefault( int( i[ v ] ), depth[ v ] )
		Q = P - ( depth + offset )[ :, None ] * N
		fn = face_normals( Q, F )
		bad = ( fn * N[ F ].mean( 1 ) ).sum( 1 ) < 0
		F[ bad ] = F[ bad ][ :, [ 0, 2, 1 ] ]
		fn[ bad ] *= - 1
		CN = N[ F ].copy()  # corner normals
		for s in np.unique( slope[ slope > 0 ] ):
			f = np.nonzero( slope == s )[ 0 ]
			acc = np.zeros( ( len( V ), 3 ) )
			for k in range( 3 ):
				np.add.at( acc, F[ f, k ], fn[ f ] )
			acc /= np.maximum( np.linalg.norm( acc, axis=1, keepdims=True ), 1e-12 )
			top = depth[ np.unique( F[ f ] ) ].min()
			low = depth[ F[ f ] ] > top + 1e-6
			CN[ f ] = np.where( low[ ..., None ], acc[ F[ f ] ], CN[ f ] )
		mats = np.array( [ m if m else '' for m in mats ] )
		for m in np.unique( mats ):
			if only and m not in only:
				continue
			f = mats == m
			CP = Q[ F[ f ] ]
			CQ = CN[ f ]
			if flip:
				CP, CQ = CP[ :, [ 0, 2, 1 ] ], - CQ[ :, [ 0, 2, 1 ] ]
			model.soup( str( m ), CP, CQ, node=node, mirror=mirror, color=color )
		return self


# ------------------------------------------------------------------ small parts


def rbox( size, r=0.01, taper=None ):

	"""Box with rounded edges: 24 vertices, flat faces keep flat normals and the bevels blend between them."""
	h = np.asarray( size, float ) / 2
	r = min( r, h.min() * 0.98 )
	V, N, F = [], [], []
	sg = [ ( a, b, c ) for a in ( - 1, 1 ) for b in ( - 1, 1 ) for c in ( - 1, 1 ) ]
	ix = {}
	for ax in range( 3 ):
		for s in sg:
			p = np.array( s ) * ( h - r )
			p[ ax ] = s[ ax ] * h[ ax ]
			n = np.zeros( 3 )
			n[ ax ] = s[ ax ]
			ix[ ( ax, s ) ] = len( V )
			V.append( p )
			N.append( n )
	quad = lambda a, b, c, d: F.extend( [ ( a, b, c ), ( a, c, d ) ] )
	for ax in range( 3 ):
		u, v = ( ax + 1 ) % 3, ( ax + 2 ) % 3
		for s in ( - 1, 1 ):
			def c( su, sv, ax=ax, u=u, v=v, s=s ):
				t = [ 0, 0, 0 ]
				t[ ax ], t[ u ], t[ v ] = s, su, sv
				return ix[ ( ax, tuple( t ) ) ]
			quad( c( - 1, - 1 ), c( 1, - 1 ), c( 1, 1 ), c( - 1, 1 ) )
		for su in ( - 1, 1 ):
			for sv in ( - 1, 1 ):
				def e( face, sa, ax=ax, u=u, v=v, su=su, sv=sv ):
					t = [ 0, 0, 0 ]
					t[ ax ], t[ u ], t[ v ] = sa, su, sv
					return ix[ ( face, tuple( t ) ) ]
				quad( e( u, - 1 ), e( u, 1 ), e( v, 1 ), e( v, - 1 ) )
	for s in sg:
		F.append( ( ix[ ( 0, s ) ], ix[ ( 1, s ) ], ix[ ( 2, s ) ] ) )
	V, N, F = np.array( V ), np.array( N ), np.array( F )
	fn = face_normals( V, F )
	bad = ( fn * N[ F ].sum( 1 ) ).sum( 1 ) < 0
	F[ bad ] = F[ bad ][ :, [ 0, 2, 1 ] ]
	if taper is not None:
		V = taper( V )
	return V, N, F


def lathe( prof, n=24, sharp=40, a0=0.0, a1=360.0 ):

	"""Revolve ( axial, radius ) points about +z. Corners sharper than `sharp` degrees get split normals."""
	prof = np.asarray( prof, float )
	d = np.diff( prof, axis=0 )
	sn = np.stack( [ - d[ :, 1 ], d[ :, 0 ] ], 1 )  # ( axial, radial ) normal, outside is right of travel
	sn = sn / np.maximum( np.linalg.norm( sn, axis=1, keepdims=True ), 1e-12 )
	full = abs( a1 - a0 - 360 ) < 1e-6
	ang = np.radians( np.linspace( a0, a1, n + 1 ) )[ : n if full else n + 1 ]
	V, N, F = [], [], []

	def ring( p, m ):

		s = len( V )
		for a in ang:
			V.append( ( p[ 1 ] * math.cos( a ), p[ 1 ] * math.sin( a ), p[ 0 ] ) )
			N.append( ( m[ 1 ] * math.cos( a ), m[ 1 ] * math.sin( a ), m[ 0 ] ) )
		return s

	cs = math.cos( math.radians( sharp ) )
	rings = []
	for i in range( len( sn ) ):
		na = nb = sn[ i ]
		if i > 0 and sn[ i - 1 ] @ sn[ i ] > cs:
			na = sn[ i - 1 ] + sn[ i ]
		if i < len( sn ) - 1 and sn[ i + 1 ] @ sn[ i ] > cs:
			nb = sn[ i + 1 ] + sn[ i ]
		rings.append( ( ring( prof[ i ], na / np.linalg.norm( na ) ), ring( prof[ i + 1 ], nb / np.linalg.norm( nb ) ) ) )
	m = len( ang )
	for i, ( a, b ) in enumerate( rings ):
		for k in range( n ):
			k1 = ( k + 1 ) % m
			if prof[ i ][ 1 ] > 1e-6:
				F.append( ( a + k, a + k1, b + k ) if prof[ i + 1 ][ 1 ] < 1e-6 else ( a + k, a + k1, b + k1 ) )
			if prof[ i + 1 ][ 1 ] > 1e-6:
				F.append( ( a + k, b + k1, b + k ) )
	return orient( np.array( V ), np.array( N ), np.array( F ) )


def orient( V, N, F ):

	fn = face_normals( V, F )
	F = F[ np.linalg.norm( fn, axis=1 ) > 1e-12 ]
	fn = face_normals( V, F )
	bad = ( fn * N[ F ].sum( 1 ) ).sum( 1 ) < 0
	F = F.copy()
	F[ bad ] = F[ bad ][ :, [ 0, 2, 1 ] ]
	return V, N, F


def section_rect( w, h, r ):

	"""Rounded rectangle section: ( out, up ) points with face normals."""
	a, b = w / 2, h / 2
	P = [ ( a, - b + r ), ( a, b - r ), ( a - r, b ), ( - a + r, b ), ( - a, b - r ), ( - a, - b + r ), ( - a + r, - b ), ( a - r, - b ) ]
	N = [ ( 1, 0 ), ( 1, 0 ), ( 0, 1 ), ( 0, 1 ), ( - 1, 0 ), ( - 1, 0 ), ( 0, - 1 ), ( 0, - 1 ) ]
	return np.array( P, float ), np.array( N, float )


def section_bar( w, h ):

	"""Four corners with diagonal normals: shades like a round bar for half the triangles."""
	P = np.array( [ ( 1, - 1 ), ( 1, 1 ), ( - 1, 1 ), ( - 1, - 1 ) ], float ) * ( w / 2, h / 2 )
	N = np.array( [ ( 1, - 1 ), ( 1, 1 ), ( - 1, 1 ), ( - 1, - 1 ) ], float ) / math.sqrt( 2 )
	return P, N


def sweep( section, path, up=( 0, 1, 0 ), out=None, caps=True, scale=None ):

	"""Extrude a section along a path. The section's first axis points to the right of travel seen from above."""
	S, SN = section
	path = np.asarray( path, float )
	T = np.gradient( path, axis=0 )
	T /= np.linalg.norm( T, axis=1, keepdims=True )
	up = np.asarray( up, float )
	V, N, F = [], [], []
	k = len( S )
	for i, p in enumerate( path ):
		u = up - ( up @ T[ i ] ) * T[ i ]
		u /= np.linalg.norm( u )
		o = np.cross( T[ i ], u )
		s = 1.0 if scale is None else scale[ i ]
		for ( a, b ), ( na, nb ) in zip( S, SN ):
			V.append( p + s * ( a * o + b * u ) )
			N.append( na * o + nb * u )
	for i in range( len( path ) - 1 ):
		for j in range( k ):
			a, b = i * k + j, i * k + ( j + 1 ) % k
			F += [ ( a, b, b + k ), ( a, b + k, a + k ) ]
	V, N, F = orient( np.array( V ), np.array( N ), np.array( F ) )
	if caps:
		for i, s in ( ( 0, - 1 ), ( len( path ) - 1, 1 ) ):
			b = len( V )
			V = np.concatenate( [ V, V[ i * k:i * k + k ] ] )
			N = np.concatenate( [ N, np.tile( T[ i ] * s, ( k, 1 ) ) ] )
			F = np.concatenate( [ F, [ ( b, b + j, b + j + 1 ) for j in range( 1, k - 1 ) ] ] )
		V, N, F = orient( V, N, F )
	return V, N, F


def tube( path, r, n=6, caps=False ):

	a = np.arange( n ) * 2 * math.pi / n
	c = np.stack( [ np.cos( a ), np.sin( a ) ], 1 )
	rs = np.broadcast_to( np.asarray( r, float ), ( len( path ), ) )
	return sweep( ( c, c ), path, up=( 0.13, 0.97, 0.21 ), caps=caps, scale=rs )


def grid_patch( P, N=None, flip=False ):

	"""( a, b, 3 ) points → triangles."""
	a, b = P.shape[ :2 ]
	i = np.arange( a * b ).reshape( a, b )
	q = np.stack( [ i[ :- 1, :- 1 ], i[ 1:, :- 1 ], i[ 1:, 1: ], i[ :- 1, 1: ] ], - 1 ).reshape( - 1, 4 )
	F = np.concatenate( [ q[ :, [ 0, 1, 2 ] ], q[ :, [ 0, 2, 3 ] ] ] )
	V = P.reshape( - 1, 3 )
	if flip:
		F = F[ :, [ 0, 2, 1 ] ]
	if N is None:
		fn = face_normals( V, F )
		n = np.zeros_like( V )
		for k in range( 3 ):
			np.add.at( n, F[ :, k ], fn )
		N = n / np.maximum( np.linalg.norm( n, axis=1, keepdims=True ), 1e-12 )
	else:
		N = N.reshape( - 1, 3 )
	return V, N, F


def ellipsoid( r, n=10, m=6, cut=None ):

	th = np.linspace( 0, math.pi, m + 1 )
	pts = [ ( - math.cos( t ), math.sin( t ) ) for t in th ]
	V, N, F = lathe( pts, n, sharp=80 )
	r = np.asarray( r, float )
	V = V * r
	N = N / r
	N /= np.linalg.norm( N, axis=1, keepdims=True )
	return V, N, F


def place( part, t=( 0, 0, 0 ), R=None, s=None ):

	V, N, F = part[ :3 ]
	if s is not None:
		s = np.asarray( s, float )
		V, N = V * s, N / s
		N = N / np.linalg.norm( N, axis=1, keepdims=True )
	if R is not None:
		V, N = V @ R.T, N @ R.T
	return ( V + np.asarray( t, float ), N, F ) + tuple( part[ 3: ] )


# ------------------------------------------------------------------ collecting and writing


TINTED = { 'lamp_amber': ( 0.55, 0.17, 0.012 ), 'lamp_clear': ( 0.56, 0.60, 0.60 ), 'gold': ( 0.72, 0.46, 0.115 ) }  # drawn with the textured material


class Model:

	def __init__( self, white=( 0.02, 0.02 ) ):

		self.parts = {}
		self.white = white  # uv of a white texel

	def soup( self, mat, CP, CN, uv=None, node='body', mirror=False, color=None, keep=True ):

		"""Triangle corners ( n, 3, 3 ) with corner normals. keep=False leaves only the mirrored copy."""
		if not len( CP ):
			return
		if mat in TINTED:
			mat, color = 'plate', TINTED[ mat ]
		if uv is None:
			uv = np.broadcast_to( np.array( self.white, float ), ( len( CP ), 3, 2 ) )
		C = np.broadcast_to( np.array( ( 1.0, 1.0, 1.0 ) if color is None else color, float ), CP.shape )
		l = self.parts.setdefault( node, {} ).setdefault( mat, [] )
		if keep:
			l.append( ( CP, CN, uv, C ) )
		if mirror:
			m, o = np.array( [ 1, 1, - 1 ] ), [ 0, 2, 1 ]
			l.append( ( ( CP * m )[ :, o ], ( CN * m )[ :, o ], uv[ :, o ], C[ :, o ] ) )

	def add( self, mat, part, node='body', mirror=False, color=None ):

		V, N, F = part[ :3 ]
		self.soup( mat, V[ F ], N[ F ], part[ 3 ][ F ] if len( part ) > 3 else None, node, mirror, color )

	def count( self ):

		return { n: { m: sum( len( p[ 0 ] ) for p in l ) for m, l in d.items() } for n, d in self.parts.items() }

	def total( self, node='body' ):

		return sum( self.count().get( node, {} ).values() )

	def cull( self, wheels=(), dirs=150, low=- 0.55 ):

		"""Drops body triangles nobody can see from outside, the reflection in the wet ground included."""
		from mathutils.bvhtree import BVHTree
		k = np.arange( dirs ) + 0.5
		y = 1 - k * ( 1 - low ) / dirs
		phi = k * math.pi * ( 3 - math.sqrt( 5 ) )
		D = np.stack( [ np.sqrt( 1 - y * y ) * np.cos( phi ), y, np.sqrt( 1 - y * y ) * np.sin( phi ) ], 1 )
		body = self.parts[ 'body' ]
		T = [ p[ 0 ] for m, l in body.items() if m != 'glass' for p in l ]
		for name, _, t, turn in wheels:
			T += [ p[ 0 ] * ( ( - 1, 1, - 1 ) if turn else ( 1, 1, 1 ) ) + t for p in self.parts[ name ].get( 'rubber', [] ) ]
		T = np.concatenate( T )
		tree = BVHTree.FromPolygons( T.reshape( - 1, 3 ).tolist(), np.arange( len( T ) * 3 ).reshape( - 1, 3 ).tolist() )
		B = np.array( [ [ 1, 1, 1 ], [ 48, 1, 1 ], [ 1, 48, 1 ], [ 1, 1, 48 ], [ 1, 24, 24 ], [ 24, 1, 24 ], [ 24, 24, 1 ], [ 1, 12, 36 ], [ 1, 36, 12 ], [ 12, 1, 36 ], [ 36, 1, 12 ], [ 12, 36, 1 ], [ 36, 12, 1 ] ], float )
		B /= B.sum( 1, keepdims=True )
		gone = 0
		for m, l in body.items():
			if m == 'glass' or m.startswith( 'lamp_roof' ):
				continue
			for n, part in enumerate( l ):
				CP = part[ 0 ]
				fn = np.cross( CP[ :, 1 ] - CP[ :, 0 ], CP[ :, 2 ] - CP[ :, 0 ] )
				fn /= np.maximum( np.linalg.norm( fn, axis=1, keepdims=True ), 1e-15 )
				keep = np.zeros( len( CP ), bool )
				for i in range( len( CP ) ):
					c = D @ fn[ i ]
					ds = D[ np.argsort( - c, kind='stable' )[ : int( ( c > 0.03 ).sum() ) ] ]
					for q in ( B @ CP[ i ] + fn[ i ] * 6e-4 ).tolist():
						if any( tree.ray_cast( q, d, 14.0 )[ 3 ] is None for d in ds.tolist() ):
							keep[ i ] = True
							break
				gone += int( ( ~ keep ).sum() )
				l[ n ] = tuple( a[ keep ] for a in part )
			body[ m ] = [ p for p in l if len( p[ 0 ] ) ]
		return gone

	def occlude( self, wheels=(), rays=80, skip=( 'glass', 'lamp_head', 'lamp_tail', 'lamp_roof' ), reach=0.9, strength=None, roof=9.0 ):

		"""Bakes ambient occlusion ( ground and wheels included ) into the corner colours. Panels above `roof` stay open:
		their triangles are too large to show the small shadow of a roof lamp."""
		from mathutils import Vector
		from mathutils.bvhtree import BVHTree
		k = np.arange( rays ) + 0.5
		phi, u = k * math.pi * ( 3 - math.sqrt( 5 ) ), k / rays
		D = np.stack( [ np.sqrt( u ) * np.cos( phi ), np.sqrt( u ) * np.sin( phi ), np.sqrt( 1 - u ) ], 1 )
		strength = strength or {}

		def tris( node ):

			l = [ p[ 0 ] for m, q in self.parts.get( node, {} ).items() if m not in skip for p in q ]
			return np.concatenate( l ) if l else np.zeros( ( 0, 3, 3 ) )

		for node, parts in self.parts.items():
			T = [ tris( node ) ]
			if node == 'body':
				for name, _, t, turn in wheels:
					T.append( tris( name ) * ( ( - 1, 1, - 1 ) if turn else ( 1, 1, 1 ) ) + t )
				T.append( np.array( [ [ ( - 9, 0, - 9 ), ( 9, 0, 9 ), ( 9, 0, - 9 ) ], [ ( - 9, 0, - 9 ), ( - 9, 0, 9 ), ( 9, 0, 9 ) ] ], float ) )
			T = np.concatenate( T )
			tree = BVHTree.FromPolygons( T.reshape( - 1, 3 ).tolist(), np.arange( len( T ) * 3 ).reshape( - 1, 3 ).tolist() )
			for mat, l in parts.items():
				lo = strength.get( mat, 0.0 )
				for n, ( CP, CN, uv, C ) in enumerate( l ):
					N = CN.reshape( - 1, 3 )
					N = N / np.maximum( np.linalg.norm( N, axis=1, keepdims=True ), 1e-12 )
					key = np.round( np.concatenate( [ CP.reshape( - 1, 3 ) * 1e4, N * 50 ], 1 ) ).astype( np.int64 )
					_, first, inv = np.unique( key, axis=0, return_index=True, return_inverse=True )
					A = np.zeros( len( first ) )
					for j, i in enumerate( first ):
						m = N[ i ]
						if m[ 1 ] > 0.5 and CP.reshape( - 1, 3 )[ i ][ 1 ] > roof and mat.startswith( 'paint' ):
							A[ j ] = 1.0
							continue
						s = np.cross( m, ( 0.31, 0.89, 0.33 ) )
						s /= np.linalg.norm( s )
						W = D @ np.stack( [ s, np.cross( m, s ), m ] )
						o = Vector( CP.reshape( - 1, 3 )[ i ] + m * 0.005 )
						h = 0.0
						for w in W.tolist():
							d = tree.ray_cast( o, w, reach )[ 3 ]
							if d is not None:
								h += 1 - d / reach
						A[ j ] = 1 - h / rays
					l[ n ] = ( CP, CN, uv, C * ( lo + ( 1 - lo ) * np.clip( A, 0, 1 ) ** 1.4 )[ inv.reshape( - 1 ) ].reshape( - 1, 3, 1 ) )


def weld( CP, CN, UV, RGB, scale ):

	"""Quantise and merge identical corners."""
	n = CN.reshape( - 1, 3 )
	n = n / np.maximum( np.linalg.norm( n, axis=1, keepdims=True ), 1e-12 )
	p = np.round( CP.reshape( - 1, 3 ) / scale * 32767 ).astype( np.int64 )
	q = np.round( n * 127 ).astype( np.int64 )
	c = np.round( np.clip( RGB.reshape( - 1, 3 ), 0, 1 ) * 255 ).astype( np.int64 )
	key = [ p, q, c ]
	if UV is not None:
		key.append( np.round( np.clip( UV.reshape( - 1, 2 ), 0, 1 ) * 65535 ).astype( np.int64 ) )
	k = np.concatenate( key, 1 )
	_, first, inv = np.unique( k, axis=0, return_index=True, return_inverse=True )
	order = np.argsort( first )
	rank = np.empty_like( order )
	rank[ order ] = np.arange( len( order ) )
	first = first[ order ]
	F = rank[ inv.reshape( - 1 ) ].reshape( - 1, 3 )
	F = F[ ( F[ :, 0 ] != F[ :, 1 ] ) & ( F[ :, 1 ] != F[ :, 2 ] ) & ( F[ :, 0 ] != F[ :, 2 ] ) ]
	# zero-area slivers after rounding
	a, b = p[ first ][ F[ :, 1 ] ] - p[ first ][ F[ :, 0 ] ], p[ first ][ F[ :, 2 ] ] - p[ first ][ F[ :, 0 ] ]
	F = F[ np.any( np.cross( a, b ) != 0, 1 ) ]
	return p[ first ].astype( np.int16 ), q[ first ].astype( np.int8 ), None if UV is None else key[ 3 ][ first ].astype( np.uint16 ), c[ first ].astype( np.uint8 ), F
