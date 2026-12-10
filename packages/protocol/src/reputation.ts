export const SLA_WINDOWS = 2016;

export type AgentSignals = {
  id: string;
  releases: number;
  failures: number;
  offers: number;
  applications: number;
  selections: number;
  rewraps: number;
  rewrapFailures: number;
  latencySamplesMs: number[];
  availability: boolean[] | "always";
  distinctPublishers: number;
};

export type AgentEstimate = {
  id: string;
  completionLowerBound: number;
  availability: number;
  latencyP95Ms: number;
  coldStartPenalty: number;
  score: number;
};

export type AgentPortfolio = {
  agents: AgentEstimate[];
  expectedCoverage: number;
  latencyP95Ms: number;
};

export function wilsonLowerBound(successes: number, trials: number, z = 1.96): number {
  if (trials <= 0) return 0;
  const p = successes / trials;
  const z2 = z * z;
  const denominator = 1 + z2 / trials;
  const centre = p + z2 / (2 * trials);
  const margin = z * Math.sqrt((p * (1 - p) + z2 / (4 * trials)) / trials);
  return Math.max(0, (centre - margin) / denominator);
}

export function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[index] ?? 0;
}

function availabilityFor(signals: AgentSignals, window: number): number {
  if (signals.availability === "always") return 0.95;
  return signals.availability[window] ? 1 : 0;
}

export function estimateAgent(signals: AgentSignals): AgentEstimate {
  const successes = signals.releases + signals.rewraps;
  const failures = signals.failures + signals.rewrapFailures;
  const completionLowerBound = wilsonLowerBound(successes, successes + failures);
  const availability =
    signals.availability === "always"
      ? 0.95
      : signals.availability.filter(Boolean).length / SLA_WINDOWS;
  const latencyP95Ms = percentile(signals.latencySamplesMs, 95);
  const coldStartPenalty = Math.max(0, 10 - signals.distinctPublishers) * 0.01;
  const latencyPenalty = Math.min(0.25, latencyP95Ms / 300_000);
  const score =
    completionLowerBound * 0.6 + availability * 0.4 - latencyPenalty - coldStartPenalty;
  return {
    id: signals.id,
    completionLowerBound,
    availability,
    latencyP95Ms,
    coldStartPenalty,
    score,
  };
}

function coverageOf(agents: AgentSignals[], window: number): number {
  let miss = 1;
  for (const agent of agents) {
    miss *= 1 - availabilityFor(agent, window);
  }
  return 1 - miss;
}

function combinations<T>(values: T[], size: number): T[][] {
  const out: T[][] = [];
  const current: T[] = [];
  function walk(start: number) {
    if (current.length === size) {
      out.push([...current]);
      return;
    }
    for (let index = start; index < values.length; index++) {
      current.push(values[index]!);
      walk(index + 1);
      current.pop();
    }
  }
  walk(0);
  return out;
}

export function selectAgentPortfolio(input: {
  agents: AgentSignals[];
  targetCoverage?: number;
  preferredAgents?: number;
  maxAgents?: number;
  latencyWeight?: number;
}): AgentPortfolio {
  const target = input.targetCoverage ?? 0.95;
  const preferred = Math.min(input.preferredAgents ?? 5, input.maxAgents ?? 5);
  const maxAgents = Math.min(input.maxAgents ?? 5, 10);
  const latencyWeight = input.latencyWeight ?? 0.1;
  const ranked = [...input.agents].sort((a, b) => estimateAgent(b).score - estimateAgent(a).score).slice(0, 24);
  const byId = new Map(ranked.map((agent) => [agent.id, agent]));
  let best: { portfolio: AgentPortfolio; score: number; size: number } | undefined;
  let preferredBest: { portfolio: AgentPortfolio; score: number; size: number } | undefined;

  for (let size = 1; size <= Math.min(maxAgents, ranked.length, preferred); size++) {
    for (const combo of combinations(ranked, size)) {
      let covered = 0;
      for (let window = 0; window < SLA_WINDOWS; window++) {
        covered += coverageOf(combo, window);
      }
      const expectedCoverage = covered / SLA_WINDOWS;
      const latencyP95Ms = Math.max(...combo.map((agent) => percentile(agent.latencySamplesMs, 95)), 0);
      const estimates = combo.map((agent) => byId.get(agent.id)!).map(estimateAgent);
      const score = expectedCoverage - (latencyP95Ms / 300_000) * latencyWeight;
      const portfolio = { agents: estimates, expectedCoverage, latencyP95Ms };
      if (!best || score > best.score) best = { portfolio, score, size };
      if (size === preferred && expectedCoverage >= target) {
        if (!preferredBest || score > preferredBest.score) preferredBest = { portfolio, score, size };
      }
    }
  }

  return (preferredBest ?? best)?.portfolio ?? { agents: [], expectedCoverage: 0, latencyP95Ms: 0 };
}
