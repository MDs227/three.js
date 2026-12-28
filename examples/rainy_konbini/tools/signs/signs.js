// All signage of the shop and the street around it, drawn as SVG at final atlas size.
// build_signs.mjs opens signs.html, takes every sign at 4x, scales it down and packs the atlas.
// First half: palette, fonts, a small Japanese typesetter, brand parts, photos. Second half: the signs.

const C = {
	navy: '#21406f', deep: '#172d4d', gold: '#e9c46a', teal: '#4f9a97', ivory: '#f6f2e7', paper: '#faf7ee',
	ink: '#2b2f36', red: '#b8433a', moon: '#f1dfae', sand: '#e8dfca', grey: '#85898b', line: '#cfc9b8'
};

// ---------------------------------------------------------------- fonts

// key: [ family, fontsource package, weights ]
const FACES = {
	maru: [ 'Zen Maru Gothic', 'zen-maru-gothic', [ 500, 700, 900 ] ],
	kaku: [ 'Zen Kaku Gothic New', 'zen-kaku-gothic-new', [ 400, 500, 700, 900 ] ],
	noto: [ 'Noto Sans JP', 'noto-sans-jp', [ 500, 700, 900 ] ],
	dela: [ 'Dela Gothic One', 'dela-gothic-one', [ 400 ] ],
	antique: [ 'Zen Antique', 'zen-antique', [ 400 ] ],
	decol: [ 'Kaisei Decol', 'kaisei-decol', [ 500, 700 ] ],
	yusei: [ 'Yusei Magic', 'yusei-magic', [ 400 ] ]
};

async function loadFonts( base ) {

	const jobs = [];
	for ( const [ family, pkg, weights ] of Object.values( FACES ) ) for ( const w of weights ) {

		for ( const [ subset, range ] of [ [ 'japanese', 'U+2010-FFFF' ], [ 'latin', 'U+0000-00FF' ] ] ) {

			const face = new FontFace( family, `url(${ base }/${ pkg }/files/${ pkg }-${ subset }-${ w }-normal.woff2)`, { weight: w, unicodeRange: range } );
			document.fonts.add( face );
			jobs.push( face.load() );

		}

	}

	await Promise.all( jobs );

}

// ---------------------------------------------------------------- typesetter
// Japanese display type is set tight: the side bearings of every glyph are cut by a ratio (k), then the
// line is tracked evenly (tr). Lines start and end on the ink, not on the em box.

const cv = document.createElement( 'canvas' ).getContext( '2d' );
const memo = new Map();
const PUNCT = '、。，．・「」『』（）〜…：！？';
const TURNED = 'ー〜…（）「」『』、。：';

const log = []; // ink boxes of all text drawn since the last reset, for the bounds check

function ink( s, f, w ) {

	const key = f + w + s;
	let m = memo.get( key );
	if ( ! m ) {

		cv.font = `${ w } 400px "${ FACES[ f ][ 0 ] }"`;
		const q = cv.measureText( s );
		m = { adv: q.width / 400, l: - q.actualBoundingBoxLeft / 400, r: ( q.width - q.actualBoundingBoxRight ) / 400, up: q.actualBoundingBoxAscent / 400, dn: q.actualBoundingBoxDescent / 400 };
		if ( ! s.trim() ) m = { adv: m.adv, l: 0, r: 0, up: 0, dn: 0 };
		memo.set( key, m );

	}

	return m;

}

const esc = s => s.replace( /&/g, '&amp;' ).replace( /</g, '&lt;' );
const n = v => Math.round( v * 100 ) / 100;

/** width of a set line in px */
function wide( size, str, o ) {

	return layout( str, o ).total * size;

}

function layout( str, { f = 'kaku', w = 700, tr = 0, k = 0.4, kern = [] } = {} ) {

	const runs = str.match( /[\u0020-\u024f]+|./gu ) || [];
	const out = [];
	let pen = 0, end = 0, up = 0, dn = 0, prev = null;
	for ( const s of runs ) {

		const latin = s.charCodeAt( 0 ) < 0x250, m = ink( s, f, w ), len = [ ...s ].length;
		const cut = latin ? 0 : PUNCT.includes( s ) ? Math.min( 1, k + 0.3 ) : k;
		if ( ! prev ) pen = - m.l;
		else {

			pen -= m.l * cut;
			if ( latin !== prev.latin && ! PUNCT.includes( s ) && ! PUNCT.includes( prev.s ) ) pen += 0.05;
			pen += kern[ out.length ] || 0;

		}

		out.push( { s, x: pen, latin } );
		end = pen + m.adv - m.r + ( latin ? ( len - 1 ) * tr : 0 );
		pen += m.adv + ( latin ? len : 1 ) * tr - m.r * cut;
		up = Math.max( up, m.up );
		dn = Math.max( dn, m.dn );
		prev = { s, latin };

	}

	return { out, total: end, up, dn };

}

/** horizontal line; y is the baseline, a = anchor s|m|e */
function T( x, y, size, str, o = {} ) {

	const { f = 'kaku', w = 700, c = C.navy, a = 's', tr = 0, op = 1, x2 = '' } = o;
	const L = layout( str, o );
	const x0 = x - ( a === 'm' ? L.total / 2 : a === 'e' ? L.total : 0 ) * size;
	log.push( { str, box: [ x0, y - L.up * size, x0 + L.total * size, y + L.dn * size ] } );
	const sp = L.out.map( q => `<tspan x="${ n( x0 + q.x * size ) }"${ q.latin && tr ? ` letter-spacing="${ n( tr * size ) }"` : '' }>${ esc( q.s ) }</tspan>` ).join( '' );
	return `<text y="${ n( y ) }" font-family="${ FACES[ f ][ 0 ] }" font-weight="${ w }" font-size="${ n( size ) }" fill="${ c }"${ op < 1 ? ` opacity="${ op }"` : '' } ${ x2 }>${ sp }</text>`;

}

/** vertical line; x is the middle of the column, y the top of the ink; [30] sets digits upright side by side */
function V( x, y, size, str, o = {} ) {

	const { f = 'kaku', w = 700, c = C.navy, tr = 0, k = 0.4, op = 1 } = o;
	const cells = str.match( /\[[^\]]+\]|./gu ) || [];
	let pen = y / size, first = true, end = 0, sp = '', x0 = 1e9, x1 = - 1e9;
	for ( let s of cells ) {

		const tcy = s[ 0 ] === '[';
		if ( tcy ) s = s.slice( 1, - 1 );
		const m = ink( s, f, w );
		let top, bot, px, fs = 1;
		if ( tcy ) {

			fs = Math.min( 1, 0.98 / ( m.adv - m.l - m.r ) );
			top = bot = 0.06;
			px = x / size - ( ( m.adv + m.l - m.r ) / 2 ) * fs;

		} else {

			const turned = TURNED.includes( s );
			top = turned ? m.l : 0.88 - m.up;
			bot = turned ? m.r : 0.12 - m.dn;
			px = x / size - 0.5;

		}

		const cut = PUNCT.includes( s ) ? Math.min( 1, k + 0.3 ) : k;
		if ( s === '　' ) { pen += 0.6; continue; }
		const h = tcy ? m.up * fs + 0.12 : 1;
		pen -= first ? top : top * cut;
		const base = tcy ? pen + 0.06 + m.up * fs : pen + 0.88;
		sp += tcy
			? `<text x="${ n( px * size ) }" y="${ n( base * size ) }" font-size="${ n( size * fs ) }">${ esc( s ) }</text>`
			: `<text x="${ n( px * size ) }" y="${ n( base * size ) }" font-size="${ n( size ) }" style="font-feature-settings:'vert'">${ esc( s ) }</text>`;
		end = pen + h - bot;
		pen += h - bot * cut + tr;
		x0 = Math.min( x0, x / size - 0.5 );
		x1 = Math.max( x1, x / size + 0.5 );
		first = false;

	}

	log.push( { str, vertical: true, box: [ x0 * size + size * 0.06, y, x1 * size - size * 0.06, end * size ] } );
	return `<g font-family="${ FACES[ f ][ 0 ] }" font-weight="${ w }" fill="${ c }"${ op < 1 ? ` opacity="${ op }"` : '' }>${ sp }</g>`;

}

/** height of a set column in px */
function tall( size, str, o ) {

	V( 0, 0, size, str, o );
	return log.pop().box[ 3 ];

}

// ---------------------------------------------------------------- shapes

const R = ( x, y, w, h, fill, rx = 0, x2 = '' ) => `<rect x="${ x }" y="${ y }" width="${ w }" height="${ h }"${ rx ? ` rx="${ rx }"` : '' } fill="${ fill }" ${ x2 }/>`;
const O = ( x, y, r, fill, x2 = '' ) => `<circle cx="${ x }" cy="${ y }" r="${ r }" fill="${ fill }" ${ x2 }/>`;
const P = ( d, fill, x2 = '' ) => `<path d="${ d }" fill="${ fill }" ${ x2 }/>`;
const S = ( d, c, w, x2 = '' ) => `<path d="${ d }" fill="none" stroke="${ c }" stroke-width="${ w }" ${ x2 }/>`;
const G = ( t, ...s ) => `<g transform="${ t }">${ s.join( '' ) }</g>`;
const box = ( x, y, w, h, c, lw = 1, rx = 0 ) => `<rect x="${ x + lw / 2 }" y="${ y + lw / 2 }" width="${ w - lw }" height="${ h - lw }" rx="${ rx }" fill="none" stroke="${ c }" stroke-width="${ lw }"/>`;

/** seeded random numbers, so that a rebuild gives the same sheet */
function random( a ) {

	return () => {

		a = a + 0x6d2b79f5 | 0;
		let t = Math.imul( a ^ a >>> 15, 1 | a );
		t = t + Math.imul( t ^ t >>> 7, 61 | t ) ^ t;
		return ( ( t ^ t >>> 14 ) >>> 0 ) / 4294967296;

	};

}

let uid = 0;
const id = () => 'd' + ( ++ uid );

// ---------------------------------------------------------------- brand

/** crescent, bulge to the lower right, as printed on the shop's own cups and labels */
function crescent( cx, cy, r, fill = C.gold ) {

	const a = r * 0.05, R1 = r * 0.63, b = - r * 0.175, R2 = r * 0.55;
	const d = ( a - b ) * Math.SQRT2, t = ( R1 * R1 - R2 * R2 + d * d ) / ( 2 * d ), h = Math.sqrt( R1 * R1 - t * t );
	const mx = a - t / Math.SQRT2, my = a - t / Math.SQRT2, q = h / Math.SQRT2;
	const p = ( x, y ) => `${ n( cx + x ) } ${ n( cy + y ) }`;
	return P( `M${ p( mx + q, my - q ) }A${ n( R1 ) } ${ n( R1 ) } 0 1 1 ${ p( mx - q, my + q ) }A${ n( R2 ) } ${ n( R2 ) } 0 1 0 ${ p( mx + q, my - q ) }Z`, fill );

}

const mark = ( cx, cy, r, disc = C.navy, moon = C.gold ) => O( cx, cy, r, disc ) + crescent( cx, cy, r, moon );

const NAME = 'ツキマート', BRAND = { f: 'maru', w: 900, k: 1, tr: 0.21, kern: [ 0, 0.01, 0, 0, - 0.005 ] }; // spaced ink to ink, by eye
const name = ( x, y, size, o = {} ) => T( x, y, size, NAME, { ...BRAND, ...o } );
/** small signature: mark and name on one line; x is the left edge (or the middle / right edge), y the baseline */
function sign( x, y, size, { c = C.navy, disc = c, moon = C.gold, a = 's', w = 900 } = {} ) {

	const o = { ...BRAND, w, tr: 0.16, c }, tw = wide( size, NAME, o ), r = size * 0.62, gap = size * 0.42, all = r * 2 + gap + tw;
	const x0 = x - ( a === 'm' ? all / 2 : a === 'e' ? all : 0 );
	return mark( x0 + r, y - size * 0.375, r, disc, moon ) + T( x0 + r * 2 + gap, y, size, NAME, o );

}

/** the chain's three lines; heights navy : gold : teal */
const lines3 = ( x, y, w, [ a, b, c ], gap, cols = [ C.navy, C.gold, C.teal ] ) => R( x, y, w, a, cols[ 0 ] ) + R( x, y + a + gap, w, b, cols[ 1 ] ) + R( x, y + a + b + gap * 2, w, c, cols[ 2 ] );

/** price: ¥ + figures, with 税込 (and から) stacked small behind them; x is left edge, middle or right edge */
function price( x, y, size, value, { c = C.navy, a = 's', from = false, sub = c, w = 900, tax = 0.25 } = {} ) {

	const o = { f: 'kaku', w, tr: - 0.012 }, yen = size * 0.68;
	const wy = wide( yen, '¥', o ), wd = wide( size, String( value ), o ), g1 = size * 0.05, g2 = size * 0.13;
	const ts = size * tax, ws = wide( ts, '（税込）', { w: 700, k: 0.5 } ), wf = from ? wide( size * 0.36, 'から', { w: 900 } ) : 0;
	const all = wy + g1 + wd + g2 + Math.max( ws, wf );
	const x0 = x - ( a === 'm' ? all / 2 : a === 'e' ? all : 0 ), xs = x0 + wy + g1 + wd + g2;
	return T( x0, y, yen, '¥', { ...o, c } ) + T( x0 + wy + g1, y, size, String( value ), { ...o, c } )
		+ ( from ? T( xs, y, size * 0.36, 'から', { w: 900, c } ) + T( xs, y - size * 0.44, ts, '（税込）', { w: 700, k: 0.5, c: sub } )
			: T( xs, y, ts, '（税込）', { w: 700, k: 0.5, c: sub } ) );

}

// ---------------------------------------------------------------- photos

const NAMES = [ 'nikuman', 'oden', 'karaage', 'coffee', 'pudding', 'onigiri', 'tea', 'melonpan', 'umbrella', 'catfood', 'softcream', 'cocoa' ];
const PHOTO = {};

