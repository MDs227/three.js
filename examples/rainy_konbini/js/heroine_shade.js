import * as THREE from 'three';

// Cel shading of the heroine. Same light rig as toon.js (the uniforms of a ToonLight are shared by reference), with
// material tables per vertex so that her whole outfit is one draw call.

const AROUND = /* glsl */`
	uniform vec3 uCube[ 6 ];
	// what falls on a surface from its own side: in front of the shop that is ten times more on one side of her than on the other
	vec3 around( vec3 n ) { vec3 q = n * n; return q.x * ( n.x > 0.0 ? uCube[ 0 ] : uCube[ 1 ] ) + q.y * ( n.y > 0.0 ? uCube[ 2 ] : uCube[ 3 ] ) + q.z * ( n.z > 0.0 ? uCube[ 4 ] : uCube[ 5 ] ); }
	const vec3 EYE = vec3( 0.30, 0.45, 0.25 );
	float middle() { return dot( uCube[ 0 ] + uCube[ 1 ] + uCube[ 2 ] + uCube[ 3 ] + uCube[ 4 ] + uCube[ 5 ], EYE ) / 6.0; }
	float dusk() { return 1.0 - smoothstep( 0.22, 0.45, middle() ); } // 1 out on the street, 0 in the shop
	// light that comes past her: each edge takes it from where that edge looks, out in the dark it keeps the colour of the shop
	vec3 past( vec3 N, vec3 V ) {
		vec3 c = around( normalize( N - V * 0.8 ) );
		float d = dusk();
		return mix( mix( vec3( dot( c, EYE ) ), c, 0.6 ), c * vec3( 1.12, 1.0, 0.78 ), d ) * ( 0.95 + 2.15 * d );
	}
`;

const LIGHT = /* glsl */`
	${ AROUND }
	uniform vec3 uAmbSky, uAmbGround, uKeyDir, uKeyColor, uRimDir, uRimColor;
	uniform float uWet, uTime, uGain;
	uniform vec4 uScreen; // the phone in her hand: middle of the glass, strength
	uniform vec3 uScreenDir;

	vec3 screenLight( vec3 P, vec3 N ) {
		if ( uScreen.w <= 0.0 ) return vec3( 0.0 );
		vec3 d = uScreen.xyz - P; float r = dot( d, d ) + 0.007; d = normalize( d );
		return vec3( 0.60, 0.80, 1.0 ) * uScreen.w / r * smoothstep( - 0.25, 0.85, dot( N, d ) ) * smoothstep( - 0.05, 0.65, - dot( d, uScreenDir ) );
	}

	// the eye adapts: coloured light tints her less than it tints the walls, and she stays readable at night without burning out in the shop
	vec3 calm( vec3 c ) { return mix( vec3( dot( c, vec3( 0.30, 0.50, 0.20 ) ) ), c, 0.58 ); }
	#define AMB_SKY calm( uAmbSky )
	#define AMB_GROUND calm( uAmbGround )
	#define KEY_COLOR calm( uKeyColor )
	#define RIM_COLOR calm( uRimColor )
	float nightGain() { return uGain * min( 2.4, 0.88 * inversesqrt( max( 0.01, dot( uAmbSky + uKeyColor * 0.45, vec3( 0.30, 0.45, 0.25 ) ) ) ) ); }

	/** Nc: the calmer normal that decides where the drawn shadow runs, part: how much of the light keeps its side */
	vec3 toonLit( vec3 albedo, vec3 shade, vec3 N, vec3 Nc, vec3 V, float ao, float soft, float part, float rimK, float spec, float gloss ) {
		float k = dot( Nc, uKeyDir ), t = k * 0.5 + 0.5;
		part *= 0.60 + 0.40 * dusk();
		float lit = smoothstep( 0.5 - soft, 0.5 + soft, t - ( 1.0 - ao ) * 0.45 );
		vec3 amb = mix( mix( AMB_GROUND, AMB_SKY, N.y * 0.5 + 0.5 ), calm( around( N ) ), part ) * ( 0.30 + 0.70 * ao );
		float turn = mix( 0.36, mix( 0.08, 0.42, smoothstep( - 0.95, 0.10, k ) ), part * 1.4 ); // the light still reaches round the edges, not the middle of the back
		vec3 c = mix( albedo * shade * ( amb + KEY_COLOR * turn ), albedo * ( amb + KEY_COLOR * ( 0.90 + 0.16 * t ) ), lit ) * nightGain();
		float fres = 1.0 - saturate( dot( N, V ) ), thin = 1.0 - 0.85 * smoothstep( 0.10, 0.40, fwidth( fres ) ); // a rim thinner than a pixel would sparkle
		float hi = max( albedo.r, max( albedo.g, albedo.b ) ) + 1e-4, dyed = smoothstep( 0.30, 0.65, 1.0 - min( albedo.r, min( albedo.g, albedo.b ) ) / hi ); // dyed cloth keeps its hue in that light: navy does not turn beige
		c += past( N, V ) * mix( mix( vec3( 1.0 ), albedo, 0.5 ), albedo / hi * 0.42, dyed * 0.9 ) * smoothstep( 0.44, 0.74, fres ) * rimK * thin * ( 0.4 + 0.6 * ao );
		if ( spec > 0.001 ) {
			float s = pow( saturate( dot( N, normalize( V + uKeyDir ) ) ), gloss ), r = pow( saturate( dot( N, normalize( V + uRimDir ) ) ), gloss * 0.6 );
			c += ( ( KEY_COLOR + amb * 0.6 ) * smoothstep( 0.30, 0.70, s ) + RIM_COLOR * smoothstep( 0.30, 0.80, r ) * 0.6 ) * spec * ao;
		}
		return c;
	}
`;

