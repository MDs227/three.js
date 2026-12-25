// Night sky full of low cloud that carries the glow of the town, and the light that metal and glass reflect.
import * as THREE from 'three';

export const HAZE = 0x1c2733; // what everything far away fades into

export class Sky {

	constructor( scene, { T, flash } ) {

		this.uniforms = { uTime: { value: 0 }, uFlash: flash, tNoise: { value: T.noise }, uHaze: { value: new THREE.Color( HAZE ) }, uTop: { value: new THREE.Color( 0x0e141c ) }, uGlow: { value: new THREE.Color( 0x343a41 ) } };
		const m = new THREE.ShaderMaterial( {
			uniforms: this.uniforms, side: THREE.BackSide, depthWrite: false, fog: false,
			vertexShader: 'varying vec3 vD; void main() { vD = position; vec4 p = projectionMatrix * mat4( mat3( modelViewMatrix ) ) * vec4( position, 1.0 ); gl_Position = p.xyww; }',
			fragmentShader: `varying vec3 vD; uniform float uTime; uniform vec3 uFlash, uHaze, uTop, uGlow; uniform sampler2D tNoise;
				void main() {
					vec3 d = normalize( vD ); float h = max( d.y, 0.0 );
					vec2 p = d.xz / ( h + 0.16 ) * 0.055 + vec2( uTime * 0.0011, uTime * 0.0004 );
					float n = texture2D( tNoise, p ).r * 0.65 + texture2D( tNoise, p * 2.7 + 0.3 ).g * 0.35;
					float cloud = smoothstep( 0.30, 0.74, n );
					vec3 c = mix( uHaze, uTop, smoothstep( 0.02, 0.62, h ) );
					c = mix( c, uGlow, cloud * ( 0.62 - 0.42 * smoothstep( 0.1, 0.8, h ) ) );
					c = mix( c, uHaze, smoothstep( 0.16, 0.0, h ) * 0.85 );
					c += max( uFlash - 0.0225, 0.0 ) * ( 0.10 + 0.9 * cloud ) * 1.4;
					gl_FragColor = vec4( c, 1.0 );
				}` } );
		this.mesh = new THREE.Mesh( new THREE.SphereGeometry( 1, 32, 20 ), m );
		this.mesh.name = 'sky'; this.mesh.frustumCulled = false; this.mesh.renderOrder = - 10;
		this.mesh.userData.bake = { skip: true };
		scene.add( this.mesh );
		scene.background = null;
		scene.fog = new THREE.FogExp2( HAZE, 0.0165 );

	}

	update( dt ) { this.uniforms.uTime.value += dt; }

}

/** Picture of the surroundings from one point, filtered for rough and smooth reflections. */
export function captureEnvironment( renderer, scene, position, size = 256 ) {

	const rt = new THREE.WebGLCubeRenderTarget( size, { type: THREE.HalfFloatType, generateMipmaps: false } );
	const cam = new THREE.CubeCamera( 0.1, 150, rt );
	cam.position.copy( position );
	cam.layers.enable( 2 );
	cam.children.forEach( c => c.layers.enable( 2 ) );
	const tone = renderer.toneMapping;
	renderer.toneMapping = THREE.NoToneMapping;
	cam.update( renderer, scene );
	renderer.toneMapping = tone;
	const pm = new THREE.PMREMGenerator( renderer ), env = pm.fromCubemap( rt.texture );
	rt.dispose(); pm.dispose();
	return env.texture;

}
