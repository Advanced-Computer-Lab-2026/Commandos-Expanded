import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './tailwind.css'
import App from './App.jsx'
import './editorial.css'
import './portal-refinements.css'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

import './academic-workspaces.css';
import './interaction-states.css';
import './elevation.css'; // so it overrides the earlier flat box-shadow rules
import './advisor-actions.css'; // last: uses the elevation tokens
import './student-record.css';
import './weekly-schedules.css';
import './automatic-filters.css';
import './dashboard.css';
import './window-system.css';
import './bounded-workspaces.css';
import './flat-workspaces.css';
import './page-density.css';
