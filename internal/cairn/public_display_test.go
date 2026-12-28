package cairn_test

import (
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"

	"github.com/rowesk/cairn/internal/cairn"
)

func TestPublicDisplayPersistsAndStaysSeparate(t *testing.T) {
	dir := t.TempDir()
	open := func() (*httptest.Server, *httptest.Server, func()) {
		app, err := cairn.Open(cairn.Config{DataDir: dir, PublisherToken: token, PublicBaseURL: "https://reports.example.com"})
		if err != nil {
			t.Fatal(err)
		}
		private, public := httptest.NewServer(app), httptest.NewServer(app.PublicHandler())
		return private, public, func() {
			private.Close()
			public.Close()
			if err := app.Close(); err != nil {
				t.Error(err)
			}
		}
	}
	private, public, closeApp := open()
	defer func() { closeApp() }()
	settings := url.Values{"action": {"homepage"}, "homepage": {"on"}}
	if status, _, _ := authorForm(t, private, "/settings", settings, "https://elsewhere.example"); status != 403 {
		t.Fatal(status)
	}
	if status, _, _ := request(t, public, "GET", "/", nil, ""); status != 404 {
		t.Fatal(status)
	}
	if status, _, _ := authorForm(t, private, "/settings", settings, private.URL); status != 303 {
		t.Fatal(status)
	}
	in := page("My page")
	in["share_enabled"] = true
	if status, _, b := request(t, private, "POST", "/api/pages", in, token); status != 201 {
		t.Fatalf("%d %s", status, b)
	}
	change := func(values url.Values, want int) {
		t.Helper()
		values.Set("action", "sharing")
		if status := ownerPost(t, private, "report", values); status != want {
			t.Fatalf("sharing status %d, want %d", status, want)
		}
	}
	change(url.Values{"hide_branding": {"1", "0"}, "password": {"short"}}, 400)
	if _, _, b := request(t, public, "GET", "/report", nil, ""); !strings.Contains(string(b), "Shared with Cairn") {
		t.Fatal("invalid form changed presentation")
	}
	change(url.Values{"hide_branding": {"1", "0"}, "public_slug": {"clean"}}, 303)
	closeApp()
	private, public, closeApp = open()
	for _, method := range []string{"GET", "HEAD"} {
		status, h, b := request(t, public, method, "/", nil, "")
		if status != 200 || !strings.Contains(h.Get("Content-Security-Policy"), "script-src 'self'") {
			t.Fatal(status, h)
		}
		if method == "HEAD" && len(b) != 0 {
			t.Fatal("HEAD returned body")
		}
		if method == "GET" && (!strings.Contains(string(b), "Drag the stones") || strings.Contains(string(b), "My page") || strings.Contains(string(b), "ExampleAgent")) {
			t.Fatal("homepage missing or exposed library information")
		}
	}
	for _, path := range []string{"/settings", "/api/pages", "/manage/report", "/missing"} {
		if status, _, _ := request(t, public, "GET", path, nil, ""); status != 404 {
			t.Fatal(path, status)
		}
	}
	if status, _, _ := request(t, public, "POST", "/", nil, ""); status != 404 {
		t.Fatal(status)
	}
	for _, path := range []string{"/clean", "/report"} {
		status, _, b := request(t, public, "GET", path, nil, "")
		if status != 200 || !strings.Contains(string(b), `sandbox="allow-scripts`) || !strings.Contains(string(b), `src="/_content/`+path[1:]) {
			t.Fatalf("%s: %d %s", path, status, b)
		}
		checkNoBrand(t, string(b))
	}
	if _, _, b := request(t, private, "GET", "/report", nil, ""); !strings.Contains(string(b), "Prepared by ExampleAgent") {
		t.Fatal("private reader changed")
	}
	if status, h, b := request(t, public, "GET", "/_content/clean", nil, ""); status != 200 || !strings.Contains(h.Get("Content-Security-Policy"), "sandbox allow-scripts") || !strings.Contains(string(b), "Bulb report") || strings.Contains(string(b), "cairn:report-height") {
		t.Fatal("wrong content or sandbox")
	}
	// A form from before the new setting must not put branding back.
	change(url.Values{"password": {"eight words"}}, 303)
	if status, _, b := request(t, public, "GET", "/clean", nil, ""); status != 401 || !strings.Contains(string(b), "Unlock page") || strings.Contains(string(b), "My page") {
		t.Fatal("missing password gate")
	} else {
		checkNoBrand(t, string(b))
	}
	if status, _, _ := request(t, public, "GET", "/_content/clean", nil, ""); status != 401 {
		t.Fatal(status)
	}
	change(url.Values{"hide_branding": {"0"}}, 303)
	if _, _, b := request(t, public, "GET", "/clean", nil, ""); !strings.Contains(string(b), "A page from ExampleAgent") {
		t.Fatal("did not restore branding")
	}
	settings.Del("homepage")
	if status, _, _ := authorForm(t, private, "/settings", settings, private.URL); status != 303 {
		t.Fatal(status)
	}
	if status, _, _ := request(t, public, "GET", "/", nil, ""); status != 404 {
		t.Fatal(status)
	}
}

