package handler

import (
	"mime"
	"net/http"
	"regexp"

	"github.com/Dragodui/db-schemas-generator/internal/exporter"
	"github.com/Dragodui/db-schemas-generator/internal/model"
	"github.com/Dragodui/db-schemas-generator/internal/repository"
)

type ExportHandler struct {
	schemaRepo repository.SchemaRepository
}

func NewExportHandler(schemaRepo repository.SchemaRepository) *ExportHandler {
	return &ExportHandler{schemaRepo: schemaRepo}
}

type ExportRequest struct {
	Data   model.SchemaData `json:"data"`
	Format string           `json:"format"`
}

type ExportResponse struct {
	SQL    string `json:"sql"`
	Format string `json:"format"`
}

func formatParam(r *http.Request) string {
	format := r.URL.Query().Get("format")
	if format == "" {
		format = string(exporter.FormatPostgres)
	}
	return format
}

// ExportSchema exports a saved schema by ID.
func (h *ExportHandler) ExportSchema(w http.ResponseWriter, r *http.Request) {
	schema, _, ok := loadSchema(h.schemaRepo, w, r)
	if !ok {
		return
	}

	format := formatParam(r)
	sql, err := exporter.Export(schema.Data, exporter.ExportFormat(format))
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	writeJSON(w, http.StatusOK, ExportResponse{SQL: sql, Format: format})
}

// ExportDirect exports schema data directly without saving.
func (h *ExportHandler) ExportDirect(w http.ResponseWriter, r *http.Request) {
	var req ExportRequest
	if !decodeJSON(w, r, &req) {
		return
	}

	if req.Format == "" {
		req.Format = string(exporter.FormatPostgres)
	}

	sql, err := exporter.Export(req.Data, exporter.ExportFormat(req.Format))
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	writeJSON(w, http.StatusOK, ExportResponse{SQL: sql, Format: req.Format})
}

var unsafeFilenameChars = regexp.MustCompile(`[^A-Za-z0-9._-]+`)

// DownloadExport returns the export as a downloadable file.
func (h *ExportHandler) DownloadExport(w http.ResponseWriter, r *http.Request) {
	schema, _, ok := loadSchema(h.schemaRepo, w, r)
	if !ok {
		return
	}

	format := formatParam(r)
	sql, err := exporter.Export(schema.Data, exporter.ExportFormat(format))
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	ext := "sql"
	if format == string(exporter.FormatMongo) {
		ext = "js"
	}

	base := unsafeFilenameChars.ReplaceAllString(schema.Name, "_")
	if base == "" || base == "_" {
		base = "schema"
	}
	filename := base + "_" + format + "." + ext

	w.Header().Set("Content-Type", "application/octet-stream")
	w.Header().Set("Content-Disposition", mime.FormatMediaType("attachment", map[string]string{"filename": filename}))
	_, _ = w.Write([]byte(sql))
}
