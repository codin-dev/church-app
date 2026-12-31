export const stages = ['received', 'approved', 'rejected'] as const;
export type Stage = typeof stages[number];
const labels = ['Cerere primită', 'Cerere aprobată', 'Cerere respinsă'];
const forms = {
  account: ['Activare cont', 'Am primit cererea de activare a contului. Veți primi răspuns după verificare.',
    'Contul a fost activat. Vă puteți autentifica în portal.', 'Cererea de activare a contului a fost respinsă. Contactați secretariatul pentru detalii.'],
  registration: ['Înscriere în biserică', 'Am primit cererea de înscriere ca membru. Aceasta nu creează un cont pe site.',
    'Cererea de înscriere ca membru a fost aprobată.', 'Cererea de înscriere nu a fost aprobată. Contactați secretariatul pentru detalii.'],
  baptism: ['Botez', 'Am primit cererea de botez. Vă vom contacta pentru pașii următori.',
    'Cererea de botez a fost aprobată. Contactați secretariatul pentru pașii următori.', 'Cererea de botez nu a fost aprobată. Contactați secretariatul pentru detalii.'],
  certificate: ['Adeverință din cont', 'Am primit cererea de adeverință.',
    'Adeverința a fost emisă. O puteți descărca din „Adeverințele mele”.', 'Cererea de adeverință a fost respinsă. Verificați detaliile în cont.'],
  publicCertificate: ['Adeverință fără cont', 'Am primit cererea de adeverință.',
    'Adeverința a fost emisă. Contactați secretariatul pentru ridicare.', 'Cererea de adeverință nu a fost aprobată. Contactați secretariatul pentru detalii.'],
};

export type Form = keyof typeof forms;
export const applicantEvents = (Object.keys(forms) as Form[]).flatMap(form =>
  stages.map((stage, index) => ({
    id: `${form}.${stage}` as const, form, category: forms[form][0], label: labels[index],
    title: forms[form][0] + ' · ' + labels[index].toLowerCase(), body: forms[form][index + 1],
    path: form === 'certificate' ? '/dashboard/requests' : form === 'account' && stage === 'approved' ? '/login' : '',
    canPush: form === 'certificate',
    sms: form === 'publicCertificate' && stage !== 'received',
  }))
);
