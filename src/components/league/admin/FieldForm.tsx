'use client'

import React, { useState } from 'react'

export type FieldValue = string | boolean
export interface Field {
  name: string
  label: string
  type?: 'text' | 'number' | 'color' | 'datetime-local' | 'textarea' | 'select' | 'checkbox' | 'url'
  options?: Array<{ value: string; label: string }>
  required?: boolean
  placeholder?: string
  wide?: boolean
  step?: number
}
export type FormValues = Record<string, FieldValue>

/**
 * 관리자 화면 공용 폼. 값은 화면에서 문자열로 다루고, 빈 칸은 null 로 보낸다.
 * onSubmit 이 오류 문장을 돌려주면 폼 안에 보여준다.
 */
export function FieldForm({ fields, initial, submitLabel, onSubmit, resetOnSuccess = false, children }: {
  fields: Field[]
  initial: FormValues
  submitLabel: string
  onSubmit: (values: Record<string, unknown>) => Promise<string | undefined>
  resetOnSuccess?: boolean
  children?: React.ReactNode
}) {
  const [values, setValues] = useState<FormValues>(initial)
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    setBusy(true)
    const payload = Object.fromEntries(fields.map(({ name, type }) => {
      const value = values[name] ?? (type === 'checkbox' ? false : '')
      if (typeof value === 'boolean') return [name, value]
      if (!value.trim()) return [name, null]
      return [name, type === 'number' ? Number(value) : value]
    }))
    const error = await onSubmit(payload)
    setBusy(false)
    setMessage({ text: error ?? '저장했습니다.', error: Boolean(error) })
    if (!error && resetOnSuccess) setValues(initial)
  }

  return (
    <form onSubmit={submit} className="lg-form">
      {fields.map((field) => {
        const value = values[field.name] ?? (field.type === 'checkbox' ? false : '')
        const set = (next: FieldValue) => setValues((current) => ({ ...current, [field.name]: next }))
        const shared = { className: 'lg-input', required: field.required, placeholder: field.placeholder, value: String(value) }
        if (field.type === 'checkbox') {
          return (
            <label key={field.name} className="lg-actions" style={{ minHeight: 36 }}>
              <input type="checkbox" checked={Boolean(value)} onChange={(event) => set(event.target.checked)} />{field.label}
            </label>
          )
        }
        return (
          <label key={field.name} className={`lg-field ${field.wide || field.type === 'textarea' ? 'lg-form__wide' : ''}`}>
            {field.label}
            {field.type === 'textarea' ? <textarea {...shared} rows={3} onChange={(event) => set(event.target.value)} />
              : field.type === 'select' ? (
                <select {...shared} onChange={(event) => set(event.target.value)}>
                  {field.options?.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                </select>
              ) : <input {...shared} type={field.type ?? 'text'} step={field.step} onChange={(event) => set(event.target.value)} />}
          </label>
        )
      })}
      <div className="lg-form__wide lg-actions">
        <button className="lg-btn lg-btn--main lg-btn--sm" disabled={busy}>{submitLabel}</button>
        {children}
        {message && <span role="status" className={message.error ? 'lg-error' : 'lg-small lg-muted'}>{message.text}</span>}
      </div>
    </form>
  )
}
