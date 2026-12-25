# The parked kei wagon and the taxi. Both are our own designs: no maker's badge, grille or signature shape.
# +X is forward, +Z the right-hand side (where a Japanese driver sits), origin on the ground at the centre.

import math
import os

import numpy as np
import shapely
from scipy.interpolate import CubicSpline
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import unary_union

from props_carlib import *
from props_lib import GLB, encode_image, rot, smoothstep, srgb, to_linear

HERE = os.path.dirname( os.path.abspath( __file__ ) )
FONT = os.path.join( HERE, 'fonts', 'ZenKakuGothicNew-Bold-subset.ttf' )
SMALL = ( 'lamp_head', 'lamp_tail', 'lamp_roof' )


def lin( h ):

	return to_linear( srgb( h ) )


# ------------------------------------------------------------------ common pieces


class Car:

	"""Shell plus its two drawings; the strip only covers z >= 0 and everything is mirrored."""

	def __init__( self, shell, grid=0.15, seg=0.17, marks=(), t0=None, t1=None, rows=( 0.35, 0.95 ) ):

		self.s = shell
		pr = shell.prof
		t = [ pr.len * 0 if t0 is None else t0 ]
		end = pr.len if t1 is None else t1
		ang = np.unwrap( np.arctan2( pr.T[ :, 1 ], pr.T[ :, 0 ] ) )
		while t[ - 1 ] < end:
			a = np.interp( t[ - 1 ], pr.t, ang )
			i = np.searchsorted( pr.t, t[ - 1 ] )
			far = np.nonzero( np.abs( ang[ i: ] - a ) > math.radians( 13 ) )[ 0 ]
			step = min( seg, pr.t[ i + far[ 0 ] ] - t[ - 1 ] if len( far ) else seg )
			t.append( min( end, t[ - 1 ] + max( step, 0.008 ) ) )
		t = np.array( t )
		for m in marks:
			t = np.append( t[ np.abs( t - m ) > 0.004 ], m )
		self.t = np.sort( t )
		self.E = shell.edge( self.t )
		z = self.E[ :, 2 ]
		r = shell.radius( self.E[ :, 0 ], self.E[ :, 1 ] )
		self.side = Drawing( shell.side, Polygon( self.E[ :, :2 ] ).buffer( 0 ), grid=grid, seg=seg )
		self.strip = Drawing( shell.strip, Polygon( [ ( self.t[ 0 ], 0 ), *zip( self.t, z ), ( self.t[ - 1 ], 0 ) ] ), grid=grid, seg=seg )
		for k in rows:
			q = float( np.median( r ) ) * k
			self.side.guide( LineString( self.E[ :, :2 ] ).buffer( q ).boundary )
			self.strip.guide( LineString( np.stack( [ self.t, z ], 1 ) ).buffer( q ).boundary )

	def tx( self, x, a, b ):

		return self.s.prof.find( 0, x, a, b )

	def ty( self, y, a, b ):

		return self.s.prof.find( 1, y, a, b )

	def e( self, t ):

		return self.s.edge( np.array( [ t ] ) )[ 0 ]

	def on_strip( self, pts, off=0.0 ):

		P, N = self.s.strip( np.abs( np.asarray( pts, float ) ) )
		P = P + off * N
		sg = np.where( np.asarray( pts, float )[ :, 1 ] < 0, - 1, 1 )
		return P * np.stack( [ np.ones_like( sg ), np.ones_like( sg ), sg ], 1 ), N * np.stack( [ np.ones_like( sg ), np.ones_like( sg ), sg ], 1 )

	def on_side( self, pts, off=0.0 ):

		P, N = self.s.side( np.asarray( pts, float ) )
		return P + off * N, N


def sym( pts ):

	"""Close a z >= 0 outline over the centre line so rounding only touches real corners."""
	return Polygon( list( pts ) + [ ( a, - b ) for a, b in reversed( pts ) ] )


def frame( x, z=( 0, 0, 1 ) ):

	"""Rotation that takes +z to direction x, keeping +y up."""
	f = np.asarray( x, float ) / np.linalg.norm( x )
	r = np.cross( ( 0, 1, 0 ), f )
	r /= np.linalg.norm( r )
	return np.stack( [ r, np.cross( f, r ), f ], 1 )


def wheel_well( m, car, cx, cy, ring, depth, z_in, y_min ):

	c = np.array( ring.exterior.coords )[ :- 1 ]
	c = c[ c[ :, 1 ] > y_min ]
	a = np.arctan2( c[ :, 1 ] - cy, c[ :, 0 ] - cx )
	c = c[ np.argsort( np.where( a < - math.pi / 2, a + 2 * math.pi, a ) ) ]
	P, _ = car.on_side( c, - depth )
	Q = P.copy()
	Q[ :, 2 ] = z_in
	N = np.stack( [ cx - P[ :, 0 ], cy - P[ :, 1 ], P[ :, 2 ] * 0 ], 1 )
	N /= np.linalg.norm( N, axis=1, keepdims=True )
	m.add( 'black', orient( *grid_patch( np.stack( [ P, Q ], 1 ), np.stack( [ N, N ], 1 ) ) ), mirror=True )
	V = np.concatenate( [ [ [ cx, cy, z_in ] ], Q ] )
	F = np.array( [ ( 0, i, i + 1 ) for i in range( 1, len( Q ) ) ] )
	m.add( 'black', orient( V, np.tile( [ 0.0, 0.0, 1.0 ], ( len( V ), 1 ) ), F ), mirror=True )


