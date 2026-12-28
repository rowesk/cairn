package cairn

import (
	"strings"
	"testing"
)

func TestFileCategory(t *testing.T) {
	for name, want := range map[string]string{
		"Q3.ZIP": "archive", "backup.tar.gz": "archive", "budget.xlsx": "spreadsheet", "rows.csv": "spreadsheet",
		"notes.docx": "document", "README.md": "document", "deck.key": "presentation", "photo.HEIC": "image",
		"cover.psd": "design", "brand.afdesign": "design", "song.flac": "audio", "clip.mov": "video",
		"main.go": "code", "config.yaml": "data", "manual.pdf": "pdf", "mystery.xyz": "other", "noext": "other",
		"trailing.": "other", "": "other",
	} {
		if got := fileCategory(name); got != want {
			t.Errorf("fileCategory(%q) = %q, want %q", name, got, want)
		}
	}
}

func TestFileLabel(t *testing.T) {
	for name, want := range map[string]string{
		"archive.tar.gz": "GZ", "budget.xlsx": "XLSX", "brand.afdesign": "AFDE", "noext": "FILE", "trailing.": "FILE",
		"x.<b>": "B", "x.é-1": "1", "x.\"><": "FILE", "x.7z": "7Z", ".bashrc": "BASH", "dir.v2/file": "FILE",
	} {
		if got := fileLabel(name); got != want {
			t.Errorf("fileLabel(%q) = %q, want %q", name, got, want)
		}
	}
}

func TestFormatFileSize(t *testing.T) {
	for n, want := range map[int64]string{
		0: "0 bytes", 1: "1 byte", 512: "512 bytes", 1023: "1023 bytes", 1024: "1 KB", 1536: "1.5 KB",
		10239: "10 KB", 10240: "10 KB", 14 << 10: "14 KB", 1048575: "1 MB", 1 << 20: "1 MB",
		3355443: "3.2 MB", 50 << 20: "50 MB", 5 << 30: "5 GB", 3 << 40: "3 TB", 2048 << 40: "2048 TB",
	} {
		if got := formatFileSize(n); got != want {
			t.Errorf("formatFileSize(%d) = %q, want %q", n, got, want)
		}
	}
}

func TestFileTypeName(t *testing.T) {
	for name, want := range map[string]string{
		"a.zip": "ZIP archive", "a.XLSX": "Excel spreadsheet", "a.psd": "Photoshop document", "a.png": "PNG image",
		"a.pdf": "PDF document", "a.xyz": "XYZ file", "a.longext": "LONG file", "noext": "File", "a.<>": "File",
	} {
		if got := fileTypeName(name); got != want {
			t.Errorf("fileTypeName(%q) = %q, want %q", name, got, want)
		}
	}
}

func TestFileIcon(t *testing.T) {
	for name, class := range map[string]string{"a.zip": "file-icon-archive", "a.xyz": "file-icon-other", "a.pdf": "file-icon-pdf"} {
		got := string(fileIcon(name))
		if !strings.Contains(got, `class="file-icon `+class+`"`) || !strings.Contains(got, `aria-hidden="true"`) || !strings.Contains(got, `class="file-icon-label"`) {
			t.Errorf("fileIcon(%q) missing classes: %s", name, got)
		}
		if strings.Contains(got, "fill=") {
			t.Errorf("fileIcon(%q) hard-codes a fill", name)
		}
	}
	got := string(fileIcon(`x."><script>.<img`))
	if strings.Contains(got, "<script") || strings.Contains(got, "<img") || !strings.Contains(got, ">IMG</text>") {
		t.Errorf("fileIcon did not sanitise label: %s", got)
	}
	for _, category := range []string{"archive", "spreadsheet", "document", "presentation", "image", "design", "audio", "video", "code", "data", "pdf", "other"} {
		if fileGlyphs[category] == "" {
			t.Errorf("no glyph for %s", category)
		}
	}
}

func TestOwnerFileViewCoverage(t *testing.T) {
	// Every extension with an icon has an explicit reader and drawer
	// expectation. A blank mode means the original icon and download alone.
	modes := map[string]string{
		"image": "png jpg jpeg gif webp avif bmp svg heic heif tif tiff",
		"video": "mp4 mov m4v webm mkv avi",
		"audio": "mp3 wav m4a aac flac ogg oga opus aiff aif",
		"pdf":   "pdf",
		"html":  "html htm",
		"text":  "csv tsv txt md json xml yaml yml toml log go js jsx ts tsx py rb php css sh swift java c h cpp rs sql",
		"":      "zip 7z rar tar gz tgz bz2 xz zst dmg iso xlsx xls xlsm ods numbers doc docx odt rtf pages epub ppt pptx odp key raw cr2 nef dng psd psb ai sketch fig xd indd afdesign afphoto eps sqlite db",
	}
	checked := map[string]bool{}
	for mode, group := range modes {
		for _, ext := range strings.Fields(group) {
			name := "Original." + strings.ToUpper(ext)
			p := libraryItem{Slug: "private", File: true, FileName: name, FileSize: 100, DirectLink: "https://example.org/public." + ext}
			view := p.FileView()
			if view.Preview != mode || view.DirectPath != "/private."+strings.ToUpper(ext) {
				t.Errorf("%s: got %q at %q, want %q at private original", ext, view.Preview, view.DirectPath, mode)
			}
			if category := fileCategory(name); category == "other" || !strings.Contains(string(fileIcon(name)), "file-icon-"+category) {
				t.Errorf("%s: missing type icon", ext)
			}
			checked[ext] = true
		}
	}
	for ext := range fileCategories {
		if !checked[ext] {
			t.Errorf("missing preview expectation for %q", ext)
		}
	}
	for _, name := range []string{"no-extension", "data.unknown", "too-large.txt"} {
		if ownerFilePreview(name, 1<<20+1) != "" {
			t.Errorf("expected a download card for %q", name)
		}
	}
}
