import { useState } from 'react';
import type { SyntheticEvent } from 'react';
import { ApiError } from '../services/api';
import { Logo } from './Logo';

function explain(error: unknown): string {
  if (!(error instanceof ApiError)) return 'The server could not be reached.';
  if (error.status === 401) return 'The email or password is incorrect.';
  if (error.status === 429) return 'Too many attempts. Wait 15 minutes, then try again.';
  return 'Sign-in is unavailable. Try again shortly.';
}

interface SignInProps {
  notice: string | null;
  onSignIn: (email: string, password: string) => Promise<void>;
  onViewSample: () => void;
}

export function SignIn({ notice, onSignIn, onViewSample }: SignInProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(notice);

  const submit = async (event: SyntheticEvent) => {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      await onSignIn(email, password);
    } catch (error) {
      setMessage(explain(error));
      setPassword('');
      setBusy(false);
    }
  };

  return (
    <main className="sign-in">
      <form onSubmit={(event) => void submit(event)}>
        <p className="brand">
          <Logo size={30} />
          VibriQ
        </p>
        <h1>Sign in</h1>
        <label>
          Email
          <input
            type="email"
            autoComplete="username"
            required
            maxLength={254}
            value={email}
            onChange={(event) => {
              setEmail(event.target.value);
            }}
          />
        </label>
        <label>
          Password
          <input
            type="password"
            autoComplete="current-password"
            required
            maxLength={128}
            value={password}
            onChange={(event) => {
              setPassword(event.target.value);
            }}
          />
        </label>
        <p className="sign-in-message" role="alert">
          {message}
        </p>
        <button type="submit" className="primary" disabled={busy}>
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
        <p className="quiet">
          No account?{' '}
          <button type="button" className="link" onClick={onViewSample}>
            View sample data
          </button>
        </p>
      </form>
    </main>
  );
}