def wheel( m, node, R, w, rim, holes, hole_r, cap, spin=0.0, n=26, face_mat='chrome' ):

	"""Tyre, rim lip and a pressed disc. holes: ( count, width at the inner end, at the outer end )."""
	h = w / 2
	tyre = [ ( - h + 0.004, 0.80 * R ), ( - h + 0.016, 0.965 * R ), ( - h + 0.034, R ), ( h - 0.034, R ), ( h - 0.016, 0.965 * R ), ( h, 0.83 * R ), ( h - 0.006, rim + 0.012 ), ( h - 0.018, rim ) ]
	m.add( 'rubber', lathe( tyre[ ::- 1 ], n, sharp=50 ), node=node )
	lip = [ ( h - 0.018, rim + 0.001 ), ( h - 0.004, rim - 0.002 ), ( h - 0.005, rim - 0.010 ), ( h - 0.024, rim - 0.018 ) ]
	m.add( 'chrome', lathe( lip, n, sharp=50 ), node=node )
	r1 = rim - 0.018
	cnt, wi, wo = holes
	# dished disc: deep at the rim, proud in the middle
	prof = CubicSpline( [ 0, cap, 0.62 * r1, r1 ], [ h - 0.010, h - 0.012, h - 0.018, h - 0.030 ], bc_type=( ( 1, 0 ), 'natural' ) )

	def lift( uv ):

		r = np.hypot( uv[ :, 0 ], uv[ :, 1 ] )
		d = prof( r, 1 )
		u = uv / np.maximum( r, 1e-9 )[ :, None ]
		N = np.stack( [ - d * u[ :, 0 ], - d * u[ :, 1 ], np.ones( len( r ) ) ], 1 )
		return np.stack( [ uv[ :, 0 ], uv[ :, 1 ], prof( r ) ], 1 ), N / np.linalg.norm( N, axis=1, keepdims=True )

	a = np.arange( n ) * 2 * math.pi / n
	disc = Drawing( lift, Polygon( np.stack( [ np.cos( a ), np.sin( a ) ], 1 ) * r1 ), base=face_mat, grid=0.5, seg=0.2 )
	for i in range( cnt ):
		t = math.radians( spin ) + i * 2 * math.pi / cnt
		c, s = math.cos( t ), math.sin( t )
		q = [ ( hole_r[ 0 ], - wi / 2 ), ( hole_r[ 1 ], - wo / 2 ), ( hole_r[ 1 ] + wo * 0.12, 0 ), ( hole_r[ 1 ], wo / 2 ), ( hole_r[ 0 ], wi / 2 ) ]
		disc.step( Polygon( [ ( c * x - s * y, s * x + c * y ) for x, y in q ] ), 0.022, 0.0045, mat=face_mat, top='black' )
	disc.guide( Point( 0, 0 ).buffer( cap, quad_segs=3 ) )
	disc.build( m, node=node, mirror=False )
	dome = [ ( h - 0.013, cap * 0.98 ), ( h - 0.004, cap * 0.93 ), ( h + 0.002, cap * 0.55 ), ( h + 0.004, 0 ) ]
	m.add( 'chrome', lathe( dome, 14, sharp=60 ), node=node )


def seat( m, x, z, w, s=1.0, back=0.60, lean=14, mat='interior', cover=None ):

	m.add( mat, place( rbox( ( 0.48, 0.17, w ), 0.055 ), ( x, 0.60 * s, z ), rot( ( 0, 0, 1 ), 5 ) ) )
	R = rot( ( 0, 0, 1 ), lean )
	c = np.array( [ x - 0.25, 0.66 * s, z ] )
	m.add( mat, place( rbox( ( 0.14, back, w * 0.96 ), 0.055 ), c + R @ ( 0, back / 2, 0 ), R ) )
	for dz in ( ( 0, ) if w < 0.8 else ( - w * 0.28, w * 0.28 ) ):
		m.add( cover or mat, place( rbox( ( 0.09, 0.17, 0.25 ), 0.035 ), c + R @ ( 0, back + 0.10, 0 ) + ( 0, 0, dz ), R ) )
		if cover:
			m.add( cover, place( rbox( ( 0.155, back * 0.34, w * 0.90 ), 0.05 ), c + R @ ( 0, back * 0.84, 0 ) + ( 0, 0, 0 ), R ) )


def steering( m, c, R0=0.185, tilt=28 ):

	a = np.linspace( 0, 2 * math.pi, 17 )
	R = rot( ( 0, 0, 1 ), - tilt )
	ring = np.stack( [ a * 0, np.cos( a ) * R0, np.sin( a ) * R0 ], 1 ) @ R.T + c
	m.add( 'interior', tube( ring, 0.013, 5 ) )
	m.add( 'interior', place( rbox( ( 0.05, 0.09, 0.15 ), 0.02 ), np.asarray( c ) + R @ ( 0.02, - 0.01, 0 ), R ) )
	m.add( 'interior', place( rbox( ( 0.02, 0.028, 2 * R0 - 0.01 ), 0.008 ), c, R ) )


