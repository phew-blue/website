package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"log"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"
)

const (
	mirrorOrg         = "phew-blue"
	mirrorMaxBody     = 2 << 20
	mirrorTTL         = 10 * time.Minute // a 200
	mirrorErrTTL      = time.Minute      // anything else
	mirrorStaleFor    = time.Hour        // how long past expiry an old 200 may stand in
	mirrorFetchBudget = 10 * time.Second
)

var mirrorRepoRe = regexp.MustCompile(`^phew-blue/[A-Za-z0-9._-]{1,64}$`)

// Mirror is a same-origin, cached, read-only view of two GitHub API
// endpoints per repository in one organisation. Visitors never contact
// GitHub, and GitHub sees at most one request per repository per TTL.
type Mirror struct {
	Base   string // GitHub API root, no trailing slash
	Client *http.Client
	Now    func() time.Time
	Logf   func(format string, args ...any) // one line per failed fetch; log.Printf if nil

	token string

	mu      sync.Mutex
	allowed map[string]bool         // upstream paths the mirror will ask for; fixed at start
	entries map[string]*mirrorEntry // so never more than two per listed repo
	bg      sync.WaitGroup
}

type mirrorEntry struct {
	path string // upstream path, without the query

	// Latest upstream result. status is 0 until the first fetch finishes.
	status  int
	body    []byte
	expires time.Time

	// Last 200 body, kept to cover for upstream failures.
	good        []byte
	goodExpires time.Time

	done chan struct{} // non-nil while a fetch is running; closed when it ends
}

// NewMirror returns a Mirror for api.github.com that answers only for the
// given repositories (each "phew-blue/name"), exactly as written. An empty
// token means anonymous requests.
func NewMirror(token string, repos []string) *Mirror {
	allowed := map[string]bool{}
	for _, r := range repos {
		allowed["/repos/"+r] = true
		allowed["/repos/"+r+"/releases"] = true
	}
	return &Mirror{
		allowed: allowed,
		Base:    "https://api.github.com",
		Client:  &http.Client{},
		Now:     time.Now,
		token:   token,
		entries: map[string]*mirrorEntry{},
	}
}

func securityHeaders(h http.Header) {
	h.Set("X-Content-Type-Options", "nosniff")
	h.Set("X-Frame-Options", "DENY")
	h.Set("Referrer-Policy", "strict-origin-when-cross-origin")
}

