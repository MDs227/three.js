import { settings, setSetting, onSetting, progress } from './store.js';
import { t, tri, entry, langs, phrases, yen } from './i18n.js';
import { ITEMS, STAMPS } from './script.js';

// The whole DOM layer. Everything on screen is something the shop prints or shows.
//
// Input: a screen that needs an answer is pushed on a stack; the top one gets every key (keyboard here, gamepad
// through act(), see input.js). While the stack is not empty `ui.blocking` is true and the game should stand still.
// Text: every label is a .tx element that remembers its source, so the language can change at any moment.

const FONTS = [
	[ 'Tsuki Gothic', '400', 'fonts/gothic-400.woff2' ],
	[ 'Tsuki Gothic', '700', 'fonts/gothic-700.woff2' ],
	[ 'Tsuki Mincho', '700', 'fonts/mincho-700.woff2' ],
	[ 'Tsuki Chinese', '400', 'fonts/tc-400.woff2' ],
	[ 'Tsuki Chinese', '700', 'fonts/tc-700.woff2' ],
	[ 'Tsuki Dot', '400', 'fonts/dot-400.woff2' ],
	[ 'Tsuki Dot TC', '400', 'fonts/dot-tc.woff2' ]
];

const HTML_LANG = { ja: 'ja', zh: 'zh-Hant', en: 'en' };
const FOCUSABLE = 'button:not(:disabled), [role="slider"]';
const KEYS = {
	ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down',
	ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
	Enter: 'confirm', NumpadEnter: 'confirm', KeyE: 'confirm', Space: 'confirm',
	Escape: 'cancel', Tab: 'tab'
};

const wait = ms => new Promise( r => setTimeout( r, ms ) );
const clamp = ( v, a, b ) => Math.min( b, Math.max( a, v ) );
const noop = () => {};

// ---------------------------------------------------------------- dom helpers

/** h( 'div.a.b', { role:'x', onclick:fn }, child, 'text' ) */
function h( spec, props, ...kids ) {

	const [ tag, ...cls ] = spec.split( '.' );
	const e = document.createElement( tag || 'div' );
	if ( cls.length ) e.className = cls.join( ' ' );
	if ( tag === 'button' ) e.type = 'button';

	for ( const k in props ) {

		const v = props[ k ];
		if ( v === undefined || v === null || v === false ) continue;
		if ( k.startsWith( 'on' ) ) e.addEventListener( k.slice( 2 ), v );
		else if ( k === 'svg' ) e.innerHTML = v; // only ever constants of this file
		else e.setAttribute( k, v === true ? '' : v );

	}

	for ( const kid of kids.flat( 2 ) ) if ( kid !== null && kid !== undefined && kid !== false ) e.append( kid );
	return e;

}

/** One language of a text, broken only between phrases. */
function span( text, lang, cls ) {

	const e = h( 'span.' + cls, { lang: HTML_LANG[ lang ] } );

	for ( const row of String( text ).split( '\n' ) ) {

		if ( e.childNodes.length ) e.append( h( 'br' ) );
		phrases( row, lang ).forEach( ( p, i ) => {

			if ( i ) e.append( h( 'wbr' ) );
			e.append( p );

		} );

	}

	return e;

}

/** A label that follows the language setting. src: key of i18n.js, { ja, zh, en }, or a plain string. */
function tx( src, { vars, cls, one = false } = {} ) {

	const e = h( 'span.tx' + ( cls ? '.' + cls : '' ) );
	e._tx = { src, vars, one };
	fill( e );
	return e;

}

function pair( src, vars ) {

	return tri( typeof src === 'string' ? entry( src ) || src : src, vars );

}

function fill( e ) {

	const { src, vars, one } = e._tx;
	const [ a, b ] = pair( src, vars );
	const [ la, lb ] = langs();
	e.replaceChildren( span( a, la, 'p' ) );
	if ( b && ! one ) e.append( span( b, lb, 's' ) );

}

function setText( e, src, vars ) {

	e._tx.src = src;
	e._tx.vars = vars;
	fill( e );

}

const plain = src => pair( src )[ 0 ];
const reflow = e => void e.offsetWidth;

function focusables( root ) {

	return [ ...root.querySelectorAll( FOCUSABLE ) ].filter( e => e.offsetParent !== null || e.getClientRects().length );

}

// ----------------------------------------------------------------

export class UI {

	constructor( { root } = {} ) {

		this.root = root || document.getElementById( 'ui' ) || document.body.appendChild( h( 'div', { id: 'ui' } ) );
		this.sound = noop; // the game assigns: tick open close type stamp print phone error
		this.onBlocking = noop; // input.js listens: a screen took or released the input
		this.freedAt = 0;
		this.device = 'kb';
		this._stack = [];
		this._say = { count: 0, tail: Promise.resolve() };
		this._open = {}; // name → promise of the screen that is up

		document.documentElement.dataset.ui = 'on'; // the boot script in index.html stands down
		this._build();
		this._applyLang();
		this._applyMotion();
		this.setDevice( matchMedia( '(pointer: coarse)' ).matches ? 'touch' : 'kb' );

		onSetting( key => {

			if ( key === 'lang' ) this._applyLang();
			if ( key === 'reduceMotion' ) this._applyMotion();

		} );
		matchMedia( '(prefers-reduced-motion: reduce)' ).addEventListener?.( 'change', () => this._applyMotion() );
		addEventListener( 'keydown', e => this._onKey( e ), true );
		this.root.addEventListener( 'pointermove', e => this._onHover( e ) );
		this.root.addEventListener( 'contextmenu', e => e.preventDefault() );
		this.fonts = this._loadFonts();

	}

