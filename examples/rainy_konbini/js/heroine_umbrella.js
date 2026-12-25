import * as THREE from 'three';
import { makeToonMaterial } from './toon.js';
import { vinylMaterial } from './heroine_shade.js';

// Clear vinyl umbrella. Umbrella space: origin where the hand holds the straight part of the handle, +Y towards the tip.

const TAU = Math.PI * 2, lerp = THREE.MathUtils.lerp, clamp = THREE.MathUtils.clamp;
const smooth = ( a, b, x ) => { const t = clamp( ( x - a ) / ( b - a ), 0, 1 ); return t * t * ( 3 - 2 * t ); };

export const UMB = { apex: 0.79, tip: 0.85, rib: 0.60, ribs: 8, runnerOpen: 0.50, runnerClosed: 0.20, stretch: 0.38 };
const T = [ 0, 0.03, 0.14, 0.32, 0.5, 0.68, 0.86, 0.97, 1 ];
const S = [ 0, 0.05, 0.13, 0.24, 0.36, 0.48, 0.60, 0.71, 0.81, 0.89, 0.95, 0.985, 1 ];
const M = 32;

const ribR = new Float32Array( M + 1 ), ribY = new Float32Array( M + 1 );
let profileOpen = - 1;

// the ribs bend: flat near the top, steep at the rim; closed they lie along the shaft
function profile( o ) {

	if ( o === profileOpen ) return;
	profileOpen = o;
	let r = 0.011, y = UMB.apex - 0.008;
	for ( let i = 0; i <= M; i ++ ) {

		const s = i / M, b = lerp( 0.020 + 0.016 * s, lerp( 1.40, 0.60, Math.pow( s, 1.15 ) ), o );
		ribR[ i ] = r; ribY[ i ] = y;
		r += Math.sin( b ) * UMB.rib / M; y -= Math.cos( b ) * UMB.rib / M;

	}

}

const sample = ( a, s ) => { const f = clamp( s, 0, 1 ) * M, i = Math.min( M - 1, f | 0 ); return a[ i ] + ( a[ i + 1 ] - a[ i ] ) * ( f - i ); };

// closed: every panel is folded in half and wound round the ribs, loosely, so the folds run down in a soft spiral
const STRAP = 0.80, shut = o => 1 - smooth( 0, 0.30, o );
const wound = s => 0.012 + 0.030 * smooth( 0, 0.62, s ) - 0.011 * Math.exp( - Math.pow( ( s - STRAP ) / 0.07, 2 ) ) + 0.003 * smooth( 0.86, 1, s );

function canopyPoint( k, t, s, o, out, i ) {

	const a = k / UMB.ribs * TAU, b = ( k + 1 ) / UMB.ribs * TAU, m = ( a + b ) / 2, sag = Math.sin( Math.PI * t ), c = shut( o );
	const se = s * ( 1 - 0.080 * Math.max( o, c ) * sag * s ), r = sample( ribR, se ), y = sample( ribY, se );
	const bulge = 0.012 * sag * Math.sin( Math.PI * Math.min( 1, se * 1.05 + 0.02 ) );
	let x = lerp( Math.sin( a ), Math.sin( b ), t ) * r + Math.sin( m ) * bulge, z = lerp( Math.cos( a ), Math.cos( b ), t ) * r + Math.cos( m ) * bulge;
	if ( c > 0 ) {

		const fold = 1 - Math.abs( 2 * t - 1 ), w = lerp( a, b, t ) + fold * ( 0.7 + 2.3 * se + 0.25 * Math.sin( k * 2.4 ) );
		const q = lerp( r, wound( se ) * ( 0.965 + 0.035 * Math.sin( k * 4.1 ) ), Math.sqrt( fold ) );
		x = lerp( x, Math.sin( w ) * q, c ); z = lerp( z, Math.cos( w ) * q, c );

	}

	out[ i ] = x; out[ i + 1 ] = y + bulge * 0.4 * o; out[ i + 2 ] = z;

}

// ---- solid parts: every one is a tube along a planar path; ref is the constant direction perpendicular to that plane

