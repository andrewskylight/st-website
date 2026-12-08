// Trimmed copy: only the functions PhxApp.gs calls (the full file also has updateLastThreeDays, getJournalTotals,
// getStripeTotals, postAdjustments, testCrewTips and the Stripe conversion table).

// Returns [today, yesterday, day-before-yesterday] as Date objects at midnight (spreadsheet tz)
function getLastThreeDays(tz){
  const now = new Date();
  const todayStart = new Date(Utilities.formatDate(now, tz, "yyyy/MM/dd") + " 00:00:00");
  return [0, 1, 2].map(i => new Date(todayStart.getTime() - i * 24 * 60 * 60 * 1000));
}

// Compares Stripe vs journal totals per day, returns [{ date, dateKey, diff }]
// diff > 0: Stripe shows more tips than journal (under-logged)
// diff < 0: journal shows more tips than Stripe (over-logged)
function computeDiffs(targetDates, journalTotals, stripeTotals, tz){
  return targetDates.map(function(d){
    const dateKey = Utilities.formatDate(d, tz, "yyyy/MM/dd");
    const stripeAmount = stripeTotals[dateKey] || 0;
    const journalAmount = journalTotals[dateKey] || 0;
    const diff = Math.round((stripeAmount - journalAmount) * 100) / 100;
    return { date: d, dateKey, diff };
  });
}
