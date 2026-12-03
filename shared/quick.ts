// Jeux de rapidité « le premier gagne » : Le Guichet (billets) et Le Bar (cocktails). Partagé serveur / TV / téléphone.

/** Gain du plus rapide (gorgées à distribuer, ou jetons en mode soft). */
export const QUICK_PRIZE = 1;
/**
 * Présentation : le croupier (ou le client, après être entré) réfléchit, une bulle « … » au-dessus de la tête,
 * pendant 2 à 4 s au hasard. Puis il annonce l'objectif, au moment exact où les téléphones s'activent.
 * QUICK_ARRIVE_MS = temps avant que la bulle de réflexion apparaisse (le client marche jusqu'au comptoir).
 */
export const QUICK_ARRIVE_MS = { guichet: 300, bar: 1400 };
export const QUICK_THINK_MS: [number, number] = [2000, 4000];
/** Durée moyenne de la présentation (pour recaler l'horloge d'une TV qui arrive en cours de partie). */
export const QUICK_SHOW_MS = 3800;
export const QUICK_PLAY_MS = { guichet: 30000, bar: 35000 };

// ---------------------------------------------------------------- Le Guichet
/** Liasses de billets disponibles sur le téléphone. */
export const BILLS = [1, 2, 5, 10, 20, 50];
export const BILL_COLORS: Record<number, string> = { 1: '#8fb8a0', 2: '#c9a86a', 5: '#7aa6d6', 10: '#d6857a', 20: '#9b8fd6', 50: '#e0b84a' };
export const billsTotal = (b: number[]) => b.reduce((a, x) => a + x, 0);

// ---------------------------------------------------------------- Le Bar
export interface Bottle { id: string; name: string; color: string; glass: string }
/** Les 6 bouteilles du bar (couleur de la couche dans le verre). */
export const BOTTLES: Bottle[] = [
  { id: 'curacao', name: 'Curaçao', color: '#1e7bff', glass: '#2b8cff' },
  { id: 'vodka', name: 'Vodka', color: '#dfeefa', glass: '#eef6ff' },
  { id: 'whisky', name: 'Whisky', color: '#8a4a1c', glass: '#9c5a26' },
  { id: 'rhum', name: 'Rhum', color: '#f2c230', glass: '#f6cf45' },
  { id: 'coca', name: 'Coca', color: '#c8102e', glass: '#d32238' },
  { id: 'jus', name: 'Jus d’orange', color: '#ff8a1a', glass: '#ff9a33' },
];
export const bottle = (id: string) => BOTTLES.find((b) => b.id === id);
/** Nombre de couches selon la manche : 3, 4, 4, 5, 5, 6… */
export const layersFor = (round: number) => Math.min(6, 3 + Math.floor(round / 2));
/** Prénoms des clients du bar. */
export const CUSTOMERS = ['Gérard', 'Monique', 'Kevin', 'Josiane', 'Dédé', 'Brigitte', 'Jean-Claude', 'Sandrine', 'Michou', 'Huguette'];
