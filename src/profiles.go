package main

// runProfileCmds выполняет команды последовательно, копит ошибки и
// возвращает первую ошибку, только если упали все команды
func runProfileCmds(serial string, cmds []string) string {
	failed := 0
	firstErr := ""
	for _, c := range cmds {
		if err := shellFail(serial, c); err != "" {
			failed++
			if firstErr == "" {
				firstErr = err
			}
		}
	}
	if failed == len(cmds) {
		return firstErr
	}
	return ""
}

// ApplyProfile применяет профиль настроек устройства ("night", "work", "game")
func (a *App) ApplyProfile(serial, profile string) string {
	defer guard("ApplyProfile")()
	animKeys := []string{
		"window_animation_scale",
		"transition_animation_scale",
		"animator_duration_scale",
	}
	switch profile {
	case "night":
		cmds := []string{
			"settings put global screen_brightness 40",
			"settings put system screen_brightness 40",
			"cmd uimode night yes",
			"settings put system screen_off_timeout 60000",
			"settings put secure doze_always_on 1",
		}
		for _, k := range animKeys {
			cmds = append(cmds, "settings put global "+k+" 1")
		}
		return runProfileCmds(serial, cmds)
	case "work":
		cmds := []string{
			"settings put system screen_brightness 180",
			"cmd uimode night no",
			"settings put system screen_off_timeout 120000",
			"settings put secure doze_always_on 0",
		}
		for _, k := range animKeys {
			cmds = append(cmds, "settings put global "+k+" 1")
		}
		return runProfileCmds(serial, cmds)
	case "game":
		cmds := []string{
			"settings put system screen_brightness 255",
			"cmd uimode night no",
			"settings put system screen_off_timeout 2147483647",
		}
		for _, k := range animKeys {
			cmds = append(cmds, "settings put global "+k+" 0")
		}
		return runProfileCmds(serial, cmds)
	default:
		return "Неизвестный профиль"
	}
}
