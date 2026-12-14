import { useEffect, useState } from 'react'

// useState + автосохранение в localStorage под ключом.
export function usePersistedState<T>(key: string, initial: T): [T, (v: T) => void] {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key)
      return raw !== null ? (JSON.parse(raw) as T) : initial
    } catch {
      return initial
    }
  })
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(value))
    } catch {
      /* приватный режим/переполнение — игнорируем */
    }
  }, [key, value])
  return [value, setValue]
}
