package service

import (
	"errors"
	"fmt"
	"html"
	"net/mail"
	"net/url"
	"strings"
	"time"

	"github.com/Dragodui/db-schemas-generator/internal/model"
	"github.com/Dragodui/db-schemas-generator/internal/pkg/security"
	"github.com/Dragodui/db-schemas-generator/internal/repository"
	"golang.org/x/crypto/bcrypt"
)

const (
	minPasswordLen = 6
	maxPasswordLen = 72 // bcrypt limit
	verifyTokenTTL = 24 * time.Hour
)

// ValidationError is a client error with a message safe to show to users.
type ValidationError struct{ Msg string }

func (e *ValidationError) Error() string { return e.Msg }

var (
	ErrEmailTaken         = errors.New("email already registered")
	ErrInvalidCredentials = errors.New("invalid credentials")
	ErrEmailNotVerified   = errors.New("verify your email first")
	ErrAlreadyVerified    = errors.New("email already verified")
	ErrInvalidToken       = errors.New("invalid or expired token")
)

type AuthService struct {
	mailer              Mailer
	repo                repository.UserRepository
	requireVerification bool
}

// NewAuthService creates the auth service. When requireVerification is false
// (no SMTP configured) new accounts are marked verified immediately.
func NewAuthService(repo repository.UserRepository, mailer Mailer, requireVerification bool) AuthService {
	return AuthService{
		mailer:              mailer,
		repo:                repo,
		requireVerification: requireVerification,
	}
}

func NormalizeEmail(email string) string {
	return strings.ToLower(strings.TrimSpace(email))
}

// Register creates a user and, if verification is required, sends the
// verification email. It returns the created user.
func (svc *AuthService) Register(email, password, name, clientURL string) (*model.User, error) {
	email = NormalizeEmail(email)
	name = strings.TrimSpace(name)

	switch {
	case name == "" || email == "" || password == "":
		return nil, &ValidationError{"name, email, and password are required"}
	case len(name) > 64:
		return nil, &ValidationError{"name must be at most 64 characters"}
	case len(email) > 64:
		return nil, &ValidationError{"email must be at most 64 characters"}
	case len(password) < minPasswordLen || len(password) > maxPasswordLen:
		return nil, &ValidationError{"password must be between 6 and 72 characters"}
	}
	if addr, err := mail.ParseAddress(email); err != nil || addr.Address != email {
		return nil, &ValidationError{"invalid email address"}
	}

	existing, err := svc.repo.FindByEmail(email)
	if err != nil {
		return nil, err
	}
	if existing != nil {
		return nil, ErrEmailTaken
	}

	hash, err := bcrypt.GenerateFromPassword([]byte(password), bcrypt.DefaultCost)
	if err != nil {
		return nil, fmt.Errorf("hash password: %w", err)
	}

	user := &model.User{
		Name:          name,
		Email:         email,
		PasswordHash:  string(hash),
		EmailVerified: !svc.requireVerification,
	}
	if err := svc.repo.Create(user); err != nil {
		return nil, err
	}

	if svc.requireVerification {
		if err := svc.sendVerification(email, clientURL); err != nil {
			_ = svc.repo.Delete(user.ID) // rollback so the user can retry
			return nil, err
		}
	}

	return user, nil
}

func (svc *AuthService) sendVerification(email, clientURL string) error {
	verifyToken, err := svc.generateUniqueToken()
	if err != nil {
		return err
	}

	if err := svc.repo.SetVerifyToken(email, verifyToken, time.Now().Add(verifyTokenTTL)); err != nil {
		return err
	}

	link := fmt.Sprintf("%s/verify?token=%s", clientURL, url.QueryEscape(verifyToken))
	body := fmt.Sprintf(`Verify your email using <a href="%s">this link</a>. The link expires in 24 hours.`, html.EscapeString(link))

	if err := svc.mailer.Send(email, "Verify your email", body); err != nil {
		return fmt.Errorf("failed to send verification email: %w", err)
	}
	return nil
}

func (svc *AuthService) generateUniqueToken() (string, error) {
	const maxAttempts = 5
	for range maxAttempts {
		token := security.GenerateVerifyToken()
		exists, err := svc.repo.VerifyTokenExists(token)
		if err != nil {
			return "", err
		}
		if !exists {
			return token, nil
		}
	}
	return "", errors.New("failed to generate unique token")
}

func (svc *AuthService) Login(email, password string) (*model.User, error) {
	email = NormalizeEmail(email)
	if email == "" || password == "" {
		return nil, &ValidationError{"email and password are required"}
	}

	user, err := svc.repo.FindByEmail(email)
	if err != nil {
		return nil, err
	}
	if user == nil {
		return nil, ErrInvalidCredentials
	}

	// Check the password first so the verification state is not leaked.
	if err := bcrypt.CompareHashAndPassword([]byte(user.PasswordHash), []byte(password)); err != nil {
		return nil, ErrInvalidCredentials
	}

	if svc.requireVerification && !user.EmailVerified {
		return nil, ErrEmailNotVerified
	}

	return user, nil
}

func (svc *AuthService) VerifyEmail(token string) error {
	if token == "" {
		return &ValidationError{"token is required"}
	}
	if err := svc.repo.VerifyEmail(token); err != nil {
		return ErrInvalidToken
	}
	return nil
}

func (svc *AuthService) ResendVerification(email, clientURL string) error {
	email = NormalizeEmail(email)
	if email == "" {
		return &ValidationError{"email is required"}
	}
	if !svc.requireVerification {
		return ErrAlreadyVerified
	}

	user, err := svc.repo.FindByEmail(email)
	if err != nil {
		return err
	}
	// Do not reveal whether the account exists.
	if user == nil {
		return nil
	}
	if user.EmailVerified {
		return ErrAlreadyVerified
	}

	return svc.sendVerification(email, clientURL)
}
