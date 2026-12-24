package cairn

import (
	"bytes"
	"database/sql"
	"encoding/base64"
	"html/template"
	"image"
	"image/jpeg"
	"image/png"
	"io"
	"net/http"
	"strconv"
	"strings"
)

// A cover belongs to the page, not a particular version of its content.
// Only the owner can change it after publication.
type shareImage struct {
	Body          []byte
	Width, Height int
	Extension     string
}

const shareImageHelp = "Choose a PNG or JPEG up to 4 MiB and 4,096 pixels on each side."

func prepareShareImage(data []byte) (*shareImage, string) {
	if len(data) > maxAssetBytes {
		return nil, shareImageHelp
	}
	cfg, kind, err := image.DecodeConfig(bytes.NewReader(data))
	if err != nil || (kind != "png" && kind != "jpeg") || cfg.Width < 1 || cfg.Height < 1 || cfg.Width > 4096 || cfg.Height > 4096 {
		return nil, shareImageHelp
	}
	// Re-encode pixels only. Don't publish GPS, comments or trailing data.
	src, _, err := image.Decode(bytes.NewReader(data))
	if err != nil {
		return nil, "Cairn couldn’t read that image. Choose another PNG or JPEG."
	}
	var buf bytes.Buffer
	ext := ".png"
	if kind == "jpeg" {
		ext = ".jpg"
		err = jpeg.Encode(&buf, src, &jpeg.Options{Quality: 92})
	} else {
		err = png.Encode(&buf, src)
	}
	if err != nil || buf.Len() > maxAssetBytes {
		return nil, "Use a smaller image. Try exporting it as a 1200 × 630 JPEG."
	}
	return &shareImage{Body: buf.Bytes(), Width: cfg.Width, Height: cfg.Height, Extension: ext}, ""
}

func saveShareImage(tx *sql.Tx, id string, cover *shareImage) error {
	if cover == nil {
		_, err := tx.Exec("DELETE FROM share_images WHERE page_id=?", id)
		return err
	}
	// Changing the URL lets a client fetch a replacement even if it cached the old file.
	_, err := tx.Exec("INSERT OR REPLACE INTO share_images(page_id,name,width,height,body) VALUES(?,?,?,?,?)", id, randomID()+cover.Extension, cover.Width, cover.Height, cover.Body)
	return err
}

func shareImageType(name string) string {
	if strings.HasSuffix(name, ".jpg") {
		return "image/jpeg"
	}
	return "image/png"
}

// The owner sees the saved cover even when the public link is protected.
// Use a data URL so opening Manage never requests the public link.
func (s *Server) ownerShareImage(id string) (template.URL, error) {
	var name string
	var body []byte
	err := s.db.QueryRow("SELECT name,body FROM share_images WHERE page_id=?", id).Scan(&name, &body)
	if err == sql.ErrNoRows {
		return "", nil
	}
	if err != nil {
		return "", err
	}
	return template.URL("data:" + shareImageType(name) + ";base64," + base64.StdEncoding.EncodeToString(body)), nil
}

func (s *Server) serveShareImage(w http.ResponseWriter, r *http.Request) {
	slug, name, ok := strings.Cut(strings.TrimPrefix(r.URL.Path, "/_preview/"), "/")
	if !ok || !validSlug(slug) || (r.Method != http.MethodGet && r.Method != http.MethodHead) {
		s.publicNotFound(w, r)
		return
	}
	// Check current access on every request, including HEAD. A password cookie
	// must never turn a protected page into a source of social metadata.
	var body []byte
	err := s.db.QueryRow(`SELECT i.body FROM share_images i JOIN pages p ON p.id=i.page_id
 WHERE i.name=? AND coalesce(nullif(p.public_slug,''),p.slug)=?
 AND p.share_enabled=1 AND coalesce(p.password_hash,'')=''`, name, slug).Scan(&body)
	if err != nil {
		s.publicNotFound(w, r)
		return
	}
	w.Header().Set("Content-Type", shareImageType(name))
	w.Header().Set("Content-Length", strconv.Itoa(len(body)))
	w.Header().Set("Content-Security-Policy", "default-src 'none'; sandbox")
	if r.Method == http.MethodGet {
		w.Write(body)
	}
}

// Parse the optional file before taking the library write lock.
func formShareImage(r *http.Request) (*shareImage, string) {
	if r.MultipartForm == nil {
		return nil, ""
	}
	files := r.MultipartForm.File["share_image"]
	if len(files) == 0 {
		return nil, ""
	}
	if len(files) != 1 || files[0].Size > maxAssetBytes {
		return nil, shareImageHelp
	}
	if r.PostForm.Get("remove_share_image") == "1" {
		return nil, "Choose a new image or remove the saved one, not both."
	}
	f, err := files[0].Open()
	if err != nil {
		return nil, shareImageHelp
	}
	defer f.Close()
	data, err := io.ReadAll(io.LimitReader(f, maxAssetBytes+1))
	if err != nil {
		return nil, shareImageHelp
	}
	return prepareShareImage(data)
}
