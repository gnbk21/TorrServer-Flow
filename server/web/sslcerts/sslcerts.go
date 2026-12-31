package sslcerts

import (
	"bytes"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/tls"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/pem"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"math/big"
	"net"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"time"

	"server/diagnostics"
	"server/log"
	"server/settings"
)

const (
	certFileName = "server.pem"
	keyFileName  = "server.key"
	renewBefore  = 30 * 24 * time.Hour
	maxKeptIPs   = 16
)

// EnsureCert returns usable cert and key file paths for the HTTPS server.
//
// If no paths are configured, a self-signed pair is generated, unless the user already
// placed a certificate at the default location, which is then used as is. If the
// configured pair is invalid, it is regenerated only when it is TorrServer's own
// self-signed pair; a user-supplied cert, including one copied to the default location,
// is never replaced, the error is returned instead.
// changed reports whether the returned paths differ from the input and should be saved.
func EnsureCert(certFile, keyFile string, ips []string) (cert, key string, changed bool, err error) {
	certFilesMu.Lock()
	defer certFilesMu.Unlock()
	if (certFile == "") != (keyFile == "") {
		return "", "", false, errors.New("configure both HTTPS certificate and private key paths, or leave both empty")
	}
	if certFile == "" {
		c, k := generatedPaths()
		if !ownedPair(c, k) {
			// the user placed a certificate at the default location: use it, never overwrite it
			if verr := VerifyCertKeyFiles(c, k); verr != nil {
				return "", "", false, fmt.Errorf("certificate at %q / %q is not TorrServer's and is invalid, "+
					"so it is left untouched (fix it, or delete both files to have a new one generated): %w", c, k, verr)
			}
			log.TLogln("Using existing certificate at the default location:", c)
			return c, k, true, nil
		}
		cert, key, err = makeCertKeyFiles(ips)
		return cert, key, err == nil, err
	}
	verr := VerifyCertKeyFiles(certFile, keyFile)
	if verr == nil {
		if IsGenerated(certFile, keyFile) {
			// Apply permission changes only to the canonical managed key.
			managedCert, managedKey := generatedPaths()
			if err := diagnostics.RestrictPrivateFile(managedKey); err != nil {
				return "", "", false, fmt.Errorf("protect managed private key: %w", err)
			}
			pair, err := loadPair(managedCert, managedKey)
			if err != nil {
				return "", "", false, err
			}
			if renewalReason(pair.Leaf, ips) != "" {
				c, k, err := makeCertKeyFiles(mergeIPs(pair.Leaf.IPAddresses, ips))
				return c, k, false, err
			}
		}
		return certFile, keyFile, false, nil
	}
	if !IsGenerated(certFile, keyFile) {
		err = fmt.Errorf("invalid ssl cert %q / key %q: %w", certFile, keyFile, verr)
		if c, k := generatedPaths(); samePath(certFile, c) && samePath(keyFile, k) {
			err = fmt.Errorf("%w (not a TorrServer self-signed certificate, so it is left untouched; "+
				"delete both files to have a new one generated)", err)
		}
		return "", "", false, err
	}
	log.TLogln("Self-signed certificate is invalid, regenerating:", verr)
	cert, key, err = makeCertKeyFiles(ips)
	return cert, key, err == nil && (cert != certFile || key != keyFile), err
}

// renewalReason returns why a generated leaf should be regenerated, or "" if it is fine.
func renewalReason(leaf *x509.Certificate, ips []string) string {
	if time.Until(leaf.NotAfter) < renewBefore {
		return "expires on " + leaf.NotAfter.Format(time.RFC3339)
	}
	for _, s := range ips {
		if ip := net.ParseIP(s); ip != nil && !volatileIP(ip) && !containsIP(leaf.IPAddresses, ip) {
			return "missing IP " + s
		}
	}
	for _, name := range localDNSNames() {
		if !slices.Contains(leaf.DNSNames, name) {
			return "missing hostname " + name
		}
	}
	return ""
}

func containsIP(list []net.IP, ip net.IP) bool {
	return slices.ContainsFunc(list, ip.Equal)
}

// volatileIP reports addresses that change on their own: global IPv6, where SLAAC
// privacy extensions (RFC 8981) replace the temporary address every few hours.
// Unique local (fd00::/8) IPv6 addresses are stable.
func volatileIP(ip net.IP) bool {
	return ip.To4() == nil && ip.IsGlobalUnicast() && !ip.IsPrivate()
}

