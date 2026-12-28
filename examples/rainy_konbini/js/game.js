// The night: what happens, in which order, and what she can do about it.
import * as THREE from 'three';
import { WHO, ITEMS, START_MONEY, PHONE, OBJECTIVES, PLACES, CLERK, CAT, BARKS, LOOK, VENDING, MAGAZINE, ENDINGS, STAMPS, PROMPT } from './script.js';
import { fill } from './i18n.js';
import { settings, progress, addStamp } from './store.js';
import { START, GOAL } from './world.js';
import { SPEED } from './player.js';
import { clamp, damp, ease, lerp, pick, smooth, wrap } from './util.js';

const LIST = [ 'onigiri', 'tea', 'pudding' ];
const PICKUP = { onigiri: 'wrap', tea: 'bottle', pudding: 'cup', catfood: 'can' }, GRIP = { onigiri: 0.045, tea: 0.115, pudding: 0.035, catfood: 'rim' }; // where she holds it: how far above its foot
const V = ( x, y, z ) => new THREE.Vector3( x, y, z );
const _v = V(), _h = V(), _w = V(), _a = V(), _b = V();
// how far a thing reaches to either side ( metres along x and z ): its tag ends on a part that she does not hide
const SPAN = {
	vending_white: [ 0.34, 0 ], vending_red: [ 0.34, 0 ], umbrella_stand: [ 0.14, 0 ], bikes: [ 0.6, 0 ], toilet: [ 0.3, 0 ], tea: [ 0.2, 0 ],
	onigiri: [ 0, 0.2 ], pudding: [ 0, 0.2 ], catfood: [ 0, 0.14 ], coffee: [ 0, 0.14 ], register: [ 0, 0.3 ], hotsnack: [ 0, 0.36 ], oden: [ 0, 0.42 ], atm: [ 0, 0.14 ], copier: [ 0, 0.26 ]
};
const UNDER = new Set( [ 'register', 'coffee', 'hotsnack', 'oden', 'atm' ] ); // the card hangs below these, on the plain front: it hides neither the food nor the clerk
const AWAY = { x: 3.4, z: 23.0 };

export class Game {

	/** parts: { stage, rig, player, ui, input, sound, girl, cat, clerk, taxi, art } */
	constructor( parts ) {

		Object.assign( this, parts );
		this.world = this.stage.world;
		this.mode = 'title'; this.clock = 0; this.waits = []; this.cut = false; this.busy = 0;
		this.time = 0; this.near = null; this.barkLeft = 0; this.slow = 1; this.storm = 20; this.run = 0;
		this.catState = 'loaf'; this.catLook = V( 0, 0, 0 ); this.freeUmbrella = null; this.tin = null;
		this.dof = null; this.wind = V( - 0.6, 0, 0.3 ); this.rested = 0;
		this.reset();

	}

	// ------------------------------------------------------------------ time

	/** seconds of game time; a skipped scene does not wait */
	wait( s ) { return this.cut ? Promise.resolve() : new Promise( done => this.waits.push( { at: this.clock + s, done } ) ); }

	/** call fn( k 0..1 ) over s seconds */
	async over( s, fn ) {

		const t0 = this.clock;
		while ( ! this.cut && this.clock < t0 + s ) { fn( ( this.clock - t0 ) / s ); await this.wait( 0 ); }
		fn( 1 );

	}

	skipScene() { this.cut = true; this.waits.splice( 0 ).forEach( w => w.done() ); }

	/** stops everything a former night still had running */
	_alive( n ) { if ( n !== this.run ) throw new Gone(); }

	reset() {

		const { world, player, girl, stage } = this;
		this.run ++;
		this.waits.splice( 0 ).forEach( w => w.done() );
		this.money = START_MONEY; this.items = new Set(); this.short = false; this.paid = false; this.total = 0; this.change = 0; this.drinks = [];
		this.nikuman = false; this.met = false; this.petted = false; this.fed = false; this.left = false; this.entered = false; this.crossed = false; this.lateSent = false; this.taxiSent = false;
		this.splashes = 0; this.newStamps = []; this.ending = null; this.time = 0; this.busy = 0; this.cut = false; this.said = new Set(); this.goal = null; this.home = false;
		this.catState = 'loaf'; this.dof = null; this.slow = 1;
		for ( const k in world.items ) world.items[ k ].visible = true;
		if ( this.freeUmbrella ) { this.freeUmbrella.removeFromParent(); this.freeUmbrella = null; }
		if ( this.tin ) { this.tin.removeFromParent(); this.tin = null; }
		if ( this.bagOnGround ) { this.bagOnGround.removeFromParent(); this.bagOnGround = null; }
		this.forceOpen = false;
		girl.takeUmbrella?.(); girl.carryBag( false ); girl.setExpression( 'neutral' ); girl.lookAt( null );
		for ( const a of [ 'phone', 'crouch', 'show', 'take' ] ) girl.stop( a );
		girl.hold( null ); girl.shelter( 0 ); girl.umbrella.group.visible = true;
		player.wet = player.wetSum = 0; player.distance = 0; player.umbrella = 1; player.want = true;
		player.place( START.x, START.z, Math.PI );
		stage.rainLevel = 1;
		if ( this.cat ) this.cat.root.visible = true;

	}

	// ------------------------------------------------------------------ words

	bark( text, seconds = 2.8, who = WHO.mio ) { this.ui.subtitle( { who, text } ); this.barkLeft = seconds; }

	once( key, text, seconds, who ) { if ( this.said.has( key ) ) return; this.said.add( key ); this.bark( text, seconds, who ); }

	async say( who, text, choices ) {

		this.busy ++;
		this.barkLeft = 0; this.ui.subtitle( null );
		try { return await this.ui.say( { who, text, choices } ); } finally { this.busy --; }

	}

	stamp( id ) {

		if ( ! addStamp( id ) ) return;
		this.newStamps.push( id );
		const s = STAMPS.find( q => q.id === id );
		this.ui.toast( s.label, { icon: 'stamp' } );
		this.sound.ui( 'stamp' );

	}

	objective( key ) { if ( this.goal === key ) return; this.goal = key; this.ui.objective( OBJECTIVES[ key ] ); }

	memo() {

		const item = ( id, optional ) => ( { id, label: ITEMS[ id ].label, price: ITEMS[ id ].price, done: this.items.has( id ), optional } );
		this.ui.memo( { items: [ ...LIST.map( id => item( id ) ), item( 'catfood', true ) ], money: this.money } );

	}

	get missing() { return LIST.filter( id => ! this.items.has( id ) ); }

	// ------------------------------------------------------------------ title and opening

	title() {

		const { player, girl, ui, sound, rig } = this;
		this.reset();
		this.mode = 'title'; this.reel = 0; this.reelTime = 0;
		ui.letterbox( false ); ui.prompt( null ); ui.marker( null );
		sound.music( 'title', { fade: 2 } );
		girl.lookAt( null );
		player.place( - 6.4, 6.6, 0 );
		this._reel( 0 );
		void rig;

	}