async function loadPhotos( base ) {

	const rects = ( await ( await fetch( `${ base }/rects.json` ) ).json() ).food;
	const sheet = await createImageBitmap( await ( await fetch( `${ base }/food.png` ) ).blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' } );
	await Promise.all( NAMES.map( async ( name, i ) => {

		const [ x, y, w, h ] = rects[ i ], pad = 2;
		const can = new OffscreenCanvas( w + pad * 2, h + pad * 2 ), c = can.getContext( '2d', { willReadFrequently: true } );
		c.drawImage( sheet, x - pad, y - pad, w + pad * 2, h + pad * 2, 0, 0, w + pad * 2, h + pad * 2 );
		const im = c.getImageData( 0, 0, can.width, can.height ), p = im.data;
		// the source mattes keep a ghost of the steam; cut it, we set the products on our own grounds
		const lo = name === 'nikuman' || name === 'oden' ? 120 : 16;
		for ( let k = 3; k < p.length; k += 4 ) p[ k ] = Math.max( 0, Math.min( 255, ( p[ k ] - lo ) * 255 / ( 246 - lo ) ) );
		largestPiece( p, can.width, can.height );
		c.putImageData( im, 0, 0 );
		// enlarge with a good filter first: the page then only ever scales photos down
		const big = new OffscreenCanvas( can.width * 3, can.height * 3 ), b = big.getContext( '2d' );
		b.imageSmoothingQuality = 'high';
		b.drawImage( can, 0, 0, big.width, big.height );
		const url = URL.createObjectURL( await big.convertToBlob() );
		const img = new Image();
		img.src = url;
		await img.decode();
		PHOTO[ name ] = { url, w: can.width, h: can.height };

	} ) );

}

/** clears everything that is not connected to the largest shape (bits of neighbours inside the crop) */
function largestPiece( p, w, h ) {

	const seen = new Int32Array( w * h ), size = [ 0 ], stack = [];
	for ( let i = 0; i < w * h; i ++ ) {

		if ( seen[ i ] || p[ i * 4 + 3 ] < 24 ) continue;
		const tag = size.length;
		size.push( 0 );
		stack.push( i );
		seen[ i ] = tag;
		while ( stack.length ) {

			const j = stack.pop(), x = j % w;
			size[ tag ] ++;
			for ( const q of [ x > 0 ? j - 1 : - 1, x < w - 1 ? j + 1 : - 1, j - w, j + w ] ) if ( q >= 0 && q < w * h && ! seen[ q ] && p[ q * 4 + 3 ] >= 24 ) { seen[ q ] = tag; stack.push( q ); }

		}

	}

	const keep = size.indexOf( Math.max( ...size ) );
	for ( let i = 0; i < w * h; i ++ ) if ( seen[ i ] !== keep ) p[ i * 4 + 3 ] = 0;

}

/** product photo, width w, x/y = top left; look = css filter */
function photo( name, x, y, w, { rot = 0, look = '' } = {} ) {

	const q = PHOTO[ name ], h = w * q.h / q.w;
	return `<image href="${ q.url }" x="${ n( x ) }" y="${ n( y ) }" width="${ n( w ) }" height="${ n( h ) }"${ rot ? ` transform="rotate(${ rot } ${ n( x + w / 2 ) } ${ n( y + h / 2 ) })"` : '' }${ look ? ` style="filter:${ look }"` : '' }/>`;

}

/** soft contact shadow */
function shadow( cx, cy, rx, ry, op = 0.35, c = '#2a2418', soft = 0.35 ) {

	const i = id();
	return `<filter id="${ i }" x="-50%" y="-150%" width="200%" height="400%"><feGaussianBlur stdDeviation="${ n( rx * soft * 0.35 ) } ${ n( ry * soft ) }"/></filter><ellipse cx="${ cx }" cy="${ cy }" rx="${ rx }" ry="${ ry }" fill="${ c }" opacity="${ op }" filter="url(#${ i })"/>`;

}

/** steam for dark grounds: stretched noise inside a soft oval */
function steam( x, y, w, h, op, seed = 3 ) {

	const i = id();
	return `<filter id="${ i }" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="${ n( 2.6 / w ) } ${ n( 1.1 / h ) }" numOctaves="3" seed="${ seed }"/><feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  2.6 1.2 0 0 -1.55"/><feComposite in2="SourceGraphic" operator="in"/><feGaussianBlur stdDeviation="${ n( w * 0.012 ) }"/></filter>`
		+ `<radialGradient id="${ i }g" cx=".5" cy=".62"><stop offset="0" stop-color="#fff"/><stop offset=".45" stop-color="#fff" stop-opacity=".62"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>`
		+ `<g filter="url(#${ i })" opacity="${ op }">${ R( x, y, w, h, `url(#${ i }g)` ) }</g>`;

}

// ================================================================ signs

const SIGNS = {};
/** key, size in metres, size in atlas pixels, drawing; alpha = not a full rectangle */
const def = ( key, mw, mh, pw, ph, draw, o = {} ) => { SIGNS[ key ] = { m: [ mw, mh ], px: [ pw, ph ], draw, alpha: false, ...o }; };

// ---------------------------------------------------------------- fascia and pylon

def( 'fascia_logo', 6.4, 0.86, 1600, 215, ( W, H ) => {

	const size = 112, tw = wide( size, NAME, BRAND ), r = 65, gap = 40;
	const x = ( W - ( r * 2 + gap + tw ) ) / 2, tx = x + r * 2 + gap;
	return R( 0, 0, W, H, C.ivory ) + mark( x + r, 107.5, r ) + name( tx, 136, size )
		+ T( tx + 2, 171, 21, 'TSUKI MART', { f: 'maru', w: 700, tr: 0.5 } );

} );

def( 'fascia_stripe', 2.0, 0.86, 96, 215, ( W, H ) => R( 0, 0, W, H, C.ivory ) + lines3( 0, 68, W, [ 22, 11, 22 ], 12 ) );

def( 'pylon', 1.96, 2.94, 400, 600, ( W, H ) =>
	R( 0, 0, W, H, C.ivory )
	+ mark( 200, 120, 78 )
	+ name( 200, 278, 66, { a: 'm' } )
	+ T( 200, 309, 15, 'TSUKI MART', { a: 'm', f: 'maru', w: 700, tr: 0.55 } )
	+ lines3( 0, 336, W, [ 10, 5, 10 ], 6 )
	+ R( 0, 384, W, 108, C.navy )
	+ T( 200, 461, 63, '24時間営業', { a: 'm', c: C.ivory, w: 900, k: 0.6, tr: 0.02 } )
	+ R( 34, 514, 64, 64, C.navy, 6 ) + T( 66, 563.5, 50, 'P', { a: 'm', c: C.ivory, w: 900 } )
	+ T( 113, 541, 27, '駐車場' ) + T( 113, 576, 29, '4台', { w: 900 } )
	+ R( 217, 516, 1, 60, C.line )
	+ T( 239, 541, 28, 'ATM', { w: 900, tr: 0.05 } ) + T( 239, 575, 27, '宅配便', { w: 700, tr: 0.02 } ) );

// ---------------------------------------------------------------- inside: hanging signs and headers

// pictograms on a 48 grid, centred on 0,0; f = figure, b = the disc behind it (used for cut-outs)
const ICON = {
	drink: ( f, b ) => R( - 4, - 17, 8, 4.5, f, 1 ) + P( 'M-3.6-11h7.2v3.4c0 3 4.6 4.4 4.6 9.4v11.4a3 3 0 0 1-3 3h-10.4a3 3 0 0 1-3-3V1.800c0-5 4.600-6.400 4.600-9.400z', f ) + R( - 8.200, 2.6, 16.4, 6.4, b ),
	daily: ( f, b ) => P( 'M-8-1a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v12.500a3 3 0 0 1-3 3h-10a3 3 0 0 1-3-3z', f ) + R( - 2.7, - 11, 5.4, 4, f ) + S( 'M-7.500-13.400h9', f, 3.4, 'stroke-linecap="round"' ) + P( 'M0 .6c2.700 3.300 3.900 5 3.900 6.700a3.900 3.900 0 0 1-7.800 0c0-1.700 1.200-3.400 3.900-6.700z', b ),
	mag: ( f, b ) => P( 'M-1.200-8.700c-3.500-2.500-8.300-3.300-14.300-2.800v20.400c6-.5 10.800.3 14.300 2.800z', f ) + P( 'M1.200-8.700c3.500-2.500 8.300-3.300 14.300-2.800v20.400c-6-.5-10.800.3-14.300 2.800z', f ) + S( 'M4.600-4.600c2.200-.9 4.800-1.300 7.600-1.300M4.600.2c2.200-.9 4.800-1.300 7.600-1.300', b, 1.6 ),
	snack: ( f, b ) => P( 'M-6.600-4.800l-9-5.200v20l9-5.200zM6.600-4.800l9-5.200v20l-9-5.200z', f, 'stroke-linejoin="round" stroke="' + f + '" stroke-width="1.500"' ) + O( 0, 0, 8.800, b ) + O( 0, 0, 7.300, f ) + S( 'M-3.800 2.200a4.400 4.400 0 0 1 4-6', b, 1.700, 'stroke-linecap="round"' ),
	noodle: ( f, b ) => R( - 11.500, - 5.400, 23, 3.400, f, 1 ) + P( 'M-10-.4h20l-2.300 13a2 2 0 0 1-2 1.700h-11.400a2 2 0 0 1-2-1.700z', f ) + S( 'M-4.500-9c-1.700-2 1.700-3.400 0-5.600M.6-9c-1.700-2 1.700-3.400 0-5.600M5.700-9c-1.700-2 1.700-3.400 0-5.600', f, 1.8, 'stroke-linecap="round"' )
};

const aisle = ( key, icon, ja, en ) => def( key, 1.2, 0.32, 300, 80, ( W, H ) =>
	R( 0, 0, W, H, C.ivory ) + R( 0, H - 5, W, 5, C.navy )
	+ O( 45, 37, 25, C.navy ) + G( 'translate(45 37) scale(.94)', ICON[ icon ]( C.ivory, C.navy ) )
	+ T( 83, 41, 30, ja, { f: 'maru', w: 900, k: 0.6, tr: 0.02 } )
	+ T( 84, 60, 10.5, en, { f: 'maru', w: 700, c: C.teal, tr: 0.16 } ) );

aisle( 'ai_drink', 'drink', 'お飲みもの', 'DRINKS' );
aisle( 'ai_daily', 'daily', '日用品', 'DAILY GOODS' );
aisle( 'ai_mag', 'mag', '雑誌', 'MAGAZINES' );
aisle( 'ai_snack', 'snack', 'お菓子', 'SNACKS' );
aisle( 'ai_noodle', 'noodle', 'カップめん', 'INSTANT NOODLES' );

/** Japanese line with its small English behind it, centred together on x */
function pair( x, y, size, ja, small, en, gap, c ) {

	const o = { f: 'maru', w: 900, k: 0.5, tr: 0.09 }, e = { f: 'maru', w: 700, tr: 0.2, c };
	const a = wide( size, ja, o ), x0 = x - ( a + gap + wide( small, en, e ) ) / 2;
	return T( x0, y, size, ja, o ) + T( x0 + a + gap, y - size * 0.035, small, en, e );

}

def( 'hd_fridge', 6.0, 0.24, 1400, 56, ( W, H ) => {

	const side = ( x, ja ) => T( x, 34.5, 17, ja, { f: 'maru', w: 700, a: 'm', c: C.teal, tr: 0.08 } );
	return R( 0, 0, W, H, C.ivory ) + R( 0, H - 4, W, 4, C.teal )
		+ pair( 700, 37, 29, '冷たいお飲みもの', 12, 'COLD DRINKS', 20, C.navy )
		+ side( 120, 'お茶・お水' ) + side( 330, 'コーヒー・紅茶' ) + side( 1050, 'ジュース・炭酸' ) + side( 1270, '牛乳・乳飲料' );

} );

const header = ( key, ja, en ) => def( key, 2.0, 0.18, 420, 38, ( W, H ) => {

	return R( 0, 0, W, H, C.ivory ) + R( 0, H - 3, W, 3, C.navy ) + pair( W / 2, 25, 20, ja, 9.5, en, 14, C.teal );

} );

header( 'hd_sand', 'サンドイッチ', 'SANDWICHES' );
header( 'hd_onigiri', 'おにぎり', 'ONIGIRI' );
header( 'hd_bento', 'お弁当', 'BENTO' );
header( 'hd_sweets', 'スイーツ', 'SWEETS' );

const counter = ( key, ja, en ) => def( key, 0.9, 0.2, 260, 58, ( W, H ) => {

	const o = { f: 'maru', w: 900, k: 0.5, tr: 0.07, c: C.ivory }, e = { f: 'maru', w: 700, tr: 0.18, c: C.gold };
	return R( 0, 0, W, H, C.navy ) + T( W / 2, 34, 26, ja, { ...o, a: 'm' } ) + T( W / 2, 49, 8.5, en, { ...e, a: 'm' } );

} );

counter( 'sg_register', 'レジ', 'REGISTER' );
counter( 'sg_hotsnack', 'ホットスナック', 'HOT SNACKS' );
counter( 'sg_oden', 'おでん', 'ODEN' );
def( 'sg_tobacco', 0.9, 0.2, 260, 58, ( W, H ) =>
	R( 0, 0, W, H, C.navy ) + T( 20, 38, 27, 'たばこ', { f: 'maru', w: 900, k: 0.5, tr: 0.05, c: C.ivory } )
	+ R( 116, 14, 1, 30, C.ivory, 0, 'opacity=".4"' )
	+ T( 130, 27, 14.5, '20歳以上の方に', { w: 700, c: C.ivory, tr: 0.02 } ) + T( 130, 45, 14.5, '限り販売します', { w: 700, c: C.ivory, tr: 0.02 } ) );

/** running figure for the way out, 46 x 46 */
const runner = ( f, b ) => R( 0, 0, 46, 46, f, 2 )
	+ S( 'M21.500 11.500V6.500H40v33h-5.500', b, 2.6 )
	+ O( 27.400, 15, 3.600, b )
	+ S( 'M25.400 21.800l-2 7.600', b, 6.600, 'stroke-linecap="round"' )
	+ S( 'M24.200 20.400l-7.400 1.800-2.600 5.600M27.200 21.200l3.200 5.200 5.200.2', b, 2.9, 'stroke-linecap="round" stroke-linejoin="round"' )
	+ S( 'M21.800 30.200l-5.600 3.600-1 7.400M24.600 30l5 4.200.4 6.600', b, 0, '' )
	+ S( 'M22.400 30l-1.400 5.400-8.800 2.200M24.600 29.600l5.600 4.200-1 7.800', b, 3.500, 'stroke-linecap="round" stroke-linejoin="round"' );

def( 'sg_exit', 0.4, 0.2, 116, 58, ( W, H ) =>
	R( 0, 0, W, H, '#2f8a60' ) + G( 'translate(6 6)', runner( C.ivory, '#2f8a60' ) )
	+ T( 83.500, 31, 17, '非常口', { w: 900, a: 'm', c: C.ivory, k: 0.5 } ) + T( 83.500, 46, 10, 'EXIT', { w: 700, a: 'm', c: C.ivory, tr: 0.16 } ) );

// ---------------------------------------------------------------- menu boards above the counter

def( 'mb_nikuman', 0.9, 0.52, 430, 248, ( W, H ) =>
	R( 0, 0, W, H, C.ivory ) + O( 314, 118, 100, C.moon )
	+ shadow( 318, 212, 66, 8, 0.4 ) + photo( 'nikuman', 208, 57, 210 )
	+ T( 27, 53, 15, 'ふかしたて', { f: 'maru', w: 700, c: C.teal, tr: 0.12 } )
	+ T( 25, 111, 56, '肉まん', { f: 'maru', w: 900, k: 0.6, tr: 0.02 } )
	+ price( 26, 176, 52, 180 )
	+ R( 27, 196, 150, 1, C.navy, 0, 'opacity=".35"' ) + T( 27, 216, 11.5, 'レジにてお申し付けください', { w: 500, c: C.ink, tr: 0.02 } ) );

def( 'mb_coffee', 0.9, 0.52, 430, 248, ( W, H ) =>
	R( 0, 0, W, H, C.navy ) + O( 318, 118, 100, '#31517f' )
	+ shadow( 320, 226, 58, 8, 0.6, '#0a1526' ) + photo( 'coffee', 246, 24, 147 )
	+ T( 27, 53, 15, 'いれたてを、一杯ずつ', { f: 'maru', w: 700, c: C.gold, tr: 0.06 } )
	+ T( 26, 96, 34, 'ホット', { f: 'maru', w: 900, k: 0.6, tr: 0.03, c: C.ivory } ) + T( 26, 135, 34, 'コーヒー', { f: 'maru', w: 900, k: 0.6, tr: 0.03, c: C.ivory } )
	+ price( 26, 192, 48, 120, { c: C.ivory } )
	+ R( 27, 206, 150, 1, C.ivory, 0, 'opacity=".4"' ) + T( 27, 225, 11.5, 'レギュラーサイズ', { w: 500, c: C.ivory, tr: 0.04 } ) );

def( 'mb_oden', 0.9, 0.52, 430, 248, ( W, H ) =>
	R( 0, 0, W, H, C.ivory ) + O( 314, 114, 100, C.moon )
	+ shadow( 312, 216, 88, 10, 0.45 ) + photo( 'oden', 198, 42, 226 )
	+ T( 27, 53, 15, 'だしのしみた', { f: 'maru', w: 700, c: C.teal, tr: 0.12 } )
	+ T( 25, 111, 56, 'おでん', { f: 'maru', w: 900, k: 0.6, tr: 0.02 } )
	+ price( 26, 176, 52, 110, { from: true } )
	+ R( 27, 196, 150, 1, C.navy, 0, 'opacity=".35"' ) + T( 27, 216, 11.5, '大根・たまご・こんにゃく', { w: 500, c: C.ink, tr: 0.02 } ) );

// ---------------------------------------------------------------- posters

def( 'po_message', 0.86, 1.24, 340, 490, ( W, H ) => {

	const o = { w: 500, k: 0.5, tr: 0.1 };
	return R( 0, 0, W, H, C.paper ) + O( 292, 470, 142, '#f1ead7' )
		+ T( 40, 112, 47, '今日も、', o ) + T( 40, 190, 47, 'いい一日を', o ) + T( 40, 268, 47, 'つくろう。', o )
		+ sign( 41, 452, 16 );

} );

def( 'po_nikuman', 0.515, 0.728, 250, 353, ( W, H ) =>
	R( 0, 0, W, H, '#f5ecd9' ) + O( 96, 214, 88, C.moon )
	+ shadow( 102, 295, 56, 7, 0.4 ) + photo( 'nikuman', 6, 160, 183 )
	+ V( 205, 22, 60, '肉まん', { f: 'antique', w: 400, k: 0.75, tr: 0.01 } )
	+ V( 156, 40, 18.5, 'はじめました', { f: 'antique', w: 400, k: 0.5, tr: 0.05 } )
	+ sign( 18, 33, 9.5 )
	+ T( 19, 319, 11.5, 'ふかしたて、', { w: 700, tr: 0.03 } ) + T( 19, 335, 11.5, 'あります。', { w: 700, tr: 0.03 } )
	+ price( 233, 335, 40, 180, { a: 'e' } ) );

def( 'po_oden', 0.515, 0.728, 250, 353, ( W, H ) =>
	R( 0, 0, W, H, C.deep ) + O( 98, 214, 92, '#28466f' )
	+ shadow( 98, 306, 82, 9, 0.7, '#040912' ) + steam( - 10, 40, 190, 150, 0.75 ) + photo( 'oden', - 14, 138, 212 )
	+ V( 205, 22, 60, 'おでん', { f: 'antique', w: 400, k: 0.6, tr: 0.01, c: C.ivory } )
	+ V( 157, 26, 13.5, 'だしの香りに、つい。', { f: 'antique', w: 400, k: 0.6, tr: 0.02, c: C.ivory } )
	+ sign( 18, 33, 9.5, { c: C.ivory, disc: C.navy } )
	+ T( 19, 335, 11.5, '大根・たまごなど', { w: 700, tr: 0.03, c: C.ivory } )
	+ price( 233, 335, 40, 110, { a: 'e', from: true, c: C.ivory } ) );

def( 'po_coffee', 0.515, 0.728, 250, 353, ( W, H ) =>
	R( 0, 0, W, H, '#d7e1db' ) + O( 125, 203, 88, '#c1d2ca' )
	+ shadow( 127, 304, 48, 7, 0.45 ) + photo( 'coffee', 59, 122, 133 )
	+ T( 125, 56, 29, 'ホットコーヒー', { a: 'm', w: 500, k: 0.5, tr: 0.06 } )
	+ T( 125, 83, 12.5, 'いれたてを、一杯ずつ。', { a: 'm', w: 500, tr: 0.12 } )
	+ price( 19, 335, 30, 120 ) + sign( 232, 335, 9.5, { a: 'e' } ) );

def( 'po_pudding', 0.515, 0.728, 250, 353, ( W, H ) =>
	R( 0, 0, W, H, '#f7efdd' ) + O( 125, 194, 98, C.moon )
	+ shadow( 125, 272, 98, 8, 0.4 ) + photo( 'pudding', 14, 124, 222 )
	+ T( 125, 58, 34, 'とろけるプリン', { a: 'm', f: 'decol', w: 700, k: 0.6, tr: 0.02 } )
	+ T( 125, 86, 13, 'ひとくちで、ほどける。', { a: 'm', f: 'decol', w: 700, tr: 0.12 } )
	+ O( 208, 122, 24, C.red ) + T( 208, 126.5, 13, '新発売', { a: 'm', c: C.paper, w: 700, k: 0.5 } )
	+ price( 19, 335, 38, 198 ) + sign( 232, 335, 9.5, { a: 'e' } ) );

def( 'po_onigiri', 0.515, 0.728, 250, 353, ( W, H ) =>
	R( 0, 0, W, H, C.paper ) + O( 92, 178, 88, '#f4e6bf' )
	+ shadow( 102, 297, 96, 8, 0.45 ) + photo( 'onigiri', - 22, 97, 222 )
	+ V( 212, 24, 37, 'やっぱり、鮭。', { w: 700, k: 0.6, tr: 0.04 } )
	+ sign( 18, 33, 9.5 )
	+ T( 19, 335, 14, '鮭おにぎり', { w: 700 } ) + price( 233, 335, 38, 150, { a: 'e' } ) );

def( 'po_umbrella', 0.515, 0.728, 250, 353, ( W, H ) => {

	const r = random( 5 );
	let rain = '', far = '';
	for ( let i = 0; i < 90; i ++ ) {

		const x = r() * 290, y = r() * 380 - 20, l = 8 + r() * 26, d = `M${ n( x ) } ${ n( y ) }l${ n( - l * 0.2 ) } ${ n( l ) }`;
		if ( i % 3 ) far += d; else rain += d;

	}

	return R( 0, 0, W, H, '#39607a' ) + S( far, '#fff', 0.5, 'opacity=".2"' ) + S( rain, '#fff', 0.8, 'opacity=".34"' )
		+ photo( 'umbrella', 122, 44, 120 )
		+ V( 57, 26, 45, '急な雨に。', { w: 700, k: 0.6, tr: 0.02, c: C.ivory } )
		+ T( 20, 295, 15, 'ビニール傘', { w: 700, c: C.ivory, tr: 0.04 } ) + price( 19, 335, 40, 550, { c: C.ivory } )
		+ sign( 232, 335, 9.5, { a: 'e', c: C.ivory, disc: C.navy } );

} );

def( 'po_atm', 0.42, 0.594, 200, 283, ( W, H ) => {

	const item = ( x, y, ja ) => O( x + 2.5, y - 4.5, 2.5, C.gold ) + T( x + 12, y, 12.5, ja, { w: 700, c: C.ivory } );
	return R( 0, 0, W, H, C.navy )
		+ T( 18, 78, 66, 'ATM', { w: 900, c: C.ivory, tr: 0.01 } )
		+ T( 18, 121, 28, '24時間', { w: 900, c: C.gold, tr: 0.02 } )
		+ T( 18, 146, 15, 'ご利用いただけます', { w: 700, c: C.ivory, tr: 0.02 } )
		+ R( 18, 166, 164, 1, C.ivory, 0, 'opacity=".35"' )
		+ item( 18, 192, 'お引き出し' ) + item( 104, 192, 'お預け入れ' ) + item( 18, 214, 'お振り込み' ) + item( 104, 214, '残高照会' )
		+ R( 18, 230, 164, 1, C.ivory, 0, 'opacity=".35"' )
		+ sign( 18, 261, 10.5, { c: C.ivory, disc: '#31517f' } );

} );

/** closed parcel seen from a corner, about 100 wide */
const parcel = () => P( 'M0-28l50 17v34l-50 21-50-21v-34z', '#c79f6c' ) + P( 'M0-28l50 17-50 19-50-19z', '#dcbb8c' ) + P( 'M0 8l50-19v34l-50 21z', '#b58a58' )
	+ P( 'M-30-17.800l50 18.200-9 3.500-50.500-18.300z', '#ead6b0' ) + P( 'M11 3.900l9-3.500v11.500l-9 3.700z', '#d8bd90' )
	+ P( 'M-42 5.600l19 7.300v13.400l-19-7.800z', C.paper ) + S( 'M-38.500 10.800l12 4.700M-38.500 14.600l8 3.200', C.grey, 1.200 );

def( 'po_delivery', 0.42, 0.594, 200, 283, ( W, H ) =>
	R( 0, 0, W, H, C.paper ) + O( 100, 170, 62, C.moon )
	+ T( 100, 56, 43, '宅配便', { a: 'm', f: 'maru', w: 900, k: 0.4, tr: 0.04 } )
	+ R( 32, 72, 136, 26, C.navy, 13 ) + T( 100, 90.500, 16, '24時間受付', { a: 'm', w: 700, c: C.ivory, tr: 0.06 } )
	+ shadow( 100, 213, 50, 7, 0.4 ) + G( 'translate(100 166)', parcel() )
	+ T( 100, 244, 12, 'お荷物は、レジでお預かりします。', { a: 'm', w: 700, k: 0.6 } )
	+ sign( 100, 268, 9, { a: 'm' } ) );

def( 'po_staff', 0.42, 0.594, 200, 283, ( W, H ) => {

	const row = ( y, a, b ) => T( 18, y, 11, a, { w: 700, c: C.teal } ) + T( 58, y, 12.5, b, { w: 700, c: C.ink } );
	return R( 0, 0, W, H, C.paper ) + R( 0, 0, W, 158, C.teal )
		+ T( 18, 34, 17, 'アルバイト募集', { w: 700, c: C.paper, tr: 0.1 } )
		+ R( 18, 45, 164, 1, C.paper, 0, 'opacity=".6"' )
		+ T( 17, 95, 39, '夜勤', { w: 900, c: C.paper, tr: 0.02 } ) + T( 17, 139, 39, 'できる方', { w: 900, c: C.paper, tr: 0.01, k: 0.55 } )
		+ row( 184, '時間', '22:00〜翌6:00' ) + row( 206, '日数', '週2日から' ) + row( 228, '時給', '1,450円から' )
		+ R( 18, 240, 164, 1, C.line )
		+ T( 18, 262, 11.5, 'くわしくは、店長まで。', { w: 700, c: C.ink } ) + mark( 174, 258, 8 );

} );

// ---------------------------------------------------------------- stickers on the glass

def( 'st_hours', 0.36, 0.24, 165, 110, ( W, H ) =>
	R( 0, 0, W, H, C.paper ) + box( 5, 5, W - 10, H - 10, C.navy, 1.5 )
	+ T( W / 2, 50, 28, '24時間営業', { a: 'm', w: 900, k: 0.6 } )
	+ R( 22, 62, W - 44, 1, C.navy, 0, 'opacity=".4"' )
	+ T( W / 2, 86, 18, '年中無休', { a: 'm', w: 700, tr: 0.28 } ) );

def( 'st_wifi', 0.18, 0.18, 112, 112, () => {

	const arc = r => S( `M${ n( 56 - r * 0.72 ) } ${ n( 53 - r * 0.694 ) }A${ r } ${ r } 0 0 1 ${ n( 56 + r * 0.72 ) } ${ n( 53 - r * 0.694 ) }`, C.ivory, 5.5, 'stroke-linecap="round"' );
	return O( 56, 56, 55, C.navy ) + `<circle cx="56" cy="56" r="50" fill="none" stroke="${ C.gold }" stroke-width="1"/>`
		+ arc( 13 ) + arc( 24 ) + arc( 35 ) + O( 56, 52, 4.2, C.ivory )
		+ T( 56, 77, 19, 'Wi-Fi', { a: 'm', w: 900, c: C.ivory, tr: 0.03 } ) + T( 56, 91, 8.5, '使えます', { a: 'm', w: 700, c: C.ivory, tr: 0.1 } );

}, { alpha: true } );

const camera = ( f, b ) => S( 'M-17 13V4M-17 8.500h9l5-5', f, 3.200, 'stroke-linejoin="round" stroke-linecap="round"' ) + G( 'rotate(16)', R( - 13, - 10, 27, 12.500, f, 3 ) + R( 14.800, - 8, 4.500, 8.500, f, 1 ) + O( 7.500, - 3.700, 2.700, b ) );

def( 'st_camera', 0.36, 0.14, 180, 70, ( W, H ) =>
	R( 0, 0, W, H, C.gold ) + box( 4, 4, W - 8, H - 8, C.ink, 1.500, 2 )
	+ G( 'translate(34 34) scale(1.050)', camera( C.ink, C.gold ) )
	+ T( 64, 32, 20, '防犯カメラ', { w: 900, c: C.ink, k: 0.55 } ) + T( 64, 55, 20, '作動中', { w: 900, c: C.ink, tr: 0.06 } ) );

def( 'st_door', 0.7, 0.16, 298, 68, ( W, H ) =>
	R( 0.5, 0.5, W - 1, H - 1, C.paper, 34 )
	+ T( W / 2, 38, 27, '自動ドア', { a: 'm', f: 'maru', w: 900, tr: 0.06 } ) + T( W / 2, 54, 8.5, 'AUTOMATIC DOOR', { a: 'm', f: 'maru', w: 700, tr: 0.2, c: C.teal } )
	+ P( 'M46 22v24l-19-12zM252 22v24l19-12z', C.gold, 'stroke-linejoin="round" stroke="' + C.gold + '" stroke-width="3"' ), { alpha: true } );

def( 'st_band', 1.0, 0.14, 48, 56, W => lines3( 0, 8, W, [ 11, 5, 11 ], 7 ), { alpha: true } );

// ---------------------------------------------------------------- sheets of small prints

/**
 * Many small prints on one sheet, one unit = 1 mm. rows: lists of columns, a column is one print or a stack of them,
 * a print is [ key, width, height, draw( w, h ), ground, more ]. In the game's table every print has its own key.
 */
function sheet( key, rows ) {

	const gap = 4, all = [];
	let W = 0, H = 0;
	for ( const row of rows ) {

		let x = 0, high = 0;
		for ( const col of row.map( c => Array.isArray( c[ 0 ] ) ? c : [ c ] ) ) {

			let y = 0;
			for ( const p of col ) { all.push( [ x, H + y, ...p ] ); y += p[ 2 ] + gap; }
			x += Math.max( ...col.map( p => p[ 1 ] ) ) + gap;
			high = Math.max( high, y );

		}

		W = Math.max( W, x - gap );
		H += high;

	}

	H -= gap;
	const parts = Object.fromEntries( all.map( ( [ x, y, k, w, h, , , more ] ) => [ k, { at: [ x, y, w, h ], ...more } ] ) );
	def( key, W / 1000, H / 1000, W, H, () => R( 0, 0, W, H, C.paper ) + all.map( ( [ x, y, , w, h, draw, ground = C.paper ] ) => {

		const from = log.length, body = draw( w, h );
		for ( const q of log.slice( from ) ) q.lim = [ w, h ];
		return R( x - gap / 2, y - gap / 2, w + gap, h + gap, ground ) + `<svg x="${ x }" y="${ y }" width="${ w }" height="${ h }">${ R( 0, 0, w, h, ground ) }${ body }</svg>`;

	} ).join( '' ), { parts } );

}

/** size at which a line fills no more than max */
const fit = ( size, str, max, o ) => Math.min( size, size * max / wide( size, str, o ) );
const line = ( list, n ) => list.reduce( ( rows, v, i ) => { if ( i % n ) rows[ rows.length - 1 ].push( v ); else rows.push( [ v ] ); return rows; }, [] );

// Shelf labels: name above, price below. The game sets the two halves one over the other, under the goods they belong to.
const GOODS = {
	chips_salt: [ 'ポテトチップス うすしお', 148 ], chips_nori: [ 'ポテトチップス のり塩', 148 ], ebisen: [ 'えびせん', 138 ], popcorn: [ 'ポップコーン', 128 ],
	kakinotane: [ '柿の種', 158 ], satsumaimo: [ 'さつまいもスティック', 168 ], noriten: [ 'のり天', 178 ], wasabi: [ 'わさび豆', 128 ],
	caramel_corn: [ 'キャラメルコーン', 138 ], almond_choco: [ 'アーモンドチョコレート', 198 ], peach_gummy: [ 'ももグミ', 128 ], marshmallow: [ 'ふわふわマシュマロ', 148 ],
	atarime: [ 'あたりめ', 298 ], cookie: [ 'ミニクッキー', 148 ], nuts: [ 'ミックスナッツ', 238 ], lemon_candy: [ 'はちみつレモンのど飴', 198 ],
	choco_milk: [ 'ミルクチョコレート', 158 ], choco_bitter: [ 'ビターチョコレート', 158 ], biscuit_almond: [ 'アーモンドビスケット', 178 ], cookie_butter: [ 'バタークッキー', 178 ],
	biscuit_matcha: [ '抹茶ビスケット', 178 ], caramel: [ 'やわらかキャラメル', 128 ], cereal: [ 'シリアルバー', 168 ], miso: [ 'おみそ汁 3食', 198 ],
	curry: [ 'こだわりのカレールウ', 258 ], blacktea: [ '紅茶 20袋', 298 ], kairo: [ 'カイロ 10個', 398 ], bandage: [ '救急ばんそうこう', 258 ],
	toothpaste: [ '薬用ハミガキ', 298 ], battery: [ '単3乾電池 4本', 398 ], tissue: [ 'やわらかティッシュ', 178 ], medicine: [ '総合かぜ薬 24錠', 980 ],
	cup_shoyu: [ '醤油らーめん', 198 ], cup_miso: [ '味噌らーめん', 198 ], cup_shio: [ '塩らーめん', 198 ], cup_tonkotsu: [ 'とんこつらーめん', 208 ],
	cup_curry: [ 'カレーうどん', 208 ], cup_kitsune: [ 'きつねうどん', 198 ], cup_tempura: [ '天ぷらそば', 208 ], cup_yakisoba: [ '焼きそば', 198 ],
	greentea: [ '緑茶 500ml', 138 ], greentea_strong: [ '濃い緑茶 500ml', 138 ], mugicha: [ '麦茶 500ml', 138 ], oolong: [ '烏龍茶 500ml', 138 ],
	jasmine: [ 'ジャスミン茶 500ml', 138 ], water: [ 'つきの水 500ml', 110 ], lemonwater: [ 'レモンウォーター', 128 ], coldbrew: [ 'よる珈琲 無糖', 160 ],
	milktea: [ 'ミルクティー', 158 ], royalmilktea: [ 'ロイヤルミルクティー', 168 ], sports: [ 'スポーツドリンク', 148 ], peach: [ 'ピーチウォーター', 138 ],
	orange: [ 'オレンジ 果汁100%', 168 ], lemonsoda: [ 'レモンソーダ', 148 ], grape: [ 'ぶどうソーダ', 148 ],
	can_black: [ 'よる珈琲 ブラック', 128 ], can_aulait: [ 'カフェオレ', 128 ], can_cocoa: [ '月のココア', 128 ], can_corn: [ 'コーンスープ', 138 ],
	can_lemon: [ 'レモンサワー', 168 ], can_tomato: [ 'トマトジュース', 128 ], can_ginger: [ 'ジンジャーエール', 128 ], can_azuki: [ '月見のあずき', 138 ],
	onigiri_sake: [ '鮭おにぎり', 150 ], onigiri_tuna: [ 'ツナマヨネーズ', 150 ], onigiri_ume: [ '梅おにぎり', 130 ], onigiri_kombu: [ '昆布おにぎり', 130 ],
	sand_egg: [ 'たまごサンド', 298 ], sand_ham: [ 'ハムレタスサンド', 298 ], sand_fruit: [ 'フルーツサンド', 328 ], salad: [ 'ポテトサラダ', 198 ],
	bento_karaage: [ 'からあげ弁当', 498 ], bento_sake: [ '焼き鮭幕の内', 498 ], bento_hamburg: [ 'ハンバーグ弁当', 498 ], soba: [ 'ざるそば', 438 ],
	pudding: [ 'とろけるプリン', 198 ], parfait: [ 'いちごパフェ', 298 ], choux: [ 'シュークリーム', 168 ], rollcake: [ 'チョコロールケーキ', 298 ],
	catfood: [ 'ねこ缶（まぐろ）', 158 ], umbrella: [ 'ビニール傘', 550 ],
	nikuman: [ '肉まん', 180 ], anman: [ 'あんまん', 150 ], pizaman: [ 'ピザまん', 170 ],
	karaage: [ 'からあげ棒', 180 ], korokke: [ 'コロッケ', 110 ], amerikan: [ 'アメリカンドッグ', 130 ],
	daikon: [ '大根', 110 ], tamago: [ '玉子', 120 ], konnyaku: [ 'こんにゃく', 110 ], chikuwa: [ 'ちくわ', 120 ], hanpen: [ 'はんぺん', 130 ], kombu: [ '結び昆布', 110 ], gyusuji: [ '牛すじ串', 160 ]
};

const goodsName = str => ( w, h ) => {

	const o = { f: 'noto', w: 700, c: C.ink, k: 0.5 };
	return R( 0, 0, 3.5, h, C.navy ) + T( 8, 12.6, fit( 11.5, str, w - 13, o ), str, o );

};

const goodsPrice = yen => ( w, h ) => {

	const r = random( yen ), o = { w: 900, tr: - 0.01, c: C.ink };
	let bars = '';
	for ( let b = 9; b < 36; ) { const q = r() < 0.3 ? 1.6 : 0.8; bars += `M${ n( b ) } 3h${ q }v10h-${ q }z`; b += q + ( r() < 0.35 ? 1.9 : 1.1 ); }
	const x = w - 21 - wide( 21, String( yen ), o );
	return R( 0, 0, 3.5, h, C.navy ) + P( bars, C.ink ) + T( w - 4, 16.5, 7.5, '税込', { a: 'e', f: 'noto', w: 700, c: C.ink, k: 0.3 } )
		+ T( w - 21, 16.5, 21, String( yen ), { ...o, a: 'e' } ) + T( x - 1.5, 16.5, 13, '¥', { ...o, a: 'e' } );

};

sheet( 'sh_shelf', [
	...line( Object.entries( GOODS ).map( ( [ key, [ str, yen ] ] ) => [ 'pt_' + key, 100, 16, goodsName( str ), C.paper, { yen } ] ), 5 ),
	...line( [ ...new Set( Object.values( GOODS ).map( g => g[ 1 ] ) ) ].sort( ( a, b ) => a - b ).map( yen => [ 'py_' + yen, 100, 20, goodsPrice( yen ) ] ), 5 )
] );

// Cigarettes, all invented: ground, second colour, emblem. The lower part of a pack carries the health warning.
const PACKS = [
	[ 'TSUKUYO', '#21406f', '#e9c46a', 'moon' ], [ 'YOAKE', '#f3efe4', '#b8433a', 'sun' ], [ 'KASUMI', '#86a9ad', '#f3efe4', 'band' ], [ 'NAGI', '#dbe6ea', '#2f6f8f', 'wave' ],
	[ 'ROKUJO', '#74232d', '#e2c98a', 'crest' ], [ 'SHIOJI', '#f3efe4', '#21406f', 'stripe' ], [ 'AKATSUKI', '#2b2f36', '#d07c50', 'sun' ], [ 'ASAGIRI', '#e6ede2', '#5f8f74', 'band' ],
	[ 'TOMOSHIBI', '#c39f55', '#3b2a1c', 'crest' ], [ 'KOKEDERA', '#2f5a45', '#dfe3cf', 'stripe' ], [ 'RIN', '#fbfaf6', '#8d9296', 'ring' ], [ 'OKITSU', '#3f7f8c', '#f3efe4', 'wave' ],
	[ 'BENIYA', '#b8433a', '#f6f2e7', 'chevron' ], [ 'KOYOI', '#403a5c', '#cfc3e6', 'moon' ], [ 'TOBARI', '#16181b', '#b9a979', 'crest' ], [ 'SEIRAN', '#c3d3e2', '#21406f', 'chevron' ]
];
const EMBLEM = {
	moon: ( c, g ) => O( 27.5, 34, 11, c ) + O( 31.5, 31, 9.5, g ),
	sun: c => O( 27.5, 37, 8.5, c ) + S( 'M9 47h37', c, 2 ),
	band: c => R( 0, 24, 55, 15, c ) + R( 0, 42, 55, 2, c ),
	wave: c => P( 'M0 34c9-9 17-9 27 0s19 8 28 0v19H0z', c ),
	crest: ( c, g ) => P( 'M27.500 22l11 5v10c0 7-6 11-11 13-5-2-11-6-11-13V27z', c ) + P( 'M27.500 28l5.500 8-5.500 8-5.500-8z', g ),
	stripe: c => R( 8, 18, 6, 35, c ) + R( 17, 18, 2, 35, c ) + O( 36, 35, 7.5, c ),
	ring: c => S( 'M16 35a11.500 11.500 0 1 0 23 0a11.500 11.500 0 1 0 -23 0', c, 3 ),
	chevron: c => P( 'M0 25L27.500 41L55 25V37L27.500 53L0 37z', c )
};
const pack = ( [ name, ground, c, art ] ) => ( w, h ) => EMBLEM[ art ]( c, ground ) + T( w / 2, 13.5, fit( 9.5, name, 43, { f: 'maru', w: 900 } ), name, { a: 'm', f: 'maru', w: 900, c } )
	+ R( 0, 19, w, 0.9, '#000', 0, 'opacity=".28"' ) + R( 0, 54, w, h - 54, '#efeee8' ) + R( 0, 54, w, 1, '#3a3f45' )
	+ [ 60, 66, 72, 78 ].map( ( y, i ) => R( 6, y, i === 3 ? 27 : 43, 2.6, '#5b6066' ) ).join( '' );

sheet( 'sh_tobacco', [
	...line( PACKS.map( ( p, i ) => [ 'pk_' + i, 55, 88, pack( p ), p[ 1 ] ] ), 8 ),
	[ ...'0123456789' ].map( d => [ 'no_' + d, 12, 16, w => T( w / 2, 14, 17, d, { a: 'm', w: 900, c: C.ink } ), '#fdfcf8' ] )
] );

// ---- cash machine

const cardIcon = ( x, y, k, c, b ) => G( `translate(${ x } ${ y }) scale(${ k })`, R( - 12, - 8, 24, 16, c, 2 ), R( - 12, - 4.6, 24, 3.6, b ), R( - 9, 2.6, 8, 2, b ) );
const slipIcon = ( x, y, k, c, b ) => G( `translate(${ x } ${ y }) scale(${ k })`, P( 'M-7-10h14v19l-2.300-2-2.300 2-2.400-2-2.400 2-2.300-2-2.300 2z', c ), R( - 4.5, - 6.5, 9, 1.6, b ), R( - 4.5, - 3, 9, 1.6, b ), R( - 4.5, 0.500, 5, 1.6, b ) );
const noteIcon = ( x, y, k, c, b ) => G( `translate(${ x } ${ y }) scale(${ k })`, R( - 13, - 7, 26, 14, c, 1 ), O( 0, 0, 4, b ), R( - 10.500, - 4.500, 3, 9, b ), R( 7.500, - 4.500, 3, 9, b ) );
const coinIcon = ( x, y, k, c, b ) => G( `translate(${ x } ${ y }) scale(${ k })`, O( - 4, 1, 7.500, c ), O( - 4, 1, 5.500, b ), O( - 4, 1, 4, c ), O( 6, - 2, 6, c ), O( 6, - 2, 4.200, b ), O( 6, - 2, 1.500, c ) );
/** pictogram and word on navy, for a slot */
const slot = ( icon, ja, en ) => ( w, h ) => icon( 19, h / 2, 1, C.ivory, C.navy ) + T( 40, 18, 14, ja, { w: 900, c: C.ivory, tr: 0.04 } ) + T( 40.500, 26, 5.500, en, { w: 700, c: C.gold, tr: 0.12 } );
const cap = ( str, c, size = 11 ) => ( w, h ) => T( w / 2, h / 2 + size * 0.38, size, str, { a: 'm', w: 900, c, k: 0.4 } );

sheet( 'sh_atm', [
	[ [ 'at_guide', 360, 128, ( W, H ) => {

		const cards = [ [ '銀行', C.navy ], [ '信用金庫', C.teal ], [ '信用組合', C.gold ], [ 'クレジット', C.red ] ];
		return T( 14, 27, 20, 'ご利用案内', { f: 'maru', w: 900, k: 0.6, tr: 0.04 } ) + R( 216, 9, 130, 23, C.navy, 11.5 ) + T( 281, 25.5, 13.5, '24時間・年中無休', { a: 'm', w: 900, c: C.ivory, k: 0.5 } )
			+ R( 14, 39, W - 28, 1, C.navy, 0, 'opacity=".45"' )
			+ T( 14, 57, 10.5, 'お取り扱い', { w: 700, c: C.teal } ) + T( 14, 76, 14, 'お引き出し・お預け入れ', { w: 700, c: C.ink, k: 0.6 } ) + T( 14, 95, 14, '残高照会・お振り込み', { w: 700, c: C.ink, k: 0.6 } )
			+ T( 188, 57, 10.5, 'ご利用いただけるカード', { w: 700, c: C.teal } )
			+ cards.map( ( [ t, c ], i ) => cardIcon( 204 + i * 42, 75, 1.35, c, C.ivory ) + T( 204 + i * 42, 97, 8, t, { a: 'm', w: 700, c: C.ink, k: 0.5 } ) ).join( '' )
			+ R( 0, 105, W, H - 105, C.sand ) + T( 14, 120, 9.5, 'お取引には、所定の手数料がかかる場合があります。', { w: 500, c: C.ink, k: 0.5 } );

	}, C.ivory ] ],
	[ [ 'at_fraud', 204, 54, () => P( 'M29 8l21 38H8z', C.ink, 'stroke-linejoin="round" stroke="' + C.ink + '" stroke-width="3"' ) + R( 27, 20, 4, 14, C.gold, 1 ) + O( 29, 40, 2.500, C.gold )
		+ T( 58, 25, 18.5, '振り込め詐欺に', { w: 900, c: C.ink, k: 0.5 } ) + T( 58, 46, 18.5, 'ご注意ください', { w: 900, c: C.red, k: 0.5 } ), C.gold ],
	[ 'at_refund', 152, 54, W => T( W / 2, 24, 14.5, 'ATMで、還付金は', { a: 'm', w: 900, c: C.red, k: 0.5 } ) + T( W / 2, 43, 14.5, '受け取れません。', { a: 'm', w: 900, c: C.red, k: 0.5 } ) ] ],
	[ [ 'at_card', 87, 32, slot( cardIcon, 'カード', 'CARD' ), C.navy ], [ 'at_slip', 87, 32, slot( slipIcon, '明細票', 'RECEIPT' ), C.navy ], [ 'at_note', 87, 32, slot( noteIcon, '紙幣', 'NOTES' ), C.navy ], [ 'at_coin', 87, 32, slot( coinIcon, '硬貨', 'COINS' ), C.navy ] ],
	[ [ 'at_phone', 100, 36, W => T( W / 2, 15, 10, 'お困りのときは', { a: 'm', w: 700, c: C.ink } ) + T( W / 2, 29, 10, '受話器をお取りください', { a: 'm', w: 900, k: 0.65 } ) ],
		[ [ 'at_no', 88, 16, W => T( W / 2, 11.5, 9, '管理番号 0417', { a: 'm', w: 700, c: C.ink } ), '#d5d7d5' ], [ 'at_maker', 88, 16, W => T( W / 2, 11.5, 8.5, 'TSUKIMI DENKI', { a: 'm', f: 'maru', w: 700, c: '#6f767c', tr: 0.12 } ), '#d5d7d5' ] ],
		[ 'at_redo', 32, 18, cap( '訂正', C.ink ), '#e6c04c' ], [ 'at_stop', 32, 18, cap( '取消', '#fff' ), '#b8433a' ], [ 'at_ok', 32, 18, cap( '確認', '#fff' ), '#3f8a5f' ] ]
] );

// ---- copier, till, steamer, magazine rack

const coins = [ [ 10, '#b0713f' ], [ 50, '#c9cdd0' ], [ 100, '#c9cdd0' ], [ 500, '#cdb873' ] ];

sheet( 'sh_machines', [
	[ [ 'cp_price', 112, 150, W => {

		const row = ( y, ja, yen ) => T( 9, y, 10.5, ja, { w: 700, c: C.ink, k: 0.5 } ) + T( W - 9, y, 13, yen + '円', { a: 'e', w: 900, k: 0.4 } ) + R( 9, y + 5, W - 18, 0.8, C.line );
		return R( 0, 0, W, 27, C.teal ) + T( W / 2, 19, 14, 'ご利用料金', { a: 'm', w: 900, c: C.paper, tr: 0.06 } )
			+ row( 45, 'コピー 白黒', 10 ) + row( 64, 'コピー カラー', 50 ) + row( 83, 'プリント', 20 ) + row( 102, '写真プリント', 30 ) + row( 121, 'スキャン', 30 )
			+ T( W / 2, 141, 9.5, 'おつりが出ます', { a: 'm', w: 700, c: C.red } );

	} ],
	[ 'cp_page', 74, 104, () => R( 9, 10, 40, 5, '#3a3f45' ) + [ 22, 27, 32, 37, 42 ].map( ( y, i ) => R( 9, y, i === 4 ? 30 : 56, 1.6, '#9a9fa3' ) ).join( '' ) + R( 9, 50, 26, 20, '#b9c4c6' ) + P( 'M11 68l8-10 5 5 4-4 5 9z', '#8fa0a3' )
		+ [ 51, 56, 61, 66 ].map( y => R( 39, y, 26, 1.6, '#9a9fa3' ) ).join( '' ) + [ 77, 82, 87, 92 ].map( ( y, i ) => R( 9, y, i === 3 ? 22 : 56, 1.6, '#9a9fa3' ) ).join( '' ), '#fdfdfb' ],
	[ 'tl_slip', 58, 104, W => {

		const o = { f: 'noto', w: 500, c: C.ink, k: 0.5 }, row = ( y, a, b, size = 6 ) => T( 5, y, size, a, o ) + T( W - 5, y, size, '¥' + b, { ...o, a: 'e' } );
		return crescent( W / 2, 10, 7, C.ink ) + T( W / 2, 23, 7, NAME, { ...BRAND, a: 'm', c: C.ink } ) + T( W / 2, 31, 5, '月見台二丁目店', { ...o, a: 'm' } ) + T( 5, 40, 5, '10月9日（木） 23:12', o )
			+ row( 51, 'おでん 大根', 110 ) + row( 59, 'おでん 玉子', 120 ) + row( 67, '緑茶 500ml', 138 ) + R( 5, 70, W - 10, 0.6, C.ink )
			+ T( 5, 80, 8.5, '合計', { ...o, w: 900 } ) + T( W - 5, 80, 8.5, '¥368', { ...o, w: 900, a: 'e' } ) + row( 88, 'お預り', 500, 5.5 ) + row( 95, 'お釣り', 132, 5.5 );

	}, '#fdfdfb' ],
	[ [ 'tl_tap', 66, 66, W => [ 8, 14, 20 ].map( r => S( `M${ 24 + r * 0.8 } ${ 24 - r * 0.62 }A${ r } ${ r } 0 0 1 ${ 24 + r * 0.8 } ${ 24 + r * 0.62 }`, C.ivory, 2.600, 'stroke-linecap="round"' ) ).join( '' ) + cardIcon( 19, 24, 0.8, C.gold, C.deep )
		+ T( W / 2, 47, 7.5, 'カード・電子マネー', { a: 'm', w: 700, c: C.ivory, k: 0.7 } ) + T( W / 2, 58, 7.5, 'タッチしてください', { a: 'm', w: 700, c: C.gold, k: 0.6 } ), C.deep ],
	[ 'cp_zero', 66, 20, W => T( W - 6, 16, 14, '0円', { a: 'e', w: 700, c: '#f0b45a' } ) + T( 6, 13, 7, '投入', { w: 700, c: '#a9793a' } ), '#17191c' ],
	[ 'tl_temp', 66, 20, W => T( W / 2, 16, 15, '85℃', { a: 'm', w: 700, c: '#ff6a4a', tr: 0.06 } ), '#17191c' ],
	[ 'cp_return', 66, 18, cap( '返却', C.ink ) ] ],
	[ [ 'cp_a4', 36, 20, cap( 'A4', C.ink, 14 ) ], [ 'cp_a3', 36, 20, cap( 'A3', C.ink, 14 ) ], [ 'cp_b4', 36, 20, cap( 'B4', C.ink, 14 ) ], [ 'cp_b5', 36, 20, cap( 'B5', C.ink, 14 ) ] ] ],
	[ [ 'cp_orig', 190, 22, W => T( W / 2, 15.5, 12, '原稿の取り忘れにご注意ください', { a: 'm', w: 700, c: C.ink, k: 0.6 } ), C.gold ], [ 'cp_coin', 100, 22, () => coins.map( ( [ v, c ], i ) => O( 14 + i * 24, 11, 9.500, c ) + ( v === 50 ? O( 14 + i * 24, 11, 2.4, C.paper ) + T( 14 + i * 24, 7.600, 5, '50', { a: 'm', w: 900, c: C.ink } ) : T( 14 + i * 24, 14, 8.5, String( v ), { a: 'm', w: 900, c: C.ink, tr: - 0.02 } ) ) ).join( '' ) ],
		[ 'cp_usb', 66, 22, cap( 'USB・SD', C.paper, 10.5 ), '#3a3f45' ] ],
	[ [ 'tl_pay', 150, 26, () => T( 12, 18, 14, 'お会計はこちら', { f: 'maru', w: 900, c: C.ivory, k: 0.6 } ) + P( 'M130 6v14l12-7z', C.gold ), C.navy ], [ 'tl_change', 60, 26, cap( 'おつり', C.paper, 13 ), C.teal ],
		[ 'tl_bag', 146, 26, W => T( W / 2, 18, 11.5, 'レジ袋は有料です 1枚3円', { a: 'm', w: 700, c: C.ink, k: 0.6 } ) ] ],
	...line( [ '週刊誌', 'ファッション', '暮らし・料理', '旅・おでかけ', '車・カメラ', '趣味', 'ビジネス', 'コミック' ].map( ( ja, i ) => [ 'mg_' + i, 89, 20, W => T( W / 2, 14.5, 12, ja, { a: 'm', f: 'maru', w: 900, c: C.ivory, k: 0.6 } ), C.navy ] ), 4 )
] );

// ---------------------------------------------------------------- hand-lettered cards

const pop = ( key, ground, draw ) => def( key, 0.16, 0.11, 150, 103, ( W, H ) => R( 0, 0, W, H, ground ) + draw( W, H ) );
const pen = ( d, c, w, op = 1 ) => S( d, c, w, `stroke-linecap="round" stroke-linejoin="round"${ op < 1 ? ` opacity="${ op }"` : '' }` );
const M = { f: 'yusei', w: 400, k: 0.45 };

pop( 'pop_new', '#f4dfa3', () =>
	T( 75, 55, 42, '新発売', { ...M, a: 'm', tr: 0.02 } )
	+ pen( 'M20 66.500c22-3 74-4 110-2.500', C.red, 2.6 ) + pen( 'M28 71.500c28-2.500 60-3 92-1.500', C.red, 1.6 )
	+ T( 75, 90, 14, 'ほっくり、栗。', { ...M, a: 'm', c: C.ink, tr: 0.06 } ) );

pop( 'pop_reco', C.paper, () =>
	pen( 'M7.500 9c40-2.500 95-2 134.500-.5 1.500 26 1.500 60 .5 85-42 1.500-92 1.500-135 .5-1.500-27-1.500-58 0-85z', C.teal, 2.6 )
	+ T( 75, 34, 20, '店長', { ...M, a: 'm', tr: 0.1 } ) + T( 75, 65, 29, 'おすすめ', { ...M, a: 'm' } )
	+ T( 75, 85, 11.5, '夜食に、ちょうどいい。', { ...M, a: 'm', c: C.ink, tr: 0.02 } ) );

pop( 'pop_hot', C.paper, () =>
	P( 'M0 0h150v63c-26 3-52-2.500-77 .5-27 3-50 1.500-73-.5z', C.red )
	+ T( 75, 47, 38, '揚げたて', { ...M, a: 'm', c: C.paper, tr: 0.02 } )
	+ T( 75, 88, 15, 'からあげ棒、どうぞ。', { ...M, a: 'm', c: C.ink } ) );

pop( 'pop_two', C.paper, () =>
	pen( 'M14 72c34-2.500 86-2.500 122-.5', C.gold, 13 )
	+ T( 15, 34, 24, '2点で', { ...M, tr: 0.02 } )
	+ T( 75, 74, 35, '30円引き', { ...M, a: 'm', c: C.navy } )
	+ T( 75, 94, 11, 'お菓子コーナー、組み合わせ自由', { ...M, a: 'm', c: C.ink, k: 0.6 } ) );

/** cat's face in one pen, about 40 wide */
const catFace = c => pen( 'M-14-6.500l-2.500-12.500 9.500 6.200c4.600-1.400 9.400-1.400 14 0l9.500-6.200-2.500 12.500c2.500 3 3.500 5.700 3.500 8.500 0 8.200-8 13-17.500 13s-17.500-4.800-17.500-13c0-2.800 1-5.500 3.500-8.500z', c, 2 )
	+ pen( 'M-9.500.5c1-1.800 3.800-1.800 4.800 0M4.700.5c1-1.800 3.800-1.800 4.800 0', c, 1.8 ) + pen( 'M-3 7c1.200 1.600 2.600 1.600 3 0 .4 1.600 1.800 1.600 3 0', c, 1.6 ) + P( 'M-1.600 4h3.200l-1.600 1.900z', c )
	+ pen( 'M-13.500 5l-9-1.500M-13 8l-8.500 1.700M13.500 5l9-1.500M13 8l8.500 1.700', c, 1.1 );

pop( 'pop_cat', '#e4ecea', () =>
	T( 13, 35, 21, 'ねこにも、', { ...M } ) + T( 13, 63, 21, '夜ごはん。', { ...M } )
	+ G( 'translate(119 43) scale(1.050)', catFace( C.navy ) )
	+ T( 14, 88, 12, 'ねこ缶（まぐろ）', { ...M, c: C.ink } ) + T( 137, 89, 17, '¥158', { ...M, a: 'e', c: C.navy } ) );

// ---------------------------------------------------------------- labels

const man = f => O( 0, - 17.500, 4.200, f ) + P( 'M-5.500-12h11a3 3 0 0 1 3 3v11.500h-3.300V17h-4.400V4h-1.600v13h-4.400V2.500h-3.300V-9a3 3 0 0 1 3-3z', f );
const woman = f => O( 0, - 17.500, 4.200, f ) + P( 'M-3.200-12h6.400a3 3 0 0 1 2.900 2.200l3.900 14.300h-4.300V17h-4.200V4.500h-3V17h-4.200V4.500h-4.300l3.900-14.300a3 3 0 0 1 2.900-2.200z', f );
const umbrella = f => P( 'M-16 1.500a16 14.500 0 0 1 32 0c-1.500-1.900-3.300-2.700-5.300-2.700s-3.900.8-5.400 2.700c-1.500-1.900-3.300-2.700-5.300-2.700s-3.800.8-5.300 2.700c-1.500-1.900-3.400-2.700-5.400-2.700s-3.800.8-5.300 2.700z', f ) + S( 'M0-15.500v2M0 1v11.500a3.300 3.300 0 0 0 6.600 0', f, 2.200, 'stroke-linecap="round"' );
const flame = ( f, b ) => P( 'M1.500-16c.5 6 9.500 9 9.500 19.500a11 11 0 0 1-22 0c0-4.500 2-7.500 4.500-9.500.2 2.600 1.200 4.200 2.800 5 .7-5.500 1.400-10.500 5.200-15z', f ) + P( 'M.3 1.500c.5 2.700 4.200 4 4.200 7.500a4.500 4.500 0 0 1-9 0c0-3 2.800-4.500 4.800-7.500z', b );
const jar = ( f, b ) => G( 'translate(-7 0)', R( - 2.300, - 15, 4.600, 3, f, 0.8 ) + P( 'M-2.200-11h4.400v4c0 2.200 3.300 3.500 3.300 7.500V13a2 2 0 0 1-2 2h-7a2 2 0 0 1-2-2V.5c0-4 3.300-5.300 3.300-7.500z', f ) ) + G( 'translate(7.500 0)', P( 'M-5-9.500h10l1.200 2.700v19l-1.200 2.800h-10l-1.200-2.800v-19z', f ) + R( - 6.200, - 3, 12.4, 8, b ) );
const pet = ( f, b ) => R( - 3, - 16, 6, 3.4, f, 0.8 ) + P( 'M-2.800-11.500h5.600v2c0 2.700 4.700 3.500 4.700 8V14a2.500 2.500 0 0 1-2.500 2.500h-10a2.500 2.500 0 0 1-2.500-2.500V-1.500c0-4.500 4.700-5.300 4.700-8z', f ) + S( 'M-7.500 1.500h15M-7.500 9h15', b, 1.8 );

def( 'lb_toilet', 0.16, 0.2, 100, 125, ( W, H ) =>
	R( 0, 0, W, H, C.paper ) + box( 4, 4, W - 8, H - 8, C.navy, 1, 2 )
	+ G( 'translate(33 50) scale(1.350)', man( C.navy ) ) + R( 49.5, 24, 1, 50, C.line ) + G( 'translate(67 50) scale(1.350)', woman( C.teal ) )
	+ T( 50, 101, 20, 'トイレ', { a: 'm', f: 'maru', w: 900, tr: 0.06 } ) + T( 50, 114, 7.5, 'TOILET', { a: 'm', f: 'maru', w: 700, tr: 0.22 } ) );

def( 'lb_staff', 0.34, 0.12, 187, 66, ( W, H ) =>
	R( 0, 0, W, H, C.paper ) + R( 0, 0, 8, H, C.red )
	+ T( 20, 31, 17.5, '関係者以外立入禁止', { w: 900, c: C.ink, k: 0.5 } ) + T( 20.500, 50, 11.5, 'STAFF ONLY', { w: 700, c: C.ink, tr: 0.24 } ) );

def( 'lb_wet', 0.25, 0.5, 150, 300, ( W, H ) => {

	const limb = ( d, w ) => S( d, C.ink, w, 'stroke-linecap="round" stroke-linejoin="round"' );
	return R( 0, 0, W, H, C.gold ) + box( 7, 7, W - 14, H - 14, C.ink, 3, 4 )
		+ O( 52, 48, 11, C.ink ) + limb( 'M62 68l22 32', 17 ) + limb( 'M60 68l-24 19', 7.5 ) + limb( 'M68 68l30-9', 7.5 )
		+ limb( 'M86 101l26 5 14-17', 10 ) + limb( 'M84 102l9 23-22 14', 10 )
		+ limb( 'M26 158c9-6 15 6 24.500 0s15 6 24.500 0 15 6 24.500 0 15 6 24.500 0', 5 )
		+ T( 75, 212, 47, '足元', { a: 'm', w: 900, c: C.ink, tr: 0.04 } ) + T( 75, 259, 47, '注意', { a: 'm', w: 900, c: C.ink, tr: 0.04 } )
		+ T( 75, 280, 11.5, '雨の日はすべります', { a: 'm', w: 700, c: C.ink } );

} );

def( 'lb_kasa', 0.5, 0.12, 200, 48, ( W, H ) =>
	R( 0, 0, W, H, C.navy ) + G( 'translate(34 24.500) scale(.98)', umbrella( C.gold ) )
	+ T( 64, 29, 22, '傘立て', { f: 'maru', w: 900, c: C.ivory, tr: 0.05 } ) + T( 65, 41, 7.5, 'UMBRELLA STAND', { f: 'maru', w: 700, c: C.ivory, tr: 0.14 } ) );

const bin = ( key, col, icon, ja, en, size ) => def( key, 0.36, 0.16, 180, 80, ( W, H ) =>
	R( 0, 0, W, H, C.paper ) + R( 0, 0, 50, H, col ) + G( 'translate(25 40) scale(1.100)', icon( C.paper, col ) )
	+ T( 61, 44, size, ja, { w: 900, c: C.ink, k: 0.6 } ) + T( 62, 60, 8.5, en, { w: 700, c: C.ink, tr: 0.12 } ) );

bin( 'lb_bin1', C.red, flame, 'もえるゴミ', 'BURNABLE', 22 );
bin( 'lb_bin2', C.navy, jar, 'びん・缶', 'BOTTLES & CANS', 25 );
bin( 'lb_bin3', C.teal, pet, 'ペットボトル', 'PLASTIC BOTTLES', 19.5 );

def( 'lb_age', 0.3, 0.12, 165, 66, ( W, H ) =>
	R( 0, 0, W, H, C.paper ) + box( 0, 0, W, H, C.navy, 2 )
	+ O( 30, 33, 20, C.navy ) + T( 30, 37.500, 19, '20', { a: 'm', w: 900, c: C.ivory } ) + T( 30, 47, 7.5, '歳から', { a: 'm', w: 700, c: C.ivory } )
	+ T( 58, 29, 16.5, 'お酒・たばこ', { w: 900, k: 0.6 } ) + T( 58.5, 48, 10.5, '年齢確認のお願い', { w: 700, c: C.ink, k: 0.5, tr: 0.02 } ) );

def( 'clock', 0.32, 0.32, 150, 150, () => {

	let s = O( 75, 75, 74, '#39414b' ) + O( 75, 75, 69, '#fbf9f2' );
	for ( let i = 0; i < 60; i ++ ) s += G( `rotate(${ i * 6 } 75 75)`, i % 5 ? R( 74.600, 10, 0.8, 4, '#8a8f93' ) : R( 73.800, 10, 2.4, 7.5, C.ink ) );
	for ( let i = 1; i <= 12; i ++ ) {

		const a = i * Math.PI / 6, t = String( i );
		s += T( 75 + Math.sin( a ) * 47.500, 75 - Math.cos( a ) * 47.500 + 5.900, 16.5, t, { a: 'm', w: 700, c: C.ink } );

	}

	return s + crescent( 75, 53, 8, C.gold );

}, { alpha: true } );

// ---------------------------------------------------------------- machines and screens

def( 'hd_atm', 0.62, 0.2, 180, 58, ( W, H ) =>
	R( 0, 0, W, H, C.navy ) + T( 16, 42, 35, 'ATM', { w: 900, c: C.ivory, tr: 0.02 } )
	+ R( 98, 14, 1, 30, C.ivory, 0, 'opacity=".4"' )
	+ T( 109, 26, 11, 'お引き出し', { w: 700, c: C.ivory } ) + T( 109, 42, 11, 'お預け入れ', { w: 700, c: C.ivory } ) );

def( 'hd_copy', 0.6, 0.12, 200, 40, ( W, H ) =>
	R( 0, 0, W, H, C.ivory ) + R( 0, H - 3, W, 3, C.teal ) + T( W / 2, 26, 19, 'マルチコピー機', { a: 'm', f: 'maru', w: 900, k: 0.55, tr: 0.05 } ) );

def( 'sc_atm', 0.36, 0.27, 320, 240, ( W, H ) => {

	const key = ( x, y, ja, col ) => R( x, y + 2, 142, 56, '#b9c6ca', 5 ) + R( x, y, 142, 56, '#fdfdfb', 5 ) + R( x + 9, y + 12, 4, 32, col, 2 ) + T( x + 78, y + 35.500, 20, ja, { a: 'm', w: 700 } );
	return R( 0, 0, W, H, '#e2eaec' ) + R( 0, 0, W, 50, C.navy ) + crescent( 24, 25, 15 )
		+ T( 44, 33, 22, 'いらっしゃいませ', { w: 700, c: C.ivory, tr: 0.03 } )
		+ T( 14, 72, 13, 'ご希望のお取引をお選びください', { w: 700, c: C.ink, tr: 0.01 } )
		+ key( 14, 84, 'お引き出し', C.navy ) + key( 164, 84, 'お預け入れ', C.teal ) + key( 14, 148, '残高照会', C.gold ) + key( 164, 148, 'お振り込み', C.red )
		+ R( 0, 216, W, 24, '#d0dbde' ) + T( 14, 232, 10, '24時間ご利用いただけます', { w: 700, c: C.ink } ) + T( 306, 232, 10, 'English', { a: 'e', w: 700, c: C.navy } );

} );

def( 'sc_copy', 0.3, 0.2, 240, 160, ( W, H ) =>
	R( 0, 0, W, H, '#eef1ee' ) + R( 0, 0, W, 26, C.teal ) + T( 12, 18, 12.5, 'マルチコピー機', { w: 700, c: C.paper } ) + T( 228, 17.500, 10, 'A4', { a: 'e', w: 700, c: C.paper } )
	+ G( 'translate(120 62)', R( - 24, 6, 48, 11, C.ink, 2 ) + R( - 17, - 17, 34, 23, C.paper ) + box( - 17, - 17, 34, 23, C.ink, 2 ) + R( - 15, 9.5, 30, 2, '#eef1ee' ) + O( 19, - 14, 11, C.gold ) + R( 17.900, - 20, 2.2, 7.5, C.ink, 1 ) + O( 19, - 9.300, 1.4, C.ink ) )
	+ T( 120, 109, 21, '用紙がありません', { a: 'm', w: 900, c: C.ink, tr: 0.02 } )
	+ T( 120, 131, 11.5, 'A4用紙を補給してください。', { a: 'm', w: 700, c: C.ink } ) + T( 120, 147, 10, '店員をお呼びください。', { a: 'm', w: 700, c: C.grey } ) );

def( 'sc_pos_customer', 0.2, 0.12, 160, 96, ( W, H ) =>
	R( 0, 0, W, H, C.deep ) + crescent( 80, 23, 13 )
	+ T( 80, 56, 18, 'いらっしゃいませ', { a: 'm', w: 700, c: C.ivory, tr: 0.02 } )
	+ T( 80, 77, 10, '雨の中、ありがとうございます', { a: 'm', w: 500, c: C.gold, k: 0.5 } ) );

def( 'sc_pos_clerk', 0.3, 0.2, 240, 160, ( W, H ) => {

	const keys = [ [ '中華まん', C.gold ], [ 'おでん', C.gold ], [ '揚げ物', C.gold ], [ 'コーヒー', C.gold ], [ 'たばこ', C.teal ], [ '宅配便', C.teal ], [ '公共料金', C.teal ], [ '切手', C.teal ], [ 'レジ袋', '#dfe5e6' ], [ '割引', '#dfe5e6' ], [ '取消', '#dfe5e6' ], [ '保留', '#dfe5e6' ] ];
	let s = R( 0, 0, W, H, '#cdd6d8' ) + R( 0, 0, W, 17, C.navy ) + T( 7, 12.500, 9.5, 'レジ2', { w: 700, c: C.ivory } ) + T( 233, 12.500, 9.5, '担当：みなと', { a: 'e', w: 700, c: C.ivory } );
	s += R( 5, 22, 88, 133, C.paper ) + T( 10, 34, 9, '商品名', { w: 700, c: C.grey } ) + T( 88, 34, 9, '金額', { a: 'e', w: 700, c: C.grey } );
	for ( let i = 0; i < 5; i ++ ) s += R( 10, 39.5 + i * 13.5, 78, 0.8, C.line );
	s += R( 5, 111, 88, 44, '#e6ecec' ) + T( 10, 125, 10, '合計', { w: 700, c: C.ink } ) + T( 88, 147, 24, '¥0', { a: 'e', w: 900 } );
	keys.forEach( ( [ t, c ], i ) => {

		const x = 98 + ( i % 3 ) * 46, y = 22 + Math.floor( i / 3 ) * 26.5;
		s += R( x, y, 43, 23.5, c, 2 ) + T( x + 21.500, y + 15.200, 9.5, t, { a: 'm', w: 700, c: c === C.teal ? '#fff' : C.ink, k: 0.6 } );

	} );
	return s + R( 98, 129, 135, 26, C.red, 2 ) + T( 165.5, 147, 14, '会計', { a: 'm', w: 900, c: C.paper, tr: 0.3 } );

} );

def( 'sc_coffee', 0.26, 0.34, 182, 238, ( W, H ) => {

	const cup = ( x, y, k ) => G( `translate(${ x } ${ y }) scale(${ k })`, P( 'M-13-17h26l-3.500 34h-19z', C.paper ) + R( - 15, - 20, 30, 4.500, C.paper, 2 ) + crescent( 0, 0, 9, '#c9962c' ) );
	const key = ( x, y, k, size, yen, col ) => R( x, y, 74, 76, col, 6 ) + cup( x + 24, y + 58 - 17 * k, k ) + T( x + 57, y + 30, 17, size, { a: 'm', w: 900, c: C.paper } ) + T( x + 67, y + 68, 13, '¥' + yen, { a: 'e', w: 700, c: C.paper } );
	return R( 0, 0, W, H, '#20262e' )
		+ T( 91, 21, 11, 'カップを置いて、押してください', { a: 'm', w: 700, c: C.ivory, k: 0.6 } )
		+ T( 13, 47, 12, 'ホットコーヒー', { w: 700, c: C.gold } ) + key( 13, 54, 0.85, 'R', 120, '#6b4a35' ) + key( 95, 54, 1.12, 'L', 180, '#6b4a35' )
		+ T( 13, 150, 12, 'カフェラテ', { w: 700, c: C.gold } ) + key( 13, 156, 0.85, 'R', 180, '#a27a55' ) + key( 95, 156, 1.12, 'L', 230, '#a27a55' );

} );

// ---------------------------------------------------------------- wear

/** fractal noise in one colour, only where the shape is; more gain and off = sparser, harder flecks */
function speckle( shape, W, H, color, { fx = 0.2, fy = fx, seed = 1, gain = 4, off = 2, oct = 3, op = 1 } = {} ) {

	const i = id(), [ r, g, b ] = [ 1, 3, 5 ].map( k => n( parseInt( color.slice( k, k + 2 ), 16 ) / 255 ) );
	return `<filter id="${ i }" filterUnits="userSpaceOnUse" x="0" y="0" width="${ W }" height="${ H }" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency="${ fx } ${ fy }" numOctaves="${ oct }" seed="${ seed }"/><feColorMatrix values="0 0 0 0 ${ r }  0 0 0 0 ${ g }  0 0 0 0 ${ b }  ${ gain } 0 0 0 ${ - off }"/><feComposite in2="SourceAlpha" operator="in"/></filter><g filter="url(#${ i })" opacity="${ op }">${ shape }</g>`;

}

/** the drawing with holes worn through it */
function worn( body, W, H, { fx = 0.1, fy = fx, seed = 1, gain = 7, off = 4 } = {} ) {

	const i = id();
	return `<filter id="${ i }" filterUnits="userSpaceOnUse" x="0" y="0" width="${ W }" height="${ H }" color-interpolation-filters="sRGB"><feTurbulence type="fractalNoise" baseFrequency="${ fx } ${ fy }" numOctaves="3" seed="${ seed }"/><feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  ${ gain } 0 0 0 ${ - off }" result="h"/><feComposite in="SourceGraphic" in2="h" operator="out"/></filter><g filter="url(#${ i })">${ body }</g>`;

}

/** years out in the weather: paled, streaked by rain, a little dirt */
const weather = ( W, H, seed, pale = 0.13 ) => {

	const all = R( 0, 0, W, H, '#000' );
	return R( 0, 0, W, H, '#d9d6c8', 0, `opacity="${ pale }"` )
		+ speckle( all, W, H, '#4b463a', { fx: 0.09, fy: 0.008, seed, gain: 2.2, off: 1.15, op: 0.22 } )
		+ speckle( all, W, H, '#3f3a30', { fx: 0.6, seed: seed + 1, gain: 7, off: 4.6, op: 0.4 } );

};

// ---------------------------------------------------------------- street: pole ads and plates

const screws = ( W, H ) => [ 9, H - 9 ].map( y => O( W / 2, y, 2.6, '#8d9092' ) + O( W / 2, y, 1, '#4c4f52' ) ).join( '' );

def( 'dp_1', 0.34, 1.24, 96, 350, ( W, H ) =>
	R( 0, 0, W, H, '#2c4a73' ) + box( 3, 3, W - 6, H - 6, C.ivory, 1.2 )
	+ mark( 48, 42, 24, C.ivory, '#c9a24c' )
	+ V( 63, 80, 39, NAME, { f: 'maru', w: 900, k: 0.5, tr: 0.05, c: C.ivory } )
	+ V( 23, 90, 17, 'この先', { w: 700, k: 0.4, tr: 0.1, c: C.gold } )
	+ T( 25, 180, 22, '30', { a: 'm', w: 900, c: C.gold } ) + T( 25, 199, 17, 'm', { a: 'm', w: 900, c: C.gold } )
	+ R( 8, 281, 80, 48, C.ivory ) + P( 'M48 287l19 18h-11v18H40v-18H29z', '#2c4a73' )
	+ weather( W, H, 11 ) + screws( W, H ) );

def( 'dp_2', 0.34, 1.24, 96, 350, ( W, H ) =>
	R( 0, 0, W, H, '#e6e2d2' ) + R( 0, 0, W, 66, '#557a66' ) + R( 0, H - 62, W, 62, '#557a66' )
	+ R( 40, 17, 16, 34, '#e6e2d2', 2 ) + R( 31, 26, 34, 16, '#e6e2d2', 2 )
	+ V( 61, 78, 34, 'みどり内科', { w: 900, k: 0.5, tr: 0.04, c: '#33503f' } )
	+ V( 22, 84, 14, '内科・小児科', { w: 700, k: 0.3, tr: 0.08, c: '#33503f' } )
	+ T( 48, 312, 14, 'この先', { a: 'm', w: 700, c: '#f0ede0' } ) + T( 48, 334, 17, '左へ', { a: 'm', w: 900, c: '#f0ede0', tr: 0.1 } )
	+ weather( W, H, 23 ) + screws( W, H ) );

def( 'dp_plate', 0.15, 0.5, 66, 220, ( W, H ) =>
	R( 0, 0, W, H, '#305478' ) + box( 3, 3, W - 6, H - 6, C.ivory, 1.2, 4 )
	+ V( 33, 20, 25, '月見台二丁目', { w: 700, k: 0.3, tr: 0.04, c: C.ivory } )
	+ R( 14, 171, 38, 1.2, C.ivory ) + T( 33, 205, 32, '7', { a: 'm', w: 900, c: C.ivory } )
	+ weather( W, H, 37, 0.1 ) );

// ---------------------------------------------------------------- street: road paint and iron

// road lettering is built from even, straight-cut bars, not from a font; 100 x 100 per character
const ROAD = [
	[ 'M53 2V90', 'M53 43H91', 'M22 31V90', 'M3 90H97' ],
	[ 'M11 17H89', 'M17 43H83', 'M55 1V73C55 97 15 99 13 81C13 64 53 64 93 93' ],
	[ 'M29 1V99', 'M4 25H42L7 73', 'M29 55C44 36 58 20 68 24C79 29 72 50 70 70C68 94 83 96 97 74' ]
];

def( 'rd_tomare', 1.7, 3.2, 200, 376, ( W, H ) => {

	const paint = ROAD.map( ( strokes, i ) => G( `translate(30 ${ 6 + i * 126 }) scale(1.4 1.12)`, ...strokes.map( d => S( d, '#d9d8d0', 11.5, 'stroke-linejoin="miter"' ) ) ) ).join( '' );
	const body = paint + speckle( paint, W, H, '#8f8f89', { fx: 0.35, seed: 8, gain: 6, off: 3.3, op: 0.8 } )
		+ speckle( paint, W, H, '#b9b7ab', { fx: 0.03, seed: 4, gain: 4, off: 2, op: 0.7 } );
	// broad patches rubbed thin by tyres, then the grain of the asphalt showing through
	return worn( worn( body, W, H, { fx: 0.045, fy: 0.02, seed: 12, gain: 10, off: 6.1 } ), W, H, { fx: 0.3, seed: 5, gain: 9, off: 5.55 } );

}, { alpha: true } );

def( 'rd_manhole', 0.68, 0.68, 256, 256, ( W, H ) => {

	const c = 128, clip = id(), face = '#6c6e6f';
	/** raised metal: a shadow below, a lit top edge, then the face */
	const raised = ( d, w = 0, col = face ) => [ [ 1.6, '#1f2123' ], [ - 0.9, '#92948f' ], [ 0, col ] ].map( ( [ o, k ] ) => G( `translate(${ o } ${ o })`, w ? S( d, k, w, 'stroke-linecap="round"' ) : P( d, k ) ) ).join( '' );
	const ring = ( r, w ) => raised( `M${ c - r } ${ c }a${ r } ${ r } 0 1 0 ${ r * 2 } 0a${ r } ${ r } 0 1 0 ${ - r * 2 } 0`, w );
	const dot = ( x, y, r ) => raised( `M${ n( x - r ) } ${ n( y ) }a${ r } ${ r } 0 1 0 ${ r * 2 } 0a${ r } ${ r } 0 1 0 ${ - r * 2 } 0z` );

	let s = O( c, c, 127, '#34363a' ) + ring( 122, 5 );
	for ( let i = 0; i < 40; i ++ ) s += G( `rotate(${ i * 9 } ${ c } ${ c })`, R( c - 4.5, 11, 9, 10, face, 1.5 ) );
	s += ring( 102, 6 );

	// waves: rows of nested arches, the nearer row covering the one behind
	let sea = '';
	for ( let row = 0; row < 5; row ++ ) for ( let k = - 1; k < 7; k ++ ) {

		const x = 26 + k * 40 + ( row % 2 ) * 20, y = 148 + row * 20;
		sea += P( `M${ x - 22 } ${ y + 2 }a22 22 0 0 1 44 0z`, '#34363a' );
		for ( const r of [ 20, 13.5, 7 ] ) sea += raised( `M${ x - r } ${ y }a${ r } ${ r } 0 0 1 ${ r * 2 } 0`, 3.4 );

	}

	s += `<clipPath id="${ clip }"><circle cx="${ c }" cy="${ c }" r="97"/></clipPath><g clip-path="url(#${ clip })">${ sea }</g>`;

	// the moon over the water, a ring round it, and stars
	s += ring( 0.01, 0.01 ) + dot( 128, 80, 33 ) + O( 140, 70, 27, '#34363a' ) + S( 'M140 43a27 27 0 0 1 0 54', '#1f2123', 1.5 );
	for ( const [ x, y, r ] of [ [ 70, 82, 5 ], [ 186, 92, 4 ], [ 84, 52, 3.5 ], [ 176, 56, 5.5 ], [ 58, 114, 3.5 ], [ 196, 122, 3 ], [ 128, 36, 3 ] ] ) s += dot( x, y, r );
	s += raised( 'M48 126h38M170 126h38M96 136h64', 4.5 );
	// lifting slots
	s += R( 119, 232, 18, 7, '#101113', 3 ) + R( 119, 17, 18, 7, '#101113', 3 );

	const disc = O( c, c, 127, '#000' );
	return s + speckle( disc, W, H, '#17181a', { fx: 0.3, seed: 6, gain: 6, off: 3.1, op: 0.7 } )
		+ speckle( disc, W, H, '#9a9c98', { fx: 0.55, seed: 9, gain: 8, off: 5, op: 0.45 } )
		+ speckle( disc, W, H, '#6a4a33', { fx: 0.022, seed: 2, gain: 4, off: 2.1, op: 0.4 } )
		+ `<circle cx="${ c }" cy="${ c }" r="126" fill="none" stroke="#1d1e20" stroke-width="2"/>`;

}, { alpha: true } );

// ---------------------------------------------------------------- street: bus stop

def( 'bs_head', 0.56, 0.56, 170, 170, ( W, H ) => {

	const c = 85, disc = O( c, c, 84, '#000' );
	return O( c, c, 84, '#305478' ) + O( c, c, 77, '#ece8da' )
		+ T( c, 40, 19, 'バス停', { a: 'm', w: 900, tr: 0.12, c: '#305478' } )
		+ R( 8, 53, 154, 45, '#305478' ) + T( c, 83, 23, '月見台二丁目', { a: 'm', w: 900, k: 0.6, c: C.ivory } )
		// bus, seen from the front
		+ G( 'translate(85 126)', R( - 19, - 20, 38, 36, '#305478', 6 ) + R( - 14, - 13, 28, 14, '#ece8da', 2 ) + R( - 8, - 17.5, 16, 2.5, '#ece8da', 1 ) + O( - 10, 8, 3, '#ece8da' ) + O( 10, 8, 3, '#ece8da' ) + R( - 16, 16, 8, 5, '#305478', 1 ) + R( 8, 16, 8, 5, '#305478', 1 ) )
		+ speckle( disc, W, H, '#6f5a3c', { fx: 0.04, seed: 14, gain: 4, off: 2.1, op: 0.35 } )
		+ speckle( disc, W, H, '#3f3a30', { fx: 0.5, seed: 15, gain: 7, off: 4.6, op: 0.4 } );

}, { alpha: true } );

def( 'bs_table', 0.38, 0.5, 228, 300, ( W, H ) => {

	let s = R( 0, 0, W, H, '#f1eee2' ) + R( 0, 0, W, 52, '#305478' )
		+ T( 114, 24, 17, '月見台二丁目', { a: 'm', w: 900, c: C.ivory, k: 0.5 } ) + T( 114, 43, 11, '月見駅ゆき　時刻表', { a: 'm', w: 700, c: C.ivory, k: 0.3 } )
		+ R( 8, 58, 212, 15, C.sand ) + T( 24, 69.5, 9.5, '時', { a: 'm', w: 700, c: C.ink } ) + T( 84, 69.5, 9.5, '平日', { a: 'm', w: 700, c: C.ink } ) + T( 172, 69.5, 9.5, '土曜・休日', { a: 'm', w: 700, c: C.ink, k: 0.4 } );
	const week = [ '22 48', '08 24 41 56', '05 18 33 49', '12 42', '12 42', '12 42', '12 42', '12 42', '12 42', '12 42', '08 33 56', '14 36 55', '12 34 55', '18 47', '16 46', '15 45', '12 46', '10' ];
	const rest = [ '45', '18 48', '14 39', '02 32', '12 42', '12 42', '12 42', '12 42', '12 42', '12 42', '12 42', '12 42', '12 42', '15 45', '15 45', '18 48', '24', '02' ];
	week.forEach( ( m, i ) => {

		const y = 75 + i * 11.6;
		if ( i % 2 ) s += R( 8, y, 212, 11.6, '#e4e0d1' );
		s += T( 24, y + 9.2, 9.5, String( 6 + i ), { a: 'm', w: 900, c: '#305478' } ) + T( 45, y + 9.2, 9.5, m, { w: 500, c: C.ink } ) + T( 137, y + 9.2, 9.5, rest[ i ], { w: 500, c: C.ink } );

	} );
	return s + R( 40, 58, 1, 226, C.line ) + R( 129, 58, 1, 226, C.line ) + T( 10, 294, 8.5, '道路の状況により、遅れることがあります。', { w: 500, c: C.ink, k: 0.5 } )
		+ weather( W, H, 41, 0.05 );

} );

// ---------------------------------------------------------------- street: nobori flags

/** flag with its sewn edge and the loops that hold it to the pole (on the left) and the arm (on top) */
function flag( key, ground, c, accent, word, size, lead, art ) {

	def( key, 0.56, 1.75, 130, 406, ( W, H ) => {

		let s = R( 0, 0, W, H, ground ) + art( W, H );
		s += R( 0, 0, 10, H, '#ebe7da' ) + R( 0, 0, W, 9, '#ebe7da' );
		for ( let y = 24; y < H - 12; y += 62 ) s += R( 0, y, 11, 15, '#cfcab9' ) + R( 2, y + 3.5, 7, 8, '#8f8b7e', 1 );
		for ( const x of [ 34, 74, 112 ] ) s += R( x, 0, 15, 10, '#cfcab9' ) + R( x + 3.5, 2, 8, 6, '#8f8b7e', 1 );
		s += S( `M13 ${ H }V12H${ W }`, c, 0.8, 'stroke-dasharray="4 3" opacity=".45"' );
		// the small lead-in hangs beside the big word, which stays clear of the picture
		s += V( 31, 30, 15, lead, { f: 'antique', w: 400, k: 0.3, tr: 0.1, c: accent } )
			+ V( 80, 34, size, word, { f: 'antique', w: 400, k: 0.6, tr: 0.02, c } );
		// soft folds in the cloth
		const i = id();
		return s + `<linearGradient id="${ i }" x1="0" y1="0" x2="1" y2=".06"><stop offset="0" stop-color="#000" stop-opacity="0"/><stop offset=".22" stop-color="#000" stop-opacity=".09"/><stop offset=".4" stop-color="#fff" stop-opacity=".07"/><stop offset=".68" stop-color="#000" stop-opacity=".08"/><stop offset=".86" stop-color="#fff" stop-opacity=".05"/><stop offset="1" stop-color="#000" stop-opacity=".06"/></linearGradient>` + R( 0, 0, W, H, `url(#${ i })` );

	} );

}

flag( 'nb_oden', C.deep, C.ivory, C.gold, 'おでん', 72, 'だしがしみてる', () =>
	O( 70, 352, 49, '#28466f' ) + shadow( 70, 386, 45, 6, 0.6, '#040912' ) + photo( 'oden', 15, 309, 112 ) );
flag( 'nb_nikuman', '#f1e8d2', C.navy, C.red, '肉まん', 72, 'ふかしたて', () =>
	O( 70, 352, 49, C.moon ) + shadow( 70, 383, 42, 6, 0.4 ) + photo( 'nikuman', 17, 312, 106 ) );
flag( 'nb_coffee', '#3f6f70', C.ivory, C.moon, '淹れたて珈琲', 45, '一杯ずつ', () =>
	O( 70, 356, 42, '#558283' ) + shadow( 72, 396, 27, 4, 0.5, '#122627' ) + photo( 'coffee', 38, 312, 66 ) );

// ---------------------------------------------------------------- street: fence banner

def( 'fence_banner', 3.4, 1.1, 420, 136, ( W, H ) => {

	const cloth = 'M4 6Q105 11 210 7T416 5Q412 68 417 130Q315 125 210 130T3 131Q8 70 4 6Z';
	const holes = [ [ 14, 16 ], [ 210, 15 ], [ 406, 15 ], [ 14, 121 ], [ 210, 121 ], [ 406, 121 ] ];
	const ring = ( x, y, r ) => `M${ x - r } ${ y }a${ r } ${ r } 0 1 0 ${ r * 2 } 0a${ r } ${ r } 0 1 0 ${ - r * 2 } 0Z`;
	const shape = cloth + holes.map( ( [ x, y ] ) => ring( x, y, 3 ) ).join( '' );
	const c = '#e9e8de', o = { f: 'maru', w: 900, k: 0.5, tr: 0.12, c, a: 'm' };
	const letters = T( 210, 53, 33, 'やさしさが', o ) + T( 210, 95, 33, 'この街をつなぐ', o ) + T( 210, 117, 10.5, '月見通り商店街', { ...o, w: 700, tr: 0.3 } );
	const all = P( shape, '#000', 'fill-rule="evenodd"' );
	return P( shape, '#607f86', 'fill-rule="evenodd"' ) + S( 'M9 24Q210 28 411 23M9 113Q210 109 411 112', '#b9c3bd', 1, 'stroke-dasharray="5 3" opacity=".55"' )
		+ worn( letters, W, H, { fx: 0.28, seed: 19, gain: 8, off: 4.9 } )
		// sun-bleached, with old rain marks
		+ speckle( all, W, H, '#c9ccc0', { fx: 0.012, fy: 0.02, seed: 7, gain: 3, off: 1.35, op: 0.42 } )
		+ speckle( all, W, H, '#3e4a48', { fx: 0.07, fy: 0.01, seed: 17, gain: 3.5, off: 2, op: 0.3 } )
		+ holes.map( ( [ x, y ] ) => S( ring( x, y, 4.2 ), '#9b9a8e', 2.4 ) ).join( '' );

}, { alpha: true } );

// ---------------------------------------------------------------- street: boards and labels

def( 'p_sign', 0.56, 0.76, 224, 304, ( W, H ) =>
	R( 0, 0, W, H, '#efece0' ) + box( 6, 6, W - 12, H - 12, C.navy, 2, 6 )
	+ R( 62, 22, 100, 100, C.navy, 10 ) + T( 114, 101, 82, 'P', { a: 'm', w: 900, c: C.ivory } )
	+ T( 112, 165, 40, '駐車場', { a: 'm', w: 900, k: 0.5, tr: 0.08 } )
	+ R( 22, 179, 180, 1.2, C.navy )
	+ T( 112, 204, 17, 'ツキマートご利用の', { a: 'm', w: 700, k: 0.6, c: C.ink } ) + T( 112, 227, 17, 'お客様専用', { a: 'm', w: 700, k: 0.5, c: C.ink, tr: 0.06 } )
	+ R( 22, 242, 180, 42, C.navy, 4 ) + T( 112, 272, 27, '30分まで', { a: 'm', w: 900, c: C.gold, k: 0.5, tr: 0.04 } )
	+ weather( W, H, 53, 0.06 ) );

def( 'lb_smoke', 0.4, 0.2, 170, 85, ( W, H ) =>
	R( 0, 0, W, H, C.paper ) + box( 4, 4, W - 8, H - 8, C.navy, 1.2, 3 )
	+ G( 'translate(35 48)', R( - 19, 0, 29, 8, C.navy, 1 ) + R( 12, 0, 3, 8, C.navy ) + R( 17, 0, 3, 8, C.navy ) + S( 'M16-5c0-7-11-5-11-13s6-5 6-10M22-5c0-9-7-9-7-15', C.teal, 2.4, 'stroke-linecap="round"' ) )
	+ T( 111, 43, 28, '喫煙所', { a: 'm', f: 'maru', w: 900, k: 0.5, tr: 0.05 } )
	+ T( 111, 64, 9.5, '20歳未満は立入禁止', { a: 'm', w: 700, c: C.ink, k: 0.5 } ) );

def( 'lb_ice', 0.6, 0.2, 210, 70, ( W, H ) => {

	const flake = ( x, y, r ) => G( `translate(${ x } ${ y })`, ...[ 0, 60, 120 ].map( a => G( `rotate(${ a })`, S( `M0 ${ - r }V${ r }M-4 ${ - r + 1 }L0 ${ - r + 5 }L4 ${ - r + 1 }M-4 ${ r - 1 }L0 ${ r - 5 }L4 ${ r - 1 }`, C.ivory, 2, 'stroke-linecap="round"' ) ) ) );
	return R( 0, 0, W, H, '#3f7f8c' ) + R( 0, H - 6, W, 6, C.ivory ) + flake( 36, 32, 19 )
		+ T( 132, 38, 30, 'アイス・氷', { a: 'm', f: 'maru', w: 900, k: 0.6, tr: 0.02, c: C.ivory } )
		+ T( 132, 54, 9.5, 'ICE CREAM & ICE', { a: 'm', f: 'maru', w: 700, tr: 0.16, c: C.ivory } );

} );

// one bin each
for ( const [ key, ja, en ] of [ [ 'lb_can', 'かん・びん', 'CANS / GLASS' ], [ 'lb_pet', 'ペットボトル', 'PET BOTTLES' ] ] ) def( key, 0.4, 0.0889, 180, 40, ( W, H ) =>
	R( 0, 0, W, H, C.teal ) + T( 90, 23, 20, ja, { a: 'm', w: 900, c: C.paper, k: 0.55, tr: 0.05 } ) + T( 90, 35, 8.5, en, { a: 'm', w: 700, c: C.paper, tr: 0.14 } ) );

def( 'notice', 0.9, 0.6, 390, 260, ( W, H ) => {

	const paper = ( x, y, w, h, rot, fill, ...s ) => G( `rotate(${ rot } ${ x + w / 2 } ${ y + h / 2 })`, R( x + 2, y + 3, w, h, '#000', 0, 'opacity=".22"' ), R( x, y, w, h, fill ), ...s, O( x + w / 2, y + 6, 3.4, C.red ), O( x + w / 2 - 1, y + 5, 1.1, '#f0b7ae' ) );
	const t = ( x, y, size, str, o = {} ) => T( x, y, size, str, { a: 'm', w: 700, c: C.ink, k: 0.5, ...o } );
	// a sitting cat: tail, body, head with ears, white chest
	const cat = G( 'translate(75 151)',
		S( 'M14 24C32 26 34 8 27 1', C.ink, 6, 'stroke-linecap="round"' )
		+ P( 'M-17 28c-2-18 4-30 17-30s19 12 17 30z', C.ink )
		+ P( 'M-15-10l-1-21 10 8c4-1 8-1 12 0l10-8-1 21c0 9-7 14-15 14s-15-5-15-14z', C.ink )
		+ P( 'M-6 8q6 5 12 0l-3 16h-6z', C.paper ) + O( - 6, - 11, 2.6, C.gold ) + O( 6, - 11, 2.6, C.gold ) + P( 'M-2-5h4l-2 2.500z', C.paper )
		+ S( 'M-8-3l-12-1M-8 0l-11 3M8-3l12-1M8 0l11 3', C.grey, 0.8 ) );
	let s = R( 0, 0, W, H, '#8a6f52' ) + R( 9, 9, W - 18, H - 18, '#5f7a68' ) + box( 9, 9, W - 18, H - 18, '#3f5245', 2 )
		+ speckle( R( 9, 9, W - 18, H - 18, '#000' ), W, H, '#2f4236', { fx: 0.5, seed: 27, gain: 6, off: 3.3, op: 0.6 } )
		+ R( 111, 15, 168, 27, C.paper, 2 ) + t( 195, 34.5, 16, '月見台二丁目 掲示板', { c: C.navy, w: 900 } );
	s += paper( 20, 52, 116, 192, - 1.6, '#fbf8ee',
		t( 78, 78, 14, '迷い猫のおしらせ', { w: 900, c: C.red } ),
		t( 78, 100, 10.5, '黒猫の「のり」です。' ), cat,
		t( 78, 196, 9.5, '金色の目、首輪はありません。' ), t( 78, 212, 9.5, '見かけた方は、ツキマート' ), t( 78, 225, 9.5, '店頭までお知らせください。' ) );
	let lanterns = S( 'M152 66q41 9 82 0', C.ink, 1 );
	for ( let i = 0; i < 4; i ++ ) {

		const x = 160 + i * 22, y = 69 + [ 0, 3, 3, 0 ][ i ];
		lanterns += R( x - 5, y, 10, 3, C.ink ) + `<ellipse cx="${ x }" cy="${ y + 11 }" rx="8" ry="9" fill="${ C.red }"/>` + S( `M${ x - 7 } ${ y + 8 }h14M${ x - 7 } ${ y + 14 }h14`, '#e7a79c', 0.8 ) + R( x - 5, y + 19, 10, 3, C.ink );

	}

	s += paper( 146, 54, 108, 148, 1.3, '#f6e6bd', lanterns,
		t( 200, 125, 27, '秋まつり', { f: 'antique', w: 400, k: 0.55, c: C.navy } ),
		R( 162, 135, 76, 1, C.navy ),
		t( 200, 153, 12.5, '10月18日' ), t( 200, 169, 10.5, '午前10時から' ), t( 200, 184, 10.5, '月見台公園にて' ) );
	const day = ( y, a, b ) => T( 272, y, 10.5, a, { w: 700, c: C.ink, k: 0.5 } ) + T( 367, y, 10.5, b, { a: 'e', w: 900, k: 0.6 } ) + R( 272, y + 6, 95, 0.8, C.line );
	s += paper( 264, 58, 111, 134, - 0.9, '#e6eeec',
		t( 319.5, 84, 15, 'ゴミの日', { w: 900, c: C.navy } ),
		day( 108, 'もえるゴミ', '月・木' ), day( 129, 'びん・缶', '水' ), day( 150, 'ペットボトル', '金' ),
		t( 319.5, 173, 9, '朝8時までに出してください' ) );
	return s + paper( 158, 213, 204, 30, - 0.6, '#f3f1e8', t( 260, 233, 11, '夜間の騒音に、ご配慮ください。' ) );

} );

// ---------------------------------------------------------------- page

export async function init( { fonts, photos } ) {

	await Promise.all( [ loadFonts( fonts ), loadPhotos( photos ) ] );

}

// Atlas density of signs that are small or far away in the game: they are drawn at the size given in def()
// and rendered down by this factor, so that everything fits one 2048 sheet.
const DENSITY = {
	sh_shelf: 0.8, sh_tobacco: 0.6, sh_atm: 0.8, sh_machines: 0.8, pylon: 0.82,
	hd_fridge: 0.86, sc_atm: 0.85, notice: 0.86, bs_table: 0.78, p_sign: 0.76, rd_manhole: 0.8, rd_tomare: 0.88, clock: 0.8, lb_wet: 0.82, dp_1: 0.92, dp_2: 0.92
};

const size = key => SIGNS[ key ].px.map( v => Math.round( v * ( DENSITY[ key ] || 1 ) ) );

export const list = () => Object.entries( SIGNS ).map( ( [ key, s ] ) => ( { key, m: s.m, px: size( key ), alpha: s.alpha, unit: s.px, parts: s.parts } ) );

/** svg markup of one sign, and the texts whose ink leaves the sheet */
export function render( key ) {

	const s = SIGNS[ key ], [ W, H ] = s.px;
	log.length = 0;
	const body = s.draw( W, H ), [ pw, ph ] = size( key );
	const out = log.filter( ( { box, lim: [ w, h ] = [ W, H ] } ) => box[ 0 ] < 0 || box[ 1 ] < 0 || box[ 2 ] > w || box[ 3 ] > h ).map( q => q.str );
	return { svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${ pw }" height="${ ph }" viewBox="0 0 ${ W } ${ H }" preserveAspectRatio="none" text-rendering="geometricPrecision" style="display:block;font-kerning:normal">${ body }</svg>`, W: pw, H: ph, out, texts: log.map( q => q.str ) };

}