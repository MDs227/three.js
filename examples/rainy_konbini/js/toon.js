import * as THREE from 'three';

// Shared cel-shading for every character (heroine, clerk, cat).
//
// Characters are not lit by the scene's lights. main.js samples the baked irradiance volume at the
// character's position and writes a small rig into a ToonLight: sky/ground ambient, one key, one rim.
// All values are linear HDR radiance multipliers (a white, fully lit surface returns ambient + key).

export class ToonLight {

	constructor() {

		this.uniforms = {
			uAmbSky: { value: new THREE.Color( 0.10, 0.13, 0.17 ) },
			uAmbGround: { value: new THREE.Color( 0.07, 0.07, 0.08 ) },
			uKeyDir: { value: new THREE.Vector3( 0.4, 0.7, 0.6 ).normalize() },
			uKeyColor: { value: new THREE.Color( 0.5, 0.5, 0.52 ) },
			uRimDir: { value: new THREE.Vector3( - 0.4, 0.3, - 0.8 ).normalize() },
			uRimColor: { value: new THREE.Color( 0.7, 0.62, 0.5 ) },
			uCube: { value: Array.from( { length: 6 }, () => new THREE.Color( 0.1, 0.1, 0.1 ) ) }, // what arrives from +x −x +y −y +z −z
			uWet: { value: 0 },
			// face proxy: shades the face from a smooth ball instead of its real normals (no ugly nose shadows)
			uFaceCenter: { value: new THREE.Vector3( 0, 1.4, 0 ) },
			uFaceDir: { value: new THREE.Vector3( 0, 0, 1 ) }
		};

	}

	set( L ) {

		const u = this.uniforms;
		if ( L.ambientSky ) u.uAmbSky.value.copy( L.ambientSky );
		if ( L.ambientGround ) u.uAmbGround.value.copy( L.ambientGround );
		if ( L.keyDir ) u.uKeyDir.value.copy( L.keyDir ).normalize();
		if ( L.keyColor ) u.uKeyColor.value.copy( L.keyColor );
		if ( L.rimDir ) u.uRimDir.value.copy( L.rimDir ).normalize();
		if ( L.rimColor ) u.uRimColor.value.copy( L.rimColor );
		return this;

	}

}

const vertexShader = /* glsl */`
	varying vec2 vUv;
	varying vec3 vNv;
	varying vec3 vWorld;
	#include <common>
	#include <fog_pars_vertex>
	#include <morphtarget_pars_vertex>
	#include <skinning_pars_vertex>
	#include <logdepthbuf_pars_vertex>
	#include <clipping_planes_pars_vertex>
	#ifdef TOON_VCOL
		attribute vec3 color;
		varying vec3 vCol;
	#endif
	void main() {
		vUv = uv;
		#ifdef TOON_VCOL
			vCol = color;
		#endif
		#include <beginnormal_vertex>
		#include <morphnormal_vertex>
		#include <skinbase_vertex>
		#include <skinnormal_vertex>
		#include <defaultnormal_vertex>
		vNv = normalize( transformedNormal );
		#include <begin_vertex>
		#include <morphtarget_vertex>
		#include <skinning_vertex>
		#include <project_vertex>
		#include <logdepthbuf_vertex>
		#include <clipping_planes_vertex>
		vWorld = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
		#include <fog_vertex>
	}
`;

