import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { gltfImages } from './assets.js';
import { ToonLight, makeToonMaterial, makeOutlineMaterial } from './toon.js';

// The stray cat under the eave. Geometry, skeleton and the two postures come from assets/cat.glb
// (tools/props_cat.py). Everything that moves is procedural: breathing, blinks, ear flicks, tail tip,
// head tracking, purring. Eyes, nose and mouth are drawn in the fur shader from the rest position,
// so they follow the skin exactly and stay sharp at any distance.

const FACE_PARS = /* glsl */`
	varying vec3 vRest, vNr;
	uniform vec3 uHeadC;
	uniform float uHeadS;
	uniform vec3 uEyeC, uEyeA;
	uniform mat3 uHeadInv;
	uniform vec2 uOpen;
	uniform float uSmile, uPupil, uMouth, uEyeGlow, uFur;
	uniform vec2 uLook;

	const vec3 CAT_LINE = vec3( 0.030, 0.019, 0.018 );
	const float EYE_W = 12.7;

	float catFill( float d, float px ) { return smoothstep( - 0.6 * px, 0.6 * px, d ); }

	float catHash( vec3 p ) {
		p = fract( p * vec3( 0.1031, 0.1030, 0.0973 ) );
		p += dot( p, p.yxz + 33.33 );
		return fract( ( p.x + p.y ) * p.z );
	}

	float catNoise( vec3 x ) {
		vec3 i = floor( x ), f = fract( x );
		f = f * f * ( 3.0 - 2.0 * f );
		return mix(
			mix( mix( catHash( i ), catHash( i + vec3( 1, 0, 0 ) ), f.x ), mix( catHash( i + vec3( 0, 1, 0 ) ), catHash( i + vec3( 1, 1, 0 ) ), f.x ), f.y ),
			mix( mix( catHash( i + vec3( 0, 0, 1 ) ), catHash( i + vec3( 1, 0, 1 ) ), f.x ), mix( catHash( i + vec3( 0, 1, 1 ) ), catHash( i + vec3( 1, 1, 1 ) ), f.x ), f.y ), f.z );
	}

	// hair locks, -1..1: radiating from the nose over the face, then down the trunk and legs, along the tail
	float catFur( vec3 r, vec3 h ) {
		vec3 v = h - vec3( 0.0, - 5.0, 12.0 );
		float a = atan( v.y, v.x ) * 0.15915494 * 84.0;
		float th = acos( clamp( v.z / length( v ), - 1.0, 1.0 ) );
		float nh = catNoise( vec3( a, th * 4.2 + 3.0 * sin( a * 2.4 ), 3.0 ) );
		// on the back the hair follows the slope of the spine
		vec3 q = r.z < - 0.108 ? vec3( r.xy * 480.0, r.z * 62.0 ) : vec3( r.x * 430.0, r.y * 58.0, ( r.z - 0.42 * r.y * smoothstep( - 0.005, - 0.045, r.z ) ) * 430.0 );
		q.y += 0.6 * sin( q.x * 1.7 + q.z * 1.3 );
		float n = mix( catNoise( q ), nh, smoothstep( - 36.0, - 28.0, h.y ) * smoothstep( - 22.0, 2.0, h.z ) ) * 2.0 - 1.0;
		return n * smoothstep( 6.0, 26.0, length( v.xy ) + 40.0 * step( h.y, - 40.0 ) );
	}

	// upper and lower lid height at t = x / half width (outer corner at t = 1)
	vec2 catLids( float t, float open ) {
		float s = max( 0.0, 1.0 - pow( min( 1.0, abs( t ) ), 2.35 ) );
		float up = 10.6 * pow( s, 0.60 );
		float lo = - 9.2 * pow( s, 0.66 );
		float shut = mix( - 4.4 + 4.4 * t * t, 3.4 - 6.4 * t * t, uSmile );
		float half1 = 4.0 * open * ( 1.0 - open ); // drowsy: a round, heavy lid instead of a flat one
		return vec2( mix( shut, up, open ) + half1 * ( 1.5 - 3.4 * t * t ), mix( shut, lo, smoothstep( 0.0, 0.55, open ) ) + half1 * ( 1.6 - 3.4 * t * t ) );
	}

	float catSeg( vec2 p, vec2 a, vec2 b ) {
		p -= a;
		b -= a;
		return length( p - b * clamp( dot( p, b ) / dot( b, b ), 0.0, 1.0 ) );
	}

	// signed distance (mm, positive inside) to the eye opening; dist to the upper lid alone in y
	vec2 catEyeD( vec2 e, float open ) {
		float t = e.x / EYE_W;
		vec2 l = catLids( clamp( t, - 1.0, 1.0 ), open );
		float du = 1e3, dl = 1e3;
		vec2 a = catLids( - 1.0, open );
		float xa = - EYE_W;
		for ( int i = 1; i <= 12; i ++ ) {
			float tb = - cos( float( i ) * 0.26179939 );
			vec2 b = catLids( tb, open );
			float xb = tb * EYE_W;
			du = min( du, catSeg( e, vec2( xa, a.x ), vec2( xb, b.x ) ) );
			dl = min( dl, catSeg( e, vec2( xa, a.y ), vec2( xb, b.y ) ) );
			a = b;
			xa = xb;
		}
		float ins = abs( t ) < 1.0 && e.y < l.x && e.y > l.y ? 1.0 : - 1.0;
		return vec2( ins * min( du, dl ), ins * du );
	}

	float catLip( float x ) {
		float q = abs( x ) - 4.9;
		return - 12.6 - sqrt( max( 25.0 - q * q, 0.0 ) );
	}
`;

