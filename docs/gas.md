# What a turn costs, and why

Numbers are from `gno test -print-runtime-metrics` and from transactions on a
local node, both at Gno v1.8.1. One unit of gas is meant to be a nanosecond of
a reference machine.

| | gas | storage |
|---|---|---|
| publish Zork I (86,838 bytes) | 40M | 103 KB, 10.3 GNOT deposit |
| keep one move near the house | 39M | 2.9 KB, or 4.6 KB if it finds a room |
| keep 60 moves in the middle of the game | 2.0B to 2.5B | 30 to 49 KB, mostly new rooms |
| Zork I from the mailbox to the barrow, 235 commands | 8.8B in 4 transactions | 166 KB |

A block holds 3B gas. Deposits come back when a position or note is removed.

## Getting there

The same ten opening commands at each step of the way:

| engine | gas per command | commands per transaction |
|---|---|---|
| a direct port: stack slices, a frame struct, one switch | 82M | 36 |
| frames on one flat stack, no `append` in the loop | 52M | 57 |
| operands decoded in place, two parser loops fused | 28M | 107 |

What made the difference, from a line profile of the interpreter:

- **`append` is dear.** Pushing and popping through a slice costs about 7,200
  gas, writing to a preallocated slice about 1,000.
- **A `case` that does not match costs about 315**, so the order of cases
  matters more than their number. They are sorted by how often Zork I, II and
  III execute them.
- **A method call costs about 1,200 on top of its body**, a struct field twice
  as much as a local. The registers live in locals and only rare opcodes leave
  the loop.
- **Half of Zork is two loops.** Before every move Infocom's parser copies the
  previous line so that AGAIN and OOPS work, one byte at a time. The compiled
  bytes are the same in all three games. `fuse.gno` recognises the two
  backward branches that close them and finishes each loop with one `copy`.
  `TestFuse` plays a game with and without it and compares the text, the final
  snapshot and even the budget spent.

## Storage

| shape | bytes |
|---|---|
| a key in `p/nt/avl/v0` | about 2,000 |
| a key in `p/nt/bptree/v0` | about 390, after 4,900 for the first |
| a pointer to a small struct | about 720 |
| an element of a string slice | about 60 |

Moving the three indexes from AVL trees to B+ trees, and a position's children
from a slice to a linked list, took a position from 4.5 KB to 2.9 KB. The
snapshot itself is 300 to 600 bytes: registers, a stack of about 30 words, and
only the bytes of dynamic memory that differ from the story file.
