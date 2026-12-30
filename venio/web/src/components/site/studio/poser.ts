/** Matrice CSS qui pose un rectangle L×H sur quatre points de l'image (haut gauche, haut droit, bas droit, bas gauche). */
export type Quad = [number, number][];
export function poser([[x0, y0], [x1, y1], [x2, y2], [x3, y3]]: Quad, L: number, H: number) {
  const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3, d = dx1 * dy2 - dx2 * dy1;
  const g = (dx3 * dy2 - dx2 * dy3) / d, h = (dx1 * dy3 - dx3 * dy1) / d;
  const [a, b, c, e, f, i] = [x1 - x0 + g * x1, x3 - x0 + h * x3, x0, y1 - y0 + g * y1, y3 - y0 + h * y3, y0];
  return `matrix3d(${[a / L, e / L, 0, g / L, b / H, f / H, 0, h / H, 0, 0, 1, 0, c, i, 0, 1].map((v) => +v.toFixed(9)).join(",")})`;
}
