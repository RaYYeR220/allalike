# What we claim, and how to check it

Every public statement about Allalike, with the kind of evidence behind it.

- **Reproducible**: run a command in this repository and see it.
- **Live**: open a link on chain.
- **Not claimed**: we say so on purpose.

| claim | evidence | check |
|---|---|---|
| The contract is a Z-machine that runs versions 3, 4, 5, 7 and 8 | reproducible | CZECH reports 0 failures in each version: `sh tools/conform.sh` |
| It passes Praxix | reproducible, live | `sh tools/conform.sh`; [the contract running Praxix](https://onyx.testnets.gno.land/r/nym-allalike001/allalike:p/3?do=all) |
| Zork I can be finished on chain | reproducible | 350 of 350 in four `Play` transactions on a local node: `stories/zork1.walk`. On Onyx the walk is kept [to move 60](https://onyx.testnets.gno.land/r/nym-allalike001/allalike:p/6) so far |
| It plays Zork exactly as Frotz does | reproducible | `stories/zork1.walk`, 235 commands: 5,596 words, all the same as `dfrotz -s 1`. `tools/conform.sh` compares them |
| A kept position is the whole game | reproducible | `TestSave` in `p/zm`: a new machine before every command, the same snapshot at the end |
| Fusing the parser's copy loops changes nothing | reproducible | `TestFuse` in `p/zm`: same text, snapshot and budget with and without |
| A hostile story cannot hurt the realm or anybody else's game | reproducible | `TestHostile` in `p/zm`: endless loops and restarts, endless recursion, self-referring abbreviations, object tree loops, writes outside dynamic memory, oversized output. Each one stops as a status |
| A turn of Zork costs 30 to 40 million gas | reproducible, live | `docs/gas.md`; the gas of every `Play` transaction |
| Notes cannot carry a link | reproducible | `TestNotes` in `r/allalike`: only words the story's parser knows, made of letters, digits, `'` and `-` |
| Nobody can change or remove someone else's notes and positions | reproducible | `TestNotes`, `TestForget` |
| The browser runs the code the chain runs | reproducible | `web/engine` builds from the `.gno` files through `tools/overlay`; there is no second copy |
| A guest can keep a position without a wallet | live | [the site](https://allalike.vercel.app/play.html); the relay in `web/relay/keep.js` asks the contract's `Check` before it signs, keeps at most 20 moves at a time and 12 positions an hour per visitor |

**Not claimed**

- That anybody but us has played yet. Positions on chain carry their author's address.
- Mainnet, unless a link above points to it.
- That stories are secret. A story file is public, so every answer is one query away.
- Byte-for-byte agreement with Frotz where Zork reads memory it should not: `swim` at the End of the Rainbow. Frotz prints stray bytes there and Allalike prints nothing.
- Sound, colour, graphics, timed input, version 6, versions 1 and 2.
