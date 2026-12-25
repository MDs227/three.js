import * as THREE from 'three';

// Rough treatment for the skirt: random teleports, turns by hand, sprints, stops, crouching, wind and frame times.
// The same seed gives the same sequence, in Node and in dev_heroine.html?stress=seed&at=frame

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _m = new THREE.Matrix4();

export class Stress {

	constructor( H, seed = 1 ) {

		this.H = H; this.sd = seed * 7919 + 17; this.t = 0; this.n = 0; this.v = this.tv = this.yaw = this.tyaw = 0; this.hold = 0; this.fullResets = 0; this.note = '';
		this.s = { speed: 0, umbrellaOpen: 1, inside: false, time: 0, wetness: 0, turnRate: 0, wind: new THREE.Vector3() };
		const reset = H._reset; H._reset = ( ...a ) => { this.fullResets ++; reset.apply( H, a ); };

	}

	rnd() { this.sd = this.sd * 1664525 + 1013904223 | 0; return ( this.sd >>> 0 ) / 4294967296; }

	step() {

		const { H, s } = this, r = () => this.rnd(), dt = 0.004 + 0.096 * Math.pow( r(), 1.6 ), k = dt * 60; this.note = '';
		if ( r() < 0.02 * k ) this.tv = [ 0, 0, 0.5, 1.5, 3.4, 5.6, 5.6 ][ Math.floor( r() * 7 ) ];
		if ( r() < 0.02 * k ) this.tyaw = ( r() - 0.5 ) * 6.3;
		if ( r() < 0.01 * k ) { const w = r() * 6, a = r() * 6.28; s.wind.set( Math.cos( a ) * w, 0, Math.sin( a ) * w ); }
		if ( r() < 0.012 * k ) { this.crouch = ! this.crouch; if ( this.crouch ) { H.play( 'crouch' ); if ( r() < 0.7 ) this.tv = 0; } else H.stop( 'crouch' ); }
		if ( r() < 0.004 * k ) H.play( [ 'bow', 'stretch', 'offer' ][ Math.floor( r() * 3 ) ], { deep: r() < 0.5 } );
		this.v += Math.max( - 11 * dt, Math.min( 6.5 * dt, this.tv - this.v ) ); if ( r() < 0.004 * k ) { this.v = this.tv = r() < 0.5 ? 0 : 5.6; this.note += 'speed jump '; }
		const turn = Math.max( - 9.5 * dt, Math.min( 9.5 * dt, this.tyaw - this.yaw ) ); this.yaw += turn; s.turnRate = turn / dt;
		if ( r() < 0.006 * k ) { this.yaw = this.tyaw = ( r() - 0.5 ) * 6.3; this.note += 'yaw snap '; if ( r() < 0.3 ) { H.snap(); this.note += '+snap '; } }
		const p = H.root.position; H.root.rotation.y = this.yaw; p.x += Math.sin( this.yaw ) * this.v * dt; p.z += Math.cos( this.yaw ) * this.v * dt;
		if ( r() < 0.006 * k ) { const d = r() < 0.5 ? 0.34 : 30, a = r() * 6.28; p.x += Math.cos( a ) * d * r(); p.z += Math.sin( a ) * d * r(); this.note += 'teleport '; }
		s.speed = this.v; s.time += dt; this.dt = dt; this.t += dt; this.n ++;
		H.update( dt, s );

	}

}

/** hem of the visible skirt against the waistband, from the matrices the GPU gets */
export class Hem {

	constructor( H ) {

		const g = H.mBody.geometry.attributes, P = g.position.array, m = g.aMat.array; this.H = H; this.list = [];
		let low = 9; for ( let i = 0; i < m.length; i ++ ) if ( m[ i ] === 2 ) low = Math.min( low, P[ i * 3 + 1 ] );
		for ( let i = 0; i < m.length; i ++ ) if ( m[ i ] === 2 && P[ i * 3 + 1 ] < low + 0.004 ) {

			const x = P[ i * 3 ], z = P[ i * 3 + 2 ], c = ( Math.atan2( z, x ) / 6.2831853 * 16 + 16 ) % 16, a = Math.floor( c ), f = c - a, R = H.skirt.rest, q = k => R[ a * 12 + k ] * ( 1 - f ) + R[ ( a + 1 ) % 16 * 12 + k ] * f;
			this.list.push( { i, c: Math.round( c ) % 16, back: z < - 0.01, W: new THREE.Vector3( q( 0 ), q( 1 ), q( 2 ) ) } );

		}

	}

