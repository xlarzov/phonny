module phonnydesktop

go 1.25

require github.com/wailsapp/wails/v2 v2.12.0

require (
	git.sr.ht/~jackmordaunt/go-toast/v2 v2.0.3 // indirect
	github.com/bep/debounce v1.2.1 // indirect
	github.com/go-ole/go-ole v1.3.0 // indirect
	github.com/google/uuid v1.6.0 // indirect
	github.com/leaanthony/go-ansi-parser v1.6.1 // indirect
	github.com/leaanthony/slicer v1.6.0 // indirect
	github.com/leaanthony/u v1.1.1 // indirect
	github.com/pkg/browser v0.0.0-20240102092130-5ac0b6a4141c // indirect
	github.com/pkg/errors v0.9.1 // indirect
	github.com/rivo/uniseg v0.4.7 // indirect
	github.com/samber/lo v1.49.1 // indirect
	github.com/tkrajina/go-reflector v0.5.8 // indirect
	github.com/wailsapp/go-webview2 v1.0.22 // indirect
	github.com/wailsapp/mimetype v1.4.1 // indirect
	golang.org/x/net v0.65.0 // indirect
	golang.org/x/sys v0.51.0 // indirect
	golang.org/x/text v0.45.0 // indirect
)

replace github.com/pkg/browser => ../golibs/pkg_browser

replace github.com/jchv/go-winloader => ../golibs/go_winloader

replace golang.org/x/sys => ../golibs/x_sys

replace golang.org/x/crypto => ../golibs/x_crypto

replace golang.org/x/net => ../golibs/x_net

replace golang.org/x/text => ../golibs/x_text

replace golang.org/x/sync => ../golibs/x_sync

replace golang.org/x/term => ../golibs/x_term

replace git.sr.ht/~jackmordaunt/go-toast/v2 => ../golibs/go-toast-v2

replace golang.org/x/tools => ../golibs/x_tools

replace golang.org/x/mod => ../golibs/x_mod

replace golang.org/x/telemetry => ../golibs/x_telemetry
