# The parked kei wagon and the taxi. Both are our own designs: no maker's badge, grille or signature shape.
# +X is forward, +Z the right-hand side (where a Japanese driver sits), origin on the ground at the centre.

import math
import os

import numpy as np
import shapely
import shapely.affinity
from scipy.interpolate import CubicSpline
from scipy.ndimage import gaussian_filter1d
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import unary_union

from props_carlib import *
from props_lib import GLB, rot, smoothstep, srgb, to_linear

HERE = os.path.dirname( os.path.abspath( __file__ ) )
FONT = os.path.join( HERE, 'fonts', 'ZenKakuGothicNew-Bold-subset.ttf' )


def lin( h ):

	return to_linear( srgb( h ) )


def dye( h ):

	"""Vertex colour for the interior material, whose base is 0.5."""
	return np.minimum( lin( h ) / 0.5, 1.0 )


# ------------------------------------------------------------------ common pieces


class Car:

	"""Shell plus its two drawings; the strip only covers z >= 0 and everything is mirrored."""

	def __init__( self, shell, grid=0.23, seg=0.24, marks=(), t0=None, t1=None, rows=( 0.35, 0.95 ) ):

		self.s = shell
		pr = shell.prof
		t = [ pr.len * 0 if t0 is None else t0 ]
		end = pr.len if t1 is None else t1
		ang = np.unwrap( np.arctan2( pr.T[ :, 1 ], pr.T[ :, 0 ] ) )
		while t[ - 1 ] < end:
			a = np.interp( t[ - 1 ], pr.t, ang )
			i = np.searchsorted( pr.t, t[ - 1 ] )
			far = np.nonzero( np.abs( ang[ i: ] - a ) > math.radians( 15 ) )[ 0 ]
			step = min( seg, pr.t[ i + far[ 0 ] ] - t[ - 1 ] if len( far ) else seg )
			t.append( min( end, t[ - 1 ] + max( step, 0.008 ) ) )
		t = np.array( t )
		# rows along every tight fold, so that reflections run around it instead of across
		curl = np.abs( np.gradient( ang, pr.t ) )
		hot = np.flatnonzero( np.diff( np.concatenate( [ [ 0 ], ( curl > 5.5 ).astype( int ), [ 0 ] ] ) ) )
		folds = []
		for a, b in zip( hot[ ::2 ], hot[ 1::2 ] ):
			turn = np.abs( ang[ b - 1 ] - ang[ a ] )
			if turn > 0.12 and 0.02 < pr.t[ a ] and pr.t[ b - 1 ] < pr.len - 0.02:
				k = 3 if turn > 0.75 else 2
				folds += [ float( pr.t[ a + np.argmin( np.abs( np.abs( ang[ a:b ] - ang[ a ] ) - turn * f ) ) ] ) for f in np.linspace( 0, 1, k ) ]
		marks = ( *marks, *folds )
		for m in marks:
			t = np.append( t[ np.abs( t - m ) > 0.004 ], m )
		self.t = np.sort( t )
		self.side = Drawing( shell.side, None, grid=grid, seg=seg )
		self.strip = Drawing( shell.strip, None, grid=grid, seg=seg )
		self.outlines()
		z = self.E[ :, 2 ]
		q0 = float( np.median( shell.radius( self.E[ :, 0 ], self.E[ :, 1 ] ) ) )
		for k in rows:
			self.side.guide( LineString( self.E[ :, :2 ] ).buffer( q0 * k ).boundary )
			self.strip.guide( LineString( np.stack( [ self.t, z ], 1 ) ).buffer( q0 * k ).boundary )
		for m in folds:
			self.strip.guide( [ ( m, 0 ), ( m, 1 ) ] )

	def outlines( self ):

		self.E = E = self.s.edge( self.t )
		seam = Seam( E, self.s.normal( E ) )
		flat = np.stack( [ self.t, E[ :, 2 ] ], 1 )
		self.side.outline = Polygon( E[ :, :2 ] )
		self.strip.outline = Polygon( [ ( self.t[ 0 ], 0 ), *flat, ( self.t[ - 1 ], 0 ) ] )
		self.side.seam, self.strip.seam = ( E[ :, :2 ], seam ), ( flat, seam )

	def join( self ):

		"""Every line that reaches the common edge in one drawing becomes a corner in both of them."""
		for _ in range( 12 ):
			new = []
			for D in ( self.side, self.strip ):
				at = D.on_seam( D.net()[ 1 ] )[ 1 ]
				at = np.unique( at[ at >= 0 ] )
				new = [ np.interp( a, np.arange( len( self.t ) ), self.t ) for a in at ]
				if new:
					break
			if not new:
				return self
			t = list( self.t )
			for n in new:
				if min( abs( n - k ) for k in t ) > 0.0012:
					t.append( n )
			self.t = np.sort( np.array( t ) )
			self.outlines()
		print( '  warning: seam not settled' )
		return self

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
	m.add( 'gap', orient( *grid_patch( np.stack( [ P, Q ], 1 ), np.stack( [ N, N ], 1 ) ) ), mirror=True )
	V = np.concatenate( [ [ [ cx, cy, z_in ] ], Q ] )
	F = np.array( [ ( 0, i, i + 1 ) for i in range( 1, len( Q ) ) ] )
	m.add( 'gap', orient( V, np.tile( [ 0.0, 0.0, 1.0 ], ( len( V ), 1 ) ), F ), mirror=True )


def wheel( m, node, R, w, rim, holes, hole_r, cap, spin=0.0, n=26, face_mat='chrome' ):

	"""Tyre, rim lip and a pressed disc. holes: ( count, width at the inner end, at the outer end )."""
	h = w / 2
	tyre = [ ( - h + 0.010, 0.90 * R ), ( - h + 0.030, R ), ( h - 0.034, R ), ( h - 0.016, 0.965 * R ), ( h, 0.83 * R ), ( h - 0.006, rim + 0.012 ), ( h - 0.018, rim ) ]
	m.add( 'rubber', lathe( tyre, n, sharp=50 ), node=node )
	lip = [ ( h - 0.010, rim + 0.002 ), ( h - 0.004, rim - 0.003 ), ( h - 0.024, rim - 0.018 ) ]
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
		disc.step( Polygon( [ ( c * x - s * y, s * x + c * y ) for x, y in q ] ), 0.022, 0.0045, mat=face_mat, top='rubber' )
	disc.guide( Point( 0, 0 ).buffer( cap, quad_segs=3 ) )
	disc.build( m, node=node, mirror=False )
	dome = [ ( h - 0.013, cap * 0.98 ), ( h - 0.004, cap * 0.92 ), ( h + 0.003, cap * 0.50 ), ( h + 0.004, 0 ) ]
	m.add( 'chrome', lathe( dome, 12, sharp=60 ), node=node )


def seat( m, x, z, w, s=1.0, back=0.60, lean=14, color='#3d4346', cover=None ):

	color, mat = dye( color ), 'interior'
	m.add( mat, place( rbox( ( 0.48, 0.17, w ), 0.055 ), ( x, 0.60 * s, z ), rot( ( 0, 0, 1 ), 5 ) ), color=color )
	R = rot( ( 0, 0, 1 ), lean )
	c = np.array( [ x - 0.25, 0.66 * s, z ] )
	m.add( mat, place( rbox( ( 0.14, back, w * 0.96 ), 0.055 ), c + R @ ( 0, back / 2, 0 ), R ), color=color )
	for dz in ( ( 0, ) if w < 0.8 else ( - w * 0.28, w * 0.28 ) ):
		m.add( mat, place( rbox( ( 0.09, 0.17, 0.25 ), 0.035 ), c + R @ ( 0, back + 0.10, 0 ) + ( 0, 0, dz ), R ), color=dye( cover ) if cover else color )
		if cover:
			m.add( mat, place( rbox( ( 0.155, back * 0.40, w * 0.90 ), 0.05 ), c + R @ ( 0, back * 0.81, 0 ), R ), color=dye( cover ) )


def steering( m, c, R0=0.185, tilt=28 ):

	a = np.linspace( 0, 2 * math.pi, 15 )
	R, k = rot( ( 0, 0, 1 ), - tilt ), dye( '#1c1f21' )
	ring = np.stack( [ a * 0, np.cos( a ) * R0, np.sin( a ) * R0 ], 1 ) @ R.T + c
	m.add( 'interior', tube( ring, 0.013, 5 ), color=k )
	m.add( 'interior', place( rbox( ( 0.05, 0.09, 0.15 ), 0.02 ), np.asarray( c ) + R @ ( 0.02, - 0.01, 0 ), R ), color=k )
	m.add( 'interior', place( rbox( ( 0.02, 0.028, 2 * R0 - 0.01 ), 0.008 ), c, R ), color=k )


