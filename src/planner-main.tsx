import { createRoot } from 'react-dom/client'
import GardenPlannerPage from './pages/GardenPlannerPage'
import './planner-shell.css'

createRoot(document.getElementById('root')!).render(
  <><header className="planner-home"><a href="../">Morgan S. Company · Garden Advice</a></header><GardenPlannerPage /></>,
)
