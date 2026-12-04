export function buildAppLauncherHtml(appUrl: string): string {
  const safeUrl = appUrl.replace(/"/g, '&quot;');
  return `<!doctype html>
<html lang="bn">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="refresh" content="0;url=${safeUrl}" />
  <title>Ludo Mission App</title>
</head>
<body style="background:#0C1814;color:#F4EFE6;font-family:system-ui,-apple-system,sans-serif;display:flex;flex-direction:column;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:24px;text-align:center">
  <div style="max-width:420px;border:1px solid #2A4A3E;background:#13261F;border-radius:20px;padding:28px;">
    <h1 style="margin:0 0 10px;font-size:22px;color:#D4AF37;">Ludo Mission</h1>
    <p style="margin:0 0 18px;font-size:14px;color:#D6E2DC;line-height:1.6;">
      লুডু মিশন গেমস অ্যাপ চালু হচ্ছে... স্বয়ংক্রিয়ভাবে চালু না হলে নিচের বাটনে চাপুন।
    </p>
    <a href="${safeUrl}" style="display:inline-block;padding:12px 22px;border-radius:12px;background:#D4AF37;color:#0C1814;font-weight:700;text-decoration:none;font-size:14px;">
      Ludo Mission খুলুন
    </a>
  </div>
  <script>
    try { window.location.replace(${JSON.stringify(appUrl)}); } catch (e) {}
  </script>
</body>
</html>`;
}

export function buildDesktopShortcutContent(appUrl: string): string {
  return `[InternetShortcut]\r\nURL=${appUrl}\r\n`;
}

function triggerBlobDownload(content: string, mimeType: string, filename: string): boolean {
  try {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    return true;
  } catch {
    return false;
  }
}

export function downloadAppLauncherFile(appUrl: string): boolean {
  const html = buildAppLauncherHtml(appUrl);
  return triggerBlobDownload(html, 'text/html;charset=utf-8', 'Ludo-Mission-App.html');
}

export function downloadDesktopShortcutFile(appUrl: string): boolean {
  const shortcut = buildDesktopShortcutContent(appUrl);
  return triggerBlobDownload(shortcut, 'text/plain;charset=utf-8', 'Ludo-Mission.url');
}

export function shouldAutoReloadOnControllerChange(
  hadPriorController: boolean,
  hasAlreadyReloaded: boolean,
): boolean {
  return hadPriorController && !hasAlreadyReloaded;
}