def plate_part( size, uv, c, n, lean=0.0 ):

	"""Number plate facing direction n with its picture on the front."""
	w, h = size
	V, N, F = rbox( ( w, h, 0.006 ), 0.0025 )
	u0, v0, u1, v1 = uv
	t = np.stack( [ u0 + ( V[ :, 0 ] / w + 0.5 ) * ( u1 - u0 ), v0 + ( V[ :, 1 ] / h + 0.5 ) * ( v1 - v0 ) ], 1 )
	t[ N[ :, 2 ] < - 0.5 ] = ( u0 + 0.01, v0 + 0.01 )
	return place( ( V, N, F ), c, frame( n ) ) + ( t, )


def lens( D, poly, cell=0.013, up=0.007, lamp='lamp_tail' ):

	"""Lamp glass standing proud of the body with a sunk reflector cell in the middle."""
	D.step( poly, - up, up, lamp )
	q = rounded( inset( poly.intersection( D.outline ), cell ), 0.010, 3 )
	if not q.is_empty:
		D.step( q, - up + 0.005, 0.006, lamp )


def mirror_head( m, c, w, h, d, yaw=0.12, side=1, shell='paint', n=16, both=True ):

	"""Mirror housing with the glass towards the rear: a rounded box that swells to the front."""
	a = np.arange( n ) * 2 * math.pi / n
	k = ( np.abs( np.cos( a ) ) ** 3.4 + np.abs( np.sin( a ) ) ** 3.4 ) ** ( - 1 / 3.4 )
	ring = np.stack( [ np.cos( a ) * k * w / 2, np.sin( a ) * k * h / 2 ], 1 )

	def loft( rows, flat=False ):

		P = np.array( [ [ ( x * f, y * f, z ) for x, y in ring ] for z, f in rows ] )
		P = np.concatenate( [ P, P[ :, :1 ] ], 1 )
		V, N, F = grid_patch( P )
		N = N.reshape( P.shape ).copy()
		N[ :, 0 ] = N[ :, - 1 ] = N[ :, 0 ] + N[ :, - 1 ]
		N = N.reshape( - 1, 3 )
		N /= np.maximum( np.linalg.norm( N, axis=1, keepdims=True ), 1e-12 )
		out = V - V.mean( 0 )
		if ( N * out ).sum() < 0:
			N, F = - N, F[ :, [ 0, 2, 1 ] ]
		return V, N, F

	R = frame( ( 1, 0, yaw ) )
	hull = [ ( 0.0, 0.95 ), ( 0.004, 1.0 ), ( 0.38 * d, 0.97 ), ( 0.74 * d, 0.80 ), ( 0.95 * d, 0.46 ), ( d, 0.05 ) ]
	m.add( shell, place( loft( hull ), c, R ), mirror=both )
	V = np.concatenate( [ [ ( 0, 0, 0 ) ], np.stack( [ ring[ :, 0 ], ring[ :, 1 ], ring[ :, 0 ] * 0 ], 1 ) ] )
	F = np.array( [ ( 0, i, i % n + 1 ) for i in range( 1, n + 1 ) ] )
	N = np.tile( [ 0.0, 0.0, - 1.0 ], ( n + 1, 1 ) )
	m.add( 'black', place( orient( V * ( 0.95, 0.95, 1 ), N, F ), c, R ), mirror=both )
	m.add( 'chrome', place( orient( V * ( 0.85, 0.85, 1 ), N, F ), np.asarray( c ) - R[ :, 2 ] * 0.0015, R ), mirror=both )


def glyphs( s, h, gap=0.06, tol=0.006 ):

	"""Text as polygons: centred, character height h."""
	from fontTools.ttLib import TTFont
	from fontTools.pens.recordingPen import DecomposingRecordingPen
	f = TTFont( FONT )
	gs, cmap, hm = f.getGlyphSet(), f.getBestCmap(), f[ 'hmtx' ]
	em = f[ 'head' ].unitsPerEm
	x, out = 0.0, []
	for ch in s:
		g = cmap[ ord( ch ) ]
		pen = DecomposingRecordingPen( gs )
		gs[ g ].draw( pen )
		rings, cur = [], []
		for op, a in pen.value:
			if op == 'moveTo':
				cur = [ a[ 0 ] ]
			elif op == 'lineTo':
				cur.append( a[ 0 ] )
			elif op in ( 'qCurveTo', 'curveTo' ):
				p0 = np.array( cur[ - 1 ], float )
				if op == 'curveTo':
					c1, c2, p1 = ( np.array( q, float ) for q in a )
					cur += [ tuple( ( 1 - t ) ** 3 * p0 + 3 * t * ( 1 - t ) ** 2 * c1 + 3 * t * t * ( 1 - t ) * c2 + t ** 3 * p1 ) for t in ( 0.25, 0.5, 0.75, 1 ) ]
				else:
					q = [ np.array( v, float ) for v in a ]
					for i in range( len( q ) - 1 ):
						e = q[ i + 1 ] if i == len( q ) - 2 else ( q[ i ] + q[ i + 1 ] ) / 2
						cur += [ tuple( ( 1 - t ) ** 2 * p0 + 2 * t * ( 1 - t ) * q[ i ] + t * t * e ) for t in ( 0.33, 0.67, 1 ) ]
						p0 = e
			elif op in ( 'closePath', 'endPath' ) and len( cur ) > 2:
				rings.append( cur )
		shape = Polygon()
		for r in sorted( ( Polygon( r ).buffer( 0 ) for r in rings ), key=lambda g: - g.area ):
			shape = shape.symmetric_difference( r ) if shape.contains( r.representative_point() ) else shape.union( r )
		out.append( ( shape, x ) )
		x += hm[ g ][ 0 ] / em + gap
	total = x - gap
	res = []
	for shape, x0 in out:
		g = shapely.affinity.scale( shape, 1 / em, 1 / em, origin=( 0, 0 ) )
		res.append( shapely.affinity.translate( g, x0 - total / 2, - 0.38 ) )
	return shapely.affinity.scale( unary_union( res ), h, h, origin=( 0, 0 ) ).simplify( tol * h )


def lettering( m, car, shape, x, y, mat, off=0.0012, sides=( 1, - 1 ) ):

	"""Flat shapes laid on the body side; reads left to right on both sides of the car."""
	for s in sides:
		g = shapely.affinity.translate( shapely.affinity.scale( shape, s, 1, origin=( 0, 0 ) ), x, y )
		sub = Model( m.white )
		Drawing( car.s.side, g, mat, grid=9, seg=9 ).build( sub, mirror=False, offset=- off )
		for name, l in sub.parts[ 'body' ].items():
			for CP, CN, uv, C in l:
				m.soup( name, CP, CN, uv, mirror=s < 0, keep=s > 0, color=C[ 0, 0 ] )


def crescent( r, cut=0.80, dx=0.42, dy=0.18, segs=10 ):

	return Point( 0, 0 ).buffer( r, quad_segs=segs ).difference( Point( r * dx, r * dy ).buffer( r * cut, quad_segs=segs ) )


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


def materials( g, tex, paint, paint2, lamps ):

	M = {}
	M[ 'paint' ] = g.material( 'paint', lin( paint ), 0.45, 0.17 )
	if paint2:
		M[ 'paint2' ] = g.material( 'paint2', lin( paint2 ), 0.10, 0.22 )
	M[ 'glass' ] = g.material( 'glass', lin( '#222b2b' ), 0.0, 0.05, alpha=0.40 )
	M[ 'chrome' ] = g.material( 'chrome', lin( '#cfd3d5' ), 1.0, 0.16 )
	M[ 'black' ] = g.material( 'black', lin( '#121416' ), 0.0, 0.48 )
	M[ 'gap' ] = g.material( 'gap', ( 0.0015, 0.0015, 0.0018 ), 1.0, 1.0 )  # shut lines, wheel wells, underbody
	M[ 'rubber' ] = g.material( 'rubber', lin( '#1d1f20' ), 0.0, 0.78 )
	M[ 'interior' ] = g.material( 'interior', ( 0.5, 0.5, 0.5 ), 0.0, 0.85 )  # the colours are in the vertices
	M[ 'lamp_head' ] = g.material( 'lamp_head', lin( '#e9eef0' ), 0.0, 0.16, emissive=lin( '#fff0d8' ), strength=lamps[ 0 ] )
	M[ 'lamp_tail' ] = g.material( 'lamp_tail', lin( '#94120e' ), 0.0, 0.14, emissive=( 1.0, 0.022, 0.012 ), strength=lamps[ 1 ] )
	M[ 'lamp_roof' ] = g.material( 'lamp_roof', ( 0.8, 0.8, 0.8 ), 0.0, 0.35, emissive=( 1, 1, 1 ), strength=lamps[ 2 ], tex=tex, emissive_tex=tex )
	M[ 'plate' ] = g.material( 'plate', ( 1, 1, 1 ), 0.0, 0.30, tex=tex )
	return M


