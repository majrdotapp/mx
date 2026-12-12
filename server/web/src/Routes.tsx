// In this file, all Page components from 'src/pages` are auto-imported. Nested
// directories are supported, and should be uppercase. Each subdirectory will be
// prepended onto the component name.
//
// Examples:
//
// 'src/pages/HomePage/HomePage.js'         -> HomePage
// 'src/pages/Admin/BooksPage/BooksPage.js' -> AdminBooksPage

import { Router, Route, Set } from '@redwoodjs/router'

import { ArtistProvider } from 'src/contexts/ArtistContext'
import { EnvironmentProvider } from 'src/contexts/EnvironmentContext'
import AuthLayout from 'src/layouts/AuthLayout/AuthLayout'
import DashboardLayout from 'src/layouts/DashboardLayout/DashboardLayout'

import { useAuth } from './auth'

const Routes = () => {
  return (
    <Router useAuth={useAuth}>
      <Route path="/terms/tou" page={TermsOfUsePage} name="termsOfUse" />
      <Set wrap={EnvironmentProvider}>
        <Set wrap={AuthLayout}>
          <Route path="/signup" page={SignupPage} name="signup" />
          <Route path="/login" page={LoginPage} name="login" />
          <Route path="/" page={HomePage} name="home" />
        </Set>
        <Set private unauthenticated="login" wrap={[ArtistProvider, DashboardLayout]}>
          <Route path="/projects" page={ProjectsPage} name="projects" />
          <Route path="/projects/{artistSlug}" page={ProjectsPage} name="projects_artist" />
          <Route path="/projects/{artistSlug}/{projectSlug}" page={ProjectsPage} name="projects_artist_project" />
          <Route path="/earnings" page={RevenuePage} name="earnings" />
          <Route path="/earnings/{artistSlug}" page={RevenuePage} name="earnings_artist" />
          <Route path="/profile" page={ProfilePage} name="profile" />
          <Route path="/profile/{artistSlug}" page={ProfilePage} name="profile_artist" />
          <Route path="/account" page={AccountPage} name="account" />
          <Route path="/account/{artistSlug}" page={AccountPage} name="account_artist" />
          <Set private unauthenticated="projects" roles="ADMIN">
            <Route path="/admin" page={AdminPage} name="admin" />
          </Set>
        </Set>
        <Route notfound page={NotFoundPage} />
      </Set>
    </Router>
  )
}

export default Routes
