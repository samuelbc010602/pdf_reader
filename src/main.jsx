import { StrictMode, lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './main.css'
import './styles/popups.css'
import Landing from './Landing'
// Guest contract page: only loaded for /contract-access/<token> links.
const ContractAccess = lazy(() => import('./components/dashboard/ContractAccess'))
import { I18nProvider } from './i18n'
import AppErrorBoundary from './components/AppErrorBoundary'
import DialogHost from './components/dialog/DialogHost'

// Links mailed to senders without an account open their contract directly,
// skipping the landing page.
const isContractAccessPage = /^\/contract-access\/[^/]+\/?$/.test(
  window.location.pathname
)

createRoot(document.getElementById('root')).render(
    <StrictMode>
      <AppErrorBoundary>
      <I18nProvider>
        {isContractAccessPage ? (
          <Suspense fallback={null}>
            <ContractAccess />
          </Suspense>
        ) : (
          <div className="container">
          <Landing />
          </div>
        )}
        {/* Site-native confirm / alert dialogs (components/dialog) */}
        <DialogHost />
      </I18nProvider>
      </AppErrorBoundary>
    </StrictMode>,
)
