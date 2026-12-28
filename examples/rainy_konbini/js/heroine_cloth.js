import { mulberry } from './heroine_math.js';

// Hair locks and the pleated skirt: chains of particles in a frame that travels with her (world axes, origin at her
// feet), so running speed only appears as wind and as inertia. All state is in flat arrays, nothing is allocated per step.

const BACK = 0, INNER = 1, SIDE = 2, BANG = 3, STRAY = 4, WISP = 5, BOB = 8, FRINGE = 9;
// Every lock is a "follow the leader" chain (Mueller et al. 2012): one pass from root to tip keeps the length exactly, and
// each particle gets the pull of the one below it back as velocity, which gives a heavy, calm swing without iterations.
//   hang: 1 = its shape follows her heading, 0 = her head; grav: weight; shape: stiffness of its own shape; damp / drag:
//   friction against the neighbour above / against the head; air: wind drag
const KIND = {
	[ BACK ]: { hang: 1.0, grav: 1.0, shape: 0.30, damp: 1.5, drag: 2.6, air: 1.0 },
	[ INNER ]: { hang: 0.95, grav: 1.0, shape: 0.40, damp: 1.5, drag: 3.2, air: 0.85 },
	[ SIDE ]: { hang: 0.60, grav: 0.8, shape: 1.5, damp: 3.0, drag: 4.0, air: 0.85 },
	[ BANG ]: { hang: 0.10, grav: 0, shape: 9.0, damp: 9.0, drag: 0, air: 0.55 },
	[ STRAY ]: { hang: 0.15, grav: 0, shape: 7.0, damp: 8.0, drag: 0, air: 0.5 },
	[ WISP ]: { hang: 1.0, grav: 1.0, shape: 0.25, damp: 1.5, drag: 2.2, air: 1.15 },
	[ BOB ]: { hang: 0.45, grav: 0.15, shape: 3.2, damp: 4.0, drag: 4.0, air: 0.5 }, // the clerk: short, cut to shape
	[ FRINGE ]: { hang: 0.10, grav: 0, shape: 9.0, damp: 9.0, drag: 0, air: 0.55 }
};

function rotv( q, o, x, y, z, out, i ) {

	const qx = q[ o ], qy = q[ o + 1 ], qz = q[ o + 2 ], qw = q[ o + 3 ];
	const tx = 2 * ( qy * z - qz * y ), ty = 2 * ( qz * x - qx * z ), tz = 2 * ( qx * y - qy * x );
	out[ i ] = x + qw * tx + qy * tz - qz * ty;
	out[ i + 1 ] = y + qw * ty + qz * tx - qx * tz;
	out[ i + 2 ] = z + qw * tz + qx * ty - qy * tx;

}

/** rigid transform matrix (column major, 16 floats) that turns rest position r into position p with rotation q */
export function writeBone( M, b, q, o, px, py, pz, rx, ry, rz ) {

	const x = q[ o ], y = q[ o + 1 ], z = q[ o + 2 ], w = q[ o + 3 ], m = b * 16;
	const a = 1 - 2 * ( y * y + z * z ), d = 2 * ( x * y - z * w ), g = 2 * ( x * z + y * w );
	const e = 2 * ( x * y + z * w ), f = 1 - 2 * ( x * x + z * z ), h = 2 * ( y * z - x * w );
	const i = 2 * ( x * z - y * w ), j = 2 * ( y * z + x * w ), k = 1 - 2 * ( x * x + y * y );
	M[ m ] = a; M[ m + 1 ] = e; M[ m + 2 ] = i; M[ m + 3 ] = 0;
	M[ m + 4 ] = d; M[ m + 5 ] = f; M[ m + 6 ] = j; M[ m + 7 ] = 0;
	M[ m + 8 ] = g; M[ m + 9 ] = h; M[ m + 10 ] = k; M[ m + 11 ] = 0;
	M[ m + 12 ] = px - ( a * rx + d * ry + g * rz ); M[ m + 13 ] = py - ( e * rx + f * ry + h * rz ); M[ m + 14 ] = pz - ( i * rx + j * ry + k * rz ); M[ m + 15 ] = 1;

}

/** torso, arms and head as seen by the hair; filled by the heroine every step (positions relative to her feet, world axes) */
export class Body {

	constructor( torso ) {

		this.torso = torso; // rows [ y, half width, back, front ] of the cardigan at rest
		this.frames = [ { q: new Float64Array( 4 ), p: new Float64Array( 3 ), r: [ 0, 0, 0 ] }, { q: new Float64Array( 4 ), p: new Float64Array( 3 ), r: [ 0, 0, 0 ] } ]; // upper chest, spine
		this.caps = []; // { a, b, ra, rb } capsules: arms, neck
		this.head = { q: new Float64Array( 4 ), p: new Float64Array( 3 ), r: [ 0, 0, 0 ] };
		this.legs = [ { a: new Float64Array( 3 ), b: new Float64Array( 3 ) }, { a: new Float64Array( 3 ), b: new Float64Array( 3 ) } ];

	}

	row( y, k ) {

		const t = this.torso; let i = 1;
		while ( i < t.length - 1 && t[ i ][ 0 ] < y ) i ++;
		const a = t[ i - 1 ], b = t[ i ], f = Math.min( 1, Math.max( 0, ( y - a[ 0 ] ) / ( b[ 0 ] - a[ 0 ] ) ) );
		return a[ k ] + ( b[ k ] - a[ k ] ) * f;

	}

}

// Hair falls in a few broad locks of uneven width, not in a comb of equal strands: neighbouring back strands lean together
// towards their ends (done once on the rest shape P). Returns per vertex ( tone of its lock, place across it: -1 … 1 ).
const TOGETHER = [ 2, 3, 2, 3, 1 ], RINGS = 14;

