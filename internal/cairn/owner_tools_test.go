package cairn

import (
	"encoding/json"
	"net/http"
	"strings"
	"testing"
)

func TestOwnerPaletteAndVisitorPreview(t *testing.T) {
	a := fxStart(t, "")
	_, draft := a.get(t, "/new?sample=1")
	if !strings.Contains(draft, "A quieter home office") || !strings.Contains(draft, `data-draft-key="sample"`) {
		t.Error("sample draft absent")
	}
	if _, body := a.get(t, "/"); len(rowsOf(body)) != 0 {
		t.Fatal("sample saved on GET")
	}
	a.publish(t, "POST", "/api/pages", fxPage("desk", "The study", "private phrase", "First paragraph.\n\n## Budget\n\nBuy a **walnut** desk."))
	const query = "/_library/command-items?q=walnut"
	for _, path := range []string{query, "/manage/desk/visitor-preview", "/desk"} {
		if s, body := a.get(t, "public:"+path); s != 404 || strings.Contains(body, "private phrase") {
			t.Errorf("public %s: %d", path, s)
		}
	}
	if s, _ := a.get(t, query); s != http.StatusForbidden {
		t.Errorf("tokenless command query: %d", s)
	}
	status, h, body := a.do(t, "GET", query, nil, map[string]string{"X-Cairn-Token": a.s.formToken().String()})
	var response struct {
		Items []commandItem `json:"items"`
	}
	if status != 200 || h.Get("Cache-Control") != "no-store" || json.Unmarshal([]byte(body), &response) != nil || len(response.Items) != 1 || !strings.Contains(response.Items[0].Excerpt, "walnut") {
		t.Fatalf("palette: %d %s", status, body)
	}
	_, reader := a.get(t, response.Items[0].Href)
	if strings.Contains(reader, `<mark>walnut</mark>`) {
		t.Error("reader repeats the search excerpt")
	}
	for _, want := range []string{`id="reader-queue"`, `data-passage="2"`, `Search results`, `referrerpolicy="no-referrer"`} {
		if !strings.Contains(reader, want) {
			t.Errorf("missing %s", want)
		}
	}
	for _, choice := range []string{"0", "1"} {
		code, head, preview := a.do(t, "GET", "/manage/desk/visitor-preview?hide_branding="+choice, nil, nil)
		if code != 200 || strings.Contains(preview, "content-only") != (choice == "1") || head.Get("Set-Cookie") != "" {
			t.Errorf("preview %s: %d", choice, code)
		}
		for _, banned := range []string{"private phrase", "reader-queue", "data-open-queue", "data-csrf", "/manage/desk"} {
			if strings.Contains(preview, banned) {
				t.Errorf("visitor saw %q", banned)
			}
		}
	}
	if code, _ := a.get(t, "public:/desk"); code != 404 {
		t.Fatal("preview enabled sharing")
	}
	var shared, hidden bool
	if err := a.s.db.QueryRow("SELECT share_enabled,hide_branding FROM pages WHERE slug='desk'").Scan(&shared, &hidden); err != nil || shared || hidden {
		t.Fatal("preview mutated page", err)
	}
}

func TestOwnerCommandsNeverEscapeTheLibrary(t *testing.T) {
	a := fxStart(t, "")
	p := fxPage("room", "A room", "a private question", "A **room** to rent.")
	p["share_enabled"] = true
	a.publish(t, "POST", "/api/pages", p)
	token := a.s.formToken().String()
	_, _, body := a.do(t, "GET", "/_library/command-items?q=question", nil, map[string]string{"X-Cairn-Token": token})
	if strings.Contains(body, "https://") || !strings.Contains(body, `"href":"/room?in=`) {
		t.Fatalf("unexpected command link %s", body)
	}
	for _, path := range []string{"public:/room?in=q%3Dquestion", "/manage/room/visitor-preview"} {
		status, headers, body := a.do(t, "GET", path, nil, nil)
		if status != 200 || strings.Contains(headers.Get("Content-Security-Policy"), "connect-src") {
			t.Fatalf("visitor policy for %s: %d", path, status)
		}
		for _, secret := range []string{token, "reader-queue", "data-open-queue", "private question", "command-items"} {
			if strings.Contains(body, secret) {
				t.Errorf("private state on %s", path)
			}
		}
	}
}
