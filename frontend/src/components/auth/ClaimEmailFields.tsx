interface Props {
  email: string;
  confirmEmail: string;
  onEmailChange: (value: string) => void;
  onConfirmEmailChange: (value: string) => void;
  inputClass: string;
}

/** Asked during activation when the member file has no email, so the account gets a real address. */
export default function ClaimEmailFields({ email, confirmEmail, onEmailChange, onConfirmEmailChange, inputClass }: Props) {
  return (
    <fieldset className="space-y-4 rounded-2xl border border-brand-200 bg-brand-50 p-5">
      <legend className="px-1 font-bold text-brand-deep">Adresa ta de email</legend>
      <p className="text-sm leading-6 text-brand-ink">
        La biserică nu avem un email pentru tine. Dacă ai unul, scrie-l aici: te vei putea autentifica cu el și îți vei putea schimba parola dacă o uiți.
        Dacă nu ai email, lasă câmpurile goale.
      </p>
      <div>
        <label htmlFor="claim-email" className="mb-2 block font-semibold text-slate-800">Email</label>
        <input
          id="claim-email"
          type="email"
          autoComplete="email"
          inputMode="email"
          maxLength={254}
          value={email}
          onChange={event => onEmailChange(event.target.value)}
          placeholder="nume@exemplu.ro"
          className={inputClass}
        />
      </div>
      <div>
        <label htmlFor="claim-email-confirm" className="mb-2 block font-semibold text-slate-800">Scrie emailul încă o dată</label>
        <input
          id="claim-email-confirm"
          type="email"
          autoComplete="off"
          inputMode="email"
          maxLength={254}
          required={email.trim().length > 0}
          value={confirmEmail}
          onChange={event => onConfirmEmailChange(event.target.value)}
          placeholder="nume@exemplu.ro"
          className={inputClass}
        />
      </div>
    </fieldset>
  );
}
