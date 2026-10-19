import { StrictMode, Suspense, lazy, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import Landing from './Landing';
import './styles.css';

const App = lazy(() => import('./App'));

/* Hash routing for GitHub Pages: "#/" is the landing page, "#/app" the workspace. */
function Root() {
  const [hash, setHash] = useState(location.hash);
  useEffect(() => {
    const on = () => {
      setHash(location.hash);
      window.scrollTo(0, 0);
    };
    addEventListener('hashchange', on);
    return () => removeEventListener('hashchange', on);
  }, []);
  return hash.startsWith('#/app') ? (
    <Suspense fallback={<div className="boot">Starting the scheduler…</div>}>
      <App />
    </Suspense>
  ) : (
    <Landing />
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
