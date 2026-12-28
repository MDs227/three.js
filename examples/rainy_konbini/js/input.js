import { settings } from './store.js';

// One input for keyboard + mouse, touch and gamepad.
//
//   move    { x: right, y: forward }, length <= 1
//   look    camera turn in radians since the last consumeLook(): add x to the camera yaw and y to the pitch
//           (the pitch of an orbit camera: positive lifts the camera). Sensitivity and invertY are applied.
//   zoom    wheel notches since the last consumeLook(), positive = further away
//
// While ui.blocking the game hears nothing: keys go to the screen (ui.js), the gamepad goes through ui.act().
// 'memo', 'photo' and 'pause' are only reported; the game decides what they open. 'press' is any button of a gamepad.

const DEAD = 0.18;
const RADIUS = 56; // touch stick travel, px
const MOUSE = 0.0045, FINGER = 0.006, STICK = 2.6; // rad per px, rad per s at full tilt

const MOVE = { KeyW: [ 0, 1 ], ArrowUp: [ 0, 1 ], KeyS: [ 0, - 1 ], ArrowDown: [ 0, - 1 ], KeyA: [ - 1, 0 ], ArrowLeft: [ - 1, 0 ], KeyD: [ 1, 0 ], ArrowRight: [ 1, 0 ] };
const PRESS = { KeyE: 'interact', Enter: 'interact', NumpadEnter: 'interact', KeyQ: 'umbrella', KeyP: 'photo', Tab: 'memo', Escape: 'pause' };
const CONFIRM = [ 'KeyE', 'Enter', 'NumpadEnter', 'Space' ];

// standard mapping
const PAD = { A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, BACK: 8, START: 9, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 };
const PAD_GAME = { [ PAD.X ]: 'umbrella', [ PAD.Y ]: 'photo', [ PAD.LB ]: 'memo', [ PAD.BACK ]: 'memo', [ PAD.START ]: 'pause' };
const PAD_UI = { [ PAD.A ]: 'confirm', [ PAD.B ]: 'cancel', [ PAD.START ]: 'start', [ PAD.UP ]: 'up', [ PAD.DOWN ]: 'down', [ PAD.LEFT ]: 'left', [ PAD.RIGHT ]: 'right' };

const dead = ( x, y ) => {

	const m = Math.hypot( x, y );
	if ( m < DEAD ) return [ 0, 0 ];
	const k = Math.min( 1, ( m - DEAD ) / ( 1 - DEAD ) ) / m;
	return [ x * k, y * k ];

};

export class Input {

	constructor( { el, ui } ) {

		this.el = el;
		this.ui = ui;
		this.device = ui.device;
		this.look = { x: 0, y: 0 };
		this.zoom = 0;
		this._enabled = true;
		this._on = {};
		this._keys = new Set();
		this._stick = { id: null, ox: 0, oy: 0, x: 0, y: 0 };
		this._fingers = new Map(); // pointers that turn the camera
		this._pad = { x: 0, y: 0, run: false, buttons: [], nav: null, at: 0, seen: false };
		this._runTouch = false;
		this._runLatch = false;

		this._buildPad();
		this._listen();
		ui.onBlocking = on => on && this._release();
		ui.onSkipped = () => this._emit( 'skip' );
		this._raf = requestAnimationFrame( t => this._poll( t ) );

	}

	on( type, fn ) {

		( this._on[ type ] ||= new Set() ).add( fn );
		return () => this._on[ type ].delete( fn );

	}

	_emit( type, value ) {

		this._on[ type ]?.forEach( fn => fn( value ) );

	}

	get enabled() {

		return this._enabled;

	}

	set enabled( v ) {

		this._enabled = !! v;
		if ( ! v ) this._release();

	}

	get _live() {

		return this._enabled && ! this.ui.blocking;

	}

	get move() {

		if ( ! this._live ) return { x: 0, y: 0 };
		let x = 0, y = 0;
		for ( const code of this._keys ) if ( MOVE[ code ] ) {

			x += MOVE[ code ][ 0 ];
			y += MOVE[ code ][ 1 ];

		}

		x += this._stick.x + this._pad.x;
		y += this._stick.y + this._pad.y;
		const m = Math.max( 1, Math.hypot( x, y ) );
		return { x: x / m, y: y / m };

	}

