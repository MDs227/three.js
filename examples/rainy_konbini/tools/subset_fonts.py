#!/usr/bin/env python3
"""Cut the UI fonts down to the glyphs the game really shows and write assets/fonts/*.woff2.

Run it again whenever text changes in js/i18n.js, js/script.js, js/ui.js or index.html:

	python tools/subset_fonts.py [--src DIR] [more files ...]

--src is a folder that holds node_modules/@fontsource/* and a clone of trevorld/hexfont. Without it the
script fetches both into a temporary folder (needs npm, git and the network). Python needs fonttools + brotli.

All sources are under the SIL Open Font License 1.1:
	Shippori Mincho B1, Zen Kaku Gothic New, DotGothic16, Noto Sans TC (npm @fontsource/*)
	GNU Unifont bitmaps (OFL 1.1 or GPL): only the Traditional Chinese glyphs that DotGothic16 lacks.
	Both are drawn on a 16 x 16 dot grid, so they sit side by side on the receipt.
"""

import argparse, glob, lzma, os, re, subprocess, sys, tempfile

from fontTools import subset
from fontTools.fontBuilder import FontBuilder
from fontTools.merge import Merger
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont

HERE = os.path.dirname( os.path.abspath( __file__ ) )
ROOT = os.path.dirname( HERE )
OUT = os.path.join( ROOT, 'assets', 'fonts' )
LIMIT = 420 * 1024

PACKAGES = [ 'shippori-mincho-b1', 'zen-kaku-gothic-new', 'dotgothic16', 'noto-sans-tc' ]
HEXFONT = 'https://github.com/trevorld/hexfont'

ASCII = ''.join( map( chr, range( 0x20, 0x7f ) ) )
ALWAYS = '¥×·–—‘’“”…、。・「」『』（）！？：／＋〜ー　％円圓'

# Mincho outlines are heavy, so that font only carries the text that is really set in mincho.
MINCHO_BLOCKS = [ 'ENDINGS', 'MAGAZINE' ]
MINCHO_KEYS = [ 'title.tagline', 'pause.title', 'st.lead', 'st.full', 'fail.sign', 'fail.title', 'set.title', 'mag.c1', 'mag.c2', 'mag.c3' ]

TAGGED = r"""\b%s:\s*(['"`])((?:\\.|(?!\1).)*)\1"""


def read( path ):

	with open( path, encoding = 'utf-8' ) as f:
		return f.read()


def tagged( text, lang ):

	return ''.join( m[ 1 ] for m in re.findall( TAGGED % lang, text, re.S ) ).replace( '\\n', '' )


def collect( extra ):

	scripts = sorted( glob.glob( os.path.join( ROOT, 'js', '*.js' ) ) ) + extra
	ja = zh = common = ''
	mincho = '雨夜のコンビニ'  # share.js prints the title under a photograph

	for path in scripts:

		text = read( path )
		ja += tagged( text, 'ja' )
		zh += tagged( text, 'zh' )
		ja += tagged( text, 'en' )  # é, ’ and friends
		name = os.path.basename( path )

		if name == 'ui.js':

			bare = re.sub( r'/\*.*?\*/|//[^\n]*', '', text, flags = re.S )
			common += ''.join( c for c in bare if ord( c ) > 0x7e )

		if name == 'script.js':

			for block in MINCHO_BLOCKS:
				m = re.search( r'export const %s = \{.*?\n\};' % block, text, re.S )
				if m: mincho += tagged( m[ 0 ], 'ja' ) + tagged( m[ 0 ], 'en' )

		if name == 'i18n.js':

			for key in MINCHO_KEYS:
				m = re.search( r"'%s':\s*\{.*?\}" % re.escape( key ), text )
				if m: mincho += tagged( m[ 0 ], 'ja' ) + tagged( m[ 0 ], 'en' )

	page = os.path.join( ROOT, 'index.html' )

	if os.path.exists( page ):

		body = re.sub( r'<script.*?</script>|<!--.*?-->|<head>.*?</head>', '', read( page ), flags = re.S )
		common += ''.join( c for c in re.sub( r'<[^>]*>', '', body ) if ord( c ) > 0x7e )

	base = set( ASCII + ALWAYS )
	clean = lambda s: { c for c in s if c.isprintable() }
	return {
		'ja': clean( ja + common ) | base,
		'zh': clean( zh + common ) | base,
		'mincho': clean( mincho ) | base
	}