function tubes() {

	const list = [], X = [ 1, 0, 0 ], c = h => new THREE.Color( h );
	const line = ( pts, ref, sides, color ) => list.push( { path: () => pts, n: pts.length, ref, sides, color: c( color ) } );
	// handle: grip and crook
	const crook = [ [ 0, 0.075, 0, 0.0085 ], [ 0, 0.074, 0, 0.0118 ], [ 0, 0.03, 0, 0.0126 ], [ 0, - 0.05, 0, 0.0124 ] ];
	for ( let i = 1; i <= 12; i ++ ) { const a = Math.PI * i / 12; crook.push( [ 0, - 0.055 - Math.sin( a ) * 0.040, 0.040 - Math.cos( a ) * 0.040, 0.0120 ] ); }
	crook.push( [ 0, - 0.038, 0.080, 0.0120 ], [ 0, - 0.033, 0.080, 0.0090 ], [ 0, - 0.032, 0.080, 0.0001 ] );
	line( crook, X, 9, 0x24272e );
	line( [ [ 0, 0.07, 0, 0.0050 ], [ 0, UMB.apex, 0, 0.0050 ] ], X, 7, 0x8b939c );
	line( [ [ 0, UMB.apex - 0.020, 0, 0.0130 ], [ 0, UMB.apex - 0.002, 0, 0.0150 ], [ 0, UMB.apex + 0.004, 0, 0.0100 ], [ 0, UMB.apex + 0.018, 0, 0.0062 ], [ 0, UMB.tip - 0.006, 0, 0.0050 ], [ 0, UMB.tip, 0, 0.0002 ] ], X, 9, 0x2b2e36 );
	const run = o => lerp( UMB.runnerClosed, UMB.runnerOpen, o );
	list.push( { n: 4, ref: X, sides: 9, color: c( 0x2b2e36 ), path: o => [ [ 0, run( o ) - 0.042, 0, 0.0062 ], [ 0, run( o ) - 0.036, 0, 0.0088 ], [ 0, run( o ) + 0.004, 0, 0.0088 ], [ 0, run( o ) + 0.010, 0, 0.0110 ] ] } );
	for ( let k = 0; k < UMB.ribs; k ++ ) {

		const a = k / UMB.ribs * TAU, sn = Math.sin( a ), cs = Math.cos( a ), ref = [ cs, 0, - sn ];
		const at = ( s, r ) => { const q = Math.max( 0.004, sample( ribR, s ) - 0.002 ); return [ sn * q, sample( ribY, s ) - 0.0030, cs * q, r ]; };
		list.push( { n: 12, ref, sides: 4, color: c( 0xaab2ba ), path: () => { const p = []; for ( let i = 0; i < 11; i ++ ) p.push( at( i / 10 * 0.992, 0.0019 ) ); p.push( at( 1, 0.0032 ) ); return p; } } );
		list.push( { n: 2, ref, sides: 4, color: c( 0x99a1aa ), path: o => { const p = at( UMB.stretch, 0.0015 ); p[ 1 ] -= 0.003; return [ [ sn * 0.009, run( o ) + 0.004, cs * 0.009, 0.0015 ], p ]; } } );

	}

	return list;

}

export class Umbrella {

	constructor( shared, light ) {

		this.group = new THREE.Group();
		this.group.name = 'Umbrella';
		this.open = - 1;
		this.tips = Array.from( { length: UMB.ribs }, () => new THREE.Vector3() );
		// vinyl
		const nT = T.length, nS = S.length, n = UMB.ribs * nT * nS, aP = new Float32Array( n * 3 ), idx = [];
		for ( let k = 0, v = 0; k < UMB.ribs; k ++ ) for ( let j = 0; j < nT; j ++ ) for ( let i = 0; i < nS; i ++, v ++ ) {

			aP[ v * 3 ] = k; aP[ v * 3 + 1 ] = T[ j ]; aP[ v * 3 + 2 ] = S[ i ];
			if ( j < nT - 1 && i < nS - 1 ) idx.push( v, v + 1, v + nS, v + nS, v + 1, v + nS + 1 );

		}

		const g = this.vinyl = new THREE.BufferGeometry();
		g.setAttribute( 'position', new THREE.BufferAttribute( new Float32Array( n * 3 ), 3 ).setUsage( THREE.DynamicDrawUsage ) );
		g.setAttribute( 'normal', new THREE.BufferAttribute( new Float32Array( n * 3 ), 3 ).setUsage( THREE.DynamicDrawUsage ) );
		g.setAttribute( 'aP', new THREE.BufferAttribute( aP, 3 ) );
		g.setIndex( idx );
		this.canopy = new THREE.Mesh( g, vinylMaterial( shared ) );
		this.canopy.renderOrder = 6; this.canopy.name = 'umbrellaVinyl';
		// frame
		this.tubes = tubes();
		let nv = 0; const fi = [], col = [];
		for ( const t of this.tubes ) {

			t.base = nv;
			for ( let i = 0; i < t.n - 1; i ++ ) for ( let s = 0; s < t.sides; s ++ ) { const a = nv + i * t.sides + s, b = nv + i * t.sides + ( s + 1 ) % t.sides; fi.push( a, b, a + t.sides, b, b + t.sides, a + t.sides ); }
			for ( let i = 0; i < t.n * t.sides; i ++ ) col.push( t.color.r, t.color.g, t.color.b );
			nv += t.n * t.sides;

		}

		const f = this.frame = new THREE.BufferGeometry();
		f.setAttribute( 'position', new THREE.BufferAttribute( new Float32Array( nv * 3 ), 3 ).setUsage( THREE.DynamicDrawUsage ) );
		f.setAttribute( 'normal', new THREE.BufferAttribute( new Float32Array( nv * 3 ), 3 ).setUsage( THREE.DynamicDrawUsage ) );
		f.setAttribute( 'color', new THREE.Float32BufferAttribute( col, 3 ) );
		f.setAttribute( 'uv', new THREE.BufferAttribute( new Float32Array( nv * 2 ), 2 ) );
		f.setIndex( fi );
		this.solid = new THREE.Mesh( f, makeToonMaterial( light, { name: 'umbrellaFrame', vertexColors: true, shade: 0x9aa0b4, soft: 0.2, spec: 0.30, specPower: 30, rim: 0.22 } ) );
		this.solid.name = 'umbrellaFrame';
		this.group.add( this.solid, this.canopy );
		g.boundingSphere = new THREE.Sphere( new THREE.Vector3( 0, 0.55, 0 ), 0.75 );
		f.boundingSphere = new THREE.Sphere( new THREE.Vector3( 0, 0.4, 0 ), 0.8 );
		this.setOpen( 1 );

	}

