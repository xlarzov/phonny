import { useEffect, useMemo, useRef, useState } from 'react'

import { EventsOn, StartLogcat, StopLogcat } from '../wailsjs/go/main/App'
import { DumpLogcat, OpenLogsFolder } from '../wailsjs/go/main/LogsDump'
import { Button, TextField } from '../ui/M3'

const MAX_LINES = 3000
const FLUSH_MS = 150

// Строка logcat -v time: "MM-DD HH:MM:SS.mmm  PID  TID LEVEL TAG: message"
const LEVEL_RE =
  /^\s*\d{2}-\d{2}\s+\d{2}:\d{2}:\d{2}\.\d+\s+\d+\s+\d+\s+([VDIWEF])\s+(\S+)\s*:/

const LEVEL_CLASS: Record<string, string> = {
  V: 'debug',
  D: 'debug',
  W: 'warn',
  E: 'error',
  F: 'error',
}

function parseFilter(raw: string) {
  const q = raw.trim()
  if (/^tag:/i.test(q)) {
    const [tag = '', level = ''] = q.slice(4).split(':')
    return {
      tag: tag.trim().toLowerCase(),
      level: level.trim().toLowerCase(),
    }
  }
  return { text: q.toLowerCase() }
}

function lineMatch(line: string) {
  return LEVEL_RE.exec(line)
}

export default function Logs({ serial }: { serial?: string }) {
  const [lines, setLines] = useState<string[]>([])
  const [running, setRunning] = useState(false)
  const [paused, setPaused] = useState(false)
  const [filter, setFilter] = useState('')
  const [status, setStatus] = useState('Остановлен')
  const [dumping, setDumping] = useState(false)
  const preRef = useRef<HTMLPreElement>(null)
  const pendingRef = useRef<string[]>([])

  useEffect(() => {
    return () => {
      // уходим со страницы — останавливаем logcat-процесс на бэкенде
      void StopLogcat()
    }
  }, [])

  useEffect(() => {
    // Входящие строки копим в ref и флашим в state раз в FLUSH_MS —
    // один setState на пачку вместо setState на каждую строку.
    const flush = () => {
      const pending = pendingRef.current
      if (!pending.length) return
      pendingRef.current = []
      setLines((prev) => {
        const next = [...prev, ...pending]
        return next.length > MAX_LINES ? next.slice(next.length - MAX_LINES) : next
      })
    }
    const off = EventsOn('logcat:line', (data: any) => {
      const chunk = typeof data === 'string' ? data : String(data ?? '')
      const parts = chunk.split(/\r?\n/).filter((l) => l.length > 0)
      if (!parts.length) return
      pendingRef.current.push(...parts)
    })
    const timer = window.setInterval(flush, FLUSH_MS)
    return () => {
      if (typeof off === 'function') off()
      window.clearInterval(timer)
    }
  }, [])

  useEffect(() => {
    if (paused) return
    const pre = preRef.current
    if (pre) pre.scrollTop = pre.scrollHeight
  }, [lines, paused])

  const shown = useMemo(() => {
    const f = parseFilter(filter)
    return lines.filter((line) => {
      if ('text' in f) {
        return !f.text || line.toLowerCase().includes(f.text)
      }
      if (f.tag) {
        const m = lineMatch(line)
        if (!m || !m[2].toLowerCase().includes(f.tag)) return false
      }
      if (f.level) {
        const m = lineMatch(line)
        if (!m || m[1].toLowerCase() !== f.level) return false
      }
      return true
    })
  }, [lines, filter])

  const live = `Живой поток: ${serial || 'по умолчанию'}`

  const start = async () => {
    try {
      await StartLogcat(serial ?? '')
      setRunning(true)
      setStatus(live)
    } catch (e) {
      setLines((prev) => [...prev, `Ошибка запуска: ${String(e)}`].slice(-MAX_LINES))
    }
  }

  const stop = async () => {
    try {
      await StopLogcat()
    } finally {
      setRunning(false)
      setStatus('Остановлен')
    }
  }

  const clear = () => {
    pendingRef.current = []
    setLines([])
    setStatus(running ? live : 'Остановлен')
  }

  const dump = async () => {
    setDumping(true)
    try {
      const res = await DumpLogcat(serial ?? '')
      const text = typeof res === 'string' ? res : String(res ?? '')
      if (/\.txt$/i.test(text)) {
        setStatus(`Дамп сохранён: ${text}`)
      } else if (text) {
        setStatus(`Ошибка дампа: ${text}`)
      }
    } catch (e) {
      setStatus(`Ошибка дампа: ${String(e)}`)
    } finally {
      setDumping(false)
    }
  }

  const openFolder = async () => {
    try {
      await OpenLogsFolder()
    } catch (e) {
      setStatus(`Ошибка: ${String(e)}`)
    }
  }

  return (
    <div className="page lgPage">
      <div className="lgHead">
        <div className="lgHeadInfo">
          <h2>Logcat</h2>
          <p className="lgStatus">
            {running ? <span className="lgLive" aria-hidden /> : null}
            <span>{running ? live : status}</span>
          </p>
        </div>
        <div className="lgHeadActions">
          <Button variant="filled" icon="play" disabled={running} onClick={() => void start()}>
            Старт
          </Button>
          <Button variant="tonal" icon="close" disabled={!running} onClick={() => void stop()}>
            Стоп
          </Button>
          <Button variant="tonal" icon="delete" onClick={clear}>
            Очистить
          </Button>
          <Button
            variant="tonal"
            icon="arrowDown"
            toggle
            selected={paused}
            title="Остановить/возобновить автоскролл лога"
            onClick={() => setPaused((p) => !p)}
          >
            Пауза автоскролла
          </Button>
          <Button variant="tonal" icon="download" busy={dumping} onClick={() => void dump()}>
            Сохранить дамп
          </Button>
          <Button variant="tonal" icon="folder" onClick={() => void openFolder()}>
            Открыть папку
          </Button>
        </div>
      </div>
      <div className="lgToolbar">
        <TextField
          value={filter}
          onChange={setFilter}
          placeholder="Фильтр (текст или tag:уровень, напр. Wifi:D)"
          className="lgSearch"
          ariaLabel="Фильтр строк лога"
          spellCheck={false}
        />
        <span className="lgCount">
          {shown.length === lines.length
            ? `${lines.length} строк`
            : `${shown.length} из ${lines.length} строк`}
        </span>
      </div>
      <pre className="lgPre" ref={preRef}>
        {shown.map((line, i) => {
          const m = lineMatch(line)
          return (
            <span
              className="lgLine"
              key={i}
              data-level={m ? LEVEL_CLASS[m[1]] || undefined : undefined}
            >
              {line}
              {'\n'}
            </span>
          )
        })}
        {!shown.length ? (filter ? 'Нет строк по фильтру.' : 'Лог пуст. Нажмите «Старт».') : null}
      </pre>
    </div>
  )
}
