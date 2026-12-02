package main

import (
	"context"
	"errors"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/Dragodui/db-schemas-generator/internal/config"
	"github.com/Dragodui/db-schemas-generator/internal/handler"
	"github.com/Dragodui/db-schemas-generator/internal/middleware"
	"github.com/Dragodui/db-schemas-generator/internal/model"
	"github.com/Dragodui/db-schemas-generator/internal/repository"
	"github.com/Dragodui/db-schemas-generator/internal/service"
	"github.com/go-chi/chi/v5"
	chiMiddleware "github.com/go-chi/chi/v5/middleware"
	"github.com/go-chi/cors"
	"gorm.io/driver/postgres"
	"gorm.io/gorm"
	gormLogger "gorm.io/gorm/logger"
)

func main() {
	cfg := config.Load()

	db, err := gorm.Open(postgres.Open(cfg.DB_DSN), &gorm.Config{
		Logger: gormLogger.Default.LogMode(gormLogger.Warn),
	})
	if err != nil {
		log.Fatal("failed to connect to database: ", err)
	}

	if err := db.AutoMigrate(&model.User{}, &model.Schema{}); err != nil {
		log.Fatal("failed to migrate: ", err)
	}
	// Older versions stored "" instead of NULL for "no share token", which
	// collides with the unique index.
	if err := db.Exec(`UPDATE schemas SET share_token = NULL WHERE share_token = ''`).Error; err != nil {
		log.Fatal("failed to migrate share tokens: ", err)
	}
	if err := db.Exec(`UPDATE schemas SET share_access = 'none' WHERE share_access IS NULL OR share_access = ''`).Error; err != nil {
		log.Fatal("failed to migrate share access: ", err)
	}

	userRepo := repository.NewUserRepository(db)
	schemaRepo := repository.NewSchemaRepository(db)

	var mailer service.Mailer = service.LogMailer{}
	if cfg.SMTPConfig.Enabled() {
		mailer = &service.SMTPMailer{Config: cfg.SMTPConfig}
	} else {
		log.Println("SMTP is not configured: email verification is disabled")
	}
	userService := service.NewUserService(userRepo)
	authService := service.NewAuthService(userRepo, mailer, cfg.SMTPConfig.Enabled())

	authHandler := handler.NewAuthHandler(authService, userService, cfg)
	schemaHandler := handler.NewSchemaHandler(schemaRepo)
	exportHandler := handler.NewExportHandler(schemaRepo)

	r := chi.NewRouter()

	r.Use(chiMiddleware.RequestID)
	r.Use(chiMiddleware.RealIP)
	r.Use(chiMiddleware.Logger)
	r.Use(chiMiddleware.Recoverer)
	r.Use(chiMiddleware.Timeout(30 * time.Second))
	r.Use(cors.Handler(cors.Options{
		AllowedOrigins:   cfg.ClientURLs,
		AllowedMethods:   []string{"GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"},
		AllowedHeaders:   []string{"Accept", "Authorization", "Content-Type"},
		ExposedHeaders:   []string{"Content-Disposition"},
		AllowCredentials: true,
		MaxAge:           300,
	}))

	r.NotFound(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusNotFound)
		_, _ = w.Write([]byte(`{"error":"not found"}`))
	})
	r.MethodNotAllowed(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusMethodNotAllowed)
		_, _ = w.Write([]byte(`{"error":"method not allowed"}`))
	})

	r.Get("/health", func(w http.ResponseWriter, r *http.Request) {
		sqlDB, err := db.DB()
		if err != nil || sqlDB.PingContext(r.Context()) != nil {
			http.Error(w, "database unavailable", http.StatusServiceUnavailable)
			return
		}
		_, _ = w.Write([]byte("OK"))
	})

	r.Route("/api", func(r chi.Router) {
		// public routes
		r.Post("/auth/register", authHandler.Register)
		r.Post("/auth/login", authHandler.Login)
		r.Post("/auth/resend-verification", authHandler.ResendVerification)
		r.Get("/auth/verify", authHandler.VerifyEmail)
		r.Get("/schemas/public", schemaHandler.GetPublic)
		r.Post("/export", exportHandler.ExportDirect)

		// routes for the owner, a share link (?token=) or anyone for public schemas
		r.Group(func(r chi.Router) {
			r.Use(middleware.OptionalJWTAuth(cfg.JWTSecret))

			r.Get("/shared/{token}", schemaHandler.GetByShareToken)
			r.Get("/schemas/{id}", schemaHandler.GetByID)
			r.Put("/schemas/{id}", schemaHandler.Update)
			r.Get("/schemas/{id}/export", exportHandler.ExportSchema)
			r.Get("/schemas/{id}/download", exportHandler.DownloadExport)
		})

		// protected routes
		r.Group(func(r chi.Router) {
			r.Use(middleware.JWTAuth(cfg.JWTSecret))

			r.Get("/auth/me", authHandler.Me)

			r.Post("/schemas", schemaHandler.Create)
			r.Get("/schemas", schemaHandler.GetMySchemas)
			r.Delete("/schemas/{id}", schemaHandler.Delete)

			r.Put("/schemas/{id}/share", schemaHandler.UpdateShare)
			r.Post("/schemas/{id}/share/regenerate", schemaHandler.RegenerateShareToken)
		})
	})

	srv := &http.Server{
		Addr:              ":" + cfg.Port,
		Handler:           r,
		ReadHeaderTimeout: 10 * time.Second,
		ReadTimeout:       30 * time.Second,
		WriteTimeout:      60 * time.Second,
		IdleTimeout:       120 * time.Second,
	}

	go func() {
		log.Printf("Server starting on port %s", cfg.Port)
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			log.Fatal(err)
		}
	}()

	stop := make(chan os.Signal, 1)
	signal.Notify(stop, os.Interrupt, syscall.SIGTERM)
	<-stop

	log.Println("Shutting down...")
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if err := srv.Shutdown(ctx); err != nil {
		log.Printf("graceful shutdown failed: %v", err)
	}
}