	get sprint() {

		return this._live && ( this._keys.has( 'ShiftLeft' ) || this._keys.has( 'ShiftRight' ) || this._runTouch || this._runLatch || this._pad.run );

	}

	consumeLook() {

		const out = { x: this.look.x, y: this.look.y, zoom: this.zoom };
		this.look.x = this.look.y = this.zoom = 0;
		return out;

	}

	_setDevice( d ) {

		if ( d === this.device && d === this.ui.device ) return;
		this.device = d;
		this.ui.setDevice( d );
		this._emit( 'device', d );

	}

	// the camera also turns in photo mode, where the panel owns everything else
	get _canLook() {

		return this._enabled && ( ! this.ui.blocking || this.ui.photoMode );

	}

	_turn( dx, dy, k ) {

		const s = k * settings.sens;
		this.look.x -= dx * s;
		this.look.y += dy * s * ( settings.invertY ? - 1 : 1 );

	}

	_release() {

		this._keys.clear();
		this._fingers.clear();
		this._runTouch = this._runLatch = false;
		this._pad.x = this._pad.y = 0;
		this._endStick();
		this.$run?.classList.remove( 'down' );
		this.ui.skipHold( false );
		if ( document.pointerLockElement === this.el ) {

			this._unlocking = true;
			document.exitPointerLock();

		}

	}

	// ------------------------------------------------ keyboard, mouse, touch look

	_listen() {

		const el = this.el;
		el.style.touchAction = 'none';

		addEventListener( 'keydown', e => {

			if ( e.isComposing || e.ctrlKey || e.metaKey || e.altKey ) return;
			this._setDevice( 'kb' );
			if ( e.code === 'Tab' || e.code.startsWith( 'Arrow' ) || e.code === 'Space' ) e.preventDefault();
			if ( this.ui.blocking ) return;

			if ( this.ui.skippable && CONFIRM.includes( e.code ) ) {

				if ( ! e.repeat ) this.ui.skipHold( true );
				return;

			}

			this._keys.add( e.code );
			if ( e.repeat ) return;
			const type = PRESS[ e.code ];
			if ( CONFIRM.includes( e.code ) ) {

				this._emit( 'next' );
				this._emit( 'confirm' );

			}

			if ( e.code === 'Escape' ) this._emit( 'cancel' );
			if ( type && ( this._enabled || type === 'pause' ) ) this._emit( type );

		} );

		addEventListener( 'keyup', e => {

			this._keys.delete( e.code );
			if ( CONFIRM.includes( e.code ) ) this.ui.skipHold( false );

		} );

		addEventListener( 'blur', () => this._release() );
		document.addEventListener( 'visibilitychange', () => document.hidden && this._release() );

		el.addEventListener( 'pointerdown', e => {

			const touch = e.pointerType === 'touch';
			this._setDevice( touch ? 'touch' : 'kb' );
			if ( ! this._canLook ) return;

			try {

				el.setPointerCapture( e.pointerId );

			} catch ( err ) { /* the pointer is already gone */ }

			const s = this._stick;

			if ( touch && s.id === null && this._live && e.clientX < innerWidth * 0.45 ) {

				s.id = e.pointerId;
				s.ox = e.clientX;
				s.oy = e.clientY;
				this.$stick.classList.add( 'on' );
				this.$stick.style.left = s.ox + 'px';
				this.$stick.style.top = s.oy + 'px';

			} else this._fingers.set( e.pointerId, { x: e.clientX, y: e.clientY, from: { x: e.clientX, y: e.clientY }, mouse: ! touch, button: e.button } );

		} );

		el.addEventListener( 'pointermove', e => {

			const s = this._stick;

			if ( e.pointerId === s.id ) {

				let dx = e.clientX - s.ox, dy = e.clientY - s.oy;
				const d = Math.hypot( dx, dy );
				if ( d > RADIUS ) {

					dx *= RADIUS / d;
					dy *= RADIUS / d;

				}

				[ s.x, s.y ] = dead( dx / RADIUS, - dy / RADIUS );
				this.$knob.style.setProperty( '--x', dx + 'px' );
				this.$knob.style.setProperty( '--y', dy + 'px' );
				return;

			}

			const f = this._fingers.get( e.pointerId );
			if ( ! f || document.pointerLockElement === el || ! this._canLook ) return;

			const count = [ ...this._fingers.values() ].filter( v => ! v.mouse ).length;

			if ( ! f.mouse && count === 2 ) { // pinch

				const other = [ ...this._fingers.values() ].find( v => v !== f && ! v.mouse );
				const was = Math.hypot( f.x - other.x, f.y - other.y ), now = Math.hypot( e.clientX - other.x, e.clientY - other.y );
				this.zoom += ( was - now ) / 40;

			} else this._turn( e.clientX - f.x, e.clientY - f.y, f.mouse ? MOUSE : FINGER );

			f.x = e.clientX;
			f.y = e.clientY;

		} );

		const up = e => {

			if ( e.pointerId === this._stick.id ) return this._endStick();
			const f = this._fingers.get( e.pointerId );
			if ( ! f ) return;
			this._fingers.delete( e.pointerId );

			// a click that did not drag asks for the mouse; where that is forbidden, dragging goes on working
			if ( e.type === 'pointerup' && f.mouse && f.button === 0 && this._live && Math.hypot( f.x - f.from.x, f.y - f.from.y ) < 4 && ! document.pointerLockElement ) {

				try {

					el.requestPointerLock?.()?.catch?.( () => {} );

				} catch ( err ) { /* sandboxed */ }

			}

		};

		el.addEventListener( 'pointerup', up );
		el.addEventListener( 'pointercancel', up );
		el.addEventListener( 'lostpointercapture', up );

		document.addEventListener( 'mousemove', e => {

			if ( document.pointerLockElement === el && this._canLook ) this._turn( e.movementX, e.movementY, MOUSE * 0.6 );

		} );
		document.addEventListener( 'pointerlockerror', () => {} );
		document.addEventListener( 'pointerlockchange', () => {

			if ( document.pointerLockElement === el ) return;
			// the browser keeps the Esc that ends a lock for itself, so it means pause here
			if ( ! this._unlocking && this._live && document.hasFocus() ) this._emit( 'pause' );
			this._unlocking = false;

		} );

		el.addEventListener( 'wheel', e => {

			e.preventDefault();
			if ( ! this._canLook ) return;
			const px = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY;
			this.zoom += Math.max( - 1, Math.min( 1, px / 100 ) );

		}, { passive: false } );

		addEventListener( 'pointerup', () => this.ui.skipHold( false ) );

	}

