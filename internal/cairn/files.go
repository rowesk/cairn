package cairn

import (
	"context"
	"errors"
	"fmt"
	"html/template"
	"io"
	"mime"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"unicode/utf8"
)

// File pages keep the original upload. The reader and library drawer
// pair a browser preview, when available, with the file card and download.
const maxFileBytes = 512 << 20

// Supporting images held in memory per request, and the whole request:
// field values, those images and multipart overhead on top of the file.
const maxUploadMemoryBytes = 16 << 20
const maxUploadRequestBytes = maxFileBytes + maxUploadMemoryBytes + 2<<20

var errUploadTooLarge = errors.New("upload too large")

type uploadedFile struct {
	Name string
	Data []byte // memory parts
	Path string // the streamed part, written under the data directory
	Size int64
}

type upload struct {
	fields map[string]string
	files  map[string][]uploadedFile
}

// remove deletes a streamed temporary file. After writeObject renames it
// into an object, removal is a harmless no-op.
func (u *upload) remove() {
	for _, files := range u.files {
		for _, f := range files {
			if f.Path != "" {
				os.Remove(f.Path)
			}
		}
	}
}

// readUpload streams a multipart body. The part named streamed goes to a
// synced temporary file in the data directory, so large files never sit in
// memory or in a RAM-backed /tmp. Only the named supporting images stay
// in memory, up to 4 MiB each and 16 MiB total. Text fields hold up to 64 KiB.
func (s *Server) readUpload(r *http.Request, streamed, imageField string, maxImages int) (*upload, error) {
	reader, err := r.MultipartReader()
	if err != nil {
		return nil, fmt.Errorf("send multipart/form-data")
	}
	u := &upload{fields: map[string]string{}, files: map[string][]uploadedFile{}}
	parts := 0
	var held int64
	for {
		part, err := reader.NextPart()
		if err == io.EOF {
			return u, nil
		}
		if err != nil {
			u.remove()
			if isPayloadTooLarge(err) {
				return nil, errUploadTooLarge
			}
			return nil, fmt.Errorf("invalid multipart upload")
		}
		if parts++; parts > 64 {
			part.Close()
			u.remove()
			return nil, fmt.Errorf("too many form parts")
		}
		name := part.FormName()
		if part.FileName() == "" {
			value, err := io.ReadAll(io.LimitReader(part, (64<<10)+1))
			part.Close()
			if err != nil || len(value) > 64<<10 {
				u.remove()
				if isPayloadTooLarge(err) {
					return nil, errUploadTooLarge
				}
				return nil, fmt.Errorf("form field %s is too long", name)
			}
			if _, seen := u.fields[name]; !seen {
				u.fields[name] = string(value)
			}
			continue
		}
		// Older Windows browsers send a full C:\ path.
		original := part.FileName()
		original = original[strings.LastIndex(original, `\`)+1:]
		file := uploadedFile{Name: filepath.Base(original)}
		if name == streamed {
			if len(u.files[name]) > 0 {
				part.Close()
				u.remove()
				return nil, fmt.Errorf("send one file")
			}
			file.Path, file.Size, err = s.spool(part)
		} else if name != imageField || len(u.files[name]) >= maxImages {
			part.Close()
			u.remove()
			return nil, fmt.Errorf("unexpected file part %s", name)
		} else {
			file.Data, err = io.ReadAll(io.LimitReader(part, maxAssetBytes+1))
			file.Size = int64(len(file.Data))
			held += file.Size
			if err == nil && (file.Size > maxAssetBytes || held > maxUploadMemoryBytes) {
				err = errUploadTooLarge
			}
		}
		part.Close()
		if err == nil || file.Path != "" {
			u.files[name] = append(u.files[name], file)
		}
		if err != nil {
			u.remove()
			if errors.Is(err, errUploadTooLarge) || isPayloadTooLarge(err) {
				return nil, errUploadTooLarge
			}
			return nil, fmt.Errorf("could not store the upload")
		}
	}
}

func (s *Server) spool(part io.Reader) (string, int64, error) {
	f, err := os.CreateTemp(filepath.Join(s.cfg.DataDir, "uploads"), "upload-")
	if err != nil {
		return "", 0, err
	}
	size, err := copyFileUpload(f, part)
	if err == nil {
		err = f.Sync()
	}
	if closeErr := f.Close(); err == nil {
		err = closeErr
	}
	return f.Name(), size, err
}

// filePublication turns a spooled upload into a publication whose saved HTML
// is a short description for the legacy content route.
func filePublication(in *publication, f uploadedFile) error {
	if f.Size == 0 {
		return fmt.Errorf("the file is empty")
	}
	if f.Name == "" || f.Name == "." || len(f.Name) > 255 || !utf8.ValidString(f.Name) || strings.ContainsAny(f.Name, "\x00\r\n/\\") {
		return fmt.Errorf("the file needs a plain UTF-8 name of at most 255 bytes")
	}
	if strings.TrimSpace(in.Title) == "" {
		in.Title = strings.TrimSuffix(f.Name, filepath.Ext(f.Name))
		if strings.EqualFold(filepath.Ext(in.Title), ".tar") {
			in.Title = strings.TrimSuffix(in.Title, filepath.Ext(in.Title))
		}
		if strings.TrimSpace(in.Title) == "" {
			in.Title = f.Name
		}
	}
	in.File = true
	in.Source = &sourceFile{Name: f.Name, Path: f.Path, Size: f.Size}
	in.Markdown, in.Template, in.Capabilities, in.Assets = "", "", nil, nil
	return importBody(in, `<h1>`+template.HTMLEscapeString(in.Title)+`</h1><p>`+template.HTMLEscapeString(f.Name+" · "+fileTypeName(f.Name)+" · "+formatFileSize(f.Size))+`</p><p>Open this page in Cairn to download the file.</p>`)
}

// publishFile is the agent API for file pages: multipart/form-data with one
// file part named "file" and the page metadata as text fields.
func (s *Server) publishFile(w http.ResponseWriter, r *http.Request) {
	if !((r.URL.Path == "/api/files" && r.Method == http.MethodPost) || (strings.HasPrefix(r.URL.Path, "/api/files/") && validSlug(strings.TrimPrefix(r.URL.Path, "/api/files/")) && r.Method == http.MethodPut)) {
		writeAPIError(w, http.StatusMethodNotAllowed, ErrMethodNotAllowed, "Use POST /api/files or PUT /api/files/{slug}.", false)
		return
	}
	if r.Header.Get("Origin") != "" || (r.Header.Get("Sec-Fetch-Site") != "" && r.Header.Get("Sec-Fetch-Site") != "none") {
		writeAPIError(w, http.StatusForbidden, ErrBrowserOriginForbidden, "browser publication is not permitted", false)
		return
	}
	cred, failure := s.authenticate(r)
	if failure != "" {
		w.Header().Set("WWW-Authenticate", `Bearer realm="cairn"`)
		writeAPIError(w, http.StatusUnauthorized, ErrAuthenticationRequired, "publisher credential required", false)
		return
	}
	media, _, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if err != nil || media != "multipart/form-data" {
		writeAPIError(w, http.StatusUnsupportedMediaType, ErrUnsupportedMediaType, "multipart/form-data required", false)
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, maxUploadRequestBytes)
	u, err := s.readUpload(r, "file", "share_image", 1)
	if err != nil {
		if errors.Is(err, errUploadTooLarge) {
			writeAPIError(w, http.StatusRequestEntityTooLarge, ErrPayloadTooLarge, "The file must fit 512 MiB and the share image must fit 4 MiB.", false)
		} else {
			writeAPIError(w, http.StatusBadRequest, ErrValidationFailed, err.Error(), false)
		}
		return
	}
	defer u.remove()
	for name := range u.fields {
		switch name {
		case "title", "agent", "original_request", "request_summary", "request_source", "slug", "share_enabled", "hide_branding":
		default:
			writeAPIErrorField(w, http.StatusBadRequest, ErrValidationFailed, name, "unknown field "+name, false)
			return
		}
	}
	for name := range u.files {
		if name != "file" && name != "share_image" {
			writeAPIErrorField(w, http.StatusBadRequest, ErrValidationFailed, name, "send exactly one file part named file", false)
			return
		}
	}
	if len(u.files["file"]) != 1 {
		writeAPIErrorField(w, http.StatusBadRequest, ErrValidationFailed, "file", "send exactly one file part named file", false)
		return
	}
	in := publication{Title: u.fields["title"], Agent: u.fields["agent"], OriginalRequest: u.fields["original_request"], RequestSummary: u.fields["request_summary"], RequestSource: u.fields["request_source"], Slug: u.fields["slug"]}
	problems := in.creationSettings(r.Method != http.MethodPost, func(name string) (string, bool) {
		value, ok := u.fields[name]
		return value, ok
	})
	if len(problems) > 0 {
		writeAPIProblems(w, http.StatusBadRequest, ErrValidationFailed, problems)
		return
	}
	if covers := u.files["share_image"]; len(covers) > 0 {
		if r.Method != http.MethodPost {
			writeAPIErrorField(w, 400, ErrValidationFailed, "share_image", "Only the owner can change an existing share image.", false)
			return
		}
		var message string
		in.ShareImage, message = prepareShareImage(covers[0].Data)
		if message != "" {
			writeAPIErrorField(w, 400, ErrValidationFailed, "share_image", message, false)
			return
		}
	}
	if err := filePublication(&in, u.files["file"][0]); err != nil {
		writeAPIErrorField(w, http.StatusBadRequest, ErrValidationFailed, "file", err.Error(), false)
		return
	}
	if !cred.installation() {
		in.Agent = cred.Agent
	}
	r = r.WithContext(context.WithValue(r.Context(), publishContextKey{}, &publishContext{cred: cred}))
	s.savePublication(w, r, in)
}

// serveSource opens the stored file under the read lock, then releases the
// lock before sending it. A slow 512 MiB download must not hold up saves.
// The open descriptor stays valid if the page is replaced or deleted meanwhile.
func (s *Server) serveSource(w http.ResponseWriter, r *http.Request, p savedPage, unlock func()) {
	s.serveOriginal(w, r, p, unlock, false)
}

// Direct routes select originals by metadata, never by a user-supplied disk path.
func directParts(route string) (string, string) {
	ext := filepath.Ext(route)
	if ext == "" {
		return route, ""
	}
	return strings.TrimSuffix(route, ext), ext
}

func directExtension(p savedPage) string {
	ext := filepath.Ext(p.FileName)
	if p.File || strings.EqualFold(ext, ".html") || strings.EqualFold(ext, ".htm") {
		return ext
	}
	return ""
}

func directType(name string) string {
	switch strings.ToLower(filepath.Ext(name)) {
	case ".png":
		return "image/png"
	case ".jpg", ".jpeg":
		return "image/jpeg"
	case ".gif":
		return "image/gif"
	case ".webp":
		return "image/webp"
	case ".avif":
		return "image/avif"
	case ".pdf":
		return "application/pdf"
	case ".mp4":
		return "video/mp4"
	case ".webm":
		return "video/webm"
	case ".mov":
		return "video/quicktime"
	case ".mp3":
		return "audio/mpeg"
	case ".m4a":
		return "audio/mp4"
	case ".wav":
		return "audio/wav"
	case ".ogg", ".oga":
		return "audio/ogg"
	case ".flac":
		return "audio/flac"
	case ".html", ".htm":
		return "text/html; charset=utf-8"
	case ".svg":
		return "image/svg+xml"
	case ".txt", ".md", ".csv", ".json", ".xml", ".yaml", ".yml", ".toml",
		".go", ".py", ".js", ".ts", ".jsx", ".tsx", ".css", ".sh", ".sql", ".c", ".h", ".cpp", ".rs", ".rb", ".java", ".log":
		return "text/plain; charset=utf-8"
	}
	return ""
}

// The owner can try more formats without changing how existing public
// addresses serve their originals. Browser support varies by platform.
func ownerDirectType(name string) string {
	switch fileExt(name) {
	case "bmp":
		return "image/bmp"
	case "heic":
		return "image/heic"
	case "heif":
		return "image/heif"
	case "tif", "tiff":
		return "image/tiff"
	case "m4v":
		return "video/mp4"
	case "mkv":
		return "video/x-matroska"
	case "avi":
		return "video/x-msvideo"
	case "aac":
		return "audio/aac"
	case "opus":
		return "audio/ogg"
	case "aiff", "aif":
		return "audio/aiff"
	case "tsv", "php", "swift":
		return "text/plain; charset=utf-8"
	}
	return directType(name)
}

func filePreview(name string) string {
	return previewForType(directType(name))
}

func previewForType(typ string) string {
	switch {
	case strings.HasPrefix(typ, "image/"):
		return "image"
	case strings.HasPrefix(typ, "video/"):
		return "video"
	case strings.HasPrefix(typ, "audio/"):
		return "audio"
	case typ == "application/pdf":
		return "pdf"
	}
	return ""
}

func (s *Server) serveOriginal(w http.ResponseWriter, r *http.Request, p savedPage, unlock func(), direct bool) {
	if p.FileName == "" {
		unlock()
		s.sourceNotFound(w, r)
		return
	}
	f, err := os.Open(filepath.Join(s.cfg.DataDir, "objects", p.Object, "source.bin"))
	unlock()
	if err != nil {
		s.sourceNotFound(w, r)
		return
	}
	defer f.Close()
	info, err := f.Stat()
	if err != nil {
		s.sourceNotFound(w, r)
		return
	}
	typ, disposition := "application/octet-stream", "attachment"
	policy := "sandbox; default-src 'none'"
	if direct {
		policy = "default-src 'none'"
		typ = directType(p.FileName)
		if r.Context().Value(hostPolicyKey{}) == s.privateHosts {
			typ = ownerDirectType(p.FileName)
		}
		if typ == "" {
			var sample [512]byte
			n, _ := f.Read(sample[:])
			known, _, _ := mime.ParseMediaType(mime.TypeByExtension(strings.ToLower(filepath.Ext(p.FileName))))
			if strings.HasPrefix(known, "text/") || (known == "" && strings.HasPrefix(http.DetectContentType(sample[:n]), "text/plain")) {
				typ = "text/plain; charset=utf-8"
			} else {
				typ = "application/octet-stream"
			}
			if _, err := f.Seek(0, io.SeekStart); err != nil {
				s.sourceNotFound(w, r)
				return
			}
		}
		if typ != "application/octet-stream" {
			disposition = "inline"
		}
		if strings.HasPrefix(typ, "video/") || strings.HasPrefix(typ, "audio/") {
			// Browsers open direct media in a document whose player loads the same URL.
			policy = "default-src 'none'; media-src 'self'"
		}
		if strings.HasPrefix(typ, "text/html") || typ == "image/svg+xml" {
			policy = "sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox; default-src 'self' data: blob: 'unsafe-inline' 'unsafe-eval'; connect-src 'none'; form-action 'none'; base-uri 'none'"
		}
	}
	w.Header().Set("Content-Type", typ)
	w.Header().Set("Content-Disposition", mime.FormatMediaType(disposition, map[string]string{"filename": p.FileName}))
	w.Header().Set("Content-Security-Policy", policy)
	http.ServeContent(w, r, "", info.ModTime(), f)
}

func (s *Server) sourceNotFound(w http.ResponseWriter, r *http.Request) {
	if p, ok := r.Context().Value(hostPolicyKey{}).(*hostPolicy); ok && p == s.publicHosts {
		s.publicNotFound(w, r)
	} else {
		s.notFound(w, r)
	}
}

// copyFileUpload bounds the streamed payload independently of multipart overhead.
func copyFileUpload(dst io.Writer, src io.Reader) (int64, error) {
	size, err := io.Copy(dst, io.LimitReader(src, maxFileBytes+1))
	if err == nil && size > maxFileBytes {
		err = errUploadTooLarge
	}
	return size, err
}