const END = /* glsl */`
	#include <tonemapping_fragment>
	#include <colorspace_fragment>
	#include <fog_fragment>
`;

// skinned position and world normal; SWAY moves loose cloth after the bones
const SKIN_VERT = /* glsl */`
	#include <beginnormal_vertex>
	#include <skinbase_vertex>
	#include <skinnormal_vertex>
	#include <begin_vertex>
	#include <morphtarget_vertex>
	#include <skinning_vertex>
`;
const SKIN_PARS = /* glsl */`
	#include <common>
	#include <fog_pars_vertex>
	#include <morphtarget_pars_vertex>
	#include <skinning_pars_vertex>
	centroid varying vec2 vUv;
	centroid varying vec3 vN, vWorld;
`;
const SWAY = /* glsl */`
	uniform float uTuck;
	uniform vec3 uSway;
	uniform vec2 uFlutter;
	uniform float uTimeV;
	vec3 sway( vec3 p, vec3 n, float loose ) {
		float a = p.y * 21.0 + p.x * 9.0 - uTimeV * 17.0, b = p.z * 24.0 - p.y * 13.0 + uTimeV * 12.5;
		return loose * ( uSway + n * ( sin( a ) + sin( b ) * 0.8 ) * uFlutter.x );
	}
`;

// In the crouch the knees press against the skirt. The skin below the cloth gives way, as a soft thing would.
const TUCK = /* glsl */`if ( aMat < 0.5 ) transformed -= normalize( objectNormal ) * uTuck * smoothstep( 0.40, 0.47, position.y ) * step( position.y, 0.95 );`;

