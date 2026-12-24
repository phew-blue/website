package main

import (
	"container/list"
	"context"
	"io"
	"net/http"
	"regexp"
	"strconv"
	"sync"
	"time"
)

const (
	mirrorOrg         = "phew-blue"
	mirrorMaxEntries  = 64
	mirrorMaxBody     = 2 << 20
	mirrorTTL         = 10 * time.Minute // a 200
	mirrorErrTTL      = time.Minute      // anything else
	mirrorStaleFor    = time.Hour        // how long past expiry an old 200 may stand in
	mirrorFetchBudget = 10 * time.Second
)

var mirrorRepoRe = regexp.MustCompile(`^[A-Za-z0-9._-]{1,64}$`)

// Mirror is a same-origin, cached, read-only view of two GitHub API
// endpoints per repository in one organisation. Visitors never contact
// GitHub, and GitHub sees at most one request per repository per TTL.
type Mirror struct {
	Base   string // GitHub API root, no trailing slash
	Client *http.Client
	Now    func() time.Time

	token string

	mu      sync.Mutex
	entries map[string]*mirrorEntry
	lru     *list.List // front is the most recently used
	bg      sync.WaitGroup
}

type mirrorEntry struct {
	key  string
	path string // upstream path, without the query
	elem *list.Element

	// Latest upstream result. status is 0 until the first fetch finishes.
	status  int
	body    []byte
	expires time.Time

	// Last 200 body, kept to cover for upstream failures.
	good        []byte
	goodExpires time.Time

	done chan struct{} // non-nil while a fetch is running; closed when it ends
}

// NewMirror returns a Mirror for api.github.com. An empty token means
// anonymous requests.
func NewMirror(token string) *Mirror {
	return &Mirror{
		Base:    "https://api.github.com",
		Client:  &http.Client{},
		Now:     time.Now,
		token:   token,
		entries: map[string]*mirrorEntry{},
		lru:     list.New(),
	}
}

func securityHeaders(h http.Header) {
	h.Set("X-Content-Type-Options", "nosniff")
	h.Set("X-Frame-Options", "DENY")
	h.Set("Referrer-Policy", "strict-origin-when-cross-origin")
}

// mirrorPath maps a request path to an upstream path, or "" if it is not
// one of the two allowed shapes.
func mirrorPath(p string) string {
	const prefix = "/api/gh/" + mirrorOrg + "/"
	if len(p) <= len(prefix) || p[:len(prefix)] != prefix {
		return ""
	}
	rest := p[len(prefix):]
	releases := false
	if n := len(rest); n > len("/releases") && rest[n-len("/releases"):] == "/releases" {
		releases = true
		rest = rest[:n-len("/releases")]
	}
	if rest == "." || rest == ".." || !mirrorRepoRe.MatchString(rest) {
		return ""
	}
	up := "/repos/" + mirrorOrg + "/" + rest
	if releases {
		up += "/releases"
	}
	return up
}

func (m *Mirror) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	h := w.Header()
	securityHeaders(h)
	h.Set("Content-Type", "application/json; charset=utf-8")
	h.Set("Cache-Control", "no-store")

	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		h.Set("Allow", "GET, HEAD")
		h.Set("X-Cache-Status", "BYPASS")
		m.write(w, r, http.StatusMethodNotAllowed, []byte(`{"message":"method not allowed"}`))
		return
	}
	path := mirrorPath(r.URL.Path)
	if path == "" {
		h.Set("X-Cache-Status", "BYPASS")
		m.write(w, r, http.StatusNotFound, []byte(`{"message":"not found"}`))
		return
	}

	status, body, cache := m.lookup(path)
	h.Set("X-Cache-Status", cache)
	if status == http.StatusOK {
		h.Set("Cache-Control", "public, max-age=600")
	}
	m.write(w, r, status, body)
}

func (m *Mirror) write(w http.ResponseWriter, r *http.Request, status int, body []byte) {
	w.Header().Set("Content-Length", strconv.Itoa(len(body)))
	w.WriteHeader(status)
	if r.Method != http.MethodHead {
		w.Write(body)
	}
}