	// The title is one endless moment: she runs towards the light, twelve times slower than life.
	_reel( n ) {

		const p = this.player, calm = settings.reduceMotion;
		this.reel = n % 3; this.reelTime = 0; this.slow = calm ? 0.05 : 0.11;
		// the lettering stands on the left: she runs right of it, towards the light. A tall screen has its own places
		const T = this.rig.portrait, at = ( a, b ) => V( ...a.map( ( v, i ) => lerp( v, b[ i ], T ) ) );
		const R = [
			{ from: [ lerp( 2.3, 1.7, T ), lerp( 20.9, 19.7, T ) ], yaw: Math.PI + 0.12, shift: 0.40, cam: { pos: () => at( [ 4.55 - ( 20.9 - p.z ) * 0.1, 0.72, Math.min( 25.5, p.z + 3.75 ) ], [ p.x + 0.9, 0.95, p.z + 5.1 ] ), look: () => at( [ - 2.2, 1.95, p.z - 12.6 ], [ p.x - 1.2, 1.0, p.z - 12 ] ), fov: 40 - 4 * T } },
			{ from: [ lerp( - 3.5, 0.6, T ), lerp( 9.4, 11.6, T ) ], yaw: Math.PI + lerp( 0.55, 0.2, T ), shift: 0.36, cam: { pos: () => at( [ - 0.75, 0.66, p.z + 3.5 ], [ p.x + 1.1, 0.9, p.z + 4.9 ] ), look: () => at( [ - 6.0, 1.62, p.z - 6 ], [ p.x - 0.6, 1.0, p.z - 12 ] ), fov: 40 } },
			{ from: [ lerp( - 6.6, - 7.0, T ), 7.2 ], yaw: Math.PI / 2 - 0.04, shift: 0.24, cam: { pos: () => at( [ p.x + 0.45, 1.02, 11.7 ], [ p.x, 1.02, p.z + 4.7 ] ), look: () => at( [ p.x + 0.75, 1.3, 4 ], [ p.x, 0.5, p.z - 3.2 ] ), fov: 34 + 2 * T } }
		][ this.reel ];
		this.reelShift = R.shift;
		this._running( ...R.from, R.yaw );
		this.reelLength = calm ? 26 : 14;
		this.reelDir = [ Math.sin( R.yaw ), Math.cos( R.yaw ) ];
		this.rig.shot( { ...R.cam, time: 60, ease: 'linear' } );

	}

	/** she arrives here in full run: when the picture opens her hair and skirt have long been streaming */
	_running( x, z, yaw, seconds = 1.3 ) {

		const { player: p, girl } = this, v = SPEED.run, sx = Math.sin( yaw ), sz = Math.cos( yaw ), n = Math.ceil( seconds / 0.09 ), h = seconds / n;
		p.place( x, z, yaw ); p.umbrella = 1; p.want = true;
		p.vx = sx * v; p.vz = sz * v; p.speed = v; p.jumped = false;
		girl.snap(); girl.root.rotation.y = yaw;
		for ( let i = n; i >= 0; i -- ) {

			girl.root.position.set( x - sx * v * h * i, p.y, z - sz * v * h * i );
			girl.update( h, { speed: v, sprint: false, turnRate: 0, umbrellaOpen: 1, inside: false, time: this.clock, wetness: p.wet, wind: this.wind } );

		}

	}

	async start( { skip = false } = {} ) {

		const { ui, player, girl, sound, rig } = this;
		this.reset();
		const n = this.run;
		progress.runs = ( progress.runs || 0 ) + 1;
		ui.hideTitle();
		this.mode = 'film'; this.busy ++;
		try {

			if ( ! skip ) await this._opening( n );
			this._alive( n );

		} catch ( e ) { if ( e instanceof Gone ) return; throw e; } finally { if ( n === this.run ) this.busy --; }

		this.cut = false;
		ui.letterbox( false ); ui.skip( false );
		girl.stop( 'phone' );
		player.stop();
		player.place( AWAY.x, AWAY.z, Math.PI ); player.want = true; player.umbrella = 1;
		this.dof = null; this.slow = 1;
		if ( skip ) rig.snap( player ); else rig.release( player, 1.4 );
		this.mode = 'play';
		this.objective( 'go' );
		this.memo();
		ui.showMemo(); // she looks at the list as control begins
		ui.controls();
		sound.music( 'street' );
		await ui.fade( 0, skip ? 0 : 500 );

	}

	async _opening( n ) {

		const { ui, player, girl, sound, rig, taxi } = this, W = this.world;
		await ui.fade( 1, 700 ); this._alive( n );
		ui.letterbox( true );
		ui.skip( true, () => this.skipScene() );
		sound.music( 'street', { fade: 3 } );

		// 1. a clear umbrella from above, the shop across the water, a taxi goes by
		player.place( - 1.9, 23.3, Math.PI / 2 );
		rig.shot( { pos: [ 4.15, 2.62, 25.5 ], look: [ 0.1, 1.02, 8 ], fov: 45, to: { pos: [ 4.5, 2.44, 25.5 ], look: [ 0.5, 0.92, 8 ], fov: 43 }, time: 6.4, ease: 'linear' } );
		taxi?.call( 1, { from: 53 } );
		await this.wait( 0.1 );
		ui.fade( 0, 1400 );
		player.walkTo( 2.5, 22.9, { speed: SPEED.walk, yaw: Math.PI, limit: 12 } );
		await this.wait( 5.4 ); this._alive( n );

		// 2. her shoes at the edge of the water
		player.place( 1.9, 23.0, Math.PI / 2 );
		player.walkTo( AWAY.x, AWAY.z, { speed: SPEED.walk * 0.8, yaw: Math.PI, limit: 9 } );
		rig.shot( { pos: [ 3.95, 0.38, 25.0 ], look: [ 2.62, 0.11, 22.75 ], fov: 27, to: { pos: [ 4.30, 0.36, 24.98 ], look: [ 3.30, 0.12, 22.75 ], fov: 26.5 }, time: 3.4, ease: 'inout' } );
		this.dof = { focus: 2.35, strength: 0.55 };
		await this.wait( 2.7 ); this._alive( n );

		// 3. the phone
		player.stop(); player.place( AWAY.x, AWAY.z, Math.PI - 0.35 );
		girl.play( 'phone' );
		sound.phone( true );
		rig.shot( { pos: [ 1.75, 1.42, 21.3 ], look: [ 3.35, 1.34, 23.1 ], fov: 30, to: { pos: [ 1.95, 1.40, 21.35 ], look: [ 3.35, 1.32, 23.1 ], fov: 29 }, time: 14, ease: 'out' } );
		this.dof = { focus: 2.3, strength: 1.4 };
		await this.wait( 1.5 ); this._alive( n );
		sound.phone( false );
		if ( ! this.cut ) { ui.skip( false ); await ui.phone( PHONE.opening ); this._alive( n ); }
		girl.stop( 'phone' );
		void W;

	}

	// ------------------------------------------------------------------ things she can use

	/** what the prompt would say, or null when there is nothing to do here now */
	_offer( id ) {

		if ( id in ITEMS ) {

			if ( this.items.has( id ) || this.paid ) return null;
			return { label: ITEMS[ id ].label, price: ITEMS[ id ].price, ...PROMPT.take };

		}

		if ( id === 'cat' ) return this.left || ! this.cat ? null : PROMPT.cat;
		if ( id === 'umbrella_stand' || id === 'bikes' || LOOK[ id ] ) return PROMPT[ id ];
		return PROMPT[ id ] || null;

	}

	interact() {

		if ( this.mode !== 'play' || this.busy || ! this.near || this.ui.blocking || this.clock < this.rested ) return;
		const id = this.near.id;
		this.ui.prompt( null );
		this._use( id ).catch( e => { if ( ! ( e instanceof Gone ) ) console.error( e ); } );

	}

