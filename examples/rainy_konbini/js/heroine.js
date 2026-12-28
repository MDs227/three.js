import * as THREE from 'three';
import { ToonLight, makeToonMaterial } from './toon.js';
import { loadBytes } from './assets.js';
import { unpack } from './heroine_data.js';
import { SIZE, clerkData, forearms, glance } from './heroine_clerk.js';
import { makeShared, bodyMaterial, hairMaterial, faceMaterial, overMaterial, lineMaterial } from './heroine_shade.js';
import { Umbrella, UMB } from './heroine_umbrella.js';
import { Hair, Skirt, Body, writeBone, frame, frameQuat, gatherHair } from './heroine_cloth.js';
import { ACTIONS, HANDS, handQ, folded } from './heroine_actions.js';
import { TAU, RAD, clamp, lerp, smooth, ease, wrap, mulberry, Spring } from './heroine_math.js';

// The heroine: one skinned figure (assets/heroine.bin), procedural motion, simulated hair and skirt, umbrella.
//
// Everything is computed in root space (origin at her feet, +Z ahead, her left is +X) and written straight into a bone
// texture; there are no THREE.Bone objects. All rest rotations are identity (T-pose).

const SIDES = [ 'L', 'R' ], BAG = 0.37; // height of the shopping bag from the ground to the fist
const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion();
const _a = V(), _b = V(), _c = V(), _d = V(), _e = V(), _f = V(), _q = Q(), _r = Q(), _s = Q(), _m = new THREE.Matrix4(), _eu = new THREE.Euler();
const UP = new THREE.Vector3( 0, 1, 0 ), ID = new THREE.Quaternion();
const euler = ( q, x, y, z ) => q.setFromEuler( _eu.set( x, y, z, 'YXZ' ) );
const axis = ( q, x, y, z, a ) => { const s = Math.sin( a / 2 ); return q.set( x * s, y * s, z * s, Math.cos( a / 2 ) ); };
const FA = new Float64Array( 9 ), FB = new Float64Array( 9 ), FQ = new Float64Array( 4 );

/** rotation that takes direction a (with hinge n) to direction b (with hinge m) */
function aim( q, a, n, b, m ) {

	frame( a.x, a.y, a.z, n.x, n.y, n.z, FA ); frame( b.x, b.y, b.z, m.x, m.y, m.z, FB ); frameQuat( FA, FB, FQ );
	return q.set( FQ[ 0 ], FQ[ 1 ], FQ[ 2 ], FQ[ 3 ] );

}

class FlatSkeleton extends THREE.Skeleton {

	constructor( n ) {

		super( [], [] );
		const size = Math.max( 4, Math.ceil( Math.sqrt( n * 4 ) / 4 ) * 4 );
		this.boneMatrices = new Float32Array( size * size * 4 );
		for ( let i = 0; i < size * size / 4; i ++ ) for ( let k = 0; k < 4; k ++ ) this.boneMatrices[ i * 16 + k * 5 ] = 1;
		this.boneTexture = new THREE.DataTexture( this.boneMatrices, size, size, THREE.RGBAFormat, THREE.FloatType );
		this.boneTexture.needsUpdate = true;

	}
	init() {}
	update() {}

}

export class Heroine {

	static async load( { bytes, quality = 'high' } = {} ) { return new Heroine( await unpack( bytes ), quality ); }

	/** the woman at the till: same interface, no umbrella, no skirt; bytes = heroine.bin, extra = clerk.bin ( both are loaded when missing ) */
	static async clerk( { bytes, extra, quality = 'high' } = {} ) {

		const [ base, own ] = await Promise.all( [ bytes || loadBytes( 'heroine.bin' ), extra || loadBytes( 'clerk.bin' ) ].map( async b => unpack( await b ) ) );
		return new Heroine( clerkData( base, own ), quality, true );

	}

	constructor( data, quality = 'high', clerk = false ) {

		const { head } = data;
		this.clerk = clerk; this.size = clerk ? SIZE : 1;
		this.root = new THREE.Group(); this.root.name = clerk ? 'Clerk' : 'Heroine'; this.root.scale.setScalar( this.size );
		this.light = new ToonLight();
		this.shared = makeShared( this.light );
		this._bones( head );
		this.leg = { ...head.leg, reach: head.leg.thigh + head.leg.shank }; this.gait = head.gait; this.morphs = head.morphs;
		this.hair = new Hair( head.hair, head.bones ); this.skirt = head.skirt ? new Skirt( head.skirt, head.bones ) : null;
		this.body = new Body( head.torso );
		this.skeleton = new FlatSkeleton( head.count ); this.M = this.skeleton.boneMatrices;
		this._meshes( data, quality );
		this.umbrella = clerk ? null : new Umbrella( this.shared, this.light ); if ( this.umbrella ) this.root.add( this.umbrella.group );
		this._props();
		this._hands();
		this._state();

	}

	get hasUmbrella() { return this._has; }

	/** how strongly she answers to the light; 1 is made for the film curve of the game */
	get gain() { return this.shared.uGain.value; }
	set gain( v ) { this.shared.uGain.value = v; }

	// ------------------------------------------------------------------------------------------------ construction

	_bones( head ) {

		const b = head.bones, H = this.B = {};
		this.list = b.names.map( ( name, i ) => {

			const r = new THREE.Vector3( ...b.pos[ i ] ), pa = b.parents[ i ];
			return H[ name ] = { name, i, rest: r, parent: pa < 0 ? null : H[ b.names[ pa ] ], off: pa < 0 ? r.clone() : r.clone().sub( new THREE.Vector3( ...b.pos[ pa ] ) ), w: Q(), p: r.clone() };

		} );
		this.helpers = b.helpers.map( ( [ h, a, c, t ] ) => ( { h: this.list[ h ], a: this.list[ a ], b: this.list[ c ], t } ) );
		// limb constants
		const dir = ( a, c ) => H[ c ].rest.clone().sub( H[ a ].rest );
		this.limb = {};
		for ( const s of SIDES ) {

			const k = s === 'L' ? 1 : - 1, u = dir( 'upperArm' + s, 'lowerArm' + s ), f = dir( 'lowerArm' + s, 'hand' + s ), t = dir( 'upperLeg' + s, 'lowerLeg' + s ), c = dir( 'lowerLeg' + s, 'foot' + s );
			this.limb[ s ] = { k, uDir: u.clone().normalize(), uLen: u.length(), fDir: f.clone().normalize(), fLen: f.length(), tDir: t.clone().normalize(), tLen: t.length(), cDir: c.clone().normalize(), cLen: c.length(), armN: new THREE.Vector3( 0, - k, 0 ), legN: new THREE.Vector3( 1, 0, 0 ) };

		}

	}

	_meshes( data, quality ) {

		const { head, array, images } = data, S = this.shared, clerk = this.clerk, made = data.textures; // both figures share the pictures
		const tex = ( name, { srgb = true, repeat = false } = {} ) => {

			if ( made[ name ] ) return made[ name ];
			const t = made[ name ] = new THREE.Texture( images[ name ] );
			t.flipY = false; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = quality === 'low' ? 2 : 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
			if ( repeat ) t.wrapS = t.wrapT = THREE.RepeatWrapping;
			t.needsUpdate = !! images[ name ];
			return t;

		};
		const T = { body: tex( 'body' ), face: tex( 'face' ), hair: tex( 'hair', { srgb: false } ), detail: tex( 'detail', { srgb: false, repeat: true } ) };
		const bound = new THREE.Sphere( new THREE.Vector3( 0, 0.85, 0 ), 1.35 );

		const geometry = name => {

			const g = new THREE.BufferGeometry(), at = ( n, k, size, norm ) => g.setAttribute( n, new THREE.BufferAttribute( array( `${ name }.${ k }` ), size, norm ) );
			at( 'position', 'p', 3 ); at( 'normal', 'n', 3, true ); at( 'uv', 't', 2 ); at( 'skinIndex', 'j', 4 ); at( 'skinWeight', 'w', 4, true );
			g.setIndex( new THREE.BufferAttribute( array( `${ name }.i` ), 1 ) );
			g.boundingSphere = bound;
			return { g, at };

		};
		const mesh = ( g, m, name, order ) => {

			const o = new THREE.SkinnedMesh( g, m );
			o.name = name; o.bindMode = 'detached'; o.bind( this.skeleton, new THREE.Matrix4() ); o.boundingSphere = bound; o.renderOrder = order;
			this.root.add( o );
			return o;

		};
		// the same vertices with only the triangles that carry a line
		const outline = ( g, kind, width, name ) => {

			const o = new THREE.BufferGeometry();
			for ( const k in g.attributes ) o.setAttribute( k, g.attributes[ k ] );
			if ( g.morphAttributes.position ) { o.morphAttributes.position = g.morphAttributes.position; o.morphTargetsRelative = true; }
			const I = g.index.array, out = [];
			for ( let i = 0; i < I.length; i += 3 ) if ( Math.max( width( I[ i ] ), width( I[ i + 1 ] ), width( I[ i + 2 ] ) ) > 5 ) out.push( I[ i ], I[ i + 1 ], I[ i + 2 ] );
			o.setIndex( new THREE.BufferAttribute( new Uint16Array( out ), 1 ) );
			o.boundingSphere = bound;
			return mesh( o, lineMaterial( S, kind, clerk ), name, 0 );

		};

		{ // body and clothes

			const { g, at } = geometry( 'body' );
			at( 'aMat', 'm', 1 ); at( 'aTint', 'c', 3, true ); at( 'aFx', 'f', 3, true ); if ( ! clerk ) at( 'aDuv', 'd', 2 );
			this.mBody = mesh( g, bodyMaterial( S, T.body, T.detail, clerk ? tex( 'tag' ) : null ), 'body', 0 );
			if ( ! clerk ) g.setAttribute( 'aSoft', new THREE.BufferAttribute( calmNormals( g, 1 ), 3, true ) );
			const f = g.attributes.aFx.array;
			this.mBodyLine = outline( g, 0, i => f[ i * 3 + 2 ], 'bodyLine' );

		}

		{ // hair

			const { g, at } = geometry( 'hair' );
			at( 'aHair', 'f', 4, true ); at( 'aTan', 'g', 3, true );
			const k = array( 'hair.k' ), n = k.length / 2, kk = new Float32Array( n * 3 ), F = g.attributes.aHair.array; // ( kind, tone, place across the lock )
			const lock = gatherHair( g.attributes.position.array, g.index.array, i => k[ i * 2 ], i => F[ i * 4 + 1 ] / 255, i => F[ i * 4 + 2 ] / 255 );
			for ( let i = 0; i < n; i ++ ) { kk[ i * 3 ] = k[ i * 2 ]; kk[ i * 3 + 1 ] = lock[ i * 2 ]; kk[ i * 3 + 2 ] = lock[ i * 2 + 1 ]; }
			g.setAttribute( 'aKind', new THREE.BufferAttribute( kk, 3 ) );
			this.mHair = mesh( g, hairMaterial( S, T.hair, clerk ), 'hair', 0 );
			const f = g.attributes.aHair.array;
			this.mHairLine = outline( g, 1, i => f[ i * 4 + 3 ], 'hairLine' );

		}

		{ // face: opaque skin and mouth, then the painted layers

			const morphed = name => {

				const { g, at } = geometry( name ), mo = array( `${ name }.mo` ), n = g.attributes.position.count, m = this.morphs.length, k = head.morphScale / 32767;
				at( 'aMat', 'm', 1 );
				g.morphAttributes.position = this.morphs.map( ( _, j ) => { const a = new Float32Array( n * 3 ); for ( let i = 0; i < n; i ++ ) for ( let q = 0; q < 3; q ++ ) a[ i * 3 + q ] = mo[ i * m * 3 + j * 3 + q ] * k; return new THREE.BufferAttribute( a, 3 ); } );
				g.morphTargetsRelative = true;
				at( 'aFace', 'f', 2, true );
				return g;

			};
			const g = morphed( 'face' ), o = morphed( 'over' );
			this.mFace = mesh( g, faceMaterial( S, T.face ), 'face', 0 );
			this.mOver = mesh( o, overMaterial( S, T.face, clerk ), 'eyes', 1 );
			const f = g.attributes.aFace.array;
			this.mFaceLine = outline( g, 2, i => f[ i * 2 + 1 ], 'faceLine' );
			this.influence = new Array( this.morphs.length ).fill( 0 );
			for ( const x of [ this.mFace, this.mOver, this.mFaceLine ] ) x.morphTargetInfluences = this.influence;

		}

		for ( const m of [ this.mBody, this.mHair, this.mFace ] ) m.castShadow = true;

	}

	_props() {

		if ( ! this.clerk ) this.root.add( this.phone = makePhone( this.light ) );
		this.bag = null; // made on demand

	}

