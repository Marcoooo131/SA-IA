import { useEffect, useState } from 'react';

// Routage par ancre (#/…) : compatible GitHub Pages sans configuration serveur.
export type Route =
  | { name: 'home' }
  | { name: 'projects' }
  | { name: 'project'; id: string; tab: ProjectTab };

export const TABS = ['apercu', 'etapes', 'budget', 'taches', 'reglages'] as const;
export type ProjectTab = (typeof TABS)[number];

export function parseHash(hash: string): Route {
  const parts = hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  if (parts[0] === 'projets') return { name: 'projects' };
  if (parts[0] === 'projet' && parts[1]) {
    const tab = (TABS as readonly string[]).includes(parts[2] ?? '') ? (parts[2] as ProjectTab) : 'apercu';
    return { name: 'project', id: parts[1], tab };
  }
  return { name: 'home' };
}

export function href(route: Route): string {
  if (route.name === 'projects') return '#/projets';
  if (route.name === 'project') return `#/projet/${route.id}/${route.tab}`;
  return '#/';
}

export function go(route: Route): void {
  window.location.hash = href(route);
}

export function useRoute(): Route {
  const [route, setRoute] = useState(() => parseHash(window.location.hash));
  useEffect(() => {
    const on = () => {
      setRoute(parseHash(window.location.hash));
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}