// SKIN KNIT WOOL SOCK SHIRT SHOE SOLE SILK SHORTS BUTTON (tools/heroine/geo.py)
const BODY_VERT = /* glsl */`
	attribute float aMat;
	attribute vec3 aTint, aFx;
	centroid varying vec4 vRest;
	#ifndef CLERK
		attribute vec2 aDuv;
	#endif
	centroid varying vec2 vDuv;
	centroid varying vec3 vTint, vShade;
	centroid varying vec4 vDet, vPar;
	centroid varying vec4 vFx;
	#ifndef CLERK
		attribute vec3 aSoft;
		centroid varying vec3 vSoft;
	#endif
	${ SKIN_PARS }
	${ SWAY }
	void main() {
		vUv = uv;
		vRest = vec4( position, aMat );
		#ifdef CLERK
			vDuv = vec2( 0.0 );
		#else
			vDuv = aDuv;
		#endif
		vTint = pow( aTint, vec3( 2.2 ) );
		int m = int( aMat + 0.5 );
		if ( m == 0 ) vTint *= vec3( 1.05, 1.08, 1.13 );
		// detail channel; ( tiles per metre, bump depth, albedo modulation, terminator softness ); ( ao, rim, gloss, wetness )
		vDet = vec4( 0.0 ); vPar = vec4( 1.0, 0.0, 0.0, 0.10 ); vShade = vec3( 0.96, 0.84, 0.85 ); vFx = vec4( aFx.x, 0.75, 0.0, 0.25 );
		if ( m == 0 && position.y > 0.5 && position.y < 0.95 ) { float k = smoothstep( 0.605, 0.665, position.y ); vTint = mix( vTint, vec3( 0.0170, 0.0245, 0.0500 ), k ); vShade = mix( vShade, vec3( 0.60, 0.64, 0.86 ), k ); vFx.xy *= 1.0 - 0.5 * k; } // under the skirt there is only the dark lining
		if ( m == 1 ) { vDet.x = 1.0; vPar = vec4( 21.0, 0.0011, 0.34, 0.115 ); vShade = vec3( 0.74, 0.745, 0.80 ); vFx.yw = vec2( 0.9, 0.9 ); }
		else if ( m == 2 ) { vTint *= vec3( 0.80, 0.70, 0.56 ); vDet.y = 1.0; vPar = vec4( 11.0, 0.0005, 0.22, 0.05 ); vShade = vec3( 0.60, 0.64, 0.86 ); vFx.yw = vec2( 0.16 * smoothstep( 0.55, 0.95, aFx.x ), 1.0 ); }
		else if ( m == 3 ) { vDet.z = 1.0; vPar = vec4( 22.0, 0.0008, 0.50, 0.06 ); vShade = vec3( 0.62, 0.66, 0.82 ); vFx.yw = vec2( 0.42, 1.0 ); }
		else if ( m == 4 ) { vPar.w = 0.04; vShade = vec3( 0.68, 0.72, 0.86 ); }
		else if ( m == 5 ) { vPar.w = 0.05; vShade = vec3( 0.66, 0.70, 0.82 ); vFx.yzw = vec3( 0.9, 0.12, 0.6 ); }
		else if ( m == 6 ) { vDet.w = 1.0; vPar = vec4( 11.0, 0.004, 0.7, 0.10 ); vShade = vec3( 0.6 ); vFx.zw = vec2( 0.2, 1.0 ); }
		else if ( m == 7 ) { vPar.w = 0.05; vShade = vec3( 0.62, 0.56, 0.68 ); vFx.z = 0.10; }
		else if ( m == 8 ) { vTint = vec3( 0.0177, 0.0259, 0.0539 ); vShade = vec3( 0.60, 0.64, 0.86 ); vFx = vec4( 0.6, 0.0, 0.0, 0.6 ); } // reads as the inside of the skirt
		else if ( m == 9 ) { vShade = vec3( 0.6 ); vFx.z = 0.12; }
		#ifdef CLERK // POLO COLLAR TROUSERS TAG (tools/heroine/clerk.py)
			if ( m == 10 ) { vPar.w = 0.07; vShade = vec3( 0.60, 0.64, 0.80 ); vFx.yw = vec2( position.z > 0.04 && position.y > 1.155 && abs( position.x ) < 0.1 ? 0.0 : 0.40, 0.3 ); }
			else if ( m == 11 ) { vPar.w = 0.05; vShade = vec3( 0.60, 0.70, 0.80 ); vFx.y = 0.4; }
			else if ( m == 12 ) { vPar.w = 0.07; vShade = vec3( 0.62, 0.66, 0.80 ); vFx.y = 0.3; }
			else if ( m == 13 ) { vShade = vec3( 0.80, 0.82, 0.88 ); vFx.y = 0.0; }
		#endif
		${ SKIN_VERT }
		${ TUCK }
		transformed += sway( transformed, objectNormal, aFx.y );
		vN = mat3( modelMatrix ) * objectNormal;
		#ifndef CLERK
			vSoft = aSoft;
			#ifdef USE_SKINNING
				vSoft = mat3( skinMatrix ) * vSoft;
			#endif
			vSoft = mat3( modelMatrix ) * vSoft;
		#endif
		vec4 mvPosition = modelViewMatrix * vec4( transformed, 1.0 );
		gl_Position = projectionMatrix * mvPosition;
		if ( m == 9 ) { vec4 q = projectionMatrix * vec4( mvPosition.xyz + vec3( 0.0, 0.0, 0.006 ), 1.0 ); gl_Position.z = q.z / q.w * gl_Position.w; } // a button is not lost where the knit bends over the skirt
		vWorld = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
		#include <fog_vertex>
	}
`;
const BODY_FRAG = /* glsl */`
	uniform sampler2D map, detail;
	centroid varying vec2 vUv, vDuv;
	centroid varying vec3 vN, vWorld, vTint, vShade;
	centroid varying vec4 vDet, vPar, vFx;
	#include <common>
	#include <fog_pars_fragment>
	${ LIGHT }
	centroid varying vec4 vRest;
	#ifndef CLERK
		centroid varying vec3 vSoft;
		// folds of the loose sweater as heights ( m ) over its rest position: pushed together at the elbows, gathered above
		// cuffs and hem, pulled from the arm pits
		float folds( vec3 p ) {
			float s = abs( p.x ), n = sin( p.x * 17.0 + p.y * 9.0 + 2.0 ) + sin( p.y * 23.0 - p.x * 11.0 + p.z * 13.0 );
			float a = atan( p.z + 0.015, p.y - 1.240 ), e = ( s - 0.335 ) / 0.062, arm = smoothstep( 0.150, 0.215, s );
			float inner = mix( 0.16, 1.0, smoothstep( - 0.25, 0.85, sin( a ) ) ); // the crook of the arm is pushed together, the outside is pulled smooth
			float sleeve = 0.0054 * inner * exp( - e * e ) * sin( ( s - 0.335 ) * 150.0 + 2.2 * sin( a + 0.6 ) + 1.5 * n )
				+ 0.0040 * smoothstep( 0.385, 0.470, s ) * smoothstep( 0.484, 0.476, s ) * sin( a * 6.0 + 1.6 * n )
				+ 0.0026 * smoothstep( 0.49, 0.42, s ) * sin( a * 2.0 + s * 34.0 + n );
			float b = atan( p.x, p.z ), r = length( vec2( s - 0.128, p.y - 1.165 ) ), t = atan( s - 0.150, 1.185 - p.y );
			float body = 0.0056 * smoothstep( 1.020, 0.880, p.y ) * smoothstep( 0.846, 0.862, p.y ) * sin( b * 11.0 + 1.7 * n )
				+ 0.0046 * smoothstep( 0.02, 0.07, r ) * smoothstep( 0.30, 0.10, r ) * sin( t * 9.0 + 0.9 * n + 1.0 )
				+ 0.0030 * smoothstep( 1.240, 1.10, p.y ) * smoothstep( 0.90, 1.0, p.y ) * sin( p.y * 46.0 - s * 26.0 + 1.4 * n );
			return mix( body, sleeve, arm );
		}
	#endif
	#ifdef CLERK
		uniform sampler2D tag;
		float band( float x, float w, float a, float b ) { return smoothstep( a - w, a + w, x ) * smoothstep( b + w, b - w, x ); }
		// the stripes of the shop round chest and sleeves, buttons and seams, drawn from the rest position
		vec3 dressed( vec3 c ) {
			vec3 p = vRest.xyz, w = fwidth( p ) * 0.6 + 0.00015; float s = abs( p.x );
			const vec3 GOLD = vec3( 0.80, 0.55, 0.145 ), TEAL = vec3( 0.085, 0.335, 0.320 ), IVORY = vec3( 0.86, 0.84, 0.76 );
			bool sleeve = s > 0.152;
			float x = sleeve ? 0.2440 - s : 1.1440 - p.y, e = sleeve ? w.x : w.y, k = sleeve ? 0.62 : 1.0;
			c = mix( c, IVORY, band( x, e, 0.0, 0.0045 * k ) ); c = mix( c, GOLD, band( x, e, 0.0045 * k, 0.0160 * k ) ); c = mix( c, TEAL, band( x, e, 0.0205 * k, 0.0440 * k ) );
			if ( ! sleeve && p.z > 0.05 ) {
				float y = band( p.y, w.y, 1.1600, 1.2800 );
				c *= 1.0 - 0.45 * y * band( s, w.x, 0.0125, 0.0140 ) - 0.45 * band( p.y, w.y, 1.1590, 1.1605 ) * band( s, w.x, 0.0, 0.0140 );
				for ( int i = 0; i < 3; i ++ ) { float r = length( vec2( p.x, p.y - 1.2400 + 0.0320 * float( i ) ) ), q = max( w.x, w.y ); c = mix( c, c * 0.45, smoothstep( 0.0062 + q, 0.0062 - q, r ) ); c = mix( c, IVORY, smoothstep( 0.0050 + q, 0.0050 - q, r ) ); }
			}
			return c * ( 1.0 - 0.35 * ( sleeve ? band( s, w.x, 0.2445, 0.2460 ) : band( p.y, w.y, 0.8760, 0.8775 ) ) );
		}
	#endif
	void main() {
		vec3 albedo = texture2D( map, vUv ).rgb * vTint, N = normalize( vN ), V = normalize( cameraPosition - vWorld );
		#ifdef CLERK
			if ( vRest.w > 12.5 ) albedo = texture2D( tag, vUv ).rgb; else if ( vRest.w > 9.5 && vRest.w < 10.5 ) albedo = dressed( albedo );
		#endif
		float ao = vFx.x;
		vec3 shade = vShade;
		if ( ! gl_FrontFacing ) { N = - N; ao *= 0.4; }
		float fold = 1.0;
		#ifndef CLERK
			if ( vDet.x > 0.5 && vRest.w < 1.5 ) {
				vec3 px = dFdx( vRest.xyz ), py = dFdy( vRest.xyz ), sx = dFdx( vWorld ), sy = dFdy( vWorld ), r1 = cross( sy, N ), r2 = cross( N, sx );
				float h = folds( vRest.xyz ), det = dot( sx, r1 ), far = 1.0 - smoothstep( 0.004, 0.014, max( length( px ), length( py ) ) );
				N = normalize( abs( det ) * N - sign( det ) * far * ( ( folds( vRest.xyz + px ) - h ) * r1 + ( folds( vRest.xyz + py ) - h ) * r2 ) );
				fold = 1.0 - 0.26 * far * smoothstep( 0.0006, - 0.0050, h );
				shade *= mix( vec3( 0.62, 0.64, 0.70 ), vec3( 0.94 ), smoothstep( 2.0, 1.2, nightGain() ) ); // what is turned away from the shop sinks into the night
			}
		#endif
		if ( vPar.y > 0.0 ) {
			vec2 uv0 = vDuv * vPar.x, a1 = dFdx( vDuv ), a2 = dFdy( vDuv ), e = vec2( 0.012, 0.0 );
			float h = dot( texture2D( detail, uv0 ), vDet );
			float amp = vPar.y * ( 1.0 - smoothstep( 0.12, 0.42, max( abs( a1.x ) + abs( a2.x ), abs( a1.y ) + abs( a2.y ) ) * vPar.x * 9.0 ) ); // none once the stitches are too small to see
			if ( amp > 0.0 ) {
				vec2 g = vec2( dot( textureLod( detail, uv0 + e.xy, 0.0 ) - textureLod( detail, uv0 - e.xy, 0.0 ), vDet ), dot( textureLod( detail, uv0 + e.yx, 0.0 ) - textureLod( detail, uv0 - e.yx, 0.0 ), vDet ) ) / ( 2.0 * e.x ) * vPar.x;
				vec3 p1 = cross( dFdy( vWorld ), N ), p2 = cross( N, dFdx( vWorld ) ), T = p1 * a1.x + p2 * a2.x, B = p1 * a1.y + p2 * a2.y;
				float n = inversesqrt( max( 1e-20, max( dot( T, T ), dot( B, B ) ) ) );
				N = normalize( N - ( T * g.x + B * g.y ) * n * min( amp, 0.9 / max( 1e-3, length( g ) ) ) );
			}
			albedo *= 1.0 + ( h - 0.55 ) * vPar.z;
		}
		float wet = uWet * vFx.w * ( 0.55 + 0.45 * smoothstep( - 0.2, 0.6, N.y ) );
		albedo *= mix( vec3( 1.0 ), vec3( 0.66, 0.70, 0.76 ), wet );
		vec3 Nc = N;
		#ifndef CLERK
			// the drawn shadow of the knit follows the body, not each stitch and crease: a few large shapes, no blots
			if ( vDet.x > 0.5 ) Nc = normalize( mix( normalize( vSoft ) * ( gl_FrontFacing ? 1.0 : - 1.0 ), N, 0.22 ) );
		#endif
		gl_FragColor = vec4( toonLit( albedo * fold, shade, N, Nc, V, ao, vPar.w, vRest.w < 0.5 ? 0.35 : 0.70, vFx.y, vFx.z + wet * 0.10, 34.0 ) + albedo * screenLight( vWorld, N ) * ( 0.4 + 0.6 * ao ), 1.0 );
		${ END }
	}
`;

