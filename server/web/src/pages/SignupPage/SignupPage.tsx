import { Link, Redirect, routes } from '@redwoodjs/router'
import { MetaTags } from '@redwoodjs/web'

import { useAuth } from 'src/auth'
import SignupForm from 'src/components/SignupForm'
import useSearchParams from 'src/hooks/useSearchParams'
import { safeRedirect } from 'src/lib/safeRedirect'

const SignupPage = () => {
  const [{ phone, redirectTo }] = useSearchParams()
  const { currentUser, loading, isAuthenticated } = useAuth()

  if (isAuthenticated && currentUser?.memberOf?.length) {
    return <Redirect to={safeRedirect(redirectTo, routes.projects())} />
  }

  return (
    <>
      <MetaTags title="Login" description="Login page" />
      <SignupForm redirectTo={redirectTo} phone={decodeURIComponent(phone)} />
    </>
  )
}

export default SignupPage
