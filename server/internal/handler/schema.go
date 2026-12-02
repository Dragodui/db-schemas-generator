package handler

import (
	"crypto/subtle"
	"log"
	"net/http"
	"strings"

	"github.com/Dragodui/db-schemas-generator/internal/exporter"
	"github.com/Dragodui/db-schemas-generator/internal/middleware"
	"github.com/Dragodui/db-schemas-generator/internal/model"
	"github.com/Dragodui/db-schemas-generator/internal/pkg/security"
	"github.com/Dragodui/db-schemas-generator/internal/repository"
	"github.com/go-chi/chi/v5"
)

const maxSchemaNameLen = 128

// Access levels returned to the client.
const (
	accessOwner = "owner"
	accessEdit  = model.ShareEdit
	accessView  = model.ShareView
)

func generateShareToken() *string {
	t := security.RandomToken(16)
	return &t
}

type SchemaHandler struct {
	schemaRepo repository.SchemaRepository
}

func NewSchemaHandler(schemaRepo repository.SchemaRepository) *SchemaHandler {
	return &SchemaHandler{schemaRepo: schemaRepo}
}

type CreateSchemaRequest struct {
	Name     string           `json:"name"`
	Data     model.SchemaData `json:"data"`
	IsPublic bool             `json:"is_public"`
}

type UpdateSchemaRequest struct {
	Name     *string           `json:"name,omitempty"`
	Data     *model.SchemaData `json:"data,omitempty"`
	IsPublic *bool             `json:"is_public,omitempty"`
}

type ShareSchemaRequest struct {
	Access string `json:"access"` // none, view, edit
}

type ShareResponse struct {
	ShareToken  string `json:"share_token"`
	ShareAccess string `json:"share_access"`
	ShareURL    string `json:"share_url"`
}

// SchemaView is a schema plus the caller's access level.
type SchemaView struct {
	*model.Schema
	AccessLevel string `json:"access_level"` // owner, edit, view
}

func validateName(name string) (string, string) {
	name = strings.TrimSpace(name)
	if name == "" {
		return "", "name is required"
	}
	if len([]rune(name)) > maxSchemaNameLen {
		return "", "name must be at most 128 characters"
	}
	return name, ""
}

func tokenMatches(schema *model.Schema, token string) bool {
	return token != "" && schema.ShareToken != nil &&
		subtle.ConstantTimeCompare([]byte(*schema.ShareToken), []byte(token)) == 1
}

// accessLevel returns what the caller may do with the schema, or "" for nothing.
func accessLevel(r *http.Request, schema *model.Schema) string {
	if userID, ok := middleware.GetUserID(r.Context()); ok && schema.UserID == userID {
		return accessOwner
	}
	if tokenMatches(schema, r.URL.Query().Get("token")) {
		switch schema.ShareAccess {
		case model.ShareEdit:
			return accessEdit
		case model.ShareView:
			return accessView
		}
	}
	if schema.IsPublic {
		return accessView
	}
	return ""
}

// view hides owner-only fields from everyone except the owner.
func view(schema *model.Schema, level string) SchemaView {
	if level != accessOwner {
		copy := *schema
		copy.ShareToken = nil
		schema = &copy
	}
	return SchemaView{Schema: schema, AccessLevel: level}
}

// loadSchema fetches the schema from the {id} URL parameter. It writes the error
// response itself and returns ok=false on failure, including when the caller
// has no access (reported as 404 so private schemas are not revealed).
func loadSchema(repo repository.SchemaRepository, w http.ResponseWriter, r *http.Request) (*model.Schema, string, bool) {
	id, ok := idParam(w, r)
	if !ok {
		return nil, "", false
	}

	schema, err := repo.FindByID(id)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to fetch schema")
		return nil, "", false
	}
	if schema == nil {
		writeError(w, http.StatusNotFound, "schema not found")
		return nil, "", false
	}

	level := accessLevel(r, schema)
	if level == "" {
		writeError(w, http.StatusNotFound, "schema not found")
		return nil, "", false
	}
	return schema, level, true
}

// loadOwned is loadSchema restricted to the owner.
func (h *SchemaHandler) loadOwned(w http.ResponseWriter, r *http.Request) (*model.Schema, bool) {
	schema, level, ok := loadSchema(h.schemaRepo, w, r)
	if !ok {
		return nil, false
	}
	if level != accessOwner {
		writeError(w, http.StatusForbidden, "forbidden")
		return nil, false
	}
	return schema, true
}

func (h *SchemaHandler) Create(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.GetUserID(r.Context())
	if !ok {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	var req CreateSchemaRequest
	if !decodeJSON(w, r, &req) {
		return
	}

	name, msg := validateName(req.Name)
	if msg != "" {
		writeError(w, http.StatusBadRequest, msg)
		return
	}
	if err := exporter.CheckLimits(req.Data); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	schema := &model.Schema{
		UserID:      userID,
		Name:        name,
		Data:        req.Data,
		IsPublic:    req.IsPublic,
		ShareAccess: model.ShareNone,
	}

	if err := h.schemaRepo.Create(schema); err != nil {
		log.Printf("create schema: %v", err)
		writeError(w, http.StatusInternalServerError, "failed to create schema")
		return
	}

	writeJSON(w, http.StatusCreated, view(schema, accessOwner))
}

func (h *SchemaHandler) GetByID(w http.ResponseWriter, r *http.Request) {
	schema, level, ok := loadSchema(h.schemaRepo, w, r)
	if !ok {
		return
	}
	writeJSON(w, http.StatusOK, view(schema, level))
}

// GetByShareToken fetches a schema by its share link token.
func (h *SchemaHandler) GetByShareToken(w http.ResponseWriter, r *http.Request) {
	token := chi.URLParam(r, "token")
	if token == "" {
		writeError(w, http.StatusBadRequest, "token required")
		return
	}

	schema, err := h.schemaRepo.FindByShareToken(token)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to fetch schema")
		return
	}
	if schema == nil || schema.ShareAccess == model.ShareNone {
		writeError(w, http.StatusNotFound, "schema not found or sharing disabled")
		return
	}

	level := schema.ShareAccess
	if userID, ok := middleware.GetUserID(r.Context()); ok && userID == schema.UserID {
		level = accessOwner
	}
	writeJSON(w, http.StatusOK, view(schema, level))
}

