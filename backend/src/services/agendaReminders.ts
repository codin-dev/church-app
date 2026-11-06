import { AgendaService } from './AgendaService';
import { Logger } from '../utils/logger';

const logger = new Logger('AgendaReminders');
const CHECK_EVERY_MS = 10 * 60 * 1000;

/** Checks every few minutes whether tomorrow's agenda reminders are due (from 18:00, once per event). */
export function startAgendaReminders(service = new AgendaService()): NodeJS.Timeout {
  const check = () => {
    void service.sendDueReminders()
      .then(count => { if (count > 0) logger.info(`Agenda reminders sent for ${count} event(s)`); })
      .catch(error => logger.error('Agenda reminders failed', error as Error));
  };
  const timer = setInterval(check, CHECK_EVERY_MS);
  timer.unref();
  check();
  return timer;
}
