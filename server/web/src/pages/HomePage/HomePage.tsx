import { routes, Redirect } from '@redwoodjs/router'

const HomePage = () => {
  return <Redirect to={routes.projects()} />
}

export default HomePage
