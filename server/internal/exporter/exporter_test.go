package exporter

import (
	"encoding/json"
	"strings"
	"testing"

	"github.com/Dragodui/db-schemas-generator/internal/model"
)

const sampleJSON = `{
  "tables": [
    {
      "name": "posts",
      "columns": [
        {"name": "id", "type": "SERIAL", "primaryKey": true},
        {"name": "user_id", "type": "INTEGER", "notNull": true},
        {"name": "title", "type": "VARCHAR", "length": 200, "notNull": true},
        {"name": "price", "type": "DECIMAL(10, 2)", "default": 0},
        {"name": "published", "type": "BOOLEAN", "default": false},
        {"name": "status", "type": "ENUM", "enumValues": ["draft", "it's live"], "default": "draft"},
        {"name": "created_at", "type": "TIMESTAMP", "default": "CURRENT_TIMESTAMP", "notNull": true}
      ],
      "foreignKeys": [
        {"column": "user_id", "references": {"table": "users", "column": "id"}, "onDelete": "cascade"}
      ]
    },
    {
      "name": "users",
      "columns": [
        {"name": "id", "type": "INT", "primaryKey": true, "autoIncrement": true},
        {"name": "email", "type": "VARCHAR", "unique": true, "notNull": true},
        {"name": "bio", "type": "TEXT"}
      ]
    }
  ]
}`

func sample(t *testing.T) model.SchemaData {
	t.Helper()
	var s model.SchemaData
	if err := json.Unmarshal([]byte(sampleJSON), &s); err != nil {
		t.Fatalf("unmarshal: %v", err)
	}
	return s
}

func mustContain(t *testing.T, out string, parts ...string) {
	t.Helper()
	for _, p := range parts {
		if !strings.Contains(out, p) {
			t.Errorf("output missing %q\n---\n%s", p, out)
		}
	}
}

func TestExportPostgres(t *testing.T) {
	out, err := Export(sample(t), FormatPostgres)
	if err != nil {
		t.Fatal(err)
	}
	mustContain(t, out,
		`CREATE TYPE "posts_status_enum" AS ENUM ('draft', 'it''s live');`,
		`"id" SERIAL`,
		`"title" VARCHAR(200) NOT NULL`,
		`"price" NUMERIC(10,2) DEFAULT 0`,
		`"published" BOOLEAN DEFAULT FALSE`,
		`"status" "posts_status_enum" DEFAULT 'draft'`,
		`"created_at" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP`,
		`"email" VARCHAR NOT NULL UNIQUE`,
		`ALTER TABLE "posts" ADD CONSTRAINT "fk_posts_user_id" FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE CASCADE;`,
	)
}

func TestExportMySQL(t *testing.T) {
	out, err := Export(sample(t), FormatMySQL)
	if err != nil {
		t.Fatal(err)
	}
	mustContain(t, out,
		"`id` INT NOT NULL AUTO_INCREMENT",
		"`title` VARCHAR(200) NOT NULL",
		"`email` VARCHAR(255) NOT NULL UNIQUE",
		"`published` TINYINT(1) DEFAULT 0",
		"`status` ENUM('draft', 'it''s live') DEFAULT 'draft'",
		"ENGINE=InnoDB",
		"ALTER TABLE `posts` ADD CONSTRAINT `fk_posts_user_id` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE;",
	)
}

func TestExportMongo(t *testing.T) {
	out, err := Export(sample(t), FormatMongo)
	if err != nil {
		t.Fatal(err)
	}
	mustContain(t, out,
		`db.createCollection("posts", {`,
		`required: ["id", "user_id", "title", "created_at"]`,
		`bsonType: ["string", "null"]`,
		`db.getCollection("users").createIndex({ "email": 1 }, { unique: true });`,
	)
}

func TestIdentifierEscaping(t *testing.T) {
	data := model.SchemaData{Tables: []model.Table{{
		Name:    "we`ird\"name",
		Columns: []model.Column{{Name: "x", Type: "INT"}},
	}}}
	my, _ := Export(data, FormatMySQL)
	pg, _ := Export(data, FormatPostgres)
	mustContain(t, my, "CREATE TABLE `we``ird\"name`")
	mustContain(t, pg, `CREATE TABLE "we`+"`"+`ird""name"`)
}

func TestValidate(t *testing.T) {
	cases := map[string]string{
		"no tables":     `{"tables": []}`,
		"dup table":     `{"tables": [{"name":"a","columns":[{"name":"x","type":"INT"}]},{"name":"a","columns":[{"name":"x","type":"INT"}]}]}`,
		"no columns":    `{"tables": [{"name":"a","columns":[]}]}`,
		"bad type":      `{"tables": [{"name":"a","columns":[{"name":"x","type":"INT); DROP TABLE x; --"}]}]}`,
		"enum no vals":  `{"tables": [{"name":"a","columns":[{"name":"x","type":"ENUM"}]}]}`,
		"fk bad table":  `{"tables": [{"name":"a","columns":[{"name":"x","type":"INT"}],"foreignKeys":[{"column":"x","references":{"table":"b","column":"id"}}]}]}`,
		"fk bad column": `{"tables": [{"name":"a","columns":[{"name":"x","type":"INT"}],"foreignKeys":[{"column":"y","references":{"table":"a","column":"x"}}]}]}`,
		"fk bad action": `{"tables": [{"name":"a","columns":[{"name":"x","type":"INT"}],"foreignKeys":[{"column":"x","references":{"table":"a","column":"x"},"onDelete":"DROP"}]}]}`,
		"autoinc text":  `{"tables": [{"name":"a","columns":[{"name":"x","type":"TEXT","autoIncrement":true}]}]}`,
	}
	for name, js := range cases {
		t.Run(name, func(t *testing.T) {
			var s model.SchemaData
			if err := json.Unmarshal([]byte(js), &s); err != nil {
				t.Fatal(err)
			}
			if err := Validate(s); err == nil {
				t.Error("expected validation error")
			}
		})
	}
}

func TestUnsupportedFormat(t *testing.T) {
	if _, err := Export(sample(t), "oracle"); err == nil {
		t.Error("expected error")
	}
}