// mergeIPs returns the current IPs plus up to maxKeptIPs previously covered stable ones,
// most recent first. Volatile old addresses are dropped, as they never come back.
func mergeIPs(old []net.IP, current []string) []string {
	out := slices.Clone(current)
	kept := 0
	for _, ip := range old {
		if kept == maxKeptIPs {
			break
		}
		if ip.IsLoopback() || volatileIP(ip) || slices.Contains(out, ip.String()) {
			continue
		}
		out = append(out, ip.String())
		kept++
	}
	return out
}

func localDNSNames() []string {
	names := []string{"localhost"}
	if host, err := os.Hostname(); err == nil && host != "" {
		host = strings.TrimSuffix(host, ".local")
		names = append(names, host, host+".local")
	}
	return names
}

// IsGenerated reports whether the paths point to the self-signed pair managed by TorrServer:
// the default location, holding a certificate TorrServer generated (or none yet).
// Ownership is decided by content, not by name, so a user's own certificate copied to
// the default location is never regenerated or treated as self-signed.
func IsGenerated(certFile, keyFile string) bool {
	c, k := generatedPaths()
	return samePath(certFile, c) && samePath(keyFile, k) && ownedPair(c, k)
}

// ownedPair reports whether TorrServer may (re)write the pair: the cert is a TorrServer
// self-signed one, or neither file exists yet. A lone key without a cert is kept, as it
// may be the user's. Generated pairs are written cert first, so an interrupted write
// never leaves such a lone key behind.
func ownedPair(certFile, keyFile string) bool {
	for _, path := range []string{certFile, keyFile} {
		info, err := os.Lstat(path)
		if errors.Is(err, fs.ErrNotExist) {
			continue
		}
		if err != nil || !info.Mode().IsRegular() {
			return false
		}
	}
	if _, err := os.Lstat(certFile); errors.Is(err, fs.ErrNotExist) {
		_, err := os.Lstat(keyFile)
		return errors.Is(err, fs.ErrNotExist)
	}
	return ownedCert(certFile)
}

type ownedEntry struct {
	mod   time.Time
	size  int64
	owned bool
}

var (
	ownedMu    sync.Mutex
	ownedCache = map[string]ownedEntry{}
)

// ownedCert reports whether certFile is missing or holds a TorrServer self-signed
// certificate. Results are cached by modification time and size, as it runs per request.
func ownedCert(certFile string) bool {
	st, err := os.Lstat(certFile)
	if errors.Is(err, fs.ErrNotExist) {
		return true
	}
	if err != nil {
		return false
	}
	ownedMu.Lock()
	defer ownedMu.Unlock()
	if e, ok := ownedCache[certFile]; ok && e.mod.Equal(st.ModTime()) && e.size == st.Size() {
		return e.owned
	}
	owned := isTorrServerSelfSigned(readLeaf(certFile))
	if len(ownedCache) >= 64 {
		clear(ownedCache)
	}
	ownedCache[certFile] = ownedEntry{mod: st.ModTime(), size: st.Size(), owned: owned}
	return owned
}

// ReadCertificateFile follows the configured certificate alias once (including
// ACME-managed symlinks). Confine the open to that resolved parent, reject
// non-regular objects and check the opened identity before reading any bytes.
func ReadCertificateFile(name string) ([]byte, error) {
	target, err := filepath.EvalSymlinks(name)
	if err != nil {
		return nil, err
	}
	parent, err := os.OpenRoot(filepath.Dir(target))
	if err != nil {
		return nil, err
	}
	defer parent.Close()
	leaf := filepath.Base(target)
	info, err := parent.Lstat(leaf)
	if err != nil || !info.Mode().IsRegular() || info.Size() > MaxPEMSize {
		return nil, fs.ErrInvalid
	}
	f, err := parent.Open(leaf)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	opened, err := f.Stat()
	if err != nil || !os.SameFile(info, opened) || !opened.Mode().IsRegular() {
		return nil, fs.ErrInvalid
	}
	data, err := io.ReadAll(io.LimitReader(f, MaxPEMSize+1))
	if err != nil || len(data) > MaxPEMSize {
		return nil, fs.ErrInvalid
	}
	return data, nil
}

