# Allalike

**Zork I, from the mailbox to the last treasure, in four transactions.** The contract is the game: a Z-machine, the virtual machine Infocom designed in 1979, written in Gno.

Open a page, type `open mailbox`, and the chain works out what happens. No wallet, no game server, no emulator in your browser that you would have to trust. When you like where you are, keep the position, and anyone can carry on from it.

> *You are in a maze of twisty little passages, all alike.*
>
> So are the validators. Every one of them runs the same 1980 program and has to agree on what the troll does next.

**Live on the Gno.land Onyx testnet:** [the site](https://allalike.vercel.app) · [the realm in gnoweb](https://onyx.testnets.gno.land/r/nym-allalike001/allalike) · [five minutes for judges](JUDGES.md) · [what we claim and how to check it](CLAIMS.md)

**On Gno.land mainnet:** the same packages were added from the same key on Dec 17 at heights 2,354,657 to 2,354,659, under the same paths. [`p/nym-allalike001/atlas`](https://gno.land/p/nym-allalike001/atlas) is live; `p/nym-allalike001/zm` and [`r/nym-allalike001/allalike`](https://gno.land/r/nym-allalike001/allalike) are still waiting for the network's package approver to enable them. The stories go on the shelf as soon as the realm is live. Until then the testnet above is the place to play.

## Try it

1. Open **[One Glass Short](https://onyx.testnets.gno.land/r/nym-allalike001/allalike:p/1)**, a story of ours that takes about three minutes. Type in the box, or use the links under it. Nothing is signed and nothing costs anything: each page is the contract running the story for you.
2. Or open **[Zork I](https://onyx.testnets.gno.land/r/nym-allalike001/allalike:p/2)** and type `open mailbox`, `read leaflet`, `south`, `east`, `open window`, `enter`.
3. Press **Keep this position**. One transaction plays your moves on chain and adds a branch to the tree.
4. Look at the [map](https://onyx.testnets.gno.land/r/nym-allalike001/allalike:s/2). It is drawn from the moves people kept, and nothing else.
5. Not convinced? Open **[Praxix](https://onyx.testnets.gno.land/r/nym-allalike001/allalike:p/3?do=all)**, the public test suite for Z-machines, with `all` already typed. The contract runs the whole suite on itself while the page loads and ends with *All tests passed.*

The [site](https://allalike.vercel.app/play.html) plays the same stories in your browser, with a map and notes beside the text, and keeps positions through Adena or, with no wallet, through a guest key of ours.

## What it does

**The story is data, the machine is the contract.** `p/zm` runs story files of versions 3, 4, 5, 7 and 8, unmodified. Zork I, II and III are on the shelf under the MIT licence Microsoft gave them in 2025. Anyone can publish another story: there are thousands, and Inform still compiles new ones.

**Playing is a read.** `Render` restores the position you are in, runs your moves, and prints what the story said. A page can play about a hundred moves ahead before you need to keep anything.

**Keeping is a replay.** `Play(from, moves, name)` runs the same moves in a transaction and stores the machine: its registers, its stack, and the bytes of memory that differ from the story file. That is about 500 bytes. Positions form one tree per story.

**A score cannot be claimed.** No function takes one. The machine is deterministic, down to the dice, so the moves are the proof.

**The map belongs to everybody.** A room appears when somebody first walks into it, with their name on it, and an exit when somebody first uses it.

**Notes speak the story's language.** You can leave a note in a room you have been to, but every word has to be in the story's own dictionary and made of letters, digits, `'` or `-`. `take garlic` and `the thief is here` work. A link, a token name or an insult the parser has never heard of does not.

**Nobody is in charge.** There is no owner, no pause and no way to take a story down. You can erase your notes and forget your positions, which returns their storage deposit.

## How it fits together

```mermaid
flowchart LR
    page["gnoweb page<br/>Render()"] -->|query, free| realm
    site["the site"] -->|JSON queries| realm
    site --- wasm["engine.wasm"]
    wallet["wallet or guest key"] -->|Play, Leave| realm
    realm["r/allalike<br/>stories, tree, rooms, notes"] --> zm["p/zm<br/>the Z-machine"]
    realm --> atlas["p/atlas<br/>map layout and SVG"]
    zm -. "same .gno files" .-> wasm
```

| | what | size |
|---|---|---|
| [`p/zm`](p/zm) | the Z-machine. No chain imports, reusable, importable | 8 files |
| [`p/atlas`](p/atlas) | lays out rooms on a grid from their exits and draws the SVG | 2 files |
| [`r/allalike`](r/allalike) | stories, positions, rooms, notes, pages, JSON | 4 files |
| [`web`](web) | the site: static files, the engine as WebAssembly, one function for guests | |
| [`stories`](stories) | the story files and where they come from | |

The browser runs the same `.gno` files. The Go toolchain compiles them through an [overlay](tools/overlay/main.go) that shows it `run.gno` as `run.go`, so there is no second copy to keep in step. The site answers at once, and the chain reaches the same snapshot when you keep the position.

## How we know it is right

| claim | check |
|---|---|
| It is a Z-machine | [CZECH](https://ifarchive.org/if-archive/infocom/interpreters/tools): 0 failures in versions 3, 4, 5, 7 and 8 (425 tests in version 5). [Praxix](https://ifarchive.org/if-archive/infocom/interpreters/tools): all tests passed |
| It plays Zork the way Frotz does | [`zork1.walk`](stories/zork1.walk), 235 commands, 350 of 350 points: all 5,596 words the same as `dfrotz -s 1`, fights included |
| A saved position is the whole position | `TestSave` moves the game to a new machine before every command and ends in the same snapshot |
| The two fused loops change nothing | `TestFuse` compares text, snapshot and budget with fusing on and off |
| A hostile story cannot hurt | `TestHostile`: endless loops, endless recursion, writes to static memory, jumps out of the file, bad opcodes. Each comes back as a status |

```sh
gno test ./p/zm ./p/atlas ./r/allalike   # in the GnoVM
sh tools/conform.sh                      # the public suites and Frotz, word by word
```

## What it costs

One command is about 30 to 40 million gas, so a transaction holds around a hundred near the start of Zork and sixty in the thick of it. A kept position locks about 0.3 GNOT of storage deposit, a newly found room 0.17 more. [docs/gas.md](docs/gas.md) has the measurements and how the engine got three times cheaper.

## Use it in your realm

```go
import "gno.land/p/nym-allalike001/zm"

m, _ := zm.New(story, 1)   // your story file, your seed
m.Run(zm.Turn)
m.Line("ask barkeep about the cellar")
m.Run(zm.Turn)
say := m.Output()
saved = m.Save()           // keep this string in your realm
```

Or build on the tree that is already there: `Play` accepts calls from realms, and `At`, `Line`, `Tree`, `Map` and `Check` return JSON. An AI agent can play through [gnomcp](https://mcp.gno.dev) with the same calls: [docs/agents.md](docs/agents.md).

## Run it locally

```sh
gnodev local ./p/zm ./p/atlas ./r/allalike   # then open localhost:8888/r/allalike/allalike
go run ./tools/overlay > overlay.json
go build -overlay overlay.json -o zm ./cmd/zm && ./zm stories/zork1.z3   # in your terminal
```

## What it does not do

- Sound, colours, text styles, graphics, timed input, and version 6. Stories that ask for them still run, without them.
- Versions 1 and 2, because there was nothing to test them with.
- Hide anything. Everybody can read the story file, so a puzzle's answer is one query away. This is a place to play together, not a contest with a prize.
- Map rooms in stories that keep their location somewhere other than where Infocom and Inform put it. They play fine and have no map.
- Copy Frotz where Zork itself is wrong. `swim` at the End of the Rainbow asks for the name of an object that does not exist. Frotz prints stray memory there; this prints nothing.
- SAVE and RESTORE inside a story answer "failed": the tree does that job.

## Licences

The code is [MIT](LICENSE). Zork I, II and III are MIT, © 2025 Microsoft; that covers the code and not the name, and this project has no connection to Microsoft, Activision or Infocom. One Glass Short is ours, MIT, built with [PunyInform](https://github.com/johanberntsson/PunyInform). Details in [stories](stories).