// mirrorPath maps a request path to an upstream path, or "" if the site does
// not list that repository. The match is exact, with nothing normalised.
func (m *Mirror) mirrorPath(p string) string {
	const prefix = "/api/gh/"
	if !strings.HasPrefix(p, prefix) {
		return ""
	}
	if up := "/repos/" + p[len(prefix):]; m.allowed[up] {
		return up
	}
	return ""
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
	path := m.mirrorPath(r.URL.Path)
	if path == "" {
		h.Set("X-Cache-Status", "BYPASS")
		m.write(w, r, http.StatusNotFound, []byte(`{"message":"not found"}`))
		return
	}

	status, body, cache, ok := m.lookup(r.Context(), path)
	if !ok {
		return // the visitor left; the fetch carries on and fills the cache
	}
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
// X-Cache-Status to say it with. ok is false if ctx ended while waiting for
// a fetch; the fetch carries on regardless.
func (m *Mirror) lookup(ctx context.Context, path string) (status int, body []byte, cache string, ok bool) {
	now := m.Now()

	m.mu.Lock()
	e := m.entries[path]
	if e == nil {
		e = &mirrorEntry{path: path}
		m.entries[path] = e
	}
	haveGood := e.usable(now)

	if e.status != 0 && now.Before(e.expires) {
		defer m.mu.Unlock()
		if e.status == http.StatusOK {
			return e.status, e.body, "HIT", true
		}
		if haveGood {
			return http.StatusOK, e.good, "STALE", true
		}
		return e.status, e.body, "HIT", true
	}

	if haveGood {
		// Expired, but an old body can answer now while one fetch refreshes it.
		m.startFetch(e)
		defer m.mu.Unlock()
		return http.StatusOK, e.good, "STALE", true
	}

	// Nothing usable: wait for the (single) fetch, unless the visitor leaves.
	done := m.startFetch(e)
	m.mu.Unlock()
	select {
	case <-done:
	case <-ctx.Done():
		return 0, nil, "", false
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	return e.status, e.body, "MISS", true
}

// usable reports whether the entry holds an old 200 that may still stand in
// for a failed refresh.
func (e *mirrorEntry) usable(now time.Time) bool {
	return e.good != nil && now.Before(e.goodExpires.Add(mirrorStaleFor))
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
	res := m.upstream(ctx, e.path)

	// A 404 is a normal answer for a repo that is gone, so it is not logged.
	if res.status != http.StatusOK && res.status != http.StatusNotFound {
		logf := m.Logf
		if logf == nil {
			logf = log.Printf
		}
		logf("ghmirror: fetch %s failed: %s", e.path, res.reason)
	}

	m.mu.Lock()
	defer m.mu.Unlock()
	now := m.Now()
	e.status, e.body = res.status, res.body
	switch {
	case res.status == http.StatusOK:
		e.expires = now.Add(mirrorTTL)
		e.good, e.goodExpires = res.body, e.expires
	case res.keepOld:
		e.expires = now.Add(mirrorErrTTL)
	default:
		// GitHub answered that the thing is not there (or not for us); an
		// old copy would be a lie.
		e.expires = now.Add(mirrorErrTTL)
		e.good = nil
	}
	close(e.done)
	e.done = nil
}

var badGateway = []byte(`{"message":"bad gateway"}`)

type upstreamResult struct {
	status  int
	body    []byte
	keepOld bool   // failure of GitHub or the path to it, so an old 200 still stands
	reason  string // for the log; never contains request headers
}

func gatewayFailure(reason string) upstreamResult {
	return upstreamResult{http.StatusBadGateway, badGateway, true, reason}
}

// upstream asks GitHub. Anything that is not a 200 comes back as an error:
// GitHub's own status and body for a 4xx or 5xx, and a 502 for a network
// error, an oversized or truncated body, or a redirect. An old copy stands
// over everything except a 4xx other than 401, 403 and 429.
func (m *Mirror) upstream(ctx context.Context, path string) upstreamResult {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, m.Base+path+"?per_page=5", nil)
	if err != nil {
		return gatewayFailure(err.Error())
	}
	req.Header.Set("Accept", "application/vnd.github+json")
	req.Header.Set("User-Agent", "phew.blue-website")
	if m.token != "" {
		req.Header.Set("Authorization", "Bearer "+m.token)
	}
	// Never follow a redirect, whatever client the caller supplied: GitHub
	// does not redirect these endpoints, and following one would carry the
	// token to wherever it points. A 3xx is treated as a failed upstream.
	client := *m.Client
	client.CheckRedirect = func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }
	resp, err := client.Do(req)
	if err != nil {
		return gatewayFailure(err.Error())
	}
	defer resp.Body.Close()
	body, err := io.ReadAll(io.LimitReader(resp.Body, mirrorMaxBody+1))
	if err != nil {
		return gatewayFailure("reading body: " + err.Error())
	}
	if len(body) > mirrorMaxBody {
		return gatewayFailure("body over " + strconv.Itoa(mirrorMaxBody) + " bytes")
	}
	code := resp.StatusCode
	reason := "status " + strconv.Itoa(code)
	switch {
	case code == http.StatusOK:
		return upstreamResult{http.StatusOK, body, false, ""}
	case code == http.StatusUnauthorized || code == http.StatusForbidden || code == http.StatusTooManyRequests || (code >= 500 && code < 600):
		return upstreamResult{code, body, true, reason}
	case code >= 400 && code < 500:
		return upstreamResult{code, body, false, reason}
	}
	return gatewayFailure(reason)
}

// wait blocks until background fetches finish. For tests.
func (m *Mirror) wait() { m.bg.Wait() }

// size reports the number of cached entries. For tests.
func (m *Mirror) size() int {
	m.mu.Lock()
	defer m.mu.Unlock()
	return len(m.entries)
}

// loadRepos reads the list of repositories the site names from repos.json in
// the embedded files: a JSON array of "phew-blue/name". A missing file is an
// empty list, and so is [], so a bare build still starts; a malformed one is an error.
func loadRepos(files fs.FS) ([]string, error) {
	data, err := fs.ReadFile(files, "repos.json")
	if errors.Is(err, fs.ErrNotExist) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	var repos []string
	if err := json.Unmarshal(data, &repos); err != nil {
		return nil, fmt.Errorf("repos.json: %w", err)
	}
	if repos == nil { // the JSON was null
		return nil, errors.New("repos.json: null, want an array")
	}
	for _, r := range repos {
		if !mirrorRepoRe.MatchString(r) || r == mirrorOrg+"/." || r == mirrorOrg+"/.." {
			return nil, fmt.Errorf("repos.json: %q is not a repo under %s/", r, mirrorOrg)
		}
	}
	return repos, nil
}
