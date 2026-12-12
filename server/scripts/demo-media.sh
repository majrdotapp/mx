#!/usr/bin/env bash
# Makes the demo artwork and audio in docker/minio/app/majr/demo/.
#
# The files are committed, so you need this script only to change them. It needs
# ImageMagick 7 (`magick`) and ffmpeg. Each file comes from a fixed seed, so the
# same tool versions give the same pictures and sounds.
#
# The script makes the song covers, the post pictures, and the songs. It does
# not make the three artist pictures (harbor-lights.webp, neon-orchard.webp,
# quiet-hours.webp). Those are photos that their owner gave to MX under the
# Apache License 2.0, with their metadata removed. The photos do not show the
# artists. The artists, songs, and lyrics in api/db/seed/demo.ts are fictional.
set -euo pipefail

OUT="$(cd "$(dirname "$0")/.." && pwd)/docker/minio/app/majr/demo"
mkdir -p "$OUT"

# art <file> <width> <height> <seed> <color-from> <color-to>
# A soft texture in two colors, with one blurred circle (a sun or a moon).
art() {
  local w=$2 h=$3 seed=$4
  local cx=$((w * (25 + seed * 37 % 50) / 100)) cy=$((h * (20 + seed * 53 % 45) / 100))
  local r=$((w * (14 + seed % 9) / 100))
  magick -size "${w}x${h}" -seed "$seed" plasma:fractal -colorspace gray \
    -blur 0x40 -auto-level \( -size 1x256 "gradient:$5-$6" \) -clut \
    \( -size "${w}x${h}" xc:none -fill "$6" \
       -draw "circle $cx,$cy $((cx + r)),$cy" -blur 0x18 -channel A -evaluate multiply 0.85 +channel \) \
    -composite -attenuate 0.25 +noise Gaussian -strip \
    -define webp:method=6 -quality 78 "$OUT/$1"
}

# music <file> <base Hz> <notes per second> <seconds>
# A plucked arpeggio over the chords I, vi, IV, V (two seconds each), with a
# soft pad under it. The pad fades in and out on each chord, so no click.
music() {
  local base=$1 rate=$2 len=$3
  local chord="st(0,mod(floor(t/2),4));st(1,if(eq(ld(0),0),0,if(eq(ld(0),1),9,if(eq(ld(0),2),5,7))))"
  local note="st(2,mod(floor(t*$rate),4));st(3,if(eq(ld(2),0),0,if(eq(ld(2),1),if(eq(ld(0),1),3,4),if(eq(ld(2),2),7,12))))"
  local pluck="0.32*sin(2*PI*t*$base*pow(2,(ld(1)+ld(3))/12))*exp(-11*mod(t,1/$rate))"
  local root="$base/2*pow(2,ld(1)/12)"
  local pad="0.07*(sin(2*PI*t*$root)+sin(2*PI*t*$root*if(eq(ld(0),1),1.189,1.26))+sin(2*PI*t*$root*1.498))*(0.5-0.5*cos(PI*mod(t,2)))"
  ffmpeg -loglevel error -y \
    -f lavfi -i "aevalsrc=exprs='$chord;$note;$pluck+$pad':s=44100:d=$len" \
    -af "afade=t=in:d=1,afade=t=out:st=$((len - 3)):d=3,aecho=0.8:0.6:240:0.25,volume=7dB" \
    -ac 1 -c:a aac -b:a 64k -map_metadata -1 -fflags +bitexact "$OUT/$4"
}

# Song covers (square). The artist pictures are photos; see the top of this file.
art slow-tide.webp 900 900 41 '#0f4c5c' '#e8d5b7'
art lantern-hours.webp 900 900 43 '#3a1c08' '#ffc857'
art night-market.webp 900 900 59 '#14002b' '#ff4f8b'
art paper-boats.webp 900 900 61 '#e8e3d9' '#5b7083'

# Posts (portrait, 4:5).
art post-harbor-1.webp 864 1080 101 '#0f4c5c' '#f2a65a'
art post-harbor-2.webp 864 1080 102 '#1d3b53' '#9fd8cb'
art post-harbor-3.webp 864 1080 103 '#3a1c08' '#ffc857'
art post-neon-1.webp 864 1080 201 '#2b0a3d' '#ff4f8b'
art post-neon-2.webp 864 1080 202 '#14002b' '#29d3b3'
art post-quiet-1.webp 864 1080 301 '#20262e' '#e8e3d9'
art post-quiet-2.webp 864 1080 302 '#5b7083' '#c9b79c'

# One track for each song, 30 seconds each.
music 220.00 4 30 slow-tide.m4a
music 246.94 3 30 lantern-hours.m4a
music 261.63 6 30 night-market.m4a
music 196.00 3 30 paper-boats.m4a

ls -l "$OUT"
