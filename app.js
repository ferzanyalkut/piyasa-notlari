import { lotPlan } from "./calc.js";
import { fmtDate, fmtPct, fmtTr, isStale, monthTr } from "./util.js";

export { fmtTr, isStale };

const BENCH = [["nominal", "Nominal"], ["vs_cpi", "TÜFE'ye göre"], ["vs_usd", "Dolara göre"],
  ["vs_gold", "Gram altına göre"], ["vs_deposit", "Mevduata göre"], ["vs_index", "BIST 30'a göre"]];
const PERIOD_LABEL = { "1A": "1 ay", "3A": "3 ay", "1Y": "1 yıl", "3Y": "3 yıl" };
const FACTOR_LABEL = {
  valuation: "Değerleme", roe: "Özkaynak kârlılığı", leverage: "Borçluluk", dividend_yield: "Temettü verimi",
  real_return_3y: "3 yıllık reel getiri", ret_1m: "1 aylık getiri", ret_3m: "3 aylık getiri",
  ma_position: "Hareketli ortalama konumu", rel_strength: "Endekse göre güç", volatility: "Oynaklık",
};

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const na = (s) => (s === "veri yok" ? `<span class="na">veri yok</span>` : s);
const signed = (x, d = 1) => (x === null || x === undefined ? na("veri yok")
  : `<span class="${x >= 0 ? "pos" : "neg"}">${fmtPct(x, d)}</span>`);
const parseTr = (s) => Number(String(s).replace(/\./g, "").replace(",", "."));

let panel = null;

async function load() {
  const sample = new URLSearchParams(location.search).has("ornek");
  const res = await fetch(sample ? "data/panel.sample.json" : "data/panel.json", { cache: "no-store" });
  if (!res.ok) throw new Error("Veri dosyası okunamadı");
  return res.json();
}

function banners() {
  const out = [];
  if (isStale(panel.as_of, new Date())) {
    out.push(`<div class="banner"><strong>Veriler güncel değil.</strong>Son veri tarihi ${fmtDate(panel.as_of)}. Otomatik güncelleme çalışmamış olabilir.</div>`);
  }
  if (!panel.universe_verified) {
    out.push(`<div class="banner">BIST 30 üye listesi henüz resmi listeyle doğrulanmadı.</div>`);
  }
  if (panel.errors && panel.errors.length) {
    out.push(`<div class="banner"><strong>Bazı veriler alınamadı:</strong>${panel.errors.map(esc).join("<br>")}</div>`);
  }
  document.getElementById("banners").innerHTML = out.join("");
}

function scoreCell(x) {
  return x === null || x === undefined ? na("veri yok") : `<span class="score">${fmtTr(x, 0)}</span>`;
}

function renderTable() {
  const sort = document.getElementById("sort").value;
  const sector = document.getElementById("sector").value;
  const key = {
    long: (s) => s.scores.long, short: (s) => s.scores.short,
    real: (s) => s.returns?.["1Y"]?.vs_cpi, ticker: (s) => s.ticker,
  }[sort];
  const rows = panel.stocks.filter((s) => !sector || s.sector === sector).slice().sort((a, b) => {
    if (sort === "ticker") return a.ticker.localeCompare(b.ticker, "tr");
    const x = key(a), y = key(b);
    if (x === null || x === undefined) return 1;
    if (y === null || y === undefined) return -1;
    return y - x;
  });
  document.querySelector("#stocks tbody").innerHTML = rows.map((s) => `
    <tr tabindex="0" data-t="${esc(s.ticker)}">
      <td><span class="tick">${esc(s.ticker)}</span>${s.stale ? '<span class="tag">eski veri</span>' : ""}<span class="name">${esc(s.name)}</span></td>
      <td class="hide-sm">${esc(s.sector)}</td>
      <td class="num hide-xs">${na(fmtTr(s.close, 2))}</td>
      <td class="num">${scoreCell(s.scores.long)}</td>
      <td class="num">${scoreCell(s.scores.short)}</td>
      <td class="num">${signed(s.returns?.["1Y"]?.vs_cpi)}</td>
    </tr>`).join("");
}

