package security

import (
	"crypto/rand"
	"encoding/hex"
)

// RandomToken returns a hex-encoded random token of n bytes.
func RandomToken(n int) string {
	b := make([]byte, n)
	if _, err := rand.Read(b); err != nil {
		panic("crypto/rand failed: " + err.Error())
	}
	return hex.EncodeToString(b)
}

func GenerateVerifyToken() string {
	return RandomToken(32)
}
