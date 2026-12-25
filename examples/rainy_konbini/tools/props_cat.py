# The stray cat: one skinned mesh sculpted from a distance field in two poses.
#
#   bind  = sitting, tail straight back (nothing touches, so nothing gets welded)
#   sit   = bind + tail curled around the feet (bones only)
#   loaf  = bones + a corrective morph that snaps the skinned surface onto the field of the loaf pose
#
# Units are metres, the cat faces +Z, +X is the cat's left. Eyes, nose and mouth are not modelled or
# painted here: js/cat.js draws them in the shader from the rest position, so they stay crisp up close.

import math

import numpy as np

from props_lib import *

SIDES = ( ( 'L', 1.0 ), ( 'R', - 1.0 ) )
HEAD_C = np.array( [ 0.0, 0.2120, 0.0240 ] )
HS = 1.20  # head scale; head coordinates below are written in millimetres
EYE_C = np.array( [ 22.5, - 1.0, 33.0 ] )
EYE_AXIS = np.array( [ 0.44, 0.05, 0.90 ] )

JOINT = {
	'root': ( 0, 0, 0 ),
	'hips': ( 0, 0.056, - 0.055 ),
	'spine': ( 0, 0.090, - 0.048 ),
	'chest': ( 0, 0.126, - 0.014 ),
	'neck': ( 0, 0.152, 0.000 ),
	'head': ( 0, 0.175, 0.006 ),
	'jaw': HEAD_C + np.array( [ 0, - 0.012, 0.006 ] ) * HS,
	'ear_L': HEAD_C + np.array( [ 0.029, 0.033, - 0.007 ] ) * HS,
	'arm_L': ( 0.026, 0.122, 0.002 ),
	'fore_L': ( 0.0285, 0.080, 0.008 ),
	'paw_L': ( 0.0185, 0.022, 0.038 ),
	'thigh_L': ( 0.036, 0.072, - 0.054 ),
	'foot_L': ( 0.050, 0.016, - 0.050 ),
}
PARENT = { 'root': None, 'hips': 'root', 'spine': 'hips', 'chest': 'spine', 'neck': 'chest', 'head': 'neck', 'jaw': 'head',
	'ear_L': 'head', 'arm_L': 'chest', 'fore_L': 'arm_L', 'paw_L': 'fore_L', 'thigh_L': 'hips', 'foot_L': 'thigh_L' }
for n in [ 'ear', 'arm', 'fore', 'paw', 'thigh', 'foot' ]:
	JOINT[ n + '_R' ] = np.array( JOINT[ n + '_L' ] ) * [ - 1, 1, 1 ]
	p = PARENT[ n + '_L' ]
	PARENT[ n + '_R' ] = p[ :- 1 ] + 'R' if p.endswith( '_L' ) else p

TAIL_N = 9
TAIL_LEN = 0.285
TAIL_A = np.array( [ 0, 0.030, - 0.094 ] )


def tail_rest( s ):

	return TAIL_A + np.array( [ 0, - 0.013 * smoothstep( 0, 0.4, s ), - TAIL_LEN * s ] )


for i in range( TAIL_N ):
	JOINT[ f'tail_{ i + 1 }' ] = tail_rest( i / TAIL_N )
	PARENT[ f'tail_{ i + 1 }' ] = 'hips' if i == 0 else f'tail_{ i }'
JOINT = { k: np.array( v, float ) for k, v in JOINT.items() }
BONES = list( PARENT )


def tail_radius( s ):

	return 0.0128 - 0.0012 * s + 0.0024 * math.sin( math.pi * min( 1, s * 1.1 ) )


# ------------------------------------------------------------------ poses: bone -> ( world rotation, world position )


def chain_tail( pts ):

	"""Bones follow a smooth ground curve through pts, evenly spaced along its length."""
	pts = np.asarray( pts, float )
	t = np.linspace( 0, len( pts ) - 1, 400 )
	i = np.clip( t.astype( int ), 0, len( pts ) - 2 )
	f = ( t - i )[ :, None ]
	p0 = pts[ np.maximum( i - 1, 0 ) ]
	p1 = pts[ i ]
	p2 = pts[ i + 1 ]
	p3 = pts[ np.minimum( i + 2, len( pts ) - 1 ) ]
	c = 0.5 * ( 2 * p1 + ( p2 - p0 ) * f + ( 2 * p0 - 5 * p1 + 4 * p2 - p3 ) * f ** 2 + ( 3 * p1 - p0 - 3 * p2 + p3 ) * f ** 3 )
	L = np.concatenate( [ [ 0 ], np.cumsum( np.linalg.norm( np.diff( c, axis=0 ), axis=1 ) ) ] )
	seg = TAIL_LEN / TAIL_N
	at = lambda d: np.array( [ np.interp( d, L, c[ :, a ] ) for a in range( 3 ) ] ) + max( 0, d - L[ - 1 ] ) * ( c[ - 1 ] - c[ - 2 ] ) / np.linalg.norm( c[ - 1 ] - c[ - 2 ] )
	out = {}
	for n in range( TAIL_N ):
		a, b = at( seg * n ), at( seg * ( n + 1 ) )
		z = ( a - b ) / np.linalg.norm( a - b )  # bind tail points along -z; keep the bone's up axis up
		x = np.cross( [ 0, 1, 0 ], z )
		x /= np.linalg.norm( x )
		out[ f'tail_{ n + 1 }' ] = ( np.stack( [ x, np.cross( z, x ), z ], 1 ), a )
	return out


