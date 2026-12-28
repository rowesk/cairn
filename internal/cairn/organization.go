package cairn

import (
	"database/sql"
	"encoding/json"
	"errors"
	"net/http"
	"regexp"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"
)

// Organization is private, independent of page versions, slugs and access.
// Both pages and standalone groups have stable IDs. Archiving a parent
// surfaces its children at the root until it is restored.
const organizationSchema = `
CREATE TABLE IF NOT EXISTS library_groups(id TEXT PRIMARY KEY, title TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS library_parents(item TEXT PRIMARY KEY, parent TEXT NOT NULL CHECK(item<>parent));
CREATE INDEX IF NOT EXISTS library_children ON library_parents(parent);
CREATE TABLE IF NOT EXISTS library_tags(id TEXT PRIMARY KEY, name TEXT UNIQUE COLLATE NOCASE NOT NULL, emoji TEXT NOT NULL, colour TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS library_labels(item TEXT NOT NULL, tag TEXT NOT NULL, PRIMARY KEY(item,tag));
CREATE INDEX IF NOT EXISTS library_by_tag ON library_labels(tag);
CREATE VIEW IF NOT EXISTS effective_labels AS
 WITH RECURSIVE labels(item,tag) AS (
 SELECT item,tag FROM library_labels UNION
 SELECT child.item,labels.tag FROM labels JOIN library_parents child ON child.parent=labels.item
 ) SELECT item,tag FROM labels;
CREATE TRIGGER IF NOT EXISTS library_remove_page AFTER DELETE ON pages BEGIN
 DELETE FROM library_parents WHERE item=old.id OR parent=old.id;
 DELETE FROM library_labels WHERE item=old.id;
END;
CREATE TRIGGER IF NOT EXISTS library_remove_group AFTER DELETE ON library_groups BEGIN
 DELETE FROM library_parents WHERE item=old.id OR parent=old.id;
 DELETE FROM library_labels WHERE item=old.id;
END;
CREATE TRIGGER IF NOT EXISTS library_remove_tag AFTER DELETE ON library_tags BEGIN
 DELETE FROM library_labels WHERE tag=old.id;
END;`

type libraryTag struct{ ID, Name, Emoji, Colour string }
type libraryNode struct {
	ID, Title, Parent string
	Group             bool
}
type organization struct {
	Tags    []libraryTag
	Labels  map[string][]string
	Parents map[string]string
	Counts  map[string]int `json:"-"`
}

func (s *Server) organization(items []libraryItem) (organization, error) {
	o := organization{Tags: []libraryTag{}, Labels: map[string][]string{}, Parents: map[string]string{}, Counts: map[string]int{}}
	rows, err := s.db.Query(`SELECT id,name,emoji,colour FROM library_tags ORDER BY name COLLATE NOCASE`)
	if err != nil {
		return o, err
	}
	defer rows.Close()
	for rows.Next() {
		var t libraryTag
		if err = rows.Scan(&t.ID, &t.Name, &t.Emoji, &t.Colour); err != nil {
			return o, err
		}
		o.Tags = append(o.Tags, t)
	}
	if err = rows.Err(); err != nil {
		return o, err
	}
	// Only walk ancestors of this window and count direct, visible children.
	ids := make([]string, len(items))
	for i, item := range items {
		ids[i] = item.ID
	}
	window, _ := json.Marshal(ids)
	rows, err = s.db.Query(`WITH RECURSIVE
 visible(id) AS (SELECT value FROM json_each(?)),
 lineage(id) AS (SELECT id FROM visible UNION SELECT parent FROM library_parents JOIN lineage ON item=lineage.id)
 SELECT l.id,coalesce(m.parent,''),coalesce(t.tag,'') FROM lineage l
 LEFT JOIN library_parents m ON m.item=l.id
 LEFT JOIN library_labels t ON t.item=l.id`, string(window))
	if err != nil {
		return o, err
	}
	defer rows.Close()
	for rows.Next() {
		var id, parent, tag string
		if err = rows.Scan(&id, &parent, &tag); err != nil {
			return o, err
		}
		if parent != "" {
			o.Parents[id] = parent
		}
		if tag != "" {
			o.Labels[id] = append(o.Labels[id], tag)
		}
	}
	if err = rows.Err(); err != nil {
		return o, err
	}
	rows, err = s.db.Query(`SELECT m.parent,count(*) FROM library_parents m
 LEFT JOIN pages p ON p.id=m.item
 WHERE m.parent IN (SELECT value FROM json_each(?)) AND coalesce(p.archived,0)=0 GROUP BY m.parent`, string(window))
	if err != nil {
		return o, err
	}
	defer rows.Close()
	for rows.Next() {
		var id string
		var count int
		if err = rows.Scan(&id, &count); err != nil {
			return o, err
		}
		o.Counts[id] = count
	}
	return o, rows.Err()
}