	skinned( i, out ) {

		const g = this.H.mBody.geometry.attributes, J = g.skinIndex.array, W = g.skinWeight.array, P = g.position.array, M = this.H.M; let x = 0, y = 0, z = 0;
		for ( let k = 0; k < 4; k ++ ) { const w = W[ i * 4 + k ] / 255, b = J[ i * 4 + k ] * 16; if ( ! w ) continue; const a = P[ i * 3 ], c = P[ i * 3 + 1 ], d = P[ i * 3 + 2 ]; x += w * ( M[ b ] * a + M[ b + 4 ] * c + M[ b + 8 ] * d + M[ b + 12 ] ); y += w * ( M[ b + 1 ] * a + M[ b + 5 ] * c + M[ b + 9 ] * d + M[ b + 13 ] ); z += w * ( M[ b + 2 ] * a + M[ b + 6 ] * c + M[ b + 10 ] * d + M[ b + 14 ] ); }
		return out.set( x, y, z );

	}

	/** area in cm2 of the shorts that a level camera would see ( orthographic, 6 mm raster around the hips ) */
	seen( az, el = 0 ) {

		const g = this.H.mBody.geometry, P = g.attributes.position.count, m = g.attributes.aMat.array, I = g.index.array, px = 0.006, W = 130, n = W * W, h = this.H.B.hips.p;
		if ( ! this.X ) { this.X = new Float32Array( P * 3 ); this.Z = new Float32Array( n ); this.K = new Uint8Array( n ); this.sel = []; const y = g.attributes.position.array; for ( let i = 0; i < I.length; i += 3 ) if ( y[ I[ i ] * 3 + 1 ] > 0.25 && y[ I[ i ] * 3 + 1 ] < 1.1 && Math.abs( y[ I[ i ] * 3 ] ) < 0.33 ) this.sel.push( i ); }
		if ( this.at !== this.H.time ) { this.at = this.H.time; for ( let i = 0; i < P; i ++ ) { this.skinned( i, _a ); this.X[ i * 3 ] = _a.x - h.x; this.X[ i * 3 + 1 ] = _a.y - h.y; this.X[ i * 3 + 2 ] = _a.z - h.z; } }
		const X = this.X, Z = this.Z.fill( - 9 ), K = this.K.fill( 255 ), a = az * Math.PI / 180, e = el * Math.PI / 180, r = [ Math.cos( a ), 0, - Math.sin( a ) ], f = [ Math.sin( a ) * Math.cos( e ), Math.sin( e ), Math.cos( a ) * Math.cos( e ) ], u = [ - Math.sin( a ) * Math.sin( e ), Math.cos( e ), - Math.cos( a ) * Math.sin( e ) ];
		const S = i => { const x = X[ i * 3 ], y = X[ i * 3 + 1 ], z = X[ i * 3 + 2 ]; return [ ( x * r[ 0 ] + z * r[ 2 ] ) / px + W / 2, ( x * u[ 0 ] + y * u[ 1 ] + z * u[ 2 ] ) / px + W * 0.6, x * f[ 0 ] + y * f[ 1 ] + z * f[ 2 ] ]; };
		for ( const t of this.sel ) {

			const A = S( I[ t ] ), B = S( I[ t + 1 ] ), C = S( I[ t + 2 ] ), k = m[ I[ t ] ], d = ( B[ 0 ] - A[ 0 ] ) * ( C[ 1 ] - A[ 1 ] ) - ( B[ 1 ] - A[ 1 ] ) * ( C[ 0 ] - A[ 0 ] ); if ( Math.abs( d ) < 1e-9 ) continue;
			const x0 = Math.max( 0, Math.ceil( Math.min( A[ 0 ], B[ 0 ], C[ 0 ] ) ) ), x1 = Math.min( W - 1, Math.floor( Math.max( A[ 0 ], B[ 0 ], C[ 0 ] ) ) ), y0 = Math.max( 0, Math.ceil( Math.min( A[ 1 ], B[ 1 ], C[ 1 ] ) ) ), y1 = Math.min( W - 1, Math.floor( Math.max( A[ 1 ], B[ 1 ], C[ 1 ] ) ) );
			for ( let y = y0; y <= y1; y ++ ) for ( let x = x0; x <= x1; x ++ ) {

				const b = ( ( x - A[ 0 ] ) * ( C[ 1 ] - A[ 1 ] ) - ( y - A[ 1 ] ) * ( C[ 0 ] - A[ 0 ] ) ) / d, c = ( ( B[ 0 ] - A[ 0 ] ) * ( y - A[ 1 ] ) - ( B[ 1 ] - A[ 1 ] ) * ( x - A[ 0 ] ) ) / d; if ( b < 0 || c < 0 || b + c > 1 ) continue;
				const z = A[ 2 ] + b * ( B[ 2 ] - A[ 2 ] ) + c * ( C[ 2 ] - A[ 2 ] ), i = y * W + x; if ( z > Z[ i ] ) { Z[ i ] = z; K[ i ] = k; }

			}

		}
		let c = 0; for ( let i = 0; i < n; i ++ ) if ( K[ i ] === 8 ) c ++;
		return c * px * px * 1e4;

	}