def pose_sit():

	P = { b: ( np.eye( 3 ), JOINT[ b ].copy() ) for b in BONES }
	P.update( chain_tail( [ ( 0.000, 0.030, - 0.094 ), ( 0.030, 0.019, - 0.116 ), ( 0.070, 0.0140, - 0.096 ), ( 0.090, 0.0140, - 0.042 ), ( 0.090, 0.0140, 0.016 ), ( 0.066, 0.0140, 0.062 ), ( 0.024, 0.0135, 0.083 ), ( - 0.022, 0.0125, 0.084 ) ] ) )
	return P


def pose_loaf():

	P = {}
	X = ( 1, 0, 0 )
	P[ 'root' ] = ( np.eye( 3 ), np.zeros( 3 ) )
	P[ 'hips' ] = ( rot( X, 16 ), np.array( [ 0, 0.050, - 0.062 ] ) )
	P[ 'spine' ] = ( rot( X, 48 ), np.array( [ 0, 0.070, - 0.028 ] ) )
	P[ 'chest' ] = ( rot( X, 66 ), np.array( [ 0, 0.067, 0.020 ] ) )
	P[ 'neck' ] = ( rot( X, 34 ), np.array( [ 0, 0.082, 0.047 ] ) )
	P[ 'head' ] = ( rot( X, 4 ), np.array( [ 0, 0.096, 0.058 ] ) )
	for b in ( 'jaw', 'ear_L', 'ear_R' ):
		R, p = P[ 'head' ]
		P[ b ] = ( R, R @ ( JOINT[ b ] - JOINT[ 'head' ] ) + p )
	for S, s in SIDES:
		sh = np.array( [ 0.031 * s, 0.054, 0.036 ] )
		el = np.array( [ 0.038 * s, 0.020, 0.012 ] )
		wr = np.array( [ 0.023 * s, 0.0125, 0.068 ] )
		P[ f'arm_{ S }' ] = ( align( JOINT[ f'fore_{ S }' ] - JOINT[ f'arm_{ S }' ], el - sh ), sh )
		P[ f'fore_{ S }' ] = ( align( JOINT[ f'paw_{ S }' ] - JOINT[ f'fore_{ S }' ], wr - el ), el )
		P[ f'paw_{ S }' ] = ( rot( ( 0, 1, 0 ), - 10 * s ), wr )
		P[ f'thigh_{ S }' ] = ( rot( X, 6 ) @ rot( ( 0, 0, 1 ), 4 * s ), np.array( [ 0.038 * s, 0.062, - 0.056 ] ) )
		P[ f'foot_{ S }' ] = ( np.eye( 3 ), np.array( [ 0.051 * s, 0.016, - 0.046 ] ) )
	P.update( chain_tail( [ ( 0.000, 0.030, - 0.100 ), ( 0.032, 0.019, - 0.120 ), ( 0.072, 0.0140, - 0.098 ), ( 0.093, 0.0140, - 0.046 ), ( 0.093, 0.0140, 0.010 ), ( 0.080, 0.0140, 0.060 ), ( 0.048, 0.0135, 0.098 ), ( 0.010, 0.0125, 0.112 ) ] ) )
	return P


def align( a, b ):

	"""Shortest rotation taking direction a to b."""
	a = a / np.linalg.norm( a )
	b = b / np.linalg.norm( b )
	v = np.cross( a, b )
	s = np.linalg.norm( v )
	if s < 1e-8:
		return np.eye( 3 )
	return rot( v / s, math.degrees( math.atan2( s, float( a @ b ) ) ) )


# ------------------------------------------------------------------ sculpt


def head_point( x, y, z ):

	return HEAD_C + np.array( [ x, y, z ] ) * 1e-3 * HS


