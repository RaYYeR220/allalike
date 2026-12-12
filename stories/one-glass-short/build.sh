#!/bin/bash
# Compiles story.inf with Inform 6.41 against lib641 (see port641.py).
cd /mnt/c/Users/egori/AppData/Local/Temp/claude/s/555874567291/scratchpad/agentS || exit 1
rm -f story.z3
~/iftools/usr/bin/inform6 -v3 -s -e "$@" +lib641 story.inf story.z3
