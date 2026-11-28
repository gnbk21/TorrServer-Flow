package flow

import (
	"encoding/base32"
	"encoding/hex"
	"encoding/json"
	"strings"
	"testing"
)

func TestInfoHashPreservesV1AndFullV2(t *testing.T) {
	for _, text := range []string{strings.Repeat("ab", 20), strings.Repeat("cd", 32)} {
		var hash InfoHash
		if err := hash.UnmarshalText([]byte(strings.ToUpper(text))); err != nil {
			t.Fatal(err)
		}
		if hash.HexString() != text || hash.IsV2() != (len(text) == 64) {
			t.Fatal("changed identity", hash)
		}
		wire, err := json.Marshal(hash)
		if err != nil || string(wire) != `"`+text+`"` {
			t.Fatalf("schema changed: %s %v", wire, err)
		}
		var restored InfoHash
		if err = json.Unmarshal(wire, &restored); err != nil || restored != hash {
			t.Fatal("database round trip", err)
		}
		prior := hash
		if err = hash.UnmarshalText([]byte(strings.Repeat("z", len(text)))); err == nil || hash != prior {
			t.Fatal("malformed digest mutated identity")
		}
	}
	a := ParseInfoHash(strings.Repeat("11", 32))
	b := ParseInfoHash(strings.Repeat("11", 20) + strings.Repeat("22", 12))
	v1 := ParseInfoHash(strings.Repeat("11", 20))
	if a == b || a == v1 || b == v1 {
		t.Fatal("truncated or cross-algorithm registry collision")
	}
	if (InfoHash{}).HexString() != strings.Repeat("0", 40) || !(InfoHash{}).IsZero() {
		t.Fatal("legacy zero changed")
	}
}

func TestParseLookupInfoHashAndStrictValidInfoHash(t *testing.T) {
	const v1Hex = "d8a666b76d4362ec853abab2f1554939a6e1831b"
	raw, err := hex.DecodeString(v1Hex)
	if err != nil {
		t.Fatal(err)
	}
	b32Upper := base32.StdEncoding.WithPadding(base32.NoPadding).EncodeToString(raw)
	b32Lower := strings.ToLower(b32Upper)

	for _, candidate := range []string{b32Upper, b32Lower, strings.ToUpper(v1Hex), v1Hex} {
		h, err := ParseLookupInfoHash(candidate)
		if err != nil {
			t.Fatalf("ParseLookupInfoHash(%q): %v", candidate, err)
		}
		if h.HexString() != v1Hex || h.IsV2() {
			t.Fatalf("ParseLookupInfoHash(%q) = %s (v2=%v), want %s", candidate, h.HexString(), h.IsV2(), v1Hex)
		}
		norm, ok := NormalizeLookupInfoHash(candidate)
		if !ok || norm != v1Hex {
			t.Fatalf("NormalizeLookupInfoHash(%q) = (%q, %v), want (%q, true)", candidate, norm, ok, v1Hex)
		}
	}

	v2Hex := strings.Repeat("cd", 32)
	if h, err := ParseLookupInfoHash(strings.ToUpper(v2Hex)); err != nil || !h.IsV2() || h.HexString() != v2Hex {
		t.Fatalf("ParseLookupInfoHash(v2) = (%s, %v), want %s", h.HexString(), err, v2Hex)
	}

	// Strict dir/cache validation must never accept 32-char strings or Base32.
	if ValidInfoHash(b32Upper) || ValidInfoHash(b32Lower) {
		t.Fatal("ValidInfoHash must reject 32-char Base32 directory names")
	}
	if _, err := ParseLookupInfoHash("not-a-valid-base32-hash-0000000!"); err == nil {
		t.Fatal("expected malformed 32-char string to fail")
	}
	if _, err := ParseLookupInfoHash(b32Upper[:31] + "="); err == nil {
		t.Fatal("expected padded Base32 string to fail")
	}
}

func FuzzInfoHash(f *testing.F) {
	f.Add(strings.Repeat("AB", 20))
	f.Add(strings.Repeat("CD", 32))
	f.Add("invalid")
	f.Fuzz(func(t *testing.T, text string) {
		var hash InfoHash
		if err := hash.UnmarshalText([]byte(text)); err == nil {
			wire, _ := hash.MarshalText()
			var restored InfoHash
			if restored.UnmarshalText(wire) != nil || restored != hash {
				t.Fatal("unstable identity")
			}
		}
	})
}
