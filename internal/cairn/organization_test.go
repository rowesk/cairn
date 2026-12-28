package cairn

import (
	"bytes"
	"encoding/json"
	"net/url"
	"strings"
	"testing"
)

func TestLibraryOrganization(t *testing.T) {
	a := fxStart(t, "")
	for _, slug := range []string{"research", "voice", "other"} {
		a.publish(t, "POST", "/api/pages", fxPage(slug, slug, "Test", "Listen to this example."))
	}
	research, _ := a.s.getPage("research")
	voice, _ := a.s.getPage("voice")
	other, _ := a.s.getPage("other")
	_, before := a.get(t, "/_content/research")
	change := func(c organizationChange, status int) string {
		t.Helper()
		b, _ := json.Marshal(c)
		code, _, body := a.do(t, "POST", "/_library/organize", bytes.NewReader(b), map[string]string{"Origin": a.private.URL, "X-Cairn-Token": a.s.formToken().String()})
		if code != status {
			t.Fatalf("%s: %d %s", c.Action, code, body)
		}
		var out struct{ ID string }
		if status == 200 {
			if err := json.Unmarshal([]byte(body), &out); err != nil {
				t.Fatal(err)
			}
		}
		return out.ID
	}
	for _, path := range []string{"/_library/organize", "public:/_library/organize"} {
		for _, method := range []string{"GET", "POST"} {
			if code, _, _ := a.do(t, method, path, nil, nil); code < 400 {
				t.Fatal("unguarded organization", path, method)
			}
		}
	}
	tag := change(organizationChange{Action: "tag", Tag: libraryTag{Name: "Sunset", Emoji: "🎴", Colour: "#bb5544"}, Items: []string{research.ID}}, 200)
	change(organizationChange{Action: "tag", Tag: libraryTag{Name: "sunset", Emoji: "🎴", Colour: "#bb5544"}}, 400)
	change(organizationChange{Action: "tag", Tag: libraryTag{ID: tag, Name: "Sunset", Emoji: "🌇", Colour: "#ba5544"}}, 200)
	change(organizationChange{Action: "move", Items: []string{voice.ID}, Parent: research.ID}, 200)
	change(organizationChange{Action: "move", Items: []string{other.ID, research.ID}, Parent: voice.ID}, 400)
	check := func(path string, want ...string) {
		t.Helper()
		code, body := a.get(t, path)
		if got := rowsOf(body); code != 200 || strings.Join(got, ",") != strings.Join(want, ",") {
			t.Errorf("%s: %d rows %v, want %v", path, code, got, want)
		}
	}
	check("/?sort=title", "other", "research")
	check("/?fragment=children&parent="+research.ID, "voice")
	_, body := a.get(t, "/")
	if !strings.Contains(body, "group-count") || !strings.Contains(body, "🌇") {
		t.Fatal("missing disclosure or updated tag")
	}
	check("/?tags="+tag+"&sort=title", "research", "voice")
	check("/?tags="+tag+"&q=voice", "voice")
	check("/?tags=" + tag + "&q=other")
	group := change(organizationChange{Action: "group", Items: []string{research.ID}, Title: "Audio"}, 200)
	second := change(organizationChange{Action: "tag", Tag: libraryTag{Name: "AI", Emoji: "🧠", Colour: "#123456"}, Items: []string{group}}, 200)
	check("/?tags="+tag+","+second+"&match=all&sort=title", "research", "voice")
	check("/?fragment=children&parent="+group, "research")
	change(organizationChange{Action: "move", Items: []string{group}, Parent: voice.ID}, 400)
	dir := a.dir
	a.close()
	a = fxStart(t, dir)
	check("/?fragment=children&parent="+research.ID, "voice")
	_, after := a.get(t, "/_content/research")
	if before != after || !strings.Contains(after, "Listen to this example") {
		t.Fatal("grouping altered the original document")
	}
	if status, _, _ := a.form(t, "/manage/research", url.Values{"action": {"share"}}); status != 303 {
		t.Fatalf("share parent: %d", status)
	}
	for _, path := range []string{"public:/research", "public:/_content/research"} {
		status, html := a.get(t, path)
		if status != 200 || strings.Contains(html, "Sunset") || strings.Contains(html, voice.ID) || strings.Contains(html, "group-count") || strings.Contains(html, "/voice") {
			t.Errorf("unexpected group information on %s (%d)", path, status)
		}
	}
	if code, _ := a.get(t, "public:/voice"); code != 404 {
		t.Fatal("private child made public")
	}
	change(organizationChange{Action: "ungroup", Parent: group}, 200)
	check("/?tags=" + second)
	change(organizationChange{Action: "delete-tag", Tag: libraryTag{ID: tag}}, 200)
	check("/?tags=" + tag)
	if _, err := a.s.db.Exec("UPDATE pages SET archived=1 WHERE id=?", research.ID); err != nil {
		t.Fatal(err)
	}
	check("/?sort=title", "other", "voice")
	if _, err := a.s.db.Exec("DELETE FROM pages WHERE id=?", research.ID); err != nil {
		t.Fatal(err)
	}
	check("/?sort=title", "other", "voice")
}
