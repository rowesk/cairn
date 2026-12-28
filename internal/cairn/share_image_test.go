package cairn_test

import (
	"bytes"
	"encoding/base64"
	"image"
	"image/jpeg"
	"image/png"
	"net/url"
	"regexp"
	"strings"
	"testing"
)

func testCover(t *testing.T, format string) []byte {
	t.Helper()
	var b bytes.Buffer
	im := image.NewRGBA(image.Rect(0, 0, 120, 63))
	var err error
	if format == "png" {
		err = png.Encode(&b, im)
	} else {
		err = jpeg.Encode(&b, im, nil)
	}
	if err != nil {
		t.Fatal(err)
	}
	return append(b.Bytes(), []byte("PRIVATE-TRAILER")...)
}

func TestAgentShareImage(t *testing.T) {
	private, public := publicPublishingServers(t)
	key := newKey(t, private, "Cover agent")
	in := page("New public page")
	in["share_enabled"] = true
	in["hide_branding"] = true
	in["share_image"] = base64.StdEncoding.EncodeToString(testCover(t, "png"))
	status, _, result, raw := call(t, private, "POST", "/api/pages", in, bearer(key))
	if status != 201 || result["hide_branding"] != true || result["public_url"] != "https://reports.example.com/report" {
		t.Fatal(status, raw)
	}
	get := func(path string, want int) string {
		t.Helper()
		status, _, body := request(t, public, "GET", path, nil, "")
		if status != want {
			t.Fatalf("expected %d, got %d", want, status)
		}
		return string(body)
	}
	const thumbnail = "/_library/thumbnail/report"
	get(thumbnail, 404)
	_, _, library := request(t, private, "GET", "/", nil, "")
	if !bytes.Contains(library, []byte(thumbnail)) {
		t.Error("library did not use the supplied cover")
	}
	code, head, reduced := request(t, private, "GET", thumbnail, nil, "")
	size, err := png.DecodeConfig(bytes.NewReader(reduced))
	if code != 200 || head.Get("Content-Type") != "image/png" || head.Get("Cache-Control") != "no-store" || err != nil || size.Width != 128 || size.Height != 128 {
		t.Fatal("private thumbnail", code, err)
	}
	body := get("/report", 200)
	checkNoBrand(t, body)
	m := regexp.MustCompile(`property="og:image" content="https://reports.example.com(/_preview/report/[a-f0-9]{32}[.]png)"`).FindStringSubmatch(body)
	if len(m) != 2 || !strings.Contains(body, `name="twitter:image" content="https://reports.example.com`+m[1]+`"`) || !strings.Contains(body, `property="og:image:width" content="120"`) {
		t.Fatal(body)
	}
	cover := m[1]
	imageBody := get(cover, 200)
	if strings.Contains(imageBody, "PRIVATE-TRAILER") {
		t.Fatal("trailing bytes exposed")
	}
	if _, err := png.Decode(strings.NewReader(imageBody)); err != nil {
		t.Fatal(err)
	}
	if c, h, b := request(t, public, "HEAD", cover, nil, ""); c != 200 || h.Get("Content-Type") != "image/png" || len(b) != 0 {
		t.Fatal(c, h)
	}
	for _, method := range []string{"PUT", "PATCH"} {
		for _, field := range []string{"hide_branding", "share_image"} {
			update := map[string]any{"title": "Change"}
			if method == "PUT" {
				update = page("Change")
			}
			update[field] = in[field]
			if c, _, result, _ := call(t, private, method, "/api/pages/report", update, bearer(key)); c != 400 || result["field"] != field {
				t.Fatal(method, field, c)
			}
		}
	}
	if c, _, o, _ := call(t, private, "PUT", "/api/pages/report", page("Replacement"), bearer(key)); c != 200 || o["hide_branding"] != true {
		t.Fatal(c, o)
	}
	if !strings.Contains(get("/report", 200), cover) {
		t.Fatal("replacement lost preview")
	}
	change := func(form url.Values) {
		t.Helper()
		if c := ownerPost(t, private, "report", form); c != 303 {
			t.Fatal(c)
		}
	}
	change(url.Values{"action": {"sharing"}, "public_slug": {"custom"}})
	get(cover, 404)
	cover = strings.Replace(cover, "/report/", "/custom/", 1)
	get(cover, 200)
	if !strings.Contains(get("/custom", 200), cover) {
		t.Fatal("wrong canonical preview")
	}
	change(url.Values{"action": {"sharing"}, "password": {"secret password"}})
	get(cover, 404)
	if strings.Contains(get("/custom", 401), "_preview/") {
		t.Fatal("protected cover exposed")
	}
	change(url.Values{"action": {"remove_password"}})
	get(cover, 200)
	change(url.Values{"action": {"unshare"}})
	get(cover, 404)
	change(url.Values{"action": {"share"}, "public_slug": {"custom"}})
	change(url.Values{"action": {"sharing"}, "remove_share_image": {"1"}, "hide_branding": {"0"}})
	get(cover, 404)
	if html := get("/custom", 200); !strings.Contains(html, "Shared with Cairn") || !strings.Contains(html, "og:image") || strings.Contains(html, "/_preview/") {
		t.Fatal("default card not restored")
	}
}

