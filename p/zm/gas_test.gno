package zm

import (
	"encoding/base64"
	"testing"
)

var zork []byte

func init() {
	zork, _ = base64.StdEncoding.DecodeString(zorkFile)
}

func TestNew(t *testing.T) { New(zork, 1) }

func TestTen(t *testing.T) {
	m, _ := New(zork, 1)
	m.Run(Turn)
	for _, c := range []string{"open mailbox", "read leaflet", "south", "east", "open window", "enter", "take all", "west", "take lamp", "move rug"} {
		m.Line(c)
		m.Run(Turn)
	}
	if m.Status() != NeedLine {
		t.Fatal(m.Err())
	}
	println(len(m.Output()), m.Jumps)
}

func TestSave(t *testing.T) {
	m, _ := New(zork, 1)
	m.Run(Turn)
	println(len(m.Save()))
}
