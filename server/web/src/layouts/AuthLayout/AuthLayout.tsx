import { PRODUCT } from 'src/lib/product'

type AuthLayoutProps = {
  children?: React.ReactNode
}

const AuthLayout = ({ children }: AuthLayoutProps) => {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background px-4 py-10">
      <div className="w-full max-w-sm">{children}</div>
      <p className="mt-8 max-w-sm text-center text-xs text-muted-foreground">
        {PRODUCT.displayName} is currently available as a{' '}
        <a
          href="/terms/tou"
          className="underline hover:text-foreground"
        >
          beta service
        </a>{' '}
        in English only.
      </p>
    </div>
  )
}

export default AuthLayout
