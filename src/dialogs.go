package main

import "github.com/wailsapp/wails/v2/pkg/runtime"

// ConfirmDialog — нативное окно вопроса Windows (Да/Нет) через Wails runtime.
// Возвращает true, только если нажали «Да».
func (a *App) ConfirmDialog(title, message string) bool {
	res, _ := runtime.MessageDialog(a.ctx, runtime.MessageDialogOptions{
		Type:          runtime.QuestionDialog,
		Title:         title,
		Message:       message,
		Buttons:       []string{"Да", "Нет"},
		DefaultButton: "Нет",
		CancelButton:  "Нет",
	})
	return res == "Да" || res == "Yes"
}

// InfoDialog — нативное информационное окно Windows.
func (a *App) InfoDialog(title, message string) {
	_, _ = runtime.MessageDialog(a.ctx, runtime.MessageDialogOptions{
		Type:    runtime.InfoDialog,
		Title:   title,
		Message: message,
		Buttons: []string{"ОК"},
	})
}