	async _use( id ) {

		const n = this.run;
		this.busy ++;
		try {

			if ( id in ITEMS ) await this._take( id );
			else if ( id === 'register' ) await this._register();
			else if ( id === 'atm' ) await this._atm();
			else if ( id === 'vending_white' || id === 'vending_red' ) await this._vending( id );
			else if ( id === 'magazine' ) await this._magazine();
			else if ( id === 'cat' ) await this._cat();
			else await this._look( id );

		} finally { if ( n === this.run ) { this.busy = Math.max( 0, this.busy - 1 ); this.rested = this.clock + 0.5; } } // the key that closed the last line must not open it again

	}

	_face( x, z ) { this.player.stop(); this.player.face = Math.atan2( x - this.player.x, z - this.player.z ); }

	async _take( id ) {

		const n = this.run, { girl, world, sound } = this, mesh = world.items[ id ];
		mesh.getWorldPosition( _v );
		const target = _v.clone(); target.y += id === 'tea' ? 0.1 : 0.03;
		this._face( target.x, target.z );
		if ( id === 'tea' ) { world.fridge.want = 1; sound.fridge( true ); await this.wait( 0.55 ); }
		else await this.wait( 0.18 );
		this._alive( n );
		// a copy goes along with her hand; it leaves the scene when the hand has gone down
		const own = mesh.clone(); own.matrixAutoUpdate = true; mesh.getWorldPosition( own.position ); this.stage.scene.add( own );
		mesh.visible = false;
		girl.play( 'take', { target, item: own, grip: GRIP[ id ], upright: + ( id === 'tea' ) } ).then( () => own.removeFromParent() );
		await this.wait( 0.62 ); this._alive( n );
		sound.pickup( PICKUP[ id ] );
		this.items.add( id );
		this.memo();
		this.ui.toast( ITEMS[ id ].label, { icon: 'bag' } );
		await this.wait( 0.72 ); this._alive( n );
		if ( id === 'tea' ) { world.fridge.want = 0; sound.fridge( false ); }
		if ( ! this.missing.length && ! this.paid ) this.objective( this.short && this.money < this._sum() ? 'money' : 'pay' );

	}

	_sum() { let s = 0; for ( const id of this.items ) s += ITEMS[ id ].price; return s; }

	/** she and the clerk, over the counter */
	_counterShot( close = false ) {

		const c = this.world.clerkPosition;
		this.rig.shot( close
			? { pos: [ 3.3, 1.5, c.z - 0.86 ], look: [ c.x, 1.33, c.z + 0.05 ], fov: 30, blend: 0.9, time: 20, to: { pos: [ 3.45, 1.49, c.z - 0.78 ] }, ease: 'out' }
			: { pos: [ 2.4, 1.6, c.z - 1.4 ], look: [ 5.6, 1.2, c.z + 0.12 ], fov: 40, blend: 1.0, time: 20, to: { pos: [ 2.62, 1.57, c.z - 1.28 ] }, ease: 'out' } ); // from the side of the hot snacks: nothing stands between them there
		this.mode = 'film';

	}

	_play( blend = 0.9 ) { this.rig.release( this.player, blend, { yaw: this.player.yaw } ); this.dof = null; this.mode = 'play'; }

	async _register() {

		const n = this.run, { ui, sound, girl, clerk, player } = this, c = this.world.clerkPosition;
		if ( this.paid ) { clerk?.play( 'nod' ); this.bark( CLERK.again, 2.4, WHO.clerk ); return; }
		if ( this.missing.length ) { clerk?.play( 'nod' ); this._face( c.x, c.z ); this.bark( this.items.size ? CLERK.missing : CLERK.browse, 2.8, WHO.clerk ); return; }
		await player.walkTo( 4.33, c.z, { speed: 1.1, yaw: Math.PI / 2, limit: 2.2 } ); this._alive( n );
		girl.lookAt( clerk ? clerk.getHeadPosition( _h ) : null );
		this._counterShot();
		await this.wait( 0.7 ); this._alive( n );
		girl.play( 'offer' );
		const total = this._sum(), lines = [ ...this.items ].map( id => ( { id, label: ITEMS[ id ].label, price: ITEMS[ id ].price } ) );
		for ( let i = 0; i < lines.length; i ++ ) { sound.beep(); clerk?.play( 'tap' ); await this.wait( 0.42 ); this._alive( n ); }
		if ( this.money < total ) {

			this.short = true;
			girl.setExpression( 'troubled', 0.8 );
			await this.say( WHO.clerk, fill( CLERK.short, { total } ) ); this._alive( n );
			girl.setExpression( 'neutral' ); girl.lookAt( null );
			this.objective( 'money' );
			this._play();
			return;

		}

		this._counterShot( true );
		await this.say( WHO.clerk, CLERK.nikuman ); this._alive( n );
		const r = await ui.register( { lines, total, money: this.money, nikuman: { price: ITEMS.nikuman.price }, onPay: async ( { nikuman } ) => {

			const due = total + ( nikuman ? ITEMS.nikuman.price : 0 );
			if ( nikuman ) { this.nikuman = true; this.items.add( 'nikuman' ); }
			this.total = due; this.change = this.money - due; this.money = this.change; this.paid = true;
			sound.cash(); setTimeout( () => sound.printer( 1.6 ), 500 );
			return this.change;

		} } );
		this._alive( n );
		if ( r !== 'paid' ) { girl.lookAt( null ); this._play(); return; }
		this.memo();
		girl.carryBag( true ); sound.paper();
		if ( this.nikuman ) this.stamp( 'nikuman' );
		girl.setExpression( 'smile', 0.8 );
		clerk?.play( 'bow' );
		await this.say( WHO.clerk, CLERK.thanks ); this._alive( n );
		girl.play( 'bow' );
		await this.wait( 0.9 ); this._alive( n );
		girl.setExpression( 'neutral' ); girl.lookAt( null );
		this.objective( 'out' );
		this._play();

	}

	async _atm() {

		const n = this.run, { ui, sound, girl, player } = this, a = this.world.interactables.find( i => i.id === 'atm' ).position;
		await player.walkTo( 6.62, a.z, { speed: 1.1, yaw: Math.PI / 2, limit: 2 } ); this._alive( n );
		girl.play( 'tap', { target: V( 7.18, 1.08, a.z ) } );
		await this.wait( 0.5 ); this._alive( n );
		const got = await ui.atm( { balance: 12480 - ( this.drawn || 0 ), onWithdraw: async amount => {

			sound.atmKeys( 4 );
			await new Promise( r => setTimeout( r, 1500 ) );
			sound.cash();
			this.money += amount; this.drawn = ( this.drawn || 0 ) + amount;

		} } );
		this._alive( n );
		if ( got ) { this.memo(); this.ui.toast( yen( this.money ), { icon: 'coin' } ); }
		if ( ! this.paid && ! this.missing.length && this.money >= this._sum() ) this.objective( 'pay' );

	}

