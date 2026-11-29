/* =============================================================
   ChefOS logo handling (ChefBranding)
   Used by the sidebar camera button and the Settings page.
   Needs: ChefSettings
============================================================= */

const ChefBranding = (() => {
  'use strict';

  const MAX_PX = 240;                       // logos are shrunk to fit this box before saving
  const MAX_FILE_BYTES = 2 * 1024 * 1024;
  const TYPES = Object.freeze(['image/png', 'image/jpeg', 'image/webp']);

  /** Resizes an image file to fit a square box and returns a PNG data URL. */
  function shrinkImage(file, maxPx = MAX_PX) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(reader.error);
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Image could not be decoded'));
        img.onload = () => {
          const scale = Math.min(1, maxPx / Math.max(img.width, img.height));
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(img.width * scale));
          canvas.height = Math.max(1, Math.round(img.height * scale));
          canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL('image/png'));
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  /** Validates, shrinks and saves a logo. Always resolves to { ok } or { ok: false, error }. */
  async function setLogoFromFile(file) {
    if (!file) return { ok: false, error: 'No file chosen.' };
    if (!TYPES.includes(file.type)) return { ok: false, error: 'Please choose a PNG, JPG or WebP image.' };
    if (file.size > MAX_FILE_BYTES) return { ok: false, error: 'Logo is too large. Maximum size is 2 MB.' };

    try {
      const dataUrl = await shrinkImage(file);
      if (!ChefSettings.sanitize({ logo: dataUrl }).logo) return { ok: false, error: 'That image is too detailed to store. Try a simpler logo.' };
      return ChefSettings.save({ logo: dataUrl }) ? { ok: true } : { ok: false, error: 'Could not save the logo. Browser storage may be full.' };
    } catch (err) {
      console.error('[Branding] Logo upload failed', err);
      return { ok: false, error: 'Could not use that image. Try a different file.' };
    }
  }

  const removeLogo = () => ChefSettings.save({ logo: null });

  return { TYPES, setLogoFromFile, removeLogo };
})();
