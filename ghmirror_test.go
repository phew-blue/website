package main

import (
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"
)

// fakeUpstream stands in for the GitHub API.
type fakeUpstream struct {
	srv     *httptest.Server
	mu      sync.Mutex
	calls   int
	uris    []string
	hdr     http.Header
	status  int
	body    string
	hold    chan struct{}
	entered chan struct{}
}

func newUpstream(t *testing.T) *fakeUpstream {
	t.Helper()
	u := &fakeUpstream{status: 200, body: `{"v":"old"}`, entered: make(chan struct{}, 200)}
	u.srv = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		u.mu.Lock()
		u.calls++
		u.uris = append(u.uris, r.URL.RequestURI())
		u.hdr = r.Header.Clone()
		status, body, hold := u.status, u.body, u.hold
		u.mu.Unlock()
		if hold != nil {
			u.entered <- struct{}{}
			<-hold
		}
		w.Header().Set("Set-Cookie", "gh=1")
		w.Header().Set("Vary", "Authorization, Cookie")
		w.Header().Set("Cache-Control", "private, max-age=60")
		w.WriteHeader(status)
		io.WriteString(w, body)
	}))
	t.Cleanup(u.srv.Close)
	return u
}

func (u *fakeUpstream) set(status int, body string) {
	u.mu.Lock()
	u.status, u.body = status, body
	u.mu.Unlock()
}

func (u *fakeUpstream) setHold(h chan struct{}) {
	u.mu.Lock()
	u.hold = h
	u.mu.Unlock()
}

func (u *fakeUpstream) count() int {
	u.mu.Lock()
	defer u.mu.Unlock()
	return u.calls
}

type fakeClock struct {
	mu sync.Mutex
	t  time.Time
}

func (c *fakeClock) now() time.Time {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.t
}

func (c *fakeClock) advance(d time.Duration) {
	c.mu.Lock()
	c.t = c.t.Add(d)
	c.mu.Unlock()
}

func newTestMirror(t *testing.T, token string) (*Mirror, *fakeUpstream, *fakeClock) {
	t.Helper()
	u := newUpstream(t)
	clk := &fakeClock{t: time.Date(2026, 1, 1, 12, 0, 0, 0, time.UTC)}
	m := NewMirror(token)
	m.Base = u.srv.URL
	m.Client = u.srv.Client()
	m.Now = clk.now
	return m, u, clk
}

func get(m http.Handler, method, path string, hdr ...string) *httptest.ResponseRecorder {
	r := httptest.NewRequest(method, path, nil)
	for i := 0; i+1 < len(hdr); i += 2 {
		r.Header.Set(hdr[i], hdr[i+1])
	}
	w := httptest.NewRecorder()
	m.ServeHTTP(w, r)
	return w
}

func TestMirrorPaths(t *testing.T) {
	m, u, _ := newTestMirror(t, "")
	get(m, "GET", "/api/gh/phew-blue/scan?per_page=100&x=1")
	get(m, "GET", "/api/gh/phew-blue/scan/releases?per_page=100")
	if len(u.uris) != 2 ||
		u.uris[0] != "/repos/phew-blue/scan?per_page=5" ||
		u.uris[1] != "/repos/phew-blue/scan/releases?per_page=5" {
		t.Fatalf("upstream got %v", u.uris)
	}
	for _, p := range []string{
		"/api/gh/other/scan",
		"/api/gh/phew-blue/scan/issues",
		"/api/gh/phew-blue/" + strings.Repeat("a", 65),
		"/api/gh/phew-blue/..",
		"/api/gh/phew-blue/.",
		"/api/gh/phew-blue/",
		"/api/gh/phew-blue",
		"/api/gh/phew-blue/scan/releases/x",
		"/api/gh/phew-blue/sc%2Fan",
	} {
		if w := get(m, "GET", p); w.Code != 404 {
			t.Errorf("%s: got %d, want 404", p, w.Code)
		}
	}
	if u.count() != 2 {
		t.Fatalf("rejected paths reached upstream: %d calls", u.count())
	}
}

func TestMirrorMethods(t *testing.T) {
	m, _, _ := newTestMirror(t, "")
	if w := get(m, "POST", "/api/gh/phew-blue/scan"); w.Code != 405 {
		t.Fatalf("POST: %d", w.Code)
	}
	w := get(m, "HEAD", "/api/gh/phew-blue/scan")
	if w.Code != 200 || w.Body.Len() != 0 {
		t.Fatalf("HEAD: %d, %d body bytes", w.Code, w.Body.Len())
	}
}