	/** thin plastic shopping bag: hangs from two loops, a box with soft sides */
	_makeBag() {

		const P = [], N = [], U = [], I = [], W = 0.115, D = 0.055, H = 0.27, seg = 10, rows = 9;
		for ( let r = 0; r <= rows; r ++ ) for ( let i = 0; i <= seg * 4; i ++ ) {

			const v = r / rows, a = i / ( seg * 4 ) * TAU, c = Math.cos( a ), s = Math.sin( a ), e = Math.pow( Math.pow( Math.abs( c ), 4 ) + Math.pow( Math.abs( s ), 4 ), - 0.25 );
			const w = 1 - 0.10 * Math.pow( 1 - v, 2 ) - 0.30 * smooth( 0.93, 1, v ) + 0.03 * Math.sin( v * 17 + a * 3 ), y = - 0.10 - v * H - 0.012 * Math.sin( a * 2 + 1 ) * ( 1 - v );
			P.push( W * c * e * w, y, D * s * e * w * ( 0.75 + 0.35 * v ) ); N.push( c, 0.1, s ); U.push( 0.5 + ( s >= 0 ? c : - c ) * 0.5 * e, v );

		}

		const n = seg * 4 + 1;
		for ( let r = 0; r < rows; r ++ ) for ( let i = 0; i < n - 1; i ++ ) { const a = r * n + i; I.push( a, a + 1, a + n, a + n, a + 1, a + n + 1 ); }
		for ( let i = 1; i < n - 2; i ++ ) I.push( rows * n, rows * n + i, rows * n + i + 1 );
		// handles: flat bands from the rim up to the fist
		this._bagHandles = P.length;
		for ( const z of [ 1, - 1 ] ) {

			const b = P.length / 3, k = 14;
			for ( let i = 0; i <= k; i ++ ) { const a = Math.PI * i / k, x = Math.cos( a ), y = Math.sin( a ), t = 0.018 * ( 1 - 0.55 * y ); for ( const q of [ - 1, 1 ] ) { P.push( x * 0.058 * ( 1 - 0.6 * y ) + q * t * x, - 0.104 + y * 0.106 + q * t * 0.15, z * 0.032 * ( 1 - 0.85 * y ) ); N.push( 0, 0.2, z ); U.push( 0.02, 0.02 ); } }
			for ( let i = 0; i < k; i ++ ) { const a = b + i * 2; I.push( a, a + 1, a + 2, a + 2, a + 1, a + 3 ); }

		}

		const g = new THREE.BufferGeometry();
		g.setAttribute( 'position', new THREE.Float32BufferAttribute( P, 3 ) ); g.setAttribute( 'uv', new THREE.Float32BufferAttribute( U, 2 ) ); g.setIndex( I ); g.computeVertexNormals();
		let map = null;
		if ( typeof document !== 'undefined' ) {

			const cv = document.createElement( 'canvas' ); cv.width = 256; cv.height = 320;
			const x = cv.getContext( '2d' );
			x.fillStyle = 'rgba(244,247,250,0.80)'; x.fillRect( 0, 0, 256, 320 );
			x.fillStyle = 'rgba(28,74,140,0.92)'; x.beginPath(); x.arc( 128, 128, 42, 0, TAU ); x.fill();
			x.fillStyle = 'rgba(247,214,120,0.95)'; x.beginPath(); x.arc( 128, 128, 34, 0.35 * Math.PI, 1.45 * Math.PI ); x.arc( 143, 119, 30, 1.42 * Math.PI, 0.42 * Math.PI, true ); x.fill();
			x.fillStyle = 'rgba(28,74,140,0.92)'; x.font = 'bold 30px sans-serif'; x.textAlign = 'center'; x.fillText( 'TSUKI MART', 128, 212 );
			x.strokeStyle = 'rgba(160,175,190,0.35)'; for ( let i = 0; i < 16; i ++ ) { x.beginPath(); x.moveTo( 14 + i * 16, 0 ); x.lineTo( 8 + i * 16.6, 320 ); x.stroke(); }
			map = new THREE.CanvasTexture( cv ); map.flipY = false; map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;

		}

		const m = this.bag = new THREE.Mesh( g, makeToonMaterial( this.light, { name: 'bag', map, transparent: true, side: THREE.DoubleSide, shade: 0xb8c4d8, soft: 0.3, spec: 0.35, specPower: 18, rim: 1.2, depthWrite: true } ) );
		m.material.forceSinglePass = true; m.renderOrder = 4; m.name = 'bag';
		g.boundingSphere = new THREE.Sphere( new THREE.Vector3( 0, - 0.2, 0 ), 0.35 );
		this.root.add( m );
		this._bagX = new Spring( 6.2, 0.22 ); this._bagZ = new Spring( 6.2, 0.22 ); this._bagS = 0;

	}

	/** finger poses; the fist around the umbrella handle is solved from the bone lengths */
	_hands() {

		this.fingers = {};
		for ( const s of SIDES ) {

			const k = s === 'L' ? 1 : - 1, hand = this.B[ 'hand' + s ], list = this.fingers[ s ] = [];
			for ( const f of [ 'thumb', 'index', 'middle', 'ring', 'little' ] ) {

				const j = [ 1, 2, 3 ].map( n => this.B[ f + n + s ] ), l3 = j[ 2 ].off.length() * 0.85, F = { f, j, grip: null };
				list.push( F );
				if ( f === 'thumb' ) continue;
				// in the plane across the handle: bend every joint until its segment touches
				const C = HANDS.grip, R = C.r + 0.0072, p0 = j[ 0 ].rest.clone().sub( hand.rest ), L = [ j[ 1 ].off.length(), j[ 2 ].off.length(), l3 ];
				let x = p0.x * k, y = p0.y, th = 0; F.grip = [];
				for ( let i = 0; i < 3; i ++ ) {

					const max = [ 88, 108, 80 ][ i ]; let c = 0;
					for ( ; c < max; c += 1 ) {

						const a = ( th + c ) * RAD, dx = Math.cos( a ), dy = - Math.sin( a ), t = clamp( ( C.x - x ) * dx + ( C.y - y ) * dy, 0, L[ i ] ), ex = x + dx * t - C.x, ey = y + dy * t - C.y;
						if ( ex * ex + ey * ey < R * R && c > 4 ) break;

					}

					th += Math.max( 0, c - 1 ); F.grip.push( Math.max( 0, c - 1 ) );
					x += Math.cos( th * RAD ) * L[ i ]; y -= Math.sin( th * RAD ) * L[ i ];

				}

			}

		}

	}

	_state() {

		this.time = 0; this._has = !! this.umbrella; this._fresh = true;
		this._prev = V(); this._prevYaw = 0; this._vel = V(); this._windNow = V();
		this.st = { v: 0, a: 0, w: 0, P: 0, moving: false, exert: 0, breath: 0, ws: 0.8, wsT: 0.8, wsNext: 4, hx: 0, hy: 0, kick: 0 };
		this.sp = { lean: new Spring( 9.5, 0.55 ), turn: new Spring( 9, 0.75 ), yaw: new Spring( 13, 0.7 ), need: 0, ux: new Spring( 11, 0.5 ), uz: new Spring( 11, 0.5 ), g: [ new Spring( 24, 0.85 ), new Spring( 24, 0.7 ), new Spring( 24, 0.85 ) ], sway: [ new Spring( 21, 0.32 ), new Spring( 21, 0.32 ), new Spring( 21, 0.32 ) ] };
		this.feet = SIDES.map( side => ( { side, k: side === 'L' ? 1 : - 1, planted: true, x: 0, z: 0, yaw: 0, off: V(), offP: 0, offY: 0, sw0: 0, u: - 1, from: V(), fromP: 0, fromY: 0, dur: 0.3, ank: V(), pitch: 0, ya: 0, toe: 0, w: 0 } ) );
		this.uo = this.oc = this._has ? 1 : 0;
		this.rnd = mulberry( this.clerk ? 512 : 2024 );
		this.actions = new Map();
		this.face = { blink: 0, next: 1.4, t: - 1, twice: false, expr: { neutral: 1 }, cur: {} };
		this.look = { target: null, yaw: 0, pitch: 0, ey: 0, ep: 0, sy: 0, sp: 0, next: 0, gy: 0, gp: 0, gNext: 1.5, w: 0 };
		this.O = { pitch: 0, yaw: 0, roll: 0, hipPitch: 0, hipX: 0, hipZ: 0, drop: 0, crouch: 0, headPitch: 0, headYaw: 0, headRoll: 0, noSwing: 0, look: V(), lookW: 0, phone: 0,
			arm: { L: { w: 0, p: V(), q: Q(), pole: V(), qw: 1 }, R: { w: 0, p: V(), q: Q(), pole: V(), qw: 1 } }, hand: { L: null, R: null }, hw: { L: 0, R: 0 }, expr: null, exprW: 0 };
		this.footsteps = [];
		this._res = { footsteps: this.footsteps };
		this._bag = false; this._bagW = 0;
		this.grip = V(); this.uq = Q(); // umbrella: grip point and orientation in root space
		this.arr = { yq: new Float64Array( 4 ), yi: new Float64Array( 4 ), wind: new Float64Array( 3 ), acc: new Float64Array( 3 ), hip: { q: new Float64Array( 4 ), p: new Float64Array( 3 ), r: this.B.hips.rest.toArray() } };
		this.body.frames[ 0 ].r = this.B.upperChest.rest.toArray(); this.body.frames[ 1 ].r = this.B.spine.rest.toArray(); this.body.head.r = this.B.head.rest.toArray();
		this.body.caps = [ 0, 1, 2 ].map( i => ( { a: new Float64Array( 3 ), b: new Float64Array( 3 ), ra: i < 2 ? 0.062 : 0.040, rb: i < 2 ? 0.054 : 0.040 } ) );

	}

	// ------------------------------------------------------------------------------------------------ public API

	play( name, opts = {} ) {

		const def = ACTIONS[ name ];
		if ( ! def ) return Promise.resolve( false );
		const old = this.actions.get( name );
		if ( old ) { if ( def.hold === Infinity && ! old.out ) { Object.assign( old.opts, opts ); return old.promise; } old.resolve( false ); old.out = Infinity; }
		const A = { name, def, opts: { ...opts }, t: 0, w: old ? old.w : 0, out: 0, seed: this.rnd() };
		if ( ! A.opts.hand ) A.opts.hand = def.hand ? def.hand( this ) : this._has || this.uo > 0.02 && this._has ? 'L' : 'R';
		if ( A.opts.target ) A.opts.target = A.opts.target.clone();
		A.promise = new Promise( r => { A.resolve = r; } );
		if ( old ) A.t = old.w * def.in; // continue from where the last one was
		this.actions.set( name, A );
		return A.promise;

	}

	/** something small in her hand, held by its rim from above; it stays an object of the scene. hold( null ) lets go of it. by: the action that took it and puts it away */
	hold( obj, hand = 'L', by = null ) { this._held = obj ? { obj, hand, by, t: 0, from: obj.position.clone(), turn: null } : null; }

	/** 0 … 1: she holds the open umbrella out over somebody in front of her */
	shelter( k ) { this.give = k; }

	/** call after placing her by hand: the next update starts from rest ( hair, skirt, knit, feet ) */
	snap() { this._fresh = true; }

	stop( name ) { const A = this.actions.get( name ); if ( A && ! A.out ) { A.out = 1e-6; A.w0 = A.w; } }

	setExpression( name, weight = 1 ) { this.face.expr = name === 'neutral' ? {} : { [ name ]: clamp( weight, 0, 1 ) }; }

	lookAt( v ) { this.look.target = v ? ( this.look.target || V() ).copy( v ) : null; }

	/** makes what she gets later in the game */
	prepare() { if ( ! this.bag ) this._makeBag(); }

	carryBag( on ) {

		if ( on ) this.prepare();
		const d = this._down; this._down = null;
		if ( on && ! this._bag && d && d.at.distanceTo( this.root.position ) < 1 ) { d.lift = true; d.t = 0; d.group.removeFromParent(); this._shift = d; this._bagW = 1; } else this._shift = null; // she reaches down for it
		if ( ! this._shift && this.bag ) this._bagShape( 0 );
		this._bag = !! on;

	}