	setOpen( o ) {

		if ( Math.abs( o - this.open ) < 1e-4 ) return;
		this.open = o;
		profile( o );
		// vinyl points and smooth normals per panel; wound up it is simply round
		const c1 = shut( o );
		const g = this.vinyl, P = g.attributes.position.array, N = g.attributes.normal.array, nT = T.length, nS = S.length;
		for ( let k = 0, v = 0; k < UMB.ribs; k ++ ) for ( let j = 0; j < nT; j ++ ) for ( let i = 0; i < nS; i ++, v += 3 ) canopyPoint( k, T[ j ], S[ i ], o, P, v );
		for ( let k = 0, v = 0; k < UMB.ribs; k ++ ) for ( let j = 0; j < nT; j ++ ) for ( let i = 0; i < nS; i ++, v ++ ) {

			const a = ( i < nS - 1 ? v + 1 : v ) * 3, b = ( i > 0 ? v - 1 : v ) * 3, c = ( j < nT - 1 ? v + nS : v ) * 3, d = ( j > 0 ? v - nS : v ) * 3;
			const ux = P[ a ] - P[ b ], uy = P[ a + 1 ] - P[ b + 1 ], uz = P[ a + 2 ] - P[ b + 2 ], wx = P[ c ] - P[ d ], wy = P[ c + 1 ] - P[ d + 1 ], wz = P[ c + 2 ] - P[ d + 2 ];
			const x = uy * wz - uz * wy, y = uz * wx - ux * wz, z = ux * wy - uy * wx, l = 1 / Math.max( 1e-9, Math.hypot( x, y, z ) );
			// the open canopy is lit as one dome, the panels only modulate it
			const dx = P[ v * 3 ], dy = P[ v * 3 + 1 ] - 0.04, dz = P[ v * 3 + 2 ], w = 0.62 * Math.min( 1, Math.max( 0, ( o - 0.5 ) / 0.4 ) ) / Math.hypot( dx, dy, dz ), m = ( x * dx + y * dy + z * dz < 0 ? - l : l ) * ( w > 0 ? 0.38 : 1 );
			const f = c1 / Math.max( 1e-6, Math.hypot( dx, dz ) ), g = 1 - c1;
			const nx = ( x * m + dx * w ) * g + dx * f, ny = ( y * m + dy * w ) * g + c1 * 0.10, nz = ( z * m + dz * w ) * g + dz * f, e = 1 / Math.max( 1e-9, Math.hypot( nx, ny, nz ) );
			N[ v * 3 ] = nx * e; N[ v * 3 + 1 ] = ny * e; N[ v * 3 + 2 ] = nz * e;

		}

		g.attributes.position.needsUpdate = g.attributes.normal.needsUpdate = true;
		// frame
		const F = this.frame.attributes.position.array, G = this.frame.attributes.normal.array;
		for ( const t of this.tubes ) {

			const p = t.path( o ), n = p.length, r = t.ref;
			for ( let i = 0; i < n; i ++ ) {

				const a = p[ Math.max( 0, i - 1 ) ], b = p[ Math.min( n - 1, i + 1 ) ];
				let x = b[ 0 ] - a[ 0 ], y = b[ 1 ] - a[ 1 ], z = b[ 2 ] - a[ 2 ]; const l = 1 / Math.max( 1e-9, Math.hypot( x, y, z ) );
				x *= l; y *= l; z *= l;
				const ux = y * r[ 2 ] - z * r[ 1 ], uy = z * r[ 0 ] - x * r[ 2 ], uz = x * r[ 1 ] - y * r[ 0 ];
				for ( let s = 0; s < t.sides; s ++ ) {

					const h = s / t.sides * TAU, c = Math.cos( h ), sn = - Math.sin( h ), v = ( t.base + i * t.sides + s ) * 3;
					for ( let q = 0; q < 3; q ++ ) { const d = r[ q ] * c + ( q === 0 ? ux : q === 1 ? uy : uz ) * sn; G[ v + q ] = d; F[ v + q ] = p[ i ][ q ] + d * p[ i ][ 3 ]; }

				}

			}

		}

		this.frame.attributes.position.needsUpdate = this.frame.attributes.normal.needsUpdate = true;
		for ( let k = 0; k < UMB.ribs; k ++ ) { const a = k / UMB.ribs * TAU, q = ribR[ M ]; this.tips[ k ].set( Math.sin( a ) * q, ribY[ M ] - 0.004, Math.cos( a ) * q ); }
		this.rimR = ribR[ M ]; this.rimY = ribY[ M ];
		this.canopy.material.uniforms.uOpen.value = o;

	}

}