	_endStick() {

		const s = this._stick;
		s.id = null;
		s.x = s.y = 0;
		if ( ! this.$stick ) return;
		this.$stick.classList.remove( 'on' );
		this.$stick.style.left = this.$stick.style.top = '';
		this.$knob.style.removeProperty( '--x' );
		this.$knob.style.removeProperty( '--y' );

	}

	// ------------------------------------------------ touch buttons

	_buildPad() {

		const make = ( tag, cls, parent ) => {

			const e = parent.appendChild( document.createElement( tag ) );
			e.className = cls;
			return e;

		};

		const layer = this.ui.$pad;
		this.$stick = make( 'div', 'stick', layer );
		this.$knob = make( 'i', '', this.$stick );
		const keys = make( 'div', 'pad-keys', layer );

		const key = ( cls, text, down, up ) => {

			const b = make( 'button', 'pad-key ' + cls, keys );
			b.type = 'button';
			b.tabIndex = - 1;
			b.append( this.ui.label( text ) );
			b.addEventListener( 'pointerdown', e => {

				e.preventDefault();
				this._setDevice( 'touch' );
				try {

					b.setPointerCapture( e.pointerId );

				} catch ( err ) { /* the pointer is already gone */ }

				b.classList.add( 'down' );
				if ( this._live ) down( e );

			} );
			const end = e => {

				if ( ! this._runLatch || cls !== 'run' ) b.classList.remove( 'down' );
				up?.( e );

			};

			b.addEventListener( 'pointerup', end );
			b.addEventListener( 'pointercancel', end );
			return b;

		};

		key( 'umb', 'hint.umbrella', () => this._emit( 'umbrella' ) );
		// hold to run, or tap to keep running
		let since = 0, was = false;
		this.$run = key( 'run', 'hint.run', e => {

			since = e.timeStamp;
			was = this._runLatch;
			this._runLatch = false;
			this._runTouch = true;

		}, e => {

			if ( ! this._runTouch ) return;
			this._runTouch = false;
			this._runLatch = e.type === 'pointerup' && ! was && e.timeStamp - since < 260;
			this.$run.classList.toggle( 'down', this._runLatch );

		} );
		key( 'act', 'hint.act', () => this._emit( 'interact' ) );

		this.ui.$prompt.addEventListener( 'click', () => this._live && this._emit( 'interact' ) );
		this.ui.$pause.addEventListener( 'click', () => ! this.ui.blocking && this._emit( 'pause' ) );

	}

