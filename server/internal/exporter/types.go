package exporter

import (
	"fmt"
	"regexp"
	"strconv"
	"strings"

	"github.com/Dragodui/db-schemas-generator/internal/model"
)

// colType is a column type normalized to a dialect-independent form.
type colType struct {
	Base      string // canonical name, e.g. INTEGER, VARCHAR, DECIMAL
	Length    int    // 0 = not set
	Precision int    // 0 = not set
	Scale     int    // -1 = not set
	Raw       string // original upper-cased name for unknown types
	Known     bool
	Serial    bool // the type itself implies auto-increment (SERIAL, BIGSERIAL)
}

var typeRe = regexp.MustCompile(`^\s*([A-Za-z][A-Za-z0-9_ ]*?)\s*(?:\(\s*(\d+)\s*(?:,\s*(\d+)\s*)?\))?\s*$`)

var typeAliases = map[string]string{
	"TINYINT":                     "TINYINT",
	"SMALLINT":                    "SMALLINT",
	"INT2":                        "SMALLINT",
	"MEDIUMINT":                   "MEDIUMINT",
	"INT":                         "INTEGER",
	"INTEGER":                     "INTEGER",
	"INT4":                        "INTEGER",
	"BIGINT":                      "BIGINT",
	"INT8":                        "BIGINT",
	"BOOLEAN":                     "BOOLEAN",
	"BOOL":                        "BOOLEAN",
	"DECIMAL":                     "DECIMAL",
	"NUMERIC":                     "DECIMAL",
	"FLOAT":                       "FLOAT",
	"REAL":                        "FLOAT",
	"FLOAT4":                      "FLOAT",
	"DOUBLE":                      "DOUBLE",
	"DOUBLE PRECISION":            "DOUBLE",
	"FLOAT8":                      "DOUBLE",
	"DATE":                        "DATE",
	"TIME":                        "TIME",
	"DATETIME":                    "DATETIME",
	"TIMESTAMP":                   "TIMESTAMP",
	"TIMESTAMP WITHOUT TIME ZONE": "TIMESTAMP",
	"TIMESTAMPTZ":                 "TIMESTAMPTZ",
	"TIMESTAMP WITH TIME ZONE":    "TIMESTAMPTZ",
	"YEAR":                        "YEAR",
	"INTERVAL":                    "INTERVAL",
	"CHAR":                        "CHAR",
	"CHARACTER":                   "CHAR",
	"VARCHAR":                     "VARCHAR",
	"CHARACTER VARYING":           "VARCHAR",
	"STRING":                      "VARCHAR",
	"TEXT":                        "TEXT",
	"TINYTEXT":                    "TINYTEXT",
	"MEDIUMTEXT":                  "MEDIUMTEXT",
	"LONGTEXT":                    "LONGTEXT",
	"BINARY":                      "BINARY",
	"VARBINARY":                   "VARBINARY",
	"TINYBLOB":                    "TINYBLOB",
	"BLOB":                        "BLOB",
	"MEDIUMBLOB":                  "MEDIUMBLOB",
	"LONGBLOB":                    "LONGBLOB",
	"BYTEA":                       "BYTEA",
	"JSON":                        "JSON",
	"JSONB":                       "JSONB",
	"UUID":                        "UUID",
	"ENUM":                        "ENUM",
	"SET":                         "SET",
}

var serialTypes = map[string]string{
	"SMALLSERIAL": "SMALLINT",
	"SERIAL":      "INTEGER",
	"SERIAL4":     "INTEGER",
	"BIGSERIAL":   "BIGINT",
	"SERIAL8":     "BIGINT",
}

func parseType(col model.Column) (colType, error) {
	m := typeRe.FindStringSubmatch(col.Type)
	if m == nil {
		return colType{}, fmt.Errorf("column %q: invalid type %q", col.Name, col.Type)
	}

	name := strings.ToUpper(strings.Join(strings.Fields(m[1]), " "))
	t := colType{Raw: name, Scale: -1}

	if base, ok := serialTypes[name]; ok {
		t.Base, t.Known, t.Serial = base, true, true
	} else if base, ok := typeAliases[name]; ok {
		t.Base, t.Known = base, true
	} else {
		t.Base = name
	}

	if m[2] != "" {
		n, _ := strconv.Atoi(m[2])
		if m[3] != "" {
			s, _ := strconv.Atoi(m[3])
			t.Precision, t.Scale = n, s
		} else {
			t.Length = n
			t.Precision = n
		}
	}

	// MySQL's TINYINT(1) is its boolean.
	if t.Base == "TINYINT" && t.Length == 1 {
		t = colType{Base: "BOOLEAN", Raw: "BOOLEAN", Known: true, Scale: -1}
	}

	if col.Length != nil {
		t.Length = *col.Length
	}
	if col.Precision != nil {
		t.Precision = *col.Precision
	}
	if col.Scale != nil {
		t.Scale = *col.Scale
	}

	return t, nil
}