const FACE_ALBEDO = /* glsl */`
	vec3 fh = ( vRest - uHeadC ) / uHeadS; // head space, millimetres
	float fside = fh.x < 0.0 ? - 1.0 : 1.0;
	vec3 fq = vec3( abs( fh.x ), fh.yz );
	vec3 fR = normalize( cross( vec3( 0.0, 1.0, 0.0 ), uEyeA ) );
	vec3 fU = cross( uEyeA, fR );
	vec3 fd = fq - uEyeC;
	vec2 fe = vec2( dot( fd, fR ), dot( fd, fU ) );
	vec3 fw = fwidth( fh );
	float fpx = max( fw.x, max( fw.y, fw.z ) ) * 0.8 + 1e-4;
	float fOn = step( - 9.0, dot( fd, uEyeA ) ) * step( length( fe ), 22.0 );
	float fOpen = fside > 0.0 ? uOpen.x : uOpen.y;
	// outer corner sits higher on an open eye; a drowsy or closed one hangs level
	fe.y -= mix( - 0.07, 0.17, smoothstep( 0.35, 1.0, fOpen ) ) * fe.x;
	vec2 fD = fOn > 0.5 ? catEyeD( fe, fOpen ) : vec2( - 50.0 );
	float fEye = catFill( fD.x, fpx ) * fOn * smoothstep( 0.02, 0.10, fOpen );
	float fFur = catFur( vRest, fh ) * uFur * ( 1.0 - smoothstep( 1.2, 3.2, fpx ) );
	float fInk = 0.0; // drawn lines: no gloss, no rim
	if ( fOn > 0.5 ) {
		// lid lines: heavy above and towards the outer corner, fine below
		float t = clamp( fe.x / EYE_W, - 1.0, 1.0 );
		float th = mix( 1.1, 2.1, smoothstep( - 1.0, 0.5, t ) ) * ( 1.0 - 0.45 * smoothstep( 0.86, 1.0, t ) );
		th = mix( 1.15 - 0.5 * t * t, th, smoothstep( 0.05, 0.3, fOpen ) );
		fInk = catFill( fD.y + max( th, 0.7 * fpx ), fpx );
		fInk = max( fInk, catFill( fD.x + max( 0.75, 0.5 * fpx ), fpx ) );
		// the upper line runs past the outer corner
		float k = fe.x - ( EYE_W - 1.8 );
		float yc = catLids( 1.0, fOpen ).x + 0.15 * fOpen + mix( - 0.06, 0.08, fOpen ) * k + mix( 0.0, 0.03, fOpen ) * k * k;
		float hw = 1.45 * ( 1.0 - k / 6.6 );
		fInk = max( fInk, catFill( hw - abs( fe.y - yc ), fpx ) * step( 0.0, k ) * step( k, 6.6 ) );
	}
	float fFront = smoothstep( 24.0, 30.0, fh.z ) * step( abs( fh.x ), 21.0 );
	float fMouth = 0.0;
	{
		// closed lips: a soft w; open: one rounded opening that the falling jaw stretches
		float ax = abs( fh.x );
		float y0 = catLip( fh.x );
		float yT = mix( y0, - 13.9 - 0.022 * ax * ax, min( 1.0, uMouth * 2.0 ) );
		float w = 8.6;
		float yB = mix( yT, - 21.6, uMouth ) + 7.0 * uMouth * pow( min( 1.0, ax / w ), 2.6 );
		float ins = min( yT - fh.y, fh.y - yB );
		fMouth = catFill( ins, fpx * 0.5 ) * step( ax, w ) * step( 0.02, uMouth ) * fFront;
		float dn = ( yT - fh.y ) / 7.6;
		vec3 mc = mix( vec3( 0.13, 0.018, 0.024 ), vec3( 0.055, 0.008, 0.012 ), smoothstep( 0.5, 0.0, dn ) );
		float tongue = 1.0 - smoothstep( 0.92, 1.08, length( vec2( fh.x / 5.6, ( fh.y + 22.4 ) / 4.3 ) ) );
		mc = mix( mc, vec3( 0.55, 0.17, 0.18 ) * ( 0.85 + 0.15 * smoothstep( 0.2, 1.4, ax ) ), tongue );
		float fang = ( 1.35 - ( yT - fh.y ) ) - abs( ax - 5.2 ) * 1.5;
		mc = mix( mc, vec3( 0.80, 0.78, 0.72 ), catFill( fang, fpx * 0.4 ) );
		float th = max( mix( 0.62, 0.34, smoothstep( 4.0, 9.6, ax ) ), 0.42 * fpx );
		float ln = 1.0 - smoothstep( th - 0.5 * fpx, th + 0.5 * fpx, abs( fh.y - y0 ) * ( 1.0 - 0.35 * smoothstep( 5.0, 9.6, ax ) ) );
		ln *= step( ax, 9.7 ) * ( 1.0 - smoothstep( 0.05, 0.3, uMouth ) );
		float rimLine = catFill( ins + max( 0.55, 0.45 * fpx ), fpx * 0.5 ) * step( ax, w + 0.5 ) * smoothstep( 0.05, 0.3, uMouth );
		float ph = ( 1.0 - smoothstep( 0.42, 0.42 + fpx, ax ) ) * step( - 13.8, fh.y ) * step( fh.y, - 9.0 );
		fInk = max( fInk, max( max( ln, rimLine ), ph * 0.9 ) * fFront );
		// whisker follicles
		float dots = 0.0;
		for ( int i = 0; i < 5; i ++ ) {
			vec2 c = i == 0 ? vec2( 10.0, - 11.6 ) : i == 1 ? vec2( 13.6, - 12.6 ) : i == 2 ? vec2( 11.6, - 14.9 ) : i == 3 ? vec2( 15.2, - 16.0 ) : vec2( 12.6, - 18.4 );
			dots = max( dots, 1.0 - smoothstep( 0.40, 0.40 + fpx, length( vec2( ax, fh.y ) - c ) ) );
		}
		albedo = mix( albedo, albedo * 0.5, dots * fFront * ( 1.0 - uMouth ) );
		albedo = mix( albedo, CAT_LINE, fInk );
		albedo = mix( albedo, mc, fMouth );
	}
	// rain beads caught in the coat: x = highlight, y = body of the drop
	vec2 fBead = vec2( 0.0 );
	{
		vec3 c = vRest * 140.0;
		vec3 id = floor( c );
		float n = catHash( id + 7.0 );
		vec3 o = ( vec3( catHash( id + 1.0 ), catHash( id + 2.0 ), catHash( id + 3.0 ) ) - 0.5 ) * 0.5;
		vec3 q = ( c - id - 0.5 - o ) / 0.140; // millimetres
		float rad = mix( 0.55, 1.05, catHash( id + 5.0 ) );
		float keep = step( n, 0.9 * uWet ) * smoothstep( 0.25, 0.6, normalize( vNr ).y + 0.25 ) * step( vRest.y, 0.30 );
		keep *= 1.0 - smoothstep( 0.25, 0.6, fpx ); // only readable up close
		fBead.y = keep * catFill( rad - length( q ), fpx * uHeadS * 1000.0 );
		fBead.x = keep * catFill( rad * 0.42 - length( q - rad * vec3( - 0.3, 0.35, 0.3 ) ), fpx * uHeadS * 1000.0 );
		albedo *= 1.0 - 0.35 * fBead.y;
	}
	{
		// toes: three short lines on each paw
		bool fore = abs( vRest.x ) < 0.0355;
		vec3 c = fore ? vec3( 0.0185, 0.0112, 0.046 ) : vec3( 0.0520, 0.0112, 0.022 );
		vec3 q = ( vec3( abs( vRest.x ), vRest.yz ) - c ) * 1000.0;
		float g = min( abs( q.x ), abs( abs( q.x ) - 6.6 ) );
		float len = 11.0 - 0.10 * q.x * q.x * 0.5;
		float on = step( vRest.y, 0.024 ) * step( 3.0, q.z ) * step( abs( q.x ), 9.0 ) * smoothstep( len - 4.5, len, q.z + 0.35 * ( 9.0 - q.y ) );
		float mpx = fpx * uHeadS * 1000.0;
		float w = max( 0.42 * on, 0.35 * mpx );
		float toe = on * ( 1.0 - smoothstep( w - 0.5 * mpx, w + 0.5 * mpx, g ) );
		albedo = mix( albedo, CAT_LINE * 3.0, toe * 0.85 );
	}
	float fNose;
	{
		vec2 p = vec2( abs( fh.x ), fh.y + 4.0 );
		float a = p.y + 0.035 * p.x * p.x;
		float b = dot( p - vec2( 5.7, - 1.3 ), normalize( vec2( 5.2, - 4.6 ) ) );
		float kk = max( 2.6 - abs( a - b ), 0.0 ) / 2.6;
		float d = - ( max( a, b ) + kk * kk * 2.6 * 0.25 );
		fNose = catFill( d, fpx ) * fFront;
		vec3 nc = mix( vec3( 0.38, 0.125, 0.115 ), vec3( 0.62, 0.25, 0.23 ), smoothstep( - 6.0, - 1.0, p.y ) );
		vec2 n = vec2( p.x - 3.0, p.y + 3.5 );
		n = vec2( n.x * 0.8 + n.y * 0.6, - n.x * 0.6 + n.y * 0.8 );
		nc = mix( nc, vec3( 0.11, 0.028, 0.028 ), 1.0 - smoothstep( 1.0 - fpx, 1.0 + fpx, length( n / vec2( 1.7, 0.75 ) ) ) );
		float ed = catFill( d + 0.5, fpx ) * fFront;
		albedo = mix( albedo, CAT_LINE * 3.0, ed );
		albedo = mix( albedo, nc, fNose );
		fInk = max( fInk, max( ed, fMouth ) );
	}
`;

