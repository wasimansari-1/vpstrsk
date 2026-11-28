import express from 'express';
import OriginRule from '../models/OriginRule.js';
import AllowedDomain from '../models/AllowedDomain.js';
import { trackerBus } from '../utils/eventBus.js';
import { extractHostname } from '../utils/normalize.js';

const router = express.Router();

router.get('/rules', async (_req, res) => {
  try {
    const rules = await OriginRule.find().sort({ updatedAt: -1 }).lean();
    return res.json({ rules });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.post('/rules/action', async (req, res) => {
  try {
    const {
      identifier,
      type = 'origin',
      action,
      customNewsTitle,
      customNewsMessage,
      customNewsMode = 'override',
      notes,
    } = req.body;

    if (!identifier) {
      return res.status(400).json({ error: 'identifier is required' });
    }

    const update = { type };
    if (typeof notes === 'string') update.notes = notes;

    switch (action) {
      case 'block':
        update.status = 'blocked';
        update.blockedAt = new Date();
        break;
      case 'unblock':
        update.status = 'monitored';
        update.blockedAt = null;
        break;
      case 'allow':
        update.status = 'allowed';
        update.blockedAt = null;
        break;
      case 'start_news':
        if (!customNewsMessage || !customNewsMessage.trim()) {
          return res.status(400).json({ error: 'Custom news message cannot be empty' });
        }
        update.customNewsEnabled = true;
        update.customNewsTitle = (customNewsTitle || 'KM2 Notice').trim();
        update.customNewsMessage = customNewsMessage.trim();
        update.customNewsMode = customNewsMode === 'inject' ? 'inject' : 'override';
        break;
      case 'stop_news':
        update.customNewsEnabled = false;
        break;
      default:
        return res.status(400).json({ error: 'Invalid action' });
    }

    const rule = await OriginRule.findOneAndUpdate(
      { identifier: identifier.trim() },
      { $set: update },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    ).lean();

    trackerBus.emit('rule', rule);
    return res.json({ ok: true, rule });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.get('/allowed-domains', async (_req, res) => {
  try {
    const domains = await AllowedDomain.find().sort({ createdAt: -1 }).lean();
    return res.json({ domains });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.post('/allowed-domains', async (req, res) => {
  try {
    const domain = extractHostname(req.body.domain || '');
    if (!domain) {
      return res.status(400).json({ error: 'Valid domain is required' });
    }
    const doc = await AllowedDomain.findOneAndUpdate(
      { domain },
      { $set: { domain, label: req.body.label || '', active: true } },
      { upsert: true, new: true }
    ).lean();
    return res.status(201).json({ ok: true, domain: doc });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

router.delete('/allowed-domains/:id', async (req, res) => {
  try {
    await AllowedDomain.findByIdAndDelete(req.params.id);
    return res.json({ ok: true });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

export default router;