export function gatherHair( P, index, kind, along, free ) {

	const n = P.length / 3, out = new Float32Array( n * 2 ), rnd = mulberry( 12 ), up = new Int32Array( n ).map( ( _, i ) => i );
	const find = i => { while ( up[ i ] !== i ) i = up[ i ] = up[ up[ i ] ]; return i; };
	const smooth = ( a, b, x ) => { x = Math.min( 1, Math.max( 0, ( x - a ) / ( b - a ) ) ); return x * x * ( 3 - 2 * x ); };
	for ( let i = 0; i < index.length; i += 3 ) { const a = find( index[ i ] ); up[ find( index[ i + 1 ] ) ] = a; up[ find( index[ i + 2 ] ) ] = a; }
	// every strand is one connected piece: its centre line and half width as angles around the head, 0 = straight behind her
	const angle = i => Math.atan2( P[ i * 3 ], 0.015 - P[ i * 3 + 2 ] ), turn = a => a - Math.round( a / ( 2 * Math.PI ) ) * 2 * Math.PI, strands = new Map();
	for ( let i = 0; i < n; i ++ ) { const r = find( i ); if ( ! strands.has( r ) ) strands.set( r, { k: kind( i ), of: [], tone: rnd(), mid: [], half: [] } ); strands.get( r ).of.push( i ); }
	const ring = i => Math.min( RINGS - 1, Math.floor( along( i ) * RINGS ) );
	for ( const s of strands.values() ) {

		const X = new Float64Array( RINGS ), Z = new Float64Array( RINGS ), C = new Float64Array( RINGS );
		for ( const i of s.of ) { const b = ring( i ); X[ b ] += P[ i * 3 ]; Z[ b ] += P[ i * 3 + 2 ] - 0.015; C[ b ] ++; }
		for ( let b = 0; b < RINGS; b ++ ) s.mid[ b ] = C[ b ] ? Math.atan2( X[ b ], - Z[ b ] ) : null;
		s.half = s.mid.map( () => 0.06 );
		for ( const i of s.of ) { const b = ring( i ); s.half[ b ] = Math.max( s.half[ b ], Math.abs( turn( angle( i ) - s.mid[ b ] ) ) ); }
		for ( let b = 1; b < RINGS; b ++ ) if ( s.mid[ b ] === null ) { s.mid[ b ] = s.mid[ b - 1 ]; s.half[ b ] = s.half[ b - 1 ]; }
		for ( let b = RINGS - 2; b >= 0; b -- ) if ( s.mid[ b ] === null ) { s.mid[ b ] = s.mid[ b + 1 ]; s.half[ b ] = s.half[ b + 1 ]; }

	}

	const at = ( q, a, t ) => { const f = Math.min( RINGS - 1.001, Math.max( 0, t * RINGS - 0.5 ) ), j = Math.floor( f ), A = q[ a ][ j ], B = q[ a ][ j + 1 ]; return A + ( a === 'mid' ? turn( B - A ) : B - A ) * ( f - j ); };
	const outer = [ ...strands.values() ].filter( s => s.k === BACK ).sort( ( a, b ) => at( b, 'mid', 0.8 ) - at( a, 'mid', 0.8 ) ), groups = [];
	for ( let i = 0, g = 0; i < outer.length; g ++ ) {

		const of = outer.slice( i, i += TOGETHER[ g % TOGETHER.length ] ), G = { of, tone: rnd(), mid: [], half: [] };
		for ( let b = 0; b < RINGS; b ++ ) { const m = G.mid[ b ] = of.reduce( ( a, s ) => a + s.mid[ b ], 0 ) / of.length; G.half[ b ] = Math.max( ...of.map( s => Math.abs( s.mid[ b ] - m ) + s.half[ b ] * 0.8 ) ); }
		of.forEach( s => { s.group = G; } ); groups.push( G );

	}

	for ( const s of strands.values() ) {

		if ( s.k === INNER && groups.length ) { const a = at( s, 'mid', 0.8 ), off = g => Math.abs( at( g, 'mid', 0.8 ) - a ); s.group = groups.reduce( ( p, g ) => off( p ) < off( g ) ? p : g ); }
		const g = s.group || s, lean = s.group ? turn( at( g, 'mid', 1 ) - at( s, 'mid', 1 ) ) : 0, edge = Math.min( 1, Math.abs( lean ) / 0.22 );
		for ( const i of s.of ) {

			const x = P[ i * 3 ], z = P[ i * 3 + 2 ] - 0.015, r = Math.hypot( x, z ), a = angle( i ), t = along( i );
			out[ i * 2 ] = g.tone;
			out[ i * 2 + 1 ] = Math.min( 1.2, Math.max( - 1.2, turn( a - at( g, 'mid', t ) ) / at( g, 'half', t ) ) ) * smooth( 0.03, 0.09, r );
			if ( ! s.group ) continue;
			const k = smooth( 0.30, 1, free( i ) ), b = a + lean * ( s.k === BACK ? 0.50 : 0.18 ) * k; // the inner layer stays spread and closes the gaps
			P[ i * 3 ] = r * Math.sin( b ); P[ i * 3 + 2 ] = 0.015 - r * Math.cos( b );
			P[ i * 3 + 1 ] += ( 0.050 * edge * edge - 0.022 + 0.030 * ( g.tone - 0.5 ) ) * k * k;

		}

	}

	return out;

}

const T3 = new Float64Array( 9 ), Q4 = new Float64Array( 8 );

export class Hair {

	constructor( def, bones ) {

		const n = this.count = def.chains.length; this.gust = 1;
		this.first = new Int32Array( n ); this.len = new Int32Array( n ); this.at = new Int32Array( n ); this.kind = new Uint8Array( n );
		let N = 0;
		def.chains.forEach( ( c, i ) => { this.first[ i ] = c.first; this.len[ i ] = c.n; this.kind[ i ] = c.k; this.at[ i ] = N; N += c.n + 1; } );
		this.N = N;
		this.rest = new Float64Array( N * 3 ); this.seg = new Float64Array( N * 3 ); this.L = new Float64Array( N );
		this.x = new Float64Array( N * 3 ); this.v = new Float64Array( N * 3 ); this.o = new Float64Array( N * 3 );
		this.w2 = new Float64Array( N ); this.hang = new Float64Array( N ); this.damp = new Float64Array( N ); this.air = new Float64Array( N ); this.grav = new Float64Array( n ); this.drag = new Float64Array( n ); this.seed = new Float64Array( n );
		this.pre = new Float64Array( n * 3 );
		this.headRest = bones.pos[ bones.names.indexOf( 'head' ) ];
		const rnd = mulberry( 77 );
		def.chains.forEach( ( c, i ) => {

			const K = KIND[ c.k ], own = 0.78 + 0.44 * rnd(); // some locks fly higher than others
			this.seed[ i ] = c.J[ 0 ][ 0 ] * 9 + ( rnd() - 0.5 ) * ( c.k === WISP ? 1.6 : 0.5 ); // neighbours move together
			this.grav[ i ] = 9.81 * K.grav; this.drag[ i ] = K.drag;
			for ( let j = 0; j <= c.n; j ++ ) {

				const p = this.at[ i ] + j, t = j / c.n;
				for ( let q = 0; q < 3; q ++ ) { this.rest[ p * 3 + q ] = c.J[ j ][ q ]; if ( j ) this.seg[ p * 3 + q ] = c.J[ j ][ q ] - c.J[ j - 1 ][ q ]; }
				this.L[ p ] = Math.hypot( this.seg[ p * 3 ], this.seg[ p * 3 + 1 ], this.seg[ p * 3 + 2 ] );
				this.w2[ p ] = j ? 9.81 / Math.max( 0.03, this.L[ p ] ) * K.shape * ( 1 + 2.2 * Math.pow( 1 - t, 3 ) ) : 0;
				this.hang[ p ] = K.hang * Math.min( 1, t * 1.35 );
				this.damp[ p ] = K.damp * ( 1.25 - 0.4 * t ); this.air[ p ] = K.air * ( 0.75 + 0.45 * t ) * own;

			}

		} );
		// neighbouring back locks hold together
		const l = [];
		for ( const [ a, b ] of def.links ) for ( let j = 1; j <= Math.min( this.len[ a ], this.len[ b ] ); j ++ ) {

			const p = this.at[ a ] + j, q = this.at[ b ] + j;
			l.push( [ p, q, Math.hypot( this.rest[ p * 3 ] - this.rest[ q * 3 ], this.rest[ p * 3 + 1 ] - this.rest[ q * 3 + 1 ], this.rest[ p * 3 + 2 ] - this.rest[ q * 3 + 2 ] ) ] );

		}

		this.links = l.length; this.la = new Int32Array( l.map( x => x[ 0 ] ) ); this.lb = new Int32Array( l.map( x => x[ 1 ] ) ); this.ld = new Float64Array( l.map( x => x[ 2 ] ) );

	}