func TestMirrorHeaders(t *testing.T) {
	m, u, _ := newTestMirror(t, "T")
	w := get(m, "GET", "/api/gh/phew-blue/scan",
		"Authorization", "Bearer evil", "Cookie", "a=b", "If-None-Match", `"x"`)
	if u.hdr.Get("Accept") != "application/vnd.github+json" ||
		u.hdr.Get("User-Agent") != "phew.blue-website" ||
		u.hdr.Get("Authorization") != "Bearer T" ||
		u.hdr.Get("Cookie") != "" || u.hdr.Get("If-None-Match") != "" {
		t.Fatalf("upstream headers: %v", u.hdr)
	}
	checkCommon := func(w *httptest.ResponseRecorder) {
		h := w.Header()
		if h.Get("Content-Type") != "application/json; charset=utf-8" ||
			h.Get("X-Cache-Status") == "" ||
			h.Get("X-Content-Type-Options") != "nosniff" ||
			h.Get("X-Frame-Options") != "DENY" ||
			h.Get("Referrer-Policy") != "strict-origin-when-cross-origin" ||
			h.Get("Set-Cookie") != "" || h.Get("Vary") != "" {
			t.Errorf("headers: %v", h)
		}
	}
	checkCommon(w)
	if w.Header().Get("Cache-Control") != "public, max-age=600" {
		t.Errorf("200 cache-control: %q", w.Header().Get("Cache-Control"))
	}
	u.set(404, `{"message":"Not Found"}`)
	w = get(m, "GET", "/api/gh/phew-blue/missing")
	checkCommon(w)
	if w.Code != 404 || w.Header().Get("Cache-Control") != "no-store" {
		t.Errorf("error reply: %d %q", w.Code, w.Header().Get("Cache-Control"))
	}

	m2, u2, _ := newTestMirror(t, "")
	get(m2, "GET", "/api/gh/phew-blue/scan")
	if _, ok := u2.hdr["Authorization"]; ok {
		t.Errorf("Authorization sent without a token: %v", u2.hdr)
	}
}

func TestMirrorCache(t *testing.T) {
	const path = "/api/gh/phew-blue/scan"
	m, u, clk := newTestMirror(t, "")

	get(m, "GET", path)
	clk.advance(9 * time.Minute)
	if w := get(m, "GET", path); w.Header().Get("X-Cache-Status") != "HIT" || u.count() != 1 {
		t.Fatalf("expected a hit within 10 min, calls=%d", u.count())
	}
	clk.advance(2 * time.Minute) // 11 min: expired, old body served, refresh in background
	u.set(200, `{"v":"new"}`)
	w := get(m, "GET", path)
	m.wait()
	if w.Body.String() != `{"v":"old"}` || u.count() != 2 {
		t.Fatalf("stale: body=%q calls=%d", w.Body, u.count())
	}
	if w := get(m, "GET", path); w.Body.String() != `{"v":"new"}` {
		t.Fatalf("after refresh: %q", w.Body)
	}

	// Errors are held for a minute only, and the old 200 is served over them.
	for _, tc := range []struct {
		name   string
		status int
	}{{"403", 403}, {"429", 429}, {"500", 500}, {"503", 503}} {
		t.Run("stale-over-"+tc.name, func(t *testing.T) {
			m, u, clk := newTestMirror(t, "")
			get(m, "GET", path)
			clk.advance(11 * time.Minute)
			u.set(tc.status, `{"message":"no"}`)
			get(m, "GET", path)
			m.wait()
			calls := u.count()
			w := get(m, "GET", path)
			if w.Code != 200 || w.Body.String() != `{"v":"old"}` {
				t.Fatalf("got %d %q", w.Code, w.Body)
			}
			if u.count() != calls {
				t.Fatalf("error not held for a minute")
			}
			clk.advance(61 * time.Second)
			get(m, "GET", path)
			m.wait()
			if u.count() != calls+1 {
				t.Fatalf("error held longer than a minute")
			}
			// Up to 1h after expiry (10 min) the old body is still served.
			clk.advance(48 * time.Minute) // 11m+61s+48m ~ 59m after expiry... stays under 1h
			if w := get(m, "GET", path); w.Code != 200 || w.Body.String() != `{"v":"old"}` {
				t.Fatalf("within the hour: %d %q", w.Code, w.Body)
			}
			m.wait()
			clk.advance(10 * time.Minute) // now past 1h after expiry
			w = get(m, "GET", path)
			if w.Code != tc.status {
				t.Fatalf("past the hour: got %d, want %d", w.Code, tc.status)
			}
		})
	}

	t.Run("stale-over-transport-error", func(t *testing.T) {
		m, _, clk := newTestMirror(t, "")
		get(m, "GET", path)
		m.Client = &http.Client{Transport: roundTripFunc(func(*http.Request) (*http.Response, error) {
			return nil, errors.New("timeout")
		})}
		clk.advance(11 * time.Minute)
		get(m, "GET", path)
		m.wait()
		if w := get(m, "GET", path); w.Code != 200 || w.Body.String() != `{"v":"old"}` {
			t.Fatalf("got %d %q", w.Code, w.Body)
		}
	})

	t.Run("errors-without-old-body", func(t *testing.T) {
		for _, st := range []int{403, 404, 429, 500} {
			m, u, clk := newTestMirror(t, "")
			u.set(st, `{"message":"no"}`)
			if w := get(m, "GET", path); w.Code != st {
				t.Fatalf("got %d, want %d", w.Code, st)
			}
			get(m, "GET", path)
			if u.count() != 1 {
				t.Fatalf("%d not cached", st)
			}
			clk.advance(61 * time.Second)
			get(m, "GET", path)
			if u.count() != 2 {
				t.Fatalf("%d cached too long", st)
			}
		}
		m, _, _ := newTestMirror(t, "")
		m.Client = &http.Client{Transport: roundTripFunc(func(*http.Request) (*http.Response, error) {
			return nil, errors.New("down")
		})}
		if w := get(m, "GET", path); w.Code != 502 {
			t.Fatalf("transport error: %d", w.Code)
		}
	})
}

