import { FatalErrorBoundary, RedwoodProvider } from '@redwoodjs/web'
import { RedwoodApolloProvider } from '@redwoodjs/web/apollo'

import IdentityAuthListener from 'src/components/IdentityAuthListener/IdentityAuthListener'
import { clientConfig } from 'src/graphql'
import { handlePreloadError } from 'src/lib/chunkReload'
import { initErrorReporting } from 'src/lib/errorReporting'
import FatalErrorPage from 'src/pages/FatalErrorPage'
import Routes from 'src/Routes'

import { AuthProvider, useAuth } from './auth'

import './index.css'

// Before anything renders, so a crash during the first paint is still reported.
initErrorReporting()

// Vite fires this when a lazily imported chunk fails to load, which happens to
// every tab that was open when a deploy rewrote the chunk filenames. Recover
// here as well as in FatalErrorPage: a preload that rejects before React renders
// the page never reaches the error boundary.
window.addEventListener('vite:preloadError', handlePreloadError)

const App = () => (
  <FatalErrorBoundary page={FatalErrorPage}>
    <RedwoodProvider titleTemplate="%PageTitle | %AppTitle">
      <AuthProvider>
        <IdentityAuthListener />
        <RedwoodApolloProvider
          useAuth={useAuth}
          graphQLClientConfig={clientConfig}
        >
          <Routes />
        </RedwoodApolloProvider>
      </AuthProvider>
    </RedwoodProvider>
  </FatalErrorBoundary>
)

export default App
