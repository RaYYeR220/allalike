package atlas

import (
	"strings"
	"testing"
)

func TestDirection(t *testing.T) {
	for c, want := range map[string]int{
		"n": North, "North": North, "go north": North, " walk  ne ": NorthEast, "sw": SouthWest,
		"d": Down, "climb up": Up, "in": In, "exit": Out,
		"": -1, "open north door": -1, "take egg": -1, "go": -1, "nort": -1,
	} {
		if got := Direction(c); got != want {
			t.Errorf("Direction(%q) = %d, want %d", c, got, want)
		}
	}
}

func TestLayoutKeepsDirections(t *testing.T) {
	// The exit south to 4 is only known from the other side.
	s := Layout([]Room{
		{ID: 1, Exits: []Exit{{North, 2}, {East, 3}}},
		{ID: 2},
		{ID: 3, Exits: []Exit{{SouthEast, 5}}},
		{ID: 4, Exits: []Exit{{North, 1}}},
		{ID: 5},
	})
	for i, want := range []Spot{{0, 0}, {0, -1}, {1, 0}, {0, 1}, {2, 1}} {
		if s[i] != want {
			t.Errorf("room %d is at %v, want %v", i+1, s[i], want)
		}
	}
}

// TestLayoutNeverOverlaps uses a maze: every room leads north, back to the
// first one, and nowhere fits.
func TestLayoutNeverOverlaps(t *testing.T) {
	var rooms []Room
	for i := 1; i <= 40; i++ {
		rooms = append(rooms, Room{ID: i, Exits: []Exit{{North, i%40 + 1}, {West, 1}, {Up, (i*7)%40 + 1}}})
	}
	rooms = append(rooms, Room{ID: 90}, Room{ID: 91, Exits: []Exit{{East, 92}}}, Room{ID: 92})
	seen := map[int]bool{}
	for i, s := range Layout(rooms) {
		if seen[cell(s)] {
			t.Errorf("room %d shares %v", rooms[i].ID, s)
		}
		seen[cell(s)] = true
	}
}

func TestSVG(t *testing.T) {
	rooms := []Room{
		{ID: 1, Name: "West of House", Exits: []Exit{{North, 2}}},
		{ID: 2, Name: "A <b>very</b> long name for a room", Marks: 1, Exits: []Exit{{Up, 3}}},
		{ID: 3, Name: "Attic"},
	}
	all := SVG(rooms, 1, 0)
	for _, want := range []string{"West of House", "&lt;b&gt;", "<circle", "stroke-dasharray", "</svg>"} {
		if !strings.Contains(all, want) {
			t.Errorf("%q is missing from %s", want, all)
		}
	}
	if strings.Contains(all, "<b>") {
		t.Error("a room name escaped into the markup")
	}
	if SVG(rooms, 1, 0) != all {
		t.Error("the same rooms gave two pictures")
	}
	if SVG(nil, 1, 0) != "" {
		t.Error("drew a map of nothing")
	}
}