	/** put every lock into its hanging rest pose */
	reset( body, yq ) {

		const { x, v, rest, seg } = this, H = body.head;
		v.fill( 0 );
		for ( let i = 0; i < this.count; i ++ ) {

			const a = this.at[ i ] * 3;
			rotv( H.q, 0, rest[ a ] - H.r[ 0 ], rest[ a + 1 ] - H.r[ 1 ], rest[ a + 2 ] - H.r[ 2 ], x, a );
			for ( let q = 0; q < 3; q ++ ) this.pre[ i * 3 + q ] = x[ a + q ] += H.p[ q ];
			for ( let j = 1; j <= this.len[ i ]; j ++ ) { const p = a + j * 3; rotv( yq, 0, seg[ p ], seg[ p + 1 ], seg[ p + 2 ], x, p ); x[ p ] += x[ p - 3 ]; x[ p + 1 ] += x[ p - 2 ]; x[ p + 2 ] += x[ p - 1 ]; }

		}

	}

	/** wind: air velocity seen from her frame; acc: inertial acceleration of the frame (negated already) */
	step( h, m, body, yq, wind, acc, time ) {

		const { x, v, o, seg, L, w2, hang, damp, air, rest, pre, gust } = this, H = body.head, hs = h / m;
		const wl = Math.hypot( wind[ 0 ], wind[ 1 ], wind[ 2 ] ), base = 0.95 + 0.45 * wl, lee = 0.55, // she shields her own hair
			 ux = wl > 1e-3 ? wind[ 0 ] / wl : 0, uz = wl > 1e-3 ? wind[ 2 ] / wl : 0;
		for ( let sub = 1; sub <= m; sub ++ ) {

			const f = sub / m, tm = time - h + hs * sub;
			o.set( x );
			for ( let i = 0; i < this.count; i ++ ) {

				const p0 = this.at[ i ], a = p0 * 3, n = this.len[ i ], sd = this.seed[ i ];
				rotv( H.q, 0, rest[ a ] - H.r[ 0 ], rest[ a + 1 ] - H.r[ 1 ], rest[ a + 2 ] - H.r[ 2 ], T3, 0 );
				for ( let q = 0; q < 3; q ++ ) { const e = T3[ q ] + H.p[ q ]; x[ a + q ] = pre[ i * 3 + q ] + ( e - pre[ i * 3 + q ] ) * f; if ( sub === m ) pre[ i * 3 + q ] = e; }
				const rx = ( x[ a ] - o[ a ] ) / hs, ry = ( x[ a + 1 ] - o[ a + 1 ] ) / hs, rz = ( x[ a + 2 ] - o[ a + 2 ] ) / hs, dr = this.drag[ i ], gr = this.grav[ i ];
				v[ a ] = rx; v[ a + 1 ] = ry; v[ a + 2 ] = rz;
				for ( let j = 1; j <= n; j ++ ) {

					const p = ( p0 + j ) * 3, k = p0 + j, g = hang[ k ];
					rotv( H.q, 0, seg[ p ], seg[ p + 1 ], seg[ p + 2 ], T3, 0 ); rotv( yq, 0, seg[ p ], seg[ p + 1 ], seg[ p + 2 ], T3, 3 );
					// waves run down the locks
					const gu = gust * wl * 0.15 * Math.sin( tm * 6.3 + sd - j * 0.75 ), gv = gust * wl * 0.13 * Math.sin( tm * 8.1 + sd * 1.3 - j * 0.95 ), wx = ( wind[ 0 ] + uz * gu ) * lee, wy = ( wind[ 1 ] + gv ) * lee, wz = ( wind[ 2 ] - ux * gu ) * lee;
					const tx = x[ p - 3 ] + T3[ 0 ] + ( T3[ 3 ] - T3[ 0 ] ) * g, ty = x[ p - 2 ] + T3[ 1 ] + ( T3[ 4 ] - T3[ 1 ] ) * g, tz = x[ p - 1 ] + T3[ 2 ] + ( T3[ 5 ] - T3[ 2 ] ) * g;
					const c = base * air[ k ], d = damp[ k ], s = w2[ k ], den = 1 / ( 1 + hs * ( c + d + dr ) + hs * hs * s );
					v[ p ] = ( v[ p ] + hs * ( ( tx - x[ p ] ) * s + acc[ 0 ] + c * wx + d * v[ p - 3 ] + dr * rx ) ) * den;
					v[ p + 1 ] = ( v[ p + 1 ] + hs * ( ( ty - x[ p + 1 ] ) * s + acc[ 1 ] - gr + c * wy + d * v[ p - 2 ] + dr * ry ) ) * den;
					v[ p + 2 ] = ( v[ p + 2 ] + hs * ( ( tz - x[ p + 2 ] ) * s + acc[ 2 ] + c * wz + d * v[ p - 1 ] + dr * rz ) ) * den;
					x[ p ] += v[ p ] * hs; x[ p + 1 ] += v[ p + 1 ] * hs; x[ p + 2 ] += v[ p + 2 ] * hs;
					if ( j > 1 ) this.unkink( p, 0.83 );
					const ax = x[ p ], ay = x[ p + 1 ], az = x[ p + 2 ]; this.length( p, L[ k ] );
					o[ p - 3 ] += ( x[ p ] - ax ) * 0.9; o[ p - 2 ] += ( x[ p + 1 ] - ay ) * 0.9; o[ p - 1 ] += ( x[ p + 2 ] - az ) * 0.9; // reaction, enters the velocity below

				}

			}

			for ( let i = 0; i < this.links; i ++ ) {

				const p = this.la[ i ] * 3, q = this.lb[ i ] * 3, dx = x[ q ] - x[ p ], dy = x[ q + 1 ] - x[ p + 1 ], dz = x[ q + 2 ] - x[ p + 2 ], l = Math.hypot( dx, dy, dz ) || 1e-6, d0 = this.ld[ i ];
				const lo = d0 * 0.70, hi = d0 * 1.12 + 0.006, e = l < lo ? l - lo : l > hi ? l - hi : 0;
				if ( e ) { const c = e / l * 0.32; x[ p ] += dx * c; x[ p + 1 ] += dy * c; x[ p + 2 ] += dz * c; x[ q ] -= dx * c; x[ q + 1 ] -= dy * c; x[ q + 2 ] -= dz * c; }

			}

			for ( let i = 0; i < this.count; i ++ ) {

				const p0 = this.at[ i ], n = this.len[ i ], kd = this.kind[ i ];
				for ( let j = 1; j <= n; j ++ ) {

					const p = ( p0 + j ) * 3;
					this.length( p, L[ p0 + j ] );
					if ( kd !== BANG && kd !== FRINGE && ( j > 1 || kd === WISP ) ) { this.collide( p, body, kd === INNER ? 0.006 : kd === BACK ? 0.013 : 0.010 ); this.length( p, L[ p0 + j ] ); }

				}

			}

			for ( let i = 0, e = this.N * 3; i < e; i ++ ) { let q = ( x[ i ] - o[ i ] ) / hs; if ( q > 14 ) q = 14; else if ( q < - 14 ) q = - 14; v[ i ] = q; }

		}

	}

