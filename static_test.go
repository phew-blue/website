package main

import (
	"bufio"
	"bytes"
	"compress/gzip"
	"fmt"
	"io"
	"io/fs"
	"net"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"
	"testing/fstest"
	"time"
)

func bigText(n int) []byte { return bytes.Repeat([]byte("phew blue "), n) }

func testSite() fstest.MapFS {
	return fstest.MapFS{
		"index.html":               {Data: []byte("<html>home " + strings.Repeat("x", 600) + "</html>")},
		"software/index.html":      {Data: []byte("<html>software " + strings.Repeat("y", 600) + "</html>")},
		"404.html":                 {Data: []byte("<html>missing " + strings.Repeat("z", 600) + "</html>")},
		"404/index.html":           {Data: []byte("<html>four " + strings.Repeat("a", 600) + "</html>")},
		"_not-found/index.html":    {Data: []byte("<html>nf " + strings.Repeat("b", 600) + "</html>")},
		"_next/static/x.js":        {Data: bigText(200)},
		"_img/x-480-abc.webp":      {Data: []byte("RIFFwebp")},
		"favicon.svg":              {Data: []byte("<svg>" + strings.Repeat("s", 600) + "</svg>")},
		"og-image.png":             {Data: []byte("\x89PNGdata")},
		"robots.txt":               {Data: bigText(100)},
		"sitemap-index.xml":        {Data: []byte("<sitemapindex>" + strings.Repeat("u", 600) + "</sitemapindex>")},
		"fonts/geist.woff2":        {Data: []byte("wOF2data")},
		"data.json":                {Data: []byte(`{"a":"` + strings.Repeat("j", 600) + `"}`)},
		"style.css":                {Data: bigText(100)},
		"tiny.txt":                 {Data: []byte("hi")},
		".keep":                    {Data: []byte("secret")},
		".hidden/page.html":        {Data: []byte("secret")},
		"software/.well-known-ish": {Data: []byte("kept")},
		"software/.dot/inner.html": {Data: []byte("secret")},
	}
}

func newTestRoutes(t *testing.T) http.Handler {
	t.Helper()
	h, err := routes(testSite(), NewMirror("", nil))
	if err != nil {
		t.Fatal(err)
	}
	return h
}

func do(h http.Handler, method, target string, hdr ...string) *httptest.ResponseRecorder {
	r := httptest.NewRequest(method, target, nil)
	for i := 0; i+1 < len(hdr); i += 2 {
		r.Header.Set(hdr[i], hdr[i+1])
	}
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	return w
}

func wantSecurity(t *testing.T, w *httptest.ResponseRecorder, what string) {
	t.Helper()
	h := w.Header()
	if h.Get("X-Content-Type-Options") != "nosniff" || h.Get("X-Frame-Options") != "DENY" || h.Get("Referrer-Policy") == "" {
		t.Errorf("%s: missing security headers: %v", what, h)
	}
}

func TestPagesServe(t *testing.T) {
	h := newTestRoutes(t)
	for path, want := range map[string]string{"/": "home", "/software/": "software"} {
		w := do(h, "GET", path)
		if w.Code != 200 || !strings.Contains(w.Body.String(), want) {
			t.Errorf("%s: %d %q", path, w.Code, w.Body.String())
		}
		if got := w.Header().Get("Cache-Control"); got != "no-cache" {
			t.Errorf("%s: Cache-Control %q", path, got)
		}
		if ct := w.Header().Get("Content-Type"); ct != "text/html; charset=utf-8" {
			t.Errorf("%s: Content-Type %q", path, ct)
		}
	}
}

func TestSlashRedirect(t *testing.T) {
	h := newTestRoutes(t)
	for target, loc := range map[string]string{
		"/software":       "/software/",
		"/software?ref=x": "/software/?ref=x",
	} {
		w := do(h, "GET", target)
		if w.Code != 301 || w.Header().Get("Location") != loc {
			t.Errorf("%s: %d %q", target, w.Code, w.Header().Get("Location"))
		}
		wantSecurity(t, w, target)
	}
}

func TestNotFound(t *testing.T) {
	h := newTestRoutes(t)
	w := do(h, "GET", "/nope")
	if w.Code != 404 || !strings.Contains(w.Body.String(), "missing") {
		t.Fatalf("%d %q", w.Code, w.Body.String())
	}
	if w.Header().Get("Cache-Control") != "no-cache" {
		t.Errorf("Cache-Control %q", w.Header().Get("Cache-Control"))
	}
	wantSecurity(t, w, "404")
	for _, p := range []string{"/404/", "/_not-found/", "/404.html"} {
		if w := do(h, "GET", p); w.Code != 404 {
			t.Errorf("%s: %d", p, w.Code)
		}
	}
}

