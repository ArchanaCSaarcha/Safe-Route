import { useState } from 'react'

const AUTH_API_URL = 'http://localhost:5000/api/auth'

export default function AuthPage({
  initialMode = 'login',
  promptMessage = '',
  onSuccess,
  onCancel,
}) {
  const [mode, setMode] = useState(initialMode)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [successNote, setSuccessNote] = useState('')

  const isRegister = mode === 'register'
  const inputClass =
    'mt-2 w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-slate-900 outline-none transition focus:border-teal-600 focus:ring-2 focus:ring-teal-100'

  function switchMode(nextMode) {
    setMode(nextMode)
    setError('')
    setSuccessNote('')
  }

  async function handleSubmit(event) {
    event.preventDefault()
    setSubmitting(true)
    setError('')
    setSuccessNote('')
    try {
      const endpoint = isRegister ? `${AUTH_API_URL}/register` : `${AUTH_API_URL}/login`
      const payload = isRegister
        ? { name: name.trim(), email: email.trim(), password }
        : { email: email.trim(), password }

      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const rawText = await response.text()
      let data = null
      try {
        data = rawText ? JSON.parse(rawText) : null
      } catch {
        data = null
      }

      if (!data) {
        if (response.status === 404 || rawText.trimStart().startsWith('<')) {
          throw new Error(
            'Your backend server is still running the old code. Stop it (Ctrl+C) and restart it with "node server.js" inside the backend folder.',
          )
        }
        throw new Error(`Server returned an unexpected response (${response.status}).`)
      }

      if (!response.ok) {
        throw new Error(data.error || data.message || 'Authentication failed.')
      }

      if (isRegister) {
        setMode('login')
        setName('')
        setPassword('')
        setSuccessNote('Account created! Please log in to enter SafeRoute.')
        return
      }

      onSuccess({ token: data.token, user: data.user, message: data.message })
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <section className="mx-auto max-w-md px-5 py-12 sm:py-16">
      {onCancel && (
        <button
          type="button"
          onClick={onCancel}
          className="mb-6 inline-flex items-center gap-1.5 text-sm font-semibold text-teal-800 hover:underline"
        >
          ← Back to SafeRoute
        </button>
      )}

      <div className="rounded-3xl border border-teal-100 bg-white p-7 shadow-sm sm:p-8">
        <div className="mb-6">
          <p className="text-xs font-bold uppercase tracking-wider text-teal-700">
            SafeRoute account
          </p>
          <h1 className="mt-1 text-2xl font-extrabold text-slate-900">
            {isRegister ? 'Create your account' : 'Log in to SafeRoute'}
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            {isRegister
              ? 'Sign up first, then log in to view and report hazards.'
              : 'Log in to enter the SafeRoute home page and view or report hazards.'}
          </p>
        </div>

        <div className="mb-6 grid grid-cols-2 rounded-xl bg-slate-100 p-1 text-sm font-bold">
          <button
            type="button"
            onClick={() => switchMode('login')}
            className={`rounded-lg py-2 transition ${
              !isRegister ? 'bg-white text-teal-800 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Login
          </button>
          <button
            type="button"
            onClick={() => switchMode('register')}
            className={`rounded-lg py-2 transition ${
              isRegister ? 'bg-white text-teal-800 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Sign up
          </button>
        </div>

        {successNote && (
          <p
            role="status"
            className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800"
          >
            {successNote}
          </p>
        )}

        {promptMessage && !error && !successNote && (
          <p
            role="status"
            className="mb-4 rounded-xl border border-teal-200 bg-teal-50 px-4 py-3 text-sm text-teal-900"
          >
            {promptMessage}
          </p>
        )}

        {error && (
          <p
            role="alert"
            className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
          >
            {error}
          </p>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {isRegister && (
            <label className="block text-sm font-semibold">
              Full name
              <input
                className={inputClass}
                type="text"
                required
                minLength={2}
                maxLength={60}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Arjun Nair"
                autoComplete="name"
              />
            </label>
          )}

          <label className="block text-sm font-semibold">
            Email
            <input
              className={inputClass}
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              autoComplete="email"
            />
          </label>

          <label className="block text-sm font-semibold">
            Password
            <input
              className={inputClass}
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={isRegister ? 'At least 6 characters' : 'Enter your password'}
              autoComplete={isRegister ? 'new-password' : 'current-password'}
            />
          </label>

          <button
            type="submit"
            disabled={submitting}
            className="mt-2 w-full rounded-xl bg-teal-700 px-6 py-3 font-bold text-white transition hover:bg-teal-800 disabled:opacity-60"
          >
            {submitting
              ? isRegister
                ? 'Creating account…'
                : 'Logging in…'
              : isRegister
                ? 'Create account'
                : 'Login'}
          </button>
        </form>
      </div>
    </section>
  )
}
