package model

import "time"

type Match struct {
	ID           uint   `gorm:"primaryKey"`
	Difficulty   string `gorm:"not null"`
	Status       string `gorm:"not null"`
	MovesJSON    string `gorm:"not null"`
	BranchesJSON string `gorm:"not null"`
	PlyCount     int    `gorm:"not null"`
	Version      uint   `gorm:"not null"`
	CreatedAt    time.Time
	UpdatedAt    time.Time
}