def plate_part( size, uv, c, n, lean=0.0 ):

	"""Number plate facing direction n with its picture on the front."""
	w, h = size
	V, N, F = rbox( ( w, h, 0.006 ), 0.0025 )
	u0, v0, u1, v1 = uv
	t = np.stack( [ u0 + ( V[ :, 0 ] / w + 0.5 ) * ( u1 - u0 ), v0 + ( V[ :, 1 ] / h + 0.5 ) * ( v1 - v0 ) ], 1 )
	t[ N[ :, 2 ] < - 0.5 ] = ( u0 + 0.01, v0 + 0.01 )
	return place( ( V, N, F ), c, frame( n ) ) + ( t, )


# ------------------------------------------------------------------ text atlas


class Atlas:

	def __init__( self, size=256 ):

		from PIL import Image, ImageDraw
		self.k = 4  # supersampling
		self.size = size
		self.im = Image.new( 'RGBA', ( size * self.k, size * self.k ), ( 0, 0, 0, 0 ) )
		self.d = ImageDraw.Draw( self.im )

	def box( self, x, y, w, h, color, r=0 ):

		k = self.k
		self.d.rounded_rectangle( ( x * k, y * k, ( x + w ) * k - 1, ( y + h ) * k - 1 ), r * k, fill=color )

	def text( self, s, cx, cy, h, color, sx=1.0, gap=0.0, stroke=0.0 ):

		"""Ink box of height h centred at cx, cy; sx stretches horizontally."""
		from PIL import Image, ImageDraw, ImageFont
		k = self.k
		f = ImageFont.truetype( FONT, int( h * k * 1.12 ) )
		x = 0
		w = sum( f.getlength( c ) for c in s ) + gap * h * k * ( len( s ) - 1 )
		t = Image.new( 'L', ( int( w ) + 40, int( h * k * 2 ) ), 0 )
		d = ImageDraw.Draw( t )
		for c in s:
			d.text( ( 20 + x, int( h * k * 1.0 ) ), c, font=f, fill=255, anchor='lm', stroke_width=int( stroke * k ) )
			x += f.getlength( c ) + gap * h * k
		b = t.getbbox()
		t = t.crop( b )
		t = t.resize( ( max( 1, int( t.width * sx * h * k / t.height ) ), int( h * k ) ), Image.LANCZOS )
		self.im.paste( Image.new( 'RGBA', t.size, color ), ( int( cx * k - t.width / 2 ), int( cy * k - t.height / 2 ) ), t )

	def moon( self, cx, cy, r, color, cut ):

		k = self.k
		self.d.ellipse( ( ( cx - r ) * k, ( cy - r ) * k, ( cx + r ) * k, ( cy + r ) * k ), fill=color )
		a, b, q = cx + r * 0.42, cy - r * 0.18, r * 0.80
		self.d.ellipse( ( ( a - q ) * k, ( b - q ) * k, ( a + q ) * k, ( b + q ) * k ), fill=cut )

	def bytes( self ):

		import io
		from PIL import Image
		b = io.BytesIO()
		im = self.im.resize( ( self.size, self.size ), Image.BOX )
		im.save( b, 'WEBP', lossless=True, quality=100, method=6, exact=False )
		return b.getvalue()

	def uv( self, x, y, w, h ):

		s = self.size
		return x / s, 1 - ( y + h ) / s, ( x + w ) / s, 1 - y / s


# ------------------------------------------------------------------ materials and writing


def materials( g, tex, paint, paint2 ):

	M = {}
	M[ 'paint' ] = g.material( 'paint', lin( paint ), 0.35, 0.26 )
	if paint2:
		M[ 'paint2' ] = g.material( 'paint2', lin( paint2 ), 0.30, 0.28 )
	M[ 'glass' ] = g.material( 'glass', lin( '#26302f' ), 0.0, 0.06, alpha=0.42 )
	M[ 'chrome' ] = g.material( 'chrome', lin( '#c9ced1' ), 1.0, 0.20 )
	M[ 'black' ] = g.material( 'black', lin( '#15181a' ), 0.0, 0.62 )
	M[ 'rubber' ] = g.material( 'rubber', lin( '#1b1d1e' ), 0.0, 0.82 )
	M[ 'interior' ] = g.material( 'interior', lin( '#33383a' ), 0.0, 0.85 )
	M[ 'lamp_head' ] = g.material( 'lamp_head', lin( '#e9eef0' ), 0.1, 0.18, emissive=lin( '#fff0d8' ), strength=1.0 )
	M[ 'lamp_tail' ] = g.material( 'lamp_tail', lin( '#8e1713' ), 0.0, 0.20, emissive=lin( '#ff2414' ), strength=1.0 )
	M[ 'lamp_amber' ] = g.material( 'lamp_amber', lin( '#b8641a' ), 0.0, 0.22 )
	M[ 'lamp_clear' ] = g.material( 'lamp_clear', lin( '#c4cbcb' ), 0.2, 0.22 )
	M[ 'plate' ] = g.material( 'plate', ( 1, 1, 1 ), 0.0, 0.45, tex=tex )
	return M