	/** she sets the bag down beside her left foot; the caller adds the group to the scene. carryBag( true ) or takeBag() picks it up */
	dropBag() {

		const g = new THREE.Group(); g.name = 'FreeBag'; if ( ! this._bag ) return g;
		const r = this.root, y = r.rotation.y, c = Math.cos( y ), n = Math.sin( y ), x = 0.345, z = 0.075;
		const m = new THREE.Mesh( this.bag.geometry, this.bag.material ); m.renderOrder = this.bag.renderOrder; m.position.y = BAG; g.add( m );
		r.updateMatrixWorld( true ); g.position.setFromMatrixPosition( this.bag.matrixWorld ); g.position.y -= BAG;
		this._down = this._shift = { group: g, t: 0, lift: false, yaw: y + 1.42, at: new THREE.Vector3( r.position.x + x * c + z * n, r.position.y, r.position.z - x * n + z * c ), hung: r.getWorldQuaternion( Q() ).multiply( this.bag.quaternion ) };
		g.quaternion.copy( this._down.hung );
		this._bag = false; this._bagW = 0; this.bag.visible = false;
		return g;

	}

	takeBag() { this.carryBag( true ); }

	/** 0 hanging from the hand, 1 standing: the handles fall over, the body settles */
	_bagShape( f ) {

		const P = this.bag.geometry.attributes.position, R = this._bagRest || ( this._bagRest = P.array.slice() ), A = P.array; if ( this._bagF === f ) return; this._bagF = f;
		for ( let i = 0; i < A.length; i += 3 ) {

			const x = R[ i ], y = R[ i + 1 ], z = R[ i + 2 ];
			if ( i >= this._bagHandles ) { const h = y + 0.104, a = f * 1.15; A[ i ] = x * ( 1 + 0.15 * f ); A[ i + 1 ] = - 0.104 - 0.012 * f + h * Math.cos( a ); A[ i + 2 ] = z + Math.sign( z ) * h * Math.sin( a ); }
			else { const v = ( - 0.10 - y ) / 0.27, b = f * Math.sin( Math.PI * clamp( v, 0, 1 ) ); A[ i ] = x * ( 1 + 0.03 * b ); A[ i + 1 ] = y - 0.012 * f * ( 1 - v ); A[ i + 2 ] = z * ( 1 + ( 0.16 * b + 0.10 * f * v ) ); }

		}

		P.needsUpdate = true; this.bag.geometry.computeVertexNormals();

	}

	leaveUmbrella() {

		const g = new THREE.Group(); g.name = 'FreeUmbrella';
		if ( ! this._has ) return g;
		this.root.updateMatrixWorld( true );
		const u = this.umbrella; u.setOpen( 1 );
		const mid = UMB.apex / 2, solid = new THREE.Mesh( u.frame, u.solid.material ), canopy = new THREE.Mesh( u.vinyl, u.canopy.material );
		canopy.renderOrder = u.canopy.renderOrder;
		for ( const m of [ solid, canopy ] ) { m.position.y = - mid; g.add( m ); }
		_m.copy( u.group.matrixWorld ).multiply( new THREE.Matrix4().makeTranslation( 0, mid, 0 ) ).decompose( g.position, g.quaternion, g.scale );
		this._has = false; u.group.visible = false; this.uo = 0; this.oc = 0;
		return g;

	}

	/** she has her umbrella again ( closed until umbrellaOpen says otherwise ) */
	takeUmbrella() {

		if ( this._has || ! this.umbrella ) return;
		this._has = true; this.umbrella.group.visible = true; this.uo = this.oc = 0; this.umbrella.setOpen( 0 );

	}

	getUmbrellaDripPoints( out = [] ) {

		if ( ! this._has || this.oc < 0.5 ) { out.length = 0; return out; }
		this.root.updateMatrixWorld(); _m.multiplyMatrices( this.root.matrixWorld, this.umbrella.group.matrix );
		this.umbrella.tips.forEach( ( t, k ) => { ( out[ k ] || ( out[ k ] = V() ) ).copy( t ).applyMatrix4( _m ); } );
		out.length = this.umbrella.tips.length;
		return out;

	}

	getUmbrellaCover() {

		const C = this._cover || ( this._cover = { center: V(), radius: 0, open: 0 } ), u = this.umbrella; if ( ! u ) return C;
		this.root.updateMatrixWorld(); _m.multiplyMatrices( this.root.matrixWorld, u.group.matrix );
		C.center.set( 0, ( UMB.apex + u.rimY ) / 2, 0 ).applyMatrix4( _m );
		C.open = this._has ? this.oc : 0; C.radius = C.open > 0.01 ? u.rimR : 0;
		return C;

	}

	bonePosition( name, out ) { this.root.updateMatrixWorld(); return out.copy( this.B[ name ].p ).applyMatrix4( this.root.matrixWorld ); }
	getHeadPosition( out ) { return this.bonePosition( 'head', out ).add( _a.set( 0, 0.085 * this.size, 0 ) ); }
	getHandPosition( side, out ) { return this.bonePosition( 'middle1' + side, out ); }

	dispose() { this.root.traverse( o => { if ( o.geometry ) o.geometry.dispose(); if ( o.material ) { for ( const k in o.material.uniforms || {} ) { const v = o.material.uniforms[ k ].value; if ( v && v.isTexture ) v.dispose(); } o.material.dispose(); } } ); this.skeleton.boneTexture.dispose(); }

	// ------------------------------------------------------------------------------------------------ update

	update( dt, s = {} ) {

		const root = this.root, F = this.footsteps, num = ( x, d ) => Number.isFinite( x ) ? x : d;
		F.length = 0;
		dt = clamp( num( dt, 0 ), 0, 0.1 );
		const I = this._in || ( this._in = {} );
		I.speed = clamp( num( s.speed, 0 ), 0, 9 ); I.uo = clamp( num( + s.umbrellaOpen, 1 ), 0, 1 ); I.inside = !! s.inside; I.wind = s.wind && Number.isFinite( s.wind.x + s.wind.z ) ? s.wind : null;
		const yaw = root.rotation.y, p = root.position;
		// moved or turned by hand: no walk covers that much in one frame
		if ( this._fresh || ! ( p.distanceTo( this._prev ) <= Math.max( 0.35, I.speed * dt * 1.4 + 0.1 ) ) || ! ( Math.abs( wrap( yaw - this._prevYaw ) ) <= Math.max( 0.5, Math.abs( num( s.turnRate, 0 ) ) * dt * 1.6 ) ) ) this._reset( I, yaw );
		const n = dt > 0 ? Math.max( 1, Math.ceil( dt / 0.0185 - 1e-6 ) ) : 0, h = n ? dt / n : 0, dy = wrap( yaw - this._prevYaw );
		const q = this._from || ( this._from = V() ); q.copy( this._prev );
		const y0 = this._prevYaw;
		for ( let i = 1; i <= n; i ++ ) { const f = i / n; this._step( h, lerp( q.x, p.x, f ), lerp( q.y, p.y, f ), lerp( q.z, p.z, f ), y0 + dy * f, I ); }
		if ( ! n && this._stale ) this._step( 0, p.x, p.y, p.z, yaw, I );
		this._stale = false;
		this._prev.copy( p ); this._prevYaw = yaw;
		this._write( yaw, clamp( num( s.wetness, 0 ), 0, 1 ) );
		if ( this._held?.by ) this._taken( dt );
		else if ( this._held ) {

			const { obj, hand } = this._held;
			this.root.updateMatrixWorld();
			obj.position.copy( this._rim( hand, _b.set( 0, 0, 1 ) ) ).applyMatrix4( this.root.matrixWorld );
			obj.rotation.set( 0, yaw + 2.6, 0 );

		}

		return this._res;

	}

	/** where a flat tin hangs: its near edge between the thumb and two fingers, nothing in the food. d: the way the fingers point */
	_rim( hand, d ) {

		const F = this.fingers[ hand ], o = this._rimAt || ( this._rimAt = V() ), tip = f => { const b = f.j[ 2 ]; return _a.copy( b.off ).multiplyScalar( 0.9 ).applyQuaternion( b.w ).add( b.p ); };
		o.copy( tip( F[ 1 ] ) ).add( tip( F[ 2 ] ) ).multiplyScalar( 0.5 ).add( tip( F[ 0 ] ) ).multiplyScalar( 0.5 );
		o.y -= 0.024;
		return o.addScaledVector( d, 0.037 );

	}

	/** what she took off a shelf: under her palm, upright, turning with the hand; out of sight when the hand goes down */
	_taken( dt ) {

		const h = this._held, { obj, by } = h, k = h.hand === 'L' ? 1 : - 1, b = this.B[ 'hand' + h.hand ], left = by.out ? by.out < by.def.out ? smooth( 0.15, 0.6, by.w ) : 0 : 1;
		if ( left < 0.03 ) { obj.visible = false; this._held = null; return; }
		this.root.updateMatrixWorld(); obj.visible = true;
		_b.set( k, 0, 0 ).applyQuaternion( b.w ).setY( 0 ).normalize();
		const yaw = this.root.rotation.y + Math.atan2( _b.x, _b.z ), rim = by.opts.grip === 'rim';
		h.turn ??= obj.rotation.y - yaw;
		if ( rim ) _b.copy( this._rim( h.hand, _b ) ); else _b.set( k * 0.09, - 0.045, 0 ).applyQuaternion( b.w ).add( b.p );
		_b.applyMatrix4( this.root.matrixWorld ); if ( ! rim ) _b.y -= ( by.opts.grip ?? 0.04 ) * left;
		obj.position.lerpVectors( h.from, _b, smooth( 0, 0.16, h.t += dt ) );
		obj.rotation.set( 0, yaw + h.turn, 0 );
		obj.scale.setScalar( left );

	}

	_reset( I, yaw ) {

		const st = this.st, p = this.root.position;
		this._fresh = false; this._stale = true;
		this._prev.copy( p ); this._prevYaw = yaw; this._vel.set( 0, 0, 0 ); this._simReset = true;
		st.v = I.speed; st.a = st.w = 0; st.moving = I.speed > 0.16; st.P = 0.1; this.sp.need = 0;
		for ( const k of [ 'lean', 'turn', 'yaw' ] ) this.sp[ k ].set( 0 );
		for ( const x of this.sp.sway ) x.set( 0 );
		if ( this._shift ) { const d = this._shift; this._shift = null; this._bagShape( d.lift ? 0 : 1 ); if ( ! d.lift ) d.group.position.copy( d.at ); }
		this._gripReset = true; this._bagP = this._bagV = null; this._bagX?.set( 0 ); this._bagZ?.set( 0 ); this._bagS = 0;
		this.uo = this.oc = this._has ? I.uo : 0;
		const k = this.size, c = Math.cos( yaw ) * k, n = Math.sin( yaw ) * k;
		for ( const f of this.feet ) { const { lx, lz, ly, lp } = this._stance( f.k, st.moving ? 0 : this.O.crouch ); f.planted = true; f.free = false; f.ez = undefined; f.u = - 1; f.off.set( 0, 0, 0 ); f.x = p.x + lx * c + lz * n; f.z = p.z - lx * n + lz * c; f.yaw = yaw + ly; f.pitch = lp; f.ank.set( lx, this._ankleY( lp ), lz + this._ankleZ( lp ) ); if ( st.moving ) f.fresh = true; }

	}

	/** blend position between the key gaits */
	_gait( v ) {

		const G = this.gait; let i = 0;
		while ( i < G.length - 2 && v > G[ i + 1 ].v ) i ++;
		const f = clamp( ( v - G[ i ].v ) / ( G[ i + 1 ].v - G[ i ].v ), 0, 1.15 ), k = v < G[ 0 ].v ? clamp( v / G[ 0 ].v, 0.32, 1 ) : 1;
		const g = this.g || ( this.g = {} ); g.A = G[ i ]; g.B = G[ i + 1 ]; g.i = i; g.f = f; g.k = k;
		g.duty = lerp( g.A.duty, g.B.duty, f ); g.travel = lerp( g.A.travel, g.B.travel, f ) * k; g.z0 = lerp( g.A.z0, g.B.z0, f ) * k;
		g.freq = v * g.duty / g.travel;
		return g;

	}
	_tab( key, w ) { const g = this.g, a = g.A[ key ], b = g.B[ key ], n = a.length, x = ( w - Math.floor( w ) ) * n, i = x | 0, j = ( i + 1 ) % n, t = x - i; return ( a[ i ] + ( a[ j ] - a[ i ] ) * t ) * ( 1 - g.f ) + ( b[ i ] + ( b[ j ] - b[ i ] ) * t ) * g.f; }
	/** value given for the four key speeds */
	_mix( a, b, c, d ) { const g = this.g, v = g.i === 0 ? a : g.i === 1 ? b : c, w = g.i === 0 ? b : g.i === 1 ? c : d; return v + ( w - v ) * g.f; }

