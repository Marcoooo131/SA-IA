// Fidélité de bout en bout, sur le vrai système : studio, inscription du client, vrai scan (fausse caméra qui filme le
// vrai QR code), validation, écran du client qui s'anime, double toucher, réseau coupé, annulation, récompense.
// Usage : API + web démarrés, ffmpeg installé, puis  node e2e/fidelite.cjs /tmp/venio-fidelite
const { chromium, devices } = require('playwright');
const { execFileSync } = require('child_process');
const fs = require('fs'), assert = require('assert');
const SP = process.argv[2] || '.', BASE = process.env.VENIO_WEB_URL || 'http://localhost:3000';
fs.mkdirSync(SP, { recursive: true });
const ok = (m) => console.log('✓', m);
const watch = (p, who) => { p.on('pageerror', (e) => { console.log('ERREUR PAGE', who, e.message); process.exitCode = 1; }); p.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && console.log('console', who, m.text().slice(0, 200))); };
(async () => {
  const b0 = await chromium.launch();
  const pro0 = await b0.newContext({ viewport: { width: 1280, height: 1000 } });
  const p0 = await pro0.newPage(); watch(p0, 'pro');
  const r = await p0.request.post(`${BASE}/api/auth/signup`, { data: { email: `salon${Date.now()}@test.fr`, password: 'motdepasse-solide', full_name: 'Sonia Martin', company_name: 'Salon Mirabelle', vertical: 'coiffure', accept_terms: true } });
  assert(r.ok(), await r.text());
  // 1. Studio
  await p0.goto(`${BASE}/app/fidelite`);
  await p0.click('role=tab[name="Ma carte"]');
  await p0.getByLabel('Nom de la carte').fill('Carte Privilège');
  await p0.getByRole('button', { name: 'Couleur #7A1F3D' }).click();
  await p0.getByRole('button', { name: /Métal brossé/ }).click();
  await p0.getByLabel('Fonctionnement').selectOption('tampons');
  await p0.getByLabel('Tampons', { exact: true }).fill('3');
  await p0.getByRole('textbox', { name: 'Récompense' }).fill('Un brushing offert');
  await p0.getByLabel(/Conditions/).fill('Un tampon par visite, hors promotions.');
  await p0.waitForSelector('text=Modifications non publiées'); await p0.waitForTimeout(900);
  await p0.screenshot({ path: `${SP}/pro-studio.png` });
  await p0.getByRole('button', { name: 'Publier la carte' }).click();
  await p0.waitForSelector('text=Carte en ligne'); ok('studio : aperçu puis publication');
  const prog = await (await p0.request.get(`${BASE}/api/loyalty/program`)).json();
  // 2. Le client crée sa carte
  const cli = await b0.newContext({ ...devices['Pixel 7'] }); const c = await cli.newPage(); watch(c, 'client');
  await c.goto(`${BASE}/fidelite/inscription?slug=${prog.slug}`);
  await c.getByLabel('Prénom').fill('Camille'); await c.getByLabel('Email').fill('camille@exemple.fr');
  await c.getByText("J'accepte que mes coordonnées").click();
  await c.screenshot({ path: `${SP}/client-inscription.png` });
  await c.getByRole('button', { name: 'Créer ma carte' }).click();
  await c.waitForURL((u) => u.searchParams.has('c')); const token = new URL(c.url()).searchParams.get('c');
  await c.waitForSelector('text=Plus que 3 passages'); await c.waitForTimeout(1300);
  await c.screenshot({ path: `${SP}/client-recto.png`, fullPage: true }); ok('inscription : carte ouverte');
  await c.locator('.lc-body').click({ position: { x: 60, y: 60 } }); await c.waitForTimeout(110);
  await c.screenshot({ path: `${SP}/client-rotation.png` }); await c.waitForTimeout(1300);
  await c.screenshot({ path: `${SP}/client-verso.png` });
  // 3. Vrai scan : la caméra filme la carte telle qu'elle est affichée sur le téléphone du client (verso)
  const shot = await c.locator('.lc-scene').screenshot(); fs.writeFileSync(`${SP}/carte.png`, shot);
  execFileSync('ffmpeg', ['-y', '-v', 'error', '-loop', '1', '-i', `${SP}/carte.png`, '-t', '2', '-r', '15', '-vf', 'scale=760:-2,crop=min(iw\\,1280):ih,pad=1280:720:(ow-iw)/2+190:(oh-ih)/2:gray,rotate=0.06:c=gray,format=yuv420p', `${SP}/cam.y4m`]);
  const b1 = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${SP}/cam.y4m`] });
  const pro = await b1.newContext({ ...devices['Pixel 7'], storageState: await pro0.storageState(), permissions: ['camera'] });
  const p = await pro.newPage(); watch(p, 'pro mobile');
  await p.goto(`${BASE}/app/fidelite`);
  await p.getByRole('button', { name: 'Scanner le QR code' }).click();
  await p.waitForSelector('text=Ajouter un tampon', { timeout: 20000 }); ok('scan réel du QR code affiché au verso');
  assert.equal((await (await p.request.get(`${BASE}/api/public/loyalty/${token}/state`)).json()).stamps, 0); ok('scanner ne crédite rien');
  // 4. Réseau coupé juste après l'envoi : la demande est arrivée, la réponse non. On réessaie : un seul tampon.
  let cut = true;
  await p.route('**/earn', async (route) => { if (!cut) return route.continue(); cut = false; await route.fetch(); await route.abort(); });
  await p.getByRole('button', { name: 'Ajouter un tampon' }).click();
  await p.waitForSelector('text=Pas de réponse du serveur'); await p.screenshot({ path: `${SP}/pro-reseau.png` });
  await p.getByRole('button', { name: 'Réessayer' }).click();
  await p.waitForSelector('text=Tampon ajouté : 1 / 3'); ok('réseau coupé puis nouvel essai : un seul tampon');
  await c.waitForSelector('text=Passage validé', { timeout: 9000 }); await c.waitForTimeout(350);
  await c.screenshot({ path: `${SP}/client-tampon.png` }); await c.waitForTimeout(1200);
  await c.waitForSelector('text=Plus que 2 passages'); ok("l'écran du client s'anime après la validation réelle");
  await p.waitForTimeout(800); await p.screenshot({ path: `${SP}/pro-valide.png` });
  // 5. Second crédit immédiat : confirmation demandée
  const num = (await c.textContent('.lc-back .tabular')).trim();
  const byNumber = async () => { await p.getByRole('button', { name: /Carte suivante/ }).click(); await p.getByLabel('Ou tapez le numéro de carte').fill(num); await p.getByRole('button', { name: 'Ouvrir' }).click(); await p.getByRole('heading', { name: 'Historique' }).waitFor(); };
  await byNumber(); ok('numéro de carte saisi à la main');
  await p.getByRole('button', { name: 'Ajouter un tampon' }).click();
  await p.waitForSelector('text=Créditer une seconde fois'); await p.getByRole('button', { name: 'Non, ne rien ajouter' }).click();
  await p.getByRole('button', { name: 'Ajouter un tampon' }).click(); await p.getByRole('button', { name: 'Oui, créditer encore' }).click();
  await p.waitForSelector('text=Tampon ajouté : 2 / 3'); ok('double crédit : confirmation exigée');
  // 6. Erreur de caisse
  await p.getByRole('button', { name: /^Annuler :/ }).first().click(); await p.getByRole('button', { name: "Annuler l'opération" }).click();
  await p.waitForSelector('text=Annulation : Passage'); await p.screenshot({ path: `${SP}/pro-historique.png`, fullPage: true }); ok('annulation tracée');
  // 7. Récompense débloquée, vue par le client
  await c.getByRole('button', { name: 'Présenter mon QR code' }).click(); await c.waitForTimeout(500); await c.screenshot({ path: `${SP}/client-qr.png` });
  for (const n of [2, 3]) { await byNumber(); await p.getByRole('button', { name: 'Ajouter un tampon' }).click(); const again = p.getByRole('button', { name: 'Oui, créditer encore' }); await again.waitFor(); await again.click(); await p.waitForSelector(`text=Tampon ajouté : ${n} / 3`);
    if (n === 2) { await c.waitForSelector('text=Plus que 1 passage', { timeout: 9000 }); await c.waitForTimeout(1300); await c.getByRole('button', { name: 'Présenter mon QR code' }).click(); } }
  await c.waitForSelector('role=dialog[name="Récompense débloquée"]', { timeout: 12000 }); await c.waitForTimeout(950);
  await c.screenshot({ path: `${SP}/client-recompense.png` }); ok('récompense révélée au client');
  await c.getByRole('button', { name: 'Voir ma carte' }).click(); await c.waitForTimeout(500); await c.screenshot({ path: `${SP}/client-prete.png`, fullPage: true });
  await p.getByRole('button', { name: /Remettre/ }).click(); await p.screenshot({ path: `${SP}/pro-remise.png` }); await p.getByRole('button', { name: 'Confirmer' }).click(); await p.waitForSelector('text=Récompense remise');
  assert.equal((await (await p.request.get(`${BASE}/api/public/loyalty/${token}/state`)).json()).stamps, 0); ok('récompense remise, compteur remis à zéro');
  // 8. Mes cartes, sans réseau, animations coupées
  await c.goto(`${BASE}/cartes`); await c.waitForSelector('text=Mes cartes'); await c.waitForTimeout(600); await c.screenshot({ path: `${SP}/client-cartes.png` });
  await c.route('**/api/**', (x) => x.abort()); await c.getByRole('link', { name: /Ouvrir la carte/ }).click();
  await c.waitForSelector('text=Pas de connexion'); await c.waitForTimeout(900); await c.screenshot({ path: `${SP}/client-horsligne.png` }); ok('API injoignable : dernière carte connue, clairement signalée');
  const calm = await b0.newContext({ ...devices['Pixel 7'], reducedMotion: 'reduce' }); const k = await calm.newPage(); watch(k, 'sans animation');
  await k.goto(`${BASE}/fidelite?c=${token}`); await k.waitForSelector('text=Plus que 3 passages'); await k.locator('.lc-body').click({ position: { x: 60, y: 60 } }); await k.waitForTimeout(150);
  assert(await k.locator('.lc-body').evaluate((e) => e.classList.contains('lc-flat') && e.classList.contains('lc-flipped'))); await k.screenshot({ path: `${SP}/client-sans-animation.png` }); ok('animations réduites : retournement immédiat');
  await b1.close(); await b0.close();
})().catch((e) => { console.error('ÉCHEC', e.message.slice(0, 600)); process.exit(1); });