def fetch( src ):

	missing = [ p for p in PACKAGES if not os.path.isdir( os.path.join( src, 'node_modules', '@fontsource', p ) ) ]

	if missing:
		subprocess.run( [ 'npm', 'install', '--prefix', src, '--no-audit', '--no-fund', '--ignore-scripts', '--silent' ] + [ '@fontsource/' + p for p in missing ], check = True )

	if not os.path.isdir( os.path.join( src, 'hexfont' ) ):
		subprocess.run( [ 'git', 'clone', '--quiet', '--depth', '1', HEXFONT, os.path.join( src, 'hexfont' ) ], check = True )


def package_file( src, package, slice_name, weight ):

	return os.path.join( src, 'node_modules', '@fontsource', package, 'files', f'{package}-{slice_name}-{weight}-normal.woff2' )


def cut( path, chars, out, flavor = 'woff2' ):

	font = TTFont( path )
	have = chars & { chr( c ) for c in font.getBestCmap() }
	o = subset.Options()
	o.layout_features = [ 'kern', 'palt', 'halt', 'vert', 'vrt2', 'mark', 'mkmk', 'ccmp', 'locl' ]
	o.hinting = False
	o.name_IDs = [ 0, 13, 14 ]  # copyright and licence stay in the file
	o.notdef_outline = True
	o.flavor = flavor
	if flavor is None: o.drop_tables += [ 'vhea', 'vmtx', 'VORG' ]  # parts to be merged: horizontal text only
	s = subset.Subsetter( o )
	s.populate( unicodes = [ ord( c ) for c in have ] )
	s.subset( font )
	subset.save_font( font, out, o )
	return have


def cut_chinese( src, weight, chars, out ):

	"""The chinese-traditional file lacks most full-width punctuation: fetch what it misses from the numbered slices."""

	main = package_file( src, 'noto-sans-tc', 'chinese-traditional', weight )
	missing = { c for c in chars if not '\u3040' <= c <= '\u30ff' } - { chr( c ) for c in TTFont( main ).getBestCmap() }  # kana stay Japanese
	have = set()

	with tempfile.TemporaryDirectory() as tmp:

		parts = [ os.path.join( tmp, 'main.ttf' ) ]
		have |= cut( main, chars, parts[ 0 ], flavor = None )

		for path in sorted( glob.glob( package_file( src, 'noto-sans-tc', '[0-9]*', weight ) ) ):

			take = missing & { chr( c ) for c in TTFont( path ).getBestCmap() }
			if not take: continue
			parts.append( os.path.join( tmp, f'{len( parts )}.ttf' ) )
			have |= cut( path, take, parts[ -1 ], flavor = None )
			missing -= take

		font = Merger().merge( parts )
		font.flavor = 'woff2'
		font.save( out )

	return have