	/** does a middle row of this chain rest on a thigh? */
	lap( c ) {

		const S = this.H.skirt, L = this.H.body.legs;
		for ( let j = 1; j < S.J; j ++ ) { const i = ( c * ( S.J + 1 ) + j ) * 3; for ( const l of L ) {

			const d = [ 0, 1, 2 ].map( q => l.b[ q ] - l.a[ q ] ), e = [ 0, 1, 2 ].map( q => S.x[ i + q ] - l.a[ q ] ), l2 = d[ 0 ] ** 2 + d[ 1 ] ** 2 + d[ 2 ] ** 2, t = Math.max( 0, Math.min( 1, ( d[ 0 ] * e[ 0 ] + d[ 1 ] * e[ 1 ] + d[ 2 ] * e[ 2 ] ) / l2 ) );
			if ( Math.hypot( e[ 0 ] - d[ 0 ] * t, e[ 1 ] - d[ 1 ] * t, e[ 2 ] - d[ 2 ] * t ) < 0.105 - 0.012 * t && d[ 1 ] / Math.sqrt( l2 ) > - 0.75 ) return true;

		} }
		return false;

	}

	/** smallest distance hem - waistband in metres, along the hip axis and vertically: free cloth, cloth on a thigh, back half; order of the chains */
	measure() {

		const H = this.H, hips = H.B.hips, up = _m.makeRotationFromQuaternion( hips.w ).elements, r = { free: 9, freeUp: 9, back: 9, backUp: 9, thigh: 9, above: - 9, along: 9, order: true, bad: 0 };
		for ( const e of this.list ) {

			const p = this.skinned( e.i, _a ), w = _b.copy( e.W ).sub( hips.rest ).applyQuaternion( hips.w ).add( hips.p );
			if ( ! Number.isFinite( p.x + p.y + p.z ) ) { r.bad ++; continue; }
			const drop = ( w.x - p.x ) * up[ 4 ] + ( w.y - p.y ) * up[ 5 ] + ( w.z - p.z ) * up[ 6 ], v = w.y - p.y;
			// on a thigh? distance to its surface and how far along it
			let gap = 9, along = 0, top = 0;
			for ( const s of [ 'L', 'R' ] ) {

				const A = H.B[ 'upperLeg' + s ].p, B = H.B[ 'lowerLeg' + s ].p, dx = B.x - A.x, dy = B.y - A.y, dz = B.z - A.z, l2 = dx * dx + dy * dy + dz * dz, t = Math.max( 0, Math.min( 1.25, ( ( p.x - A.x ) * dx + ( p.y - A.y ) * dy + ( p.z - A.z ) * dz ) / l2 ) );
				const g = Math.hypot( p.x - A.x - dx * t, p.y - A.y - dy * t, p.z - A.z - dz * t ) - 0.088 + 0.012 * t; if ( g < gap ) { gap = g; along = t * Math.sqrt( l2 ); top = p.y - A.y - dy * t; }

			}
			const lifted = ! e.back && ( gap < 0.05 || this.lap( e.c ) );
			if ( e.back ) { r.back = Math.min( r.back, drop ); r.backUp = Math.min( r.backUp, v ); }
			if ( lifted && drop < 0.24 ) { r.thigh = Math.min( r.thigh, v ); if ( top > 0.03 ) r.above = Math.max( r.above, gap ); r.along = Math.min( r.along, along ); }
			else { if ( drop < r.free ) { r.free = drop; r.gap = gap; r.at = e.W.toArray().map( q => q.toFixed( 2 ) ).join(); } r.freeUp = Math.min( r.freeUp, v ); }

		}
		// the chain ends go round the hips in order
		const S = H.skirt, inv = [], y = H._root.yaw, c = Math.cos( y ), n = Math.sin( y );
		for ( let k = 0; k < S.C; k ++ ) { const i = ( k * ( S.J + 1 ) + S.J ) * 3, x = S.x[ i ], z = S.x[ i + 2 ]; _a.set( c * x - n * z, S.x[ i + 1 ], n * x + c * z ).sub( hips.p ).applyQuaternion( hips.w.clone().invert() ).add( hips.rest ); inv.push( Math.atan2( _a.z, _a.x ) ); }
		for ( let k = 0; k < S.C; k ++ ) { let d = inv[ ( k + 1 ) % S.C ] - inv[ k ]; d -= Math.round( d / 6.2831853 ) * 6.2831853; if ( d <= 0 ) r.order = false; }
		return r;

	}

}