	/** hair bends in wide arcs: limit the angle to the segment above */
	unkink( p, lim ) {

		const x = this.x, ax = x[ p - 3 ] - x[ p - 6 ], ay = x[ p - 2 ] - x[ p - 5 ], az = x[ p - 1 ] - x[ p - 4 ], bx = x[ p ] - x[ p - 3 ], by = x[ p + 1 ] - x[ p - 2 ], bz = x[ p + 2 ] - x[ p - 1 ];
		const la = 1 / ( Math.sqrt( ax * ax + ay * ay + az * az ) || 1e-9 ), lb = Math.sqrt( bx * bx + by * by + bz * bz ) || 1e-9, c = ( ax * bx + ay * by + az * bz ) * la / lb;
		if ( c >= lim ) return;
		// keep the plane of the bend, set the angle
		const k = c * lb * la; let ex = bx - ax * k, ey = by - ay * k, ez = bz - az * k; const le = Math.sqrt( ex * ex + ey * ey + ez * ez ); if ( le < 1e-7 ) return;
		const s = Math.sqrt( 1 - lim * lim ) * lb / le, m = lim * lb * la;
		x[ p ] = x[ p - 3 ] + ax * m + ex * s; x[ p + 1 ] = x[ p - 2 ] + ay * m + ey * s; x[ p + 2 ] = x[ p - 1 ] + az * m + ez * s;

	}

	length( p, L ) {

		const x = this.x, dx = x[ p ] - x[ p - 3 ], dy = x[ p + 1 ] - x[ p - 2 ], dz = x[ p + 2 ] - x[ p - 1 ], c = L / ( Math.sqrt( dx * dx + dy * dy + dz * dz ) || 1e-9 );
		x[ p ] = x[ p - 3 ] + dx * c; x[ p + 1 ] = x[ p - 2 ] + dy * c; x[ p + 2 ] = x[ p - 1 ] + dz * c;

	}

	collide( p, body, r ) {

		const x = this.x;
		// torso: a soft rectangle whose size follows the knit
		let F = body.frames[ 0 ];
		local( F, x, p );
		if ( T3[ 1 ] < 1.10 ) { F = body.frames[ 1 ]; local( F, x, p ); }
		if ( T3[ 1 ] > 0.80 && T3[ 1 ] < 1.33 ) {

			const y = T3[ 1 ], hx = body.row( y, 1 ) + r, zb = body.row( y, 2 ) - r, zf = body.row( y, 3 ) + r, cz = ( zf + zb ) / 2, hz = ( zf - zb ) / 2, a = T3[ 0 ] / hx, b = ( T3[ 2 ] - cz ) / hz;
			const e = Math.pow( Math.abs( a ), 2.5 ) + Math.pow( Math.abs( b ), 2.5 );
			if ( e < 1 && e > 1e-6 ) {

				// leave through the back or the front unless it is right at the side
				const s = Math.pow( e, - 0.4 ), zw = Math.min( 1, Math.abs( T3[ 2 ] - cz ) / hz + 0.35 );
				let nx = T3[ 0 ] * ( 1 + ( s - 1 ) * ( 1 - 0.55 * zw ) ), nz = cz + ( T3[ 2 ] - cz ) * s;
				const a2 = Math.min( 0.999, Math.abs( nx ) / hx ), lim = hz * Math.pow( 1 - Math.pow( a2, 2.5 ), 0.4 );
				if ( Math.abs( nz - cz ) < lim ) nz = cz + Math.sign( nz - cz || - 1 ) * lim;
				world( F, nx, y, nz, x, p );

			}

		}

		// head
		F = body.head; local( F, x, p );
		{

			const a = T3[ 0 ] / ( 0.076 + r ), b = ( T3[ 1 ] - 1.462 ) / ( 0.098 + r ), c = ( T3[ 2 ] - 0.004 ) / ( 0.086 + r ), e = a * a + b * b + c * c;
			if ( e < 1 && e > 1e-6 ) { const s = 1 / Math.sqrt( e ); world( F, T3[ 0 ] * s, 1.462 + ( T3[ 1 ] - 1.462 ) * s, 0.004 + ( T3[ 2 ] - 0.004 ) * s, x, p ); }

		}

		for ( const c of body.caps ) {

			const A = c.a, B = c.b, dx = B[ 0 ] - A[ 0 ], dy = B[ 1 ] - A[ 1 ], dz = B[ 2 ] - A[ 2 ];
			let t = ( ( x[ p ] - A[ 0 ] ) * dx + ( x[ p + 1 ] - A[ 1 ] ) * dy + ( x[ p + 2 ] - A[ 2 ] ) * dz ) / ( dx * dx + dy * dy + dz * dz ); t = t < 0 ? 0 : t > 1 ? 1 : t;
			const ex = x[ p ] - A[ 0 ] - dx * t, ey = x[ p + 1 ] - A[ 1 ] - dy * t, ez = x[ p + 2 ] - A[ 2 ] - dz * t, R = c.ra + ( c.rb - c.ra ) * t + r, d2 = ex * ex + ey * ey + ez * ez;
			if ( d2 < R * R && d2 > 1e-9 ) { const s = R / Math.sqrt( d2 ) - 1; x[ p ] += ex * s; x[ p + 1 ] += ey * s; x[ p + 2 ] += ez * s; }

		}

	}

	/** bone matrices relative to the root; yi = inverse heading quaternion */
	write( M, body, yi ) {

		const { x, seg, rest } = this, q = Q4;
		for ( let i = 0; i < this.count; i ++ ) {

			const a = this.at[ i ] * 3, b0 = this.first[ i ];
			// start with the head's rotation (root space), then turn by the smallest angle from joint to joint
			mul( yi, body.head.q, q );
			rotv( yi, 0, x[ a ], x[ a + 1 ], x[ a + 2 ], T3, 0 );
			for ( let j = 0; j < this.len[ i ]; j ++ ) {

				const p = a + j * 3; rotv( yi, 0, x[ p + 3 ], x[ p + 4 ], x[ p + 5 ], T3, 3 );
				rotv( q, 0, seg[ p + 3 ], seg[ p + 4 ], seg[ p + 5 ], T3, 6 );
				turnTo( q, T3[ 6 ], T3[ 7 ], T3[ 8 ], T3[ 3 ] - T3[ 0 ], T3[ 4 ] - T3[ 1 ], T3[ 5 ] - T3[ 2 ] );
				writeBone( M, b0 + j, q, 0, T3[ 0 ], T3[ 1 ], T3[ 2 ], rest[ p ], rest[ p + 1 ], rest[ p + 2 ] );
				T3[ 0 ] = T3[ 3 ]; T3[ 1 ] = T3[ 4 ]; T3[ 2 ] = T3[ 5 ];

			}

		}

	}

}

function local( F, x, p ) { // -> T3[ 0..2 ], rest space of that bone

	const q = F.q, ax = x[ p ] - F.p[ 0 ], ay = x[ p + 1 ] - F.p[ 1 ], az = x[ p + 2 ] - F.p[ 2 ], qx = - q[ 0 ], qy = - q[ 1 ], qz = - q[ 2 ], qw = q[ 3 ];
	const tx = 2 * ( qy * az - qz * ay ), ty = 2 * ( qz * ax - qx * az ), tz = 2 * ( qx * ay - qy * ax );
	T3[ 0 ] = ax + qw * tx + qy * tz - qz * ty + F.r[ 0 ]; T3[ 1 ] = ay + qw * ty + qz * tx - qx * tz + F.r[ 1 ]; T3[ 2 ] = az + qw * tz + qx * ty - qy * tx + F.r[ 2 ];

}

