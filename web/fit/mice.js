// The four mice of the project. Outer sizes are the makers' or shops' figures (source, looked up 2026-12-29); the form between them and
// the places of the buttons are drawn by hand until models/mouse/<slug>/model.glb exists, and the page says so.
//
// form: every list is [part of the length from the rear (0) to the front (1), value]
//   top    height of the middle line / height          wide   half width at the widest place / half the width
//   foot   half width at the base / the widest         edge   where the side goes over into the top / the height there
//   round  roundness of the top across (2 = ellipse, more = flatter with a tighter edge)
//   rear, front   how the ends close: [part of the length, roundness] for the outline from above (plan) and from the side
//   lip    height of the nose's and the tail's end (mm)    groove   how deep the click buttons are hollowed for the fingers (mm)
// buttons: split = where the click buttons begin, wheel = its middle, side = the two side buttons (rear, front), all as parts of the
// length; drop = how far their middle lies under the edge, high = half their height (mm)
const MICE = [
  {
    slug: 'g-pro-x-superlight', brand: 'Logitech', name: 'G Pro X Superlight', short: 'Superlight', size: [125, 63.5, 40], grams: 63,
    feel: 'ทรงไข่ โค้งมนทั้งตัว', source: 'https://www.logitechg.com/en-ph/shop/p/pro-x-superlight-wireless-mouse', from: 'เว็บ Logitech',
    look: {shell: 0xfbfbfe, side: 0xf1f1f8, wheel: 0x2b2b38, accent: 0x8f8ba8, metal: 0},
    form: {
      top: [[0, 0.66], [0.1, 0.83], [0.2, 0.935], [0.3, 0.987], [0.39, 1], [0.5, 0.972], [0.6, 0.903], [0.7, 0.81], [0.8, 0.715], [0.9, 0.63], [1, 0.56]],
      wide: [[0, 0.95], [0.18, 0.975], [0.32, 1], [0.46, 0.958], [0.6, 0.915], [0.75, 0.92], [0.88, 0.945], [1, 0.93]],
      foot: [[0, 0.9], [0.3, 0.9], [0.6, 0.93], [1, 0.95]], edge: [[0, 0.5], [0.4, 0.47], [0.7, 0.55], [1, 0.62]], round: [[0, 2.15], [0.4, 2.25], [0.7, 2.6], [1, 3]],
      rear: {plan: [0.36, 2.55], side: [0.2, 2.1]}, front: {plan: [0.15, 2.7], side: [0.05, 2.3]}, lip: 9, groove: 0.35,
    },
    buttons: {split: 0.545, wheel: 0.785, side: [[0.385, 0.515], [0.532, 0.662]], drop: 4.2, high: 2.9},
  },
  {
    slug: 'viper-v3-pro', brand: 'Razer', name: 'Viper V3 Pro', short: 'Viper V3', size: [127.1, 63.9, 39.9], grams: 54,
    feel: 'หลังสูงค่อนไปท้าย ข้างเว้าเข้า', source: 'https://www.tomshardware.com/uk/peripherals/gaming-mice/razer-viper-v3-pro-review', from: "Tom's Hardware และ Razer",
    look: {shell: 0xf4f5f7, side: 0xe3e5ea, wheel: 0x23252b, accent: 0x7fcf5a, metal: 0},
    form: {
      top: [[0, 0.62], [0.1, 0.82], [0.2, 0.95], [0.29, 0.996], [0.35, 1], [0.46, 0.965], [0.58, 0.87], [0.7, 0.765], [0.8, 0.685], [0.9, 0.62], [1, 0.565]],
      wide: [[0, 0.97], [0.16, 0.985], [0.29, 1], [0.43, 0.935], [0.56, 0.88], [0.7, 0.895], [0.86, 0.955], [1, 0.965]],
      foot: [[0, 0.88], [0.3, 0.87], [0.6, 0.93], [1, 0.95]], edge: [[0, 0.55], [0.35, 0.55], [0.7, 0.62], [1, 0.68]], round: [[0, 2.3], [0.35, 2.5], [0.7, 3], [1, 3.4]],
      rear: {plan: [0.31, 2.7], side: [0.17, 2.15]}, front: {plan: [0.11, 3], side: [0.045, 2.4]}, lip: 9, groove: 0.95,
    },
    buttons: {split: 0.53, wheel: 0.79, side: [[0.395, 0.525], [0.542, 0.672]], drop: 3.6, high: 2.6},
  },
  {
    slug: 'beast-x-v2', brand: 'WLmouse', name: 'Beast X V2', short: 'Beast X', size: [122, 62, 37], grams: 45,
    feel: 'ตัวเตี้ย เอวคอด โครงโลหะ', source: 'https://lumekeebs.com/products/wlmouse-beast-x-v2-magnesium-gaming-mouse', from: 'ร้าน Lumekeebs และ MaxGaming (ขนาด medium)',
    look: {shell: 0xe9ebf1, side: 0xd5d8e2, wheel: 0x33343f, accent: 0xef6a5b, metal: 0.55},
    form: {
      top: [[0, 0.6], [0.1, 0.8], [0.2, 0.935], [0.3, 0.99], [0.38, 1], [0.5, 0.955], [0.61, 0.86], [0.72, 0.755], [0.82, 0.675], [0.92, 0.61], [1, 0.565]],
      wide: [[0, 0.96], [0.16, 0.98], [0.28, 1], [0.42, 0.93], [0.55, 0.868], [0.7, 0.875], [0.86, 0.93], [1, 0.935]],
      foot: [[0, 0.87], [0.3, 0.86], [0.6, 0.92], [1, 0.95]], edge: [[0, 0.52], [0.35, 0.52], [0.7, 0.6], [1, 0.66]], round: [[0, 2.2], [0.38, 2.35], [0.7, 2.8], [1, 3.2]],
      rear: {plan: [0.33, 2.55], side: [0.18, 2.1]}, front: {plan: [0.12, 2.9], side: [0.045, 2.4]}, lip: 8.5, groove: 0.7,
    },
    buttons: {split: 0.535, wheel: 0.785, side: [[0.395, 0.525], [0.542, 0.672]], drop: 3.6, high: 2.6},
  },
  {
    slug: 'beast-x-mini-v2', brand: 'WLmouse', name: 'Beast X Mini V2', short: 'Beast X Mini', size: [116, 58, 35], grams: 41,
    feel: 'ทรงเดียวกับ Beast X ย่อทั้งตัว', source: 'https://lumekeebs.com/products/wlmouse-beast-x-v2-magnesium-gaming-mouse', from: 'ร้าน Lumekeebs',
    look: {shell: 0xf3eff0, side: 0xe5dee2, wheel: 0x3c343c, accent: 0xe8b04e, metal: 0.4},
    form: {
      top: [[0, 0.6], [0.1, 0.8], [0.2, 0.935], [0.3, 0.99], [0.38, 1], [0.5, 0.955], [0.61, 0.865], [0.72, 0.765], [0.82, 0.69], [0.92, 0.625], [1, 0.58]],
      wide: [[0, 0.96], [0.16, 0.98], [0.28, 1], [0.42, 0.935], [0.55, 0.88], [0.7, 0.885], [0.86, 0.935], [1, 0.94]],
      foot: [[0, 0.87], [0.3, 0.86], [0.6, 0.92], [1, 0.95]], edge: [[0, 0.52], [0.35, 0.52], [0.7, 0.6], [1, 0.66]], round: [[0, 2.2], [0.38, 2.35], [0.7, 2.8], [1, 3.2]],
      rear: {plan: [0.33, 2.55], side: [0.18, 2.1]}, front: {plan: [0.12, 2.9], side: [0.045, 2.4]}, lip: 8.2, groove: 0.7,
    },
    buttons: {split: 0.535, wheel: 0.785, side: [[0.395, 0.525], [0.542, 0.672]], drop: 3.4, high: 2.5},
  },
];
if (typeof module !== 'undefined') module.exports = MICE;
