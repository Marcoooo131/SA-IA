import { href } from '../router';

export function AppHeader() {
  return (
    <header className="mx-auto mb-4 flex max-w-3xl items-center justify-between px-4 py-4">
      <a href={href({ name: 'home' })} className="flex items-center gap-2">
        <img src="./favicon.svg" alt="" className="size-8" />
        <span className="font-display font-extrabold leading-tight">
          Ma cuisine <span className="text-terracotta">de A à Z</span>
        </span>
      </a>
      <a href={href({ name: 'projects' })} className="rounded-lg px-2 py-2 text-sm font-semibold text-canard">
        Mes projets
      </a>
    </header>
  );
}