	// ------------------------------------------------ foundations

	_build() {

		const r = this.root;
		const layer = ( name, ...kids ) => {

			const e = h( 'div.layer.' + name, null, ...kids );
			r.append( e );
			return e;

		};

		// painter's order: world → bars → hints → hud → fade → speech → screens → toast → fail
		this.$title = r.querySelector( '.title' ) || h( 'section.title.boot', null, h( 'h1.logo', { 'aria-label': '雨夜のコンビニ' } ), h( 'div.ti-side' ) );
		this.$fail = r.querySelector( '.fail' ) || h( 'section.fail', { hidden: true }, h( 'div.sheet' ) );
		this.$bars = layer( 'bars', h( 'i' ), h( 'i' ) );
		this.$hints = layer( 'hints' );
		this.$hud = layer( 'hud' );
		this.$pad = layer( 'pad' );
		this.$fade = layer( 'fade' );
		this.$speech = layer( 'speech' );
		r.append( this.$title );
		this.$screens = layer( 'screens' );
		this.$toasts = layer( 'toasts' );
		r.append( this.$fail );
		this.$live = r.appendChild( h( 'div.sr', { 'aria-live': 'polite' } ) );

		this._buildHud();

	}

	_loadFonts() {

		const load = ( async () => {

			const { loadBytes } = await import( './assets.js' );
			await Promise.all( FONTS.map( async ( [ family, weight, file ] ) => {

				try {

					const face = new FontFace( family, await loadBytes( file ), { weight } );
					document.fonts.add( await face.load() );

				} catch ( e ) { /* the system fonts behind it in the CSS stack take over */ }

			} ) );

		} )().catch( noop );

		return Promise.race( [ load, wait( 3500 ) ] );

	}

	_applyLang() {

		const [ a ] = langs();
		this.root.lang = HTML_LANG[ a ];
		this.root.dataset.lang = settings.lang;
		for ( const e of this.root.querySelectorAll( '.tx' ) ) if ( e._tx ) fill( e );
		this._onLang?.forEach( fn => fn() );

	}

	/** Run fn now and again whenever the language changes, for as long as el is in the page. */
	_live( el, fn ) {

		this._onLang ||= new Set();
		const run = () => el.isConnected ? fn() : this._onLang.delete( run );
		this._onLang.add( run );
		fn();

	}

	_applyMotion() {

		this.still = settings.reduceMotion || matchMedia( '(prefers-reduced-motion: reduce)' ).matches;
		this.root.toggleAttribute( 'data-still', this.still );

	}

	setDevice( device ) {

		if ( ! [ 'kb', 'touch', 'pad' ].includes( device ) ) return;
		this.device = device;
		this.root.dataset.device = device;

	}

	_snd( name ) {

		try {

			this.sound( name );

		} catch ( e ) { /* a missing sound must never stop a screen */ }

	}

	get blocking() {

		return this._stack.length > 0 || this._say.count > 0;

	}

	_sync() {

		const now = this.blocking;
		if ( now === this._wasBlocking ) return;
		this._wasBlocking = now;
		if ( ! now ) this.freedAt = performance.now();
		this.root.toggleAttribute( 'data-blocking', now );
		this.onBlocking( now );

	}

	// ------------------------------------------------ stack of screens

	/** Put a screen on top. { onCancel, onConfirm, onAct( action ) → handled, first: element to focus } */
	_push( el, opts = {} ) {

		const layer = { el, back: document.activeElement, ...opts };
		if ( ! el.isConnected ) this.$screens.append( el );
		reflow( el );
		el.classList.add( 'in' );
		this._stack.push( layer );
		this._sync();
		const first = opts.first || el.querySelector( '[data-first]' );
		if ( first ) this._focus( first );
		else if ( document.activeElement && document.activeElement !== document.body ) document.activeElement.blur();
		return layer;

	}

	/** Take a screen off, wherever it is in the stack. */
	_pop( layer, { keep = false, ms = 320 } = {} ) {

		const i = this._stack.indexOf( layer );
		if ( i < 0 ) return;
		const top = i === this._stack.length - 1;
		this._stack.splice( i, 1 );
		layer.el.classList.remove( 'in' );
		layer.el.classList.add( 'out' );
		setTimeout( () => {

			layer.el.classList.remove( 'out' );
			if ( ! keep && ! layer.el.classList.contains( 'in' ) ) layer.el.remove();

		}, this.still ? 200 : ms );
		if ( top && layer.back && layer.back.isConnected && this._stack.length ) this._focus( layer.back );
		this._sync();

	}

	get _top() {

		return this._stack[ this._stack.length - 1 ];

	}

	/** One screen of a kind at a time: asking again while it is up returns the promise that is already running. */
	_once( name, run ) {

		return this._open[ name ] ||= Promise.resolve( run() ).finally( () => delete this._open[ name ] );

	}