function factorTable(f) {
  if (!f) return `<p class="na">veri yok</p>`;
  return `<div class="grid"><table><thead><tr><th>Etken</th><th class="num">Sıra (0–100)</th><th class="num">Ağırlık</th></tr></thead><tbody>${
    Object.entries(f).map(([k, e]) => `<tr><td>${FACTOR_LABEL[k] || k}</td><td class="num">${na(fmtTr(e.pct, 0))}</td><td class="num">${fmtPct(e.weight, 0)}</td></tr>`).join("")
  }</tbody></table></div>`;
}

function macroText(m) {
  if (!m) return `<p class="na">veri yok</p>`;
  const lines = [];
  if (m.usd_10pct_move !== null) lines.push(`Geçmiş ${m.weeks_used} haftada dolar %10 arttığında bu hisse ortalama ${fmtPct(m.usd_10pct_move / 100)} hareket etti.`);
  if (m.beta !== null) lines.push(`Piyasa duyarlılığı (beta): ${fmtTr(m.beta, 2)}. BIST 30 %1 değiştiğinde ortalama %${fmtTr(m.beta, 2)} hareket etti.`);
  lines.push(m.on_hike !== null ? `TCMB faiz artırımı günlerinde ortalama tepki: ${fmtPct(m.on_hike)} (${m.n_hike} karar).` : `Faiz artırımı tepkisi için yeterli karar yok (${m.n_hike}).`);
  lines.push(m.on_cut !== null ? `TCMB faiz indirimi günlerinde ortalama tepki: ${fmtPct(m.on_cut)} (${m.n_cut} karar).` : `Faiz indirimi tepkisi için yeterli karar yok (${m.n_cut}).`);
  return `<ul>${lines.map((l) => `<li>${l}</li>`).join("")}</ul>`;
}

function openCard(t) {
  const s = panel.stocks.find((x) => x.ticker === t);
  if (!s) return;
  document.getElementById("card-title").textContent = `${s.ticker} · ${s.name}`;
  const r = s.returns;
  const retGrid = r ? `<div class="grid"><table><thead><tr><th></th>${Object.keys(PERIOD_LABEL).map((p) => `<th class="num">${PERIOD_LABEL[p]}</th>`).join("")}</tr></thead><tbody>${
    BENCH.map(([k, label]) => `<tr><td>${label}</td>${Object.keys(PERIOD_LABEL).map((p) => `<td class="num">${signed(r[p]?.[k])}</td>`).join("")}</tr>`).join("")
  }</tbody></table></div><p class="hint">Getiriler ${r.price_only ? "yalnızca fiyat değişimidir (temettü verisi yok)" : "temettü dahildir"}. TÜFE: ${r.cpi_month ? monthTr(r.cpi_month) + "'e kadar açıklanan veri" : "veri yok"}.</p>` : `<p class="na">veri yok</p>`;
  const ra = s.ratios;
  const ratioList = ra ? `<ul>
      <li>F/K: ${na(fmtTr(ra.pe, 1))}</li><li>PD/DD: ${na(fmtTr(ra.pb, 2))}</li>
      ${s.financial ? "" : `<li>FD/FAVÖK: ${na(fmtTr(ra.ev_ebitda, 1))}</li><li>Net borç / özkaynak: ${na(fmtTr(ra.leverage, 2))}</li>`}
      <li>Özkaynak kârlılığı: ${na(fmtPct(ra.roe))}</li><li>Temettü verimi: ${na(fmtPct(ra.dividend_yield))}</li>
    </ul><p class="hint">Mali tablo dönemi: ${esc(s.fundamentals_period || "veri yok")}</p>` : `<p class="na">veri yok</p>`;
  const dv = s.dividends || {};
  const divText = `<ul>${dv.last ? `<li>Son temettü: ${fmtDate(dv.last.date)}, hisse başına ${fmtTr(dv.last.per_share, 2)} TL</li>` : `<li class="na">Son temettü: veri yok</li>`}${
    (dv.upcoming || []).map((u) => `<li>Açıklanan: ${fmtDate(u.date)}, brüt ${fmtTr(u.gross_per_share, 2)} TL</li>`).join("")}</ul>`;
  const kapList = s.kap === null || s.kap === undefined ? `<p class="na">veri yok (KAP bildirimleri alınamadı)</p>` : s.kap.length ? `<ul class="kap">${s.kap.map((k) => `<li>${fmtDate(k.date)} · ${
    k.summary ? `${esc(k.summary)} <span class="ai">yapay zekâ özeti</span>` : esc(k.title)} · <a href="${esc(k.url)}" target="_blank" rel="noopener">bildirim</a></li>`).join("")}</ul>`
    : `<p class="hint">Son 30 günde bildirim yok.</p>`;
  document.getElementById("card-body").innerHTML = `
    <p class="hint">Son fiyat ${na(fmtTr(s.close, 2))} TL · veri tarihi ${fmtDate(s.data_date)}${s.stale ? " (eski veri)" : ""} · ${esc(s.sector)}</p>
    <h3>Uzun vade puanı: ${scoreCell(s.scores.long)}</h3><ul>${s.reasons.long.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
    <h3>Kısa vade puanı: ${scoreCell(s.scores.short)}</h3><ul>${s.reasons.short.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
    <h3>Gerçek getiri</h3>${retGrid}
    <h3>Oranlar</h3>${ratioList}
    <h3>Makro duyarlılık</h3>${macroText(s.macro)}
    <h3>Temettü</h3>${divText}
    <h3>KAP bildirimleri</h3>${kapList}
    <h3>Puan ayrıntısı</h3><p class="hint">Uzun vade</p>${factorTable(s.factors?.long)}<p class="hint">Kısa vade</p>${factorTable(s.factors?.short)}`;
  document.getElementById("card").showModal();
}