	async _vending( id ) {

		const n = this.run, { ui, sound, girl } = this, p = this.near.position, list = VENDING[ id.slice( 8 ) ];
		this._face( p.x, 0.6 );
		await this.wait( 0.3 ); this._alive( n );
		const got = await ui.vending( { items: list, money: this.money, onBuy: async b => {

			const it = list.find( q => q.id === b );
			this.money -= it.price; this.drinks.push( it );
			sound.coins( 3 ); await new Promise( r => setTimeout( r, 650 ) ); sound.vendingBuy();

		} } );
		this._alive( n );
		if ( ! got ) return;
		this.memo();
		const it = list.find( q => q.id === got );
		// out of the tray; something warm stays in her hand for a while
		const can = this.art.drink( it.look ); can.visible = false; can.position.set( p.x, 0.15, 0.69 ); this.stage.scene.add( can );
		girl.play( 'take', { target: V( p.x, 0.24, 0.71 ), item: can, grip: it.look.startsWith( 'can' ) ? 0.062 : 0.115, upright: 1, hold: it.hot ? 2.7 : 1.7 } ).then( () => can.removeFromParent() );
		await this.wait( 1.5 ); this._alive( n );
		if ( it.hot ) { girl.setExpression( 'smile', 0.9 ); this.bark( BARKS.cocoa ); this.stamp( 'hot' ); this.wait( 3 ).then( () => girl.setExpression( 'neutral' ) ); }
		if ( ! this.paid && ! this.missing.length && this.money < this._sum() ) this.objective( 'money' );

	}

	async _magazine() {

		const n = this.run, { player, rig, girl, ui } = this, x = Math.min( - 0.9, Math.max( - 3.1, player.x ) );
		await player.walkTo( x, - 1.42, { speed: 0.9, yaw: 0, near: 0.05, limit: 1.5 } ); this._alive( n );
		// seen from the street, through the rain on the window
		this.mode = 'film';
		ui.letterbox( true );
		girl.lookAt( V( x, 0.95, - 0.7 ) );
		rig.shot( { pos: [ x + 0.95, 1.50, 1.75 ], look: [ x + 0.08, 1.22, - 1.5 ], fov: 33, to: { pos: [ x + 0.70, 1.46, 1.62 ], fov: 32 }, time: 12, ease: 'out' } );
		this.dof = { focus: 3.2, strength: 0.7 };
		await this.wait( 1.5 ); this._alive( n );
		this.sound.page();
		const covers = await this.art.covers(); this._alive( n );
		await ui.magazine( { covers, title: MAGAZINE.title, text: MAGAZINE.text } ); this._alive( n );
		this.stamp( 'read' );
		girl.lookAt( null );
		ui.letterbox( false );
		this._play( 0 );

	}

	async _look( id ) {

		const n = this.run, p = this.near.position;
		this._face( p.x, p.z );
		if ( id === 'toilet' ) { this.girl.play( 'tap', { target: V( 1.15, 1.25, - 11.78 ) } ); await this.wait( 0.45 ); this._alive( n ); this.sound.knock(); await this.wait( 0.6 ); this._alive( n ); }
		this.bark( LOOK[ id ], 3.4 );
		await this.wait( 0.5 );

	}

	// ------------------------------------------------------------------ the cat

	_catHead( out = _h ) { return this.cat.getHeadPosition( out ); }

	async _cat() {

		const n = this.run, { girl, player, rig, sound, cat, ui } = this, s = this.world.catSpot;
		const first = ! this.met;
		this.met = true;
		ui.marker( null );
		player.want = false;
		await player.walkTo( s.x + 0.12, s.z + 0.72, { speed: 1.0, yaw: Math.PI, near: 0.05, limit: 3 } ); this._alive( n );
		this.mode = 'film';
		ui.letterbox( true );
		this._catShot( 'both', 1.3 );
		await this.wait( 0.4 ); this._alive( n ); // stand still first
		girl.play( 'crouch' );
		this._bagDown( true );
		girl.lookAt( this._catHead().clone() );
		sound.music( 'cat', { fade: 2 } );
		this.catState = 'sit';
		await this.wait( 1.3 ); this._alive( n );
		if ( first ) { this._catShot( 'cat' ); await this.wait( 0.45 ); this._alive( n ); this.bark( CAT.call, 1.7, WHO.cat ); }
		cat.meow(); sound.meow( first ? 'call' : 'short' );
		await this.wait( first ? 1.9 : 0.9 ); this._alive( n );
		if ( first ) this._catShot( 'both' );
		let line = first ? CAT.meet : CAT.again;
		const C = CAT.choices, opt = ( id, o ) => ( { id, label: o.label, hint: o.hint } );
		for ( let open = true; open; ) {

			const bond = this.petted || this.fed, list = [];
			if ( this.items.has( 'catfood' ) && this.paid && ! this.fed ) list.push( opt( 'feed', C.feed ) );
			if ( this.paid && bond ) {

				list.push( opt( 'umbrella', C.umbrella ), opt( 'together', C.together ), opt( 'later', C.later ) );

			} else list.push( opt( 'pet', C.pet ), opt( 'leave', C.leave ) );

			if ( this.paid && bond || this.items.has( 'catfood' ) && this.paid && ! this.fed ) { if ( line ) await this.say( WHO.mio, line ); this._alive( n ); line = this.paid && bond ? CAT.stay : CAT.hungry; }
			const c = await this.say( WHO.mio, line || CAT.again, list ); line = null;
			this._alive( n );
			if ( c === 'pet' ) { await this._pet( n ); if ( ! this.paid ) open = false; }
			else if ( c === 'feed' ) await this._feed( n );
			else if ( c === 'umbrella' ) { await this._giveUmbrella( n ); return; }
			else if ( c === 'together' ) { await this._together( n ); return; }
			else open = false;

		}

		this.catState = 'loaf';
		girl.stop( 'crouch' ); girl.lookAt( null );
		this._bagDown( false );
		this._catShot( 'up', 0.9 );
		await this.wait( 0.75 ); this._alive( n );
		ui.letterbox( false );
		player.want = true;
		sound.music( this.paid ? 'street' : 'street' );
		if ( this.paid ) this.objective( 'home' );
		this._play( 1.1 );

	}

	/** the cameras of this scene, relative to the cat's place: both from the side along the shop window, the cat alone, her hand on its head */
	_catShot( name, blend = 0 ) {

		const s = this.world.catSpot, at = ( x, y, z ) => [ s.x + x, y, s.z + z ], tall = this.rig.portrait, wide = 1 - tall;
		if ( name === 'both' ) this.rig.shot( { pos: at( 2.12, 0.80, - 0.02 ), look: at( 0.06, 0.575, 0.76 - 0.34 * tall ), fov: 43, blend, to: { pos: at( 2.03, 0.78, - 0.04 ), fov: 42.5 }, time: 24, ease: 'out' } ); // the left third stays free for the words
		else if ( name === 'her' ) this.rig.shot( { pos: at( 0.78, 0.50, - 0.16 ), look: at( 0.06 + 0.13 * wide, 0.845, 0.74 + 0.105 * wide - 0.12 * tall ), fov: 31, blend, to: { pos: at( 0.74, 0.50, - 0.13 ), fov: 29.5 }, time: 8, ease: 'out' } ); // her face, from where the cat sits; the words have the left
		else if ( name === 'give' ) this.rig.shot( { pos: at( 0.90 + 0.26 * tall, 0.37 + 0.05 * tall, 0.00 ), look: at( 0.03, 0.160, 0.150 - 0.055 * tall ), fov: 34, blend, to: { pos: at( 0.82 + 0.26 * tall, 0.34 + 0.05 * tall, 0.01 ), look: at( 0.035, 0.135, 0.145 - 0.055 * tall ), fov: 33 }, time: 3.2, ease: 'inout' } );
		else if ( name === 'cat' ) this.rig.shot( { pos: at( 0.66, 0.50, 0.62 ), look: at( - 0.01, 0.21, 0.02 ), fov: 30.5, blend, to: { pos: at( 0.62, 0.48, 0.58 ), fov: 29 }, time: 5, ease: 'out' } );
		else if ( name === 'eat' ) this.rig.shot( { pos: at( 0.74, 0.42, 0.50 ), look: at( 0.03, 0.105, 0.09 ), fov: 28, blend, to: { pos: at( 0.71, 0.40, 0.48 ), fov: 27 }, time: 5, ease: 'out' } );
		else if ( name === 'up' ) this.rig.shot( { pos: at( 3.0, 1.18, 0.16 ), look: at( 0.10, 0.92, 0.50 ), fov: 42, blend, time: 6 } ); // she gets up
		else this.rig.shot( { pos: at( 0.64, 0.45, 0.27 ), look: at( 0, 0.298, 0.005 - 0.045 * wide ), fov: 25, blend, to: { pos: at( 0.61, 0.44, 0.26 ), fov: 24 }, time: 6, ease: 'out' } ); // the hand on its head, its face towards us
		this.dof = { focus: { both: 2.15, up: 3.0, cat: 0.92, her: 1.05, give: 0.90, hand: 0.70 }[ name ] || 0.98, strength: 1.15 };

	}

