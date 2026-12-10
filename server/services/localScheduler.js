import { AgentSettings } from '../models/index.js';
import { runScheduledSearchCycle } from './cronSearchService.js';

// Schedule after completion so a slow run cannot overlap the next local run.
export function startScheduler() {
  async function tick() {
    let minutes = 30;
    try {
      const settings = await AgentSettings.findOne({ singletonKey: 'default' }).lean();
      minutes = settings?.searchIntervalMinutes || minutes;
      if (settings?.agentEnabled) {
        const { status, execution } = await runScheduledSearchCycle({ triggerSource: 'local' });
        console.log('[Agent]', status, 'applications sent:', execution.emailsAutoSent || 0);
      }
    } catch (err) {
      console.error('[Agent] Search failed:', err.message);
    } finally {
      setTimeout(tick, minutes * 60_000).unref();
    }
  }
  void tick();
}
