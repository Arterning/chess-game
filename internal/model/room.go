package model

type Room struct {
	Code       string `gorm:"primaryKey"`
	MatchID    uint   `gorm:"not null;uniqueIndex"`
	RedKey     string `gorm:"not null"`
	BlackKey   string `gorm:"not null"`
	Revision   uint   `gorm:"not null"`
	RedReady   bool
	BlackReady bool
}