func TestNotFoundNeverAnswers304(t *testing.T) {
	h := newTestRoutes(t)
	w := do(h, "GET", "/nope")
	etag := w.Header().Get("ETag")
	for _, inm := range []string{etag, "*"} {
		w2 := do(h, "GET", "/nope", "If-None-Match", inm)
		if w2.Code != 404 {
			t.Errorf("If-None-Match %q: %d", inm, w2.Code)
		}
	}
}

func TestPlainNotFoundWithoutPages(t *testing.T) {
	h, err := routes(fstest.MapFS{".keep": {}}, NewMirror("", nil))
	if err != nil {
		t.Fatal(err)
	}
	w := do(h, "GET", "/")
	if w.Code != 404 || !strings.HasPrefix(w.Header().Get("Content-Type"), "text/plain") {
		t.Fatalf("%d %q", w.Code, w.Header().Get("Content-Type"))
	}
	if w.Header().Get("Cache-Control") != "no-cache" {
		t.Errorf("Cache-Control %q", w.Header().Get("Cache-Control"))
	}
	wantSecurity(t, w, "empty site")
}

func TestUnreachablePaths(t *testing.T) {
	h := newTestRoutes(t)
	for _, p := range []string{"/.keep", "/%2e%2e/main.go", "/a/../../x", "/.hidden/page.html", "/software/.dot/inner.html", "/main.go"} {
		w := do(h, "GET", p)
		if w.Code == 301 {
			w = do(h, "GET", w.Header().Get("Location"))
		}
		if w.Code != 404 || strings.Contains(w.Body.String(), "secret") {
			t.Errorf("%s: %d %q", p, w.Code, w.Body.String())
		}
		wantSecurity(t, w, p)
	}
	if w := do(h, "GET", "/software/.well-known-ish"); w.Code != 404 {
		t.Errorf("dot file served: %d", w.Code)
	}
}

func TestCacheControl(t *testing.T) {
	h := newTestRoutes(t)
	for path, want := range map[string]string{
		"/_next/static/x.js":   "public, max-age=31536000, immutable",
		"/_img/x-480-abc.webp": "public, max-age=31536000, immutable",
		"/favicon.svg":         "public, max-age=3600",
		"/og-image.png":        "public, max-age=3600",
		"/fonts/geist.woff2":   "public, max-age=3600",
		"/robots.txt":          "no-cache",
		"/sitemap-index.xml":   "no-cache",
		"/data.json":           "no-cache",
	} {
		w := do(h, "GET", path)
		if w.Code != 200 || w.Header().Get("Cache-Control") != want {
			t.Errorf("%s: %d %q want %q", path, w.Code, w.Header().Get("Cache-Control"), want)
		}
	}
}

func TestGzip(t *testing.T) {
	h := newTestRoutes(t)
	for _, p := range []string{"/", "/style.css", "/_next/static/x.js", "/data.json", "/sitemap-index.xml", "/favicon.svg", "/robots.txt"} {
		w := do(h, "GET", p, "Accept-Encoding", "gzip")
		if w.Header().Get("Content-Encoding") != "gzip" || w.Header().Get("Vary") != "Accept-Encoding" {
			t.Errorf("%s: %v", p, w.Header())
			continue
		}
		size := w.Body.Len()
		zr, err := gzip.NewReader(w.Body)
		if err != nil {
			t.Errorf("%s: %v", p, err)
			continue
		}
		got, _ := io.ReadAll(zr)
		want, _ := fs.ReadFile(testSite(), strings.TrimPrefix(p, "/"))
		if p == "/" {
			want, _ = fs.ReadFile(testSite(), "index.html")
		}
		if !bytes.Equal(got, want) {
			t.Errorf("%s: round trip differs", p)
		}
		if w.Header().Get("Content-Length") != strconv.Itoa(size) {
			t.Errorf("%s: Content-Length %q, body %d", p, w.Header().Get("Content-Length"), size)
		}
	}
	for _, p := range []string{"/og-image.png", "/_img/x-480-abc.webp", "/fonts/geist.woff2"} {
		w := do(h, "GET", p, "Accept-Encoding", "gzip")
		if w.Header().Get("Content-Encoding") != "" || w.Header().Get("Vary") != "" {
			t.Errorf("%s: %v", p, w.Header())
		}
	}
}