	async _pet( n ) {

		const { girl, cat, sound } = this;
		girl.setExpression( 'smile', 0.9 );
		girl.play( 'pet', { follow: v => cat.getCrownPosition ? cat.getCrownPosition( v ) : this._catHead( v ) } );
		await this.wait( 0.55 ); this._alive( n );
		this.catState = 'petted';
		sound.purr( true );
		await this.wait( 0.35 ); this._alive( n );
		this._catShot( 'hand' );
		await this.wait( 2.2 ); this._alive( n );
		this._catShot( 'both' );
		this.petted = true;
		await this.say( WHO.mio, CAT.petted ); this._alive( n );
		this.stamp( 'pet' );
		this.catState = 'sit';
		sound.purr( false );
		girl.setExpression( 'neutral' );

	}

	async _feed( n ) {

		const { girl, sound, art, stage } = this, s = this.world.catSpot, at = V( s.x + 0.045, 0.0125, s.z + 0.190 );
		// she opens it over her knee
		const tin = this.tin = art.tin( true ); stage.scene.add( tin );
		girl.hold( tin ); girl.play( 'show' );
		await this.wait( 0.5 ); this._alive( n );
		sound.canOpen();
		await this.wait( 1.0 ); this._alive( n );
		// close to the ground: her hand puts it down in front of the cat
		this._catShot( 'give' );
		girl.play( 'reach', { target: V( at.x, 0.066, at.z + 0.034 ), hold: 0.42 } ); girl.stop( 'show' );
		await this.wait( 0.72 ); this._alive( n );
		girl.hold( null );
		const from = tin.position.clone();
		await this.over( 0.14, k => tin.position.lerpVectors( from, at, k ) ); this._alive( n );
		this.fed = true;
		await this.wait( 0.45 ); this._alive( n );
		this.catState = 'eat';
		sound.eat( true );
		girl.setExpression( 'smile', 1 );
		await this.wait( 0.9 ); this._alive( n );
		this._catShot( 'eat' );
		await this.wait( 2.0 ); this._alive( n );
		this._catShot( 'her' );
		await this.wait( 0.6 ); this._alive( n );
		await this.say( WHO.mio, CAT.feed ); this._alive( n );
		this._catShot( 'both' );
		await this.wait( 0.5 ); this._alive( n );
		sound.eat( false );
		this.catState = 'sit';
		this.stamp( 'feed' );
		girl.setExpression( 'neutral' );

	}

	async _giveUmbrella( n ) {

		const { girl, player, rig, stage, sound, ui } = this, s = this.world.catSpot, at = ( x, y, z ) => [ s.x + x, y, s.z + z ];
		girl.stop( 'crouch' );
		this._bagDown( false );
		this._catShot( 'up', 0.9 );
		await this.wait( 1.0 ); this._alive( n );
		// a step back, so that there is room for it to open
		player.place( s.x + 0.14, s.z + 1.16, Math.PI );
		rig.shot( { pos: at( 3.10, 1.10, - 0.12 ), look: at( 0.04, 1.04, 0.66 ), fov: 47, to: { pos: at( 2.95, 1.08, - 0.12 ), fov: 46 }, time: 4, ease: 'inout' } );
		this.dof = { focus: 3.2, strength: 0.8 };
		await this.wait( 0.25 ); this._alive( n );
		player.want = true; this.forceOpen = true;
		sound.umbrella( true );
		await this.wait( 1.7 ); this._alive( n );
		// the cat alone in the rain; it comes down over it; only then she is in the picture again, without
		rig.shot( { pos: at( 1.02, 0.35, 0.00 ), look: at( 0.00, 0.255, 0.075 ), fov: 33, to: { pos: at( 1.66, 0.41, - 0.23 ), look: at( 0.05, 0.36, 0.29 - 0.12 * rig.portrait ), fov: 42 }, time: 3.9, ease: 'inout' } );
		this.dof = { focus: 1.0, strength: 1.0 };
		const u = this.freeUmbrella = girl.leaveUmbrella();
		stage.scene.add( u );
		const p0 = u.position.clone(), q0 = u.quaternion.clone(), p1 = V( s.x - 0.19, 0.358, s.z + 0.06 ), q1 = new THREE.Quaternion().setFromEuler( new THREE.Euler( 0.915, - 0.10, 0.16, 'YXZ' ) ); // it rests on its rim and its crook; the shaft passes behind the head, as this camera sees it
		await this.over( 1.7, k => { const e = ease( k ); u.position.lerpVectors( p0, p1, e ); u.position.y += Math.sin( Math.PI * e ) * 0.10; u.quaternion.slerpQuaternions( q0, q1, e ); this.dof.focus = 1.0 + 0.3 * e; } );
		this._alive( n );
		this.forceOpen = false; player.want = false;
		this.left = true; this.ending = 'umbrella';
		await this.over( 1.9, k => { this.dof.focus = 1.3 + 0.4 * ease( k ); } ); this._alive( n );
		// nothing over her own head now
		girl.setExpression( 'smile', 0.7 );
		rig.shot( { pos: at( 1.45, 1.20, 0.02 ), look: at( 0.04, 1.33, 1.14 ), fov: 31, to: { pos: at( 1.38, 1.19, 0.06 ), fov: 30 }, time: 9, ease: 'out' } );
		this.dof = { focus: 1.75, strength: 1.2 };
		await this.wait( 0.5 ); this._alive( n );
		await this.say( WHO.mio, CAT.give ); this._alive( n );
		this.catState = 'loaf';
		this.stamp( 'umbrella' );
		await this.wait( 0.5 ); this._alive( n );
		girl.setExpression( 'neutral' );
		ui.letterbox( false );
		sound.music( 'run', { fade: 1.2 } );
		this.objective( 'run' );
		this._play( 1.3 );

	}

