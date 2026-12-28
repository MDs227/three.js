// The place: builds shop, street and neighbourhood, and tells the game what can be walked on, bumped into and used.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { loadTexture } from './assets.js';
import { makeTextures } from './world_textures.js';
import { makeMaterials } from './world_mats.js';
import { Kit } from './world_kit.js';
import { M } from './world_util.js';
import { buildExterior } from './world_exterior.js';
import { buildStreet } from './world_street.js';
import { buildInterior } from './world_interior.js';
import { makeGlass } from './glass.js';

const PICTURES = [ 'signs', 'products', 'mags', 'vending', 'facadea', 'facadeb', 'facadec', 'danchi', 'trees', 'asphalt', 'bed' ];
export const START = { x: 3.4, z: 24.1 }, GOAL = { minX: 1.4, maxX: 6.4, minZ: 23.4, maxZ: 25.2 };

/** quality: 'low' | 'medium' | 'high'. gi: loaded GI or null (then the caller adds a plain light). */
export async function loadWorld( scene, { renderer, quality = 'high', gi = null, onProgress = () => {} } = {} ) {

	const A = {};
	let done = 0;
	await Promise.all( PICTURES.map( async name => {

		A[ name ] = await loadTexture( name + '.webp', { repeat: name === 'asphalt', aniso: quality === 'low' ? 4 : 16 } );
		onProgress( ++ done / PICTURES.length );

	} ) );
	return buildWorld( scene, { renderer, quality, gi, A } );

}

export function buildWorld( scene, { renderer, quality, gi, A } ) {

	const root = new THREE.Group();
	root.name = 'world';
	scene.add( root );

	const T = makeTextures( renderer );
	const U = { flash: gi ? gi.uniforms.uFlash : { value: new THREE.Vector3() } };
	const MAT = makeMaterials( T, A, gi, U );
	const glassMat = { window: makeGlass( T, gi, 'window' ), fridge: makeGlass( T, gi, 'fridge' ) }, panes = { window: [], fridge: [] };

	const ctx = {
		root, scene, quality, T, X: MAT.out, I: MAT.in, L: MAT.L, F: MAT.F,
		colliders: [], interactables: [], rainBlockers: [], outdoorGround: [], updaters: [], lamps: [], steam: [], items: {}, door: null,
		kit: ( name, o ) => new Kit( name, o ),
		hdr: ( r, g, b ) => new THREE.Color( r, g, b ),
		collide( minX, maxX, minZ, maxZ, maxY = 99 ) { ctx.colliders.push( { minX, maxX, minZ, maxZ, maxY } ); },
		glass( w, h, x, y, z, parent = null, ry = 0, kind = 'window' ) {

			const g = new THREE.PlaneGeometry( w, h );
			g.applyMatrix4( M( x, y, z, 0, ry ) );
			if ( ! parent ) { panes[ kind ].push( g ); return null; }
			const m = new THREE.Mesh( g, glassMat[ kind ] );
			m.name = 'glass:' + kind; m.renderOrder = 6;
			parent.add( m );
			return m;

		}
	};

	buildExterior( ctx );
	buildStreet( ctx );
	buildInterior( ctx );
	for ( const kind in panes ) if ( panes[ kind ].length ) {

		const m = new THREE.Mesh( mergeGeometries( panes[ kind ] ), glassMat[ kind ] );
		m.name = 'glass:' + kind; m.renderOrder = 6; m.matrixAutoUpdate = false;
		root.add( m );

	}

	// how far she can go
	ctx.collide( - 22, - 21, 8, 26 ); ctx.collide( 20, 21, 2, 26 ); ctx.collide( - 22, 21, 25.25, 26 );
	for ( const c of ctx.colliders.slice( - 3 ) ) c.limit = true;
	ctx.collide( - 21, - 19.7, 8.2, 8.7 );
	ctx.collide( - 13.1, - 11.6, - 0.55, 2.95, 1.7 ); // the parked car
	const taxi = { minX: 0, maxX: 0, minZ: 0, maxZ: 0, maxY: 1.5, off: true }; // moves with it, see game.js
	ctx.colliders.push( taxi );

	MAT.glass = Object.values( glassMat );
	root.traverse( o => {

		if ( ! o.isMesh ) return;
		o.frustumCulled = true;
		if ( o.layers.isEnabled( 2 ) ) return;
		// the mirror camera looks up from below the street: nothing may stick out under it
		const p = o.geometry.attributes.position;
		for ( let i = 0; i < p.count; i ++ ) if ( p.getY( i ) < 0 && p.getY( i ) > - 1 ) p.setY( i, 0 );

	} );

	const ramp = ( v, a, b ) => Math.min( 1, Math.max( 0, ( v - a ) / ( b - a ) ) );
	const world = {
		root, materials: MAT, textures: T, pictures: A, gi, flash: U.flash,
		colliders: ctx.colliders, interactables: ctx.interactables, rainBlockers: ctx.rainBlockers, outdoorGround: ctx.outdoorGround,
		lamps: ctx.lamps, steam: ctx.steam, items: ctx.items, eave: ctx.eave, door: ctx.door, fridge: ctx.fridge, clock: ctx.clock,
		catSpot: ctx.catSpot, clerkPosition: ctx.clerkPosition, stock: ctx.stock, farFront: ctx.farFront, taxi,
		groundHeight( x, z ) {

			if ( z >= 8.7 && z <= 12 ) return 0.12 * Math.min( ramp( z, 8.7, 9 ), 1 - ramp( z, 11.85, 12 ) );
			if ( z > 22 ) return 0.12 * ramp( z, 22, 22.15 );
			return 0;

		},
		isInside: ( x, z ) => x > - 8 && x < 8 && z > - 12 && z < - 0.02,
		underEave: ( x, z ) => x > - 8.3 && x < 8.3 && z >= - 0.02 && z < 1.28,
		update( dt, t, p ) { for ( const u of ctx.updaters ) u( dt, t, p ); }
	};
	return world;

}
