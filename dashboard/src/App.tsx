import { useMemo, useState } from 'react';
import { SignIn } from './components/SignIn';
import { Workspace } from './components/Workspace';
import { createDemoData } from './services/demoData';
import { useDashboardData } from './services/useDashboardData';
import { useSession } from './services/useSession';
import type { Session } from './types';

interface LiveWorkspaceProps {
  session: Session;
  onSignOut: (session: Session) => Promise<void>;
  onSessionEnded: () => void;
  onViewDemo: () => void;
}

function LiveWorkspace({ session, onSignOut, onSessionEnded, onViewDemo }: LiveWorkspaceProps) {
  const { data, error } = useDashboardData(onSessionEnded);
  return (
    <Workspace
      data={data}
      error={error}
      account={{ email: session.user.email, signOut: () => onSignOut(session) }}
      onToggleDemo={onViewDemo}
    />
  );
}

export default function App() {
  const { state, signIn, signOut, expire } = useSession();
  const [showDemo, setShowDemo] = useState(false);
  const demo = useMemo(() => (showDemo ? createDemoData() : null), [showDemo]);

  if (demo) {
    return (
      <Workspace
        data={demo}
        error={null}
        account={null}
        onToggleDemo={() => {
          setShowDemo(false);
        }}
      />
    );
  }
  const viewDemo = () => {
    setShowDemo(true);
  };
  if (state.status === 'signed-in') {
    return (
      <LiveWorkspace
        session={state.session}
        onSignOut={signOut}
        onSessionEnded={expire}
        onViewDemo={viewDemo}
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
  return <SignIn notice={state.notice} onSignIn={signIn} onViewDemo={viewDemo} />;
}
