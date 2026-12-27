import type { Gfx } from '../engine/gfx';

// Small, hand-drawn flags on an 18 x 12 grid. Each takes the same space even
// on phones without flag emoji or the regional flags of the home nations.
export function drawFlag(g: Gfx, id: string, x: number, y: number, width = 15, height = 10) {
  const box = (u: number, v: number, w: number, h: number, c: string) =>
    g.rect(x + u * width / 18, y + v * height / 12, w * width / 18, h * height / 12, c);
  const white = '#FFFFFF', red = '#DA2035', blue = '#103681', gold = '#FFCE38', green = '#00835A';
  const fill = (col: string) => box(0, 0, 18, 12, col);
  const tricolour = (a: string, b: string, c: string) => {
    fill(b); box(0, 0, 6, 12, a); box(12, 0, 6, 12, c);
  };
  const cross = (cx: number, cy: number, size: number, col: string) => {
    box(cx - 1.5 * size, cy - size / 2, 3 * size, size, col);
    box(cx - size / 2, cy - 1.5 * size, size, 3 * size, col);
  };
  const jack = () => {
    box(0, 0, 9, 6, blue);
    for (let i = 0; i < 6; i++) {
      box(i * 1.5, i, 1.5, 1, white); box(i * 1.5, 5 - i, 1.5, 1, white);
    }
    box(3, 0, 3, 6, white); box(0, 2, 9, 2, white);
    box(3.75, 0, 1.5, 6, red); box(0, 2.5, 9, 1, red);
  };
  switch (id) {
    case 'NZL': case 'AUS':
      fill('#08266D'); jack();
      for (const [cx, cy] of [[14, 2], [11, 5], [16.5, 4], [14, 9]]) {
        cross(cx, cy, 0.8, white);
        if (id === 'NZL') box(cx - 0.65, cy - 0.65, 1.3, 1.3, '#FF4456');
      }
      if (id === 'AUS') { cross(4.5, 9, 1.25, white); box(15, 6, 1, 1, white); }
      break;
    case 'CHI':
      fill(red); box(0, 0, 18, 6, white); box(0, 0, 6, 6, blue); cross(3, 3, 1, white); break;
    case 'HKG':
      fill('#E32519');
      for (const [u, v] of [[8, 2], [10, 4], [10, 7], [7, 8], [5, 5]]) box(u, v, 2.5, 2.5, white);
      box(8, 5, 2, 2, white); break;
    case 'RSA':
      fill('#113693'); box(0, 0, 18, 6, '#E33930');
      box(7, 3.5, 11, 5, white); box(7, 4.5, 11, 3, green);
      for (let v = 0; v < 12; v++) {
        const n = 5.5 - Math.abs(v - 5.5);
        box(0, v, n + 5, 1, white); box(0, v, n + 4, 1, green);
        box(0, v, n + 0.5, 1, gold); if (n > 0) box(0, v, n - 0.5, 1, '#15161D');
      }
      break;
    case 'ITA': tricolour(green, white, red); break;
    case 'ENG': case 'GEO':
      fill(white); box(0, 5, 18, 2, red); box(8, 0, 2, 12, red);
      if (id === 'GEO') for (const u of [4, 14]) for (const v of [2.5, 9.5]) cross(u, v, 0.9, red);
      break;
    case 'ROU': tricolour(blue, gold, red); break;
    case 'ARG':
      fill('#79BDF0'); box(0, 4, 18, 4, white); cross(9, 6, 1.1, '#ECA523'); break;
    case 'FIJ':
      fill('#77CBEA'); jack(); box(11, 4, 5, 5, white); box(11, 4, 5, 1.5, red); cross(13.5, 7, 1, red); break;
    case 'ESP':
      fill('#B6102B'); box(0, 3, 18, 6, gold); box(5, 5, 2, 3, red); box(5, 4, 2, 1, blue); break;
    case 'CAN':
      fill(white); box(0, 0, 4.5, 12, red); box(13.5, 0, 4.5, 12, red);
      box(8, 2, 2, 6, red); box(6, 5, 6, 2, red); box(7, 7, 4, 1, red); box(8.5, 8, 1, 2, red); break;
    case 'IRE': tricolour('#009960', white, '#FF883B'); break;
    case 'SCO':
      fill('#0966B2');
      for (let i = 0; i < 12; i++) {
        const u = Math.max(0, i * 1.5 - 1), w = Math.min(18, i * 1.5 + 2.5) - u;
        box(u, i, w, 1, white); box(18 - u - w, i, w, 1, white);
      }
      break;
    case 'URU':
      fill(white);
      for (let n = 1; n < 9; n += 2) box(0, n * 4 / 3, 18, 4 / 3, '#2472CC');
      box(0, 0, 7, 6.7, white); cross(3.5, 3.3, 1.5, '#EDAE20'); break;
    case 'POR':
      fill('#E52C32'); box(0, 0, 7, 12, '#006D40'); box(5, 3.5, 4.5, 5, gold);
      box(6, 4.5, 2.5, 3, red); box(6.5, 5, 1.5, 2, white); break;
    case 'FRA': tricolour('#113078', white, red); break;
    case 'JPN': fill(white); box(6.5, 2.5, 5, 7, '#C51542'); box(5.5, 3.5, 7, 5, '#C51542'); break;
    case 'USA':
      fill(white);
      for (let n = 0; n < 13; n += 2) box(0, n * 12 / 13, 18, 12 / 13, '#C6253E');
      box(0, 0, 8, 6.5, blue);
      for (let n = 0; n < 3; n++) for (let u = 1; u < 7; u += 2) box(u + n % 2, n * 2 + 0.75, 1, 1, white);
      break;
    case 'SAM':
      fill(red); box(0, 0, 9, 6, blue);
      for (const [u, v] of [[4, 0.4], [2, 2.1], [6, 1.6], [5, 3.1], [4, 4.5]]) box(u, v, 1.1, 1.1, white);
      break;
    case 'WAL':
      fill(white); box(0, 6, 18, 6, green);
      box(2, 3, 4, 2, red); box(4, 5, 9, 3, red); box(8, 2, 2, 4, red); box(10, 3, 2, 2, red);
      box(12, 6, 3, 1, red); box(14, 4, 2, 2, red); box(4, 8, 2, 2, red); box(10, 8, 2, 2, red); break;
    case 'TON': fill('#C41422'); box(0, 0, 8, 6, white); cross(4, 3, 1.4, '#C41422'); break;
    case 'ZIM':
      [green, gold, red, '#16181F', red, gold, green].forEach((c, i) => box(0, i * 12 / 7, 18, 12 / 7, c));
      for (let i = 0; i < 12; i++) box(0, i, 6 - Math.abs(5.5 - i), 1, white);
      cross(2.5, 6, 1.3, red); box(2, 5, 1, 2, gold); break;
  }
}