	async _together( n ) {

		const { girl, sound, player, rig } = this, s = this.world.catSpot, at = ( x, y, z ) => [ s.x + x, y, s.z + z ];
		this.ending = 'together'; this.left = true;
		girl.setExpression( 'happy', 0.8 );
		sound.meow( 'short' ); this.cat.meow();
		this.stamp( 'together' );
		await this.wait( 0.9 ); this._alive( n );
		// the cat hears it open, looks up, and there is a roof
		this._catShot( 'cat' );
		girl.umbrella.group.visible = false; // on its way up it would sweep through the picture
		player.want = true; this.forceOpen = true;
		girl.shelter( 1 );
		await this.wait( 0.35 ); this._alive( n );
		sound.umbrella( true );
		await this.wait( 1.45 ); this._alive( n );
		girl.umbrella.group.visible = true;
		rig.shot( { pos: at( 2.08, 0.62, - 0.10 ), look: at( 0.06, 0.775, 0.52 - 0.18 * rig.portrait ), fov: 58, to: { pos: at( 1.98, 0.62, - 0.10 ), fov: 57 }, time: 6, ease: 'out' } );
		this.dof = { focus: 2.0, strength: 0.9 };
		await this.wait( 3.4 ); this._alive( n );
		await this._end( n );

	}

	// ------------------------------------------------------------------ home

	async _end( n ) {

		const { ui, sound, player, girl } = this, id = this.ending || 'plain';
		if ( this.home ) return;
		this.home = true; this.ending = id; this.busy ++;
		ui.prompt( null ); ui.marker( null ); this.barkLeft = 0; ui.subtitle( null );
		sound.music( 'ending', { fade: 2 } );
		const picture = this.art.ending( id );
		await ui.fade( 1, 1300 ); this._alive( n );
		ui.letterbox( false );
		this.mode = 'end';
		girl.stop( 'crouch' ); girl.shelter( 0 );
		this.stamp( 'errand' );
		if ( player.wetSum < 0.08 && id !== 'umbrella' && id !== 'together' ) this.stamp( 'dry' ); // both of those say she got wet
		const best = progress.best || ( progress.best = {} );
		if ( ! best.time || this.time < best.time ) best.time = Math.round( this.time );
		progress.lastEnding = id;
		const image = await picture; this._alive( n );
		await ui.ending( { id, image, title: ENDINGS[ id ].title, text: ENDINGS[ id ].text } ); this._alive( n );
		this._afterglow();
		ui.fade( 0, 900 );
		this.receipt = { ending: id, time: this.time, wet: player.wetSum, distance: player.distance, splashes: this.splashes, items: [ ...this.items ], total: this.total };
		ui.receipt( {
			ending: id, time: this.time, wet: player.wetSum, distance: player.distance, splashes: this.splashes,
			items: [ ...this.items ], total: this.total, change: this.change, newStamps: this.newStamps,
			onRetry: () => this.start( { skip: true } ), onWalk: () => this.walkOn(), onShare: this.onShare ? () => this.onShare( id ) : undefined
		} );

	}

	/** the shopping stands on the ground while she has both hands with the cat */
	_bagDown( down ) {

		const { girl } = this;
		if ( this.bagOnGround ) { this.bagOnGround.removeFromParent(); this.bagOnGround = null; }
		if ( ! this.paid ) return;
		if ( down && girl.dropBag ) this.stage.scene.add( this.bagOnGround = girl.dropBag() );
		else girl.carryBag( true );

	}

	/** the street behind the receipt: quiet, the rain nearly over */
	_afterglow() {

		this.stage.rainLevel = 0.28;
		this.player.place( 30, 24, 0 );
		this.girl.root.visible = false;
		this.dof = null; this.forceOpen = false;
		if ( this.ending === 'together' ) this.cat.root.visible = false;
		this.rig.shot( { pos: [ - 3.75, 0.62, 3.35 ], look: [ - 2.95, 0.86, 0.1 ], fov: 40, to: { pos: [ - 3.85, 0.56, 3.0 ] }, time: 60, ease: 'out' } ); // the cat keeps the left third

	}

	/** no errand, no clock: just the night */
	walkOn() {

		const { ui, girl, player, rig, sound } = this;
		this.home = false; this.free = true; this.mode = 'play'; this.busy = 0;
		girl.root.visible = true;
		if ( this.freeUmbrella ) { this.freeUmbrella.removeFromParent(); this.freeUmbrella = null; }
		girl.takeUmbrella?.();
		player.umbrella = 1; player.want = true;
		player.place( AWAY.x, AWAY.z, Math.PI );
		rig.snap( player );
		this.stage.rainLevel = 0.7;
		this.goal = 'free';
		ui.objective( OBJECTIVES.free, { leave: true } );
		ui.controls();
		sound.music( 'street' );

	}

	// ------------------------------------------------------------------ every frame

	update( dt ) {

		const { ui, input, player, world, girl, rig, stage, sound, cat, taxi, clerk } = this;
		const gdt = dt * ( this.mode === 'title' ? this.slow : 1 );
		this.clock += dt;
		for ( let i = 0; i < this.waits.length; ) if ( this.waits[ i ].at <= this.clock ) this.waits.splice( i, 1 )[ 0 ].done(); else i ++;
		if ( this.mode === 'play' && ! ui.blocking && ! this.free ) this.time += dt;
		world.clock( this.time, this.clock );

		rig.shift = this.mode === 'title' ? lerp( this.height < 560 && this.width > this.height ? 0.42 : 0.05, this.reelShift || 0.4, rig.portrait ) : this.mode === 'play' ? rig.flip * lerp( - 0.11, - 0.03, rig.inside ) * ( 1 - rig.portrait ) : 0; // room for the lettering; indoors she stands left of the middle

		// ---- her
		const wish = { x: 0, z: 0 }, look = input.consumeLook();
		let moving = false;
		if ( this.mode === 'play' && ! this.busy ) {

			const m = input.move, s = Math.sin( rig.yaw ), c = Math.cos( rig.yaw );
			wish.x = s * m.y - c * m.x; wish.z = c * m.y + s * m.x;
			moving = Math.hypot( m.x, m.y ) > 0.05;

		} else if ( this.mode === 'title' ) {

			wish.x = this.reelDir[ 0 ]; wish.z = this.reelDir[ 1 ];

		}

		player.update( gdt, wish, input.sprint, girl.hasUmbrella, stage.rainLevel );
		const inside = player.inside, eave = player.covered && ! inside;
		// under a roof the umbrella folds by itself
		const open = girl.hasUmbrella && ( this.forceOpen || player.want && ! player.covered && ! this._doorway( player ) );
		if ( open !== this._open ) { if ( this._open !== undefined && girl.hasUmbrella && this.mode === 'play' ) sound.umbrella( open ); this._open = open; }
		player.umbrella = damp( player.umbrella, open ? 1 : 0, open ? 5 : 6.5, gdt );
		girl.root.position.set( player.x, player.y, player.z ); girl.root.rotation.y = player.yaw;
		if ( player.jumped ) { player.jumped = false; if ( girl.snap ) girl.snap(); else girl._fresh = true; }
		const { footsteps } = girl.update( gdt, { speed: player.speed, sprint: input.sprint, turnRate: player.turn, umbrellaOpen: player.umbrella, inside, time: this.clock, wetness: player.wet, wind: inside ? null : this.wind } );
		for ( const f of footsteps ) this._step( f, inside, eave );

		// ---- the others
		if ( cat ) {

			const near = this.mode !== 'title' && Math.hypot( player.x - world.catSpot.x, player.z - world.catSpot.z ) < 4.5;
			cat.update( gdt, { time: this.clock, state: near && this.catState === 'loaf' && ! this.left && this.mode === 'play' ? 'sit' : this.catState, lookTarget: near ? girl.getHeadPosition( this.catLook ) : null } );

		}

		if ( clerk ) {

			const d = Math.hypot( player.x - world.clerkPosition.x, player.z - world.clerkPosition.z );
			clerk.lookAt( inside && d < 7 ? girl.getHeadPosition( _w ) : null );
			clerk.update( gdt, { speed: 0, umbrellaOpen: 0, inside: true, time: this.clock } );

		}

		if ( taxi ) {

			taxi.update( gdt, this.clock, { x: player.x, y: player.y, z: player.z }, rig.camera );
			const c = world.taxi, p = taxi.position; // she can lean on it while it waits, it never pushes her
			c.off = ! taxi.active || Math.abs( taxi.v ) > 1.2;
			c.minX = p.x - 2.25; c.maxX = p.x + 2.25; c.minZ = p.z - 0.84; c.maxZ = p.z + 0.84;

		}

		const hud = this.mode === 'play';
		if ( hud !== this._hud ) { this._hud = hud; ui.hud( hud ); }

		// ---- camera
		if ( this.mode === 'play' ) rig.follow( dt, player, look, moving ); else if ( this.mode === 'photo' ) rig.photo( dt, player, look ); else rig.film( dt );
		if ( this.mode === 'title' ) { this.reelTime += dt; if ( this.reelTime > this.reelLength ) this._cutReel(); }

		// ---- story
		if ( this.mode === 'play' ) this._story( dt, inside );
		if ( this.barkLeft > 0 && ( this.barkLeft -= dt ) <= 0 ) ui.subtitle( null );
		this._prompt();
		this._weather( dt );
		ui.wet( player.wet );
		sound.update( dt, { x: rig.camera.position.x, z: rig.camera.position.z, yaw: Math.atan2( rig.look.x - rig.pos.x, rig.look.z - rig.pos.z ) + Math.PI, inside: world.isInside( rig.camera.position.x, rig.camera.position.z ), doorOpen: world.door.open, fridgeOpen: world.fridge.open, underEave: eave, umbrellaOpen: girl.hasUmbrella ? player.umbrella : 0, speed: player.speed, rainLevel: stage.rainLevel } );
		return { dt: gdt, player: { x: player.x, z: player.z }, cover: girl.getUmbrellaCover(), points: girl.getUmbrellaDripPoints( this._tips || ( this._tips = [] ) ) };

	}