// Page the current level only. Filters use the ordinary flat page query,
// so a match is never hidden behind a collapsed ancestor.
func (s *Server) groupLevel(q libraryQuery, parent string) ([]libraryItem, int, error) {
	const nodes = `WITH nodes AS (
 SELECT id,title,created_at,rowid AS seq FROM pages WHERE archived=0
 UNION ALL SELECT id,title,created_at,rowid FROM library_groups
 ), level AS (SELECT n.* FROM nodes n LEFT JOIN library_parents m ON m.item=n.id
 LEFT JOIN nodes a ON a.id=m.parent WHERE coalesce(a.id,'')=? ) `
	var total int
	if err := s.db.QueryRow(nodes+"SELECT count(*) FROM level", parent).Scan(&total); err != nil {
		return nil, 0, err
	}
	order := strings.ReplaceAll(q.order(), "p.rowid", "p.seq")
	query := nodes + `, windowed AS (SELECT * FROM level p ORDER BY ` + order + `,p.id LIMIT ? OFFSET ?),
 entries AS (SELECT ` + libraryColumns + `,p.rowid AS seq FROM pages p JOIN windowed w ON w.id=p.id
 UNION ALL SELECT g.id,g.id,g.title,'','','',g.created_at,'',0,0,0,'group','','',0,'',0,'','group','',0,0,'',g.rowid FROM library_groups g JOIN windowed w ON w.id=g.id)
 SELECT * FROM entries p ORDER BY ` + order + `,p.id`
	items, _, _, err := s.scanItems(query, parent, q.Limit, q.Offset)
	return items, total, err
}

func (q libraryQuery) filter() string {
	if q.Tags == "" {
		return libraryFilter
	}
	return libraryFilter + ` AND p.id IN (SELECT item FROM effective_labels WHERE tag IN (SELECT value FROM json_each(?)) GROUP BY item HAVING count(*)>=?)`
}

type organizationChange struct {
	Action, Parent, Title string
	Items, Add, Remove    []string
	Tag                   libraryTag
}

var colourCode = regexp.MustCompile("^#[0-9a-fA-F]{6}$")
var invalidOrganization = errors.New("Check the name, tag or destination and try again.")

func validLabel(v string, n int) bool {
	return v != "" && utf8.RuneCountInString(v) <= n && strings.IndexFunc(v, unicode.IsControl) < 0
}

func changeOrganization(tx *sql.Tx, c organizationChange) (string, error) {
	t := c.Tag
	t.Name = strings.TrimSpace(t.Name)
	c.Title = strings.TrimSpace(c.Title)
	if c.Action == "tag" {
		if !validLabel(t.Name, 40) || !validLabel(t.Emoji, 16) || !colourCode.MatchString(t.Colour) {
			return "", invalidOrganization
		}
		var taken bool
		if err := tx.QueryRow("SELECT EXISTS(SELECT 1 FROM library_tags WHERE name=? AND id<>?)", t.Name, t.ID).Scan(&taken); err != nil {
			return "", err
		}
		if taken {
			return "", errors.New("That tag name is already in use.")
		}
		if t.ID == "" {
			t.ID = randomID()
			if _, err := tx.Exec("INSERT INTO library_tags VALUES(?,?,?,?)", t.ID, t.Name, t.Emoji, t.Colour); err != nil {
				return "", err
			}
		} else if err := updateOne(tx, "UPDATE library_tags SET name=?,emoji=?,colour=? WHERE id=?", t.Name, t.Emoji, t.Colour, t.ID); err != nil {
			return "", err
		}
		if len(c.Items) == 0 {
			return t.ID, nil
		}
		c.Action = "labels"
		c.Add = []string{t.ID}
	}
	switch c.Action {
	case "delete-tag":
		return "", updateOne(tx, "DELETE FROM library_tags WHERE id=?", t.ID)
	case "rename":
		if !validLabel(c.Title, 120) {
			return "", invalidOrganization
		}
		return "", updateOne(tx, "UPDATE library_groups SET title=? WHERE id=?", c.Title, c.Parent)
	case "ungroup":
		return "", updateOne(tx, "DELETE FROM library_groups WHERE id=?", c.Parent)
	case "group":
		if !validLabel(c.Title, 120) {
			return "", invalidOrganization
		}
		c.Parent = randomID()
		if _, err := tx.Exec("INSERT INTO library_groups VALUES(?,?,?)", c.Parent, c.Title, time.Now().UTC().Format(time.RFC3339Nano)); err != nil {
			return "", err
		}
	case "move", "labels":
		if len(c.Items) == 0 {
			return "", invalidOrganization
		}
	default:
		return "", invalidOrganization
	}
	const exists = `SELECT EXISTS(SELECT 1 FROM pages WHERE id=? AND archived=0 UNION ALL SELECT 1 FROM library_groups WHERE id=?)`
	for _, id := range append(c.Items, c.Parent) {
		if id == "" && c.Parent == "" {
			continue
		}
		var ok bool
		if err := tx.QueryRow(exists, id, id).Scan(&ok); err != nil {
			return "", err
		}
		if !ok {
			return "", invalidOrganization
		}
	}
	for _, id := range c.Items {
		if id == "" {
			return "", invalidOrganization
		}
		if c.Action == "labels" {
			for _, tag := range c.Remove {
				if _, err := tx.Exec("DELETE FROM library_labels WHERE item=? AND tag=?", id, tag); err != nil {
					return "", err
				}
			}
			for _, tag := range c.Add {
				var ok bool
				if err := tx.QueryRow("SELECT EXISTS(SELECT 1 FROM library_tags WHERE id=?)", tag).Scan(&ok); err != nil {
					return "", err
				}
				if !ok {
					return "", invalidOrganization
				}
				if _, err := tx.Exec("INSERT OR IGNORE INTO library_labels VALUES(?,?)", id, tag); err != nil {
					return "", err
				}
			}
			continue
		}
		if c.Parent == "" {
			if _, err := tx.Exec("DELETE FROM library_parents WHERE item=?", id); err != nil {
				return "", err
			}
			continue
		}
		var cycle bool
		if err := tx.QueryRow(`WITH RECURSIVE ancestors(id) AS (SELECT ? UNION SELECT parent FROM library_parents JOIN ancestors ON item=ancestors.id) SELECT EXISTS(SELECT 1 FROM ancestors WHERE id=?)`, c.Parent, id).Scan(&cycle); err != nil {
			return "", err
		}
		if cycle {
			return "", errors.New("Choose a destination outside the selected items.")
		}
		if _, err := tx.Exec("INSERT OR REPLACE INTO library_parents VALUES(?,?)", id, c.Parent); err != nil {
			return "", err
		}
	}
	if c.Action == "labels" {
		return t.ID, nil
	}
	return c.Parent, nil
}

