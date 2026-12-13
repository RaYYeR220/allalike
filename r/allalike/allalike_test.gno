package allalike

import (
	"encoding/base64"
	"strconv"
	"strings"
	"testing"

	"gno.land/p/nt/testutils/v0"
)

var (
	ann = testutils.TestAddress("ann")
	bob = testutils.TestAddress("bob")
)

// shelve publishes Zork I if no earlier test has.
func shelve(cur realm) *Story {
	if len(stories) == 0 {
		file, err := base64.StdEncoding.DecodeString(zorkFile)
		if err != nil {
			panic(err.Error())
		}
		testing.SetRealm(testing.NewUserRealm(ann))
		Publish(cross(cur), "Zork I", "Marc Blank and Dave Lebling", "MIT", "An open field west of a white house.", 350, file)
	}
	return stories[0]
}

func expect(t *testing.T, page string, parts ...string) {
	for _, p := range parts {
		if !strings.Contains(page, p) {
			t.Errorf("%q is missing from:\n%s", p, page)
		}
	}
}

func TestPublish(cur realm, t *testing.T) {
	s := shelve(cur)
	if s.root.Said == "" || s.root.Room == 0 || s.room(s.root.Room).Name != "West of House" {
		t.Fatalf("root is %v in %q", s.root.Room, s.root.Said)
	}
	expect(t, Render(""), "Zork I", "1 position kept, 1 room found", "best score 0 of 350")
}

func TestPlayFree(cur realm, t *testing.T) {
	s := shelve(cur)
	before := positions.Size()
	expect(t, Render("p/1/open mailbox;read leaflet"), "# West of House", "WELCOME TO ZORK", "move **2**", `value="open mailbox;read leaflet"`)
	expect(t, Render("p/1/open mailbox?do=go+north"), "# North of House", "open mailbox;go north")
	if positions.Size() != before || s.found != 1 {
		t.Error("a page changed the tree")
	}
}

func TestPlay(cur realm, t *testing.T) {
	s := shelve(cur)
	testing.SetRealm(testing.NewUserRealm(ann))
	id := Play(cross(cur), 1, "s; e; open window; enter; w", "ann")
	p := position(id)
	if p.Turns != 5 || p.By != ann || p.Parent != s.root || s.room(p.Room).Name != "Living Room" {
		t.Fatalf("got %s", p.brief())
	}
	if p.Score != 10 || s.best != p {
		t.Errorf("score %d, best %d", p.Score, s.best.ID)
	}
	testing.SetRealm(testing.NewUserRealm(bob))
	if again := Play(cross(cur), 1, "s;e;open window;enter;w", "bob"); again != id {
		t.Errorf("the same moves gave %d and %d", id, again)
	}
	more := Play(cross(cur), id, "take lamp;move rug", "")
	if q := position(more); q.Parent != p || q.Turns != 7 {
		t.Errorf("got %s", q.brief())
	}
	expect(t, Render("p/"+key(id)), "## Where others went from here", "take lamp;move rug")
	expect(t, Render("s/1"), "10 of 350 points in 5 moves", "data:image/svg+xml;base64,")
	expect(t, Map(1), `"name":"Behind House"`, `"exits":"w:`)
}

func TestNotes(cur realm, t *testing.T) {
	shelve(cur)
	testing.SetRealm(testing.NewUserRealm(ann))
	id := Play(cross(cur), 1, "n", "ann")
	n := Leave(cross(cur), id, "Take the  egg")
	expect(t, Render("p/"+key(id)), "take the egg")

	for _, bad := range []string{"visit my website", "lanternhttps://x", "lantern.com", "take [egg](x)", "lanternlanter"} {
		if err := revive(func() { Leave(cross(cur), id, bad) }); err == nil {
			t.Errorf("accepted the note %q", bad)
		}
	}
	Erase(cross(cur), Leave(cross(cur), id, "the lantern is under the rug"))
	testing.SetRealm(testing.NewUserRealm(bob))
	if err := revive(func() { Leave(cross(cur), id, "hello") }); err == nil {
		t.Error("bob wrote where only ann has been")
	}
	if err := revive(func() { Erase(cross(cur), n) }); err == nil {
		t.Error("bob erased ann's note")
	}
	testing.SetRealm(testing.NewUserRealm(ann))
	Erase(cross(cur), n)
	if strings.Contains(Render("p/"+key(id)), "take the egg") {
		t.Error("the note is still there")
	}
}

func TestForget(cur realm, t *testing.T) {
	s := shelve(cur)
	testing.SetRealm(testing.NewUserRealm(ann))
	id := Play(cross(cur), 1, "wait", "")
	before := s.root.child.older
	testing.SetRealm(testing.NewUserRealm(bob))
	if err := revive(func() { Forget(cross(cur), id) }); err == nil {
		t.Error("bob forgot ann's position")
	}
	testing.SetRealm(testing.NewUserRealm(ann))
	Forget(cross(cur), id)
	if s.root.child != before || positions.Has(key(id)) {
		t.Error("the position is still in the tree")
	}
	if err := revive(func() { Forget(cross(cur), 1) }); err == nil {
		t.Error("the root was forgotten")
	}
}

