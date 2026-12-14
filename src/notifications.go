package main

import (
	"sort"
	"strconv"
	"strings"
	"time"
)

// Порт парсера NotifyDump.cs: разбирает живой вывод
//   adb shell dumpsys notification --noredact
// Реальный формат (Samsung R5GYA1T8JAH):
//   NotificationRecord(0x...: pkg=com.example user=... id=... ...)
//     tickerText=null | tickerText=Работа
//     notification=
//           ...
//           extras={
//               android.title=String (Заголовок)   | android.title=null
//               android.text=String (текст)        | android.text=null | String ()
//               android.bigText=String (...) / android.subText=...
//           }
//     mCreationTimeMs=1796937756031(2026-12-11 00:22:36.031+0300)
// Конец списка активных записей: строка «History Notification List:».

type noteEntry struct {
	pkg   string
	title string
	text  string
	when  string
	ms    int64
}

// NotificationsDump возвращает активные уведомления устройства,
// отсортированные от свежих к старым.
func (a *App) NotificationsDump(serial string) []map[string]string {
	defer guard("NotificationsDump")()
	serial = strings.TrimSpace(serial)
	result := []map[string]string{}
	if serial == "" {
		return result
	}
	out, err := adbShell(serial, 15*time.Second, "dumpsys notification --noredact")
	if err != nil && strings.TrimSpace(out) == "" {
		return result
	}
	notes := parseNotifyDump(out)
	sort.SliceStable(notes, func(i, j int) bool { return notes[i].ms > notes[j].ms })
	for _, n := range notes {
		result = append(result, map[string]string{
			"pkg":   n.pkg,
			"title": n.title,
			"text":  n.text,
			"when":  n.when,
		})
	}
	return result
}

// NotificationsCopyAll возвращает сырой дамп уведомлений как текст
// (фронт кладёт его в буфер обмена для кнопки «Копировать всё»).
func (a *App) NotificationsCopyAll(serial string) string {
	defer guard("NotificationsCopyAll")()
	serial = strings.TrimSpace(serial)
	if serial == "" {
		return ""
	}
	out, err := adbShell(serial, 15*time.Second, "dumpsys notification --noredact")
	if err != nil && strings.TrimSpace(out) == "" {
		return "Не удалось получить дамп уведомлений: " + err.Error()
	}
	return out
}

func parseNotifyDump(output string) []noteEntry {
	lines := strings.Split(strings.ReplaceAll(output, "\r", ""), "\n")
	items := []noteEntry{}
	inRecord := false
	inExtras := false
	pkg, title, text, big, sub, ticker, when := "", "", "", "", "", "", ""
	var ms int64
	flush := func() {
		if e, ok := makeNote(pkg, title, pickText(text, big, sub, ticker), when, ms); ok {
			items = append(items, e)
		}
	}
	for i := 0; i < len(lines); i++ {
		t := strings.TrimSpace(lines[i])
		isHistory := strings.HasPrefix(t, "History Notification List")
		isRecord := strings.HasPrefix(t, "NotificationRecord(")
		if isHistory || isRecord {
			if inRecord {
				flush()
			}
			inExtras = false
			if isHistory {
				break
			}
			inRecord = true
			pkg, title, text, big, sub, ticker, when = "", "", "", "", "", "", ""
			ms = 0
			if p := strings.Index(t, "pkg="); p >= 0 {
				s := p + 4
				e := s
				for e < len(t) && t[e] != ' ' && t[e] != '\t' {
					e++
				}
				pkg = t[s:e]
			}
			continue
		}
		if !inRecord {
			continue
		}
		if !inExtras && strings.HasPrefix(t, "mCreationTimeMs=") {
			when, ms = extractTime(t)
			continue
		}
		if !inExtras && strings.HasPrefix(t, "tickerText=") {
			v := t[len("tickerText="):]
			if v == "null" {
				ticker = ""
			} else if strings.HasPrefix(v, "String (") || strings.HasPrefix(v, "CharSequence (") {
				j := i
				ticker = readValue(v[strings.Index(v, "(")+1:], lines, &j)
				i = j
			} else {
				ticker = v
			}
			continue
		}
		if t == "extras={" || strings.HasSuffix(t, "extras={") {
			inExtras = true
			continue
		}
		if inExtras && t == "}" {
			inExtras = false
			continue
		}
		if inExtras {
			eq := strings.Index(t, "=")
			if eq <= 0 {
				continue
			}
			key := t[:eq]
			isTitle := key == "android.title"
			isText := key == "android.text"
			isBig := key == "android.bigText"
			isSub := key == "android.subText"
			if !isTitle && !isText && !isBig && !isSub {
				continue
			}
			v := t[eq+1:]
			if v == "null" {
				continue
			}
			if !strings.HasPrefix(v, "String (") && !strings.HasPrefix(v, "CharSequence (") {
				continue
			}
			k := i
			val := readValue(v[strings.Index(v, "(")+1:], lines, &k)
			i = k
			switch {
			case isTitle:
				if title == "" {
					title = val
				}
			case isText:
				if text == "" {
					text = val
				}
			case isBig:
				if big == "" {
					big = val
				}
			default:
				if sub == "" {
					sub = val
				}
			}
		}
	}
	if inRecord {
		flush()
	}
	return items
}