func checkNoBrand(t *testing.T, body string) {
	t.Helper()
	for _, leak := range []string{"Shared with Cairn", " · Cairn", "ExampleAgent", "PRIVATE:", "og:site_name", "apple-touch-icon", "reader-cover", "compact-reader", "reader-end", "reader-shortcuts", "topbar", "file-card", "Open this page in Cairn"} {
		if strings.Contains(body, leak) {
			t.Errorf("unexpected %q in content-only view", leak)
		}
	}
}

func TestContentOnlyFiles(t *testing.T) {
	private, public := startShared(t)
	for _, tc := range []struct{ name, expected string }{
		{"photo.png", `<img src="/sample.png"`}, {"vector.svg", `<img src="/sample.svg"`}, {"movie.mp4", `<video src="/sample.mp4"`}, {"sound.mp3", `<audio src="/sample.mp3"`},
		{"document.pdf", `<iframe src="/sample.pdf"`}, {"web.html", `sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox" src="/sample.html"`}, {"archive.zip", `href="/sample?download=1"`},
	} {
		t.Run(tc.name, func(t *testing.T) {
			const data = "sample file bytes"
			if c, b := ownerImport(t, private, tc.name, []byte(data), [2]string{"slug", "sample"}, [2]string{"as_file", "1"}); c != 303 {
				t.Fatalf("%d %s", c, b)
			}
			if c := ownerPost(t, private, "sample", url.Values{"action": {"sharing"}, "visibility": {"shared"}, "hide_branding": {"1"}}); c != 303 {
				t.Fatal(c)
			}
			c, _, b := request(t, public, "GET", "/sample", nil, "")
			if c != 200 || !strings.Contains(string(b), tc.expected) {
				t.Fatalf("%d %s", c, b)
			}
			checkNoBrand(t, string(b))
			if c, _, b := request(t, public, "GET", "/sample?download=1", nil, ""); c != 200 || string(b) != data {
				t.Fatal("file changed")
			}
			if c, _, _ := authorForm(t, private, "/manage/sample/delete", url.Values{"action": {"delete"}}, private.URL); c != 303 {
				t.Fatal(c)
			}
		})
	}
}

func TestUnbrandedHTMLFileAtOwnerAddress(t *testing.T) {
	private, public := startShared(t)
	const data = "<!doctype html><title>Journey</title><h1>Start</h1>"
	if code, _ := ownerImport(t, private, "journey.html", []byte(data), [2]string{"slug", "journey"}, [2]string{"as_file", "1"}); code != 303 {
		t.Fatal(code)
	}
	get := func(server *httptest.Server, path string, code int) string {
		t.Helper()
		c, _, body := request(t, server, "GET", path, nil, "")
		if c != code {
			t.Fatalf("%s: %d", path, c)
		}
		return string(body)
	}
	card := func(path string) {
		t.Helper()
		body := get(private, path, 200)
		if !strings.Contains(body, `class="file-card"`) || !strings.Contains(body, `href="/journey?download=1"`) {
			t.Fatalf("missing owner actions on %s", path)
		}
	}
	card("/journey")
	get(public, "/journey", 404)
	if code := ownerPost(t, private, "journey", url.Values{"action": {"sharing"}, "visibility": {"shared"}, "public_slug": {"itinerary"}, "hide_branding": {"1"}}); code != 303 {
		t.Fatal(code)
	}
	for _, tc := range []struct {
		srv       *httptest.Server
		path, src string
	}{
		{private, "/journey", "/journey.html"}, {public, "/itinerary?reader=1", "/itinerary.html"},
	} {
		body := get(tc.srv, tc.path, 200)
		checkNoBrand(t, body)
		if !strings.Contains(body, `sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox" src="`+tc.src+`"`) || strings.Contains(body, "reader-queue") {
			t.Errorf("expected a sandboxed content-only frame at %s", tc.path)
		}
		if got := get(tc.srv, tc.src, 200); got != data {
			t.Errorf("changed original HTML at %s", tc.src)
		}
	}
	if !strings.Contains(get(private, "/manage/journey", 200), `href="/journey?reader=1"`) {
		t.Error("owner has no way back to the file controls")
	}
	card("/journey?reader=1")
	if got := get(private, "/journey?download=1", 200); got != data {
		t.Error("download changed")
	}
	if code := ownerPost(t, private, "journey", url.Values{"action": {"unshare"}}); code != 303 {
		t.Fatal(code)
	}
	card("/journey")
	get(public, "/itinerary", 404)
}