def sculpt( f, P, loaf=False, tail=True, soft=False ):

	"""Adds the whole cat to field f, every primitive carried by its bone in pose P.
	soft leaves out the small face features: its normals keep the cel shadow on the face calm."""

	def bone( b ):
		R, p = P[ b ]
		f.set_xf( R, p - R @ JOINT[ b ] )
		f.bone = b

	mm = 1e-3 * HS
	hp = head_point

	# ---- torso
	f.layer( 0 )
	bone( 'hips' )
	f.ell( ( 0, 0.055, - 0.056 ), ( 0.053, 0.050, 0.050 ) )
	bone( 'spine' )
	f.ell( ( 0, 0.092, - 0.043 ), ( 0.050, 0.052, 0.045 ), k=0.035 )
	bone( 'chest' )
	f.ell( ( 0, 0.122, - 0.012 ), ( 0.042, 0.044, 0.043 ), k=0.035 )
	f.ell( ( 0, 0.130, 0.014 ), ( 0.032, 0.036, 0.026 ), k=0.02 )
	bone( 'neck' )
	f.cone( ( 0, 0.146, - 0.008 ), ( 0, 0.184, 0.004 ), 0.041, 0.041, k=0.03 )
	bone( 'chest' )
	# chest ruff: broad pointed locks that lie flat and only lift at the tips
	for x, y, z, L, r, lift in ( ( 0, 0.122, 0.0265, 0.036, 0.0140, 0.10 ), ( 0.017, 0.134, 0.0230, 0.033, 0.0130, 0.08 ), ( - 0.017, 0.134, 0.0230, 0.033, 0.0130, 0.08 ) ):
		a = np.array( [ x, y, z ] )
		d = np.array( [ x * 7, - 1.0, lift ] )
		f.cone( a, a + d / np.linalg.norm( d ) * L, r, 0.0016, k=0.008, flat=0.85 )
	if loaf:
		f.set_xf()
		f.bone = 'spine'
		f.ell( ( 0, 0.052, - 0.012 ), ( 0.060, 0.052, 0.090 ), k=0.03 )
		f.ell( ( 0, 0.088, 0.034 ), ( 0.042, 0.034, 0.042 ), k=0.03 )

	# ---- limbs
	for S, s in SIDES:
		f.layer( 0.012 )
		bone( f'thigh_{ S }' )
		f.ell( ( 0.046 * s, 0.056, - 0.038 ), ( 0.024, 0.042, 0.046 ), R=euler( 18, 0, 8 * s ) )
		f.layer( 0.008 )
		bone( f'foot_{ S }' )
		f.cone( ( 0.049 * s, 0.0145, - 0.052 ), ( 0.0515 * s, 0.012, 0.016 ), 0.0125, 0.0110 )
		paw( f, np.array( [ 0.0520 * s, 0.0112, 0.022 ] ) )
		f.layer( 0.016 )
		bone( f'arm_{ S }' )
		f.cone( ( 0.019 * s, 0.128, - 0.008 ), ( 0.0285 * s, 0.084, 0.005 ), 0.024, 0.0178 )
		bone( f'fore_{ S }' )
		f.cone( ( 0.0285 * s, 0.082, 0.008 ), ( 0.0185 * s, 0.022, 0.038 ), 0.0165, 0.0105, k=0.01 )
		bone( f'paw_{ S }' )
		paw( f, np.array( [ 0.0185 * s, 0.0112, 0.046 ] ) )

	# ---- tail
	if tail:
		f.layer( 0.012 )
		for i in range( TAIL_N ):
			bone( f'tail_{ i + 1 }' )
			b = tail_rest( ( i + 1 ) / TAIL_N ) if i + 1 < TAIL_N else tail_rest( 0.975 )
			f.cone( tail_rest( i / TAIL_N ), b, tail_radius( i / TAIL_N ), tail_radius( ( i + 1 ) / TAIL_N ), k=0.006 )

	# ---- head
	f.layer( 0.016 )
	bone( 'head' )
	f.ell( hp( 0, 7, - 7 ), np.array( [ 49, 41, 46 ] ) * mm )
	for S, s in SIDES:
		f.ell( hp( 26 * s, - 10, 6 ), np.array( [ 28, 21, 27 ] ) * mm, k=0.024 )
	f.ell( hp( 0, - 14, 27 ), np.array( [ 25, 16, 19 ] ) * mm, k=0.020 )
	f.ell( hp( 0, 3, 32 ), np.array( [ 13, 20, 13 ] ) * mm, k=0.020 )
	if soft:
		f.ell( hp( 0, - 17, 36 ), np.array( [ 19, 13, 13 ] ) * mm, k=0.020 )
	else:
		for S, s in SIDES:
			f.ell( hp( 8.2 * s, - 16, 40 ), np.array( [ 11, 8.2, 9.5 ] ) * mm, k=0.008 )
		bone( 'jaw' )
		f.ell( hp( 0, - 26, 34 ), np.array( [ 11, 7, 10 ] ) * mm, k=0.008 )
		bone( 'head' )
		f.ell( hp( 0, - 7, 48.0 ), np.array( [ 5.8, 3.8, 4.0 ] ) * mm, k=0.005 )
	for S, s in SIDES:
		m = np.array( [ s, 1, 1 ] )
		ax = EYE_AXIS / np.linalg.norm( EYE_AXIS )
		if not soft:
			f.ell( hp( *( ( EYE_C - ax * 12.6 ) * m ) ), 15.5 * mm, k=0.004 )
		# cheek fluff
		for x, y, z, L, r, up in ( ( 41, - 5, - 3, 15, 11, - 0.42 ), ( 39, - 13, 0, 15, 10.5, - 0.80 ), ( 32, - 20, 2, 13, 10, - 1.35 ) ):
			a = hp( x * s, y, z )
			d = np.array( [ s, up, - 0.30 ] )
			f.cone( a, a + d / np.linalg.norm( d ) * L * mm, r * mm, 1.3 * mm, k=0.012, flat=0.8 )

	# ---- ears
	for S, s in SIDES:
		f.layer( 0.008 )
		bone( f'ear_{ S }' )
		R = euler( 4, 26 * s, - 22 * s )
		o = hp( 27.5 * s, 33, - 7 )
		up = R @ np.array( [ 0, 1, 0 ] )
		fw = R @ np.array( [ 0, 0, 1 ] )
		f.cone( o - up * 8 * mm, o + up * 34 * mm, 22.5 * mm, 5.0 * mm, flat=0.50, side=fw )
		f.ell( o + up * 12 * mm, np.array( [ 16.0, 24, 7.2 ] ) * mm, R=R, k=0.008 )
		f.cone( o - up * 2 * mm + fw * 9.4 * mm, o + up * 32 * mm + fw * 4.3 * mm, 18 * mm, 1.6 * mm, flat=0.60, side=fw, op=SUBTRACT, k=0.004 )
		f.ell( o + up * 12 * mm + fw * 8.6 * mm, np.array( [ 13.6, 19, 6.6 ] ) * mm, R=R, k=0.004, op=SUBTRACT )

	# ---- ground contact
	f.layer( 0.004, INTERSECT )
	f.set_xf()
	f.bone = None
	f.add( PLANE, np.diag( [ 1.0, - 1.0, - 1.0 ] ), ( 0, 0, 0 ), (), 10.0, op=UNION )
	return f