const FACE_FINAL = /* glsl */`
	{
		vec3 v = uHeadInv * V;
		v.x *= fside;
		vec3 ve = vec3( dot( v, fR ), dot( v, fU ), max( 0.35, dot( v, uEyeA ) ) );
		vec2 sh = ve.xy / ve.z;
		vec2 c = vec2( - 1.7 + uLook.x * fside, 0.3 + uLook.y );
		vec2 p = fe - c - sh * 1.7; // iris lies behind the cornea
		float r = length( p );
		vec3 iris = mix( vec3( 0.58, 0.47, 0.085 ), vec3( 0.200, 0.215, 0.055 ), smoothstep( 4.5, 11.5, r ) );
		iris = mix( iris, vec3( 0.95, 0.79, 0.27 ), smoothstep( 3.0, - 8.5, p.y ) * smoothstep( 13.0, 7.0, r ) * 0.85 );
		iris *= 1.0 - 0.75 * smoothstep( 9.6, 12.8, r );
		float ang = atan( p.y, p.x );
		iris *= 0.94 + 0.06 * sin( ang * 23.0 ) * smoothstep( 4.0, 8.0, r );
		vec2 ps = vec2( mix( 2.2, 7.0, uPupil ), mix( 8.6, 7.9, uPupil ) );
		float pd = length( p / ps );
		float pw = fpx / ps.x + 0.03;
		iris = mix( iris, vec3( 0.006, 0.007, 0.010 ), 1.0 - smoothstep( 1.0 - pw, 1.0 + pw, pd ) );
		vec2 l = catLids( clamp( fe.x / EYE_W, - 1.0, 1.0 ), fOpen );
		iris *= mix( 0.30, 1.0, smoothstep( 0.2, 6.0, l.x - fe.y ) );
		vec3 li = amb * 1.05 + uKeyColor * 0.62;
		vec3 ec = iris * ( li + 0.06 );
		// reflected light: one large and one small highlight, both on the same side
		vec2 hp = fe + sh * 0.6;
		float hy = mix( 0.4, 4.1, smoothstep( 0.3, 0.9, fOpen ) );
		vec2 h1 = ( hp - vec2( - 3.9 * fside, hy ) ) / vec2( 2.9, 3.3 );
		vec2 h2 = ( hp - vec2( 3.5 * fside, - 4.3 ) ) / vec2( 1.7, 1.5 );
		float hl = 1.0 - smoothstep( 1.0 - fpx * 0.33, 1.0 + fpx * 0.33, length( h1 ) );
		float hs = 1.0 - smoothstep( 1.0 - fpx * 0.6, 1.0 + fpx * 0.6, length( h2 ) );
		ec = mix( ec, li * 0.9 + uRimColor * 0.25 + 0.16, max( hl, hs * 0.7 ) );
		ec += uEyeGlow * vec3( 0.55, 0.85, 0.45 ) * ( 1.0 - smoothstep( 0.8, 1.05, pd ) ) * smoothstep( 0.80, 0.98, ve.z );
		col = mix( col, ec, fEye );
		col += ( li * 0.8 + 0.05 ) * fBead.x * ( 1.0 - fInk ) * ( 1.0 - fEye );
		// wet nose
		vec2 ng = ( fh.xy - vec2( - 1.5, - 5.5 ) ) / vec2( 1.7, 0.75 );
		col += ( li * 0.55 ) * ( 1.0 - smoothstep( 0.6, 1.0 + fpx, length( ng ) ) ) * fNose;
	}
	tex.a = 1.0;
`;

