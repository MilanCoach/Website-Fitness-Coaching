export const DEFAULT_CALL_CANCELLATION = 'Sorry, I need to cancel our call. Thank you for understanding.';
export const callCancellationMessage = reason => typeof reason === 'string' && reason.trim() ? reason.trim() : DEFAULT_CALL_CANCELLATION;
