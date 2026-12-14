// Package toast — минимальный стаб API go-toast для сборки wails.
// Уведомления не используются: Push() — no-op.
package toast

type ActivationType int

const (
	Default ActivationType = iota
	Foreground
	SuppressPopup
)

type AppData struct {
	AppID         string
	GUID          string
	IconPath      string
	ActivationExe string
}

type UserData struct {
	Key   string
	Value string
}

type Action struct {
	Content   string
	Arguments string
	InputID   string
}

type Input struct {
	ID          string
	Placeholder string
}

type Notification struct {
	Title               string
	Body                string
	ActivationType      ActivationType
	ActivationArguments string
	Actions             []Action
	Inputs              []Input
	Icon                string
}

var (
	appData           AppData
	activationCallback func(args string, data []UserData)
)

func SetAppData(d AppData) { appData = d }

func SetActivationCallback(cb func(args string, data []UserData)) {
	activationCallback = cb
}

func (n Notification) Push() error { return nil }
