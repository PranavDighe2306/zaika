import QRCode from 'qrcode';

/** 128-bit random token, URL-safe. Phase 4 moves generation to the database/server. */
export function generateTableToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export const tableUrl = (token) => `${window.location.origin}/t/${token}`;

export function qrDataUrl(token, width = 512) {
  return QRCode.toDataURL(tableUrl(token), {
    width,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: { dark: '#1F1812', light: '#FFFFFF' },
  });
}

export async function downloadTableQr(table) {
  const href = await qrDataUrl(table.qr_token, 1024);
  const a = document.createElement('a');
  a.href = href;
  a.download = `zaika-table-${table.number}-qr.png`;
  a.click();
}
