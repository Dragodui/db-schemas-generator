package middleware

import (
	"context"
	"net/http"
	"strings"

	"github.com/golang-jwt/jwt/v5"
)

type contextKey string

const UserIDKey contextKey = "userID"

func unauthorized(w http.ResponseWriter, msg string) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusUnauthorized)
	_, _ = w.Write([]byte(`{"error":"` + msg + `"}`))
}

// parseUserID extracts the user id from a "Bearer <jwt>" header value.
func parseUserID(authHeader, jwtSecret string) (int, string) {
	if authHeader == "" {
		return 0, "missing authorization header"
	}

	scheme, tokenStr, found := strings.Cut(authHeader, " ")
	tokenStr = strings.TrimSpace(tokenStr)
	if !found || !strings.EqualFold(scheme, "Bearer") || tokenStr == "" {
		return 0, "invalid authorization format"
	}

	token, err := jwt.Parse(tokenStr, func(t *jwt.Token) (any, error) {
		return []byte(jwtSecret), nil
	}, jwt.WithValidMethods([]string{jwt.SigningMethodHS256.Alg()}), jwt.WithExpirationRequired())
	if err != nil || !token.Valid {
		return 0, "invalid token"
	}

	claims, ok := token.Claims.(jwt.MapClaims)
	if !ok {
		return 0, "invalid claims"
	}

	userID, ok := claims["user_id"].(float64)
	if !ok || userID <= 0 {
		return 0, "invalid user_id in token"
	}
	return int(userID), ""
}

// JWTAuth rejects requests without a valid token.
func JWTAuth(jwtSecret string) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			userID, msg := parseUserID(r.Header.Get("Authorization"), jwtSecret)
			if msg != "" {
				unauthorized(w, msg)
				return
			}
			ctx := context.WithValue(r.Context(), UserIDKey, userID)
			next.ServeHTTP(w, r.WithContext(ctx))
		})
	}
}

// OptionalJWTAuth attaches the user id when a valid token is present and
// otherwise lets the request through anonymously.
func OptionalJWTAuth(jwtSecret string) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if userID, msg := parseUserID(r.Header.Get("Authorization"), jwtSecret); msg == "" {
				r = r.WithContext(context.WithValue(r.Context(), UserIDKey, userID))
			}
			next.ServeHTTP(w, r)
		})
	}
}

func GetUserID(ctx context.Context) (int, bool) {
	userID, ok := ctx.Value(UserIDKey).(int)
	return userID, ok
}
