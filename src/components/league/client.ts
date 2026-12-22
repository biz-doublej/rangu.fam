/** 대회 API 호출. 실패하면 error 에 사용자에게 보여줄 문장이 담긴다. */
export async function callLeague<T = Record<string, any>>(path: string, method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE' = 'GET', body?: unknown): Promise<Partial<T> & { error?: string }> {
  try {
    const response = await fetch(`/api/league/${path}`, {
      method,
      credentials: 'include',
      ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
    })
    const data = await response.json()
    return response.ok ? data : { error: data.error || '처리하지 못했습니다.' } as Partial<T> & { error: string }
  } catch {
    return { error: '서버에 연결하지 못했습니다. 잠시 뒤 다시 시도해 주세요.' } as Partial<T> & { error: string }
  }
}
