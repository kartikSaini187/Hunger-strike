import { Hono } from 'hono';
import { context, redis } from '@devvit/web/server';
import {
  MAX_PLAUSIBLE_SCORE,
  type BestScoreResponse,
  type SubmitRunRequest,
} from '../../shared/api';

type ErrorResponse = {
  status: 'error';
  message: string;
};

export const api = new Hono();

const bestKey = (userId: string) => `best:${userId}`;

const readBest = async (userId: string) =>
  Number((await redis.get(bestKey(userId))) ?? 0);

api.get('/best', async (c) => {
  const { userId } = context;
  const best = userId ? await readBest(userId) : 0;
  return c.json<BestScoreResponse>({ best });
});

api.post('/run', async (c) => {
  const { score } = await c.req
    .json<Partial<SubmitRunRequest>>()
    .catch((): Partial<SubmitRunRequest> => ({}));
  if (
    typeof score !== 'number' ||
    !Number.isInteger(score) ||
    score < 0 ||
    score > MAX_PLAUSIBLE_SCORE
  ) {
    return c.json<ErrorResponse>(
      { status: 'error', message: 'Invalid score' },
      400
    );
  }

  // Logged-out visitors can play, but there is no account to save to.
  const { userId } = context;
  if (!userId) return c.json<BestScoreResponse>({ best: score });

  const previous = await readBest(userId);
  if (score > previous) await redis.set(bestKey(userId), String(score));
  return c.json<BestScoreResponse>({ best: Math.max(previous, score) });
});
