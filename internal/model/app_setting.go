package model

import "time"

type AppSetting struct {
	Key       string    `json:"key" gorm:"primaryKey;size:160"`
	Value     string    `json:"value" gorm:"type:text;not null"`
	CreatedAt time.Time `json:"createdAt"`
	UpdatedAt time.Time `json:"updatedAt"`
}

func (AppSetting) TableName() string {
	return "app_settings"
}
