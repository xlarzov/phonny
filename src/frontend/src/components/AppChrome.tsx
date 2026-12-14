import { AnimatePresence, motion } from 'motion/react'

import {
  Quit,
  WindowMinimise,
  WindowToggleMaximise,
} from '../wailsjs/runtime'
import { MaterialSymbol, type MaterialSymbolName } from './MaterialSymbol'

const TITLES: Record<string, string> = {
  device: 'Устройство',
  apps: 'Приложения',
  files: 'Файлы',
  notifications: 'Уведомления',
  logs: 'Logcat',
  tools: 'Инструменты',
  scrcpy: 'Scrcpy',
  settings: 'Настройки',
}

// Kabosu-стиль: заголовок страницы слева, кнопки окна справа.
// Сам хедер — drag-область (--wails-draggable: drag из m3.css).
export function AppChrome({ screen }: { screen: string }) {
  const title = TITLES[screen] ?? 'Phonny'
  return (
    <header className="appChrome">
      <div className="appChromeTitle">
        <AnimatePresence mode="wait" initial={false}>
          <motion.h1
            key={title}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ type: 'spring', stiffness: 500, damping: 34 }}
          >
            {title}
          </motion.h1>
        </AnimatePresence>
      </div>
      <div className="appChromeActions">
        <div className="windowControls">
          <button
            type="button"
            onClick={() => WindowMinimise()}
            aria-label="Свернуть"
            title="Свернуть"
          >
            <MaterialSymbol name={'minimize' as MaterialSymbolName} />
          </button>
          <button
            type="button"
            onClick={() => void WindowToggleMaximise()}
            aria-label="Развернуть"
            title="Развернуть"
          >
            <MaterialSymbol name={'maximize' as MaterialSymbolName} />
          </button>
          <button
            className="windowClose"
            type="button"
            onClick={() => Quit()}
            aria-label="Закрыть"
            title="Закрыть"
          >
            <MaterialSymbol name={'close' as MaterialSymbolName} />
          </button>
        </div>
      </div>
    </header>
  )
}