func TestAgentFileShareImage(t *testing.T) {
	private, public := publicPublishingServers(t)
	key := newKey(t, private, "File cover")
	fields := [][2]string{{"slug", "sample"}, {"original_request", "PRIVATE"}, {"hide_branding", "true"}, {"share_enabled", "true"}}
	parts := func() []filePart {
		return []filePart{{"file", "sample.pdf", strings.NewReader("%PDF sample")}, {"share_image", "cover.jpg", bytes.NewReader(testCover(t, "jpeg"))}}
	}
	c, b := sendFile(t, private, "POST", "/api/files", fields, parts(), bearer(key))
	if c != 201 || !bytes.Contains(b, []byte(`"hide_branding":true`)) {
		t.Fatal(c, string(b))
	}
	if c, _ = sendFile(t, private, "PUT", "/api/files/sample", fields[:2], parts(), bearer(key)); c != 400 {
		t.Fatal("cover changed on PUT")
	}
	if c, _ = sendFile(t, private, "PUT", "/api/files/sample", fields[:2], parts()[:1], bearer(key)); c != 200 {
		t.Fatal("replacement failed", c)
	}
	_, _, body := request(t, public, "GET", "/sample", nil, "")
	checkNoBrand(t, string(body))
	link := regexp.MustCompile(`/_preview/sample/[a-f0-9]{32}[.]jpg`).FindString(string(body))
	if link == "" {
		t.Fatal("missing JPEG cover")
	}
	if c, h, b := request(t, public, "GET", link, nil, ""); c != 200 || h.Get("Content-Type") != "image/jpeg" || bytes.Contains(b, []byte("PRIVATE-TRAILER")) {
		t.Fatal(c, h)
	}
}

func TestPublicationRejectsInvalidPresentation(t *testing.T) {
	private, public := publicPublishingServers(t)
	for _, extra := range []map[string]any{
		{"hide_branding": nil}, {"hide_branding": "true"}, {"hide_branding": true}, {"hide_branding": true, "share_enabled": false},
		{"share_image": nil}, {"share_image": "not base64!"}, {"share_image": "PHN2Zz4="}, {"share_image": false},
	} {
		in := page("Bad")
		for k, v := range extra {
			in[k] = v
		}
		if c, _, b := request(t, private, "POST", "/api/pages", in, token); c != 400 {
			t.Fatal(extra, c, string(b))
		}
	}
	if c, _ := publishFilePage(t, private, "POST", "/api/files", "sample.pdf", []byte("file"), [2]string{"hide_branding", "true"}); c != 400 {
		t.Fatal(c)
	}
	in := page("Private")
	in["share_image"] = base64.StdEncoding.EncodeToString(testCover(t, "png"))
	if c, _, r, _ := call(t, private, "POST", "/api/pages", in, bearer(token)); c != 201 || r["shared"] != false || r["hide_branding"] != false {
		t.Fatal(c, r)
	}
	if c, _, _ := request(t, public, "GET", "/report", nil, ""); c != 404 {
		t.Fatal("cover enabled sharing")
	}
}
