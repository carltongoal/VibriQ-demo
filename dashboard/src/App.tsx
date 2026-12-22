import { useMemo, useState } from 'react';
import { SignIn } from './components/SignIn';
import { Workspace } from './components/Workspace';
import { createSampleData } from './services/sampleData';
import { useDashboardData } from './services/useDashboardData';
import { useSession } from './services/useSession';
import type { Session } from './types';

interface LiveWorkspaceProps {
  session: Session;
  onSignOut: (session: Session) => Promise<void>;
  onSessionEnded: () => void;
  onViewSample: () => void;
}

function LiveWorkspace({ session, onSignOut, onSessionEnded, onViewSample }: LiveWorkspaceProps) {
  const { data, error } = useDashboardData(onSessionEnded);
  return (
    <Workspace
      data={data}
      error={error}
      account={{ email: session.user.email, signOut: () => onSignOut(session) }}
      onToggleSample={onViewSample}
    />
  );
}

export default function App() {
  const { state, signIn, signOut, expire } = useSession();
  const [showSample, setShowSample] = useState(false);
  const sample = useMemo(() => (showSample ? createSampleData() : null), [showSample]);

  if (sample) {
    return (
      <Workspace
        data={sample}
        error={null}
        account={null}
        onToggleSample={() => {
          setShowSample(false);
        }}
      />
    );
  }
  const viewSample = () => {
    setShowSample(true);
  };
  if (state.status === 'signed-in') {
    return (
      <LiveWorkspace
        session={state.session}
        onSignOut={signOut}
        onSessionEnded={expire}
        onViewSample={viewSample}
      />
    );
  }
  if (state.status === 'checking') {
    return (
      <p className="sign-in quiet" role="status">
        Connecting…
      </p>
    );
  }
  return <SignIn notice={state.notice} onSignIn={signIn} onViewSample={viewSample} />;
}