function renderScoreboard() {
  const sb = panel.scoreboard || {};
  const el = document.getElementById("scoreboard");
  if (!sb.started) {
    el.innerHTML = `<div class="box">Sonuç tablosu ilk haftalık fotoğrafla başlayacak; ilk sonuçlar 4 hafta sonra görünecek.</div>`;
    return;
  }
  const hs = Object.keys(sb.summary || {});
  const anyRows = (sb.rows || []).length > 0;
  const summary = `<div class="grid"><table><thead><tr><th>Süre</th><th>Sıralama</th><th class="num">Ölçülen hafta</th><th class="num">Endeksi geçme oranı</th><th class="num">Ortalama fark</th></tr></thead><tbody>${
    hs.flatMap((h) => ["long", "short"].map((k) => {
      const s = sb.summary[h][k];
      return `<tr><td>${h} hafta</td><td>${k === "long" ? "Uzun vade" : "Kısa vade"}</td><td class="num">${s.count}</td><td class="num">${s.hit_rate === null ? na("veri yok") : fmtPct(s.hit_rate, 0)}</td><td class="num">${signed(s.avg_excess)}</td></tr>`;
    })).join("")}</tbody></table></div>`;
  const recent = (sb.rows || []).slice(-10).reverse().map((r) => `<tr><td>${fmtDate(r.snapshot)}</td><td>${r.horizon} hf</td><td>${r.kind === "long" ? "Uzun" : "Kısa"}</td><td>${r.top.map(esc).join(", ")}</td><td class="num">${signed(r.top_return)}</td><td class="num">${signed(r.index_return)}</td></tr>`).join("");
  el.innerHTML = `<p class="hint">Sonuç tablosu ${fmtDate(sb.started)} tarihinde başladı.${anyRows ? "" : " İlk sonuçlar 4 hafta sonra görünecek."}</p>${summary}${
    anyRows ? `<h3>Son ölçümler</h3><div class="grid"><table><thead><tr><th>Fotoğraf</th><th>Süre</th><th>Sıralama</th><th>İlk 5</th><th class="num">İlk 5 getirisi</th><th class="num">BIST 30</th></tr></thead><tbody>${recent}</tbody></table></div>` : ""}`;
}

