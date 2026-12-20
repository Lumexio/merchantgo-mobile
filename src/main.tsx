import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { I18nProvider } from './i18n'
import { UIHost } from './components/ui'
import { TerminalPaymentHost } from './components/TerminalPayment'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <I18nProvider>
      <App />
      <UIHost />
      <TerminalPaymentHost />
    </I18nProvider>
  </StrictMode>,
)
