import { useCallback, useEffect, useState } from 'react';
import type { BestScoreResponse, SubmitRunRequest } from '../../shared/api';

const requestBest = async (path: string, init?: RequestInit) => {
  const res = await fetch(path, init);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data: BestScoreResponse = await res.json();
  return data.best;
};

/** Personal best, kept on the server. The game stays playable if it fails. */
export const useBestScore = () => {
  const [best, setBest] = useState(0);

  useEffect(() => {
    requestBest('/api/best')
      .then((saved) => setBest((current) => Math.max(current, saved)))
      .catch((err) => console.error('Failed to load best score', err));
  }, []);

  const submitScore = useCallback((score: number) => {
    setBest((current) => Math.max(current, score));
    const body: SubmitRunRequest = { score };
    requestBest('/api/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
      .then((saved) => setBest((current) => Math.max(current, saved)))
      .catch((err) => console.error('Failed to save score', err));
  }, []);

  return { best, submitScore };
};