function renderCalc() {
  const box = document.getElementById("calc-tickers");
  box.innerHTML = panel.stocks.filter((s) => s.close).map((s) => `<label><input type="checkbox" value="${esc(s.ticker)}"> ${esc(s.ticker)}</label>`).join("");
  document.getElementById("commission").value = fmtTr((panel.method?.commission_default ?? 0.002) * 100, 1);
  const update = () => {
    const amount = parseTr(document.getElementById("amount").value);
    const commission = parseTr(document.getElementById("commission").value) / 100;
    const picked = [...box.querySelectorAll("input:checked")].map((i) => i.value);
    const out = document.getElementById("calc-out");
    if (!(amount > 0) || !(commission >= 0)) { out.innerHTML = `<div class="box">Geçerli bir tutar ve komisyon girin.</div>`; return; }
    if (!picked.length) { out.innerHTML = `<div class="box">Hesap için en az bir hisse seçin.</div>`; return; }
    const prices = Object.fromEntries(picked.map((t) => [t, panel.stocks.find((s) => s.ticker === t).close]));
    const p = lotPlan(amount, prices, commission);
    const rows = picked.map((t) => {
      const x = p.perTicker[t];
      const s = panel.stocks.find((q) => q.ticker === t);
      const up = (s.dividends?.upcoming || []).map((u) => `${fmtDate(u.date)}: ${fmtTr(u.gross_per_share, 2)} TL`).join("; ");
      return `<tr><td>${esc(t)}</td><td class="num">${fmtTr(prices[t], 2)}</td><td class="num">${x.lots}</td><td class="num">${fmtTr(x.cost, 2)}</td><td class="num">${fmtTr(x.commission, 2)}</td><td>${up || "—"}</td></tr>`;
    }).join("");
    out.innerHTML = `<div class="box"><div class="grid"><table><thead><tr><th>Hisse</th><th class="num">Fiyat</th><th class="num">Lot</th><th class="num">Tutar</th><th class="num">Komisyon</th><th>Açıklanan temettü</th></tr></thead><tbody>${rows}</tbody></table></div>
      <p>Toplam komisyon: ${fmtTr(p.totalCommission, 2)} TL · Artan para: ${fmtTr(p.leftover, 2)} TL</p>
      <p class="hint">Komisyon getiriyi azaltır: ${fmtTr(p.totalCommission, 2)} TL komisyon, ${fmtTr(amount, 0)} TL'nin ${fmtPct(p.totalCommission / amount, 2)}'i kadardır; satışta bir kez daha ödenir.</p></div>`;
  };
  document.getElementById("calc").addEventListener("input", update);
  update();
}

function renderMethod() {
  const m = panel.method || {};
  const w = m.weights || {};
  const table = (o) => `<div class="grid"><table><tbody>${Object.entries(o || {}).map(([k, v]) => `<tr><td>${FACTOR_LABEL[k] || k}</td><td class="num">${fmtPct(v, 0)}</td></tr>`).join("")}</tbody></table></div>`;
  document.getElementById("method").innerHTML = `
    <div class="box"><strong>Uzun vade puanı ağırlıkları</strong>${table(w.long)}</div>
    <div class="box"><strong>Kısa vade puanı ağırlıkları</strong>${table(w.short)}</div>
    <div class="box"><ul>${(m.notes || []).map((n) => `<li>${esc(n)}</li>`).join("")}</ul></div>`;
}

async function main() {
  try {
    panel = await load();
  } catch (e) {
    document.getElementById("banners").innerHTML = `<div class="banner"><strong>Veri yüklenemedi.</strong>${esc(e.message)}</div>`;
    return;
  }
  document.getElementById("asof").textContent = `veri tarihi ${fmtDate(panel.as_of)}`;
  document.getElementById("generated").textContent = new Date(panel.generated_at).toLocaleString("tr-TR");
  document.getElementById("sources").textContent = (panel.sources || []).join(", ");
  const sectors = [...new Set(panel.stocks.map((s) => s.sector))].sort((a, b) => a.localeCompare(b, "tr"));
  document.getElementById("sector").insertAdjacentHTML("beforeend", sectors.map((s) => `<option>${esc(s)}</option>`).join(""));
  banners();
  renderTable();
  renderScoreboard();
  renderCalc();
  renderMethod();
  document.getElementById("sort").addEventListener("change", renderTable);
  document.getElementById("sector").addEventListener("change", renderTable);
  const tbody = document.querySelector("#stocks tbody");
  tbody.addEventListener("click", (e) => { const tr = e.target.closest("tr"); if (tr) openCard(tr.dataset.t); });
  tbody.addEventListener("keydown", (e) => { if (e.key === "Enter") { const tr = e.target.closest("tr"); if (tr) openCard(tr.dataset.t); } });
  document.getElementById("card-close").addEventListener("click", () => document.getElementById("card").close());
}

if (typeof document !== "undefined") main();
