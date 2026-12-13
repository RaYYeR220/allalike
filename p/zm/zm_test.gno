package zm

import (
	"encoding/base64"
	"strings"
	"testing"
)

var zork []byte

func init() {
	zork, _ = base64.StdEncoding.DecodeString(zorkFile)
}

// route reaches the cellar and wakes everything a turn can do: containers,
// darkness, the parser's AGAIN, a fight that needs dice.
var route = []string{
	"open mailbox", "read leaflet", "south", "east", "open window", "enter", "take all", "west",
	"take sword", "take lamp", "move rug", "open trap door", "turn on lamp", "down", "north",
	"kill troll with sword", "again", "g", "g", "inventory", "xyzzy", "look", "take the lanturn",
}

func start(t *testing.T, story []byte) *Machine {
	m, err := New(story, 1)
	if err != nil {
		t.Fatal(err.Error())
	}
	m.Run(Turn)
	return m
}

// play types commands and returns everything printed.
func play(t *testing.T, m *Machine, commands []string) string {
	out := m.Output()
	for _, c := range commands {
		m.Line(c)
		if m.Run(Turn) != NeedLine {
			t.Fatalf("stopped after %q: status %d, %s", c, int(m.Status()), m.Err())
		}
		out += m.Output()
	}
	return out
}

func TestOpening(t *testing.T) {
	out := play(t, start(t, zork), []string{"open mailbox"})
	for _, want := range []string{
		"ZORK I: The Great Underground Empire",
		"Release 119 / Serial number 880429",
		"You are standing in an open field west of a white house, with a boarded front door.",
		"Opening the small mailbox reveals a leaflet.",
	} {
		if !strings.Contains(out, want) {
			t.Errorf("%q is missing from %q", want, out)
		}
	}
}

func TestStatusLine(t *testing.T) {
	m := start(t, zork)
	play(t, m, []string{"south", "east", "open window", "enter"})
	if n := m.ObjectName(m.Global(0)); n != "Kitchen" {
		t.Errorf("in %q", n)
	}
	if m.Global(1) != 10 || m.Global(2) != 4 {
		t.Errorf("score %d after %d turns", m.Global(1), m.Global(2))
	}
}

// TestFuse plays the same game with the parser's copy loops fused and not.
func TestFuse(t *testing.T) {
	a, b := start(t, zork), start(t, zork)
	b.plain = true
	fast, slow := play(t, a, route), play(t, b, route)
	if fast != slow {
		t.Errorf("printed\n%s\nand\n%s", fast, slow)
	}
	if a.Save() != b.Save() {
		t.Error("the machines ended in different positions")
	}
	if a.Jumps != b.Jumps {
		t.Errorf("counted %d jumps and %d", a.Jumps, b.Jumps)
	}
}

// TestSave moves the game to a new machine before every command.
func TestSave(t *testing.T) {
	whole := start(t, zork)
	want := play(t, whole, route)
	m := start(t, zork)
	got := m.Output()
	for _, c := range route {
		next, _ := New(zork, 99) // Restore must bring the dice along
		if err := next.Restore(m.Save()); err != nil {
			t.Fatal(err.Error())
		}
		got += play(t, next, []string{c})
		m = next
	}
	if got != want {
		t.Errorf("printed\n%s\nwant\n%s", got, want)
	}
	if m.Save() != whole.Save() {
		t.Error("the positions differ")
	}
	if n := len(m.Save()); n > 900 {
		t.Errorf("a position takes %d bytes", n)
	}
}

func TestRestoreRefuses(t *testing.T) {
	m := start(t, zork)
	good := m.Save()
	for _, s := range []string{"", "nonsense", good[:20], good[:len(good)-1] + "\xff\xff\xff\xff"} {
		if err := m.Restore(s); err == nil {
			t.Errorf("accepted %q", s)
		}
	}
}

func TestKnows(t *testing.T) {
	m := start(t, zork)
	for w, want := range map[string]bool{
		"lantern": true, "troll": true, "egg": true, "the": true, "north": true,
		"blockchain": false, "website": false, "http": false, "": false,
	} {
		if m.Knows(w) != want {
			t.Errorf("Knows(%q) is %v", w, !want)
		}
	}
}

