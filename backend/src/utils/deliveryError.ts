/** Only throw this when the provider could not have accepted the request. */
export class DeliveryRejected extends Error {}

export function refusedBeforeSend(error: unknown) {
  const code = (error as { code?: string })?.code;
  return !!code && ['ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'ENETUNREACH'].includes(code);
}
