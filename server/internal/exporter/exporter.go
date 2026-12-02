package exporter

import (
	"encoding/json"
	"errors"
	"fmt"
	"regexp"
	"strconv"
	"strings"

	"github.com/Dragodui/db-schemas-generator/internal/model"
)

type ExportFormat string

const (
	FormatMySQL    ExportFormat = "mysql"
	FormatPostgres ExportFormat = "postgres"
	FormatMongo    ExportFormat = "mongo"
)

const (
	maxTables  = 500
	maxColumns = 1000
)

var referentialActions = map[string]bool{
	"CASCADE":     true,
	"SET NULL":    true,
	"SET DEFAULT": true,
	"RESTRICT":    true,
	"NO ACTION":   true,
}

var mysqlEngines = map[string]string{
	"INNODB":  "InnoDB",
	"MYISAM":  "MyISAM",
	"MEMORY":  "MEMORY",
	"ARCHIVE": "ARCHIVE",
	"CSV":     "CSV",
	"ARIA":    "Aria",
}

// CheckLimits performs the light checks applied when a (possibly unfinished)
// schema is saved: only size limits. Full validation happens on export.
func CheckLimits(schema model.SchemaData) error {
	if len(schema.Tables) > maxTables {
		return fmt.Errorf("schema has too many tables (max %d)", maxTables)
	}
	for _, table := range schema.Tables {
		if len(table.Columns) > maxColumns {
			return fmt.Errorf("table %q has too many columns (max %d)", table.Name, maxColumns)
		}
	}
	return nil
}

// Validate checks that schema data is structurally sound: names are present
// and unique, types parse, and foreign keys point at existing columns.
func Validate(schema model.SchemaData) error {
	if len(schema.Tables) == 0 {
		return errors.New("schema must contain at least one table")
	}
	if len(schema.Tables) > maxTables {
		return fmt.Errorf("schema has too many tables (max %d)", maxTables)
	}

	columnsByTable := make(map[string]map[string]bool, len(schema.Tables))
	for i, table := range schema.Tables {
		if strings.TrimSpace(table.Name) == "" {
			return fmt.Errorf("table #%d has no name", i+1)
		}
		if _, dup := columnsByTable[table.Name]; dup {
			return fmt.Errorf("duplicate table name %q", table.Name)
		}
		if len(table.Columns) == 0 {
			return fmt.Errorf("table %q has no columns", table.Name)
		}
		if len(table.Columns) > maxColumns {
			return fmt.Errorf("table %q has too many columns (max %d)", table.Name, maxColumns)
		}

		cols := make(map[string]bool, len(table.Columns))
		for j, col := range table.Columns {
			if strings.TrimSpace(col.Name) == "" {
				return fmt.Errorf("table %q: column #%d has no name", table.Name, j+1)
			}
			if cols[col.Name] {
				return fmt.Errorf("table %q: duplicate column %q", table.Name, col.Name)
			}
			cols[col.Name] = true

			t, err := parseType(col)
			if err != nil {
				return fmt.Errorf("table %q: %w", table.Name, err)
			}
			if (t.Base == "ENUM" || t.Base == "SET") && len(col.EnumValues) == 0 {
				return fmt.Errorf("table %q: column %q of type %s needs enumValues", table.Name, col.Name, t.Base)
			}
			if col.AutoIncrement && !t.isInteger() {
				return fmt.Errorf("table %q: column %q: autoIncrement is only allowed on integer types", table.Name, col.Name)
			}
		}
		columnsByTable[table.Name] = cols
	}

	for _, table := range schema.Tables {
		for _, fk := range table.ForeignKeys {
			if !columnsByTable[table.Name][fk.Column] {
				return fmt.Errorf("table %q: foreign key column %q does not exist", table.Name, fk.Column)
			}
			refCols, ok := columnsByTable[fk.References.Table]
			if !ok {
				return fmt.Errorf("table %q: foreign key references unknown table %q", table.Name, fk.References.Table)
			}
			if !refCols[fk.References.Column] {
				return fmt.Errorf("table %q: foreign key references unknown column %q.%q", table.Name, fk.References.Table, fk.References.Column)
			}
			for _, action := range []string{fk.OnDelete, fk.OnUpdate} {
				if action != "" && !referentialActions[normalizeAction(action)] {
					return fmt.Errorf("table %q: invalid referential action %q", table.Name, action)
				}
			}
		}
	}
	return nil
}

