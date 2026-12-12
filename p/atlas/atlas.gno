// Package atlas draws a map of places joined by compass directions.
//
// It is given rooms and the exits people have walked through, nothing else.
// Layout puts each room on a grid so that north is up wherever that is
// possible, and SVG turns the result into a picture. Both are deterministic:
// the same rooms always give the same map.
package atlas

import "strings"

// Directions, clockwise from north, then the four that are not on a compass.
const (
	North = iota
	NorthEast
	East
	SouthEast
	South
	SouthWest
	West
	NorthWest
	Up
	Down
	In
	Out
)

// Names are the short forms of the directions, as players type them.
var Names = []string{"n", "ne", "e", "se", "s", "sw", "w", "nw", "u", "d", "in", "out"}

const long = " north northeast east southeast south southwest west northwest up down enter exit "

// step is how each direction moves on the grid. Up and down have no honest
// place on paper, so they lean to a side that compass exits rarely use.
var step = [][2]int{
	{0, -1}, {1, -1}, {1, 0}, {1, 1}, {0, 1}, {-1, 1}, {-1, 0}, {-1, -1},
	{1, -1}, {-1, 1}, {1, 0}, {-1, 0},
}

// Direction returns the direction a command asks for: "n", "north",
// "go north", "walk ne". It returns -1 for anything else.
func Direction(command string) int {
	w := strings.Fields(strings.ToLower(command))
	if len(w) == 2 && (w[0] == "go" || w[0] == "walk" || w[0] == "run" || w[0] == "climb") {
		w = w[1:]
	}
	if len(w) != 1 {
		return -1
	}
	for i, n := range Names {
		if w[0] == n {
			return i
		}
	}
	for i, n := range strings.Fields(long) {
		if w[0] == n {
			return i
		}
	}
	return -1
}

// Exit is a way out of a room that somebody has used.
type Exit struct {
	Dir int
	To  int // ID of the room behind it
}

// Room is a place on the map.
type Room struct {
	ID    int
	Name  string
	Exits []Exit
	Marks int // things worth a dot: notes left there, say
}

// Spot is where Layout put a room.
type Spot struct {
	X, Y int
}

// Layout walks the exits breadth first from the first room and gives every
// room a cell of its own. A room goes one step in the direction that led to
// it; if that cell is taken it slides further the same way, and if it keeps
// hitting rooms, to the nearest free cell. Rooms no exit leads to are lined
// up below.
func Layout(rooms []Room) []Spot {
	spots := make([]Spot, len(rooms))
	placed := make([]bool, len(rooms))
	index := map[int]int{}
	for i, r := range rooms {
		index[r.ID] = i
	}
	taken := map[int]bool{}
	low, line := 0, 0
	for i := range rooms {
		if placed[i] {
			continue
		}
		at := Spot{0, 0}
		if i > 0 {
			at = Spot{line, low + 2}
			for taken[cell(at)] {
				at.X++
			}
			line = at.X + 2
		}
		spots[i], placed[i], taken[cell(at)] = at, true, true
		queue := []int{i}
		for len(queue) > 0 {
			r := queue[0]
			queue = queue[1:]
			for _, e := range rooms[r].Exits {
				to, ok := index[e.To]
				if !ok || placed[to] {
					continue
				}
				p := free(taken, spots[r], step[e.Dir])
				spots[to], placed[to], taken[cell(p)] = p, true, true
				queue = append(queue, to)
			}
		}
		if i == 0 {
			for k := range rooms {
				if placed[k] && spots[k].Y > low {
					low = spots[k].Y
				}
			}
		}
	}
	return spots
}

func cell(s Spot) int { return (s.Y+500)*1000 + s.X + 500 }

func free(taken map[int]bool, from Spot, d [2]int) Spot {
	p := from
	for i := 0; i < 3; i++ {
		p.X += d[0]
		p.Y += d[1]
		if !taken[cell(p)] {
			return p
		}
	}
	p = Spot{from.X + d[0], from.Y + d[1]}
	for ring := 1; ; ring++ {
		for dy := -ring; dy <= ring; dy++ {
			for dx := -ring; dx <= ring; dx++ {
				q := Spot{p.X + dx, p.Y + dy}
				if (dx == ring || dx == -ring || dy == ring || dy == -ring) && !taken[cell(q)] {
					return q
				}
			}
		}
	}
}