// lookup returns what to answer for an upstream path, and the
// X-Cache-Status to say it with.
func (m *Mirror) lookup(path string) (int, []byte, string) {
	now := m.Now()

	m.mu.Lock()
	e := m.entries[path]
	if e == nil {
		e = &mirrorEntry{key: path, path: path}
		e.elem = m.lru.PushFront(e)
		m.entries[path] = e
		for m.lru.Len() > mirrorMaxEntries {
			old := m.lru.Remove(m.lru.Back()).(*mirrorEntry)
			delete(m.entries, old.key)
		}
	} else {
		m.lru.MoveToFront(e.elem)
	}
	haveGood := e.good != nil && now.Before(e.goodExpires.Add(mirrorStaleFor))

	if e.status != 0 && now.Before(e.expires) {
		defer m.mu.Unlock()
		if e.status == http.StatusOK {
			return e.status, e.body, "HIT"
		}
		if haveGood {
			return http.StatusOK, e.good, "STALE"
		}
		return e.status, e.body, "HIT"
	}

	if haveGood {
		// Expired, but an old body can answer now while one fetch refreshes it.
		m.startFetch(e)
		defer m.mu.Unlock()
		return http.StatusOK, e.good, "STALE"
	}

	// Nothing usable: wait for the (single) fetch.
	done := m.startFetch(e)
	m.mu.Unlock()
	<-done
	m.mu.Lock()
	defer m.mu.Unlock()
	return e.status, e.body, "MISS"
}

// startFetch begins a fetch unless one is running, and returns the channel
// that closes when the running fetch ends. Call with m.mu held.
func (m *Mirror) startFetch(e *mirrorEntry) chan struct{} {
	if e.done == nil {
		e.done = make(chan struct{})
		m.bg.Add(1)
		go m.fetch(e)
	}
	return e.done
}

// fetch runs on its own context so a visitor leaving cannot cancel it.
func (m *Mirror) fetch(e *mirrorEntry) {
	defer m.bg.Done()
	ctx, cancel := context.WithTimeout(context.Background(), mirrorFetchBudget)
	defer cancel()
	status, body := m.upstream(ctx, e.path)

	m.mu.Lock()
	defer m.mu.Unlock()
	now := m.Now()
	e.status, e.body = status, body
	if status == http.StatusOK {
		e.expires = now.Add(mirrorTTL)
		e.good, e.goodExpires = body, e.expires
	} else {
		e.expires = now.Add(mirrorErrTTL)
	}
	close(e.done)
	e.done = nil
}

var badGateway = []byte(`{"message":"bad gateway"}`)

// upstream asks GitHub. Everything that is not a usable 200 comes back as
// an error status, with GitHub's own status and body where it gave a 4xx or
// 5xx, and a 502 otherwise.
func (m *Mirror) upstream(ctx context.Context, path string) (int, []byte) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, m.Base+path+"?per_page=5", nil)
	if err != nil {
		return http.StatusBadGateway, badGateway
	}
	req.Header.Set("Accept", "application/vnd.github+json")
	req.Header.Set("User-Agent", "phew.blue-website")
	if m.token != "" {
		req.Header.Set("Authorization", "Bearer "+m.token)
	}
	resp, err := m.Client.Do(req)
	if err != nil {
		return http.StatusBadGateway, badGateway
	}
	defer resp.Body.Close()
	body, err := io.ReadAll(io.LimitReader(resp.Body, mirrorMaxBody+1))
	if err != nil || len(body) > mirrorMaxBody {
		return http.StatusBadGateway, badGateway
	}
	switch {
	case resp.StatusCode == http.StatusOK:
		return http.StatusOK, body
	case resp.StatusCode >= 400 && resp.StatusCode < 600:
		return resp.StatusCode, body
	}
	return http.StatusBadGateway, badGateway
}

// wait blocks until background fetches finish. For tests.
func (m *Mirror) wait() { m.bg.Wait() }

// size reports the number of cached entries. For tests.
func (m *Mirror) size() int {
	m.mu.Lock()
	defer m.mu.Unlock()
	return len(m.entries)
}