const fragmentShader = /* glsl */`
	uniform vec3 uColor;
	uniform vec3 uShade;
	uniform float uShift;
	uniform float uSoft;
	uniform float uShadeKey;
	uniform float uRim;
	uniform float uRimPower;
	uniform float uSpec;
	uniform float uSpecPower;
	uniform float uFace;
	uniform float uOpacity;
	uniform vec3 uEmissive;
	uniform vec3 uAmbSky, uAmbGround, uKeyDir, uKeyColor, uRimDir, uRimColor;
	uniform float uWet;
	uniform vec3 uFaceCenter, uFaceDir;
	#ifdef TOON_MAP
		uniform sampler2D map;
	#endif
	varying vec2 vUv;
	varying vec3 vNv;
	varying vec3 vWorld;
	#ifdef TOON_VCOL
		varying vec3 vCol;
	#endif
	#include <common>
	#include <fog_pars_fragment>
	#include <logdepthbuf_pars_fragment>
	#include <clipping_planes_pars_fragment>

	void main() {
		#include <clipping_planes_fragment>
		#include <logdepthbuf_fragment>
		vec4 tex = vec4( uColor, uOpacity );
		#ifdef TOON_MAP
			tex *= texture2D( map, vUv );
		#endif
		#ifdef TOON_VCOL
			tex.rgb *= vCol;
		#endif
		#ifdef TOON_ALPHATEST
			if ( tex.a < TOON_ALPHATEST ) discard;
		#endif
		vec3 albedo = tex.rgb * mix( 1.0, 0.72, uWet * ( 1.0 - uFace ) );

		vec3 Nv = normalize( vNv );
		#ifdef DOUBLE_SIDED
			if ( ! gl_FrontFacing ) Nv = - Nv;
		#endif
		vec3 N = inverseTransformDirection( Nv, viewMatrix );
		vec3 V = normalize( cameraPosition - vWorld );
		vec3 Nl = N;
		if ( uFace > 0.0 ) {
			vec3 ball = normalize( normalize( vWorld - uFaceCenter ) + uFaceDir * 0.55 );
			Nl = normalize( mix( N, ball, uFace ) );
		}

		// two-tone key + hemispheric ambient
		float ndl = dot( Nl, uKeyDir );
		float lit = smoothstep( uShift - uSoft, uShift + uSoft, ndl );
		vec3 amb = mix( uAmbGround, uAmbSky, Nl.y * 0.5 + 0.5 );
		vec3 shadeCol = albedo * uShade * ( amb + uKeyColor * uShadeKey );
		vec3 litCol = albedo * ( amb + uKeyColor );
		vec3 col = mix( shadeCol, litCol, lit );

		// back light: a crisp edge on the side that faces the rim light
		float fres = 1.0 - saturate( dot( N, V ) );
		float side = smoothstep( - 0.15, 0.55, dot( N, uRimDir ) );
		float rim = smoothstep( 0.42, 0.42 + 0.9 / uRimPower, fres ) * side;
		col += uRimColor * mix( vec3( 1.0 ), albedo, 0.45 ) * rim * uRim;

		// stylised highlight, stronger and wider when wet
		float sp = uSpec + uWet * 0.35 * ( 1.0 - uFace );
		if ( sp > 0.001 ) {
			vec3 H = normalize( V + uKeyDir );
			float s = pow( saturate( dot( N, H ) ), mix( uSpecPower, uSpecPower * 0.6, uWet ) );
			col += ( uKeyColor + amb * 0.6 ) * smoothstep( 0.35, 0.65, s ) * sp;
			vec3 Hr = normalize( V + uRimDir );
			float sr = pow( saturate( dot( N, Hr ) ), uSpecPower * 0.5 );
			col += uRimColor * smoothstep( 0.3, 0.8, sr ) * sp * 0.6;
		}

		col += uEmissive * albedo;
		gl_FragColor = vec4( col, tex.a );
		#include <tonemapping_fragment>
		#include <colorspace_fragment>
		#include <fog_fragment>
	}
`;

/**
 * p: { name, map, color, shade, shift, soft, shadeKey, rim, rimPower, spec, specPower, face,
 *      emissive, opacity, alphaTest, transparent, side, vertexColors, depthWrite }
 */
