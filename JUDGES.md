# Five minutes with Allalike

Everything below opens in a browser. Nothing needs a wallet, an install or a token.

1. **Play on the site.** Open [allalike.vercel.app/play.html](https://allalike.vercel.app/play.html) and type `talk to mrs naxby`, `open drawer`, `take key`. Replies come from the engine built from the contract's own `.gno` files, running in your browser. Press *Keep as a guest*: the contract replays your moves, checks them and stores the position. The address bar changes to the new position and the side panel links to it in gnoweb.
2. **Play with no JavaScript at all.** Open [One Glass Short in gnoweb](https://onyx.testnets.gno.land/r/nym-allalike001/allalike:p/1) and type into the box. Each reply is the contract running the story inside the query that drew the page. The whole story is [18 commands](stories/one-glass-short.walk).
3. **See that it is a real Z-machine.** Open [Praxix with `all` typed](https://onyx.testnets.gno.land/r/nym-allalike001/allalike:p/3?do=all). Praxix is the public conformance test for Z-machine interpreters. The page is the contract running it on itself; scroll to the end for *All tests passed.*
4. **See the finished game.** [Zork I, 350 of 350](https://onyx.testnets.gno.land/r/nym-allalike001/allalike:p/12) is a position on chain, move 235, in the Barrow. Its line is four `Play` transactions kept from the mailbox: [#6](https://onyx.testnets.gno.land/r/nym-allalike001/allalike:p/6), #10, #11 and #12, each one the contract replaying about sixty commands. Install Frotz and run `dfrotz -s 1 stories/zork1.z3 < stories/zork1.walk`: the same 5,596 words.
5. **See the map.** [Zork I's story page](https://onyx.testnets.gno.land/r/nym-allalike001/allalike:s/2) draws the map from the moves people kept, nothing else. Rooms link to the notes left in them.
6. **Keep a position with your own wallet.** With Adena on Onyx, play a few moves on the site, sign with a name and press *Keep with Adena*. Then open the story page: your branch is in the tree. A note in a room needs a position you kept, and only words the story itself knows.
7. **Read the code.** [p/zm](https://onyx.testnets.gno.land/p/nym-allalike001/zm) is the machine, [p/atlas](https://onyx.testnets.gno.land/p/nym-allalike001/atlas) draws the map, [r/allalike](https://onyx.testnets.gno.land/r/nym-allalike001/allalike) holds the shelf and the trees. All three are on chain under the Source tab.

| on chain | Gno.land Onyx testnet (`onyx-1`) |
|---|---|
| realm | `gno.land/r/nym-allalike001/allalike` |
| engine | `gno.land/p/nym-allalike001/zm` |
| map | `gno.land/p/nym-allalike001/atlas` |
| site | https://allalike.vercel.app |

To run every check yourself: `gno test ./p/zm ./p/atlas ./r/allalike` and `sh tools/conform.sh`.
