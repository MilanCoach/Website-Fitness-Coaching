export const RETRY_DELAYS=[1000,2000,5000,10000,30000,60000];
export const retryable=error=>!error?.code||error?.status>=500||error?.status===429||['service_unavailable','email_delivery_pending','billing_temporarily_unavailable'].includes(error?.code);
export function diagnosticFields(operation,error,correlationId){
 const allowed=value=>typeof value==='string'&&/^[a-zA-Z0-9_.:-]{1,120}$/.test(value);
 return {operation:allowed(operation)?operation:'unknown',code:allowed(error?.code)?error.code:error?.name==='TimeoutError'?'request_timeout':'sync_failed',correlationId};
}