	_focus( el ) {

		el.focus( { preventScroll: true } );
		el.scrollIntoView?.( { block: 'nearest', inline: 'nearest' } );

	}

	_move( root, dir ) {

		const list = focusables( root );
		if ( ! list.length ) return;
		const cur = list.includes( document.activeElement ) ? document.activeElement : null;
		if ( ! cur ) return this._focus( list.find( e => e.hasAttribute( 'data-first' ) ) || list[ 0 ] );

		let next = null;

		if ( dir === 'next' || dir === 'prev' ) {

			next = list[ ( list.indexOf( cur ) + ( dir === 'next' ? 1 : - 1 ) + list.length ) % list.length ];

		} else {

			// nearest in that direction; sideways offset counts double so that columns stay columns
			const c = cur.getBoundingClientRect(), cx = c.left + c.width / 2, cy = c.top + c.height / 2;
			const vertical = dir === 'up' || dir === 'down', sign = dir === 'down' || dir === 'right' ? 1 : - 1;
			let best = Infinity, far = null, farBest = Infinity;

			for ( const e of list ) {

				if ( e === cur ) continue;
				const b = e.getBoundingClientRect(), dx = b.left + b.width / 2 - cx, dy = b.top + b.height / 2 - cy;
				const along = ( vertical ? dy : dx ) * sign, across = Math.abs( vertical ? dx : dy );

				if ( along > 4 && along + across * 2 < best ) {

					best = along + across * 2; next = e;

				}

				// wrap around at the end of a column
				if ( vertical && along < - 4 && along + across * 2 < farBest ) {

					farBest = along + across * 2; far = e;

				}

			}

			next ||= far;

		}

		if ( next && next !== cur ) {

			this._focus( next );
			this._snd( 'tick' );

		}

	}

	/** An abstract button: up down left right confirm cancel tab. Returns true when a screen used it. */
	act( action, back = false ) {

		const top = this._top;
		if ( ! top ) return this._say.count > 0; // between two lines of speech
		if ( top.onAct && top.onAct( action ) ) return true;
		const focus = top.el.contains( document.activeElement ) && document.activeElement.matches( FOCUSABLE ) ? document.activeElement : null;

		if ( action === 'cancel' ) top.onCancel?.();
		else if ( action === 'confirm' ) {

			if ( focus && focus.localName === 'button' ) {

				focus.classList.add( 'hit' );
				setTimeout( () => focus.classList.remove( 'hit' ), 130 );
				focus.click();

			} else top.onConfirm?.();

		} else if ( action === 'tab' ) this._move( top.el, back ? 'prev' : 'next' );
		else if ( focus && focus._step && ( action === 'left' || action === 'right' ) ) focus._step( action === 'right' ? 1 : - 1 );
		else this._move( top.el, action );

		return true;

	}

	_onKey( e ) {

		if ( e.isComposing || e.ctrlKey || e.metaKey || e.altKey ) return;
		const action = KEYS[ e.code ];
		if ( ! action || ! this.blocking ) return;
		this.setDevice( 'kb' );
		e.preventDefault();
		e.stopImmediatePropagation(); // the game must not hear the key that closes a screen
		if ( e.repeat && ( action === 'confirm' || action === 'cancel' ) ) return;
		this.act( action, e.shiftKey );

	}

	// with a mouse the marker follows the pointer, so there is never more than one
	_onHover( e ) {

		if ( e.pointerType !== 'mouse' || ! this._top ) return;
		if ( this.device !== 'kb' ) this.setDevice( 'kb' );
		const b = e.target.closest?.( FOCUSABLE );
		if ( ! b || b === document.activeElement || ! this._top.el.contains( b ) ) return;
		b.focus( { preventScroll: true } );

	}

	/** A text menu. items: [ { text, run, disabled } ] */
	_menu( items, cls = '' ) {

		return h( 'nav.menu' + cls, null, items.filter( Boolean ).map( ( it, i ) =>
			h( 'button', { disabled: it.disabled, 'data-first': i === 0, 'data-id': it.id, onclick: () => it.run() }, tx( it.text, { vars: it.vars } ) ) ) );

	}

	// ------------------------------------------------ title, loading, failure

	_titleParts() {

		if ( this._ti ) return this._ti;
		const side = this.$title.querySelector( '.ti-side' );
		const start = () => {

			if ( ! this._ti.ready ) return;
			this._snd( 'open' );
			this._ti.cb.onStart?.();

		};

		const tag = h( 'p.ti-tag.mincho', null, tx( 'title.tagline' ) );
		const menu = this._menu( [
			{ id: 'start', text: 'menu.start', run: start, disabled: true },
			{ id: 'stamps', text: 'menu.stamps', run: () => this._ti.cb.onStamps ? this._ti.cb.onStamps() : this.stamps() },
			{ id: 'settings', text: 'menu.settings', run: () => this._ti.cb.onSettings ? this._ti.cb.onSettings() : this.settingsPanel() }
		], '.ti-menu' );
		const load = side.querySelector( '.ti-load' ) || h( 'div.ti-load', null, h( 'i' ) );
		const label = load.appendChild( tx( 'load.label' ) );
		side.replaceChildren( tag, menu, load );
		load.setAttribute( 'role', 'progressbar' );
		this._ti = { side, menu, load, label, bar: load.querySelector( 'i' ), start: menu.firstChild, cb: {}, ready: false, p: 0 };
		return this._ti;

	}