def write_car( m, path, atlas, paint, paint2=None, wheels=(), lamps=( 0.0, 0.0, 0.0 ), log=print ):

	g = GLB()
	g.ext.add( 'KHR_mesh_quantization' )
	img = atlas.bytes()
	M = materials( g, g.image( img ), paint, paint2, lamps )
	root = g.node( 'car' )
	order = list( M )
	total = 0
	for node, parts in m.parts.items():
		ext = max( np.abs( p[ 0 ] ).max() for l in parts.values() for p in l )
		scale = float( np.ceil( ext * 100 ) / 100 )
		prims = []
		for mat in sorted( parts, key=lambda n: order.index( n.split( ':' )[ 0 ] ) ):
			name = mat.split( ':' )[ 0 ]
			CP, CN, UV, RGB = ( np.concatenate( [ p[ i ] for p in parts[ mat ] ] ) for i in range( 4 ) )
			P, N, T, C, F = weld( CP, CN, UV if name in ( 'plate', 'lamp_roof' ) else None, RGB, scale )
			at = { 'POSITION': g.accessor( P, True, minmax=True ), 'NORMAL': g.accessor( N, True ) }
			if T is not None:
				T = T.copy()
				T[ :, 1 ] = 65535 - T[ :, 1 ]
				at[ 'TEXCOORD_0' ] = g.accessor( T, True )
			if not name.startswith( 'lamp_' ) and name not in ( 'glass', 'gap' ):
				at[ 'COLOR_0' ] = g.accessor( C, True )
			prims.append( ( mat, { 'attributes': at, 'indices': g.indices( F, len( P ) ), 'material': M[ name ] }, len( F ), len( P ) ) )
		solo = [ p for p in prims if p[ 0 ].startswith( 'lamp_' ) ] if node == 'body' else []
		uses = [ w[ 1: ] for w in wheels if w[ 0 ] == node ] or [ ( node, None, None ) ]
		total += sum( p[ 2 ] for p in prims ) * len( uses )
		mesh = g.mesh( node, [ p[ 1 ] for p in prims if p not in solo ] )
		for name, t, turn in uses:
			g.node( name, root, t=t, q=( 0, 1, 0, 0 ) if turn else None, s=scale, mesh=mesh )
		for p in solo:
			name = p[ 0 ].split( ':' )[ - 1 ]  # 'lamp_roof:lamp_sign' is a second mesh with the same material
			g.node( name, root, s=scale, mesh=g.mesh( name, [ p[ 1 ] ] ) )
		log( f'  { node:10s}' + '  '.join( f'{ p[ 0 ] } { p[ 2 ] }/{ p[ 3 ] }' for p in prims ) )
	size = g.write( path )
	log( f'  { os.path.basename( path ) }: { size / 1024:.0f} KB, { total } tris drawn, texture { len( img ) / 1024:.1f} KB' )
	return size, total


# ------------------------------------------------------------------ kei wagon