function world( F, a, b, c, x, p ) { rotv( F.q, 0, a - F.r[ 0 ], b - F.r[ 1 ], c - F.r[ 2 ], x, p ); x[ p ] += F.p[ 0 ]; x[ p + 1 ] += F.p[ 1 ]; x[ p + 2 ] += F.p[ 2 ]; }

export function mul( a, b, o ) {

	const ax = a[ 0 ], ay = a[ 1 ], az = a[ 2 ], aw = a[ 3 ], bx = b[ 0 ], by = b[ 1 ], bz = b[ 2 ], bw = b[ 3 ];
	o[ 0 ] = aw * bx + ax * bw + ay * bz - az * by; o[ 1 ] = aw * by - ax * bz + ay * bw + az * bx; o[ 2 ] = aw * bz + ax * by - ay * bx + az * bw; o[ 3 ] = aw * bw - ax * bx - ay * by - az * bz;

}

/** q <- smallest rotation taking ( a, b, c ) to ( x, y, z ), times q */
function turnTo( q, a, b, c, x, y, z ) {

	const l = Math.sqrt( ( a * a + b * b + c * c ) * ( x * x + y * y + z * z ) ) || 1e-12;
	let cx = b * z - c * y, cy = c * x - a * z, cz = a * y - b * x, w = l + a * x + b * y + c * z;
	if ( w < l * 1e-4 ) w = l * 1e-4;
	const s = 1 / Math.sqrt( cx * cx + cy * cy + cz * cz + w * w ); cx *= s; cy *= s; cz *= s; w *= s;
	const bx = q[ 0 ], by = q[ 1 ], bz = q[ 2 ], bw = q[ 3 ];
	q[ 0 ] = w * bx + cx * bw + cy * bz - cz * by; q[ 1 ] = w * by - cx * bz + cy * bw + cz * bx; q[ 2 ] = w * bz + cx * by - cy * bx + cz * bw; q[ 3 ] = w * bw - cx * bx - cy * by - cz * bz;

}

// ---------------------------------------------------------------- skirt

const DROP = 0.88;
const smooth = ( a, b, x ) => { const t = clamp( ( x - a ) / ( b - a ), 0, 1 ); return t * t * ( 3 - 2 * t ); }, mix = ( a, b, t ) => a + ( b - a ) * t;
const clamp = ( v, a, b ) => v < a ? a : v > b ? b : v;

/** is the point inside this thigh? */
function under( leg, x, y, z ) {

	const A = leg.a, B = leg.b, dx = B[ 0 ] - A[ 0 ], dy = B[ 1 ] - A[ 1 ], dz = B[ 2 ] - A[ 2 ]; x -= A[ 0 ]; y -= A[ 1 ]; z -= A[ 2 ];
	let t = ( x * dx + y * dy + z * dz ) / ( dx * dx + dy * dy + dz * dz ); t = t < 0 ? 0 : t > 1 ? 1 : t;
	x -= dx * t; y -= dy * t; z -= dz * t; const r = 0.088 - 0.012 * t; return x * x + y * y + z * z < r * r;

}

export class Skirt {

	constructor( def, bones ) {

		const C = this.C = def.chains, J = this.J = def.joints, N = this.N = C * ( J + 1 );
		this.first = def.first;
		this.rest = new Float64Array( N * 3 ); this.x = new Float64Array( N * 3 ); this.v = new Float64Array( N * 3 ); this.o = new Float64Array( N * 3 ); this.pre = new Float64Array( C * 3 );
		this.L = new Float64Array( N ); this.R = new Float64Array( N );
		this.hipRest = bones.pos[ 0 ];
		for ( let c = 0; c < C; c ++ ) for ( let j = 0; j <= J; j ++ ) for ( let q = 0; q < 3; q ++ ) this.rest[ ( c * ( J + 1 ) + j ) * 3 + q ] = def.J[ c ][ j ][ q ];
		const d = ( a, b ) => Math.hypot( this.rest[ a * 3 ] - this.rest[ b * 3 ], this.rest[ a * 3 + 1 ] - this.rest[ b * 3 + 1 ], this.rest[ a * 3 + 2 ] - this.rest[ b * 3 + 2 ] );
		for ( let c = 0; c < C; c ++ ) for ( let j = 0; j <= J; j ++ ) { const p = c * ( J + 1 ) + j; if ( j ) this.L[ p ] = d( p, p - 1 ); this.R[ p ] = d( p, ( ( c + 1 ) % C ) * ( J + 1 ) + j ); }
		// every chain in its own upright plane through the hip axis: outward direction, radius and sideways offset of the rows
		this.dir = new Float64Array( C * 2 ); this.rad = new Float64Array( N ); this.tan = new Float64Array( N ); this.axes = new Float64Array( C * 9 );
		this.front = new Float64Array( C ); this.left = new Float64Array( C ); this.lift = new Float64Array( C ); this.fall = new Float64Array( C ); // how much a chain follows the thighs, share of the left one; angle and sideways fall now
		for ( let c = 0; c < C; c ++ ) {

			let ex = 0, ez = 0; for ( let j = 0; j <= J; j ++ ) { ex += this.rest[ ( c * ( J + 1 ) + j ) * 3 ]; ez += this.rest[ ( c * ( J + 1 ) + j ) * 3 + 2 ]; }
			const l = Math.hypot( ex, ez ); ex /= l; ez /= l; this.dir[ c * 2 ] = ex; this.dir[ c * 2 + 1 ] = ez;
			for ( let j = 0; j <= J; j ++ ) { const p = c * ( J + 1 ) + j, x = this.rest[ p * 3 ], z = this.rest[ p * 3 + 2 ]; this.rad[ p ] = x * ex + z * ez; this.tan[ p ] = x * ez - z * ex; }
			this.front[ c ] = smooth( - 0.05, 0.85, ez ); this.left[ c ] = smooth( - 0.08, 0.08, 0.17 * ex );

		}
		// sitting on her heels: the front rows grow longer and the last one falls over the knees
		this.sit = 0; this.over = new Float64Array( C ); this.hang = new Float64Array( C ); this.axes2 = new Float64Array( C * 9 ); this.E = new Float64Array( N ).fill( 1 );
		this.resets = 0; this.bag = null;

	}

	/** rest shape around the hips, laid over the thighs */
	reset( hip, legs ) {

		this.v.fill( 0 );
		for ( let p = 0; p < this.N; p ++ ) { const r = this.rest, i = p * 3; rotv( hip.q, 0, r[ i ] - hip.r[ 0 ], r[ i + 1 ] - hip.r[ 1 ], r[ i + 2 ] - hip.r[ 2 ], this.x, i ); for ( let q = 0; q < 3; q ++ ) this.x[ i + q ] += hip.p[ q ]; }
		for ( let c = 0; c < this.C; c ++ ) for ( let q = 0; q < 3; q ++ ) this.pre[ c * 3 + q ] = this.x[ c * ( this.J + 1 ) * 3 + q ];
		this.frames( hip, legs ); this.limit( legs, 0 );

	}