	_step( h, x, y, z, yaw, I ) {

		const st = this.st, sp = this.sp, B = this.B, O = this.O, T = this.time += h, cy = Math.cos( yaw ), sy = Math.sin( yaw );
		this._root = { x, y, z, yaw, cy, sy };
		// ---- speed, acceleration, turning
		const v0 = st.v; st.v += ( I.speed - st.v ) * ease( 16, h );
		if ( h > 0 ) { st.a += ( clamp( ( st.v - v0 ) / h, - 14, 10 ) - st.a ) * ease( 11, h ); st.w += ( clamp( wrap( yaw - this._yaw0 ) / h, - 10, 10 ) - st.w ) * ease( 10, h ); }
		this._yaw0 = yaw; if ( ! Number.isFinite( st.w ) ) st.w = 0;
		const v = st.v, g = this._gait( v ), mw = smooth( 0.05, 0.75, v ), run = smooth( 1.9, 3.2, v ), idle = 1 - smooth( 0.04, 0.5, v );
		st.exert += ( smooth( 1.5, 5.6, v ) - st.exert ) * ease( v > 1.5 ? 0.25 : 0.10, h );
		st.breath += h * TAU * lerp( 0.27, 0.74, st.exert );
		const lean = sp.lean.step( clamp( st.a * 0.020, - 0.19, 0.17 ), h ), turn = sp.turn.step( clamp( st.w * v * 0.042, - 0.27, 0.27 ), h );
		// ---- wind and the inertia of the frame she carries with her
		const yq = this.arr;
		this._actions( h );
		// ---- phase and feet
		const low = this.actions.get( 'crouch' ); if ( low && ( low.go = I.speed > 0.30 ? ( low.go || 0 ) + h : 0 ) > 0.3 ) this.stop( 'crouch' ); // she gets up when she really has to go somewhere
		if ( ! st.moving && v > 0.16 ) this._start(); else if ( st.moving && v < 0.10 ) this._halt();
		if ( st.moving ) {

			// a foot that is further behind ( ahead ) than it should be at this speed hurries ( delays ) the step
			let e = 0, n = 0; for ( const f of this.feet ) if ( f.planted && f.ez !== undefined ) { e += f.ez; n ++; }
			const hurry = n ? clamp( - e / n * 9 * g.duty / g.travel, - 0.45 * g.freq, 1.1 * g.freq ) : 0;
			st.P = ( st.P + Math.min( g.freq + hurry, 3.2 ) * h ) % 1;

		}

		const P = st.P * TAU, d = g.duty, hz = this._mix( 0, 0, 0.01, 0.03 ) * mw;
		for ( const f of this.feet ) if ( st.moving ) this._walkFoot( f, h, hz, turn, run ); else this._idleFoot( f, h );
		// ---- pelvis
		st.wsNext -= h; if ( st.wsNext < 0 ) { st.wsT = ( st.wsT > 0 ? - 1 : 1 ) * ( 0.65 + 0.35 * this.rnd() ); st.wsNext = 4.5 + 6 * this.rnd(); }
		st.ws += ( st.wsT * idle * ( 1 - O.crouch ) - st.ws ) * ease( 2.6, h );
		const ws = st.ws, stance = Math.cos( P - Math.PI * d ), mix = this._mix.bind( this ), br = Math.sin( st.breath ), brA = 0.55 + 1.5 * st.exert;
		const hips = B.hips, hold = this._has ? this.uo : 0;
		const hyTab = lerp( this.leg.hip_h - 0.002, this._tab( 'h', st.P ), mw );
		let hy = hyTab + ( hips.rest.y - this.leg.hip_h ) - O.drop - 0.0015 * Math.abs( ws );
		hips.p.set( mix( 0.016, 0.020, 0.010, 0.008 ) * stance * mw + 0.026 * ws + Math.sin( turn ) * 0.42 + O.hipX, hy, hz + hips.rest.z + O.hipZ - lean * 0.06 );
		const pPitch = ( mix( 1, 2, 6, 9 ) + mix( 0.4, 0.8, 2.2, 3.2 ) * Math.cos( 2 * ( P - TAU * d ) ) ) * RAD * mw + lean * 0.45 + O.hipPitch;
		const pYaw = - mix( 2.5, 5, 7, 11 ) * RAD * Math.cos( P + 0.25 * run ) * mw - 0.05 * ws, pRoll = mix( 2, 3.6, 4.6, 5.4 ) * RAD * stance * mw + 0.055 * ws - turn;
		euler( hips.w, pPitch, pYaw, pRoll );
		// ---- chest and head are aimed in root space; what lies between follows
		const arms = lerp( 1, 0.55, hold );
		const cPitch = ( mix( 1, 2.5, 8.5, 14 ) + mix( 0.3, 0.7, 2.0, 2.6 ) * Math.cos( 2 * ( P - TAU * d * 0.62 ) ) ) * RAD * mw + lean - 0.010 * br * brA - 0.02 * idle + O.pitch;
		const cYaw = mix( 2.2, 5, 9, 13 ) * RAD * arms * Math.cos( P + 0.12 ) * mw + sp.yaw.step( clamp( - st.w * 0.030, - 0.16, 0.16 ), h ) - 0.04 * hold * idle + 0.03 * ws + O.yaw;
		const cRoll = - 0.30 * mix( 2, 3.6, 4.6, 5.4 ) * RAD * stance * mw - 0.030 * ws - turn * 0.80 + O.roll;
		euler( B.upperChest.w, cPitch, cYaw, cRoll );
		B.spine.w.slerpQuaternions( hips.w, B.upperChest.w, 0.30 ); B.chest.w.slerpQuaternions( hips.w, B.upperChest.w, 0.68 );
		this._gaze( h, cYaw, cPitch, idle, run );
		const L = this.look;
		euler( B.head.w, mix( 0.5, 1.5, 3, 4.5 ) * RAD * mw + lean * 0.25 + L.pitch + O.headPitch + 0.006 * br * brA, L.yaw + O.headYaw + clamp( st.w * 0.045, - 0.30, 0.30 ), - turn * 0.35 + 0.012 * ws + O.headRoll );
		B.neck.w.slerpQuaternions( B.upperChest.w, B.head.w, 0.45 );
		// ---- legs: keep both hips within reach of the planted feet
		let need = 0;
		for ( const f of this.feet ) {

			const j = B[ 'upperLeg' + f.side ], len = ( this.limb[ f.side ].tLen + this.limb[ f.side ].cLen ) * 0.9965; this._joint( j );
			const gx = f.ank.x - j.p.x, gz = f.ank.z - j.p.z, top = f.ank.y + Math.sqrt( Math.max( 0.02, len * len - gx * gx - gz * gz ) );
			need = Math.max( need, ( j.p.y - top ) * f.w );

		}

		sp.need += ( need - sp.need ) * ease( need > sp.need ? 55 : 14, h );
		if ( need > sp.need + 0.012 ) sp.need = need - 0.012;
		hips.p.y -= sp.need;
		for ( const f of this.feet ) this._legIK( f );
		for ( const n of [ 'spine', 'chest', 'upperChest', 'neck', 'head' ] ) this._joint( B[ n ] );
		for ( const s of SIDES ) { const e = B[ 'eye' + s ]; this._joint( e ); euler( _q, L.ep, L.ey, 0 ); e.w.multiplyQuaternions( B.head.w, _q ); }
		// ---- arms, umbrella
		this._arms( h, { P, mw, run, idle, hold, br, brA, lean, turn, mix, cPitch, cYaw, cRoll } );
		for ( const q of this.helpers ) { q.h.w.slerpQuaternions( q.a.w, q.b.w, q.t ); q.h.p.copy( q.b.p ); }
		if ( this.clerk ) forearms( this );
		// ---- hair, skirt, loose cloth
		this._cloth( h, x, y, z, yaw, I, T );
		this._morph( h );

	}

	_joint( b ) { b.p.copy( b.off ).applyQuaternion( b.parent.w ).add( b.parent.p ); return b; }

	// ---- feet --------------------------------------------------------------------------------------------------

	_toLocal( wx, wz, o ) { const r = this._root, a = ( wx - r.x ) / this.size, b = ( wz - r.z ) / this.size; o.x = a * r.cy - b * r.sy; o.z = a * r.sy + b * r.cy; return o; }
	_toWorld( lx, lz, o ) { const r = this._root, k = this.size; o.x = r.x + ( lx * r.cy + lz * r.sy ) * k; o.z = r.z + ( lz * r.cy - lx * r.sy ) * k; return o; }

	/** start walking: the foot that is further behind leaves the ground first */
	_start() {

		const [ L, R ] = this.feet, st = this.st, d = this.g.duty, right = L.u >= 0 ? false : R.u >= 0 ? true : Math.abs( L.ank.z - R.ank.z ) > 0.015 ? R.ank.z < L.ank.z : st.ws > 0;
		st.moving = true; st.P = ( d + 0.02 + ( right ? 0.5 : 0 ) ) % 1;
		for ( const f of this.feet ) { if ( f.u >= 0 ) { f.planted = false; this._release( f, 0.04 ); } f.u = - 1; }

	}

	_halt() {

		this.st.moving = false;
		for ( const f of this.feet ) f.free = false;
		for ( const f of this.feet ) if ( ! f.planted ) this._stepTo( f, 0.24 );

	}

	_stepTo( f, dur ) { f.u = 0; f.dur = dur; f.planted = false; this._toWorld( f.ank.x, f.ank.z, f.from ); f.from.y = f.ank.y; f.fromP = f.pitch; f.fromY = f.ya + this._root.yaw; }

	/** remember how far the real foot is from the gait curve; the difference fades during the swing */
	_release( f, sw ) { f.sw0 = Math.min( 0.85, sw ); f.rel = true; }

	_walkFoot( f, h, hz, turn, run ) {

		const st = this.st, g = this.g, r = this._root, ph = ( st.P + ( f.k > 0 ? 0 : 0.5 ) ) % 1, d = g.duty, inSt = ph < d, w = inSt ? 0.5 * ph / d : 0.5 + 0.5 * ( ph - d ) / ( 1 - d ), sw = inSt ? 0 : ( w - 0.5 ) * 2;
		const ah = this.leg.ankle_h, k = g.k, tz = this._tab( 'z', w ) * k + hz, ty = ah + ( this._tab( 'y', w ) - ah ) * k, tp = this._tab( 'p', w ) * k * RAD, m = this._mix( 0.060, 0.054, 0.040, 0.034 );
		const out = this._mix( 6, 5, 3, 2 ) * RAD * f.k, tx = f.k * ( m + 0.012 * Math.sin( Math.PI * sw ) * ( 1 - run ) ) - turn * 0.30;
		if ( inSt && ! f.free ) {

			const tf = g.z0 - g.travel * ph / d + hz, roll = this._ankleZ( tp );
			if ( ! f.planted || f.fresh ) { // contact

				this._toWorld( tx, tf, f ); f.yaw = r.yaw + out; f.planted = true;
				if ( ! f.fresh ) this._foot( f, clamp( 0.25 + 0.75 * st.v / 5.6, 0, 1 ) );
				f.fresh = false;

			}

			this._toLocal( f.x, f.z, _a );
			// a foot that is left too far behind or aside slips free early
			const ex = _a.x - tx, ez = _a.z - tf, e = Math.hypot( ex, ez ); f.ez = ez; if ( e > 0.20 ) { const c = 0.20 / e; this._toWorld( tx + ex * c, tf + ez * c, f ); this._toLocal( f.x, f.z, _a ); }
			f.ya = f.yaw - r.yaw;
			f.ank.set( _a.x + Math.sin( f.ya ) * roll, this._ankleY( tp ), _a.z + Math.cos( f.ya ) * roll ); f.pitch = tp; f.w = 1 - smooth( 0.80, 1, ph / d ); f.toe = 0;
			// out of reach ( hard braking, sharp turns ): it leaves the ground early instead of sliding
			if ( ph / d > 0.4 && f.ank.distanceTo( this.B[ 'upperLeg' + f.side ].p ) > this.leg.reach * 1.004 ) { f.free = true; f.t = 0; f.planted = false; this._release( f, 0 ); }

		} else {

			f.ez = undefined;
			if ( f.planted || ( f.free && ! inSt ) ) { f.planted = f.free = false; this._release( f, sw ); }
			if ( f.rel ) { // offsets in world axes

				f.rel = false; const ox = f.ank.x - tx, oz = f.ank.z - tz; f.off.set( ox * r.cy + oz * r.sy, f.ank.y - ty, - ox * r.sy + oz * r.cy ); f.offP = f.pitch - tp; f.offY = wrap( f.ya + r.yaw - ( r.yaw + out ) );

			}

			const e = f.free ? 1 - smooth( 0, 0.2, f.t += h ) : 1 - smooth( 0, 0.78, ( sw - f.sw0 ) / ( 1 - f.sw0 ) ), q = f.off;
			f.ank.set( tx + ( q.x * r.cy - q.z * r.sy ) * e, ty + q.y * e, tz + ( q.x * r.sy + q.z * r.cy ) * e ); f.pitch = tp + f.offP * e; f.ya = out + f.offY * e;
			// the sole must clear the ground
			{ const L = this.leg, c = 0.013 * Math.sin( Math.PI * sw ), p = f.pitch, c1 = f.free ? 0.03 * smooth( 0, 0.1, f.t ) : c, low = f.ank.y - L.ankle_h * Math.cos( p ) + Math.min( - L.heel * Math.sin( p ), L.ball * Math.sin( p ) ); if ( low < c1 ) f.ank.y += c1 - low; }
			f.w = smooth( 0.75, 1, sw ); f.toe = 0.60 * ( 1 - smooth( 0, 0.34, sw ) ) * smooth( 0.2, 0.8, k ) + 0.10 * smooth( 0.6, 0.95, sw );

		}

	}

