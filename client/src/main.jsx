import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import './editorial.css'
import './portal-refinements.css'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

import './academic-workspaces.css';
import './elevation.css'; // last, so it overrides the earlier flat box-shadow rules