const HAIR_VERT = /* glsl */`
	attribute vec4 aHair;
	attribute vec3 aKind;
	attribute vec3 aTan;
	centroid varying vec4 vHair;
	centroid varying vec3 vTan, vKind;
	${ SKIN_PARS }
	void main() {
		vUv = uv; vHair = aHair; vKind = aKind;
		${ SKIN_VERT }
		vec3 tg = aTan;
		#ifdef USE_SKINNING
			tg = mat3( skinMatrix ) * tg;
		#endif
		vTan = mat3( modelMatrix ) * tg;
		vN = mat3( modelMatrix ) * objectNormal;
		vec4 mvPosition = modelViewMatrix * vec4( transformed, 1.0 );
		gl_Position = projectionMatrix * mvPosition;
		vWorld = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
		#include <fog_vertex>
	}
`;
const HAIR_FRAG = /* glsl */`
	uniform sampler2D map;
	uniform vec3 uRoot, uTip;
	centroid varying vec4 vHair;
	centroid varying vec3 vN, vWorld, vTan, vKind;
	centroid varying vec2 vUv;
	#include <common>
	#include <fog_pars_fragment>
	${ LIGHT }
	#ifdef CLERK // brown hair shines warm, black hair cool
		const vec3 BAND = vec3( 0.95, 0.74, 0.56 ), SILK = vec3( 0.86, 0.66, 0.50 );
	#else
		const vec3 BAND = vec3( 0.78, 0.82, 0.90 ), SILK = vec3( 0.74, 0.78, 0.86 );
	#endif
	void main() {
		vec3 N = normalize( vN ), V = normalize( cameraPosition - vWorld ), T = normalize( vTan );
		if ( ! gl_FrontFacing ) N = - N;
		vec3 m = texture2D( map, vUv ).rgb;
		float ao = vHair.x, along = vHair.y, bright = smoothstep( 2.0, 1.2, nightGain() ); // 1 in the lit shop, 0 on the road
		if ( vKind.x > 6.5 ) { // the clip
			gl_FragColor = vec4( toonLit( vec3( 0.62, 0.66, 0.72 ), vec3( 0.6 ), N, N, V, 1.0, 0.1, 0.4, 1.0, 0.8, 60.0 ), 1.0 );
			${ END }
			return;
		}
		// each broad lock is rounded on its own and dark where it meets the next one
		float u = clamp( vKind.z + ( m.g - 0.5 ) * 0.35, - 1.1, 1.1 ), lock = 2.0 * cos( u * 1.42 ) - 1.0, groove = smoothstep( 0.62, 1.05, abs( u ) );
		N = normalize( N + cross( T, N ) * u * 0.34 );
		vec3 albedo = mix( uRoot, uTip, smoothstep( 0.15, 1.0, along ) ) * mix( vec3( 1.05, 1.0, 0.93 ), vec3( 0.97, 1.0, 1.05 ), bright ) * ( 0.80 + 0.44 * m.r ) * ( 0.90 + 0.20 * vKind.y ) * ( 1.0 + 0.10 * lock - 0.36 * groove );
		albedo *= 1.0 - 0.30 * uWet; ao *= 1.0 - 0.30 * groove;
		vec3 c = toonLit( albedo, vec3( 0.68, 0.67, 0.70 ), N, N, V, ao, 0.22, 0.5, 0.0, 0.0, 1.0 );
		#ifndef CLERK
			c /= 1.0 + 38.0 * dot( c, vec3( 0.30, 0.45, 0.25 ) ) * bright; // black hair stays black next to the bright counter
		#endif
		// one soft highlight across the locks, a little higher on one than on the next, and a faint sheen below it
		vec3 amb = mix( AMB_GROUND, AMB_SKY, 0.75 ) * nightGain();
		vec3 Ts = normalize( T + N * ( ( m.b - 0.5 ) * 0.16 + lock * 0.05 + ( vKind.y - 0.5 ) * 0.10 - 0.02 ) );
		float th = dot( Ts, normalize( normalize( uKeyDir + vec3( 0.0, 0.8, 0.0 ) ) + V ) );
		float band = pow( sqrt( max( 0.0, 1.0 - th * th ) ), mix( 58.0, 44.0, uWet ) ) * saturate( dot( N, V ) * 1.4 );
		c += ( amb * 0.9 + KEY_COLOR * 0.30 ) * BAND * smoothstep( 0.10, 0.95, band * ( 0.80 + 0.30 * lock ) * ( 0.82 + 0.36 * m.b ) ) * mix( 0.18 + 0.16 * uWet, 0.23, bright ) * ( 1.0 - 0.78 * smoothstep( 0.20, 0.70, along ) ) * ao;
		float silk = pow( saturate( dot( N, normalize( V + vec3( 0.0, 0.55, 0.0 ) ) ) ), 6.0 );
		c += ( amb * 0.8 + KEY_COLOR * 0.22 ) * SILK * silk * smoothstep( - 0.2, 0.9, lock ) * ( 0.7 + 0.6 * m.b ) * mix( 0.075, 0.040, bright ) * ( 0.4 + 0.6 * ao );
		// light from behind: thin silhouettes glow, strands catch it
		float fres = 1.0 - saturate( abs( dot( N, V ) ) ), side = 1.0 - 0.80 * smoothstep( 0.16, 0.50, fwidth( fres ) );
		float inner = step( 0.5, vKind.x ) * step( vKind.x, 1.5 );
		c += past( N, V ) * vec3( 0.62, 0.64, 0.72 ) * mix( 1.0, 0.30, bright ) * ( 1.0 - 0.75 * inner ) * ( smoothstep( 0.42, 0.95, fres + ( m.b - 0.5 ) * 0.25 ) * side * 0.60 + pow( fres, 3.0 ) * 0.06 ) * mix( vec3( 1.0 ), vec3( 0.80, 0.66, 0.52 ), 0.45 ) * ( 0.35 + 0.65 * ao );
		gl_FragColor = vec4( c + ( albedo + 0.02 ) * screenLight( vWorld, N ) * ao, 1.0 );
		${ END }
	}
`;