	/**
	 * Axes of every chain in the space of the simulation: down, outward, sideways. They hang on the hips; in front they
	 * turn up with the thighs, so that "down" is along the lap when she crouches and along the leading leg when she runs.
	 */
	frames( hip, legs ) {

		const A = this.axes; rotv( hip.q, 0, 1, 0, 0, FA, 0 ); rotv( hip.q, 0, 0, 1, 0, FA, 3 ); rotv( hip.q, 0, 0, 0, 1, FA, 6 );
		const bend = l => { const x = l.b[ 0 ] - l.a[ 0 ], y = l.b[ 1 ] - l.a[ 1 ], z = l.b[ 2 ] - l.a[ 2 ]; return clamp( Math.atan2( x * FA[ 6 ] + y * FA[ 7 ] + z * FA[ 8 ], - x * FA[ 3 ] - y * FA[ 4 ] - z * FA[ 5 ] ), 0, 2.3 ); };
		const L = bend( legs[ 0 ] ), R = bend( legs[ 1 ] );
		for ( let c = 0, k = 0; c < this.C; c ++, k += 9 ) {

			const ex = this.dir[ c * 2 ], ez = this.dir[ c * 2 + 1 ], w = this.left[ c ], a = this.lift[ c ] = this.front[ c ] * ( R + ( L - R ) * w - 2 * w * ( 1 - w ) * Math.abs( L - R ) ), u = Math.cos( a ), v = Math.sin( a );
			this.fall[ c ] = - 0.045 * Math.exp( - 4 * ex * ex ) * this.front[ c ] * clamp( ( L - R ) / 0.35, - 1, 1 ); // the middle slides down between the legs, to the lower thigh
			const over = this.over[ c ] = this.sit * this.front[ c ] * smooth( 0.85, 1.25, a ), S = this.J + 1; for ( let j = 1; j < S; j ++ ) this.E[ c * S + j ] = 1 + over * ( j < this.J ? 0.62 : 0.06 );
			const turn = ( A, u, v ) => { for ( let q = 0; q < 3; q ++ ) { const X = FA[ q ], Y = FA[ 3 + q ], Z = FA[ 6 + q ], F = Z * u + Y * v; A[ k + q ] = Z * v - Y * u; A[ k + 3 + q ] = X * ex + F * ez; A[ k + 6 + q ] = X * ez - F * ex; } };
			turn( A, u, v ); if ( over > 0 ) { const b = this.hang[ c ] = a * ( 1 - 0.95 * over ); turn( this.axes2, Math.cos( b ), Math.sin( b ) ); } // the last row has its own idea of "down"

		}

	}

	/**
	 * Hard limits, the last word of every step. Rebuilds the chains from the waist down and moves only what is out of bounds:
	 * - every row lies at least DROP of its length below the one above it, along the hip axis and in the world: the hem stays
	 *   more than 0.24 m under the waistband and the rows keep their order. Over a lifted thigh the same holds along the thigh,
	 *   and the cloth lies on it, never underneath and never far above; when she crouches the last row hangs over the knee;
	 * - a chain stays in its own sector ( no bunching, no crossing ) and on its own side of the hip axis.
	 * Returns the largest correction in metres.
	 */
	limit( legs, floor ) {

		const { x, L, E, R, C, J, rad, tan, axes: A } = this, S = J + 1; let worst = 0;
		for ( let c = 0; c < C; c ++ ) {

			const a = c * S, k = c * 9, n = ( c + C - 1 ) % C * S, over = this.over[ c ];
			let D = A, lift = this.lift[ c ], r = rad[ a ], t = 0, px = x[ a * 3 ], py = x[ a * 3 + 1 ], pz = x[ a * 3 + 2 ];
			for ( let j = 1; j <= J; j ++ ) {

				const last = j === J && over > 0; if ( last ) { D = this.axes2; lift = this.hang[ c ]; }
				const dx = D[ k ], dy = D[ k + 1 ], dz = D[ k + 2 ], ex = D[ k + 3 ], ey = D[ k + 4 ], ez = D[ k + 5 ], tx = D[ k + 6 ], ty = D[ k + 7 ], tz = D[ k + 8 ];
				const lap = smooth( 0.35, 0.9, lift ), K = Math.hypot( dy, ey ) || 1e-6, tilt = Math.atan2( ey, - dy ), up = 0.14 * smooth( 0, 0.3, lift );
				const i = a + j, p = i * 3, l = L[ i ] * E[ i ], drop = DROP * l * ( 1 - ( last ? 0.5 : 0.2 ) * over ), sx = x[ p ] - px, sy = x[ p + 1 ] - py, sz = x[ p + 2 ] - pz, fall = this.fall[ c ] * Math.min( 1, j * 0.5 ), side = 0.46 * Math.min( R[ i ], R[ n + j ] ) - 0.5 * Math.abs( fall ), t0 = tan[ i ] - tan[ a ] + fall;
				const st = clamp( clamp( t + sx * tx + sy * ty + sz * tz, t0 - side, t0 + side ) - t, - 0.5 * l, 0.5 * l ), h = Math.sqrt( l * l - st * st );
				// angle in the plane of the chain: 0 is down, positive is outwards
				const hi = Math.max( up, Math.min( Math.acos( Math.min( 1, DROP * l / h ) ) - lift, Math.acos( clamp( ( DROP * l + st * ty ) / ( h * K ), - 1, 1 ) ) - tilt ) );
				const lo = Math.min( hi, mix( mix( Math.asin( clamp( ( 0.80 * rad[ a ] - r ) / h, - 0.5, 0.5 ) ), - 0.2, lap ), last ? - 0.12 : - 0.2 - 0.3 * this.front[ c ] * this.front[ c ], over ) );
				let g = clamp( Math.atan2( sx * ex + sy * ey + sz * ez, sx * dx + sy * dy + sz * dz ), lo, hi );
				const inside = q => {

					const s = Math.sin( q ) * h, d = Math.max( Math.cos( q ) * h, drop ), X = ex * s + dx * d + tx * st, W = ey * s + dy * d + ty * st, Z = ez * s + dz * d + tz * st;
					if ( under( legs[ 0 ], px + X, py + W, pz + Z ) || under( legs[ 1 ], px + X, py + W, pz + Z ) ) return true;
					return last && ( under( legs[ 0 ], px + X * 0.5, py + W * 0.5, pz + Z * 0.5 ) || under( legs[ 1 ], px + X * 0.5, py + W * 0.5, pz + Z * 0.5 ) ); // it must not cut the corner of the knee

				};
				if ( inside( g ) ) { // a thigh in the way moves the cloth outwards, just as far as it has to

					let f = g; do { f = g; g += 0.14; } while ( g < 1.7 && inside( g ) );
					for ( let m = 0; m < 5; m ++ ) { const e = ( f + g ) / 2; if ( inside( e ) ) f = e; else g = e; }

				}
				const s = Math.sin( g ) * h, d = Math.max( Math.cos( g ) * h, drop ); t += st; r += s; // the pleats open rather than let the hem ride up
				px += ex * s + dx * d + tx * st; py = Math.max( floor + 0.012, py + ey * s + dy * d + ty * st ); pz += ez * s + dz * d + tz * st;
				const e = Math.abs( px - x[ p ] ) + Math.abs( py - x[ p + 1 ] ) + Math.abs( pz - x[ p + 2 ] ); if ( ! ( e <= worst ) ) worst = e; // also catches NaN
				x[ p ] = px; x[ p + 1 ] = py; x[ p + 2 ] = pz;

			}

		}
		return worst;

	}

