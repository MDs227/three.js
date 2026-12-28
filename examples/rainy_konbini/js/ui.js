import { settings, setSetting, onSetting, progress } from './store.js';
import { t, tri, entry, langs, phrases, yen } from './i18n.js';
import { ITEMS, STAMPS, ENDINGS } from './script.js';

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
		this.root.addEventListener( 'scroll', () => { this.root.scrollLeft = this.root.scrollTop = 0; } ); // browsers without overflow: clip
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

	/** A label that follows the language, for controls built outside this file. */
	label( key ) {

		return tx( key );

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
		// no scrolling here: a long screen opens at its top, and a finger needs no focus at all
		if ( first && this.device !== 'touch' ) first.focus( { preventScroll: true } );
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

			if ( keep ) return; // it stays in the page, out of sight
			layer.el.classList.remove( 'out' );
			if ( ! layer.el.classList.contains( 'in' ) ) layer.el.remove();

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

			// nearest in that direction. Columns are judged by overlap, not centres: menu lines differ a lot in
			// length. Left and right stay in their row when there is something in it.
			const c = cur.getBoundingClientRect(), cx = c.left + c.width / 2, cy = c.top + c.height / 2;
			const vertical = dir === 'up' || dir === 'down', sign = dir === 'down' || dir === 'right' ? 1 : - 1;
			let best = Infinity, far = null, farBest = Infinity;

			for ( const e of list ) {

				if ( e === cur ) continue;
				const b = e.getBoundingClientRect(), dx = b.left + b.width / 2 - cx, dy = b.top + b.height / 2 - cy;
				const along = ( vertical ? dy : dx ) * sign;
				const gap = vertical ? Math.max( 0, c.left - b.right, b.left - c.right ) : Math.max( 0, c.top - b.bottom, b.top - c.bottom );
				const across = gap * ( vertical ? 2 : 6 ) + Math.abs( vertical ? dx : dy ) * ( vertical ? 0.1 : 1 ) + ( gap && ! vertical ? 600 : 0 );

				if ( along > 4 && along + across < best ) {

					best = along + across; next = e;

				}

				// wrap around at the end of a column
				if ( vertical && along < - 4 && along + across < farBest ) {

					farBest = along + across; far = e;

				}

			}

			next ||= far;

		}

		if ( next && next !== cur ) {

			this._focus( next );
			this._snd( 'tick' );

		}

	}

	/** An abstract button: up down left right confirm cancel tab start. Returns true when a screen used it. */
	act( action, back = false ) {

		const top = this._top;
		if ( ! top ) return this._say.count > 0; // between two lines of speech
		if ( action === 'start' ) action = top === this._ti?.shown ? 'confirm' : 'cancel'; // begins the evening, closes anything else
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
		const own = this._top?.keys?.[ e.code ];
		if ( own && ! e.repeat ) {

			e.preventDefault();
			e.stopImmediatePropagation();
			return own();

		}

		if ( e.code === 'KeyF' && ! e.repeat ) return this.fullscreen();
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

		const en = h( 'p.ti-en', { lang: 'en' }, 'Rainy Night Konbini' ), tag = h( 'p.ti-tag.mincho', null, tx( 'title.tagline' ) );
		const menu = this._menu( [
			{ id: 'start', text: 'menu.start', run: start, disabled: true },
			{ id: 'stamps', text: 'menu.stamps', run: () => this._ti.cb.onStamps ? this._ti.cb.onStamps() : this.stamps() },
			{ id: 'settings', text: 'menu.settings', run: () => this._ti.cb.onSettings ? this._ti.cb.onSettings() : this.settingsPanel() }
		], '.ti-menu' );
		const load = this.$title.querySelector( '.ti-load' ) || this.$title.appendChild( h( 'div.ti-load', null, h( 'i' ) ) );
		const label = load.appendChild( tx( 'load.label' ) );
		side.replaceChildren( en, tag, menu );
		load.setAttribute( 'role', 'progressbar' );
		this.$title.append( this._langRow() );
		this._ti = { side, menu, load, label, bar: load.querySelector( 'i' ), start: menu.firstChild, cb: {}, ready: false, p: 0 };
		return this._ti;

	}

	// the four languages in their own words: somebody who cannot read 設定 still finds his own
	_langRow() {

		const keys = [ 'jz', 'ja', 'zh', 'en' ].map( v => h( 'button', { 'data-v': v, onclick: () => {

			if ( settings.lang === v ) return;
			setSetting( 'lang', v );
			this._snd( 'tick' );

		} }, tx( 'set.lang.' + v, { one: true } ) ) );
		const mark = () => keys.forEach( b => b.setAttribute( 'aria-pressed', b.dataset.v === settings.lang ) );
		onSetting( key => key === 'lang' && mark() );
		mark();
		return h( 'div.ti-lang', { role: 'group', 'aria-label': 'Language' }, keys );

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
		const total = h( 'b.dot.num' );
		const stains = STAINS.map( ( [ x, y, r ] ) => {

			const i = h( 'i' );
			i.style.left = x + '%'; i.style.top = y / 1.4 + '%'; i.style.width = 2 * r + '%';
			return i;

		} );
		const wet = h( 'div.memo-wet', null, ...stains );
		const paper = h( 'div.memo-paper', null,
			h( 'button.memo-tab', { 'aria-expanded': 'false', tabindex: - 1 }, tx( 'hud.memo', { one: true } ), ticks ),
			h( 'div.memo-body', null, h( 'h2', null, tx( 'hud.errand' ) ), list,
				h( 'p.memo-money.total', null, tx( 'hud.total' ), total ), h( 'p.memo-money', null, tx( 'hud.money' ), money ) ),
			wet );
		this.$memo = h( 'aside.memo', { hidden: true }, paper );
		this._memo = { paper, ticks, list, money, total, stains, wet: 0, cash: null, items: [], open: false, tab: paper.firstChild };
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
		if ( on && this._memoLater ) this.showMemo();

	}

	/** leave: also say how to get out, in the words of the device in use */
	objective( text, { leave = false } = {} ) {

		const key = text ? JSON.stringify( text ) : '';
		if ( key === this._objKey ) return;
		this._objKey = key;
		this.$obj.replaceChildren();
		if ( ! text ) return;
		this.$obj.append( tx( text ) );
		if ( leave ) this.$obj.append( h( 'div.leave', null, [ 'kb', 'pad', 'touch' ].map( d => tx( 'leave.' + d, { cls: d } ) ) ) );
		this.$obj.classList.remove( 'on' );
		reflow( this.$obj );
		this.$obj.classList.add( 'on' );
		if ( this._memo.open ) this._clearMemo();

	}

	/** The shopping list. items: [ { id, label, price, done, optional } ]; changes are drawn in ink. null takes it away. */
	memo( data ) {

		const m = this._memo;
		if ( ! data || ! data.items ) {

			this.$memo.hidden = true;
			m.key = null;
			this._memoLater = false;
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
		// what the list comes to, with the extras already in her hand
		m.total.textContent = yen( data.items.reduce( ( s, it ) => s + ( ! it.optional || it.done ? it.price || 0 : 0 ), 0 ) );
		this._cash( data.money );
		this.showMemo();

	}

	/** Open the memo by itself for a moment; with the hud away, as soon as it is back. On a phone it only peeks. */
	showMemo() {

		this._memoLater = ! this._hudOn;
		if ( ! this._hudOn || this.$memo.hidden ) return;
		if ( ! this._small ) return this._openMemo( true, 6000 );
		if ( this._memo.open ) return;
		this.$memo.classList.remove( 'nudge' );
		reflow( this.$memo );
		this.$memo.classList.add( 'nudge' );

	}

	// a phone: an open slip would lie over the shop and the people in it
	get _small() {

		return this.device === 'touch' && matchMedia( '(max-width: 599px), (max-height: 499px)' ).matches;

	}

	// the open slip must never lie over the strip with the next step
	_clearMemo() {

		this.$memo.style.top = '';
		if ( ! this.$obj.firstChild ) return;
		const o = this.$obj.getBoundingClientRect();
		const left = innerWidth - this._memo.paper.offsetWidth - 20; // where the paper ends up once it has slid out
		if ( left < o.right + 18 && this.$memo.offsetTop < o.bottom + 16 ) this.$memo.style.top = Math.ceil( o.bottom + 16 ) + 'px';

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
		m.auto = open && ms === 6000; // came out by itself: it gives way to a tag
		if ( open ) this._clearMemo();
		this.$memo.classList.remove( 'nudge' );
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
			c.style.transform = `translate(-50%, -50%) rotate(${ i * 67 }deg) scale(${ 0.5 + k * 0.5 })`;

		} );
		m.paper.classList.toggle( 'soaked', v > 0.75 );

	}

	/** What the hand can reach. x, y: CSS px of the thing on screen; the card keeps to the side ( 1 right, - 1 left ) of the edge. Called every frame, so it only touches the DOM on change. */
	prompt( p ) {

		const e = this.$prompt, st = this._prompt ||= { key: null, w: 0, hh: 0 };
		if ( ! p ) {

			if ( st.key !== null ) {

				st.key = null;
				e.classList.remove( 'in' );
				this._actLabel( null );

			}

			return;

		}

		const key = JSON.stringify( [ p.label, p.sub, p.price, p.act, !! p.disabled, settings.lang ] );

		if ( key !== st.key ) {

			st.key = key;
			e.replaceChildren(
				h( 'span.cap', null, h( 'b.kb', null, 'E' ), h( 'b.pad', null, 'A' ), h( 'b.touch' ) ),
				h( 'span.what', null, tx( p.label ), p.sub ? h( 'span.act-line', null, p.price ? h( 'span.num', null, yen( p.price ) ) : null, tx( p.sub, { cls: 'sub2' } ) ) : null ),
				h( 'i.string' ) );
			this._actLabel( p.act );
			e.classList.toggle( 'off', !! p.disabled );
			st.w = e.offsetWidth;
			st.hh = e.offsetHeight;
			st.memo = this.$memo.hidden ? 0 : this.$memo.offsetTop + this._memo.paper.offsetHeight + 6;
			e.classList.add( 'in' );
			if ( this.root.dataset.device === 'touch' ) this._dropKeys?.(); // whoever got here knows how to walk, and a phone has no room for both

		}

		// hangs on a string above the thing (or under it), and never leaves the screen. The card may stand aside: the string still ends on the thing
		const W = innerWidth, H = innerHeight, m = 12, drop = 26;
		const x = Number.isFinite( p.x ) ? p.x : W / 2, y = Number.isFinite( p.y ) ? p.y : H * 0.6;
		const top = Math.round( clamp( p.under ? y + drop : y - st.hh - drop, m, Math.max( m, H - m - st.hh ) ) );
		const mr = top > st.memo ? m : this._small ? 52 : 42; // the tab of the memo stays clear
		const want = p.side > 0 ? Math.max( x - st.w / 2, p.edge ) : p.side < 0 ? Math.min( x - st.w / 2, p.edge - st.w ) : x - st.w / 2;
		const left = Math.round( clamp( want, m, Math.max( m, W - mr - st.w ) ) );
		const at = Math.round( clamp( x - left, 8, st.w - 8 ) );
		const dx = ( x - left - at ) * ( p.under ? - 1 : 1 ), dy = p.under ? top - y : y - top - st.hh;
		const memo = this._memo;
		if ( memo.open && memo.auto && left + st.w > W - memo.paper.offsetWidth - 20 && top < this.$memo.offsetTop + memo.paper.offsetHeight + 6 ) this._openMemo( false );
		const len = Math.round( Math.hypot( dx, dy ) ), ang = Math.round( Math.atan2( - dx, dy ) * 573 ) / 10;
		const sig = [ left, top, at, len, ang, p.under ].join();
		if ( sig === st.sig ) return;
		st.sig = sig;
		e.style.transform = `translate3d(${ left }px,${ top }px,0)`;
		e.style.setProperty( '--at', at + 'px' );
		e.style.setProperty( '--len', len + 'px' );
		e.style.setProperty( '--ang', ang + 'deg' );
		e.classList.toggle( 'under', !! p.under );
		e.classList.toggle( 'loose', dy < 6 ); // the card covers the thing: no string to show

	}

	// the round button on a phone says what it would do
	_actLabel( act ) {

		const e = this.$pad.querySelector( '.pad-key.act .tx' );
		if ( e ) setText( e, act || 'hint.act' );

	}

	/** A hint of direction. on: the target is on screen (dot at x, y). Otherwise a chevron at the edge; angle in radians, 0 = right, clockwise. name: what is there. */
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
		const sub = this.$sub.classList.contains( 'in' );
		const sig = [ x, y, !! m.on, deg, far, m.name && m.name.en, settings.lang, sub, this._memo.open, W ].join();
		if ( sig === st.sig ) return;
		st.sig = sig;

		const plate = e.lastChild;
		if ( ! plate.firstChild ) plate.append( h( 'span' ), h( 'span.far' ) );
		if ( m.name !== st.name ) plate.firstChild.replaceChildren( ...( ( st.name = m.name ) ? [ tx( m.name ) ] : [] ) );
		if ( far !== st.far ) plate.lastChild.textContent = st.far = far;

		// the plate stands right of the mark, or left of it, and both keep off whatever else is written on the screen.
		// Neither may hide under the slip of the memo
		const w = plate.offsetWidth, hh = plate.offsetHeight, gap = 15;
		// ( where the slip comes to rest, not where it is while it slides )
		const memo = this._memo, top = this.$memo.offsetTop;
		let beside = ! this.$memo.hidden && y + hh / 2 > top - 4 && y - hh / 2 < top + memo.paper.offsetHeight + 4;
		let edge = beside ? W - ( memo.open ? memo.paper.offsetWidth + 20 : memo.tab.offsetWidth ) : W;
		if ( beside && edge < w + 50 ) { // no room next to an open slip on a phone: under it

			y = Math.round( top + memo.paper.offsetHeight + 12 + hh / 2 );
			beside = false;
			edge = W;

		}

		if ( beside ) x = Math.round( Math.min( x, edge - 14 ) );
		const flip = x + gap + w > edge - 5;
		const x0 = flip ? x - gap - w : x - 10, x1 = flip ? x + 10 : x + gap + w;
		const taken = [ this.$obj.firstChild && this.$obj, this.device === 'touch' && this.$pause,
			this._keysEl?.querySelector( `ul.${ this.device }` ), this.device === 'touch' && this.$pad.querySelector( '.pad-keys' ),
			sub && this.$sub.firstChild ];
		const boxes = taken.map( el => el && el.getBoundingClientRect() );
		if ( this.device === 'touch' ) { // the resting stick: an empty element with a 112 px ring around it

			const c = this.$pad.querySelector( '.stick' )?.getBoundingClientRect();
			if ( c ) boxes.push( new DOMRect( c.left - 56, c.top - 56, 112, 112 ) );

		}

		for ( const r of boxes ) {

			if ( ! r || ! r.width || x1 < r.left - 4 || x0 > r.right + 18 || y + hh / 2 < r.top - 8 || y - hh / 2 > r.bottom + 10 ) continue;
			y = Math.round( r.top < H / 2 ? r.bottom + 10 + hh / 2 : r.top - 8 - hh / 2 );

		}

		e.style.transform = `translate3d(${ x }px,${ y }px,0)`;
		e.firstChild.style.transform = `rotate(${ deg }deg)`;
		e.classList.toggle( 'seen', !! m.on );
		e.classList.toggle( 'flip', flip );
		e.classList.add( 'in' );

	}

	/** A ticket out of the left edge. icon: 'stamp' | 'coin' | 'bag' | null */
	toast( text, { icon = null, time = 3400 } = {} ) {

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

		setTimeout( drop, time, e );
		const up = [ ...this.$toasts.children ].filter( el => ! el._gone );
		up.slice( 0, Math.max( 0, up.length - 3 ) ).forEach( drop );

	}

	/** Which key does what; the game asks for it whenever the player gets the walk back. */
	controls() {

		this._dropKeys?.();
		if ( ! settings.hints ) return;
		const key = ( ...caps ) => h( 'span.caps', null, caps.map( c => h( 'kbd', null, typeof c === 'string' ? c : tx( c.k ) ) ) );
		const row = ( cap, what ) => h( 'li', null, cap, tx( what ) );
		const list = {
			kb: [ row( key( 'W', 'A', 'S', 'D' ), 'hint.walk' ), row( key( { k: 'hint.drag' } ), 'hint.look' ), row( key( 'Shift' ), 'hint.run' ), row( key( 'E' ), 'hint.act' ), row( key( 'Q' ), 'hint.umbrella' ), row( key( 'Tab' ), 'hint.memo' ), row( key( 'P' ), 'hint.photo' ), row( key( 'Esc' ), 'hint.pause' ) ],
			pad: [ row( key( 'L' ), 'hint.walk' ), row( key( 'R' ), 'hint.look' ), row( key( 'RB' ), 'hint.run' ), row( key( 'A' ), 'hint.act' ), row( key( 'X' ), 'hint.umbrella' ), row( key( 'LB' ), 'hint.memo' ), row( key( 'Y' ), 'hint.photo' ), row( key( 'Start' ), 'hint.pause' ) ],
			touch: [ row( key( { k: 'hint.left' } ), 'hint.walk' ), row( key( { k: 'hint.right' } ), 'hint.look' ) ]
		};
		const e = h( 'div.controls', null, Object.entries( list ).map( ( [ d, rows ] ) => h( 'ul.' + d, null, rows ) ) );
		this.$hud.append( e );
		reflow( e );
		const size = () => this.root.style.setProperty( '--keys', e.offsetHeight + 'px' ); // in a narrow window the keys take two rows
		const show = on => { size(); e.classList.toggle( 'in', on ); this.root.toggleAttribute( 'data-keys', on ); }; // speech keeps clear of them
		show( true );
		this._keysEl = e;

		// eighteen seconds of walking ( nine on a phone, which has two things to say ): time spent in a menu or a film does not count
		let left = this.root.dataset.device === 'touch' ? 9000 : 18000, gone = 0;
		const timer = setInterval( () => {

			if ( this._hudOn && ! this.blocking ) left -= 250;
			if ( left > 0 ) return size();
			clearInterval( timer );
			show( false );
			gone = setTimeout( () => this._dropKeys?.(), 1000 );

		}, 250 );
		this._dropKeys = () => {

			clearInterval( timer );
			clearTimeout( gone );
			show( false );
			e.remove();
			this._keysEl = this._dropKeys = null;

		};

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
			this.onSkipped?.();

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

			let typed = false, over = false, timer = 0, raf = 0, chars = [], shown = 0;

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

					shown = performance.now();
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

			if ( list ) list.append( ...choices.map( ( c, i ) => h( 'button', { 'data-first': i === 0, 'data-id': c.id, onclick: e => {

				e.stopPropagation();
				// somebody tapping through the lines has not read the choices yet
				if ( ! typed || over || performance.now() - shown < 380 ) return;
				this._snd( 'tick' );
				finish( c.id );

			} }, tx( c.label ), c.hint ? tx( c.hint, { cls: 'hint' } ) : null ) ) );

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

	// ------------------------------------------------ screens the shop shows

	/**
	 * A screen with an answer. build( el, done, layer ) fills it and returns options for the stack;
	 * done( value ) takes it off and resolves. done() twice is harmless.
	 */
	_screen( cls, label, build ) {

		return new Promise( resolve => {

			const el = h( 'div.modal.veil.' + cls, { role: 'dialog', 'aria-modal': 'true', 'aria-label': plain( label ) } );
			const layer = {};
			let over = false;
			const timers = new Set();
			const later = ( fn, ms ) => {

				const id = setTimeout( () => {

					timers.delete( id );
					fn();

				}, ms );
				timers.add( id );
				return id;

			};

			const done = value => {

				if ( over ) return;
				over = true;
				timers.forEach( clearTimeout );
				this._pop( layer.ref, { ms: 420 } );
				resolve( value );

			};

			this.$screens.append( el );
			const opts = build( el, done, { later, get over() {

				return over;

			} } ) || {};
			layer.ref = this._push( el, opts );
			el._layer = layer.ref;
			this._snd( 'open' );

		} );

	}

	confirm( { text, ok, cancel } = {} ) {

		return this._screen( 'ask', text || '', ( el, done ) => {

			const answer = v => {

				this._snd( v ? 'tick' : 'close' );
				done( v );

			};

			el.append( h( 'div.slip', null,
				h( 'p.slip-text', null, tx( text || '' ) ),
				h( 'div.row', null,
					h( 'button.key', { 'data-first': true, onclick: () => answer( false ) }, tx( cancel || 'no' ) ),
					h( 'button.key.solid', { onclick: () => answer( true ) }, tx( ok || 'yes' ) ) ) ) );
			return { onCancel: () => answer( false ) };

		} );

	}

	// ------------------------------------------------ phone

	phone( { from, time = '23:41', messages = [] } = {} ) {

		return this._once( 'phone', () => this._screen( 'phone', 'phone.new', ( el, done, ctx ) => {

			const list = h( 'ol.ph-list', { 'aria-live': 'polite' } );
			const dots = h( 'li.them.dots', null, h( 'i' ), h( 'i' ), h( 'i' ) );
			let shown = 0, timer = 0;

			const add = () => {

				const m = messages[ shown ++ ];
				list.append( h( 'li.' + ( m.me ? 'me' : 'them' ), null, h( 'p', null, tx( m.text ) ), m.me ? h( 'small', null, tx( 'phone.read', { one: true } ) ) : null ) );
				list.scrollTop = list.scrollHeight;
				if ( ! m.me ) this._snd( 'phone' );

			};

			const next = () => {

				dots.remove();
				if ( shown >= messages.length ) return;
				const m = messages[ shown ];
				if ( ! m.me ) {

					list.append( dots );
					list.scrollTop = list.scrollHeight;

				}

				timer = ctx.later( () => {

					dots.remove();
					add();
					timer = ctx.later( next, 420 );

				}, m.me ? 640 : 760 );

			};

			const all = () => {

				clearTimeout( timer );
				dots.remove();
				while ( shown < messages.length ) add();

			};

			const away = () => {

				this._snd( 'close' );
				done();

			};

			const press = () => shown < messages.length ? all() : away();

			el.append( h( 'div.handset', null,
				h( 'div.ph-status', { 'aria-hidden': 'true' }, h( 'span.num', null, time ), h( 'i.bat' ) ),
				h( 'header', null,
					h( 'p.ph-clock.num', null, time ),
					h( 'p.ph-new', null, tx( 'phone.new', { one: true } ) ),
					from ? h( 'p.ph-from', null, h( 'i', null, tri( from )[ 0 ].slice( 0, 1 ) ), tx( from, { one: true } ) ) : null ),
				list,
				h( 'button.ph-close', { 'data-first': true, onclick: press }, tx( 'phone.close' ) ) ) );
			list.addEventListener( 'click', all );
			timer = ctx.later( next, this.still ? 60 : 520 );
			if ( this.still ) all();
			return {
				onCancel: away,
				onConfirm: press,
				onAct: a => {

					if ( a !== 'up' && a !== 'down' ) return false;
					list.scrollTop += a === 'up' ? - 80 : 80;
					return true;

				}
			};

		} ) );

	}

	// ------------------------------------------------ ATM

	atm( { balance = 0, onWithdraw } = {} ) {

		return this._once( 'atm', () => this._screen( 'atm', 'atm.bank', ( el, done, ctx ) => {

			let stage = 'choose', got, money = balance;
			const body = h( 'div.atm-body', { 'aria-live': 'polite' } );
			const slot = h( 'div.atm-slot', null, h( 'i' ) );
			const sum = h( 'b.num', null, yen( money ) );

			const leave = () => {

				this._snd( 'close' );
				done( got );

			};

			const choose = failed => {

				stage = 'choose';
				slot.className = 'atm-slot';
				const keys = [ 1000, 2000, 3000, 5000 ].map( n => h( 'button.atm-key', { 'data-n': n, disabled: n > money, onclick: () => take( n ) }, h( 'span.num', null, tx( 'atm.yen', { vars: { n: n.toLocaleString( 'en-US' ) }, one: true } ) ) ) );
				body.replaceChildren(
					h( 'p.atm-ask' + ( failed ? '.bad' : '' ), null, tx( failed ? 'atm.fail' : 'atm.choose' ) ),
					h( 'div.atm-keys', null, keys ),
					h( 'button.atm-cancel', { onclick: leave }, tx( 'atm.cancel' ) ) );
				const first = keys.find( k => ! k.disabled ) || body.lastChild;
				first.setAttribute( 'data-first', '' );
				if ( el.classList.contains( 'in' ) && this.device !== 'touch' ) this._focus( first );

			};

			const take = n => {

				if ( stage !== 'choose' ) return;
				stage = 'busy';
				this._snd( 'tick' );
				body.replaceChildren( h( 'p.atm-ask', null, tx( 'atm.busy' ) ), h( 'p.atm-sub', null, tx( 'atm.wait' ) ), h( 'p.atm-wait', null, h( 'i' ), h( 'i' ), h( 'i' ), h( 'i' ), h( 'i' ) ) );
				document.activeElement?.blur();

				// a machine that never answers must not keep her here
				const answer = Promise.race( [ Promise.resolve().then( () => onWithdraw?.( n ) ), wait( 9000 ).then( () => Promise.reject( new Error( 'timeout' ) ) ) ] );
				Promise.all( [ answer, wait( 1400 ) ] ).then( () => {

					if ( ctx.over ) return;
					stage = 'take';
					got = n;
					money -= n;
					sum.textContent = yen( money );
					this._snd( 'print' );
					slot.className = 'atm-slot out';
					slot.replaceChildren( h( 'i' ), h( 'div.bills', { 'aria-hidden': 'true' }, Array.from( { length: Math.min( 3, Math.ceil( n / 1000 ) ) }, () => h( 'span', null, h( 'b.num', null, n === 5000 ? '5000' : '1000' ) ) ) ) );
					const key = h( 'button.atm-key.wide', { 'data-first': true, onclick: thanks }, tx( 'atm.takeKey' ) );
					body.replaceChildren( h( 'p.atm-ask', null, tx( 'atm.take' ) ), h( 'p.atm-sum.num', null, yen( n ) ), key );
					if ( this.device !== 'touch' ) this._focus( key );

				}, () => {

					if ( ctx.over ) return;
					this._snd( 'error' );
					choose( true );

				} );

			};

			const thanks = () => {

				if ( stage !== 'take' ) return;
				stage = 'done';
				this._snd( 'tick' );
				slot.className = 'atm-slot taken';
				body.replaceChildren( h( 'p.atm-ask.big', null, tx( 'atm.done' ) ) );
				ctx.later( leave, 1100 );

			};

			el.append( h( 'div.machine', null,
				h( 'div.screen', null,
					h( 'header', null, h( 'span', null, tx( 'atm.bank', { one: true } ) ), h( 'span', null, tx( 'atm.hello', { one: true } ) ) ),
					h( 'p.atm-balance', null, h( 'span', null, tx( 'atm.balance' ) ), sum ),
					body ),
				slot ) );
			choose();
			return {
				onCancel: () => {

					if ( stage === 'choose' ) leave();
					else if ( stage === 'take' ) thanks();
					else if ( stage === 'done' ) leave();

				}
			};

		} ) );

	}

	// ------------------------------------------------ register

	register( { lines = [], total, money = 0, nikuman, onPay } = {} ) {

		const sum = total ?? lines.reduce( ( s, l ) => s + l.price, 0 );
		return this._once( 'register', () => this._screen( 'reg', 'reg.title', ( el, done, ctx ) => {

			let bun = false, stage = 'pos';
			const amount = () => sum + ( bun ? nikuman.price : 0 );
			const rows = () => bun ? [ ...lines, { label: ITEMS.nikuman.label, price: nikuman.price } ] : lines;
			const list = h( 'ul.reg-lines' );
			const count = h( 'span' );
			const totalEl = h( 'b.num' );
			const short = h( 'p.reg-note', { role: 'status' } );
			const pay = h( 'button.key.solid', { onclick: () => go() }, tx( 'reg.pay' ) );
			const bunKey = nikuman ? h( 'button.reg-bun', { role: 'checkbox', 'aria-checked': 'false', onclick: () => {

				if ( stage !== 'pos' ) return;
				bun = ! bun;
				this._snd( 'tick' );
				draw();

			} }, h( 'i.box' ), h( 'span.name', null, tx( 'reg.add' ) ), h( 'span.num.dot', null, yen( nikuman.price ) ) ) : null;

			const draw = () => {

				const r = rows();
				list.replaceChildren( ...r.map( l => h( 'li', null, h( 'span.name', null, tx( l.label ) ), h( 'span.num', null, yen( l.price ) ) ) ) );
				setText( count.firstChild || count.appendChild( tx( 'reg.count1', { one: true } ) ), r.length === 1 ? 'reg.count1' : 'reg.count', { n: r.length } );
				totalEl.textContent = yen( amount() );
				bunKey?.setAttribute( 'aria-checked', bun );
				const lacking = amount() > money;
				pay.setAttribute( 'aria-disabled', lacking );
				short.replaceChildren( ...( lacking ? [ tx( 'reg.short' ) ] : [] ) );

			};

			const leave = () => {

				this._snd( 'close' );
				done( 'cancel' );

			};

			const paid = () => {

				this._snd( 'tick' );
				done( 'paid' );

			};

			const pos = h( 'div.pos', null,
				h( 'header', null, h( 'h2', null, tx( 'reg.title' ) ), count ),
				list,
				h( 'div.reg-foot', null,
					h( 'p.reg-total', null, h( 'span', null, tx( 'rc.total' ) ), totalEl ),
					h( 'p.reg-have', null, h( 'span', null, tx( 'reg.have' ) ), h( 'span.num', null, yen( money ) ) ),
					short,
					bunKey,
					h( 'div.row', null, h( 'button.key', { onclick: leave }, tx( 'reg.cancel' ) ), pay ) ) );

			const go = () => {

				if ( stage !== 'pos' ) return;
				if ( amount() > money ) {

					this._snd( 'error' );
					short.classList.remove( 'shake' );
					reflow( short );
					short.classList.add( 'shake' );
					return;

				}

				stage = 'busy';
				this._snd( 'tick' );
				const due = amount(), bought = rows(), opts = { nikuman: bun };
				short.replaceChildren( tx( 'reg.busy' ) );
				el.classList.add( 'busy' );
				document.activeElement?.blur();
				const answer = Promise.race( [ Promise.resolve().then( () => onPay?.( opts ) ), wait( 9000 ).then( () => Promise.reject( new Error( 'timeout' ) ) ) ] );
				answer.then( change => {

					if ( ctx.over ) return;
					stage = 'paid';
					el.classList.remove( 'busy' );
					feed( bought, due, Number.isFinite( change ) ? change : money - due );

				}, () => {

					if ( ctx.over ) return;
					stage = 'pos';
					el.classList.remove( 'busy' );
					this._snd( 'error' );
					short.replaceChildren( tx( 'reg.fail' ) );
					if ( this.device !== 'touch' ) this._focus( pay );

				} );

			};

			// the slip comes out of the printer a line at a time
			const feed = ( bought, due, change ) => {

				const row = ( k, v, cls = '' ) => h( 'p.rc-row' + cls, null, h( 'span', null, typeof k === 'string' ? tx( k ) : tx( k ) ), h( 'span.num', null, v ) );
				const all = [
					h( 'p.rc-shop', null, 'TSUKI MART' ),
					h( 'p.rc-center', null, tx( 'rc.branch', { one: true } ) ),
					h( 'hr' ),
					...bought.map( l => row( l.label, yen( l.price ), '.item' ) ),
					h( 'hr' ),
					row( 'rc.total', yen( due ), '.big' ),
					row( 'rc.cash', yen( due + change ) ),
					row( 'rc.change', yen( change ) )
				];
				const key = h( 'button.key.solid', { onclick: paid }, tx( 'reg.take' ) );
				const paper = h( 'div.slip.printed.dot' );
				const box = h( 'div.reg-out', null, h( 'div.printer' ), h( 'div.feed', null, paper ), key );
				pos.replaceWith( box );
				let i = 0;
				const step = () => {

					paper.append( all[ i ++ ] );
					if ( i % 2 ) this._snd( 'print' );
					paper.parentElement.scrollTop = 1e5;
					if ( i < all.length ) this.still ? step() : ctx.later( step, 110 );
					else if ( this.device !== 'touch' ) this._focus( key );

				};

				step();

			};

			el.append( pos );
			draw();
			pay.setAttribute( 'data-first', '' );
			return {
				onCancel: () => {

					if ( stage === 'pos' ) leave();
					else if ( stage === 'paid' ) paid();

				},
				onConfirm: () => {

					if ( stage === 'paid' ) paid();

				}
			};

		} ) );

	}

	// ------------------------------------------------ vending machine

	vending( { items = [], money = 0, onBuy } = {} ) {

		return this._once( 'vending', () => this._screen( 'vend', 'vend.press', ( el, done, ctx ) => {

			let cash = money, busy = false, got;
			const led = h( 'b.num', null, yen( cash ) );
			const msg = h( 'p.vd-msg', { role: 'status' }, tx( 'vend.press' ) );
			const tray = h( 'div.vd-tray' );
			const say = key => msg.replaceChildren( tx( key ) );

			const leave = () => {

				this._snd( 'close' );
				done( got );

			};

			const buy = ( it, key ) => {

				if ( busy || got !== undefined ) return;
				if ( it.price > cash ) {

					this._snd( 'error' );
					return say( 'vend.short' );

				}

				busy = true;
				key.classList.add( 'lit' );
				this._snd( 'tick' );
				const answer = Promise.race( [ Promise.resolve().then( () => onBuy?.( it.id ) ), wait( 9000 ).then( () => Promise.reject( new Error( 'timeout' ) ) ) ] );
				answer.then( () => {

					if ( ctx.over ) return;
					got = it.id;
					cash -= it.price;
					led.textContent = yen( cash );
					say( 'vend.thanks' );
					this._snd( 'open' );
					tray.replaceChildren( drink( it ) );
					ctx.later( leave, 1700 );

				}, () => {

					if ( ctx.over ) return;
					busy = false;
					key.classList.remove( 'lit' );
					this._snd( 'error' );
					say( 'vend.fail' );

				} );

			};

			const drink = it => h( 'i.drink.' + ( DRINKS[ it.id ] || 'can' ), { 'data-id': it.id, 'aria-hidden': 'true' }, h( 'b' ) );

			const slots = items.map( ( it, i ) => {

				const key = h( 'button.vd-slot' + ( it.hot ? '.hot' : '' ), { 'data-first': i === 0, onclick: () => buy( it, key ) },
					h( 'span.vd-show', null, drink( it ) ),
					h( 'span.vd-temp', null, tx( it.hot ? 'vend.hot' : 'vend.cold', { one: true } ) ),
					h( 'span.vd-name', null, tx( it.label ) ),
					h( 'span.vd-price.num.dot', null, yen( it.price ) ),
					h( 'span.vd-lamp' ) );
				return key;

			} );

			el.append( h( 'div.vendor', null,
				h( 'div.vd-window', null, slots ),
				h( 'div.vd-panel', null, msg, h( 'p.vd-money', null, h( 'span', null, tx( 'vend.money', { one: true } ) ), h( 'span.dot', null, led ) ) ),
				tray,
				h( 'button.vd-close', { onclick: leave }, tx( 'vend.close' ) ) ) );
			return {
				onCancel: () => {

					if ( ! busy || got !== undefined ) leave();

				},
				onConfirm: () => {

					if ( got !== undefined ) leave();

				}
			};

		} ) );

	}

	// ------------------------------------------------ magazine rack

	magazine( { covers = [], title, text } = {} ) {

		return this._once( 'magazine', () => this._screen( 'mag', title || 'mag.close', ( el, done ) => {

			const pages = ( covers.length ? covers : COVERS ).map( ( c, i ) => {

				const page = h( 'div.mg-page' );
				if ( typeof c === 'string' ) page.append( h( 'img', { src: c, alt: '', draggable: 'false' } ) );
				else if ( c instanceof Node ) page.append( c );
				else page.append( h( 'div.mg-drawn.' + c.cls, null, h( 'h3.mincho', null, tx( c.name, { one: true } ) ), h( 'p', null, tx( c.line, { one: true } ) ), h( 'b.num', null, c.no ) ) );
				page.dataset.i = i;
				return page;

			} );
			const n = pages.length;
			const lines = ( Array.isArray( text ) && covers.length ? text : [ Array.isArray( text ) ? text[ 1 ] : text ] ).filter( Boolean ).map( t => h( 'p', null, tx( t ) ) ); // all in one place, so that nothing moves
			const no = h( 'span.num.dot' );
			let at = 0;

			const show = ( i, dir ) => {

				at = ( i + n ) % n;
				pages.forEach( ( p, k ) => {

					const d = ( k - at + n ) % n; // how deep in the stack
					p.style.setProperty( '--d', Math.min( d, 3 ) );
					p.classList.toggle( 'top', d === 0 );

				} );
				if ( dir ) this._snd( 'tick' );
				lines.forEach( ( l, k ) => l.classList.toggle( 'on', lines.length === 1 || k === at ) );
				no.textContent = `${ at + 1 } / ${ n }`;

			};

			const leave = () => {

				this._snd( 'close' );
				done();

			};

			const stack = h( 'div.mg-stack', { onclick: () => show( at + 1, 1 ) }, pages );
			let x0 = null;
			stack.addEventListener( 'pointerdown', e => x0 = e.clientX );
			stack.addEventListener( 'pointerup', e => {

				if ( x0 !== null && e.clientX - x0 > 40 ) {

					e.stopPropagation();
					show( at - 2, 1 ); // the click that follows turns one forward

				}

				x0 = null;

			} );
			el.append( h( 'div.rack', null,
				stack,
				h( 'div.mg-side', null,
					title ? h( 'h2', null, tx( title ) ) : null,
					lines.length ? h( 'div.mg-text', null, lines ) : null,
					h( 'div.mg-nav', null,
						h( 'button.key', { onclick: () => show( at - 1, 1 ) }, tx( 'mag.prev' ) ),
						no,
						h( 'button.key', { 'data-first': true, onclick: () => show( at + 1, 1 ) }, tx( 'mag.next' ) ) ),
					h( 'button.key.solid', { onclick: leave }, tx( 'mag.close' ) ) ) ) );
			show( 0 );
			return {
				onCancel: leave,
				onAct: a => {

					if ( a !== 'left' && a !== 'right' ) return false;
					show( at + ( a === 'right' ? 1 : - 1 ), 1 );
					return true;

				}
			};

		} ) );

	}

	// ------------------------------------------------ ending

	ending( { id = 'plain', image = null, title, text } = {} ) {

		const e = ENDINGS[ id ] || ENDINGS.plain;
		title ||= e.title;
		text ||= e.text;
		return this._once( 'ending', () => this._screen( 'end', title, ( el, done, ctx ) => {

			const art = h( 'div.end-art.' + ( image ? 'pic' : 'drawn' ) );
			if ( image ) art.style.backgroundImage = `url("${ image }")`;
			else art.innerHTML = VIGNETTES[ id ] || VIGNETTES.plain;
			const lines = h( 'div.end-text' );
			const next = h( 'button.end-next', { 'data-first': true, onclick: () => press() }, tx( 'say.next' ) );
			let shown = false;

			const lay = () => {

				const [ a, b ] = pair( text );
				const [ la, lb ] = langs();
				const rows = a.split( '\n' ), sub = b ? b.split( '\n' ) : [];
				lines.replaceChildren( ...rows.map( ( r, i ) => {

					const p = h( 'p', null, span( r, la, 'p' ), sub[ i ] ? span( sub[ i ], lb, 's' ) : null );
					p.style.setProperty( '--i', i );
					return p;

				} ) );

			};

			const all = () => {

				shown = true;
				el.classList.add( 'all' );

			};

			const press = () => {

				if ( ! shown ) return all();
				this._snd( 'close' );
				done();

			};

			this._live( lines, lay );
			el.append( art, h( 'div.end-body', null, h( 'h2.mincho', null, tx( title ) ), lines, next ) );
			el.addEventListener( 'click', ev => {

				if ( ! ev.target.closest( 'button' ) ) press();

			} );
			ctx.later( all, this.still ? 0 : 1600 + pair( text )[ 0 ].split( '\n' ).length * 900 );
			return { onCancel: press, onConfirm: press };

		} ) );

	}

	// ------------------------------------------------ the receipt at the end of the night

	_stampMark( s, { earned, fresh } = {} ) {

		const i = STAMPS.indexOf( s );
		const e = h( 'i.mark' + ( earned ? '.got' : '' ) + ( fresh ? '.fresh' : '' ), { 'aria-hidden': 'true', svg: stampSvg( i ) } );
		e.style.setProperty( '--r', TILT[ i % TILT.length ] + 'deg' );
		return e;

	}

	receipt( { ending = 'plain', time = 0, wet = 0, distance = 0, splashes = 0, items = [], total, change = 0, stamps, newStamps = [], onRetry, onWalk, onShare } = {} ) {

		const e = ENDINGS[ ending ] || ENDINGS.plain;
		const bought = items.map( it => typeof it === 'string' ? ITEMS[ it ] : it ).filter( Boolean );
		const due = total ?? bought.reduce( ( s, it ) => s + it.price, 0 );
		const have = new Set( stamps || Object.keys( progress.stamps ) );
		newStamps.forEach( id => have.add( id ) );

		return this._once( 'receipt', () => this._screen( 'result', 'rc.title', ( el, done, ctx ) => {

			const now = new Date(); // it began at 23:41 tonight
			now.setHours( 23, 41, Math.max( 0, Math.round( time ) ), 0 );
			const date = h( 'span.num' ), clock = h( 'span.num', null, `${ String( now.getHours() ).padStart( 2, '0' ) }:${ String( now.getMinutes() ).padStart( 2, '0' ) }` );
			this._live( date, () => {

				const wd = t( 'rc.wd' ), d = now.getDay();
				date.textContent = t( 'rc.date', { y: now.getFullYear(), mo: now.getMonth() + 1, d: now.getDate(), w: settings.lang === 'en' ? wd.slice( d * 3, d * 3 + 3 ) : wd[ d ] } );

			} );
			const row = ( k, v, cls = '', vars ) => h( 'p.rc-row' + cls, null, h( 'span', null, tx( k, { vars } ) ), typeof v === 'string' ? h( 'span.num', null, v ) : v );
			const secs = Math.max( 0, Math.round( time ) );

			const marks = h( 'div.rc-marks', { role: 'img', 'aria-label': `${ plain( 'rc.stamps' ) } ${ have.size } / ${ STAMPS.length }` },
				STAMPS.map( s => this._stampMark( s, { earned: have.has( s.id ), fresh: newStamps.includes( s.id ) } ) ) );

			const parts = [
				h( 'p.rc-shop', null, 'TSUKI MART' ),
				h( 'p.rc-center', null, 'ツキマート ', tx( 'rc.branch', { one: true } ) ),
				h( 'p.rc-title', null, tx( 'rc.title' ) ),
				h( 'p.rc-row', null, date, clock ),
				h( 'p.rc-row', null, h( 'span', null, tx( 'rc.reg', { one: true } ) ), h( 'span', null, tx( 'rc.staff', { one: true } ) ) ),
				h( 'hr' ),
				...bought.map( it => h( 'p.rc-row.item', null, h( 'span', null, tx( it.label ) ), h( 'span.num', null, yen( it.price ) + '※' ) ) ),
				h( 'hr' ),
				row( 'rc.subtotal', yen( due ) ),
				row( 'rc.total', yen( due ), '.big' ),
				row( 'rc.tax', '(' + yen( Math.floor( due * 8 / 108 ) ) + ')', '', { r: 8 } ),
				row( 'rc.cash', yen( due + change ) ),
				row( 'rc.change', yen( change ) ),
				h( 'p.rc-small', null, tx( 'rc.light' ) ),
				h( 'hr' ),
				row( 'rc.time', h( 'span.num', null, tx( 'rc.min', { vars: { m: Math.floor( secs / 60 ), s: String( secs % 60 ).padStart( 2, '0' ) }, one: true } ) ) ),
				row( 'rc.dist', Math.round( distance ).toLocaleString( 'en-US' ) + 'm' ),
				row( 'rc.splash', h( 'span.num', null, tx( 'rc.times', { vars: { n: splashes }, one: true } ) ) ),
				row( 'rc.wet', Math.round( clamp( wet, 0, 1 ) * 100 ) + '%' ),
				h( 'hr' ),
				h( 'div.rc-note', null, h( 'h3', null, tx( 'rc.note' ) ), h( 'p', null, tx( e.note ) ) ),
				h( 'div.rc-card', null, h( 'p.rc-row', null, h( 'span', null, tx( 'rc.stamps' ) ), h( 'span.num', null, `${ have.size }/${ STAMPS.length }` ) ), marks ),
				h( 'p.rc-thanks', null, tx( 'rc.thanks' ) ),
				h( 'p.rc-code', { 'aria-hidden': 'true' } )
			];

			const paper = h( 'div.slip.printed.dot.long', null, parts );
			const roll = h( 'div.rc-scroll', null, paper );
			const finish = ( fn, v ) => {

				this._snd( 'close' );
				done( v );
				fn?.();

			};

			const nav = h( 'nav.menu.rc-menu', null,
				h( 'button', { 'data-first': true, onclick: () => finish( onRetry, 'retry' ) }, tx( 'rc.retry' ) ),
				h( 'button', { onclick: () => finish( onWalk, 'walk' ) }, tx( 'rc.walk' ) ),
				onShare ? h( 'button', { onclick: () => {

					this._snd( 'print' );
					onShare();

				} }, tx( 'rc.share' ) ) : null );
			el.append( roll, nav );

			let i = 0;
			// a slip that almost fits is shown a little smaller, so one picture holds all of it
			const fit = () => {

				paper.style.zoom = '';
				const room = roll.clientHeight - 36, tall = paper.offsetHeight;
				if ( tall > room && room / tall > 0.8 ) paper.style.zoom = room / tall;

			};

			const finished = () => {

				if ( el.classList.contains( 'done' ) ) return;
				el.classList.add( 'done' );
				if ( newStamps.length ) this._snd( 'stamp' );
				// back to the shop's name, unless a hand is already on the paper
				ctx.later( () => ! touched && roll.scrollTo( { top: 0, behavior: this.still ? 'auto' : 'smooth' } ), 1800 );

			};

			let touched = false;
			const printed = () => {

				touched = true;
				i = parts.length;
				parts.forEach( p => p.classList.add( 'on' ) );
				finished();

			};

			const step = () => {

				if ( i >= parts.length ) return;
				const p = parts[ i ++ ];
				p.classList.add( 'on' );
				if ( i % 3 === 0 ) this._snd( 'print' );
				const over = p.offsetTop + p.offsetHeight + 40 - roll.clientHeight;
				if ( over > roll.scrollTop ) roll.scrollTop = over;
				if ( i < parts.length ) ctx.later( step, 85 );
				else finished();

			};

			ctx.later( fit, 0 );
			if ( this.still ) {

				parts.forEach( p => p.classList.add( 'on' ) );
				i = parts.length;
				el.classList.add( 'done' );

			} else ctx.later( step, 350 );
			roll.addEventListener( 'click', printed );
			roll.addEventListener( 'wheel', printed, { passive: true } );
			roll.addEventListener( 'touchstart', printed, { passive: true } );
			return {
				onCancel: () => i < parts.length ? printed() : finish( onWalk, 'walk' ),
				onAct: a => {

					if ( i < parts.length && ( a === 'confirm' || a === 'cancel' ) ) {

						printed();
						return true;

					}

					// up and down choose, left and right unroll the paper
					if ( a !== 'left' && a !== 'right' ) return false;
					roll.scrollBy( { top: a === 'left' ? - 120 : 120, behavior: this.still ? 'auto' : 'smooth' } );
					return true;

				}
			};

		} ) );

	}

	// ------------------------------------------------ stamp card

	stamps() {

		return this._once( 'stamps', () => this._screen( 'card', 'st.title', ( el, done ) => {

			const have = progress.stamps;
			const got = STAMPS.filter( s => have[ s.id ] ).length;
			const close = () => {

				this._snd( 'close' );
				done();

			};

			el.append( h( 'div.stampcard', null,
				h( 'header', null,
					h( 'h2', null, tx( 'st.title' ) ),
					h( 'p.lead.mincho', null, tx( got === STAMPS.length ? 'st.full' : 'st.lead' ) ),
					h( 'p.count.dot.num', null, `${ got } / ${ STAMPS.length }` ) ),
				h( 'ol', null, STAMPS.map( s => h( 'li' + ( have[ s.id ] ? '.got' : '' ), null,
					this._stampMark( s, { earned: !! have[ s.id ] } ),
					h( 'p.name', null, tx( s.label ) ),
					h( 'p.how', null, tx( s.how ) ) ) ) ),
				h( 'button.key', { 'data-first': true, onclick: close }, tx( 'st.close' ) ) ) );
			const card = el.firstChild;
			return {
				onCancel: close,
				onAct: a => {

					// one button only: up and down move the card when it is taller than the screen
					if ( a !== 'up' && a !== 'down' ) return false;
					el.scrollBy( { top: a === 'up' ? - 140 : 140 } );
					card.scrollBy( { top: a === 'up' ? - 140 : 140 } );
					return true;

				}
			};

		} ) );

	}

	// ------------------------------------------------ pause

	pause( { onResume, onRestart, onTitle, onPhoto, onListen, sure: ask = true } = {} ) {

		if ( this._paused ) return;
		let asking = false;
		this._screen( 'halt', 'pause.title', ( el, done ) => {

			const close = () => {

				if ( ! this._paused ) return;
				// whatever was opened from here goes with it
				const i = this._stack.indexOf( el._layer );
				this._stack.slice( i + 1 ).reverse().forEach( l => l.onCancel?.() );
				this._paused = null;
				this.root.removeAttribute( 'data-halt' );
				done();

			};

			const leave = fn => {

				this._snd( 'close' );
				close();
				fn?.();

			};

			const sure = fn => {

				if ( asking ) return;
				if ( ! ask ) { leave( fn ); return; } // the errand is done, nothing to lose
				asking = true;
				this.confirm( { text: 'pause.sure' } ).then( yes => {

					asking = false;
					if ( yes && this._paused ) leave( fn );

				} );

			};

			this._paused = close;
			this.root.setAttribute( 'data-halt', '' );
			el.append( h( 'div.halt-box', null,
				h( 'h2.mincho', null, tx( 'pause.title' ) ),
				this._menu( [
					{ id: 'resume', text: 'pause.resume', run: () => leave( onResume ) },
					onPhoto ? { id: 'photo', text: 'pause.photo', run: () => leave( onPhoto ) } : null,
					{ id: 'stamps', text: 'menu.stamps', run: () => this.stamps() },
					{ id: 'settings', text: 'menu.settings', run: () => { onListen?.( true ); this.settingsPanel().finally( () => onListen?.( false ) ); } }, // volumes are set by ear
					onRestart ? { id: 'restart', text: 'pause.restart', run: () => sure( onRestart ) } : null,
					onTitle ? { id: 'title', text: 'pause.exit', run: () => sure( onTitle ) } : null
				] ) ) );
			return { onCancel: () => leave( onResume ) };

		} );

	}

	closePause() {

		this._paused?.();

	}

	// ------------------------------------------------ settings

	settingsPanel() {

		return this._once( 'settings', () => this._screen( 'set', 'set.title', ( el, done ) => {

			const off = [];
			const watch = ( key, fn ) => {

				off.push( onSetting( k => k === key && fn() ) );
				fn();

			};

			const set = ( key, v ) => {

				if ( settings[ key ] === v ) return;
				setSetting( key, v );
				this._snd( 'tick' );

			};

			const row = ( key, control ) => h( 'div.set-row', null, h( 'span.set-label', { id: 'set-' + key }, tx( 'set.' + key ) ), control );

			const choice = ( key, values ) => {

				const keys = values.map( v => h( 'button', { 'data-v': v, onclick: () => set( key, v ) }, tx( `set.${ key }.${ v }`, { one: key === 'lang' } ) ) );
				watch( key, () => keys.forEach( b => b.setAttribute( 'aria-pressed', b.dataset.v === settings[ key ] ) ) );
				return row( key, h( 'div.seg', { role: 'group', 'aria-labelledby': 'set-' + key }, keys ) );

			};

			const slider = ( key, min, max, step, format ) => {

				const s = this._slider( { min, max, step, label: plain( 'set.' + key ), format, get: () => settings[ key ], put: v => set( key, v ) } );
				watch( key, s.draw );
				return row( key, s.el );

			};

			const flag = ( key, onclick ) => {

				const b = h( 'button.check', { role: 'switch', 'aria-labelledby': 'set-' + key, onclick }, h( 'i.box' ) );
				const r = row( key, b );
				r.classList.add( 'flag' );
				r.addEventListener( 'click', ev => ev.target.closest( 'button' ) || b.click() );
				return { r, show: on => b.setAttribute( 'aria-checked', on ) };

			};

			const toggle = key => {

				const f = flag( key, () => set( key, ! settings[ key ] ) );
				watch( key, () => f.show( settings[ key ] ) );
				return f.r;

			};

			const full = () => { // nothing to remember: only a hand can ask for it, and Esc takes it back

				const f = flag( 'full', () => this.fullscreen() ), draw = () => f.show( !! document.fullscreenElement );
				document.addEventListener( 'fullscreenchange', draw );
				off.push( () => document.removeEventListener( 'fullscreenchange', draw ) );
				draw();
				return f.r;

			};

			const percent = v => Math.round( v * 100 ) + '';
			const close = () => {

				off.forEach( fn => fn() );
				this._snd( 'close' );
				done();

			};

			const group = ( name, ...rows ) => h( 'section', null, h( 'h3', null, tx( name ) ), rows );
			const body = h( 'div.set-body', null,
				group( 'set.lang', choice( 'lang', [ 'jz', 'ja', 'zh', 'en' ] ) ),
				group( 'set.sound', slider( 'master', 0, 1, 0.1, percent ), slider( 'music', 0, 1, 0.1, percent ), slider( 'sfx', 0, 1, 0.1, percent ) ),
				group( 'set.view', choice( 'quality', [ 'auto', 'low', 'mid', 'high' ] ), document.fullscreenEnabled ? full() : null, toggle( 'reduceMotion' ), toggle( 'reduceFlash' ) ),
				group( 'set.control', slider( 'sens', 0.3, 2, 0.1, v => '×' + v.toFixed( 1 ) ), toggle( 'invertY' ), toggle( 'hints' ) ) );
			body.firstChild.firstChild.remove(); // the language row names itself
			el.append( h( 'div.set-sheet', null,
				h( 'h2.mincho', null, tx( 'set.title' ) ),
				body,
				h( 'button.key.solid.set-done', { onclick: close }, tx( 'set.close' ) ) ) );
			body.querySelector( '[aria-pressed="true"]' )?.setAttribute( 'data-first', '' );
			// the lower edge fades while the list goes on below it
			const more = () => body.classList.toggle( 'more', body.scrollTop + body.clientHeight < body.scrollHeight - 2 );
			body.addEventListener( 'scroll', more, { passive: true } );
			const sized = window.ResizeObserver && new ResizeObserver( more );
			sized?.observe( body );
			off.push( () => sized?.disconnect() );
			return { onCancel: close };

		} ) );

	}

	/** The whole screen for the game, or back. Not every phone and not every frame allows it. */
	fullscreen() {

		if ( ! document.fullscreenEnabled ) return;
		this._snd( 'tick' );
		( document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen( { navigationUI: 'hide' } ) )?.catch( noop );

	}

	/** A thin line with a mark on it. Arrows and the d-pad step it, a finger drags it. */
	_slider( { min, max, step, label, format, get, put } ) {

		const fill = h( 'i' ), out = h( 'output.num.dot' );
		const track = h( 'span.track', null, fill );
		const el = h( 'div.slider', { role: 'slider', tabindex: 0, 'aria-label': label, 'aria-valuemin': min, 'aria-valuemax': max }, track, out );
		const snap = v => Math.round( clamp( Math.round( ( v - min ) / step ) * step + min, min, max ) * 100 ) / 100;
		const draw = () => {

			const v = get();
			el.style.setProperty( '--k', ( v - min ) / ( max - min ) );
			out.textContent = format( v );
			el.setAttribute( 'aria-valuenow', v );
			el.setAttribute( 'aria-valuetext', format( v ) );

		};

		const to = v => {

			put( snap( v ) );
			draw();

		};

		el._step = d => to( get() + d * step );
		const at = ev => {

			const b = track.getBoundingClientRect();
			to( min + clamp( ( ev.clientX - b.left ) / b.width, 0, 1 ) * ( max - min ) );

		};

		let from = null; // a finger may only be scrolling the list: the mark follows once it goes sideways, or when it is lifted again
		el.addEventListener( 'pointerdown', ev => {

			try {

				el.setPointerCapture( ev.pointerId );

			} catch ( e ) { /* the pointer is already gone */ }

			el.focus( { preventScroll: true } );
			from = ev.pointerType === 'touch' && el.closest( '.set-body' ) ? ev.clientX : null;
			if ( from === null ) at( ev );

		} );
		el.addEventListener( 'pointermove', ev => {

			if ( from !== null && Math.abs( ev.clientX - from ) > 6 ) from = null;
			if ( from === null && el.hasPointerCapture( ev.pointerId ) ) at( ev );

		} );
		el.addEventListener( 'pointerup', ev => {

			if ( from !== null ) at( ev );
			from = null;

		} );
		draw();
		return { el, draw };

	}

	/** A finished photograph. Saving may be refused by the page around us, so the picture itself can be kept too. */
	print( { url, name = 'photo.jpg', width = 16, height = 9 } = {} ) {

		return this._once( 'print', () => this._screen( 'print', 'pr.title', ( el, done ) => {

			const img = h( 'img', { src: url, alt: plain( 'pr.title' ), draggable: false } );
			img.addEventListener( 'contextmenu', e => e.stopPropagation() );
			img.style.aspectRatio = `${ width } / ${ height }`;
			const close = () => {

				this._snd( 'close' );
				done();
				setTimeout( () => URL.revokeObjectURL( url ), 60000 );

			};

			const save = () => {

				this._snd( 'tick' );
				const a = h( 'a', { href: url, download: name } );
				document.body.append( a );
				a.click();
				a.remove();

			};

			el.append( h( 'figure.pr-photo', { style: `--w:${ width };--h:${ height }` }, img ),
				h( 'div.pr-side', null,
					h( 'p.pr-hint', null, tx( 'pr.hint' ) ),
					h( 'div.row', null,
						h( 'button.key', { onclick: close }, tx( 'pr.close' ) ),
						h( 'button.key.solid', { 'data-first': true, onclick: save }, tx( 'pr.save' ) ) ) ) );
			this._snd( 'print' );
			return { onCancel: close };

		} ) );

	}

	// ------------------------------------------------ photo mode

	get photoMode() {

		return !! this._photo && this._top === this._photo.layer;

	}

	/**
	 * A camera over the living scene: the canvas still gets drags and the wheel.
	 * onChange( key, value ) with key 'fov' (degrees) | 'dof' 0..1 | 'exposure' (factor) | 'roll' (degrees) | 'pose' (count).
	 */
	photo( { on = true, values, onShutter, onExit, onChange } = {} ) {

		if ( ! on ) {

			const p = this._photo;
			if ( ! p ) return;
			this._photo = null;
			this.root.removeAttribute( 'data-photo' );
			this._pop( p.layer );
			return;

		}

		if ( this._photo ) return;
		const v = { fov: 45, dof: 0.3, exposure: 1, roll: 0, ...values };
		let pose = 0;
		const el = h( 'div.modal.photo', { role: 'dialog', 'aria-label': plain( 'pause.photo' ) } );
		const slider = ( key, min, max, step, format ) => {

			const s = this._slider( { min, max, step, label: plain( 'ph.' + key ), format, get: () => v[ key ], put: n => {

				if ( n === v[ key ] ) return;
				v[ key ] = n;
				onChange?.( key, n );

			} } );
			return h( 'div.ph-row', null, h( 'span', null, tx( 'ph.' + key ) ), s.el );

		};

		const exit = () => {

			this.photo( { on: false } );
			this._snd( 'close' );
			onExit?.();

		};

		const hide = flag => {

			el.classList.toggle( 'bare', flag );
			if ( flag ) document.activeElement?.blur();
			else if ( this.device !== 'touch' ) this._focus( shutter );

		};

		const flash = h( 'i.ph-flash', { 'aria-hidden': 'true' } );
		const shoot = () => {

			this._snd( 'print' );
			flash.classList.remove( 'go' );
			reflow( flash );
			if ( ! settings.reduceFlash ) flash.classList.add( 'go' );
			onShutter?.();

		};

		const shutter = h( 'button.ph-shutter', { 'data-first': true, 'aria-label': plain( 'ph.shutter' ), onclick: shoot }, h( 'i' ), tx( 'ph.shutter' ) );
		el.append(
			h( 'i.ph-frame', { 'aria-hidden': 'true' } ),
			h( 'div.ph-controls', null,
				h( 'div.ph-sliders', null,
					slider( 'fov', 20, 70, 5, n => Math.round( n ) + '°' ),
					slider( 'dof', 0, 1, 0.1, n => Math.round( n * 100 ) + '' ),
					slider( 'exposure', 0.5, 1.5, 0.1, n => ( n > 1 ? '+' : n < 1 ? '−' : '±' ) + Math.abs( n - 1 ).toFixed( 1 ) ),
					slider( 'roll', - 20, 20, 2, n => Math.round( n ) + '°' ) ),
				h( 'div.ph-actions', null,
					h( 'button.key', { onclick: () => {

						this._snd( 'tick' );
						onChange?.( 'pose', ++ pose );

					} }, tx( 'ph.pose' ) ),
					h( 'button.key', { onclick: () => hide( true ) }, tx( 'ph.hide' ) ),
					shutter,
					h( 'button.key', { onclick: exit }, tx( 'ph.exit' ) ) ) ),
			h( 'button.ph-back', { 'aria-label': plain( 'back' ), tabindex: - 1, onclick: () => hide( false ) }, tx( 'back' ) ),
			flash );
		this.root.setAttribute( 'data-photo', '' );
		const bare = () => el.classList.contains( 'bare' );
		const layer = this._push( el, {
			onCancel: () => bare() ? hide( false ) : exit(),
			onAct: a => {

				if ( ! bare() || a === 'cancel' ) return false;
				if ( a === 'confirm' ) shoot();
				else hide( false );
				return true;

			},
			onConfirm: shoot, // after a drag nothing has the focus
			keys: { KeyP: exit, KeyH: () => hide( ! bare() ) },
			first: this.device === 'touch' ? null : shutter
		} );
		this._photo = { layer };
		this._snd( 'open' );

	}

}

