// The shop from outside: shell, glazing, eave with its lit fascia, forecourt with everything that stands on it.
import * as THREE from 'three';
import { M, rng } from './world_util.js';
import { V, C, signInfo } from './world_kit.js';
import { stand, wasteStation, iceChest } from './world_machines.js';
import { addBike } from './world_bikes.js';

export const FRONT = { x0: - 4.55, x1: 7.9, door: [ 2.35, 4.65 ], top: 2.86, mullions: [ - 4.52, - 2.9, - 1.15, 0.6, 2.32, 4.68, 6.26, 7.87 ] };
const FRAME = 0x23272d;

/** Something thin that lies on the ground: the top follows a height function ( u, v = 0 … 1, v towards the viewer ), the rim is `rim` thick. rect: its part of the texture */
function slab( w, d, height, rim, [ u0, v0, u1, v1 ], n = 18 ) {

	const pos = [], uv = [], index = [], warp = t => 0.5 - 0.5 * Math.cos( Math.PI * t ); // finer towards the rim
	const put = ( a, b, dy = 0 ) => { pos.push( ( a - 0.5 ) * w, height( a, b ) + dy, ( b - 0.5 ) * d ); uv.push( u0 + ( 0.004 + 0.992 * a ) * ( u1 - u0 ), v1 - ( 0.004 + 0.992 * b ) * ( v1 - v0 ) ); return pos.length / 3 - 1; };
	for ( let j = 0; j <= n; j ++ ) for ( let i = 0; i <= n; i ++ ) put( warp( i / n ), warp( j / n ) );
	for ( let j = 0; j < n; j ++ ) for ( let i = 0; i < n; i ++ ) { const a = j * ( n + 1 ) + i, b = a + n + 1; index.push( a, b, a + 1, a + 1, b, b + 1 ); }
	for ( const side of [ t => [ t, 1 ], t => [ 1, 1 - t ], t => [ 1 - t, 0 ], t => [ 0, t ] ] ) for ( let i = 0; i < n; i ++ ) {

		const p = side( warp( i / n ) ), q = side( warp( ( i + 1 ) / n ) ), a = put( ...p ), b = put( ...p, - rim ), c = put( ...q ), e = put( ...q, - rim );
		index.push( a, b, c, c, b, e );

	}

	const g = new THREE.BufferGeometry();
	g.setAttribute( 'position', new THREE.Float32BufferAttribute( pos, 3 ) );
	g.setAttribute( 'uv', new THREE.Float32BufferAttribute( uv, 2 ) );
	g.setIndex( index );
	g.computeVertexNormals();
	return g;

}