const FACE_VERT = /* glsl */`
	attribute float aMat;
	attribute vec2 aFace; // ( occlusion, outline )
	centroid varying float vMat, vAo;
	${ SKIN_PARS }
	void main() {
		vUv = uv; vMat = aMat; vAo = aFace.x;
		${ SKIN_VERT }
		vN = mat3( modelMatrix ) * objectNormal;
		vec4 mvPosition = modelViewMatrix * vec4( transformed, 1.0 );
		gl_Position = projectionMatrix * mvPosition;
		vWorld = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
		#include <fog_vertex>
	}
`;
const FACE_FRAG = /* glsl */`
	uniform sampler2D map;
	uniform vec3 uFaceCenter, uFaceDir;
	uniform float uBlush;
	centroid varying vec2 vUv;
	centroid varying vec3 vN, vWorld;
	centroid varying float vMat, vAo;
	#include <common>
	#include <fog_pars_fragment>
	${ LIGHT }
	void main() {
		vec4 tex = texture2D( map, vUv );
		vec3 N = normalize( vN ), V = normalize( cameraPosition - vWorld );
		#ifdef OVERLAY
			// iris, glint, eye line, lash, brow: drawn over the opaque face
			#ifdef CLERK // brown eyes and brows
				float g = dot( tex.rgb, vec3( 0.3, 0.5, 0.2 ) );
				if ( vMat < 0.5 ) tex.rgb = mix( vec3( 0.022, 0.008, 0.004 ), vec3( 0.50, 0.225, 0.085 ), smoothstep( 0.0, 0.42, g ) ); else if ( vMat > 3.5 ) tex.rgb = vec3( 0.075, 0.036, 0.021 );
			#endif
			vec3 L = ( AMB_SKY * 0.85 + KEY_COLOR * ( 0.55 + 0.35 * saturate( dot( uFaceDir, uKeyDir ) ) ) ) * nightGain();
			vec3 c = tex.rgb * ( vMat < 0.5 ? L * 1.05 + 0.012 : vMat < 1.5 ? L * 1.5 + 0.10 : L * 0.9 );
			gl_FragColor = vec4( c + ( tex.rgb + ( vMat < 1.5 ? 0.06 : 0.0 ) ) * screenLight( vWorld, uFaceDir ), tex.a );
		#else
			if ( ! gl_FrontFacing ) N = - N;
			vec3 ball = normalize( normalize( vWorld - uFaceCenter ) + uFaceDir * 0.45 );
			float skin = 1.0 - step( 0.5, vMat );
			vec3 Nl = normalize( mix( N, ball, 0.80 * skin ) );
			vec3 albedo = tex.rgb;
			vec3 c = toonLit( albedo * ( vMat < 0.5 ? vec3( 1.05, 1.08, 1.13 ) : vec3( 1.0 ) ), vMat < 1.5 ? vec3( 0.97, 0.87, 0.88 ) : vec3( 0.84, 0.84, 0.90 ), Nl, Nl, V, vAo, 0.13, 0.30, 0.0, 0.0, 1.0 );
			float fres = 1.0 - saturate( dot( N, V ) );
			c += past( N, V ) * mix( vec3( 1.0 ), albedo, 0.6 ) * smoothstep( 0.52, 0.80, fres ) * ( 1.0 - 0.85 * smoothstep( 0.10, 0.40, fwidth( fres ) ) ) * 0.55 * skin * vAo;
			if ( vMat > 0.5 && vMat < 1.5 ) c *= 0.8;
			gl_FragColor = vec4( c + albedo * screenLight( vWorld, normalize( mix( N, ball, 0.5 * skin ) ) ) * ( 0.3 + 0.7 * vAo ), 1.0 );
		#endif
		${ END }
	}
`;