func readLeaf(certFile string) *x509.Certificate {
	data, err := ReadCertificateFile(certFile)
	if err != nil {
		return nil
	}
	for {
		var block *pem.Block
		block, data = pem.Decode(data)
		if block == nil {
			return nil
		}
		if block.Type == "CERTIFICATE" {
			leaf, err := x509.ParseCertificate(block.Bytes)
			if err != nil {
				return nil
			}
			return leaf
		}
	}
}

// isTorrServerSelfSigned matches certificates made by generateSelfSignedCert, including
// those from older versions: issuer == subject, organization TorrServer, signed by its own key.
func isTorrServerSelfSigned(leaf *x509.Certificate) bool {
	return leaf != nil &&
		bytes.Equal(leaf.RawIssuer, leaf.RawSubject) &&
		slices.Equal(leaf.Subject.Organization, []string{"TorrServer"}) &&
		leaf.CheckSignature(leaf.SignatureAlgorithm, leaf.RawTBSCertificate, leaf.Signature) == nil
}

func generatedPaths() (string, string) {
	return filepath.Join(settings.Path, certFileName), filepath.Join(settings.Path, keyFileName)
}

func samePath(a, b string) bool {
	aa, err1 := filepath.Abs(a)
	bb, err2 := filepath.Abs(b)
	return err1 == nil && err2 == nil && filepath.Clean(aa) == filepath.Clean(bb)
}

func generateSelfSignedCert(ips []string) ([]byte, []byte, error) {
	priv, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		return nil, nil, err
	}

	notBefore := time.Now().Add(-time.Hour) // tolerate small clock skew on clients
	notAfter := notBefore.Add(365 * 24 * time.Hour)

	serialNumber, err := rand.Int(rand.Reader, new(big.Int).Lsh(big.NewInt(1), 128))
	if err != nil {
		return nil, nil, err
	}

	netIps := []net.IP{net.IPv4(127, 0, 0, 1), net.IPv6loopback}
	for _, ip := range ips {
		if parsed := net.ParseIP(ip); parsed != nil {
			netIps = append(netIps, parsed)
		}
	}

	dnsNames := []string{"localhost"}
	if host, err := os.Hostname(); err == nil && host != "" {
		host = strings.TrimSuffix(host, ".local")
		dnsNames = append(dnsNames, host, host+".local")
	}

	template := x509.Certificate{
		SerialNumber: serialNumber,
		Subject: pkix.Name{
			Organization: []string{"TorrServer"},
			CommonName:   "TorrServer",
		},
		NotBefore:             notBefore,
		NotAfter:              notAfter,
		KeyUsage:              x509.KeyUsageDigitalSignature,
		ExtKeyUsage:           []x509.ExtKeyUsage{x509.ExtKeyUsageServerAuth},
		BasicConstraintsValid: true,
		DNSNames:              dnsNames,
		IPAddresses:           netIps,
	}

	certDER, err := x509.CreateCertificate(rand.Reader, &template, &template, &priv.PublicKey, priv)
	if err != nil {
		return nil, nil, err
	}

	certPEM := pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: certDER})

	privBytes, err := x509.MarshalECPrivateKey(priv)
	if err != nil {
		return nil, nil, err
	}

	privPEM := pem.EncodeToMemory(&pem.Block{Type: "EC PRIVATE KEY", Bytes: privBytes})

	return certPEM, privPEM, nil
}

// MakeCertKeyFiles generates a self-signed cert and key in settings.Path and returns their absolute paths.
func MakeCertKeyFiles(ips []string) (string, string, error) {
	certFilesMu.Lock()
	defer certFilesMu.Unlock()
	return makeCertKeyFiles(ips)
}

var certFilesMu sync.Mutex

// RegenerateWithCommit keeps a failed settings save from changing the identity.
// The TLS loader and renewal worker cannot observe the uncommitted pair.
func RegenerateWithCommit(ips []string, commit func(string, string) error) error {
	certFilesMu.Lock()
	defer certFilesMu.Unlock()
	c, k := generatedPaths()
	if !IsGenerated(c, k) {
		return errors.New("not using the self-signed certificate")
	}
	cert, err := os.ReadFile(c)
	if err != nil {
		return err
	}
	key, err := os.ReadFile(k)
	if err != nil {
		return err
	}
	newCert, newKey, err := makeCertKeyFiles(ips)
	if err == nil {
		err = commit(newCert, newKey)
	}
	if err == nil {
		return nil
	}
	// Restore both files even when one restoration fails, retaining the loader's
	// last valid pair and reporting any filesystem failure to the caller.
	return errors.Join(err, writeFileAtomic(c, cert, 0o644), diagnostics.AtomicPrivateFile(k, key))
}