	_cutReel() { if ( this._cutting ) return; this._cutting = true; this.ui.fade( 1, 900 ).then( () => { this._cutting = false; if ( this.mode !== 'title' ) return; this._reel( this.reel + 1 ); this.ui.fade( 0, 1100 ); } ); }

	_doorway( p ) { return p.x > 2 && p.x < 5 && p.z < 1.9 && p.z > - 0.4; }

	_step( f, inside, eave ) {

		const { stage, sound, player } = this, run = smooth( 1.6, 4.6, player.speed );
		let surface = inside ? 'floor' : eave ? 'mat' : 'wet';
		if ( surface === 'wet' ) {

			const pud = stage.wet.puddle( f.position.x, f.position.z );
			if ( stage.rainLevel > 0.05 ) stage.splash.burst( f.position.x, player.y, f.position.z, ( 0.16 + 0.62 * run ) * ( 0.55 + 0.45 * pud ) * f.strength, Math.sin( player.yaw ) * player.speed * 0.3, Math.cos( player.yaw ) * player.speed * 0.3 );
			stage.wet.addRipple( f.position.x, f.position.z, 0.08 + 0.2 * pud * f.strength );
			if ( pud > 0.35 && this.mode === 'play' ) {

				surface = 'puddle';
				if ( player.speed > 2.4 ) {

					sound.splash( run );
					this.splashes ++;
					if ( this.splashes === 3 ) this.once( 'puddle', BARKS.puddle );
					if ( this.splashes === 20 ) this.stamp( 'puddle' );
					if ( ! this.girl.hasUmbrella ) player.wet = Math.min( 1, player.wet + 0.004 );

				}

			}

		}

		if ( this.mode !== 'title' && this.girl.root.visible ) sound.footstep( { side: f.side, surface, strength: f.strength, wetness: Math.max( player.wet, inside ? 0.3 : 0.8 ) } );

	}

	_story( dt, inside ) {

		const { player, ui, sound, stage, world, cat } = this;
		if ( this.free ) return;
		// the door
		if ( inside && ! this.wasIn ) { sound.chime(); sound.music( 'shop', { fade: 1.6 } ); if ( ! this.entered ) { this.entered = true; this.objective( 'shop' ); this.clerk?.play( 'nod' ); this.wait( 0.7 ).then( () => { if ( this.mode === 'play' ) this.bark( player.wet > 0.35 ? CLERK.wet : CLERK.welcome, 3.2, WHO.clerk ); } ); } }
		if ( ! inside && this.wasIn ) {

			sound.music( 'street', { fade: 1.6 } );
			if ( this.paid && ! this.left ) { this.objective( this.met ? 'home' : 'cat' ); if ( cat && ! this.met ) this.wait( 0.9 ).then( () => { sound.meow( 'call' ); cat.meow(); this.once( 'call', CAT.call, 2.8, WHO.cat ); } ); }

		}

		this.wasIn = inside;
		const od = world.door.target;
		if ( od !== this._door ) { if ( this._door !== undefined ) sound.doorSlide( od ); this._door = od; }

		// first time at the kerb: a taxi
		if ( ! this.taxiSent && this.taxi && player.z < 22.6 && player.z > 20.5 ) { this.taxiSent = true; this.taxi.call( - 1, { from: 42 } ); }
		if ( ! this.lateSent && this.time > 330 && ! this.paid && ! this.busy ) { this.lateSent = true; sound.phone( true ); this.busy ++; const n = this.run; ui.phone( PHONE.late ).finally( () => { sound.phone( false ); if ( n === this.run ) this.busy = Math.max( 0, this.busy - 1 ); } ); }

		// without umbrella
		if ( ! this.girl.hasUmbrella && this.left ) {

			const k = smooth( 10, 19, player.z );
			stage.rainLevel = Math.min( stage.rainLevel, lerp( 1, 0.34, k ) );
			if ( player.z > 6.5 ) this.once( 'runHome', BARKS.runHome, 3.2 );
			if ( player.z > 17.5 ) this.once( 'easing', BARKS.easing, 3.2 );

		} else if ( ! player.want && ! player.covered && ! this.busy ) this.once( 'cold', BARKS.noUmbrella );

		// home
		const g = GOAL;
		if ( player.x > g.minX - 1.5 && player.x < g.maxX + 1.5 && player.z > g.minZ - 0.6 && ! this.busy ) {

			if ( this.paid && ! this.home ) this._end( this.run ).catch( e => { if ( ! ( e instanceof Gone ) ) console.error( e ); } );

		}

		if ( this.paid && this.goal === 'cat' && player.z > 13 ) this.objective( 'home' );
		void dt;

	}