const LINE_VERT = /* glsl */`
	uniform float uWidth;
	centroid varying vec3 vLine;
	varying float vGlow; // how readily this line takes the light behind it
	${ SKIN_PARS }
	#if LINE == 0
		attribute float aMat;
		attribute vec3 aTint, aFx;
		${ SWAY }
	#elif LINE == 1
		attribute vec4 aHair;
	#else
		attribute vec2 aFace;
	#endif
	void main() {
		vUv = uv;
		${ SKIN_VERT }
		float w = 1.0;
		vGlow = 0.5;
		#if LINE == 0
			${ TUCK }
			transformed += sway( transformed, objectNormal, aFx.y );
			w = aFx.z; vec3 t = pow( aTint, vec3( 2.2 ) ); int m = int( aMat + 0.5 );
			vGlow = m == 2 ? 0.25 : m == 3 ? 0.40 : 1.0;
			vLine = m == 0 ? vec3( 0.20, 0.075, 0.062 ) : m == 4 || m == 5 ? vec3( 0.105, 0.11, 0.14 ) : m == 7 ? vec3( 0.03, 0.008, 0.012 ) : t * mix( vec3( 0.13, 0.11, 0.12 ), vec3( 0.35 ), step( max( t.r, t.b ), 0.1 ) );
		#elif LINE == 1
			w = aHair.w; vGlow = 0.10;
			#ifdef CLERK
				vLine = vec3( 0.0130, 0.0068, 0.0046 );
			#else
				vLine = vec3( 0.0045, 0.0050, 0.0075 );
			#endif
		#else
			w = aFace.y; vLine = vec3( 0.17, 0.060, 0.052 );
		#endif
		vN = mat3( modelMatrix ) * objectNormal; vWorld = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
		vec4 mvPosition = modelViewMatrix * vec4( transformed, 1.0 );
		vec3 nv = normalize( ( modelViewMatrix * vec4( objectNormal, 0.0 ) ).xyz );
		float d = - mvPosition.z;
		// constant on screen near the camera, never thicker than a pen line in the world, gone in the distance
		float px = min( d * uWidth, 0.0030 ) * ( 1.0 - smoothstep( 14.0, 26.0, d ) );
		mvPosition.xyz += nv * px * w;
		gl_Position = projectionMatrix * mvPosition;
		#if LINE == 1 // hair lies in layers thinner than a line: the line keeps 8 mm behind them, or both would take turns along the edge
			vec4 back = projectionMatrix * vec4( mvPosition.xy, mvPosition.z - 0.008, 1.0 );
			gl_Position.z = back.z / back.w * gl_Position.w;
		#endif
		#include <fog_vertex>
	}
`;
const LINE_FRAG = /* glsl */`
	centroid varying vec3 vLine, vN, vWorld;
	varying float vGlow;
	#include <common>
	#include <fog_pars_fragment>
	${ AROUND }
	void main() {
		// the pen line is dark; where the shop stands behind that edge, it is the light itself that draws it
		vec3 b = past( normalize( vN ), normalize( cameraPosition - vWorld ) );
		float k = smoothstep( 1.5, 2.6, dot( b, EYE ) / ( 2.6 * middle() ) ) * dusk() * vGlow;
		gl_FragColor = vec4( mix( vLine * 0.25, b * ( 0.16 + vLine ), k ), 1.0 );
		${ END }
	}
`;

