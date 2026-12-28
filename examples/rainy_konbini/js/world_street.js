// Everything around the shop: lot, pavements, road, poles and wires, the houses across the street and behind.
import * as THREE from 'three';
import { M, rodGeo, wireGeo, rng } from './world_util.js';
import { V, C, signInfo } from './world_kit.js';
import { addBike } from './world_bikes.js';

export function buildStreet( ctx ) {

	const { X, L, F, root, collide } = ctx;
	const R = rng( 42 );
	const g = ctx.kit( 'ground', { noReflect: true } );

	// ---------------------------------------------------------------- ground (road and lot at 0, pavements at 0.12)
	const surface = ( x0, x1, z0, z1, y ) => ctx.outdoorGround.push( { minX: x0, maxX: x1, minZ: z0, maxZ: z1, y } );
	g.flat( X.asphalt, 0xffffff, - 62, - 8, - 14, 8.7, 0 );
	g.flat( X.asphalt, 0xffffff, - 8, 62, 0, 8.7, 0 );
	g.flat( X.asphalt, 0xffffff, 8, 62, - 14, 0, 0 );
	g.flat( X.asphalt, 0xe9ebee, - 80, 80, 12.0, 22.0, 0 );
	g.flat( X.pave, 0xffffff, - 80, 80, 9.0, 11.85, 0.12 );
	g.flat( X.pave, 0xffffff, - 80, 80, 22.15, 25.9, 0.12 );
	g.geo( X.pave, 0xe4e4e2, new THREE.PlaneGeometry( 160, Math.hypot( 0.3, 0.12 ) ), M( 0, 0.06, 8.85, - Math.PI / 2 - Math.atan2( 0.12, 0.3 ) ) );
	g.geo( X.pave, 0xe4e4e2, new THREE.PlaneGeometry( 160, Math.hypot( 0.15, 0.12 ) ), M( 0, 0.06, 11.925, - Math.PI / 2 + Math.atan2( 0.12, 0.15 ) ) );
	g.flat( X.tactile, 0xffffff, - 80, 80, 9.62, 9.92, 0.124 );
	g.flat( X.tactile, 0xffffff, 1.2, 4.8, 11.25, 11.55, 0.124 );
	g.flat( X.tactile, 0xffffff, 1.2, 4.8, 22.45, 22.75, 0.124 );
	g.flat( X.tactile, 0xffffff, 2.85, 3.15, 9.92, 11.25, 0.124 );
	surface( - 18, 20, 0, 8.7, 0 ); surface( 8, 12.5, - 12, 0, 0 );
	surface( - 45, 45, 9, 11.85, 0.12 ); surface( - 45, 45, 12, 22, 0 ); surface( - 45, 45, 22.15, 25.5, 0.12 );

	// kerb stones with joints
	const s = ctx.kit( 'street' );
	const kerb = ( x0, x1, z0, z1, h = 0.14 ) => { g.bx( X.curb, 0xa9aaa7, x0, x1, 0, h, z0, z1 ); for ( let x = Math.ceil( x0 ); x < Math.min( x1, 30 ); x += 1 ) if ( x > - 30 ) g.bx( X.matte, 0x2b2d2f, x - 0.004, x + 0.004, 0, h + 0.001, z0 - 0.001, z1 + 0.001 ); };
	kerb( - 80, - 19.6, 11.85, 12.02 ); kerb( 11.4, 80, 11.85, 12.02 );
	g.bx( X.curb, 0x9b9d9b, - 19.6, 11.4, 0, 0.03, 11.98, 12.06 ); // dropped kerb along the lot
	kerb( - 80, 0.8, 21.98, 22.15 ); kerb( 5.2, 80, 21.98, 22.15 );
	g.bx( X.curb, 0x9b9d9b, 0.8, 5.2, 0, 0.13, 22.0, 22.15 );

	// ---------------------------------------------------------------- road paint
	const W = 0xc9cbc8;
	const P = ( x0, x1, z0, z1, col = W ) => g.flat( X.line, col, x0, x1, z0, z1, 0.004 );
	for ( const z of [ 12.32, 21.53 ] ) { P( - 80, 0.5, z, z + 0.14 ); P( 5.5, 80, z, z + 0.14 ); }
	for ( let x = - 80; x < 80; x += 9 ) if ( x + 5 < - 2 || x > 8 ) P( x, x + 5, 16.93, 17.07 );
	for ( let z = 12.65; z < 21.3; z += 0.9 ) P( 1.0, 5.0, z, z + 0.45 );
	P( - 0.75, - 0.35, 12.5, 16.9 ); P( 6.35, 6.75, 17.1, 21.5 );
	g.sign( X.road, 'rd_tomare', - 3.4, 0.005, 14.7, 0, { rx: - Math.PI / 2, rz: - Math.PI / 2 } );
	g.sign( X.road, 'rd_tomare', 9.4, 0.005, 19.3, 0, { rx: - Math.PI / 2, rz: Math.PI / 2 } );
	for ( const [ x, z ] of [ [ - 9.6, 15.2 ], [ 12.6, 18.7 ], [ 6.4, 6.4 ], [ - 22, 18.4 ], [ - 1.6, 7.4 ] ] ) g.sign( X.road, 'rd_manhole', x, 0.006, z, 0, { rx: - Math.PI / 2, rz: x } );

	// gratings: slots drawn as geometry. Rough bars: smooth ones mirror the shop and look like a dashed white line.
	// On the ground's list like the kerbs, or the pavement, which lies higher, would mirror them
	const grate = ( x, z, w, d ) => {

		g.flat( X.rubber, 0x0b0c0e, x - w / 2, x + w / 2, z - d / 2, z + d / 2, 0.005 );
		const n = Math.round( w / 0.07 );
		for ( let i = 0; i <= n; i ++ ) g.bx( X.rubber, 0x3a4046, x - w / 2 + i * w / n - 0.009, x - w / 2 + i * w / n + 0.009, 0, 0.012, z - d / 2, z + d / 2 );

	};

	for ( const x of [ - 26, - 12, 8, 22 ] ) { grate( x, 12.24, 0.8, 0.3 ); grate( x + 3, 21.76, 0.8, 0.3 ); }
	grate( - 4.5, 8.5, 29, 0.18 );

	// ---------------------------------------------------------------- street lamps
	const lamp = ( x, z, dir, lit = true ) => {

		const zz = z + dir * 1.7;
		s.cyl( X.paint, 0x7b8187, 0.055, 0.085, 6.7, 12, x, 0.12 + 3.35, z );
		s.cyl( X.concrete, 0x77797c, 0.17, 0.19, 0.24, 12, x, 0.24, z );
		s.tube( X.paint, 0x7b8187, [ V( x, 6.7, z ), V( x, 7.05, z + dir * 0.18 ), V( x, 7.2, z + dir * 0.75 ), V( x, 7.18, z + dir * 1.45 ) ], 0.042, 18, 8 );
		s.rbox( X.paint, 0x5e646a, 0.28, 0.09, 0.62, x, 7.15, zz, 0.03 );
		if ( lit ) {

			s.box( L.lamp, ctx.hdr( 4.2, 4.7, 5.4 ), 0.2, 0.012, 0.46, x, 7.1, zz );
			ctx.lamps.push( { position: V( x, 7.05, zz ), target: V( x, 0, zz + dir * 0.2 ), color: new THREE.Color( 0xcfe0ff ), power: 46, angle: 1.08, blend: 0.85, size: 0.14 } );

		}

		collide( x - 0.18, x + 0.18, z - 0.18, z + 0.18, 7.1 );

	};

	lamp( - 12.2, 11.6, 1 ); lamp( 19.5, 11.6, 1 ); lamp( - 31, 11.6, 1 ); lamp( 42, 11.6, 1 ); lamp( 6.1, 22.6, - 1 );

	// ---------------------------------------------------------------- poles and wires
	const poles = {};
	const pole = ( id, x, z, { transformer = false, ads = false, small = false } = {} ) => {

		s.cyl( X.concrete, 0x9b9b95, 0.13, 0.19, 11.6, 14, x, 5.9, z );
		for ( let i = 0; i < 8; i ++ ) s.cyl( X.paint, i % 2 ? 0x141518 : 0xb8912a, 0.197, 0.199, 0.2, 14, x, 0.62 + i * 0.2, z );
		const arm = ( y, len, n ) => {

			s.box( X.metal, 0x5b6066, 0.09, 0.09, len, x, y, z );
			const pts = [];
			for ( let i = 0; i < n; i ++ ) {

				const pz = z - len / 2 + 0.1 + i * ( len - 0.2 ) / ( n - 1 );
				s.cyl( X.gloss, 0xd9d9d2, 0.032, 0.05, 0.16, 8, x, y + 0.13, pz );
				s.cyl( X.gloss, 0xd9d9d2, 0.062, 0.062, 0.02, 10, x, y + 0.1, pz );
				pts.push( V( x, y + 0.2, pz ) );

			}

			for ( const o of [ - 1, 1 ] ) s.rod( X.metal, 0x5b6066, V( x, y - 0.6, z ), V( x, y, z + o * len * 0.35 ), 0.016, 4 );
			return pts;

		};

		const p = poles[ id ] = { x, z, top: arm( 11.2, 1.9, 3 ), mid: arm( 10.2, 1.4, 2 ), tel: [ V( x, 7.2, z ), V( x, 6.6, z ) ] };
		for ( const y of [ 7.2, 6.6 ] ) s.cyl( X.metal, 0x44494e, 0.2, 0.2, 0.05, 12, x, y, z );
		for ( let i = 0; i < 14; i ++ ) { const y = 2.5 + i * 0.42, a = ( i % 2 ) * Math.PI + 0.5; s.rod( X.metal, 0x8a8f94, V( x, y, z ), V( x + Math.cos( a ) * 0.3, y, z + Math.sin( a ) * 0.3 ), 0.01, 4 ); }
		if ( transformer ) for ( const o of [ - 0.52, 0.52 ] ) {

			s.cyl( X.paint, 0xa4aaac, 0.27, 0.27, 0.82, 18, x + o, 8.55, z );
			s.cyl( X.paint, 0xa4aaac, 0.29, 0.29, 0.05, 18, x + o, 8.98, z );
			for ( const q of [ - 0.1, 0.1 ] ) { s.cyl( X.gloss, 0xd9d9d2, 0.022, 0.034, 0.15, 7, x + o, 9.08, z + q ); s.wire( X.rubber, 0x101113, V( x + o, 9.16, z + q ), V( x, 10.2, z + q * 4 ), 0.08, 0.006, 8 ); }
			s.box( X.metal, 0x5b6066, 0.6, 0.06, 0.07, x + o * 0.5, 8.2, z );

		}

		if ( ads ) for ( const [ key, o ] of [ [ 'dp_1', - 1 ], [ 'dp_2', 1 ] ] ) {

			s.box( X.paint, 0xcfd0cb, 0.42, 1.3, 0.02, x + o * 0.42, 3.4, z );
			for ( const f of [ - 1, 1 ] ) s.sign( X.print, key, x + o * 0.42, 3.4, z + f * 0.0115, f < 0 ? Math.PI : 0, { w: 0.4, h: 1.27 } );
			for ( const y of [ 2.85, 3.95 ] ) s.rod( X.metal, 0x8a8f94, V( x, y, z ), V( x + o * 0.62, y, z ), 0.012, 5 );

		}

		s.sign( X.print, 'dp_plate', x, 2.42, z + 0.2, 0 );
		if ( small ) { // LED lamp bracketed to the pole

			s.rod( X.paint, 0x9aa0a4, V( x, 4.7, z ), V( x, 5.0, z + small * 0.7 ), 0.02, 6 );
			s.rbox( X.paint, 0xb9bdbf, 0.2, 0.07, 0.42, x, 5.02, z + small * 0.85, 0.02, 0, small * 0.2 );
			s.box( L.lamp, ctx.hdr( 3.2, 3.4, 3.6 ), 0.14, 0.01, 0.3, x, 4.98, z + small * 0.86, 0, small * 0.2 );
			ctx.lamps.push( { position: V( x, 4.94, z + small * 0.87 ), target: V( x, 0, z + small * 1.4 ), color: new THREE.Color( 0xdfe8ff ), power: 9, angle: 1.0, blend: 0.9, size: 0.1 } );

		}

		collide( x - 0.24, x + 0.24, z - 0.24, z + 0.24, 11.7 );
		return p;

	};

	pole( 'A', - 9.6, 11.45, { transformer: true, ads: true } );
	pole( 'B', 11.4, 23.3, { ads: true, small: - 1 } );
	pole( 'C', 26, 11.45 );
	pole( 'D', - 23, 23.3, { small: - 1 } );
	pole( 'E', - 42, 11.45 );
	pole( 'F', 44, 23.3 );
	const span = ( a, b, sag ) => {

		const p = poles[ a ], q = poles[ b ], w = ( u, v, d, r ) => s.wire( X.rubber, 0x0c0d0f, u, v, d, r, 26 );
		p.top.forEach( ( u, i ) => w( u, q.top[ i ], sag, 0.011 ) );
		p.mid.forEach( ( u, i ) => w( u, q.mid[ i ], sag * 0.9, 0.013 ) );
		w( p.tel[ 0 ], q.tel[ 0 ], sag * 1.3, 0.028 ); w( p.tel[ 1 ], q.tel[ 1 ], sag * 1.5, 0.02 );

	};

	span( 'E', 'A', 0.8 ); span( 'A', 'C', 0.95 ); span( 'D', 'B', 0.95 ); span( 'B', 'F', 0.9 ); span( 'D', 'A', 0.6 ); span( 'A', 'B', 0.7 );
	const drop = ( a, b, sag ) => s.wire( X.rubber, 0x0c0d0f, a, b, sag, 0.009, 18 );
	drop( V( - 9.6, 7.2, 11.45 ), V( - 7.9, 4.2, - 0.5 ), 0.6 ); drop( V( - 9.6, 6.6, 11.45 ), V( - 7.8, 4.2, - 0.8 ), 0.75 );
	drop( V( - 9.6, 6.6, 11.45 ), V( - 13.5, 5.9, - 6.9 ), 0.8 ); drop( V( 11.4, 7.2, 23.3 ), V( 5, 6.4, 25.7 ), 0.3 ); drop( V( 11.4, 6.6, 23.3 ), V( - 2, 6.2, 25.7 ), 0.5 );

	// ---------------------------------------------------------------- corner mirror
	{

		const x = 10.6, z = 11.5, m = M( x, 2.95, z, 0.14, - 2.2, 0 );
		s.cyl( X.paint, 0xb4622a, 0.038, 0.038, 3.0, 10, x, 1.6, z );
		s.geo( X.chrome, 0xdfe6ea, new THREE.SphereGeometry( 1.1, 24, 8, 0, Math.PI * 2, 0, 0.36 ).applyMatrix4( M( 0, 0, - 1.0, Math.PI / 2 ) ), m );
		s.geo( X.paint, 0xb4622a, new THREE.TorusGeometry( 0.4, 0.03, 8, 32 ).applyMatrix4( M( 0, 0, 0.02 ) ), m );
		s.geo( X.paint, 0x8c4a20, new THREE.CylinderGeometry( 0.4, 0.4, 0.05, 28 ).applyMatrix4( M( 0, 0, - 0.02, Math.PI / 2 ) ), m );
		collide( x - 0.1, x + 0.1, z - 0.1, z + 0.1, 3.4 );

	}

	// ---------------------------------------------------------------- pedestrian rails
	const rail = ( x0, x1, z, y ) => {

		const n = Math.max( 1, Math.round( ( x1 - x0 ) / 2 ) );
		for ( const h of [ 0.42, 0.78 ] ) s.rod( X.paint, 0xc9ccca, V( x0, y + h, z ), V( x1, y + h, z ), 0.024, 7 );
		for ( let i = 0; i <= n; i ++ ) s.rod( X.paint, 0xc9ccca, V( x0 + i * ( x1 - x0 ) / n, y - 0.05, z ), V( x0 + i * ( x1 - x0 ) / n, y + 0.8, z ), 0.03, 7, false );
		collide( x0, x1, z - 0.05, z + 0.05, 0.9 );

	};

	rail( - 34, - 20.4, 11.72, 0.12 ); rail( 12.2, 33, 11.72, 0.12 ); rail( - 15, 0.2, 22.32, 0.12 ); rail( 6.7, 21, 22.32, 0.12 );

	// ---------------------------------------------------------------- lot boundary: block wall, mesh fence, old banner
	const bwall = ( x0, x1, z0, z1, h ) => { s.bx( X.block, 0xb9bab4, x0, x1, 0, h, z0, z1 ); s.bx( X.concrete, 0x8d8f8b, x0 - 0.02, x1 + 0.02, h, h + 0.06, z0 - 0.02, z1 + 0.02 ); };
	bwall( - 19.6, - 8.5, - 1.75, - 1.6, 1.4 );
	bwall( - 19.75, - 19.6, - 1.75, 8.5, 1.2 );
	const fence = ( x0, x1, z, y0, y1 ) => {

		const n = Math.round( ( x1 - x0 ) / 1.85 );
		for ( let i = 0; i <= n; i ++ ) s.rod( X.paint, 0x6d7a72, V( x0 + i * ( x1 - x0 ) / n, y0, z ), V( x0 + i * ( x1 - x0 ) / n, y1, z ), 0.022, 6 );
		for ( const y of [ y0 + 0.05, ( y0 + y1 ) / 2, y1 - 0.03 ] ) s.rod( X.paint, 0x6d7a72, V( x0, y, z ), V( x1, y, z ), 0.012, 5 );
		for ( let x = x0; x < x1; x += 0.09 ) s.rod( X.paint, 0x6d7a72, V( x, y0, z ), V( x, y1, z ), 0.0035, 3 );

	};

	fence( - 19.6, - 8.5, - 1.675, 1.45, 2.5 );
	s.sign( X.decal, 'fence_banner', - 14.9, 1.98, - 1.64, 0, { h: 0.95, w: 0.95 * signInfo( 'fence_banner' ).w / signInfo( 'fence_banner' ).h } );
	collide( - 19.8, - 8.4, - 1.8, - 1.5, 2.6 ); collide( - 19.8, - 19.5, - 1.8, 8.6, 1.4 );
	// lamps on the fence posts: for the notice, the hedge and the parked car
	for ( const x of [ - 10.4, - 16.6 ] ) {

		s.rod( X.paint, 0x9aa0a4, V( x, 1.4, - 1.72 ), V( x, 4.3, - 1.72 ), 0.03, 7 );
		s.rod( X.paint, 0x9aa0a4, V( x, 4.28, - 1.72 ), V( x, 4.42, - 1.0 ), 0.02, 6 );
		s.rbox( X.paint, 0xb9bdbf, 0.2, 0.07, 0.4, x, 4.43, - 0.86, 0.02, 0, 0.16 );
		s.box( L.lamp, ctx.hdr( 3.2, 3.5, 3.9 ), 0.14, 0.01, 0.28, x, 4.39, - 0.85, 0, 0.16 );
		ctx.lamps.push( { position: V( x, 4.35, - 0.84 ), target: V( x, 0, - 0.35 ), color: new THREE.Color( 0xd6e4ff ), power: 15, angle: 1.15, blend: 0.9, size: 0.12 } );

	}

	s.bx( X.block, 0xb9bab4, - 8.5, - 8.35, 0, 1.4, - 12, - 1.6 );
	// gate in the gap beside the shop
	s.bx( X.paint, 0x59635d, - 8.35, - 8.0, 0.08, 1.7, - 1.0, - 0.96 );
	collide( - 8.6, - 7.9, - 1.8, - 0.9, 2 );

	// ---------------------------------------------------------------- plants: picture cards
	const T4 = 1400, card = ( rect, h, x, z, ry = 0, col = 0xffffff, y = 0 ) => {

		const [ a, b, c, d ] = rect, w = h * ( c - a ) / ( d - b );
		s.pic( F.trees, [ a / T4, 1 - d / T4, c / T4, 1 - b / T4 ], w, h, x, y + h / 2, z, ry, { col } );

	};

	const ZEL = [ 20, 36, 548, 917 ], CAM = [ 508, 242, 1044, 917 ], GIN = [ 1028, 40, 1380, 917 ], HEDGE = [ 34, 1048, 970, 1290 ], BUSH = [ 1042, 1022, 1348, 1300 ];
	const tree = ( r, h, x, z, a = 0.2, col = 0xffffff ) => { card( r, h, x, z, a, col ); card( r, h * 0.96, x, z + 0.05, a + Math.PI / 2, col ); };
	tree( ZEL, 8.6, - 12.2, - 4.0, 0.15, 0x6a706e ); tree( CAM, 5.6, - 17.4, - 3.6, - 0.3, 0x5c6361 ); tree( CAM, 4.4, - 10.1, - 3.9, 0.7, 0x565d5b ); // nothing may reach x = -8: the wall of the shop is thin
	tree( ZEL, 9.4, - 23.5, 3.4, 0.5, 0x545b5a );
	for ( const x of [ - 17.6, - 14.5, - 11.4, - 10.45 ] ) card( HEDGE, 0.95, x, - 1.98, 0, 0x676e6b, 1.0 );
	for ( const [ x, z, h ] of [ [ - 20.6, 8.0, 0.9 ], [ - 21.6, 8.1, 0.7 ], [ 13.2, 3.1, 0.75 ], [ 18.6, 3.0, 0.7 ] ] ) card( BUSH, h, x, z, 0, 0x6f7673 );
	tree( GIN, 6.4, 30, 9.6, 0.2, 0x605c56 );

	// ================================================================ houses
	const H = ctx.kit( 'houses' );
	/** picture front with plain sides. px box in the half-size sheet; `mpp` = metres per pixel */
	const PH = { a: 528, b: 537, c: 501 }, SHEET = 1344;
	const house = ( mat, key, [ px0, px1, top ], mpp, x, z, { depth = 7, back = false, side = 0x1b2129, tint = 0xffffff } = {} ) => {

		const w = ( px1 - px0 ) * mpp, h = ( PH[ key ] - top ) * mpp, dir = back ? - 1 : 1;
		H.pic( mat, [ px0 / SHEET, 0, px1 / SHEET, 1 - top / PH[ key ] ], w, h, x, h / 2, z, back ? Math.PI : 0, { col: tint } );
		H.bx( F.plain, side, x - w / 2, x + w / 2, 0, h - 0.02, back ? z + 0.01 : z - depth, back ? z + depth : z - 0.01 );
		return { w, h, dir };

	};

	// ---- across the street: one picture, cut into its houses, with the pieces that stick out as real boxes
	{

		const Z = 25.75, m = 1 / 48, X0 = 13.7, px = p => X0 - p * m, py = p => ( 528 - p ) * m + 0.1;
		for ( const [ a, b, t ] of [ [ 18, 332, 8 ], [ 338, 570, 160 ], [ 572, 826, 154 ], [ 828, 1056, 138 ], [ 1062, 1330, 26 ] ] ) {

			H.pic( F.a, [ a / SHEET, 0, b / SHEET, 1 - t / 528 ], ( b - a ) * m, ( 528 - t ) * m, px( ( a + b ) / 2 ), ( 528 - t ) * m / 2 + 0.1, Z, Math.PI );
			H.bx( F.plain, 0x181d24, px( b ) + 0.03, px( a ) - 0.03, 0, ( 528 - t ) * m + 0.05, Z + 0.02, Z + 8 );

		}

		// everything that sticks out: put away while the camera itself stands inside the wall
		const FF = ctx.kit( 'farfront' );
		/** pull a rectangle of the picture out of the wall */
		const pop = ( a, b, t, u, d, side = 0x14181e, z = Z ) => {

			const w = ( b - a ) * m, h = ( u - t ) * m, x = px( ( a + b ) / 2 ), y = py( ( t + u ) / 2 );
			FF.pic( F.a, [ a / SHEET, 1 - u / 528, b / SHEET, 1 - t / 528 ], w, h, x, y, z - d, Math.PI );
			FF.bx( F.plain, side, x - w / 2, x + w / 2, y - h / 2, y + h / 2, z - d + 0.004, z );

		};

		pop( 374, 532, 337, 374, 0.12, 0x3a2712 ); pop( 614, 783, 337, 374, 0.12, 0x3a2712 );				// name boards
		pop( 838, 1053, 322, 378, 0.22, 0x23282f );
		for ( const [ a, b, t, u ] of [ [ 350, 392, 297, 328 ], [ 262, 297, 95, 125 ], [ 262, 297, 214, 243 ], [ 846, 880, 288, 319 ], [ 1002, 1038, 288, 318 ], [ 1088, 1130, 287, 319 ] ] ) pop( a, b, t, u, 0.32, 0x20262d );
		// little roofs over the ground floor
		for ( const [ a, b ] of [ [ 340, 566 ], [ 578, 820 ] ] ) {

			const w = ( b - a ) * m, x = px( ( a + b ) / 2 );
			FF.geo( F.plain, 0x20262c, new THREE.BoxGeometry( w, 0.05, 0.86 ), M( x, 3.06, Z - 0.38, - 0.34 ) );
			for ( let i = 0; i <= w / 0.24; i ++ ) FF.geo( F.plain, 0x2c343b, new THREE.CylinderGeometry( 0.035, 0.035, 0.86, 5 ), M( x - w / 2 + 0.05 + i * 0.24, 3.09, Z - 0.38, Math.PI / 2 - 0.34 ) );
			FF.bx( F.plain, 0x15110d, x - w / 2, x + w / 2, 2.86, 2.93, Z - 0.79, Z - 0.75 );

		}

		// noren
		const noren = ( a, b, key ) => { const w = ( b - a ) * m, n = 5; for ( let i = 0; i < n; i ++ ) FF.pic( F.a, [ ( a + ( b - a ) * i / n ) / SHEET, 1 - 437 / 528, ( a + ( b - a ) * ( i + 0.97 ) / n ) / SHEET, 1 - 401 / 528 ], w / n * 0.97, 0.74, px( a + ( b - a ) * ( i + 0.5 ) / n ), 2.28, Z - 0.42 + ( i % 2 ) * 0.02, Math.PI, { rx: 0.05 } ); void key; };
		noren( 386, 502 ); noren( 615, 722 );
		FF.pic( F.a, [ 615 / SHEET, 1 - 437 / 528, 722 / SHEET, 1 - 401 / 528 ], 116 * m, 36 * m, px( 444 ), py( 419 ), Z - 0.012, Math.PI ); // plain cloth over the painted name, or it would be there twice
		// the paper lantern and the globe glow where they are painted
		const glow = ( cx, cy, w, h, r ) => {

			const s = new THREE.Shape(), x = w / 2 * m, y = h / 2 * m, k = r * m;
			s.absarc( x - k, y - k, k, 0, Math.PI / 2 ); s.absarc( k - x, y - k, k, Math.PI / 2, Math.PI ); s.absarc( k - x, k - y, k, Math.PI, Math.PI * 1.5 ); s.absarc( x - k, k - y, k, Math.PI * 1.5, Math.PI * 2 );
			const geo = new THREE.ShapeGeometry( s, 8 ), p = geo.attributes.position;
			for ( let i = 0; i < p.count; i ++ ) geo.attributes.uv.setXY( i, ( cx + p.getX( i ) / m ) / SHEET, 1 - ( cy - p.getY( i ) / m ) / 528 );
			FF.geo( F.a, ctx.hdr( 1.5, 1.35, 1.1 ), geo, M( px( cx ), py( cy ), Z - 0.015, 0, Math.PI, 0 ) );

		};

		glow( 537.5, 427.6, 24.6, 42, 7.4 ); glow( 764.9, 416.3, 16, 16, 7.9 );
		// clinic: projecting sign, readable from both sides
		{

			const x = px( 1300 ), r = [ 350 / SHEET, 1 - 149.5 / 528, 388 / SHEET, 1 - 7 / 528 ]; // its face waits in the sky of the sheet
			FF.box( F.plain, 0x2c343d, 0.14, 2.2, 0.62, x, 5.7, Z - 0.42 );
			for ( const o of [ - 1, 1 ] ) FF.pic( F.a, r, 0.56, 2.1, x + o * 0.075, 5.7, Z - 0.42, o * Math.PI / 2, { col: ctx.hdr( 1.15, 1.15, 1.15 ) } );

		}

		ctx.farFront = FF.build( root );

		// ground colour of the light that leaves the shop fronts comes from the pictures themselves (bake)
		const BM = { rubber: X.rubber, chrome: X.chrome, extPaint: X.paint, metal: X.metal, extPlastic: X.paint, emit: L.small };
		const s2 = ctx.kit( 'farside' );
		for ( const [ x, a, c, i ] of [ [ 9.4, 1.35, 0x57646e, 4 ], [ 10.1, 1.5, 0x7a3a31, 5 ], [ 10.8, 1.42, 0x3e4a44, 6 ] ] ) addBike( s2.B, BM, M( x, 0.12, 24.95, 0, Math.PI / 2 + a - 1.4, 0 ), c, 0, i );
		for ( const [ p, h ] of [ [ 516, 0.62 ], [ 543, 0.72 ], [ 362, 0.9 ], [ 598, 0.6 ], [ 790, 1.35 ], [ 1016, 1.25 ], [ 1275, 1.0 ] ] ) {

			const x = px( p );
			s2.cyl( X.matte, 0x6b4a38, 0.15, 0.11, 0.26, 12, x, 0.25, Z - 0.42 );
			s2.pic( F.trees, [ BUSH[ 0 ] / T4, 1 - BUSH[ 3 ] / T4, BUSH[ 2 ] / T4, 1 - BUSH[ 1 ] / T4 ], h * 0.9, h, x, 0.3 + h / 2, Z - 0.42, Math.PI, { col: 0xc8d0cc } );
			s2.pic( F.trees, [ BUSH[ 0 ] / T4, 1 - BUSH[ 3 ] / T4, BUSH[ 2 ] / T4, 1 - BUSH[ 1 ] / T4 ], h * 0.9, h, x, 0.3 + h / 2, Z - 0.42, Math.PI / 2, { col: 0xa8b0ac } );

		}

		// bus stop
		{

			const x = - 8.6, z = 23.05;
			s2.cyl( X.concrete, 0x7a7c7e, 0.28, 0.3, 0.14, 18, x, 0.19, z );
			for ( const [ y, h ] of [ [ 0.64, 0.96 ], [ 1.95, 0.46 ] ] ) s2.cyl( X.paint, 0xcfd1cf, 0.032, 0.032, h, 10, x, y, z ); // the pole ends at the boards, it does not run across them
			for ( const o of [ - 1, 1 ] ) s2.sign( X.print, 'bs_head', x, 2.42, z + o * 0.014, o < 0 ? Math.PI : 0 );
			s2.box( X.paint, 0xd5d7d5, 0.46, 0.62, 0.05, x, 1.42, z );
			for ( const o of [ - 1, 1 ] ) s2.sign( X.print, 'bs_table', x, 1.42, z + o * 0.028, o < 0 ? Math.PI : 0 );
			for ( const y of [ 0.52, 0.57 ] ) s2.bx( X.matte, 0x5c4632, x + 0.9, x + 2.4, y, y + 0.03, z + 0.5 + ( y - 0.52 ) * 3, z + 0.66 + ( y - 0.52 ) * 3 );
			for ( const o of [ 1.0, 2.3 ] ) s2.bx( X.metal, 0x55595e, x + o - 0.03, x + o + 0.03, 0.12, 0.53, z + 0.52, z + 0.8 );
			collide( x - 0.3, x + 0.3, z - 0.3, z + 0.3, 2.6 ); collide( x + 0.9, x + 2.4, z + 0.45, z + 0.85, 0.7 );

		}

		collide( 9.0, 11.2, 24.2, 25.7, 1.1 );
		s2.build( root );

		// further along
		house( F.b, 'b', [ 606, 852, 258 ], 0.0235, 17.2, Z, { back: true } );
		house( F.b, 'b', [ 1122, 1336, 287 ], 0.025, 23.1, Z, { back: true } );
		house( F.b, 'b', [ 12, 318, 10 ], 0.037, 32, Z + 0.4, { back: true, tint: 0xd0d6de } );
		house( F.b, 'b', [ 12, 318, 10 ], 0.037, - 20.6, Z + 0.3, { back: true, tint: 0xd8dee6 } );
		house( F.b, 'b', [ 336, 594, 153 ], 0.026, - 30.2, Z, { back: true, tint: 0xccd2da } );
		house( F.b, 'b', [ 862, 1112, 82 ], 0.031, - 38.6, Z, { back: true, tint: 0xb8c0ca } );
		house( F.b, 'b', [ 862, 1112, 82 ], 0.031, 42.6, Z, { back: true, tint: 0xb8c0ca } );

	}

	// ---- left of the lot
	house( F.c, 'c', [ 2, 872, 64 ], 1 / 70, - 15.6, - 7.2, { depth: 6 } );
	house( F.c, 'c', [ 884, 1326, 0 ], 1 / 64, - 23.4, 1.2, { depth: 9, side: 0x14161a } );
	{

		const x = - 19.93, h = 5.1;
		H.bx( X.concrete, 0x7f7c74, x - 0.04, x + 0.02, 0, h, - 7.7, 1.16 );
		H.bx( X.concrete, 0x5d5a55, x - 0.03, x + 0.05, 0, 0.7, - 7.7, 1.17 );
		for ( const z of [ 0.75, - 4.2 ] ) H.rod( X.paint, 0x6a6d6c, V( x + 0.08, 0, z ), V( x + 0.08, h, z ), 0.04, 7 );
		H.bx( X.metal, 0x4b4f52, x + 0.01, x + 0.05, 2.9, 3.9, - 2.6, - 1.3 );
		// curtains, lit from the room: folds, a gap in the middle, darker towards the floor
		for ( let i = 0; i < 26; i ++ ) {

			const z = - 2.52 + ( i + 0.5 ) * 1.14 / 26, gap = Math.abs( i - 12.5 ) < 1 ? 1.7 : 1, v = ( 0.55 + 0.45 * Math.abs( Math.sin( i * 1.9 + 0.7 ) ) ) * gap;
			H.bx( L.small, ctx.hdr( 0.150 * v, 0.092 * v, 0.040 * v ), x + 0.045, x + 0.056, 3.38, 3.83, z - 0.0225, z + 0.0225 );
			H.bx( L.small, ctx.hdr( 0.105 * v, 0.062 * v, 0.027 * v ), x + 0.045, x + 0.056, 2.97, 3.38, z - 0.0225, z + 0.0225 );

		}

		H.bx( X.metal, 0x4b4f52, x + 0.045, x + 0.075, 2.9, 3.9, - 1.97, - 1.93 ); H.bx( X.metal, 0x4b4f52, x + 0.045, x + 0.07, 3.36, 3.39, - 2.56, - 1.34 );
		H.bx( X.concrete, 0x8f8c84, x, x + 0.12, 2.82, 2.9, - 2.68, - 1.22 );
		ctx.condenser( H, x + 0.3, 0.02, - 3.2, Math.PI / 2 );
		H.rod( X.paint, 0x8a8d8b, V( x + 0.06, 0.5, - 2.95 ), V( x + 0.06, 2.8, - 2.95 ), 0.03, 6 );

	}

	H.pic( F.c, [ 1230 / SHEET, 1 - 498 / 501, 1312 / SHEET, 1 - 425 / 501 ], 0.95, 0.85, - 20.5, 0.43, 1.75, 0.2 );
	house( F.b, 'b', [ 12, 318, 10 ], 0.037, - 33.6, 0.4, { tint: 0xc4ccd6 } );
	house( F.b, 'b', [ 336, 594, 153 ], 0.026, - 43.6, 0.4, { tint: 0xaab2bc } );
	collide( - 27, - 19.7, - 8, 1.3, 6 );

	// ---- right of the shop
	{

		const a = house( F.b, 'b', [ 336, 594, 153 ], 0.0262, 15.9, 2.55, { depth: 14 } );
		const x0 = 15.9 - a.w / 2;
		// the wall that faces the shop is near enough to need the real thing
		H.bx( X.concrete, 0x9a9da0, x0 - 0.03, x0 + 0.05, 0, a.h, - 12, 2.5 );
		H.bx( X.matte, 0x565b60, x0 - 0.06, x0 + 0.02, a.h - 0.14, a.h + 0.05, - 12, 2.56 );
		for ( const z of [ 1.9, - 4.6, - 9.8 ] ) { H.rod( X.paint, 0x858a8d, V( x0 - 0.1, 0, z ), V( x0 - 0.1, a.h, z ), 0.045, 7 ); for ( let y = 0.8; y < a.h; y += 1.7 ) H.box( X.metal, 0x6d7276, 0.12, 0.03, 0.12, x0 - 0.08, y, z ); }
		for ( let i = 0; i < 4; i ++ ) {

			const z = - 1.2 - i * 0.62;
			H.rbox( X.paint, 0xb7b9b3, 0.2, 0.34, 0.3, x0 - 0.14, 1.15, z, 0.02 );
			H.cyl( X.gloss, 0x0e1114, 0.075, 0.075, 0.02, 14, x0 - 0.25, 1.2, z, 0, 0, Math.PI / 2 );
			H.rod( X.metal, 0x8d9296, V( x0 - 0.1, 0, z ), V( x0 - 0.1, 0.98, z ), 0.018, 6 );

		}

		for ( const [ z, y ] of [ [ 0.6, 0.02 ], [ - 6.4, 0.02 ], [ - 7.6, 0.02 ], [ - 6.4, 3.4 ] ] ) { ctx.condenser( H, x0 - 0.24, y, z, - Math.PI / 2 ); H.rod( X.paint, 0x9a9d9b, V( x0 - 0.06, y + 0.4, z + 0.32 ), V( x0 - 0.06, y + 2.2, z + 0.32 ), 0.03, 6 ); }
		for ( const [ z, y ] of [ [ - 2.4, 3.4 ], [ - 2.4, 6.6 ], [ - 7.2, 6.6 ] ] ) {

			H.bx( X.metal, 0x55595e, x0 - 0.05, x0 - 0.02, y, y + 0.95, z - 0.6, z + 0.6 );
			if ( z < - 5 ) { H.bx( X.gloss, 0x0f141a, x0 - 0.06, x0 - 0.045, y + 0.05, y + 0.9, z - 0.55, z + 0.55 ); continue; }
			// lit from the room, behind curtains: folds and a gap
			const lit = y > 6 ? 1.5 : 1;
			for ( let i = 0; i < 24; i ++ ) {

				const c = z - 0.55 + ( i + 0.5 ) * 1.1 / 24, v = lit * ( 0.55 + 0.45 * Math.abs( Math.sin( i * 1.7 + y ) ) ) * ( Math.abs( i - 13.5 ) < 1 ? 1.6 : 1 );
				H.bx( L.small, ctx.hdr( 0.20 * v, 0.125 * v, 0.055 * v ), x0 - 0.06, x0 - 0.045, y + 0.42, y + 0.9, c - 0.023, c + 0.023 );
				H.bx( L.small, ctx.hdr( 0.14 * v, 0.084 * v, 0.036 * v ), x0 - 0.06, x0 - 0.045, y + 0.05, y + 0.42, c - 0.023, c + 0.023 );

			}

			H.bx( X.metal, 0x4b4f52, x0 - 0.075, x0 - 0.045, y, y + 0.95, z - 0.02, z + 0.02 );

		}

		// small lamp over the back door of the alley
		H.rbox( X.paint, 0x8a8f93, 0.14, 0.16, 0.3, x0 - 0.1, 2.75, - 3.6, 0.03 );
		H.box( L.small, ctx.hdr( 2.6, 2.3, 1.7 ), 0.02, 0.1, 0.24, x0 - 0.18, 2.74, - 3.6 );
		ctx.lamps.push( { position: V( x0 - 0.3, 2.65, - 3.6 ), target: V( x0 - 1.2, 0, - 3.6 ), color: new THREE.Color( 0xffdfb0 ), power: 6, angle: 1.3, blend: 1, size: 0.12 } );
		H.bx( X.paint, 0x5d6a66, x0 - 0.05, x0 - 0.01, 0.05, 2.1, - 4.1, - 3.1 );
		// and a cold one at the corner, for the meters
		H.rbox( X.paint, 0x8a8f93, 0.16, 0.12, 0.34, x0 - 0.1, 3.15, 0.9, 0.03 );
		H.box( L.small, ctx.hdr( 2.4, 2.7, 3.2 ), 0.1, 0.02, 0.26, x0 - 0.12, 3.08, 0.9 );
		ctx.lamps.push( { position: V( x0 - 0.3, 3.0, 0.9 ), target: V( x0 - 0.75, 0, 0.9 ), color: new THREE.Color( 0xd6e4ff ), power: 7, angle: 1.3, blend: 1, size: 0.12 } );
		collide( x0 - 0.5, 27, - 12, 2.6, 9 );
		s.bx( X.block, 0xb2b3ae, 8.0, x0, 0, 1.9, - 12.2, - 12.05 );
		collide( 8, x0, - 12.3, - 12, 2 );
		house( F.b, 'b', [ 862, 1112, 82 ], 0.0305, 23.6, 2.2, { depth: 10 } );
		house( F.b, 'b', [ 1122, 1336, 287 ], 0.025, 30.8, 2.4 );
		house( F.b, 'b', [ 606, 852, 258 ], 0.0235, 37.2, 2.0, { tint: 0xc4ccd6 } );
		house( F.b, 'b', [ 12, 318, 10 ], 0.037, 47, 1.6, { tint: 0xaab2bc } );

	}

	// ---- housing blocks behind the shop, half gone in the rain
	const block = ( x, z, w, tint ) => { const h = w * 866 / 2048; H.pic( F.danchi, [ 0, 0, 1, 1 ], w, h, x, h / 2 - 1.2, z, 0, { col: tint } ); H.bx( F.plain, 0x151b24, x - w / 2, x + w / 2, 0, h * 0.835 - 1.2, z - 7, z - 0.02 ); };
	block( 1.5, - 24, 46, 0xd8dee8 );
	block( - 47, - 30, 46, 0xb0b8c4 );
	block( 52, - 34, 52, 0xb0b8c4 );
	// and across the street
	{ const w = 50, h = w * 866 / 2048; H.pic( F.danchi, [ 0, 0, 1, 1 ], w, h, 6, h / 2 - 1, 52, Math.PI, { col: 0xb8c0cc } ); H.bx( F.plain, 0x151b24, 6 - w / 2, 6 + w / 2, 0, h * 0.8, 52.05, 58 ); }

	g.bx( F.plain, 0x0c1016, - 90, 90, - 0.1, - 0.04, - 60, 80 );
	H.build( root );

	// ---------------------------------------------------------------- lights far down the road
	{

		const x = 41, z = 12.6;
		s.cyl( X.paint, 0x7b8187, 0.07, 0.09, 5.6, 10, x, 2.9, z - 0.8 );
		s.rod( X.paint, 0x7b8187, V( x, 5.5, z - 0.8 ), V( x, 5.6, z + 2.6 ), 0.04, 6 );
		s.rbox( X.paint, 0x4b5157, 0.22, 0.42, 1.2, x, 5.4, z + 2.0, 0.05 );
		const sig = [ [ 1.62, 0.05, 0.4, 0.32 ], [ 2.0, 0.5, 0.35, 0.02 ], [ 2.38, 3.6, 0.32, 0.16 ] ];
		ctx.signal = sig.map( ( [ o, r, gg, b ] ) => {

			const m = new THREE.Mesh( new THREE.CircleGeometry( 0.14, 18 ), new THREE.MeshBasicMaterial( { color: ctx.hdr( r, gg, b ) } ) );
			m.position.set( x - 0.12, 5.4, z + o ); m.rotation.y = - Math.PI / 2; m.userData.bake = { skip: true };
			root.add( m );
			return m;

		} );
		// green 14 s, amber 3 s, red 13 s
		const on = [ ctx.hdr( 0.35, 3.4, 2.6 ), ctx.hdr( 3.8, 2.2, 0.3 ), ctx.hdr( 4, 0.35, 0.2 ) ], off = ctx.hdr( 0.02, 0.025, 0.025 );
		ctx.updaters.push( ( dt, t ) => { const k = t % 30, i = k < 14 ? 0 : k < 17 ? 1 : 2; ctx.signal.forEach( ( m, j ) => m.material.color.copy( j === i ? on[ j ] : off ) ); } );

	}

	s.build( root );
	g.build( root );
	void R; void C; void rodGeo; void wireGeo;

}