def paw( f, c ):

	f.ell( c, ( 0.0138, 0.0112, 0.0175 ), k=0.008 )
	for a in ( - 1.5, - 0.5, 0.5, 1.5 ):
		f.ell( c + [ a * 0.0066, - 0.0022, 0.0135 - abs( a ) ** 2 * 0.0016 ], ( 0.0048, 0.0078, 0.0068 ), k=0.0022 )


# ------------------------------------------------------------------ rig


def bone_weights( f, V, F, spread=0.0065 ):

	"""Nearest primitive decides the bone, then the weights diffuse over the surface (never through the air)."""
	T = f.table( V )
	W = np.full( ( len( V ), len( BONES ) ), 1.0 )
	for j, b in enumerate( f.bones ):
		if b is None:
			continue
		k = BONES.index( b )
		W[ :, k ] = np.minimum( W[ :, k ], T[ :, j ] )
	hard = np.argmin( W, 1 )
	w = np.zeros_like( W )
	w[ np.arange( len( V ) ), hard ] = 1

	# the jaw drops the chin only; its upper edge runs along the lip line
	h = ( V - HEAD_C ) / ( HS * 1e-3 )
	head, jaw = BONES.index( 'head' ), BONES.index( 'jaw' )
	m = w[ :, head ] + w[ :, jaw ]
	j = smoothstep( - 15.0, - 21.5, h[ :, 1 ] ) * smoothstep( 16, 27, h[ :, 2 ] ) * smoothstep( 21, 14, np.abs( h[ :, 0 ] ) )

	A, deg = neighbours( len( V ), F )
	el = np.linalg.norm( V[ F[ :, 0 ] ] - V[ F[ :, 1 ] ], axis=1 ).mean()
	steps = int( ( spread / el ) ** 2 * 4 )
	for _ in range( steps ):
		w = 0.5 * w + 0.5 * ( A @ w ) / deg[ :, None ]
	t = w[ :, head ] + w[ :, jaw ]
	w[ :, jaw ] = t * j
	w[ :, head ] = t * ( 1 - j )
	return w / w.sum( 1, keepdims=True )


def top4( w ):

	idx = np.argsort( - w, axis=1 )[ :, :4 ]
	val = np.take_along_axis( w, idx, 1 )
	val[ val < 0.012 ] = 0
	val /= val.sum( 1, keepdims=True )
	q = np.floor( val * 255 + 0.5 ).astype( int )
	q[ :, 0 ] += 255 - q.sum( 1 )
	idx = np.where( q > 0, idx, 0 )
	return idx.astype( np.uint8 ), q.astype( np.uint8 )


def skin_matrices( P ):

	M = np.zeros( ( len( BONES ), 3, 4 ) )
	for i, b in enumerate( BONES ):
		R, p = P[ b ]
		M[ i, :, :3 ] = R
		M[ i, :, 3 ] = p - R @ JOINT[ b ]
	return M


def blend( M, idx, q ):

	return np.einsum( 'nk,nkij->nij', q / 255.0, M[ idx ] )


def apply( B, V ):

	return np.einsum( 'nij,nj->ni', B[ :, :, :3 ], V ) + B[ :, :, 3 ]


def fit_to_field( f, V, F, lock, iters=60 ):

	"""Slides skinned vertices onto the target field. lock 1 = keep, hidden vertices stay where they are."""
	A, deg = neighbours( len( V ), F )
	free = ( 1 - lock )[ :, None ]
	for it in range( iters ):
		d = f.eval( V )
		n = f.grad( V )
		vis = smoothstep( - 0.010, - 0.004, d )[ :, None ]
		V = V - n * np.clip( d, - 0.003, 0.003 )[ :, None ] * 0.8 * free * vis
		if it < iters - 8:
			L = ( A @ V ) / deg[ :, None ] - V
			L -= n * np.sum( L * n, 1, keepdims=True ) * vis
			V = V + L * 0.35 * free
	return V


# ------------------------------------------------------------------ paint