export function buildExterior( ctx ) {

	const { X, L, root, collide } = ctx;
	const R = rng( 7 );
	const k = ctx.kit( 'shell' );

	// ---------------------------------------------------------------- walls
	const WALL = 0xe6e4dc, BASE = 0x565b61;
	const wall = ( x0, x1, z0, z1, top = 4.1 ) => {

		k.bx( X.tile, WALL, x0, x1, 0.3, top, z0, z1 );
		k.bx( X.tile, BASE, x0 - 0.012, x1 + 0.012, 0, 0.3, z0 - 0.012, z1 + 0.012 );

	};

	wall( - 8, - 7.9, - 12, 0 );
	wall( 7.9, 8, - 12, 0 );
	wall( - 8, 8, - 12, - 11.9 );
	wall( - 8, FRONT.x0, - 0.12, 0, 3.05 );
	k.bx( X.matte, 0xc9ccce, - 8, 8, 3.0, 4.1, - 0.12, 0 );
	k.bx( X.matte, 0x4c5157, - 8.06, 8.06, 4.1, 4.2, - 12.06, 0.06 ); // coping
	k.flat( X.concrete, 0x6b6f73, - 8, 8, - 12, 0, 4.0 );
	collide( - 8, FRONT.x0, - 0.14, 0.02, 4 );
	collide( - 8.05, - 7.88, - 12, 0, 4 );
	collide( 7.88, 8.05, - 12, 0, 4 );
	collide( - 8, 8, - 12.05, - 11.88, 4 );

	// ---------------------------------------------------------------- glazing
	const [ d0, d1 ] = FRONT.door;
	for ( const x of FRONT.mullions ) k.bx( X.metal, FRAME, x - 0.028, x + 0.028, 0, 2.9, - 0.1, 0.015 );
	k.bx( X.metal, FRAME, FRONT.x0 - 0.001, FRONT.x0 + 0.028, 0, 2.9, - 0.132, - 0.1 ); // over the end of the tiled wall, which shows from inside
	k.bx( X.metal, FRAME, FRONT.x0, 7.9, FRONT.top, 3.0, - 0.1, 0.02 );
	for ( const [ a, b ] of [ [ FRONT.x0, d0 ], [ d1, 7.9 ] ] ) {

		k.bx( X.metal, FRAME, a, b, 0, 0.17, - 0.1, 0.02 );
		k.bx( X.metal, 0x3a4047, a, b, 0.17, 0.2, - 0.1, 0.035 );
		collide( a, b, - 0.12, 0.05, 3 );

	}

	k.bx( X.metal, FRAME, d0, d1, 2.36, 2.62, - 0.16, 0.05 ); // door operator
	k.sign( X.print, 'st_hours', d0 + 0.42, 2.49, 0.052, 0, { h: 0.2, w: 0.2 * signInfo( 'st_hours' ).w / signInfo( 'st_hours' ).h } );
	k.bx( X.metal, 0x565c63, d0, d1, 0.0, 0.012, - 0.14, 0.12 ); // threshold
	// sensor
	k.rbox( X.gloss, 0x101215, 0.2, 0.05, 0.06, 3.5, 2.4, 0.075, 0.015 );

	const panes = [];
	for ( let i = 0; i < FRONT.mullions.length - 1; i ++ ) {

		const a = FRONT.mullions[ i ] + 0.028, b = FRONT.mullions[ i + 1 ] - 0.028;
		panes.push( a > d0 - 0.05 && b < d1 + 0.05 ? [ a, b, 2.62, FRONT.top ] : [ a, b, 0.2, FRONT.top ] );

	}

	for ( const [ a, b, y0, y1 ] of panes ) ctx.glass( b - a, y1 - y0, ( a + b ) / 2, ( y0 + y1 ) / 2, - 0.045 );
	// thin band at eye height, and what is stuck on the glass
	for ( const [ a, b, y0 ] of panes ) if ( y0 < 1 ) k.sign( X.decal, 'st_band', ( a + b ) / 2, 1.12, - 0.04, 0, { w: b - a } );

	// ---------------------------------------------------------------- automatic door
	{

		const leaves = [];
		for ( const s of [ - 1, 1 ] ) {

			const g = new THREE.Group(), kk = ctx.kit( 'door' );
			const w = 1.13, h = 2.33;
			for ( const x of [ - w / 2 + 0.025, w / 2 - 0.025 ] ) kk.bx( X.metal, FRAME, x - 0.025, x + 0.025, 0.01, h, - 0.018, 0.018 );
			kk.bx( X.metal, FRAME, - w / 2, w / 2, 0.01, 0.16, - 0.018, 0.018 );
			kk.bx( X.metal, FRAME, - w / 2, w / 2, h - 0.07, h, - 0.018, 0.018 );
			kk.bx( X.chrome, C.steel, - s * 0.43 - 0.014, - s * 0.43 + 0.014, 0.78, 1.42, 0.03, 0.055 );
			kk.sign( X.decal, 'st_door', 0, 1.3, 0.004, 0, { w: 0.62, h: 0.62 * signInfo( 'st_door' ).h / signInfo( 'st_door' ).w } );
			kk.sign( X.decal, 'st_band', 0, 1.62, 0.003, 0, { w: w - 0.1 } );
			kk.build( g );
			ctx.glass( w - 0.1, h - 0.23, 0, 0.16 + ( h - 0.23 ) / 2, 0, g );
			root.add( g );
			leaves.push( [ g, s ] );

		}

		const door = ctx.door = { minX: d0, maxX: d1, minZ: - 0.16, maxZ: 0.13, open: 0, want: 0, target: false };
		let hold = 0;
		const place = () => leaves.forEach( ( [ g, s ], i ) => g.position.set( 3.5 + s * ( 0.565 + 1.09 * door.open ), 0, i ? 0.075 : 0.03 ) );
		place();
		ctx.updaters.push( ( dt, t, p ) => {

			if ( ! p ) return;
			const near = Math.abs( p.x - 3.5 ) < 1.5 && p.z > - 2.1 && p.z < 2.3;
			hold = near ? 1.2 : Math.max( 0, hold - dt );
			door.target = hold > 0;
			const goal = door.target ? 1 : 0;
			if ( door.open !== goal ) {

				// quick start, soft stop
				const d = goal - door.open, v = 1.7 * Math.min( 1, 0.18 + Math.abs( d ) * 2.2 );
				door.open = Math.abs( d ) < 0.004 ? goal : THREE.MathUtils.clamp( door.open + Math.sign( d ) * v * dt, 0, 1 );
				place();

			}

		} );
		ctx.solidDoor = { minX: d0, maxX: d1, minZ: - 0.1, maxZ: 0.1, maxY: 3, get off() { return door.open > 0.55; } };
		ctx.colliders.push( ctx.solidDoor );

	}

	// ---------------------------------------------------------------- eave and fascia
	const EX = 8.3, EZ = 1.26, F0 = 3.05, F1 = 3.91;
	k.bx( X.paint, FRAME, - EX - 0.03, EX + 0.03, 3.0, F0, - 0.02, EZ + 0.03 );
	k.bx( X.paint, FRAME, - EX - 0.03, EX + 0.03, F1, 3.98, - 0.02, EZ + 0.03 );
	k.bx( X.matte, 0x33383e, - EX + 0.02, EX - 0.02, F0, F1, 0, EZ - 0.03 );
	const logo = signInfo( 'fascia_logo' ), mid = ( F0 + F1 ) / 2, LX = 0.35;
	k.sign( L.fascia, 'fascia_logo', LX, mid, EZ, 0, { h: 0.86, col: ctx.hdr( 1.75, 1.70, 1.60 ) } );
	for ( const [ a, b ] of [ [ - EX, LX - logo.w / 2 ], [ LX + logo.w / 2, EX ] ] ) k.sign( L.fascia, 'fascia_stripe', ( a + b ) / 2, mid, EZ, 0, { w: b - a, h: 0.86, col: ctx.hdr( 1.75, 1.70, 1.60 ) } );
	for ( const s of [ - 1, 1 ] ) k.sign( L.fascia, 'fascia_stripe', s * EX, mid, EZ / 2, s * Math.PI / 2, { w: EZ, h: 0.86, col: ctx.hdr( 1.55, 1.50, 1.42 ) } );
	// joints of the acrylic panels
	for ( let x = - EX + 2.075; x < EX - 1; x += 2.075 ) if ( Math.abs( x - LX ) > logo.w / 2 - 0.2 ) k.bx( X.matte, 0x8d8f8e, x - 0.003, x + 0.003, F0, F1, EZ, EZ + 0.003 );
	for ( const s of [ - 1, 1 ] ) k.bx( X.paint, FRAME, s * EX - 0.02, s * EX + 0.02, 3.0, 3.98, EZ - 0.02, EZ + 0.02 );
	// soffit
	k.flat( X.paint, 0xe7e8e6, - EX, EX, 0, EZ, 2.998, true );
	for ( let x = - 8.2; x < 8.3; x += 0.6 ) k.box( X.matte, 0x9a9ea1, 0.006, 0.004, EZ, x, 2.997, EZ / 2 );
	for ( let x = - 7.35; x < 7.6; x += 1.225 ) {

		k.cyl( X.paint, 0xd0d2d2, 0.105, 0.105, 0.012, 20, x, 2.992, 0.66 );
		k.geo( L.soffit, ctx.hdr( 3.4, 2.75, 1.9 ), new THREE.CircleGeometry( 0.08, 20 ), M( x, 2.985, 0.66, Math.PI / 2 ) );

	}

	ctx.rainBlockers.push( { minX: - EX, maxX: EX, minZ: - 12, maxZ: EZ + 0.02, y: 3.98 } );
	ctx.eave = { x0: - EX, x1: EX, z: EZ + 0.03, y: 3.0 };

	// ---------------------------------------------------------------- roof
	const condenser = ( kk, x, y, z, ry = 0, s = 1 ) => {

		const m = M( x, y, z, 0, ry, 0, s, s, s ), add = ( mat, col, g, mm ) => kk.geo( mat, col, g.applyMatrix4( mm ).applyMatrix4( m ) );
		add( X.paint, 0xb9bcb8, new THREE.BoxGeometry( 0.82, 0.6, 0.3 ), M( 0, 0.36, 0 ) );
		add( X.rubber, 0x15181b, new THREE.CircleGeometry( 0.22, 20 ), M( - 0.12, 0.36, 0.152 ) );
		for ( const r of [ 0.05, 0.1, 0.15, 0.2 ] ) add( X.metal, 0x7d8286, new THREE.TorusGeometry( r, 0.004, 3, 20 ), M( - 0.12, 0.36, 0.16 ) );
		for ( let i = 0; i < 4; i ++ ) add( X.metal, 0x7d8286, new THREE.BoxGeometry( 0.44, 0.006, 0.006 ), M( - 0.12, 0.36, 0.158, 0, 0, i * Math.PI / 4 ) );
		for ( const o of [ - 0.3, 0.3 ] ) add( X.matte, 0x55595d, new THREE.BoxGeometry( 0.06, 0.06, 0.34 ), M( o, 0.03, 0 ) );
		add( X.matte, 0x8f9496, new THREE.BoxGeometry( 0.006, 0.5, 0.28 ), M( 0.2, 0.36, 0.012 ) );

	};

	ctx.condenser = condenser;
	for ( const [ x, z, s ] of [ [ - 5.6, - 2.6, 1.7 ], [ - 3.9, - 2.6, 1.7 ], [ 3.4, - 3.4, 1.7 ], [ 5.1, - 3.4, 1.7 ], [ - 1, - 8, 1.4 ] ] ) condenser( k, x, 4.0, z, 0, s );
	k.tube( X.metal, 0x8d9296, [ V( - 3, 4.2, - 2.6 ), V( - 1, 4.2, - 2.7 ), V( 0.5, 4.2, - 3.1 ), V( 2.6, 4.2, - 3.4 ) ], 0.06, 14, 8 );
	k.rod( X.metal, 0x7d8286, V( 7.4, 4.1, - 10.6 ), V( 7.4, 7.6, - 10.6 ), 0.025, 6 );
	for ( let i = 0; i < 5; i ++ ) k.rod( X.metal, 0x7d8286, V( 7.4 - 0.5 + i * 0.05, 6.9 + i * 0.13, - 10.6 ), V( 7.4 + 0.5 - i * 0.05, 6.9 + i * 0.13, - 10.6 ), 0.009, 4 );

	// ---------------------------------------------------------------- things on the walls
	for ( const s of [ - 1, 1 ] ) {

		k.rod( X.paint, 0x8f9392, V( s * 8.06, 0, - 0.35 ), V( s * 8.06, 4.0, - 0.35 ), 0.045, 8 );
		for ( const y of [ 0.6, 2.0, 3.4 ] ) k.box( X.metal, 0x6d7276, 0.05, 0.03, 0.14, s * 8.03, y, - 0.35 );

	}

	k.rbox( X.paint, 0xdcdddb, 0.1, 0.1, 0.24, 7.45, 2.86, 0.62, 0.02, - 0.5, 0.25 ); // camera
	k.cyl( X.rubber, 0x0c0d0f, 0.036, 0.036, 0.03, 12, 7.395, 2.83, 0.735, Math.PI / 2 - 0.25, 0, - 0.5 );
	k.sign( X.print, 'st_camera', 4.98, 2.1, - 0.036, 0 );
	k.sign( X.print, 'st_wifi', 5.24, 2.1, - 0.036, 0 );
	// posters behind the glass, read from outside
	k.sign( L.sign, 'po_message', 1.46, 1.62, - 0.06, 0, { col: ctx.hdr( 0.50, 0.44, 0.33 ) } );
	k.sign( L.sign, 'po_coffee', 5.47, 1.52, - 0.06, 0, { col: ctx.hdr( 0.50, 0.44, 0.33 ) } );
	k.bx( X.matte, 0xdedcd4, 1.46 - 0.45, 1.46 + 0.45, 0.98, 2.26, - 0.075, - 0.064 );
	k.bx( X.matte, 0xdedcd4, 5.47 - 0.27, 5.47 + 0.27, 1.13, 1.91, - 0.075, - 0.064 );
	k.sign( X.print, 'po_umbrella', 1.46, 1.62, - 0.0765, Math.PI, { w: 0.86, h: 1.215 } );
	k.sign( X.print, 'po_onigiri', 5.47, 1.52, - 0.0765, Math.PI );
	// switchboard on the pier, meters round the corner
	k.rbox( X.paint, 0xbfc2c0, 0.36, 0.5, 0.14, 8.08, 1.5, - 1.3, 0.01, Math.PI / 2 );
	for ( let i = 0; i < 2; i ++ ) {

		k.rbox( X.paint, 0xc8c9c4, 0.2, 0.28, 0.14, 8.1, 1.45, - 2.1 - i * 0.4, 0.02, Math.PI / 2 );
		k.cyl( X.gloss, 0x0e1114, 0.07, 0.07, 0.02, 14, 8.18, 1.5, - 2.1 - i * 0.4, 0, 0, Math.PI / 2 );
		k.rod( X.metal, 0x8d9296, V( 8.08, 0, - 2.1 - i * 0.4 ), V( 8.08, 1.32, - 2.1 - i * 0.4 ), 0.02, 6 );

	}

	k.build( root );

	// ================================================================ forecourt
	const f = ctx.kit( 'forecourt' );

	// drinks machines against the tiled pier
	const VW = 0.88, VH = 1.93, VX = [ - 7.15, - 6.2 ];
	VX.forEach( ( x, i ) => {

		const body = i ? 0x6e1a20 : 0xdadbd9;
		f.rbox( X.gloss, body, VW, VH, 0.58, x, 0.05 + VH / 2, 0.36, 0.02 );
		f.bx( X.rubber, 0x0b0c0f, x - VW / 2 + 0.006, x + VW / 2 - 0.006, 0.07, VH + 0.03, 0.64, 0.66 ); // the gap between cabinet and door
		f.rbox( X.gloss, i ? 0x7c1f25 : 0xe6e7e4, VW + 0.01, VH + 0.006, 0.115, x, 0.05 + VH / 2, 0.713, 0.014 );
		for ( const e of [ - 1, 1 ] ) {

			// sides: the brand's moon, a louvred vent, a hinge, the plate with the address
			const w = x + e * VW / 2, side = ( mat, col, t, y0, y1, z0, z1 ) => f.bx( mat, col, Math.min( w - e * 0.003, w + e * t ), Math.max( w - e * 0.003, w + e * t ), y0, y1, z0, z1 );
			f.cyl( X.gloss, i ? 0xd8cfb8 : 0x2c4a78, 0.150, 0.150, 0.004, 44, w, 1.34, 0.34, 0, 0, Math.PI / 2 );
			f.cyl( X.gloss, body, 0.128, 0.128, 0.0065, 44, w, 1.375, 0.34 - e * 0.052, 0, 0, Math.PI / 2 );
			side( X.gloss, i ? 0xd8cfb8 : 0x2c4a78, 0.002, 0.93, 0.945, 0.10, 0.61 ); side( X.gloss, i ? 0xb58a4a : 0x5f9a92, 0.002, 0.90, 0.912, 0.10, 0.61 );
			side( X.rubber, 0x0a0b0d, 0.001, 0.17, 0.43, 0.15, 0.45 );
			for ( let n = 0; n < 7; n ++ ) side( X.gloss, i ? 0x5a151a : 0xc2c4c2, 0.007, 0.182 + n * 0.036, 0.202 + n * 0.036, 0.145, 0.455 );
			side( X.metal, 0x8d9296, 0.004, 1.74, 1.82, 0.60, 0.635 ); side( X.metal, 0x8d9296, 0.004, 0.24, 0.32, 0.60, 0.635 );
			side( X.matte, 0xe4e2d8, 0.0015, 0.66, 0.74, 0.44, 0.58 ); for ( let n = 0; n < 3; n ++ ) side( X.matte, 0x3a4350, 0.002, 0.675 + n * 0.02, 0.682 + n * 0.02, 0.455, 0.565 - n * 0.02 );

		}

		f.pic( L.vending, [ i / 2 + 0.002, 0.002, i / 2 + 0.498, 0.998 ], VW - 0.012, VH - 0.014, x, 0.05 + VH / 2, 0.773, 0, { col: ctx.hdr( 1.3, 1.3, 1.32 ) } );
		f.bx( X.rubber, 0x14161a, x - VW / 2 + 0.03, x + VW / 2 - 0.03, 0, 0.06, 0.12, 0.7 );
		ctx.interactables.push( { id: i ? 'vending_red' : 'vending_white', position: V( x, 1.1, 1.05 ), radius: 1.05 } );

	} );

	for ( let i = 0; i < 2; i ++ ) {

		const x = - 5.42 + i * 0.42;
		const col = i ? 0x39618e : 0xb7bab9, lid = i ? 0x2b4b70 : 0x9da1a1;
		f.bx( X.rubber, 0x15171a, x - 0.17, x + 0.17, 0, 0.05, 0.15, 0.49 );
		f.rbox( X.gloss, col, 0.37, 0.60, 0.37, x, 0.345, 0.32, 0.028 );
		f.bx( X.rubber, 0x0b0c0f, x - 0.176, x + 0.176, 0.63, 0.67, 0.144, 0.496 );
		f.rbox( X.gloss, lid, 0.392, 0.225, 0.392, x, 0.768, 0.32, 0.035 );
		f.rbox( X.gloss, col, 0.33, 0.02, 0.33, x, 0.884, 0.32, 0.01 );
		// ribs and a grip on the sides, a hasp on the lid
		for ( const e of [ - 1, 1 ] ) {

			for ( const z of [ 0.22, 0.32, 0.42 ] ) f.rbox( X.gloss, col, 0.014, 0.46, 0.034, x + e * 0.186, 0.33, z, 0.006 );
			f.rbox( X.rubber, 0x101216, 0.008, 0.045, 0.14, x + e * 0.194, 0.775, 0.32, 0.004 );

		}

		f.rbox( X.metal, 0x8d9296, 0.05, 0.07, 0.012, x, 0.65, 0.514, 0.004 );
		for ( const o of [ - 0.085, 0.085 ] ) { f.cyl( X.metal, 0x7d8286, 0.066, 0.066, 0.008, 22, x + o, 0.775, 0.516, Math.PI / 2 ); f.cyl( X.rubber, 0x08090b, 0.058, 0.058, 0.012, 22, x + o, 0.775, 0.516, Math.PI / 2 ); }
		f.sign( X.print, i ? 'lb_pet' : 'lb_can', x, 0.47, 0.507, 0, { s: 0.74 } );

	}

	collide( - 7.65, - 4.76, 0, 0.82, 2 );

	// where the cat shelters: a flattened carton and an old towel
	const curl = ( a, b ) => Math.pow( Math.max( 0, a ) * Math.max( 0, b ), 1.6 );
	f.geo( X.bed, 0xffffff, slab( 0.6, 0.52, ( u, v ) => 0.012 + 0.030 * curl( u * 3 - 2, v * 3 - 2 ) + 0.016 * curl( 1 - u * 4, v * 3 - 2 ) + 0.0015 * Math.sin( u * 9 + v * 2 ), 0.005, [ 0, 0, 0.5, 1 ] ), M( - 4.18, 0, 0.42, 0, Math.PI / 2 + 0.05, 0 ) );
	f.geo( X.bed, 0xffffff, slab( 0.3, 0.36, ( u, v ) => {

		const edge = Math.min( 1, Math.min( u, 1 - u ) * 11 ) * Math.min( 1, Math.min( v, 1 - v ) * 13 ), hollow = Math.exp( - ( ( u - 0.5 ) ** 2 + ( v - 0.55 ) ** 2 ) * 14 );
		return 0.0125 + Math.sqrt( edge ) * ( 0.031 + 0.0035 * Math.sin( u * 13 + v * 7 ) * Math.sin( v * 9 - u * 4 + 1 ) - 0.004 * hollow );

	}, 0.002, [ 0.5, 0, 1, 1 ] ), M( - 4.27, 0, 0.375, 0, - 0.06, 0 ) );
	ctx.catSpot = V( - 4.27, 0.045, 0.42 );

	// waste station
	wasteStation( stand( f, M( 5.52, 0, 0.6 ) ), X );
	collide( 4.82, 6.22, 0, 0.64, 1.1 );

	// ice chest
	iceChest( stand( f, M( 7.1, 0, 0.73 ) ), X );
	collide( 6.52, 7.68, 0, 0.76, 0.9 );

	// umbrella stand
	f.rbox( X.metal, 0x5c6268, 0.72, 0.045, 0.3, 1.62, 0.04, 0.44, 0.01 );
	for ( const y of [ 0.3, 0.56 ] ) {

		f.tube( X.metal, 0x8d9296, [ V( 1.28, y, 0.31 ), V( 1.96, y, 0.31 ), V( 1.96, y, 0.57 ), V( 1.28, y, 0.57 ) ], 0.009, 40, 5, true );
		f.rod( X.metal, 0x8d9296, V( 1.28, y, 0.44 ), V( 1.96, y, 0.44 ), 0.006, 4 );

	}

	for ( const x of [ 1.29, 1.95 ] ) for ( const z of [ 0.31, 0.57 ] ) f.rod( X.metal, 0x8d9296, V( x, 0.04, z ), V( x, 0.57, z ), 0.01, 5 );
	const furled = ( x, z, col, h = 0.86, lean = 0.05 ) => {

		const top = V( x + lean, h, z + lean * 0.4 );
		f.rod( X.metal, 0xb4b9bd, V( x, 0.06, z ), top, 0.006, 5 );
		f.geo( X.paint, col, new THREE.CylinderGeometry( 0.03, 0.012, h * 0.68, 8 ), M( x + lean * 0.4, h * 0.42, z + lean * 0.2, lean * 0.4, 0, - lean ) );
		f.tube( X.rubber, 0x17191c, [ top, V( top.x, h + 0.09, top.z ), V( top.x + 0.035, h + 0.135, top.z ), V( top.x + 0.075, h + 0.1, top.z ) ], 0.009, 10, 5 );

	};

	furled( 1.42, 0.38, 0xc9d3d6 ); furled( 1.6, 0.5, 0x2b3240, 0.9, - 0.04 ); furled( 1.78, 0.37, 0xbfcacf, 0.84, 0.06 );
	f.sign( X.print, 'lb_kasa', 1.62, 0.72, 0.6, 0, { w: 0.34, h: 0.34 * signInfo( 'lb_kasa' ).h / signInfo( 'lb_kasa' ).w } );
	collide( 1.22, 2.02, 0.2, 0.68, 0.9 );

	// entrance mat and warning studs
	f.flat( X.rubber, 0x23262a, 2.6, 4.4, 0.35, 1.25, 0.011 );
	f.flat( X.tactile, 0xffffff, 2.9, 4.1, 1.36, 1.66, 0.008 );

	// stainless hoops between the stalls and the walkway
	const hoop = ( x, z, w = 1.1, h = 0.78 ) => {

		const r = 0.12, x0 = x - w / 2, x1 = x + w / 2;
		f.tube( X.metal, 0xc3c8cb, [ V( x0, 0, z ), V( x0, h * 0.5, z ), V( x0, h - r, z ), V( x0 + r * 0.3, h - r * 0.3, z ), V( x0 + r, h, z ), V( x, h, z ), V( x1 - r, h, z ), V( x1 - r * 0.3, h - r * 0.3, z ), V( x1, h - r, z ), V( x1, h * 0.5, z ), V( x1, 0, z ) ], 0.03, 44, 8 );
		for ( const o of [ x0, x1 ] ) f.cyl( X.metal, 0x8d9296, 0.055, 0.06, 0.02, 12, o, 0.01, z );
		collide( x0 - 0.04, x1 + 0.04, z - 0.05, z + 0.05, h );

	};

	for ( const x of [ - 4.0, - 2.35, - 0.7, 0.95 ] ) hoop( x, 3.2 );
	for ( const x of [ 5.75, 7.4 ] ) hoop( x, 3.2 );

	// stalls
	const line = ( x0, x1, z0, z1 ) => f.flat( X.line, 0xd6d8d6, x0, x1, z0, z1, 0.004 );
	for ( const x of [ - 8.3, - 5.8, - 3.3, - 0.8, 1.7 ] ) line( x - 0.05, x + 0.05, 3.9, 8.3 );
	for ( const x of [ - 18.6, - 16.1, - 13.6, - 11.1 ] ) line( x - 0.05, x + 0.05, - 0.9, 4.0 );
	line( - 18.65, - 11.05, 3.95, 4.05 );
	const stop = ( x, z ) => {

		for ( const o of [ - 0.52, 0.52 ] ) {

			f.geo( X.concrete, 0xe4e5e2, new THREE.CylinderGeometry( 0.115, 0.15, 0.6, 4, 1 ).applyMatrix4( M( 0, 0, 0, 0, Math.PI / 4 ) ).applyMatrix4( M( 0, 0, 0, 0, 0, Math.PI / 2, 0.75, 1, 1 ) ), M( x + o, 0.05, z ) );
			f.box( X.gloss, 0xc98a1e, 0.07, 0.03, 0.004, x + o, 0.07, z + 0.095 );

		}

		collide( x - 0.85, x + 0.85, z - 0.1, z + 0.1, 0.11 );

	};

	for ( const x of [ - 7.05, - 4.55, - 2.05, 0.45 ] ) stop( x, 4.35 );
	for ( const x of [ - 17.35, - 14.85, - 12.35 ] ) stop( x, - 0.35 );

	// bicycles
	const BM = { rubber: X.rubber, chrome: X.chrome, extPaint: X.paint, metal: X.metal, extPlastic: X.paint, emit: L.small };
	const bike = ( x, z, yaw, col, i ) => addBike( f.B, BM, M( x, 0, z, 0, Math.PI / 2 + yaw, 0 ), col, ctx.quality === 'low' ? 0 : 1, i );
	bike( - 2.5, 2.0, 0.07, 0x6f7f8c, 0 );
	bike( - 1.42, 2.08, - 0.1, 0x8a2f2d, 1 );
	bike( - 0.32, 1.98, 0.13, 0xcfcabd, 2 );
	for ( const x of [ - 2.5, - 1.42, - 0.32 ] ) { collide( x - 0.3, x + 0.3, 1.12, 2.98, 1.1 ); ctx.colliders[ ctx.colliders.length - 1 ].fade = 1.4; } // they dissolve right before the camera
	bike( 8.5, - 3.4, 0.04, 0x39424d, 3 );
	collide( 8.2, 8.8, - 4.3, - 2.5, 1.1 );

	// smoking corner
	f.rbox( X.metal, 0x9ba1a4, 0.3, 0.72, 0.3, 8.75, 0.37, 0.75, 0.02 );
	f.cyl( X.metal, 0x565c62, 0.11, 0.11, 0.02, 18, 8.75, 0.735, 0.75 );
	f.sign( X.print, 'lb_smoke', 8.75, 0.5, 0.905, 0, { w: 0.22, h: 0.22 * signInfo( 'lb_smoke' ).h / signInfo( 'lb_smoke' ).w } );
	collide( 8.55, 8.95, 0.55, 0.95, 0.8 );

	// lot sign and pylon
	{

		const x = 9.5, z = 8.0, a = - 0.5, w = signInfo( 'pylon' ).w || 1.96, h = signInfo( 'pylon' ).h || 2.94;
		const at = ( dx, dz ) => [ x + Math.cos( a ) * dx + Math.sin( a ) * dz, z - Math.sin( a ) * dx + Math.cos( a ) * dz ];
		f.cyl( X.paint, 0xb9bdbf, 0.11, 0.13, 7, 14, x, 3.5, z );
		f.cyl( X.concrete, 0x84878a, 0.34, 0.38, 0.22, 16, x, 0.11, z );
		f.box( X.paint, FRAME, w + 0.12, h + 0.12, 0.34, x, 5.2, z, a );
		for ( const s of [ 1, - 1 ] ) { const [ px, pz ] = at( 0, s * 0.173 ); f.sign( L.fascia, 'pylon', px, 5.2, pz, a + ( s < 0 ? Math.PI : 0 ), { w, h, col: ctx.hdr( 1.60, 1.55, 1.45 ) } ); }
		collide( x - 0.4, x + 0.4, z - 0.4, z + 0.4, 7 );
		f.cyl( X.paint, 0xb9bdbf, 0.025, 0.025, 2.1, 8, - 19.1, 1.05, 8.2 );
		f.cyl( X.concrete, 0x84878a, 0.16, 0.2, 0.16, 12, - 19.1, 0.08, 8.2 );
		f.box( X.paint, 0xdfe1e0, 0.6, 0.8, 0.02, - 19.1, 1.75, 8.23 );
		f.sign( X.print, 'p_sign', - 19.1, 1.75, 8.242 );
		f.sign( X.print, 'p_sign', - 19.1, 1.75, 8.218, Math.PI );
		collide( - 19.3, - 18.9, 8.0, 8.4, 2 );

	}

	f.build( root );

	// ---------------------------------------------------------------- banners that move in the wind
	[ 'nb_nikuman', 'nb_oden', 'nb_coffee' ].forEach( ( key, i ) => {

		const x = 5.15 + i * 1.12, z = 1.95, g = new THREE.Group(), kk = ctx.kit( 'pole' );
		kk.cyl( X.matte, 0x4b5056, 0.17, 0.2, 0.12, 14, 0, 0.06, 0 );
		kk.rod( X.paint, 0xd9dbda, V( 0, 0.1, 0 ), V( 0, 2.72, 0 ), 0.012, 6 );
		kk.rod( X.paint, 0xd9dbda, V( 0, 2.62, 0 ), V( 0.6, 2.62, 0 ), 0.008, 5 );
		kk.build( g );
		const s = signInfo( key ), geo = new THREE.PlaneGeometry( 0.56, 1.75, 6, 14 ).translate( 0, 1.73, 0 ), uv = geo.attributes.uv, col = new Float32Array( uv.count * 3 ).fill( 1 );
		for ( let j = 0; j < uv.count; j ++ ) uv.setXY( j, s.u0 + uv.getX( j ) * ( s.u1 - s.u0 ), s.v0 + uv.getY( j ) * ( s.v1 - s.v0 ) );
		geo.setAttribute( 'color', new THREE.BufferAttribute( col, 3 ) );
		const cloth = new THREE.Mesh( geo, X.cloth ), rest = geo.attributes.position.array.slice();
		cloth.position.x = 0.3;
		cloth.name = 'banner'; cloth.userData.bake = { skip: true };
		g.add( cloth );
		g.position.set( x, 0, z );
		root.add( g );
		collide( x - 0.16, x + 0.16, z - 0.16, z + 0.16, 0.2 );
		const ph = i * 1.7;
		ctx.updaters.push( ( dt, t ) => {

			const p = geo.attributes.position, gust = 0.55 + 0.45 * Math.sin( t * 0.43 + ph );
			for ( let j = 0; j < p.count; j ++ ) {

				const u = ( rest[ j * 3 ] + 0.28 ) / 0.56, v = 0.5 - ( rest[ j * 3 + 1 ] - 1.73 ) / 1.75;
				const a = u * ( 0.35 + 0.65 * v );
				p.setZ( j, a * gust * ( 0.1 * Math.sin( t * 3.1 + u * 3.4 - v * 4 + ph ) + 0.07 * Math.sin( t * 5.3 - v * 7 + ph ) ) + a * gust * 0.05 );
				p.setX( j, rest[ j * 3 ] - 0.06 * a * gust );

			}

			p.needsUpdate = true;
			geo.computeVertexNormals();

		} );

	} );

	ctx.interactables.push( { id: 'bikes', position: V( - 1.42, 0.9, 3.2 ), radius: 0.95 }, { id: 'umbrella_stand', position: V( 1.62, 0.6, 0.95 ), radius: 0.95 }, { id: 'cat', position: V( - 4.27, 0.3, 0.95 ), radius: 1.15, hand: - 1, turn: 0.66 } );
	void R;

}