	step( h, m, hip, legs, yq, wind, acc, time, floor ) {

		const { x, v, o, rest, L, E, R, C, J, pre } = this, S = J + 1, hs = h / m, wl = Math.hypot( wind[ 0 ], wind[ 2 ] ), air = 0.4 + 0.16 * wl;
		this.frames( hip, legs );
		for ( let sub = 1; sub <= m; sub ++ ) {

			const f = sub / m, tm = time - h + hs * sub;
			o.set( x );
			for ( let c = 0; c < C; c ++ ) {

				const a = c * S * 3;
				rotv( hip.q, 0, rest[ a ] - hip.r[ 0 ], rest[ a + 1 ] - hip.r[ 1 ], rest[ a + 2 ] - hip.r[ 2 ], T3, 0 );
				for ( let q = 0; q < 3; q ++ ) { const e = T3[ q ] + hip.p[ q ]; x[ a + q ] = pre[ c * 3 + q ] + ( e - pre[ c * 3 + q ] ) * f; if ( sub === m ) pre[ c * 3 + q ] = e; }
				const gu = 1 + 0.35 * Math.sin( tm * 9 + c * 1.9 ) + 0.2 * Math.sin( tm * 15.7 + c * 2.7 );
				const over = this.over[ c ], lap = Math.max( over, smooth( 1.05, 1.5, this.lift[ c ] ) ); // on her lap when she crouches
				for ( let j = 1; j <= J; j ++ ) {

					const p = a + j * 3, k = E[ c * S + j ], sx = ( rest[ p ] - rest[ p - 3 ] ) * k, sy = ( rest[ p + 1 ] - rest[ p - 2 ] ) * k, sz = ( rest[ p + 2 ] - rest[ p - 1 ] ) * k;
					const al = j === J && over > 0 ? this.hang[ c ] : this.lift[ c ] * lap - 0.12 * over, lu = Math.cos( al ), lv = Math.sin( al );
					rotv( hip.q, 0, sx, sy * lu + sz * lv, sz * lu - sy * lv, T3, 0 ); rotv( yq, 0, sx, sy, sz, T3, 3 );
					const s = 9.81 / L[ c * S + j ] * ( j === 1 ? 2.2 : 1.25 ), g = 0.7 * ( 1 - lap ), d = 6.5, den = 1 / ( 1 + hs * ( air + d ) );
					v[ p ] = ( v[ p ] + hs * ( ( x[ p - 3 ] + T3[ 0 ] + ( T3[ 3 ] - T3[ 0 ] ) * g - x[ p ] ) * s + acc[ 0 ] * 0.8 + air * wind[ 0 ] * gu + d * v[ p - 3 ] ) ) * den;
					v[ p + 1 ] = ( v[ p + 1 ] + hs * ( ( x[ p - 2 ] + T3[ 1 ] + ( T3[ 4 ] - T3[ 1 ] ) * g - x[ p + 1 ] ) * s + acc[ 1 ] * 0.8 + d * v[ p - 2 ] ) ) * den;
					v[ p + 2 ] = ( v[ p + 2 ] + hs * ( ( x[ p - 1 ] + T3[ 2 ] + ( T3[ 5 ] - T3[ 2 ] ) * g - x[ p + 2 ] ) * s + acc[ 2 ] * 0.8 + air * wind[ 2 ] * gu + d * v[ p - 1 ] ) ) * den;
					x[ p ] += v[ p ] * hs; x[ p + 1 ] += v[ p + 1 ] * hs; x[ p + 2 ] += v[ p + 2 ] * hs;

				}

			}

			for ( let it = 0; it < 2; it ++ ) {

				// thighs push the cloth outwards
				for ( let c = 0; c < C; c ++ ) {

					const a = c * S * 3; let ox = x[ a ] - hip.p[ 0 ], oz = x[ a + 2 ] - hip.p[ 2 ]; const ol = Math.hypot( ox, oz ) || 1; ox /= ol; oz /= ol;
					for ( let j = 1; j <= J; j ++ ) {

						const p = a + j * 3;
						if ( this.bag ) this.press( this.bag, p );
						for ( let k = 0; k < 2; k ++ ) this.thigh( legs[ k ], p, ox, oz );
						if ( x[ p + 1 ] < floor + 0.015 ) x[ p + 1 ] = floor + 0.015;

					}

				}

				// pleats give, but the ring stays a ring
				for ( let c = 0; c < C; c ++ ) for ( let j = 1; j <= J; j ++ ) {

					const i = c * S + j, p = i * 3, q = ( ( c + 1 ) % C * S + j ) * 3, dx = x[ q ] - x[ p ], dy = x[ q + 1 ] - x[ p + 1 ], dz = x[ q + 2 ] - x[ p + 2 ], l = Math.sqrt( dx * dx + dy * dy + dz * dz ) || 1e-6;
					const lo = R[ i ] * 0.62, hi = R[ i ] * 1.42, e = l < lo ? l - lo : l > hi ? l - hi : ( l - R[ i ] ) * 0.10, k = e / l * 0.5;
					x[ p ] += dx * k; x[ p + 1 ] += dy * k; x[ p + 2 ] += dz * k; x[ q ] -= dx * k; x[ q + 1 ] -= dy * k; x[ q + 2 ] -= dz * k;

				}

				for ( let c = 0; c < C; c ++ ) for ( let j = 1; j <= J; j ++ ) {

					const i = c * S + j, p = i * 3, dx = x[ p ] - x[ p - 3 ], dy = x[ p + 1 ] - x[ p - 2 ], dz = x[ p + 2 ] - x[ p - 1 ], k = L[ i ] * E[ i ] / ( Math.sqrt( dx * dx + dy * dy + dz * dz ) || 1e-9 );
					x[ p ] = x[ p - 3 ] + dx * k; x[ p + 1 ] = x[ p - 2 ] + dy * k; x[ p + 2 ] = x[ p - 1 ] + dz * k;

				}

			}

			// far out of bounds ( her hips were turned or moved by hand ), or not a number any more: start again from rest
			if ( ! ( this.limit( legs, floor ) < 0.45 ) ) { this.resets ++; this.reset( hip, legs ); return; }
			for ( let i = 0, e = this.N * 3; i < e; i ++ ) { let q = ( x[ i ] - o[ i ] ) / hs; if ( q > 9 ) q = 9; else if ( q < - 9 ) q = - 9; v[ i ] = q; }

		}

	}

	/** a shopping bag beside her presses the cloth in. bag: fist p, down d, outwards n, along its broad side f */
	press( bag, p ) {

		const x = this.x, { d, n, f } = bag, a = x[ p ] - bag.p[ 0 ], b = x[ p + 1 ] - bag.p[ 1 ], c = x[ p + 2 ] - bag.p[ 2 ], t = a * d[ 0 ] + b * d[ 1 ] + c * d[ 2 ];
		if ( t < 0.08 || t > 0.42 || Math.abs( a * f[ 0 ] + b * f[ 1 ] + c * f[ 2 ] ) > 0.13 ) return;
		const e = a * n[ 0 ] + b * n[ 1 ] + c * n[ 2 ] + 0.066; if ( e <= 0 || e > 0.16 ) return;
		x[ p ] -= n[ 0 ] * e; x[ p + 1 ] -= n[ 1 ] * e; x[ p + 2 ] -= n[ 2 ] * e;

	}