def build_kei( path, log=print ):

	at = Atlas()
	kei_plate( at, 0, 0 )
	at.box( 0, 136, 24, 24, '#ffffff' )
	m = Model( ( 12 / 256, 1 - 148 / 256 ) )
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
	for k in ( - 0.060, - 0.010, 0.010, 0.050 ):
		S.guide( [ ( x, crease( x ) + k ) for x in np.linspace( - 1.62, 1.58, 7 ) ] )
	for y in ( 0.40, 0.47, 0.54 ):
		S.guide( [ ( - 0.86, y ), ( 0.86, y ) ] )
	S.areas.append( ( rect( - 0.90, 0.10, 0.90, 0.286 ), 'black', 0 ) )
	S.paint( rect( - 2, 0.1, - 1.48, 0.335 ), 'black' ).paint( rect( 1.48, 0.1, 2, 0.275 ), 'black' )
	belt = lambda x: 0.982 - 0.012 * x
	rim = S.outline.buffer( - 0.046, join_style='mitre' )
	d1 = rim.intersection( Polygon( [ ( 0.800, 0.300 ), ( 0.775, 0.620 ), ( 0.744, 0.950 ), ( 0.744, 2 ), ( - 0.025, 2 ), ( - 0.025, 0.300 ) ] ) )
	d2 = rim.intersection( rect( - 0.905, 0.300, - 0.025, 2 ) )
	arches = [ Point( cx, AY ).buffer( AR, quad_segs=7 ) for cx in ( AX, - AX ) ]
	S.groove( unary_union( [ rounded( d1, 0.022, 2 ).boundary, rounded( d2, 0.022, 2 ).boundary ] ) )
	S.groove( [ ( - 0.935, 0.938 ), ( - 1.525, 0.945 ) ], 0.015, 0.010 )
	S.groove( [ ( 1.470, 0.470 ), ( 1.545, 0.560 ), ( 1.53, 0.560 ) ][ :2 ] + [ E( tf( 0.585 ) ) ], 0.006 )
	S.groove( [ ( - 1.485, 0.470 ), ( - 1.560, 0.540 ), E( tr( 0.545 ) ) ], 0.006 )
	glass_frame = S.outline.buffer( - 0.074, join_style='mitre' )
	dlo = [ rounded( glass_frame.intersection( Polygon( [ ( x0, belt( x0 ) ), ( x0, 2 ), ( x1, 2 ), ( x1, belt( x1 ) ) ] ) ), 0.028, 3 ) for x0, x1 in ( ( 1.3, - 0.868 ), ( - 0.950, - 1.7 ) ) ]
	bars = unary_union( [ rect( 0.728, 0, 0.762, 2 ), rect( - 0.075, 0, 0.026, 2 ) ] )
	for d in dlo:
		S.step( d, 0.008, 0.006, 'paint', 'black' )
		S.paint( inset( d, 0.020 ).difference( bars ), 'glass' )
	for hx in ( 0.090, - 0.150 ):
		S.step( rounded( rect( hx - 0.085, 0.892, hx + 0.085, 0.948 ), 0.02, 3 ), 0.012, 0.012, 'paint' )
		P, N = car.on_side( [ ( hx - 0.078, 0.921 ), ( hx, 0.921 ), ( hx + 0.078, 0.921 ) ], 0.012 )
		m.add( 'chrome', sweep( section_bar( 0.014, 0.022 ), P[ ::- 1 ] ), mirror=True )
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
		for y0, y1 in ( ( 1.083, 1.262 ), ( 0.798, 0.917 ) ):
			q = rounded( inset( poly.intersection( D.outline ).intersection( cut( y0, y1 ) ), 0.014 ), 0.012, 2 )
			D.step( q, - 0.001, 0.007, 'lamp_tail' )

	tail_lamp( S, ts, lambda a, b: rect( - 2, a, - 1, b ) )
	for cx, c in zip( ( AX, - AX ), arches ):
		S.guide( c.buffer( 0.022 ) ).guide( c.buffer( 0.062 ) )
		ring = S.step( c, 0.010, 0.010, 'paint', False )
		wheel_well( m, car, cx, AY, ring, 0.010, 0.44, 0.19 )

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
	for x in ( 1.42, 1.26 ):
		T.guide( [ ( bn( x ), 0 ), ( bn( x ), 0.62 ) ] )
	T.guide( [ ( bn( 1.50 ), 0.30 ), ( bn( 1.15 ), 0.31 ) ] )
	T.groove( LineString( [ ( tf( 0.878 ), 0 ), ( tf( 0.878 ), 0.46 ), ( tf( 0.878 ) + 0.02, 0.535 ), ( bn( 1.46 ), 0.585 ), ( bn( 1.145 ), 0.618 ) ] ), 0.006 )
	tc, th, tt = ( pr.name[ k ] for k in ( 'cowl', 'head', 'tail' ) )
	T.step( rounded( sym( [ ( tc - 0.075, 0.600 ), ( tc + 0.006, 0.610 ) ] ), 0.012 ), 0.008, 0.006, 'black' )
	screen = T.outline.union( Polygon( [ ( a, - b ) for a, b in T.outline.exterior.coords ] ) ).buffer( - 0.046, join_style='mitre' )
	ws = rounded( screen.intersection( rect( tc + 0.022, - 1, th - 0.040, 1 ) ), 0.03, 3 )
	T.step( ws, 0.006, 0.005, 'black' )
	T.paint( inset( ws, 0.026 ).intersection( rect( 0, - 1, th - 0.085, 1 ) ), 'glass' )
	# roof
	T.groove( [ ( th + 0.030, 0.492 ), ( tt - 0.055, 0.488 ) ], 0.015, 0.009 )
	for z in ( 0.10, 0.27 ):
		T.step( rounded( rect( th + 0.16, z - 0.026, tt - 0.16, z + 0.026 ), 0.02, 2 ), 0.006, 0.014, 'paint' )
	# tail
	T.step( rounded( sym( [ ( tr( 1.672 ), 0.115 ), ( tr( 1.648 ), 0.115 ) ] ), 0.006, 2 ), - 0.004, 0.004, 'lamp_tail' )
	T.groove( LineString( [ ( tr( 1.688 ) , 0 ), ( tr( 1.688 ), 0.48 ), ( tr( 1.650 ), 0.525 ), ( tr( 1.31 ), 0.530 ), ( tr( 1.282 ), 0.49 ), ( tr( 0.77 ), 0.487 ), ( tr( 0.60 ), 0.525 ), ( tr( 0.562 ), 0.48 ), ( tr( 0.562 ), 0 ) ] ), 0.007 )
	rw = rounded( sym( [ ( tr( 1.612 ), 0.482 ), ( tr( 1.300 ), 0.474 ), ( tr( 1.055 ), 0.452 ) ] ), 0.045, 3 )
	T.step( rw, 0.006, 0.005, 'paint', 'black' )
	T.paint( inset( rw, 0.024 ), 'glass' )
	T.step( rounded( sym( [ ( tr( 0.985 ), 0.330 ), ( tr( 0.950 ), 0.330 ) ] ), 0.008, 2 ), - 0.010, 0.007, 'chrome' )
	T.step( rounded( sym( [ ( tr( 0.915 ), 0.215 ), ( tr( 0.705 ), 0.205 ) ] ), 0.02 ), 0.014, 0.012, 'paint' )
	T.groove( [ ( tr( 0.545 ), 0.9 ), ( tr( 0.545 ), 0.0 ) ], 0.006 )
	T.paint( rect( tr( 0.335 ), 0, 99, 1 ), 'black' )
	T.step( rounded( rect( tr( 0.435 ), 0.44, tr( 0.408 ), 0.56 ), 0.008, 2 ), - 0.005, 0.005, 'lamp_tail' )
	tl = Polygon( [ ( rear[ 0 ], 0.505 ), ( rear[ 0 ], 0.9 ), ( rear[ 1 ], 0.9 ), ( rear[ 1 ], 0.500 ) ] )
	tail_lamp( T, tl, lambda a, b: rect( tr( b ), 0, tr( a ), 1 ) )
	car.join()
	S.build( m )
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
		m.add( 'black', sweep( section_bar( 0.016, 0.010 ), P[ ::- 1 ] ) )
	for z0, z1, zp in ( ( - 0.50, 0.06, 0.14 ), ( 0.10, 0.56, 0.58 ) ):
		blade, bn_ = car.on_strip( [ ( tc + 0.050 + 0.10 * ( zp - z ) * 0.25, z ) for z in np.linspace( z0, z1, 5 ) ], 0.010 )
		m.add( 'black', sweep( section_bar( 0.016, 0.010 ), blade ) )
		a, _ = car.on_strip( [ ( tc - 0.02, zp ), ( tc + 0.045, 0.5 * ( zp + z0 + 0.25 ) ), ( tc + 0.075, 0.5 * ( z0 + z1 ) ) ], 0.026 )
		m.add( 'black', tube( a, [ 0.011, 0.008, 0.006 ], 5 ) )
	a, _ = car.on_strip( [ ( tr( 1.085 ), 0.02 ), ( tr( 1.110 ), 0.20 ), ( tr( 1.120 ), 0.37 ) ], 0.016 )
	m.add( 'black', tube( a, [ 0.012, 0.007, 0.006 ], 5, caps=True ) )

	# ---- plates
	uv = at.uv( 0, 0, 256, 128 )
	c, n = car.on_strip( [ ( tf( 0.505 ), 0.0 ), ( tr( 0.805 ), 0.0 ) ], 0.010 )
	m.add( 'plate', plate_part( ( 0.33, 0.165 ), uv, c[ 0 ] + ( 0.004, 0, 0 ), ( 1, 0, 0 ) ) )
	m.add( 'plate', plate_part( ( 0.33, 0.165 ), uv, c[ 1 ] + ( 0.002, 0, 0 ), n[ 1 ] ) )

	# ---- door mirrors
	mirror_head( m, ( 0.790, 1.092, 0.835 ), 0.185, 0.150, 0.088, n=14 )
	m.add( 'black', place( rbox( ( 0.07, 0.035, 0.11 ), 0.012 ), ( 0.835, 1.022, 0.738 ), rot( ( 1, 0, 0 ), - 30 ) ), mirror=True )
	m.add( 'black', tube( np.array( [ ( 0.40, 1.70, - 0.40 ), ( 0.36, 1.735, - 0.41 ), ( - 0.02, 1.99, - 0.44 ) ] ), [ 0.012, 0.005, 0.0025 ], 5, caps=True ) )

	# ---- cabin
	inner = S.outline.intersection( rect( - 1.60, 0.33, 1.00, 1.72 ) ).buffer( - 0.012 )
	L = Drawing( car.s.side, inner, 'interior', grid=0.6, seg=0.5 )
	for d in dlo:
		L.hole( inset( d, 0.004 ).simplify( 0.004 ) )
	L.build( m, flip=True, offset=0.030, color=dye( '#4a4e4c' ) )
	RL = Drawing( car.s.strip, T.outline.intersection( rect( th - 0.05, 0, tt + 0.05, 0.60 ) ), 'interior', grid=0.7, seg=0.5 )
	RL.build( m, flip=True, offset=0.030, color=dye( '#6b6d68' ) )
	m.add( 'interior', place( rbox( ( 2.72, 0.06, 1.34 ), 0.01 ), ( - 0.22, 0.320, 0 ) ), color=dye( '#2a2d2e' ) )
	m.add( 'interior', place( rbox( ( 0.40, 0.24, 1.28 ), 0.05 ), ( 0.890, 0.850, 0 ) ), color=dye( '#2f3436' ) )
	m.add( 'interior', place( rbox( ( 0.22, 0.09, 0.36 ), 0.03 ), ( 0.780, 0.990, 0.330 ) ), color=dye( '#272b2d' ) )
	for z in ( - 0.32, 0.32 ):
		seat( m, 0.16, z, 0.48 )
	seat( m, - 0.80, 0, 1.12 )
	steering( m, np.array( [ 0.560, 0.985, 0.330 ] ) )
	m.add( 'interior', place( rbox( ( 0.02, 0.065, 0.22 ), 0.008 ), ( 0.545, 1.515, 0 ) ), color=dye( '#1c1f21' ) )

	# ---- underbody
	m.add( 'gap', place( rbox( ( 3.06, 0.10, 0.90 ), 0.02 ), ( 0, 0.265, 0 ) ) )
	m.add( 'gap', place( rbox( ( 1.78, 0.10, 1.34 ), 0.02 ), ( 0, 0.250, 0 ) ) )
	for x in ( 1.545, - 1.545 ):
		m.add( 'gap', place( rbox( ( 0.12, 0.10, 1.16 ), 0.02 ), ( x, 0.255, 0 ) ) )
	m.add( 'chrome', tube( np.array( [ ( - 1.45, 0.215, 0.42 ), ( - 1.665, 0.205, 0.42 ) ] ), 0.022, 8 ) )

	# ---- wheels
	wheel( m, 'wheel', WR, 0.155, 0.186, ( 7, 0.030, 0.062 ), ( 0.088, 0.142 ), 0.034, spin=90, n=22 )
	wz = 0.640
	W = [ ( 'wheel', 'wheel_FL', ( AX, WR, - wz ), True ), ( 'wheel', 'wheel_FR', ( AX, WR, wz ), False ), ( 'wheel', 'wheel_RL', ( - AX, WR, - wz ), True ), ( 'wheel', 'wheel_RR', ( - AX, WR, wz ), False ) ]
	log( f'  { m.cull( W ) } hidden triangles removed' )
	m.occlude( W, strength={ 'paint': 0.12, 'chrome': 0.10, 'plate': 0.25 }, roof=1.38 )
	return write_car( m, path, at, '#35525c', wheels=W, lamps=( 0.0, 0.05, 0.0 ), log=log )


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


