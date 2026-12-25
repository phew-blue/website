package main

import (
	"bytes"
	"compress/gzip"
	"crypto/sha256"
	"encoding/hex"
	"io/fs"
	"net/http"
	"net/url"
	"path"
	"strconv"
	"strings"
)

// file is one servable file, read once at start. Nothing is looked up on a
// disk after that, so a request path can only ever name a key of the map.
type file struct {
	contentType string
	cache       string
	plain       []byte
	gz          []byte // nil unless the file compresses and gzip is smaller
	etag        string
	gzETag      string
	vary        bool // compressible: the answer depends on Accept-Encoding
	notFound    bool // an error page: served with status 404, never cached
	noindex     bool // search engines are told to leave it out
}

type static struct {
	files    map[string]*file // keyed by slash path without a leading slash
	notFound *file            // the site's 404 page, nil if it has none
}

// Error pages that a static export writes. A request for one of them is
// answered with the page, but with status 404.
var errorPages = map[string]bool{
	"404.html":              true,
	"404/index.html":        true,
	"_not-found.html":       true,
	"_not-found/index.html": true,
}

type fileType struct {
	contentType string
	compress    bool
	cache       string // "" means no-cache
}

const (
	cacheShort     = "public, max-age=3600"
	cacheImmutable = "public, max-age=31536000, immutable"
	cachePrivate   = "private, no-cache" // the visitor's own browser only
)

var fileTypes = map[string]fileType{
	".html":        {"text/html; charset=utf-8", true, ""},
	".css":         {"text/css; charset=utf-8", true, cacheShort},
	".js":          {"text/javascript; charset=utf-8", true, cacheShort},
	".mjs":         {"text/javascript; charset=utf-8", true, cacheShort},
	".json":        {"application/json", true, ""},
	".map":         {"application/json", true, ""},
	".webmanifest": {"application/manifest+json", true, ""},
	".xml":         {"application/xml", true, ""},
	".txt":         {"text/plain; charset=utf-8", true, ""},
	".svg":         {"image/svg+xml", true, cacheShort},
	".png":         {"image/png", false, cacheShort},
	".jpg":         {"image/jpeg", false, cacheShort},
	".jpeg":        {"image/jpeg", false, cacheShort},
	".gif":         {"image/gif", false, cacheShort},
	".webp":        {"image/webp", false, cacheShort},
	".avif":        {"image/avif", false, cacheShort},
	".ico":         {"image/x-icon", false, cacheShort},
	".woff":        {"font/woff", false, cacheShort},
	".woff2":       {"font/woff2", false, cacheShort},
}

// newStatic reads every file in files (leaving out any whose name or folder
// starts with a dot) and returns a handler for them.
func newStatic(files fs.FS) (*static, error) {
	s := &static{files: map[string]*file{}}
	err := fs.WalkDir(files, ".", func(p string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if p == "." {
			return nil
		}
		if strings.HasPrefix(d.Name(), ".") {
			if d.IsDir() {
				return fs.SkipDir
			}
			return nil
		}
		if d.IsDir() {
			return nil
		}
		data, err := fs.ReadFile(files, p)
		if err != nil {
			return err
		}
		s.files[p] = newFile(p, data)
		return nil
	})
	if err != nil {
		return nil, err
	}
	s.notFound = s.files["404.html"]
	return s, nil
}

func newFile(p string, data []byte) *file {
	ft, ok := fileTypes[strings.ToLower(path.Ext(p))]
	if !ok {
		ft = fileType{"application/octet-stream", false, ""}
	}
	f := &file{contentType: ft.contentType, cache: ft.cache, plain: data, vary: ft.compress, notFound: errorPages[p]}
	switch {
	case strings.HasPrefix(p, "_next/static/"), strings.HasPrefix(p, "_img/"):
		f.cache = cacheImmutable
	case strings.HasPrefix(p, "media/"):
		f.cache, f.noindex = cachePrivate, true
	case f.cache == "":
		f.cache = "no-cache"
	}
	if f.notFound {
		f.cache = "no-cache"
	}
	sum := sha256.Sum256(data)
	tag := hex.EncodeToString(sum[:12])
	f.etag = `"` + tag + `"`
	f.gzETag = `"` + tag + `-gz"`
	if ft.compress {
		var buf bytes.Buffer
		zw, _ := gzip.NewWriterLevel(&buf, gzip.BestCompression)
		zw.Write(data)
		zw.Close()
		if buf.Len() < len(data) {
			f.gz = buf.Bytes()
		}
	}
	return f
}

// resolve finds the file for a URL path. If the path names a folder that has
// an index page but lacks its trailing slash, it returns that folder's name
// (a key of the map, so never anything the visitor typed beyond a match).
func (s *static) resolve(p string) (f *file, folder string) {
	if !strings.HasPrefix(p, "/") {
		return nil, ""
	}
	key := p[1:]
	if key == "" || strings.HasSuffix(key, "/") {
		return s.files[key+"index.html"], ""
	}
	if f := s.files[key]; f != nil {
		return f, ""
	}
	if s.files[key+"/index.html"] != nil {
		return nil, key
	}
	return nil, ""
}