func makeCertKeyFiles(ips []string) (string, string, error) {
	certPEM, privPEM, err := generateSelfSignedCert(ips)
	if err != nil {
		return "", "", fmt.Errorf("generate certificate: %w", err)
	}
	certPath, keyPath := generatedPaths()
	if certPath, err = filepath.Abs(certPath); err != nil {
		return "", "", err
	}
	if keyPath, err = filepath.Abs(keyPath); err != nil {
		return "", "", err
	}
	if !ownedPair(certPath, keyPath) {
		return "", "", fmt.Errorf("refusing to overwrite %q / %q: not a TorrServer self-signed certificate", certPath, keyPath)
	}
	// cert first: a crash in between leaves our cert without a key, which is regenerated
	// next time, instead of a lone key that looks like the user's
	if err = writeFileAtomic(certPath, certPEM, 0o644); err != nil {
		return "", "", fmt.Errorf("write certificate: %w", err)
	}
	if err = diagnostics.AtomicPrivateFile(keyPath, privPEM); err != nil {
		return "", "", fmt.Errorf("write private key: %w", err)
	}
	log.TLogln("Self-signed certificate and private key generated successfully.")
	return certPath, keyPath, nil
}

// writeFileAtomic writes data to a temp file in the same directory and renames it into place,
// so a crash never leaves a truncated PEM behind.
func writeFileAtomic(path string, data []byte, perm os.FileMode) error {
	tmp, err := os.CreateTemp(filepath.Dir(path), "."+filepath.Base(path)+".tmp*")
	if err != nil {
		return err
	}
	tmpName := tmp.Name()
	defer os.Remove(tmpName) // no-op after successful rename

	if err = tmp.Chmod(perm); err != nil {
		tmp.Close()
		return err
	}
	if _, err = tmp.Write(data); err != nil {
		tmp.Close()
		return err
	}
	if err = tmp.Sync(); err != nil {
		tmp.Close()
		return err
	}
	if err = tmp.Close(); err != nil {
		return err
	}
	return os.Rename(tmpName, path)
}

// loadPair loads the cert and key, checks they match and the leaf is currently valid.
func loadPair(certFile, keyFile string) (*tls.Certificate, error) {
	cert, err := tls.LoadX509KeyPair(certFile, keyFile)
	if err != nil {
		return nil, err
	}
	if len(cert.Certificate) == 0 {
		return nil, errors.New("no certificate found")
	}
	if cert.Leaf == nil {
		if cert.Leaf, err = x509.ParseCertificate(cert.Certificate[0]); err != nil {
			return nil, err
		}
	}
	now := time.Now()
	if now.Before(cert.Leaf.NotBefore) {
		return nil, fmt.Errorf("certificate is not valid until %s", cert.Leaf.NotBefore.Format(time.RFC3339))
	}
	if now.After(cert.Leaf.NotAfter) {
		return nil, fmt.Errorf("certificate has expired on %s", cert.Leaf.NotAfter.Format(time.RFC3339))
	}
	return &cert, nil
}

// VerifyCertKeyFiles checks that the cert and key load, match and the leaf is currently valid.
func VerifyCertKeyFiles(certFile, keyFile string) error {
	cert, err := tls.LoadX509KeyPair(certFile, keyFile)
	if err != nil {
		return err
	}
	if len(cert.Certificate) == 0 {
		return errors.New("no certificate found")
	}
	leaf, err := x509.ParseCertificate(cert.Certificate[0])
	if err != nil {
		return err
	}
	now := time.Now()
	if now.Before(leaf.NotBefore) {
		return fmt.Errorf("certificate is not valid until %s", leaf.NotBefore.Format(time.RFC3339))
	}
	if now.After(leaf.NotAfter) {
		return fmt.Errorf("certificate has expired on %s", leaf.NotAfter.Format(time.RFC3339))
	}
	sans := append([]string{}, leaf.DNSNames...)
	for _, ip := range leaf.IPAddresses {
		sans = append(sans, ip.String())
	}
	log.TLogln("Certificate valid:", leaf.Subject.String(), "SANs:", sans, "expires:", leaf.NotAfter.Format(time.RFC3339))
	return nil
}
