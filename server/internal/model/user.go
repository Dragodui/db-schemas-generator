package model

import "time"

type User struct {
	ID              int        `gorm:"autoIncrement;primaryKey" json:"id"`
	Email           string     `gorm:"size:64;not null;unique" json:"email"`
	EmailVerified   bool       `gorm:"default:false" json:"-"`
	VerifyToken     *string    `json:"-"`
	VerifyExpiresAt *time.Time `json:"-"`
	ResetToken      *string    `json:"-"`
	ResetExpiresAt  *time.Time `json:"-"`
	Name            string     `gorm:"size:64;not null" json:"name"`
	PasswordHash    string     `gorm:"not null" json:"-"`
	CreatedAt       time.Time  `gorm:"autoCreateTime" json:"created_at"`
}