// what an ending looks like when the game has no picture for it: ivory line on the night
const vignette = body => `<svg viewBox="0 0 400 400" aria-hidden="true">${ body }<path class="wet" d="M70 330h90M190 338h150M120 352h70M230 356h60M160 368h90"/></svg>`;
const CAT_AT = ( x, y ) => `<path class="fill" transform="translate(${ x } ${ y })" d="M0 60C-2 40 6 30 14 26L12 4l12 10q6-2 12 0L48 4l-2 22c8 6 12 18 10 34zM54 58c20 4 22-18 14-22 14-2 20 30-12 30z"/>`;
const UMBRELLA = 'M70 170C80 40 320 40 330 170q-22-18-43 0q-22-18-43 0q-22-18-44 0q-22-18-43 0q-22-18-43 0q-22-18-44 0zM200 73V56M200 73q-60 30-71 97M200 73q-20 40-28 97M200 73q20 40 28 97M200 73q60 30 71 97M200 170v130q-2 22-24 14';
const VIGNETTES = {
	plain: vignette( '<path d="M140 190h120l-10 130H150zM168 190v-18a32 32 0 0 1 64 0v18"/><path class="gold" d="M186 236h28l-6 30h-16zM182 236q18-14 36 0"/>' ),
	umbrella: vignette( `<path d="${ UMBRELLA }"/>` + CAT_AT( 214, 254 ) ),
	together: vignette( `<path d="${ UMBRELLA }" transform="rotate(9 200 200)"/>` + CAT_AT( 226, 256 ) + '<circle class="fill" cx="138" cy="202" r="21"/><path class="fill" d="M112 320l10-86q16-12 32 0l12 86z"/>' )
};