	/** where she likes to stand: weight on one leg, the other a little aside; crouching with the left foot in front, on the right toes */
	_stance( k, c ) {

		const s = this._st ||= {};
		s.lx = lerp( k * 0.068, k > 0 ? 0.052 : - 0.066, c ); s.lz = lerp( k > 0 ? 0.018 : - 0.022, k > 0 ? 0.135 : - 0.140, c );
		s.ly = lerp( k > 0 ? 0.13 : - 0.24, k > 0 ? - 0.02 : - 0.10, c ); s.lp = k < 0 ? - 0.86 * c : 0; return s;

	}

	_idleFoot( f, h ) {

		const r = this._root, ah = this.leg.ankle_h, c = this.O.crouch, other = this.feet[ f.k > 0 ? 1 : 0 ];
		const { lx, lz, ly, lp } = this._stance( f.k, c );
		if ( f.u < 0 ) {

			this._toLocal( f.x, f.z, _a ); f.ya = wrap( f.yaw - r.yaw );
			const e = Math.max( Math.hypot( _a.x - lx, _a.z - lz ) / 0.050, Math.abs( wrap( f.ya - ly ) ) / 0.42 );
			f.err = e;
			const twist = Math.abs( wrap( f.ya - ly ) ) > 1 || e > 5; // turned quickly on the spot: do not wait for the other foot
			if ( e > 1 && other.u < 0 && e >= ( other.err || 0 ) || twist && ( other.u < 0 || other.u > 0.3 ) ) { this._stepTo( f, twist ? 0.18 : clamp( 0.32 - 0.02 * Math.abs( this.st.w ), 0.20, 0.32 ) ); f.fromP = f.pitch; }

		}

		if ( f.u >= 0 ) {

			f.u = Math.min( 1, f.u + h / f.dur ); const s = smooth( 0, 1, f.u ), a = Math.sin( Math.PI * Math.pow( f.u, 0.8 ) );
			this._toLocal( f.from.x, f.from.z, _a ); const y0 = wrap( f.fromY - r.yaw ), dist = Math.hypot( lx - _a.x, lz - _a.z ), pt = lp;
			f.pitch = lerp( f.fromP, pt, s ) - 0.45 * a * ( 1 - s ) * clamp( dist / 0.2, 0.3, 1 );
			f.ank.set( lerp( _a.x, lx, s ), lerp( f.from.y, this._ankleY( pt ), s ) + a * clamp( dist * 0.28, 0.018, 0.06 ), lerp( _a.z, lz, s ) + this._ankleZ( pt ) * s ); f.ya = lerp( y0, ly, s ); f.w = s; f.toe = 0;
			if ( f.u >= 1 ) { f.u = - 1; f.planted = true; this._toWorld( lx, lz, f ); f.yaw = r.yaw + ly; f.err = 0; this._foot( f, 0.18 ); }

		} else {

			// planted; the heel comes up when crouching
			f.pitch += ( lp - f.pitch ) * ease( 9, h ); const rz = this._ankleZ( f.pitch );
			f.ank.set( _a.x + Math.sin( f.ya ) * rz, this._ankleY( f.pitch ), _a.z + Math.cos( f.ya ) * rz ); f.w = 1; f.toe = 0;

		}

	}

	// ankle of a planted foot, relative to its place when flat: rolls over the heel ( pitch > 0 ), the toe joint, and past 48 deg the tip
	_ankleY( p ) {

		const L = this.leg; if ( p > 0 ) return L.ankle_h * Math.cos( p ) + L.heel * Math.sin( p );
		const o = Math.max( 0, - p - 0.8378 ); return L.toe_h * Math.cos( o ) + L.toe * Math.sin( o ) + ( L.ankle_h - L.toe_h ) * Math.cos( p ) - L.ball * Math.sin( p );

	}
	_ankleZ( p ) {

		const L = this.leg; if ( p > 0 ) return - L.heel * ( 1 - Math.cos( p ) ) - L.ankle_h * Math.sin( p );
		const o = Math.max( 0, - p - 0.8378 ); return L.toe * ( 1 - Math.cos( o ) ) + L.toe_h * Math.sin( o ) + L.ball * ( 1 - Math.cos( p ) ) - ( L.ankle_h - L.toe_h ) * Math.sin( p );

	}
	/** how far the toes must bend up so that they rest on the ground instead of in it */
	_toeBend( y, p ) {

		const L = this.leg, h = y - ( L.ankle_h - L.toe_h ) * Math.cos( p ) + L.ball * Math.sin( p ), r = Math.hypot( L.toe, L.toe_h );
		return h >= r ? 0 : clamp( Math.atan2( L.toe_h, L.toe ) - Math.asin( clamp( h / r, - 1, 1 ) ) - p, 0, 0.95 );

	}

	_foot( f, strength ) {

		const r = this._root; this._toWorld( f.ank.x, f.ank.z + 0.02, _b );
		const o = { side: f.side, position: new THREE.Vector3( f.x, r.y, f.z ), strength };
		this.footsteps.push( o ); this.st.kick += strength;

	}

	_legIK( f ) {

		const B = this.B, s = f.side, m = this.limb[ s ], hip = B[ 'upperLeg' + s ], kn = B[ 'lowerLeg' + s ], ft = B[ 'foot' + s ], toe = B[ 'toe' + s ];
		this._joint( hip ); f.toe = Math.max( f.toe, this._toeBend( f.ank.y, f.pitch ) );
		// the knee points along the foot, a little inwards of it
		const c = this.O.crouch, ya = f.k * clamp( f.k * ( f.ya * 0.65 + lerp( f.k * 0.03, f.k > 0 ? - 0.12 : 0.16, c ) ), - 0.40, 0.75 ); // knees together when she crouches
		const t = _a.copy( f.ank ).sub( hip.p ), D = clamp( t.length(), 0.12, ( m.tLen + m.cLen ) * 0.9990 ); t.normalize();
		const e = _b.set( Math.sin( ya ), 0.12 * f.toe, Math.cos( ya ) ); e.addScaledVector( t, - e.dot( t ) ).normalize();
		const ca = clamp( ( m.tLen * m.tLen + D * D - m.cLen * m.cLen ) / ( 2 * m.tLen * D ), - 1, 1 ), sa = Math.sqrt( 1 - ca * ca );
		const up = _c.copy( t ).multiplyScalar( ca ).addScaledVector( e, sa ), n = _d.crossVectors( e, t );
		// a thigh never crosses to the other side and never spreads far, wherever a sudden turn has left the foot
		up.applyQuaternion( _q.copy( B.hips.w ).conjugate() ); const x0 = f.k * up.x, x1 = clamp( x0, - 0.27, lerp( 0.62, 0.06, c ) ), far = x0 !== x1;
		if ( far ) { const l = Math.sqrt( ( 1 - x1 * x1 ) / Math.max( 1e-6, 1 - x0 * x0 ) ); up.set( f.k * x1, up.y * l, up.z * l ); if ( x0 * x0 > 0.98 ) up.set( f.k * x1, - Math.sqrt( 1 - x1 * x1 ), 0 ); }
		up.applyQuaternion( B.hips.w ); if ( far ) n.addScaledVector( up, - n.dot( up ) ).normalize();
		aim( hip.w, m.tDir, m.legN, up, n );
		kn.p.copy( hip.p ).addScaledVector( up, m.tLen );
		const lo = _f.copy( hip.p ).addScaledVector( t, D ).sub( kn.p ).normalize(); if ( far ) n.addScaledVector( lo, - n.dot( lo ) ).normalize();
		aim( kn.w, m.cDir, m.legN, lo, n );
		ft.p.copy( kn.p ).addScaledVector( lo, m.cLen );
		euler( ft.w, - f.pitch, f.ya, 0 );
		this._joint( toe ); toe.w.multiplyQuaternions( ft.w, axis( _q, 1, 0, 0, - f.toe ) );

	}

	// ---- arms --------------------------------------------------------------------------------------------------

	/** two-bone arm: wrist at p, hand rotation q; pole is where the elbow points */
	_armIK( s, p, pole, up, lo ) {

		const m = this.limb[ s ], S = this.B[ 'upperArm' + s ].p, t = _a.copy( p ).sub( S ), D = clamp( t.length(), 0.09, ( m.uLen + m.fLen ) * 0.998 ); t.normalize();
		const e = _b.copy( pole ).addScaledVector( t, - pole.dot( t ) ); if ( e.lengthSq() < 1e-6 ) e.set( 0, - 1, 0 ).addScaledVector( t, t.y ); e.normalize();
		const ca = clamp( ( m.uLen * m.uLen + D * D - m.fLen * m.fLen ) / ( 2 * m.uLen * D ), - 1, 1 ), sa = Math.sqrt( 1 - ca * ca );
		const u = _c.copy( t ).multiplyScalar( ca ).addScaledVector( e, sa ), n = _d.crossVectors( e, t );
		aim( up, m.uDir, m.armN, u, n );
		_f.copy( S ).addScaledVector( t, D ).sub( S ).addScaledVector( u, - m.uLen ).normalize();
		aim( lo, m.fDir, m.armN, _f, n );

	}

