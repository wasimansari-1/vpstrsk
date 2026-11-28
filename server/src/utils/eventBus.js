import { EventEmitter } from 'events';

class TrackerEventBus extends EventEmitter {}

export const trackerBus = new TrackerEventBus();
trackerBus.setMaxListeners(100);
