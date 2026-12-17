export type Decision = {
  title: string;
  detail: string;
  action: string;
  danger?: boolean;
  initialValue?: string;
};

export type Question = Decision & { id: number; resolve: (value: string | null) => void };
export type Notice = { message: string; error: boolean; id: number };
type Feedback = Question | Notice;

// A single root host survives navigation after a successful save.
let receive: ((event: Feedback) => void) | undefined;
let nextId = 0;
const pending: Feedback[] = [];

export function subscribeFeedback(listener: (event: Feedback) => void) {
  receive = listener;
  pending.splice(0).forEach(listener);
  return () => { receive = undefined; };
}

function publish(event: Feedback) {
  if (typeof window === 'undefined') return;
  if (receive) receive(event);
  else pending.push(event);
}

export const notify = {
  success: (message: string) => publish({ message, error: false, id: ++nextId }),
  error: (message: string) => publish({ message, error: true, id: ++nextId }),
};

function ask(options: Decision) {
  return new Promise<string | null>(resolve => publish({ ...options, id: ++nextId, resolve }));
}

export async function confirmAction(title: string, detail: string, action: string, danger = false) {
  return (await ask({ title, detail, action, danger })) !== null;
}

export function requestDeviceName(initialValue = '') {
  return ask({
    title: initialValue ? 'Redenumește dispozitivul' : 'Adaugă o cheie de acces',
    detail: 'Alege un nume ușor de recunoscut în lista de dispozitive.',
    action: initialValue ? 'Salvează' : 'Continuă',
    initialValue,
  });
}