def from_bitmaps( src, chars, out ):

	"""Turn 16 x 16 Unifont bitmaps into outlines on the same grid as DotGothic16 (1 dot = 62.5 units)."""

	table = {}

	for name in ( 'wqy', 'unifont-base' ):

		with lzma.open( os.path.join( src, 'hexfont', 'inst', 'font', 'plane00', name + '.hex.xz' ), 'rt' ) as f:

			for line in f:
				code, bits = line.strip().split( ':' )
				table.setdefault( int( code, 16 ), bits )

	unit, top = 62.5, 880
	order, cmap, glyphs, metrics = [ '.notdef' ], {}, { '.notdef': TTGlyphPen( None ).glyph() }, { '.notdef': ( 1000, 0 ) }

	for c in sorted( chars ):

		bits = table.get( ord( c ) )
		if not bits: continue
		digits = len( bits ) // 16
		width = digits * 4
		pen = TTGlyphPen( None )

		for row in range( 16 ):

			v, x = int( bits[ row * digits:( row + 1 ) * digits ], 16 ), 0

			while x < width:

				if v >> ( width - 1 - x ) & 1:

					start = x
					while x < width and v >> ( width - 1 - x ) & 1: x += 1
					x0, x1, y0, y1 = round( start * unit ), round( x * unit ), round( top - ( row + 1 ) * unit ), round( top - row * unit )
					pen.moveTo( ( x0, y0 ) )
					pen.lineTo( ( x0, y1 ) )
					pen.lineTo( ( x1, y1 ) )
					pen.lineTo( ( x1, y0 ) )
					pen.closePath()

				else: x += 1

		name = 'uni%04X' % ord( c )
		order.append( name )
		cmap[ ord( c ) ] = name
		glyphs[ name ] = pen.glyph()
		metrics[ name ] = ( round( width * unit ), 0 )

	b = FontBuilder( 1000, isTTF = True )
	b.setupGlyphOrder( order )
	b.setupCharacterMap( cmap )
	b.setupGlyf( glyphs )
	b.setupHorizontalMetrics( metrics )
	b.setupHorizontalHeader( ascent = 1160, descent = -288 )
	b.setupNameTable( { 'copyright': 'GNU Unifont glyphs, SIL Open Font License 1.1', 'familyName': 'Tsuki Dot TC', 'styleName': 'Regular' } )
	b.setupOS2( sTypoAscender = 880, sTypoDescender = -120, usWinAscent = 1160, usWinDescent = 288 )
	b.setupPost( keepGlyphNames = False )
	b.font.flavor = 'woff2'
	b.save( out )
	return { chr( c ) for c in cmap }


def main():

	ap = argparse.ArgumentParser( description = 'Subset the UI fonts to the glyphs in use.' )
	ap.add_argument( '--src', help = 'folder with node_modules/@fontsource and hexfont' )
	ap.add_argument( 'files', nargs = '*', help = 'more files with { ja, zh, en } text' )
	args = ap.parse_args()
	src = args.src or os.path.join( tempfile.gettempdir(), 'konbini-fonts' )
	os.makedirs( src, exist_ok = True )
	os.makedirs( OUT, exist_ok = True )
	fetch( src )

	want = collect( args.files )
	jp = lambda package, weight: package_file( src, package, 'japanese', weight )
	out = lambda name: os.path.join( OUT, name + '.woff2' )

	chinese = cut_chinese( src, 400, want[ 'zh' ], out( 'tc-400' ) )
	cut_chinese( src, 700, want[ 'zh' ], out( 'tc-700' ) )
	kana_in_zh = want[ 'zh' ] - chinese  # ツキマート inside Chinese text is drawn by the Japanese font

	gothic = cut( jp( 'zen-kaku-gothic-new', 400 ), want[ 'ja' ] | kana_in_zh, out( 'gothic-400' ) )
	cut( jp( 'zen-kaku-gothic-new', 700 ), want[ 'ja' ] | kana_in_zh, out( 'gothic-700' ) )
	mincho = cut( jp( 'shippori-mincho-b1', 700 ), want[ 'mincho' ], out( 'mincho-700' ) )
	dot = cut( jp( 'dotgothic16', 400 ), want[ 'ja' ] | want[ 'zh' ], out( 'dot-400' ) )
	dot_tc = from_bitmaps( src, ( want[ 'ja' ] | want[ 'zh' ] ) - dot, out( 'dot-tc' ) )

	total = 0

	for path in sorted( glob.glob( os.path.join( OUT, '*.woff2' ) ) ):

		size = os.path.getsize( path )
		total += size
		print( f'{os.path.basename( path ):18}{size / 1024:7.1f} KB' )

	print( f'{"total":18}{total / 1024:7.1f} KB  (limit {LIMIT // 1024} KB)' )

	holes = {
		'gothic': want[ 'ja' ] - gothic,
		'mincho': want[ 'mincho' ] - mincho,
		'chinese': want[ 'zh' ] - chinese - gothic,
		'dot': ( want[ 'ja' ] | want[ 'zh' ] ) - dot - dot_tc
	}
	for name, chars in holes.items():
		if chars: print( f'no glyph in {name}: ' + ' '.join( f'{c} U+{ord( c ):04X}' for c in sorted( chars ) ) )

	if total > LIMIT: sys.exit( 'over the size limit' )


if __name__ == '__main__': main()
