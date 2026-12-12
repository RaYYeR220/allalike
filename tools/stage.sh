#!/bin/sh
# Writes the packages as they are deployed to build/<namespace>: without tests,
# and with every import moved from the development namespace to the real one.
#
#	sh tools/stage.sh nym-allalike001 [subpath/]
#
# A path on chain is permanent, so rehearsals go to a subpath such as dev1/.
set -e
ns=$1
sub=$2
[ -n "$ns" ] || { echo "usage: stage.sh <namespace> [subpath/]"; exit 1; }
out=build/$ns/$sub
rm -rf "$out"
for pkg in p/zm p/atlas r/allalike; do
	kind=${pkg%%/*}
	dst=$out$pkg
	mkdir -p "$dst"
	for f in "$pkg"/*.gno "$pkg"/gnomod.toml "$pkg"/README.md; do
		[ -f "$f" ] || continue
		case $f in *_test.gno) continue ;; esac
		sed -e "s#gno.land/p/allalike/#gno.land/p/$ns/$sub#g" \
			-e "s#gno.land/r/allalike/#gno.land/r/$ns/$sub#g" "$f" >"$dst/$(basename "$f")"
	done
	echo "$(grep module "$dst/gnomod.toml") $(cat "$dst"/* | wc -c) bytes"
done