def write_car( m, path, atlas, paint, paint2=None, nodes=None, wheels=None, log=print ):

	g = GLB()
	g.ext.add( 'KHR_mesh_quantization' )
	img = atlas.bytes()
	tex = g.image( img )
	M = materials( g, tex, paint, paint2 )
	root = g.node( 'car' )
	order = list( M )
	total = 0
	cache = {}
	for node, parts in m.parts.items():
		ext = max( np.abs( cp ).max() for l in parts.values() for cp, _, _ in l )
		scale = float( np.ceil( ext * 100 ) / 100 )
		prims = []
		for mat in sorted( parts, key=order.index ):
			l = parts[ mat ]
			has = mat in ( 'plate', 'lamp_roof', 'decal' )
			CP = np.concatenate( [ p[ 0 ] for p in l ] )
			CN = np.concatenate( [ p[ 1 ] for p in l ] )
			UV = np.concatenate( [ p[ 2 ] if p[ 2 ] is not None else np.zeros( ( len( p[ 0 ] ), 3, 2 ) ) for p in l ] ) if has else None
			P, N, T, F = weld( CP, CN, UV, scale )
			at = { 'POSITION': g.accessor( P, True, minmax=True ), 'NORMAL': g.accessor( N, True ) }
			if T is not None:
				T = T.copy()
				T[ :, 1 ] = 65535 - T[ :, 1 ]
				at[ 'TEXCOORD_0' ] = g.accessor( T, True )
			prims.append( ( mat, { 'attributes': at, 'indices': g.indices( F, len( P ) ), 'material': M[ mat ] }, len( F ), len( P ) ) )
		solo = [ p for p in prims if p[ 0 ].startswith( 'lamp_' ) ] if node == 'body' else []
		rest = [ p for p in prims if p not in solo ]
		uses = ( wheels or {} ).get( node ) or [ ( node, None, None ) ]
		total += sum( p[ 2 ] for p in prims ) * len( uses )
		if rest:
			mesh = g.mesh( node, [ p[ 1 ] for p in rest ] )
			for name, t, q in uses:
				g.node( name, root, t=t, q=q, s=scale, mesh=mesh )
		for p in solo:
			g.node( p[ 0 ], root, s=scale, mesh=g.mesh( p[ 0 ], [ p[ 1 ] ] ) )
		log( f'  { node:10s}' + '  '.join( f'{ p[ 0 ] } { p[ 2 ] }/{ p[ 3 ] }' for p in prims ) )
	size = g.write( path )
	log( f'  { path }: { size / 1024:.0f} KB, { total } tris drawn, texture { len( img ) / 1024:.1f} KB' )
	return size, total


# ------------------------------------------------------------------ kei wagon


