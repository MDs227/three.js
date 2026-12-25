# Builds the small 3D props: assets/cat.glb, assets/kei.glb, assets/taxi.glb
#
#   python tools/build_props.py            all three
#   python tools/build_props.py cat kei    only these
#
# Needs Blender as a Python module plus a few packages (Python 3.13):
#   pip install bpy numpy pillow scipy scikit-image numba fonttools shapely
# Everything is generated from code with fixed seeds; running it again gives the same bytes.

import os
import sys
import tempfile
import time

sys.dont_write_bytecode = True
os.environ.setdefault( 'NUMBA_CACHE_DIR', os.path.join( tempfile.gettempdir(), 'props_numba_cache' ) )
HERE = os.path.dirname( os.path.abspath( __file__ ) )
sys.path.insert( 0, HERE )
ASSETS = os.path.join( HERE, '..', 'assets' )


def main():

	want = [ a for a in sys.argv[ 1: ] if not a.startswith( '-' ) ] or [ 'cat', 'kei', 'taxi' ]
	os.makedirs( ASSETS, exist_ok=True )
	for name in want:
		t = time.time()
		print( name, flush=True )
		if name == 'cat':
			import props_cat
			props_cat.build( os.path.join( ASSETS, 'cat.glb' ) )
		else:
			import props_cars
			getattr( props_cars, 'build_' + name )( os.path.join( ASSETS, name + '.glb' ) )
		print( f'  { time.time() - t:.1f} s', flush=True )


if __name__ == '__main__':

	main()