	/** nearest useful thing in reach, and where on the screen its label goes */
	_prompt() {

		const { ui, player, world, rig } = this;
		let best = null, score = 1e9, offer = null;
		if ( this.mode === 'play' && ! this.busy && ! ui.blocking ) for ( const it of world.interactables ) {

			const dx = it.position.x - player.x, dz = it.position.z - player.z, d = Math.hypot( dx, dz );
			if ( d > it.radius + 0.35 ) continue;
			const o = this._offer( it.id );
			if ( ! o ) continue;
			const a = Math.abs( wrap( Math.atan2( dx, dz ) - player.yaw ) ), s = d + a * 0.35;
			if ( s < score ) { score = s; best = it; offer = o; }

		}

		this.near = best;
		this.rig.aim = best ? best.id === 'cat' ? world.catSpot : best.position : null; this.rig.hand = best && best.hand || 1; this.rig.turn = best && best.turn || 0;
		if ( best ) {

			// the string ends on the thing itself, where she does not hide it; the card stands beside her, never on her back
			const her = this._screen( _v.set( player.x, player.y + 1.0, player.z ) ), c = rig.camera;
			const m = this.height * 0.5 / ( Math.tan( c.fov * Math.PI / 360 ) * Math.max( 0.6, c.position.distanceTo( _v ) ) ); // px per metre where she stands
			const p = this._beside( this._anchor( best ), SPAN[ best.id ], her.x, 0.36 * m ), side = p.x < her.x ? - 1 : 1;
			ui.prompt( { label: offer.label, sub: offer.sub, price: offer.price, act: offer.act, x: p.x, y: p.y, side, edge: her.x + side * ( 0.35 * m + 6 ), under: UNDER.has( best.id ) } );

		} else ui.prompt( null );

		// the way, and the name of what is there
		let to = null, name = null;
		if ( this.mode === 'play' && ! this.busy && settings.hints && ! this.free ) {

			const door = () => { name = PLACES.mart; return _v.set( 3.5, 1.4, 0.4 ); };
			const inShop = ( id, label ) => { if ( ! player.inside ) return door(); name = label; return this._pos( id ); };
			if ( this.goal === 'go' ) to = door();
			else if ( this.goal === 'shop' ) { to = this._itemPos( this.missing ); name = player.inside && this.wanted ? ITEMS[ this.wanted ].label : PLACES.mart; }
			else if ( this.goal === 'money' ) to = inShop( 'atm', PLACES.atm );
			else if ( this.goal === 'pay' ) to = inShop( 'register', PLACES.register );
			else if ( this.goal === 'out' ) { to = _v.set( 3.5, 1.4, 0.2 ); name = PLACES.exit; }
			else if ( this.goal === 'cat' ) { to = _v.copy( world.catSpot ).setY( 0.6 ); name = PLACES.vending; }
			else if ( this.goal === 'home' || this.goal === 'run' ) { to = _v.set( 3.6, 1.2, 24 ); name = PLACES.home; }

		}

		if ( to && ! best ) {

			const p = this._screen( to ), d = Math.hypot( to.x - player.x, to.z - player.z );
			ui.marker( d < 1.6 ? null : { x: p.x, y: p.y, on: p.on, angle: p.angle, dist: d, name } );

		} else ui.marker( null );
		void rig;

	}

	/** a point of a thing on the screen: its middle or, where she stands before it, as far along as it takes to come clear of her */
	_beside( at, span, x, half ) {

		const p = this._screen( at );
		if ( ! span || Math.abs( p.x - x ) >= half ) return p;
		let end = p, k = 0, cost = Infinity;
		for ( const s of [ 1, - 1 ] ) {

			const q = this._screen( _b.set( at.x + s * span[ 0 ], at.y, at.z + s * span[ 1 ] ) ), d = q.x - p.x, side = Math.sign( d ) || 1;
			const need = ( x + side * half - p.x ) / ( d || 1 ), price = need + ( need > 1 ? 1 : 0 ) + ( side < 0 ? 0.25 : 0 ); // rather to her right: she carries little there that matters
			if ( price < cost ) { cost = price; end = q; k = Math.min( 1, need ); }

		}

		p.x = lerp( p.x, end.x, k ); p.y = lerp( p.y, end.y, k );
		return p;

	}

	/** the spot on a thing that its tag points at */
	_anchor( it ) {

		const id = it.id, mesh = this.world.items[ id ];
		if ( mesh ) { mesh.getWorldPosition( _a ); _a.y += id === 'tea' ? 0.12 : 0.04; return _a; }
		if ( id === 'cat' && this.cat ) { this._catHead( _a ); _a.y += 0.13; return _a; } // above the ears: her face stays free
		if ( id === 'vending_white' || id === 'vending_red' ) return _a.set( it.position.x, 1.25, 0.78 ); // front of the machine
		if ( id === 'register' ) return _a.set( 4.78, 0.955, - 5.08 ); // the edge of the counter, below the coin tray
		if ( id === 'coffee' ) return _a.set( 4.78, 0.955, - 4.46 );
		if ( id === 'hotsnack' ) return _a.set( 4.78, 0.955, - 6.84 );
		if ( id === 'oden' ) return _a.set( 4.78, 0.955, - 8.62 );
		if ( id === 'magazine' ) return _a.set( clamp( this.player.x - 0.5, - 3.1, - 0.9 ), 0.95, it.position.z ); // the rack is long: point beside her, not through her
		if ( id === 'atm' ) return _a.set( 7.22, 1.05, it.position.z + 0.06 ); // its keys
		return it.position;

	}

	_pos( id ) { return _v.copy( this.world.interactables.find( i => i.id === id ).position ).setY( 1.35 ); }

	_itemPos( ids ) {

		let best = null, bd = 1e9;
		if ( ! this.player.inside ) return _v.set( 3.5, 1.4, 0.4 );
		for ( const id of ids ) { const p = this.world.interactables.find( i => i.id === id ).position, d = Math.hypot( p.x - this.player.x, p.z - this.player.z ); if ( d < bd ) { bd = d; best = p; this.wanted = id; } }
		return best ? _v.copy( best ).setY( 1.3 ) : null;

	}

	_screen( p ) {

		const c = this.rig.camera, w = this.width, h = this.height;
		_w.copy( p ).project( c );
		const behind = _h.copy( p ).applyMatrix4( c.matrixWorldInverse ).z > 0;
		const x = behind ? - _w.x : _w.x, y = behind ? - _w.y : _w.y;
		return { x: ( x * 0.5 + 0.5 ) * w, y: ( 0.5 - y * 0.5 ) * h, on: ! behind && Math.abs( x ) < 0.94 && Math.abs( y ) < 0.9, angle: Math.atan2( - y * h, x * w ) };

	}

	_weather( dt ) {

		const t = this.clock;
		this.wind.set( - 0.55 + 0.35 * Math.sin( t * 0.23 ) + 0.2 * Math.sin( t * 0.71 + 1 ), 0, 0.25 + 0.25 * Math.sin( t * 0.31 + 2 ) );
		if ( this.stage.rainLevel < 0.5 || this.mode === 'photo' ) return;
		this.storm -= dt;
		if ( this.storm < 0 ) {

			this.storm = 48 + Math.random() * 50;
			const near = 0.35 + Math.random() * 0.5;
			this.stage.lightning( near );
			if ( ! settings.reduceFlash ) setTimeout( () => this.stage.lightning( near * 0.7 ), 130 );
			this.sound.thunder( 1.2 + ( 1 - near ) * 4, 1 - near );

		}

	}

	toggleUmbrella() {

		if ( this.mode !== 'play' || this.busy || ! this.girl.hasUmbrella ) return;
		this.player.want = ! this.player.want;

	}

}

class Gone extends Error {}

const yen = v => { const s = `¥${ v.toLocaleString( 'en-US' ) }`; return { ja: s, zh: s, en: s }; };

export { LIST, clamp, pick };