def build_kei( path, log=print ):

	m = Model()
	pr = Profile( [
		( 1.585, 0.185, 0, 'f0' ),
		( 1.668, 0.250, 0.05 ),
		( 1.700, 0.470, 0.35 ),
		( 1.672, 0.800, 0.30 ),
		( 1.572, 0.925, 0.10, 'nose' ),
		( 1.140, 1.018, 1.0 ),
		( 1.098, 1.034, 0.04, 'cowl' ),
		( 0.625, 1.655, 0.11, 'head' ),
		( 0.150, 1.732, 2.0 ),
		( - 0.900, 1.736, 3.0 ),
		( - 1.535, 1.690, 0.09, 'tail' ),
		( - 1.640, 1.300, 1.5 ),
		( - 1.692, 0.880, 0.5 ),
		( - 1.700, 0.470, 0.35 ),
		( - 1.668, 0.255, 0.05 ),
		( - 1.585, 0.190, 0, 'r0' ),
	] )
	wy = CubicSpline( [ 0.10, 0.19, 0.30, 0.50, 0.70, 0.90, 1.05, 1.30, 1.55, 1.80 ], [ 0.640, 0.690, 0.7155, 0.7255, 0.7270, 0.7220, 0.7090, 0.6690, 0.6180, 0.5600 ] )
	AX, AY, AR, WR = 1.22, 0.278, 0.325, 0.278
	crease = lambda x: 0.868 - 0.018 * x

	def half( x, y ):

		w = wy( y ) - 0.115 * np.clip( ( x - 0.95 ) / 0.75, 0, 1.2 ) ** 2.3 - 0.050 * np.clip( ( - x - 0.95 ) / 0.75, 0, 1.2 ) ** 2.3
		u = y - crease( x )
		w = w + 0.010 * np.exp( - np.sqrt( u * u + 1.6e-5 ) / np.where( u > 0, 0.030, 0.085 ) )
		w -= 0.008 * np.exp( - ( ( y - 0.47 ) / 0.060 ) ** 2 )
		for cx in ( AX, - AX ):
			w += 0.013 * np.exp( - ( np.maximum( np.hypot( x - cx, y - AY ) - AR, 0 ) / 0.040 ) ** 2 )
		return w

	def radius( x, y ):

		return 0.062 + 0.070 * smoothstep( 1.0, 1.6, x ) * smoothstep( 1.05, 0.85, y ) + 0.02 * smoothstep( 1.0, 1.6, - x )

	def warp( x, y, q ):

		dx = q * ( 0.060 * smoothstep( 0.1, 1.2, x ) - 0.035 * smoothstep( 0.1, 1.2, - x ) )
		dy = q * ( 0.030 * smoothstep( 1.05, 1.6, y ) + 0.018 * smoothstep( 0.75, 0.95, y ) * smoothstep( 0.9, 1.2, x ) )
		return dx, dy

	tf = lambda y: pr.find( 1, y, 'f0', 'nose' )
	tr = lambda y: pr.find( 1, y, 'tail', 'r0' )
	lamp = ( tf( 0.690 ), tf( 0.852 ) )
	rear = ( tr( 1.270 ), tr( 0.790 ) )
	car = Car( Shell( pr, half, radius, warp ), marks=( *lamp, *rear, tf( 0.585 ), tr( 0.545 ) ) )
	S, T = car.side, car.strip
	E = lambda t: tuple( car.e( t )[ :2 ] )

	# ---- side
	for k in ( - 0.055, - 0.012, 0.0, 0.012, 0.050 ):
		S.guide( [ ( x, crease( x ) + k ) for x in np.linspace( - 1.62, 1.58, 9 ) ] )
	for y in ( 0.40, 0.47, 0.54 ):
		S.guide( [ ( - 0.86, y ), ( 0.86, y ) ] )
	S.areas.append( ( rect( - 0.90, 0.10, 0.90, 0.286 ), 'black', 0 ) )
	S.paint( rect( - 2, 0.1, - 1.48, 0.335 ), 'black' ).paint( rect( 1.48, 0.1, 2, 0.275 ), 'black' )
	belt = lambda x: 0.982 - 0.012 * x
	rim = S.outline.buffer( - 0.046, join_style='mitre' )
	d1 = rim.intersection( Polygon( [ ( 0.800, 0.300 ), ( 0.775, 0.620 ), ( 0.744, 0.950 ), ( 0.744, 2 ), ( - 0.025, 2 ), ( - 0.025, 0.300 ) ] ) )
	d2 = rim.intersection( rect( - 0.905, 0.300, - 0.025, 2 ) )
	arches = [ Point( cx, AY ).buffer( AR, quad_segs=8 ) for cx in ( AX, - AX ) ]
	S.groove( unary_union( [ rounded( d1, 0.02 ).boundary, rounded( d2, 0.02 ).boundary ] ) )
	S.groove( [ ( - 0.935, 0.938 ), ( - 1.525, 0.945 ) ], 0.015, 0.010 )
	S.groove( [ ( 1.470, 0.470 ), ( 1.545, 0.560 ), ( 1.53, 0.560 ) ][ :2 ] + [ E( tf( 0.585 ) ) ], 0.006 )
	S.groove( [ ( - 1.485, 0.470 ), ( - 1.560, 0.540 ), E( tr( 0.545 ) ) ], 0.006 )
	glass_frame = S.outline.buffer( - 0.074, join_style='mitre' )
	dlo = [ rounded( glass_frame.intersection( Polygon( [ ( x0, belt( x0 ) ), ( x0, 2 ), ( x1, 2 ), ( x1, belt( x1 ) ) ] ) ), 0.028, 5 ) for x0, x1 in ( ( 1.3, - 0.868 ), ( - 0.950, - 1.7 ) ) ]
	bars = unary_union( [ rect( 0.728, 0, 0.762, 2 ), rect( - 0.075, 0, 0.026, 2 ) ] )
	for d in dlo:
		S.step( d, 0.008, 0.006, 'paint', 'black' )
		S.paint( inset( d, 0.020 ).difference( bars ), 'glass' )
	for hx in ( 0.090, - 0.150 ):
		S.step( rounded( rect( hx - 0.085, 0.892, hx + 0.085, 0.948 ), 0.02, 3 ), 0.012, 0.012, 'paint' )
		P, N = car.on_side( [ ( hx - 0.078, 0.921 ), ( hx, 0.921 ), ( hx + 0.078, 0.921 ) ], 0.012 )
		m.add( 'chrome', sweep( section_rect( 0.014, 0.024, 0.005 ), P[ ::- 1 ] ), mirror=True )
	S.step( rounded( rect( 0.925, 0.792, 0.985, 0.814 ), 0.008, 2 ), - 0.005, 0.005, 'lamp_amber' )
	# head and tail lamps wrap around the corners
	hs = Polygon( [ E( lamp[ 0 ] ), ( 1.9, 0.70 ), ( 1.9, 0.87 ), E( lamp[ 1 ] ), ( 1.440, 0.845 ), ( 1.475, 0.770 ) ] )
	inner_hs = S.step( hs, 0.010, 0.008, 'black', False )
	ts = Polygon( [ E( rear[ 0 ] ), ( - 1.9, 1.27 ), ( - 1.9, 0.79 ), E( rear[ 1 ] ), ( - 1.560, 0.800 ), ( - 1.530, 1.255 ) ] )
	def tail_lamp( D, poly, cut ):

		D.step( poly, - 0.007, 0.007, 'lamp_tail' )
		D.paint( poly.intersection( cut( 1.000, 1.075 ) ), 'lamp_amber' ).paint( poly.intersection( cut( 0.925, 0.992 ) ), 'lamp_clear' )
		for y in ( 0.921, 0.996, 1.079 ):
			D.paint( poly.intersection( cut( y - 0.0035, y + 0.0035 ) ), 'black' )

	tail_lamp( S, ts, lambda a, b: rect( - 2, a, - 1, b ) )
	for cx, c in zip( ( AX, - AX ), arches ):
		S.guide( c.buffer( 0.022 ) ).guide( c.buffer( 0.062 ) )
		ring = S.step( c, 0.010, 0.010, 'paint', False )
		wheel_well( m, car, cx, AY, ring, 0.010, 0.44, 0.19 )
	S.build( m )

	# ---- strip: front
	T.paint( rect( 0, 0, tf( 0.275 ), 1 ), 'black' )
	T.step( rounded( sym( [ ( tf( 0.290 ), 0.36 ), ( tf( 0.385 ), 0.42 ) ] ), 0.02 ), 0.030, 0.012, 'black' )
	T.step( rounded( sym( [ ( tf( 0.712 ), 0.330 ), ( tf( 0.772 ), 0.322 ) ] ), 0.012 ), 0.022, 0.008, 'black' )
	hl = Polygon( [ ( tf( 0.680 ), 0.372 ), ( lamp[ 0 ], car.e( lamp[ 0 ] )[ 2 ] ), ( lamp[ 0 ] + 0.004, 0.9 ), ( lamp[ 1 ] - 0.004, 0.9 ), ( lamp[ 1 ], car.e( lamp[ 1 ] )[ 2 ] ), ( tf( 0.800 ), 0.345 ) ] )
	hl = rounded( hl, 0.018 )
	inner_hl = T.step( hl, 0.010, 0.008, 'black', False )
	fog = Point( tf( 0.352 ), 0.515 ).buffer( 0.047, quad_segs=5 )
	T.step( fog, 0.020, 0.010, 'black' )
	T.groove( [ ( tf( 0.585 ), 0.9 ), ( tf( 0.585 ), 0.50 ), ( tf( 0.640 ), 0.43 ), ( tf( 0.690 ), 0.415 ) ], 0.006 )
	bn = lambda x: pr.find( 0, x, 'nose', 'cowl' )
	T.groove( LineString( [ ( tf( 0.878 ), 0 ), ( tf( 0.878 ), 0.46 ), ( tf( 0.878 ) + 0.02, 0.535 ), ( bn( 1.46 ), 0.585 ), ( bn( 1.145 ), 0.618 ) ] ), 0.006 )
	tc, th, tt = ( pr.name[ k ] for k in ( 'cowl', 'head', 'tail' ) )
	T.step( rounded( sym( [ ( tc - 0.075, 0.600 ), ( tc + 0.006, 0.610 ) ] ), 0.012 ), 0.008, 0.006, 'black' )
	screen = T.outline.union( Polygon( [ ( a, - b ) for a, b in T.outline.exterior.coords ] ) ).buffer( - 0.046, join_style='mitre' )
	ws = rounded( screen.intersection( rect( tc + 0.022, - 1, th - 0.040, 1 ) ), 0.03, 5 )
	T.step( ws, 0.006, 0.005, 'black' )
	T.paint( inset( ws, 0.026 ).intersection( rect( 0, - 1, th - 0.085, 1 ) ), 'glass' )
	# roof
	T.groove( [ ( th + 0.030, 0.492 ), ( tt - 0.055, 0.488 ) ], 0.015, 0.009 )
	for z in ( 0.10, 0.27 ):
		T.step( rounded( rect( th + 0.16, z - 0.026, tt - 0.16, z + 0.026 ), 0.02, 2 ), 0.006, 0.014, 'paint' )
	# tail
	T.step( rounded( sym( [ ( tr( 1.672 ), 0.115 ), ( tr( 1.648 ), 0.115 ) ] ), 0.006, 2 ), - 0.004, 0.004, 'lamp_tail' )
	T.groove( LineString( [ ( tr( 1.688 ) , 0 ), ( tr( 1.688 ), 0.48 ), ( tr( 1.63 ), 0.545 ), ( tr( 1.31 ), 0.565 ), ( tr( 1.282 ), 0.49 ), ( tr( 0.77 ), 0.487 ), ( tr( 0.60 ), 0.525 ), ( tr( 0.562 ), 0.48 ), ( tr( 0.562 ), 0 ) ] ), 0.007 )
	rw = rounded( sym( [ ( tr( 1.610 ), 0.465 ), ( tr( 1.330 ), 0.520 ), ( tr( 1.300 ), 0.455 ), ( tr( 1.060 ), 0.450 ) ] ), 0.030, 5 )
	T.step( rw, 0.006, 0.005, 'paint', 'black' )
	T.paint( inset( rw, 0.024 ), 'glass' )
	T.step( rounded( sym( [ ( tr( 0.985 ), 0.330 ), ( tr( 0.950 ), 0.330 ) ] ), 0.008, 2 ), - 0.010, 0.007, 'chrome' )
	T.step( rounded( sym( [ ( tr( 0.915 ), 0.215 ), ( tr( 0.705 ), 0.205 ) ] ), 0.02 ), 0.014, 0.012, 'paint' )
	T.groove( [ ( tr( 0.545 ), 0.9 ), ( tr( 0.545 ), 0.0 ) ], 0.006 )
	T.paint( rect( tr( 0.335 ), 0, 99, 1 ), 'black' )
	T.step( rounded( rect( tr( 0.435 ), 0.44, tr( 0.408 ), 0.56 ), 0.008, 2 ), - 0.005, 0.005, 'lamp_tail' )
	tl = Polygon( [ ( rear[ 0 ], 0.505 ), ( rear[ 0 ], 0.9 ), ( rear[ 1 ], 0.9 ), ( rear[ 1 ], 0.500 ) ] )
	tail_lamp( T, tl, lambda a, b: rect( tr( b ), 0, tr( a ), 1 ) )
	T.build( m )

	# ---- head lamps: bowl, projector and cover
	for D, poly in ( ( S, inner_hs ), ( T, inner_hl ) ):
		q = poly.intersection( D.outline )
		Drawing( D.lift, q, 'glass', grid=0.2 ).build( m, offset=0.004 )
		b = Drawing( D.lift, q, 'black' if D is S else 'chrome', grid=0.2 )
		if D is T:
			b.levels.append( ( q, 0.010 ) )
			b.step( Polygon( [ ( tf( 0.700 ), 0.385 ), ( tf( 0.700 ), 0.535 ), ( tf( 0.815 ), 0.535 ), ( tf( 0.795 ), 0.375 ) ] ), 0.050, 0.022, 'chrome' )
		b.build( m, offset=0.010 if D is S else 0.0 )
	c, n = car.on_strip( [ ( tf( 0.752 ), 0.458 ) ], - 0.040 )
	R = frame( ( 1, 0, 0.10 ) )
	m.add( 'lamp_head', place( lathe( [ ( 0.0, 0.036 ), ( 0.012, 0.030 ), ( 0.020, 0.016 ), ( 0.023, 0 ) ], 14, sharp=70 ), c[ 0 ], R ), mirror=True )
	m.add( 'chrome', place( lathe( [ ( - 0.01, 0.050 ), ( 0.012, 0.047 ), ( 0.012, 0.042 ), ( - 0.004, 0.036 ) ], 14 ), c[ 0 ], R ), mirror=True )
	c, n = car.on_strip( [ ( tf( 0.352 ), 0.515 ) ], - 0.018 )
	m.add( 'lamp_clear', place( lathe( [ ( 0.0, 0.030 ), ( 0.008, 0.026 ), ( 0.013, 0 ) ], 12, sharp=70 ), c[ 0 ], frame( ( 1, 0, 0.12 ) ) ), mirror=True )

	# ---- trim that follows the panels
	P, _ = car.on_strip( [ ( tf( 0.742 ), z ) for z in np.linspace( - 0.325, 0.325, 9 ) ], - 0.004 )
	m.add( 'chrome', sweep( section_rect( 0.016, 0.012, 0.004 ), P[ ::- 1 ] ) )
	for y in ( 0.322, 0.354 ):
		P, _ = car.on_strip( [ ( tf( y ), z ) for z in np.linspace( - 0.37, 0.37, 7 ) ], - 0.016 )
		m.add( 'black', sweep( section_rect( 0.016, 0.010, 0.003 ), P[ ::- 1 ] ) )
	for z0, z1, zp in ( ( - 0.50, 0.06, 0.14 ), ( 0.10, 0.56, 0.58 ) ):
		blade, bn_ = car.on_strip( [ ( tc + 0.050 + 0.10 * ( zp - z ) * 0.25, z ) for z in np.linspace( z0, z1, 5 ) ], 0.010 )
		m.add( 'black', sweep( section_rect( 0.016, 0.010, 0.003 ), blade ) )
		a, _ = car.on_strip( [ ( tc - 0.02, zp ), ( tc + 0.045, 0.5 * ( zp + z0 + 0.25 ) ), ( tc + 0.075, 0.5 * ( z0 + z1 ) ) ], 0.026 )
		m.add( 'black', tube( a, [ 0.011, 0.008, 0.006 ], 5 ) )
	a, _ = car.on_strip( [ ( tr( 1.085 ), 0.02 ), ( tr( 1.110 ), 0.20 ), ( tr( 1.120 ), 0.37 ) ], 0.016 )
	m.add( 'black', tube( a, [ 0.012, 0.007, 0.006 ], 5, caps=True ) )

	# ---- plates
	at = Atlas()
	kei_plate( at, 0, 0 )
	uv = at.uv( 0, 0, 256, 128 )
	c, n = car.on_strip( [ ( tf( 0.505 ), 0.0 ), ( tr( 0.805 ), 0.0 ) ], 0.010 )
	m.add( 'plate', plate_part( ( 0.33, 0.165 ), uv, c[ 0 ] + ( 0.004, 0, 0 ), ( 1, 0, 0 ) ) )
	m.add( 'plate', plate_part( ( 0.33, 0.165 ), uv, c[ 1 ] + ( 0.002, 0, 0 ), n[ 1 ] ) )

	# ---- door mirrors
	mir = lathe( [ ( 0.0, 0.0 ), ( 0.0, 0.90 ), ( 0.010, 1.0 ), ( 0.040, 0.98 ), ( 0.070, 0.78 ), ( 0.088, 0.42 ), ( 0.093, 0 ) ], 12, sharp=50 )
	V, N, F = mir
	k = np.maximum( np.hypot( V[ :, 0 ], V[ :, 1 ] ), 1e-9 )
	sq = ( np.abs( V[ :, 0 ] / k ) ** 3 + np.abs( V[ :, 1 ] / k ) ** 3 ) ** ( - 1 / 3 )
	V = np.stack( [ V[ :, 0 ] * sq * 0.098, V[ :, 1 ] * sq * 0.082, V[ :, 2 ] ], 1 )
	N = N / np.array( [ 0.098, 0.082, 1.0 ] ) * np.array( [ 0.09, 0.09, 0.09 ] )
	N /= np.linalg.norm( N, axis=1, keepdims=True )
	mc = np.array( [ 0.800, 1.085, 0.828 ] )
	m.add( 'paint', place( orient( V, N, F ), mc, frame( ( 1, 0, 0.12 ) ) ), mirror=True )
	V, N, F = lathe( [ ( 0.0, 0.0 ), ( 0.0, 0.86 ) ], 12 )
	V = np.stack( [ V[ :, 0 ] * sq[ :0 ].sum() + V[ :, 0 ] * 0.094, V[ :, 1 ] * 0.078, V[ :, 2 ] - 0.002 ], 1 )
	m.add( 'chrome', orient( *place( ( V, - np.abs( N ), F ), mc, frame( ( 1, 0, 0.12 ) ) ) ), mirror=True )
	m.add( 'black', place( rbox( ( 0.07, 0.035, 0.11 ), 0.012 ), ( 0.835, 1.022, 0.738 ), rot( ( 1, 0, 0 ), - 30 ) ), mirror=True )
	m.add( 'black', tube( np.array( [ ( 0.40, 1.70, - 0.40 ), ( 0.36, 1.735, - 0.41 ), ( - 0.02, 1.99, - 0.44 ) ] ), [ 0.012, 0.005, 0.0025 ], 5, caps=True ) )

	# ---- cabin
	inner = S.outline.intersection( rect( - 1.60, 0.33, 1.00, 1.72 ) ).buffer( - 0.012 )
	L = Drawing( car.s.side, inner, 'interior', grid=0.6, seg=0.5 )
	for d in dlo:
		L.hole( inset( d, 0.004 ).simplify( 0.004 ) )
	L.build( m, flip=True, offset=0.030 )
	RL = Drawing( car.s.strip, T.outline.intersection( rect( th - 0.05, 0, tt + 0.05, 0.60 ) ), 'interior', grid=0.7, seg=0.5 )
	RL.build( m, flip=True, offset=0.030 )
	m.add( 'interior', place( rbox( ( 2.72, 0.06, 1.34 ), 0.01 ), ( - 0.22, 0.320, 0 ) ) )
	m.add( 'interior', place( rbox( ( 0.40, 0.24, 1.28 ), 0.05 ), ( 0.890, 0.850, 0 ) ) )
	m.add( 'interior', place( rbox( ( 0.22, 0.09, 0.36 ), 0.03 ), ( 0.780, 0.990, 0.330 ) ) )
	for z in ( - 0.32, 0.32 ):
		seat( m, 0.16, z, 0.48 )
	seat( m, - 0.80, 0, 1.12 )
	steering( m, np.array( [ 0.560, 0.985, 0.330 ] ) )
	m.add( 'interior', place( rbox( ( 0.02, 0.065, 0.22 ), 0.008 ), ( 0.545, 1.515, 0 ) ) )

	# ---- underbody
	m.add( 'black', place( rbox( ( 3.06, 0.10, 0.90 ), 0.02 ), ( 0, 0.265, 0 ) ) )
	m.add( 'black', place( rbox( ( 1.78, 0.10, 1.34 ), 0.02 ), ( 0, 0.250, 0 ) ) )
	for x in ( 1.545, - 1.545 ):
		m.add( 'black', place( rbox( ( 0.12, 0.10, 1.16 ), 0.02 ), ( x, 0.255, 0 ) ) )
	m.add( 'chrome', tube( np.array( [ ( - 1.45, 0.215, 0.42 ), ( - 1.665, 0.205, 0.42 ) ] ), 0.022, 8 ) )

	# ---- wheels
	wheel( m, 'wheel', WR, 0.155, 0.186, ( 7, 0.030, 0.062 ), ( 0.088, 0.142 ), 0.034, spin=90 )
	flip = ( 0, 1, 0, 0 )
	wz = 0.640
	wheels = { 'wheel': [ ( 'wheel_FL', ( AX, WR, - wz ), flip ), ( 'wheel_FR', ( AX, WR, wz ), None ), ( 'wheel_RL', ( - AX, WR, - wz ), flip ), ( 'wheel_RR', ( - AX, WR, wz ), None ) ] }
	return write_car( m, path, at, '#2c3b3a', wheels=wheels, log=log )


def kei_plate( at, x, y ):

	# yellow private kei plate, place name and numbers are invented
	ink = '#1c1d18'
	at.box( x, y, 256, 128, '#d9b43a', 7 )
	at.box( x + 3, y + 3, 250, 122, '#e3bd3e', 6 )
	at.text( '月野', x + 92, y + 27, 30, ink, 1.0, 0.08 )
	at.text( '580', x + 166, y + 27, 28, ink, 0.86, 0.04 )
	at.text( 'あ', x + 28, y + 84, 28, ink )
	at.text( '12-34', x + 148, y + 82, 56, ink, 0.92, 0.03 )
	for q in ( 40, 216 ):
		at.d.ellipse( [ ( x + q - 5 ) * at.k, ( y + 9 ) * at.k, ( x + q + 5 ) * at.k, ( y + 19 ) * at.k ], fill='#8f8f86' )
