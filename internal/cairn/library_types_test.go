package cairn

import (
	"image"
	"image/png"
	"net/url"
	"os"
	"path/filepath"
	"testing"
)

func TestUnifiedLibraryAndStars(t *testing.T) {
	a := fxStart(t, "")
	for _, row := range []struct{ slug, kind, name string }{
		{"plain", "page", "plain.md"}, {"web", "page", "index.HTML"}, {"photo", "file", "holiday.png"}, {"movie", "file", "demo.mp4"}, {"zip", "file", "backup.zip"}, {"redirect", "link", ""},
	} {
		a.publish(t, "POST", "/api/pages", fxPage(row.slug, "Sample "+row.slug, "find my sample", "Sample content"))
		if _, err := a.s.db.Exec("UPDATE pages SET kind=?,file_name=?,target_url=? WHERE slug=?", row.kind, row.name, "https://example.org/destination", row.slug); err != nil {
			t.Fatal(err)
		}
	}
	check := func(raw string, want int) {
		t.Helper()
		v, _ := url.ParseQuery(raw)
		q := readLibraryQuery(v)
		items, n, err := a.s.listPages(q)
		if err != nil || n != want || len(items) != want {
			t.Fatalf("%s got %d/%d, want %d: %v", raw, len(items), n, want, err)
		}
		var d libraryViewData
		if err := a.s.libraryCounts(q, &d); err != nil {
			t.Fatal(err)
		}
		for _, tab := range d.Tabs {
			if tab.Current && tab.Count != n {
				t.Errorf("%s tab %d, total %d", raw, tab.Count, n)
			}
		}
	}
	for raw, n := range map[string]int{"": 6, "kind=pages": 2, "kind=files": 3, "kind=images": 1, "kind=video": 1, "kind=links": 1, "kind=html": 1, "q=sample": 6, "q=destination": 1, "q=holiday": 1, "starred=1": 0} {
		check(raw, n)
	}
	from := "/?kind=images&agent=Codex&sort=title&n=100"
	post := func(action, token string, want int) {
		t.Helper()
		status, h, _ := a.form(t, "/manage/photo", url.Values{"action": {action}, "csrf": {token}, "from": {from}})
		if status != want || status == 303 && h.Get("Location") != from {
			t.Fatalf("%s: %d %s", action, status, h.Get("Location"))
		}
	}
	post("star", "stale", 403)
	check("starred=1", 0)
	post("star", a.s.formToken().String(), 303)
	check("starred=1&kind=images&agent=Codex&q=sample", 1)
	check("starred=1&shared=1", 0)
	if err := migratePages(a.s.db); err != nil {
		t.Fatal(err)
	}
	check("starred=1", 1)
	post("unstar", a.s.formToken().String(), 303)
	check("starred=1", 0)
}

func TestPrivateThumbnailChecksStoredImage(t *testing.T) {
	a := fxStart(t, "")
	dir := filepath.Join(a.dir, "objects", "fixture")
	if err := os.MkdirAll(dir, 0700); err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(dir, "source.bin")
	p := libraryItem{Slug: "picture", FileName: "picture.png", Shared: true}
	if err := os.WriteFile(path, []byte("<html>not an image"), 0600); err != nil {
		t.Fatal(err)
	}
	if got := a.s.privateThumbnail(p, "fixture"); got != "" {
		t.Fatal(got)
	}
	f, err := os.Create(path)
	if err != nil {
		t.Fatal(err)
	}
	if err := png.Encode(f, image.NewRGBA(image.Rect(0, 0, 1, 1))); err != nil {
		t.Fatal(err)
	}
	if err := f.Close(); err != nil {
		t.Fatal(err)
	}
	if got := a.s.privateThumbnail(p, "fixture"); got != "/_library/thumbnail/picture" {
		t.Fatal(got)
	}
	p.FileName = "picture.html"
	if got := a.s.privateThumbnail(p, "fixture"); got != "" {
		t.Fatal(got)
	}
}
