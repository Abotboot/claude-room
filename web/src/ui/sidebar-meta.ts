import { modelShortName } from '../../../src/shared/models';
import { costUsd, formatUsd } from '../../../src/shared/pricing';
import type { Agent } from '../../../src/shared/state';

/** "Opus 4.6 · $0.42" (either part may be missing), or '' when nothing is known yet. */
export function metaText(a: Pick<Agent, 'model' | 'usage'>): string {
  const cost = costUsd(a.usage, a.model);
  return [modelShortName(a.model), cost === null ? null : formatUsd(cost)]
    .filter((x): x is string => x !== null)
    .join(' · ');
}
