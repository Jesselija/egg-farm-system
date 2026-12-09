import { Router } from 'express';
import { getAuth, requireAuth, requireRole } from '../../core/auth.js';
import { idParamSchema, parse } from '../../core/validate.js';
import { toUserDto, toUserListItemDto } from './users.dto.js';
import {
  createUserBodySchema,
  listUsersQuerySchema,
  resetPinBodySchema,
  updateUserBodySchema,
} from './users.schemas.js';
import * as usersService from './users.service.js';

export const usersRouter = Router();

usersRouter.use('/users', requireAuth(), requireRole('OWNER', 'MANAGER'));

/** GET /api/v1/users?includeInactive=true — owner, manager. */
usersRouter.get('/users', async (req, res) => {
  const query = parse(listUsersQuerySchema, req.query);
  const rows = await usersService.listUsers(getAuth(req).farmId, query.includeInactive);
  res.json({ data: rows.map((row) => toUserListItemDto(row.user, row.lastSyncedAt)) });
});

/** POST /api/v1/users — owner (manager or worker), manager (worker only). */
usersRouter.post('/users', async (req, res) => {
  const body = parse(createUserBodySchema, req.body);
  const user = await usersService.createUser(getAuth(req), body);
  res.status(201).json({ data: toUserDto(user) });
});

/** PATCH /api/v1/users/:id — name, role, active status. */
usersRouter.patch('/users/:id', async (req, res) => {
  const { id } = parse(idParamSchema, req.params);
  const body = parse(updateUserBodySchema, req.body);
  const user = await usersService.updateUser(getAuth(req), id, body);
  res.json({ data: toUserDto(user) });
});

/** POST /api/v1/users/:id/reset-pin — give a forgotten-PIN user a new temporary PIN. */
usersRouter.post('/users/:id/reset-pin', async (req, res) => {
  const { id } = parse(idParamSchema, req.params);
  const body = parse(resetPinBodySchema, req.body);
  await usersService.resetPin(getAuth(req), id, body);
  res.json({ data: { ok: true } });
});
