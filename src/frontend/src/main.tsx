import React from 'react'
import { createRoot } from 'react-dom/client'

import '@fontsource-variable/roboto-flex'
import './style.css'
import './ui/register'
import './styles/m3.css'
import './styles/home.css'
import './styles/logs.css'
import './styles/settings.css'
import './styles/panel.css'
import App from './App'

const container = document.getElementById('root')
const root = createRoot(container!)
root.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
