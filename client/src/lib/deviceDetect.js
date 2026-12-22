// Device classification strictly based on device category signals (User-Agent Client Hints,
// userAgent, platform) — NEVER viewport width, height, screen resolution, or browser zoom.
// Touchscreen laptops (e.g., HP EliteBook 830 G8) are explicitly ALLOWED.

export function classifyDevice({
  userAgent = '',
  platform = '',
  userAgentDataMobile = null,
  userAgentDataPlatform = '',
  maxTouchPoints = 0,
} = {}) {
  const ua = String(userAgent || '');
  const plat = String(userAgentDataPlatform || platform || '');
  const uaLower = ua.toLowerCase();
  const platLower = plat.toLowerCase();

  // Explicit desktop OS platforms (allow even with touchscreen / maxTouchPoints > 0 / small viewport / zoom)
  const isWindowsDesktop = platLower.includes('win') || uaLower.includes('windows nt');
  const isChromeOs = platLower.includes('cros') || uaLower.includes('cros');
  const isLinuxDesktop =
    (platLower.includes('linux') || uaLower.includes('x11; linux')) &&
    !uaLower.includes('android') &&
    !platLower.includes('android');

  // Mobile/Tablet explicit checks
  if (userAgentDataMobile === true) {
    return { allowed: false, deviceType: 'mobile', reason: 'Mobile device detected via browser hints.' };
  }
  if (/android/i.test(ua) || platLower.includes('android')) {
    const isTablet = !/mobile/i.test(ua) || /tablet/i.test(ua);
    return {
      allowed: false,
      deviceType: isTablet ? 'tablet' : 'mobile',
      reason: isTablet ? 'Android tablet is not supported.' : 'Android phone is not supported.',
    };
  }
  if (/iphone|ipod/i.test(ua) || platLower.includes('iphone') || platLower.includes('ipod')) {
    return { allowed: false, deviceType: 'mobile', reason: 'iPhone is not supported.' };
  }
  if (/ipad/i.test(ua) || platLower.includes('ipad')) {
    return { allowed: false, deviceType: 'tablet', reason: 'iPad is not supported.' };
  }
  // iPadOS 13+ reports Macintosh UA with multi-touch (Windows laptops do NOT hit this branch)
  if (!isWindowsDesktop && !isLinuxDesktop && !isChromeOs && /macintosh/i.test(ua) && maxTouchPoints > 1) {
    return { allowed: false, deviceType: 'tablet', reason: 'iPad is not supported.' };
  }
  if (/blackberry|iemobile|opera mini|windows phone|kindle|silk|playbook|\bmobile\b|\btablet\b/i.test(ua)) {
    return { allowed: false, deviceType: 'mobile', reason: 'Mobile or tablet device is not supported.' };
  }

  if (isWindowsDesktop || isChromeOs || isLinuxDesktop || /macintosh|mac os x/i.test(ua) || platLower.includes('mac')) {
    return { allowed: true, deviceType: 'desktop', reason: '' };
  }

  // Default allow only if no mobile/tablet signal matched (avoids false positives on obscure desktop browsers)
  return { allowed: true, deviceType: 'desktop', reason: '' };
}

export async function detectCurrentDevice() {
  if (typeof navigator === 'undefined') {
    return { allowed: true, deviceType: 'desktop', reason: '', label: 'Desktop' };
  }

  let userAgentDataMobile = null;
  let userAgentDataPlatform = '';
  let model = '';

  try {
    const uaData = navigator.userAgentData;
    if (uaData) {
      if (typeof uaData.mobile === 'boolean') userAgentDataMobile = uaData.mobile;
      if (uaData.platform) userAgentDataPlatform = String(uaData.platform);
      if (typeof uaData.getHighEntropyValues === 'function') {
        const hi = await uaData.getHighEntropyValues(['platform', 'model', 'mobile']).catch(() => null);
        if (hi) {
          if (typeof hi.mobile === 'boolean') userAgentDataMobile = hi.mobile;
          if (hi.platform) userAgentDataPlatform = String(hi.platform);
          if (hi.model) model = String(hi.model);
        }
      }
    }
  } catch {
    // Fallback to classic UA signals
  }

  const result = classifyDevice({
    userAgent: navigator.userAgent || '',
    platform: navigator.platform || '',
    userAgentDataMobile,
    userAgentDataPlatform,
    maxTouchPoints: Number(navigator.maxTouchPoints || 0),
  });

  const label = [userAgentDataPlatform || navigator.platform || 'Desktop', model].filter(Boolean).join(' · ');
  return { ...result, label };
}
