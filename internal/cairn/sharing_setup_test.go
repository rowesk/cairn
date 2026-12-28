package cairn_test

import (
	"net/http"
	"net/url"
	"regexp"
	"strings"
	"testing"
)

func shareFormVersion(t *testing.T, body string) string {
	t.Helper()
	match := regexp.MustCompile(`name="share_version" value="([a-f0-9]{32}:[0-9]+)"`).FindStringSubmatch(body)
	if len(match) != 2 {
		t.Fatal("share version missing from form")
	}
	return match[1]
}

func TestProtectedFirstShareAndRevocationOfOwnerOriginal(t *testing.T) {
	private, public := publicPublishingServers(t)
	const data = "PK owner-only archive contents"
	if c, b := ownerImport(t, private, "owner.zip", []byte(data), [2]string{"slug", "owner-file"}); c != http.StatusSeeOther {
		t.Fatal(c, b)
	}
	if c, b := ownerImport(t, private, "owner.html", []byte("<h1>Private HTML original</h1>"), [2]string{"slug", "owner-html"}); c != http.StatusSeeOther {
		t.Fatal(c, b)
	}
	for _, path := range []string{"/owner-html", "/owner-html.html", "/_content/owner-html"} {
		if c, _, _ := request(t, public, "GET", path, nil, ""); c != http.StatusNotFound {
			t.Fatalf("private HTML import exposed %s: %d", path, c)
		}
	}
	routes := []string{"/owner-file", "/owner-file.zip", "/owner-file?download=1", "/shared-file", "/shared-file.zip", "/shared-file?download=1"}
	checkPublic := func(want int, cookie string) {
		t.Helper()
		for _, path := range routes {
			c, _, _, b := fileLinkCall(t, public, "GET", path, nil, map[string]string{"Cookie": cookie})
			if c != want || strings.Contains(b, data) {
				t.Fatalf("public %s: %d, want %d without original bytes", path, c, want)
			}
		}
	}
	_, _, form := request(t, private, "GET", "/manage/owner-file#sharing", nil, "")
	checkPublic(http.StatusNotFound, "")
	values := url.Values{"action": {"sharing"}, "public_slug": {"shared-file"}, "visibility": {"protected"}, "share_version": {shareFormVersion(t, string(form))}}
	for _, password := range []string{"", "short", strings.Repeat("p", 73)} {
		values.Set("password", password)
		if c, _, b := authorForm(t, private, "/manage/owner-file", values, private.URL); c != http.StatusBadRequest || !strings.Contains(b, `id="share-password-error" role="alert"`) {
			t.Fatalf("invalid password: %d", c)
		}
		checkPublic(http.StatusNotFound, "")
	}
	values.Set("password", "new strong password")
	values.Set("public_slug", "owner-html")
	if c, _, _ := authorForm(t, private, "/manage/owner-file", values, private.URL); c != http.StatusConflict {
		t.Fatalf("taken alias: %d", c)
	}
	checkPublic(http.StatusNotFound, "")
	values.Set("public_slug", "shared-file")
	if c, _, b := authorForm(t, private, "/manage/owner-file", values, private.URL); c != http.StatusSeeOther {
		t.Fatal(c, b)
	}
	checkPublic(http.StatusUnauthorized, "")
	c, h, _, _ := fileLinkCall(t, public, "POST", "/shared-file.zip", "password=new+strong+password", map[string]string{"Content-Type": "application/x-www-form-urlencoded", "Origin": public.URL})
	cookie, _, _ := strings.Cut(h.Get("Set-Cookie"), ";")
	if c != http.StatusSeeOther || cookie == "" {
		t.Fatal("protected original could not be unlocked", c)
	}
	for _, path := range []string{"/shared-file.zip", "/shared-file?download=1", "/owner-file.zip"} {
		if c, _, _, b := fileLinkCall(t, public, "GET", path, nil, map[string]string{"Cookie": cookie}); c != http.StatusOK || b != data {
			t.Fatalf("unlocked original %s: %d", path, c)
		}
	}
	_, _, form = request(t, private, "GET", "/manage/owner-file", nil, "")
	values.Set("share_version", shareFormVersion(t, string(form)))
	values.Set("visibility", "shared")
	values.Del("password")
	if c := ownerPost(t, private, "owner-file", url.Values{"action": {"unshare"}}); c != http.StatusSeeOther {
		t.Fatal("could not revoke share", c)
	}
	if c, _, _ := authorForm(t, private, "/manage/owner-file", values, private.URL); c != http.StatusConflict {
		t.Fatalf("stale form after revocation: %d", c)
	}
	checkPublic(http.StatusNotFound, cookie)
	if c, _, b := request(t, private, "GET", "/owner-file.zip", nil, ""); c != http.StatusOK || string(b) != data {
		t.Fatalf("owner lost their original: %d", c)
	}
}

func TestEditorFirstPublicationAndStaleSharing(t *testing.T) {
	private, public := publicPublishingServers(t)
	values := url.Values{"title": {"Protected editor page"}, "markdown": {"Original writing."}, "slug": {"protected-editor"}, "access": {"protected"}}
	if c, _, _ := authorForm(t, private, "/new", values, private.URL); c != http.StatusBadRequest {
		t.Fatalf("protected save without password: %d", c)
	}
	if c, _, _ := request(t, private, "GET", "/protected-editor", nil, ""); c != http.StatusNotFound {
		t.Fatalf("failed editor save created a page: %d", c)
	}
	values.Set("password", "editor password")
	if c, _, b := authorForm(t, private, "/new", values, private.URL); c != http.StatusSeeOther {
		t.Fatal(c, b)
	}
	if c, _, _ := request(t, public, "GET", "/protected-editor", nil, ""); c != http.StatusUnauthorized {
		t.Fatalf("first protected editor publication: %d", c)
	}
	_, _, form := request(t, private, "GET", "/edit/protected-editor", nil, "")
	values.Set("share_version", shareFormVersion(t, string(form)))
	values.Set("markdown", "This edit should fail.")
	values.Del("password")
	if c := ownerPost(t, private, "protected-editor", url.Values{"action": {"unshare"}}); c != http.StatusSeeOther {
		t.Fatal("could not revoke editor share", c)
	}
	if c, _, b := authorForm(t, private, "/edit/protected-editor", values, private.URL); c != http.StatusConflict || !strings.Contains(b, "Sharing changed since you opened the editor") || !strings.Contains(b, "This edit should fail.") {
		t.Fatalf("stale edit after revocation: %d", c)
	}
	if c, _, b := request(t, private, "GET", "/protected-editor?download=1", nil, ""); c != http.StatusOK || string(b) != "Original writing." {
		t.Fatalf("stale edit changed writing: %d %q", c, b)
	}
	if c, _, _ := request(t, public, "GET", "/protected-editor", nil, ""); c != http.StatusNotFound {
		t.Fatalf("stale edit restored sharing: %d", c)
	}
}
