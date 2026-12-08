import { StrictMode, lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './main.css'
import './styles/popups.css'
import Landing from './Landing'
// Guest contract page: only loaded for /contract-access/<token> links.
const ContractAccess = lazy(() => import('./components/dashboard/ContractAccess'))
// Signing page: only loaded for /sign/<token> links mailed to signers.
const SignPage = lazy(() => import('./components/signing/SignPage'))
// Return page after MitID (Signits redirect_url) for direct Signits contracts.
const MitidDone = lazy(() => import('./components/signing/MitidDone'))
// Public legal pages (Terms, Privacy, DPA, Sub-processors, Cookies).
const LegalPage = lazy(() => import('./legal/LegalPage'))
// "Forgot password" link: choose a new password.
const ResetPassword = lazy(() => import('./components/auth/ResetPassword'))
import { I18nProvider } from './i18n'
import AppErrorBoundary from './components/AppErrorBoundary'
import DialogHost from './components/dialog/DialogHost'

// Links mailed to senders without an account open their contract directly,
// skipping the landing page.
const isContractAccessPage = /^\/contract-access\/[^/]+\/?$/.test(
  window.location.pathname
)

const isSignPage = /^\/sign\/[^/]+\/?$/.test(window.location.pathname)

const isMitidDonePage = /^\/mitid-done\/?$/.test(window.location.pathname)

const isResetPage = /^\/reset-password\/[^/]+\/?$/.test(window.location.pathname)

const isLegalPage = /^\/(terms|privacy|dpa|subprocessors|cookies)\/?$/.test(window.location.pathname)

createRoot(document.getElementById('root')).render(
    <StrictMode>
      <AppErrorBoundary>
      <I18nProvider>
        {isResetPage ? (
          <Suspense fallback={null}>
            <ResetPassword />
          </Suspense>
        ) : isLegalPage ? (
          <Suspense fallback={null}>
            <LegalPage />
          </Suspense>
        ) : isMitidDonePage ? (
          <Suspense fallback={null}>
            <MitidDone />
          </Suspense>
        ) : isSignPage ? (
          <Suspense fallback={null}>
            <SignPage />
          </Suspense>
        ) : isContractAccessPage ? (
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