	thigh( leg, p, ox, oz ) {

		const x = this.x, A = leg.a, B = leg.b, dx = B[ 0 ] - A[ 0 ], dy = B[ 1 ] - A[ 1 ], dz = B[ 2 ] - A[ 2 ];
		let t = ( ( x[ p ] - A[ 0 ] ) * dx + ( x[ p + 1 ] - A[ 1 ] ) * dy + ( x[ p + 2 ] - A[ 2 ] ) * dz ) / ( dx * dx + dy * dy + dz * dz ); t = t < 0 ? 0 : t > 1 ? 1 : t;
		let ex = x[ p ] - A[ 0 ] - dx * t, ey = x[ p + 1 ] - A[ 1 ] - dy * t, ez = x[ p + 2 ] - A[ 2 ] - dz * t; const r = 0.090 - 0.012 * t, d2 = ex * ex + ey * ey + ez * ez;
		if ( d2 >= r * r ) return;
		// always leave on the side of the skirt the point belongs to
		const out = ex * ox + ez * oz; if ( out < 0 ) { ex -= 2 * out * ox; ez -= 2 * out * oz; }
		const l = Math.sqrt( ex * ex + ey * ey + ez * ez ) || 1e-6, s = r / l;
		x[ p ] = A[ 0 ] + dx * t + ex * s; x[ p + 1 ] = A[ 1 ] + dy * t + ey * s; x[ p + 2 ] = A[ 2 ] + dz * t + ez * s;

	}

	write( M, yi ) {

		const { x, rest, C, J } = this, S = J + 1, q = Q4;
		for ( let c = 0; c < C; c ++ ) {

			const n = ( c + 1 ) % C, l = ( c + C - 1 ) % C;
			for ( let j = 0; j < J; j ++ ) {

				const p = ( c * S + j ) * 3, e = p + 3, a = ( n * S + j + 1 ) * 3, b = ( l * S + j + 1 ) * 3;
				frame( rest[ e ] - rest[ p ], rest[ e + 1 ] - rest[ p + 1 ], rest[ e + 2 ] - rest[ p + 2 ], rest[ a ] - rest[ b ], rest[ a + 1 ] - rest[ b + 1 ], rest[ a + 2 ] - rest[ b + 2 ], FA );
				frame( x[ e ] - x[ p ], x[ e + 1 ] - x[ p + 1 ], x[ e + 2 ] - x[ p + 2 ], x[ a ] - x[ b ], x[ a + 1 ] - x[ b + 1 ], x[ a + 2 ] - x[ b + 2 ], FB );
				frameQuat( FA, FB, q, 4 ); const r4 = QT; r4[ 0 ] = q[ 4 ]; r4[ 1 ] = q[ 5 ]; r4[ 2 ] = q[ 6 ]; r4[ 3 ] = q[ 7 ];
				mul( yi, r4, q ); rotv( yi, 0, x[ p ], x[ p + 1 ], x[ p + 2 ], T3, 0 );
				writeBone( M, this.first + c * J + j, q, 0, T3[ 0 ], T3[ 1 ], T3[ 2 ], rest[ p ], rest[ p + 1 ], rest[ p + 2 ] );
				const k = this.E[ c * S + j + 1 ] - 1; if ( k > 1e-3 ) stretch( M, ( this.first + c * J + j ) * 16, k, rest, p, e, T3 );

			}

		}

	}

}

/** makes a bone longer along its own direction, from its joint on */
function stretch( M, m, k, rest, p, e, at ) {

	let x = rest[ e ] - rest[ p ], y = rest[ e + 1 ] - rest[ p + 1 ], z = rest[ e + 2 ] - rest[ p + 2 ]; const l = Math.hypot( x, y, z ) || 1; x /= l; y /= l; z /= l;
	for ( let r = 0; r < 3; r ++ ) {

		const v = ( M[ m + r ] * x + M[ m + 4 + r ] * y + M[ m + 8 + r ] * z ) * k;
		M[ m + r ] += v * x; M[ m + 4 + r ] += v * y; M[ m + 8 + r ] += v * z;
		M[ m + 12 + r ] = at[ r ] - ( M[ m + r ] * rest[ p ] + M[ m + 4 + r ] * rest[ p + 1 ] + M[ m + 8 + r ] * rest[ p + 2 ] );

	}

}

const FA = new Float64Array( 9 ), FB = new Float64Array( 9 ), QT = new Float64Array( 4 );

/** orthonormal rows: d, s made perpendicular to d, d x s */
export function frame( x, y, z, a, b, c, o ) {

	let l = 1 / ( Math.sqrt( x * x + y * y + z * z ) || 1e-12 ); x *= l; y *= l; z *= l;
	const d = a * x + b * y + c * z; a -= d * x; b -= d * y; c -= d * z; l = 1 / ( Math.sqrt( a * a + b * b + c * c ) || 1e-12 ); a *= l; b *= l; c *= l;
	o[ 0 ] = x; o[ 1 ] = y; o[ 2 ] = z; o[ 3 ] = a; o[ 4 ] = b; o[ 5 ] = c; o[ 6 ] = y * c - z * b; o[ 7 ] = z * a - x * c; o[ 8 ] = x * b - y * a;

}

/** quaternion of the rotation that takes frame A to frame B */
export function frameQuat( A, B, q, o = 0 ) {

	const r = ( i, j ) => B[ i ] * A[ j ] + B[ 3 + i ] * A[ 3 + j ] + B[ 6 + i ] * A[ 6 + j ];
	const m00 = r( 0, 0 ), m11 = r( 1, 1 ), m22 = r( 2, 2 ), t = m00 + m11 + m22;
	let x, y, z, w;
	if ( t > 0 ) { const s = 0.5 / Math.sqrt( t + 1 ); w = 0.25 / s; x = ( r( 2, 1 ) - r( 1, 2 ) ) * s; y = ( r( 0, 2 ) - r( 2, 0 ) ) * s; z = ( r( 1, 0 ) - r( 0, 1 ) ) * s; }
	else if ( m00 > m11 && m00 > m22 ) { const s = 2 * Math.sqrt( 1 + m00 - m11 - m22 ); w = ( r( 2, 1 ) - r( 1, 2 ) ) / s; x = 0.25 * s; y = ( r( 0, 1 ) + r( 1, 0 ) ) / s; z = ( r( 0, 2 ) + r( 2, 0 ) ) / s; }
	else if ( m11 > m22 ) { const s = 2 * Math.sqrt( 1 + m11 - m00 - m22 ); w = ( r( 0, 2 ) - r( 2, 0 ) ) / s; x = ( r( 0, 1 ) + r( 1, 0 ) ) / s; y = 0.25 * s; z = ( r( 1, 2 ) + r( 2, 1 ) ) / s; }
	else { const s = 2 * Math.sqrt( 1 + m22 - m00 - m11 ); w = ( r( 1, 0 ) - r( 0, 1 ) ) / s; x = ( r( 0, 2 ) + r( 2, 0 ) ) / s; y = ( r( 1, 2 ) + r( 2, 1 ) ) / s; z = 0.25 * s; }
	q[ o ] = x; q[ o + 1 ] = y; q[ o + 2 ] = z; q[ o + 3 ] = w;

}
