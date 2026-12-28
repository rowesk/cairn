package cairn

import (
	"image"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
)

// Cache only reduced, re-encoded pixels in this server process. A 128px
// square takes at most about 65 KiB. Serialise decodes on small hosts.
type thumbnailCache struct {
	sync.Mutex
	images map[string][]byte
}

const maxThumbnailSource = 8 << 20

func (s *Server) privateThumbnail(p libraryItem, object string) string {
	path := "/_library/thumbnail/" + p.Slug
	if p.cover != "" {
		return path
	}
	if !strings.HasPrefix(directType(p.FileName), "image/") || directType(p.FileName) == "image/svg+xml" {
		return ""
	}
	f, err := os.Open(filepath.Join(s.cfg.DataDir, "objects", object, "source.bin"))
	if err != nil {
		return ""
	}
	defer f.Close()
	stat, err := f.Stat()
	if err != nil || stat.Size() > maxThumbnailSource {
		return ""
	}
	cfg, format, err := image.DecodeConfig(io.LimitReader(f, 1<<20))
	if err != nil || cfg.Width < 1 || cfg.Height < 1 || cfg.Width > 4096 || cfg.Height > 4096 || int64(cfg.Width)*int64(cfg.Height) > 16000000 || "image/"+format != directType(p.FileName) {
		return ""
	}
	return path
}

func (s *Server) serveThumbnail(w http.ResponseWriter, r *http.Request, slug string) {
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		s.methodNotAllowed(w, "GET, HEAD")
		return
	}
	if !validSlug(slug) {
		s.notFound(w, r)
		return
	}
	pixels := s.thumbnailPixels(slug)
	if len(pixels) == 0 {
		s.notFound(w, r)
		return
	}
	w.Header().Set("Content-Type", "image/png")
	w.Header().Set("Content-Security-Policy", "default-src 'none'; sandbox")
	_, _ = w.Write(pixels)
}

func (s *Server) thumbnailPixels(slug string) []byte {
	cache := &s.thumbnails
	cache.Lock()
	defer cache.Unlock()
	// Resolve the live item before checking the cache, so replaced or deleted
	// material cannot be obtained by replaying an old thumbnail URL.
	var object, file, cover string
	err := s.db.QueryRow("SELECT p.object,p.file_name,coalesce(i.name,'') FROM pages p LEFT JOIN share_images i ON i.page_id=p.id WHERE p.slug=? AND p.kind!='link'", slug).Scan(&object, &file, &cover)
	if err != nil {
		return nil
	}
	key := object + "/" + cover
	if pixels, ok := cache.images[key]; ok {
		return pixels
	}
	var data []byte
	if cover != "" {
		err = s.db.QueryRow("SELECT body FROM share_images WHERE name=?", cover).Scan(&data)
	} else {
		if !strings.HasPrefix(directType(file), "image/") || directType(file) == "image/svg+xml" {
			return nil
		}
		f, e := os.Open(filepath.Join(s.cfg.DataDir, "objects", object, "source.bin"))
		if e != nil {
			return nil
		}
		defer f.Close()
		data, err = io.ReadAll(io.LimitReader(f, maxThumbnailSource+1))
	}
	if err != nil || len(data) > maxThumbnailSource {
		return nil
	}
	pixels, err := normalizedPhoto(data)
	if err != nil {
		return nil
	}
	if cache.images == nil || len(cache.images) >= 64 {
		cache.images = make(map[string][]byte)
	}
	cache.images[key] = pixels
	return pixels
}