# ------------------------------------------------------------------ taxi


def bumper( m, car, y, t, x_end, sg, w=0.070, h=0.125, out=0.026 ):

	"""Chrome bar with a rubber strip, following the body from one flank around the end to the other."""
	z1 = car.e( t )[ 2 ]
	a, na = car.on_side( [ ( x, y ) for x in np.linspace( x_end, car.e( t )[ 0 ] - sg * 0.012, 5 ) ] )
	b, nb = car.on_strip( [ ( t, z ) for z in np.linspace( z1 - 0.012, 0, 6 ) ] )
	P = np.concatenate( [ a + na * out, b + nb * out ] )
	P[ :, 1 ] = y
	P = resample( P, 0.01 )
	P = np.stack( [ gaussian_filter1d( P[ :, k ], 4.0, mode='nearest' ) for k in range( 3 ) ], 1 )
	s = np.concatenate( [ [ 0 ], np.cumsum( np.linalg.norm( np.diff( P, axis=0 ), axis=1 ) ) ] )
	turn = np.concatenate( [ [ 0 ], np.cumsum( np.arccos( np.clip( ( np.diff( P, axis=0 )[ 1: ] * np.diff( P, axis=0 )[ :- 1 ] ).sum( 1 ) / ( np.linalg.norm( np.diff( P, axis=0 )[ 1: ], axis=1 ) * np.linalg.norm( np.diff( P, axis=0 )[ :- 1 ], axis=1 ) ), - 1, 1 ) ) ), [ 0 ] ] )
	turn[ - 1 ] = turn[ - 2 ]
	u = s / s[ - 1 ] + 1.1 * turn / turn[ - 1 ]
	k = np.linspace( 0, u[ - 1 ], 10 )
	H = np.stack( [ np.interp( k, u, P[ :, c ] ) for c in range( 3 ) ], 1 )
	path = np.concatenate( [ H, ( H * ( 1, 1, - 1 ) )[ ::- 1 ][ 1: ] ] )
	if sg > 0:
		path = path[ ::- 1 ]
	T = np.gradient( path, axis=0 )
	T /= np.linalg.norm( T, axis=1, keepdims=True )
	o = np.cross( T, ( 0, 1, 0 ) )  # the section's outward axis
	if ( o[ len( o ) // 2 ][ 0 ] > 0 ) != ( sg > 0 ):
		path, o = path[ ::- 1 ], - o[ ::- 1 ]
	m.add( 'chrome', sweep( section_rect( w, h, 0.020 ), path ) )
	m.add( 'black', sweep( section_bar( 0.016, 0.040 ), path + o * ( w / 2 + 0.003 ) ) )
	return path


def driver( m, x, z ):

	"""A quiet professional: cap, dark suit, white gloves."""
	suit, skin, cap, glove, hair = ( dye( h ) for h in ( '#222b3c', '#b98a6c', '#1b2333', '#e8e6df', '#17161a' ) )
	add = lambda part, c: m.add( 'interior', part, color=c )
	add( place( ellipsoid( ( 0.21, 0.255, 0.115 ), 10, 6 ), ( x - 0.02, 0.80, z ), rot( ( 0, 0, 1 ), 12 ) @ rot( ( 0, 1, 0 ), 90 ) @ rot( ( 1, 0, 0 ), 0 ) ), suit )
	add( place( ellipsoid( ( 0.075, 0.060, 0.205 ), 8, 6 ), ( x - 0.055, 0.985, z ) ), suit )
	add( place( ellipsoid( ( 0.052, 0.075, 0.050 ), 8, 4 ), ( x - 0.045, 1.065, z ) ), skin )
	add( place( ellipsoid( ( 0.092, 0.118, 0.077 ), 10, 8 ), ( x - 0.030, 1.165, z ) ), skin )
	add( place( ellipsoid( ( 0.085, 0.085, 0.080 ), 10, 6 ), ( x - 0.048, 1.185, z ) ), hair )
	R = rot( ( 0, 0, 1 ), 5 ) @ rot( ( 1, 0, 0 ), - 90 )
	add( place( lathe( [ ( - 0.004, 0.088 ), ( 0.028, 0.092 ), ( 0.046, 0.112 ), ( 0.062, 0.098 ), ( 0.070, 0.0 ) ], 12, sharp=50 ), ( x - 0.035, 1.215, z ), R ), cap )
	add( place( rbox( ( 0.075, 0.010, 0.120 ), 0.004 ), ( x + 0.075, 1.212, z ), rot( ( 0, 0, 1 ), - 14 ) ), cap )
	for s in ( - 1, 1 ):
		p = np.array( [ ( x - 0.05, 0.965, z + s * 0.195 ), ( x + 0.11, 0.775, z + s * 0.245 ), ( x + 0.375, 0.875, z + s * 0.150 ) ] )
		add( tube( p, [ 0.055, 0.046, 0.034 ], 7 ), suit )
		add( place( ellipsoid( ( 0.045, 0.036, 0.034 ), 8, 5 ), p[ 2 ] + ( 0.035, 0.012, - s * 0.004 ) ), glove )


def picture( w, h, uv, c, n, lean=0.0 ):

	"""Flat picture of width w and height h facing direction n."""
	u0, v0, u1, v1 = uv
	V = np.array( [ ( - w / 2, - h / 2, 0 ), ( w / 2, - h / 2, 0 ), ( w / 2, h / 2, 0 ), ( - w / 2, h / 2, 0 ) ], float )
	N = np.tile( [ 0.0, 0.0, 1.0 ], ( 4, 1 ) )
	return place( ( V, N, np.array( [ ( 0, 1, 2 ), ( 0, 2, 3 ) ] ) ), c, frame( n ) @ rot( ( 1, 0, 0 ), - lean ) ) + ( np.array( [ ( u0, v0 ), ( u1, v0 ), ( u1, v1 ), ( u0, v1 ) ] ), )


def build_taxi( path, log=print ):

	at = Atlas()
	taxi_pictures( at )
	m = Model( ( 246 / 256, 1 - 246 / 256 ) )
	pr = Profile( [
		( 2.190, 0.205, 0, 'f0' ),
		( 2.282, 0.265, 0.05 ),
		( 2.318, 0.560, 0.60 ),
		( 2.300, 0.842, 0.055, 'nose' ),
		( 1.700, 0.940, 1.60 ),
		( 1.062, 0.992, 0.03, 'cowl' ),
		( 0.545, 1.446, 0.10, 'head' ),
		( - 0.240, 1.522, 2.20 ),
		( - 1.120, 1.476, 0.11, 'tail' ),
		( - 1.530, 1.036, 0.05, 'deck' ),
		( - 2.245, 0.985, 0.045, 'lip' ),
		( - 2.330, 0.700, 0.70 ),
		( - 2.318, 0.290, 0.05 ),
		( - 2.200, 0.215, 0, 'r0' ),
	] )
	wy = CubicSpline( [ 0.12, 0.20, 0.32, 0.50, 0.66, 0.80, 0.92, 1.00, 1.15, 1.30, 1.42, 1.58 ], [ 0.775, 0.812, 0.838, 0.849, 0.851, 0.846, 0.832, 0.814, 0.769, 0.716, 0.668, 0.600 ] )
	AF, AB, AY, AR, WR = 1.500, - 1.270, 0.312, 0.352, 0.312
	crease = lambda x: 0.762 - 0.006 * x

	def half( x, y ):

		w = wy( y ) - 0.074 * np.clip( ( x - 1.40 ) / 0.92, 0, 1.15 ) ** 2.4 - 0.056 * np.clip( ( - x - 1.40 ) / 0.92, 0, 1.15 ) ** 2.4
		u = y - crease( x )
		w = w + 0.009 * np.exp( - np.sqrt( u * u + 1.2e-5 ) / np.where( u > 0, 0.024, 0.075 ) )
		w -= 0.006 * np.exp( - ( ( y - 0.435 ) / 0.055 ) ** 2 )
		for cx in ( AF, AB ):
			w += 0.012 * np.exp( - ( np.maximum( np.hypot( x - cx, y - AY ) - AR, 0 ) / 0.030 ) ** 2 )
		return w

	def radius( x, y ):

		return 0.050 + 0.018 * smoothstep( 1.10, 1.70, x ) * smoothstep( 1.02, 0.90, y ) + 0.012 * smoothstep( 1.30, 1.70, - x ) * smoothstep( 1.05, 0.95, y )

	def warp( x, y, q ):

		dx = q * ( 0.058 * smoothstep( 0.1, 1.1, x ) - 0.046 * smoothstep( 0.4, 1.3, - x ) )
		dy = q * ( 0.030 * smoothstep( 1.05, 1.45, y ) + 0.014 * smoothstep( 0.80, 0.95, y ) * smoothstep( 0.9, 1.2, np.abs( x ) ) )
		return dx, dy

	tf = lambda y: pr.find( 1, y, 'f0', 'nose' )
	tr = lambda y: pr.find( 1, y, 'lip', 'r0' )
	bn = lambda x: pr.find( 0, x, 'nose', 'cowl' )
	dk = lambda x: pr.find( 0, x, 'deck', 'lip' )
	tn, tc, th, tt, td, tl = ( pr.name[ k ] for k in ( 'nose', 'cowl', 'head', 'tail', 'deck', 'lip' ) )
	hy, ry = ( 0.632, 0.795 ), ( 0.832, 0.668 )
	lamp, rear = tuple( tf( y ) for y in hy ), tuple( tr( y ) for y in ry )
	car = Car( Shell( pr, half, radius, warp ), marks=( *lamp, *rear, tf( 0.762 ), tr( 0.776 ), tf( 0.262 ), tr( 0.285 ) ), grid=0.28, seg=0.28 )
	S, T = car.side, car.strip
	E = lambda t: tuple( car.e( t )[ :2 ] )
	S.base = T.base = 'paint2'

	# ---- side
	cl = [ ( x, crease( x ) ) for x in np.linspace( - 2.5, 2.5, 21 ) ]
	S.paint( Polygon( cl + [ ( 2.5, 0 ), ( - 2.5, 0 ) ] ), 'paint' )
	S.paint( LineString( cl ).buffer( 0.0062, cap_style='flat' ), 'gold' )
	for k in ( - 0.055, 0.045 ):
		S.guide( [ ( x, crease( x ) + k ) for x in np.linspace( - 2.25, 2.22, 9 ) ] )
	S.guide( [ ( - 0.90, 0.435 ), ( 1.12, 0.435 ) ] )
	S.paint( rect( - 0.98, 0.10, 1.20, 0.268 ), 'black' ).paint( rect( 1.6, 0.1, 2.5, 0.262 ), 'black' ).paint( rect( - 2.5, 0.1, - 1.4, 0.285 ), 'black' )
	arches = [ Point( cx, AY ).buffer( AR, quad_segs=8 ) for cx in ( AF, AB ) ]
	rim = S.outline.buffer( - 0.044, join_style='mitre' )
	d1 = rim.intersection( Polygon( [ ( 1.030, 0.290 ), ( 1.030, 0.900 ), ( 0.985, 0.960 ), ( 0.985, 2 ), ( - 0.050, 2 ), ( - 0.050, 0.290 ) ] ) )
	d2 = rim.intersection( Polygon( [ ( - 0.050, 0.290 ), ( - 0.050, 2 ), ( - 0.955, 2 ), ( - 1.040, 1.200 ), ( - 1.040, 0.290 ) ] ) ).difference( Point( AB, AY ).buffer( AR + 0.030, quad_segs=8 ) )
	S.groove( unary_union( [ rounded( d1, 0.022, 2 ).boundary, rounded( d2, 0.022, 2 ).boundary ] ) )
	frame_ = S.outline.buffer( - 0.068, join_style='mitre' )
	belt = 1.000
	win = [ Polygon( [ ( 1.30, belt ), ( 1.30, 2 ), ( - 0.012, 2 ), ( - 0.012, belt ) ] ), Polygon( [ ( - 0.092, belt ), ( - 0.092, 2 ), ( - 0.925, 2 ), ( - 0.990, 1.22 ), ( - 0.990, belt ) ] ) ]
	win = [ rounded( frame_.intersection( w ), 0.022, 2 ) for w in win ]
	bars = unary_union( [ rect( 0.690, 0, 0.714, 2 ), rect( - 0.816, 0, - 0.794, 2 ) ] )
	for d in win:
		S.step( d, 0.009, 0.008, 'chrome', 'black' )
		S.paint( inset( d, 0.017 ).difference( bars ), 'glass' )
	for hx in ( 0.085, - 0.895 ):
		S.step( rounded( rect( hx - 0.082, 0.842, hx + 0.082, 0.892 ), 0.016, 2 ), 0.012, 0.012, 'paint2' )
		P, N = car.on_side( [ ( hx - 0.076, 0.869 ), ( hx, 0.869 ), ( hx + 0.076, 0.869 ) ], 0.012 )
		m.add( 'chrome', sweep( section_bar( 0.014, 0.022 ), P[ ::- 1 ] ), mirror=True )
	for x0, x1 in ( ( - 0.868, - 0.066 ), ( - 0.034, 1.108 ) ):
		S.step( rect( x0, 0.520, x1, 0.550 ), - 0.007, 0.006, 'black' )
	S.step( rounded( rect( 1.900, 0.690, 1.965, 0.712 ), 0.008, 2 ), - 0.005, 0.005, 'lamp_amber' )
	sx = lambda t, x, ys: Polygon( [ E( t[ 0 ] ), ( 2.7 * np.sign( x ), ys[ 0 ] ), ( 2.7 * np.sign( x ), ys[ 1 ] ), E( t[ 1 ] ), ( x, ys[ 1 ] ), ( x, ys[ 0 ] ) ] )
	lens( S, sx( lamp, 2.150, hy ), 0.012, 0.006, 'lamp_amber' )
	lens( S, sx( rear, - 2.165, ry ) )
	for cx, c in zip( ( AF, AB ), arches ):
		S.guide( c.buffer( 0.020 ) ).guide( c.buffer( 0.055 ) )
		ring = S.step( c, 0.010, 0.010, 'paint', False )
		wheel_well( m, car, cx, AY, ring, 0.010, 0.50, 0.20 )

	# ---- strip: front
	T.paint( rect( 0, 0, tf( 0.762 ), 1 ), 'paint' ).paint( rect( tr( 0.776 ), 0, 99, 1 ), 'paint' )
	T.paint( rect( tr( 0.776 ) - 0.0062, 0, tr( 0.776 ) + 0.0062, 1 ), 'gold' )
	T.paint( rect( 0, 0, tf( 0.262 ), 1 ), 'black' ).paint( rect( tr( 0.285 ), 0, 99, 1 ), 'black' )
	T.step( rounded( sym( [ ( tf( 0.290 ), 0.42 ), ( tf( 0.345 ), 0.46 ) ] ), 0.015, 2 ), 0.025, 0.010, 'black' )
	T.step( rounded( sym( [ ( tf( 0.626 ), 0.486 ), ( tf( 0.801 ), 0.486 ) ] ), 0.012, 2 ), 0.030, 0.011, 'chrome', 'gap' )
	hl = rounded( Polygon( [ ( lamp[ 0 ], 0.502 ), ( lamp[ 0 ], 0.682 ), ( lamp[ 1 ], 0.682 ), ( lamp[ 1 ], 0.502 ) ] ), 0.012, 2 )
	inner = T.step( hl, 0.012, 0.010, 'chrome', False )
	T.step( Polygon( [ ( lamp[ 0 ], 0.692 ), ( lamp[ 0 ], 0.95 ), ( lamp[ 1 ], 0.95 ), ( lamp[ 1 ], 0.692 ) ] ), - 0.006, 0.006, 'lamp_amber' )
	T.groove( LineString( [ ( tn + 0.020, 0 ), ( tn + 0.020, 0.585 ), ( tn + 0.075, 0.650 ), ( bn( 1.70 ), 0.690 ), ( bn( 1.115 ), 0.705 ) ] ) )
	T.step( rounded( sym( [ ( tn + 0.085, 0.170 ), ( bn( 1.30 ), 0.300 ) ] ), 0.03, 2 ), - 0.006, 0.030, 'paint2' )
	for x in ( 1.92, 1.50 ):
		T.guide( [ ( bn( x ), 0 ), ( bn( x ), 0.9 ) ] )
	T.guide( [ ( bn( 2.2 ), 0.44 ), ( bn( 1.15 ), 0.50 ) ] )
	T.step( rounded( sym( [ ( tc - 0.070, 0.660 ), ( tc + 0.004, 0.672 ) ] ), 0.010, 2 ), 0.008, 0.006, 'black' )
	whole = T.outline.union( Polygon( [ ( a, - b ) for a, b in T.outline.exterior.coords ] ) )
	ws = rounded( whole.buffer( - 0.044, join_style='mitre' ).intersection( rect( tc + 0.020, - 1, th - 0.030, 1 ) ), 0.03, 3 )
	T.step( ws, 0.007, 0.007, 'chrome', 'black' )
	T.paint( inset( ws, 0.024 ).intersection( rect( 0, - 1, th - 0.070, 1 ) ), 'glass' )
	# tail
	rw = rounded( whole.buffer( - 0.085, join_style='mitre' ).intersection( rect( tt + 0.040, - 1, td - 0.030, 1 ) ), 0.045, 3 )
	T.step( rw, 0.007, 0.007, 'chrome', 'black' )
	T.paint( inset( rw, 0.022 ), 'glass' )
	T.groove( LineString( [ ( dk( - 1.575 ), 0 ), ( dk( - 1.575 ), 0.640 ), ( dk( - 1.620 ), 0.690 ), ( tl - 0.03, 0.672 ), ( rear[ 0 ] - 0.014, 0.655 ), ( rear[ 0 ] - 0.012, 0.462 ), ( tr( 0.610 ), 0.455 ), ( tr( 0.590 ), 0.435 ), ( tr( 0.590 ), 0 ) ] ) )
	for x in ( - 1.78, - 2.02 ):
		T.guide( [ ( dk( x ), 0 ), ( dk( x ), 0.9 ) ] )
	T.guide( [ ( td + 0.10, 0.36 ), ( tl - 0.02, 0.36 ) ] )
	T.step( rounded( sym( [ ( tr( 0.822 ), 0.240 ), ( tr( 0.618 ), 0.225 ) ] ), 0.02, 2 ), 0.016, 0.014, 'paint2', 'black' )
	T.step( rounded( sym( [ ( tr( 0.866 ), 0.400 ), ( tr( 0.846 ), 0.400 ) ] ), 0.006, 2 ), - 0.009, 0.007, 'chrome' )
	z0, z1, z2 = 0.474, 0.545, 0.622
	T.step( Polygon( [ ( rear[ 0 ], z0 ), ( rear[ 0 ], 0.95 ), ( rear[ 1 ], 0.95 ), ( rear[ 1 ], z0 ) ] ), - 0.007, 0.007, 'lamp_tail' )
	T.paint( rect( rear[ 0 ] + 0.007, z0 + 0.007, rear[ 1 ] - 0.007, z1 ), 'lamp_clear' ).paint( rect( rear[ 0 ] + 0.007, z1, rear[ 1 ] - 0.007, z2 ), 'lamp_amber' )
	for z in ( z1, z2 ):
		T.paint( rect( rear[ 0 ] + 0.007, z - 0.003, rear[ 1 ] - 0.007, z + 0.003 ), 'black' )
	T.step( rounded( rect( rear[ 0 ] + 0.022, z2 + 0.016, rear[ 1 ] - 0.022, 0.742 ), 0.010, 2 ), - 0.001, 0.007, 'lamp_tail' )
	car.join()
	S.build( m )
	T.build( m )

	# ---- head lamps: reflector, lens and cover
	q = inner.intersection( T.outline )
	Drawing( T.lift, q, 'glass', grid=0.3 ).build( m, offset=0.004 )
	b = Drawing( T.lift, q, 'chrome', grid=0.3 )
	b.levels.append( ( q, 0.012 ) )
	b.step( inset( q, 0.004 ), 0.052, 0.026, 'chrome', 'black' )
	b.build( m )
	ym, zm = 0.5 * sum( hy ), 0.592
	c, n = car.on_strip( [ ( tf( ym ), zm ) ], - 0.040 )
	m.add( 'lamp_head', place( lathe( [ ( 0.0, 1.0 ), ( 0.012, 0.86 ), ( 0.020, 0.50 ), ( 0.023, 0 ) ], 14, sharp=70 ), c[ 0 ], frame( ( 1, 0, 0.06 ) ), s=( 0.077, 0.066, 1 ) ), mirror=True )

	# ---- grille and emblem
	for y in np.linspace( 0.655, 0.772, 5 ):
		P, _ = car.on_strip( [ ( tf( y ), z ) for z in np.linspace( - 0.470, 0.470, 7 ) ], - 0.012 )
		m.add( 'chrome', sweep( section_bar( 0.014, 0.0085 ), P[ ::- 1 ], caps=False ) )
	c, n = car.on_strip( [ ( tf( 0.7135 ), 0.0 ) ], 0.0 )
	m.add( 'black', place( lathe( [ ( - 0.012, 0.050 ), ( 0.004, 0.050 ), ( 0.008, 0.046 ), ( 0.008, 0 ) ], 16 ), c[ 0 ], frame( ( 1, 0, 0 ) ) ) )
	moon = Model( m.white )
	Drawing( lambda uv: ( np.stack( [ uv[ :, 0 ] * 0 + c[ 0 ][ 0 ] + 0.0095, uv[ :, 1 ] + c[ 0 ][ 1 ], - uv[ :, 0 ] ], 1 ), np.tile( [ 1.0, 0, 0 ], ( len( uv ), 1 ) ) ), crescent( 0.036 ), 'gold', grid=9, seg=9 ).build( moon, mirror=False )
	m.parts[ 'body' ][ 'plate' ] += moon.parts[ 'body' ][ 'plate' ]

	# ---- bumpers, wipers, mirrors, aerial
	bumper( m, car, 0.432, tf( 0.432 ), 1.915, 1 )
	bumper( m, car, 0.440, tr( 0.440 ), - 1.690, - 1 )
	for z0, z1, zp in ( ( - 0.56, 0.02, 0.06 ), ( 0.06, 0.62, 0.62 ) ):
		blade, _ = car.on_strip( [ ( tc + 0.050 + 0.025 * ( zp - z ), z ) for z in np.linspace( z0, z1, 4 ) ], 0.010 )
		m.add( 'black', sweep( section_bar( 0.014, 0.009 ), blade, caps=False ) )
		a, _ = car.on_strip( [ ( tc - 0.015, zp ), ( tc + 0.040, 0.5 * ( zp + z0 + 0.25 ) ), ( tc + 0.068, 0.5 * ( z0 + z1 ) ) ], 0.024 )
		m.add( 'black', tube( a, [ 0.011, 0.008, 0.006 ], 5 ) )
	mx = 1.700
	c, _ = car.on_strip( [ ( bn( mx ), 0.735 ) ] )
	c = c[ 0 ]
	m.add( 'chrome', tube( np.array( [ c + ( 0.02, - 0.01, 0 ), c + ( 0.012, 0.045, 0.006 ), c + ( - 0.015, 0.090, 0.010 ), c + ( - 0.022, 0.120, 0.010 ) ] ), [ 0.015, 0.009, 0.008, 0.008 ], 7 ), mirror=True )
	mirror_head( m, c + ( - 0.045, 0.145, 0.012 ), 0.150, 0.088, 0.060, yaw=0.10, shell='chrome', n=14 )
	m.add( 'black', tube( np.array( [ ( - 1.66, 1.02, - 0.60 ), ( - 1.68, 1.06, - 0.60 ), ( - 1.86, 1.62, - 0.60 ) ] ), [ 0.014, 0.005, 0.0022 ], 5, caps=True ) )

	# ---- plates
	uv = at.uv( 0, 0, 256, 128 )
	c, n = car.on_strip( [ ( tf( 0.432 ), 0.0 ), ( tr( 0.716 ), 0.0 ) ], 0.0 )
	m.add( 'plate', plate_part( ( 0.33, 0.165 ), uv, c[ 0 ] + ( 0.076, 0.004, 0 ), ( 1, 0, 0 ) ) )
	m.add( 'plate', plate_part( ( 0.33, 0.165 ), uv, c[ 1 ] - n[ 1 ] * 0.006, n[ 1 ] ) )

	# ---- company name, crest, door sticker
	lettering( m, car, glyphs( '月見交通', 0.122 ), 0.490, 0.654, 'paint2' )
	lettering( m, car, crescent( 0.046 ), - 0.480, 0.654, 'gold' )
	lettering( m, car, crescent( 0.044 ), - 1.225, 1.125, 'gold' )
	P, N = car.on_side( [ ( - 0.560, 0.912 ) ], 0.0016 )
	m.add( 'plate', picture( 0.200, 0.036, at.uv( 0, 180, 150, 27 ), P[ 0 ] * ( 1, 1, - 1 ), N[ 0 ] * ( 1, 1, - 1 ) ) )

	# ---- roof lamp
	x0 = 0.080
	y0 = car.on_strip( [ ( pr.find( 0, x0, 'head', 'tail' ), 0.0 ) ] )[ 0 ][ 0 ][ 1 ]
	taper = lambda V: V * np.stack( [ 1 - 0.9 * np.clip( V[ :, 1 ] + 0.07, 0, 1 ), V[ :, 1 ] * 0 + 1, 1 - 0.42 * np.clip( V[ :, 1 ] + 0.07, 0, 1 ) ], 1 )
	plain = at.uv( 90, 135, 2, 2 )
	V, N, F = rbox( ( 0.165, 0.145, 0.490 ), 0.030, taper )
	m.add( 'lamp_roof', place( ( V, N, F ), ( x0, y0 + 0.090, 0 ) ) + ( np.tile( [ plain[ 0 ], plain[ 1 ] ], ( len( V ), 1 ) ), ) )
	lean = math.degrees( math.atan( 0.9 * 0.0825 ) )
	for s in ( 1, - 1 ):
		m.add( 'lamp_roof', picture( 0.405, 0.100, at.uv( 0, 132, 160, 40 ), ( x0 + s * 0.0785, y0 + 0.090, 0 ), ( s, 0, 0 ), lean ) )
	m.add( 'black', place( rbox( ( 0.190, 0.030, 0.515 ), 0.010 ), ( x0, y0 + 0.010, 0 ) ) )

	# ---- vacancy sign behind the windscreen, kerb side
	c, R = np.array( [ 0.800, 1.075, - 0.330 ] ), rot( ( 0, 0, 1 ), 10 )
	m.add( 'interior', place( rbox( ( 0.040, 0.092, 0.200 ), 0.008 ), c, R ), color=dye( '#101214' ) )
	m.add( 'interior', place( rbox( ( 0.030, 0.060, 0.030 ), 0.008 ), c + ( 0, - 0.065, 0 ) ), color=dye( '#101214' ) )
	m.add( 'lamp_roof:lamp_sign', picture( 0.180, 0.075, at.uv( 164, 132, 88, 40 ), c + R @ ( 0.0212, 0, 0 ), ( 1, 0, 0 ), 10 ) )

	# ---- cabin
	inner = S.outline.intersection( rect( - 1.42, 0.30, 0.98, 1.60 ) ).buffer( - 0.012 )
	L = Drawing( car.s.side, inner, 'interior', grid=0.7, seg=0.5 )
	for d in win:
		L.hole( inset( d, 0.004 ).simplify( 0.004 ) )
	L.build( m, flip=True, offset=0.030, color=dye( '#57544c' ) )
	Drawing( car.s.strip, T.outline.intersection( rect( th - 0.05, 0, tt + 0.05, 0.60 ) ), 'interior', grid=0.7, seg=0.5 ).build( m, flip=True, offset=0.030, color=dye( '#7c7a70' ) )
	m.add( 'interior', place( rbox( ( 2.40, 0.06, 1.50 ), 0.01 ), ( - 0.22, 0.300, 0 ) ), color=dye( '#2a2b2b' ) )
	m.add( 'interior', place( rbox( ( 0.42, 0.24, 1.42 ), 0.05 ), ( 0.850, 0.840, 0 ) ), color=dye( '#25282a' ) )
	m.add( 'interior', place( rbox( ( 0.22, 0.08, 0.36 ), 0.03 ), ( 0.740, 0.970, 0.360 ) ), color=dye( '#202325' ) )
	m.add( 'interior', place( rbox( ( 0.34, 0.012, 1.16 ), 0.004 ), ( - 1.350, 1.004, 0 ) ), color=dye( '#3b3a36' ) )
	for z in ( - 0.36, 0.36 ):
		seat( m, 0.06, z, 0.52, 0.80, 0.56, 12, '#34383d', '#dcd6c6' )
	seat( m, - 0.86, 0, 1.30, 0.80, 0.54, 16, '#34383d', '#dcd6c6' )
	steering( m, np.array( [ 0.500, 0.905, 0.360 ] ), 0.180 )
	driver( m, 0.090, 0.360 )
	m.add( 'interior', place( rbox( ( 0.02, 0.060, 0.21 ), 0.008 ), ( 0.520, 1.340, 0 ) ), color=dye( '#1c1f21' ) )

	# ---- underbody
	m.add( 'gap', place( rbox( ( 4.20, 0.10, 0.98 ), 0.02 ), ( 0, 0.270, 0 ) ) )
	m.add( 'gap', place( rbox( ( 2.10, 0.10, 1.56 ), 0.02 ), ( 0.115, 0.245, 0 ) ) )
	for x in ( 2.03, - 1.97 ):
		m.add( 'gap', place( rbox( ( 0.36, 0.10, 1.36 ), 0.02 ), ( x, 0.265, 0 ) ) )
	m.add( 'chrome', tube( np.array( [ ( - 2.05, 0.215, 0.50 ), ( - 2.345, 0.205, 0.50 ) ] ), 0.022, 8 ) )

	# ---- wheels
	wheel( m, 'wheel', WR, 0.185, 0.196, ( 10, 0.022, 0.032 ), ( 0.120, 0.152 ), 0.080, n=22 )
	wz = 0.728
	W = [ ( 'wheel', 'wheel_FL', ( AF, WR, - wz ), True ), ( 'wheel', 'wheel_FR', ( AF, WR, wz ), False ), ( 'wheel', 'wheel_RL', ( AB, WR, - wz ), True ), ( 'wheel', 'wheel_RR', ( AB, WR, wz ), False ) ]
	log( f'  { m.cull( W ) } hidden triangles removed' )
	m.occlude( W, strength={ 'paint': 0.12, 'paint2': 0.12, 'chrome': 0.10, 'plate': 0.25 }, roof=1.38 )
	return write_car( m, path, at, '#1f6350', '#f2e8ce', wheels=W, lamps=( 6.0, 0.35, 1.5 ), log=log )


def taxi_pictures( at ):

	# green plate of a commercial car, place name and numbers are invented
	ink = '#f1f2ea'
	at.box( 0, 0, 256, 128, '#123f2b', 7 )
	at.box( 3, 3, 250, 122, '#175236', 6 )
	at.text( '月見', 92, 27, 30, ink, 1.0, 0.08 )
	at.text( '500', 166, 27, 28, ink, 0.86, 0.04 )
	at.text( 'あ', 28, 84, 28, ink )
	at.text( '56-78', 148, 82, 56, ink, 0.92, 0.03 )
	for q in ( 40, 216 ):
		at.d.ellipse( [ ( q - 5 ) * at.k, 9 * at.k, ( q + 5 ) * at.k, 19 * at.k ], fill='#93a097' )
	# roof lamp: crest and name on warm acrylic
	at.box( 0, 132, 160, 40, '#ffe2a0' )
	at.moon( 20, 152, 12, '#1d5a46', '#ffe2a0' )
	at.text( '月見交通', 97, 152, 23, '#1d5a46', 0.98, 0.05 )
	# vacancy sign: red diodes
	at.box( 164, 132, 88, 40, '#120201' )
	at.text( '空車', 208, 152, 30, '#ff3a1c', 1.12, 0.10 )
	# rear door sticker
	at.box( 0, 180, 150, 27, '#efe6cf' )
	at.text( '自動ドア', 75, 193.5, 18, '#1d5a46', 1.1, 0.12 )
	at.box( 236, 236, 20, 20, '#ffffff' )
