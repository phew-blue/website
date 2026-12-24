package main

import (
	"net/http/httptest"
	"testing"
)

const wantJRD = `{"subject":"acct:rob@phew.blue","links":[{"rel":"http://openid.net/specs/connect/1.0/issuer","href":"https://auth.phew.blue"}]}`

func wf(method, query string) *httptest.ResponseRecorder {
	r := httptest.NewRequest(method, "/.well-known/webfinger"+query, nil)
	w := httptest.NewRecorder()
	webfinger(w, r)
	return w
}

func TestWebfingerOK(t *testing.T) {
	for _, q := range []string{
		"?resource=acct:rob@phew.blue",
		"?resource=acct%3Arob%40phew.blue",
		"?resource=ACCT:rob@PHEW.BLUE",
		"?rel=x&resource=acct:rob@phew.blue",
	} {
		w := wf("GET", q)
		if w.Code != 200 || w.Body.String() != wantJRD {
			t.Errorf("%s: %d %q", q, w.Code, w.Body)
		}
		h := w.Header()
		if h.Get("Content-Type") != "application/jrd+json" ||
			h.Get("Access-Control-Allow-Origin") != "*" ||
			h.Get("Cache-Control") != "public, max-age=300" ||
			h.Get("X-Content-Type-Options") != "nosniff" ||
			h.Get("X-Frame-Options") != "DENY" ||
			h.Get("Referrer-Policy") != "strict-origin-when-cross-origin" {
			t.Errorf("%s: headers %v", q, h)
		}
	}
	w := wf("GET", "?resource=acct:rob+x@phew.blue")
	want := `{"subject":"acct:rob+x@phew.blue","links":[{"rel":"http://openid.net/specs/connect/1.0/issuer","href":"https://auth.phew.blue"}]}`
	if w.Code != 200 || w.Body.String() != want {
		t.Errorf("plus: %d %q", w.Code, w.Body)
	}
	if w := wf("HEAD", "?resource=acct:rob@phew.blue"); w.Code != 200 || w.Body.Len() != 0 {
		t.Errorf("HEAD: %d %d", w.Code, w.Body.Len())
	}
}

func TestWebfingerRejects(t *testing.T) {
	for _, q := range []string{
		"",
		"?resource=",
		"?resource=acct:rob@example.com",
		"?resource=acct:rob@evil.phew.blue",
		`?resource=acct:a"b@phew.blue`,
		"?resource=acct:a%b@phew.blue",
		"?resource=https://phew.blue/",
		"?resource=acct:@phew.blue",
		"?resource=acct:ro\u212A@phew.blue",
		"?resource=acct:\u017Fam@phew.blue",
		"?resource=acct%3Aro%E2%84%AA%40phew.blue",
	} {
		if w := wf("GET", q); w.Code != 404 {
			t.Errorf("%q: got %d, want 404", q, w.Code)
		}
	}
	if w := wf("POST", "?resource=acct:rob@phew.blue"); w.Code != 405 {
		t.Errorf("POST: %d", w.Code)
	}
}

func TestWebfingerErrorsKeepCORSAndSecurityHeaders(t *testing.T) {
	for _, w := range []*httptest.ResponseRecorder{
		wf("GET", "?resource=acct:rob@example.com"),
		wf("GET", ""),
		wf("POST", "?resource=acct:rob@phew.blue"),
	} {
		h := w.Header()
		if w.Code != 404 && w.Code != 405 {
			t.Fatalf("unexpected %d", w.Code)
		}
		if h.Get("Access-Control-Allow-Origin") != "*" ||
			h.Get("X-Content-Type-Options") != "nosniff" ||
			h.Get("X-Frame-Options") != "DENY" ||
			h.Get("Referrer-Policy") != "strict-origin-when-cross-origin" {
			t.Errorf("%d: headers %v", w.Code, h)
		}
	}
}
