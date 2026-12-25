import { lerp, smooth } from './heroine_math.js';

// The shop clerk: the heroine's skeleton, gait, textures and face ( assets/heroine.bin ) with a grown-up face shape, plus
// her own uniform and hair ( assets/clerk.bin, written by tools/heroine/clerk.py ). Both files are joined here, once.

export const SIZE = 1.06; // she is taller
const EYE = [ 0.042, 1.4265 ], IRIS = 0.040, o = [ 0, 0, 0 ];

/** a point of the face at rest: smaller, calmer eyes, a longer and narrower lower face, a smaller head; round: iris and glint keep their shape */
function warp( x, y, z, round, head, scale ) {

	const k = x < 0 ? - 1 : 1; let X = x * k;
	if ( round ) { X = IRIS + ( X - IRIS ) * 0.90; y = EYE[ 1 ] + ( y - EYE[ 1 ] ) * 0.90; } else {

		const f = smooth( 0.015, 0.050, z ), w = f * ( 1 - smooth( 0.85, 2.1, Math.hypot( ( X - EYE[ 0 ] ) / 0.040, ( y - EYE[ 1 ] ) / 0.034 ) ) );
		y = EYE[ 1 ] + ( y - EYE[ 1 ] ) * lerp( 1, 0.84, w ) - 0.055 * ( X - EYE[ 0 ] ) * w; X = EYE[ 0 ] + ( X - EYE[ 0 ] ) * lerp( 1, 0.96, w );
		X *= 1 - 0.035 * smooth( 1.42, 1.375, y ) * smooth( - 0.02, 0.03, z ); y -= 0.0075 * smooth( 1.402, 1.348, y ) * f;

	}

	o[ 0 ] = head[ 0 ] + ( X * k - head[ 0 ] ) * scale; o[ 1 ] = head[ 1 ] + ( y - head[ 1 ] ) * scale; o[ 2 ] = head[ 2 ] + ( z - head[ 2 ] ) * scale;
	return o;

}

