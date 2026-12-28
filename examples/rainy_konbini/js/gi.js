import * as THREE from 'three';
import { loadImage } from './assets.js';
import { GI_DATA } from './data/gi.js';

// Baked light at runtime. tools/bake.py writes the data; every value is irradiance / π, i.e. the radiance of a
// white Lambert surface.
//
//   volumes  `in` (shop) and `out` (street): ambient cubes, six axis irradiances per probe, trilinear
//   maps     `floor`, `ceil`, `ground`: planar lightmaps in world xz
//
// The six directions of a volume are stacked along the depth of one 3D texture; uvw.z is clamped to texel centres
// inside a direction, so the filter never mixes two of them. Alpha holds what the direction sees of the sky.

const IN = GI_DATA.in, OUT = GI_DATA.out;
const SHOP = { x: 7.95, z0: - 11.95, y: 3.05, fade: 0.12 }; // where `in` applies, fading over ± fade around z = 0
const BIAS = 0.6; // sample offset along the normal, in cells

const f = v => {

	const s = String( + v.toPrecision( 7 ) );
	return /[.e]/.test( s ) ? s : s + '.0';

};

const v3 = a => `vec3( ${ a.map( f ).join( ', ' ) } )`;
const size = m => m.hi.map( ( h, i ) => h - m.lo[ i ] );
const cells = m => size( m ).map( ( s, i ) => s / m.n[ i ] );
// the strip lamps of the open chiller are too small for the grid of the volume, and so is the dark between its shelves:
// what stands in there gets both on top
const CASE = { x: [ - 7.86, - 6.88 ], y: [ 0.39, 2.0 ], z: [ - 10.42, - 2.0 ] };
/** its shelves, [ height, depth ]: close together for small things, wider for boxes on top of each other ( from z to z ) */
export const SHELVES = {
	near: [ [ 0.42, 0.95 ], [ 0.84, 0.66 ], [ 1.06, 0.60 ], [ 1.28, 0.54 ], [ 1.50, 0.48 ], [ 1.72, 0.42 ] ],
	wide: [ [ 0.42, 0.95 ], [ 0.84, 0.66 ], [ 1.13, 0.58 ], [ 1.41, 0.51 ], [ 1.69, 0.44 ] ], wideZ: [ - 8.6, - 6.8 ]
};
const shelf = list => list.map( ( [ y, d ], i ) => `if ( P.y > ${ f( y - 0.007 ) } ) s = vec3( ${ f( y ) }, ${ f( i + 1 < list.length ? list[ i + 1 ][ 0 ] : CASE.y[ 1 ] ) }, ${ f( d - 0.03 ) } );` ).join( ' ' );
const inside = b => Object.entries( b ).map( ( [ k, [ lo, hi ] ] ) => `P.${ k } > ${ f( lo ) } && P.${ k } < ${ f( hi ) }` ).join( ' && ' );
const mapUv = m => `( xz - vec2( ${ f( m.x[ 0 ] ) }, ${ f( m.z[ 0 ] ) } ) ) * vec2( ${ f( 1 / ( m.x[ 1 ] - m.x[ 0 ] ) ) }, ${ f( 1 / ( m.z[ 1 ] - m.z[ 0 ] ) ) } )`;

