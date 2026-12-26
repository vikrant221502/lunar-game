/** Linear reflectances. Metals carry their colour in the reflection. */
export const GOLD_FILM = { color: [0.93, 0.56, 0.17], rough: 0.27, metal: 1, crumple: 1 };
export const AMBER_FILM = { color: [0.62, 0.30, 0.07], rough: 0.30, metal: 1, crumple: 1 };
export const SILVER_FILM = { color: [0.80, 0.79, 0.77], rough: 0.28, metal: 1, crumple: 0.75 };
export const BLACK_FILM = { color: [0.035, 0.034, 0.033], rough: 0.42, metal: 0.2, crumple: 0.6 };
export const INCONEL = { color: [0.30, 0.27, 0.24], rough: 0.42, metal: 1, crumple: 0.3 };
export const SKIN = { color: [0.52, 0.51, 0.48], rough: 0.46, metal: 0.75, crumple: 0.05 };
export const PAINT = { color: [0.66, 0.65, 0.62], rough: 0.6 };
export const DARK_PAINT = { color: [0.05, 0.05, 0.052], rough: 0.65 };
export const STEEL = { color: [0.62, 0.61, 0.59], rough: 0.32, metal: 1 };
export const NOZZLE = { color: [0.16, 0.145, 0.135], rough: 0.5, metal: 0.8 };
export const GLASS = { color: [0.012, 0.013, 0.015], rough: 0.09, metal: 0 };
export const CABLE = { color: [0.42, 0.41, 0.38], rough: 0.7 };
export const LAMP_LENS = { color: [1.0, 0.93, 0.80], rough: 0.2, glow: 1 };
export const under = (material, open) => ({ ...material, open });
