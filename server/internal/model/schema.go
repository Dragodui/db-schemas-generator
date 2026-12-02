package model

import (
	"bytes"
	"database/sql/driver"
	"encoding/json"
	"errors"
	"fmt"
	"strconv"
	"time"
)

type Schema struct {
	ID       int        `gorm:"autoIncrement;primaryKey" json:"id"`
	UserID   int        `gorm:"not null;index" json:"user_id"`
	Name     string     `gorm:"size:128;not null" json:"name"`
	Data     SchemaData `gorm:"type:jsonb;not null" json:"data"`
	IsPublic bool       `gorm:"default:false;index" json:"is_public"`
	// ShareToken is a nullable unique token for link sharing. It is only
	// serialized for the owner (handlers clear it for everyone else).
	ShareToken  *string   `gorm:"size:64;uniqueIndex" json:"share_token,omitempty"`
	ShareAccess string    `gorm:"size:16;not null;default:none" json:"share_access"` // none, view, edit
	CreatedAt   time.Time `gorm:"autoCreateTime" json:"created_at"`
	UpdatedAt   time.Time `gorm:"autoUpdateTime" json:"updated_at"`
}

const (
	ShareNone = "none"
	ShareView = "view"
	ShareEdit = "edit"
)

type SchemaData struct {
	Tables []Table `json:"tables"`
}

type Table struct {
	Name        string       `json:"name"`
	Columns     []Column     `json:"columns"`
	ForeignKeys []ForeignKey `json:"foreignKeys,omitempty"`
	Engine      string       `json:"engine,omitempty"`
	Color       string       `json:"color,omitempty"`
}

type Column struct {
	Name          string        `json:"name"`
	Type          string        `json:"type"`
	Length        *int          `json:"length,omitempty"`
	Precision     *int          `json:"precision,omitempty"`
	Scale         *int          `json:"scale,omitempty"`
	PrimaryKey    bool          `json:"primaryKey,omitempty"`
	NotNull       bool          `json:"notNull,omitempty"`
	Unique        bool          `json:"unique,omitempty"`
	Default       *DefaultValue `json:"default,omitempty"`
	AutoIncrement bool          `json:"autoIncrement,omitempty"`
	EnumValues    []string      `json:"enumValues,omitempty"`
}

type ForeignKey struct {
	Column       string    `json:"column"`
	References   Reference `json:"references"`
	RelationType string    `json:"relationType,omitempty"` // 1:1, 1:n, n:1, n:m (display only)
	OnDelete     string    `json:"onDelete,omitempty"`
	OnUpdate     string    `json:"onUpdate,omitempty"`
}

type Reference struct {
	Table  string `json:"table"`
	Column string `json:"column"`
}

// DefaultValue is a column default. In JSON it may be written as a string,
// number or boolean ("now()", 0, true); it is always stored as its text form.
// A JSON null means "no default" and decodes to a nil *DefaultValue.
type DefaultValue string

func (d *DefaultValue) UnmarshalJSON(data []byte) error {
	data = bytes.TrimSpace(data)
	if len(data) == 0 {
		return errors.New("empty default value")
	}
	switch data[0] {
	case '"':
		var s string
		if err := json.Unmarshal(data, &s); err != nil {
			return err
		}
		*d = DefaultValue(s)
	case 't', 'f':
		var b bool
		if err := json.Unmarshal(data, &b); err != nil {
			return err
		}
		*d = DefaultValue(strconv.FormatBool(b))
	case 'n':
		// "null" should be handled by the pointer; keep it as SQL NULL otherwise.
		*d = "NULL"
	default:
		var n json.Number
		if err := json.Unmarshal(data, &n); err != nil {
			return fmt.Errorf("default must be a string, number or boolean")
		}
		*d = DefaultValue(n.String())
	}
	return nil
}

func (s SchemaData) Value() (driver.Value, error) {
	if s.Tables == nil {
		s.Tables = []Table{}
	}
	return json.Marshal(s)
}

func (s *SchemaData) Scan(value interface{}) error {
	switch v := value.(type) {
	case []byte:
		return json.Unmarshal(v, s)
	case string:
		return json.Unmarshal([]byte(v), s)
	case nil:
		*s = SchemaData{Tables: []Table{}}
		return nil
	default:
		return fmt.Errorf("unsupported type for SchemaData: %T", value)
	}
}
