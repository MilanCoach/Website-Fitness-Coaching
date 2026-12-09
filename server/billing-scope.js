// Financial history remains available, but only the current agreement can affect billing.
export const contractRows = (env,table,account,tail='') => {
 if(!['billing_pauses','billing_price_changes','billing_adjustments'].includes(table))throw new Error('Invalid billing history table');
 return env.ONBOARDING_DB.prepare(`SELECT * FROM ${table} WHERE client_id=?1 AND mode=?2 AND contract_id=?3 ${tail}`)
  .bind(account.client_id,account.mode,account.contract_id).all().then(result=>result.results||[]);
};