	_arms( h, c ) {

		const { P, mw, run, idle, hold, br, brA, lean, turn, mix } = c, B = this.B, O = this.O, uc = B.upperChest, st = this.st;
		// arms hang from the chest but feel gravity
		const F = this._F || ( this._F = Q() ); euler( F, c.cPitch * 0.62, c.cYaw * 0.35, c.cRoll * 0.62 );
		const bagW = this._bagW += ( ( this._bag ? 1 : 0 ) - this._bagW ) * ease( 6, h );
		if ( this._has ) this._umbrella( h, c );
		for ( const s of SIDES ) {

			const m = this.limb[ s ], k = m.k, sh = B[ 'shoulder' + s ], ua = B[ 'upperArm' + s ], fa = B[ 'lowerArm' + s ], ha = B[ 'hand' + s ], pa = P + ( k > 0 ? Math.PI : 0 );
			const hang = s === 'L' ? bagW : 0, amp = mw * ( 1 - 0.65 * hang ) * ( 1 - O.noSwing ), sw = Math.cos( pa - 0.22 ) * amp, el = Math.cos( pa - 0.75 ) * amp, wr = Math.cos( pa - 1.35 ) * amp;
			const A = O.arm[ s ], grip = s === 'R' && this._has;
			// collar bone: follows the swing, lifts for a raised hand
			const lift = A.w * smooth( 1.15, 1.55, A.p.y ) * 0.34 + ( grip ? 0.10 * hold : 0 ), fwd = sw * 0.10 + A.w * smooth( 0.25, 0.5, A.p.z ) * 0.16 + ( grip ? 0.10 : 0 );
			_eu.set( 0, - k * fwd, k * ( - 0.05 + lift + 0.018 * br * brA + 0.035 * run * Math.cos( 2 * P - 1.2 ) ), 'YXZ' );
			sh.w.multiplyQuaternions( uc.w, _q.setFromEuler( _eu ) ); this._joint( sh ); this._joint( ua );
			// free swing
			const flex = ( lerp( 3, mix( 0, - 2, - 12, - 10 ), mw ) + mix( 9, 17, 29, 43 ) * sw ) * RAD - lean * 0.9, abd = ( lerp( 9, mix( 9, 9, 15, 18 ), mw ) - mix( 0, 1, 3, 5 ) * sw ) * RAD + hang * lerp( 0.15, 0.27, mw ) + turn * k * 0.4, tw = lerp( 12, mix( 12, 12, 26, 30 ) * ( 1 + 1.5 * Math.min( 0, sw ) ), mw ) * RAD; // in front the fist crosses towards the middle, behind it stays beside the hip
			const elb = lerp( lerp( 13, mix( 14, 19, 86, 94 ), mw ) + mix( 4, 9, 12, 17 ) * el, 12, hang * 0.8 ) * RAD;
			ua.w.copy( F ).multiply( axis( _q, 1, 0, 0, - flex ) ).multiply( axis( _q, 0, 0, 1, - k * ( Math.PI / 2 - abd ) ) ).multiply( axis( _q, 1, 0, 0, tw ) );
			fa.w.copy( ua.w ).multiply( axis( _q, 0, 1, 0, - k * elb ) );
			ha.w.copy( fa.w ).multiply( axis( _q, 1, 0, 0, lerp( 8, 26, run ) * RAD ) ).multiply( axis( _q, 0, 0, 1, - k * ( 8 + 11 * wr ) * RAD ) );
			let fist = lerp( 0, 1, run );
			const blend = ( p, q, pole, w, qw = w ) => {

				if ( w <= 0.001 ) return;
				this._armIK( s, p, pole, _q, _r );
				ua.w.slerp( _q, w ); fa.w.slerp( _r, w ); ha.w.slerp( q, qw );

			};
			if ( grip ) {

				const o = smooth( 0, 0.6, this.uo ); blend( this._wrist, this._handQ, _e.set( lerp( - 0.50, - 0.55, o ), lerp( - 0.30, - 0.80, o ), lerp( - 0.80, - 0.22, o ) ), 1 );

			}

			const D = s === 'L' ? this._shift : null; let hang0 = null;
			if ( D ) { this._joint( fa ); this._joint( ha ); hang0 = ( this._bh || ( this._bh = V() ) ).set( 0.070, - 0.026, 0.002 ).applyQuaternion( ha.w ).add( ha.p ); } // where the bag would hang
			if ( A.w > 0.001 ) blend( A.p, A.q, A.pole, A.w, A.w * A.qw );
			if ( D ) this._shiftHand( h, D, hang0, blend );
			this._joint( fa ); this._joint( ha );
			// fingers
			const pose = HANDS[ grip ? 'fist' : hang > 0.5 ? 'hook' : 'relax' ], pose2 = O.hand[ s ] ? HANDS[ O.hand[ s ] ] : null, w2 = O.hw[ s ];
			this.fingers[ s ].forEach( ( f, i ) => {

				for ( let j = 0; j < 3; j ++ ) {

					const b = f.j[ j ]; this._joint( b );
					const a = pose.curl === 'grip' && f.grip ? f.grip[ j ] : pose.curl === 'grip' ? 0 : pose.curl[ i ][ j ] * ( grip ? 1 : lerp( 1, 1.9, fist * ( i ? 1 : 0.3 ) ) );
					let z = a; if ( pose2 ) z = lerp( a, pose2.curl === 'grip' ? f.grip ? f.grip[ j ] : 0 : pose2.curl[ i ][ j ], w2 );
					if ( i === 0 ) { // thumb: three small rotations per joint

						const t1 = pose.thumb[ j ], t2 = pose2 ? pose2.thumb[ j ] : t1, W = pose2 ? w2 : 0;
						_eu.set( lerp( t1[ 0 ], t2[ 0 ], W ) * RAD, k * lerp( t1[ 1 ], t2[ 1 ], W ) * RAD, k * lerp( t1[ 2 ], t2[ 2 ], W ) * RAD, 'YXZ' );

					} else {

						const sp = j === 0 ? ( pose2 ? lerp( pose.spread, pose2.spread, w2 ) : pose.spread ) * ( 2 - i + 0.5 ) : 0;
						_eu.set( 0, k * sp * RAD, - k * z * RAD, 'YXZ' );

					}

					b.w.multiplyQuaternions( b.parent.w, _q.setFromEuler( _eu ) );

				}

			} );

		}

		// things in the left hand
		if ( this.bag ) {

			this.bag.visible = bagW > 0.02;
			if ( this.bag.visible ) {

				const hd = B.handL, p = _a.set( 0.070, - 0.026, 0.002 ).applyQuaternion( hd.w ).add( hd.p ), o = this._bagP || ( this._bagP = p.clone() );
				if ( h > 0 ) {

					const vx = clamp( ( p.x - o.x ) / h, - 3, 3 ), vz = clamp( ( p.z - o.z ) / h, - 3, 3 ); const S = this._bagV || ( this._bagV = { x: 0, z: 0 } );
					const ax = clamp( ( vx - S.x ) / h, - 20, 20 ), az = clamp( ( vz - S.z ) / h, - 20, 20 ); S.x += ( vx - S.x ) * ease( 40, h ); S.z += ( vz - S.z ) * ease( 40, h );
					const X = this._bagX, Z = this._bagZ; X.step( clamp( az * 0.05 + st.a * 0.05 + st.v * 0.05, - 0.8, 0.8 ), h ); Z.step( clamp( - ax * 0.05 - st.w * st.v * 0.03, - 0.6, 0.6 ), h );
					// it leans against skirt and leg, it never passes through them
					const side = this._bagSide( p, X.x ); this._bagS += ( side - this._bagS ) * ease( side > this._bagS ? 60 : 9, h );
					if ( Z.x < this._bagS ) { Z.x = this._bagS; Z.v = Math.max( 0, - 0.25 * Z.v ); }

				}

				// ahead and back, left and right as she sees it; the bag's own turn comes first
				o.copy( p ); this.bag.position.copy( p ); this.bag.quaternion.multiplyQuaternions( euler( _q, this._bagX.x, 0, this._bagZ.x ), axis( _r, 0, 1, 0, 1.35 ) ); this.bag.scale.setScalar( Math.max( 0.02, smooth( 0, 1, bagW ) ) );

			}

		}

		if ( this._shift ) this._shiftBag( this._shift );
		const phone = this.phone, glow = this.shared.uScreen.value;
		glow.w = 0;
		if ( phone ) phone.visible = O.phone > 0.12;
		if ( phone?.visible ) {

			const hd = B[ 'hand' + O.phoneHand ], k = O.phoneHand === 'L' ? 1 : - 1;
			phone.position.set( k * 0.092, - 0.024, 0.010 ).applyQuaternion( hd.w ).add( hd.p );
			_m.makeBasis( _a.set( 0, 0, - k ), _b.set( k, 0, 0 ), _c.set( 0, - 1, 0 ) ); // long side along the fingers, screen out of the palm
			phone.quaternion.copy( hd.w ).multiply( _q.setFromRotationMatrix( _m ) ); phone.scale.setScalar( smooth( 0.12, 0.4, O.phone ) );
			// what the screen sends out, in world space
			axis( _s, 0, 1, 0, this.root.rotation.y );
			const out = this.shared.uScreenDir.value.set( 0, 0, 1 ).applyQuaternion( phone.quaternion ).applyQuaternion( _s );
			_a.copy( phone.position ).applyQuaternion( _s ).multiplyScalar( this.size ).add( this.root.position ).addScaledVector( out, 0.012 );
			glow.set( _a.x, _a.y, _a.z, 0.016 * smooth( 0.5, 1, O.phone ) );

		}

	}

	/** umbrella: grip point and orientation come first, the hand follows */
	/** how far the bag has to lean outwards ( angle ) to stay clear of the skirt, as it was in the last step, and of the left leg; p: her fist, swing: how far the bag hangs back */
	_bagSide( p, swing ) {

		const r = this._root, B = this.B, S = this.skirt, back = Math.tan( swing ); let most = - 0.6;
		const meet = ( x, y, z ) => { const t = p.y - y; if ( t > 0.07 && t < 0.42 && Math.abs( z - p.z + t * back ) < 0.15 ) most = Math.max( most, ( x + 0.068 - p.x ) / Math.max( 0.14, t ) ); };
		// the cloth gives way, too: 3.5 cm
		if ( S ) for ( let c = 0, J = S.J + 1; c < S.C; c ++ ) for ( let j = 1; j < J; j ++ ) { const i = ( c * J + j ) * 3, X = S.x[ i ], Z = S.x[ i + 2 ]; meet( X * r.cy - Z * r.sy - 0.035, S.x[ i + 1 ], X * r.sy + Z * r.cy ); }
		for ( const [ a, b, q ] of [ [ B.upperLegL.p, B.lowerLegL.p, 0.075 ], [ B.lowerLegL.p, B.footL.p, 0.05 ] ] ) for ( let i = 1; i < 6; i ++ ) meet( lerp( a.x, b.x, i / 6 ) + q, lerp( a.y, b.y, i / 6 ), lerp( a.z, b.z, i / 6 ) );
		return Math.atan( Math.min( 0.9, most ) );

	}

	/** the left hand on the way to the ground with the bag, or down to fetch it */
	_shiftHand( h, D, hang, blend ) {

		D.t += h; const t = D.t, up = D.lift, g = ( D.g || ( D.g = V() ) ), p = _a; this._toLocal( D.at.x, D.at.z, g ); g.y = D.at.y - this._root.y + BAG;
		const s = up ? 1 - smooth( 0.14, 0.60, t ) : smooth( 0.04, 0.52, t ), w = up ? smooth( 0, 0.14, t ) * ( 1 - smooth( 0.45, 0.75, t ) ) : smooth( 0, 0.12, t ) * ( 1 - smooth( 0.64, 0.90, t ) );
		p.lerpVectors( hang, g, s ); p.y = Math.max( p.y, g.y + 0.004 );
		if ( ! up ) p.y += 0.05 * smooth( 0.62, 0.85, t ); // lets go upwards
		if ( w <= 0 ) return;
		const q = handQ( this._bq || ( this._bq = Q() ), 1, _c.set( 0.05, - 1, 0.16 ), _b.set( - 1, 0, 0 ) ), k = this._bw || ( this._bw = V() );
		k.set( 0.070, - 0.026, 0.002 ).applyQuaternion( q ).negate().add( p ); blend( k, q, _e.set( 0.7, - 0.4, - 0.6 ), w );
		if ( w > this.O.hw.L ) { this.O.hand.L = 'hook'; this.O.hw.L = w; }

	}

	/** and the bag itself: in the hand as long as she holds it, then on the ground */
	_shiftBag( D ) {

		const t = D.t, r = this._root, hd = this.B.handL, p = _a.set( 0.070, - 0.026, 0.002 ).applyQuaternion( hd.w ).add( hd.p ), s = D.lift ? 1 - smooth( 0.10, 0.24, t ) : smooth( 0.46, 0.64, t );
		p.lerp( D.g, s ); p.y = Math.max( p.y, D.g.y ); this._bagShape( D.lift ? 1 - smooth( 0.08, 0.26, t ) : smooth( 0.54, 0.78, t ) );
		if ( D.lift ) { this.bag.position.copy( p ); this.bag.quaternion.slerp( euler( _q, 0, D.yaw - r.yaw, 0 ), s ); if ( s > 0.5 ) { this._bagX.set( 0 ); this._bagZ.set( 0 ); } }
		else {

			D.group.quaternion.slerpQuaternions( D.hung, euler( _q, 0, D.yaw, 0 ), smooth( 0, 0.5, t ) );
			_b.set( 0, BAG, 0 ).applyQuaternion( D.group.quaternion ); // the fist stays where it is
			D.group.position.set( r.x + p.x * r.cy + p.z * r.sy - _b.x, r.y + p.y - _b.y, r.z - p.x * r.sy + p.z * r.cy - _b.z );

		}

		if ( t > 0.95 ) this._shift = null;

	}

