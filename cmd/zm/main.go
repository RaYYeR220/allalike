// Command zm plays a story file in the terminal with the engine the realm
// runs. Piped input is echoed, so a transcript reads like a session.
//
//	zm [-s seed] [-q] [-v] story.z3
package main

import (
	"bufio"
	"flag"
	"fmt"
	"os"

	"github.com/RaYYeR220/allalike/p/zm"
)

func main() {
	seed := flag.Uint("s", 1, "random seed")
	verbose := flag.Bool("v", false, "print the cost of every turn")
	quiet := flag.Bool("q", false, "do not echo input")
	flag.Parse()
	story, err := os.ReadFile(flag.Arg(0))
	if err != nil {
		fatal(err)
	}
	m, err := zm.New(story, uint32(*seed))
	if err != nil {
		fatal(err)
	}
	in := bufio.NewScanner(os.Stdin)
	for {
		before := m.Jumps
		st := m.Run(zm.Turn)
		fmt.Print(m.Output())
		if *verbose {
			fmt.Printf("[%d jumps, %d bytes]", m.Jumps-before, len(m.Save()))
		}
		switch st {
		case zm.NeedLine, zm.NeedChar:
			if !in.Scan() {
				return
			}
			line := in.Text()
			if !*quiet {
				fmt.Println(line)
			}
			if st == zm.NeedLine {
				m.Line(line)
			} else if line == "" {
				m.Key(13)
			} else {
				m.Key(int(line[0]))
			}
		case zm.Failed:
			fatal(fmt.Errorf("%s", m.Err()))
		case zm.Halted:
			return
		}
	}
}

func fatal(err error) {
	fmt.Fprintln(os.Stderr, err)
	os.Exit(1)
}
