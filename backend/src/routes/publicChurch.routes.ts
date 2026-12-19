import { ChurchLocationService } from '../services/ChurchLocationService';
import { asyncHandler } from '../middleware/errorHandler';
import { Router } from 'express';
import { publicRateLimit } from '../middleware/publicRateLimit';
import { SettingsService } from '../services/SettingsService';
import { ChurchLogoService, isIconVariant } from '../services/ChurchLogoService';

const router = Router();
const settingsService = new SettingsService();
const logoService = new ChurchLogoService();
const CACHE = 'public, max-age=86400';
// helmet() sends same-origin by default, which blocks these images when the page and the API are on different
// ports (dev compose: page on 3001, API on 3000). Only the public logo and icons are meant to be embedded.
const IMAGE_HEADERS = {
  'Content-Type': 'image/png', 'Cache-Control': CACHE, 'X-Content-Type-Options': 'nosniff',
  'Cross-Origin-Resource-Policy': 'cross-origin',
};

// A whole congregation behind one church Wi-Fi (NAT) shares an IP, so the limit is generous.
const limit = publicRateLimit('public-church', 1000, 15 * 60 * 1000);

router.get('/', limit, async (_req, res, next) => {
  try {
    const data = await settingsService.getChurchIdentity();
    res.json({ success: true, data });
  } catch (error) {
    next(error);
  }
});

const churchLocation = new ChurchLocationService();
router.get('/location', limit, asyncHandler(async (_req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ success: true, data: await churchLocation.publicLocation() });
}));

router.get('/logo', limit, async (_req, res, next) => {
  try {
    const logo = await logoService.read();
    if (!logo) {
      res.status(404).json({ success: false, message: 'Sigla nu a fost găsită' });
      return;
    }
    res.set(IMAGE_HEADERS);
    res.send(logo);
  } catch (error) {
    next(error);
  }
});

router.get('/icon/:variant', limit, async (req, res, next) => {
  try {
    const { variant } = req.params;
    if (!isIconVariant(variant)) {
      res.status(404).json({ success: false, message: 'Pictograma nu există' });
      return;
    }
    const { primaryColor } = await settingsService.getChurchIdentity();
    const icon = await logoService.renderIcon(variant, primaryColor);
    if (!icon) {
      res.status(404).json({ success: false, message: 'Sigla nu a fost găsită' });
      return;
    }
    res.set(IMAGE_HEADERS);
    res.send(icon);
  } catch (error) {
    next(error);
  }
});

export default router;