	/** 0..1. The line and the title are in index.html, so there is something to look at before any script runs. */
	loading( p, label ) {

		const ti = this._titleParts();
		ti.p = Math.max( ti.p, clamp( Number( p ) || 0, 0, 1 ) );
		ti.bar.style.transform = `scaleX(${ ti.p })`;
		ti.load.setAttribute( 'aria-valuenow', Math.round( ti.p * 100 ) );
		if ( label !== undefined ) setText( ti.label, label || 'load.label' );
		if ( ! ti.shown ) this._waitForFonts();
		if ( ti.shown && ti.follow && ti.p >= 1 ) this._setReady();

	}

	// words appear once their font is there: no flash of another typeface
	_waitForFonts() {

		const ti = this._titleParts();
		if ( ti.waiting ) return;
		ti.waiting = true;
		this.$title.classList.add( 'plain' );
		this.fonts.then( () => this.$title.classList.remove( 'plain' ) );

	}

	_setReady() {

		const ti = this._ti;
		if ( ti.ready ) return;
		ti.ready = true;
		ti.p = 1;
		ti.bar.style.transform = 'none';
		ti.start.disabled = false;
		this.$title.classList.add( 'ready' );
		this.$title.classList.remove( 'boot' );
		if ( this._top && this._top.el === this.$title && this.device !== 'touch' ) this._focus( ti.start );

	}

	/** ready: boolean or promise. Left out, the title becomes ready when loading() reaches 1. Call again to change it. */
	title( { ready, onStart, onSettings, onStamps } = {} ) {

		const ti = this._titleParts();
		Object.assign( ti.cb, { onStart, onSettings, onStamps } );
		this.$title.classList.remove( 'out' );
		this._waitForFonts();
		if ( ! ti.shown ) {

			ti.shown = this._push( this.$title, { first: ti.ready ? ti.start : null } );

		}

		ti.follow = ready === undefined;
		if ( ready && typeof ready.then === 'function' ) ready.then( () => this._setReady(), noop );
		else if ( ready === true || ( ti.follow && ti.p >= 1 ) || ti.ready ) this._setReady();

	}

	hideTitle() {

		const ti = this._titleParts();
		if ( ti.shown ) this._pop( ti.shown, { keep: true } );
		ti.shown = null;
		this.$title.classList.add( 'out' );
		this.$title.classList.remove( 'boot' );

	}

	/** Full-screen notice when the game cannot run. retry: function, or true to reload the page. */
	fail( { title, detail, retry } = {} ) {

		const button = retry ? h( 'button.fail-retry', { onclick: () => {

			if ( typeof retry === 'function' ) return retry();
			try {

				location.reload();

			} catch ( e ) { /* not allowed here */ }

		} }, tx( 'fail.retry' ) ) : null;
		this.$fail.replaceChildren( h( 'div.sheet', { role: 'alert' },
			h( 'p.fail-sign', null, tx( 'fail.sign', { one: true } ) ),
			h( 'h2.fail-title', null, tx( title || 'fail.title' ) ),
			h( 'p.fail-text', null, tx( 'fail.text' ) ),
			detail ? h( 'p.fail-detail', null, typeof detail === 'object' && ! ( detail instanceof Error ) ? tx( detail ) : String( detail.message || detail ) ) : null,
			button ) );
		this.$fail.hidden = false;
		this._snd( 'error' );
		if ( ! this._failed ) this._failed = this._push( this.$fail, { first: button } );
		else if ( button ) this._focus( button );

	}

	// ------------------------------------------------ hud

	_buildHud() {

		this.$pause = h( 'button.hud-pause', { 'aria-label': t( 'hint.pause' ), tabindex: - 1 }, h( 'i' ) );
		this.$obj = h( 'div.obj' );

		// the memo is one slip of paper: closed, only its left margin looks out from the edge of the screen
		const ticks = h( 'span.memo-ticks' );
		const list = h( 'ul' );
		const money = h( 'b.dot.num' );
		const stains = STAINS.map( ( [ x, y, r ] ) => {

			const c = document.createElementNS( 'http://www.w3.org/2000/svg', 'circle' );
			c.setAttribute( 'cx', x ); c.setAttribute( 'cy', y ); c.setAttribute( 'r', r );
			return c;

		} );
		const wet = document.createElementNS( 'http://www.w3.org/2000/svg', 'svg' );
		wet.setAttribute( 'class', 'memo-wet' );
		wet.setAttribute( 'viewBox', '0 0 100 140' );
		wet.setAttribute( 'preserveAspectRatio', 'none' );
		wet.append( ...stains );
		const paper = h( 'div.memo-paper', null,
			h( 'button.memo-tab', { 'aria-expanded': 'false', tabindex: - 1 }, tx( 'hud.memo', { one: true } ), ticks ),
			h( 'div.memo-body', null, h( 'h2', null, tx( 'hud.errand' ) ), list, h( 'p.memo-money', null, tx( 'hud.money' ), money ) ),
			wet );
		this.$memo = h( 'aside.memo', { hidden: true }, paper );
		this._memo = { paper, ticks, list, money, stains, wet: 0, cash: null, items: [], open: false, tab: paper.firstChild };
		this._memo.tab.addEventListener( 'click', () => this.toggleMemo() );

		this.$hud.append( this.$obj, this.$pause, this.$memo );

		this.$prompt = h( 'button.prompt', { tabindex: - 1 } );
		this.$marker = h( 'div.marker', null, h( 'i', { svg: '<svg viewBox="0 0 20 20"><path d="M7 3l7 7-7 7"/></svg>' } ), h( 'b.num' ) );
		this.$hints.append( this.$marker, this.$prompt );
		this.$sub = h( 'div.sub' );
		this.$skip = h( 'button.skip', { tabindex: - 1 }, tx( 'skip.hold' ), h( 'i' ) );
		this.$speech.append( this.$sub, this.$skip );

	}

