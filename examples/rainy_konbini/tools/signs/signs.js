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
	bento: ( f, b ) => P( 'M0-14.500c1.900 0 3.500.9 4.600 2.700l10.200 18.300c1.900 3.500-.2 7-4 7h-21.600c-3.800 0-5.900-3.500-4-7l10.200-18.300c1.100-1.800 2.700-2.700 4.600-2.700z', f ) + R( - 5.4, 2.8, 10.8, 10.9, b ),
	sweets: ( f, b ) => P( 'M-6.600-13h13.200c1.500 0 2.500.8 2.800 2.300l3 16.200h-24.800l3-16.200c.3-1.500 1.300-2.300 2.800-2.300z', f ) + S( 'M-13-3.600h7.800c1.200 0 1 3.600 2.700 3.600s1.500-3.600 2.700-3.600H13', b, 1.9 ) + S( 'M-15.500 10.500h31', f, 2.8, 'stroke-linecap="round"' ),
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
aisle( 'ai_bento', 'bento', 'お弁当・おにぎり', 'BENTO & ONIGIRI' );
aisle( 'ai_sweets', 'sweets', 'スイーツ', 'SWEETS' );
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
counter( 'sg_bakery', 'ベーカリー', 'BAKERY' );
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
	+ shadow( 312, 218, 92, 10, 0.4 ) + photo( 'nikuman', 208, 46, 210 )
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
	+ shadow( 97, 299, 78, 9, 0.4 ) + photo( 'nikuman', 6, 151, 183 )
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

// ---------------------------------------------------------------- shelf edge strips

/** eight paper labels on a rail; items: [ name, price, tag ] */
const strip = ( key, col, items ) => def( key, 1.0, 0.042, 1000, 42, ( W, H ) => {

	const r = random( key.length * 31 + key.charCodeAt( 3 ) );
	let out = R( 0, 0, W, H, '#c6c9c6' ) + R( 0, 0, W, 2, '#dfe1dd' ) + R( 0, H - 2, W, 2, '#a9adaa' );
	items.forEach( ( [ ja, yen, tag ], i ) => {

		const x = i * 125 + 3, w = 119;
		let bars = '';
		for ( let b = x + 8; b < x + 35; ) { const q = r() < 0.3 ? 1.5 : 0.75; bars += `M${ b } 26.500h${ q }v8.500h-${ q }z`; b += q + ( r() < 0.35 ? 1.75 : 1 ); }
		out += R( x, 3, w, 35, tag === 'reco' ? '#f6e2a6' : C.paper, 1 ) + R( x, 3, 3, 35, tag === 'new' ? C.red : col )
			+ T( x + 8, 15.500, 10, ja, { f: 'noto', w: 700, c: C.ink, k: 0.5 } )
			+ P( bars, C.ink )
			+ ( tag === 'new' ? R( x + w - 19, 5.500, 16, 11, C.red, 1 ) + T( x + w - 11, 14.500, 9.5, '新', { a: 'm', f: 'noto', w: 700, c: C.paper } ) : '' )
			+ T( x + w - 5, 35.500, 7.5, '税込', { a: 'e', f: 'noto', w: 700, c: C.ink, k: 0.3 } )
			+ T( x + w - 23, 35.500, 22, String( yen ), { a: 'e', w: 900, c: C.ink, tr: - 0.01 } )
			+ T( x + w - 25 - wide( 22, String( yen ), { w: 900, tr: - 0.01 } ), 35.500, 13, '¥', { a: 'e', w: 900, c: C.ink } );

	} );
	return out;

} );

