package cairn

import "net/http"

// A star belongs to the owner. It leaves publication and sharing timestamps alone.
func (s *Server) setStar(w http.ResponseWriter, r *http.Request, slug string, starred bool) {
	if !s.freshToken(r) {
		s.showError(w, http.StatusForbidden, problemForeignForm)
		return
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	result, err := s.db.Exec("UPDATE pages SET starred=? WHERE slug=?", starred, slug)
	if err != nil {
		s.showError(w, 500, problemNotSaved("/"))
		return
	}
	if n, err := result.RowsAffected(); err != nil || n == 0 {
		s.notFound(w, r)
		return
	}
	http.Redirect(w, r, localPath(r.PostForm.Get("from"), "/"), http.StatusSeeOther)
}