func TestVaryOnPlainAndSmallCompressible(t *testing.T) {
	h := newTestRoutes(t)
	// No Accept-Encoding: plain body, still Vary.
	w := do(h, "GET", "/style.css")
	if w.Header().Get("Content-Encoding") != "" || w.Header().Get("Vary") != "Accept-Encoding" {
		t.Errorf("plain css: %v", w.Header())
	}
	// Gzip would not be smaller: plain is served, Vary still set.
	w = do(h, "GET", "/tiny.txt", "Accept-Encoding", "gzip")
	if w.Header().Get("Content-Encoding") != "" || w.Header().Get("Vary") != "Accept-Encoding" || w.Body.String() != "hi" {
		t.Errorf("tiny: %v %q", w.Header(), w.Body.String())
	}
	// 304 and 404 carry Vary too.
	etag := do(h, "GET", "/style.css").Header().Get("ETag")
	if w := do(h, "GET", "/style.css", "If-None-Match", etag); w.Header().Get("Vary") != "Accept-Encoding" {
		t.Errorf("304: %v", w.Header())
	}
	if w := do(h, "GET", "/nope"); w.Header().Get("Vary") != "Accept-Encoding" {
		t.Errorf("404: %v", w.Header())
	}
}

func TestGzipQuality(t *testing.T) {
	h := newTestRoutes(t)
	for ae, gz := range map[string]bool{
		"gzip":           true,
		"GZIP":           true,
		"br, gzip;q=0.5": true,
		"gzip;q=0":       false,
		"gzip;q=0.0":     false,
		"*":              true,
		"*;q=0":          false,
		"gzip;q=0, *":    false,
		"identity":       false,
		"deflate":        false,
		"gzip ; q=1":     true,
	} {
		w := do(h, "GET", "/style.css", "Accept-Encoding", ae)
		if got := w.Header().Get("Content-Encoding") == "gzip"; got != gz {
			t.Errorf("Accept-Encoding %q: gzip=%v want %v", ae, got, gz)
		}
	}
}

func TestETags(t *testing.T) {
	h := newTestRoutes(t)
	plain := do(h, "GET", "/style.css").Header().Get("ETag")
	zipped := do(h, "GET", "/style.css", "Accept-Encoding", "gzip").Header().Get("ETag")
	if plain == "" || zipped == "" || plain == zipped {
		t.Fatalf("plain %q gzip %q", plain, zipped)
	}
	// Every file has one.
	for p := range testSite() {
		if strings.HasPrefix(p, ".") || strings.Contains(p, "/.") || strings.HasPrefix(p, "404") || strings.HasPrefix(p, "_not-found") {
			continue
		}
		path := "/" + p
		if strings.HasSuffix(p, "index.html") {
			path = "/" + strings.TrimSuffix(p, "index.html")
		}
		if do(h, "GET", path).Header().Get("ETag") == "" {
			t.Errorf("%s: no ETag", p)
		}
	}
	for _, c := range []struct {
		inm, ae string
		want    int
	}{
		{plain, "", 304},
		{zipped, "gzip", 304},
		{plain, "gzip", 200}, // plain tag does not match the gzipped copy
		{zipped, "", 200},
		{"W/" + plain, "", 304},
		{`"nope", ` + plain, "", 304},
		{`"nope" , ` + zipped + ` ,"x"`, "gzip", 304},
		{"*", "", 304},
		{"*", "gzip", 304},
		{`"nope"`, "", 200},
	} {
		w := do(h, "GET", "/style.css", "If-None-Match", c.inm, "Accept-Encoding", c.ae)
		if w.Code != c.want {
			t.Errorf("If-None-Match %q, AE %q: %d want %d", c.inm, c.ae, w.Code, c.want)
		}
		if w.Code == 304 {
			if w.Body.Len() != 0 || w.Header().Get("ETag") == "" {
				t.Errorf("304 body/etag: %q %v", w.Body.String(), w.Header())
			}
			wantSecurity(t, w, "304")
		}
	}
}

func TestMethods(t *testing.T) {
	h := newTestRoutes(t)
	w := do(h, "HEAD", "/style.css")
	if w.Code != 200 || w.Body.Len() != 0 || w.Header().Get("Content-Length") == "" {
		t.Errorf("HEAD: %d %d %v", w.Code, w.Body.Len(), w.Header())
	}
	if w := do(h, "HEAD", "/nope"); w.Code != 404 || w.Body.Len() != 0 {
		t.Errorf("HEAD 404: %d %d", w.Code, w.Body.Len())
	}
	for _, p := range []string{"/", "/style.css", "/nope"} {
		w := do(h, "POST", p)
		if w.Code != 405 || w.Header().Get("Allow") != "GET, HEAD" {
			t.Errorf("POST %s: %d %v", p, w.Code, w.Header())
		}
		wantSecurity(t, w, "405")
	}
}

func TestSecurityHeadersOnEverything(t *testing.T) {
	h := newTestRoutes(t)
	for _, c := range []struct {
		method, path string
		code         int
	}{
		{"GET", "/", 200}, {"GET", "/software", 301}, {"GET", "/nope", 404}, {"POST", "/", 405},
		{"GET", "/api/nope", 404}, {"GET", "/api/gh", 404}, {"GET", "/.well-known/webfinger", 404},
	} {
		w := do(h, c.method, c.path)
		if w.Code != c.code {
			t.Errorf("%s %s: %d want %d", c.method, c.path, w.Code, c.code)
		}
		wantSecurity(t, w, c.method+" "+c.path)
	}
}