strip( 'pl_snack', C.gold, [ [ 'ポテトチップス', 148 ], [ 'えびせん', 138 ], [ 'わさび豆', 128 ], [ '柿の種', 158, 'reco' ], [ 'ももグミ', 128 ], [ 'ミニクッキー', 148 ], [ 'ミックスナッツ', 238 ], [ '渋皮栗チョコ', 178, 'new' ] ] );
strip( 'pl_noodle', C.red, [ [ '醤油らーめん', 198 ], [ '味噌らーめん', 198, 'reco' ], [ '塩らーめん', 198 ], [ 'とんこつらーめん', 208 ], [ 'カレーうどん', 208 ], [ 'きつねうどん', 198 ], [ '天ぷらそば', 208 ], [ '焼きそば', 198 ] ] );
strip( 'pl_drink', C.teal, [ [ '緑茶 500ml', 138, 'reco' ], [ '濃い緑茶', 138 ], [ '麦茶', 138 ], [ '烏龍茶', 138 ], [ 'つきの水', 110 ], [ 'よる珈琲', 160 ], [ 'ロイヤルミルクティー', 168 ], [ 'レモンソーダ', 148 ] ] );
strip( 'pl_daily', C.navy, [ [ 'ねこ缶（まぐろ）', 158, 'reco' ], [ '薬用ハミガキ', 298 ], [ '救急ばんそうこう', 258 ], [ '貼るカイロ', 98 ], [ '単3乾電池 4本', 398 ], [ 'やわらかティッシュ', 178 ], [ '歯ブラシ', 198 ], [ 'ビニール傘', 550 ] ] );
strip( 'pl_chill', C.teal, [ [ '鮭おにぎり', 150, 'reco' ], [ 'ツナマヨネーズ', 150 ], [ '梅おにぎり', 130 ], [ 'たまごサンド', 298 ], [ 'からあげ弁当', 498 ], [ 'ざるそば', 438 ], [ 'とろけるプリン', 198, 'new' ], [ 'シュークリーム', 168 ] ] );

// ---------------------------------------------------------------- hand-lettered cards

const pop = ( key, ground, draw ) => def( key, 0.16, 0.11, 150, 103, ( W, H ) => R( 0, 0, W, H, ground ) + draw( W, H ) );
const pen = ( d, c, w, op = 1 ) => S( d, c, w, `stroke-linecap="round" stroke-linejoin="round"${ op < 1 ? ` opacity="${ op }"` : '' }` );
const M = { f: 'yusei', w: 400, k: 0.45 };

pop( 'pop_new', '#f4dfa3', () =>
	T( 75, 55, 42, '新発売', { ...M, a: 'm', tr: 0.02 } )
	+ pen( 'M20 66.500c22-3 74-4 110-2.500', C.red, 2.6 ) + pen( 'M28 71.500c28-2.500 60-3 92-1.500', C.red, 1.6 )
	+ T( 75, 90, 14, 'この秋は、栗。', { ...M, a: 'm', c: C.ink, tr: 0.06 } ) );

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

def( 'nametag', 0.07, 0.03, 112, 48, ( W, H ) =>
	R( 0, 0, W, H, '#fdfcf8' ) + R( 0, 0, W, 13, C.navy ) + crescent( 11, 6.500, 6 ) + T( 20, 9.800, 8, NAME, { ...BRAND, tr: 0.14, c: C.ivory } )
	+ T( W / 2, 37, 21, 'みなと', { a: 'm', f: 'maru', w: 700, c: C.ink, tr: 0.12 } ) );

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

// ---------------------------------------------------------------- page

export async function init( { fonts, photos } ) {

	await Promise.all( [ loadFonts( fonts ), loadPhotos( photos ) ] );

}

export const list = () => Object.entries( SIGNS ).map( ( [ key, s ] ) => ( { key, m: s.m, px: s.px, alpha: s.alpha, bleed: s.bleed || false } ) );

/** svg markup of one sign, and the texts whose ink leaves the sheet */
export function render( key ) {

	const s = SIGNS[ key ], [ W, H ] = s.px;
	log.length = 0;
	const body = s.draw( W, H );
	const out = log.filter( q => q.box[ 0 ] < 0 || q.box[ 1 ] < 0 || q.box[ 2 ] > W || q.box[ 3 ] > H ).map( q => q.str );
	return { svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${ W }" height="${ H }" viewBox="0 0 ${ W } ${ H }" text-rendering="geometricPrecision" style="display:block;font-kerning:normal">${ body }</svg>`, W, H, out, texts: log.map( q => q.str ) };

}