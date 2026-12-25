// Panes. Only what a pane adds is drawn: reflections, and on the street side the rain that runs down it.
import * as THREE from 'three';

/** kind 'window' (shop front, wet outside) | 'fridge' (dry, a little cold haze at the bottom) */
export function makeGlass( T, gi, kind ) {

	const m = new THREE.MeshStandardMaterial( { color: 0x000000, roughness: 0.04, metalness: 0, transparent: true, depthWrite: false, side: THREE.DoubleSide } );
	m.name = 'glass.' + kind;
	m.userData.bake = { skip: true };
	m.blending = THREE.CustomBlending;
	m.blendSrc = THREE.OneFactor; m.blendDst = THREE.OneMinusSrcAlphaFactor;
	const wet = kind === 'window';
	const uniforms = { uDrops: { value: T.drops }, uTime: { value: 0 }, uWarm: { value: new THREE.Color( 0.9, 0.78, 0.6 ) } };
	m.userData.uniforms = uniforms;
	m.onBeforeCompile = s => {

		Object.assign( s.uniforms, uniforms );
		s.vertexShader = s.vertexShader.replace( '#include <common>', '#include <common>\nvarying vec3 vGl;' ).replace( '#include <begin_vertex>', '#include <begin_vertex>\nvGl = ( modelMatrix * vec4( position, 1.0 ) ).xyz;' );
		s.fragmentShader = s.fragmentShader
			.replace( '#include <common>', `#include <common>
varying vec3 vGl;
uniform sampler2D uDrops; uniform float uTime; uniform vec3 uWarm;
float gDrop; vec2 gDn;` )
			.replace( '#include <normal_fragment_maps>', wet ? `
				vec3 d0 = texture2D( uDrops, vGl.xy * vec2( 1.15, 0.9 ) ).rgb;
				vec3 d1 = texture2D( uDrops, vGl.xy * vec2( 0.62, 0.45 ) + vec2( 0.37, uTime * 0.012 ) ).rgb;
				gDrop = max( d0.b, d1.b * 0.8 ); gDn = ( d0.rg * 2.0 - 1.0 ) * d0.b + ( d1.rg * 2.0 - 1.0 ) * d1.b * 0.7;
				normal = normalize( normal + vec3( gDn * 0.9, 0.0 ) );` : 'gDrop = 0.0; gDn = vec2( 0.0 );' )
			.replace( '#include <opaque_fragment>', `
				float nv = abs( dot( normalize( vViewPosition ), normalize( vNormal ) ) );
				float fr = 0.04 + 0.96 * pow( 1.0 - nv, 5.0 );
				float a = clamp( ${ wet ? '0.03' : '0.025' } + fr * 0.75, 0.0, 0.85 );
				vec3 c = outgoingLight;
				${ wet ? `// each drop shows the bright shop upside down: light at its lower rim, dark at the top
				float lens = smoothstep( -0.7, 0.8, -gDn.y );
				float near = smoothstep( 13.0, 3.0, 1.0 / gl_FragCoord.w ); // from afar single drops melt into a faint veil
				c += uWarm * gDrop * ( 0.03 + 0.20 * lens ) * mix( 0.22, 1.0, near );
				a = max( a, gDrop * mix( 0.07, 0.30, near ) );` : `// chilled glass mists over near the bottom
				float mist = smoothstep( 0.75, 0.15, vGl.y ) * 0.10;
				c += vec3( 0.75, 0.8, 0.82 ) * mist * 0.5; a = max( a, mist );` }
				gl_FragColor = vec4( c, a );` );

	};

	m.customProgramCacheKey = () => 'glass' + kind;
	return m;

}
