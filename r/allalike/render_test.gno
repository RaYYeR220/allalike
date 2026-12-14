package allalike

import (
	"strings"
	"testing"
)

// These pages are pinned word for word. If a change to them is intended,
// paste what the failure prints.

func TestProse(t *testing.T) {
	for in, want := range map[string]string{
		"One.\nTwo.":                         "One\\.  \nTwo\\.\n\n",
		"You have:\n  A lamp\n\nIt is dark.": "You have:  \n\u2003A lamp\n\nIt is dark\\.\n\n",
		"":                                   "\n\n",
		"A line\n====":                       "A line  \n\\====\n\n",
		"$7FFF / 2 = $3FFF":                  "\\$7FFF / 2 = \\$3FFF\n\n",
		"Testing @save and @load":            "Testing \\@save and \\@load\n\n",
	} {
		if got := prose(in); got != want {
			t.Errorf("prose(%q) = %q, want %q", in, got, want)
		}
	}
}

// TestProseIsInert checks that a published story cannot write markup.
func TestProseIsInert(t *testing.T) {
	out := prose("[click](javascript:alert(1))\n# Big\n<gno-form exec=\"Play\">\n![x](http://a/b.png)\n- item\n| a | b |")
	for _, bad := range []string{"[click](", "\n# ", "\n<gno-form", "![x](", "\n- ", "\n| a"} {
		if strings.Contains(out, bad) {
			t.Errorf("%q got through: %q", bad, out)
		}
	}
}

func TestHref(t *testing.T) {
	old := home
	home = "/r/x"
	for in, want := range map[string]string{
		"":                          "/r/x",
		"s/1":                       "/r/x:s/1",
		"p/1/open mailbox;go north": "/r/x:p/1/open%20mailbox%3Bgo%20north",
		"p/1/say $5 (please)?":      "/r/x:p/1/say%20%245%20%28please%29%3F",
		"p/1/a\"><script>":          "/r/x:p/1/a%22%3E%3Cscript%3E",
	} {
		if got := href(in); got != want {
			t.Errorf("href(%q) = %q, want %q", in, got, want)
		}
	}
	home = old
}

func TestStrayPaths(cur realm, t *testing.T) {
	shelve(cur)
	if got := Render("nowhere"); !strings.HasPrefix(got, "# Nothing here") {
		t.Errorf("got %q", got)
	}
	for _, path := range []string{"s/99", "p/99", "p/x", "s/", "r/1/x"} {
		if !refuses(path) {
			t.Errorf("Render(%q) found something", path)
		}
	}
}

func refuses(path string) (refused bool) {
	defer func() { refused = recover() != nil }()
	Render(path)
	return false
}

func TestQuestionMark(cur realm, t *testing.T) {
	shelve(cur)
	// gnoweb escapes a question mark in a path and leaves everything else.
	expect(t, Render("p/1/what is a grue;look%3F"), "The grue is a sinister, lurking presence", "look?**",
		`<gno-form path="p/1/what is a grue;look%3F">`)
}
