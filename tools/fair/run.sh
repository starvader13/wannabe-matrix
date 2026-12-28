#!/bin/sh
# Before/after difficulty numbers (Batch H stream B): player models against Watchers and the Warden, N runs per
# scenario on fixed seeds. SRC=file:///path/to/other/src/ runs another build (the "before"). Headless, no network.
#   masher: strikes the nearest foe every 0.22 s, never dodges    poor: dodges on the glint after 0.34 s, misses 40%
#   average: 0.24 s, misses 15%    good: 0.19 s, misses 5%    idle: stands there
#   roll: pistols by the game's own roll (act 1, someone already out)   at50: the Warden's half-health reinforcement
#   read: the model also dodges pistol bolts it sees coming (Batch I; without it every bolt is left to land)
cd "$(dirname "$0")"
N=${N:-16}
SC='[
{"arch":"masher","foes":1},{"arch":"masher","foes":2},{"arch":"masher","foes":3},
{"arch":"poor","foes":2},{"arch":"poor","foes":3},{"arch":"poor","foes":4,"gun":1},
{"arch":"poor","foes":3,"roll":true},{"arch":"average","foes":3,"roll":true},
{"arch":"average","foes":3,"gun":1},{"arch":"good","foes":4,"gun":1},
{"arch":"poor","foes":4,"gun":1,"read":true},{"arch":"average","foes":3,"gun":1,"read":true},
{"arch":"good","foes":4,"gun":1,"read":true},{"arch":"average","foes":3,"roll":true,"read":true},
{"arch":"idle","foes":3},
{"arch":"masher","foes":0,"keeper":true},{"arch":"poor","foes":0,"keeper":true},{"arch":"poor","foes":0,"keeper":true,"at50":true},
{"arch":"average","foes":0,"keeper":true,"at50":true},{"arch":"idle","foes":0,"keeper":true},
{"arch":"poor","foes":2,"keeper":true}
]'
N=$N SC="$SC" node fightsim.mjs