def paint( P, N, W, f ):

	"""Fur colour (sRGB) and fur-direction noise at bind-pose points."""
	w = { b: W[ :, i ] for i, b in enumerate( BONES ) }
	head = w[ 'head' ] + w[ 'jaw' ]
	ear = w[ 'ear_L' ] + w[ 'ear_R' ]
	tail = sum( w[ f'tail_{ i + 1 }' ] for i in range( TAIL_N ) )
	fore = w[ 'arm_L' ] + w[ 'arm_R' ] + w[ 'fore_L' ] + w[ 'fore_R' ]
	paws = w[ 'paw_L' ] + w[ 'paw_R' ]
	thigh = w[ 'thigh_L' ] + w[ 'thigh_R' ]
	foot = w[ 'foot_L' ] + w[ 'foot_R' ]
	x, y, z = P.T
	ax = np.abs( x )
	h = ( P - HEAD_C ) / ( HS * 1e-3 )
	hx, hy, hz = h.T
	ahx = np.abs( hx )

	# fur direction
	out = h - np.array( [ 0, - 5, 44 ] )
	out /= np.maximum( np.linalg.norm( out, axis=1, keepdims=True ), 1e-9 )
	D = np.zeros_like( P )
	D += ( head + ear )[ :, None ] * out
	D += ear[ :, None ] * np.array( [ 0, 1.6, 0 ] )
	D += tail[ :, None ] * np.array( [ 0, 0, - 1.0 ] )
	D += ( fore + paws * 0.3 )[ :, None ] * np.array( [ 0, - 1.0, 0 ] )
	D += ( paws * 0.7 + foot )[ :, None ] * np.array( [ 0, 0, 1.0 ] )
	D += np.maximum( 0, 1 - head - ear - tail - fore - paws - foot )[ :, None ] * np.array( [ 0, - 1.0, - 0.25 ] )
	D -= N * np.sum( D * N, 1, keepdims=True )
	D /= np.maximum( np.linalg.norm( D, axis=1, keepdims=True ), 1e-9 )
	stroke = np.zeros( len( P ) )
	for t in np.linspace( - 1, 1, 13 ):
		stroke += value_noise( ( P + D * t * 0.0060 ) / 0.0016, 3 )
	stroke = stroke / 13 - 0.5
	stroke = np.clip( stroke / 0.13, - 1, 1 )
	big = value_noise( P / 0.022, 5 ) - 0.5
	j = stroke * 1.0  # jag in millimetres

	c_base = srgb( '#96897a' )
	c_back = srgb( '#776a5e' )
	c_dark = srgb( '#433a36' )
	c_cream = srgb( '#cfc2b0' )
	c_white = srgb( '#f3efe9' )
	c_pink = srgb( '#d8a097' )

	col = np.tile( c_base, ( len( P ), 1 ) )

	def mix( c, m ):
		nonlocal col
		m = np.clip( m, 0, 1 )[ :, None ]
		col = col * ( 1 - m ) + np.asarray( c ) * m

	def edge( d, soft=0.6 ):
		# d in millimetres, positive inside
		return smoothstep( - soft, soft, d + j )

	# back darker, belly lighter
	body = np.clip( 1 - head - ear - tail - fore - paws - foot - thigh, 0, 1 )
	zc = np.interp( y, [ 0.02, 0.055, 0.090, 0.122, 0.150, 0.19 ], [ - 0.056, - 0.056, - 0.045, - 0.010, - 0.004, 0.008 ] )
	th = np.degrees( np.arctan2( ax, - ( z - zc ) ) )  # 0 = spine, 180 = belly
	mix( c_back, ( body + thigh * 0.6 ) * smoothstep( 95, 20, th ) * 0.9 )
	mix( c_cream, ( body ) * smoothstep( 105, 150, th ) * 0.85 )
	mix( c_cream, ( fore + thigh + foot ) * smoothstep( 0.35, - 0.5, N[ :, 0 ] * np.sign( x ) ) * 0.55 )

	# ---- mackerel stripes on the trunk and haunches
	ph = ( y + ax * 0.22 + 0.10 * np.maximum( 0, z - zc ) ) * 1000 + big * 5
	lam = 21.0
	saw = np.abs( ( ph / lam + 0.18 ) % 1.0 - 0.5 ) * lam  # distance to a stripe centre is lam/2 - saw
	half = 3.7 * smoothstep( 140, 60, th )
	mix( c_dark, edge( half - ( lam / 2 - saw ) ) * ( body + thigh ) * smoothstep( 132, 110, th ) * 0.88 )
	mix( c_dark, edge( 4.2 - ax * 1000 ) * body * smoothstep( 60, 30, th ) * 0.92 )

	# ---- legs
	for yy, hw in ( ( 0.083, 2.6 ), ( 0.066, 2.5 ), ( 0.050, 2.2 ) ):
		d = hw - np.abs( ( y - yy ) * 1000 - 2.5 * np.cos( np.arctan2( x - np.sign( x ) * 0.025, z - 0.015 ) * 1.0 ) )
		mix( c_dark, edge( d ) * fore * smoothstep( - 0.75, - 0.1, N[ :, 0 ] * np.sign( x ) ) * 0.8 )

	# ---- tail rings
	ts = ( TAIL_A[ 2 ] - z ) / TAIL_LEN
	lt = 0.118
	d = ( np.abs( ( ts / lt + 0.35 ) % 1.0 - 0.5 ) - 0.5 ) * lt * TAIL_LEN * 1000 + 6.6
	top = smoothstep( - 0.9, 0.6, N[ :, 1 ] )
	mix( c_back, tail * 0.6 * top )
	mix( c_dark, edge( d - ( 1 - top ) * 2.2 ) * tail * 0.88 )
	mix( c_dark, edge( ( ts - 0.86 ) * TAIL_LEN * 1000 ) * tail )

	# ---- head
	mix( c_back, head * smoothstep( - 5, 28, hy ) * smoothstep( 34, 12, hz ) * 0.65 )
	mix( c_back, head * smoothstep( 0, - 35, hz ) * 0.75 )
	S = 1.0
	brow = smoothstep( 11, 17, hy )
	arc = np.maximum( 0, 20 - hz )
	for cx, hw, y0 in ( ( 9.0, 2.5, 12.5 ), ( 18.5, 2.3, 15.5 ) ):
		cc = cx + arc * 0.05 - 0.10 * np.maximum( 0, 22 - hy )
		t = smoothstep( y0, y0 + 9, hy )
		mix( c_dark, edge( hw * t - np.abs( ahx - cc ) ) * head * smoothstep( y0 - 1, y0 + 2, hy ) * smoothstep( - 48, - 30, hz ) * 0.9 )
	mix( c_dark, edge( 2.6 * smoothstep( 24, 32, hy ) - ahx ) * head * smoothstep( 23, 27, hy ) * 0.9 )
	# cheek stripes
	for z0, y0, slope, hw, zend in ( ( 26, - 3, 0.16, 2.0, - 20 ), ( 20, - 15, 0.20, 1.9, - 8 ) ):
		yy = y0 - ( z0 - hz ) * slope + ( ( z0 - hz ) / 40 ) ** 2 * 4
		t = smoothstep( z0 + 3, z0 - 8, hz ) * smoothstep( zend - 6, zend + 6, hz )
		mix( c_dark, edge( hw * t - np.abs( hy - yy ) ) * head * ( ahx > 24 ) * smoothstep( 0, 0.2, t ) * 0.85 )
	# pale spectacles
	e = eye_plane( h )
	r = np.sqrt( ( e[ :, 0 ] / 1.12 ) ** 2 + ( e[ :, 1 ] * 1.0 ) ** 2 )
	front = smoothstep( 8, 18, hz )
	mix( c_cream, smoothstep( 20.5, 15.0, r + 2.5 * np.abs( e[ :, 0 ] ) / 14 + j * 0.8 ) * front * head * 0.80 )
	# white muzzle, blaze, chin
	muz = 15.5 - np.sqrt( ( hx / 1.42 ) ** 2 + ( ( hy + 18.5 ) * 1.02 ) ** 2 )
	bl = 4.6 - 0.135 * np.maximum( 0, hy + 6 ) - ahx
	wh = np.maximum( edge( muz, 0.8 ) * smoothstep( 8, 14, hz ), edge( np.minimum( bl, 24 - hy ), 0.7 ) * front * smoothstep( - 12, - 8, hy ) )
	mix( c_white, wh * head )
	mix( c_white, head * edge( - 22 - hy + 0.10 * ( hz - 30 ), 1.0 ) * smoothstep( - 14, 0, hz ) )

	# ---- white bib, belly and socks
	bib = 25 - np.abs( x ) * 1000 + 14 * smoothstep( 0.10, 0.17, y ) - 10 * smoothstep( 0.10, 0.06, y )
	bib = np.minimum( bib, ( z - zc ) * 1000 - 10 )
	trunk = np.clip( body + ( fore ) * smoothstep( 0.075, 0.1, y ) + head * smoothstep( 0.19, 0.18, y ), 0, 1 )
	mix( c_white, edge( bib, 1.0 ) * trunk )
	mix( c_white, edge( ( 0.034 - y ) * 1000, 0.9 ) * ( fore + paws ) )
	mix( c_white, edge( ( z + 0.004 ) * 1000, 0.9 ) * foot )

	# ---- ears
	T = f.table( P )
	for S, s in SIDES:
		we = smoothstep( 0.15, 0.5, w[ f'ear_{ S }' ] )
		R = euler( 4, 26 * s, - 22 * s )
		fw = R @ np.array( [ 0, 0, 1 ] )
		q = ( h - np.array( [ 27.5 * s, 33, - 7 ] ) ) @ R
		bowl = np.min( T[ :, [ i for i, r in enumerate( f.rows ) if r[ 1 ] == SUBTRACT and f.bones[ i ] == f'ear_{ S }' ] ], 1 ) * 1000  # inside the carved shapes
		inner = smoothstep( 1.3, 0.4, bowl + 0.25 * stroke ) * smoothstep( 0.0, 0.25, N @ fw ) * smoothstep( 1, 8, q[ :, 1 ] + 1.5 * stroke )
		mix( c_back, w[ f'ear_{ S }' ] * 0.7 )
		mix( c_dark, w[ f'ear_{ S }' ] * smoothstep( 22, 34, q[ :, 1 ] ) * 0.65 )
		mix( c_pink, we * inner )
		# pale hair strokes growing from the inner edge
		hair = smoothstep( 0.0, 0.7, stroke ) * smoothstep( 16, 3, q[ :, 1 ] )
		mix( c_cream, we * inner * hair * 0.85 )

	# soft value variation along the strokes
	col = col * ( 1 + 0.035 * stroke[ :, None ] + 0.05 * big[ :, None ] )

	# contact shading in creases, from the field itself
	ao = np.zeros( len( P ) )
	for hgt, wgt in ( ( 0.004, 0.5 ), ( 0.009, 0.32 ), ( 0.016, 0.18 ) ):
		ao += wgt * np.clip( 1 - f.eval( P + N * hgt ) / hgt, 0, 1 )
	ao = np.clip( ao * 1.15, 0, 1 )
	col *= 1 - ( ao[ :, None ] * np.array( [ 0.42, 0.50, 0.52 ] ) )
	return np.clip( col, 0, 1 ), stroke


