#!/bin/sh
# Puts pictures side by side, two across: tests/sheet.sh <folder> <out.jpg> <name> ...
d=$1; o=$2; shift 2; n=$#; i=""; f=""; k=0; l=""
for a in "$@"; do i="$i -i $d/$a.jpg"; f="$f[$k:v]scale=800:450[v$k];"; s="$s[v$k]"; x=$((k%2*800)); y=$((k/2*450)); l="$l${l:+|}${x}_$y"; k=$((k+1)); done
ffmpeg -v error -y $i -filter_complex "$f${s}xstack=inputs=$n:layout=$l:fill=black" -frames:v 1 -update 1 -q:v 3 "$o"
