import { FormEvent, useState } from 'react';
import type { UserDetailDto } from '@/lib/api/access';

interface Props {
  user: UserDetailDto;
  /** Resolves to true when the address was saved. */
  onSave: (email: string) => Promise<boolean>;
}

/** The address the person signs in with and where password reset links go. */
export default function AccountEmailSection({ user, onSave }: Props) {
  const [editing, setEditing] = useState(false);
  const [email, setEmail] = useState('');
  const [saving, setSaving] = useState(false);

  const startEditing = () => {
    setEmail(user.hasRealEmail ? user.email : '');
    setEditing(true);
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    if (await onSave(email)) setEditing(false);
    setSaving(false);
  };

  return (
    <section aria-labelledby="user-email-heading">
      <h3 id="user-email-heading" className="mb-2 text-sm font-semibold uppercase tracking-wide text-slate-500">Email de autentificare</h3>
      {editing ? (
        <form onSubmit={submit} className="flex flex-col gap-3 rounded-xl border border-line-strong p-4">
          <label htmlFor="account-email" className="font-semibold text-slate-800">Adresă de email</label>
          <input
            id="account-email"
            type="email"
            autoComplete="off"
            required
            maxLength={254}
            value={email}
            onChange={event => setEmail(event.target.value)}
            placeholder="nume@exemplu.ro"
            className="min-h-12 rounded-xl border border-line-strong px-4 text-base"
          />
          <p className="text-sm text-slate-600">Persoana se va autentifica cu această adresă. Se schimbă și în fișa de membru.</p>
          <div className="flex gap-3">
            <button type="submit" disabled={saving} className="min-h-12 rounded-xl bg-brand px-5 font-semibold text-white hover:bg-brand-deep disabled:opacity-50">
              {saving ? 'Se salvează…' : 'Salvează'}
            </button>
            <button type="button" onClick={() => setEditing(false)} className="min-h-12 rounded-xl border border-line-strong bg-white px-5 font-semibold text-slate-800">
              Renunță
            </button>
          </div>
        </form>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line p-4">
          <div className="min-w-0">
            {user.hasRealEmail ? (
              <p className="break-words font-semibold text-slate-900">{user.email}</p>
            ) : (
              <>
                <p className="font-semibold text-amber-800">Contul nu are încă un email real.</p>
                <p className="text-sm text-slate-600">Fără email, persoana nu își poate reseta parola.</p>
              </>
            )}
          </div>
          <button type="button" onClick={startEditing} className="min-h-12 rounded-xl border border-line-strong bg-white px-4 font-semibold text-slate-800 hover:bg-slate-50">
            {user.hasRealEmail ? 'Schimbă emailul' : 'Adaugă email'}
          </button>
        </div>
      )}
    </section>
  );
}
