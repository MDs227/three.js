// Materials. `out` hangs in the rain, `in` stands in the shop: same surfaces, different reflections.
// Static light comes from the bake (gi.js); emitters say through userData.bake.emit how strong the lamp behind
// them really is, because what looks right on screen is far dimmer than what lights the room.
import * as THREE from 'three';

export function makeMaterials( T, A, gi, U ) {

	const all = { out: [], in: [] };
	const std = ( side, name, o = {}, light = {} ) => {

		const m = new THREE.MeshStandardMaterial( { vertexColors: true, ...o } );
		m.name = side + '.' + name;
		if ( gi ) gi.patch( m, light );
		all[ side ].push( m );
		return m;

	};

	const tiled = ( m, size ) => { m.userData.tile = size; return m; };

	const set = side => {

		const wet = side === 'out';
		return {
			paint: std( side, 'paint', { roughness: wet ? 0.38 : 0.5 } ),
			matte: std( side, 'matte', { roughness: wet ? 0.72 : 0.9 } ),
			gloss: std( side, 'gloss', { roughness: 0.2 } ),
			metal: std( side, 'metal', { roughness: 0.34, metalness: 0.85 } ),
			chrome: std( side, 'chrome', { roughness: 0.12, metalness: 1 } ),
			rubber: std( side, 'rubber', { roughness: 0.62 } ),
			print: std( side, 'print', { map: A.signs, roughness: 0.42 } )
		};

	};

	const out = set( 'out' ), inn = set( 'in' );
	Object.assign( out, {
		concrete: tiled( std( 'out', 'concrete', { map: T.concrete, roughness: 0.7 } ), 2 ),
		tile: tiled( std( 'out', 'tile', { map: T.tile, roughness: 0.24 } ), 0.8 ),
		block: tiled( std( 'out', 'block', { map: T.block, roughness: 0.78 } ), 1.6 ),
		shutter: tiled( std( 'out', 'shutter', { map: T.shutter, roughness: 0.45, metalness: 0.3 } ), 0.72 ),
		asphalt: tiled( std( 'out', 'asphalt', { map: A.asphalt, roughness: 0.9 }, { mode: 'ground', spec: 0 } ), 3 ),
		pave: tiled( std( 'out', 'pave', { map: T.pave, roughness: 0.85 }, { mode: 'ground', spec: 0 } ), 1.2 ),
		tactile: tiled( std( 'out', 'tactile', { map: T.tactile, roughness: 0.8 }, { mode: 'ground', spec: 0 } ), 0.3 ),
		curb: tiled( std( 'out', 'curb', { map: T.concrete, roughness: 0.8 }, { mode: 'ground', spec: 0.2 } ), 2 ),
		line: std( 'out', 'line', { map: A.asphalt, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: - 2, polygonOffsetUnits: - 2 }, { mode: 'ground', spec: 0 } ),
		road: std( 'out', 'road', { map: A.signs, roughness: 0.8, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: - 3, polygonOffsetUnits: - 3 }, { mode: 'ground', spec: 0 } ),
		cloth: std( 'out', 'cloth', { map: A.signs, roughness: 0.9, side: THREE.DoubleSide } ),
		decal: std( 'out', 'decal', { map: A.signs, roughness: 0.4, transparent: true, depthWrite: false } )
	} );
	tiled( out.line, 3 );
	Object.assign( inn, {
		floor: tiled( std( 'in', 'floor', { map: T.floor, roughness: 0.3 }, { mode: 'floor', spec: 0 } ), 1.2 ),
		ceil: tiled( std( 'in', 'ceil', { map: T.ceil, roughness: 0.95 }, { mode: 'ceil', spec: 0 } ), 0.9 ),
		wood: tiled( std( 'in', 'wood', { map: T.wood, roughness: 0.4 } ), 1 ),
		product: std( 'in', 'product', { map: A.products, roughness: 0.34 }, { spec: 0.7 } ),
		mags: std( 'in', 'mags', { map: A.mags, roughness: 0.3 }, { spec: 0.7 } ),
		decal: std( 'in', 'decal', { map: A.signs, roughness: 0.4, transparent: true, depthWrite: false } )
	} );
	for ( const m of [ out.line, out.road, out.decal, inn.decal ] ) m.userData.bake = { skip: true };

	// ---- emitters. colour (may exceed 1) is what the camera sees, `emit` scales it for the bake
	const lit = ( name, emit, o = {} ) => {

		const m = new THREE.MeshBasicMaterial( { vertexColors: true, ...o } );
		m.name = 'lit.' + name;
		m.userData.bake = { emit };
		return m;

	};

	const L = {
		ceiling: lit( 'ceiling', 4.2 ),				// shop ceiling lamps
		soffit: lit( 'soffit', 5 ),					// round lamps under the eave
		fascia: lit( 'fascia', 1.6, { map: A.signs } ),
		sign: lit( 'sign', 1.1, { map: A.signs } ),		// back-lit panels in the shop
		screen: lit( 'screen', 0.8, { map: A.signs } ),
		case: lit( 'case', 3 ),						// strips in fridges and food cases
		lamp: lit( 'lamp', 10 ),						// street lamps (their beam is a separate light)
		small: lit( 'small', 1 ),
		vending: lit( 'vending', 1.6, { map: A.vending } )
	};

	// ---- painted backgrounds: already night, already lit. Only fog and lightning touch them
	const far = ( name, map, o = {} ) => {

		const m = new THREE.MeshBasicMaterial( { map, vertexColors: true, ...o } );
		m.name = 'far.' + name;
		m.userData.bake = { emit: 0.6 };
		m.onBeforeCompile = s => {

			s.uniforms.uFlash = U.flash;
			s.fragmentShader = s.fragmentShader
				.replace( '#include <common>', '#include <common>\nuniform vec3 uFlash;' )
				.replace( '#include <opaque_fragment>', 'outgoingLight *= 1.0 + uFlash * 5.0;\n#include <opaque_fragment>' );

		};

		m.customProgramCacheKey = () => 'far';
		return m;

	};

	const F = {
		a: far( 'a', A.facadea ), b: far( 'b', A.facadeb ), c: far( 'c', A.facadec ),
		danchi: far( 'danchi', A.danchi, { alphaTest: 0.5 } ),
		trees: far( 'trees', A.trees, { alphaTest: 0.42, side: THREE.DoubleSide } ),
		plain: far( 'plain', null )
	};
	F.trees.userData.bake = { skip: true };

	return { out, in: inn, L, F, all };

}
