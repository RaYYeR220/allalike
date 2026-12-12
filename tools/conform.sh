#!/bin/sh
# Runs the public Z-machine conformance suites and checks a scripted game
# against Frotz. Needs dfrotz on the path (or in $DFROTZ), unzip and curl.
#
#	sh tools/conform.sh
set -e
here=$(pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
archive=https://ifarchive.org/if-archive/infocom/interpreters/tools
go run ./tools/overlay > overlay.json
go build -overlay overlay.json -o "$tmp/zm" ./cmd/zm
cd "$tmp"
curl -sLo czech.zip $archive/czech_0_8.zip && unzip -qo czech.zip
curl -sLo praxix.zip $archive/praxix.zip && unzip -qo praxix.zip
echo "CZECH:  $(./zm czech.z5 </dev/null | grep Passed:)"
echo "Praxix: $(printf 'all\nquit\ny\n' | ./zm praxix.z5 | tail -5 | grep -i tests)"
for story in zork1 one-glass-short; do
	walk=$here/stories/$story.walk
	[ -f "$walk" ] || continue
	./zm -q -s 1 "$here/stories/$story.z3" <"$walk" >ours
	"${DFROTZ:-dfrotz}" -m -q -w 130 -h 999 -s 1 "$here/stories/$story.z3" <"$walk" >theirs
	# Frotz wraps lines and echoes nothing, so compare words.
	for f in ours theirs; do sed '$s/^>*EOT$//' $f | tr -d '>' | tr -s ' \n\r\t' '\n' | sed '/^$/d' >$f.words; done
	if cmp -s ours.words theirs.words; then
		echo "$story: $(wc -l <"$walk") commands, $(wc -l <ours.words) words, same as Frotz"
	else
		echo "$story: differs from Frotz"; diff ours.words theirs.words | head; exit 1
	fi
done
