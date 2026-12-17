import fs from 'node:fs';
import path from 'node:path';
import type { Deal } from '../src/types/escrow';
import { SEED_DEALS } from '../src/data/seedDeals';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.resolve(DATA_DIR, 'escrow-db.json');

let dealsCache: Deal[] | null = null;

function ensureLoaded(): Deal[] {
  if (dealsCache) {
    return dealsCache;
  }

  try {
    if (fs.existsSync(DB_FILE)) {
      const raw = fs.readFileSync(DB_FILE, 'utf-8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        dealsCache = parsed as Deal[];
        return dealsCache;
      }
    }
  } catch (err) {
    console.warn('Failed to load escrow-db.json, seeding defaults:', err);
  }

  dealsCache = structuredClone(SEED_DEALS);
  persistDeals(dealsCache);
  return dealsCache;
}

export function persistDeals(deals: Deal[]): void {
  dealsCache = deals;
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpPath = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(deals, null, 2), 'utf-8');
  fs.renameSync(tmpPath, DB_FILE);
}

export function getAllDeals(): Deal[] {
  return ensureLoaded();
}

export function getDealById(idOrCode: string): Deal | undefined {
  const deals = ensureLoaded();
  const normalized = idOrCode.trim().toLowerCase();
  return deals.find(
    (d) => d.id.toLowerCase() === normalized || d.code.toLowerCase() === normalized
  );
}

export function saveDeal(updated: Deal): Deal {
  const deals = ensureLoaded();
  const idx = deals.findIndex((d) => d.id === updated.id);
  if (idx >= 0) {
    deals[idx] = updated;
  } else {
    deals.unshift(updated);
  }
  persistDeals(deals);
  return updated;
}