func (h *SchemaHandler) GetMySchemas(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.GetUserID(r.Context())
	if !ok {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	schemas, err := h.schemaRepo.FindByUserID(userID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to fetch schemas")
		return
	}
	if schemas == nil {
		schemas = []model.Schema{}
	}

	writeJSON(w, http.StatusOK, schemas)
}

func (h *SchemaHandler) GetPublic(w http.ResponseWriter, r *http.Request) {
	schemas, err := h.schemaRepo.FindPublic()
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to fetch schemas")
		return
	}
	for i := range schemas {
		schemas[i].ShareToken = nil
	}
	if schemas == nil {
		schemas = []model.Schema{}
	}

	writeJSON(w, http.StatusOK, schemas)
}

// Update changes a schema. The owner may change everything; a share link with
// edit access may change the name and data.
func (h *SchemaHandler) Update(w http.ResponseWriter, r *http.Request) {
	schema, level, ok := loadSchema(h.schemaRepo, w, r)
	if !ok {
		return
	}
	if level != accessOwner && level != accessEdit {
		writeError(w, http.StatusForbidden, "forbidden")
		return
	}

	var req UpdateSchemaRequest
	if !decodeJSON(w, r, &req) {
		return
	}

	if req.Name != nil {
		name, msg := validateName(*req.Name)
		if msg != "" {
			writeError(w, http.StatusBadRequest, msg)
			return
		}
		schema.Name = name
	}
	if req.Data != nil {
		if err := exporter.CheckLimits(*req.Data); err != nil {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		schema.Data = *req.Data
	}
	if req.IsPublic != nil {
		if level != accessOwner {
			writeError(w, http.StatusForbidden, "only the owner can change visibility")
			return
		}
		schema.IsPublic = *req.IsPublic
	}

	if err := h.schemaRepo.Update(schema); err != nil {
		log.Printf("update schema: %v", err)
		writeError(w, http.StatusInternalServerError, "failed to update schema")
		return
	}

	writeJSON(w, http.StatusOK, view(schema, level))
}

func shareResponse(schema *model.Schema) ShareResponse {
	resp := ShareResponse{ShareAccess: schema.ShareAccess}
	if schema.ShareToken != nil {
		resp.ShareToken = *schema.ShareToken
		resp.ShareURL = "/shared/" + *schema.ShareToken
	}
	return resp
}

// UpdateShare updates link-sharing settings and creates a token when needed.
func (h *SchemaHandler) UpdateShare(w http.ResponseWriter, r *http.Request) {
	schema, ok := h.loadOwned(w, r)
	if !ok {
		return
	}

	var req ShareSchemaRequest
	if !decodeJSON(w, r, &req) {
		return
	}

	switch req.Access {
	case model.ShareNone:
		schema.ShareToken = nil
	case model.ShareView, model.ShareEdit:
		if schema.ShareToken == nil {
			schema.ShareToken = generateShareToken()
		}
	default:
		writeError(w, http.StatusBadRequest, "invalid access level, must be: none, view, or edit")
		return
	}
	schema.ShareAccess = req.Access

	if err := h.schemaRepo.Update(schema); err != nil {
		log.Printf("update share: %v", err)
		writeError(w, http.StatusInternalServerError, "failed to update schema")
		return
	}

	writeJSON(w, http.StatusOK, shareResponse(schema))
}

// RegenerateShareToken replaces the share token, invalidating old links.
func (h *SchemaHandler) RegenerateShareToken(w http.ResponseWriter, r *http.Request) {
	schema, ok := h.loadOwned(w, r)
	if !ok {
		return
	}
	if schema.ShareAccess == model.ShareNone {
		writeError(w, http.StatusBadRequest, "sharing is disabled")
		return
	}

	schema.ShareToken = generateShareToken()

	if err := h.schemaRepo.Update(schema); err != nil {
		log.Printf("regenerate share token: %v", err)
		writeError(w, http.StatusInternalServerError, "failed to update schema")
		return
	}

	writeJSON(w, http.StatusOK, shareResponse(schema))
}

func (h *SchemaHandler) Delete(w http.ResponseWriter, r *http.Request) {
	userID, ok := middleware.GetUserID(r.Context())
	if !ok {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	id, ok := idParam(w, r)
	if !ok {
		return
	}

	if err := h.schemaRepo.Delete(id, userID); err != nil {
		writeError(w, http.StatusNotFound, "schema not found")
		return
	}

	w.WriteHeader(http.StatusNoContent)
}
