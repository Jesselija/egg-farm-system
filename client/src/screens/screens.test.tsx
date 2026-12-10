import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { session, type StoredUser } from '../auth/session';
import { db } from '../db/db';
import type { Flock } from '../db/types';
import { todayInFarmTz } from '../lib/dates';
import { EggEntryScreen } from './EggEntryScreen';
import { FeedEntryScreen } from './FeedEntryScreen';
import { HealthEntryScreen } from './HealthEntryScreen';
import { MortalityEntryScreen } from './MortalityEntryScreen';

const TODAY = todayInFarmTz();

const worker: StoredUser = {
  id: 'worker-1',
  farmId: 'farm-1',
  fullName: 'Grace Nakato',
  phone: '+256772123456',
  role: 'WORKER',
  isActive: true,
  mustChangePin: false,
  language: 'en',
  lastLoginAt: null,
};

const flock: Flock = {
  id: 'flock-1',
  houseId: 'house-1',
  code: 'Layers 2026-A',
  breed: null,
  source: null,
  placementDate: '2026-06-01',
  ageAtPlacementWeeks: 18,
  initialCount: 1700,
  stage: 'LAYING',
  stageChangedAt: null,
  closedReason: null,
  notes: null,
  liveCount: 1700,
  ageWeeks: 45,
  withdrawalUntil: null,
  createdAt: '2026-06-01T08:00:00.000Z',
  updatedAt: '2026-06-01T08:00:00.000Z',
  deletedAt: null,
};

function renderAt(path: string, element: React.ReactNode, route: string) {
  const router = createMemoryRouter(
    [
      { path: route, element },
      { path: '/', element: <p>Home screen</p> },
      { path: '/sync', element: <p>Sync screen</p> },
    ],
    { initialEntries: [path] },
  );
  render(<RouterProvider router={router} />);
}

/** Taps number-pad keys one by one. */
async function tap(user: ReturnType<typeof userEvent.setup>, keys: string) {
  for (const key of keys) await user.click(screen.getByRole('button', { name: key }));
}

async function confirmSave(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: 'Save' }));
  const sheet = await screen.findByRole('dialog');
  await user.click(within(sheet).getByRole('button', { name: 'Save' }));
  await screen.findByText('Home screen');
}

beforeEach(async () => {
  await Promise.all(db.tables.map((table) => table.clear()));
  session.set({ status: 'loggedIn', user: worker });
  await db.farms.put({
    id: 'farm-1',
    name: 'Test Farm',
    currency: 'UGX',
    eggsPerTray: 30,
    timezone: 'Africa/Kampala',
    defaultLanguage: 'en',
    feedTrackingEnabled: true,
  });
  await db.flocks.put(flock);
});

afterEach(() => cleanup());

describe('egg entry', () => {
  it('records a morning collection in a few taps', async () => {
    const user = userEvent.setup();
    renderAt('/record/eggs?session=MORNING', <EggEntryScreen />, '/record/eggs');
    await screen.findByText('HEALTHY');

    await tap(user, '52');
    await user.click(screen.getByRole('button', { name: /Next/ }));
    await tap(user, '14');
    await user.click(screen.getByRole('button', { name: /Next/ }));
    await tap(user, '9');
    expect(screen.getByText('= 1,574 eggs')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: 'Save' }));
    const sheet = await screen.findByRole('dialog');
    expect(within(sheet).getByText('52 trays + 14')).toBeTruthy();
    expect(within(sheet).getByText("You can't change this after saving.")).toBeTruthy();
    await user.click(within(sheet).getByRole('button', { name: 'Save' }));
    await screen.findByText('Home screen');

    const [saved] = await db.eggCollections.toArray();
    expect(saved).toMatchObject({
      flockId: 'flock-1',
      collectionDate: TODAY,
      session: 'MORNING',
      healthyEggs: 1574,
      damagedEggs: 9,
      notes: null,
    });
    expect(await db.outbox.count()).toBe(1);
  });

  it('warns when there are more eggs than birds, but still saves (FR-4.6)', async () => {
    await db.flocks.put({ ...flock, liveCount: 50 });
    const user = userEvent.setup();
    renderAt('/record/eggs?session=MORNING', <EggEntryScreen />, '/record/eggs');
    await screen.findByText('HEALTHY');
    await tap(user, '2');
    expect(screen.getByText('More eggs than birds (50). Check the numbers.')).toBeTruthy();
    await confirmSave(user);
    expect(await db.eggCollections.count()).toBe(1);
  });

  it('refuses 30 or more loose eggs (that is another tray)', async () => {
    const user = userEvent.setup();
    renderAt('/record/eggs?session=MORNING', <EggEntryScreen />, '/record/eggs');
    await screen.findByText('HEALTHY');
    await user.click(screen.getByRole('button', { name: /loose eggs/ }));
    await tap(user, '30');
    expect(screen.getByText("Max 29 — that's another tray")).toBeTruthy();
    expect(screen.getByRole('button', { name: /loose eggs/ }).textContent).toContain('3');
  });

  it('shows who already recorded this collection instead of Save', async () => {
    await db.users.put({
      id: 'worker-2',
      fullName: 'Sarah Achieng',
      role: 'WORKER',
      isActive: true,
      updatedAt: '',
      deletedAt: null,
    });
    await db.eggCollections.put({
      id: 'e1',
      flockId: 'flock-1',
      collectionDate: TODAY,
      session: 'MORNING',
      healthyEggs: 1500,
      damagedEggs: 3,
      notes: null,
      createdBy: 'worker-2',
      createdAt: new Date().toISOString(),
      updatedAt: '',
      deletedAt: null,
    });
    renderAt('/record/eggs?session=MORNING', <EggEntryScreen />, '/record/eggs');
    expect(await screen.findByText(/Morning already recorded by Sarah Achieng/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
  });
});

