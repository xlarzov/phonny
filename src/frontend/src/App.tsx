import { useState, type ComponentType } from 'react'
import { createPortal } from 'react-dom'
import { motion } from 'motion/react'
import { Backdrop } from './components/Backdrop'
import { AppChrome } from './components/AppChrome'
import logo from './assets/logo.png'
import { ConfirmProvider } from './components/ConfirmProvider'
import { MaterialSymbol, type MaterialSymbolName } from './components/MaterialSymbol'
import Device from './pages/Device'
import Files from './pages/Files'
import Logs from './pages/Logs'
import Apps from './pages/Apps'
import Tools from './pages/Tools'
import Scrcpy from './pages/Scrcpy'
import Notifications from './pages/Notifications'
import Settings, { type SettingsProps } from './pages/Settings'

type Screen =
  | 'device'
  | 'apps'
  | 'files'
  | 'logs'
  | 'notifications'
  | 'tools'
  | 'scrcpy'
  | 'settings'
type Theme = NonNullable<SettingsProps['theme']>
export type PageProps = SettingsProps & {
  serial?: string
  onSerialChange?: (s: string) => void
}

// 8 пресетов акцентного цвета; палитру строит <m3e-theme> от сида
export const ACCENTS: { name: string; hex: string }[] = [
  { name: 'Синий', hex: '#4f8cff' },
  { name: 'Красный', hex: '#ef5350' },
  { name: 'Фиолетовый', hex: '#9c6ade' },
  { name: 'Зелёный', hex: '#43b581' },
  { name: 'Оранжевый', hex: '#f59e42' },
  { name: 'Бирюзовый', hex: '#2ec4c4' },
  { name: 'Розовый', hex: '#e561a8' },
  { name: 'Серый', hex: '#8a919c' },
]

const NAV_DEFS: { id: Screen; label: string; Icon: MaterialSymbolName }[] = [
  { id: 'device', label: 'Устройство', Icon: 'devices' },
  { id: 'apps', label: 'Приложения', Icon: 'apps' },
  { id: 'files', label: 'Файлы', Icon: 'folder' },
  { id: 'notifications', label: 'Уведомления', Icon: 'notifications' },
  { id: 'logs', label: 'Logcat', Icon: 'logs' },
  { id: 'tools', label: 'Инструменты', Icon: 'advanced' },
  { id: 'scrcpy', label: 'Scrcpy', Icon: 'cast' },
]

const NAV_FOOTER_DEFS: { id: Screen; label: string; Icon: MaterialSymbolName }[] = [
  { id: 'settings', label: 'Настройки', Icon: 'settings' },
]

// Страницы, не требующие пропсов, совместимы с ComponentType<PageProps>,
// а Settings получает тему напрямую через эту же карту.
const PAGES: Record<Screen, ComponentType<PageProps>> = {
  device: Device,
  apps: Apps,
  files: Files,
  logs: Logs,
  notifications: Notifications,
  tools: Tools,
  scrcpy: Scrcpy,
  settings: Settings,
}

export default function App() {
  const [screen, setScreen] = useState<Screen>('device')
  const [serial, setSerial] = useState('')
  const [theme, setTheme] = useState<Theme>(
    () => (localStorage.getItem('phonny-theme') as Theme) || 'dark',
  )
  const [accent, setAccent] = useState(
    () => localStorage.getItem('phonny-accent') || '#4f8cff',
  )
  const ScreenPage = PAGES[screen]

  return (
    <>
      {/* m3e-theme — единственный источник --md-sys-color-* для всей палитры
          (включая меню и диалоги, которые порталит в body) */}
      {createPortal(
        <m3e-theme
          color={accent}
          scheme={theme}
          variant="tonal-spot"
          motion="expressive"
        />,
        document.body,
      )}
      <div className="shell" data-theme={theme}>
        <Backdrop />
        <aside className="nav" data-mode="drawer">
          <div className="navBrand" title="Phonny">
            <span className="navBrandLogo">
              <img src={logo} width="52" height="52" alt="" style={{ borderRadius: 0 }} />
            </span>
            <strong>Phonny</strong>
          </div>
          <nav className="navList" aria-label="Навигация">
            {NAV_DEFS.map(({ id, label, Icon }) => {
              const active = screen === id
              return (
                <button
                  key={id}
                  type="button"
                  className={active ? 'navItem active' : 'navItem'}
                  title={label}
                  aria-current={active ? 'page' : undefined}
                  onClick={() => setScreen(id)}
                >
                  <span className="navPill">
                    {active ? (
                      <motion.span
                        className="navIndicator"
                        layoutId="nav-indicator"
                        transition={{ type: 'spring', stiffness: 520, damping: 38 }}
                      />
                    ) : null}
                    <span className="navIcon">
                      <MaterialSymbol name={Icon} />
                    </span>
                    <span className="navLabel">{label}</span>
                  </span>
                </button>
              )
            })}
          </nav>
          <nav className="navList navFooter" aria-label="Служебное меню">
            {NAV_FOOTER_DEFS.map(({ id, label, Icon }) => {
              const active = screen === id
              return (
                <button
                  key={id}
                  type="button"
                  className={active ? 'navItem active' : 'navItem'}
                  title={label}
                  aria-current={active ? 'page' : undefined}
                  onClick={() => setScreen(id)}
                >
                  <span className="navPill">
                    <span className="navIcon">
                      <MaterialSymbol name={Icon} />
                    </span>
                    <span className="navLabel">{label}</span>
                  </span>
                </button>
              )
            })}
          </nav>
        </aside>
        <div className="workspace">
          <AppChrome screen={screen} />
          <main className="content">
            <div className="screenView">
              <ScreenPage
                theme={theme}
                onTheme={setTheme}
                accent={accent}
                onAccent={setAccent}
                serial={serial}
                onSerialChange={setSerial}
              />
            </div>
          </main>
        </div>
      </div>
      <ConfirmProvider />
    </>
  )
}
