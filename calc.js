// Küçük yatırımcı hesabı: tutar seçilen hisselere eşit bölünür, tam lot alınır.
export function lotPlan(amount, prices, commission) {
  const tickers = Object.keys(prices);
  const perTicker = {};
  let spent = 0;
  let totalCommission = 0;
  if (!tickers.length || !(amount > 0)) {
    return { perTicker, leftover: amount, totalCommission: 0 };
  }
  const share = amount / tickers.length;
  for (const t of tickers) {
    const price = prices[t];
    let lots = price > 0 ? Math.floor(share / (price * (1 + commission))) : 0;
    while (lots > 0 && lots * price * (1 + commission) > share + 1e-9) lots -= 1;
    const cost = lots * price;
    const comm = cost * commission;
    perTicker[t] = { lots, cost, commission: comm };
    spent += cost + comm;
    totalCommission += comm;
  }
  return { perTicker, leftover: amount - spent, totalCommission };
}