	hud( on ) {

		on = !! on;
		if ( on === this._hudOn ) return;
		this._hudOn = on;
		this.$hud.classList.toggle( 'in', on );
		this.$hints.classList.toggle( 'in', on );
		this.root.toggleAttribute( 'data-hud', on );
		if ( on && settings.hints && ! this._hinted ) this._controls();

	}

	objective( text ) {

		const key = text ? JSON.stringify( text ) : '';
		if ( key === this._objKey ) return;
		this._objKey = key;
		this.$obj.replaceChildren();
		if ( ! text ) return;
		this.$obj.append( tx( text ) );
		this.$obj.classList.remove( 'on' );
		reflow( this.$obj );
		this.$obj.classList.add( 'on' );

	}

	/** The shopping list. items: [ { id, label, price, done, optional } ]; changes are drawn in ink. null takes it away. */
	memo( data ) {

		const m = this._memo;
		if ( ! data || ! data.items ) {

			this.$memo.hidden = true;
			m.key = null;
			return;

		}

		const key = JSON.stringify( data );
		if ( key === m.key ) return;
		m.key = key;
		this.$memo.hidden = false;
		const before = new Map( m.items.map( it => [ it.id, it ] ) );

		m.list.replaceChildren( ...data.items.map( it => {

			const old = before.get( it.id );
			const li = h( 'li' + ( it.optional ? '.opt' : '' ), null, h( 'span.name', null, tx( it.label ) ), it.price ? h( 'span.dot.num', null, yen( it.price ) ) : null );
			if ( ! old && before.size ) li.classList.add( 'new' );
			if ( it.done ) {

				li.classList.add( 'done' );
				if ( ! old || ! old.done ) li.classList.add( 'fresh' ); // the pen crosses it out now

			}

			return li;

		} ) );

		const must = data.items.filter( it => ! it.optional );
		m.ticks.replaceChildren( ...must.map( it => h( 'i' + ( it.done ? '.done' : '' ) ) ) );
		m.tab.setAttribute( 'aria-label', `${ plain( 'hud.memo' ) } ${ must.filter( it => it.done ).length } / ${ must.length }` );
		m.items = data.items.map( it => ( { ...it } ) );
		this._cash( data.money );
		if ( this._hudOn ) this._openMemo( true, 6000 );
		else this._memoLater = true;

	}

	_cash( to ) {

		const m = this._memo, from = m.cash;
		m.cash = to;
		cancelAnimationFrame( m.raf );
		if ( to === undefined || to === null ) return m.money.replaceChildren();
		if ( from === null || from === undefined || from === to || this.still ) return m.money.replaceChildren( yen( to ) );
		const t0 = performance.now();
		const step = now => {

			const k = clamp( ( now - t0 ) / 600, 0, 1 );
			m.money.replaceChildren( yen( from + ( to - from ) * ( 1 - ( 1 - k ) ** 3 ) ) );
			if ( k < 1 ) m.raf = requestAnimationFrame( step );

		};

		step( t0 );

	}

	_openMemo( open, ms = 0 ) {

		const m = this._memo;
		clearTimeout( m.timer );
		m.open = open;
		this.$memo.classList.toggle( 'open', open );
		m.tab.setAttribute( 'aria-expanded', open );
		if ( open && ms ) m.timer = setTimeout( () => this._openMemo( false ), ms );

	}

	toggleMemo() {

		if ( this.$memo.hidden ) return;
		this._snd( this._memo.open ? 'close' : 'open' );
		this._openMemo( ! this._memo.open, 12000 );

	}

	/** 0..1: rain soaks into the corner of the memo, drop by drop */
	wet( v ) {

		const m = this._memo;
		v = Math.round( clamp( v || 0, 0, 1 ) * 40 ) / 40;
		if ( v === m.wet ) return;
		m.wet = v;
		m.stains.forEach( ( c, i ) => {

			const k = clamp( v * ( m.stains.length + 2 ) - i, 0, 1 );
			c.style.opacity = k;
			c.style.transform = `scale(${ 0.5 + k * 0.5 })`;

		} );
		m.paper.classList.toggle( 'soaked', v > 0.75 );

	}

