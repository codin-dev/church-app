import { NotificationChoices, NotificationPreferencesRepository, NotificationPreferencesRow } from '../repositories/NotificationPreferencesRepository';
import { NotFoundError } from '../utils/errors';

/** How the account wants to hear from the app. Always the caller's own account. */
export class NotificationPreferencesService {
  constructor(private repository = new NotificationPreferencesRepository()) {}

  async get(userId: number): Promise<NotificationPreferencesRow> {
    const row = await this.repository.find(userId);
    if (!row) throw new NotFoundError('Contul nu a fost găsit');
    return row;
  }

  async save(userId: number, choices: NotificationChoices): Promise<NotificationPreferencesRow> {
    await this.repository.save(userId, { email: choices.email, push: choices.push, sms: choices.sms });
    return this.get(userId);
  }
}
