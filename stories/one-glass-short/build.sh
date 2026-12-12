#!/bin/sh
# Compiles the story with Inform 6.41 (6.44 and later need the original
# PunyInform instead of lib, which is version 6.9 ported back to 6.41).
cd "$(dirname "$0")"
"${INFORM:-inform6}" -v3 -s -e +lib story.inf ../one-glass-short.z3
