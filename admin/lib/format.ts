/** Formats d'affichage (charte : montants entiers, espace entre milliers, litres à 2 décimales). */

const nf = new Intl.NumberFormat('fr-FR');
const nf2 = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const fmtInt = (n: number | null | undefined) => (n === null || n === undefined ? '—' : nf.format(n));
export const fmtXof = (n: number | null | undefined) => (n === null || n === undefined ? '—' : `${nf.format(n)} F`);
export const fmtLiters = (n: number | null | undefined) => (n === null || n === undefined ? '—' : `${nf2.format(n)} L`);

const df = new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Africa/Abidjan' });
const dtf = new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Abidjan' });
const dayf = new Intl.DateTimeFormat('fr-FR', { weekday: 'short', day: 'numeric', timeZone: 'UTC' });

export const fmtDate = (d: string | Date | null | undefined) => (d ? df.format(new Date(d)) : '—');
export const fmtDateTime = (d: string | Date | null | undefined) => (d ? dtf.format(new Date(d)).replace(',', ' ·') : '—');
/** « lun. 1 » pour l'axe d'un graphique jour par jour (clé AAAA-MM-JJ). */
export const fmtDay = (key: string) => dayf.format(new Date(`${key}T00:00:00Z`));

/** Date du jour à Abidjan (UTC), au format AAAA-MM-JJ. */
export const isoDay = (d = new Date()) => d.toISOString().slice(0, 10);
export const daysAgo = (n: number) => isoDay(new Date(Date.now() - n * 86_400_000));

export const ROLE_LABELS: Record<string, string> = {
  ATTENDANT: 'Pompiste',
  CASHIER: 'Caissier boutique',
  MANAGER: 'Gérant',
  ORG_ADMIN: 'Administrateur',
};

export const STATUS_LABELS: Record<string, string> = {
  VALIDATED: 'Validé',
  REJECTED: 'Refusé',
  CANCELLED: 'Annulé',
  ACTIVE: 'Actif',
  BLOCKED: 'Bloqué',
  NEW: 'Nouveau',
  IN_PROGRESS: 'En cours',
  RESOLVED: 'Résolu',
  DISMISSED: 'Écarté',
  OPEN: 'Ouverte',
  ACKNOWLEDGED: 'Vue',
  CLOSED: 'Fermée',
  DRAFT: 'Brouillon',
  PUBLISHED: 'Publiée',
  ARCHIVED: 'Archivée',
};

export const LEDGER_LABELS: Record<string, string> = {
  EARN: 'Points gagnés',
  REDEEM: 'Cadeau retiré',
  REVERSAL: 'Annulation',
  ADJUST: 'Correction',
  EXPIRE: 'Expiration',
  BONUS: 'Bonus',
};

export const PAYMENT_LABELS: Record<string, string> = { CASH: 'Espèces', MOBILE_MONEY: 'Mobile Money', CARD: 'Carte', OTHER: 'Autre', UNKNOWN: '—' };
export const VEHICLE_LABELS: Record<string, string> = { MOTO: 'Moto', CAR: 'Voiture', TAXI: 'Taxi', MINIBUS: 'Gbaka', TRUCK: 'Camion', OTHER: 'Autre' };
export const TAG_LABELS: Record<string, string> = { accueil: 'Accueil', rapidite: 'Rapidité', proprete: 'Propreté', prix: 'Prix', boutique: 'Boutique', autre: 'Autre' };
export const KIND_LABELS: Record<string, string> = { OFFER: 'Offre', EVENT: 'Événement', NEWS: 'Information' };
export const CATEGORY_LABELS: Record<string, string> = { FUEL: 'Carburant', SHOP: 'Boutique', SERVICE: 'Services', GAS: 'Gaz' };
