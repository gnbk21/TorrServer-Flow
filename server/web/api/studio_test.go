package api

import (
	"context"
	"io"
	"net/http"
	"server/version"
	"strings"
	"testing"
)

type captionTransport func(*http.Request) (*http.Response, error)

func (f captionTransport) RoundTrip(req *http.Request) (*http.Response, error) { return f(req) }
func TestStudioCaptionProviders(t *testing.T) {
	oldVersion := version.Version
	version.Version = "MatriX.152.Flow-v1.6.1-preview.1"
	defer func() { version.Version = oldVersion }()
	old := captionHTTP
	defer func() { captionHTTP = old }()
	captionHTTP = &http.Client{Transport: captionTransport(func(r *http.Request) (*http.Response, error) {
		if r.UserAgent() != "TorrServerFlow v1.6.1-preview.1" {
			t.Errorf("outdated provider client identity %q", r.UserAgent())
		}
		body := `{"subtitles":[{"n_id":"abc","release_name":"Episode 57","language":"en","hi":true}]}`
		if r.URL.Host == "api.opensubtitles.com" {
			if r.Header.Get("Api-Key") != "test" || r.URL.Query().Get("episode_number") != "57" {
				t.Error("missing episode or api key")
			}
			body = `{"data":[{"attributes":{"language":"en","hearing_impaired":true,"files":[{"file_id":7,"file_name":"Episode 57"}]}}]}`
		} else if r.URL.Host != "api.subdl.com" || r.Header.Get("Authorization") != "Bearer test" || r.URL.Query().Get("episode") != "57" {
			t.Error("invalid request")
		}
		return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(body))}, nil
	})}
	for _, provider := range []string{"subdl", "opensubtitles"} {
		rows, err := findCaptions(context.Background(), captionRequest{Provider: provider, Episode: 57, Language: "en", Title: "Example"}, "test")
		if err != nil || len(rows) != 1 || rows[0].Name != "Episode 57" || !rows[0].HI {
			t.Errorf("%s results %v err %v", provider, rows, err)
		}
	}
}
func TestShelfValidation(t *testing.T) {
	if !validShelf([]byte(`{"favorites":["a"],"sort":"recent"}`)) || validShelf([]byte(`{"queue":[{}]}`)) || validShelf([]byte(`{"favorites":false}`)) {
		t.Fatal("shelf validation failed")
	}
}

func TestCaptionSecretName(t *testing.T) {
	for provider, want := range map[string]string{
		"subdl": "subdl.secret", "opensubtitles": "opensubtitles.secret",
		"": "", "SubDL": "", "other": "", "subdl.secret": "", "subdl/extra": "",
	} {
		if got, ok := captionSecretName(provider); got != want || ok != (want != "") {
			t.Errorf("provider %q returned %q, %v", provider, got, ok)
		}
	}
}