/** GLSL (ES 3.0): giVolume( worldPos, N ), giGround( xz ), giFloor( xz ), giCeil( xz ) → irradiance / π */
export const giChunk = /* glsl */`
	uniform highp sampler3D tGiIn;
	uniform highp sampler3D tGiOut;
	uniform sampler2D tGiFloor;
	uniform sampler2D tGiCeil;
	uniform sampler2D tGiGround;
	uniform vec3 uGiIn;
	uniform vec3 uGiOut;
	uniform vec3 uFlash;

	vec4 giCube( const in highp sampler3D t, const in vec3 p, const in vec3 N, const in vec3 lo, const in vec3 inv, const in vec3 n ) {

		vec3 uvw = clamp( ( p - lo ) * inv, 0.5 / n, 1.0 - 0.5 / n );
		vec3 w = N * N, s = step( N, vec3( 0.0 ) );
		uvw.z /= 6.0;
		vec4 c = vec4( 0.0 );
		// most of the shop is axis aligned: skip what has no weight
		if ( w.x > 0.002 ) c += w.x * textureLod( t, vec3( uvw.xy, uvw.z + s.x / 6.0 ), 0.0 );
		if ( w.y > 0.002 ) c += w.y * textureLod( t, vec3( uvw.xy, uvw.z + ( 2.0 + s.y ) / 6.0 ), 0.0 );
		if ( w.z > 0.002 ) c += w.z * textureLod( t, vec3( uvw.xy, uvw.z + ( 4.0 + s.z ) / 6.0 ), 0.0 );
		return c;

	}

	vec4 giCubeIn( const in vec3 P, const in vec3 N ) {

		return giCube( tGiIn, P + N * ${ v3( cells( IN ).map( c => c * BIAS ) ) }, N, ${ v3( IN.lo ) }, ${ v3( size( IN ).map( s => 1 / s ) ) }, ${ v3( IN.n ) } );

	}

	vec4 giCubeOut( const in vec3 P, const in vec3 N ) {

		return giCube( tGiOut, P + N * ${ v3( cells( OUT ).map( c => c * BIAS ) ) }, N, ${ v3( OUT.lo ) }, ${ v3( size( OUT ).map( s => 1 / s ) ) }, ${ v3( OUT.n ) } );

	}

	vec3 giVolume( const in vec3 P, const in vec3 N ) {

		float k = abs( P.x ) < ${ f( SHOP.x ) } && P.z > ${ f( SHOP.z0 ) } && P.y < ${ f( SHOP.y ) } ? 1.0 - smoothstep( ${ f( - SHOP.fade ) }, ${ f( SHOP.fade ) }, P.z ) : 0.0;
		vec3 c = vec3( 0.0 );
		if ( k > 0.0 ) {

			vec4 a = giCubeIn( P, N );
			c += k * ( a.rgb * uGiIn + a.a * uFlash );

		}

		if ( k < 1.0 ) {

			vec4 a = giCubeOut( P, N );
			c += ( 1.0 - k ) * ( a.rgb * uGiOut + a.a * uFlash );

		}

		return c;

	}

	vec3 giCase( const in vec3 P, const in vec3 N ) {

		if ( ! ( ${ inside( CASE ) } ) ) return vec3( 1.0 );
		vec3 s = vec3( 0.4, 0.84, 0.92 ); // the shelf under P: its height, the height of the next one, its depth
		if ( P.z > ${ f( SHELVES.wideZ[ 0 ] ) } && P.z < ${ f( SHELVES.wideZ[ 1 ] ) } ) { ${ shelf( SHELVES.wide ) } } else { ${ shelf( SHELVES.near ) } }
		float up = clamp( ( P.y - s.x ) / ( s.y - s.x ), 0.0, 1.0 ), deep = clamp( 1.0 - ( P.x - ${ f( CASE.x[ 0 ] + 0.03 ) } ) / s.z, 0.0, 1.0 );
		vec3 lamp = 1.0 + vec3( 0.40, 0.46, 0.52 ) * smoothstep( ${ f( CASE.x[ 0 ] - 0.25 ) }, ${ f( CASE.x[ 0 ] + 0.6 ) }, P.x ) * ( 0.4 + 0.6 * max( N.x, N.y ) );
		return lamp * ( 1.0 - deep * ( 0.42 + 0.36 * up * up ) );

	}

	vec3 giDecode( const in vec3 c, const in float scale ) { return c * c * c * scale; }

	vec3 giFloor( const in vec2 xz ) {

		return giDecode( texture2D( tGiFloor, ${ mapUv( GI_DATA.floor ) } ).rgb, ${ f( GI_DATA.floor.scale ) } ) * uGiIn;

	}

	vec3 giCeil( const in vec2 xz ) {

		return giDecode( texture2D( tGiCeil, ${ mapUv( GI_DATA.ceil ) } ).rgb, ${ f( GI_DATA.ceil.scale ) } ) * uGiIn;

	}

	// the map covers the playable part of the street, the volume carries on from there
	vec3 giGround( const in vec2 xz ) {

		vec2 uv = ${ mapUv( GI_DATA.ground ) };
		vec2 e = smoothstep( vec2( 0.0 ), vec2( 0.03 ), min( uv, 1.0 - uv ) );
		float k = e.x * smoothstep( 0.0, 0.03, 1.0 - uv.y );
		vec3 c = vec3( 0.0 );
		if ( k > 0.0 ) c = k * giDecode( texture2D( tGiGround, uv ).rgb, ${ f( GI_DATA.ground.scale ) } ) * uGiOut;
		if ( k < 1.0 || uFlash.g > 0.0 ) {

			vec4 a = giCubeOut( vec3( xz.x, 0.0, xz.y ), vec3( 0.0, 1.0, 0.0 ) );
			c += ( 1.0 - k ) * a.rgb * uGiOut + a.a * uFlash;

		}

		return c;

	}
`;

