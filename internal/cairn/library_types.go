package cairn

import (
	"path/filepath"
	"strings"
)

var libraryTypes = []struct{ kind, param, name, noun string }{
	{"all", "", "All types", "item"},
	{"page", "pages", "Pages", "page"},
	{"html", "html", "HTML", "HTML page"},
	{"file", "files", "Files", "file"},
	{"image", "images", "Images", "image"},
	{"video", "video", "Video", "video"},
	{"link", "links", "Links", "link"},
}

// A subtype can narrow a collection without changing the stored kind.
const libraryName = "lower(coalesce(nullif(p.file_name,''),p.source_name))"
const librarySubtype = `CASE
 WHEN p.kind IN ('page','file') AND (substr(` + libraryName + `,-5)='.html' OR substr(` + libraryName + `,-4)='.htm') THEN 'html'
 WHEN p.kind='file' AND (substr(` + libraryName + `,-4) IN ('.png','.jpg','.gif','.svg','.bmp','.tif') OR substr(` + libraryName + `,-5) IN ('.jpeg','.webp','.avif','.heic','.heif','.tiff')) THEN 'image'
 WHEN p.kind='file' AND (substr(` + libraryName + `,-4) IN ('.mp4','.mov','.m4v','.mkv','.avi') OR substr(` + libraryName + `,-5)='.webm') THEN 'video'
 ELSE '' END`

func (s *Server) libraryCounts(q libraryQuery, d *libraryViewData) error {
	if err := s.db.QueryRow(`SELECT count(*) FILTER (WHERE archived=0),count(*) FILTER (WHERE archived=0 AND share_enabled=1),count(*) FILTER (WHERE archived=1),count(*) FILTER (WHERE archived=0 AND starred=1) FROM pages`).Scan(&d.LibraryCount, &d.SharedCount, &d.ArchiveCount, &d.StarredCount); err != nil {
		return err
	}
	counts := map[string]int{}
	base := q
	base.Kind = "all"
	where := " FROM pages p WHERE " + libraryFilter
	args := base.filterArgs()
	if q.Text != "" {
		terms := searchTerms(q.Text)
		if len(terms) == 0 {
			where += " AND 0"
		} else {
			where += " AND " + librarySearch
			args = append(args, ftsQuery(terms), q.Text)
		}
	}
	rows, err := s.db.Query("SELECT p.kind,"+librarySubtype+",count(*)"+where+" GROUP BY 1,2", args...)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var kind, sub string
		var n int
		if err := rows.Scan(&kind, &sub, &n); err != nil {
			return err
		}
		counts["all"] += n
		counts[kind] += n
		if sub != "" {
			counts[sub] += n
		}
	}
	for _, t := range libraryTypes {
		base.Kind = t.kind
		current := q.kind() == t.kind
		if current {
			d.Noun, d.Nouns = t.noun, t.noun+"s"
		}
		d.Tabs = append(d.Tabs, libraryTab{Name: t.name, Href: base.href(nil), Count: counts[t.kind], Current: current})
	}
	return rows.Err()
}

func libraryFormat(p libraryItem) string {
	if p.Kind == "link" {
		return "Link"
	}
	ext := strings.ToLower(filepath.Ext(p.FileName))
	if ext == ".html" || ext == ".htm" {
		return "HTML"
	}
	if !p.File {
		return "Page"
	}
	switch ownerFilePreview(p.FileName, p.FileSize) {
	case "image":
		return "Image"
	case "video":
		return "Video"
	case "audio":
		return "Audio"
	case "pdf":
		return "PDF"
	}
	if len(ext) > 1 && len(ext) <= 8 && strings.Trim(ext[1:], "abcdefghijklmnopqrstuvwxyz0123456789") == "" {
		return strings.ToUpper(ext[1:])
	}
	return "File"
}

// File names and link destinations can change independently of the indexed title.
const libraryMetadataMatch = `p.kind IN ('link','file') AND instr(lower(CASE WHEN p.kind='link' THEN p.target_url ELSE p.file_name END),lower(?))>0`
const librarySearch = `(p.id IN (SELECT page_id FROM pages_fts WHERE pages_fts MATCH ?) OR (` + libraryMetadataMatch + `))`