describe('mortality entry', () => {
  it('needs a cause, then saves the number of birds', async () => {
    const user = userEvent.setup();
    renderAt('/record/deaths', <MortalityEntryScreen />, '/record/deaths');
    await screen.findByText('How many birds?');

    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByText('Please fill this in.')).toBeTruthy();

    await user.click(screen.getByRole('radio', { name: 'Heat' }));
    await user.click(screen.getByRole('button', { name: 'One more' }));
    await user.click(screen.getByRole('button', { name: 'One more' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    const sheet = await screen.findByRole('dialog');
    expect(within(sheet).getByText('3 birds died (Heat) — Layers 2026-A')).toBeTruthy();
    expect(within(sheet).getByText('Alive after: 1,697')).toBeTruthy();
    await user.click(within(sheet).getByRole('button', { name: 'Save' }));
    await screen.findByText('Home screen');

    expect(await db.mortalityLogs.toArray()).toEqual([
      expect.objectContaining({ count: 3, type: 'DEATH', cause: 'HEAT', logDate: TODAY }),
    ]);
  });

  it('offers rearing and laying flocks, never closed ones (FR-3.6)', async () => {
    await db.flocks.bulkPut([
      { ...flock, id: 'chicks', code: 'Chicks 2026-11', stage: 'REARING' },
      { ...flock, id: 'old', code: 'Layers 2024-B', stage: 'CLOSED', closedReason: 'Sold' },
    ]);
    renderAt('/record/deaths', <MortalityEntryScreen />, '/record/deaths');
    expect(await screen.findByRole('radio', { name: /Layers 2026-A/ })).toBeTruthy();
    expect(screen.getByRole('radio', { name: /Chicks 2026-11/ })).toBeTruthy();
    expect(screen.queryByText(/Layers 2024-B/)).toBeNull();
  });

  it('asks what happened when the cause is Other', async () => {
    const user = userEvent.setup();
    renderAt('/record/deaths', <MortalityEntryScreen />, '/record/deaths');
    await user.click(await screen.findByRole('radio', { name: 'Other' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByText('Say what happened when the cause is Other.')).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('report a problem (worker)', () => {
  it('saves what the worker saw as an observation', async () => {
    const user = userEvent.setup();
    renderAt('/record/health', <HealthEntryScreen />, '/record/health');
    await user.click(await screen.findByRole('button', { name: '+ Not eating' }));
    await user.click(screen.getByRole('button', { name: '+ Coughing' }));
    await confirmSave(user);
    expect(await db.healthLogs.toArray()).toEqual([
      expect.objectContaining({
        type: 'OBSERVATION',
        notes: 'Not eating, coughing',
        product: null,
        withdrawalUntil: null,
      }),
    ]);
  });
});

describe('feed entry', () => {
  it('records kilograms with one decimal place', async () => {
    await db.feedTypes.put({
      id: 'feed-1',
      name: 'Layers Mash',
      isActive: true,
      createdAt: '',
      updatedAt: '',
    });
    const user = userEvent.setup();
    renderAt('/record/feed', <FeedEntryScreen />, '/record/feed');
    await user.click(await screen.findByRole('radio', { name: 'Layers Mash' }));
    await tap(user, '12');
    await user.click(screen.getByRole('button', { name: 'Decimal point' }));
    await tap(user, '55');
    expect(screen.getByText('12.5 kg')).toBeTruthy();
    await confirmSave(user);
    expect(await db.feedLogs.toArray()).toEqual([
      expect.objectContaining({ feedTypeId: 'feed-1', quantityKg: 12.5 }),
    ]);
  });
});