def eye_plane( h ):

	"""Coordinates (mm) in the plane of the nearer eye: x towards the outer corner, y up."""
	a = EYE_AXIS / np.linalg.norm( EYE_AXIS )
	r = np.cross( [ 0, 1, 0 ], a )
	r /= np.linalg.norm( r )
	u = np.cross( a, r )
	q = np.stack( [ np.abs( h[ :, 0 ] ), h[ :, 1 ], h[ :, 2 ] ], 1 ) - EYE_C
	return np.stack( [ q @ r, q @ u ], 1 )


# ------------------------------------------------------------------ build


def build( path, tris=7000, tex=512, log=print ):

	bind = Field()
	sculpt( bind, { b: ( np.eye( 3 ), JOINT[ b ] ) for b in BONES } )
	V, F = bind.mesh( ( - 0.11, - 0.004, - 0.40 ), ( 0.11, 0.325, 0.13 ), 0.0013 )
	V, F = largest_part( V, F )
	N = bind.grad( V )
	h = ( V - HEAD_C ) / ( HS * 1e-3 )
	# more triangles for the face, ears and paws, fewer for the trunk and tail
	face = smoothstep( - 34, - 26, h[ :, 1 ] ) * ( 0.45 + 0.55 * smoothstep( - 10, 12, h[ :, 2 ] ) )
	keep = np.maximum( face, 0.5 * smoothstep( 0.028, 0.020, V[ :, 1 ] ) * ( V[ :, 2 ] > - 0.02 ) )
	keep = np.maximum( keep, 0.6 * smoothstep( 0.02, 0.04, V[ :, 2 ] ) )
	V, F = decimate( V, F, tris, keep )
	V, F = largest_part( V, F )
	for _ in range( 3 ):
		V = V - bind.grad( V ) * bind.eval( V )[ :, None ]
	N = bind.grad( V )
	soft = Field()
	sculpt( soft, { b: ( np.eye( 3 ), JOINT[ b ] ) for b in BONES }, soft=True )
	h = ( V - HEAD_C ) / ( HS * 1e-3 )
	calm = 0.85 * smoothstep( 44, 30, np.hypot( h[ :, 0 ], ( h[ :, 1 ] + 8 ) * 1.25 ) ) * smoothstep( 14, 26, h[ :, 2 ] )
	N = N * ( 1 - calm[ :, None ] ) + soft.grad( V ) * calm[ :, None ]
	N /= np.linalg.norm( N, axis=1, keepdims=True )
	genus = 1 - ( len( V ) - len( F ) / 2 ) / 2
	log( f'  bind mesh { len( V ) } verts { len( F ) } tris, genus { genus:.0f}' )

	w = bone_weights( bind, V, F )
	idx, q = top4( w )

	# loaf morph
	loaf = pose_loaf()
	lf = Field()
	sculpt( lf, loaf, True, tail=False )
	B = blend( skin_matrices( loaf ), idx, q )
	V1 = apply( B, V )
	is_tail = sum( w[ :, BONES.index( f'tail_{ i + 1 }' ) ] for i in range( TAIL_N ) )
	lock = np.clip( w[ :, BONES.index( 'head' ) ] + w[ :, BONES.index( 'jaw' ) ] + w[ :, BONES.index( 'ear_L' ) ] + w[ :, BONES.index( 'ear_R' ) ] + is_tail, 0, 1 )
	V2 = fit_to_field( lf, V1, F, smoothstep( 0.2, 0.9, lock ) )
	N2 = lf.grad( V2 )
	Bi = np.linalg.inv( B[ :, :, :3 ] )
	dV = np.einsum( 'nij,nj->ni', Bi, V2 - B[ :, :, 3 ] ) - V
	n1 = np.einsum( 'nij,nj->ni', Bi, N2 )
	n1 /= np.linalg.norm( n1, axis=1, keepdims=True )
	fade = 1 - smoothstep( 0.55, 0.98, lock )
	dV *= fade[ :, None ]
	dN = np.clip( ( n1 - N ) * fade[ :, None ], - 1, 1 )
	log( f'  loaf morph: max { np.abs( dV ).max() * 1000:.1f} mm' )

	lab = chart_labels( V, F, N, w )
	uv, charts = unwrap_charts( V, F, lab, chart_cut, CHART_DENSITY, tex )
	NF, src, uvv = split_corners( F, uv )
	tri, bary = raster_uv( uv, ( tex, tex ) )
	m = tri >= 0
	t, bc = tri[ m ], bary[ m ]
	bc = np.clip( bc, 0, 1 )
	bc /= bc.sum( 1, keepdims=True )
	Pt = np.einsum( 'nk,nkj->nj', bc, V[ F[ t ] ] )
	Pt = Pt - bind.grad( Pt ) * bind.eval( Pt )[ :, None ]
	Nt = bind.grad( Pt )
	Wt = np.einsum( 'nk,nkj->nj', bc, w[ F[ t ] ] )
	col, stroke = paint( Pt, Nt, Wt, bind )
	img = np.zeros( ( tex, tex, 3 ) )
	img[ m ] = col
	st = np.full( ( tex, tex, 1 ), 0.5 )
	st[ m ] = ( stroke * 0.5 + 0.5 )[ :, None ]
	img, _ = dilate( np.concatenate( [ img, st ], - 1 ), m, 12 )
	fill = ~ m & ( img[ ..., 0 ] == 0 )
	img[ fill ] = [ 0.55, 0.48, 0.41, 0.5 ]
	log( f'  { charts } charts, texture fill { m.mean():.2f}, { len( src ) } verts after seams' )

	# ---- glb
	g = GLB()
	g.ext.add( 'KHR_mesh_quantization' )
	webp = encode_image( img[ ..., :3 ], 'WEBP', 86 )
	mat = g.material( 'fur', ( 1, 1, 1 ), 0, 0.8, tex=g.image( webp ) )
	S = 0.4
	i16 = lambda a: np.clip( np.round( a / S * 32767 ), - 32767, 32767 ).astype( np.int16 )
	i8 = lambda a: np.clip( np.round( a * 127 ), - 127, 127 ).astype( np.int8 )
	uvv = uvv.copy()
	uvv[ :, 1 ] = 1 - uvv[ :, 1 ]
	attr = {
		'POSITION': g.accessor( i16( V[ src ] ), True, minmax=True ),
		'NORMAL': g.accessor( i8( N[ src ] ), True ),
		'TEXCOORD_0': g.accessor( np.round( np.clip( uvv, 0, 1 ) * 65535 ).astype( np.uint16 ), True ),
		'JOINTS_0': g.accessor( idx[ src ] ),
		'WEIGHTS_0': g.accessor( q[ src ], True ),
	}
	mp, mn = i16( dV[ src ] ), i8( dN[ src ] )
	rows = np.nonzero( np.any( mp != 0, 1 ) | np.any( mn != 0, 1 ) )[ 0 ]
	target = { 'POSITION': g.sparse( mp, rows, True ), 'NORMAL': g.sparse( mn, rows, True ) }
	mesh = g.mesh( 'cat', [ { 'attributes': attr, 'indices': g.indices( NF, len( src ) ), 'material': mat, 'targets': [ target ] } ], [ 'loaf' ] )

	node = {}
	for b in BONES:
		p = PARENT[ b ]
		node[ b ] = g.node( b, None if p is None else node[ p ], JOINT[ b ] - ( 0 if p is None else JOINT[ p ] ) )
	ibm = np.zeros( ( len( BONES ), 16 ), np.float32 )
	for i, b in enumerate( BONES ):
		m4 = np.eye( 4 ) * S
		m4[ :3, 3 ] = - JOINT[ b ]
		m4[ 3, 3 ] = 1
		ibm[ i ] = m4.T.reshape( - 1 )
	g.j[ 'skins' ] = [ { 'joints': [ node[ b ] for b in BONES ], 'skeleton': node[ 'root' ], 'inverseBindMatrices': g.accessor( ibm, target=None ) } ]
	r = lambda a, n=5: [ round( float( v ), n ) for v in np.ravel( a ) ]
	extras = {
		'restScale': S,
		'head': { 'center': r( HEAD_C ), 'scale': HS * 1e-3, 'eye': r( EYE_C ), 'axis': r( EYE_AXIS / np.linalg.norm( EYE_AXIS ) ) },
		'poses': { 'sit': local_pose( pose_sit() ), 'loaf': local_pose( loaf ) },
	}
	g.node( 'cat', mesh=mesh, skin=0, extras=extras )
	size = g.write( path )
	log( f'  { path }: { size / 1024:.0f} KB, { g.tris } tris, texture { len( webp ) / 1024:.0f} KB' )
	return size, g.tris


