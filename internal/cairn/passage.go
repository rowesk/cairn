package cairn

import (
	"html"
	"html/template"
	"regexp"
	"strconv"
	"strings"

	xhtml "golang.org/x/net/html"
)

var passageMarks = regexp.MustCompile(`<mark>([^<]+)</mark>`)

// Match the visible snippet against report text on the server. The viewer
// sends only a numeric block position into the sandbox, never the query,
// the original request, or content from another page.
func passageIndex(doc string, snippet template.HTML) string {
	matches := passageMarks.FindAllStringSubmatch(string(snippet), 16)
	if len(matches) == 0 {
		return ""
	}
	var terms []string
	for _, m := range matches {
		terms = append(terms, strings.ToLower(html.UnescapeString(m[1])))
	}
	root, err := xhtml.Parse(strings.NewReader(doc))
	if err != nil {
		return ""
	}
	best, score, n := -1, 0, 0
	var walk func(*xhtml.Node)
	walk = func(el *xhtml.Node) {
		if el.Type == xhtml.ElementNode {
			switch el.Data {
			case "p", "li", "td", "th", "pre", "figcaption", "dd", "dt", "h2", "h3", "h4", "h5", "h6":
				// Count every matching tag in document order, just as querySelectorAll does.
				index := n
				n++
				text := strings.ToLower(textOfNode(el))
				total := 0
				for _, term := range terms {
					if strings.Contains(text, term) {
						total++
					}
				}
				if total > score {
					best, score = index, total
				}
			case "template":
				return
			}
		}
		for child := el.FirstChild; child != nil; child = child.NextSibling {
			walk(child)
		}
	}
	walk(root)
	if best < 0 {
		return ""
	}
	return strconv.Itoa(best)
}
