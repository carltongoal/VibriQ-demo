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

function Demo({ onExit }: { onExit?: () => void }) {
  const [percent, setPercent] = useState(1);
  const data = useMemo(() => createDemoData(percent / 100), [percent]);
  return (
    <Workspace
      data={data}
      error={null}
      account={null}
      onToggleDemo={onExit}
      tolerance={{ percent, setPercent }}
    />
  );
}

export default function App() {
  if (import.meta.env.MODE === 'demo') return <Demo />;
  return <SessionApp />;
}

function SessionApp() {
  const { state, signIn, signOut, expire } = useSession();
  const [showDemo, setShowDemo] = useState(false);
  if (showDemo)
    return (
      <Demo
        onExit={() => {
          setShowDemo(false);
        }}
      />
    );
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
