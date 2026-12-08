/* Ledger app settings. Neither value is a secret. */
window.APP_CONFIG = {
  // Google sign-in client ID (the same one the Maintenance and SuperValue apps use)
  clientId: '557448753199-cip0uvqhm1l94md1tj666tv7llnp0lga.apps.googleusercontent.com',
  // One book per sheet: its Apps Script web app (Deploy → Manage deployments → Web app URL, ends in /exec).
  // A book whose sheet isn't shared with the signed-in account is not shown. Andrew stays first (gas/deploy.js reads its URL).
  books: [
    { id: 'andrew', name: 'Andrew',
      scriptUrl: 'https://script.google.com/macros/s/AKfycbyKdfA0Asjsq-G6XvE0fbUnWqYfW9Z-gnzMlY1BOnjERjztz6J8K2BhH6V9I8jUaojWPA/exec' },
    { id: 'phx', name: 'PHX',     // the PHX-Cash sheet: ledger, Pig Lovers, Cash count, Crew tips (gas/phx/)
      scriptUrl: 'https://script.google.com/macros/s/AKfycbzvWv7_dv80JRxHYEZsmsTOu7bNKcR0jUq49-86rO4plpRoFDuUubc-vVOR8vYBIBGzEw/exec' }
  ]
};