export function makeToonMaterial( light, p = {} ) {

	const defines = {};
	if ( p.map ) defines.TOON_MAP = '';
	if ( p.vertexColors ) defines.TOON_VCOL = '';
	if ( p.alphaTest ) defines.TOON_ALPHATEST = p.alphaTest.toFixed( 3 );

	const m = new THREE.ShaderMaterial( {
		name: p.name || 'toon',
		defines,
		uniforms: {
			...THREE.UniformsUtils.clone( THREE.UniformsLib.fog ),
			...light.uniforms, // shared by reference
			map: { value: p.map || null },
			uColor: { value: new THREE.Color( p.color ?? 0xffffff ) },
			uShade: { value: new THREE.Color( p.shade ?? 0xb9b4d6 ) },
			uShift: { value: p.shift ?? 0.05 },
			uSoft: { value: p.soft ?? 0.08 },
			uShadeKey: { value: p.shadeKey ?? 0.38 },
			uRim: { value: p.rim ?? 1 },
			uRimPower: { value: p.rimPower ?? 3 },
			uSpec: { value: p.spec ?? 0 },
			uSpecPower: { value: p.specPower ?? 40 },
			uFace: { value: p.face ?? 0 },
			uEmissive: { value: new THREE.Color( p.emissive ?? 0x000000 ) },
			uOpacity: { value: p.opacity ?? 1 }
		},
		vertexShader,
		fragmentShader,
		fog: true,
		side: p.side ?? THREE.FrontSide,
		transparent: p.transparent ?? false,
		depthWrite: p.depthWrite ?? ! ( p.transparent ?? false )
	} );
	m.isToon = true;
	return m;

}

/** Inverted-hull outline. Width is in metres at 1 m distance and grows gently with distance. */
export function makeOutlineMaterial( light, { color = 0x1a1420, width = 0.0016, map = null, alphaTest = 0 } = {} ) {

	const defines = {};
	if ( map ) defines.TOON_MAP = '';
	return new THREE.ShaderMaterial( {
		name: 'toonOutline',
		defines,
		uniforms: {
			...THREE.UniformsUtils.clone( THREE.UniformsLib.fog ),
			uAmbSky: light.uniforms.uAmbSky,
			uKeyColor: light.uniforms.uKeyColor,
			uColor: { value: new THREE.Color( color ) },
			uWidth: { value: width },
			map: { value: map },
			uAlphaTest: { value: alphaTest }
		},
		vertexShader: /* glsl */`
			uniform float uWidth;
			varying vec2 vUv;
			#include <common>
			#include <fog_pars_vertex>
			#include <morphtarget_pars_vertex>
			#include <skinning_pars_vertex>
			void main() {
				vUv = uv;
				#include <beginnormal_vertex>
				#include <morphnormal_vertex>
				#include <skinbase_vertex>
				#include <skinnormal_vertex>
				#include <defaultnormal_vertex>
				#include <begin_vertex>
				#include <morphtarget_vertex>
				#include <skinning_vertex>
				vec4 mvPosition = modelViewMatrix * vec4( transformed, 1.0 );
				float d = clamp( - mvPosition.z, 0.4, 9.0 );
				mvPosition.xyz += normalize( transformedNormal ) * uWidth * ( 0.55 + d * 0.45 );
				gl_Position = projectionMatrix * mvPosition;
				#include <fog_vertex>
			}
		`,
		fragmentShader: /* glsl */`
			uniform vec3 uColor, uAmbSky, uKeyColor;
			uniform float uAlphaTest;
			#ifdef TOON_MAP
				uniform sampler2D map;
			#endif
			varying vec2 vUv;
			#include <common>
			#include <fog_pars_fragment>
			void main() {
				#ifdef TOON_MAP
					if ( texture2D( map, vUv ).a < uAlphaTest ) discard;
				#endif
				gl_FragColor = vec4( uColor * ( 0.35 + ( uAmbSky + uKeyColor ) * 0.8 ), 1.0 );
				#include <tonemapping_fragment>
				#include <colorspace_fragment>
				#include <fog_fragment>
			}
		`,
		fog: true,
		side: THREE.BackSide
	} );

}
