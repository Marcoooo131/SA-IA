// Os guias são artigos em francês: não há versão portuguesa por agora.
export type Guide = { slug: string; title: string; summary: string; published: string; updated: string; pages: [string, string][] };
export const GUIDES: Guide[] = [];
