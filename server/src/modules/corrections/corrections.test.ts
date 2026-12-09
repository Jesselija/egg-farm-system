import { randomUUID } from 'node:crypto';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../../core/db.js';
import { eggBody, makeFlock, makeHouse } from '../../test/fixtures.js';
import { as, farmWithTeam, resetDb } from '../../test/helpers.js';

beforeEach(resetDb);
afterAll(() => prisma.$disconnect());

/** A worker egg record that the manager has corrected twice. */
async function correctedRecord() {
  const team = await farmWithTeam();
  const houseId = await makeHouse(team.owner.token);
  const flock = await makeFlock(team.owner.token, { houseId });
  const body = eggBody(flock.id, { healthyEggs: 1574 });
  await as(team.worker.token).post('/api/v1/egg-collections').send(body);
  await as(team.manager.token)
    .patch(`/api/v1/egg-collections/${body.id}`)
    .send({ healthyEggs: 1604, reason: 'Worker miscounted one tray' });
  await as(team.owner.token)
    .patch(`/api/v1/egg-collections/${body.id}`)
    .send({ damagedEggs: 12, reason: 'Found three more cracked' });
  return { team, recordId: body.id };
}

describe('record corrections', () => {
  it('shows the history of a record, newest first, with who made each change', async () => {
    const { team, recordId } = await correctedRecord();
    const res = await as(team.manager.token).get(
      `/api/v1/record-corrections?entity=egg_collections&recordId=${recordId}`,
    );
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(2);
    expect(res.body.data[0]).toMatchObject({
      entity: 'egg_collections',
      recordId,
      action: 'UPDATE',
      oldValues: { damagedEggs: 9 },
      newValues: { damagedEggs: 12 },
      reason: 'Found three more cracked',
      createdBy: team.owner.id,
      createdByName: 'Owner Person',
    });
    expect(res.body.data[1]).toMatchObject({
      oldValues: { healthyEggs: 1574 },
      newValues: { healthyEggs: 1604 },
      createdByName: 'Manager Person',
    });
  });

  it('pages through the history', async () => {
    const { team } = await correctedRecord();
    const first = await as(team.owner.token).get('/api/v1/record-corrections?limit=1');
    expect(first.body.data).toHaveLength(1);
    expect(first.body.page.hasMore).toBe(true);
    const second = await as(team.owner.token).get(
      `/api/v1/record-corrections?limit=1&cursor=${first.body.page.nextCursor}`,
    );
    expect(second.body.data).toHaveLength(1);
    expect(second.body.data[0].id).not.toBe(first.body.data[0].id);
    expect(second.body.page.hasMore).toBe(false);
  });

  it('is hidden from workers', async () => {
    const { team } = await correctedRecord();
    expect((await as(team.worker.token).get('/api/v1/record-corrections')).status).toBe(403);
  });

  it('validates the filters', async () => {
    const { team } = await correctedRecord();
    const owner = as(team.owner.token);
    expect((await owner.get('/api/v1/record-corrections?entity=users')).status).toBe(400);
    expect((await owner.get(`/api/v1/record-corrections?recordId=${randomUUID()}`)).status).toBe(
      400,
    );
  });

  it('has no way to change or delete history', async () => {
    const { team } = await correctedRecord();
    const owner = as(team.owner.token);
    const [row] = (await owner.get('/api/v1/record-corrections')).body.data;
    expect((await owner.post('/api/v1/record-corrections').send({})).status).toBe(404);
    expect(
      (await owner.patch(`/api/v1/record-corrections/${row.id}`).send({ reason: 'Hide this' }))
        .status,
    ).toBe(404);
    expect((await owner.delete(`/api/v1/record-corrections/${row.id}`)).status).toBe(404);
    // Even directly in the database the history cannot be changed.
    await expect(
      prisma.recordCorrection.update({
        where: { id: row.id },
        data: { reason: 'Rewritten history' },
      }),
    ).rejects.toThrow();
  });
});