# UV charts: face, skull, 2 ear bowls, 2 ear backs, chest + belly, back, 2 forelegs, 2 feet, tail
CHART_DENSITY = [ 1.75, 1.15, 1.35, 1.35, 1.0, 1.0, 1.0, 1.15, 1.1, 1.1, 1.0, 1.0, 1.05 ]


def spine_angle( P ):

	zc = np.interp( P[ :, 1 ], [ 0.02, 0.055, 0.090, 0.122, 0.150, 0.19 ], [ - 0.056, - 0.056, - 0.045, - 0.010, - 0.004, 0.008 ] )
	return np.degrees( np.arctan2( np.abs( P[ :, 0 ] ), - ( P[ :, 2 ] - zc ) ) )


def chart_labels( V, F, N, w ):

	C = V[ F ].mean( 1 )
	n = N[ F ].mean( 1 )
	W = { b: w[ F, i ].mean( 1 ) for i, b in enumerate( BONES ) }
	h = ( C - HEAD_C ) / ( HS * 1e-3 )
	head = W[ 'head' ] + W[ 'jaw' ]
	lab = np.where( spine_angle( C ) > 98, 6, 7 )
	lab[ head > 0.5 ] = 1
	lab[ ( head > 0.5 ) & ( h[ :, 2 ] > - 10 ) ] = 0
	for i, ( S, s ) in enumerate( SIDES ):
		fw = euler( 4, 26 * s, - 22 * s ) @ np.array( [ 0, 0, 1 ] )
		e = W[ f'ear_{ S }' ] > 0.45
		lab[ e ] = 4 + i
		lab[ e & ( n @ fw > 0.12 ) ] = 2 + i
		lab[ W[ f'arm_{ S }' ] * 0.8 + W[ f'fore_{ S }' ] + W[ f'paw_{ S }' ] > 0.5 ] = 8 + i
		lab[ W[ f'foot_{ S }' ] > 0.5 ] = 10 + i
	lab[ sum( W[ f'tail_{ i + 1 }' ] for i in range( TAIL_N ) ) > 0.5 ] = 12
	return clean_labels( F, lab )


