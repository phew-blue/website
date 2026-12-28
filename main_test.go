package main

import (
	"context"
	"io"
	"net"
	"net/http"
	"testing"
	"time"

	"github.com/phew-blue/website/frontend"
)

func TestListenAddr(t *testing.T) {
	env := func(m map[string]string) func(string) string { return func(k string) string { return m[k] } }
	if got := listenAddr(env(nil)); got != ":8080" {
		t.Errorf("default: %q", got)
	}
	if got := listenAddr(env(map[string]string{"PORT": "9090"})); got != ":9090" {
		t.Errorf("PORT: %q", got)
	}
}

func TestMediaOnlyWhenOn(t *testing.T) {
	for value, want := range map[string]bool{"on": true, "": false, "off": false, "ON": false, "1": false, "true": false, " on": false} {
		env := map[string]string{"WEBSITE_MEDIA": value}
		if got := mediaOn(func(k string) string { return env[k] }); got != want {
			t.Errorf("WEBSITE_MEDIA=%q: %v", value, got)
		}
	}
}

func TestEmbeddedSiteBuildsRoutes(t *testing.T) {
	h, err := routes(frontend.Dist(), NewMirror("", nil), false)
	if err != nil {
		t.Fatal(err)
	}
	w := do(h, "GET", "/definitely-not-a-page")
	if w.Code != 404 {
		t.Errorf("%d", w.Code)
	}
	wantSecurity(t, w, "embedded 404")
}

func TestServeStopsOnCancel(t *testing.T) {
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	h := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { io.WriteString(w, "ok") })
	ctx, cancel := context.WithCancel(context.Background())
	done := make(chan error, 1)
	go func() { done <- serve(ctx, ln, h) }()

	resp, err := http.Get("http://" + ln.Addr().String() + "/")
	if err != nil {
		t.Fatal(err)
	}
	body, _ := io.ReadAll(resp.Body)
	resp.Body.Close()
	if string(body) != "ok" {
		t.Fatalf("body %q", body)
	}

	cancel()
	select {
	case err := <-done:
		if err != nil {
			t.Errorf("serve: %v", err)
		}
	case <-time.After(15 * time.Second): // generous bound; shutdown itself has 10 s
		t.Fatal("serve did not return after cancel")
	}
	if c, err := net.DialTimeout("tcp", ln.Addr().String(), time.Second); err == nil {
		c.Close()
		t.Error("still listening after shutdown")
	}
}

func TestServerTimeouts(t *testing.T) {
	srv := newServer(http.NotFoundHandler())
	if srv.ReadHeaderTimeout != 5*time.Second || srv.ReadTimeout != 10*time.Second ||
		srv.WriteTimeout != 2*time.Minute || srv.IdleTimeout != 120*time.Second {
		t.Errorf("timeouts: %v %v %v %v", srv.ReadHeaderTimeout, srv.ReadTimeout, srv.WriteTimeout, srv.IdleTimeout)
	}
}