	// ------------------------------------------------ gamepad

	/** The pad that is plugged in. A page in a frame may not be allowed to ask; then it asks this one time only. */
	_gamepad() {

		if ( this._pad.denied ) return null;

		try {

			return [ ...navigator.getGamepads?.() || [] ].find( g => g && g.connected && g.mapping === 'standard' ) || null;

		} catch {

			this._pad.denied = true;
			return null;

		}

	}

	_poll( now ) {

		this._raf = requestAnimationFrame( t => this._poll( t ) );
		const dt = Math.min( 0.05, ( now - ( this._last || now ) ) / 1000 );
		this._last = now;
		const P = this._pad, gp = this._gamepad();

		if ( ! gp ) {

			if ( P.seen ) {

				P.seen = P.run = false;
				P.x = P.y = 0;
				P.buttons = [];

			}

			return;

		}

		const held = gp.buttons.map( b => b.pressed || b.value > 0.5 );
		const [ lx, ly ] = dead( gp.axes[ 0 ] || 0, gp.axes[ 1 ] || 0 );
		const [ rx, ry ] = dead( gp.axes[ 2 ] || 0, gp.axes[ 3 ] || 0 );
		const hit = i => held[ i ] && ! P.buttons[ i ];
		const let_ = i => ! held[ i ] && P.buttons[ i ];
		P.seen = true;
		const pressed = held.some( ( h, i ) => h && ! P.buttons[ i ] );
		if ( pressed || lx || ly || rx || ry ) this._setDevice( 'pad' );
		if ( pressed ) this._emit( 'press' );

		// which way the menus should move: d-pad or left stick, repeating while held
		const nav = held[ PAD.UP ] || ly < - 0.5 ? 'up' : held[ PAD.DOWN ] || ly > 0.5 ? 'down' : held[ PAD.LEFT ] || lx < - 0.5 ? 'left' : held[ PAD.RIGHT ] || lx > 0.5 ? 'right' : null;

		if ( this.ui.blocking ) {

			P.x = P.y = 0;
			P.run = false;
			if ( nav && ( nav !== P.nav || now > P.at ) ) {

				P.at = now + ( nav !== P.nav ? 380 : 120 );
				this.ui.act( nav );

			}

			for ( const i of [ PAD.A, PAD.B, PAD.START ] ) if ( hit( i ) ) this.ui.act( PAD_UI[ i ] );
			if ( hit( PAD.LB ) ) this.ui.act( 'tab', true );
			if ( hit( PAD.RB ) ) this.ui.act( 'tab' );
			if ( this.ui.photoMode ) {

				if ( hit( PAD.Y ) ) this.ui.act( 'cancel' );
				if ( rx || ry ) this._turn( rx * dt, ry * dt, STICK );

			}

		} else {

			P.x = lx;
			P.y = - ly;
			P.run = held[ PAD.RB ] || held[ PAD.RT ];
			if ( this._enabled && ( rx || ry ) ) this._turn( rx * dt, ry * dt, STICK );
			if ( this._enabled && held[ PAD.UP ] !== held[ PAD.DOWN ] ) this.zoom += held[ PAD.DOWN ] ? dt * 8 : - dt * 8;

			// a button that just closed a screen must not act on the world in the same breath
			const fresh = now - this.ui.freedAt > 150;

			if ( this.ui.skippable ) {

				if ( hit( PAD.A ) ) this.ui.skipHold( true );
				if ( let_( PAD.A ) ) this.ui.skipHold( false );

			} else if ( fresh && hit( PAD.A ) ) {

				this._emit( 'next' );
				this._emit( 'confirm' );
				if ( this._enabled ) this._emit( 'interact' );

			}

			if ( fresh && hit( PAD.B ) ) this._emit( 'cancel' );
			for ( const i in PAD_GAME ) if ( fresh && hit( + i ) && ( this._enabled || PAD_GAME[ i ] === 'pause' ) ) this._emit( PAD_GAME[ i ] );

		}

		P.nav = nav;
		P.buttons = held;

	}

}
