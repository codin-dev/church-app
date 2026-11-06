import { redirect } from 'next/navigation';

// Roles and permissions are managed in "Utilizatori și acces" now.
export default function RbacPage() {
  redirect('/dashboard/users');
}