	_umbrella( h, c ) {

		const { mw, run, idle, lean, mix } = c, B = this.B, uc = B.upperChest, sp = this.sp, st = this.st, O = this.O, up = this.uo;
		this.uo += clamp( this._in.uo - this.uo, - h / 1.05, h / 1.05 );
		const e = smooth( 0, 1, this.uo ), oc = smooth( 0.46, 0.93, this.uo ); this.oc = oc + 0.05 * Math.sin( Math.PI * smooth( 0.80, 1, this.uo ) ) * ( this._in.uo > up ? 1 : 0 );
		const w = this._windNow, r = this._root, wx = w.x * r.cy - w.z * r.sy, wz = w.x * r.sy + w.z * r.cy;
		// open: beside the head, the shaft leaning in over her; into the rain when she runs
		if ( st.kick > 0 ) { sp.uz.v -= st.kick * 0.35 * run; sp.g[ 1 ].v -= st.kick * 0.10 * run; st.kick = 0; }
		const step = Math.sin( 2 * c.P + 0.5 ), roll = Math.sin( c.P ); // the canopy is heavy at the far end of a thin shaft: it nods after every step
		const tx = clamp( lerp( 0.275, 0.235, run ) - wx * 0.022 - c.turn * 0.5 + ( 0.010 * mw + 0.022 * run ) * roll, - 0.12, 0.50 ), tz = clamp( lerp( - 0.075, mix( - 0.05, 0.0, 0.13, 0.21 ), mw ) - wz * 0.020 + clamp( st.a, - 6, 6 ) * - 0.010 + ( 0.016 * mw + 0.062 * run ) * step, - 0.26, 0.42 );
		const give = this._give = clamp( ( this._give || 0 ) + clamp( ( this.give || 0 ) - ( this._give || 0 ), - h / 0.8, h / 0.8 ), 0, 1 ), G1 = smooth( 0, 1, give );
		sp.ux.step( lerp( tx, 0.04, G1 ), h ); sp.uz.step( lerp( tz, 0.50, G1 ), h );
		const S = this._US || ( this._US = Q() ); S.slerpQuaternions( ID, uc.w, 0.55 );
		_a.set( lerp( - 0.262, - 0.250, run ), lerp( 0.012, 0.030, run ) + 0.02 * O.crouch - ( 0.006 * mw + 0.018 * run ) * step, lerp( 0.150, 0.172, run ) ).applyQuaternion( S ).add( uc.p ); // the fist beside the shoulder: seen from behind as well
		_a.x += 0.075 * G1; _a.y += 0.015 * G1; _a.z += 0.125 * G1;
		// closed: it hangs beside her right leg, the thumb towards the crook, the shaft leaning out and back; in the crouch
		// the same grip lays it back beside her
		const kt = O.crouch > 0.02 ? 1 : 0; this._lie = this._gripReset ? kt : clamp( ( this._lie || 0 ) + clamp( kt - ( this._lie || 0 ), - h / 0.70, h / 0.55 ), 0, 1 );
		const lie = smooth( 0, 1, this._lie ), swing = mw * Math.cos( c.P - 0.3 );
		_b.set( - 0.282 - 0.016 * mw - 0.056 * lie, B.hips.p.y - 0.046 - 0.014 * lie, lerp( 0.105 + 0.045 * swing, 0.075, lie ) );
		_c.set( - 0.235 - 0.05 * lie, B.hips.p.y + 0.165, 0.36 ); // on the way it points ahead
		for ( let i = 0; i < 3; i ++ ) { const k = 'xyz'[ i ], v = ( 1 - e ) * ( 1 - e ) * _b[ k ] + 2 * e * ( 1 - e ) * _c[ k ] + e * e * _a[ k ]; if ( this._gripReset ) sp.g[ i ].set( v ); this.grip[ k ] = sp.g[ i ].step( v, h ); }
		if ( this._gripReset ) { sp.ux.set( tx ); sp.uz.set( tz ); } this._gripReset = false;
		// orientation: shaft (Y) and the opening of the crook (Z)
		const basis = ( q, y, z ) => { y.normalize(); z.addScaledVector( y, - z.dot( y ) ).normalize(); _d.crossVectors( y, z ); return q.setFromRotationMatrix( _m.makeBasis( _d, y, z ) ); };
		basis( _r, _a.set( sp.ux.x, 1, sp.uz.x ), _b.set( 0.42, 0, 1 ) );
		// closed, its angle follows from the height of the fist: the tip stays 3 to 6 cm above the ground
		const low = 0.045 + 0.007 * mw * Math.sin( 2 * c.P ) + 0.007 * run, T = Math.acos( clamp( ( this.grip.y - low ) / UMB.tip, 0.05, 0.985 ) ), az = lerp( 0.52 - 0.16 * swing, 0.16, lie );
		const shaft = ( this._shaft || ( this._shaft = V() ) ).set( - Math.sin( T ) * Math.sin( az ), - Math.cos( T ), - Math.sin( T ) * Math.cos( az ) );
		basis( _s, _a.copy( shaft ), _b.set( - 1, 0, - 0.40 ) );
		// opening: up in front of her
		const mid = this._um || ( this._um = [ Q(), Q() ] ), s = this.umbrella.group; basis( mid[ 0 ], _a.set( - 0.30, - 0.10, 1 ), _b.set( - 1, 0.3, 0 ) );
		mid[ 1 ].slerpQuaternions( mid[ 0 ], _r, e ); mid[ 0 ].slerpQuaternions( _s, mid[ 0 ], e ); this.uq.slerpQuaternions( mid[ 0 ], mid[ 1 ], e );
		s.quaternion.copy( this.uq ); s.position.copy( this.grip );
		const tip = _b.set( 0, UMB.tip, 0 ).applyQuaternion( this.uq ).add( s.position ); if ( tip.y < 0.03 ) { s.position.y += 0.03 - tip.y; this.grip.y += 0.03 - tip.y; }
		s.updateMatrix(); this.umbrella.setOpen( clamp( this.oc, 0, 1.03 ) );
		// the hand: closed, across the shaft with the wrist on the side of the elbow; open, the thumb towards the canopy
		const hq = this._handQ || ( this._handQ = Q() ), G = HANDS.grip;
		_a.copy( B.upperArmR.p ).sub( this.grip ); _a.z -= 0.16; _a.normalize().addScaledVector( shaft, - _a.dot( shaft ) ).normalize(); _c.copy( shaft ).negate();
		_a.addScaledVector( _c, 0.27 ).normalize(); _c.addScaledVector( _a, - _c.dot( _a ) ).normalize(); _b.crossVectors( _c, _a ); // the grip lies a little oblique in the palm
		hq.setFromRotationMatrix( _m.makeBasis( _a, _b, _c ) );
		hq.slerp( _r.copy( this.uq ).multiply( _q.setFromRotationMatrix( _m.makeBasis( _a.set( 0, 0, - 1 ), _b.set( - 1, 0, 0 ), _c.set( 0, 1, 0 ) ) ) ), smooth( 0.05, 0.55, this.uo ) );
		( this._wrist || ( this._wrist = V() ) ).set( - G.x, G.y, G.z ).applyQuaternion( hq ).negate().add( this.grip );

	}

	// ---- eyes and head -----------------------------------------------------------------------------------------

	_gaze( h, cYaw, cPitch, idle, run ) {

		const L = this.look, B = this.B, r = this._root, O = this.O; let yaw = 0, pitch = 0, w = 0;
		if ( ! h ) return;
		if ( L.target || O.lookW > 0.01 ) {

			const p = _a.copy( B.head.p ); p.y += 0.075; const t = _b;
			if ( L.target ) { this._toLocal( L.target.x, L.target.z, t ); t.y = ( L.target.y - r.y ) / this.size; if ( O.lookW > 0.01 ) t.lerp( O.look, O.lookW ); } else t.copy( O.look );
			t.sub( p ); yaw = Math.atan2( t.x, t.z ); pitch = Math.atan2( - t.y, Math.hypot( t.x, t.z ) ); w = L.target ? 1 : O.lookW;
			if ( Math.abs( yaw ) > 1.9 ) w *= 0.25; // behind her: only a hint

		}

		// her own glances: around, up into the rain, down to the path
		L.gNext -= h;
		if ( L.gNext < 0 && this.clerk ) glance( L, this.rnd ); else if ( L.gNext < 0 ) {

			const q = this.rnd(), a = this.rnd();
			if ( idle > 0.5 ) { if ( q < 0.22 ) { L.gy = ( a - 0.5 ) * 0.5; L.gp = - 0.40; } else if ( q < 0.62 ) { L.gy = ( a - 0.5 ) * 1.25; L.gp = ( this.rnd() - 0.45 ) * 0.22; } else { L.gy = ( a - 0.5 ) * 0.2; L.gp = 0.05; } L.gNext = 1.8 + 3.6 * this.rnd(); } else { L.gy = ( a - 0.5 ) * 0.26; L.gp = q < 0.3 ? 0.12 : 0.02; L.gNext = 1.3 + 2 * this.rnd(); }

		}

		L.next -= h; if ( L.next < 0 ) { L.sy = ( this.rnd() - 0.5 ) * 0.14; L.sp = ( this.rnd() - 0.5 ) * 0.07; L.next = 0.35 + 1.5 * this.rnd() * this.rnd(); }
		L.w += ( w - L.w ) * ease( 6, h );
		const ty = lerp( L.gy, yaw, w ), tp = lerp( L.gp, pitch, w ), hy = clamp( ty * 0.80, - 1.05, 1.05 ), hp = clamp( tp * 0.72, - 0.50, 0.52 );
		const rate = lerp( 5.0, 7.0, run ); L.yaw += ( hy - L.yaw ) * ease( rate, h ); L.pitch += ( hp - L.pitch ) * ease( rate, h );
		// eyes jump ahead and hand over to the head
		const ey = clamp( ty - L.yaw - this.O.headYaw + L.sy, - 0.36, 0.36 ), ep = clamp( tp - L.pitch - this.O.headPitch * 0.6 + L.sp, - 0.20, 0.20 );
		L.ey += ( ey * 0.55 - L.ey ) * ease( 30, h ); L.ep += ( ep * 0.55 - L.ep ) * ease( 30, h );

	}

	_morph( h ) {

		const f = this.face, O = this.O, inf = this.influence, set = {}, want = { ...f.expr };
		if ( O.expr && ! Object.keys( want ).length ) want[ O.expr ] = O.exprW;
		const calm = 1 - Math.min( 1, Object.values( want ).reduce( ( a, b ) => a + b, 0 ) ), puff = smooth( 0.35, 1, this.st.exert ); // a hint of a smile, parted lips when out of breath
		want.soft = calm * ( 1 - 0.6 * puff ); want.breath = calm * puff * ( 0.75 + 0.25 * Math.sin( this.st.breath + 0.9 ) );
		for ( const k of new Set( [ ...Object.keys( want ), ...Object.keys( f.cur ) ] ) ) { const t = want[ k ] || 0, c = f.cur[ k ] || 0; f.cur[ k ] = c + ( t - c ) * ease( 9, h ); if ( f.cur[ k ] < 0.003 && ! t ) delete f.cur[ k ]; }
		for ( const k in f.cur ) { const e = EXPR[ k ]; if ( e ) for ( const m in e ) set[ m ] = ( set[ m ] || 0 ) + e[ m ] * f.cur[ k ]; }
		// blinking
		f.next -= h; if ( f.next < 0 && f.t < 0 ) { f.t = 0; f.next = this.rnd() < 0.16 ? 0.24 : 1.8 + 3.8 * this.rnd(); }
		let b = 0; if ( f.t >= 0 ) { f.t += h; b = f.t < 0.065 ? smooth( 0, 0.065, f.t ) : 1 - smooth( 0.095, 0.24, f.t ); if ( f.t > 0.24 ) f.t = - 1; }
		const shut = Math.max( set.EYE_Close || 0, set.EYE_Joy || 0 ); set.EYE_Close = Math.max( set.EYE_Close || 0, b * ( 1 - shut ) );
		if ( set.EYE_Surprised ) set.EYE_Surprised *= 1 - b;
		this.morphs.forEach( ( m, i ) => { inf[ i ] = clamp( set[ m ] || 0, 0, 1 ); } );

	}

	// ---- actions -----------------------------------------------------------------------------------------------

	_actions( h ) {

		const O = this.O;
		O.pitch = O.yaw = O.roll = O.hipPitch = O.hipX = O.hipZ = O.drop = O.crouch = O.headPitch = O.headYaw = O.headRoll = O.noSwing = O.lookW = O.phone = O.exprW = 0; O.expr = null;
		O.arm.L.w = O.arm.R.w = 0; O.hw.L = O.hw.R = 0; O.hand.L = O.hand.R = null;
		if ( this.clerk ) folded( this, O );
		for ( const A of this.actions.values() ) {

			const d = A.def; A.t += h;
			if ( ! A.out && d.hold !== Infinity && A.t > d.in + ( A.opts.hold ?? d.hold ) ) { A.out = 1e-6; A.w0 = A.w; }
			if ( A.out ) { A.out += h; A.w = ( A.w0 ?? 1 ) * ( 1 - smooth( 0, d.out, A.out ) ); if ( A.out >= d.out ) { this.actions.delete( A.name ); A.resolve( true ); continue; } } else A.w = Math.max( A.w, smooth( 0, d.in, A.t ) );
			d.pose( this, O, A.w, A );

		}

	}

	// ---- cloth -------------------------------------------------------------------------------------------------