func TestRefusals(cur realm, t *testing.T) {
	shelve(cur)
	testing.SetRealm(testing.NewUserRealm(ann))
	file, _ := base64.StdEncoding.DecodeString(zorkFile)
	for name, f := range map[string]func(){
		"the same file twice":     func() { Publish(cross(cur), "Z", "Z", "Z", "", 0, file) },
		"a file that is no story": func() { Publish(cross(cur), "Z", "Z", "Z", "", 0, []byte("hello")) },
		"a story cut short":      func() { Publish(cross(cur), "Z", "Z", "Z", "", 0, file[:50000]) },
		"no licence":             func() { Publish(cross(cur), "Z", "Z", "", "", 0, file[:99]) },
		"no moves":               func() { Play(cross(cur), 1, " ; ", "") },
		"an unknown position":    func() { Play(cross(cur), 9999, "n", "") },
		"a name with markup":     func() { Play(cross(cur), 1, "n", "<b>") },
		"moves past the end":     func() { Play(cross(cur), 1, "quit;y;look", "") },
	} {
		if err := revive(f); err == nil {
			t.Errorf("accepted %s", name)
		}
	}
}

func TestTooFarAhead(cur realm, t *testing.T) {
	shelve(cur)
	moves := strings.Repeat("wait;", 51)
	expect(t, Render("p/1/"+moves), "# Too far ahead", "the last 50")
}

func TestOver(cur realm, t *testing.T) {
	shelve(cur)
	testing.SetRealm(testing.NewUserRealm(bob))
	id := Play(cross(cur), 1, "quit;y", "")
	if !position(id).Over {
		t.Error("the story should have ended")
	}
	expect(t, Render("p/"+key(id)), "The story ends here")
}

// glassWin finishes One Glass Short, stories/one-glass-short.walk.
const glassWin = "talk to mrs naxby;open drawer;take key;unlock door with key;east;take candle;west;light candle;north;north;examine arches;east;north;west;take glass;east;up;put glass on bar"

// TestFinish plays a whole story in two halves, by two people.
func TestFinish(cur realm, t *testing.T) {
	shelve(cur)
	file, _ := base64.StdEncoding.DecodeString(glassFile)
	testing.SetRealm(testing.NewUserRealm(ann))
	s := story(Publish(cross(cur), "One Glass Short", "Allalike", "MIT", "", 30, file))
	moves := strings.Split(glassWin, ";")
	half := Play(cross(cur), s.root.ID, strings.Join(moves[:9], ";"), "ann")
	testing.SetRealm(testing.NewUserRealm(bob))
	end := Play(cross(cur), half, strings.Join(moves[9:], ";"), "bob")
	if p := position(end); p.Score != 30 || p.Turns != len(moves) || s.best != p || s.finished != 1 {
		t.Errorf("got %s", p.brief())
	}
	expect(t, Render("s/"+strconv.Itoa(s.ID)), "30 of 30 points in 18 moves", "[ann]", "[bob]")
	expect(t, Render("p/"+key(end)), "He was only ever badly housed")
	expect(t, Render(""), "finished 1 time")
}

// TestPraxix publishes the Z-machine's public conformance test and has a page
// run all of it.
func TestPraxix(cur realm, t *testing.T) {
	file, _ := base64.StdEncoding.DecodeString(praxixFile)
	testing.SetRealm(testing.NewUserRealm(ann))
	s := story(Publish(cross(cur), "Praxix", "Andrew Plotkin and Dannii Willis", "Public domain", "", 0, file))
	expect(t, Render("p/"+key(s.root.ID)+"/all"), "All tests passed")
}

func TestWallLimits(cur realm, t *testing.T) {
	shelve(cur)
	testing.SetRealm(testing.NewUserRealm(bob))
	id := Play(cross(cur), 1, "s", "bob")
	for i := 0; i < maxOwn; i++ {
		Leave(cross(cur), id, "go east")
	}
	if err := revive(func() { Leave(cross(cur), id, "go east") }); err == nil {
		t.Error("a fourth note from one player was accepted")
	}
	expect(t, Map(1), `"text":"go east"`)
}

func TestIndexes(cur realm, t *testing.T) {
	s := shelve(cur)
	testing.SetRealm(testing.NewUserRealm(bob))
	id := Play(cross(cur), 1, "w", "")
	expect(t, Render("u/"+bob.String()), "#"+strconv.Itoa(id)+"]")
	expect(t, Tree(s.ID, id-1, 5), `"id":`+strconv.Itoa(id)+`,`)
	expect(t, Check(1, "n;n"), `"ok":true`, `"turns":2`)
	expect(t, Check(9999, "n"), `"ok":false`, "no position 9999")
	expect(t, Check(1, "quit;y;look"), `"ok":false`, "the story ends")
	expect(t, Shelf(1, 1), `"id":1,`)
	if strings.Contains(Shelf(1, 1), `"id":2,`) {
		t.Error("Shelf ignored its limit")
	}
}

func TestQuote(t *testing.T) {
	if got := quote("a\"b\\c\nd\te\x01"); got != `"a\"b\\c\nd\u0009e\u0001"` {
		t.Errorf("got %s", got)
	}
}