func (t colType) isInteger() bool {
	switch t.Base {
	case "TINYINT", "SMALLINT", "MEDIUMINT", "INTEGER", "BIGINT":
		return true
	}
	return false
}

func (t colType) isText() bool {
	switch t.Base {
	case "TEXT", "TINYTEXT", "MEDIUMTEXT", "LONGTEXT", "BLOB", "TINYBLOB", "MEDIUMBLOB", "LONGBLOB", "BYTEA", "JSON", "JSONB":
		return true
	}
	return false
}

// rawWithParams renders an unknown type with whatever parameters were given.
func (t colType) rawWithParams() string {
	if t.Scale >= 0 && t.Precision > 0 {
		return fmt.Sprintf("%s(%d,%d)", t.Raw, t.Precision, t.Scale)
	}
	if t.Length > 0 {
		return fmt.Sprintf("%s(%d)", t.Raw, t.Length)
	}
	return t.Raw
}

func decimalParams(t colType) string {
	if t.Precision > 0 && t.Scale >= 0 {
		return fmt.Sprintf("(%d,%d)", t.Precision, t.Scale)
	}
	if t.Precision > 0 {
		return fmt.Sprintf("(%d)", t.Precision)
	}
	return ""
}

func withLength(name string, length, def int) string {
	if length <= 0 {
		length = def
	}
	if length <= 0 {
		return name
	}
	return fmt.Sprintf("%s(%d)", name, length)
}

func mysqlType(t colType, enumValues []string) string {
	switch t.Base {
	case "TINYINT", "SMALLINT", "MEDIUMINT", "BIGINT":
		return t.Base
	case "INTEGER":
		return "INT"
	case "BOOLEAN":
		return "TINYINT(1)"
	case "DECIMAL":
		return "DECIMAL" + decimalParams(t)
	case "FLOAT":
		return "FLOAT"
	case "DOUBLE":
		return "DOUBLE"
	case "DATE", "TIME", "DATETIME", "TIMESTAMP", "YEAR":
		return t.Base
	case "TIMESTAMPTZ":
		return "TIMESTAMP"
	case "INTERVAL":
		return "VARCHAR(64)"
	case "CHAR":
		return withLength("CHAR", t.Length, 0)
	case "VARCHAR":
		return withLength("VARCHAR", t.Length, 255)
	case "TEXT", "TINYTEXT", "MEDIUMTEXT", "LONGTEXT", "TINYBLOB", "BLOB", "MEDIUMBLOB", "LONGBLOB":
		return t.Base
	case "BINARY":
		return withLength("BINARY", t.Length, 0)
	case "VARBINARY":
		return withLength("VARBINARY", t.Length, 255)
	case "BYTEA":
		return "LONGBLOB"
	case "JSON", "JSONB":
		return "JSON"
	case "UUID":
		return "CHAR(36)"
	case "ENUM", "SET":
		return fmt.Sprintf("%s(%s)", t.Base, joinQuoted(enumValues, quoteMySQLString))
	}
	return t.rawWithParams()
}

func postgresType(t colType) string {
	switch t.Base {
	case "TINYINT", "SMALLINT":
		return "SMALLINT"
	case "MEDIUMINT", "INTEGER":
		return "INTEGER"
	case "BIGINT":
		return "BIGINT"
	case "BOOLEAN":
		return "BOOLEAN"
	case "DECIMAL":
		return "NUMERIC" + decimalParams(t)
	case "FLOAT":
		return "REAL"
	case "DOUBLE":
		return "DOUBLE PRECISION"
	case "DATE", "TIME", "TIMESTAMP", "TIMESTAMPTZ", "INTERVAL":
		return t.Base
	case "DATETIME":
		return "TIMESTAMP"
	case "YEAR":
		return "SMALLINT"
	case "CHAR":
		return withLength("CHAR", t.Length, 0)
	case "VARCHAR":
		return withLength("VARCHAR", t.Length, 0)
	case "TEXT", "TINYTEXT", "MEDIUMTEXT", "LONGTEXT":
		return "TEXT"
	case "BINARY", "VARBINARY", "TINYBLOB", "BLOB", "MEDIUMBLOB", "LONGBLOB", "BYTEA":
		return "BYTEA"
	case "JSON", "JSONB", "UUID":
		return t.Base
	case "SET":
		return "TEXT[]"
	}
	return t.rawWithParams()
}

func mongoType(t colType) string {
	switch t.Base {
	case "TINYINT", "SMALLINT", "MEDIUMINT", "INTEGER", "YEAR":
		return "int"
	case "BIGINT":
		return "long"
	case "BOOLEAN":
		return "bool"
	case "DECIMAL":
		return "decimal"
	case "FLOAT", "DOUBLE":
		return "double"
	case "DATE", "DATETIME", "TIMESTAMP", "TIMESTAMPTZ":
		return "date"
	case "JSON", "JSONB":
		return "object"
	case "BINARY", "VARBINARY", "TINYBLOB", "BLOB", "MEDIUMBLOB", "LONGBLOB", "BYTEA":
		return "binData"
	case "SET":
		return "array"
	}
	return "string"
}