	/** What the hand can reach. x, y: CSS px of the thing on screen. Called every frame, so it only touches the DOM on change. */
	prompt( p ) {

		const e = this.$prompt, st = this._prompt ||= { key: null, w: 0, hh: 0 };
		if ( ! p ) {

			if ( st.key !== null ) {

				st.key = null;
				e.classList.remove( 'in' );

			}

			return;

		}

		const key = JSON.stringify( [ p.label, p.sub, !! p.disabled, settings.lang ] );

		if ( key !== st.key ) {

			st.key = key;
			e.replaceChildren(
				h( 'span.cap', null, h( 'b.kb', null, 'E' ), h( 'b.pad', null, 'A' ), h( 'b.touch' ) ),
				h( 'span.what', null, tx( p.label ), p.sub ? tx( p.sub, { cls: 'sub2', one: true } ) : null ),
				h( 'i.string' ) );
			e.classList.toggle( 'off', !! p.disabled );
			st.w = e.offsetWidth;
			st.hh = e.offsetHeight;
			e.classList.add( 'in' );

		}

		// hangs on a string above the thing, and never leaves the screen
		const W = innerWidth, H = innerHeight, m = 12, drop = 26;
		const x = Number.isFinite( p.x ) ? p.x : W / 2, y = Number.isFinite( p.y ) ? p.y : H * 0.6;
		const left = Math.round( clamp( x - st.w / 2, m, Math.max( m, W - m - st.w ) ) );
		const top = Math.round( clamp( y - st.hh - drop, m, Math.max( m, H - m - st.hh ) ) );
		const at = clamp( x - left, 6, st.w - 6 ), slack = Math.abs( x - left - at ) > 1 || Math.abs( y - st.hh - drop - top ) > 1;
		const sig = left + ',' + top + ',' + Math.round( at ) + slack;
		if ( sig === st.sig ) return;
		st.sig = sig;
		e.style.transform = `translate3d(${ left }px,${ top }px,0)`;
		e.style.setProperty( '--at', Math.round( at ) + 'px' );
		e.classList.toggle( 'loose', slack );

	}

	/** A hint of direction. on: the target is on screen (dot at x, y). Otherwise a chevron at the edge; angle in radians, 0 = right, clockwise. */
	marker( m ) {

		const e = this.$marker, st = this._marker ||= { sig: '' };
		if ( ! m ) {

			if ( st.sig ) {

				st.sig = '';
				e.classList.remove( 'in' );

			}

			return;

		}

		const W = innerWidth, H = innerHeight, pad = m.on ? 12 : 30;
		const a = Number.isFinite( m.angle ) ? m.angle : 0;
		let { x, y } = m;

		if ( ! Number.isFinite( x ) || ! Number.isFinite( y ) ) {

			const k = Math.min( ( W / 2 - pad ) / Math.abs( Math.cos( a ) || 1e-6 ), ( H / 2 - pad ) / Math.abs( Math.sin( a ) || 1e-6 ) );
			x = W / 2 + Math.cos( a ) * k;
			y = H / 2 + Math.sin( a ) * k;

		}

		x = Math.round( clamp( x, pad, W - pad ) );
		y = Math.round( clamp( y, pad + ( m.on ? 0 : 56 ), H - pad ) );
		const far = Number.isFinite( m.dist ) ? Math.round( m.dist ) + 'm' : '';
		const deg = m.on ? 0 : Math.round( a * 57.3 );
		const sig = [ x, y, !! m.on, deg, far ].join();
		if ( sig === st.sig ) return;
		st.sig = sig;
		e.style.transform = `translate3d(${ x }px,${ y }px,0)`;
		e.firstChild.style.transform = `rotate(${ deg }deg)`;
		if ( far !== st.far ) e.lastChild.textContent = st.far = far;
		e.classList.toggle( 'seen', !! m.on );
		e.classList.toggle( 'flip', x > W - 80 );
		e.classList.add( 'in' );

	}

	/** A ticket out of the left edge. icon: 'stamp' | 'coin' | 'bag' | null */
	toast( text, { icon = null } = {} ) {

		const e = h( 'div.toast', { role: 'status' }, icon && ICONS[ icon ] ? h( 'i', { svg: ICONS[ icon ] } ) : null, tx( text ) );
		this.$toasts.append( e );
		reflow( e );
		e.classList.add( 'in' );
		if ( icon === 'stamp' ) this._snd( 'stamp' );
		const drop = el => {

			if ( el._gone ) return;
			el._gone = true;
			el.style.height = el.offsetHeight + 'px';
			reflow( el );
			el.classList.add( 'out' );
			setTimeout( () => el.remove(), 420 );

		};

		setTimeout( drop, 3400, e );
		const up = [ ...this.$toasts.children ].filter( el => ! el._gone );
		up.slice( 0, Math.max( 0, up.length - 3 ) ).forEach( drop );

	}

