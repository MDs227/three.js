// Materials. `out` hangs in the rain, `in` stands in the shop: same surfaces, different reflections.
// Static light comes from the bake (gi.js); emitters say through userData.bake.emit how strong the lamp behind
// them really is, because what looks right on screen is far dimmer than what lights the room.
import * as THREE from 'three';

// road paint: thermoplastic over the grain of the asphalt, worn through on the stones that stand out
const wornPaint = s => {

	s.fragmentShader = s.fragmentShader.replace( '#include <map_fragment>', `
		float pg = texture2D( tStone, vMapUv * 4.6875 ).r, pw = texture2D( map, vMapUv * 0.37 + 0.37 ).g, pn = texture2D( tNoise, vMapUv * 1.3 ).g;
		diffuseColor.rgb *= 0.80 + 0.5 * pg;
		diffuseColor.a *= 0.95 * smoothstep( 0.16, 0.40, pg * 0.35 + pn * 0.42 + ( pw - 0.2 ) * 0.6 );` );

};

// wrappers under lamps this close look pale to a camera: more ink on them
const INK = s => {

	s.fragmentShader = s.fragmentShader.replace( '#include <map_fragment>', `#include <map_fragment>
		diffuseColor.rgb = pow( max( mix( vec3( dot( diffuseColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) ) ), diffuseColor.rgb, 1.28 ), 0.0 ), vec3( 1.14 ) );` );

};

const BIKE = [ 'paint', 'metal', 'chrome', 'rubber' ]; // what may dissolve before the camera outside

export function makeMaterials( T, A, gi, U ) {

	const all = { out: [], in: [] };
	const std = ( side, name, o = {}, light = {}, hook = null ) => {

		const m = new THREE.MeshStandardMaterial( { vertexColors: true, ...o } );
		m.name = side + '.' + name;
		if ( hook ) { m.onBeforeCompile = hook; m.customProgramCacheKey = () => name; }
		if ( gi ) gi.patch( m, { see: side === 'in' || BIKE.includes( name ), ...light } );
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
		line: std( 'out', 'line', { map: A.asphalt, roughness: 0.8, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: - 2, polygonOffsetUnits: - 2 }, { mode: 'ground', spec: 0 }, wornPaint ),
		road: std( 'out', 'road', { map: A.signs, roughness: 0.8, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: - 3, polygonOffsetUnits: - 3 }, { mode: 'ground', spec: 0 } ),
		bed: std( 'out', 'bed', { map: A.bed, roughness: 0.92 } ),
		goods: std( 'out', 'goods', { map: A.products, roughness: 0.34, emissive: 0xffffff, emissiveMap: A.products, emissiveIntensity: 0.11 }, { spec: 0.7 } ), // what comes out of the vending machines; their light shines through it
		cloth: std( 'out', 'cloth', { map: A.signs, roughness: 0.9, side: THREE.DoubleSide }, { mode: 'cloth', spec: 0.3 } ),
		decal: std( 'out', 'decal', { map: A.signs, roughness: 0.4, transparent: true, depthWrite: false } )
	} );
	tiled( out.line, 3 );
	Object.assign( inn, {
		floor: tiled( std( 'in', 'floor', { map: T.floor, roughness: 0.3 }, { mode: 'floor', spec: 0, see: false } ), 1.2 ),
		ceil: tiled( std( 'in', 'ceil', { map: T.ceil, roughness: 0.95 }, { mode: 'ceil', spec: 0, see: false } ), 0.9 ),
		wood: tiled( std( 'in', 'wood', { map: T.wood, roughness: 0.4 } ), 1 ),
		product: std( 'in', 'product', { map: A.products, roughness: 0.34 }, { spec: 0.7 }, INK ),
		mags: std( 'in', 'mags', { map: A.mags, roughness: 0.3 }, { spec: 0.7 } ),
		decal: std( 'in', 'decal', { map: A.signs, roughness: 0.4, transparent: true, depthWrite: false } )
	} );
	for ( const m of [ out.line, out.road, out.decal, inn.decal ] ) m.userData.bake = { skip: true };

	// ---- emitters. colour (may exceed 1) is what the camera sees, `emit` scales it for the bake
	const lit = ( name, emit, o = {} ) => {

		const m = new THREE.MeshBasicMaterial( { vertexColors: true, ...o } );
		m.name = 'lit.' + name;
		m.userData.bake = { emit };
		// coloured film in front of the tubes lets less light through: lettering keeps its colour next to the glare
		if ( name === 'fascia' ) m.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace( '#include <map_fragment>', '#include <map_fragment>\n\tfloat film = max( diffuseColor.r, max( diffuseColor.g, diffuseColor.b ) ) - min( diffuseColor.r, min( diffuseColor.g, diffuseColor.b ) );\n\tdiffuseColor.rgb *= mix( 1.0, 0.36, smoothstep( 0.06, 0.40, film ) );' ); };
		return m;

	};

	const L = {
		ceiling: lit( 'ceiling', 8.6 ),				// shop ceiling lamps
		soffit: lit( 'soffit', 5 ),					// round lamps under the eave
		fascia: lit( 'fascia', 1.6, { map: A.signs } ),
		sign: lit( 'sign', 1.1, { map: A.signs } ),		// back-lit panels in the shop
		screen: lit( 'screen', 0.8, { map: A.signs } ),
		case: lit( 'case', 3 ),						// strips in fridges and food cases
		lamp: lit( 'lamp', 1 ),						// street lamps (their beam is a separate light)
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
				// night haze is grey more than blue; lit windows keep their colour
				.replace( '#include <opaque_fragment>', `
					float fl = dot( outgoingLight, vec3( 0.2126, 0.7152, 0.0722 ) );
					outgoingLight = mix( outgoingLight, fl * vec3( 0.90, 1.0, 1.16 ), 0.72 * smoothstep( 0.0, 0.35, ( outgoingLight.b - outgoingLight.r ) / max( outgoingLight.b, 1e-4 ) ) );
					outgoingLight *= 1.0 + max( uFlash - 0.0225, 0.0 ) * 5.0;
					#include <opaque_fragment>` );

		};

		m.customProgramCacheKey = () => 'far';
		return m;

	};

	const F = {
		a: far( 'a', A.facadea ), b: far( 'b', A.facadeb ), c: far( 'c', A.facadec ),
		danchi: far( 'danchi', A.danchi, { alphaTest: 0.5 } ),
		trees: far( 'trees', A.trees, { alphaTest: 0.42, side: THREE.DoubleSide, color: new THREE.Color( 0.27, 0.34, 0.30 ) } ),
		plain: far( 'plain', null )
	};
	F.trees.userData.bake = { skip: true };

	return { out, in: inn, L, F, all };

}
