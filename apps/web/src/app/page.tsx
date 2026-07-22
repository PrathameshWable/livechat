import { redirect } from 'next/navigation';

export default function HomePage() {
  // Middleware bounces unauthenticated users to /login
  redirect('/workspaces');
}