	/** Which key does what; shown once, when the player first gets control. */
	_controls() {

		this._hinted = true;
		const key = ( ...caps ) => h( 'span.caps', null, caps.map( c => h( 'kbd', null, typeof c === 'string' ? c : tx( c.k, { one: true } ) ) ) );
		const row = ( cap, what ) => h( 'li', null, cap, tx( what, { one: true } ) );
		const list = {
			kb: [ row( key( 'W', 'A', 'S', 'D' ), 'hint.walk' ), row( key( { k: 'hint.drag' } ), 'hint.look' ), row( key( 'Shift' ), 'hint.run' ), row( key( 'E' ), 'hint.act' ), row( key( 'Q' ), 'hint.umbrella' ), row( key( 'Tab' ), 'hint.memo' ), row( key( 'P' ), 'hint.photo' ) ],
			pad: [ row( key( 'L' ), 'hint.walk' ), row( key( 'R' ), 'hint.look' ), row( key( 'RB' ), 'hint.run' ), row( key( 'A' ), 'hint.act' ), row( key( 'X' ), 'hint.umbrella' ), row( key( 'Y' ), 'hint.photo' ) ],
			touch: [ row( key( { k: 'hint.left' } ), 'hint.walk' ), row( key( { k: 'hint.right' } ), 'hint.look' ) ]
		};
		const e = h( 'div.controls', null, Object.entries( list ).map( ( [ d, rows ] ) => h( 'ul.' + d, null, rows ) ) );
		this.$hud.append( e );
		reflow( e );
		setTimeout( () => e.classList.add( 'in' ), 500 );
		setTimeout( () => e.classList.remove( 'in' ), 11500 );
		setTimeout( () => e.remove(), 12500 );

	}

	// ------------------------------------------------ cinema

	letterbox( on ) {

		this.$bars.classList.toggle( 'in', !! on );
		this.root.toggleAttribute( 'data-bars', !! on );

	}

	/** "Hold to skip" while on. cb runs once, when the hold is complete. input.js reports the hold through skipHold(). */
	skip( on, cb ) {

		clearTimeout( this._skipT );
		this._skipCb = on ? cb || noop : null;
		this.$skip.classList.toggle( 'in', !! on );
		this.$skip.classList.remove( 'hold' );
		this._bindSkip();

	}

	get skippable() {

		return !! this._skipCb;

	}

	skipHold( down ) {

		if ( ! this._skipCb ) return;
		clearTimeout( this._skipT );
		this.$skip.classList.toggle( 'hold', down );
		if ( ! down ) return;
		this._skipT = setTimeout( () => {

			const cb = this._skipCb;
			this.skip( false );
			this._snd( 'close' );
			if ( cb ) cb();

		}, 720 );

	}

	_bindSkip() {

		if ( this._skipBound ) return;
		this._skipBound = true;
		const s = this.$skip;
		s.addEventListener( 'pointerdown', e => {

			e.preventDefault();
			this.skipHold( true );

		} );
		for ( const n of [ 'pointerup', 'pointerleave', 'pointercancel' ] ) s.addEventListener( n, () => this.skipHold( false ) );

	}

	/** Colour over the world and the hud, under every screen. */
	fade( to, ms = 600, color = '#05080d' ) {

		const f = this.$fade;
		clearTimeout( this._fadeT );
		this._fadeDone?.();
		if ( to > 0 ) f.style.backgroundColor = color;
		f.style.transition = `opacity ${ ms }ms ease`;
		f.style.visibility = 'visible';
		reflow( f );
		f.style.opacity = clamp( to, 0, 1 );
		return new Promise( done => {

			this._fadeDone = () => {

				this._fadeDone = null;
				if ( ! ( to > 0 ) ) f.style.visibility = 'hidden';
				done();

			};

			this._fadeT = setTimeout( () => this._fadeDone?.(), ms + 20 );

		} );

	}

	// ------------------------------------------------ speech

	/** A line in passing; nobody has to press anything. */
	subtitle( line ) {

		const e = this.$sub;
		clearTimeout( this._subT );
		if ( ! line || ! line.text ) return e.classList.remove( 'in' );
		e.replaceChildren( h( 'p', null, line.who ? tx( line.who, { cls: 'who', one: true } ) : null, tx( line.text ) ) );
		e.classList.remove( 'in' );
		reflow( e );
		e.classList.add( 'in' );
		const [ a, b ] = pair( line.text );
		this._subT = setTimeout( () => e.classList.remove( 'in' ), 1900 + ( a.length + ( b || '' ).length ) * ( settings.lang === 'en' ? 45 : 85 ) );

	}

	/**
	 * Speech. Resolves with the id of the choice, or undefined (no choices, or Esc: she says nothing).
	 * Calls made while one is on screen wait for their turn. auto: true or ms, to go on without a key.
	 */
	say( line ) {

		const s = this._say;
		s.count ++;
		this._sync();
		const run = () => this._speak( line || {} ).finally( () => {

			// stay up for a moment: the next line of a conversation usually follows at once
			s.idle = setTimeout( () => {

				s.count --;
				if ( s.count === 0 ) this._endSpeech();
				this._sync();

			}, 70 );

		} );
		return s.tail = s.tail.then( run, run );

	}

	_endSpeech() {

		const s = this._say;
		if ( s.layer ) this._pop( s.layer, { ms: 380 } );
		s.layer = null;

	}