// Shelves between her and the camera dissolve in a fine grain: two boxes in xz ( minX, maxX, minZ, maxZ ), up to eye level; the plinth stays, so one still sees that something stands there
const seeThrough = /* glsl */`
	#include <clipping_planes_fragment>
	if ( uSeeK.x + uSeeK.y > 0.0 ) {

		vec3 seeP = ( ( vec4( - vViewPosition, 1.0 ) - viewMatrix[ 3 ] ) * viewMatrix ).xyz;
		vec4 seeA = vec4( seeP.x - uSee[ 0 ].x, uSee[ 0 ].y - seeP.x, seeP.z - uSee[ 0 ].z, uSee[ 0 ].w - seeP.z );
		vec4 seeB = vec4( seeP.x - uSee[ 1 ].x, uSee[ 1 ].y - seeP.x, seeP.z - uSee[ 1 ].z, uSee[ 1 ].w - seeP.z );
		float seeK = max( min( min( seeA.x, seeA.y ), min( seeA.z, seeA.w ) ) > 0.0 ? uSeeK.x : 0.0, min( min( seeB.x, seeB.y ), min( seeB.z, seeB.w ) ) > 0.0 ? uSeeK.y : 0.0 );
		if ( seeP.y > ( seeP.z < 0.0 ? 0.125 : 0.004 ) && seeP.y < 2.05 && fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) < seeK ) discard;

	}
`;

const MODES = {
	volume: 'giVolume( giP, giN )',
	// thin cloth: what falls on the back shines through
	cloth: '( 0.75 * giVolume( giP, giN ) + 0.8 * giVolume( giP, - giN ) )',
	// the horizontal part of the mesh reads the map, risers and edges fall back to the volume
	floor: 'mix( giVolume( giP, giN ), giFloor( giP.xz ), step( 0.7, giN.y ) )',
	ceil: 'mix( giVolume( giP, giN ), giCeil( giP.xz ), step( 0.7, - giN.y ) )',
	ground: 'mix( giVolume( giP, giN ), giGround( giP.xz ), step( 0.7, giN.y ) )'
};

// Replaces the diffuse part of the environment map and scales the specular part by "how bright is it here compared
// with what this environment map thinks": chrome in a dark corner stays dark, whatever map is loaded.
const shade = mode => /* glsl */`
	#if defined( RE_IndirectDiffuse )

		vec3 giP = ( ( vec4( geometryPosition, 1.0 ) - viewMatrix[ 3 ] ) * viewMatrix ).xyz;
		vec3 giN = transformNormalByInverseViewMatrix( geometryNormal, viewMatrix );
		vec3 giL = ${ MODES[ mode ] };

		#if defined( RE_IndirectSpecular )

			float giK = uGiSpec;
			#if defined( USE_ENVMAP ) && defined( ENVMAP_TYPE_PMREM )

				giK *= min( uGiSpecMax, dot( giL, vec3( 0.2126, 0.7152, 0.0722 ) ) * PI / max( 1e-4, dot( iblIrradiance, vec3( 0.2126, 0.7152, 0.0722 ) ) ) );

			#endif
			radiance *= giK;
			clearcoatRadiance *= giK;

		#endif

		iblIrradiance = giL * ${ mode === 'volume' ? 'giCase( giP, giN ) * ' : '' }PI;

	#endif
	#include <lights_fragment_end>
`;

export class GI {

	static async load() {

		const gi = new GI();
		await Promise.all( Object.keys( GI_DATA ).map( async name => {

			const m = GI_DATA[ name ], image = await loadImage( m.file );
			gi.textures[ name ] = m.type === 'volume' ? gi._volume( name, m, image ) : lightmap( image );

		} ) );
		const u = gi.uniforms, t = gi.textures;
		u.tGiIn.value = t.in; u.tGiOut.value = t.out;
		u.tGiFloor.value = t.floor; u.tGiCeil.value = t.ceil; u.tGiGround.value = t.ground;
		return gi;

	}