// tiny builds a version 5 story whose main routine is code. Dynamic memory
// ends at 0x400.
func tiny(code string) []byte {
	b := make([]byte, 0x800)
	b[0] = 5
	b[0x06], b[0x07] = 0x05, 0x00 // first instruction
	b[0x08], b[0x09] = 0x04, 0x00 // dictionary
	b[0x0a], b[0x0b] = 0x00, 0x80 // objects
	b[0x0c], b[0x0d] = 0x02, 0x00 // globals
	b[0x0e], b[0x0f] = 0x04, 0x00 // static memory
	copy(b[0x500:], code)
	return b
}

// TestHostile runs stories nobody should publish. Each must stop the run and
// none may take it down.
func TestHostile(t *testing.T) {
	for _, c := range []struct {
		name, code string
		want       Status
		err        string
	}{
		{"endless jump", "\x8c\xff\xff", Budget, ""},
		// 0x504 holds a routine without locals that calls itself.
		{"endless recursion", "\x8f\x01\x41\xba\x00\x8f\x01\x41", Failed, "stack overflow"},
		{"write to static memory", "\xe2\x13\x04\x00\x00\x01", Failed, "write to static memory"},
		{"division by zero", "\x17\x01\x00\x00", Failed, "division by zero"},
		{"empty stack", "\xb8", Failed, ""},
		{"illegal opcode", "\xbe\x7f\xff", Failed, "illegal extended opcode 127"},
		{"jump outside the story", "\x8c\x70\x00", Failed, "illegal memory access"},
		{"return from main", "\xb0", Failed, "return from the main routine"},
		{"call into data", "\x8f\x00\x7f", Failed, ""},
		{"quit", "\xba", Halted, ""},
		{"endless restart", "\xb7", Budget, ""},
		{"huge print_table", "\xfe\x03\x01\x00\xff\xff\xff\xff", Failed, "print_table is too large"},
		{"attribute in static memory", "\x0b\x3c\x00", Failed, "write to static memory"},
		{"abbreviation in itself", "\xb2\x84\x05", Failed, "an abbreviation inside an abbreviation"},
		{"object tree with a loop", "\x99\x01", Failed, "the object tree has a loop"},
	} {
		story := tiny(c.code)
		story[0x18], story[0x19] = 0x06, 0x00 // abbreviations at 0x600
		story[0x600], story[0x601] = 0x03, 0x08 // the first one is at 0x610
		story[0x610], story[0x611] = 0x84, 0x05 // and starts with itself
		story[0x105] = 2                        // object 1 is in object 2
		story[0x117] = 3                        // whose first child is 3
		story[0x123] = 3                        // whose next sibling is 3
		m, err := New(story, 1)
		if err != nil {
			t.Fatal(err.Error())
		}
		st := m.Run(20000)
		if st != c.want || !strings.Contains(m.Err(), c.err) {
			t.Errorf("%s: status %d, %q", c.name, int(st), m.Err())
		}
		if st == Failed && m.Run(20000) != Failed {
			t.Errorf("%s: ran on after failing", c.name)
		}
	}
}

func TestCheck(t *testing.T) {
	for name, b := range map[string][]byte{
		"nothing":         nil,
		"a short file":    zork[:63],
		"version 6":       append([]byte{6}, zork[1:]...),
		"a cut-off story": zork[:80000],
	} {
		if err := Check(b); err == nil {
			t.Errorf("accepted %s", name)
		}
	}
	if r, serial := Release(zork); r != 119 || serial != "880429" {
		t.Errorf("release %d / %s", r, serial)
	}
}

func TestRandom(t *testing.T) {
	m := start(t, zork)
	m.random(-3) // a small negative number asks for 1 2 3 1 2 3
	for i := 0; i < 7; i++ {
		if got := m.random(100); got != i%3+1 {
			t.Errorf("draw %d is %d", i, got)
		}
	}
	m.random(0)
	a := []int{m.random(100), m.random(100), m.random(100)}
	m.random(0)
	for i, want := range a {
		if got := m.random(100); got != want || got < 1 || got > 100 {
			t.Errorf("draw %d is %d, then %d", i, want, got)
		}
	}
}
