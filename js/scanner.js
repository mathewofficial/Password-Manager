/* Vaultly — QR scanning for authenticator setup (uses the browser's BarcodeDetector when available) */
(function (g) {
  'use strict';
  const VL = (g.VL = g.VL || {});

  const supported = () => typeof g.BarcodeDetector === 'function';
  function detector() { return new g.BarcodeDetector({ formats: ['qr_code'] }); }

  async function scanFile(file) {
    if (!supported()) throw new Error('QR scanning is not supported in this browser. Paste the setup key or otpauth:// link instead.');
    const bmp = await createImageBitmap(file);
    try {
      const found = await detector().detect(bmp);
      return found.length ? found[0].rawValue : null;
    } finally { if (bmp.close) bmp.close(); }
  }

  /** Start camera scanning; returns a stop() function. */
  async function startCamera(video, onResult) {
    if (!supported()) throw new Error('QR scanning is not supported in this browser.');
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('Camera access is not available here.');
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
    video.srcObject = stream;
    await video.play();
    const det = detector();
    let stopped = false;
    const timer = setInterval(async () => {
      if (stopped || video.readyState < 2) return;
      try {
        const f = await det.detect(video);
        if (f.length) { stop(); onResult(f[0].rawValue); }
      } catch (e) { /* keep trying */ }
    }, 300);
    function stop() {
      if (stopped) return;
      stopped = true;
      clearInterval(timer);
      stream.getTracks().forEach((t) => t.stop());
      video.srcObject = null;
    }
    return stop;
  }

  VL.scanner = { supported, scanFile, startCamera };
})(globalThis);