type roundTripFunc func(*http.Request) (*http.Response, error)

func (f roundTripFunc) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

func TestMirrorOneRefresh(t *testing.T) {
	const path = "/api/gh/phew-blue/scan"
	const n = 50

	t.Run("expired", func(t *testing.T) {
		m, u, clk := newTestMirror(t, "")
		get(m, "GET", path)
		clk.advance(11 * time.Minute)
		u.set(200, `{"v":"new"}`)
		hold := make(chan struct{})
		u.setHold(hold)

		bodies := make([]string, n)
		var wg sync.WaitGroup
		for i := range bodies {
			wg.Add(1)
			go func() {
				defer wg.Done()
				bodies[i] = get(m, "GET", path).Body.String()
			}()
		}
		wg.Wait() // every request answered while the upstream is still held
		for i, b := range bodies {
			if b != `{"v":"old"}` {
				t.Fatalf("request %d got %q", i, b)
			}
		}
		<-u.entered
		close(hold)
		m.wait()
		if u.count() != 2 {
			t.Fatalf("upstream calls: %d, want 2", u.count())
		}
	})

	t.Run("empty", func(t *testing.T) {
		m, u, _ := newTestMirror(t, "")
		hold := make(chan struct{})
		u.setHold(hold)
		bodies := make([]string, n)
		var wg sync.WaitGroup
		for i := range bodies {
			wg.Add(1)
			go func() {
				defer wg.Done()
				bodies[i] = get(m, "GET", path).Body.String()
			}()
		}
		<-u.entered
		close(hold)
		wg.Wait()
		if u.count() != 1 {
			t.Fatalf("upstream calls: %d, want 1", u.count())
		}
		for i, b := range bodies {
			if b != `{"v":"old"}` {
				t.Fatalf("request %d got %q", i, b)
			}
		}
	})
}

func TestMirrorBounds(t *testing.T) {
	m, u, _ := newTestMirror(t, "")
	repo := func(i int) string { return "/api/gh/phew-blue/r" + strconv.Itoa(i) }
	for i := 0; i < 64; i++ {
		get(m, "GET", repo(i))
	}
	get(m, "GET", repo(0)) // use r0 again, so r1 is now the oldest
	get(m, "GET", repo(64))
	if u.count() != 65 {
		t.Fatalf("calls: %d", u.count())
	}
	get(m, "GET", repo(0))
	if u.count() != 65 {
		t.Fatalf("r0 should still be cached")
	}
	get(m, "GET", repo(1))
	if u.count() != 66 {
		t.Fatalf("r1 should have been dropped")
	}
	if n := m.size(); n != 64 {
		t.Fatalf("size %d", n)
	}

	u.set(200, strings.Repeat("x", 2<<20+1))
	if w := get(m, "GET", "/api/gh/phew-blue/big"); w.Code != 502 {
		t.Fatalf("oversize body: %d", w.Code)
	}
}
