# Five minutes with Allalike

Everything below opens in a browser. Nothing needs a wallet, an install or a token.

1. **Play.** Open [One Glass Short]({{OGS}}) and type `talk to mrs naxby`, `open drawer`, `take key`. Each reply is the contract running the story inside the query that drew the page. The whole story is [18 commands]({{OGS_WALK}}).
2. **See that it is a real Z-machine.** Open [Praxix with `all` typed]({{PRAXIX_ALL}}). Praxix is the public conformance test for Z-machine interpreters. The page is the contract running it on itself; scroll to the end for *All tests passed.*
3. **See the finished game.** [Zork I, 350 of 350]({{ZORK_BEST}}) is a position on chain. [Its line]({{ZORK_LINE}}) is four transactions of 60 commands each, kept from the mailbox to the barrow. Install Frotz and run `dfrotz -s 1 stories/zork1.z3 < stories/zork1.walk`: the same 5,596 words.
4. **See the map.** [Zork I's map]({{ZORK_MAP}}) is drawn from the moves people kept, nothing else.
5. **Keep a position of your own.** Play a few moves, sign with a name and press *Keep* (Adena on {{NET}}) or use the site's guest button. Then open the story page: your branch is in the tree.
6. **Read the code.** [p/zm]({{ZM}}) is the machine, [r/allalike]({{REALM}}) the shelf and the tree. Both are on chain under the Source tab.

| on chain | {{NET}} |
|---|---|
| realm | `{{REALM_PATH}}` |
| engine | `{{ZM_PATH}}` |
| map | `{{ATLAS_PATH}}` |
| site | {{SITE}} |

To run every check yourself: `gno test ./p/zm ./p/atlas ./r/allalike` and `sh tools/conform.sh`.