func Export(schema model.SchemaData, format ExportFormat) (string, error) {
	switch format {
	case FormatMySQL, FormatPostgres, FormatMongo:
	default:
		return "", fmt.Errorf("unsupported format: %q", string(format))
	}

	if err := Validate(schema); err != nil {
		return "", err
	}

	switch format {
	case FormatMySQL:
		return exportMySQL(schema), nil
	case FormatPostgres:
		return exportPostgres(schema), nil
	default:
		return exportMongo(schema), nil
	}
}

// ---------- quoting helpers ----------

func quoteMySQLIdent(s string) string {
	return "`" + strings.ReplaceAll(s, "`", "``") + "`"
}

func quotePgIdent(s string) string {
	return `"` + strings.ReplaceAll(s, `"`, `""`) + `"`
}

func quoteMySQLString(s string) string {
	s = strings.ReplaceAll(s, `\`, `\\`)
	return "'" + strings.ReplaceAll(s, "'", "''") + "'"
}

func quotePgString(s string) string {
	return "'" + strings.ReplaceAll(s, "'", "''") + "'"
}

func quoteJS(s string) string {
	b, _ := json.Marshal(s)
	return string(b)
}

func joinQuoted(values []string, quote func(string) string) string {
	out := make([]string, len(values))
	for i, v := range values {
		out[i] = quote(v)
	}
	return strings.Join(out, ", ")
}

func normalizeAction(a string) string {
	return strings.ToUpper(strings.Join(strings.Fields(a), " "))
}

func fkConstraintName(table, column string) string {
	name := "fk_" + table + "_" + column
	if len(name) > 63 { // PostgreSQL identifier limit (MySQL: 64)
		name = name[:63]
	}
	return name
}

// ---------- defaults ----------

var funcCallRe = regexp.MustCompile(`^[A-Za-z_][A-Za-z0-9_.]*\(.*\)$`)

var sqlKeywordsDefaults = map[string]bool{
	"NULL":              true,
	"CURRENT_TIMESTAMP": true,
	"CURRENT_DATE":      true,
	"CURRENT_TIME":      true,
	"LOCALTIMESTAMP":    true,
	"LOCALTIME":         true,
}

type defaultKind int

const (
	defaultString defaultKind = iota
	defaultNumber
	defaultBool
	defaultKeyword
	defaultFunc
)

func classifyDefault(def string) defaultKind {
	upper := strings.ToUpper(strings.TrimSpace(def))
	switch {
	case sqlKeywordsDefaults[upper]:
		return defaultKeyword
	case upper == "TRUE" || upper == "FALSE":
		return defaultBool
	case funcCallRe.MatchString(strings.TrimSpace(def)):
		return defaultFunc
	}
	if _, err := strconv.ParseFloat(strings.TrimSpace(def), 64); err == nil {
		return defaultNumber
	}
	return defaultString
}

func formatDefaultMySQL(def string, t colType) string {
	trimmed := strings.TrimSpace(def)
	upper := strings.ToUpper(trimmed)
	switch classifyDefault(def) {
	case defaultKeyword:
		return upper
	case defaultBool:
		if t.Base == "BOOLEAN" || t.isInteger() {
			if upper == "TRUE" {
				return "1"
			}
			return "0"
		}
		return upper
	case defaultFunc:
		if upper == "NOW()" || strings.HasPrefix(upper, "CURRENT_TIMESTAMP(") {
			return upper
		}
		// MySQL 8.0.13+ requires expression defaults to be parenthesized.
		return "(" + trimmed + ")"
	case defaultNumber:
		if t.isText() || t.Base == "CHAR" || t.Base == "VARCHAR" || t.Base == "ENUM" || t.Base == "SET" {
			return quoteMySQLString(def)
		}
		return trimmed
	}
	return quoteMySQLString(def)
}

func formatDefaultPostgres(def string, t colType) string {
	trimmed := strings.TrimSpace(def)
	upper := strings.ToUpper(trimmed)
	switch classifyDefault(def) {
	case defaultKeyword:
		return upper
	case defaultBool:
		if t.isInteger() {
			if upper == "TRUE" {
				return "1"
			}
			return "0"
		}
		return upper
	case defaultFunc:
		return trimmed
	case defaultNumber:
		if t.Base == "BOOLEAN" {
			if n, _ := strconv.ParseFloat(trimmed, 64); n != 0 {
				return "TRUE"
			}
			return "FALSE"
		}
		if t.isText() || t.Base == "CHAR" || t.Base == "VARCHAR" || t.Base == "ENUM" || t.Base == "UUID" {
			return quotePgString(def)
		}
		return trimmed
	}
	return quotePgString(def)
}

// ---------- MySQL ----------

func exportMySQL(schema model.SchemaData) string {
	var sb strings.Builder

	sb.WriteString("-- MySQL Schema Export\n")
	sb.WriteString("-- Generated by DB Schema Generator\n\n")

	for _, table := range schema.Tables {
		fmt.Fprintf(&sb, "CREATE TABLE %s (\n", quoteMySQLIdent(table.Name))

		var lines []string
		var primaryKeys []string

		for _, col := range table.Columns {
			t, _ := parseType(col) // validated already
			autoInc := col.AutoIncrement || t.Serial

			def := "  " + quoteMySQLIdent(col.Name) + " " + mysqlType(t, col.EnumValues)
			if col.NotNull || col.PrimaryKey || autoInc {
				def += " NOT NULL"
			}
			if col.Default != nil && !autoInc {
				def += " DEFAULT " + formatDefaultMySQL(string(*col.Default), t)
			}
			if autoInc {
				def += " AUTO_INCREMENT"
			}
			// AUTO_INCREMENT columns must be indexed.
			if (col.Unique || (autoInc && !col.PrimaryKey)) && !col.PrimaryKey {
				def += " UNIQUE"
			}
			lines = append(lines, def)

			if col.PrimaryKey {
				primaryKeys = append(primaryKeys, quoteMySQLIdent(col.Name))
			}
		}

		if len(primaryKeys) > 0 {
			lines = append(lines, "  PRIMARY KEY ("+strings.Join(primaryKeys, ", ")+")")
		}

		sb.WriteString(strings.Join(lines, ",\n"))

		engine := "InnoDB"
		if e, ok := mysqlEngines[strings.ToUpper(strings.TrimSpace(table.Engine))]; ok {
			engine = e
		}
		fmt.Fprintf(&sb, "\n) ENGINE=%s DEFAULT CHARSET=utf8mb4;\n\n", engine)
	}

	// Foreign keys are added after all tables exist, so table order does not matter.
	for _, table := range schema.Tables {
		for _, fk := range table.ForeignKeys {
			fmt.Fprintf(&sb, "ALTER TABLE %s ADD CONSTRAINT %s FOREIGN KEY (%s) REFERENCES %s (%s)",
				quoteMySQLIdent(table.Name),
				quoteMySQLIdent(fkConstraintName(table.Name, fk.Column)),
				quoteMySQLIdent(fk.Column),
				quoteMySQLIdent(fk.References.Table),
				quoteMySQLIdent(fk.References.Column))
			writeActions(&sb, fk)
			sb.WriteString(";\n")
		}
	}

	return strings.TrimRight(sb.String(), "\n") + "\n"
}

func writeActions(sb *strings.Builder, fk model.ForeignKey) {
	if fk.OnDelete != "" {
		sb.WriteString(" ON DELETE " + normalizeAction(fk.OnDelete))
	}
	if fk.OnUpdate != "" {
		sb.WriteString(" ON UPDATE " + normalizeAction(fk.OnUpdate))
	}
}

// ---------- PostgreSQL ----------

func pgEnumName(table, column string) string {
	return table + "_" + column + "_enum"
}

func exportPostgres(schema model.SchemaData) string {
	var sb strings.Builder

	sb.WriteString("-- PostgreSQL Schema Export\n")
	sb.WriteString("-- Generated by DB Schema Generator\n\n")

	// ENUM types must exist before the tables that use them.
	for _, table := range schema.Tables {
		for _, col := range table.Columns {
			t, _ := parseType(col)
			if t.Base == "ENUM" {
				fmt.Fprintf(&sb, "CREATE TYPE %s AS ENUM (%s);\n\n",
					quotePgIdent(pgEnumName(table.Name, col.Name)),
					joinQuoted(col.EnumValues, quotePgString))
			}
		}
	}

	for _, table := range schema.Tables {
		fmt.Fprintf(&sb, "CREATE TABLE %s (\n", quotePgIdent(table.Name))

		var lines []string
		var primaryKeys []string

		for _, col := range table.Columns {
			t, _ := parseType(col)
			autoInc := col.AutoIncrement || t.Serial

			pgType := postgresType(t)
			if autoInc {
				switch t.Base {
				case "BIGINT":
					pgType = "BIGSERIAL"
				case "TINYINT", "SMALLINT":
					pgType = "SMALLSERIAL"
				default:
					pgType = "SERIAL"
				}
			}
			if t.Base == "ENUM" {
				pgType = quotePgIdent(pgEnumName(table.Name, col.Name))
			}

			def := "  " + quotePgIdent(col.Name) + " " + pgType
			if (col.NotNull || col.PrimaryKey) && !autoInc {
				def += " NOT NULL"
			}
			if col.Default != nil && !autoInc {
				def += " DEFAULT " + formatDefaultPostgres(string(*col.Default), t)
			}
			if col.Unique && !col.PrimaryKey {
				def += " UNIQUE"
			}
			lines = append(lines, def)

			if col.PrimaryKey {
				primaryKeys = append(primaryKeys, quotePgIdent(col.Name))
			}
		}

		if len(primaryKeys) > 0 {
			lines = append(lines, "  PRIMARY KEY ("+strings.Join(primaryKeys, ", ")+")")
		}

		sb.WriteString(strings.Join(lines, ",\n"))
		sb.WriteString("\n);\n\n")
	}

	for _, table := range schema.Tables {
		for _, fk := range table.ForeignKeys {
			fmt.Fprintf(&sb, "ALTER TABLE %s ADD CONSTRAINT %s FOREIGN KEY (%s) REFERENCES %s (%s)",
				quotePgIdent(table.Name),
				quotePgIdent(fkConstraintName(table.Name, fk.Column)),
				quotePgIdent(fk.Column),
				quotePgIdent(fk.References.Table),
				quotePgIdent(fk.References.Column))
			writeActions(&sb, fk)
			sb.WriteString(";\n")
		}
	}

	return strings.TrimRight(sb.String(), "\n") + "\n"
}

// ---------- MongoDB ----------

func exportMongo(schema model.SchemaData) string {
	var sb strings.Builder

	sb.WriteString("// MongoDB Schema Export (Validator)\n")
	sb.WriteString("// Generated by DB Schema Generator\n\n")

	for _, table := range schema.Tables {
		coll := quoteJS(table.Name)
		fmt.Fprintf(&sb, "db.createCollection(%s, {\n", coll)
		sb.WriteString("  validator: {\n")
		sb.WriteString("    $jsonSchema: {\n")
		sb.WriteString("      bsonType: \"object\",\n")

		var required []string
		for _, col := range table.Columns {
			if col.NotNull || col.PrimaryKey {
				required = append(required, quoteJS(col.Name))
			}
		}
		if len(required) > 0 {
			fmt.Fprintf(&sb, "      required: [%s],\n", strings.Join(required, ", "))
		}

		sb.WriteString("      properties: {\n")

		var props []string
		for _, col := range table.Columns {
			t, _ := parseType(col)
			bson := quoteJS(mongoType(t))
			if !col.NotNull && !col.PrimaryKey {
				bson = "[" + bson + ", \"null\"]"
			}

			prop := fmt.Sprintf("        %s: {\n          bsonType: %s", quoteJS(col.Name), bson)
			if len(col.EnumValues) > 0 {
				if t.Base == "SET" {
					prop += fmt.Sprintf(",\n          items: { enum: [%s] }", joinQuoted(col.EnumValues, quoteJS))
				} else {
					values := joinQuoted(col.EnumValues, quoteJS)
					if !col.NotNull && !col.PrimaryKey {
						values += ", null"
					}
					prop += fmt.Sprintf(",\n          enum: [%s]", values)
				}
			}
			prop += "\n        }"
			props = append(props, prop)
		}

		sb.WriteString(strings.Join(props, ",\n"))
		sb.WriteString("\n      }\n")
		sb.WriteString("    }\n")
		sb.WriteString("  }\n")
		sb.WriteString("});\n\n")

		// Index foreign key fields for lookups.
		for _, fk := range table.ForeignKeys {
			fmt.Fprintf(&sb, "db.getCollection(%s).createIndex({ %s: 1 });\n", coll, quoteJS(fk.Column))
		}

		// Unique indexes (primary key fields included, as Mongo only enforces _id).
		var pk []string
		for _, col := range table.Columns {
			if col.PrimaryKey {
				pk = append(pk, quoteJS(col.Name)+": 1")
			} else if col.Unique {
				fmt.Fprintf(&sb, "db.getCollection(%s).createIndex({ %s: 1 }, { unique: true });\n", coll, quoteJS(col.Name))
			}
		}
		if len(pk) > 0 {
			fmt.Fprintf(&sb, "db.getCollection(%s).createIndex({ %s }, { unique: true });\n", coll, strings.Join(pk, ", "))
		}

		sb.WriteString("\n")
	}

	return strings.TrimRight(sb.String(), "\n") + "\n"
}
