import type { Vec3Tuple } from '@/types/asthetics';

export interface BarStoolSpec {
  id: number;
  label: string;
  seatPos: Vec3Tuple;
  lookAt: Vec3Tuple;
  approachXZ: [number, number];
}

export interface WineBottleSpec {
  id: number;
  code: string;
  name: string;
  vintage: string;
  region: string;
  varietal: string;
  notes: string;
  pairing: string;
  position: Vec3Tuple;
  inspectPos: Vec3Tuple;
  lookAt: Vec3Tuple;
}

const STOOL_XS = [-3.7, -5.6, -7.5, -9.4, -11.3] as const;

export const BAR_STOOLS: readonly BarStoolSpec[] = STOOL_XS.map((x, idx) => ({
  id: idx + 1,
  label: `Bar Seat 0${idx + 1}`,
  seatPos: [x, 1.24, 3.96],
  lookAt: [x, 1.46, 6.26],
  approachXZ: [x, 3.25],
}));

const CURATED_WINES: ReadonlyArray<Omit<WineBottleSpec, 'id' | 'position' | 'inspectPos' | 'lookAt'>> = [
  {
    code: 'CELLAR · 01',
    name: 'Domaine de la Côte Bloom’s Field',
    vintage: '2021',
    region: 'Sta. Rita Hills, California',
    varietal: 'Pinot Noir',
    notes: 'Wild coastal strawberry, crushed rose petal, and saline mineral finish.',
    pairing: 'Charred Mediterranean octopus & saffron aioli',
  },
  {
    code: 'CELLAR · 02',
    name: 'Assyrtiko Santoríni Reserve',
    vintage: '2022',
    region: 'Cyclades, Greece',
    varietal: 'Assyrtiko',
    notes: 'Sun-warmed limestone, Meyer lemon zest, and crisp sea-spray acidity.',
    pairing: 'Line-caught sea bass crudo with caper leaf',
  },
  {
    code: 'CELLAR · 03',
    name: 'Château Simone Palette Blanc',
    vintage: '2020',
    region: 'Provence, France',
    varietal: 'Clairette & Grenache Blanc',
    notes: 'White peach, wild thyme, toasted almond, and resinous pine.',
    pairing: 'Roasted langoustine with herb beurre blanc',
  },
  {
    code: 'CELLAR · 04',
    name: 'Tenuta San Guido Guidalberto',
    vintage: '2021',
    region: 'Bolgheri, Tuscany',
    varietal: 'Cabernet Sauvignon & Merlot',
    notes: 'Blackcurrant leaf, cedarwood, and supple coastal tannin.',
    pairing: 'Dry-aged ribeye with rosemary jus',
  },
  {
    code: 'CELLAR · 05',
    name: 'Krug Grande Cuvée 171ème Édition',
    vintage: 'NV',
    region: 'Reims, Champagne',
    varietal: 'Pinot Noir, Chardonnay, Meunier',
    notes: 'Brioche, candied citrus, toasted hazelnut, and fine persistent mousse.',
    pairing: 'Oysters on crushed ice with mignonette',
  },
  {
    code: 'CELLAR · 06',
    name: 'Quintarelli Valpolicella Classico',
    vintage: '2016',
    region: 'Veneto, Italy',
    varietal: 'Corvina & Rondinella',
    notes: 'Morello cherry, dried fig, sweet spice, and velvety depth.',
    pairing: 'Truffled wild mushroom risotto',
  },
  {
    code: 'CELLAR · 07',
    name: 'Domaine Leflaive Puligny-Montrachet',
    vintage: '2021',
    region: 'Burgundy, France',
    varietal: 'Chardonnay',
    notes: 'White blossom, wet chalk, hazelnut cream, and focused length.',
    pairing: 'Butter-poached lobster tail',
  },
  {
    code: 'CELLAR · 08',
    name: 'Vega Sicilia Valbuena 5°',
    vintage: '2018',
    region: 'Ribera del Duero, Spain',
    varietal: 'Tempranillo & Merlot',
    notes: 'Dark plum, espresso bean, tobacco leaf, and polished oak.',
    pairing: 'Slow-braised lamb shoulder with olives',
  },
  {
    code: 'CELLAR · 09',
    name: 'Clos Sainte Hune Riesling',
    vintage: '2017',
    region: 'Alsace, France',
    varietal: 'Riesling',
    notes: 'Lime blossom, flint, nectarine, and crystalline tension.',
    pairing: 'Pan-seared scallops with fennel pollen',
  },
  {
    code: 'CELLAR · 10',
    name: 'Gaja Barbaresco',
    vintage: '2019',
    region: 'Piedmont, Italy',
    varietal: 'Nebbiolo',
    notes: 'Dried violet, blood orange, licorice, and noble structure.',
    pairing: 'Hand-cut tajarin with aged Parmigiano',
  },
  {
    code: 'CELLAR · 11',
    name: 'Château d’Yquem 1er Cru Supérieur',
    vintage: '2015',
    region: 'Sauternes, Bordeaux',
    varietal: 'Sémillon & Sauvignon Blanc',
    notes: 'Apricot marmalade, acacia honey, saffron, and vibrant lift.',
    pairing: 'Caramelized fig tart & artisanal cheese',
  },
  {
    code: 'CELLAR · 12',
    name: 'Biondi-Santi Brunello di Montalcino',
    vintage: '2018',
    region: 'Tuscany, Italy',
    varietal: 'Sangiovese Grosso',
    notes: 'Wild red currant, Mediterranean garrigue, and earthy elegance.',
    pairing: 'Wood-fired herb-crusted venison',
  },
];

const BAY_XS = [-10.3, -7.5, -4.7] as const;
const BOTTLE_DXS = [-0.62, -0.2, 0.22, 0.64] as const;

export const WINE_BOTTLES: readonly WineBottleSpec[] = (() => {
  const list: WineBottleSpec[] = [];
  let idx = 0;
  for (const bx of BAY_XS) {
    for (let j = 0; j < BOTTLE_DXS.length; j++) {
      const x = bx + BOTTLE_DXS[j];
      const yBase = j % 2 === 0 ? 1.668 : 1.128;
      const yCenter = yBase + 0.16;
      const meta = CURATED_WINES[idx];
      list.push({
        id: idx + 1,
        ...meta,
        position: [x, yCenter, 6.26],
        inspectPos: [x, yCenter + 0.04, 5.18],
        lookAt: [x, yCenter, 6.26],
      });
      idx += 1;
    }
  }
  return list;
})();
