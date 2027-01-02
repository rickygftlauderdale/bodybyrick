import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
const state = vi.hoisted(() => ({ ai: false }));
vi.mock('@tanstack/react-router', () => ({ createFileRoute: () => (v: unknown) => v, Link: ({children}: {children: React.ReactNode}) => <a>{children}</a> }));
vi.mock('@/lib/me', () => ({ useMe: () => ({data: {aiCoachAccess: state.ai}}) }));
vi.mock('@/components/AppShell', () => ({ AppShell: ({children}: {children: React.ReactNode}) => <main>{children}</main>, pageHead: () => ({}) }));
vi.mock('@/components/CommunityNav', () => ({ CommunityNav: () => <nav /> }));
vi.mock('@/components/CoachChat', () => ({ CoachChat: () => <div>Assistant conversation</div> }));
import { Route } from '@/routes/_authenticated/client.chat';
afterEach(cleanup);
function Page() { const Component = (Route as unknown as {component: React.ComponentType}).component; return <Component />; }
it('the $29 member sees an upgrade prompt rather than chat or live recording', () => {
 state.ai = false; render(<Page />);
 expect(screen.getByRole('heading',{name:'Add your gym assistant'})).toBeTruthy();
 expect(screen.queryByText('Assistant conversation')).toBeNull();
 expect(screen.getByText(/\$39.99\/month/)).toBeTruthy();
});
it('an AI-enabled member can reach the existing assistant conversation', () => {
 state.ai = true; render(<Page />);
 expect(screen.getByText('Assistant conversation')).toBeTruthy();
 expect(screen.queryByRole('heading',{name:'Add your gym assistant'})).toBeNull();
});
