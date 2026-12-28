package cairn

import (
	"encoding/json"
	"html"
	"html/template"
	"net/http"
	"net/url"
	"strings"
)

// The palette and reading queue need just enough to open an owner route.
// Never return visitor addresses, redirect targets or sharing credentials.
type commandItem struct {
	Slug    string `json:"slug"`
	Title   string `json:"title"`
	Agent   string `json:"agent"`
	Kind    string `json:"kind"`
	Format  string `json:"format"`
	Excerpt string `json:"excerpt"`
	Href    string `json:"href"`
}

func (s *Server) commandItems(w http.ResponseWriter, r *http.Request) {
	q := readLibraryQuery(url.Values{"q": {r.URL.Query().Get("q")}})
	q.Limit = 10
	items, _, err := s.listPages(q)
	if err != nil {
		http.Error(w, "Could not search the library.", http.StatusInternalServerError)
		return
	}
	results := make([]commandItem, 0, len(items))
	for _, item := range items {
		excerpt := item.Preview
		if item.Snippet != "" {
			excerpt = plainSnippet(item.Snippet)
		} else if excerpt == "" {
			excerpt = item.Asked
		}
		href := "/" + item.Slug + q.fromQuery()
		if item.Kind == "link" {
			href = "/manage/" + item.Slug
		}
		results = append(results, commandItem{item.Slug, item.Title, item.Agent, item.Kind, item.Format, excerpt, href})
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	_ = json.NewEncoder(w).Encode(map[string][]commandItem{"items": results})
}

func plainSnippet(snippet template.HTML) string {
	return html.UnescapeString(strings.NewReplacer("<mark>", "", "</mark>", "").Replace(string(snippet)))
}

// Preview the post-unlock visitor view on the private listener. This must
// neither enable sharing nor mint a visitor session or a public URL.
func (s *Server) visitorPreview(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		s.methodNotAllowed(w, "GET, HEAD")
		return
	}
	slug := strings.TrimSuffix(strings.TrimPrefix(r.URL.Path, "/manage/"), "/visitor-preview")
	if !validSlug(slug) {
		s.notFound(w, r)
		return
	}
	s.mu.RLock()
	defer s.mu.RUnlock()
	p, err := s.getPage(slug)
	if err != nil || p.Kind == "link" {
		s.notFound(w, r)
		return
	}
	var protected bool
	if err := s.db.QueryRow("SELECT coalesce(password_hash,'')!='' FROM pages WHERE id=?", p.ID).Scan(&protected); err != nil {
		s.showError(w, 500, problemStorage(r.URL.RequestURI()))
		return
	}
	if choice := r.URL.Query().Get("hide_branding"); choice == "1" || choice == "0" {
		p.HideBranding = choice == "1"
	}
	s.renderReader(w, r, p, p.Slug, false, true, protected, "/"+p.Slug)
}

// The optional first-run example is an unsaved editor draft. It never
// creates a record or a share just by opening the example.
const samplePage = `Start with the door. A gap the width of a pencil lets voices through even when the door itself is solid.

## What to try this weekend

1. Close the door on a strip of paper. If it slips out, check the seal.
2. Record the same sentence from the hall before and after fitting a temporary seal.
3. Move the microphone closer before buying acoustic panels.

## Where to spend £75

| Change | Cost | What it helps with |
| --- | ---: | --- |
| Perimeter seal | £14 | Voices from the hall |
| Door sweep | £18 | Sound under the door |
| Desk boom arm | £32 | Clearer calls |

That leaves **£11**. Put it towards a coffee and try taking a call before changing anything else.

> [!NOTE]
> Soft furnishings reduce the echo inside the room. Sealing gaps helps keep sound from travelling between rooms.`
