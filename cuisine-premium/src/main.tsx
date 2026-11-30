import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { useRoute } from './router';
import { Landing } from './pages/Landing';
import { Projects } from './pages/Projects';
import { Project } from './pages/Project';

function App() {
  const route = useRoute();
  if (route.name === 'projects') return <Projects />;
  if (route.name === 'project') return <Project id={route.id} tab={route.tab} />;
  return <Landing />;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
