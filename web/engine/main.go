//go:build js && wasm

// Command engine exposes package zm to a web page. It is compiled from the
// same .gno files the realm runs, so a page can answer at once and the chain
// will agree later.
//
// The page gets one function, allalike(story, save), which returns a machine:
//
//	run()        {status, said, room, name, score, turns}
//	line(text)   answer a prompt, then run
//	save()       the snapshot, as bytes
//	knows(word)  whether the story's parser has the word
package main

import (
	"syscall/js"

	"github.com/RaYYeR220/allalike/p/zm"
)

const seed = 1 // the realm's

func main() {
	js.Global().Set("allalike", js.FuncOf(open))
	select {}
}

func open(_ js.Value, args []js.Value) any {
	story := bytes(args[0])
	m, err := zm.New(story, seed)
	if err == nil && len(args) > 1 && args[1].Truthy() {
		err = m.Restore(string(bytes(args[1])))
	}
	if err != nil {
		return map[string]any{"error": err.Error()}
	}
	run := func() any {
		m.Run(zm.Turn)
		room, name := place(m)
		return map[string]any{
			"status": int(m.Status()), "said": m.Output(), "error": m.Err(),
			"room": room, "name": name, "score": zm.Signed(m.Global(1)), "turns": m.Global(2),
		}
	}
	return map[string]any{
		"run": js.FuncOf(func(js.Value, []js.Value) any { return run() }),
		"line": js.FuncOf(func(_ js.Value, a []js.Value) any {
			text := a[0].String()
			if m.Status() == zm.NeedChar {
				key := 13
				if text != "" {
					key = int(text[0])
				}
				m.Key(key)
			} else {
				m.Line(text)
			}
			return run()
		}),
		"save": js.FuncOf(func(js.Value, []js.Value) any {
			s := m.Save()
			out := js.Global().Get("Uint8Array").New(len(s))
			js.CopyBytesToJS(out, []byte(s))
			return out
		}),
		"knows": js.FuncOf(func(_ js.Value, a []js.Value) any { return m.Knows(a[0].String()) }),
	}
}

func place(m *zm.Machine) (room int, name string) {
	defer func() {
		if recover() != nil {
			room, name = 0, ""
		}
	}()
	room = m.Global(0)
	return room, m.ObjectName(room)
}

func bytes(v js.Value) []byte {
	b := make([]byte, v.Length())
	js.CopyBytesToGo(b, v)
	return b
}
