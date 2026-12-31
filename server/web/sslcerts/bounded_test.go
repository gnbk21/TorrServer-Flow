package sslcerts

import (
	"os"
	"path/filepath"
	"testing"
)

func TestReadCertificateFile(t *testing.T) {
	root := t.TempDir()
	if _, e := ReadCertificateFile(root); e == nil {
		t.Fatal("accepted directory")
	}
	f := filepath.Join(root, "file.pem")
	if err := os.WriteFile(f, []byte("ok"), 0600); err != nil {
		t.Fatal(err)
	}
	if b, e := ReadCertificateFile(f); e != nil || string(b) != "ok" {
		t.Fatal(e)
	}
	if e := os.Truncate(f, MaxPEMSize+1); e != nil {
		t.Fatal(e)
	}
	if _, e := ReadCertificateFile(f); e == nil {
		t.Fatal("accepted oversized file")
	}
}
