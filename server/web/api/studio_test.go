package api

import (
	"archive/zip"
	"bytes"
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
func TestCaptionSeasonArchive(t *testing.T) {
	var buf bytes.Buffer
	z := zip.NewWriter(&buf)
	for _, name := range []string{"Show S15E321.srt", "Show S15E322.srt"} {
		w, err := z.Create(name)
		if err != nil {
			t.Fatal(err)
		}
		if _, err = io.WriteString(w, "track "+name); err != nil {
			t.Fatal(err)
		}
	}
	if err := z.Close(); err != nil {
		t.Fatal(err)
	}
	old := captionHTTP
	defer func() { captionHTTP = old }()
	captionHTTP = &http.Client{Transport: captionTransport(func(r *http.Request) (*http.Response, error) {
		if r.URL.Host != "api.subdl.com" || r.Header.Get("Authorization") != "Bearer test" {
			t.Fatal("unexpected provider")
		}
		if r.URL.Path == "/api/v2/subtitles/search" {
			const data = `{"subtitles":[{"n_id":"pack","release_name":"Show Season 15","language":"EN","unpack_files":[{"name":"Show S15E321.srt"},{"name":"Show S15E322.srt","url":"https://invalid.test/"}]},{"n_id":"dub","release_name":"Show English Dub","language":"EN","unpack_files":[{"name":"Show S15E322.ass"}]}]}`
			return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(data))}, nil
		}
		if r.URL.RequestURI() != "/api/v2/subtitles/pack/download?format=zip" {
			t.Fatal("wrong archive")
		}
		return &http.Response{StatusCode: 200, Body: io.NopCloser(bytes.NewReader(buf.Bytes()))}, nil
	})}
	ctx := context.Background()
	q := captionRequest{Provider: "subdl", Title: "Show", Language: "en", Season: 15, Episode: 2}
	rows, err := findCaptions(ctx, q, "test")
	if err != nil || len(rows) != 3 || rows[0].ID == rows[1].ID || rows[2].Release != "Show English Dub" || rows[2].Name != "Show S15E322.ass" {
		t.Fatal(rows, err)
	}
	q.ID = rows[1].ID
	got, err := downloadCaption(ctx, q, "test")
	if err != nil || string(got) != "track Show S15E322.srt" {
		t.Fatal(string(got), err)
	}
	if _, err := readCaptionMember(buf.Bytes(), captionMemberID("missing.srt")); err == nil {
		t.Fatal("selected unrelated file")
	}
	for _, id := range []string{"zip:../pack:" + captionMemberID(rows[0].Name), "zip:pack:bad"} {
		q.ID = id
		if _, err := downloadCaption(ctx, q, "test"); err == nil {
			t.Fatal("invalid identifier")
		}
	}
}
func TestShelfValidation(t *testing.T) {
	if !validShelf([]byte(`{"autoCaptionLanguage":"ru","autoCaptionSource":"subdl"}`)) ||
		validShelf([]byte(`{"autoCaptionSource":"unrecognized"}`)) || validShelf([]byte(`{"autoCaptionLanguage":"oversize"}`)) {
		t.Fatal("invalid automatic caption preferences")
	}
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
