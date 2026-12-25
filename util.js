// Saf yardımcılar (tarayıcıdan bağımsız, node ile test edilir).
export function fmtTr(x, decimals = 1) {
  if (x === null || x === undefined || Number.isNaN(x)) return "veri yok";
  const out = new Intl.NumberFormat("tr-TR", { minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(x);
  return /^-[0,.]+$/.test(out) ? out.slice(1) : out;
}

export function fmtPct(x, decimals = 1) {
  if (x === null || x === undefined || Number.isNaN(x)) return "veri yok";
  const body = fmtTr(Math.abs(x) * 100, decimals);
  const zero = /^[0,.]+$/.test(body);
  return (x < 0 && !zero ? "-%" : "%") + body;
}

const MONTHS = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];
export function monthTr(ym) {
  if (!ym) return "veri yok";
  const [y, m] = ym.split("-");
  return `${MONTHS[Number(m) - 1]} ${y}`;
}

export function fmtDate(iso) {
  if (!iso) return "veri yok";
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d}.${m}.${y}`;
}

// Veri tarihinden bu yana geçen iş günü 2'den fazlaysa bayat sayılır.
export function isStale(asOf, today) {
  const d = new Date(asOf + "T00:00:00");
  const end = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  let weekdays = 0;
  for (let t = new Date(d.getTime() + 86400000); t <= end; t = new Date(t.getTime() + 86400000)) {
    const w = t.getDay();
    if (w !== 0 && w !== 6) weekdays += 1;
  }
  return weekdays > 2;
}