def chart_cut( C, lab ):

	"""Opens the tubes: forelegs along the inner back, feet and tail along the underside."""
	side = np.zeros( len( C ), int )
	may = np.zeros( len( C ), bool )
	x, y, z = C.T
	for l, s in ( ( 8, 1 ), ( 9, - 1 ) ):
		t = np.clip( ( 0.128 - y ) / 0.106, 0, 1 )
		ax = x - np.interp( t, [ 0, 0.42, 1 ], [ 0.0190, 0.0285, 0.0185 ] ) * s
		az = z - np.interp( t, [ 0, 0.42, 1 ], [ - 0.008, 0.006, 0.038 ] )
		d = np.array( [ - 0.80 * s, - 0.60 ] )  # towards the cut
		m = lab == l
		side[ m ] = np.sign( az * d[ 0 ] - ax * d[ 1 ] )[ m ]
		may |= m & ( ax * d[ 0 ] + az * d[ 1 ] > 0 )
	for l, x0, y0 in ( ( 10, 0.0510, 0.013 ), ( 11, - 0.0510, 0.013 ), ( 12, 0.0, 0.021 ) ):
		m = lab == l
		side[ m ] = np.sign( x - x0 )[ m ]
		may |= m & ( ( y < y0 ) | ( ( l < 12 ) & ( z < - 0.045 ) ) )
	return side, may


def local_pose( P ):

	"""Per bone [ px, py, pz, qx, qy, qz, qw ] relative to its parent."""
	out = {}
	for b in BONES:
		R, p = P[ b ]
		if PARENT[ b ]:
			R0, p0 = P[ PARENT[ b ] ]
			p = R0.T @ ( p - p0 )
			R = R0.T @ R
		out[ b ] = [ round( float( v ), 5 ) for v in p ] + [ round( float( v ), 5 ) for v in quat_from_matrix( R ) ]
	return out
