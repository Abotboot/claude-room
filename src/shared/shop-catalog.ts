/**
 * Games add-on: what the shop sells. Cosmetic only: nothing here changes how the office works.
 * Every piece is drawn by code (see web/src/games/shop-draw.ts); names and looks are our own.
 * Pure.
 */

export const SHOP_CATEGORIES = [
  'desk',
  'chair',
  'lamp',
  'pet',
  'rug',
  'window',
  'plant',
  'trophy',
] as const;
export type ShopCategory = (typeof SHOP_CATEGORIES)[number];

/** Where an item can show: every world, or only the painted Classic office (its window). */
export type ShopFit = 'all' | 'classic';

export interface ShopItem {
  readonly id: string;
  readonly name: string;
  readonly category: ShopCategory;
  /** Price in coins. */
  readonly price: number;
  /** The main colour, and a second one for trims and details. */
  readonly color: number;
  readonly accent: number;
  readonly fits: ShopFit;
}

/** Section headings on the shop card. */
export const CATEGORY_NAMES: Readonly<Record<ShopCategory, string>> = {
  desk: 'Desk styles',
  chair: 'Chairs',
  lamp: 'Lamps',
  pet: 'Pets',
  rug: 'Rugs',
  window: 'Window views',
  plant: 'Office plants',
  trophy: 'Trophies',
};

const item = (
  id: string,
  name: string,
  category: ShopCategory,
  price: number,
  color: number,
  accent: number,
  fits: ShopFit = 'all',
): ShopItem => ({ id, name, category, price, color, accent, fits });

export const SHOP_ITEMS: readonly ShopItem[] = [
  item('desk-walnut', 'Walnut trim', 'desk', 40, 0x6b4226, 0x9a6a3e),
  item('desk-mint', 'Mint trim', 'desk', 40, 0x6fc2a4, 0x3f8f73),
  item('desk-arcade', 'Arcade stripes', 'desk', 90, 0xe2557a, 0x5bc0eb),
  item('chair-tomato', 'Tomato chairs', 'chair', 30, 0xd9573b, 0x8f3524),
  item('chair-ocean', 'Ocean chairs', 'chair', 30, 0x3d7fc4, 0x24507f),
  item('chair-throne', 'Velvet thrones', 'chair', 120, 0x7a3fa0, 0xe8c547),
  item('lamp-mushroom', 'Mushroom lamp', 'lamp', 35, 0xe85d4a, 0xfff3d6),
  item('lamp-lava', 'Bubble lamp', 'lamp', 60, 0x9b5de5, 0xf15bb5),
  item('pet-cat', 'Office cat', 'pet', 80, 0x3a3a46, 0xf2f2f2),
  item('pet-fish', 'Goldfish bowl', 'pet', 50, 0xf4a23c, 0xa9dcf2),
  item('pet-turtle', 'Desk turtle', 'pet', 70, 0x5c8f3d, 0xb58b4c),
  item('rug-sunset', 'Sunset runner', 'rug', 45, 0xe9875b, 0xf6c35b),
  item('rug-forest', 'Forest runner', 'rug', 45, 0x4f7d4a, 0x9cc47a),
  item('rug-checks', 'Chequer runner', 'rug', 65, 0x2f3a4f, 0xd8dde6),
  item('window-sea', 'Sea view', 'window', 75, 0x3e7fb1, 0xf3e3b0, 'classic'),
  item('window-hills', 'Rolling hills', 'window', 75, 0x5d9e4b, 0x3c6e33, 'classic'),
  item('window-peaks', 'Snowy peaks', 'window', 100, 0x6c7a91, 0xf4f7fb, 'classic'),
  item('plant-palm', 'Little palm', 'plant', 25, 0x3f9d4e, 0xb5653b),
  item('plant-bonsai', 'Bonsai', 'plant', 55, 0x4b7f3a, 0x6b4a2f),
  item('plant-sunflower', 'Sunflower', 'plant', 35, 0xf2c232, 0x4f8f3a),
  item('trophy-bronze', 'Bronze cup', 'trophy', 50, 0xb87333, 0x7a4a20),
  item('trophy-silver', 'Silver cup', 'trophy', 100, 0xc9d1d9, 0x8a949e),
  item('trophy-gold', 'Gold cup', 'trophy', 150, 0xf2c232, 0xb38b12),
];

const BY_ID: ReadonlyMap<string, ShopItem> = new Map(SHOP_ITEMS.map((i) => [i.id, i]));

/** An item by its id; undefined for anything not sold here. */
export const shopItem = (id: string): ShopItem | undefined => BY_ID.get(id);

/** Item ids: lower-case words joined by hyphens (checked before any lookup). */
export const SHOP_ID = /^[a-z][a-z0-9-]{1,39}$/;

/** The items of one category, in shop order. */
export const itemsIn = (category: ShopCategory): readonly ShopItem[] =>
  SHOP_ITEMS.filter((i) => i.category === category);