/** data for the constructor of the figure, from both files */
export function clerkData( base, own ) {

	const H = base.head, E = own.head, at = n => H.bones.pos[ H.bones.names.indexOf( n ) ], head = at( 'head' ), scale = E.clerk.head, wrist = Math.abs( at( 'handL' )[ 0 ] ), elbow = Math.abs( at( 'lowerArmL' )[ 0 ] );
	// her hands come from the heroine's file: skin beyond the cut of the forearms
	const P = base.array( 'body.p' ), I = base.array( 'body.i' ), M = base.array( 'body.m' ), n0 = E.arrays[ 'body.p' ].n, map = new Map(), hands = [], tris = [];
	const far = i => M[ i ] === 0 && Math.abs( P[ i * 3 ] ) > wrist - E.clerk.cut;
	for ( let t = 0; t < I.length; t += 3 ) if ( far( I[ t ] ) && far( I[ t + 1 ] ) && far( I[ t + 2 ] ) ) for ( let q = 0; q < 3; q ++ ) {

		const i = I[ t + q ]; if ( ! map.has( i ) ) { map.set( i, n0 + hands.length ); hands.push( i ); }
		tris.push( map.get( i ) );

	}

	const body = {}, join = key => {

		const a = own.array( key ), b = base.array( key );
		if ( key === 'body.i' ) { const r = new Uint16Array( a.length + tris.length ); r.set( a ); r.set( tris, a.length ); return r; }
		const c = a.length / n0, r = new a.constructor( ( n0 + hands.length ) * c ); r.set( a );
		hands.forEach( ( i, k ) => { for ( let q = 0; q < c; q ++ ) r[ ( n0 + k ) * c + q ] = b[ i * c + q ]; } );
		return r;

	};

	for ( const k of [ 'i', 'p', 'n', 't', 'j', 'w', 'm', 'c', 'f' ] ) body[ k ] = join( 'body.' + k );
	const p = body.p, bone = Object.fromEntries( H.bones.names.map( ( n, i ) => [ n, i ] ) );
	for ( let i = 0; i < body.m.length; i ++ ) if ( body.m[ i ] === 0 ) {

		const x = p[ i * 3 ], y = p[ i * 3 + 1 ], a = Math.abs( x );
		if ( i >= n0 ) body.f[ i * 3 ] = 255; // no cuffs, no shadow of them
		if ( a < 0.08 && y > 1.30 ) { const w = smooth( 1.300, 1.342, y ), r = warp( x, y, p[ i * 3 + 2 ], false, head, scale ); for ( let q = 0; q < 3; q ++ ) p[ i * 3 + q ] = lerp( p[ i * 3 + q ], r[ q ], w ); } // the neck meets the face
		if ( a > elbow + 0.030 && a < wrist + 0.010 ) {

			// bare forearms: the turn of the hand is spread from the elbow to the wrist ( the wrist helper carries half of it )
			const s = x > 0 ? 'L' : 'R', half = smooth( elbow + 0.020, wrist - 0.020, a ), full = smooth( wrist - 0.018, wrist + 0.012, a ), v = Math.round( 255 * full ), h = Math.round( 255 * half * ( 1 - full ) );
			body.j.set( [ bone[ 'lowerArm' + s ], bone[ 'wrist' + s ], bone[ 'hand' + s ], 0 ], i * 4 ); body.w.set( [ 255 - h - v, h, v, 0 ], i * 4 );

		}

	}

	const face = name => {

		const Q = base.array( name + '.p' ), D = base.array( name + '.mo' ), m = base.array( name + '.m' ), n = Q.length / 3, c = D.length / n / 3, u = H.morphScale / 32767, d = new Float32Array( D.length ), out = new Float32Array( Q.length );
		for ( let i = 0; i < n; i ++ ) {

			const x = Q[ i * 3 ], y = Q[ i * 3 + 1 ], z = Q[ i * 3 + 2 ], round = name === 'over' && m[ i ] < 2;
			out.set( warp( x, y, z, round, head, scale ), i * 3 );
			for ( let k = 0; k < c; k ++ ) { const e = ( i * c + k ) * 3; if ( D[ e ] || D[ e + 1 ] || D[ e + 2 ] ) { warp( x + D[ e ] * u, y + D[ e + 1 ] * u, z + D[ e + 2 ] * u, round, head, scale ); for ( let q = 0; q < 3; q ++ ) d[ e + q ] = ( o[ q ] - out[ i * 3 + q ] ) / u; } }

		}

		return { p: out, mo: d };

	};

	const made = { body, face: face( 'face' ), over: face( 'over' ) };
	return {
		head: { ...H, skirt: null, hair: E.hair, torso: E.torso, count: E.count },
		array: name => { const [ a, k ] = name.split( '.' ); return made[ a ]?.[ k ] ?? ( a === 'hair' ? own : base ).array( name ); },
		images: { ...base.images, ...own.images }, textures: base.textures
	};

}

/** the wrist helpers carry half of the turn of the hands and nothing of their bend */
export function forearms( H ) {

	for ( const s in H.limb ) {

		const f = H.B[ 'lowerArm' + s ], a = H.B[ 'hand' + s ], w = H.B[ 'wrist' + s ], d = H.limb[ s ].fDir, q = w.w.copy( f.w ).conjugate().multiply( a.w );
		const t = Math.atan2( q.x * d.x + q.y * d.y + q.z * d.z, q.w ), r = Math.atan( Math.tan( t ) ) / 2, c = Math.sin( r ); // half angle of the turn, the short way round
		q.set( d.x * c, d.y * c, d.z * c, Math.cos( r ) ).premultiply( f.w ); w.p.copy( a.p );

	}

}

/** glances of somebody who minds a till: at the shop, down at the counter, never up into the rain */
export function glance( L, rnd ) {

	const q = rnd(), a = rnd() - 0.5;
	if ( q < 0.30 ) { L.gy = a * 0.5; L.gp = 0.34; } else if ( q < 0.55 ) { L.gy = a * 1.3; L.gp = 0.02; } else { L.gy = a * 0.3; L.gp = 0.04; }
	L.gNext = 2.2 + 4.2 * rnd();

}
