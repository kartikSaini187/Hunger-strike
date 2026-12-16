export type BestScoreResponse = {
  best: number;
};

export type SubmitRunRequest = {
  score: number;
};

/** Far above any real run; rejects obviously made-up scores. */
export const MAX_PLAUSIBLE_SCORE = 20000;