const DRINKS = { water: 'bottle', cocoa: 'can', corn: 'can', coldbrew: 'tall', latte: 'tall' };

// shown when the game hands over no cover pictures
const COVERS = [
	{ cls: 'cat', name: 'mag.c1', line: 'mag.c1.line', no: '12' },
	{ cls: 'rain', name: 'mag.c2', line: 'mag.c2.line', no: '6' },
	{ cls: 'night', name: 'mag.c3', line: 'mag.c3.line', no: '23' }
];

const TILT = [ - 8, 5, - 3, 9, - 6, 4, - 10, 7, - 4, 6 ];

// one little drawing per stamp, in the order of STAMPS
const GLYPHS = [
	'M10 15h12l-1 10H11zM13 15v-2a3 3 0 0 1 6 0v2', // errand: the bag
	'M11 22c-2-6 0-8 0-11l4 4h2l4-4c0 3 2 5 0 11q-5 4-10 0zM14 19h.1M18 19h.1', // petted
	'M10 14c0-2.5 12-2.5 12 0s-12 2.500-12 0v9c0 2.500 12 2.500 12 0v-9', // the can
	'M7 17a9 8 0 0 1 18 0zM16 9V7.500M16 17v7a2 2 0 0 1-4 0', // umbrella
	'M7 16a9 8 0 0 1 18 0zM16 16v9M11 25v-4M21 25v-3', // two under it
	'M7 22c0-7 5-9 9-11 4 2 9 4 9 11q-9 4-18 0zM16 11v5M13 13l1.500 4M19 13l-1.500 4', // pork bun
	'M16 8q5 6.500 5 10a5 5 0 0 1-10 0q0-3.500 5-10zM7 25q9 3 18 0', // puddle
	'M11 15h10v11H11zM13.500 12q-1.500-2 0-4M18.500 12q-1.500-2 0-4', // hot can
	'M16 12q-4-3-9-1v13q5-2 9 1 4-3 9-1V11q-5-2-9 1zM16 12v13', // magazine
	'M20 8a9 9 0 1 0 4 15.500A8 8 0 0 1 20 8z' // dry: a clear moon
];

const stampSvg = i => `<svg viewBox="0 0 32 32"><circle cx="16" cy="16" r="14.5"/><circle cx="16" cy="16" r="12.3" class="thin"/><path d="${ GLYPHS[ i ] || '' }"/></svg>`;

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