	_cloth( h, x, y, z, yaw, I, T ) {

		const a = this.arr, B = this.B, hs = Math.sin( yaw / 2 ), hc = Math.cos( yaw / 2 ), st = this.st;
		a.yq[ 1 ] = hs; a.yq[ 3 ] = hc; a.yi[ 1 ] = - hs; a.yi[ 3 ] = hc;
		const w = this._windNow; if ( I.wind && ! I.inside ) w.lerp( I.wind, ease( 4, h ) ); else w.multiplyScalar( 1 - ease( 4, h ) );
		_s.set( 0, hs, 0, hc );
		const put = ( o, b ) => { _q.multiplyQuaternions( _s, b.w ); o.q[ 0 ] = _q.x; o.q[ 1 ] = _q.y; o.q[ 2 ] = _q.z; o.q[ 3 ] = _q.w; _a.copy( b.p ).applyQuaternion( _s ); o.p[ 0 ] = _a.x; o.p[ 1 ] = _a.y; o.p[ 2 ] = _a.z; };
		const pt = ( o, p ) => { _a.copy( p ).applyQuaternion( _s ); o[ 0 ] = _a.x; o[ 1 ] = _a.y; o[ 2 ] = _a.z; };
		const C = this.body; if ( this.skirt ) { this.skirt.sit = this.O.crouch; this.shared.uTuck.value = 0.022 * this.O.crouch; } put( C.frames[ 0 ], B.upperChest ); put( C.frames[ 1 ], B.spine ); put( C.head, B.head ); put( a.hip, B.hips );
		SIDES.forEach( ( s, i ) => { pt( C.caps[ i ].a, B[ 'upperArm' + s ].p ); pt( C.caps[ i ].b, B[ 'lowerArm' + s ].p ); pt( C.legs[ i ].a, B[ 'upperLeg' + s ].p ); pt( C.legs[ i ].b, B[ 'lowerLeg' + s ].p ); } );
		pt( C.caps[ 2 ].a, B.neck.p ); pt( C.caps[ 2 ].b, B.head.p );
		if ( this.skirt ) {

			const G = this._press || ( this._press = { p: [ 0, 0, 0 ], d: [ 0, 0, 0 ], n: [ 0, 0, 0 ], f: [ 0, 0, 0 ] } ), b = this._bagW > 0.5 && ! this._shift && this.bag;
			if ( b ) { pt( G.p, b.position ); pt( G.d, _b.set( 0, - 1, 0 ).applyQuaternion( b.quaternion ) ); pt( G.n, _b.set( 0, 0, 1 ).applyQuaternion( b.quaternion ) ); pt( G.f, _b.set( 1, 0, 0 ).applyQuaternion( b.quaternion ) ); }
			this.skirt.bag = b ? G : null;

		}

		if ( this._simReset ) { this._simReset = false; this._simP = V().set( x, y, z ); this._vel.set( 0, 0, 0 ); this._cold = true; this.hair.reset( C, a.yq ); this.skirt?.reset( a.hip, C.legs ); this._ucP = null; }
		if ( h > 0 ) {

			const P = this._simP, V0 = this._vel, vx = clamp( ( x - P.x ) / h, - 9, 9 ), vy = clamp( ( y - P.y ) / h, - 3, 3 ), vz = clamp( ( z - P.z ) / h, - 9, 9 ), s = ease( 45, h );
			if ( this._cold ) { V0.set( vx, vy, vz ); this._cold = false; }
			const lim = ( q, m ) => clamp( q, - m, m ), dx = ( vx - V0.x ) * s, dy = ( vy - V0.y ) * s, dz = ( vz - V0.z ) * s;
			a.acc[ 0 ] = lim( - dx / h, 16 ); a.acc[ 1 ] = lim( - dy / h, 8 ); a.acc[ 2 ] = lim( - dz / h, 16 ); V0.x += dx; V0.y += dy; V0.z += dz; P.set( x, y, z );
			a.wind[ 0 ] = w.x - V0.x; a.wind[ 1 ] = - V0.y * 0.5; a.wind[ 2 ] = w.z - V0.z;
			const m = Math.max( 1, Math.ceil( h / 0.0088 ) );
			this.hair.step( h, m, C, a.yq, a.wind, a.acc, T ); this.skirt?.step( h, m, a.hip, C.legs, a.yq, a.wind, a.acc, T, 0 );
			// loose knit: lags behind the chest
			const uc = B.upperChest.p, S = this.sp.sway, o = this._ucP || ( this._ucP = uc.clone() ), k = 0.010;
			const sx = S[ 0 ].step( clamp( ( o.x - uc.x ) / h * k, - 0.012, 0.012 ), h ), sv = S[ 1 ].step( clamp( ( o.y - uc.y ) / h * k * 1.3, - 0.014, 0.014 ), h ), sz = S[ 2 ].step( clamp( ( o.z - uc.z ) / h * k - st.v * 0.0011, - 0.014, 0.014 ), h );
			o.copy( uc ); this.shared.uSway.value.set( sx, sv, sz ); this.shared.uFlutter.value.x = 0.0009 * smooth( 1.5, 5.6, st.v );

		}

	}

	_write( yaw, wet ) {

		const M = this.M, r = [ 0, 0, 0, 1 ];
		for ( const b of this.list ) { r[ 0 ] = b.w.x; r[ 1 ] = b.w.y; r[ 2 ] = b.w.z; r[ 3 ] = b.w.w; writeBone( M, b.i, r, 0, b.p.x, b.p.y, b.p.z, b.rest.x, b.rest.y, b.rest.z ); }
		this.hair.write( M, this.body, this.arr.yi ); this.skirt?.write( M, this.arr.yi );
		this.skeleton.boneTexture.needsUpdate = true;
		const U = this.shared, u = this.light.uniforms; U.uTime.value = this.time; U.uTimeV.value = this.time; u.uWet.value = wet;
		axis( _s, 0, 1, 0, yaw );
		const H = this.B.head; u.uFaceCenter.value.set( 0, 0.055, - 0.012 ).applyQuaternion( H.w ).add( H.p ).applyQuaternion( _s ).multiplyScalar( this.size ).add( this.root.position );
		u.uFaceDir.value.set( 0, 0, 1 ).applyQuaternion( H.w ).applyQuaternion( _s );

	}

}

/** normals of one material, evened out over the mesh: the shape of the body under the knit */
function calmNormals( g, material, rounds = 26 ) {

	const P = g.attributes.position.array, N = g.attributes.normal.array, M = g.attributes.aMat.array, I = g.index.array, n = M.length;
	const same = new Map(), id = new Int32Array( n ).fill( - 1 ), at = []; // vertices split by a seam count as one
	for ( let i = 0; i < n; i ++ ) {

		if ( Math.round( M[ i ] ) !== material ) continue;
		const key = [ 0, 1, 2 ].map( k => Math.round( P[ i * 3 + k ] * 5000 ) ).join();
		if ( ! same.has( key ) ) { same.set( key, at.length ); at.push( [ 0, 0, 0 ] ); }
		const q = at[ id[ i ] = same.get( key ) ];
		for ( let k = 0; k < 3; k ++ ) q[ k ] += N[ i * 3 + k ] / 127;

	}

	const edges = at.map( () => new Set() );
	for ( let i = 0; i < I.length; i += 3 ) for ( let k = 0; k < 3; k ++ ) { const a = id[ I[ i + k ] ], b = id[ I[ i + ( k + 1 ) % 3 ] ]; if ( a >= 0 && b >= 0 && a !== b ) { edges[ a ].add( b ); edges[ b ].add( a ); } }
	const unit = v => { const l = Math.hypot( ...v ) || 1; return v.map( x => x / l ); };
	let now = at.map( unit );
	for ( let r = 0; r < rounds; r ++ ) now = now.map( ( v, i ) => { const s = [ ...v ]; for ( const j of edges[ i ] ) for ( let k = 0; k < 3; k ++ ) s[ k ] += now[ j ][ k ]; return unit( s ); } );
	const out = new Int8Array( n * 3 );
	for ( let i = 0; i < n; i ++ ) for ( let k = 0; k < 3; k ++ ) out[ i * 3 + k ] = id[ i ] < 0 ? N[ i * 3 + k ] : Math.round( now[ id[ i ] ][ k ] * 127 );
	return out;

}

/** her phone: a rounded slab in a mustard case, two lenses, a lit screen with the clock */
function makePhone( light ) {

	const slab = ( w, h, r, d, bevel ) => {

		const s = new THREE.Shape(), x = w / 2 - bevel, y = h / 2 - bevel;
		s.moveTo( - x + r, - y ); s.lineTo( x - r, - y ); s.absarc( x - r, - y + r, r, - Math.PI / 2, 0 ); s.lineTo( x, y - r ); s.absarc( x - r, y - r, r, 0, Math.PI / 2 );
		s.lineTo( - x + r, y ); s.absarc( - x + r, y - r, r, Math.PI / 2, Math.PI ); s.lineTo( - x, - y + r ); s.absarc( - x + r, - y + r, r, Math.PI, 1.5 * Math.PI );
		return d ? new THREE.ExtrudeGeometry( s, { depth: d - 2 * bevel, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 5 } ).translate( 0, 0, bevel - d / 2 ) : new THREE.ShapeGeometry( s, 5 );

	};

	const parts = [], add = ( g, col ) => {

		const c = new THREE.Color( col ), h = g.index ? g.toNonIndexed() : g, a = new Float32Array( h.attributes.position.count * 3 );
		for ( let i = 0; i < a.length; i += 3 ) c.toArray( a, i );
		parts.push( { p: h.attributes.position.array, n: h.attributes.normal.array, c: a } );

	};

	add( slab( 0.0745, 0.1515, 0.0105, 0.0095, 0.0016 ), 0xc99a45 ); // the case
	add( slab( 0.0290, 0.0290, 0.0070, 0.0024, 0.0008 ).translate( 0.0185, 0.0555, - 0.0056 ), 0x2c2f38 );
	for ( const [ x, y ] of [ [ 0.0125, 0.0615 ], [ 0.0245, 0.0495 ] ] ) add( new THREE.CylinderGeometry( 0.0056, 0.0056, 0.0012, 16 ).rotateX( Math.PI / 2 ).translate( x, y, - 0.0072 ), 0x0c0e14 );
	add( slab( 0.0705, 0.1475, 0.0085, 0.0012, 0.0004 ).translate( 0, 0, 0.0044 ), 0x101218 ); // the glass and its black edge
	const join = k => { const out = new Float32Array( parts.reduce( ( s, q ) => s + q[ k ].length, 0 ) ); let o = 0; for ( const q of parts ) { out.set( q[ k ], o ); o += q[ k ].length; } return new THREE.BufferAttribute( out, 3 ); };
	const geo = new THREE.BufferGeometry(); geo.setAttribute( 'position', join( 'p' ) ); geo.setAttribute( 'normal', join( 'n' ) ); geo.setAttribute( 'color', join( 'c' ) ); geo.setAttribute( 'uv', new THREE.BufferAttribute( new Float32Array( geo.attributes.position.count * 2 ), 2 ) );
	const group = new THREE.Group();
	group.add( new THREE.Mesh( geo, makeToonMaterial( light, { name: 'phone', vertexColors: true, spec: 0.5, specPower: 60, rim: 0.8 } ) ) );

	const c = document.createElement( 'canvas' ), g = c.getContext( '2d' ); c.width = 128; c.height = 268;
	const f = g.createLinearGradient( 0, 0, 0, 268 ); f.addColorStop( 0, '#4d7196' ); f.addColorStop( 1, '#253b58' ); g.fillStyle = f; g.fillRect( 0, 0, 128, 268 );
	g.fillStyle = '#eef6ff'; g.textAlign = 'center'; g.font = '300 34px sans-serif'; g.fillText( '23:41', 64, 62 );
	const bubble = ( x, y, w, h, fill ) => { g.fillStyle = fill; g.beginPath(); if ( g.roundRect ) g.roundRect( x, y, w, h, 8 ); else g.rect( x, y, w, h ); g.fill(); }; // iOS learnt it with 16
	bubble( 9, 92, 84, 24, 'rgba(235,244,255,.86)' ); bubble( 9, 122, 98, 24, 'rgba(235,244,255,.86)' ); bubble( 9, 152, 62, 24, 'rgba(235,244,255,.86)' );
	g.fillStyle = '#31475f'; for ( const [ y, w ] of [ [ 102, 62 ], [ 132, 76 ], [ 162, 42 ] ] ) g.fillRect( 18, y, w, 4 );
	const map = new THREE.CanvasTexture( c ); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
	const face = slab( 0.0665, 0.1435, 0.0070, 0, 0 ).translate( 0, 0, 0.0052 ), uv = face.attributes.uv, q = face.attributes.position;
	for ( let i = 0; i < uv.count; i ++ ) uv.setXY( i, q.getX( i ) / 0.0665 + 0.5, q.getY( i ) / 0.1435 + 0.5 );
	const lit = new THREE.MeshBasicMaterial( { map, fog: false } ); lit.color.setScalar( 1.9 );
	group.add( new THREE.Mesh( face, lit ) );
	group.visible = false;
	return group;

}

const EXPR = {
	soft: { MTH_Fun: 0.20, BRW_Fun: 0.12 },
	breath: { MTH_A: 0.20, MTH_Fun: 0.12, BRW_Sorrow: 0.10 },
	smile: { MTH_Fun: 0.55, BRW_Fun: 0.35, EYE_Joy: 0.10 },
	happy: { EYE_Joy: 1, MTH_Joy: 0.52, BRW_Joy: 0.8 },
	surprised: { EYE_Surprised: 0.75, BRW_Surprised: 1, MTH_O: 0.30 },
	troubled: { BRW_Sorrow: 1, EYE_Sorrow: 0.55, MTH_Sorrow: 0.6 },
	closed: { EYE_Close: 1 }
};