	constructor() {

		this.textures = {};
		this.volumes = {}; // CPU side: raw bytes + decode table
		this.uniforms = {
			tGiIn: { value: null }, tGiOut: { value: null }, tGiFloor: { value: null }, tGiCeil: { value: null }, tGiGround: { value: null },
			uGiIn: { value: new THREE.Vector3( 1, 1, 1 ) }, // multipliers for flicker and grading
			uGiOut: { value: new THREE.Vector3( 1.3, 1.3, 1.3 ) }, // the bake is a little darker than the picture we are after
			uFlash: { value: new THREE.Vector3() }, // radiance of the sky during a lightning flash
			uGiSpecMax: { value: 2.5 },
			uSee: { value: [ new THREE.Vector4(), new THREE.Vector4() ] }, uSeeK: { value: new THREE.Vector2() } // set by the camera
		};
		this._cube = Array.from( { length: 6 }, () => new THREE.Color() );

	}

	_volume( name, m, image ) {

		const [ nx, ny, nz ] = m.n, N = nx * ny * nz * 6;
		const cv = document.createElement( 'canvas' );
		cv.width = image.width; cv.height = image.height;
		const c = cv.getContext( '2d', { willReadFrequently: true } );
		c.drawImage( image, 0, 0 );
		const src = c.getImageData( 0, 0, cv.width, cv.height ).data;
		const lut = Float32Array.from( { length: 256 }, ( _, i ) => ( i / 255 ) ** 3 * m.scale );
		const half = Uint16Array.from( lut, v => THREE.DataUtils.toHalfFloat( v ) );
		const bytes = new Uint8Array( N * 3 ), data = new Uint16Array( N * 4 );
		// sheet: slices in xz, y across, directions down → texture: x, y, z + nz · direction
		let o = 0;
		for ( let k = 0; k < nz * 6; k ++ ) for ( let j = 0; j < ny; j ++ ) for ( let i = 0; i < nx; i ++, o ++ ) {

			const s = ( k * cv.width + j * nx + i ) * 4;
			for ( let h = 0; h < 3; h ++ ) {

				bytes[ o * 3 + h ] = src[ s + h ];
				data[ o * 4 + h ] = half[ src[ s + h ] ];

			}

		}

		this.volumes[ name ] = { ...m, bytes, lut };
		const t = new THREE.Data3DTexture( data, nx, ny, nz * 6 );
		t.type = THREE.HalfFloatType;
		t.format = THREE.RGBAFormat;
		t.minFilter = t.magFilter = THREE.LinearFilter;
		t.unpackAlignment = 1;
		t.needsUpdate = true;
		return t;

	}

	/**
	 * Lights a Standard, Physical or Lambert material with the bake.
	 * mode: 'volume' | 'floor' | 'ceil' | 'ground', spec: strength of the environment reflections, see: may dissolve
	 */
	patch( material, { mode = 'volume', spec = 1, see = false } = {} ) {

		if ( ! material.isMeshStandardMaterial && ! material.isMeshLambertMaterial && ! material.isMeshPhongMaterial ) return material;
		if ( material.userData.gi ) return material;
		material.userData.gi = { mode, spec };
		const before = material.onBeforeCompile, key = material.customProgramCacheKey;
		// the default key is the source of onBeforeCompile, which is about to be the same wrapper for everyone
		const ownKey = key === THREE.Material.prototype.customProgramCacheKey ? before.toString() : null;
		material.onBeforeCompile = ( shader, renderer ) => {

			before.call( material, shader, renderer );
			Object.assign( shader.uniforms, this.uniforms, { uGiSpec: { value: spec } } );
			shader.fragmentShader = shader.fragmentShader
				.replace( '#include <common>', '#include <common>\nuniform float uGiSpec;\nuniform float uGiSpecMax;\nuniform vec4 uSee[ 2 ];\nuniform vec2 uSeeK;\n' + giChunk )
				.replace( '#include <clipping_planes_fragment>', see ? seeThrough : '#include <clipping_planes_fragment>' )
				.replace( '#include <lights_fragment_end>', shade( mode ) );

		};

		material.customProgramCacheKey = () => ( ownKey ?? key.call( material ) ) + '|gi:' + mode + ( see ? '|see' : '' );
		material.needsUpdate = true;
		return material;

	}