/** All materials of the figure share these uniforms by reference. */
export function makeShared( light ) {

	return { light: light.uniforms, uGain: { value: 1 }, uTime: { value: 0 }, uTimeV: { value: 0 }, uSway: { value: new THREE.Vector3() }, uFlutter: { value: new THREE.Vector2() }, uTuck: { value: 0 }, uWidth: { value: 0.00125 }, uScreen: { value: new THREE.Vector4() }, uScreenDir: { value: new THREE.Vector3( 0, 0, 1 ) } };

}

function material( name, S, vertexShader, fragmentShader, uniforms, opts = {} ) {

	const { light, ...own } = S;
	return new THREE.ShaderMaterial( {
		name, vertexShader, fragmentShader, fog: true,
		uniforms: { ...THREE.UniformsUtils.clone( THREE.UniformsLib.fog ), ...light, ...own, ...uniforms },
		...opts
	} );

}

/**
 * A software renderer ( pictures and films of this game are made with one ) gets the depth of triangles
 * thinner than a pixel wrong: dots of the sweater shine through the hair in front of it.
 * There, no point may lie nearer than the first corner of its triangle.
 */
function steady( m ) {

	m.onBeforeCompile = ( shader, renderer ) => {

		const gl = renderer.getContext(), info = gl.getExtension( 'WEBGL_debug_renderer_info' );
		if ( ! /swiftshader|llvmpipe|basic render/i.test( gl.getParameter( info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER ) ) ) return;
		shader.vertexShader = shader.vertexShader.replace( 'void main() {', 'flat varying float vNear;\nvoid main() {' ).replace( 'gl_Position = projectionMatrix * mvPosition;', 'gl_Position = projectionMatrix * mvPosition;\nvec4 nearest = projectionMatrix * ( mvPosition + vec4( 0.0, 0.0, 0.01, 0.0 ) ); vNear = nearest.z / nearest.w * 0.5 + 0.5;' );
		shader.fragmentShader = shader.fragmentShader.replace( 'void main() {', 'flat varying float vNear;\nvoid main() {\n\tgl_FragDepth = max( gl_FragCoord.z, vNear );' );

	};

	return m;

}

const role = ( clerk, defines = {} ) => ( { defines: clerk ? { ...defines, CLERK: '' } : defines } ); // the clerk has her own patterns and colours

export const bodyMaterial = ( S, map, detail, tag = null ) => steady( material( 'heroineBody', S, BODY_VERT, BODY_FRAG, { map: { value: map }, detail: { value: detail }, ...( tag && { tag: { value: tag } } ) }, { side: THREE.DoubleSide, ...role( tag ) } ) );
export const hairMaterial = ( S, map, clerk ) => material( 'heroineHair', S, HAIR_VERT, HAIR_FRAG, { map: { value: map }, uRoot: { value: new THREE.Color( clerk ? 0x2e1c15 : 0x2c2a2a ) }, uTip: { value: new THREE.Color( clerk ? 0x543527 : 0x3a3736 ) } }, { side: THREE.DoubleSide, ...role( clerk ) } );
export const faceMaterial = ( S, map ) => steady( material( 'heroineFace', S, FACE_VERT, FACE_FRAG, { map: { value: map }, uBlush: { value: 0 } } ) );
export const overMaterial = ( S, map, clerk ) => material( 'heroineEyes', S, FACE_VERT, FACE_FRAG, { map: { value: map }, uBlush: { value: 0 } }, { ...role( clerk, { OVERLAY: '' } ), transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true } );
export const lineMaterial = ( S, kind, clerk ) => steady( material( 'heroineLine', S, LINE_VERT, LINE_FRAG, {}, { ...role( clerk, { LINE: kind } ), side: THREE.BackSide } ) );

// ---------------------------------------------------------------- umbrella vinyl