// safeRedirect reports whether target stays on this site: exactly one
// leading slash, then something other than a second slash or a backslash
// (browsers read both "//host" and "/\host" as a host).
func safeRedirect(target string) bool {
	return len(target) >= 2 && target[0] == '/' && target[1] != '/' && target[1] != '\\'
}

// folderRedirect is the only place a Location is built from a request. It is
// relative (no scheme, host or port to get wrong behind a proxy), keeps the
// query, and gives up on anything that is not a plain path on this site.
func folderRedirect(folder, rawQuery string) (string, bool) {
	target := (&url.URL{Path: "/" + folder + "/"}).String()
	if !safeRedirect(target) {
		return "", false
	}
	for _, c := range []byte(rawQuery) {
		if c < 0x20 || c == 0x7f {
			return "", false
		}
	}
	if rawQuery != "" {
		target += "?" + rawQuery
	}
	return target, true
}

func (s *static) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	f, folder := s.resolve(r.URL.Path)
	if folder != "" && isRead(r) {
		if loc, ok := folderRedirect(folder, r.URL.RawQuery); ok {
			w.Header().Set("Location", loc)
			if strings.HasPrefix(folder, "media/") {
				// Browsers remember a 301, even once the section is switched off.
				w.Header().Set("Cache-Control", "no-store")
				w.Header().Set("X-Robots-Tag", "noindex")
			}
			w.WriteHeader(http.StatusMovedPermanently)
			return
		}
	}
	s.serveFile(w, r, f)
}

// serveNotFound answers as for an address that doesn't exist.
func (s *static) serveNotFound(w http.ResponseWriter, r *http.Request) {
	s.serveFile(w, r, nil)
}

// serveMediaHome sends /media to its first page, if the site has it.
func (s *static) serveMediaHome(w http.ResponseWriter, r *http.Request) {
	if s.files["media/idents/index.html"] == nil || !isRead(r) {
		s.serveNotFound(w, r)
		return
	}
	w.Header().Set("Location", "/media/idents/")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(http.StatusFound)
}

func isRead(r *http.Request) bool {
	return r.Method == http.MethodGet || r.Method == http.MethodHead
}

// serveFile answers with f, or with the 404 page if f is nil.
func (s *static) serveFile(w http.ResponseWriter, r *http.Request, f *file) {
	h := w.Header()
	if !isRead(r) {
		h.Set("Allow", "GET, HEAD")
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	status := http.StatusOK
	if f == nil || f.notFound {
		status = http.StatusNotFound
		if f == nil {
			f = s.notFound
		}
	}
	if f == nil {
		h.Set("Content-Type", "text/plain; charset=utf-8")
		h.Set("Cache-Control", "no-cache")
		h.Set("Content-Length", "19")
		w.WriteHeader(status)
		if r.Method != http.MethodHead {
			w.Write([]byte("404 page not found\n"))
		}
		return
	}

	body, etag := f.plain, f.etag
	if f.vary {
		h.Set("Vary", "Accept-Encoding")
		if f.gz != nil && acceptsGzip(r.Header.Values("Accept-Encoding")) {
			body, etag = f.gz, f.gzETag
			h.Set("Content-Encoding", "gzip")
		}
	}
	h.Set("ETag", etag)
	h.Set("Cache-Control", f.cache)
	if f.noindex {
		h.Set("X-Robots-Tag", "noindex")
	}
	if status == http.StatusOK && matchesETag(r.Header.Values("If-None-Match"), etag) {
		h.Del("Content-Encoding")
		w.WriteHeader(http.StatusNotModified)
		return
	}
	h.Set("Content-Type", f.contentType)
	h.Set("Content-Length", strconv.Itoa(len(body)))
	w.WriteHeader(status)
	if r.Method != http.MethodHead {
		w.Write(body)
	}
}

// acceptsGzip reports whether Accept-Encoding allows gzip: named with a
// non-zero q, or covered by a "*" with a non-zero q and not named itself.
func acceptsGzip(values []string) bool {
	gzipQ, starQ := -1.0, -1.0
	for _, v := range values {
		for _, item := range strings.Split(v, ",") {
			name, params, _ := strings.Cut(item, ";")
			name = strings.ToLower(strings.TrimSpace(name))
			if name != "gzip" && name != "*" {
				continue
			}
			q := 1.0
			for _, param := range strings.Split(params, ";") {
				k, val, ok := strings.Cut(param, "=")
				if ok && strings.EqualFold(strings.TrimSpace(k), "q") {
					if f, err := strconv.ParseFloat(strings.TrimSpace(val), 64); err == nil {
						q = f
					} else {
						q = 0
					}
				}
			}
			if name == "gzip" {
				gzipQ = q
			} else {
				starQ = q
			}
		}
	}
	if gzipQ >= 0 {
		return gzipQ > 0
	}
	return starQ > 0
}

// matchesETag implements the weak comparison If-None-Match uses: a list of
// tags, each optionally W/-prefixed, or "*".
func matchesETag(values []string, etag string) bool {
	for _, v := range values {
		for _, tag := range strings.Split(v, ",") {
			tag = strings.TrimSpace(tag)
			if tag == "*" || strings.TrimPrefix(tag, "W/") == etag {
				return true
			}
		}
	}
	return false
}