	_speak( { who, text, choices, auto } ) {

		const s = this._say;
		return new Promise( done => {

			const words = h( 'div.say-text' );
			const list = choices && choices.length ? h( 'nav.menu.say-menu' ) : null;
			const box = h( 'div.say-box', null, h( 'p.who', null, who ? tx( who, { one: true } ) : null ), words, list, h( 'i.say-next' ) );
			if ( ! s.layer ) s.layer = this._push( h( 'div.modal.say', { role: 'dialog', 'aria-modal': 'true' } ) );
			const el = s.layer.el;
			el.replaceChildren( box );
			box.classList.toggle( 'nobody', ! who );

			let typed = false, over = false, timer = 0, raf = 0, chars = [];

			const finish = id => {

				if ( over ) return;
				over = true;
				clearTimeout( timer );
				cancelAnimationFrame( raf );
				Object.assign( s.layer, { onAct: null, onCancel: noop, onConfirm: noop } );
				el.onclick = null;
				done( id );

			};

			const full = () => {

				if ( typed ) return;
				typed = true;
				cancelAnimationFrame( raf );
				chars.forEach( c => c.classList.add( 'on' ) );
				box.classList.add( 'typed' );

				if ( list ) {

					list.classList.add( 'in' );
					if ( this.device !== 'touch' ) this._focus( list.firstChild );

				} else if ( auto ) timer = setTimeout( finish, auto === true ? 900 + chars.length * 60 : auto );

			};

			const next = () => {

				if ( ! typed ) full();
				else if ( ! list ) {

					this._snd( 'tick' );
					finish();

				}

			};

			// every character has its place from the start, so nothing moves while the line is being said
			const lay = () => {

				const [ a, b ] = pair( text || '' );
				const [ la, lb ] = langs();
				const p = span( a, la, 'p' );
				chars = [];
				const walk = document.createTreeWalker( p, NodeFilter.SHOW_TEXT ), nodes = [];
				while ( walk.nextNode() ) nodes.push( walk.currentNode );

				for ( const n of nodes ) {

					// Latin words stay whole for the shaper; CJK goes character by character
					const parts = la === 'en' ? n.data.match( /\s*\S+\s*/g ) || [ n.data ] : [ ...n.data ];
					const ii = parts.map( c => h( 'i', null, c ) );
					chars.push( ...ii );
					n.replaceWith( ...ii );

				}

				words.replaceChildren( p );
				if ( b ) words.append( span( b, lb, 's' ) );
				if ( typed ) chars.forEach( c => c.classList.add( 'on' ) );

			};

			this._live( words, lay );
			this.$live.textContent = ( who ? plain( who ) + ' ' : '' ) + pair( text || '' ).filter( Boolean ).join( ' ' );

			if ( list ) list.append( ...choices.map( ( c, i ) => h( 'button', { 'data-first': i === 0, onclick: e => {

				e.stopPropagation();
				if ( ! typed || over ) return;
				this._snd( 'tick' );
				finish( c.id );

			} }, tx( c.label ), c.hint ? tx( c.hint, { cls: 'hint', one: true } ) : null ) ) );

			Object.assign( s.layer, {
				onAct: a => {

					if ( typed ) return false;
					if ( a === 'confirm' || a === 'cancel' ) full();
					return true;

				},
				onCancel: () => list ? finish() : next(),
				onConfirm: next
			} );
			el.onclick = next;

			// the rhythm of speech: a breath at a comma, a longer one at a full stop
			if ( this.still || ! chars.length ) return full();
			let i = 0, at = performance.now() + 120;
			const pace = settings.lang === 'en' ? 62 : 38;
			const type = now => {

				if ( typed || over ) return;

				while ( i < chars.length && now >= at ) {

					const c = chars[ i ++ ], ch = c.textContent.trim().slice( - 1 );
					c.classList.add( 'on' );
					if ( i % 2 && ch ) this._snd( 'type' );
					at += /[。！？!?.]/.test( ch ) ? 260 : /[、，,…]/.test( ch ) ? 130 : pace;

				}

				if ( i >= chars.length ) timer = setTimeout( full, 160 );
				else raf = requestAnimationFrame( type );

			};

			raf = requestAnimationFrame( type );

		} );

	}

}

// where the rain lands on the memo: x, y, r in a 100 × 140 box, first drops first
const STAINS = [
	[ 6, 128, 9 ], [ 21, 137, 7 ], [ 2, 108, 6 ], [ 36, 139, 5 ], [ 13, 116, 4 ], [ 3, 88, 5 ], [ 55, 140, 8 ],
	[ 27, 124, 5 ], [ 1, 66, 7 ], [ 74, 138, 6 ], [ 44, 128, 6 ], [ 14, 98, 6 ], [ 92, 134, 9 ], [ 62, 124, 5 ]
];

const ICONS = {
	stamp: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9.5"/><path class="fill" d="M14.6 6.200a6.300 6.300 0 1 0 3.400 8.400 5.100 5.100 0 1 1-3.400-8.400z"/></svg>',
	coin: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9.5"/><path d="M8 7l4 5.500L16 7M12 12.500V18M8.600 13h6.800M8.600 15.700h6.800"/></svg>',
	bag: '<svg viewBox="0 0 24 24"><path d="M4.500 8.500h15L18.200 21H5.800zM8.500 11V6.500a3.500 3.500 0 0 1 7 0V11"/></svg>'
};