const VINYL_VERT = /* glsl */`
	attribute vec3 aP;
	centroid varying vec3 vN, vWorld, vP, vTx, vTz;
	#include <common>
	#include <fog_pars_vertex>
	void main() {
		vP = aP; vTx = mat3( modelMatrix )[ 0 ]; vTz = mat3( modelMatrix )[ 2 ];
		vN = mat3( modelMatrix ) * normal;
		vec4 w = modelMatrix * vec4( position, 1.0 );
		vWorld = w.xyz;
		vec4 mvPosition = viewMatrix * w;
		gl_Position = projectionMatrix * mvPosition;
		#include <fog_vertex>
	}
`;
const VINYL_FRAG = /* glsl */`
	uniform float uOpen, uRain;
	centroid varying vec3 vN, vWorld, vP, vTx, vTz;
	#include <common>
	#include <fog_pars_fragment>
	${ LIGHT }
	vec3 hash3( vec2 p ) { vec3 q = fract( vec3( p.xyx ) * vec3( 0.1031, 0.1030, 0.0973 ) ); q += dot( q, q.yxz + 33.33 ); return fract( ( q.xxy + q.yzz ) * q.zyx ); }
	// one bead per cell: ( position inside the bead -1 .. 1, coverage )
	vec3 bead( vec2 p, float seed, float dens, float px ) {
		vec2 g = floor( p ), f = p - g - 0.5; vec3 r = hash3( g + seed );
		float rad = mix( 0.12, 0.40, r.z * r.z ); vec2 d = ( f - ( r.xy - 0.5 ) * ( 0.9 - 2.0 * rad ) ) / rad; float l = length( d );
		return vec3( d / max( 1.0, l ), hash3( g - seed ).x < dens ? smoothstep( 1.0 + px / rad, 1.0 - px / rad, l ) : 0.0 );
	}
	void main() {
		vec3 N = normalize( vN ), V = normalize( cameraPosition - vWorld );
		if ( ! gl_FrontFacing ) N = - N;
		float t = vP.y, s = vP.z, ph = ( vP.x + t ) * 0.78539816, k = min( t, 1.0 - t );
		vec2 q = vec2( sin( ph ), cos( ph ) ) * s * 0.60;
		// beads and slow runs of water
		float px = max( length( dFdx( q ) ), length( dFdy( q ) ) ), f1 = 1.0 - smoothstep( 0.12, 0.34, px / 0.026 ), f2 = 1.0 - smoothstep( 0.12, 0.34, px / 0.0125 );
		vec3 b1 = bead( q / 0.026, 1.7, 0.75, px / 0.026 ), b2 = bead( q / 0.0125 + 7.3, 5.1, 0.6, px / 0.0125 );
		float lane = ( vP.x + t ) * 7.0, li = floor( lane ), lr = hash3( vec2( li, 3.0 ) ).x, run = fract( s * 0.9 - uTime * ( 0.05 + 0.09 * lr ) + lr * 7.0 );
		float trail = smoothstep( 0.16, 0.0, abs( fract( lane ) - 0.5 + 0.12 * sin( s * 23.0 + lr * 40.0 ) ) ) * smoothstep( 0.55, 0.98, run ) * step( 0.55, hash3( vec2( li, floor( s * 0.9 - uTime * ( 0.05 + 0.09 * lr ) + lr * 7.0 ) ) ).y );
		float water = uRain * smoothstep( 0.35, 0.95, uOpen ), c1 = b1.z * f1, c2 = b2.z * f2, on = max( c1, c2 ) * water;
		vec2 d = c1 > c2 ? b1.xy : b2.xy;
		vec3 Nd = normalize( mix( N, normalize( ( vTx * d.x + vTz * d.y ) * sign( N.y + 1e-4 ) + N * sqrt( max( 0.02, 1.0 - dot( d, d ) ) ) ), on ) );
		float nv = abs( dot( N, V ) ), fres = pow( 1.0 - nv, 2.0 );
		vec3 amb = mix( AMB_GROUND, AMB_SKY, 0.65 );
		float back = pow( saturate( dot( - V, uRimDir ) ), 3.0 );
		vec3 L = amb * 1.35 + KEY_COLOR * ( 0.30 + 0.45 * saturate( dot( N, uKeyDir ) * 0.5 + 0.5 ) ) + RIM_COLOR * ( 0.10 + 0.40 * back );
		// film: milky towards the edge, welded seams, a turned rim
		float seam = smoothstep( 0.030, 0.012, k ), rim = smoothstep( 0.972, 0.986, s ), cap = smoothstep( 0.075, 0.055, s );
		float a = 0.075 + 0.40 * fres + 0.05 * smoothstep( 0.6, 1.0, s );
		a = max( a, seam * 0.34 ); a = max( a, rim * 0.62 ); a = max( a, cap * 0.7 );
		// closed: ten layers lie over each other, each one nearly clear; only the folds, the outline and the strap catch the light
		float shut = 1.0 - smoothstep( 0.0, 0.30, uOpen ), fold = smoothstep( 0.5 - max( 0.030, fwidth( t ) ), 0.5, k ), strap = smoothstep( 0.027, 0.022, abs( s - 0.80 ) );
		float shutA = 0.012 + 0.24 * pow( 1.0 - nv, 6.0 ) + 0.26 * fold + 0.03 * seam + 0.16 * rim;
		a = mix( a, max( max( shutA, strap * 0.15 ), cap * 0.7 ), shut );
		vec3 c = vec3( 0.86, 0.93, 0.97 ) * L * ( 1.0 + 0.35 * rim + 0.2 * seam );
		// beads: a dark lower lip, a lens of light, a spark
		float lens = saturate( dot( Nd, normalize( vec3( 0.0, - 0.4, 0.0 ) + V ) ) );
		a = mix( a, a * 0.7 + 0.22, on ); a += trail * water * 0.10 + ( 1.0 - max( f1, f2 ) ) * water * 0.03;
		c = mix( c, L * ( 0.35 + 1.5 * pow( 1.0 - lens, 1.5 ) ), on * 0.8 );
		vec3 H = normalize( V + uKeyDir ), Hr = normalize( V + uRimDir ), Hu = normalize( V + vec3( - 0.25, 0.95, 0.2 ) );
		float g = 60.0 + 160.0 * on;
		vec3 spec = KEY_COLOR * pow( abs( dot( Nd, H ) ), g ) * 1.3 + RIM_COLOR * pow( abs( dot( Nd, Hr ) ), g ) * 1.1 + amb * pow( abs( dot( Nd, Hu ) ), g ) * 1.4;
		spec = ( spec + L * trail * water * 0.12 + RIM_COLOR * back * 0.05 ) * ( 1.0 - 0.80 * shut );
		gl_FragColor = vec4( c, a );
		#include <tonemapping_fragment>
		#include <colorspace_fragment>
		gl_FragColor.rgb = gl_FragColor.rgb * a + spec;
		gl_FragColor.a = saturate( a + dot( spec, vec3( 0.25 ) ) );
	}
`;

export function vinylMaterial( S ) {

	return material( 'umbrellaVinyl', S, VINYL_VERT, VINYL_FRAG, { uOpen: { value: 1 }, uRain: { value: 1 } }, { side: THREE.DoubleSide, forceSinglePass: true, transparent: true, depthWrite: false, premultipliedAlpha: true } );

}
