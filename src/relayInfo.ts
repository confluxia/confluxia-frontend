import { useQuery } from '@tanstack/react-query'
import { apiGet } from './api'

export type RelayInfo = { enabled: boolean; configured: boolean; open: boolean }

/** Whether relaying is available at all. It is off if the service has no manager or an admin switched it off. */
export function useRelayInfo() {
  return useQuery({
    queryKey: ['relay-info'], refetchInterval: 30_000,
    queryFn: ({ signal }) => apiGet<RelayInfo>('relay', signal),
  })
}
