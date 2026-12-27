// Settings and progress. Both survive a reload where the browser allows storage and quietly fall back
// to memory where it does not (a sandboxed iframe throws on the first touch of localStorage).

// games on the same host share one localStorage, so the names begin with the game's own
const KEY_SETTINGS = 'rainy-konbini.settings.1';
const KEY_PROGRESS = 'rainy-konbini.progress.1';

const num = ( lo, hi ) => v => typeof v === 'number' && isFinite( v ) ? Math.min( hi, Math.max( lo, v ) ) : undefined;
const bool = v => typeof v === 'boolean' ? v : undefined;
const oneOf = ( ...list ) => v => list.includes( v ) ? v : undefined;

// The first visit speaks the visitor's language: Japanese alone, Japanese with Chinese underneath ( the way the game was
// written ), or English for everybody else. Later visits keep what was chosen in the settings.
function visitorLanguage() {

	for ( const l of navigator.languages && navigator.languages.length ? navigator.languages : [ navigator.language || '' ] ) {

		if ( /^ja\b/i.test( l ) ) return 'ja';
		if ( /^(zh|yue)\b/i.test( l ) ) return 'jz';

	}

	return 'en';

}

// key: [ default, validator ] – a validator returns the cleaned value, or undefined to reject it
const SCHEMA = {
	lang: [ visitorLanguage(), oneOf( 'jz', 'ja', 'zh', 'en' ) ],
	master: [ 0.8, num( 0, 1 ) ],
	music: [ 0.7, num( 0, 1 ) ],
	sfx: [ 0.9, num( 0, 1 ) ],
	quality: [ 'auto', oneOf( 'auto', 'low', 'mid', 'high' ) ],
	sens: [ 1, num( 0.3, 2 ) ],
	invertY: [ false, bool ],
	reduceMotion: [ false, bool ],
	reduceFlash: [ false, bool ],
	hints: [ true, bool ]
};

function read( key ) {

	try {

		const o = JSON.parse( localStorage.getItem( key ) );
		return o && typeof o === 'object' ? o : {};

	} catch ( e ) {

		return {};

	}

}

function write( key, value ) {

	try {

		localStorage.setItem( key, JSON.stringify( value ) );

	} catch ( e ) { /* storage refused: this visit lives in memory */ }

}

// ---------------------------------------------------------------- settings

const savedSettings = read( KEY_SETTINGS );

/** Plain object. Read it freely; change it through setSetting() so that listeners hear about it. */
export const settings = {};

for ( const key in SCHEMA ) {

	const [ initial, clean ] = SCHEMA[ key ];
	const v = clean( savedSettings[ key ] );
	settings[ key ] = v === undefined ? initial : v;

}

const listeners = new Set();

/** @returns {Function} unsubscribe */
export function onSetting( fn ) {

	listeners.add( fn );
	return () => listeners.delete( fn );

}

export function setSetting( key, value ) {

	if ( ! ( key in SCHEMA ) ) return;
	const v = SCHEMA[ key ][ 1 ]( value );
	if ( v === undefined || v === settings[ key ] ) return;
	settings[ key ] = v;
	write( KEY_SETTINGS, settings );
	for ( const fn of [ ...listeners ] ) fn( key, v );

}

// ---------------------------------------------------------------- progress

function cleanProgress( o ) {

	const stamps = {};
	if ( o.stamps && typeof o.stamps === 'object' ) for ( const id in o.stamps ) if ( o.stamps[ id ] === true ) stamps[ id ] = true;
	const time = o.best && num( 0, 1e6 )( o.best.time );
	return {
		stamps,
		runs: Math.floor( num( 0, 1e6 )( o.runs ) || 0 ),
		best: { time: time === undefined || time === null ? null : time },
		lastEnding: typeof o.lastEnding === 'string' ? o.lastEnding : null
	};

}

let saveQueued = false;

/** Written automatically after any change; call it only to force the write right now. */
export function saveProgress() {

	saveQueued = false;
	write( KEY_PROGRESS, progress );

}

// `progress.runs ++` or `progress.best.time = 84` is all the game has to write: the proxy saves once per tick
function watch( o ) {

	return new Proxy( o, {
		get: ( target, key ) => {

			const v = target[ key ];
			return v && typeof v === 'object' ? watch( v ) : v;

		},
		set: ( target, key, v ) => {

			target[ key ] = v;
			queueSave();
			return true;

		},
		deleteProperty: ( target, key ) => {

			delete target[ key ];
			queueSave();
			return true;

		}
	} );

}

function queueSave() {

	if ( saveQueued ) return;
	saveQueued = true;
	queueMicrotask( saveProgress );

}

/** { stamps:{id:true}, runs, best:{time}, lastEnding } */
export const progress = watch( cleanProgress( read( KEY_PROGRESS ) ) );

/** @returns {boolean} true when the stamp is new */
export function addStamp( id ) {

	if ( progress.stamps[ id ] ) return false;
	progress.stamps[ id ] = true;
	return true;

}
