import * as THREE from 'three';
import { TAU, clamp, lerp, smooth } from './heroine_math.js';

// One-shot and held actions. An action writes targets into the overlay O for its current weight w; the heroine blends
// them over locomotion. Positions are in root space ( her left is +X, she faces +Z ).

const V = ( x = 0, y = 0, z = 0 ) => new THREE.Vector3( x, y, z );
const _x = V(), _y = V(), _z = V(), _t = V(), _u = V(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4();
const side = s => s === 'L' ? 1 : - 1, other = s => s === 'L' ? 'R' : 'L';

/** hand rotation from the direction of the fingers and the direction the palm faces */
export function handQ( q, k, f, n ) {

	_y.copy( n ).negate(); _x.copy( f ).multiplyScalar( k ).normalize();
	_y.addScaledVector( _x, - _y.dot( _x ) ).normalize(); _z.crossVectors( _x, _y );
	return q.setFromRotationMatrix( _m.makeBasis( _x, _y, _z ) );

}

function arm( O, s, w, p, f, n, pole, qw = 1 ) {

	const A = O.arm[ s ]; handQ( _q, side( s ), f, n );
	if ( A.w < 0.001 ) { A.p.copy( p ); A.q.copy( _q ); A.pole.copy( pole ); A.w = w; A.qw = qw; return; }
	A.p.lerp( p, w ); A.q.slerp( _q, w ); A.pole.lerp( pole, w ); A.qw = lerp( A.qw, qw, w ); A.w = 1 - ( 1 - A.w ) * ( 1 - w );

}
function hand( O, s, name, w ) { O.hand[ s ] = name; O.hw[ s ] = w; }
function gaze( O, p, w ) { if ( O.lookW < 0.001 ) O.look.copy( p ); else O.look.lerp( p, w ); O.lookW = 1 - ( 1 - O.lookW ) * ( 1 - w ); }
function mood( O, name, w ) { if ( w > O.exprW ) { O.expr = name; O.exprW = w; } }

/** bend, turn and squat so that a hand can get to t */
function assist( H, O, s, t, w, A ) {

	const S = H.B[ 'upperArm' + s ].p, dx = t.x - S.x, dz = t.z - S.z, k = side( s ), c = O.crouch, dt = clamp( A.t - ( A.at ?? A.t ), 0, 0.05 ); A.at = A.t;
	const turn = clamp( Math.atan2( t.x - k * 0.06, Math.max( 0.12, t.z ) ), - 1.1, 1.1 ), far = Math.max( 0, Math.hypot( dx, dz ) - 0.36 ), low = Math.max( 0, 0.98 - t.y );
	// lean on until the arm is long enough
	const miss = S.distanceTo( t ) - H.B[ 'lowerArm' + s ].off.length() - H.B[ 'hand' + s ].off.length() - 0.115;
	const e = A.ext = clamp( ( A.ext || 0 ) + clamp( miss, - 0.1, 0.3 ) * 7 * dt, 0, 0.55 );
	const p = clamp( far * 1.25 + low * lerp( 0.75, 0.35, c ), 0, 0.85 ) + e * lerp( 0.9, 1.3, c );
	O.pitch += p * ( 1 + 0.15 * c ) * w; O.hipPitch += p * ( 0.55 - 0.65 * Math.max( c, smooth( 0.85, 0.35, t.y ) ) ) * w; O.hipZ += ( e * 0.35 * c - p * 0.11 * ( 1 - c ) * smooth( 0.2, 0.8, t.y ) ) * w; O.headPitch += p * ( 0.25 - 0.75 * c ) * w; O.yaw += ( clamp( turn * 0.45 - k * 0.10, - 0.6, 0.6 ) - k * e * 0.9 ) * w;
	O.drop += ( clamp( ( 0.62 - t.y ) * 0.55, 0, 0.24 ) + 0.62 * e * smooth( 0.9, 0.5, t.y ) ) * w * ( 1 - c ); O.noSwing = Math.max( O.noSwing, w );

}

const free = ( H, s ) => ! ( s === 'R' && H._has ) && ! ( s === 'L' && H._bagW > 0.5 );

export const PET = { back: 0.074, up: 0.017, dip: 0.17, roll: 0.12 }; // the wrist from the crown, how far the fingers point down, how far the palm turns in

export const ACTIONS = {

	reach: { in: 0.52, hold: 0.30, out: 0.50, pose( H, O, w, A ) {

		const s = A.opts.hand, k = side( s ), t = local( H, A.opts.target, V( k * 0.12, 1.05, 0.5 ), A );
		assist( H, O, s, t, w, A );
		_u.copy( t ).sub( H.B[ 'upperArm' + s ].p ); _u.y *= 0.6; _u.normalize();
		const low = smooth( 0.9, 0.4, t.y ), p = V().copy( t ).addScaledVector( _u, - 0.098 ); p.y += 0.012 + 0.05 * Math.sin( Math.PI * w ) * ( A.out ? 1 : 0.6 );
		arm( O, s, w, p, _u.clone(), V( - k * 0.62 * ( 1 - low ), - 0.75, 0.05 ), V( k * 0.45, - 0.85, - 0.2 ) );
		hand( O, s, A.t > 0.46 ? 'grab' : 'open', A.t > 0.46 && ! A.out ? smooth( 0.44, 0.66, A.t ) : w ); gaze( O, t, w * 0.9 );

	} },

	/**
	 * something off a shelf: her fingers close round it, it comes along to her chest, she has a look at it and puts it away.
	 * item: an object of the scene, from then on in her hand; grip: how far above its foot she holds it, or 'rim' for something flat; upright: 1 = a bottle, taken from the side
	 */
	take: { in: 0.52, hold: 1.55, out: 0.42, pose( H, O, w, A ) {

		const s = A.opts.hand, k = side( s ), t = local( H, A.opts.target, V( k * 0.12, 1.05, 0.5 ), A ), c = H.B.upperChest.p, low = smooth( 0.9, 0.4, t.y ), e = smooth( 0.76, 1.26 + 0.34 * low, A.t ), up = A.opts.upright || 0, u0 = up * ( 1 - low ); // from a low shelf she takes longer to come up
		if ( A.t > 0.6 && A.opts.item ) { H.hold( A.opts.item, s, A ); A.opts.item = null; }
		if ( e < 1 ) assist( H, O, s, t, w * ( 1 - e ), A );
		_u.copy( t ).sub( H.B[ 'upperArm' + s ].p ); _u.y *= 0.6; _u.normalize();
		const p = V().copy( t ).addScaledVector( _u, - 0.098 ), f = _u.clone(), n = V( - k * lerp( 0.62 * ( 1 - low ), 0.96, u0 ), lerp( - 0.75, - 0.2, u0 ), 0.05 );
		p.y += 0.012 + 0.05 * Math.sin( Math.PI * e ); p.addScaledVector( n, - 0.03 );
		p.lerp( V( c.x + k * 0.10, c.y - 0.16, c.z + 0.235 ), e ); f.lerp( V( - k * 0.62, 0.12, 0.78 ), e ).normalize(); n.lerp( V( - k * lerp( 0.62, 0.96, up ), lerp( - 0.75, - 0.2, up ), - 0.25 ), e );
		arm( O, s, w, p, f, n, V( k * lerp( 0.45, 0.6, e ), - 0.85, - 0.2 ) );
		hand( O, s, A.t > 0.46 ? 'grab' : 'open', A.t > 0.46 && ! A.out ? smooth( 0.44, 0.66, A.t ) : w );
		gaze( O, e < 0.5 ? t : V( p.x + f.x * 0.1, p.y - 0.02, p.z + f.z * 0.1 ), w * 0.9 ); mood( O, 'smile', 0.6 * w * smooth( 1.1, 1.5, A.t ) );

	} },

	/** a flat hand on a small round head: the palm on the crown, the fingers along it, slow strokes. follow( v ): where the crown is now */
	pet: { in: 0.66, hold: 3.6, out: 0.55, pose( H, O, w, A ) {

		const s = A.opts.hand, k = side( s ), t = local( H, A.opts.follow ? A.opts.follow( A._f || ( A._f = V() ) ) : A.opts.target, V( k * 0.05, 0.3, 0.5 ), A );
		assist( H, O, s, t, w, A );
		_u.copy( t ).sub( H.B[ 'upperArm' + s ].p ).setY( 0 ).normalize();
		const go = Math.sin( ( A.t - 0.8 ) * 2.7 ) * smooth( 0.8, 1.3, A.t ) * w, p = V().copy( t ).addScaledVector( _u, - PET.back + 0.013 * go );
		p.y += PET.up - 0.004 * go + 0.06 * ( 1 - w );
		arm( O, s, w, p, V( _u.x, - PET.dip - 0.12 * go, _u.z ).normalize(), V( - k * PET.roll, - 1, 0 ), V( k * 0.55, - 0.6, - 0.35 ) );
		hand( O, s, 'pet', w ); gaze( O, t, w * 0.9 );

	} },

	tap: { in: 0.36, hold: 0.20, out: 0.36, pose( H, O, w, A ) {

		const s = A.opts.hand, k = side( s ), t = local( H, A.opts.target, H.clerk ? V( k * 0.03, 1.07, 0.56 ) : V( k * 0.05, 1.08, 0.42 ), A );
		assist( H, O, s, t, w * 0.8, A );
		_u.copy( t ).sub( H.B[ 'upperArm' + s ].p ); _u.y *= 0.45; _u.normalize();
		const press = Math.sin( Math.PI * smooth( 0.32, 0.56, A.t ) ), p = V().copy( t ).addScaledVector( _u, - 0.152 - 0.030 * ( 1 - press ) );
		arm( O, s, w, p, _u.clone(), V( - k * 0.25, - 0.95, 0.1 ), V( k * 0.5, - 0.8, - 0.2 ) ); hand( O, s, 'point', w ); gaze( O, t, w * 0.9 );

	} },

	offer: { in: 0.48, hold: 0.95, out: 0.50, pose( H, O, w, A ) {

		const t = local( H, A.opts.target, V( 0, 1.03, 0.40 ), A );
		O.pitch += 0.16 * w; O.hipPitch += 0.08 * w; O.hipZ -= 0.02 * w; O.noSwing = Math.max( O.noSwing, w );
		for ( const s of [ 'L', 'R' ] ) if ( free( H, s ) || s === A.opts.hand && ! ( s === 'R' && H._has ) ) { const k = side( s ), p = V( t.x + k * 0.075, t.y - 0.02, t.z - 0.10 ); arm( O, s, w, p, V( - k * 0.30, 0.10, 1 ), V( - k * 0.35, 0.92, 0 ), V( k * 0.55, - 0.8, - 0.2 ) ); hand( O, s, 'cup', w ); }
		mood( O, 'smile', w ); gaze( O, V( t.x, 1.38, t.z + 0.9 ), w * 0.7 );

	} },

	bow: { in: 0.52, hold: 0.42, out: 0.62, pose( H, O, w, A ) {

		const a = A.opts.deep ? 1.5 : 1;
		O.pitch += 0.50 * a * w; O.hipPitch += 0.30 * a * w; O.hipZ -= 0.065 * a * w; O.headPitch += 0.42 * a * w; O.noSwing = Math.max( O.noSwing, w );
		const c = H.B.hips.p;
		for ( const s of [ 'L', 'R' ] ) if ( free( H, s ) ) { const k = side( s ); arm( O, s, w, H.clerk ? V( k * 0.066, c.y + 0.020 - 0.02 * w, 0.196 + 0.045 * w - k * 0.013 ) : V( k * 0.052, c.y - 0.030 - 0.05 * w, 0.215 + 0.10 * a * w ), V( - k * 0.55, - 0.80, 0.18 ), V( - k * 0.15, - 0.1, - 1 ), H.clerk ? V( k, - 0.10, - 0.15 ) : V( k * 0.9, - 0.3, - 0.35 ) ); hand( O, s, 'relax', w ); }
		if ( w > 0.7 ) mood( O, 'closed', ( w - 0.7 ) * ( H.clerk ? 3.33 : 1.6 ) );

	} },

	wave: { in: 0.38, hold: 1.55, out: 0.42, pose( H, O, w, A ) {

		const s = A.opts.hand, k = side( s ), o = Math.sin( ( A.t - 0.2 ) * TAU * 1.9 ) * w, c = H.B.upperChest.p;
		arm( O, s, w, V( c.x + k * 0.215 + o * 0.022, c.y + 0.165, c.z + 0.125 ), V( k * 0.12 + o * 0.42, 1, - 0.05 ), V( - k * 0.12, 0, 1 ), V( k * 0.75, - 0.65, - 0.1 ) ); hand( O, s, 'open', w );
		O.roll += - k * 0.035 * w; O.headRoll += k * 0.07 * w; mood( O, 'happy', w * 0.95 );

	} },

	phone: { in: 0.55, hold: Infinity, out: 0.45, pose( H, O, w, A ) {

		const s = A.opts.hand, k = side( s ), c = H.B.upperChest.p, h = H.B.head.p, p = V( c.x + k * 0.085, c.y - 0.075, c.z + 0.205 );
		const f = V( - k * 0.30, 0.70, 0.62 ).normalize(), eye = V( h.x, h.y + 0.07, h.z + 0.06 ), ph = V().copy( p ).addScaledVector( f, 0.09 );
		arm( O, s, w, p, f, eye.sub( ph ), V( k * 0.35, - 0.95, - 0.1 ) ); hand( O, s, 'phone', w );
		O.headPitch += 0.10 * w; O.pitch += 0.03 * w; O.noSwing = Math.max( O.noSwing, 0.6 * w ); O.phone = w; O.phoneHand = s; gaze( O, ph, w );

	} },

	crouch: { in: 0.62, hold: Infinity, out: 0.58, pose( H, O, w ) {

		w *= 1 - smooth( 0.9, 2.6, H.st.v ); // not at a run
		O.crouch = Math.max( O.crouch, w ); O.drop += 0.455 * w; O.hipZ -= 0.025 * w; O.hipX += 0.004 * w; O.hipPitch -= 0.10 * w; O.pitch += 0.40 * w; O.headPitch += 0.10 * w; O.noSwing = Math.max( O.noSwing, w );
		for ( const s of [ 'L', 'R' ] ) if ( free( H, s ) ) { const k = side( s ), n = H.B[ 'lowerLeg' + s ].p; arm( O, s, w * smooth( 0.35, 1, w ), V( n.x - k * 0.005, n.y + 0.098, n.z - 0.085 ), V( - k * 0.35, - 0.46, 0.9 ), V( 0, - 1, - 0.2 ), V( k * 0.95, - 0.35, - 0.3 ) ); hand( O, s, 'relax', w ); }

	} },

	// in the crouch: something small in her hand, above the knee
	show: { in: 0.45, hold: Infinity, out: 0.30, pose( H, O, w, A ) {

		const s = A.opts.hand, k = side( s ), n = H.B[ 'lowerLeg' + s ].p, p = V( n.x - k * 0.055, n.y + 0.205, n.z - 0.015 );
		arm( O, s, w, p, V( - k * 0.42, - 0.22, 1 ), V( - k * 0.10, - 1, - 0.20 ), V( k * 0.9, - 0.5, - 0.2 ) ); hand( O, s, 'grab', w );
		gaze( O, V( p.x, p.y - 0.03, p.z + 0.12 ), w * 0.75 );

	} },

	// a small idle moment: feel the rain with the free hand, or stretch when the umbrella is down
	stretch: { in: 0.75, hold: 1.9, out: 0.75, pose( H, O, w, A ) {

		const c = H.B.upperChest.p;
		if ( H._has && H.uo > 0.5 ) {

			const s = 'L', p = V( c.x + 0.285, c.y - 0.075 + 0.012 * Math.sin( A.t * 3 ), c.z + 0.285 );
			arm( O, s, w, p, V( 0.42, 0.10, 0.9 ), V( - 0.1, 1, - 0.1 ), V( 0.55, - 0.85, - 0.1 ) ); hand( O, s, 'cup', w );
			const up = smooth( 1.35, 1.9, A.t ); gaze( O, V( lerp( p.x + 0.1, 0.55, up ), lerp( p.y, 2.4, up ), lerp( p.z + 0.1, 1.5, up ) ), w * 0.95 ); O.yaw += 0.12 * w; mood( O, 'smile', w );

		} else {

			for ( const s of [ 'L', 'R' ] ) if ( free( H, s ) ) { const k = side( s ); arm( O, s, w, V( c.x + k * 0.045, c.y + 0.455, c.z - 0.015 ), V( - k * 0.8, 0.5, 0 ), V( 0, 1, 0.1 ), V( k * 0.9, 0.1, 0.25 ) ); hand( O, s, 'open', w ); }
			O.pitch -= 0.13 * w; O.hipPitch -= 0.05 * w; O.headPitch -= 0.20 * w; O.roll += 0.05 * Math.sin( A.t * 2.2 ) * w; if ( w > 0.4 ) mood( O, 'closed', w );

		}

	} },

	nod: { in: 0.16, hold: 0.06, out: 0.24, pose( H, O, w ) { O.headPitch += 0.24 * w; O.pitch += 0.03 * w; } }

};

/** how the clerk waits: hands folded low in front, the right one over the left */
export function folded( H, O ) {

	const c = H.B.hips.p; O.noSwing = 1;
	for ( const s of [ 'L', 'R' ] ) {

		const k = side( s );
		arm( O, s, 1, V( c.x + k * 0.076, c.y + 0.046, c.z + ( k > 0 ? 0.146 : 0.172 ) ), V( - k * 0.80, - 0.56, 0.20 ), V( - k * 0.12, - 0.22, - 1 ), V( k * 0.85, - 0.35, - 0.42 ) ); hand( O, s, 'relax', 1 );

	}

}

function local( H, t, fallback, A ) {

	if ( ! t ) return fallback;
	const r = H._root || { x: 0, y: 0, z: 0, cy: 1, sy: 0 }; H._toLocal( t.x, t.z, _t ); _t.y = ( t.y - r.y ) / H.size;
	return ( A._l || ( A._l = V() ) ).copy( _t );

}

// curl per joint ( thumb unused ), spread, thumb rotations [ palmwards, towards the fingers, roll ]
const N = [ 0, 0, 0 ];
export const HANDS = {
	grip: { x: 0.068, y: - 0.0235, z: 0.004, r: 0.0125 },
	fist: { curl: 'grip', spread: 0, thumb: [ [ 34, 12, 0 ], [ 14, 26, 0 ], [ 6, 34, 0 ] ] },
	relax: { curl: [ N, [ 14, 20, 12 ], [ 19, 24, 14 ], [ 23, 28, 16 ], [ 25, 30, 18 ] ], spread: 1.5, thumb: [ [ 20, 14, 0 ], [ 6, 8, 0 ], [ 2, 10, 0 ] ] },
	hook: { curl: [ N, [ 58, 82, 48 ], [ 62, 84, 50 ], [ 64, 86, 50 ], [ 64, 86, 50 ] ], spread: 0, thumb: [ [ 34, 18, 0 ], [ 12, 26, 0 ], [ 4, 26, 0 ] ] },
	open: { curl: [ N, [ 4, 8, 5 ], [ 5, 9, 5 ], [ 7, 10, 6 ], [ 8, 12, 7 ] ], spread: 5, thumb: [ [ 10, - 4, 0 ], [ 2, 4, 0 ], [ 0, 6, 0 ] ] },
	grab: { curl: [ N, [ 34, 40, 24 ], [ 38, 42, 26 ], [ 42, 44, 26 ], [ 44, 46, 28 ] ], spread: 1, thumb: [ [ 40, 12, 0 ], [ 10, 16, 0 ], [ 4, 18, 0 ] ] },
	pet: { curl: [ N, [ 8, 20, 15 ], [ 9, 22, 16 ], [ 12, 24, 17 ], [ 16, 27, 18 ] ], spread: 2.5, thumb: [ [ 20, 0, 0 ], [ 6, 8, 0 ], [ 2, 10, 0 ] ] },
	point: { curl: [ N, [ 3, 5, 3 ], [ 66, 92, 52 ], [ 70, 94, 54 ], [ 70, 94, 54 ] ], spread: 0, thumb: [ [ 36, 20, 0 ], [ 14, 28, 0 ], [ 4, 26, 0 ] ] },
	cup: { curl: [ N, [ 12, 16, 10 ], [ 14, 18, 11 ], [ 17, 20, 12 ], [ 20, 22, 13 ] ], spread: 1.5, thumb: [ [ 14, 4, 0 ], [ 4, 8, 0 ], [ 0, 8, 0 ] ] },
	phone: { curl: [ N, [ 26, 34, 24 ], [ 30, 38, 26 ], [ 34, 42, 28 ], [ 38, 44, 30 ] ], spread: 1, thumb: [ [ 26, 22, 0 ], [ 8, 14, 0 ], [ 2, 16, 0 ] ] }
};
