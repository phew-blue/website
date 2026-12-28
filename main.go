package main

import (
	"context"
	"errors"
	"io/fs"
	"log"
	"net"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	"github.com/phew-blue/website/frontend"
)

// routes is the whole site: the GitHub mirror, WebFinger, the pages, and the
// media section if media is true. It does its own dispatch rather than use
// http.ServeMux, which would redirect unusual paths on its own. Security
// headers go on every answer.
func routes(files fs.FS, m *Mirror, media bool) (http.Handler, error) {
	pages, err := newStatic(files)
	if err != nil {
		return nil, err
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		securityHeaders(w.Header())
		p := r.URL.Path
		switch {
		case under(p, "/api/gh"):
			m.ServeHTTP(w, r)
		case under(p, "/api"):
			writeJSON(w, r, http.StatusNotFound, notFoundJSON)
		case p == "/.well-known/webfinger":
			webfinger(w, r)
		case under(p, "/media"):
			serveMedia(w, r, pages, media)
		default:
			pages.ServeHTTP(w, r)
		}
	}), nil
}

const (
	notFoundJSON         = `{"message":"not found"}`
	mediaUnavailableJSON = `{"error":{"code":"unavailable","message":"The video service isn't available."}}`
)

// under reports whether p is dir or something inside it.
func under(p, dir string) bool {
	return p == dir || strings.HasPrefix(p, dir+"/")
}

// writeJSON answers a script asking for JSON, which never gets an HTML page.
func writeJSON(w http.ResponseWriter, r *http.Request, status int, body string) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	if r.Method != http.MethodHead {
		w.Write([]byte(body))
	}
}

// serveMedia answers /media and everything under it. Switched off, the
// section is like any address that doesn't exist.
func serveMedia(w http.ResponseWriter, r *http.Request, pages *static, on bool) {
	p := r.URL.Path
	// Something in front of this server may match paths before decoding them.
	// An address that only becomes /media once decoded would get past it, so
	// it finds nothing here.
	found := on && under(r.URL.EscapedPath(), "/media")
	switch {
	case under(p, "/media/api"):
		// The video service answers these where there is one. Without it, say
		// so: a 404 would mean a video that doesn't exist.
		if found {
			writeJSON(w, r, http.StatusServiceUnavailable, mediaUnavailableJSON)
		} else {
			writeJSON(w, r, http.StatusNotFound, notFoundJSON)
		}
	case !found:
		pages.serveNotFound(w, r)
	case p == "/media" || p == "/media/":
		pages.serveMediaHome(w, r)
	default:
		pages.ServeHTTP(w, r)
	}
}

// mediaOn reports whether WEBSITE_MEDIA switches the media section on.
func mediaOn(getenv func(string) string) bool {
	return getenv("WEBSITE_MEDIA") == "on"
}

// listenAddr is the address to serve on: PORT, or 8080.
func listenAddr(getenv func(string) string) string {
	port := getenv("PORT")
	if port == "" {
		port = "8080"
	}
	return ":" + port
}

// newServer sets the timeouts. A large image on a slow phone can need more
// than a few seconds to send, hence the generous WriteTimeout; the mirror may
// also wait on GitHub for up to ten.
func newServer(h http.Handler) *http.Server {
	return &http.Server{
		Handler:           h,
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       10 * time.Second,
		WriteTimeout:      2 * time.Minute,
		IdleTimeout:       120 * time.Second,
	}
}

// serve answers on ln until ctx ends, then gives requests in flight up to
// ten seconds to finish.
func serve(ctx context.Context, ln net.Listener, h http.Handler) error {
	srv := newServer(h)
	errc := make(chan error, 1)
	go func() { errc <- srv.Serve(ln) }()
	select {
	case err := <-errc:
		return err
	case <-ctx.Done():
	}
	sctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if err := srv.Shutdown(sctx); err != nil {
		srv.Close()
		return err
	}
	if err := <-errc; !errors.Is(err, http.ErrServerClosed) {
		return err
	}
	return nil
}

func main() {
	files := frontend.Dist()
	repos, err := loadRepos(files)
	if err != nil {
		log.Fatal(err)
	}
	if len(repos) == 0 {
		log.Print("no repos listed (repos.json missing or empty): the GitHub mirror will answer 404 to everything")
	}
	h, err := routes(files, NewMirror(os.Getenv("WEBSITE_GITHUB_TOKEN"), repos), mediaOn(os.Getenv))
	if err != nil {
		log.Fatal(err)
	}
	ln, err := net.Listen("tcp", listenAddr(os.Getenv))
	if err != nil {
		log.Fatal(err)
	}
	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()
	log.Printf("listening on %s", ln.Addr())
	if err := serve(ctx, ln, h); err != nil {
		log.Fatal(err)
	}
	log.Print("stopped")
}
