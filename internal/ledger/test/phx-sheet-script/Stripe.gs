// Trimmed copy: the debug logger getStripeCheckoutSessionsDetail_Log is left out.

// Extracts the canonical unit price from a product name suffix, e.g. "Pig Beach Extra-30" -> 30.
// Returns null if no numeric suffix is found.
function getUnitPriceFromProductName(productName){
  const suffixMatch = productName.match(/-(\d+)\s*$/);
  return suffixMatch ? parseInt(suffixMatch[1], 10) : null;
}


// Single Stripe fetch for a given day. Returns:
// {
//   date,
//   pigBeachExtraGross: raw (un-normalized) sum of Pig Beach Extra Stripe amounts, e.g. 63
//   pigBeachExtra: canonical/normalized Pig Beach Extra total (unit price x qty), e.g. 60
//   crewTips: canonical/normalized Crew Tips total
//   breakdown: [{ amount, pers, customer }] - one entry per Pig Beach Extra line item, canonical amount
// }
function getStripeDataForDate(targetDate){
  const result = {
    date: targetDate,
    pigBeachExtraGross: 0,
    pigBeachExtra: 0,
    crewTips: 0,
    breakdown: []
  };

  const apiKey = PropertiesService.getScriptProperties().getProperty('STRIPE_SECRET_KEY');
  if (!apiKey) {
    Logger.log('Stripe API key not set. Run setStripeApiKey() first.');
    return result;
  }

  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const tz = ss.getSpreadsheetTimeZone();

  const startOfDay = new Date(Utilities.formatDate(targetDate, tz, "yyyy/MM/dd") + " 00:00:00");
  const endOfDay = new Date(startOfDay.getTime() + 24 * 60 * 60 * 1000);
  const startTimestamp = Math.floor(startOfDay.getTime() / 1000);
  const endTimestamp = Math.floor(endOfDay.getTime() / 1000);

  const options = {
    method: "get",
    headers: { Authorization: "Bearer " + apiKey },
    muteHttpExceptions: true
  };

  const sessionsUrl = "https://api.stripe.com/v1/checkout/sessions?created[gte]=" + startTimestamp +
                       "&created[lt]=" + endTimestamp + "&limit=100";
  const sessionsResponse = UrlFetchApp.fetch(sessionsUrl, options);

  if (sessionsResponse.getResponseCode() !== 200) {
    Logger.log('Stripe API error: ' + sessionsResponse.getContentText());
    return result;
  }

  const sessions = JSON.parse(sessionsResponse.getContentText()).data;

  sessions.forEach(function(session){
    if (session.payment_status !== 'paid') return;

    const fullName = session.customer_details ? (session.customer_details.name || '') : '';

    const lineItemsUrl = "https://api.stripe.com/v1/checkout/sessions/" + session.id + "/line_items?expand[]=data.price.product";
    const lineItemsResponse = UrlFetchApp.fetch(lineItemsUrl, options);

    if (lineItemsResponse.getResponseCode() !== 200) {
      Logger.log('Could not fetch line items for session ' + session.id + ': ' + lineItemsResponse.getContentText());
      return;
    }

    const lineItems = JSON.parse(lineItemsResponse.getContentText()).data;

    lineItems.forEach(function(item){
      const productName = item.price && item.price.product && item.price.product.name
        ? item.price.product.name
        : '';
      const quantity = item.quantity || 0;
      const rawAmount = item.amount_total / 100;
      const unitPrice = getUnitPriceFromProductName(productName);

      if (productName.indexOf('Pig Beach Extra') === 0) {
        result.pigBeachExtraGross += rawAmount;

        if (unitPrice === null) {
          Logger.log('Warning: could not parse price suffix from product name "' + productName + '" - skipping normalization for this item.');
          return;
        }

        const canonicalAmount = unitPrice * quantity;
        result.pigBeachExtra += canonicalAmount;

        result.breakdown.push({
          amount: canonicalAmount,
          pers: quantity,
          customer: fullName
        });

      } else if (productName.indexOf('Crew Tips') === 0) {
        if (unitPrice === null) {
          Logger.log('Warning: could not parse price suffix from product name "' + productName + '" - skipping normalization for this item.');
          return;
        }
        result.crewTips += unitPrice * quantity;
      }
    });
  });

  const dateLabel = Utilities.formatDate(targetDate, tz, "MM/dd/yy");
  Logger.log(dateLabel + ' | Pig Beach Extra gross: $' + result.pigBeachExtraGross +
             ' | Pig Beach Extra canonical: $' + result.pigBeachExtra +
             ' | Crew Tips: $' + result.crewTips +
             ' | ' + result.breakdown.length + ' breakdown row(s).');

  return result;
}
