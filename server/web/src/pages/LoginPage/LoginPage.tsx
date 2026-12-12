import { Link, Redirect, routes } from '@redwoodjs/router'
import { MetaTags } from '@redwoodjs/web'

import { useAuth } from 'src/auth'
import LoginForm from 'src/components/LoginForm'
import useSearchParams from 'src/hooks/useSearchParams'
import { safeRedirect } from 'src/lib/safeRedirect'

const LoginPage = () => {
  const [{ redirectTo }] = useSearchParams()
  const { loading, isAuthenticated } = useAuth()

  if (isAuthenticated) {
    return <Redirect to={safeRedirect(redirectTo, routes.projects())} />
  }

  return (
    <>
      <MetaTags title="Login" description="Login page" />
      <LoginForm redirectTo={redirectTo} />
    </>
  )
}

export default LoginPage