// readValue читает значение вида "String (текст)" с учётом вложенных скобок;
// значение может занимать несколько строк вывода.
func readValue(first string, lines []string, i *int) string {
	var sb strings.Builder
	depth := 1
	for _, ch := range first {
		if ch == '(' {
			depth++
		} else if ch == ')' {
			depth--
			if depth == 0 {
				return sb.String()
			}
		}
		sb.WriteRune(ch)
	}
	for depth > 0 && *i+1 < len(lines) {
		*i++
		sb.WriteByte('\n')
		for _, ch := range lines[*i] {
			if ch == '(' {
				depth++
			} else if ch == ')' {
				depth--
				if depth == 0 {
					return sb.String()
				}
			}
			sb.WriteRune(ch)
		}
	}
	return sb.String()
}

func pickText(a, b, c, d string) string {
	if a != "" {
		return a
	}
	if b != "" {
		return b
	}
	if c != "" {
		return c
	}
	return d
}

func makeNote(pkg, title, text, when string, ms int64) (noteEntry, bool) {
	if pkg == "" {
		return noteEntry{}, false
	}
	ti := cleanText(title)
	tx := cleanText(text)
	if ti == "" && tx == "" {
		return noteEntry{}, false
	}
	if ti == "" {
		ti = pkg
	}
	return noteEntry{pkg: pkg, title: ti, text: tx, when: when, ms: ms}, true
}

func cleanText(s string) string {
	v := strings.TrimSpace(s)
	if v == "" || v == "null" {
		return ""
	}
	if strings.HasPrefix(v, "[") && strings.HasSuffix(v, "]") && len(v) <= 32 {
		return ""
	}
	return v
}

// extractTime вытаскивает из "mCreationTimeMs=...(...HH:MM:SS.mmm+0300)"
// время вида "HH:MM", а также числовые миллисекунды для сортировки.
func extractTime(t string) (string, int64) {
	var ms int64
	if eq := strings.Index(t, "="); eq >= 0 {
		digits := t[eq+1:]
		if p := strings.IndexAny(digits, "( \t"); p >= 0 {
			digits = digits[:p]
		}
		if n, err := strconv.ParseInt(strings.TrimSpace(digits), 10, 64); err == nil {
			ms = n
		}
	}
	a := strings.Index(t, "(")
	b := -1
	if a >= 0 {
		b = strings.Index(t[a:], ")")
		if b >= 0 {
			b += a
		}
	}
	if a < 0 || b <= a {
		return "", ms
	}
	s := t[a+1 : b]
	sp := strings.Index(s, " ")
	if sp < 0 || sp+1 >= len(s) {
		return "", ms
	}
	s = s[sp+1:]
	if dot := strings.Index(s, "."); dot > 0 {
		s = s[:dot]
	}
	if len(s) >= 5 {
		s = s[:5]
	}
	return s, ms
}
