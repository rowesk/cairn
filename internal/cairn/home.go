package cairn

import _ "embed"

// The public homepage has no library data or user-supplied HTML. The only
// input to its template is the address of its bundled stylesheet.

//go:embed ui/home/home.html
var homeHTML string

//go:embed ui/home/home.css
var homeCSS string

//go:embed ui/home/planck.min.js
var planckJS string

//go:embed ui/home/stones.js
var stonesJS string

var homeStyleURL string
var homeView = pageView("home", homeHTML, nil)

func (s *Server) homeEnabled() bool {
	var on bool
	return s.cfg.PublicBaseURL != "" && s.db.QueryRow("SELECT enabled FROM public_home WHERE id=1").Scan(&on) == nil && on
}
