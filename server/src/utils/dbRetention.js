import RequestLog from '../models/RequestLog.js';

const MAX_LOG_DOCS = Number(process.env.MAX_LOG_DOCS || 50000);
const MAX_DATA_MB = Number(process.env.MAX_DB_DATA_MB || 25);
const CHECK_INTERVAL_MS = 60 * 1000;

async function pruneOldLogs() {
  try {
    const count = await RequestLog.countDocuments();
    const stats = await RequestLog.collection.stats().catch(() => null);
    const totalMb = stats ? (stats.size + stats.totalIndexSize) / (1024 * 1024) : 0;

    if (count <= MAX_LOG_DOCS && totalMb <= MAX_DATA_MB) {
      return;
    }

    // Delete oldest 20% of logs so newest traffic & Origin rules stay intact
    const deleteCount = Math.max(1000, Math.floor(count * 0.2));
    const oldestDocs = await RequestLog.find({}, { _id: 1 })
      .sort({ timestamp: 1 })
      .limit(deleteCount)
      .lean();

    if (oldestDocs.length > 0) {
      const ids = oldestDocs.map((d) => d._id);
      await RequestLog.deleteMany({ _id: { $in: ids } });
      console.log(
        `DB Retention: pruned ${ids.length} oldest RequestLog entries (was ${count} docs / ${totalMb.toFixed(1)} MB)`
      );
    }
  } catch (err) {
    console.error('DB Retention error:', err.message);
  }
}

export function startDbRetention() {
  pruneOldLogs();
  setInterval(pruneOldLogs, CHECK_INTERVAL_MS);
}
