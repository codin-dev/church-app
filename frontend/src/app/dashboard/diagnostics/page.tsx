'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useAuth } from '@/contexts/AuthContext';
import PhoneValidation from './components/PhoneValidation';
import DuplicateFamilies from './components/DuplicateFamilies';
import DuplicateMembers from './components/DuplicateMembers';
import DuplicateContacts from './components/DuplicateContacts';
import EmptyFamilies from './components/EmptyFamilies';
import AdultDependents from './components/AdultDependents';
import { MapPin, BellOff, ClipboardList, House, Mail, Phone, Smartphone, Users, UsersRound, type LucideIcon } from 'lucide-react';

type DiagnosticType = 'phone' | 'duplicateMembers' | 'duplicateFamilies' | 'duplicatePhones' | 'duplicateEmails' | 'emptyFamilies' | 'adultDependents' | 'missingContacts' | 'incompleteData' | null;

interface DiagnosticCard {
  id: DiagnosticType;
  title: string;
  description: string;
  icon: LucideIcon;
  status: 'available' | 'coming-soon';
}

export default function DiagnosticsPage() {
  const { hasPermission } = useAuth();
  const canReview = ['view_members', 'view_community_map', 'view_map_locations'].every(hasPermission);
  const [activeDiagnostic, setActiveDiagnostic] = useState<DiagnosticType>(null);

  const diagnostics: DiagnosticCard[] = [
    {
      id: 'phone',
      title: 'Numere Telefon Invalide',
      description: 'Verifică și corectează numerele de telefon care nu respectă formatul E.164 (+40XXXXXXXXX)',
      icon: Smartphone,
      status: 'available',
    },
    {
      id: 'duplicateFamilies',
      title: 'Familii Duplicate',
      description: 'Găsește și unifică familii duplicate (de ex. soț/soție ca șefi de familie separați)',
      icon: House,
      status: 'available',
    },
    {
      id: 'duplicateMembers',
      title: 'Membri Duplicați',
      description: 'Identifică membri cu același nume și dată de naștere care ar putea fi duplicate',
      icon: Users,
      status: 'available',
    },
    {
      id: 'duplicatePhones',
      title: 'Numere Telefon Duplicate',
      description: 'Găsește numere de telefon folosite de mai mulți membri (ar trebui să fie unice)',
      icon: Phone,
      status: 'available',
    },
    {
      id: 'duplicateEmails',
      title: 'Email-uri Duplicate',
      description: 'Găsește adrese de email folosite de mai mulți membri (ar trebui să fie unice)',
      icon: Mail,
      status: 'available',
    },
    {
      id: 'emptyFamilies',
      title: 'Familii fără Membri Activi',
      description: 'Găsește și șterge familii care nu mai au membri activi (transferați, excluși, etc.)',
      icon: House,
      status: 'available',
    },
    {
      id: 'adultDependents',
      title: 'Aparținători Adulți',
      description: 'Găsește aparținători (neînregistrați) care au peste 18 ani și ar trebui revizuiți',
      icon: UsersRound,
      status: 'available',
    },
    {
      id: 'missingContacts',
      title: 'Membri fără Contact',
      description: 'Listează membri care nu au nici email, nici telefon de contact',
      icon: BellOff,
      status: 'coming-soon',
    },
    {
      id: 'incompleteData',
      title: 'Date Incomplete',
      description: 'Verifică membri activi înregistrați cu date lipsă (adresă, botez, etc.)',
      icon: ClipboardList,
      status: 'coming-soon',
    },
  ];

  const renderDiagnosticContent = () => {
    switch (activeDiagnostic) {
      case 'phone':
        return <PhoneValidation />;
      case 'duplicateFamilies':
        return <DuplicateFamilies />;
      case 'duplicateMembers':
        return <DuplicateMembers />;
      case 'duplicatePhones':
        return <DuplicateContacts type="phone" />;
      case 'duplicateEmails':
        return <DuplicateContacts type="email" />;
      case 'emptyFamilies':
        return <EmptyFamilies />;
      case 'adultDependents':
        return <AdultDependents />;
      case 'missingContacts':
        return <div className="text-center py-8 text-slate-500">În curând...</div>;
      case 'incompleteData':
        return <div className="text-center py-8 text-slate-500">În curând...</div>;
      default:
        return null;
    }
  };

  if (activeDiagnostic) {
    const currentDiagnostic = diagnostics.find((d) => d.id === activeDiagnostic);
    return (
      <div>
        <div className="mb-6">
          <button
            onClick={() => setActiveDiagnostic(null)}
            className="text-brand-ink hover:underline mb-4 flex items-center gap-2"
          >
            ← Înapoi la Diagnostice
          </button>
          <h1 className="font-display text-3xl font-semibold text-ink mb-2 tracking-tight">
            {currentDiagnostic?.title}
          </h1>
          <p className="text-slate-600">{currentDiagnostic?.description}</p>
        </div>

        <div className="mt-6">{renderDiagnosticContent()}</div>
      </div>
    );
  }

  return (
    <div>
      <div className="mb-6">
        <Link href="/dashboard/settings" className="text-brand-ink hover:underline">
          ← Înapoi la Setări
        </Link>
      </div>

      <div className="mb-8">
        <h1 className="font-display text-3xl font-semibold text-ink mb-2 tracking-tight">Diagnostice și Unelte</h1>
        <p className="text-slate-600">
          Verifică integritatea datelor și corectează probleme comune în baza de date
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {canReview && (
          <Link href="/dashboard/community-map/address-quality" className="rounded-2xl border border-line bg-surface p-6 shadow-sm transition hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-md">
            <span className="mb-4 grid size-12 place-items-center rounded-xl bg-brand-50 text-brand-ink"><MapPin aria-hidden/></span>
            <h3 className="mb-2 text-lg font-semibold text-ink">Calitatea adreselor</h3>
            <p className="text-sm text-ink-soft">Verifică adresele lipsă, estimările și pozițiile confirmate pe hartă.</p>
          </Link>
        )}
        {diagnostics.map((diagnostic) => (
          <button
            key={diagnostic.id}
            onClick={() => {
              if (diagnostic.status === 'available') {
                setActiveDiagnostic(diagnostic.id);
              }
            }}
            disabled={diagnostic.status === 'coming-soon'}
            className={`
              bg-white rounded-2xl border border-line shadow-sm p-6 text-left transition-all
              ${
                diagnostic.status === 'available'
                  ? 'hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-md cursor-pointer'
                  : 'opacity-60 cursor-not-allowed'
              }
            `}
          >
            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-brand-50 text-brand-ink"><diagnostic.icon className="h-6 w-6" aria-hidden="true" /></div>
            <h3 className="text-lg font-semibold text-slate-900 mb-2">{diagnostic.title}</h3>
            <p className="text-sm text-slate-600 mb-4">{diagnostic.description}</p>
            {diagnostic.status === 'coming-soon' && (
              <span className="inline-block rounded-full border border-amber-100 bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-900">
                În curând
              </span>
            )}
          </button>
        ))}
      </div>

      <div className="mt-8 bg-brand-50 border border-brand-200 rounded-lg p-4">
        <p className="text-sm text-brand-ink">
          <strong>Notă:</strong> Aceste diagnostice sunt disponibile doar pentru administratori.
          Rulează-le periodic pentru a menține calitatea datelor.
        </p>
      </div>
    </div>
  );
}
