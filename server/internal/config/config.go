package config

import (
	"log"
	"os"
	"strconv"
	"strings"

	"github.com/joho/godotenv"
)

type Config struct {
	DB_DSN    string
	JWTSecret string
	Port      string
	// ClientURLs are the origins allowed by CORS (comma-separated in CLIENT_URL).
	// The first one is used to build links in emails.
	ClientURLs []string
	SMTPConfig SMTPConfig
}

type SMTPConfig struct {
	Host string
	Port int
	User string
	Pass string
	From string
}

// Enabled reports whether SMTP is configured. Without it, email verification
// is skipped and new accounts are verified immediately.
func (c SMTPConfig) Enabled() bool {
	return c.Host != ""
}

// ClientURL is the public URL of the web client.
func (c *Config) ClientURL() string {
	return c.ClientURLs[0]
}

func Load() *Config {
	if err := godotenv.Load(); err != nil {
		log.Println(".env file not found, using environment variables")
	}

	cfg := &Config{
		Port:      os.Getenv("PORT"),
		JWTSecret: os.Getenv("JWT_SECRET"),
		DB_DSN:    os.Getenv("DB_DSN"),
		SMTPConfig: SMTPConfig{
			Host: os.Getenv("SMTP_HOST"),
			Port: 587,
			User: os.Getenv("SMTP_USER"),
			Pass: os.Getenv("SMTP_PASS"),
			From: os.Getenv("SMTP_FROM"),
		},
	}

	if cfg.Port == "" {
		cfg.Port = "8000"
	}

	if cfg.DB_DSN == "" {
		log.Fatal("DB_DSN is required")
	}

	if len(cfg.JWTSecret) < 16 {
		log.Fatal("JWT_SECRET is required and must be at least 16 characters long")
	}

	if p := os.Getenv("SMTP_PORT"); p != "" {
		port, err := strconv.Atoi(p)
		if err != nil {
			log.Fatal("SMTP_PORT must be a number")
		}
		cfg.SMTPConfig.Port = port
	}
	if cfg.SMTPConfig.Enabled() && cfg.SMTPConfig.From == "" {
		cfg.SMTPConfig.From = cfg.SMTPConfig.User
	}

	clientURL := os.Getenv("CLIENT_URL")
	if clientURL == "" {
		clientURL = "http://localhost:3000"
	}
	for origin := range strings.SplitSeq(clientURL, ",") {
		// Browsers send the Origin header without a trailing slash.
		origin = strings.TrimRight(strings.TrimSpace(origin), "/")
		if origin != "" {
			cfg.ClientURLs = append(cfg.ClientURLs, origin)
		}
	}
	if len(cfg.ClientURLs) == 0 {
		cfg.ClientURLs = []string{"http://localhost:3000"}
	}

	return cfg
}
