// The discount on a banner. The customer app takes it off prices by itself:
// see lib/offers.ts there. A banner without one is only an announcement.

// One price on the salon's price list (a row in `services`).
export type ServiceRow = {
  main_category: string;
  service_category: string | null;
  service: string;
  role: string;
  price: number | null;
};

// Which services an offer covers. A part left out means "any", so
// { main_category: 'Waxing' } is every waxing service. The parts are spelled
// as they are in the services table, or the customer app won't match them.
export type OfferTarget = {
  main_category?: string;
  service_category?: string;
  service?: string;
  role?: string;
};

// What's in the discount fields while staff fill them in.
export type OfferDraft = {
  percent: string;
  targets: OfferTarget[];
  newClientsOnly: boolean;
  // Like "2026-12-31"
  endsOn: string | null;
};

// The columns behind those fields in `banners`.
export type OfferColumns = {
  discount_percent: number | null;
  discount_targets: OfferTarget[];
  new_clients_only: boolean;
  ends_on: string | null;
};

export const EMPTY_OFFER: OfferDraft = { percent: '', targets: [], newClientsOnly: false, endsOn: null };

const TARGET_PARTS = ['main_category', 'service_category', 'service', 'role'] as const;

const clean = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

/** The discount fields for a banner that's already saved. */
export function readOfferDraft(banner: Partial<Record<keyof OfferColumns, unknown>>): OfferDraft {
  const targets = Array.isArray(banner.discount_targets) ? (banner.discount_targets as OfferTarget[]) : [];

  return {
    percent: banner.discount_percent == null ? '' : String(banner.discount_percent),
    // One with nothing filled in is ignored by the customer app.
    targets: targets.filter((target) => TARGET_PARTS.some((part) => clean(target?.[part]))),
    newClientsOnly: banner.new_clients_only === true,
    endsOn: clean(banner.ends_on).slice(0, 10) || null,
  };
}

/** The discount as a number, or null if it isn't a whole number from 1 to 100. */
export function parsePercent(text: string): number | null {
  const digits = text.trim().replace(/\s*%$/, '');
  const percent = /^\d{1,3}$/.test(digits) ? Number(digits) : 0;

  return percent >= 1 && percent <= 100 ? percent : null;
}

/** What still needs fixing before the banner can be saved, or null. */
export function getOfferProblem(offer: OfferDraft): { title: string; message: string } | null {
  if (!offer.percent.trim()) return null;

  if (parsePercent(offer.percent) === null) {
    return {
      title: 'Check the discount',
      message: 'The discount must be a whole number from 1 to 100. Leave it empty if this is only an announcement.',
    };
  }

  if (offer.targets.length === 0) {
    return {
      title: 'Choose the services',
      message: 'Choose at least one service for the discount, or leave the discount empty.',
    };
  }

  return null;
}

/** The fields as they're saved. Without a discount, nothing about services is kept. */
export function getOfferColumns(offer: OfferDraft): OfferColumns {
  const percent = parsePercent(offer.percent);

  return {
    discount_percent: percent,
    discount_targets: percent === null ? [] : offer.targets,
    new_clients_only: percent !== null && offer.newClientsOnly,
    ends_on: offer.endsOn,
  };
}

/** The prices a target covers, matched the same way as in the customer app. */
export function getCoveredRows(rows: ServiceRow[], target: OfferTarget): ServiceRow[] {
  return rows.filter((row) =>
    TARGET_PARTS.every((part) => !clean(target[part]) || clean(target[part]) === clean(row[part]))
  );
}

/** How many services those prices belong to. Ladies and Gents can share a name. */
export function countServices(rows: ServiceRow[]): number {
  return new Set(rows.map((row) => JSON.stringify([row.main_category, row.service_category, row.service]))).size;
}

export function isSameTarget(a: OfferTarget, b: OfferTarget): boolean {
  return TARGET_PARTS.every((part) => clean(a[part]) === clean(b[part]));
}

/** "Hair · Ladies" and "Every service, only Senior Stylist" */
export function describeTarget(target: OfferTarget): { title: string; detail: string } {
  return {
    title: [target.main_category, target.service_category].map(clean).filter(Boolean).join(' · ') || 'Any service type',
    detail: [clean(target.service) || 'Every service', clean(target.role) ? `only ${clean(target.role)}` : '']
      .filter(Boolean)
      .join(', '),
  };
}

/** A day as it's saved, like "2026-12-31", in the phone's own time. */
export function toDateValue(date: Date): string {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((part) => String(part).padStart(2, '0')).join('-');
}

/** "Thu 31 Dec 2026" */
export function formatDay(dateValue: string): string {
  const [year, month, day] = dateValue.split('-').map(Number);

  return new Date(year, month - 1, day).toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}
