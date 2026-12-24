package main

import (
	"net/http"
	"net/url"
	"regexp"
	"strings"
)

// WebFinger (RFC 7033) for OpenID Connect issuer discovery. Tailscale's
// custom OIDC sign-up resolves the issuer from the email domain through this
// endpoint, and the href must match the issuer the identity provider reports.
//
// Only acct: URIs on this domain are answered; anything else is a 404, so
// the site never claims its identity provider speaks for other addresses.
// The local part's narrow charset (no quotes, backslash or percent) also
// keeps it safe to place in the JSON below unescaped.
// Case folding is limited to "acct" and the domain: a blanket (?i) would let
// U+017F and U+212A match the s and k of the local part.
var webfingerRe = regexp.MustCompile(`^(?i:acct):([A-Za-z0-9._+-]+)@(?i:phew\.blue)$`)

// webfingerResource reads "resource" from the raw query. URL.Query() would
// turn a literal '+' into a space; here it stays, while %3A and %40 decode.
func webfingerResource(rawQuery string) (string, bool) {
	for _, pair := range strings.Split(rawQuery, "&") {
		k, v, _ := strings.Cut(pair, "=")
		if key, err := url.QueryUnescape(k); err != nil || key != "resource" {
			continue
		}
		val, err := url.PathUnescape(v)
		return val, err == nil
	}
	return "", false
}

func webfinger(w http.ResponseWriter, r *http.Request) {
	h := w.Header()
	securityHeaders(h)
	// RFC 7033 section 5 asks for CORS on every answer, errors included.
	h.Set("Access-Control-Allow-Origin", "*")
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		h.Set("Allow", "GET, HEAD")
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	resource, ok := webfingerResource(r.URL.RawQuery)
	var m []string
	if ok {
		m = webfingerRe.FindStringSubmatch(resource)
	}
	if m == nil {
		http.NotFound(w, r)
		return
	}
	body := `{"subject":"acct:` + m[1] + `@phew.blue","links":[{"rel":"http://openid.net/specs/connect/1.0/issuer","href":"https://auth.phew.blue"}]}`
	h.Set("Content-Type", "application/jrd+json")
	h.Set("Cache-Control", "public, max-age=300")
	if r.Method == http.MethodHead {
		return
	}
	w.Write([]byte(body))
}
