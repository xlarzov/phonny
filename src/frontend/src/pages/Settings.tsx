import { useEffect, useState } from 'react'

import { Ping, OpenAppFolder, ClearAppData, ResetIcons } from '../wailsjs/go/main/App'
import { Button, Segmented } from '../ui/M3'
import { MaterialSymbol } from '../components/MaterialSymbol'
import { ACCENTS } from '../App'

type Theme = 'light' | 'dark'

export type SettingsProps = {
  theme?: Theme
  onTheme?: (next: Theme) => void
  accent?: string
  onAccent?: (next: string) => void
}

type PingState = 'checking' | 'ok' | 'fail'

export default function Settings({
  theme = 'dark',
  onTheme,
  accent = '#4f8cff',
  onAccent,
}: SettingsProps) {
  const [ping, setPing] = useState<PingState>('checking')
  const [dataMsg, setDataMsg] = useState('')

  useEffect(() => {
    let alive = true
    void (async () => {
      try {
        await Ping()
        if (alive) setPing('ok')
      } catch {
        if (alive) setPing('fail')
      }
    })()
    return () => {
      alive = false
    }
  }, [])

  const pickTheme = (next: Theme) => {
    localStorage.setItem('phonny-theme', next)
    onTheme?.(next)
  }

  const pickAccent = (hex: string) => {
    localStorage.setItem('phonny-accent', hex)
    onAccent?.(hex)
  }

  return (
    <div className="page stPage">
      <section className="stCard">
        <div className="stCardHead">
          <span className="stIcon">
            <MaterialSymbol name="colorize" />
          </span>
          <h3 className="stCardTitle">Акцентный цвет</h3>
        </div>
        <p className="stCardLead">Палитра перестраивается мгновенно</p>
        <div className="stAccentSwatches" role="radiogroup" aria-label="Акцентный цвет">
          {ACCENTS.map(({ name, hex }) => (
            <button
              key={hex}
              type="button"
              role="radio"
              aria-checked={accent === hex}
              title={name}
              className={accent === hex ? 'stAccentSwatch selected' : 'stAccentSwatch'}
              style={{ background: hex }}
              onClick={() => pickAccent(hex)}
            />
          ))}
        </div>
      </section>

      <section className="stCard">
        <div className="stCardHead">
          <span className="stIcon">
            <MaterialSymbol name="palette" />
          </span>
          <h3 className="stCardTitle">Тема</h3>
        </div>
        <p className="stCardLead">Мгновенно применяется</p>
        <Segmented
          value={theme}
          onChange={(v) => pickTheme(v)}
          options={[
            { value: 'light', label: 'Светлая', icon: 'sun' },
            { value: 'dark', label: 'Тёмная', icon: 'moon' },
          ]}
          ariaLabel="Тема оформления"
          className="stTabs"
        />
      </section>

      <section className="stCard">
        <div className="stCardHead">
          <span className="stIcon">
            <MaterialSymbol name="info" />
          </span>
          <h3 className="stCardTitle">О программе</h3>
        </div>
        <p className="stCardLead">Управление Android через adb</p>
        <dl className="stPhonnyAbout">
          <div className="stPhonnyRow">
            <dt>Приложение</dt>
            <dd>Phonny</dd>
          </div>
          <div className="stPhonnyRow">
            <dt>Версия</dt>
            <dd>1.0.0</dd>
          </div>
          <div className="stPhonnyRow">
            <dt>Основа</dt>
            <dd>Based on Kabosu UI (GPL-3.0)</dd>
          </div>
        </dl>
        <span className="stPhonnyStatus" data-state={ping}>
          Бэкенд:{' '}
          {ping === 'ok' ? 'работает' : ping === 'fail' ? 'недоступен' : 'проверка…'}
        </span>
        <div className="stDataActions">
          <Button
            variant="tonal"
            icon="folderOpen"
            onClick={() => {
              void OpenAppFolder()
            }}
          >
            Открыть папку приложения
          </Button>
          <Button
            variant="tonal"
            icon="delete"
            onClick={() => {
              if (window.confirm('Очистить временные данные Phonny? (скриншоты, записи, загрузки, APK, логи)')) {
                void ClearAppData().then((r) => setDataMsg(r || 'Временные данные очищены'))
              }
            }}
          >
            Очистить данные
          </Button>
          <Button
            variant="tonal"
            icon="refresh"
            onClick={() => {
              void ResetIcons().then((r) => setDataMsg(r || 'Кэш иконок сброшен'))
            }}
          >
            Сбросить иконки
          </Button>
        </div>
        {dataMsg ? <span className="stPhonnyStatus">{dataMsg}</span> : null}
      </section>
    </div>
  )
}