function furMaterial( light, map, info, uniforms ) {

	const m = makeToonMaterial( light, { name: 'catFur', map, shade: 0xacaab4, shift: 0.02, soft: 0.07, shadeKey: 0.42, rim: 0.85, rimPower: 3.2, spec: 0.03, specPower: 9 } );
	Object.assign( m.uniforms, uniforms );
	const patch = ( key, from, to ) => {

		const s = m[ key ].replace( from, to );
		if ( s === m[ key ] ) console.warn( 'cat.js: toon shader changed, face is not drawn', from );
		m[ key ] = s;

	};

	patch( 'vertexShader', /void main\(\)\s*{/, `uniform float uRestScale;\n\tvarying vec3 vRest, vNr;\n\tvoid main() {\n\t\tvRest = position * uRestScale;\n\t\tvNr = normal;` );
	patch( 'fragmentShader', /void main\(\)\s*{/, FACE_PARS + '\n\tvoid main() {' );
	patch( 'fragmentShader', /vec3 albedo\s*=[^;]*;/, s => s + FACE_ALBEDO );
	// fur: hair-shaped shadow edge, and damp gloss only on some locks
	patch( 'fragmentShader', /float ndl\s*=\s*dot\( Nl, uKeyDir \);/, s => s + ' ndl += fFur * 0.20 * ( 1.0 - fInk );' );
	patch( 'fragmentShader', /float sp\s*=[^;]*;/, s => s + ' sp *= 0.55 * smoothstep( - 0.1, 0.9, fFur ) * ( 1.0 - fInk );' );
	patch( 'fragmentShader', /float rim\s*=[^;]*;/, s => s + ' rim *= ( 0.80 + 0.45 * fFur ) * ( 1.0 - fInk );' );
	patch( 'fragmentShader', /gl_FragColor\s*=\s*vec4\( col, tex\.a \);/, s => FACE_FINAL + s );
	return m;

}

// ------------------------------------------------------------------ motion helpers

const V = new THREE.Vector3(), V2 = new THREE.Vector3(), Q = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), E = new THREE.Euler(), M = new THREE.Matrix4();
const clamp = THREE.MathUtils.clamp;
const ease = x => x * x * ( 3 - 2 * x );
const damp = ( a, b, k, dt ) => a + ( b - a ) * ( 1 - Math.exp( - k * dt ) );

/** eating: how far she lies down, bends of spine, chest, front legs, neck and head, and how far she comes forward */
const EAT = { low: 1, spine: 0.14, chest: 0.30, arm: - 0.42, neck: 0.56, head: 0.04, go: 0.058 };

function wobble( t, seed ) {

	return Math.sin( t * 1.0 + seed ) * 0.5 + Math.sin( t * 1.73 + seed * 2.1 ) * 0.3 + Math.sin( t * 2.91 + seed * 3.7 ) * 0.2;

}

export class Cat {

	static async load( { bytes } ) {

		const gltf = await new GLTFLoader().register( gltfImages ).parseAsync( bytes.slice ? bytes.slice( 0 ) : bytes, '' );
		return new Cat( gltf );

	}

	constructor( gltf ) {

		this.root = new THREE.Group();
		this.root.name = 'cat';
		this.light = new ToonLight();
		this.light.uniforms.uWet.value = 0.35;

		let mesh = null;
		gltf.scene.traverse( o => {

			if ( o.isSkinnedMesh ) mesh = o;

		} );
		this.root.add( gltf.scene );
		this.mesh = mesh;
		const info = mesh.userData;
		this.info = info;
		this.bones = {};
		for ( const b of mesh.skeleton.bones ) this.bones[ b.name ] = b;

		const f = info.head;
		this.face = {
			uRestScale: { value: info.restScale },
			uHeadC: { value: new THREE.Vector3().fromArray( f.center ) },
			uHeadS: { value: f.scale },
			uEyeC: { value: new THREE.Vector3().fromArray( f.eye ) },
			uEyeA: { value: new THREE.Vector3().fromArray( f.axis ).normalize() },
			uHeadInv: { value: new THREE.Matrix3() },
			uOpen: { value: new THREE.Vector2( 1, 1 ) },
			uSmile: { value: 0 },
			uPupil: { value: 0.7 },
			uMouth: { value: 0 },
			uEyeGlow: { value: 0 },
			uFur: { value: 1 },
			uLook: { value: new THREE.Vector2() }
		};
		const map = mesh.material.map;
		map.anisotropy = 4;
		mesh.material.dispose();
		mesh.material = furMaterial( this.light, map, info, this.face );
		mesh.frustumCulled = false;

		const line = makeOutlineMaterial( this.light, { color: 0x1d1512, width: 0.0010 } );
		// push along the outward normal regardless of how the back-side pass flips it
		line.vertexShader = line.vertexShader.replace( /mvPosition\.xyz\s*[+-]=[^;]*;/, 'mvPosition.xyz += normalize( normalMatrix * objectNormal ) * uWidth * ( 0.55 + d * 0.45 );' );
		this.outline = new THREE.SkinnedMesh( mesh.geometry, line );
		this.outline.bind( mesh.skeleton, mesh.bindMatrix );
		this.outline.morphTargetInfluences = mesh.morphTargetInfluences;
		this.outline.frustumCulled = false;
		mesh.parent.add( this.outline );

		this.#whiskers( f );
		this.#earHair( f );
		this.#shadow();

		this.pose = {};
		for ( const name in this.bones ) {

			const p = {};
			for ( const k of [ 'sit', 'loaf' ] ) {

				const a = info.poses[ k ][ name ];
				p[ k ] = { p: new THREE.Vector3( a[ 0 ], a[ 1 ], a[ 2 ] ), q: new THREE.Quaternion( a[ 3 ], a[ 4 ], a[ 5 ], a[ 6 ] ).normalize() };

			}

			this.pose[ name ] = p;

		}

		// 0 = sitting, 1 = loaf; the others are weights of layered behaviour
		this.k = { loaf: 1, pet: 0, eat: 0, open: 0.4, smile: 0, yaw: 0, pitch: 0, ear: 0 };
		this.state = 'loaf';
		this.t = 0;
		this.blink = { next: 2, t: 1e3, slow: false };
		this.flick = { next: 3, t: 1e3, side: 'L', n: 1 };
		this.gaze = { next: 0, yaw: 0, pitch: 0 };
		this.meowT = 1e3;
		this.seed = 1;
		this.headCenter = new THREE.Vector3().fromArray( f.center ).sub( new THREE.Vector3().setFromMatrixPosition( new THREE.Matrix4().copy( mesh.skeleton.boneInverses[ mesh.skeleton.bones.indexOf( this.bones.head ) ] ).multiply( M.makeScale( 1 / info.restScale, 1 / info.restScale, 1 / info.restScale ) ).invert() ) );
		this.crown = this.headCenter.clone().add( new THREE.Vector3( 0, 0.050, - 0.004 ) );
		this.update( 0, {} );

	}

	#rand() {

		this.seed = ( this.seed * 16807 ) % 2147483647;
		return this.seed / 2147483647;

	}

	#whiskers( f ) {

		// tapered three-sided hairs on the head bone
		const s = f.scale;
		const hairs = [];
		for ( const side of [ 1, - 1 ] ) {

			hairs.push(
				[ 14, - 12.6, 38, 1.0, 0.16, 0.10, 44, 9 ],
				[ 15, - 15.8, 37, 1.0, - 0.04, 0.02, 47, 8 ],
				[ 13, - 18.4, 36, 1.0, - 0.26, 0.05, 40, 7 ],
				[ 18, 17.5, 31, 0.55, 0.85, 0.25, 22, 6 ]
			);
			for ( let i = hairs.length - 4; i < hairs.length; i ++ ) hairs[ i ][ 0 ] *= side, hairs[ i ][ 3 ] *= side;

		}

		const pos = [], nor = [], idx = [], seg = 6;
		for ( const [ x, y, z, dx, dy, dz, L, sag ] of hairs ) {

			const d = new THREE.Vector3( dx, dy, dz ).normalize();
			const a = new THREE.Vector3( 0, 1, 0 ).cross( d ).normalize(), b = d.clone().cross( a );
			const base = pos.length / 3;
			for ( let i = 0; i <= seg; i ++ ) {

				const t = i / seg, r = 0.42 * ( 1 - t * 0.9 );
				for ( let k = 0; k < 3; k ++ ) {

					const an = k / 3 * Math.PI * 2;
					V.set( x, y - sag * t * t, z - sag * 0.8 * t * t ).addScaledVector( d, L * t );
					V2.copy( a ).multiplyScalar( Math.cos( an ) ).addScaledVector( b, Math.sin( an ) );
					V.addScaledVector( V2, r ).multiplyScalar( s ).add( this.face.uHeadC.value );
					pos.push( V.x, V.y, V.z );
					nor.push( V2.x, V2.y, V2.z );
					if ( i < seg ) {

						const p = base + i * 3 + k, q = base + i * 3 + ( k + 1 ) % 3;
						idx.push( p, q, p + 3, q, q + 3, p + 3 );

					}

				}

			}

		}

		const g = new THREE.BufferGeometry();
		g.setAttribute( 'position', new THREE.Float32BufferAttribute( pos, 3 ) );
		g.setAttribute( 'normal', new THREE.Float32BufferAttribute( nor, 3 ) );
		g.setIndex( idx );
		const m = new THREE.Mesh( g, makeToonMaterial( this.light, { name: 'catWhiskers', color: 0xf2eee6, shade: 0xc4c4d0, rim: 0.5, side: THREE.DoubleSide } ) );
		const head = this.bones.head;
		// geometry is in rest space: undo the head bone's rest translation
		const rest = new THREE.Vector3();
		for ( let b = head; b && b.isBone; b = b.parent ) rest.add( b.position );
		m.position.copy( rest ).negate();
		head.add( m );
		this.whiskers = m;

	}

	#earHair( f ) {

		// pale locks growing from the inner edge across the ear opening, flat blades on the ear bones
		const s = f.scale, seg = 4;
		for ( const [ S, side ] of [ [ 'L', 1 ], [ 'R', - 1 ] ] ) {

			const pos = [], nor = [], idx = [];
			// ear frame as in props_cat.py: base, up, forward
			const R = new THREE.Matrix4().makeRotationFromEuler( new THREE.Euler( THREE.MathUtils.degToRad( 4 ), side * THREE.MathUtils.degToRad( 26 ), - side * THREE.MathUtils.degToRad( 22 ), 'YXZ' ) );
			const locks = [ [ - 14.5, 4, 11, 0.95, 1.1 ], [ - 14, 1.5, 15, 0.80, 1.3 ], [ - 13, - 1, 18, 0.62, 1.35 ], [ - 11.5, - 3, 17, 0.52, 1.3 ], [ - 9.5, - 4.5, 21, 0.36, 1.4 ], [ - 7, - 6, 18, 0.24, 1.35 ], [ - 4.5, - 6.5, 19, 0.10, 1.35 ], [ - 1.5, - 7, 15, 0.00, 1.3 ], [ 1.5, - 7, 13, - 0.14, 1.2 ] ];
			for ( const [ x, y, L, lean, w ] of locks ) {

				const base = pos.length / 3;
				for ( let i = 0; i <= seg; i ++ ) {

					const t = i / seg, hw = w * ( 1 - t ) * ( 0.75 + 0.6 * t );
					const px = x + lean * L * t - lean * 2.5 * t * t, py = y + L * t, pz = 8.6 - 3.4 * t + 1.8 * Math.sin( t * 2.6 );
					for ( const e of [ - 1, 1 ] ) {

						V.set( side * ( px + e * hw ), py, pz - ( e * e ) * 0.6 ).applyMatrix4( R );
						pos.push( ( 27.5 * side + V.x ) * s + this.face.uHeadC.value.x, ( 33 + V.y ) * s + this.face.uHeadC.value.y, ( - 7 + V.z ) * s + this.face.uHeadC.value.z );
						V.set( side * e * 0.5, 0.25, 1 ).applyMatrix4( R ).normalize();
						nor.push( V.x, V.y, V.z );

					}

					if ( i < seg ) {

						const a = base + i * 2;
						if ( side > 0 ) idx.push( a, a + 1, a + 2, a + 1, a + 3, a + 2 );
						else idx.push( a + 1, a, a + 2, a + 1, a + 2, a + 3 );

					}

				}

			}

			const g = new THREE.BufferGeometry();
			g.setAttribute( 'position', new THREE.Float32BufferAttribute( pos, 3 ) );
			g.setAttribute( 'normal', new THREE.Float32BufferAttribute( nor, 3 ) );
			g.setIndex( idx );
			this.hairMat = this.hairMat || makeToonMaterial( this.light, { name: 'catEarHair', color: 0xdccfc0, shade: 0xb0a8b0, rim: 0.15, side: THREE.DoubleSide } );
			const m = new THREE.Mesh( g, this.hairMat );
			const rest = new THREE.Vector3();
			for ( let b = this.bones[ `ear_${ S }` ]; b && b.isBone; b = b.parent ) rest.add( b.position );
			m.position.copy( rest ).negate();
			this.bones[ `ear_${ S }` ].add( m );

		}

	}

	#shadow() {

		// soft contact patch, so the cat never floats on the baked floor
		const g = new THREE.PlaneGeometry( 0.42, 0.42 ).rotateX( - Math.PI / 2 );
		const m = new THREE.ShaderMaterial( {
			name: 'catShadow',
			uniforms: { uLoaf: { value: 0 }, uOpacity: { value: 0.62 } },
			vertexShader: 'varying vec2 p; void main() { p = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
			fragmentShader: /* glsl */`
				varying vec2 p;
				uniform float uLoaf, uOpacity;
				float blob( vec2 c, vec2 r ) { return 1.0 - smoothstep( 0.35, 1.0, length( ( p - c ) / r ) ); }
				void main() {
					float a = blob( vec2( 0.0, mix( - 0.03, - 0.01, uLoaf ) ), vec2( 0.125, mix( 0.135, 0.165, uLoaf ) ) );
					a = max( a, 0.7 * blob( vec2( 0.045, 0.0 ), vec2( 0.095, 0.15 ) ) );
					gl_FragColor = vec4( 0.0, 0.0, 0.0, a * uOpacity );
				}`,
			transparent: true,
			depthWrite: false,
			polygonOffset: true,
			polygonOffsetFactor: - 2,
			polygonOffsetUnits: - 2
		} );
		this.shadow = new THREE.Mesh( g, m );
		this.shadow.position.y = 0.002;
		this.shadow.renderOrder = 1;
		this.root.add( this.shadow );

	}

	/** How damp the fur looks, 0..1. */
	set wet( v ) {

		this.light.uniforms.uWet.value = v;

	}

	/** Opens the mouth once. */
	meow() {

		this.meowT = 0;

	}

	/** Centre of the head in world space. */
	getHeadPosition( out = new THREE.Vector3() ) {

		return out.copy( this.headCenter ).applyMatrix4( this.bones.head.matrixWorld );

	}

	/** Top of the head, where a hand rests while petting. */
	getCrownPosition( out = new THREE.Vector3() ) {

		return out.copy( this.crown ).applyMatrix4( this.bones.head.matrixWorld );

	}

	/** Jump to a state without the transition (used at scene start and for stills). */
	snap( state, opts = {} ) {

		this.state = state;
		this.#targets( 1e3, state );
		this.update( 1 / 60, { ...opts, state } );
		return this;

	}

	#targets( dt, state ) {

		const k = this.k;
		const loaf = state === 'loaf', pet = state === 'petted', eat = state === 'eat';
		// posture changes take about a second, the lids follow faster
		const rate = dt / 1.15;
		k.loaf = clamp( k.loaf + clamp( ( loaf ? 1 : eat ? EAT.low : 0 ) - k.loaf, - rate, rate ), 0, 1 );
		k.eat = damp( k.eat, eat ? 1 : 0, eat ? 3.0 : 4.5, dt );
		k.pet = damp( k.pet, pet ? 1 : 0, 3.2, dt );
		k.open = damp( k.open, loaf ? 0.42 : pet ? 0 : eat ? 0.5 : 1, pet ? 5 : 7, dt );
		k.smile = damp( k.smile, pet ? 1 : 0, 6, dt );
		k.ear = damp( k.ear, pet ? 1 : loaf ? 0.35 : eat ? 0.3 : 0, 5, dt );

	}

	update( dt, { time = this.t + dt, lookTarget = null, state = this.state } = {} ) {

		dt = Math.min( dt, 0.1 );
		this.t = time;
		this.state = state;
		this.#targets( dt, state );
		const k = this.k, t = time, B = this.bones;
		const L = ease( k.loaf );

		// ---- posture: hips settle first, the chest and head arrive a little later
		const part = ( a, b ) => ease( clamp( ( k.loaf - a ) / ( b - a ), 0, 1 ) );
		const early = part( 0, 0.85 ), late = part( 0.12, 1 );
		for ( const name in B ) {

			const p = this.pose[ name ], b = B[ name ];
			const u = /hips|thigh|foot|tail/.test( name ) ? early : /arm|fore|paw/.test( name ) ? L : late;
			b.position.lerpVectors( p.sit.p, p.loaf.p, u );
			b.quaternion.slerpQuaternions( p.sit.q, p.loaf.q, u );
			b.scale.setScalar( 1 );

		}

		this.mesh.morphTargetInfluences[ 0 ] = L;

		const turn = ( name, x, y, z ) => B[ name ].quaternion.multiply( Q.setFromEuler( E.set( x, y, z ) ) );

		// ---- breathing: slow when resting, a purr on top while being petted
		const br = Math.sin( t * ( 1.9 - 0.5 * L + 0.4 * k.pet ) );
		const swell = 1 + ( 0.010 + 0.006 * L ) * br;
		B.spine.scale.setScalar( swell );
		B.chest.scale.setScalar( ( 1 + 0.012 * br ) / swell );
		for ( const n of [ 'neck', 'arm_L', 'arm_R' ] ) B[ n ].scale.setScalar( 1 / ( 1 + 0.012 * br ) );
		const purr = k.pet * ( 0.6 + 0.4 * br ) * Math.sin( t * 71 ) * 0.00035;
		B.chest.position.x += purr;
		B.head.position.y += purr * 0.8;

		// ---- where to look
		this.gaze.next -= dt;
		if ( this.gaze.next <= 0 ) {

			this.gaze.next = 1.6 + this.#rand() * 4.5;
			this.gaze.yaw = ( this.#rand() - 0.5 ) * 0.9;
			this.gaze.pitch = ( this.#rand() - 0.35 ) * 0.35;

		}

		let yaw = this.gaze.yaw * ( 1 - 0.7 * L ), pitch = this.gaze.pitch * ( 1 - 0.7 * L );
		if ( lookTarget ) {

			this.root.updateWorldMatrix( true, false );
			V.copy( lookTarget );
			this.root.worldToLocal( V );
			V.y -= THREE.MathUtils.lerp( 0.21, 0.13, L );
			V.z -= 0.03;
			yaw = Math.atan2( V.x, V.z );
			pitch = Math.atan2( V.y, Math.hypot( V.x, V.z ) );
			// behind the cat: give up and look ahead instead of twisting
			const lost = clamp( ( Math.abs( yaw ) - 1.9 ) / 0.6, 0, 1 );
			yaw *= 1 - lost;
			pitch *= 1 - lost;

		}

		const lim = 1.15 - 0.35 * L;
		const hy = clamp( yaw, - lim, lim ), hp = clamp( pitch, - 0.45, 0.62 );
		const calm = ( 1 - k.pet ) * ( 1 - k.eat );
		k.yaw = damp( k.yaw, hy * calm, 5.5, dt );
		k.pitch = damp( k.pitch, hp * calm, 5.5, dt );
		const look = this.face.uLook.value;
		look.x = damp( look.x, clamp( ( yaw - k.yaw ) * 5, - 2.4, 2.4 ) * calm, 14, dt );
		look.y = damp( look.y, clamp( ( pitch - k.pitch ) * 5, - 2, 2 ) * calm, 14, dt );

		// ---- meow
		this.meowT += dt;
		const mt = this.meowT / 0.95;
		const mouth = mt < 1 ? Math.sin( Math.PI * Math.min( 1, mt * 1.0 ) ) ** 0.7 * ( 1 - 0.15 * Math.sin( mt * 20 ) * ( mt > 0.3 ? 1 : 0 ) ) : 0;
		this.face.uMouth.value = clamp( mouth, 0, 1 );

		// ---- head and neck
		const rub = Math.sin( t * 2.1 ), rub2 = Math.sin( t * 1.37 + 1 );
		turn( 'neck', - k.pitch * 0.35 - 0.16 * k.pet, k.yaw * 0.38, 0 );
		turn( 'head', - k.pitch * 0.65 - ( 0.20 + 0.05 * rub2 ) * k.pet - 0.16 * mouth + 0.012 * wobble( t * 0.7, 2 ), k.yaw * 0.62 + 0.13 * rub * k.pet, - k.yaw * 0.10 + ( 0.10 * rub + 0.05 ) * k.pet + 0.018 * wobble( t * 0.5, 5 ) );
		B.neck.position.y += 0.005 * k.pet * ( 1 + 0.3 * rub2 );
		B.head.position.y += 0.008 * k.pet;
		// at the tin: the front goes down, small bites, now and then a pause
		const bite = k.eat * ( 0.5 + 0.5 * Math.sin( t * 15 ) ) * ( wobble( t * 0.5, 3 ) > - 0.4 ? 1 : 0.15 );
		if ( k.eat > 0.001 ) {

			const e = k.eat, D = EAT;
			B.hips.position.z += D.go * e;
			turn( 'spine', D.spine * e, 0, 0 ); turn( 'chest', D.chest * e, 0, 0 );
			for ( const S of [ 'L', 'R' ] ) turn( `arm_${ S }`, D.arm * e, 0, 0 );
			turn( 'neck', D.neck * e, 0, 0 ); turn( 'head', ( D.head + 0.05 * bite ) * e, 0.05 * Math.sin( t * 0.9 ) * e, 0 );

		}

		turn( 'jaw', 0.30 * mouth + 0.16 * bite, 0, 0 );

		// ---- ears: flick when a drop lands on them
		this.flick.next -= dt;
		this.flick.t += dt;
		if ( this.flick.next <= 0 ) {

			this.flick.next = 2.2 + this.#rand() * 6;
			this.flick.t = 0;
			this.flick.side = this.#rand() < 0.5 ? 'L' : 'R';
			this.flick.n = this.#rand() < 0.35 ? 2 : 1;

		}

		for ( const [ S, s ] of [ [ 'L', 1 ], [ 'R', - 1 ] ] ) {

			const ft = this.flick.side === S ? this.flick.t : 1e3;
			const dur = 0.20 * this.flick.n;
			const fl = ft < dur ? Math.sin( ft / 0.20 * Math.PI ) ** 2 : 0;
			const idle = 0.05 * wobble( t * 0.8, s * 3 );
			turn( `ear_${ S }`, - 0.10 * k.ear - 0.25 * fl, s * ( 0.40 * k.ear + 0.75 * fl + idle ), - s * ( 0.20 * k.ear + 0.22 * fl ) );

		}

		// ---- tail: the root lies still, the tip has a mind of its own
		for ( let i = 1; i <= 9; i ++ ) {

			const a = Math.max( 0, ( i - 5 ) / 4 );
			if ( a <= 0 ) continue;
			const w = Math.sin( t * ( 1.5 + 0.9 * k.pet ) - i * 0.55 ) * ( 0.10 + 0.05 * k.pet );
			const tw = Math.max( 0, wobble( t * 0.9, 9 ) - 0.35 ) * Math.sin( t * 7 - i * 0.6 ) * 0.16;
			turn( `tail_${ i }`, 0.05 * a * ( 1 + Math.sin( t * 0.9 - i * 0.4 ) ), a * ( w + tw ), 0 );

		}

		// ---- lids
		this.blink.next -= dt;
		this.blink.t += dt;
		if ( this.blink.next <= 0 ) {

			this.blink.slow = this.#rand() < 0.4 || state === 'loaf';
			this.blink.next = 2.4 + this.#rand() * 5;
			this.blink.t = 0;

		}

		const [ c, h, o ] = this.blink.slow ? [ 0.42, 0.38, 0.62 ] : [ 0.08, 0.05, 0.16 ];
		const bt = this.blink.t;
		const lid = bt < c ? 1 - ease( bt / c ) : bt < c + h ? 0 : bt < c + h + o ? ease( ( bt - c - h ) / o ) : 1;
		const open = clamp( k.open * ( 1 - 0.35 * mouth ), 0, 1 ) * lid;
		this.face.uOpen.value.set( open, open );
		this.face.uSmile.value = k.smile;
		this.face.uPupil.value = 0.72 + 0.10 * wobble( t * 0.4, 7 );

		// ---- shared data for the shader
		this.shadow.material.uniforms.uLoaf.value = L;
		this.root.updateMatrixWorld( true );
		this.face.uHeadInv.value.setFromMatrix4( M.copy( B.head.matrixWorld ) );
		const e = this.face.uHeadInv.value;
		// rotation only: normalise the columns, then transpose
		const n = e.elements;
		for ( let i = 0; i < 9; i += 3 ) {

			const l = Math.hypot( n[ i ], n[ i + 1 ], n[ i + 2 ] ) || 1;
			n[ i ] /= l; n[ i + 1 ] /= l; n[ i + 2 ] /= l;

		}

		e.transpose();
		this.getHeadPosition( this.light.uniforms.uFaceCenter.value );
		this.light.uniforms.uFaceDir.value.set( 0, 0, 1 ).applyQuaternion( B.head.getWorldQuaternion( Q2 ) );

	}

	dispose() {

		this.root.removeFromParent();
		this.root.traverse( o => {

			if ( o.geometry ) o.geometry.dispose();
			if ( o.material ) o.material.dispose();

		} );

	}

}
