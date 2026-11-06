import { RegistrationRequest } from '@/types';

const maritalStatusLabels: Record<string, string> = {
  S: 'Necăsătorit(ă)',
  M: 'Căsătorit(ă)',
  W: 'Văduv(ă)',
  D: 'Divorțat(ă)',
};

const formatDate = (value: string) => new Date(value).toLocaleDateString('ro-RO');

/** Everything else the applicant filled in, as on the paper "Cerere de membru". */
export default function RegistrationDetails({ registration }: { registration: RegistrationRequest }) {
  const address = [
    registration.address_street && `Str. ${registration.address_street}`,
    registration.address_street_no && `nr. ${registration.address_street_no}`,
    registration.address_block_no && `bl. ${registration.address_block_no}`,
    registration.address_stairway && `sc. ${registration.address_stairway}`,
    registration.address_floor && `et. ${registration.address_floor}`,
    registration.address_appartment_no && `ap. ${registration.address_appartment_no}`,
    registration.address_city,
  ].filter(Boolean).join(', ');

  const rows: [string, string | null | undefined][] = [
    ['Adresa', address],
    ['Stare civilă', registration.marital_status ? maritalStatusLabels[registration.marital_status] : null],
    ['Soț / soție', registration.spouse_name],
    ['Apartenența religioasă a soțului / soției', registration.spouse_religion],
    ['Botezat(ă) la', registration.baptism_date],
    ['Botezat(ă) de', registration.baptised_by],
    ['În biserica', registration.baptism_church],
    ['Angajament', registration.commitments_accepted_at ? `Acceptat la ${formatDate(registration.commitments_accepted_at)}` : 'Nu (cerere veche)'],
    ['Consimțământ GDPR', registration.consent_accepted_at ? `Acordat la ${formatDate(registration.consent_accepted_at)}` : 'Nu (cerere veche)'],
    ['Note', registration.notes],
    ['Motiv respingere', registration.rejection_reason],
  ];
  const children = registration.children ?? [];

  return (
    <div className="mt-4 rounded-xl bg-slate-50 p-4 text-sm">
      <dl className="grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2">
        {rows.filter(([, value]) => value).map(([label, value]) => (
          <div key={label}>
            <dt className="font-medium text-slate-500">{label}</dt>
            <dd className="text-slate-900">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-4">
        <p className="font-medium text-slate-500">Copiii familiei</p>
        {children.length === 0 ? (
          <p className="text-slate-900">Niciun copil trecut</p>
        ) : (
          <ul className="mt-1 space-y-1 text-slate-900">
            {children.map((child, index) => (
              <li key={index}>
                {child.last_name} {child.first_name}
                {child.gender && ` · ${child.gender === 'F' ? 'fată' : 'băiat'}`} · {formatDate(child.birth_date)}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