func TestRoutesDispatch(t *testing.T) {
	h := newTestRoutes(t)
	w := do(h, "GET", "/.well-known/webfinger?resource=acct:rob@phew.blue")
	if w.Code != 200 || w.Header().Get("Content-Type") != "application/jrd+json" {
		t.Errorf("webfinger: %d %v", w.Code, w.Header())
	}
	// The mirror answers /api/gh/...; a path it rejects is its JSON 404.
	w = do(h, "GET", "/api/gh/other-org/x")
	if w.Code != 404 || w.Header().Get("X-Cache-Status") != "BYPASS" {
		t.Errorf("mirror: %d %v", w.Code, w.Header())
	}
	// Unknown /api paths are never the HTML page.
	for _, p := range []string{"/api", "/api/", "/api/other", "/api/gh", "/api/gh/", "/api/x/y"} {
		w := do(h, "GET", p)
		if w.Code != 404 || strings.Contains(w.Header().Get("Content-Type"), "text/html") {
			t.Errorf("%s: %d %q", p, w.Code, w.Header().Get("Content-Type"))
		}
	}
}

func TestIndexHTMLServedDirectly(t *testing.T) {
	h := newTestRoutes(t)
	for _, p := range []string{"/index.html", "/software/index.html"} {
		w := do(h, "GET", p)
		if w.Code != 200 || w.Header().Get("Location") != "" {
			t.Errorf("%s: %d %q", p, w.Code, w.Header().Get("Location"))
		}
	}
	for _, p := range []string{"/nope/index.html", "/.hidden/index.html", "/software/nope/index.html"} {
		if w := do(h, "GET", p); w.Code != 404 || w.Header().Get("Location") != "" {
			t.Errorf("%s: %d %q", p, w.Code, w.Header().Get("Location"))
		}
	}
}

// rawGet sends target exactly as written, so the client cannot tidy it.
func rawGet(t *testing.T, addr, target string) *http.Response {
	t.Helper()
	c, err := net.Dial("tcp", addr)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { c.Close() })
	c.SetDeadline(time.Now().Add(10 * time.Second))
	fmt.Fprintf(c, "GET %s HTTP/1.1\r\nHost: example.test\r\nConnection: close\r\n\r\n", target)
	resp, err := http.ReadResponse(bufio.NewReader(c), nil)
	if err != nil {
		t.Fatalf("%q: %v", target, err)
	}
	io.Copy(io.Discard, resp.Body)
	resp.Body.Close()
	return resp
}

func TestNoOpenRedirect(t *testing.T) {
	srv := httptest.NewServer(newTestRoutes(t))
	defer srv.Close()
	addr := strings.TrimPrefix(srv.URL, "http://")
	for _, p := range []string{
		"//evil.com/index.html", "///evil.com/index.html", "/%2Fevil.com/index.html",
		"/%2f%2fevil.com/index.html", "//index.html", `/\evil.com/index.html`,
		"/%5Cevil.com/index.html", "/%5C%5Cevil.com", "//evil.com/software",
		"//evil.com/%2e%2e/software", "/software%0d%0aX-Bad:1", "/software?x=%0d%0aX-Bad:1",
		"//evil.com", "//evil.com/software/", "/%2e%2e/software", "/software//",
	} {
		for _, q := range []string{"", "?x=1"} {
			target := p + q
			if strings.Contains(p, "?") && q != "" {
				continue
			}
			resp := rawGet(t, addr, target)
			if loc := resp.Header.Get("Location"); loc != "" {
				ok := len(loc) >= 2 && loc[0] == '/' && loc[1] != '/' && loc[1] != '\\' && !strings.Contains(loc, "evil.com")
				if !ok {
					t.Errorf("%s: Location %q", target, loc)
				}
			}
			if resp.Header.Get("X-Bad") != "" {
				t.Errorf("%s: header injected", target)
			}
		}
	}
	// The one real redirect still works, query intact.
	resp := rawGet(t, addr, "/software?x=1")
	if resp.StatusCode != 301 || resp.Header.Get("Location") != "/software/?x=1" {
		t.Errorf("software: %d %q", resp.StatusCode, resp.Header.Get("Location"))
	}
}

func TestSafeRedirect(t *testing.T) {
	for target, want := range map[string]bool{
		"/software/": true, "/a/b/": true, "/": false,
		"": false, "//evil.com/": false, `/\evil.com/`: false, "software/": false, "evil.com": false, `/\`: false,
	} {
		if got := safeRedirect(target); got != want {
			t.Errorf("safeRedirect(%q) = %v", target, got)
		}
	}
}
