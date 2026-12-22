import { useCallback, useEffect, useState } from 'react';
import type { Session } from '../types';
import { ApiError, fetchSession, signIn, signOut } from './api';

const REQUEST_TIMEOUT_MS = 10_000;

export type SessionState =
  | { status: 'checking' }
  | { status: 'signed-out'; notice: string | null }
  | { status: 'signed-in'; session: Session };

export function useSession() {
  const [state, setState] = useState<SessionState>({ status: 'checking' });

  // The cookie outlives the page, so a reload resumes the session.
  useEffect(() => {
    const controller = new AbortController();
    const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
    fetchSession(AbortSignal.any([controller.signal, timeout])).then(
      (session) => {
        setState({ status: 'signed-in', session });
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        const signedOut = error instanceof ApiError && error.status === 401;
        setState({
          status: 'signed-out',
          notice: signedOut ? null : 'The server could not be reached.',
        });
      },
    );
    return () => {
      controller.abort();
    };
  }, []);

  return {
    state,
    signIn: useCallback(async (email: string, password: string) => {
      setState({ status: 'signed-in', session: await signIn(email, password) });
    }, []),
    signOut: useCallback(async (session: Session) => {
      await signOut(session);
      setState({ status: 'signed-out', notice: null });
    }, []),
    expire: useCallback(() => {
      setState({ status: 'signed-out', notice: 'Your session has ended. Sign in again.' });
    }, []),
  };
}