	// ---------------------------------------------------------------- CPU side, no allocations

	/** Six axis irradiances ( +x −x +y −y +z −z ) at a point → out: six THREE.Color */
	sampleCube( pos, out ) {

		const k = this._inside( pos );
		for ( let d = 0; d < 6; d ++ ) out[ d ].setRGB( 0, 0, 0 );
		if ( k > 0 ) this._cubeAt( this.volumes.in, pos.x, pos.y, pos.z, this.uniforms.uGiIn.value, k, out );
		if ( k < 1 ) this._cubeAt( this.volumes.out, pos.x, pos.y, pos.z, this.uniforms.uGiOut.value, 1 - k, out );
		return out;

	}

	/** Irradiance / π at a point for one normal → target: THREE.Color */
	sample( pos, normal, target ) {

		const c = this.sampleCube( pos, this._cube );
		return evaluate( c, normal.x, normal.y, normal.z, target );

	}

	_inside( p ) {

		if ( Math.abs( p.x ) >= SHOP.x || p.z <= SHOP.z0 || p.y >= SHOP.y ) return 0;
		return 1 - THREE.MathUtils.smoothstep( p.z, - SHOP.fade, SHOP.fade );

	}

	_cubeAt( v, x, y, z, gain, weight, out ) {

		const { n, lo, hi, bytes, lut } = v, nx = n[ 0 ], ny = n[ 1 ], nz = n[ 2 ];
		const fx = Math.min( nx - 1, Math.max( 0, ( x - lo[ 0 ] ) / ( hi[ 0 ] - lo[ 0 ] ) * nx - 0.5 ) );
		const fy = Math.min( ny - 1, Math.max( 0, ( y - lo[ 1 ] ) / ( hi[ 1 ] - lo[ 1 ] ) * ny - 0.5 ) );
		const fz = Math.min( nz - 1, Math.max( 0, ( z - lo[ 2 ] ) / ( hi[ 2 ] - lo[ 2 ] ) * nz - 0.5 ) );
		const ix = Math.min( nx - 2, Math.floor( fx ) ), iy = Math.min( ny - 2, Math.floor( fy ) ), iz = Math.min( nz - 2, Math.floor( fz ) );
		const tx = fx - ix, ty = fy - iy, tz = fz - iz;
		for ( let c = 0; c < 8; c ++ ) {

			const a = c & 1, b = ( c >> 1 ) & 1, e = c >> 2;
			const w = weight * ( a ? tx : 1 - tx ) * ( b ? ty : 1 - ty ) * ( e ? tz : 1 - tz );
			if ( w === 0 ) continue;
			const base = ( iz + e ) * ny * nx + ( iy + b ) * nx + ix + a;
			for ( let d = 0; d < 6; d ++ ) {

				const o = ( base + d * nz * ny * nx ) * 3, t = out[ d ];
				t.r += lut[ bytes[ o ] ] * gain.x * w;
				t.g += lut[ bytes[ o + 1 ] ] * gain.y * w;
				t.b += lut[ bytes[ o + 2 ] ] * gain.z * w;

			}

		}

	}

}

/** Ambient cube in a direction */
function evaluate( c, x, y, z, target ) {

	const X = c[ x >= 0 ? 0 : 1 ], Y = c[ y >= 0 ? 2 : 3 ], Z = c[ z >= 0 ? 4 : 5 ];
	return target.setRGB(
		X.r * x * x + Y.r * y * y + Z.r * z * z,
		X.g * x * x + Y.g * y * y + Z.g * z * z,
		X.b * x * x + Y.b * y * y + Z.b * z * z
	);

}

function lightmap( image ) {

	const t = new THREE.Texture( image );
	t.flipY = false; // row 0 is the smallest z
	t.colorSpace = THREE.NoColorSpace;
	t.minFilter = THREE.LinearMipmapLinearFilter;
	t.magFilter = THREE.LinearFilter;
	t.generateMipmaps = true;
	t.needsUpdate = true;
	return t;

}