func updateOne(tx *sql.Tx, query string, args ...any) error {
	result, err := tx.Exec(query, args...)
	if err != nil {
		return err
	}
	n, err := result.RowsAffected()
	if err != nil {
		return err
	}
	if n != 1 {
		return invalidOrganization
	}
	return nil
}

func (s *Server) organize(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if !s.tokenMatches(r.Header.Get("X-Cairn-Token")) || r.Header.Get("Sec-Fetch-Site") == "cross-site" || r.Header.Get("Sec-Fetch-Site") == "same-site" || (r.Method == "POST" && !sameOrigin(r)) {
		http.Error(w, "Refresh the library and try again.", 403)
		return
	}
	if r.Method == "GET" {
		s.mu.RLock()
		defer s.mu.RUnlock()
		rows, err := s.db.Query(`SELECT n.id,n.title,coalesce(m.parent,''),n.g FROM
 (SELECT id,title,1 g FROM library_groups UNION ALL SELECT id,CASE WHEN kind='link' THEN slug ELSE title END,0 FROM pages WHERE archived=0) n LEFT JOIN library_parents m ON m.item=n.id ORDER BY n.g DESC,n.title COLLATE NOCASE`)
		if err != nil {
			http.Error(w, "Could not load destinations.", 500)
			return
		}
		defer rows.Close()
		nodes := []libraryNode{}
		for rows.Next() {
			var n libraryNode
			if rows.Scan(&n.ID, &n.Title, &n.Parent, &n.Group) != nil {
				http.Error(w, "Could not read destinations.", 500)
				return
			}
			nodes = append(nodes, n)
		}
		if rows.Err() != nil {
			http.Error(w, "Could not read destinations.", 500)
			return
		}
		writeOwnerJSON(w, nodes)
		return
	}
	if r.Method != "POST" {
		http.Error(w, "Method not allowed", 405)
		return
	}
	var c organizationChange
	if json.NewDecoder(http.MaxBytesReader(w, r.Body, 128<<10)).Decode(&c) != nil {
		http.Error(w, "Invalid library change.", 400)
		return
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	tx, err := s.db.Begin()
	if err != nil {
		http.Error(w, "Could not save changes.", 500)
		return
	}
	defer tx.Rollback()
	id, err := changeOrganization(tx, c)
	if err != nil {
		var dbErr interface{ Code() int }
		if errors.As(err, &dbErr) {
			http.Error(w, "Could not save changes.", 500)
		} else {
			http.Error(w, err.Error(), 400)
		}
		return
	}
	if tx.Commit() != nil {
		http.Error(w, "Could not save changes.", 500)
		return
	}
	writeOwnerJSON(w, map[string]string{"id": id})
}
